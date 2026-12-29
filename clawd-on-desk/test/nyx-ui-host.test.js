"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { createNyxUiHost, pickMaterial, placeNextToPet } = require("../src/nyx-ui-host");

class FakeBrowserWindow {
  constructor(options) {
    this.options = options;
    this.handlers = {};
    this.loads = [];
    this.focusCount = 0;
    this.shown = false;
    this.destroyed = false;
    this.sent = [];
    this.webContents = { send: (...args) => this.sent.push(args) };
    FakeBrowserWindow.instances.push(this);
  }
  on(name, fn) { (this.handlers[name] ||= []).push(fn); return this; }
  once(name, fn) { return this.on(name, fn); }
  emit(name, ...args) { for (const fn of this.handlers[name] || []) fn(...args); }
  loadFile(file, opts) { this.loads.push({ file, opts }); return FakeBrowserWindow.loadResult(this); }
  loadURL(url) { this.loads.push({ url }); return FakeBrowserWindow.loadResult(this); }
  focus() { this.focusCount += 1; }
  isMinimized() { return this.minimized === true; }
  restore() { this.minimized = false; this.restored = (this.restored || 0) + 1; }
  removeMenu() { this.menuRemoved = true; }
  show() { this.shown = true; }
  isVisible() { return this.shown; }
  isDestroyed() { return this.destroyed; }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.emit("closed");
  }
}
FakeBrowserWindow.instances = [];
FakeBrowserWindow.loadResult = () => Promise.resolve();

function fakeTimers() {
  const timers = new Map();
  let next = 1;
  return {
    setTimeoutFn: (fn, ms) => { const id = next++; timers.set(id, { fn, ms }); return id; },
    clearTimeoutFn: id => { timers.delete(id); },
    pending: () => [...timers.values()],
    runAll: () => { const list = [...timers.entries()]; timers.clear(); for (const [, t] of list) t.fn(); },
  };
}

const distDir = path.join("C:", "app", "ui-dist");
const preloadPath = path.join("C:", "app", "src", "preload-nyx-ui.js");
const workArea = { x: 0, y: 0, width: 1920, height: 1040 };

function makeHost(overrides = {}) {
  FakeBrowserWindow.instances = [];
  FakeBrowserWindow.loadResult = () => Promise.resolve();
  const timers = fakeTimers();
  const logs = [];
  const host = createNyxUiHost({
    app: { getVersion: () => "0.19.2" },
    BrowserWindow: FakeBrowserWindow,
    screen: {
      getPrimaryDisplay: () => ({ workArea }),
      getDisplayMatching: () => ({ workArea }),
      getDisplayNearestPoint: () => ({ workArea }),
      getCursorScreenPoint: () => ({ x: 100, y: 100 }),
    },
    nativeTheme: { shouldUseDarkColors: true },
    getPetBounds: () => ({ x: 1500, y: 700, width: 200, height: 200 }),
    distDir,
    preloadPath,
    fs: { existsSync: () => true },
    setTimeoutFn: timers.setTimeoutFn,
    clearTimeoutFn: timers.clearTimeoutFn,
    osRelease: "10.0.26200",
    platform: "win32",
    log: (...args) => logs.push(args.join(" ")),
    ...overrides,
  });
  return { host, timers, logs };
}

test("a showInactive surface is shown without taking focus", () => {
  const def = { width: 360, height: 220, frame: false, transparent: false, alwaysOnTop: true, anchor: "pet", idleCloseMs: 1000, material: "none", showInactive: true };
  const { host } = makeHost({ getSurface: () => def });
  const win = host.open("meeting");
  win.showInactive = () => { win.inactive = true; };
  win.emit("ready-to-show");
  assert.equal(win.inactive, true);
  assert.equal(win.shown, false);
  assert.equal(win.focusCount, 0);
});

