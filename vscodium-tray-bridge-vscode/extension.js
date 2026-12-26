/* VSCodium Tray Bridge — companion extension for the GNOME Shell extension
 * "VSCodium Tray" (vscodium-tray@shikakiben.github.io).
 *
 * Copyright (C) 2026 Shikakiben and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Runs in each VSCodium window's extension host:
 * - writes $XDG_RUNTIME_DIR/vscodium-tray-bridge/state-<extHostPid>.json with
 *   the open editor tabs (vscode.window.tabGroups.all) whenever they change;
 * - polls/watches that directory for cmd-<extHostPid>-*.json files written by
 *   the GNOME extension and focuses the requested tab.
 *
 * No network, no external dependency.
 */

const vscode = require("vscode");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const DIR_NAME = "vscodium-tray-bridge";
const WRITE_DEBOUNCE_MS = 80;
const POLL_MS = 800;

let state = null;

function runtimeDir() {
  let base = process.env.XDG_RUNTIME_DIR;
  if (!base) {
    try {
      base = `/run/user/${process.getuid()}`;
    } catch {
      base = os.tmpdir();
    }
  }
  const dir = path.join(base, DIR_NAME);
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  } catch {
    // ignore
  }
  return dir;
}

function describeInput(input) {
  const V = vscode;
  if (V.TabInputText && input instanceof V.TabInputText)
    return { kind: "text", uri: input.uri.toString() };
  if (V.TabInputTextDiff && input instanceof V.TabInputTextDiff)
    return {
      kind: "textDiff",
      uri: input.modified.toString(),
      original: input.original.toString(),
    };
  if (V.TabInputCustom && input instanceof V.TabInputCustom)
    return {
      kind: "custom",
      uri: input.uri.toString(),
      viewType: input.viewType,
    };
  if (V.TabInputNotebook && input instanceof V.TabInputNotebook)
    return {
      kind: "notebook",
      uri: input.uri.toString(),
      viewType: input.notebookType,
    };
  if (V.TabInputNotebookDiff && input instanceof V.TabInputNotebookDiff)
    return {
      kind: "notebookDiff",
      uri: input.modified?.toString?.() ?? "",
    };
  if (V.TabInputWebview && input instanceof V.TabInputWebview)
    return { kind: "webview", viewType: input.viewType || "" };
  if (V.TabInputTerminal && input instanceof V.TabInputTerminal)
    return { kind: "terminal" };
  return { kind: "other" };
}

function buildState() {
  const tabGroups = vscode.window.tabGroups;
  const groups = tabGroups?.all ?? [];
  const tabs = [];
  groups.forEach((group, groupIndex) => {
    group.tabs.forEach((tab, index) => {
      const info = describeInput(tab.input);
      tabs.push({
        group: groupIndex,
        viewColumn: group.viewColumn,
        index,
        label: tab.label,
        active: !!tab.isActive,
        dirty: !!tab.isDirty,
        ...info,
      });
    });
  });
  return {
    version: 1,
    extPid: process.pid,
    vscodePid: Number(process.env.VSCODE_PID) || null,
    workspace: vscode.workspace.name || "",
    folders: (vscode.workspace.workspaceFolders || []).map((f) => ({
      name: f.name,
      path: f.uri.fsPath,
    })),
    activeLabel: tabGroups?.activeTabGroup?.activeTab?.label || "",
    updated: Date.now(),
    tabs,
  };
}

