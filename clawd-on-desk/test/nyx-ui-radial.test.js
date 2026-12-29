"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { create, createRadialController, createMoreEntries, radialBounds } = require("../src/nyx-ui-radial");
const { holdOpen } = require("../src/nyx-ui-transient");

const size = { width: 360, height: 360 };
const workArea = { x: 0, y: 0, width: 1920, height: 1040 };

test("radialBounds centres on the pet", () => {
  assert.deepEqual(radialBounds({ x: 900, y: 500, width: 100, height: 100 }, size, workArea), { x: 770, y: 370, width: 360, height: 360 });
});

test("radialBounds clamps at screen edges and on negative displays", () => {
  const corner = radialBounds({ x: 0, y: 0, width: 100, height: 100 }, size, workArea);
  assert.equal(corner.x, 0);
  assert.equal(corner.y, 0);
  const far = radialBounds({ x: 1820, y: 940, width: 100, height: 100 }, size, workArea);
  assert.equal(far.x, 1560);
  assert.equal(far.y, 680);
  const left = { x: -1920, y: 0, width: 1920, height: 1040 };
  for (const pet of [{ x: -1900, y: 20, width: 100, height: 100 }, { x: -60, y: 900, width: 100, height: 100 }, { x: -1000, y: 500, width: 100, height: 100 }]) {
    const bounds = radialBounds(pet, size, left);
    assert.ok(bounds.x >= -1920 && bounds.x + bounds.width <= 0, JSON.stringify(bounds));
    assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= 1040, JSON.stringify(bounds));
  }
  assert.equal(radialBounds({ x: -60, y: 500, width: 100, height: 100 }, size, left).x, -360);
});

test("radialBounds on a work area smaller than the window pins it to the top left", () => {
  assert.deepEqual(radialBounds({ x: 100, y: 100, width: 50, height: 50 }, size, { x: 10, y: 20, width: 300, height: 300 }), { x: 10, y: 20, width: 360, height: 360 });
});

class FakeWindow {
  constructor(host) {
    this.host = host;
    this.handlers = {};
    this.log = [];
    this.destroyed = false;
    this.shown = false;
  }
  on(name, fn) { (this.handlers[name] ||= []).push(fn); return this; }
  removeListener(name, fn) { this.handlers[name] = (this.handlers[name] || []).filter((f) => f !== fn); return this; }
  emit(name) { for (const fn of [...(this.handlers[name] || [])]) fn(); }
  setBounds(bounds) { this.log.push(["setBounds", bounds, this.shown]); }
  setSkipTaskbar(value) { this.log.push(["setSkipTaskbar", value, this.shown]); }
  isDestroyed() { return this.destroyed; }
  destroy() { this.destroyed = true; this.emit("closed"); }
}

function makeHost() {
  const host = {
    win: null,
    opens: 0,
    closes: 0,
    open(id) {
      assert.equal(id, "radial");
      host.opens += 1;
      if (!host.win || host.win.destroyed) host.win = new FakeWindow(host);
      return host.win;
    },
    isOpen(id) { assert.equal(id, "radial"); return !!host.win && !host.win.destroyed; },
    close(id) { assert.equal(id, "radial"); host.closes += 1; if (host.win) host.win.destroy(); },
  };
  return host;
}

function fakeScreen(displays) {
  return {
    getAllDisplays: () => displays,
    getPrimaryDisplay: () => displays[0],
    getDisplayNearestPoint: (point) => displays.find((d) => point.x >= d.bounds.x && point.x < d.bounds.x + d.bounds.width) || displays[0],
  };
}
const primary = { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea };
const left = { id: 2, bounds: { x: -1920, y: 0, width: 1920, height: 1080 }, workArea: { x: -1920, y: 0, width: 1920, height: 1040 } };

function controllerSetup(options = {}) {
  const host = makeHost();
  const ctl = createRadialController({
    host,
    getPetBounds: () => ("pet" in options ? options.pet : { x: 900, y: 500, width: 100, height: 100 }),
    screen: fakeScreen(options.displays || [primary]),
  });
  return { host, ctl };
}

// The host opens the ring without a taskbar button (skipTaskbar in nyx-ui-surfaces.js), so the controller only places it.
test("open places the window on the pet before it shows", () => {
  const { host, ctl } = controllerSetup();
  assert.equal(ctl.open(), "opened");
  assert.deepEqual(host.win.log, [
    ["setBounds", { x: 760, y: 360, width: 380, height: 380 }, false],
  ]);
});