test("open creates one isolated window and loads host.html with the surface query", () => {
  const { host } = makeHost();
  const win = host.open("hello");
  assert.equal(FakeBrowserWindow.instances.length, 1);
  const { webPreferences } = win.options;
  assert.equal(webPreferences.preload, preloadPath);
  assert.equal(webPreferences.contextIsolation, true);
  assert.equal(webPreferences.nodeIntegration, false);
  assert.equal(win.options.width, 420);
  assert.equal(win.options.height, 300);
  assert.equal(win.options.frame, true);
  assert.equal(win.options.transparent, false);
  assert.equal(win.options.alwaysOnTop, false);
  assert.equal(win.options.skipTaskbar, false);
  assert.equal(win.options.show, false);
  assert.equal(win.options.backgroundMaterial, "none");
  assert.deepEqual(win.loads, [{ file: path.join(distDir, "host.html"), opts: { query: { surface: "hello" } } }]);
  assert.equal(win.shown, false);
  win.emit("ready-to-show");
  assert.equal(win.shown, true);
  assert.equal(host.isOpen("hello"), true);
});

test("a window loses Electron's default File, Edit, View, Window and Help menu bar", () => {
  const { host } = makeHost();
  const win = host.open("hello");
  assert.equal(win.menuRemoved, true);
});

test("a window class without removeMenu (macOS keeps one menu bar for the app) still opens", () => {
  class MacWindow extends FakeBrowserWindow {}
  MacWindow.prototype.removeMenu = undefined;
  const { host } = makeHost({ BrowserWindow: MacWindow });
  const win = host.open("hello");
  assert.equal(win.menuRemoved, undefined);
  assert.equal(host.isOpen("hello"), true);
});

test("center anchor centres the window in the primary work area", () => {
  const { host } = makeHost();
  const win = host.open("hello");
  assert.equal(win.options.x, (1920 - 420) / 2);
  assert.equal(win.options.y, (1040 - 300) / 2);
});

test("open passes extra query values but keeps the surface id", () => {
  const { host } = makeHost();
  const win = host.open("hello", { query: { tab: "x", surface: "evil" } });
  assert.deepEqual(win.loads[0].opts, { query: { tab: "x", surface: "hello" } });
});

test("a second open returns the same window and focuses it once", () => {
  const { host } = makeHost();
  const first = host.open("hello");
  const second = host.open("hello");
  assert.equal(first, second);
  assert.equal(FakeBrowserWindow.instances.length, 1);
  assert.equal(first.focusCount, 1);
});

test("a second open restores a minimized window before it focuses it", () => {
  const { host } = makeHost();
  const win = host.open("chat");
  win.emit("ready-to-show");
  win.minimized = true;
  host.open("chat");
  assert.equal(win.restored, 1);
  assert.equal(win.minimized, false);
  host.open("chat");
  assert.equal(win.restored, 1);
});

test("the overlays that belong to the pet stay out of the taskbar and the windows the owner keeps open do not", () => {
  const overlays = ["chat", "palette", "radial", "dropcard", "call"];
  const windows = ["hello", "settings", "onboarding", "gallery", "brief", "reminders"];
  for (const id of overlays) {
    const { host } = makeHost();
    assert.equal(host.open(id).options.skipTaskbar, true, id);
  }
  for (const id of windows) {
    const { host } = makeHost();
    assert.equal(host.open(id).options.skipTaskbar, false, id);
  }
});

test("liveWindows lists the open windows with their surface definitions, not the closed ones", () => {
  const { host } = makeHost();
  assert.deepEqual(host.liveWindows(), []);
  const chat = host.open("chat");
  host.open("hello");
  const live = host.liveWindows();
  assert.deepEqual(live.map((entry) => entry.id).sort(), ["chat", "hello"]);
  assert.equal(live.find((entry) => entry.id === "chat").win, chat);
  assert.equal(live.find((entry) => entry.id === "chat").def.skipTaskbar, true);
  host.close("chat", { immediate: true });
  assert.deepEqual(host.liveWindows().map((entry) => entry.id), ["hello"]);
});

