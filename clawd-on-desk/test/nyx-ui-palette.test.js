"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  create,
  createPaletteController,
  PALETTE_KEEP_ALIVE,
  PALETTE_BUDGET_MS,
  createPaletteNatives,
} = require("../src/nyx-ui-palette");
const { emptyDoc } = require("../src/nyx-store-ops");
const { holdOpen, isHeld } = require("../src/nyx-ui-transient");

class FakeWindow {
  constructor() {
    this.handlers = {};
    this.log = [];
    this.destroyed = false;
    this.visible = true;
  }
  on(name, fn) { (this.handlers[name] ||= []).push(fn); return this; }
  removeListener(name, fn) { this.handlers[name] = (this.handlers[name] || []).filter((f) => f !== fn); return this; }
  emit(name) { for (const fn of [...(this.handlers[name] || [])]) fn(); }
  setSkipTaskbar(value) { this.log.push(["setSkipTaskbar", value]); }
  hide() { this.visible = false; this.log.push(["hide"]); }
  isVisible() { return this.visible; }
  isDestroyed() { return this.destroyed; }
  destroy() { this.destroyed = true; this.emit("closed"); }
}

function makeHost() {
  const host = {
    win: null,
    opens: 0,
    closes: 0,
    broadcasts: [],
    holds: [],
    open(id) {
      assert.equal(id, "palette");
      host.opens += 1;
      if (!host.win || host.win.destroyed) host.win = new FakeWindow();
      host.win.visible = true;
      return host.win;
    },
    isOpen(id) { assert.equal(id, "palette"); return !!host.win && !host.win.destroyed; },
    close(id) { assert.equal(id, "palette"); host.closes += 1; if (host.win) host.win.destroy(); },
    broadcast(domain, event, data) { host.broadcasts.push([domain, event, data]); },
    hold(id, reason) { host.holds.push([id, reason]); return () => host.holds.push(["released", id]); },
  };
  return host;
}

function setup(options = {}) {
  const host = options.host || makeHost();
  const clock = { t: 10000 };
  const logs = [];
  const ctl = createPaletteController({
    host,
    now: () => clock.t,
    keepAlive: options.keepAlive === undefined ? false : options.keepAlive,
    log: (...args) => logs.push(args.join(" ")),
  });
  return { host, clock, logs, ctl };
}

test("the shipped defaults: kept-alive window (a cold open measured 410 ms), 300 ms budget", () => {
  assert.equal(PALETTE_KEEP_ALIVE, true);
  assert.equal(PALETTE_BUDGET_MS, 300);
});

test("a cold open is timed from toggle to the page's ready call", () => {
  const { host, clock, logs, ctl } = setup();
  assert.equal(ctl.toggle(), "opened");
  assert.deepEqual(host.win.log, [["setSkipTaskbar", true]]);
  clock.t += 180;
  ctl.ready();
  assert.deepEqual(ctl.stats().opens, [{ ms: 180, cold: true }]);
  assert.deepEqual(logs, ["[nyx-ui] palette ready in 180 ms (cold)"]);
  ctl.ready();
  assert.equal(ctl.stats().opens.length, 1, "a second ready for the same open is not another measurement");
});

test("the second toggle closes the window through the host", () => {
  const { host, ctl } = setup();
  assert.equal(ctl.toggle(), "opened");
  assert.equal(ctl.toggle(), "closed");
  assert.equal(host.closes, 1);
  assert.equal(host.win.destroyed, true);
  assert.equal(ctl.toggle(), "opened", "and the next one opens a fresh window");
  assert.equal(host.opens, 2);
});

test("a window the host destroyed (idle timer, Escape) does not turn the next toggle into a close", () => {
  const { host, ctl } = setup();
  ctl.toggle();
  host.win.destroy();
  assert.equal(ctl.toggle(), "opened");
  assert.equal(host.opens, 2);
  assert.equal(host.closes, 0);
});

test("hide() is a no-op when nothing is open", () => {
  const { host, ctl } = setup();
  ctl.hide();
  assert.equal(host.closes, 0);
  assert.equal(host.win, null);
});

