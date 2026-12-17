"use strict";

const test = require("node:test");
const assert = require("node:assert");

const mood = require("../src/nyx-mood");

function harness(probeOverrides = {}) {
  let t = 0;
  let nextId = 1;
  const timers = new Map();
  const sent = [];
  const probes = {
    isPetHidden: () => false,
    isDnd: () => false,
    isMiniMode: () => false,
    isForegroundFullscreen: () => false,
    isLowResource: () => false,
    ...probeOverrides,
  };
  function add(fn, ms, repeat) {
    const id = nextId++;
    timers.set(id, { fn, at: t + ms, ms, repeat });
    return id;
  }
  const engine = mood.createMoodEngine({
    now: () => t,
    setTimeoutFn: (fn, ms) => add(fn, ms, false),
    clearTimeoutFn: (id) => timers.delete(id),
    setIntervalFn: (fn, ms) => add(fn, ms, true),
    clearIntervalFn: (id) => timers.delete(id),
    send: (channel, payload) => sent.push({ channel, payload }),
    probes,
  });
  function advance(ms) {
    const end = t + ms;
    for (;;) {
      let due = null;
      for (const [id, timer] of timers) {
        if (timer.at <= end && (!due || timer.at < due[1].at)) due = [id, timer];
      }
      if (!due) break;
      const [id, timer] = due;
      t = timer.at;
      if (timer.repeat) timer.at += timer.ms;
      else timers.delete(id);
      timer.fn();
    }
    t = end;
  }
  const changes = () => sent.filter((s) => s.channel === "mood:change").map((s) => s.payload);
  const last = () => changes()[changes().length - 1];
  return { engine, sent, probes, advance, timers, changes, last, intervals: () => [...timers.values()].filter((x) => x.repeat).length };
}

test("(b) setMood sends the mood with its overlay", () => {
  const h = harness();
  assert.strictEqual(h.engine.setMood("listening"), true);
  assert.deepStrictEqual(h.last(), { mood: "listening", overlay: "waveform", base: true, lowResource: false });
});

test("setMood rejects an unknown mood", () => {
  const h = harness();
  assert.strictEqual(h.engine.setMood("dancing"), false);
  assert.strictEqual(h.sent.length, 0);
});

test("(c) TTLs match the plan and success decays after 2500 ms", () => {
  assert.deepStrictEqual(mood.MOOD_TTL_MS, {
    listening: 60000, thinking: 60000, speaking: 120000, reading: 60000,
    remembering: 2500, success: 2500, confused: 3000, error: 4000, reminder: 6000,
  });
  const h = harness();
  h.engine.setMood("success");
  assert.strictEqual(h.last().mood, "success");
  h.advance(2499);
  assert.strictEqual(h.last().mood, "success");
  h.advance(1);
  assert.strictEqual(h.last().mood, "idle");
  assert.strictEqual(h.timers.size, 0);
});

test("(c) held moods decay after their TTL; ttlMs overrides it", () => {
  const h = harness();
  h.engine.setMood("thinking");
  h.advance(60000);
  assert.strictEqual(h.last().mood, "idle");
  h.engine.setMood("thinking", { ttlMs: 1000 });
  h.advance(1000);
  assert.strictEqual(h.last().mood, "idle");
  assert.strictEqual(h.timers.size, 0);
});

test("(d) a one-shot sits over the held mood and gives it back", () => {
  const h = harness();
  h.engine.setMood("speaking");
  h.engine.setMood("remembering");
  assert.strictEqual(h.last().mood, "remembering");
  assert.deepStrictEqual(h.engine.getState(), { held: "speaking", oneShot: "remembering", display: "remembering" });
  h.advance(2500);
  assert.strictEqual(h.last().mood, "speaking");
  assert.strictEqual(h.engine.getState().oneShot, null);
});

test("setMood idle clears the held mood and the one-shot", () => {
  const h = harness();
  h.engine.setMood("listening");
  h.engine.setMood("success");
  h.engine.setMood("idle");
  assert.deepStrictEqual(h.engine.getState(), { held: null, oneShot: null, display: "idle" });
  assert.strictEqual(h.timers.size, 0);
});