test("open of an unknown surface throws", () => {
  const { host } = makeHost();
  assert.throws(() => host.open("nope"), /unknown surface/);
  assert.throws(() => host.open("__proto__"), /unknown surface/);
  assert.equal(FakeBrowserWindow.instances.length, 0);
});

test("a missing bundle loads a visible build-missing page and logs it", () => {
  const { host, logs } = makeHost({ fs: { existsSync: () => false } });
  const win = host.open("hello");
  assert.equal(win.loads.length, 1);
  assert.match(win.loads[0].url, /^data:text\/html/);
  assert.match(decodeURIComponent(win.loads[0].url), /npm run build:ui/);
  assert.ok(logs.some(line => /host\.html/.test(line)), "logs the missing bundle");
});

test("the idle timer destroys a blurred or hidden window after idleCloseMs", () => {
  for (const idleEvent of ["blur", "hide"]) {
    const { host, timers } = makeHost();
    const win = host.open("hello");
    win.emit("focus");
    assert.equal(timers.pending().length, 0);
    win.emit(idleEvent);
    assert.deepEqual(timers.pending().map(t => t.ms), [180000]);
    timers.runAll();
    assert.equal(win.destroyed, true);
    assert.equal(host.isOpen("hello"), false);
  }
});

test("focus clears the idle timer and blur restarts it", () => {
  const { host, timers } = makeHost();
  const win = host.open("hello");
  win.emit("blur");
  win.emit("focus");
  assert.equal(timers.pending().length, 0);
  win.emit("blur");
  win.emit("blur");
  assert.equal(timers.pending().length, 1);
});

test("a window that never gets focus still closes after idleCloseMs", () => {
  const { host, timers } = makeHost();
  const win = host.open("hello");
  assert.deepEqual(timers.pending().map(t => t.ms), [180000]);
  timers.runAll();
  assert.equal(win.destroyed, true);
  assert.equal(host.isOpen("hello"), false);
});

test("closeIdle destroys blurred or hidden windows now and returns the count", () => {
  const { host, timers } = makeHost();
  const win = host.open("hello");
  win.emit("focus");
  assert.equal(host.closeIdle(), 0);
  assert.equal(win.destroyed, false);
  win.emit("blur");
  assert.equal(host.closeIdle(), 1);
  assert.equal(win.destroyed, true);
  assert.equal(timers.pending().length, 0);
  assert.equal(host.isOpen("hello"), false);
});

test("ownsWebContents and getSurfaceForSender track open windows only", () => {
  const { host } = makeHost();
  const win = host.open("hello");
  const wc = win.webContents;
  assert.equal(host.ownsWebContents(wc), true);
  assert.equal(host.getSurfaceForSender(wc), "hello");
  assert.equal(host.ownsWebContents({ send() {} }), false);
  assert.equal(host.ownsWebContents(undefined), false);
  assert.equal(host.getSurfaceForSender({}), null);
  host.close("hello");
  assert.equal(win.destroyed, true);
  assert.equal(host.ownsWebContents(wc), false);
  assert.equal(host.getSurfaceForSender(wc), null);
});

test("closeForSender closes the calling surface only", () => {
  const { host } = makeHost();
  const win = host.open("hello");
  assert.equal(host.closeForSender({}), false);
  assert.equal(win.destroyed, false);
  assert.equal(host.closeForSender(win.webContents), true);
  assert.equal(win.destroyed, true);
  assert.equal(host.isOpen("hello"), false);
});

test("broadcast sends nyx-ui:event to every live window and skips destroyed ones", () => {
  const { host } = makeHost();
  const win = host.open("hello");
  host.broadcast("settings", "changed", { a: 1 });
  assert.deepEqual(win.sent, [["nyx-ui:event", "settings", "changed", { a: 1 }]]);
  win.destroyed = true; // destroyed without the closed event reaching the host yet
  win.webContents.send = () => { throw new Error("webContents of a destroyed window"); };
  assert.doesNotThrow(() => host.broadcast("settings", "changed", { a: 2 }));
});

