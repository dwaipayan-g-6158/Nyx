"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createChatWindow, MODES, normalizeNote } = require("../src/nyx-ui-chat-window");

const workArea = { x: 0, y: 0, width: 1920, height: 1040 };
const pet = { x: 1000, y: 300, width: 200, height: 200 };

class FakeWindow {
  constructor(options = {}) {
    this.bounds = { x: 5, y: 5, width: 440, height: 380 };
    this.handlers = {};
    this.log = [];
    this.visible = true;
    this.destroyed = false;
    this.emitOnSetBounds = !!options.emitOnSetBounds;
    // The worst case a real window may show (assumed, not observed in Electron): a minimum above the
    // current size grows the window at once, and bounds below the minimum are clamped up to it.
    this.enforceMinimum = !!options.enforceMinimum;
    this.minimum = [0, 0];
  }
  on(name, fn) { (this.handlers[name] ||= []).push(fn); return this; }
  removeListener(name, fn) { this.handlers[name] = (this.handlers[name] || []).filter(f => f !== fn); return this; }
  emit(name, ...args) { for (const fn of [...(this.handlers[name] || [])]) fn(...args); }
  getBounds() { return { ...this.bounds }; }
  setBounds(bounds) {
    this.bounds = { ...bounds };
    if (this.enforceMinimum) {
      this.bounds.width = Math.max(this.bounds.width, this.minimum[0]);
      this.bounds.height = Math.max(this.bounds.height, this.minimum[1]);
    }
    this.log.push(["setBounds", { ...bounds }]);
    if (this.emitOnSetBounds) { this.emit("moved"); this.emit("resized"); }
  }
  setMinimumSize(w, h) {
    this.log.push(["setMinimumSize", w, h]);
    this.minimum = [w, h];
    if (this.enforceMinimum && (this.bounds.width < w || this.bounds.height < h)) {
      this.bounds = { ...this.bounds, width: Math.max(this.bounds.width, w), height: Math.max(this.bounds.height, h) };
      this.log.push(["resized", { ...this.bounds }]);
      this.emit("resized");
    }
  }
  hide() { this.visible = false; this.log.push(["hide"]); }
  showInactive() { this.visible = true; this.log.push(["showInactive"]); }
  isVisible() { return this.visible; }
  isDestroyed() { return this.destroyed; }
  destroy() { this.destroyed = true; this.emit("closed"); }
}

function makeHost(windowOptions) {
  const host = {
    holds: 0,
    win: null,
    opened: 0,
    closed: 0,
    open(id) {
      assert.equal(id, "chat");
      if (!host.win || host.win.destroyed) { host.win = new FakeWindow(windowOptions); host.opened += 1; }
      return host.win;
    },
    isOpen(id) { assert.equal(id, "chat"); return !!host.win && !host.win.destroyed; },
    close(id) { assert.equal(id, "chat"); host.closed += 1; if (host.win) host.win.destroy(); },
    hold(id, reason) {
      assert.equal(id, "chat");
      assert.ok(reason);
      host.holds += 1;
      let released = false;
      return () => { if (!released) { released = true; host.holds -= 1; } };
    },
  };
  return host;
}

function setup(overrides = {}) {
  const host = overrides.host || makeHost(overrides.windowOptions);
  const sent = [];
  const timers = [];
  const writes = [];
  let petBounds = "petBounds" in overrides ? overrides.petBounds : pet;
  let sizes = overrides.sizes || {};
  const closes = [];
  const ctl = createChatWindow({
    host,
    getPetBounds: () => petBounds,
    getWorkAreaFor: () => workArea,
    getBubblePos: () => overrides.bubblePos || { side: "left", dx: -45, dy: 45 },
    readSizes: () => sizes,
    writeSizes: (next) => { sizes = next; writes.push(JSON.parse(JSON.stringify(next))); },
    setTimeoutFn: (fn, ms) => { const timer = { fn, ms, live: true }; timers.push(timer); return timer; },
    clearTimeoutFn: (timer) => { if (timer) timer.live = false; },
    send: (event, data) => sent.push([event, data]),
    onClose: () => closes.push(true),
    onOpen: overrides.onOpen,
    keepOutOfTaskbar: overrides.keepOutOfTaskbar,
  });
  return {
    host, ctl, sent, timers, writes, closes,
    setPet: (next) => { petBounds = next; },
    runTimers: () => { for (const t of timers.filter(x => x.live)) { t.live = false; t.fn(); } },
  };
}

