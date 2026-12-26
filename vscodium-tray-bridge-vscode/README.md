# VSCodium Tray Bridge

Companion extension for the GNOME Shell extension **VSCodium Tray**
(`vscodium-tray@shikakiben.github.io`).

It exposes the editor tabs open in each VSCodium window (files, custom
editors, OpenChamber session tabs, …) to the GNOME extension and focuses a
tab chosen from the tray menu.

- Writes `$XDG_RUNTIME_DIR/vscodium-tray-bridge/state-<pid>.json` whenever
  tabs change (`vscode.window.tabGroups.all`);
- watches `cmd-<pid>-*.json` in the same directory and focuses the requested
  tab (`showTextDocument`, `vscode.openWith`, fallback
  `workbench.action.openEditorAtIndex` for webview tabs);
- no dependency, no network access, no background daemon.

## Build / install locally

```bash
python3 build_vsix.py
codium --install-extension vscodium-tray-bridge-0.1.0.vsix
```

Reload the VSCodium windows (or restart VSCodium) after installation.

Uninstall: `codium --uninstall-extension shikakiben.vscodium-tray-bridge`.