test("a window closed while loading is forgotten and the next open creates a new one", async () => {
  const { host, logs } = makeHost();
  FakeBrowserWindow.loadResult = win => {
    win.destroy();
    return Promise.reject(new Error("ERR_ABORTED"));
  };
  const first = host.open("hello");
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(host.isOpen("hello"), false);
  assert.ok(logs.some(line => /ERR_ABORTED/.test(line)));
  FakeBrowserWindow.loadResult = () => Promise.resolve();
  const second = host.open("hello");
  assert.notEqual(first, second);
  assert.equal(FakeBrowserWindow.instances.length, 2);
  assert.equal(host.isOpen("hello"), true);
});

test("a stale closed event does not remove a newer window", () => {
  const { host } = makeHost();
  const first = host.open("hello");
  const handlers = first.handlers.closed;
  host.close("hello");
  const second = host.open("hello");
  for (const fn of handlers) fn();
  assert.equal(host.isOpen("hello"), true);
  assert.equal(host.ownsWebContents(second.webContents), true);
});

test("dispose destroys every window and clears timers", () => {
  const { host, timers } = makeHost();
  const win = host.open("hello");
  win.emit("blur");
  host.dispose();
  assert.equal(win.destroyed, true);
  assert.equal(timers.pending().length, 0);
  assert.equal(host.isOpen("hello"), false);
});

test("pickMaterial", () => {
  assert.equal(pickMaterial("mica", "10.0.22621", "win32"), "mica");
  assert.equal(pickMaterial("mica", "10.0.19045", "win32"), "none");
  assert.equal(pickMaterial("none", "10.0.26200", "win32"), "none");
  assert.equal(pickMaterial("mica", "10.0.26200", "darwin"), undefined);
  assert.equal(pickMaterial("mica", "6.8.0", "linux"), undefined);
  assert.equal(pickMaterial("mica", "garbage", "win32"), "none");
});

test("non-Windows hosts leave backgroundMaterial unset", () => {
  const { host } = makeHost({ platform: "darwin" });
  const win = host.open("hello");
  assert.equal("backgroundMaterial" in win.options, false);
});

test("placeNextToPet prefers the right, then left, below, above, clamped to the work area", () => {
  const wa = { x: 0, y: 0, width: 1000, height: 800 };
  assert.deepEqual(placeNextToPet({ x: 100, y: 300, width: 100, height: 100 }, wa, 200, 100), { x: 208, y: 300, width: 200, height: 100 });
  assert.deepEqual(placeNextToPet({ x: 700, y: 300, width: 100, height: 100 }, wa, 200, 100), { x: 492, y: 300, width: 200, height: 100 });
  assert.deepEqual(placeNextToPet({ x: 0, y: 100, width: 1000, height: 100 }, wa, 200, 100), { x: 400, y: 208, width: 200, height: 100 });
  assert.deepEqual(placeNextToPet({ x: 0, y: 600, width: 1000, height: 192 }, wa, 200, 100), { x: 400, y: 492, width: 200, height: 100 });
  assert.deepEqual(placeNextToPet({ x: 100, y: 0, width: 100, height: 100 }, wa, 200, 300), { x: 208, y: 8, width: 200, height: 300 });
});

test("cursor and pet anchors place the window inside the work area", () => {
  const surfaces = require("../src/nyx-ui-surfaces");
  const { computeBounds } = require("../src/nyx-ui-host");
  const screen = { getCursorScreenPoint: () => ({ x: 1900, y: 1000 }), getDisplayNearestPoint: () => ({ workArea }) };
  const def = { ...surfaces.getSurface("hello"), anchor: "cursor" };
  assert.deepEqual(computeBounds(def, { screen, getPetBounds: () => null }), { x: 1920 - 8 - 420, y: 1040 - 8 - 300, width: 420, height: 300 });
  const pet = computeBounds({ ...def, anchor: "pet" }, { screen: { getDisplayMatching: () => ({ workArea }) }, getPetBounds: () => ({ x: 100, y: 300, width: 100, height: 100 }) });
  assert.deepEqual(pet, { x: 208, y: 200, width: 420, height: 300 });
  const noPet = computeBounds({ ...def, anchor: "pet" }, { screen: { getPrimaryDisplay: () => ({ workArea }) }, getPetBounds: () => null });
  assert.deepEqual(noPet, { x: 750, y: 370, width: 420, height: 300 });
});

