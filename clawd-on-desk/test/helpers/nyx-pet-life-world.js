"use strict";

// A fake world for the Nyx pet life engine tests: a clock, timers and a pet window. Shared by
// nyx-pet-life.test.js and nyx-pet-life-soak.test.js.

const { resolveMotionFile, motionDuration } = require("../../src/nyx-pet-motion");

const WA = [{ x: 0, y: 0, width: 1920, height: 1040 }, { x: 1920, y: 0, width: 1920, height: 1040 }];

const CODEX_THEME = {
  states: { idle: ["idle.svg"], attention: ["attn.svg"] },
  reactions: { drag: { file: "run.svg", fileLeft: "run-l.svg", fileRight: "run-r.svg" }, double: { files: ["wave.svg"], duration: 700 } },
  movement: { jump: { file: "jump.svg", duration: 840 }, look: { right: "look-r.svg", up: "look-u.svg" } },
};

function seq(values) {
  let i = 0;
  return () => values[i++ % values.length];
}

// A fake world for the engine: a clock, timers and a pet window.
function fakeWorld(overrides = {}) {
  let t = 0;
  let timers = [];
  const world = {
    bounds: { x: 500, y: 840, width: 200, height: 200 },
    windows: [], // rects the default listWindows reports: { id?, x, y, width, height }
    home: { x: 500, y: 840 },
    level: "present",
    idleMs: 120000,
    state: "idle",
    shown: [],
    canAnimate: true,
    gate: true,
  };
  const schedule = (fn, ms, repeat) => {
    const timer = { fn, at: t + ms, ms, repeat, alive: true };
    timers.push(timer);
    return timer;
  };
  const deps = {
    now: () => t,
    random: seq([0.5, 0.2, 0.8]),
    setTimeout: (fn, ms) => schedule(fn, ms, false),
    clearTimeout: (timer) => { if (timer) timer.alive = false; },
    setInterval: (fn, ms) => schedule(fn, ms, true),
    clearInterval: (timer) => { if (timer) timer.alive = false; },
    getBounds: () => ({ ...world.bounds }),
    getVisibleBox: (b) => ({ left: b.x + 50, right: b.x + 150, top: b.y + 50, bottom: b.y + 200 }),
    moveWindow: (x, y) => { world.bounds.x = x; world.bounds.y = y; },
    getWorkAreas: () => WA,
    listWindows: () => world.windows.map((w) => ({ ...w })),
    getWindowRect: (id) => { const v = world.windows.find((x) => x.id === id); return v ? { x: v.x, y: v.y, width: v.width, height: v.height } : null; },
    getActivity: () => ({ level: world.level, idleMs: world.idleMs }),
    getCurrentState: () => world.state,
    canAnimate: () => world.canAnimate,
    isGateOpen: () => world.gate,
    showMotion: (file) => { world.state = "roam"; world.shown.push(file); },
    endMotion: () => { world.state = "idle"; },
    resolveFile: (kind, options) => resolveMotionFile(CODEX_THEME, kind, options),
    motionDuration: (kind) => motionDuration(CODEX_THEME, kind),
    getHome: () => world.home,
    setHome: (h) => { world.home = h; },
    liveliness: () => "hyper",
    reducedMotion: () => false,
    ...overrides,
  };
  async function advance(ms) {
    const end = t + ms;
    for (;;) {
      if (timers.length > 64) timers = timers.filter((x) => x.alive);
      const due = timers.filter((x) => x.alive && x.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      t = due.at;
      if (due.repeat) due.at += due.ms; else due.alive = false;
      due.fn();
      // A real timer callback is followed by a full microtask drain: a chain of awaited async calls (a ride ends
      // through rideWindow, handleTerrainLoss and rescueAtHome) must finish before the next timer fires.
      for (let i = 0; i < 6; i++) await Promise.resolve();
    }
    t = end;
    for (let i = 0; i < 5; i++) await Promise.resolve();
  }
  return { world, deps, advance };
}

// A small seeded random generator (mulberry32) for tests that must replay the same run.
function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

module.exports = { fakeWorld, seq, WA, CODEX_THEME, mulberry32 };
