"use strict";

// Integrator requests for the nyx-ui host (work 3): app.openSurface sections,
// app.openExternal, app.minimize, settings.resetToDefaults and shortcut
// recording from a nyx-ui window.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const appDomain = require("../src/nyx-ui-app");
const settingsDomain = require("../src/nyx-ui-settings");
const { createNyxUiHost } = require("../src/nyx-ui-host");
const createShortcutRuntime = require("../src/shortcut-runtime");
const prefs = require("../src/prefs");

function capture(register, deps) {
  let handlers = null;
  register({ registerDomain: (name, h) => { handlers = h; } }, deps);
  return handlers;
}

function fakeHost({ open = [] } = {}) {
  const calls = [];
  const openIds = new Set(open);
  return {
    calls,
    open: (id, opts) => { calls.push(["open", id, opts]); openIds.add(id); },
    isOpen: (id) => openIds.has(id),
    send: (...args) => { calls.push(["send", ...args]); return true; },
    minimizeForSender: (sender) => { calls.push(["minimize", sender]); return true; },
    hideForSender: (sender) => { calls.push(["hide", sender]); return true; },
    resizeForSender: (sender, width, height) => { calls.push(["resize", sender, width, height]); return true; },
    closeForSender: () => true,
    getSurfaceForSender: () => "settings",
  };
}

function appHandlers(host, shell) {
  return capture(appDomain.register, { host, app: { getVersion: () => "1.0.0" }, shell });
}

test("app.openSurface without a section opens the surface as before", () => {
  const host = fakeHost();
  appHandlers(host).openSurface({ id: "gallery" });
  assert.deepEqual(host.calls, [["open", "gallery", undefined]]);
});

test("app.openSurface passes the section as ?section= to a new window", () => {
  const host = fakeHost();
  appHandlers(host).openSurface({ id: "settings", section: "ai-engine" });
  assert.deepEqual(host.calls, [["open", "settings", { query: { section: "ai-engine" } }]]);
});

test("app.openSurface on an open window focuses it and pushes app:section", () => {
  const host = fakeHost({ open: ["settings"] });
  appHandlers(host).openSurface({ id: "settings", section: "memory" });
  assert.deepEqual(host.calls, [
    ["open", "settings", undefined],
    ["send", "settings", "app", "section", { section: "memory" }],
  ]);
});

test("app.openSurface refuses a malformed section", () => {
  const host = fakeHost();
  const h = appHandlers(host);
  for (const section of ["../x", "AI", 3, "a b", "x".repeat(41)]) {
    assert.throws(() => h.openSurface({ id: "settings", section }), /invalid section/);
  }
  assert.deepEqual(host.calls, []);
});

test("app.openExternal opens https://github.com/ links only", async () => {
  const opened = [];
  const h = appHandlers(fakeHost(), { openExternal: async (url) => { opened.push(url); } });
  await h.openExternal({ url: "https://github.com/dwaipayan-g-6158/Nyx/releases" });
  assert.deepEqual(opened, ["https://github.com/dwaipayan-g-6158/Nyx/releases"]);
  for (const url of [
    "http://github.com/x",
    "https://github.com.evil.com/x",
    "https://github.com@evil.com/x",
    "https://user:pw@github.com/x",
    "https://github.com:8443/x",
    "https://gist.github.com/x",
    "file:///C:/Windows",
    "javascript:alert(1)",
    "",
    42,
  ]) {
    await assert.rejects(h.openExternal({ url }), /github\.com/, String(url));
  }
  await assert.rejects(h.openExternal(undefined), /github\.com/);
  assert.equal(opened.length, 1);
});

test("app.minimize minimizes the calling window", () => {
  const host = fakeHost();
  const sender = {};
  appHandlers(host).minimize(undefined, { sender });
  assert.deepEqual(host.calls, [["minimize", sender]]);
});

test("app.hide hides the calling window", () => {
  const host = fakeHost();
  const sender = {};
  appHandlers(host).hide(undefined, { sender });
  assert.deepEqual(host.calls, [["hide", sender]]);
});

test("app.setSize resizes the calling window, rounding and clamping the width to 200..1200 and the height to 64..1200", () => {
  const host = fakeHost();
  const sender = {};
  const h = appHandlers(host);
  h.setSize({ width: 360, height: 96.4 }, { sender });
  h.setSize({ width: 199, height: 1201 }, { sender });
  h.setSize({ width: -5, height: 99999 }, { sender });
  h.setSize({ width: 200, height: 1200 }, { sender });
  h.setSize({ width: 360, height: 10 }, { sender });
  assert.deepEqual(host.calls.slice(-1), [["resize", sender, 360, 64]], "the recording pill is short");
  host.calls.pop();
  assert.deepEqual(host.calls, [
    ["resize", sender, 360, 96],
    ["resize", sender, 200, 1200],
    ["resize", sender, 200, 1200],
    ["resize", sender, 200, 1200],
  ]);
});