test("a second open closes it", () => {
  const { host, ctl } = controllerSetup();
  assert.equal(ctl.open(), "opened");
  assert.equal(ctl.open(), "closed");
  assert.equal(host.closes, 1);
  assert.equal(ctl.open(), "opened");
  assert.equal(host.opens, 2);
});

test("a window the host already destroyed does not turn the next open into a close", () => {
  const { host, ctl } = controllerSetup();
  ctl.open();
  host.win.destroy();
  assert.equal(ctl.open(), "opened");
});

test("the display is the one under the anchor, falling back to the pet", () => {
  const pet = { x: -300, y: 400, width: 100, height: 100 };
  const { host, ctl } = controllerSetup({ pet, displays: [primary, left] });
  ctl.open({ x: -250, y: 450 });
  assert.equal(host.win.log[0][1].x, -440, "centred on the pet at x -250, inside the left display");
  host.win.destroy();
  ctl.open();
  assert.equal(host.win.log[0][1].x, -440);
  host.win.destroy();
  // pet on the primary display but the anchor on the left one: the left work area clamps it
  const edge = controllerSetup({ pet: { x: 10, y: 400, width: 100, height: 100 }, displays: [primary, left] });
  edge.ctl.open({ x: -40, y: 450 });
  assert.equal(edge.host.win.log[0][1].x, -380, "clamped into the left display's work area");
});

test("without a pet the window centres on the anchor, then on the primary display", () => {
  const withAnchor = controllerSetup({ pet: null });
  withAnchor.ctl.open({ x: 600, y: 400 });
  assert.deepEqual(withAnchor.host.win.log[0][1], { x: 410, y: 210, width: 380, height: 380 });
  const nothing = controllerSetup({ pet: null });
  nothing.ctl.open({ x: "left", y: NaN });
  assert.deepEqual(nothing.host.win.log[0][1], { x: 770, y: 330, width: 380, height: 380 });
});

test("blur before focus keeps the radial open, a later blur closes it, a held blur does not", async () => {
  const { host, ctl } = controllerSetup();
  ctl.open();
  const win = host.win;
  win.emit("blur");
  assert.equal(host.closes, 0);
  win.emit("focus");
  let finish;
  const pending = holdOpen("radial", new Promise((resolve) => { finish = resolve; }));
  win.emit("blur");
  assert.equal(host.closes, 0);
  finish();
  await pending;
  win.emit("blur");
  assert.equal(host.closes, 1);
});

// ---- the More list ----

function menuSetup(options = {}) {
  const calls = [];
  const labels = { wake: "Wake", sleep: "Sleep", showPet: "Show Pet", hidePet: "Hide Pet", startOnLogin: "Start on login", openDashboard: "Open Dashboard", quit: "Quit", sendToDisplay: "Send to display" };
  const ctx = {
    doNotDisturb: false,
    petHidden: false,
    openAtLogin: true,
    getMiniMode: () => !!options.mini,
    enableDoNotDisturb: () => calls.push("dnd-on"),
    disableDoNotDisturb: () => calls.push("dnd-off"),
    togglePetVisibility: () => calls.push("toggle-pet"),
    openDashboard: () => calls.push("dashboard"),
    ...(options.ctx || {}),
  };
  const menu = {
    t: (key) => labels[key] || key,
    buildMiniModeMenuItem: () => ({ label: "Mini Mode", enabled: options.miniEnabled !== false, click: () => calls.push("mini") }),
    buildDisplaySubmenu: (displays) => displays.map((d, i) => ({ label: "Display " + (i + 1), enabled: i !== 0, click: () => calls.push("display-" + d.id) })),
    requestAppQuit: () => calls.push("quit"),
  };
  const more = createMoreEntries({ getMenu: () => menu, getMenuCtx: () => ctx, screen: fakeScreen(options.displays || [primary]) });
  return { more, calls, ctx, menu };
}

test("with one display the list has no display entry, and never the auto-approve switch", () => {
  const { more } = menuSetup();
  const entries = more.list();
  assert.deepEqual(entries.map((e) => e.id), ["mini", "dnd", "hide", "pin", "login", "dashboard", "quit"]);
  assert.deepEqual(entries[0], { id: "mini", label: "Mini Mode", enabled: true });
  assert.deepEqual(entries.find((e) => e.id === "login"), { id: "login", label: "Start on login", enabled: true, checked: true });
  assert.ok(!JSON.stringify(entries).toLowerCase().includes("approve"));
});