test("the modes carry the plan sizes and minimums", () => {
  assert.deepEqual(MODES.compact, { width: 440, height: 380, minWidth: 360, minHeight: 240 });
  assert.deepEqual(MODES.conversation, { width: 560, height: 620, minWidth: 420, minHeight: 360 });
  assert.deepEqual(MODES.workspace, { width: 960, height: 680, minWidth: 720, minHeight: 480 });
});

test("open places the window next to the pet by the old bubble side rules", () => {
  const { ctl, host } = setup();
  ctl.open({ mode: "compact" });
  assert.equal(host.opened, 1);
  assert.deepEqual(host.win.bounds, { x: 597, y: 255, width: 440, height: 380 });
  assert.ok(host.win.log.some(([name, w, h]) => name === "setMinimumSize" && w === 360 && h === 240));
  assert.equal(ctl.isOpen(), true);
});

test("open uses the saved size of the mode and clamps it to the minimum and the work area", () => {
  const saved = setup({ sizes: { conversation: { width: 600, height: 700 } } });
  saved.ctl.open({ mode: "conversation" });
  assert.equal(saved.host.win.bounds.width, 600);
  assert.equal(saved.host.win.bounds.height, 700);

  const small = setup({ sizes: { compact: { width: 100, height: 100 } } });
  small.ctl.open({ mode: "compact" });
  assert.equal(small.host.win.bounds.width, 360);
  assert.equal(small.host.win.bounds.height, 240);

  const huge = setup({ sizes: { workspace: { width: 5000, height: 5000 } } });
  huge.ctl.open({ mode: "workspace" });
  assert.equal(huge.host.win.bounds.width, 1920 - 16);
  assert.equal(huge.host.win.bounds.height, 1040 - 16);
  assert.ok(huge.host.win.bounds.x >= 8 && huge.host.win.bounds.y >= 8);
});

test("a corrupt size file is ignored", () => {
  const { ctl, host } = setup({ sizes: { compact: { width: "wide", height: NaN }, conversation: null } });
  ctl.open({ mode: "compact" });
  assert.equal(host.win.bounds.width, 440);
  assert.equal(host.win.bounds.height, 380);
});

test("without a pet position the window keeps its place and only takes the mode size", () => {
  const { ctl, host } = setup({ petBounds: null });
  ctl.open({ mode: "conversation" });
  assert.deepEqual(host.win.bounds, { x: 8, y: 8, width: 560, height: 620 });
});

test("setMode resizes, sets the mode's minimum and returns the size", () => {
  const { ctl, host } = setup();
  ctl.open({ mode: "compact" });
  host.win.log.length = 0;
  assert.deepEqual(ctl.setMode("workspace"), { width: 960, height: 680 });
  assert.equal(host.win.log[0][0], "setMinimumSize");
  assert.equal(host.win.log[1][0], "setBounds");
  assert.deepEqual(host.win.log.at(-1), ["setMinimumSize", 720, 480]);
  assert.equal(host.win.bounds.width, 960);
  assert.equal(host.win.bounds.height, 680);
  host.win.log.length = 0;
  assert.deepEqual(ctl.setMode("compact"), { width: 440, height: 380 });
  assert.deepEqual(host.win.log[0], ["setMinimumSize", 360, 240]);
  assert.throws(() => ctl.setMode("huge"), /mode/i);
});

test("a mode change applies the minimum size and the bounds together without an intermediate size", () => {
  const { ctl, host, setPet } = setup({ windowOptions: { enforceMinimum: true } });
  ctl.open({ mode: "compact" });
  for (const name of ["workspace", "compact", "conversation", "workspace", "conversation", "compact"]) {
    host.win.log.length = 0;
    const size = ctl.setMode(name);
    const steps = host.win.log.map(([step]) => step);
    assert.equal(steps[0], "setMinimumSize", name);
    assert.deepEqual(steps.filter((s) => s !== "setMinimumSize"), ["setBounds"], name + ": " + steps.join(","));
    assert.deepEqual(size, { width: MODES[name].width, height: MODES[name].height });
    assert.equal(host.win.bounds.width, MODES[name].width);
    assert.equal(host.win.bounds.height, MODES[name].height);
    assert.deepEqual(host.win.minimum, [MODES[name].minWidth, MODES[name].minHeight]);
  }
  // No size change was taken for the owner's: the window still follows the pet.
  setPet({ x: 400, y: 300, width: 200, height: 200 });
  const before = host.win.bounds.x;
  ctl.reposition();
  assert.notEqual(host.win.bounds.x, before);
});