test("app.setSize refuses a payload that is not two finite numbers", () => {
  const host = fakeHost();
  const h = appHandlers(host);
  const ctx = { sender: {} };
  for (const payload of [undefined, null, 5, {}, { width: 300 }, { height: 300 }, { width: "300", height: 300 }, { width: NaN, height: 300 }, { width: 300, height: Infinity }]) {
    assert.throws(() => h.setSize(payload, ctx), /app\.setSize needs/, JSON.stringify(payload));
  }
  assert.deepEqual(host.calls, []);
});

// --- host: send and minimizeForSender

class FakeWindow {
  constructor(options) {
    this.options = options;
    this.hidden = 0;
    this.handlers = {};
    this.sent = [];
    this.minimized = 0;
    this.destroyed = false;
    this.webContents = { send: (...args) => this.sent.push(args) };
  }
  on(name, fn) { (this.handlers[name] ||= []).push(fn); return this; }
  once(name, fn) { return this.on(name, fn); }
  loadFile() { return Promise.resolve(); }
  loadURL() { return Promise.resolve(); }
  focus() {}
  show() {}
  isVisible() { return true; }
  minimize() { this.minimized += 1; }
  hide() { this.hidden += 1; }
  setSize(width, height) { this.size = [width, height]; if (this.resizable === false) this.ignoredResize = true; }
  isResizable() { return this.resizable !== false; }
  setResizable(value) { this.resizable = value; }
  isDestroyed() { return this.destroyed; }
  destroy() { this.destroyed = true; for (const fn of this.handlers.closed || []) fn(); }
}

function realHost() {
  return createNyxUiHost({
    BrowserWindow: FakeWindow,
    screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
    distDir: path.join("C:", "ui-dist"),
    preloadPath: path.join("C:", "preload.js"),
    fs: { existsSync: () => true },
    setTimeoutFn: () => 1,
    clearTimeoutFn: () => {},
    platform: "linux",
    log: () => {},
  });
}

test("host.send pushes to one open surface only", () => {
  const host = realHost();
  const settings = host.open("settings");
  const chat = host.open("chat");
  assert.equal(host.send("settings", "app", "section", { section: "memory" }), true);
  assert.deepEqual(settings.sent, [["nyx-ui:event", "app", "section", { section: "memory" }]]);
  assert.deepEqual(chat.sent, []);
  assert.equal(host.send("palette", "app", "section", {}), false);
});

test("host.resizeForSender resizes the sender's window only", () => {
  const host = realHost();
  const win = host.open("call");
  const other = host.open("settings");
  assert.equal(host.resizeForSender(win.webContents, 360, 96), true);
  assert.deepEqual(win.size, [360, 96]);
  assert.equal(other.size, undefined);
  assert.equal(host.resizeForSender({}, 300, 300), false);
});

test("host.resizeForSender unlocks a window that is not resizable for the resize and locks it again", () => {
  const host = realHost();
  const win = host.open("call");
  win.resizable = false;
  assert.equal(host.resizeForSender(win.webContents, 360, 88), true);
  assert.deepEqual(win.size, [360, 88]);
  assert.equal(win.ignoredResize, undefined, "setSize ran while resizing was unlocked");
  assert.equal(win.isResizable(), false);
});

test("host.minimizeForSender minimizes the sender's window only", () => {
  const host = realHost();
  const win = host.open("settings");
  assert.equal(host.minimizeForSender(win.webContents), true);
  assert.equal(win.minimized, 1);
  assert.equal(host.minimizeForSender({}), false);
});

test("host.hideForSender hides the sender's window only", () => {
  const host = realHost();
  const win = host.open("settings");
  assert.equal(host.hideForSender(win.webContents), true);
  assert.equal(win.hidden, 1);
  assert.equal(host.hideForSender({}), false);
});

test("the call window keeps full speed while hidden to the tray; other surfaces keep the default", () => {
  const host = realHost();
  assert.equal(host.open("call").options.webPreferences.backgroundThrottling, false);
  assert.equal("backgroundThrottling" in host.open("settings").options.webPreferences, false);
});

// --- settings.resetToDefaults

function fakeController({ refuse } = {}) {
  const calls = [];
  return {
    calls,
    getSnapshot: () => ({}),
    applyUpdate: async (key, value) => {
      calls.push(["update", key, value]);
      return key === refuse ? { status: "error", message: "locked" } : { status: "ok" };
    },
    applyCommand: async (action, payload) => {
      calls.push(["command", action, payload]);
      return action === refuse ? { status: "error", message: "busy" } : { status: "ok" };
    },
  };
}

test("resetToDefaults writes each listed default, then the pet size and the shortcuts", async () => {
  const controller = fakeController();
  const h = capture(settingsDomain.register, { settingsController: controller });
  assert.deepEqual(await h.resetToDefaults(), { status: "ok" });
  const defaults = prefs.getDefaults();
  assert.deepEqual(controller.calls, [
    ...settingsDomain.RESET_PREF_KEYS.map((key) => ["update", key, defaults[key]]),
    ["command", "resizePet", defaults.size],
    ["command", "resetAllShortcuts", undefined],
  ]);
});