test("two displays add the display entry with one child per display, in the native order", () => {
  const { more, calls } = menuSetup({ displays: [primary, left] });
  const entries = more.list();
  assert.deepEqual(entries.map((e) => e.id), ["mini", "dnd", "hide", "display", "pin", "login", "dashboard", "quit"]);
  const display = entries.find((e) => e.id === "display");
  assert.equal(display.label, "Send to display");
  assert.deepEqual(display.children, [
    { id: "display:0", label: "Display 1", enabled: false },
    { id: "display:1", label: "Display 2", enabled: true },
  ]);
  more.run("display:1");
  assert.deepEqual(calls, ["display-2"]);
  assert.throws(() => more.run("display:0"), /disabled/);
  assert.throws(() => more.run("display"), /not an action|choose/i);
});

test("mini mode hides the display entry", () => {
  const { more } = menuSetup({ displays: [primary, left], mini: true });
  assert.ok(!more.list().some((e) => e.id === "display"));
});

test("a mini mode item that is disabled in a transition lists as disabled and refuses to run", () => {
  const { more, calls } = menuSetup({ miniEnabled: false });
  assert.equal(more.list()[0].enabled, false);
  assert.throws(() => more.run("mini"), /disabled/);
  assert.deepEqual(calls, []);
});

test("run follows the native menu: sleep or wake, hide or show, dashboard, quit", () => {
  const sleeping = menuSetup({ ctx: { doNotDisturb: true, petHidden: true } });
  const entries = sleeping.more.list();
  assert.equal(entries.find((e) => e.id === "dnd").label, "Wake");
  assert.equal(entries.find((e) => e.id === "hide").label, "Show Pet");
  sleeping.more.run("dnd");
  sleeping.more.run("hide");
  assert.deepEqual(sleeping.calls, ["dnd-off", "toggle-pet"]);

  const awake = menuSetup();
  awake.more.list();
  for (const id of ["dnd", "mini", "dashboard", "quit"]) awake.more.run(id);
  assert.deepEqual(awake.calls, ["dnd-on", "mini", "dashboard", "quit"]);
});

test("run('login') flips the start-on-login setting through the menu context", () => {
  const { more, ctx } = menuSetup();
  more.list();
  more.run("login");
  assert.equal(ctx.openAtLogin, false);
  more.run("login");
  assert.equal(ctx.openAtLogin, true);
});

test("run builds the list itself when it was never listed, and rejects unknown ids", () => {
  const { more, calls } = menuSetup();
  more.run("dashboard");
  assert.deepEqual(calls, ["dashboard"]);
  assert.throws(() => more.run("auto-approve"), /unknown/i);
  assert.throws(() => more.run(undefined), /unknown/i);
});

test("the entries are plain data that survives structured cloning", () => {
  const { more } = menuSetup({ displays: [primary, left] });
  assert.deepEqual(structuredClone(more.list()), more.list());
});

test("a menu that is not created yet is an error the page can show", () => {
  const more = createMoreEntries({ getMenu: () => null, getMenuCtx: () => null, screen: fakeScreen([primary]) });
  assert.throws(() => more.list(), /not ready/);
});

test("create reads nothing from deps and wires the radial domain", () => {
  const trap = new Proxy({}, { get() { throw new Error("deps read during create"); } });
  const mod = create(trap);
  assert.equal(typeof mod.open, "function");
  assert.equal(typeof mod.handlers.getMore, "function");
  assert.equal(typeof mod.handlers.run, "function");

  const host = makeHost();
  const live = create({
    host,
    screen: fakeScreen([primary]),
    getPetBounds: () => ({ x: 900, y: 500, width: 100, height: 100 }),
    getMenu: () => menuSetup().menu,
    getMenuCtx: () => menuSetup().ctx,
  });
  assert.equal(live.open({ x: 950, y: 550 }), "opened");
  assert.deepEqual(live.handlers.getMore().map((e) => e.id), ["mini", "dnd", "hide", "pin", "login", "calls", "dashboard", "quit"]);
  assert.equal(live.handlers.getMore().find((e) => e.id === "calls").label, "Call briefs");
  assert.throws(() => live.handlers.run({}), /unknown/i);
  const opened = [];
  host.open = (id) => { opened.push(id); return { on() {}, setBounds() {}, setSkipTaskbar() {}, isDestroyed: () => false }; };
  live.handlers.run({ id: "calls" });
  assert.deepEqual(opened, ["brief"], "Call briefs opens the brief viewer");
});

