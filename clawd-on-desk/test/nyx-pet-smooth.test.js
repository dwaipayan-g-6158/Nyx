"use strict";

// Motion that reads as smooth: frames paced for 60 Hz, walks that speed up and slow down, art that cross-fades.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { createPetLife } = require("../src/nyx-pet-life");
const { fakeWorld } = require("./helpers/nyx-pet-life-world");
const { swapFades } = require("../src/nyx-pet-swap");

async function walk(dist) {
  const w = fakeWorld();
  const frames = [];
  const delays = [];
  const life = createPetLife({
    ...w.deps,
    setTimeout: (fn, ms) => { delays.push(ms); return w.deps.setTimeout(fn, ms); },
    moveWindow: (x, y) => { w.world.bounds.x = x; w.world.bounds.y = y; frames.push({ x, t: w.deps.now() }); },
    direct: () => ({ label: "t", legs: [{ type: "walk", to: { x: 600 + dist, y: 1040 }, noLook: true }, { type: "act", art: null, ms: 60000 }, { type: "home" }] }),
  });
  life.setEnabled(true);
  await w.advance(9000 + dist * 12);
  life.dispose();
  return { frames, delays };
}

test("a walk starts and stops gently and keeps one speed in between", async () => {
  const { frames } = await walk(400);
  assert.strictEqual(frames.at(-1).x, 900, "it arrives exactly");
  const speed = (a, b) => (b.x - a.x) / (b.t - a.t);
  const at = (share) => frames[Math.floor(share * (frames.length - 1))];
  const n = frames.length;
  const start = speed(frames[0], frames[6]);
  const middle = speed(at(0.4), at(0.6));
  const end = speed(frames[n - 7], frames[n - 1]);
  assert.ok(start < middle * 0.4, "start " + start + " of " + middle);
  assert.ok(end < middle * 0.4, "end " + end + " of " + middle);
  assert.ok(Math.abs(speed(at(0.25), at(0.5)) - speed(at(0.5), at(0.75))) < middle * 0.1, "steady in the middle");
  frames.forEach((f, i) => { if (i) assert.ok(f.x >= frames[i - 1].x, "never backwards"); });
});

test("frames ask for 8 ms: Windows rounds a 16 ms timer up to two screen refreshes", async () => {
  const { delays } = await walk(200);
  assert.ok(delays.filter((ms) => ms === 8).length > 50);
  assert.ok(!delays.includes(16));
  for (const f of ["nyx-pet-hop.js", "mini.js"]) {
    const src = fs.readFileSync(path.join(__dirname, "..", "src", f), "utf8");
    assert.ok(!/setTimeout\(step, 16\)|FRAME_MS = 16/.test(src), f);
  }
});

test("pet life's art cross-fades with the old art held underneath; a theme's own fades win", () => {
  const soft = { inMs: 120, holdMs: 160, outMs: 90 }; // the old art leaves only once the new one covers it
  assert.deepStrictEqual(swapFades({ to: "a", from: "b", state: "roam", fromState: "idle", transitions: {} }), soft);
  assert.deepStrictEqual(swapFades({ to: "a", from: "b", state: "working", fromState: "roam", transitions: {} }), soft);
  assert.deepStrictEqual(swapFades({ to: "a", from: null, state: "roam", fromState: null, transitions: {} }), { inMs: 0, outMs: 0, holdMs: 0 });
  assert.deepStrictEqual(swapFades({ to: "a", from: "b", state: "error", fromState: "working", transitions: {} }), { inMs: 0, outMs: 0, holdMs: 0 });
  assert.deepStrictEqual(swapFades({ to: "a", from: "b", state: "error", fromState: "roam", transitions: {} }), { inMs: 0, outMs: 0, holdMs: 0 }, "alerts cut in at once");
  assert.deepStrictEqual(swapFades({ to: "a", from: "b", state: "roam", fromState: "idle", transitions: { b: { in: 0, out: 240 } } }), { inMs: 0, outMs: 240, holdMs: 0 });
});
