/* VSCodium Tray — top-bar icon for VSCodium windows (GNOME Shell extension)
 *
 * Copyright (C) 2026 Shikakiben and contributors
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 *
 * Tray icon in the center box (next to the AppIndicator icons), visible only
 * while at least one normal VSCodium window exists.
 * - Menu: window list (click = activate), "Onglets VSCodium" submenu (editor
 *   tabs, via the companion VSCodium extension "VSCodium Tray Bridge"),
 *   "Réduire dans le tray" (fixed action, can be hidden with show-tray-button;
 *   becomes "Restaurer depuis le tray" when all windows are in the tray),
 *   "Nouvelle fenêtre", "Paramètres…", "Fermer VSCodium" (always closes).
 * - Minimizing a window (title bar button, shortcut, menu) follows the
 *   window-minimize-action setting: minimize | tray | close. Tray =
 *   win.minimize() + win.hide_from_window_list(), restored with
 *   show_in_window_list() + unminimize() + activate. The window close (X)
 *   button cannot be intercepted on Wayland (client-side decision).
 * - Clicks on the tray icon: right click always opens the menu; left click
 *   follows click-action (single = toggle minimize-to-tray/restore,
 *   double = same on double click while single opens the menu, none = menu).
 * - Settings (org.gnome.shell.extensions.vscodium-tray): icon-size,
 *   icon-color-enabled, icon-color, show-tray-button, window-minimize-action,
 *   click-action.
 * - Companion bridge protocol (VSCodium extension, no daemon):
 *   $XDG_RUNTIME_DIR/vscodium-tray-bridge/state-<extPid>.json (written by the
 *   VSCodium extension, read here on menu build) and
 *   cmd-<extPid>-<nonce>.json (written here, consumed by the right window's
 *   extension host).
 */

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';

import { Extension, gettext as _ } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

const ROLE = 'vscodium-tray';
const MAX_TITLE_LENGTH = 72;
const BRIDGE_DIR_NAME = 'vscodium-tray-bridge';
const DOUBLE_CLICK_MS = 400;
const DOUBLE_CLICK_MAX_DIST = 8;

function isCodiumWindow(win) {
    if (!win)
        return false;
    if (win.get_window_type() !== Meta.WindowType.NORMAL)
        return false;
    /* Volontairement PAS de filtre is_skip_taskbar() : une fenêtre réduite
     * dans le tray est cachée des listes via hide_from_window_list() et doit
     * rester suivie par l'extension. */
    const cls = `${win.get_wm_class() ?? ''} ${win.get_wm_class_instance?.() ?? ''}`.toLowerCase();
    return cls.includes('codium');
}

function vscodiumExecutable() {
    const local = GLib.build_filenamev([GLib.get_home_dir(), '.local', 'bin', 'vscodium']);
    if (GLib.file_test(local, GLib.FileTest.IS_EXECUTABLE))
        return local;
    return GLib.find_program_in_path('codium');
}

function normalizeForMatch(text) {
    return String(text ?? '').toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '');
}

function shorten(text, maxLength) {
    const s = String(text ?? '');
    return s.length > maxLength ? `${s.slice(0, maxLength - 1)}…` : s;
}

