"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { createOverlayOpener, createElectronSnip } = require("../src/nyx-snip-overlay");
const { SNIP_TIMEOUT_MS } = require("../src/nyx-snip");

class FakeWebContents extends EventEmitter {
  constructor() {
    super();
    this.sent = [];
    this.openHandler = null;
    this.inputs = [];
  }
  send(channel, payload) { this.sent.push([channel, payload]); }
  setWindowOpenHandler(fn) { this.openHandler = fn; }
}

function makeBrowserWindow() {
  const instances = [];
  class FakeBrowserWindow extends EventEmitter {
    constructor(options) {
      super();
      this.options = options;
      this.webContents = new FakeWebContents();
      this.destroyed = false;
      this.loaded = null;
      this.log = [];
      instances.push(this);
    }
    loadFile(file) { this.loaded = file; this.log.push(["loadFile", file]); return Promise.resolve(); }
    setBounds(b) { this.log.push(["setBounds", { ...b }]); }
    setAlwaysOnTop(...args) { this.log.push(["setAlwaysOnTop", ...args]); }
    show() { this.log.push(["show"]); }
    focus() { this.log.push(["focus"]); }
    isDestroyed() { return this.destroyed; }
    close() { if (this.destroyed) return; this.destroyed = true; this.emit("closed"); }
    destroy() { this.close(); }
  }
  FakeBrowserWindow.instances = instances;
  return FakeBrowserWindow;
}

function frameFor(display) {
  return { display, image: { toDataURL: () => `data:image/png;base64,frame${display.id}` } };
}

const d1 = { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 };
const d2 = { id: 2, bounds: { x: -1920, y: -200, width: 1280, height: 720 }, scaleFactor: 1.5 };

function setup(over = {}) {
  const BrowserWindow = makeBrowserWindow();
  const ipcMain = new EventEmitter();
  const screen = new EventEmitter();
  const timers = [];
  const open = createOverlayOpener({
    BrowserWindow,
    ipcMain,
    screen,
    htmlPath: "C:/app/src/nyx-snip.html",
    preloadPath: "C:/app/src/preload-nyx-snip.js",
    setTimeoutFn: (fn, ms) => { const t = { fn, ms, live: true }; timers.push(t); return t; },
    clearTimeoutFn: (t) => { if (t) t.live = false; },
    ...over,
  });
  return { open, BrowserWindow, ipcMain, screen, timers, wins: BrowserWindow.instances };
}

function listenerTotal(t) {
  return t.ipcMain.listenerCount("nyx-snip:select") + t.ipcMain.listenerCount("nyx-snip:cancel")
    + t.screen.listenerCount("display-removed");
}

// What the opener answered, or "open" when it has not answered by the next turn of the event loop.
const answered = (p) => Promise.race([p, new Promise((resolve) => setImmediate(() => resolve("open")))]);

test("opens one frameless always-on-top window per display at the display's bounds with sandbox and contextIsolation on and node integration off", () => {
  const t = setup();
  t.open([frameFor(d1), frameFor(d2)]);
  assert.equal(t.wins.length, 2);
  for (const [i, d] of [d1, d2].entries()) {
    const o = t.wins[i].options;
    assert.deepEqual([o.x, o.y, o.width, o.height], [d.bounds.x, d.bounds.y, d.bounds.width, d.bounds.height]);
    assert.equal(o.frame, false);
    assert.equal(o.alwaysOnTop, true);
    assert.equal(o.skipTaskbar, true);
    assert.equal(o.show, false);
    assert.equal(o.webPreferences.sandbox, true);
    assert.equal(o.webPreferences.contextIsolation, true);
    assert.equal(o.webPreferences.nodeIntegration, false);
    assert.equal(o.webPreferences.preload, "C:/app/src/preload-nyx-snip.js");
    assert.equal(t.wins[i].loaded, "C:/app/src/nyx-snip.html");
    assert.ok(t.wins[i].log.some(e => e[0] === "setBounds" && e[1].x === d.bounds.x && e[1].width === d.bounds.width));
  }
});