test("setMode keeps the corner of a window the owner moved", () => {
  const { ctl, host } = setup();
  ctl.open({ mode: "compact" });
  host.win.bounds = { x: 300, y: 200, width: 440, height: 380 };
  host.win.emit("moved");
  ctl.setMode("conversation");
  assert.equal(host.win.bounds.x, 300);
  assert.equal(host.win.bounds.y, 200);
  assert.equal(host.win.bounds.width, 560);
});

test("setMode without a window returns the size and opens nothing", () => {
  const { ctl, host } = setup();
  assert.deepEqual(ctl.setMode("conversation"), { width: 560, height: 620 });
  assert.equal(host.opened, 0);
});

test("hold(true) takes one keep-alive and hold(false) releases it", () => {
  const { ctl, host } = setup();
  ctl.open({});
  ctl.hold(true);
  ctl.hold(true);
  assert.strictEqual(host.holds, 1);
  ctl.hold(false);
  assert.strictEqual(host.holds, 0);
  ctl.hold(false);
  assert.strictEqual(host.holds, 0);
});

test("a hold taken before the window closed does not block a hold after reopening", () => {
  const { ctl, host } = setup();
  ctl.open({});
  ctl.hold(true);
  host.win.destroy();
  host.holds = 0; // the host drops holds with the window
  ctl.open({});
  ctl.hold(true);
  assert.strictEqual(host.holds, 1);
});

test("an intent pushed before the renderer loads is returned once by takeIntent, then null", () => {
  const { ctl, sent } = setup();
  ctl.open({ mode: "conversation", ask: "Explain this" });
  assert.deepEqual(sent, []);
  assert.deepEqual(ctl.takeIntent(), { mode: "conversation", ask: "Explain this" });
  assert.equal(ctl.takeIntent(), null);
});

test("intents queued before the renderer loads are merged", () => {
  const { ctl } = setup();
  ctl.open({ mode: "compact" });
  ctl.pushIntent({ voice: true });
  assert.deepEqual(ctl.takeIntent(), { mode: "compact", voice: true });
});

test("once the renderer has taken its intent, later intents are pushed once and not queued", () => {
  const { ctl, sent } = setup();
  ctl.open({ mode: "compact" });
  ctl.takeIntent();
  ctl.open({ mode: "conversation", ask: "Again" });
  assert.deepEqual(sent, [["intent", { mode: "conversation", ask: "Again" }]]);
  assert.equal(ctl.takeIntent(), null);
});

test("a new window starts unready: the first intent is queued again after a close", () => {
  const { ctl, host, sent } = setup();
  ctl.open({ mode: "compact" });
  ctl.takeIntent();
  host.win.destroy();
  ctl.open({ mode: "compact", voice: true });
  assert.deepEqual(sent, []);
  assert.deepEqual(ctl.takeIntent(), { mode: "compact", voice: true });
});

test("an unread intent does not survive its window", () => {
  const { ctl, host } = setup();
  ctl.open({ mode: "compact", ask: "old" });
  host.win.destroy();
  ctl.open({ mode: "compact" });
  assert.deepEqual(ctl.takeIntent(), { mode: "compact" });
});

test("open without an intent still reports the mode", () => {
  const { ctl } = setup();
  ctl.open();
  assert.deepEqual(ctl.takeIntent(), { mode: "compact" });
});