test("kept alive: closing hides the window and the next toggle shows it and announces it", () => {
  const { host, clock, ctl } = setup({ keepAlive: true });
  ctl.toggle();
  const win = host.win;
  clock.t += 250;
  ctl.ready();
  assert.equal(ctl.toggle(), "closed");
  assert.equal(host.closes, 0, "host.close would destroy the window");
  assert.deepEqual(win.log.filter(([name]) => name === "hide"), [["hide"]]);
  assert.equal(host.isOpen("palette"), true);

  assert.equal(ctl.toggle(), "opened");
  assert.equal(host.opens, 2);
  assert.equal(host.win, win, "the same window is reused");
  assert.deepEqual(host.broadcasts, [["palette", "shown", {}]]);
  clock.t += 40;
  ctl.ready();
  assert.deepEqual(ctl.stats().opens, [{ ms: 250, cold: true }, { ms: 40, cold: false }]);
});

test("kept alive: the destroyed window is replaced by a cold open", () => {
  const { host, ctl } = setup({ keepAlive: true });
  ctl.toggle();
  ctl.toggle();
  host.win.destroy();
  assert.equal(ctl.toggle(), "opened");
  assert.equal(host.opens, 2);
  assert.deepEqual(host.broadcasts, [], "a fresh page needs no shown event");
});

test("blur before focus is ignored and a held blur keeps the palette open", async () => {
  const { host, ctl } = setup();
  ctl.toggle();
  const win = host.win;
  win.emit("blur");
  assert.equal(host.closes, 0, "a blur before the first focus is ignored");
  win.emit("focus");

  let finish;
  const pending = holdOpen("palette", new Promise((resolve) => { finish = resolve; }));
  win.emit("blur");
  assert.equal(host.closes, 0, "a native dialog is open");
  finish();
  await pending;

  win.emit("blur");
  assert.equal(host.closes, 1, "a plain blur closes the palette");
});

test("kept alive: blur hides the window and the guard is armed again on the next show", () => {
  const { host, ctl } = setup({ keepAlive: true });
  ctl.toggle();
  const win = host.win;
  win.emit("focus");
  win.emit("blur");
  assert.equal(host.closes, 0);
  assert.equal(win.visible, false);

  ctl.toggle();
  assert.equal(win.visible, true);
  assert.equal((win.handlers.blur || []).length, 1, "one blur listener, not one per show");
  win.emit("blur");
  assert.equal(win.visible, true, "this show has not been focused yet, so its blur is ignored");
  win.emit("focus");
  win.emit("blur");
  assert.equal(win.visible, false);
});

test("the median of the cold opens decides the budget", () => {
  const a = setup();
  for (const ms of [180, 420, 200]) {
    a.ctl.toggle();
    a.clock.t += ms;
    a.ctl.ready();
    a.ctl.toggle();
  }
  assert.equal(a.ctl.stats().p50ColdMs, 200);
  assert.equal(a.ctl.stats().overBudget, false);

  const b = setup();
  for (const ms of [320, 350, 400]) {
    b.ctl.toggle();
    b.clock.t += ms;
    b.ctl.ready();
    b.ctl.toggle();
  }
  assert.equal(b.ctl.stats().p50ColdMs, 350);
  assert.equal(b.ctl.stats().overBudget, true);

  const none = setup();
  assert.deepEqual(none.ctl.stats(), { opens: [], p50ColdMs: null, overBudget: false });
});

test("warm opens never count toward the cold median, and the history is capped", () => {
  const { clock, ctl } = setup({ keepAlive: true });
  ctl.toggle();
  clock.t += 100;
  ctl.ready();
  for (let i = 0; i < 80; i += 1) {
    ctl.toggle();
    ctl.toggle();
    clock.t += 900;
    ctl.ready();
  }
  const stats = ctl.stats();
  assert.equal(stats.opens.length, 50);
  assert.equal(stats.overBudget, false);
});

test("ready without an open window records nothing", () => {
  const { ctl } = setup();
  assert.equal(ctl.ready(), null);
  assert.deepEqual(ctl.stats().opens, []);
});

test("create reads nothing from deps and exposes the palette domain and toggle()", () => {
  const trap = new Proxy({}, { get() { throw new Error("deps read during create"); } });
  const mod = create(trap);
  assert.equal(typeof mod.toggle, "function");
  for (const name of ["toggle", "hide", "ready", "stats"]) assert.equal(typeof mod.handlers[name], "function", name);
});

test("the domain drives the controller over the late host", () => {
  const host = makeHost();
  const logs = [];
  const mod = create({ host, log: (...args) => logs.push(args.join(" ")) });
  assert.equal(mod.handlers.toggle(), "opened");
  assert.equal(host.opens, 1);
  mod.handlers.ready();
  assert.equal(mod.handlers.stats().opens.length, 1);
  mod.handlers.hide();
  assert.equal(host.closes, 0, "kept alive: hidden, not destroyed");
  assert.equal(host.win.visible, false);
  assert.equal(mod.toggle(), "opened");
});