export default class VscodiumTrayExtension extends Extension {
    enable() {
        this._codiumWindows = new Set();
        this._trayHidden = new Set();
        this._hookedWindows = new Map();
        this._suppressWindowMinimize = new Set();
        this._settings = this.getSettings();

        this._button = new PanelMenu.Button(0.5, 'VSCodium', false);
        this._box = new St.BoxLayout({ style_class: 'panel-status-indicators-box' });
        this._button.add_child(this._box);
        this._icon = new St.Icon({
            gicon: Gio.FileIcon.new(Gio.File.new_for_path(
                GLib.build_filenamev([this.path, 'icons', 'vscodium-symbolic.svg']))),
            style_class: 'system-status-icon',
        });
        this._box.add_child(this._icon);
        this._button.visible = false;

        /* Clic gauche configurable (réduire/restaurer dans le tray) et clic
         * droit = menu : on gère button-press-event nous-mêmes, donc on
         * désactive le ClickGesture natif de PanelMenu.Button (qui ouvrait le
         * menu sur n'importe quel clic). */
        if (this._button._clickGesture)
            this._button._clickGesture.set_enabled(false);
        this._pendingClickId = 0;
        this._lastClickTime = 0;
        this._lastClickX = 0;
        this._lastClickY = 0;
        this._buttonPressId = this._button.connect('button-press-event',
            (_actor, event) => this._onButtonPress(event));

        this._menuOpenId = this._button.menu.connect('open-state-changed', (_menu, isOpen) => {
            if (isOpen)
                this._rebuildMenu(true);
        });

        /* Même boîte que les icônes AppIndicator (tray-pos = 'center'). */
        Main.panel.addToStatusArea(ROLE, this._button, 1, 'center');

        this._appIndicatorSettings = this._getAppIndicatorSettings();
        this._appIndicatorSettingsIds = [];
        if (this._appIndicatorSettings) {
            this._appIndicatorSettingsIds = [
                this._appIndicatorSettings.connect('changed::compact-mode-enabled',
                    () => this._applyPanelStyle()),
                this._appIndicatorSettings.connect('changed::tray-pos',
                    () => this._placeInTrayBox()),
            ];
        }
        this._placing = false;
        this._trayBox = null;
        this._trayBoxChildId = 0;
        this._applyPanelStyle();
        this._placeInTrayBox();

        this._settingsIds = [
            this._settings.connect('changed::icon-size', () => this._applyIconStyle()),
            this._settings.connect('changed::icon-color-enabled', () => this._applyIconStyle()),
            this._settings.connect('changed::icon-color', () => this._applyIconStyle()),
            this._settings.connect('changed::show-tray-button', () => this._rebuildMenu()),
        ];
        this._applyIconStyle();

        this._displayId = global.display.connect('window-created', (_display, win) => {
            this._hookWindow(win);
            this._checkWindow(win);
        });

        for (const actor of global.get_window_actors()) {
            const win = actor.meta_window;
            this._hookWindow(win);
            this._checkWindow(win);
        }

        this._syncVisibility();
        this._rebuildMenu();
    }

    disable() {
        if (this._displayId) {
            global.display.disconnect(this._displayId);
            this._displayId = 0;
        }
        for (const [win, ids] of this._hookedWindows) {
            for (const id of ids) {
                try {
                    win.disconnect(id);
                } catch (_e) {
                    // fenêtre déjà détruite
                }
            }
        }
        this._hookedWindows.clear();
        this._codiumWindows?.clear();
        this._trayHidden?.clear();
        this._suppressWindowMinimize?.clear();

        if (this._trayBox && this._trayBoxChildId) {
            try {
                this._trayBox.disconnect(this._trayBoxChildId);
            } catch (_e) {
                // ignore
            }
        }
        this._trayBox = null;
        this._trayBoxChildId = 0;

        if (this._appIndicatorSettingsIds) {
            for (const id of this._appIndicatorSettingsIds) {
                try {
                    this._appIndicatorSettings.disconnect(id);
                } catch (_e) {
                    // ignore
                }
            }
            this._appIndicatorSettingsIds = [];
        }
        this._appIndicatorSettings = null;

        if (this._settingsIds) {
            for (const id of this._settingsIds)
                this._settings.disconnect(id);
            this._settingsIds = [];
        }
        this._settings = null;

        if (this._button) {
            this._cancelPendingClick();
            if (this._buttonPressId) {
                try {
                    this._button.disconnect(this._buttonPressId);
                } catch (_e) {
                    // ignore
                }
                this._buttonPressId = 0;
            }
            if (this._menuOpenId) {
                this._button.menu.disconnect(this._menuOpenId);
                this._menuOpenId = 0;
            }
            this._button.destroy();
        }
        this._button = null;
        this._icon = null;
        this._box = null;
        this._codiumWindows = null;
        this._trayHidden = null;
        this._hookedWindows = null;
        this._suppressWindowMinimize = null;
    }

    _cancelPendingClick() {
        if (this._pendingClickId) {
            GLib.source_remove(this._pendingClickId);
            this._pendingClickId = 0;
        }
    }

    _toggleTrayState() {
        const wins = [...this._codiumWindows];
        if (!wins.length)
            return;
        if (this._allInTray(wins))
            this._restoreFromTray();
        else
            this._applyAction('tray');
        this._rebuildMenu();
    }