test("SURFACES is frozen and hello matches the contract", () => {
  const { SURFACES, getSurface } = require("../src/nyx-ui-surfaces");
  assert.equal(Object.isFrozen(SURFACES), true);
  assert.equal(Object.isFrozen(SURFACES.hello), true);
  assert.deepEqual(getSurface("hello"), { width: 420, height: 300, frame: true, transparent: false, alwaysOnTop: false, anchor: "center", idleCloseMs: 180000, material: "none" });
  assert.equal(getSurface("nope"), null);
  assert.equal(getSurface("toString"), null);
});

test("resizable, minWidth and minHeight reach the window only when the surface defines them", () => {
  const defs = {
    plain: { width: 300, height: 200, frame: true, transparent: false, alwaysOnTop: false, anchor: "center", idleCloseMs: 1000, material: "none" },
    sized: { width: 440, height: 380, frame: false, transparent: false, alwaysOnTop: true, anchor: "center", idleCloseMs: 1000, material: "none", resizable: true, minWidth: 360, minHeight: 240 },
    fixed: { width: 300, height: 200, frame: false, transparent: true, alwaysOnTop: true, anchor: "center", idleCloseMs: 1000, material: "none", resizable: false },
  };
  const { host } = makeHost({ getSurface: id => defs[id] || null });
  const plain = host.open("plain");
  assert.equal("resizable" in plain.options, false);
  assert.equal("minWidth" in plain.options, false);
  assert.equal("minHeight" in plain.options, false);
  const sized = host.open("sized");
  assert.equal(sized.options.resizable, true);
  assert.equal(sized.options.minWidth, 360);
  assert.equal(sized.options.minHeight, 240);
  assert.equal(host.open("fixed").options.resizable, false);
});

test("a held surface survives blur, the idle timer and closeIdle", () => {
  const { host, timers } = makeHost();
  const win = host.open("hello");
  win.emit("focus");
  const release = host.hold("hello", "streaming");
  assert.equal(typeof release, "function");
  win.emit("blur");
  assert.equal(timers.pending().length, 0, "no idle timer while held");
  assert.equal(host.closeIdle(), 0);
  assert.equal(win.destroyed, false);
  release();
  assert.deepEqual(timers.pending().map(t => t.ms), [180000], "release restarts the idle timer of an idle surface");
  assert.equal(host.closeIdle(), 1);
  assert.equal(win.destroyed, true);
});

test("hold clears a running idle timer and release does not arm one for a focused surface", () => {
  const { host, timers } = makeHost();
  const win = host.open("hello");
  assert.equal(timers.pending().length, 1);
  const release = host.hold("hello", "busy");
  assert.equal(timers.pending().length, 0);
  win.emit("focus");
  release();
  assert.equal(timers.pending().length, 0);
});

test("every hold must be released, and release is idempotent", () => {
  const { host, timers } = makeHost();
  const win = host.open("hello");
  const a = host.hold("hello", "a");
  const b = host.hold("hello", "b");
  win.emit("blur");
  a();
  a();
  assert.equal(timers.pending().length, 0, "b still holds");
  assert.equal(host.closeIdle(), 0);
  b();
  assert.equal(timers.pending().length, 1);
});

test("explicit close and dispose still close a held surface, and holds die with the window", () => {
  const { host, timers } = makeHost();
  const first = host.open("hello");
  const release = host.hold("hello", "busy");
  host.close("hello");
  assert.equal(first.destroyed, true);
  const second = host.open("hello");
  second.emit("blur");
  assert.equal(timers.pending().length, 1, "the new window is not held by the old hold");
  release();
  assert.equal(timers.pending().length, 1);
  host.hold("hello", "busy");
  host.dispose();
  assert.equal(second.destroyed, true);
});

