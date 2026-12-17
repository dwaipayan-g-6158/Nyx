"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");

const {
  createPetInput,
  createGestureClassifier,
  CLICK_WINDOW_MS,
  RAPID_WINDOW_MS,
  LONG_PRESS_MS,
  HOVER_DWELL_MS,
} = require("../src/nyx-pet-input");

function fakeClock() {
  let t = 0;
  let seq = 0;
  const timers = [];
  return {
    now: () => t,
    setTimeoutFn(cb, ms) {
      const timer = { id: ++seq, cb, due: t + Math.max(0, ms), cleared: false };
      timers.push(timer);
      return timer;
    },
    clearTimeoutFn(timer) { if (timer) timer.cleared = true; },
    advanceTo(target) {
      for (;;) {
        const next = timers
          .filter((x) => !x.cleared && x.due <= target)
          .sort((a, b) => a.due - b.due || a.id - b.id)[0];
        if (!next) break;
        t = next.due;
        next.cleared = true;
        next.cb();
      }
      t = target;
    },
    pending: () => timers.filter((x) => !x.cleared),
  };
}

function setup() {
  const calls = [];
  const handlers = {
    openChat: () => calls.push(["openChat", clock.now()]),
    startVoice: () => calls.push(["startVoice", clock.now()]),
    openRadial: (anchor) => calls.push(["openRadial", anchor, clock.now()]),
    playReaction: (kind) => calls.push(["playReaction", kind, clock.now()]),
    dropFiles: (paths) => calls.push(["dropFiles", paths]),
  };
  const clock = fakeClock();
  const input = createPetInput(handlers);
  const g = createGestureClassifier(input, clock);
  function clickAt(t) {
    clock.advanceTo(t);
    g.pointerDown(10, 10, { x: 110, y: 210 });
    g.pointerUp();
  }
  return { calls, clock, input, g, clickAt };
}

describe("nyx-pet-input constants", () => {
  it("match spec D5", () => {
    assert.strictEqual(CLICK_WINDOW_MS, 400);
    assert.strictEqual(RAPID_WINDOW_MS, 600);
    assert.strictEqual(LONG_PRESS_MS, 500);
    assert.strictEqual(HOVER_DWELL_MS, 700);
  });
});

describe("createPetInput (C13)", () => {
  it("maps each gesture to its handler", () => {
    const { calls, input } = setup();
    input.onSingleClick();
    input.onDoubleClick();
    input.onRapidClicks(3);
    input.onRapidClicks(5);
    input.onLongPress({ x: 1, y: 2 });
    assert.deepStrictEqual(calls.map((c) => c.slice(0, 2)), [
      ["openChat", 0],
      ["startVoice", 0],
      ["playReaction", "annoyed"],
      ["playReaction", "flail"],
      ["openRadial", { x: 1, y: 2 }],
    ]);
  });

  it("(f) onDrop([]) is a no-op and a path list goes to dropFiles", () => {
    const { calls, input } = setup();
    input.onDrop([]);
    input.onDrop(undefined);
    input.onDrop(["", 5]);
    assert.deepStrictEqual(calls, []);
    input.onDrop(["C:/a.pdf", "", "C:/b.txt"]);
    assert.deepStrictEqual(calls, [["dropFiles", ["C:/a.pdf", "C:/b.txt"]]]);
  });

  it("tolerates missing handlers", () => {
    const input = createPetInput({});
    input.onSingleClick();
    input.onDoubleClick();
    input.onRapidClicks(4);
    input.onLongPress({ x: 0, y: 0 });
    input.onDrop(["x"]);
  });
});

