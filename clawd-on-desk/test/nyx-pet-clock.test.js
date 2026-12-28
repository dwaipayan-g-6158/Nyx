"use strict";

const test = require("node:test");
const assert = require("node:assert");
const { createPetClock, FRAME_MS } = require("../src/nyx-pet-clock");

// Fake timers and a fake DwmFlush whose frames the test hands out.
function setup(options = {}) {
  let at = 0;
  let nextId = 1;
  const timers = new Map();
  const frames = [];
  const clock = createPetClock({
    now: () => at,
    setTimeout: (fn, ms) => { timers.set(nextId, { fn, at: at + ms }); return nextId++; },
    clearTimeout: (id) => { timers.delete(id); },
    flush: (done) => { frames.push(done); },
    ...options,
  });
  return {
    clock,
    frames,
    timers,
    advance(ms) {
      at += ms;
      for (const [id, t] of [...timers]) if (t.at <= at && timers.delete(id)) t.fn();
    },
    frame(ok = true) { frames.shift()(ok); },
  };
}

test("a frame wait ends with the screen's refresh, once, and leaves no timer behind", () => {
  const s = setup();
  let runs = 0;
  s.clock.setTimeout(() => { runs++; }, FRAME_MS);
  s.advance(16);
  assert.strictEqual(runs, 0, "not on the 8 ms timer");
  s.frame();
  assert.strictEqual(runs, 1);
  assert.strictEqual(s.timers.size, 0);
  s.advance(1000);
  assert.strictEqual(runs, 1);
});

test("every other wait is an ordinary timer", () => {
  const s = setup();
  let runs = 0;
  s.clock.setTimeout(() => { runs++; }, 250);
  assert.strictEqual(s.frames.length, 0);
  s.advance(250);
  assert.strictEqual(runs, 1);
});

test("a cancelled frame does nothing when it arrives", () => {
  const s = setup();
  const handle = s.clock.setTimeout(() => assert.fail("ran"), FRAME_MS);
  s.clock.clearTimeout(handle);
  s.clock.clearTimeout(null);
  s.frame();
  s.advance(1000);
});

test("without frames the pet still moves, and only one DwmFlush is ever outstanding", () => {
  const s = setup();
  let runs = 0;
  const step = () => { runs++; s.clock.setTimeout(step, FRAME_MS); };
  s.clock.setTimeout(step, FRAME_MS);
  s.advance(50);
  assert.strictEqual(runs, 1, "the stuck limit takes the first step");
  for (let i = 0; i < 5; i++) s.advance(FRAME_MS);
  assert.strictEqual(runs, 6, "then the timer does");
  assert.strictEqual(s.frames.length, 1);
  s.frame(); // the screen is back
  s.advance(FRAME_MS);
  assert.strictEqual(s.frames.length, 1, "and the screen paces it again");
});

test("a DwmFlush that fails or does not wait never becomes a busy loop", () => {
  const failing = setup();
  let runs = 0;
  failing.clock.setTimeout(() => { runs++; }, FRAME_MS);
  failing.frame(false);
  assert.strictEqual(runs, 0);
  failing.advance(FRAME_MS);
  assert.strictEqual(runs, 1);

  const instant = setup();
  runs = 0;
  const step = () => { runs++; instant.clock.setTimeout(step, FRAME_MS); };
  instant.clock.setTimeout(step, FRAME_MS);
  for (let i = 0; i < 50 && instant.frames.length; i++) instant.frame();
  assert.ok(runs <= 3, "ran " + runs + " times with no time passing");
  instant.advance(FRAME_MS);
  assert.ok(runs <= 4);
});

test("a 240 Hz screen paces every step, also when the step's own work leaves only 2 ms of the frame", () => {
  const s = setup();
  let runs = 0;
  const step = () => { runs++; s.clock.setTimeout(step, FRAME_MS); };
  s.clock.setTimeout(step, FRAME_MS);
  for (let i = 0; i < 20; i++) { s.advance(2); s.frame(); }
  assert.strictEqual(runs, 20);
});

test("switched off, on another OS or without koffi it is a plain timer", () => {
  for (const options of [
    { isOn: () => false },
    { flush: undefined, platform: "darwin" },
    { flush: undefined, platform: "win32", koffi: { load() { throw new Error("no dll"); } } },
    { flush() { throw new Error("call failed"); } },
  ]) {
    const s = setup(options);
    let runs = 0;
    s.clock.setTimeout(() => { runs++; }, FRAME_MS);
    s.advance(FRAME_MS);
    assert.strictEqual(runs, 1);
    assert.strictEqual(s.frames.length, 0);
  }
});