test("hold on a surface that is not open returns a harmless release", () => {
  const { host } = makeHost();
  const release = host.hold("hello", "early");
  assert.doesNotThrow(release);
  assert.throws(() => host.hold("nope", "x"), /unknown surface/);
});

test("an external surface calls its registered opener instead of creating a window", () => {
  const defs = { classic: { external: true } };
  const { host } = makeHost({ getSurface: id => defs[id] || null });
  assert.throws(() => host.open("classic"), /no opener/);
  const calls = [];
  host.registerOpener("classic", (opts) => { calls.push(opts); return "opened"; });
  assert.equal(host.open("classic", { query: { a: "1" } }), "opened");
  assert.deepEqual(calls, [{ query: { a: "1" } }]);
  assert.equal(FakeBrowserWindow.instances.length, 0);
  assert.equal(host.isOpen("classic"), false);
  assert.throws(() => host.registerOpener("classic", "nope"), /function/);
});

test("every surface definition is complete and matches its team plan", () => {
  const { SURFACES } = require("../src/nyx-ui-surfaces");
  assert.deepEqual(Object.keys(SURFACES).sort(), ["brief", "call", "care", "chat", "classic-settings", "dropcard", "due", "gallery", "hello", "meeting", "onboarding", "palette", "radial", "reminders", "settings"]);
  for (const [id, def] of Object.entries(SURFACES)) {
    assert.equal(Object.isFrozen(def), true, id);
    if (def.external) continue;
    for (const key of ["width", "height", "idleCloseMs"]) assert.ok(Number.isInteger(def[key]) && def[key] > 0, id + "." + key);
    for (const key of ["frame", "transparent", "alwaysOnTop"]) assert.equal(typeof def[key], "boolean", id + "." + key);
    assert.ok(["pet", "center", "cursor"].includes(def.anchor), id + ".anchor");
    assert.ok(["none", "mica", "acrylic"].includes(def.material), id + ".material");
    if (def.transparent) assert.notEqual(def.resizable, true, id + ": transparent windows cannot resize");
  }
  assert.deepEqual(SURFACES.chat, { width: 440, height: 380, frame: false, transparent: false, alwaysOnTop: true, anchor: "pet", idleCloseMs: 600000, material: "none", resizable: true, minWidth: 360, minHeight: 240, skipTaskbar: true });
  assert.equal(SURFACES.settings.width, 920);
  assert.equal(SURFACES.settings.height, 640);
  assert.equal(SURFACES.settings.idleCloseMs, 180000);
  assert.ok(SURFACES.onboarding.idleCloseMs >= 3600000, "onboarding never idle-closes mid-download");
  assert.equal(SURFACES.palette.anchor, "center");
  assert.equal(SURFACES.radial.anchor, "pet");
  assert.equal(SURFACES.dropcard.anchor, "pet");
  assert.equal(SURFACES.gallery.material, "mica");
  assert.equal(SURFACES.meeting.showInactive, true, "a card must not take the keyboard");
  assert.deepEqual(SURFACES.care, { ...SURFACES.meeting, height: 160 });
  assert.equal(SURFACES["classic-settings"].external, true);
  assert.deepEqual(SURFACES.call, { width: 360, height: 320, frame: false, transparent: false, alwaysOnTop: true, anchor: "pet", idleCloseMs: 120000, material: "none", resizable: false, partition: "nyx-call", backgroundThrottling: false, skipTaskbar: true });
  assert.deepEqual(SURFACES.brief, { width: 960, height: 680, frame: true, transparent: false, alwaysOnTop: false, anchor: "center", idleCloseMs: 600000, material: "mica", resizable: true, minWidth: 760, minHeight: 520 });
});