test("normalizeNote gives plain one-line text of at most 500 characters", () => {
  assert.equal(normalizeNote("  Call Ana  "), "Call Ana");
  assert.equal(normalizeNote("a\u0000b\u0007c\u001bd\u007fe\u009ff"), "a b c d e f");
  assert.equal(normalizeNote("one\r\ntwo\n\n\tthree   four"), "one two three four");
  assert.equal(normalizeNote("x".repeat(2000)), "x".repeat(500));
  assert.equal(normalizeNote("[x](https://evil.example) **b**"), "[x](https://evil.example) **b**", "markdown and links are the renderer's to show as text");
  assert.equal(normalizeNote("inv\u200Boice\u202Egnp.exe"), "invoicegnp.exe", "an override and a zero-width space inside a word vanish without a gap");
  assert.equal(normalizeNote("\uFEFFa\u200Eb\u2066c\u2069d\u061Ce"), "abcde", "byte order mark, direction marks and isolates");
  assert.equal(normalizeNote("a\u{E0041}b"), "ab", "tag characters");
  assert.equal(normalizeNote("a \u202E b"), "a b", "the spaces around a format character still collapse");
  assert.equal(normalizeNote("\u200B\u202E\uFEFF"), "");
  for (const bad of [undefined, null, 42, true, ["a"], { text: "x" }, "", "   ", "\u0000\n\t"]) assert.equal(normalizeNote(bad), "", String(bad));
});

test("normalizeNote keeps the joiners that emoji sequences and some scripts need", () => {
  const family = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}";
  const malayalam = "\u0D28\u0D4D\u200D";
  const devanagari = "\u0915\u094D\u200D\u0937";
  const persian = "\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645";
  for (const joined of [family, malayalam, devanagari, persian]) assert.equal(normalizeNote(joined), joined);
  assert.equal(normalizeNote("  " + family + "\u200B \u202E" + persian + "\uFEFF  "), family + " " + persian, "a joiner stays while a zero-width space, an override and a byte order mark go");
});

test("normalizeNote cuts at 500 code points, never inside a surrogate pair, and trims after the cut", () => {
  const smile = "\u{1F600}";
  assert.equal(normalizeNote("x".repeat(499) + smile + "yy"), "x".repeat(499) + smile, "an emoji that ends at the cut stays whole");
  assert.equal(normalizeNote("x".repeat(500) + smile), "x".repeat(500), "an emoji past the cut goes");
  assert.equal(normalizeNote(smile.repeat(600)), smile.repeat(500));
  assert.equal(normalizeNote("x".repeat(499) + " yyyy"), "x".repeat(499), "a space left at the cut is trimmed");
  assert.equal(normalizeNote("word ".repeat(400)), ("word ".repeat(100)).trim());
});

test("open() delivers intent.note normalized", () => {
  const { ctl } = setup();
  const wanted = { mode: "compact", note: "  Reminder:\tcall\u0000 Ana\r\nat   noon  " };
  ctl.open(wanted);
  assert.deepEqual(ctl.takeIntent(), { mode: "compact", note: "Reminder: call Ana at noon" });
  assert.equal(wanted.note, "  Reminder:\tcall\u0000 Ana\r\nat   noon  ", "the caller's intent is not changed");
  const huge = setup();
  huge.ctl.open({ mode: "compact", note: "x".repeat(2000) });
  assert.deepEqual(huge.ctl.takeIntent(), { mode: "compact", note: "x".repeat(500) });
});

test("a note is delivered the same way once the renderer has loaded", () => {
  const { ctl, sent } = setup();
  ctl.open({ mode: "compact" });
  ctl.takeIntent();
  ctl.open({ mode: "compact", note: "Claude\nneeds you" });
  assert.deepEqual(sent, [["intent", { mode: "compact", note: "Claude needs you" }]]);
});

test("open() drops a note that is empty or not a string and leaves other intents alone", () => {
  for (const bad of ["", "  \n ", "\u0000", undefined, null, 7, { text: "x" }, ["x"]]) {
    const { ctl } = setup();
    ctl.open({ mode: "compact", ask: "Explain", note: bad });
    assert.deepEqual(ctl.takeIntent(), { mode: "compact", ask: "Explain" }, String(bad));
  }
  const { ctl } = setup();
  ctl.open({ mode: "conversation", voice: true });
  assert.deepEqual(ctl.takeIntent(), { mode: "conversation", voice: true });
});

test("a manual move stops pet-follow, through later opens too, until the window is reopened", () => {
  const { ctl, host, setPet } = setup();
  ctl.open({ mode: "compact" });
  host.win.bounds = { x: 40, y: 40, width: 440, height: 380 };
  host.win.emit("moved");
  host.win.log.length = 0;
  setPet({ x: 300, y: 300, width: 200, height: 200 });
  ctl.reposition();
  assert.deepEqual(host.win.log, []);
  // A hotkey press, an ask or a drop calls open on the window that is already there.
  ctl.open({ mode: "compact", voice: true });
  assert.equal(host.win.bounds.x, 40);
  assert.equal(host.win.bounds.y, 40);
  host.win.destroy();
  ctl.open({ mode: "compact" });
  assert.notEqual(host.win.bounds.x, 40);
  host.win.log.length = 0;
  ctl.reposition();
  assert.ok(host.win.log.some(([name]) => name === "setBounds"));
});

