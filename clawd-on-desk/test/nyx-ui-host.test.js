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