test("resetToDefaults leaves the profile, language, pet theme, onboarding and memory alone", () => {
  for (const key of settingsDomain.RESET_PREF_KEYS) assert.ok(prefs.SCHEMA_KEYS.includes(key), key);
  for (const key of ["nyxProfile", "nyxLowResource", "lang", "theme", "themeVariant", "nyxHistoryDays", "autoApproveAllPermissions"]) {
    assert.ok(!settingsDomain.RESET_PREF_KEYS.includes(key), key);
  }
});

test("resetToDefaults stops at the first refusal and says which key", async () => {
  const controller = fakeController({ refuse: "soundMuted" });
  const result = await settingsDomain.resetToDefaults(controller);
  assert.deepEqual(result, { status: "error", message: "locked", key: "soundMuted" });
  assert.ok(!controller.calls.some(([kind]) => kind === "command"));
  const failedCommand = await settingsDomain.resetToDefaults(fakeController({ refuse: "resizePet" }));
  assert.deepEqual(failedCommand, { status: "error", message: "busy", action: "resizePet" });
});

// --- shortcut recording from a nyx-ui window

function makeRuntime(accelerator = "CommandOrControl+Shift+Alt+P") {
  const registered = new Set([accelerator]);
  const log = [];
  let shortcuts = { togglePet: accelerator };
  const handler = () => {};
  const runtime = createShortcutRuntime({
    globalShortcut: {
      isRegistered: (a) => registered.has(a),
      unregister: (a) => { log.push(["unregister", a]); registered.delete(a); },
      register: (a) => { log.push(["register", a]); registered.add(a); return true; },
    },
    settingsController: { getSnapshot: () => ({ shortcuts }) },
    getSettingsWindow: () => null,
    shortcutHandlers: { togglePet: handler },
  });
  return { runtime, log, registered, setShortcuts: (next) => { shortcuts = next; } };
}

function fakeSender() {
  const listeners = {};
  return {
    once: (name, fn) => { (listeners[name] ||= []).push(fn); },
    emit: (name) => { for (const fn of listeners[name] || []) fn(); },
    count: (name) => (listeners[name] || []).length,
  };
}

test("settings.enter/exitShortcutRecording suspend and restore the global shortcut", () => {
  const { runtime, log, registered } = makeRuntime();
  const deps = { settingsController: fakeController() };
  const h = capture(settingsDomain.register, deps);
  const sender = fakeSender();
  assert.deepEqual(h.enterShortcutRecording({ actionId: "togglePet" }, { sender }), { status: "error", message: "shortcuts are not ready" });
  deps.shortcutRuntime = runtime;
  assert.deepEqual(h.enterShortcutRecording({ actionId: "togglePet" }, { sender }), { status: "ok" });
  assert.equal(registered.size, 0);
  // Another window's exit does not end this recording.
  h.exitShortcutRecording(undefined, { sender: fakeSender() });
  assert.equal(registered.size, 0);
  assert.deepEqual(h.exitShortcutRecording(undefined, { sender }), { status: "ok" });
  assert.deepEqual(log, [["unregister", "CommandOrControl+Shift+Alt+P"], ["register", "CommandOrControl+Shift+Alt+P"]]);
  assert.equal(h.enterShortcutRecording({ actionId: "nope" }, { sender }).status, "error");
});

test("closing the recording window restores the shortcut; a changed binding is not re-registered", () => {
  const { runtime, log, setShortcuts } = makeRuntime();
  const h = capture(settingsDomain.register, { settingsController: fakeController(), shortcutRuntime: runtime });
  const sender = fakeSender();
  h.enterShortcutRecording("togglePet", { sender });
  h.enterShortcutRecording("togglePet", { sender });
  assert.equal(sender.count("destroyed"), 1);
  sender.emit("destroyed");
  assert.deepEqual(log.map(([kind]) => kind), ["unregister", "register", "unregister", "register"]);

  const other = makeRuntime();
  const h2 = capture(settingsDomain.register, { settingsController: fakeController(), shortcutRuntime: other.runtime });
  h2.enterShortcutRecording("togglePet", { sender: fakeSender() });
  other.setShortcuts({ togglePet: "CommandOrControl+Shift+Alt+Q" });
  other.runtime.resumeFromRecording();
  assert.deepEqual(other.log, [["unregister", "CommandOrControl+Shift+Alt+P"]]);
});

test("settings.getShortcutFailures reads the runtime's failures", () => {
  const { runtime } = makeRuntime();
  const deps = { settingsController: fakeController() };
  const h = capture(settingsDomain.register, deps);
  assert.deepEqual(h.getShortcutFailures(), {});
  deps.shortcutRuntime = runtime;
  runtime.reportFailure("togglePet", "system conflict");
  assert.deepEqual(h.getShortcutFailures(), { togglePet: "system conflict" });
});