test("partition reaches webPreferences only when the surface defines it, and the preload stays the same", () => {
  const defs = {
    plain: { width: 300, height: 200, frame: true, transparent: false, alwaysOnTop: false, anchor: "center", idleCloseMs: 1000, material: "none" },
    isolated: { width: 300, height: 200, frame: true, transparent: false, alwaysOnTop: false, anchor: "center", idleCloseMs: 1000, material: "none", partition: "nyx-call" },
  };
  const { host } = makeHost({ getSurface: id => defs[id] || null });
  const plain = host.open("plain").options.webPreferences;
  assert.equal("partition" in plain, false);
  const isolated = host.open("isolated").options.webPreferences;
  assert.equal(isolated.partition, "nyx-call");
  assert.equal(isolated.preload, preloadPath);
  assert.equal(isolated.contextIsolation, true);
  assert.equal(isolated.nodeIntegration, false);
});

test("the real call and brief surfaces open with their window options", () => {
  const { host } = makeHost();
  const call = host.open("call");
  assert.equal(call.options.webPreferences.partition, "nyx-call");
  assert.equal(call.options.resizable, false);
  assert.equal(call.options.alwaysOnTop, true);
  assert.equal(call.options.frame, false);
  assert.equal(call.options.backgroundMaterial, "none");
  const brief = host.open("brief");
  assert.equal("partition" in brief.options.webPreferences, false);
  assert.equal(brief.options.resizable, true);
  assert.equal(brief.options.minWidth, 760);
  assert.equal(brief.options.minHeight, 520);
  assert.equal(brief.options.backgroundMaterial, "mica");
});

test("onSurfaceClosed tells listeners when a window closes or its page crashes, once per window", () => {
  const { host, logs } = makeHost();
  const seen = [];
  const off = host.onSurfaceClosed((id, reason) => seen.push([id, reason]));
  host.onSurfaceClosed(() => { throw new Error("a bad listener"); });
  const win = host.open("call");
  win.emit("closed");
  assert.deepEqual(seen, [["call", "closed"]]);
  assert.ok(logs.some((l) => l.includes("closed listener")), "a throwing listener is logged, not fatal");
  const second = host.open("call");
  second.destroy();
  assert.deepEqual(seen.at(-1), ["call", "closed"]);
  off();
  host.open("hello").destroy();
  assert.equal(seen.length, 2, "unsubscribed");
});

test("a crashed surface page is reported as crashed and its window is closed", () => {
  FakeBrowserWindow.instances = [];
  const crashOn = {};
  class CrashWindow extends FakeBrowserWindow {
    constructor(o) { super(o); this.webContents.on = (name, fn) => { crashOn[name] = fn; }; }
  }
  const { host } = makeHost({ BrowserWindow: CrashWindow });
  const seen = [];
  host.onSurfaceClosed((id, reason) => seen.push([id, reason]));
  host.open("call");
  crashOn["render-process-gone"]({}, { reason: "crashed" });
  assert.deepEqual(seen, [["call", "crashed"]]);
  assert.equal(host.isOpen("call"), false);
});

// --- fade-out close (the radial ring) ---------------------------------------------------------------------------

class FadeWindow extends FakeBrowserWindow {
  constructor(options) {
    super(options);
    this.opacities = [];
    this.ignoreMouse = false;
    this.shown = true;
  }
  setOpacity(value) { this.opacities.push(value); }
  setIgnoreMouseEvents(value) { this.ignoreMouse = value; }
}

const fadeDef = { width: 380, height: 380, frame: false, transparent: true, alwaysOnTop: true, anchor: "pet", idleCloseMs: 15000, material: "none", resizable: false, fadeOutMs: 100 };

function makeFadeHost(overrides = {}) {
  const clock = { now: 1000 };
  const made = makeHost({ BrowserWindow: FadeWindow, getSurface: id => (id === "fade" ? fadeDef : null), nowFn: () => clock.now, ...overrides });
  // One 16 ms tick of the fade, on the fake clock.
  made.tick = () => { clock.now += 16; made.timers.runAll(); };
  made.clock = clock;
  return made;
}

