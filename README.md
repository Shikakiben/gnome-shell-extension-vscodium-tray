# VSCodium Tray — GNOME Shell extension

**English** | [Français](#francais)

<details name="screenshots" open>
  <summary><b>1/2 · Preferences</b></summary>

  <img src="screenshots/preferences.png" alt="Preferences" width="690">

</details>
<details name="screenshots">
  <summary><b>2/2 · Tray menu</b></summary>

  <img src="screenshots/tray-menu.png" alt="Tray menu" width="608">

</details>

<a id="english"></a>
## English

GNOME Shell 51 (Wayland) extension that adds a **tray icon for VSCodium** in
the top bar, next to the AppIndicator icons.

VSCodium is an Electron app with no tray icon of its own; this extension
watches the VSCodium windows (what GNOME sees of them) and drives them from
the Shell.

### Features

- Top bar icon (same box and compact style as the AppIndicator icons), shown
  only while a VSCodium window exists.
- Tray menu:
  - window list (click = activate / un-minimize);
  - **Minimize to tray** (same entry becomes **Restore from tray** when all
    VSCodium windows are in the tray) — can be shown or hidden;
  - **New window**;
  - **Settings…**;
  - **Close VSCodium** (always closes all VSCodium windows).
- Minimize to tray: the window is minimized and hidden from the activities
  overview, dash and Alt-Tab while VSCodium stays alive; restoring brings it
  back.
- Window minimize button / shortcut: configurable (minimize normally,
  minimize to tray, close the window).
- Left click on the icon: configurable (single click = toggle
  minimize-to-tray / restore, double click = same while single click opens
  the menu, none = menu). Right click always opens the menu.
- Preferences: icon size and icon style (original colored VSCodium icon,
  symbolic icon in the theme color, or symbolic icon with a custom color),
  show/hide the minimize-to-tray entry, window minimize action, click action.
- No background process, no `.desktop` or AppImage modification.

### Requirements

- GNOME Shell 51 on Wayland.

### Installation

#### Option 1 — release zip

Download the zip from the latest
[release](https://github.com/Shikakiben/gnome-shell-extension-vscodium-tray/releases),
then:

```bash
gnome-extensions install --force vscodium-tray@shikakiben.github.io.shell-extension.zip
# log out and back in, then:
gnome-extensions enable vscodium-tray@shikakiben.github.io
```

#### Option 2 — git clone

```bash
git clone https://github.com/Shikakiben/gnome-shell-extension-vscodium-tray.git /tmp/vscodium-tray
cd /tmp/vscodium-tray
gnome-extensions pack --force \
  --schema=schemas/org.gnome.shell.extensions.vscodium-tray.gschema.xml \
  --extra-source=icons --podir=po --gettext-domain=vscodium-tray -o /tmp .
gnome-extensions install --force /tmp/vscodium-tray@shikakiben.github.io.shell-extension.zip
# log out and back in, then:
gnome-extensions enable vscodium-tray@shikakiben.github.io
```

GNOME only loads extension code at login: after every update, log out and
back in.

### Translations

The interface is written in English and translated to French according to the
system language (`po/fr.po` → `locale/fr/LC_MESSAGES/vscodium-tray.mo`, built
by the release workflow; `metadata.json` declares `gettext-domain`).

### Known limitations

- GNOME / Wayland only (not COSMIC/KDE).
- The window **Close (X)** button cannot be reassigned under Wayland: the
  application itself closes its window. Only the minimize button/shortcut and
  the tray menu actions are configurable.
- The icon only exists while a VSCodium window exists; closing the last
  window quits VSCodium (and removes the icon).

### Uninstall

```bash
gnome-extensions disable vscodium-tray@shikakiben.github.io
rm -rf ~/.local/share/gnome-shell/extensions/vscodium-tray@shikakiben.github.io
```

### Credits

- Official colored VSCodium logo (`icons/vscodium.svg`, from the VSCodium
  AppImage); symbolic variant (`icons/vscodium-symbolic.svg`) from the
  official VSCodium icon path.
- GNOME Shell panel API (`PanelMenu.Button`, `PopupMenu`).

### License

GPL-3.0 — see [LICENSE](LICENSE).

---

<a id="francais"></a>
## Français

[English](#english)

Extension GNOME Shell 51 (Wayland) qui ajoute une **icône de tray pour
VSCodium** dans la barre du haut, à côté des icônes AppIndicator.

VSCodium est une application Electron sans icône de tray ; l'extension
surveille les fenêtres VSCodium (ce que GNOME en voit) et les pilote depuis
le Shell.

### Fonctionnalités

- Icône dans la barre du haut (même boîte et même style compact que les
  icônes AppIndicator), affichée seulement tant qu'une fenêtre VSCodium
  existe.
- Menu du tray :
  - liste des fenêtres (clic = activer / dé-minimiser) ;
  - **Réduire dans le tray** (la même entrée devient **Restaurer depuis le
    tray** quand toutes les fenêtres VSCodium y sont) — affichable ou non ;
  - **Nouvelle fenêtre** ;
  - **Paramètres…** ;
  - **Fermer VSCodium** (ferme toujours toutes les fenêtres VSCodium).
- Réduire dans le tray : la fenêtre est minimisée et retirée de la vue
  d'ensemble, du dash et de l'Alt-Tab pendant que VSCodium reste vivant ;
  restaurer la ramène.
- Bouton minimiser de la fenêtre / raccourci : configurable (minimiser
  normalement, réduire dans le tray, fermer la fenêtre).
- Clic gauche sur l'icône : configurable (simple clic = basculer
  réduire/restaurer dans le tray, double-clic = idem avec simple clic = menu,
  aucun = menu). Le clic droit ouvre toujours le menu.
- Préférences : taille de l'icône et style d'icône (icône VSCodium d'origine
  avec ses couleurs, icône symbolique couleur du thème, ou icône symbolique
  avec couleur personnalisée), afficher/masquer l'entrée réduire dans le
  tray, action du bouton minimiser, action du clic.
- Aucun processus en arrière-plan, aucune modification du `.desktop` ni de
  l'AppImage.

### Besoins

- GNOME Shell 51 sous Wayland.

### Installation

#### Option 1 — zip de la release

Télécharger le zip depuis la dernière
[release](https://github.com/Shikakiben/gnome-shell-extension-vscodium-tray/releases),
puis :

```bash
gnome-extensions install --force vscodium-tray@shikakiben.github.io.shell-extension.zip
# se reconnecter, puis :
gnome-extensions enable vscodium-tray@shikakiben.github.io
```

#### Option 2 — git clone

```bash
git clone https://github.com/Shikakiben/gnome-shell-extension-vscodium-tray.git /tmp/vscodium-tray
cd /tmp/vscodium-tray
gnome-extensions pack --force \
  --schema=schemas/org.gnome.shell.extensions.vscodium-tray.gschema.xml \
  --extra-source=icons --podir=po --gettext-domain=vscodium-tray -o /tmp .
gnome-extensions install --force /tmp/vscodium-tray@shikakiben.github.io.shell-extension.zip
# se reconnecter, puis :
gnome-extensions enable vscodium-tray@shikakiben.github.io
```

GNOME ne charge le code des extensions qu'à la connexion : après chaque mise
à jour, se déconnecter et se reconnecter.

### Traductions

L'interface est écrite en anglais et traduite en français selon la langue du
système (`po/fr.po` → `locale/fr/LC_MESSAGES/vscodium-tray.mo`, compilé par le
workflow de release ; `metadata.json` déclare `gettext-domain`).

### Limites connues

- GNOME / Wayland uniquement (pas COSMIC/KDE).
- Le bouton **Fermer (croix)** de la fenêtre VSCodium ne peut pas être
  réassigné sous Wayland : c'est l'application elle-même qui ferme sa
  fenêtre. Seuls le bouton minimiser/raccourci et les actions du menu tray
  sont configurables.
- L'icône n'existe que tant qu'une fenêtre VSCodium existe ; fermer la
  dernière fenêtre quitte VSCodium (et retire l'icône).

### Désinstallation

```bash
gnome-extensions disable vscodium-tray@shikakiben.github.io
rm -rf ~/.local/share/gnome-shell/extensions/vscodium-tray@shikakiben.github.io
```

### Crédits

- Tracé du logo VSCodium issu de l'icône officielle VSCodium, utilisé comme
  SVG symbolique.
- API du panneau GNOME Shell (`PanelMenu.Button`, `PopupMenu`).

### Licence

GPL-3.0 — voir [LICENSE](LICENSE).