test("each overlay is shown and focused only once its frame is sent", () => {
  const t = setup();
  t.open([frameFor(d1)]);
  assert.deepEqual(t.wins[0].log.filter(e => e[0] === "show" || e[0] === "focus"), []);
  t.wins[0].webContents.emit("did-finish-load");
  assert.deepEqual(t.wins[0].log.filter(e => e[0] === "show" || e[0] === "focus"), [["show"], ["focus"]]);
});

test("showWindows false keeps the overlays hidden", () => {
  const t = setup({ showWindows: false });
  t.open([frameFor(d1)]);
  t.wins[0].webContents.emit("did-finish-load");
  assert.equal(t.wins[0].options.show, false);
  assert.equal(t.wins[0].log.some(e => e[0] === "show" || e[0] === "focus"), false);
});

test("navigation and window.open are denied", () => {
  const t = setup();
  t.open([frameFor(d1)]);
  const wc = t.wins[0].webContents;
  assert.deepEqual(wc.openHandler({ url: "https://example.com" }), { action: "deny" });
  let prevented = false;
  wc.emit("will-navigate", { preventDefault: () => { prevented = true; } }, "https://example.com");
  assert.equal(prevented, true);
});

test("sends each window its own frame after load", () => {
  const t = setup();
  t.open([frameFor(d1), frameFor(d2)]);
  assert.deepEqual(t.wins[0].webContents.sent, []);
  t.wins[0].webContents.emit("did-finish-load");
  t.wins[1].webContents.emit("did-finish-load");
  assert.deepEqual(t.wins[0].webContents.sent, [["nyx-snip:frame", { dataUrl: "data:image/png;base64,frame1", width: 1920, height: 1080 }]]);
  assert.deepEqual(t.wins[1].webContents.sent, [["nyx-snip:frame", { dataUrl: "data:image/png;base64,frame2", width: 1280, height: 720 }]]);
});

test("a select message from an overlay resolves with its display id and rect and closes every overlay", async () => {
  const t = setup();
  const p = t.open([frameFor(d1), frameFor(d2)]);
  t.ipcMain.emit("nyx-snip:select", { sender: t.wins[1].webContents }, { x: 10, y: 20, width: 100, height: 60 });
  assert.deepEqual(await p, { displayId: 2, rect: { x: 10, y: 20, width: 100, height: 60 } });
  assert.ok(t.wins.every(w => w.destroyed));
});

test("messages from any other sender are ignored", async () => {
  const t = setup();
  const p = t.open([frameFor(d1)]);
  const stranger = new FakeWebContents();
  t.ipcMain.emit("nyx-snip:select", { sender: stranger }, { x: 10, y: 20, width: 100, height: 60 });
  t.ipcMain.emit("nyx-snip:cancel", { sender: stranger });
  assert.equal(t.wins[0].destroyed, false);
  t.ipcMain.emit("nyx-snip:select", { sender: t.wins[0].webContents }, { x: 1, y: 2, width: 30, height: 40 });
  assert.deepEqual(await p, { displayId: 1, rect: { x: 1, y: 2, width: 30, height: 40 } });
});

// The overlay page latches done before the host answers, so a rejected rect would leave Esc and
// right-click dead and Nyx invisible for the 60 s timeout: the host ends the snip instead.
test("a rect with non-finite or negative numbers or under 8x8 cancels the snip and closes every overlay", async () => {
  const bad = [
    null, "rect", {}, { x: NaN, y: 0, width: 50, height: 50 }, { x: 0, y: Infinity, width: 50, height: 50 },
    { x: -1, y: 0, width: 50, height: 50 }, { x: 0, y: 0, width: -50, height: 50 },
    { x: 0, y: 0, width: 7, height: 50 }, { x: 0, y: 0, width: 50, height: 7.5 }, { x: "1", y: 0, width: 50, height: 50 },
  ];
  for (const rect of bad) {
    const t = setup();
    const p = t.open([frameFor(d1), frameFor(d2)]);
    t.ipcMain.emit("nyx-snip:select", { sender: t.wins[0].webContents }, rect);
    assert.equal(await answered(p), null, JSON.stringify(rect));
    assert.ok(t.wins.every(w => w.destroyed));
    assert.equal(listenerTotal(t), 0);
  }
});