describe("gesture classifier", () => {
  it("(a) one click opens chat exactly 400 ms after release", () => {
    const { calls, clock, clickAt } = setup();
    clickAt(0);
    clock.advanceTo(399);
    assert.deepStrictEqual(calls, []);
    clock.advanceTo(2000);
    assert.deepStrictEqual(calls, [["openChat", 400]]);
  });

  it("(b) two clicks 200 ms apart start voice once, by 600 ms, never chat", () => {
    const { calls, clock, clickAt } = setup();
    clickAt(0);
    clickAt(200);
    clock.advanceTo(5000);
    assert.deepStrictEqual(calls, [["startVoice", 600]]);
  });

  it("(c) clicks at 0, 200 and 590 ms are rapid: annoyed 400 ms after the last, no voice", () => {
    const { calls, clock, clickAt } = setup();
    clickAt(0);
    clickAt(200);
    clickAt(590);
    clock.advanceTo(5000);
    assert.deepStrictEqual(calls, [["playReaction", "annoyed", 990]]);
  });

  it("(c) a third click at 610 ms gives a double and then a new single", () => {
    const { calls, clock, clickAt } = setup();
    clickAt(0);
    clickAt(200);
    clickAt(610);
    clock.advanceTo(5000);
    assert.deepStrictEqual(calls, [["startVoice", 600], ["openChat", 1010]]);
  });

  it("(d) four or more clicks give flail", () => {
    const { calls, clock, clickAt } = setup();
    clickAt(0);
    clickAt(150);
    clickAt(300);
    clickAt(450);
    clickAt(700);
    clock.advanceTo(5000);
    assert.deepStrictEqual(calls, [["playReaction", "flail", 1100]]);
  });

  it("(e) a 500 ms still hold opens the radial once and the release opens nothing", () => {
    const { calls, clock, g } = setup();
    g.pointerDown(50, 60, { x: 150, y: 260 });
    g.pointerMove(52, 61);
    clock.advanceTo(499);
    assert.deepStrictEqual(calls, []);
    clock.advanceTo(500);
    assert.strictEqual(g.isLongPressActive(), true);
    g.pointerMove(80, 90);
    assert.strictEqual(g.pointerUp(), 0);
    clock.advanceTo(5000);
    assert.deepStrictEqual(calls, [["openRadial", { x: 150, y: 260 }, 500]]);
    assert.strictEqual(g.isLongPressActive(), false);
  });

  it("(e) moving more than 3 px first cancels the long press and the click", () => {
    const { calls, clock, g } = setup();
    g.pointerDown(50, 60, { x: 150, y: 260 });
    clock.advanceTo(100);
    g.pointerMove(54, 60);
    clock.advanceTo(800);
    assert.strictEqual(g.pointerUp(), 0);
    clock.advanceTo(5000);
    assert.deepStrictEqual(calls, []);
  });

  it("a press holds a pending single until its release", () => {
    const { calls, clock, g, clickAt } = setup();
    clickAt(0);
    clock.advanceTo(100);
    g.pointerDown(10, 10, null);
    clock.advanceTo(450);
    assert.deepStrictEqual(calls, []);
    g.pointerUp();
    clock.advanceTo(5000);
    assert.deepStrictEqual(calls, [["startVoice", 600]]);
  });

  it("a long press drops a pending single click", () => {
    const { calls, clock, g, clickAt } = setup();
    clickAt(0);
    clock.advanceTo(100);
    g.pointerDown(10, 10, { x: 1, y: 1 });
    clock.advanceTo(5000);
    g.pointerUp();
    clock.advanceTo(9000);
    assert.deepStrictEqual(calls, [["openRadial", { x: 1, y: 1 }, 600]]);
  });

  it("abort() drops an unfired press and a held sequence: no late radial, no stray voice", () => {
    const { calls, clock, g, clickAt } = setup();
    clickAt(0);
    clock.advanceTo(100);
    g.pointerDown(10, 10, { x: 1, y: 1 });
    g.abort();
    clock.advanceTo(5000);
    assert.deepStrictEqual(calls, []);
    clickAt(60000);
    clock.advanceTo(70000);
    assert.deepStrictEqual(calls, [["openChat", 60400]]);
  });

  it("abort() keeps a fired long press so its release opens nothing", () => {
    const { calls, clock, g } = setup();
    g.pointerDown(10, 10, { x: 1, y: 1 });
    clock.advanceTo(500);
    g.abort();
    assert.strictEqual(g.pointerUp(), 0);
    clock.advanceTo(5000);
    assert.deepStrictEqual(calls, [["openRadial", { x: 1, y: 1 }, 500]]);
  });

  it("a press that never released does not turn the next click into a double", () => {
    const { calls, clock, g, clickAt } = setup();
    clickAt(0);
    clock.advanceTo(100);
    g.pointerDown(10, 10, null);
    g.pointerMove(10, 10);
    // no pointerUp, no abort; long press fires and clears the sequence anyway,
    // so model the stale case directly: a second down without an up
    g.pointerDown(10, 10, null);
    g.pointerUp();
    clock.advanceTo(5000);
    assert.deepStrictEqual(calls, [["openChat", 500]]);
  });

  it("pointerUp returns the click number in the sequence", () => {
    const { g, clock } = setup();
    g.pointerDown(0, 0, null);
    assert.strictEqual(g.pointerUp(), 1);
    clock.advanceTo(100);
    assert.strictEqual(g.pointerUp(), 2);
  });

  it("cancel() drops everything pending; cancelBurst() drops only a rapid burst", () => {
    const a = setup();
    a.clickAt(0);
    a.g.cancel();
    a.clock.advanceTo(5000);
    assert.deepStrictEqual(a.calls, []);

    const b = setup();
    b.clickAt(0);
    b.clickAt(100);
    b.clickAt(200);
    b.g.cancelBurst();
    b.clock.advanceTo(5000);
    assert.deepStrictEqual(b.calls, []);

    const c = setup();
    c.clickAt(0);
    c.g.cancelBurst();
    c.clock.advanceTo(5000);
    assert.deepStrictEqual(c.calls, [["openChat", 400]]);
  });

  it("publishes globalThis.NyxPetInput for the hit window", () => {
    assert.strictEqual(typeof globalThis.NyxPetInput.createPetInput, "function");
  });
});