    /* Clic droit : menu. Clic gauche selon click-action :
     * - single : réduit/restaure dans le tray (bascule) ;
     * - double : simple clic = menu (différé de 400 ms), double-clic = bascule ;
     * - none   : simple clic = menu. */
    _onButtonPress(event) {
        const button = event.get_button();
        if (button === 3) {
            this._cancelPendingClick();
            this._button?.menu.toggle();
            return Clutter.EVENT_STOP;
        }
        if (button !== 1)
            return Clutter.EVENT_PROPAGATE;
        if (this._button?.menu.isOpen) {
            this._cancelPendingClick();
            this._button.menu.close();
            return Clutter.EVENT_STOP;
        }

        const mode = this._settings?.get_string('click-action') ?? 'single';
        if (mode === 'single') {
            this._cancelPendingClick();
            this._toggleTrayState();
            return Clutter.EVENT_STOP;
        }

        if (mode === 'double') {
            const now = GLib.get_monotonic_time() / 1000;
            const [x, y] = event.get_coords();
            if (this._pendingClickId &&
                now - this._lastClickTime <= DOUBLE_CLICK_MS &&
                Math.abs(x - this._lastClickX) <= DOUBLE_CLICK_MAX_DIST &&
                Math.abs(y - this._lastClickY) <= DOUBLE_CLICK_MAX_DIST) {
                this._cancelPendingClick();
                this._toggleTrayState();
            } else {
                this._cancelPendingClick();
                this._lastClickTime = now;
                this._lastClickX = x;
                this._lastClickY = y;
                this._pendingClickId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, DOUBLE_CLICK_MS, () => {
                    this._pendingClickId = 0;
                    this._button?.menu.toggle();
                    return GLib.SOURCE_REMOVE;
                });
            }
            return Clutter.EVENT_STOP;
        }