function writeState() {
  if (!state) return;
  try {
    const tmp = `${state.statePath}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(buildState()), { mode: 0o600 });
    fs.renameSync(tmp, state.statePath);
  } catch (e) {
    console.error("[vscodium-tray-bridge] state write failed:", e && e.message);
  }
}

function scheduleWrite() {
  if (!state || state.timer) return;
  state.timer = setTimeout(() => {
    if (!state) return;
    state.timer = null;
    writeState();
  }, WRITE_DEBOUNCE_MS);
}

function findTab(cmd) {
  const groups = vscode.window.tabGroups?.all ?? [];
  if (!groups.length) return null;

  const matchInput = (tab) => {
    const info = describeInput(tab.input);
    if (cmd.uri && info.uri && info.uri === cmd.uri) return true;
    return false;
  };

  let group = Number.isInteger(cmd.viewColumn)
    ? groups.find((g) => g.viewColumn === cmd.viewColumn)
    : undefined;
  if (group && Number.isInteger(cmd.index)) {
    let tab = group.tabs[cmd.index];
    if (tab) {
      const info = describeInput(tab.input);
      const sameUri = !cmd.uri || !info.uri || info.uri === cmd.uri;
      const sameLabel = !cmd.label || tab.label === cmd.label;
      if (sameUri && sameLabel) {
        const tabIndex = group.tabs.indexOf(tab);
        return { group, tab, index: tabIndex };
      }
    }
  }

  // Index/label changed since the menu was built: search by URI then label.
  if (cmd.uri) {
    for (const g of groups) {
      for (const tab of g.tabs) {
        if (matchInput(tab))
          return { group: g, tab, index: g.tabs.indexOf(tab) };
      }
    }
  }
  if (cmd.label) {
    for (const g of groups) {
      for (const tab of g.tabs) {
        if (tab.label === cmd.label)
          return { group: g, tab, index: g.tabs.indexOf(tab) };
      }
    }
  }
  return null;
}

async function focusTab(cmd) {
  const found = findTab(cmd);
  if (!found) return;
  const { group, tab, index } = found;
  const input = tab.input;
  const viewColumn = group.viewColumn;
  const opts = { viewColumn, preserveFocus: false, preview: false };
  const V = vscode;

  try {
    if (V.TabInputText && input instanceof V.TabInputText) {
      await vscode.window.showTextDocument(input.uri, opts);
      return;
    }
    if (V.TabInputTextDiff && input instanceof V.TabInputTextDiff) {
      await vscode.commands.executeCommand("vscode.diff",
        input.original, input.modified, tab.label, opts);
      return;
    }
    if (V.TabInputCustom && input instanceof V.TabInputCustom) {
      // Same call OpenChamber uses to reveal a session tab.
      await vscode.commands.executeCommand("vscode.openWith",
        input.uri, input.viewType, opts);
      return;
    }
    if (V.TabInputNotebook && input instanceof V.TabInputNotebook) {
      await vscode.commands.executeCommand("vscode.openWith",
        input.uri, input.notebookType, opts);
      return;
    }
  } catch (e) {
    console.error("[vscodium-tray-bridge] activate tab failed:", e && e.message);
  }

  // Fallback for webview/terminal/diff tabs: focus the group if needed, then
  // open the tab by its index in the active group.
  try {
    const groups = vscode.window.tabGroups.all;
    const groupIndex = groups.indexOf(group);
    if (!group.isActive) {
      const focusCommands = [
        "workbench.action.focusFirstEditorGroup",
        "workbench.action.focusSecondEditorGroup",
        "workbench.action.focusThirdEditorGroup",
      ];
      if (focusCommands[groupIndex])
        await vscode.commands.executeCommand(focusCommands[groupIndex]);
    }
    const active = vscode.window.tabGroups.activeTabGroup;
    if (active && active.viewColumn === group.viewColumn)
      await vscode.commands.executeCommand("workbench.action.openEditorAtIndex", index);
  } catch (e) {
    console.error("[vscodium-tray-bridge] fallback activate failed:", e && e.message);
  }
}

async function handleCommand(cmd) {
  if (!cmd || typeof cmd !== "object") return;
  if (cmd.type === "focus-tab")
    await focusTab(cmd);
}

function processCommands() {
  if (!state) return;
  let names;
  try {
    names = fs.readdirSync(state.dir);
  } catch {
    return;
  }
  const prefix = `cmd-${process.pid}-`;
  for (const name of names) {
    if (!name.startsWith(prefix) || !name.endsWith(".json")) continue;
    const full = path.join(state.dir, name);
    let raw;
    try {
      raw = fs.readFileSync(full, "utf8");
    } catch {
      continue;
    }
    let cmd = null;
    try {
      cmd = JSON.parse(raw);
    } catch {
      // Possibly read while the writer is still writing: retry on next scan,
      // but discard very old invalid files.
      try {
        const age = Date.now() - fs.statSync(full).mtimeMs;
        if (age > 5000) fs.unlinkSync(full);
      } catch {
        // ignore
      }
      continue;
    }
    try {
      fs.unlinkSync(full);
    } catch {
      // ignore
    }
    handleCommand(cmd).catch((e) =>
      console.error("[vscodium-tray-bridge] command failed:", e && e.message));
  }
}

function cleanup() {
  if (!state) return;
  const s = state;
  state = null;
  if (s.timer) clearTimeout(s.timer);
  if (s.poll) clearInterval(s.poll);
  for (const d of s.disposables) {
    try {
      d?.dispose?.();
    } catch {
      // ignore
    }
  }
  try {
    s.watcher?.close?.();
  } catch {
    // ignore
  }
  for (const p of [s.statePath, `${s.statePath}.tmp-${process.pid}`]) {
    try {
      fs.unlinkSync(p);
    } catch {
      // ignore
    }
  }
}

function activate(context) {
  cleanup();
  const dir = runtimeDir();
  const id = process.pid;
  const statePath = path.join(dir, `state-${id}.json`);
  state = {
    dir,
    statePath,
    timer: null,
    poll: null,
    watcher: null,
    disposables: [],
  };

  writeState();

  const tg = vscode.window.tabGroups;
  if (tg?.onDidChangeTabs) state.disposables.push(tg.onDidChangeTabs(scheduleWrite));
  if (tg?.onDidChangeTabGroups) state.disposables.push(tg.onDidChangeTabGroups(scheduleWrite));
  if (vscode.window.onDidChangeActiveTextEditor)
    state.disposables.push(vscode.window.onDidChangeActiveTextEditor(scheduleWrite));
  if (vscode.window.onDidChangeActiveNotebookEditor)
    state.disposables.push(vscode.window.onDidChangeActiveNotebookEditor(scheduleWrite));
  if (vscode.window.onDidChangeWindowState)
    state.disposables.push(vscode.window.onDidChangeWindowState(scheduleWrite));

  try {
    state.watcher = fs.watch(dir, (_event, filename) => {
      const name = filename ? String(filename) : "";
      if (name.startsWith(`cmd-${id}-`)) processCommands();
    });
    state.watcher.on("error", () => {});
  } catch {
    // polling below still works
  }
  state.poll = setInterval(processCommands, POLL_MS);
  processCommands();

  context.subscriptions.push({ dispose: cleanup });
}

function deactivate() {
  cleanup();
}

module.exports = { activate, deactivate };