test("More has the focus timer after the pin: it starts 25 minutes, or stops the one that runs", () => {
  const setup = menuSetup();
  const calls = [];
  let focus = null;
  const care = {
    focus: () => focus,
    handlers: {
      startFocus: (payload) => { calls.push(["start", payload]); focus = { endsAt: 1, lead: 1 }; return { ok: true }; },
      stopFocus: () => { calls.push(["stop"]); focus = null; },
    },
  };
  const deps = { host: makeHost(), screen: fakeScreen([primary]), getMenu: () => setup.menu, getMenuCtx: () => setup.ctx, getCare: () => care };
  const live = create(deps);
  const entry = () => live.handlers.getMore().find((e) => e.id === "focus");
  assert.deepEqual(live.handlers.getMore().map((e) => e.id), ["mini", "dnd", "hide", "pin", "focus", "login", "calls", "dashboard", "quit"]);
  assert.deepEqual(entry(), { id: "focus", label: "Focus for 25 minutes", enabled: true });
  live.handlers.run({ id: "focus" });
  assert.deepEqual(entry(), { id: "focus", label: "Stop focus", enabled: true });
  live.handlers.run({ id: "focus" });
  assert.equal(entry().label, "Focus for 25 minutes");
  assert.deepEqual(calls, [["start", { minutes: 25 }], ["stop"]]);

  deps.getCare = () => undefined; // the care domain did not load
  assert.equal(entry(), undefined);
});

test("a click on Stop focus as the timer ends does not start a new one", () => {
  const setup = menuSetup();
  const calls = [];
  let focus = { endsAt: 1, lead: 1 };
  const care = { focus: () => focus, handlers: { startFocus: () => calls.push("start"), stopFocus: () => calls.push("stop") } };
  const live = create({ host: makeHost(), screen: fakeScreen([primary]), getMenu: () => setup.menu, getMenuCtx: () => setup.ctx, getCare: () => care });
  live.handlers.getMore();
  focus = null;
  live.handlers.run({ id: "focus" });
  assert.deepEqual(calls, ["stop"]);
});

// ---- the pet steps aside (nyx-pet-hop.js is wired through these two hooks in main.js) ----

test("onPlaced hears the ring's bounds as the window is placed, and a throwing hook does not stop the ring", () => {
  const placed = [];
  const host = makeHost();
  const ctl = createRadialController({
    host,
    getPetBounds: () => ({ x: 900, y: 500, width: 100, height: 100 }),
    screen: fakeScreen([primary]),
    onPlaced: (bounds) => placed.push(bounds),
  });
  assert.equal(ctl.open(), "opened");
  assert.deepEqual(placed, [{ x: 760, y: 360, width: 380, height: 380 }]);
  assert.deepEqual(host.win.log[0][1], placed[0]);

  const failing = createRadialController({
    host: makeHost(),
    getPetBounds: () => ({ x: 900, y: 500, width: 100, height: 100 }),
    screen: fakeScreen([primary]),
    onPlaced: () => { throw new Error("the pet is gone"); },
  });
  assert.equal(failing.open(), "opened");
});

test("create passes the placed ring to onRadialPlaced, and a click on mini, hide, a display or quit tells beforeRadialAction first", () => {
  const setup = menuSetup({ displays: [primary, left] });
  const placed = [];
  const live = create({
    host: makeHost(),
    screen: fakeScreen([primary, left]),
    getPetBounds: () => ({ x: 900, y: 500, width: 100, height: 100 }),
    getMenu: () => setup.menu,
    getMenuCtx: () => setup.ctx,
    onRadialPlaced: (bounds) => placed.push(bounds),
    beforeRadialAction: (id) => setup.calls.push("before:" + id),
  });
  live.open();
  assert.equal(placed.length, 1);
  live.handlers.getMore();
  for (const id of ["mini", "hide", "display:1", "quit", "dnd", "login", "dashboard"]) live.handlers.run({ id });
  assert.deepEqual(setup.calls, ["before:mini", "mini", "before:hide", "toggle-pet", "before:display:1", "display-2", "before:quit", "quit", "dnd-on", "dashboard"]);
});

test("a throwing beforeRadialAction does not stop the action", () => {
  const setup = menuSetup();
  const live = create({
    host: makeHost(),
    screen: fakeScreen([primary]),
    getMenu: () => setup.menu,
    getMenuCtx: () => setup.ctx,
    beforeRadialAction: () => { throw new Error("nope"); },
  });
  live.handlers.getMore();
  live.handlers.run({ id: "quit" });
  assert.deepEqual(setup.calls, ["quit"]);
});

test("a disabled entry never reaches beforeRadialAction", () => {
  const setup = menuSetup({ miniEnabled: false });
  const before = [];
  const live = create({
    host: makeHost(),
    screen: fakeScreen([primary]),
    getMenu: () => setup.menu,
    getMenuCtx: () => setup.ctx,
    beforeRadialAction: (id) => before.push(id),
  });
  live.handlers.getMore();
  assert.throws(() => live.handlers.run({ id: "mini" }), /disabled/);
  assert.deepEqual(before, []);
});
