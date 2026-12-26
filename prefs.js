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

import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

const ACTIONS = [
    { id: 'minimize', label: 'Minimiser (normal)' },
    { id: 'tray', label: 'Réduire dans le tray' },
    { id: 'close', label: 'Fermer la fenêtre' },
];

function rgbaToHex(rgba) {
    const c = v => Math.max(0, Math.min(255, Math.round(v * 255)))
        .toString(16).padStart(2, '0');
    return `#${c(rgba.red)}${c(rgba.green)}${c(rgba.blue)}`;
}

export default class VscodiumTrayPrefs extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();

        const page = new Adw.PreferencesPage({
            title: 'Général',
            icon_name: 'preferences-desktop-display-symbolic',
        });
        window.add(page);

        const group = new Adw.PreferencesGroup({
            title: 'Icône dans la barre du haut',
            description: 'Taille et couleur de l’icône VSCodium. Les changements s’appliquent immédiatement.',
        });
        page.add(group);

        const sizeRow = new Adw.SpinRow({
            title: 'Taille de l’icône',
            subtitle: 'Hauteur en pixels (16 = taille par défaut de la barre)',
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

        const colorSwitch = new Adw.SwitchRow({
            title: 'Couleur personnalisée',
            subtitle: 'Utiliser une couleur fixe au lieu de la couleur du thème',
        });
        settings.bind('icon-color-enabled', colorSwitch, 'active',
            Gio.SettingsBindFlags.DEFAULT);
        group.add(colorSwitch);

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
            title: 'Couleur de l’icône',
            subtitle: 'Utilisée quand « Couleur personnalisée » est activée',
        });
        colorRow.add_suffix(colorButton);
        colorRow.set_activatable_widget(colorButton);
        group.add(colorRow);

        settings.bind('icon-color-enabled', colorRow, 'sensitive',
            Gio.SettingsBindFlags.GET);

        const menuGroup = new Adw.PreferencesGroup({
            title: 'Menu du tray',
            description: 'Le bouton « Fermer VSCodium » du menu ferme toujours VSCodium. ' +
                '« Réduire dans le tray » réduit toujours dans le tray ; tu peux seulement choisir de l’afficher ou non. ' +
                'Quand toutes les fenêtres sont dans le tray, cette entrée devient « Restaurer depuis le tray ».',
        });
        page.add(menuGroup);

        const traySwitch = new Adw.SwitchRow({
            title: 'Afficher « Réduire dans le tray »',
            subtitle: 'Affiche l’entrée dans le menu du tray (elle devient « Restaurer depuis le tray » quand VSCodium y est réduit)',
        });
        settings.bind('show-tray-button', traySwitch, 'active',
            Gio.SettingsBindFlags.DEFAULT);
        menuGroup.add(traySwitch);

        const windowGroup = new Adw.PreferencesGroup({
            title: 'Bouton minimiser de la fenêtre VSCodium',
            description: 'Comportement quand une fenêtre VSCodium est minimisée (bouton de sa barre de titre ou raccourci). ' +
                'Le bouton Fermer (croix) de la fenêtre VSCodium ne peut pas être réassigné sous Wayland : ' +
                'c’est l’application elle-même qui ferme sa fenêtre.',
        });
        page.add(windowGroup);

        const model = new Gtk.StringList();
        for (const a of ACTIONS)
            model.append(a.label);
        const minimizeRow = new Adw.ComboRow({
            title: 'Quand une fenêtre VSCodium est minimisée',
            model,
        });
        minimizeRow.set_selected(Math.max(0, ACTIONS.findIndex(
            a => a.id === settings.get_string('window-minimize-action'))));
        minimizeRow.connect('notify::selected', () => {
            const choice = ACTIONS[minimizeRow.get_selected()];
            if (choice)
                settings.set_string('window-minimize-action', choice.id);
        });
        windowGroup.add(minimizeRow);

        const clickGroup = new Adw.PreferencesGroup({
            title: 'Clic sur l’icône',
            description: 'Le clic droit ouvre toujours le menu. Choisis ce que fait le clic gauche sur l’icône du tray.',
        });
        page.add(clickGroup);

        const clickChoices = [
            { id: 'single', label: 'Simple clic : réduire / restaurer dans le tray' },
            { id: 'double', label: 'Double-clic : réduire / restaurer (simple clic : menu)' },
            { id: 'none', label: 'Aucun (simple clic : menu)' },
        ];
        const clickModel = new Gtk.StringList();
        for (const c of clickChoices)
            clickModel.append(c.label);
        const clickRow = new Adw.ComboRow({
            title: 'Clic gauche sur l’icône',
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

        const tabsGroup = new Adw.PreferencesGroup({
            title: 'Onglets éditeur',
            description: 'Le sous-menu « Onglets VSCodium » du menu du tray liste les onglets éditeur ouverts ' +
                '(fichiers, sessions OpenChamber…) et permet de choisir celui à ouvrir. ' +
                'Il nécessite l’extension compagnon « VSCodium Tray Bridge » installée et active dans VSCodium.',
        });
        page.add(tabsGroup);
    }
}