// ---- native actions (Task 9) ----

const NOW = new Date(2026, 11, 17, 10, 0).getTime();

function nativeSetup(options = {}) {
  const host = makeHost();
  host.getSurfaceForSender = (sender) => (sender && sender.surface) || null;
  host.openCalls = [];
  const realOpen = host.open;
  host.open = (id, opts) => {
    if (id !== "palette") { host.openCalls.push([id, opts]); return {}; }
    return realOpen(id);
  };
  const isOpen = host.isOpen;
  host.isOpen = (id) => (id === "settings" ? !!options.settingsOpen : isOpen(id));
  const realClose = host.close;
  host.close = (id) => { if (id === "settings") host.openCalls.push(["close", id]); else realClose(id); };
  const realHold = host.hold;
  host.hold = (id, reason) => (id === "palette" || id === "radial" ? realHold(id, reason) : () => {});
  let doc = emptyDoc();
  const store = { read: () => doc, update: (mutator) => { doc = mutator(JSON.parse(JSON.stringify(doc))); return doc; } };
  const events = [];
  const menuCtx = { openSettingsWindow() { menuCtx.opened = (menuCtx.opened || 0) + 1; } };
  const dialogCalls = [];
  const natives = createPaletteNatives({
    host,
    store,
    broadcast: (...args) => events.push(args),
    getMenuCtx: () => menuCtx,
    dialog: options.dialog || { showOpenDialog: async (...args) => { dialogCalls.push(args); return { canceled: false, filePaths: ["C:\\docs\\plan.pdf"] }; } },
    readSnip: options.readSnip || (async () => "Error 0x80070005: Access is denied"),
    isWin: options.isWin === undefined ? true : options.isWin,
    getSurface: options.getSurface || ((id) => ({ id })),
    getParent: options.getParent || ((sender) => (sender ? { parentOf: sender.surface } : null)),
    now: () => NOW,
    newId: () => "t1",
  });
  return { host, natives, store, events, menuCtx, dialogCalls, get doc() { return doc; } };
}
const fromPalette = { sender: { surface: "palette" } };

test("analyseDocument: a cancelled dialog gives null, a chosen file hands the path to the chat", async () => {
  const s = nativeSetup();
  const result = await s.natives.analyseDocument(undefined, fromPalette);
  assert.deepEqual(result, { next: { domain: "chat", method: "startWithDocument", payload: { paths: ["C:\\docs\\plan.pdf"], action: "summarize" } } });
  const [parent, options] = s.dialogCalls[0];
  assert.deepEqual(parent, { parentOf: "palette" }, "the dialog is parented to the calling window so it is not hidden behind it");
  assert.deepEqual(options.properties, ["openFile"]);
  assert.ok(options.filters[0].extensions.includes("pdf"));

  const cancelled = nativeSetup({ dialog: { showOpenDialog: async () => ({ canceled: true, filePaths: [] }) } });
  assert.equal(await cancelled.natives.analyseDocument(undefined, fromPalette), null);
});

test("native work keeps the calling surface open (blur guard and idle timer) until it settles", async () => {
  let finish;
  const s = nativeSetup({ dialog: { showOpenDialog: () => new Promise((resolve) => { finish = resolve; }) } });
  const pending = s.natives.analyseDocument(undefined, { sender: { surface: "radial" } });
  assert.equal(isHeld("radial"), true);
  assert.deepEqual(s.host.holds, [["radial", "native"]]);
  finish({ canceled: true, filePaths: [] });
  await pending;
  assert.equal(isHeld("radial"), false);
  assert.deepEqual(s.host.holds.at(-1), ["released", "radial"]);
});

test("a dialog that throws releases the hold and rejects", async () => {
  const s = nativeSetup({ dialog: { showOpenDialog: async () => { throw new Error("no dialog"); } } });
  await assert.rejects(s.natives.analyseDocument(undefined, fromPalette), /no dialog/);
  assert.equal(isHeld("palette"), false);
});