test("(f) refreshGate hides the overlay when the pet is hidden, in DND or mini mode", () => {
  for (const probe of ["isPetHidden", "isDnd", "isMiniMode"]) {
    let flag = false;
    const h = harness({ [probe]: () => flag });
    h.engine.setMood("listening");
    flag = true;
    h.engine.refreshGate();
    assert.deepStrictEqual(h.last(), { mood: "listening", overlay: "none", base: false, lowResource: false }, probe);
    flag = false;
    h.engine.refreshGate();
    assert.strictEqual(h.last().overlay, "waveform", probe);
  }
});

test("(f) the fullscreen poll runs only with a frame overlay and catches fullscreen within 2 s", () => {
  let fullscreen = false;
  const h = harness({ isForegroundFullscreen: () => fullscreen });
  h.engine.setMood("thinking");
  assert.strictEqual(h.intervals(), 0, "glow-tilt is CSS only");
  h.engine.setMood("sleeping");
  assert.strictEqual(h.intervals(), 0);
  h.engine.setMood("idle");
  assert.strictEqual(h.intervals(), 0);
  h.engine.setMood("listening");
  assert.strictEqual(h.intervals(), 1);
  fullscreen = true;
  h.advance(2000);
  assert.deepStrictEqual(h.last(), { mood: "listening", overlay: "none", base: false, lowResource: false });
  fullscreen = false;
  h.advance(2000);
  assert.strictEqual(h.last().overlay, "waveform");
  h.engine.setMood("idle");
  assert.strictEqual(h.intervals(), 0);
});

test("(f) the poll stops when the pet is hidden", () => {
  let hidden = false;
  const h = harness({ isPetHidden: () => hidden });
  h.engine.setMood("speaking");
  assert.strictEqual(h.intervals(), 1);
  hidden = true;
  h.engine.refreshGate();
  assert.strictEqual(h.intervals(), 0);
});

test("(g) setLevel clamps, throttles, only runs while listening or speaking, and re-arms the TTL", () => {
  const h = harness();
  h.engine.setLevel(0.5);
  assert.strictEqual(h.sent.filter((s) => s.channel === "mood:level").length, 0, "idle ignores levels");
  h.engine.setMood("listening");
  h.engine.setLevel(1.7);
  h.engine.setLevel(0.2);
  h.advance(50);
  h.engine.setLevel(-3);
  const levels = h.sent.filter((s) => s.channel === "mood:level").map((s) => s.payload);
  assert.deepStrictEqual(levels, [1, 0]);
  // A 90 s dictation keeps listening while levels arrive.
  for (let i = 0; i < 90; i++) {
    h.advance(1000);
    h.engine.setLevel(0.4);
  }
  assert.strictEqual(h.engine.getState().display, "listening");
  h.advance(60000);
  assert.strictEqual(h.engine.getState().display, "idle");
});

test("(h) low resource is reported and particles become none", () => {
  const h = harness({ isLowResource: () => true });
  h.engine.setMood("remembering");
  assert.deepStrictEqual(h.last(), { mood: "remembering", overlay: "none", base: true, lowResource: true });
  h.engine.setMood("idle");
  h.engine.setMood("listening");
  assert.deepStrictEqual(h.last(), { mood: "listening", overlay: "waveform", base: true, lowResource: true });
});

test("dispose clears every timer", () => {
  const h = harness();
  h.engine.setMood("listening");
  h.engine.setMood("success");
  h.engine.dispose();
  assert.strictEqual(h.timers.size, 0);
});

test("module-level setMood is a no-op until an engine is installed", () => {
  mood.installMoodEngine(null);
  assert.strictEqual(mood.setMood("listening"), false);
  assert.strictEqual(mood.setLevel(0.5), false);
  const h = harness();
  mood.installMoodEngine(h.engine);
  assert.strictEqual(mood.setMood("listening"), true);
  assert.strictEqual(h.last().mood, "listening");
  assert.strictEqual(mood.setLevel(0.5), true);
  mood.installMoodEngine(null);
});
