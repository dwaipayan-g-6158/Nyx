"use strict";

// Onboarding as a nyx-ui surface (plan A2 Task 6): the main side of the wizard
// keeps its sentinel and callbacks, and opens the "onboarding" surface when it
// is given the nyx-ui host and the bundle exists.

const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Module = require("node:module");

const userData = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-onboarding-ud-"));
const stubPath = path.join(os.tmpdir(), "nyx-onboarding-electron-stub-" + process.pid + ".js");
fs.writeFileSync(stubPath, "module.exports = globalThis.__nyxOnboardingElectron;\n");

const handlerMap = new Map();
const classicWindows = [];

class FakeWindow extends EventEmitter {
  constructor(options) {
    super();
    this.options = options;
    this.destroyed = false;
    this.sent = [];
    this.titles = [];
    this.webContents = { send: (...args) => { this.sent.push(args); } };
  }
  loadFile() {}
  show() {}
  focus() {}
  setMenuBarVisibility() {}
  setTitle(title) { this.titles.push(title); }
  isDestroyed() { return this.destroyed; }
  close() { this.destroy(); }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.emit("closed");
  }
}
class ClassicWindow extends FakeWindow {
  constructor(options) { super(options); classicWindows.push(this); }
}

globalThis.__nyxOnboardingElectron = {
  BrowserWindow: ClassicWindow,
  ipcMain: {
    removeHandler: (ch) => { handlerMap.delete(ch); },
    handle: (ch, fn) => { handlerMap.set(ch, fn); },
  },
  dialog: { showOpenDialog: async () => ({ canceled: true, filePaths: [] }) },
  app: { getPath: () => userData, getVersion: () => "0.19.2" },
};

const realResolve = Module._resolveFilename;
Module._resolveFilename = function patched(request, parent, ...rest) {
  if (request === "electron") return stubPath;
  return realResolve.call(this, request, parent, ...rest);
};
const initOnboarding = require("../src/minicpm-onboarding");
const { SURFACES } = require("../src/nyx-ui-surfaces");

const sentinelPath = path.join(userData, "minicpm-onboarding.json");

function fakeNyxUi() {
  const ui = {
    opened: [],
    closed: [],
    broadcasts: [],
    win: null,
    openThrows: false,
    open(id) {
      if (ui.openThrows) throw new Error("host exploded");
      ui.opened.push(id);
      if (!ui.win || ui.win.destroyed) ui.win = new FakeWindow({});
      return ui.win;
    },
    close(id) {
      ui.closed.push(id);
      if (ui.win) ui.win.destroy();
    },
    broadcast(domain, event, data) { ui.broadcasts.push([domain, event, data]); },
  };
  return ui;
}

function setup({ nyxUi, bundle = true, modelPresent = true } = {}) {
  const calls = { complete: 0, cancel: 0, ensure: 0 };
  const ctx = {
    getSidecarUrl: () => "http://127.0.0.1:9",
    getChat: () => ({ isModelPresent: () => modelPresent }),
    getLang: () => "en",
    ensureSidecarRunning: async () => { calls.ensure += 1; return { ok: false, error: "no sidecar here" }; },
    onComplete: () => { calls.complete += 1; },
    onCancel: () => { calls.cancel += 1; },
    ...(nyxUi ? { nyxUi, hasUiBundle: () => bundle } : {}),
  };
  const ob = initOnboarding(ctx);
  return { ob, ctx, calls };
}

test.beforeEach(() => {
  delete process.env.MINICPM_FORCE_ONBOARDING;
  delete process.env.MINICPM_BACKEND;
  fs.rmSync(sentinelPath, { force: true });
  classicWindows.length = 0;
});

test.after(() => {
  Module._resolveFilename = realResolve;
  fs.rmSync(userData, { recursive: true, force: true });
  fs.rmSync(stubPath, { force: true });
});

test("onboarding surface never idle-closes", () => {
  assert.ok(SURFACES.onboarding.idleCloseMs >= 3600000);
});

test("complete() writes a sentinel that shouldShow() reads as complete", async () => {
  const { ob, calls } = setup();
  await ob.invoke("onboarding:complete", { extra: { onboardingVersion: 2, profile: "balanced" } });
  const s = JSON.parse(fs.readFileSync(sentinelPath, "utf8"));
  assert.deepStrictEqual([s.complete, s.version, s.device, s.onboardingVersion, s.profile], [true, 1, "auto", 2, "balanced"]);
  assert.ok(typeof s.completedAt === "string");
  assert.strictEqual(calls.complete, 1);
  assert.strictEqual(ob.shouldShow(), false);
  // A 0.19.2 sentinel has none of the new fields and still counts as complete.
  fs.writeFileSync(sentinelPath, JSON.stringify({ complete: true, version: 1, device: "auto" }));
  assert.strictEqual(initOnboarding(setup().ctx).shouldShow(), false);
});

test("extra cannot override the pinned sentinel fields", async () => {
  const { ob } = setup();
  await ob.invoke("onboarding:complete", { extra: { complete: false, version: 9, completedAt: "never", device: "vulkan", onboardingVersion: 2 } });
  const s = JSON.parse(fs.readFileSync(sentinelPath, "utf8"));
  assert.strictEqual(s.complete, true);
  assert.strictEqual(s.version, 1);
  assert.notStrictEqual(s.completedAt, "never");
  assert.strictEqual(s.onboardingVersion, 2);
  assert.strictEqual(s.device, "auto");
  await ob.invoke("onboarding:complete");
  await ob.invoke("onboarding:complete", { extra: "nope" });
  assert.strictEqual(JSON.parse(fs.readFileSync(sentinelPath, "utf8")).device, "auto");
});