test("a window the host opened on its own is adopted: sized, held, and fed intents as pushes", () => {
  const { ctl, host, sent } = setup();
  const win = host.open("chat"); // --nyx-open=ui:chat or app.openSurface, not the controller
  win.log.length = 0;
  ctl.adopt(win);
  assert.deepEqual(win.bounds, { x: 597, y: 255, width: 440, height: 380 });
  assert.equal(ctl.takeIntent(), null);
  ctl.hold(true);
  assert.equal(host.holds, 1);
  assert.deepEqual(ctl.setMode("workspace"), { width: 960, height: 680 });
  assert.equal(win.bounds.width, 960);
  ctl.pushIntent({ ask: "later" });
  assert.deepEqual(sent, [["intent", { ask: "later" }]]);
  assert.equal(ctl.takeIntent(), null);
  win.emit("moved");
  win.log.length = 0;
  ctl.reposition();
  assert.deepEqual(win.log, []);
});

test("adopting the window the controller already owns, a missing one or a destroyed one does nothing", () => {
  const { ctl, host } = setup();
  ctl.open({ mode: "compact" });
  host.win.log.length = 0;
  ctl.adopt(host.win);
  ctl.adopt(null);
  ctl.adopt(undefined);
  assert.deepEqual(host.win.log, []);
  const stale = new FakeWindow();
  stale.destroyed = true;
  ctl.adopt(stale);
  assert.deepEqual(host.win.log, []);
});

test("open calls onOpen before the host opens the window, every time", () => {
  const order = [];
  const host = makeHost();
  const hostOpen = host.open;
  host.open = (id) => { order.push("host.open"); return hostOpen(id); };
  const { ctl } = setup({ host, onOpen: () => order.push("onOpen") });
  ctl.open({ mode: "compact" });
  assert.deepEqual(order, ["onOpen", "host.open"]);
  // A toast click or a hotkey press on a window that is already there still closes the strip.
  ctl.open({ mode: "compact" });
  assert.deepEqual(order, ["onOpen", "host.open", "onOpen", "host.open"]);
});

test("open does not call onOpen for a mode it refuses", () => {
  const calls = [];
  const { ctl, host } = setup({ onOpen: () => calls.push("onOpen") });
  assert.throws(() => ctl.open({ mode: "huge" }), /mode/i);
  assert.deepEqual(calls, []);
  assert.equal(host.opened, 0);
});

test("adopting a window the controller has not bound calls onOpen once", () => {
  const calls = [];
  const { ctl, host } = setup({ onOpen: () => calls.push("onOpen") });
  const win = host.open("chat"); // --nyx-open=ui:chat or app.openSurface, not the controller
  ctl.adopt(win);
  assert.deepEqual(calls, ["onOpen"]);
  ctl.adopt(win);
  assert.deepEqual(calls, ["onOpen"]);
});

test("adopting the window the controller already owns, a missing one or a destroyed one does not call onOpen", () => {
  const calls = [];
  const { ctl, host } = setup({ onOpen: () => calls.push("onOpen") });
  ctl.open({ mode: "compact" });
  assert.deepEqual(calls, ["onOpen"]);
  ctl.adopt(host.win);
  ctl.adopt(null);
  ctl.adopt(undefined);
  const stale = new FakeWindow();
  stale.destroyed = true;
  ctl.adopt(stale);
  assert.deepEqual(calls, ["onOpen"]);
});

test("a throwing onOpen does not stop the window opening or being adopted", () => {
  const throwing = () => { throw new Error("strip is gone"); };
  const opened = setup({ onOpen: throwing });
  assert.doesNotThrow(() => opened.ctl.open({ mode: "compact" }));
  assert.equal(opened.host.opened, 1);
  assert.deepEqual(opened.host.win.bounds, { x: 597, y: 255, width: 440, height: 380 });
  assert.equal(opened.ctl.isOpen(), true);

  const adopted = setup({ onOpen: throwing });
  const win = adopted.host.open("chat");
  assert.doesNotThrow(() => adopted.ctl.adopt(win));
  assert.deepEqual(win.bounds, { x: 597, y: 255, width: 440, height: 380 });
  assert.equal(adopted.ctl.isOpen(), true);
});

