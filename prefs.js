/* prefs.js — VSCodium Tray preferences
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
 */

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import { ExtensionPreferences, gettext as _ }
    from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

function rgbaToHex(rgba) {
    const c = v => Math.max(0, Math.min(255, Math.round(v * 255)))
        .toString(16).padStart(2, '0');
    return `#${c(rgba.red)}${c(rgba.green)}${c(rgba.blue)}`;
}

export default class VscodiumTrayPrefs extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();

        const page = new Adw.PreferencesPage({
            title: _('General'),
            icon_name: 'preferences-desktop-display-symbolic',
        });
        window.add(page);

        const group = new Adw.PreferencesGroup({
            title: _('Top bar icon'),
            description: _('VSCodium icon size and style. Changes apply immediately.'),
        });
        page.add(group);

        const sizeRow = new Adw.SpinRow({
            title: _('Icon size'),
            subtitle: _('Height in pixels (16 = default bar size)'),
            adjustment: new Gtk.Adjustment({
                lower: 8,
                upper: 40,
                step_increment: 1,
                page_increment: 4,
            }),
            numeric: true,
        });
        sizeRow.set_value(settings.get_int('icon-size'));
        sizeRow.connect('notify::value', () => {
            settings.set_int('icon-size', Math.round(sizeRow.get_value()));
        });
        group.add(sizeRow);

        const styleChoices = [
            { id: 'colored', label: _('Original icon') },
            { id: 'symbolic', label: _('Symbolic (theme)') },
            { id: 'custom', label: _('Symbolic (custom)') },
        ];
        const styleModel = new Gtk.StringList();
        for (const s of styleChoices)
            styleModel.append(s.label);
        const styleRow = new Adw.ComboRow({
            title: _('Icon style'),
            model: styleModel,
        });
        styleRow.set_selected(Math.max(0, styleChoices.findIndex(
            s => s.id === settings.get_string('icon-style'))));
        styleRow.connect('notify::selected', () => {
            const choice = styleChoices[styleRow.get_selected()];
            if (choice)
                settings.set_string('icon-style', choice.id);
        });
        group.add(styleRow);

        const rgba = new Gdk.RGBA();
        if (!rgba.parse(settings.get_string('icon-color')))
            rgba.parse('#ffffff');
        const colorButton = new Gtk.ColorDialogButton({
            dialog: new Gtk.ColorDialog({ with_alpha: false }),
            valign: Gtk.Align.CENTER,
        });
        colorButton.set_rgba(rgba);
        colorButton.connect('notify::rgba', () => {
            settings.set_string('icon-color', rgbaToHex(colorButton.get_rgba()));
        });

        const colorRow = new Adw.ActionRow({
            title: _('Custom color'),
            subtitle: _('Used when the icon style is "Symbolic (custom)"'),
        });
        colorRow.add_suffix(colorButton);
        colorRow.set_activatable_widget(colorButton);
        group.add(colorRow);

        const updateColorSensitive = () => {
            colorRow.set_sensitive(settings.get_string('icon-style') === 'custom');
        };
        settings.connect('changed::icon-style', updateColorSensitive);
        updateColorSensitive();

        const menuGroup = new Adw.PreferencesGroup({
            title: _('Tray menu'),
            description: _('The "Close VSCodium" entry always closes VSCodium. "Minimize to tray" always minimizes to the tray; you can only choose whether to show it. When all windows are in the tray, this entry becomes "Restore from tray".'),
        });
        page.add(menuGroup);

        const traySwitch = new Adw.SwitchRow({
            title: _('Show "Minimize to tray"'),
            subtitle: _('Show the entry in the tray menu (it becomes "Restore from tray" when VSCodium is minimized to the tray)'),
        });
        settings.bind('show-tray-button', traySwitch, 'active',
            Gio.SettingsBindFlags.DEFAULT);
        menuGroup.add(traySwitch);

        const windowGroup = new Adw.PreferencesGroup({
            title: _('VSCodium window minimize button'),
            description: _('Behavior when a VSCodium window is minimized (title bar button or shortcut). The Close (X) button of the VSCodium window cannot be reassigned on Wayland: the application itself closes its window.'),
        });
        page.add(windowGroup);

        const actions = [
            { id: 'minimize', label: _('Minimize (normal)') },
            { id: 'tray', label: _('Minimize to tray') },
            { id: 'close', label: _('Close window') },
        ];
        const model = new Gtk.StringList();
        for (const a of actions)
            model.append(a.label);
        const minimizeRow = new Adw.ComboRow({
            title: _('When a VSCodium window is minimized'),
            model,
        });
        minimizeRow.set_selected(Math.max(0, actions.findIndex(
            a => a.id === settings.get_string('window-minimize-action'))));
        minimizeRow.connect('notify::selected', () => {
            const choice = actions[minimizeRow.get_selected()];
            if (choice)
                settings.set_string('window-minimize-action', choice.id);
        });
        windowGroup.add(minimizeRow);

        const clickGroup = new Adw.PreferencesGroup({
            title: _('Icon click'),
            description: _('Right click always opens the menu. Choose what left click on the tray icon does.'),
        });
        page.add(clickGroup);

        const clickChoices = [
            { id: 'single', label: _('Single click: tray') },
            { id: 'double', label: _('Double click: tray') },
            { id: 'none', label: _('None (menu)') },
        ];
        const clickModel = new Gtk.StringList();
        for (const c of clickChoices)
            clickModel.append(c.label);
        const clickRow = new Adw.ComboRow({
            title: _('Left click on icon'),
            model: clickModel,
        });
        clickRow.set_selected(Math.max(0, clickChoices.findIndex(
            c => c.id === settings.get_string('click-action'))));
        clickRow.connect('notify::selected', () => {
            const choice = clickChoices[clickRow.get_selected()];
            if (choice)
                settings.set_string('click-action', choice.id);
        });
        clickGroup.add(clickRow);
    }
}