test("a rect of exactly 8x8 is kept and extra fields are dropped", async () => {
  const t = setup();
  const p = t.open([frameFor(d1)]);
  t.ipcMain.emit("nyx-snip:select", { sender: t.wins[0].webContents }, { x: 0, y: 0, width: 8, height: 8, extra: "dropped" });
  assert.deepEqual(await p, { displayId: 1, rect: { x: 0, y: 0, width: 8, height: 8 } });
});

test("a rect that reaches past its own display's edge cancels the snip, one that touches it is kept", async () => {
  // d2 is 1280x720 points: these fit d1 (1920x1080) but not d2.
  const tooFar = [
    { x: 1200, y: 10, width: 100, height: 50 },
    { x: 10, y: 700, width: 50, height: 30 },
    { x: 0, y: 0, width: 1281, height: 100 },
    { x: 0, y: 0, width: 100, height: 721 },
  ];
  for (const rect of tooFar) {
    const t = setup();
    const p = t.open([frameFor(d1), frameFor(d2)]);
    t.ipcMain.emit("nyx-snip:select", { sender: t.wins[1].webContents }, rect);
    assert.equal(await answered(p), null, JSON.stringify(rect));
    assert.ok(t.wins.every(w => w.destroyed));
  }
  const t = setup();
  const p = t.open([frameFor(d1), frameFor(d2)]);
  // Dragging to the edge can leave x + width a float rounding above the width; that still counts as inside.
  t.ipcMain.emit("nyx-snip:select", { sender: t.wins[1].webContents }, { x: 0.1 + 0.2, y: 0, width: 1280 - (0.1 + 0.2), height: 720 });
  assert.equal(t.wins[1].destroyed, true);
  const chosen = await p;
  assert.equal(chosen.displayId, 2);
  assert.equal(chosen.rect.height, 720);
});

test("a rect that fits d1 is accepted from d1 even though it would not fit d2", async () => {
  const t = setup();
  const p = t.open([frameFor(d1), frameFor(d2)]);
  t.ipcMain.emit("nyx-snip:select", { sender: t.wins[0].webContents }, { x: 1200, y: 10, width: 100, height: 50 });
  assert.deepEqual(await p, { displayId: 1, rect: { x: 1200, y: 10, width: 100, height: 50 } });
});

test("cancel from an overlay resolves null", async () => {
  const t = setup();
  const p = t.open([frameFor(d1), frameFor(d2)]);
  t.ipcMain.emit("nyx-snip:cancel", { sender: t.wins[0].webContents });
  assert.equal(await p, null);
  assert.ok(t.wins.every(w => w.destroyed));
});

test("an overlay closed from outside resolves null and closes the rest", async () => {
  const t = setup();
  const p = t.open([frameFor(d1), frameFor(d2)]);
  t.wins[1].close();
  assert.equal(await p, null);
  assert.ok(t.wins.every(w => w.destroyed));
});

test("a display removed mid-snip resolves null", async () => {
  const t = setup();
  const p = t.open([frameFor(d1), frameFor(d2)]);
  t.screen.emit("display-removed", {}, d2);
  assert.equal(await p, null);
  assert.ok(t.wins.every(w => w.destroyed));
});

test("an overlay page that fails to load resolves null", async () => {
  const t = setup();
  const p = t.open([frameFor(d1)]);
  t.wins[0].webContents.emit("did-fail-load", {}, -6, "ERR_FILE_NOT_FOUND");
  assert.equal(await p, null);
});

test("60 s without a selection resolves null", async () => {
  const t = setup();
  const p = t.open([frameFor(d1)]);
  assert.equal(t.timers.length, 1);
  assert.equal(t.timers[0].ms, SNIP_TIMEOUT_MS);
  t.timers[0].fn();
  assert.equal(await p, null);
  assert.ok(t.wins[0].destroyed);
});