test("a manual resize also stops pet-follow", () => {
  const { ctl, host } = setup();
  ctl.open({ mode: "compact" });
  host.win.emit("resized");
  host.win.log.length = 0;
  ctl.reposition();
  assert.deepEqual(host.win.log, []);
});

test("the window's own setBounds is not mistaken for a manual move", () => {
  const { ctl, host } = setup({ windowOptions: { emitOnSetBounds: true } });
  ctl.open({ mode: "compact" });
  host.win.log.length = 0;
  ctl.reposition();
  assert.ok(host.win.log.some(([name]) => name === "setBounds"));
});

test("reposition follows the pet and re-picks the side", () => {
  const { ctl, host, setPet } = setup();
  ctl.open({ mode: "compact" });
  setPet({ x: 20, y: 300, width: 200, height: 200 });
  ctl.reposition();
  // left does not fit, so the window goes right of the pet
  assert.equal(host.win.bounds.x, 20 + 200 + 8 - 45);
});

test("a resize saves the new size of the current mode after 400 ms", () => {
  const { ctl, host, timers, writes, runTimers } = setup();
  ctl.open({ mode: "conversation" });
  host.win.bounds = { x: 100, y: 100, width: 700, height: 800 };
  host.win.emit("resized");
  assert.equal(timers.filter(t => t.live).length, 1);
  assert.equal(timers.find(t => t.live).ms, 400);
  assert.deepEqual(writes, []);
  host.win.emit("resized");
  assert.equal(timers.filter(t => t.live).length, 1);
  runTimers();
  assert.deepEqual(writes, [{ conversation: { width: 700, height: 800 } }]);
});

test("a plain move writes nothing when the size is unchanged", () => {
  const { ctl, host, writes, runTimers } = setup({ sizes: { compact: { width: 440, height: 380 } } });
  ctl.open({ mode: "compact" });
  host.win.emit("moved");
  runTimers();
  assert.deepEqual(writes, []);
});

test("setPetDragging hides the window for the drag and puts it back on the new side", () => {
  const { ctl, host, setPet } = setup();
  ctl.open({ mode: "compact" });
  host.win.log.length = 0;
  ctl.setPetDragging(true);
  assert.deepEqual(host.win.log, [["hide"]]);
  setPet({ x: 20, y: 300, width: 200, height: 200 });
  ctl.reposition();
  assert.equal(host.win.log.some(([name]) => name === "setBounds"), false);
  ctl.setPetDragging(false);
  const names = host.win.log.map(([name]) => name);
  assert.deepEqual(names.slice(-2), ["setBounds", "showInactive"]);
  assert.equal(host.win.visible, true);
});

test("setPetDragging keeps the window out of the taskbar when it shows it again", () => {
  const kept = [];
  const { ctl, host } = setup({ keepOutOfTaskbar: (w) => kept.push(w) });
  ctl.open({ mode: "compact" });
  ctl.setPetDragging(true);
  assert.deepEqual(kept, []);
  ctl.setPetDragging(false);
  assert.deepEqual(kept, [host.win]);
});

test("setPetDragging does nothing when no window is open or it was already hidden", () => {
  const { ctl, host } = setup();
  ctl.setPetDragging(true);
  ctl.setPetDragging(false);
  assert.equal(host.opened, 0);
  ctl.open({});
  host.win.visible = false;
  host.win.log.length = 0;
  ctl.setPetDragging(true);
  ctl.setPetDragging(false);
  assert.deepEqual(host.win.log, []);
});

test("toggle opens a closed window and closes an open one", () => {
  const { ctl, host } = setup();
  ctl.toggle();
  assert.equal(host.opened, 1);
  assert.equal(ctl.isOpen(), true);
  ctl.toggle();
  assert.equal(host.closed, 1);
  assert.equal(ctl.isOpen(), false);
});

test("pause is sent only while a window is open", () => {
  const { ctl, sent } = setup();
  ctl.pause();
  assert.deepEqual(sent, []);
  ctl.open({});
  ctl.pause();
  assert.deepEqual(sent, [["pause", undefined]]);
});