test("explainSnip: framed OCR text goes to chat.ask with the snip source", async () => {
  const s = nativeSetup();
  const result = await s.natives.explainSnip(undefined, fromPalette);
  assert.equal(result.next.domain, "chat");
  assert.equal(result.next.method, "ask");
  assert.equal(result.next.payload.source, "snip");
  assert.match(result.next.payload.text, /Access is denied/);
  assert.match(result.next.payload.text, /^Explain this text/);
});

test("explainSnip explains itself when there is nothing to read", async () => {
  const noImage = nativeSetup({ readSnip: async () => { throw new Error("No clipboard image"); } });
  assert.match((await noImage.natives.explainSnip(undefined, fromPalette)).message, /Win\+Shift\+S/);
  const blank = nativeSetup({ readSnip: async () => "  " });
  assert.deepEqual(await blank.natives.explainSnip(undefined, fromPalette), { message: "No readable text found in the copied snip." });
  const mac = nativeSetup({ isWin: false });
  assert.match((await mac.natives.explainSnip(undefined, fromPalette)).message, /Windows/);
});

test("createReminder adds a task with the parsed due time and tells the tasks surfaces", () => {
  const s = nativeSetup();
  const result = s.natives.createReminder({ text: "call Ana in 10 minutes" });
  assert.equal(result.scheduled, true);
  assert.deepEqual(result.task, { id: "t1", text: "call Ana", due: NOW + 600000, done: false, source: "manual", createdAt: NOW });
  assert.deepEqual(s.doc.tasks, [result.task]);
  assert.deepEqual(s.events, [["tasks", "changed", [result.task]]]);
});

test("createReminder without a time saves an undated task and says so", () => {
  const s = nativeSetup();
  const result = s.natives.createReminder({ text: "remind me to buy milk" });
  assert.equal(result.scheduled, false);
  assert.equal(result.task.text, "buy milk");
  assert.equal(result.task.due, null);
  assert.match(result.message, /no reminder time/, "the page shows this instead of closing, so a reminder that will never fire is not silent");
  assert.equal(s.natives.createReminder({ text: "buy milk in 5 minutes" }).message, undefined);
  assert.throws(() => s.natives.createReminder({ text: "  " }), /text must be 1 to 180/);
  assert.throws(() => s.natives.createReminder(undefined), /text must be 1 to 180/);
});

test("openMemory opens settings at the memory section; without a settings surface it falls back to the classic window", () => {
  const s = nativeSetup();
  s.natives.openMemory();
  assert.deepEqual(s.host.openCalls, [["settings", { query: { section: "memory" } }]]);
  assert.equal(s.menuCtx.opened, undefined);

  const classic = nativeSetup({ getSurface: () => null });
  classic.natives.openMemory();
  assert.deepEqual(classic.host.openCalls, []);
  assert.equal(classic.menuCtx.opened, 1);
});

test("openMemory reopens a settings window that is already open so the section changes", () => {
  const s = nativeSetup({ settingsOpen: true });
  s.natives.openMemory();
  assert.deepEqual(s.host.openCalls, [["close", "settings"], ["settings", { query: { section: "memory" } }]]);
});

test("openSettings opens the settings surface without a section and reuses an open window", () => {
  const s = nativeSetup({ settingsOpen: true });
  s.natives.openSettings();
  assert.deepEqual(s.host.openCalls, [["settings", undefined]]);
  const classic = nativeSetup({ getSurface: () => null });
  classic.natives.openSettings();
  assert.equal(classic.menuCtx.opened, 1);
});

test("the settings fallback says so when the menu is not ready yet", () => {
  const s = createPaletteNatives({ host: makeHost(), store: {}, broadcast() {}, getMenuCtx: () => null, getSurface: () => null });
  assert.throws(() => s.openSettings(), /not ready/);
});

test("create exposes the native actions as domain methods", () => {
  const mod = create({ host: makeHost() });
  for (const name of ["analyseDocument", "explainSnip", "createReminder", "openSettings", "openMemory"]) assert.equal(typeof mod.handlers[name], "function", name);
});

test("openMemory through create() keeps the section, closed or already open", () => {
  const host = makeHost();
  const calls = [];
  let open = false;
  host.open = (...args) => { calls.push(args); open = true; };
  host.close = (id) => { calls.push(["close", id]); open = false; };
  host.isOpen = () => open;
  const mod = create({ host });
  mod.handlers.openMemory();
  mod.handlers.openMemory();
  const memory = ["settings", { query: { section: "memory" } }];
  assert.deepEqual(calls, [memory, ["close", "settings"], memory]);
});