test("a surface with fadeOutMs fades out before its window is destroyed, and is gone for everyone at once", () => {
  const { host, tick } = makeFadeHost();
  const seen = [];
  host.onSurfaceClosed((id, reason) => seen.push([id, reason]));
  const win = host.open("fade");
  host.close("fade");
  assert.deepEqual(seen, [["fade", "closed"]], "listeners hear about it as the fade starts");
  assert.equal(host.isOpen("fade"), false);
  assert.equal(win.isDestroyed(), false, "still on screen while it fades");
  assert.equal(win.ignoreMouse, true, "a click on a fading ring does nothing");
  assert.equal(host.ownsWebContents(win.webContents), false, "and nothing it still sends is answered");
  for (let i = 0; i < 20 && !win.isDestroyed(); i++) tick();
  assert.equal(win.isDestroyed(), true);
  assert.ok(win.opacities.length >= 3, "several steps, not one jump");
  for (let i = 1; i < win.opacities.length; i++) assert.ok(win.opacities[i] <= win.opacities[i - 1], "never brighter than before");
  assert.ok(win.opacities.at(-1) < 0.3, "nearly clear at the end");
  assert.equal(seen.length, 1, "told once, not again when the window is finally destroyed");
});

test("the fade takes fadeOutMs on the clock, however slow the timer ticks", () => {
  const { host, timers, clock } = makeFadeHost();
  const win = host.open("fade");
  host.close("fade");
  clock.now += 99;
  timers.runAll();
  assert.equal(win.isDestroyed(), false);
  clock.now += 2;
  timers.runAll();
  assert.equal(win.isDestroyed(), true);
});

test("opening a surface again while it fades destroys the old window at once and opens a new one", () => {
  const { host, tick, timers } = makeFadeHost();
  const seen = [];
  host.onSurfaceClosed((id, reason) => seen.push([id, reason]));
  const first = host.open("fade");
  host.close("fade");
  tick();
  const second = host.open("fade");
  assert.equal(first.isDestroyed(), true);
  // The old window's destruction must not read as the new one closing: the pet hops back on this report.
  assert.deepEqual(seen, [["fade", "closed"]], "told once for the first window, nothing for the new one");
  assert.notEqual(second, first);
  assert.equal(host.isOpen("fade"), true);
  assert.equal(timers.pending().length, 1, "only the new window's idle timer: the old fade's timer is gone");
  assert.equal(second.isDestroyed(), false);
  assert.equal(second.opacities.length, 0);
  host.close("fade");
  assert.deepEqual(seen, [["fade", "closed"], ["fade", "closed"]], "and the new window reports its own close");
});

test("a window that is not showing yet, or cannot change opacity, is destroyed straight away", () => {
  const hidden = makeFadeHost();
  const win = hidden.host.open("fade");
  win.shown = false;
  hidden.host.close("fade");
  assert.equal(win.isDestroyed(), true);

  class PlainWindow extends FakeBrowserWindow {}
  const plain = makeFadeHost({ BrowserWindow: PlainWindow });
  const other = plain.host.open("fade");
  plain.host.close("fade");
  assert.equal(other.isDestroyed(), true);
});

test("a fade whose window is destroyed from outside stops quietly", () => {
  const { host, tick, timers } = makeFadeHost();
  const win = host.open("fade");
  host.close("fade");
  win.destroy();
  tick();
  assert.equal(timers.pending().length, 0);
  assert.equal(win.opacities.length <= 1, true);
});

test("dispose and closeForSender: dispose destroys a fading window now, a surface without fadeOutMs is destroyed at once", () => {
  const { host } = makeFadeHost();
  const win = host.open("fade");
  host.close("fade");
  host.dispose();
  assert.equal(win.isDestroyed(), true);

  const plain = makeHost();
  const hello = plain.host.open("hello");
  plain.host.close("hello");
  assert.equal(hello.isDestroyed(), true);
});

test("the radial ring is 380 square and fades out in 140 ms", () => {
  const { SURFACES } = require("../src/nyx-ui-surfaces");
  assert.equal(SURFACES.radial.width, 380);
  assert.equal(SURFACES.radial.height, 380);
  assert.equal(SURFACES.radial.fadeOutMs, 140);
});