test("closing the window runs onClose and clears the follow, size and ready state", () => {
  const { ctl, host, closes, timers } = setup();
  ctl.open({ mode: "compact" });
  host.win.emit("resized");
  host.win.destroy();
  assert.deepEqual(closes, [true]);
  assert.equal(timers.filter(t => t.live).length, 0);
  assert.equal(ctl.isOpen(), false);
});

test("dispose drops the timers and the window listeners", () => {
  const { ctl, host, timers } = setup();
  ctl.open({ mode: "compact" });
  host.win.emit("resized");
  const win = host.win;
  ctl.dispose();
  assert.equal(timers.filter(t => t.live).length, 0);
  assert.equal((win.handlers.moved || []).length, 0);
  assert.equal((win.handlers.resized || []).length, 0);
  assert.equal((win.handlers.closed || []).length, 0);
});

// -- with the real nyx-ui host ----------------------------------------------

const path = require("node:path");
const { createNyxUiHost } = require("../src/nyx-ui-host");

class HostWindow extends FakeWindow {
  constructor(options) {
    super();
    this.options = options;
    this.bounds = { x: options.x, y: options.y, width: options.width, height: options.height };
    this.webContents = { send() {} };
  }
  once(name, fn) { return this.on(name, fn); }
  loadFile() { return Promise.resolve(); }
  loadURL() { return Promise.resolve(); }
  focus() {}
  show() { this.visible = true; }
}

function realHostSetup() {
  const timers = [];
  const closes = [];
  const host = createNyxUiHost({
    BrowserWindow: HostWindow,
    screen: {
      getPrimaryDisplay: () => ({ workArea }),
      getDisplayMatching: () => ({ workArea }),
      getDisplayNearestPoint: () => ({ workArea }),
      getCursorScreenPoint: () => ({ x: 0, y: 0 }),
    },
    nativeTheme: { shouldUseDarkColors: true },
    getPetBounds: () => pet,
    distDir: path.join("C:", "app", "ui-dist"),
    preloadPath: path.join("C:", "app", "src", "preload-nyx-ui.js"),
    fs: { existsSync: () => true },
    setTimeoutFn: (fn, ms) => { const t = { fn, ms, live: true }; timers.push(t); return t; },
    clearTimeoutFn: (t) => { if (t) t.live = false; },
    osRelease: "10.0.26200",
    platform: "win32",
    log: () => {},
  });
  const ctl = createChatWindow({
    host,
    getPetBounds: () => pet,
    getWorkAreaFor: () => workArea,
    getBubblePos: () => ({ side: "left", dx: -45, dy: 45 }),
    readSizes: () => ({}),
    writeSizes: () => {},
    send: () => {},
    onClose: () => closes.push(true),
  });
  return { host, ctl, timers, closes };
}

test("with the real host: the window is opaque, resizable and placed by the bubble rules", () => {
  const { host, ctl } = realHostSetup();
  ctl.open({ mode: "compact" });
  const win = host.open("chat");
  assert.equal(win.options.frame, false);
  assert.equal(win.options.transparent, false);
  assert.equal(win.options.resizable, true);
  assert.equal(win.options.minWidth, 360);
  assert.equal(win.options.minHeight, 240);
  assert.deepEqual(win.bounds, { x: 597, y: 255, width: 440, height: 380 });
});

test("with the real host: a busy chat survives closeIdle and closes once released", () => {
  const { host, ctl, closes } = realHostSetup();
  ctl.open({ mode: "compact" });
  const win = host.open("chat");
  win.emit("blur");
  ctl.hold(true);
  assert.equal(host.closeIdle(), 0);
  assert.equal(ctl.isOpen(), true);
  ctl.hold(false);
  assert.equal(host.closeIdle(), 1);
  assert.equal(ctl.isOpen(), false);
  assert.deepEqual(closes, [true]);
});

test("with the real host: closing and reopening gives a fresh window that can be held again", () => {
  const { host, ctl } = realHostSetup();
  ctl.open({ mode: "compact" });
  ctl.hold(true);
  host.close("chat");
  ctl.open({ mode: "compact" });
  const win = host.open("chat");
  win.emit("blur");
  ctl.hold(true);
  assert.equal(host.closeIdle(), 0);
});