test("without a sentinel the wizard shows", () => {
  assert.strictEqual(setup().ob.shouldShow(), true);
});

test("with nyxUi and a present bundle open() opens the onboarding surface", () => {
  const nyxUi = fakeNyxUi();
  const { ob } = setup({ nyxUi });
  ob.open();
  assert.deepStrictEqual(nyxUi.opened, ["onboarding"]);
  assert.strictEqual(classicWindows.length, 0);
  assert.strictEqual(ob.isOpen(), true);
  ob.open();
  assert.deepStrictEqual(nyxUi.opened, ["onboarding"], "a second open() only focuses the window");
  assert.strictEqual(nyxUi.win.listenerCount("closed"), 1);
});

test("without nyxUi, without a bundle, or when the host throws it builds the classic window", () => {
  const classic = setup();
  classic.ob.open();
  assert.strictEqual(classicWindows.length, 1);
  assert.strictEqual(classicWindows[0].options.title.length > 0, true);

  const noBundle = setup({ nyxUi: fakeNyxUi(), bundle: false });
  noBundle.ob.open();
  assert.strictEqual(classicWindows.length, 2);

  const throwing = fakeNyxUi();
  throwing.openThrows = true;
  setup({ nyxUi: throwing }).ob.open();
  assert.strictEqual(classicWindows.length, 3);
});

test("a user close without completing calls onCancel once", () => {
  const nyxUi = fakeNyxUi();
  const { ob, calls } = setup({ nyxUi });
  ob.open();
  nyxUi.win.destroy();
  assert.strictEqual(calls.cancel, 1);
  assert.strictEqual(calls.complete, 0);
  assert.strictEqual(ob.isOpen(), false);
});

test("completing closes through nyxUi.close, calls onComplete once and never onCancel", async () => {
  const nyxUi = fakeNyxUi();
  const { ob, calls } = setup({ nyxUi });
  ob.open();
  assert.deepStrictEqual(await ob.invoke("onboarding:complete", { extra: { onboardingVersion: 2 } }), { ok: true });
  assert.deepStrictEqual(nyxUi.closed, ["onboarding"]);
  assert.strictEqual(calls.complete, 1);
  assert.strictEqual(calls.cancel, 0);
  assert.strictEqual(ob.isOpen(), false);
  // The wizard can be opened again afterwards, and a later user close still cancels.
  ob.open();
  assert.strictEqual(nyxUi.opened.length, 2);
  nyxUi.win.destroy();
  assert.strictEqual(calls.cancel, 1);
});

test("a classic window closed by the user still calls onCancel and complete still does not", async () => {
  const { ob, calls } = setup();
  ob.open();
  classicWindows[0].destroy();
  assert.strictEqual(calls.cancel, 1);
  ob.open();
  await ob.invoke("onboarding:complete");
  assert.strictEqual(calls.cancel, 1);
  assert.strictEqual(calls.complete, 1);
});

test("surface progress goes to broadcast; the classic window keeps its own channel", async () => {
  const nyxUi = fakeNyxUi();
  const surface = setup({ nyxUi });
  surface.ob.open();
  const warm = await surface.ob.invoke("onboarding:warmup");
  assert.strictEqual(warm.ok, false);
  assert.deepStrictEqual(nyxUi.broadcasts, [
    ["onboarding", "progress", { event: "start", phase: "warmup" }],
    ["onboarding", "progress", { event: "error", phase: "sidecar-start", message: "no sidecar here" }],
  ]);
  assert.deepStrictEqual(nyxUi.win.sent, []);

  const classic = setup();
  classic.ob.open();
  await classic.ob.invoke("onboarding:warmup");
  assert.deepStrictEqual(classicWindows[0].sent[0], ["onboarding:progress", { event: "start", phase: "warmup" }]);
});

test("sendI18n leaves the surface alone", () => {
  const nyxUi = fakeNyxUi();
  const { ob } = setup({ nyxUi });
  ob.open();
  ob.sendI18n();
  assert.deepStrictEqual(nyxUi.win.sent, []);
  assert.deepStrictEqual(nyxUi.win.titles, []);
  const classic = setup();
  classic.ob.open();
  classic.ob.sendI18n();
  assert.strictEqual(classicWindows[classicWindows.length - 1].sent[0][0], "onboarding:lang-change");
});

test("invoke runs the same handlers as the IPC channels and rejects unknown ones", async () => {
  const { ob } = setup();
  assert.deepStrictEqual(await ob.invoke("onboarding:check-disk"), { ok: true });
  assert.deepStrictEqual(await ob.invoke("onboarding:reset"), { ok: true });
  await assert.rejects(() => ob.invoke("onboarding:nope"), /unknown onboarding channel/);
  await assert.rejects(() => ob.invoke("constructor"), /unknown onboarding channel/);
  assert.ok(handlerMap.has("onboarding:complete"), "the IPC handlers are still registered");
  assert.strictEqual(typeof (await ob.invoke("onboarding:platform-info")).platform, "string");
});