        this._cancelPendingClick();
        this._button?.menu.toggle();
        return Clutter.EVENT_STOP;
    }

    _getAppIndicatorSettings() {
        try {
            const source = Gio.SettingsSchemaSource.get_default();
            if (!source || !source.lookup('org.gnome.shell.extensions.appindicator', true))
                return null;
            return new Gio.Settings({ schema_id: 'org.gnome.shell.extensions.appindicator' });
        } catch (_e) {
            return null;
        }
    }

    /* Reprend le style compact de l'extension AppIndicator
     * (IndicatorBaseStatusIcon.DEFAULT_STYLE = '-natural-hpadding: 10px'). */
    _applyPanelStyle() {
        if (!this._button)
            return;
        const compact = this._appIndicatorSettings?.get_boolean('compact-mode-enabled') ?? false;
        this._button.style = compact ? '-natural-hpadding: 10px;' : '';
    }

    _appIndicatorBox() {
        const pos = this._appIndicatorSettings?.get_string('tray-pos') ?? 'center';
        if (pos === 'left')
            return Main.panel._leftBox;
        if (pos === 'right')
            return Main.panel._rightBox;
        return Main.panel._centerBox;
    }

    /* Place le bouton dans la même boîte que les icônes AppIndicator et juste
     * après la première d'entre elles (sinon après dateMenu / en tête), pour
     * qu'il fasse partie du même groupe et le reste quand des icônes
     * AppIndicator apparaissent ou quand tray-pos change. */
    _placeInTrayBox() {
        if (!this._button || !this._button.container || this._placing)
            return;
        const box = this._appIndicatorBox();
        if (!box)
            return;

        if (this._trayBox !== box) {
            if (this._trayBox && this._trayBoxChildId) {
                try {
                    this._trayBox.disconnect(this._trayBoxChildId);
                } catch (_e) {
                    // ignore
                }
            }
            this._trayBox = box;
            this._trayBoxChildId = box.connect('child-added', (_box, child) => {
                if (child === this._button?.container || this._placing)
                    return;
                GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                    this._placeInTrayBox();
                    return GLib.SOURCE_REMOVE;
                });
            });
        }

        const container = this._button.container;
        this._placing = true;
        try {
            const parent = container.get_parent();
            if (parent)
                parent.remove_child(container);

            const children = box.get_children();
            let firstAppIndicatorIdx = -1;
            for (const [role, indicator] of Object.entries(Main.panel.statusArea)) {
                if (!role.startsWith('appindicator-'))
                    continue;
                const c = indicator?.container;
                if (!c || c.get_parent() !== box)
                    continue;
                const idx = children.indexOf(c);
                if (idx >= 0 && (firstAppIndicatorIdx < 0 || idx < firstAppIndicatorIdx))
                    firstAppIndicatorIdx = idx;
            }
            let index = firstAppIndicatorIdx >= 0 ? firstAppIndicatorIdx + 1 : 1;
            index = Math.min(index, box.get_n_children());
            box.insert_child_at_index(container, index);
        } finally {
            this._placing = false;
        }
    }

    _applyIconStyle() {
        if (!this._icon || !this._settings)
            return;
        const size = this._settings.get_int('icon-size');
        this._icon.icon_size = size > 0 ? size : -1;
        /* padding/margin 0 : même espacement compact que les icônes AppIndicator. */
        const style = ['padding: 0;', 'margin: 0;'];
        if (this._settings.get_boolean('icon-color-enabled'))
            style.push(`color: ${this._settings.get_string('icon-color')};`);
        this._icon.style = style.join(' ');
    }

    /* Une fenêtre créée après l'enable n'a pas encore de wm_class/title au
     * moment de 'window-created' : on écoute notify::wm-class, title/minimized
     * et unmanaged. */
    _hookWindow(win) {
        if (!win || this._hookedWindows.has(win))
            return;
        const ids = [];
        const update = () => {
            this._checkWindow(win);
            this._rebuildMenu();
        };
        ids.push(win.connect('notify::wm-class', update));
        ids.push(win.connect('notify::title', update));
        ids.push(win.connect('notify::minimized', () => {
            this._onMinimizedChanged(win, true);
            update();
        }));
        ids.push(win.connect('unmanaged', () => this._unhookWindow(win)));
        this._hookedWindows.set(win, ids);
    }

    _unhookWindow(win) {
        const ids = this._hookedWindows.get(win);
        if (ids) {
            for (const id of ids) {
                try {
                    win.disconnect(id);
                } catch (_e) {
                    // déjà déconnecté
                }
            }
            this._hookedWindows.delete(win);
        }
        this._trayHidden?.delete(win);
        this._suppressWindowMinimize?.delete(win);
        if (this._codiumWindows?.delete(win)) {
            this._syncVisibility();
            this._rebuildMenu();
        }
    }

    _minimizeProgrammatically(win) {
        this._suppressWindowMinimize.add(win);
        win.minimize();
        GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            this._suppressWindowMinimize?.delete(win);
            return GLib.SOURCE_REMOVE;
        });
    }

    _minimizeNormal(win) {
        try {
            if (this._trayHidden.delete(win)) {
                if (typeof win.show_in_window_list === 'function')
                    win.show_in_window_list();
            }
            if (!win.minimized)
                this._minimizeProgrammatically(win);
        } catch (e) {
            logError(e, 'vscodium-tray: minimisation impossible');
        }
    }

    _minimizeToTray(win) {
        try {
            if (!win.minimized)
                this._minimizeProgrammatically(win);
            if (typeof win.hide_from_window_list === 'function')
                win.hide_from_window_list();
            this._trayHidden.add(win);
        } catch (e) {
            logError(e, 'vscodium-tray: réduction dans le tray impossible');
        }
    }

    /* Minimisé par l'utilisateur (bouton de la fenêtre, raccourci) : applique
     * window-minimize-action (minimize | tray | close). Un changement d'état
     * déclenché par nos propres appels (menu) est ignoré via la suppression. */
    _onMinimizedChanged(win, fromUser = true) {
        if (!this._codiumWindows?.has(win))
            return;
        if (this._suppressWindowMinimize?.has(win)) {
            this._suppressWindowMinimize.delete(win);
            return;
        }
        try {
            if (win.minimized) {
                if (!fromUser) {
                    if (typeof win.hide_from_window_list === 'function')
                        win.hide_from_window_list();
                    this._trayHidden.add(win);
                    return;
                }
                const action = this._settings?.get_string('window-minimize-action') ?? 'tray';
                if (action === 'close') {
                    win.delete(global.get_current_time());
                    return;
                }
                if (action === 'minimize') {
                    if (this._trayHidden.delete(win) &&
                        typeof win.show_in_window_list === 'function')
                        win.show_in_window_list();
                    return;
                }
                if (typeof win.hide_from_window_list === 'function')
                    win.hide_from_window_list();
                this._trayHidden.add(win);
            } else if (this._trayHidden.delete(win)) {
                if (typeof win.show_in_window_list === 'function')
                    win.show_in_window_list();
            }
        } catch (e) {
            logError(e, 'vscodium-tray: réduction dans le tray impossible');
        }
    }

    _checkWindow(win) {
        if (!this._codiumWindows)
            return;
        if (isCodiumWindow(win)) {
            if (!this._codiumWindows.has(win)) {
                this._codiumWindows.add(win);
                if (win.minimized)
                    this._onMinimizedChanged(win, false);
                this._syncVisibility();
            }
        } else if (this._codiumWindows.delete(win)) {
            this._trayHidden?.delete(win);
            this._syncVisibility();
        }
    }

    _syncVisibility() {
        if (this._button)
            this._button.visible = this._codiumWindows.size > 0;
    }

    _allInTray(wins) {
        return wins.length > 0 &&
            wins.every(win => win.minimized || this._trayHidden.has(win));
    }

    _restoreFromTray() {
        const wins = [...this._codiumWindows];
        let first = null;
        for (const win of wins) {
            try {
                if (this._trayHidden.delete(win) &&
                    typeof win.show_in_window_list === 'function')
                    win.show_in_window_list();
                if (win.minimized)
                    win.unminimize();
                if (!first)
                    first = win;
            } catch (e) {
                logError(e, 'vscodium-tray: restauration depuis le tray impossible');
            }
        }
        if (first)
            this._activateWindow(first);
        this._rebuildMenu();
    }

    _applyAction(action) {
        const wins = [...this._codiumWindows];
        if (action === 'close') {
            for (const win of wins)
                win.delete(global.get_current_time());
        } else if (action === 'minimize') {
            for (const win of wins)
                this._minimizeNormal(win);
        } else if (action === 'tray') {
            for (const win of wins)
                this._minimizeToTray(win);
        }
    }

    _rebuildMenu(force = false) {
        const menu = this._button?.menu;
        if (!menu)
            return;
        if (menu.isOpen && !force)
            return;
        menu.removeAll();

        const wins = [...this._codiumWindows].sort((a, b) =>
            (a.get_title() ?? '').localeCompare(b.get_title() ?? ''));

        if (wins.length === 0) {
            const empty = new PopupMenu.PopupMenuItem(_('No VSCodium window'));
            empty.setSensitive(false);
            menu.addMenuItem(empty);
            return;
        }

        const icon = Gio.FileIcon.new(Gio.File.new_for_path(
            GLib.build_filenamev([this.path, 'icons', 'vscodium-symbolic.svg'])));

        for (const win of wins) {
            let title = win.get_title() || 'VSCodium';
            if (win.minimized || this._trayHidden.has(win))
                title = `${title} ${_('— in tray')}`;
            title = shorten(title, MAX_TITLE_LENGTH);

            const item = new PopupMenu.PopupImageMenuItem(title, icon);
            item.connect('activate', () => {
                menu.close();
                this._activateWindow(win);
            });
            menu.addMenuItem(item);
        }

        this._addTabsSubmenu(menu, wins);

        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        const newWindow = new PopupMenu.PopupImageMenuItem(
            _('New window'), 'window-new-symbolic');
        newWindow.connect('activate', () => {
            menu.close();
            this._launchNewWindow();
        });
        menu.addMenuItem(newWindow);

        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        const prefs = new PopupMenu.PopupImageMenuItem(
            _('Settings…'), 'emblem-system-symbolic');
        prefs.connect('activate', () => {
            menu.close();
            this.openPreferences();
        });
        menu.addMenuItem(prefs);

        /* Entrée « Réduire dans le tray », placée juste au-dessus de
         * « Fermer VSCodium » ; affichable ou non ; devient « Restaurer depuis
         * le tray » quand toutes les fenêtres y sont. */
        if (this._settings?.get_boolean('show-tray-button') ?? true) {
            const inTray = this._allInTray(wins);
            const trayItem = new PopupMenu.PopupImageMenuItem(
                inTray ? _('Restore from tray') : _('Minimize to tray'),
                inTray ? 'window-restore-symbolic' : 'window-minimize-symbolic');
            trayItem.connect('activate', () => {
                menu.close();
                if (inTray)
                    this._restoreFromTray();
                else
                    this._applyAction('tray');
            });
            menu.addMenuItem(trayItem);
        }

        /* Entrée fixe « Fermer VSCodium » : ferme toujours VSCodium. */
        const quit = new PopupMenu.PopupImageMenuItem(
            _('Close VSCodium'), 'application-exit-symbolic');
        quit.connect('activate', () => {
            menu.close();
            this._applyAction('close');
        });
        menu.addMenuItem(quit);
    }

    /* ------------------------------------------------------------------ */
    /* Onglets éditeur (extension compagnon VSCodium Tray Bridge)          */
    /* ------------------------------------------------------------------ */

    _bridgeDir() {
        return GLib.build_filenamev([GLib.get_user_runtime_dir(), BRIDGE_DIR_NAME]);
    }

    _readBridgeStates() {
        const dir = Gio.File.new_for_path(this._bridgeDir());
        const states = [];
        let enumerator;
        try {
            enumerator = dir.enumerate_children('standard::name,standard::type',
                Gio.FileQueryInfoFlags.NONE, null);
        } catch (_e) {
            return states;
        }
        try {
            let info;
            while ((info = enumerator.next_file(null)) !== null) {
                const name = info.get_name();
                if (!name.startsWith('state-') || !name.endsWith('.json'))
                    continue;
                try {
                    const [ok, contents] = dir.get_child(name).load_contents(null);
                    if (!ok)
                        continue;
                    const data = JSON.parse(new TextDecoder().decode(contents));
                    if (!data || !Array.isArray(data.tabs))
                        continue;
                    if (data.extPid && !GLib.file_test(`/proc/${data.extPid}`, GLib.FileTest.EXISTS))
                        continue;
                    states.push(data);
                } catch (_e) {
                    // fichier en cours d'écriture ou invalide : ignoré
                }
            }
        } catch (_e) {
            // ignore
        } finally {
            try {
                enumerator.close(null);
            } catch (_e) {
                // ignore
            }
        }
        return states;
    }

    _matchBridgeStates(wins, states) {
        const winList = [...wins];
        const entries = [];
        if (!states.length || !winList.length)
            return entries;
        if (states.length === 1 && winList.length === 1)
            return [{ state: states[0], win: winList[0] }];

        const pairs = [];
        for (const state of states) {
            const wsNorm = normalizeForMatch(state.workspace);
            const folderNorms = (state.folders ?? [])
                .map(f => normalizeForMatch(f.name)).filter(Boolean);
            const activeLabels = (state.tabs ?? []).filter(t => t.active)
                .map(t => normalizeForMatch(t.label)).filter(s => s.length > 2);
            const allLabels = (state.tabs ?? [])
                .map(t => normalizeForMatch(t.label)).filter(s => s.length > 2);
            for (const win of winList) {
                const titleNorm = normalizeForMatch(win.get_title());
                let score = 0;
                if (wsNorm.length > 2 && titleNorm.includes(wsNorm))
                    score += 5;
                for (const folder of folderNorms) {
                    if (folder.length > 2 && titleNorm.includes(folder))
                        score += 3;
                }
                for (const label of activeLabels) {
                    if (titleNorm.includes(label))
                        score += 4;
                }
                for (const label of allLabels) {
                    if (titleNorm.includes(label))
                        score += 1;
                }
                if (score > 0)
                    pairs.push({ state, win, score });
            }
        }
        pairs.sort((a, b) => b.score - a.score);
        const usedStates = new Set();
        const usedWins = new Set();
        for (const pair of pairs) {
            if (usedStates.has(pair.state) || usedWins.has(pair.win))
                continue;
            usedStates.add(pair.state);
            usedWins.add(pair.win);
            entries.push({ state: pair.state, win: pair.win });
        }
        const remainingStates = states.filter(s => !usedStates.has(s));
        const remainingWins = winList.filter(w => !usedWins.has(w));
        if (remainingStates.length === 1 && remainingWins.length === 1)
            entries.push({ state: remainingStates[0], win: remainingWins[0] });
        else
            for (const state of remainingStates)
                entries.push({ state, win: null });
        return entries;
    }

    _sendBridgeCommand(extPid, payload) {
        if (!extPid)
            return;
        try {
            const nonce = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
            const dir = this._bridgeDir();
            const finalPath = GLib.build_filenamev([dir, `cmd-${extPid}-${nonce}.json`]);
            const tmpPath = `${finalPath}.tmp`;
            if (!GLib.file_set_contents(tmpPath, JSON.stringify({ ...payload, nonce })))
                throw new Error('écriture de la commande impossible');
            Gio.File.new_for_path(tmpPath).move(Gio.File.new_for_path(finalPath),
                Gio.FileCopyFlags.OVERWRITE, null, null);
        } catch (e) {
            logError(e, 'vscodium-tray: commande vers VSCodium impossible');
        }
    }

    _fillTabsSubmenu(submenu, entry) {
        for (const tab of entry.state.tabs ?? []) {
            let label = `${tab.dirty ? '● ' : ''}${tab.label || _('Tab')}`;
            label = shorten(label, MAX_TITLE_LENGTH);
            const item = new PopupMenu.PopupImageMenuItem(label, 'text-x-generic-symbolic');
            if (tab.active)
                item.setOrnament(PopupMenu.Ornament.CHECK);
            item.connect('activate', () => {
                this._button?.menu.close();
                if (entry.win)
                    this._activateWindow(entry.win);
                this._sendBridgeCommand(entry.state.extPid, {
                    type: 'focus-tab',
                    group: tab.group,
                    viewColumn: tab.viewColumn,
                    index: tab.index,
                    label: tab.label,
                    uri: tab.uri ?? null,
                    viewType: tab.viewType ?? null,
                });
            });
            submenu.addMenuItem(item);
        }
    }

    _addTabsSubmenu(menu, wins) {
        const states = this._readBridgeStates();
        if (!states.length)
            return;
        const entries = this._matchBridgeStates(wins, states)
            .filter(e => (e.state.tabs?.length ?? 0) > 0);
        if (!entries.length)
            return;

        const root = new PopupMenu.PopupSubMenuMenuItem(_('VSCodium Tabs'), true);
        if (root.icon)
            root.icon.icon_name = 'text-x-generic-symbolic';

        if (entries.length === 1) {
            this._fillTabsSubmenu(root.menu, entries[0]);
        } else {
            /* Pas de sous-menu imbriqué (non fiable dans GNOME Shell) :
             * en-tête de fenêtre désactivé + onglets à plat dans le même menu. */
            entries.forEach((entry, idx) => {
                const winIndex = entry.win ? wins.indexOf(entry.win) : -1;
                const winTitle = entry.win
                    ? (entry.win.get_title() || 'VSCodium')
                    : (entry.state.workspace || 'VSCodium');
                const headerText = shorten(
                    `${winIndex >= 0 ? _('Window %d — ').format(winIndex + 1) : ''}${winTitle}`,
                    MAX_TITLE_LENGTH);
                if (idx > 0)
                    root.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
                const header = new PopupMenu.PopupMenuItem(headerText);
                header.setSensitive(false);
                root.menu.addMenuItem(header);
                this._fillTabsSubmenu(root.menu, entry);
            });
        }
        menu.addMenuItem(root);
    }

    _activateWindow(win) {
        try {
            if (this._trayHidden.delete(win)) {
                if (typeof win.show_in_window_list === 'function')
                    win.show_in_window_list();
            }
            if (win.minimized)
                win.unminimize();
            const time = global.get_current_time();
            const workspace = win.get_workspace();
            if (workspace)
                workspace.activate_with_focus(win, time);
            else
                win.activate(time);
        } catch (e) {
            logError(e, 'vscodium-tray: activation de fenêtre impossible');
        }
    }

    _launchNewWindow() {
        const exe = vscodiumExecutable();
        if (!exe) {
            logError(new Error('vscodium/codium introuvable'), 'vscodium-tray');
            return;
        }
        try {
            Gio.Subprocess.new(
                [exe, '--new-window'],
                Gio.SubprocessFlags.STDOUT_SILENT | Gio.SubprocessFlags.STDERR_SILENT);
        } catch (e) {
            logError(e, 'vscodium-tray: lancement de VSCodium impossible');
        }
    }
}