test("a second open while overlays are up is refused with one overlay set only", async () => {
  const t = setup();
  const p = t.open([frameFor(d1)]);
  assert.equal(await t.open([frameFor(d1)]), null);
  assert.equal(t.wins.length, 1);
  t.ipcMain.emit("nyx-snip:cancel", { sender: t.wins[0].webContents });
  assert.equal(await p, null);
  t.open([frameFor(d1)]);
  assert.equal(t.wins.length, 2);
});

test("listeners are removed after every outcome", async () => {
  const outcomes = [
    (t) => t.ipcMain.emit("nyx-snip:select", { sender: t.wins[0].webContents }, { x: 0, y: 0, width: 20, height: 20 }),
    (t) => t.ipcMain.emit("nyx-snip:cancel", { sender: t.wins[0].webContents }),
    (t) => t.wins[0].close(),
    (t) => t.timers[0].fn(),
    (t) => t.screen.emit("display-removed", {}, d1),
  ];
  for (const finish of outcomes) {
    const t = setup();
    const p = t.open([frameFor(d1)]);
    assert.ok(listenerTotal(t) > 0);
    finish(t);
    await p;
    assert.equal(listenerTotal(t), 0);
    assert.equal(t.timers[0].live, false);
  }
});

// ---- createElectronSnip with a fake electron (never the real capturer) ----------------------

function fakeElectron({ displays, sources, windows = [] }) {
  const calls = [];
  const BrowserWindow = makeBrowserWindow();
  BrowserWindow.getAllWindows = () => windows;
  return {
    calls,
    electron: {
      BrowserWindow,
      ipcMain: new EventEmitter(),
      screen: Object.assign(new EventEmitter(), { getAllDisplays: () => displays }),
      desktopCapturer: {
        getSources: async (opts) => { calls.push(opts); return sources(opts); },
      },
    },
  };
}

function thumb(label, empty = false) {
  return { label, isEmpty: () => empty, getSize: () => ({ width: 10, height: 10 }) };
}

test("createElectronSnip captures each display at physical size and matches sources by display_id", async () => {
  const f = fakeElectron({
    displays: [d1, d2],
    sources: () => [
      { display_id: "2", thumbnail: thumb("src2") },
      { display_id: "1", thumbnail: thumb("src1") },
    ],
  });
  let captured;
  const snip = createElectronSnip({
    electron: f.electron,
    ocrImageFile: async () => "x",
    tmpDir: "C:/tmp",
    selectRegion: async (frames) => { captured = frames; return null; },
    delay: async () => {},
  });
  assert.deepEqual(await snip.run(), { ok: false, reason: "cancelled" });
  assert.deepEqual(f.calls, [
    { types: ["screen"], thumbnailSize: { width: 1920, height: 1080 } },
    { types: ["screen"], thumbnailSize: { width: 1920, height: 1080 } },
  ]);
  assert.deepEqual(captured.map(fr => [fr.display.id, fr.image.label]), [[1, "src1"], [2, "src2"]]);
});

test("createElectronSnip falls back to display order when sources carry no display_id", async () => {
  const f = fakeElectron({
    displays: [d1, d2],
    sources: () => [{ display_id: "", thumbnail: thumb("first") }, { display_id: "", thumbnail: thumb("second") }],
  });
  let captured;
  const snip = createElectronSnip({
    electron: f.electron, ocrImageFile: async () => "x", tmpDir: "C:/tmp",
    selectRegion: async (frames) => { captured = frames; return null; }, delay: async () => {},
  });
  await snip.run();
  assert.deepEqual(captured.map(fr => fr.image.label), ["first", "second"]);
});

test("createElectronSnip reports an error when a display cannot be captured", async () => {
  const f = fakeElectron({ displays: [d1], sources: () => [{ display_id: "1", thumbnail: thumb("x", true) }] });
  const snip = createElectronSnip({
    electron: f.electron, ocrImageFile: async () => "x", tmpDir: "C:/tmp",
    selectRegion: async () => null, delay: async () => {},
  });
  const out = await snip.run();
  assert.equal(out.ok, false);
  assert.equal(out.reason, "error");
});
