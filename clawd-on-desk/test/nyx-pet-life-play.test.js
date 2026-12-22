"use strict";

// Petlife tier C: hide and seek, zoomies and cursor looking in the engine (src/nyx-pet-life.js with src/nyx-pet-play.js).

const test = require("node:test");
const assert = require("node:assert");
const { createPetLife } = require("../src/nyx-pet-life");
const { resolveMotionFile, motionDuration } = require("../src/nyx-pet-motion");
const { fakeWorld, CODEX_THEME, mulberry32 } = require("./helpers/nyx-pet-life-world");

async function advanceUntil(advance, cond, maxMs, step = 50) {
  for (let t = 0; t < maxMs; t += step) {
    if (cond()) return true;
    await advance(step);
  }
  return cond();
}

// What the renderer would show: the last clip it was sent (rects, or none after an empty list or a reset).
function clipOf(fx) {
  let rects = [];
  for (const e of fx) {
    if (e.kind === "clip") rects = e.rects;
    else if (e.kind === "reset") rects = [];
  }
  return rects;
}

// A floor pet and one window it can jump onto: the top of window 77 is the ledge at y 700, a 500 px wide perch.
function hideWorld(extra = {}) {
  const fx = [];
  const inputCalls = [];
  const cur = { x: 3500, y: 50 };
  const logs = [];
  const w = fakeWorld({
    random: mulberry32(7),
    log: (m) => logs.push(m),
    getCursor: () => cur,
    playFx: (p) => fx.push({ ...p, at: w.deps.now(), y: w.world.bounds.y }),
    setInputIgnored: (on) => inputCalls.push(on),
    ...extra,
  });
  w.world.windows = [{ id: 77, x: 400, y: 700, width: 500, height: 300 }];
  w.fx = fx;
  w.cur = cur;
  w.inputCalls = inputCalls;
  w.logs = logs;
  w.win = w.world.windows[0];
  return w;
}

async function startRound(extra) {
  const w = hideWorld(extra);
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(1000);
  return { w, life };
}

const hidden = (w) => w.world.bounds.y > 560 && w.world.bounds.y < 840 && clipOf(w.fx).length > 0;

test("a round is refused, and nothing changes, with no window to hide behind, when busy, without effects, when disabled and with the gate closed", async () => {
  for (const [label, setup] of [
    ["no window", (w) => { w.world.windows = []; }],
    ["busy", (w) => { w.world.level = "busy"; w.world.idleMs = 300; }],
    ["gate closed", (w) => { w.world.gate = false; }],
    ["a window out of reach", (w) => { w.world.windows = [{ id: 5, x: 400, y: 100, width: 500, height: 300 }]; }],
  ]) {
    const { w, life } = await startRound();
    setup(w);
    assert.strictEqual(life.hideAndSeek(), false, label);
    await w.advance(2000);
    assert.deepStrictEqual(w.fx.filter((e) => e.kind === "clip"), [], label + ": no clip");
    assert.deepStrictEqual(w.inputCalls, [], label + ": the input window untouched");
    life.dispose();
  }
  const noFx = hideWorld({ playFx: undefined });
  const l2 = createPetLife(noFx.deps);
  l2.setEnabled(true);
  await noFx.advance(1000);
  assert.strictEqual(l2.hideAndSeek(), false, "no effects channel");
  l2.dispose();
  const off = hideWorld();
  const l3 = createPetLife(off.deps);
  assert.strictEqual(l3.hideAndSeek(), false, "disabled");
});

test("a round jumps onto the window top, clips the pet behind the window, tucks below the edge and ignores the input window", async () => {
  const { w, life } = await startRound();
  assert.strictEqual(life.hideAndSeek(), true);
  assert.ok(await advanceUntil(w.advance, () => hidden(w), 8000), "tucked: " + JSON.stringify(w.world.bounds));
  await w.advance(600);
  assert.ok(w.world.bounds.y > 560, "below the window's top edge: " + w.world.bounds.y);
  const clip = clipOf(w.fx);
  assert.strictEqual(clip.length, 1, JSON.stringify(clip));
  const bx = w.world.bounds.x;
  const by = w.world.bounds.y;
  assert.deepStrictEqual(clip[0], { x: Math.max(400, bx) - bx, y: 700 - by, w: Math.min(900, bx + 200) - Math.max(400, bx), h: 200 - (700 - by) }, "the window's rect, relative to the pet window");
  assert.deepStrictEqual(w.inputCalls, [true], "the input window ignores the mouse while hidden");
  assert.ok(w.world.bounds.x >= 400 - 100 && w.world.bounds.x <= 900, "over the window: " + w.world.bounds.x);
  assert.strictEqual(w.world.home.x, 500);
  assert.strictEqual(w.world.home.y, 840, "home is untouched");
  life.dispose();
});

test("the clip follows the pet window while it glides down behind the edge", async () => {
  const { w, life } = await startRound();
  life.hideAndSeek();
  assert.ok(await advanceUntil(w.advance, () => w.fx.some((e) => e.kind === "clip"), 8000));
  const first = w.fx.findIndex((e) => e.kind === "clip");
  await w.advance(900);
  const clips = w.fx.filter((e) => e.kind === "clip");
  assert.ok(clips.length >= 3, "the clip was refreshed as the window moved: " + clips.length);
  const ys = clips.map((e) => (e.rects[0] ? e.rects[0].y : null)).filter((y) => y !== null);
  assert.ok(ys[ys.length - 1] < ys[0], "the edge rose in the pet window as the pet sank: " + ys.join(","));
  assert.ok(first >= 0);
  life.dispose();
});

test("while hidden the pet peeks over the edge for 200 ms every 12 to 18 seconds", async () => {
  const { w, life } = await startRound();
  life.hideAndSeek();
  assert.ok(await advanceUntil(w.advance, () => hidden(w), 8000));
  await w.advance(700);
  const tucked = w.world.bounds.y;
  const ys = [];
  let peekedAt = null;
  const start = w.deps.now();
  for (let t = 0; t < 19000 && w.world.state !== "idle"; t += 20) {
    await w.advance(20);
    ys.push(w.world.bounds.y);
    if (peekedAt === null && w.world.bounds.y < tucked - 20) peekedAt = w.deps.now() - start;
  }
  assert.ok(peekedAt !== null, "it peeked: min y " + Math.min(...ys) + " from " + tucked);
  assert.ok(peekedAt >= 10000 && peekedAt <= 18500, "first peek after about 12-18 s: " + peekedAt);
  const rise = Math.min(...ys);
  assert.ok(rise >= 500 + 8, "never above the edge fully: " + rise);
  life.dispose();
});

test("the cursor coming within 80 px of the visible part ends the round: the pet hops out, waves and walks home", async () => {
  const { w, life } = await startRound();
  life.hideAndSeek();
  assert.ok(await advanceUntil(w.advance, () => hidden(w), 8000));
  await w.advance(700);
  // the head shows above the edge: a point 60 px above it is within 80 px of it
  w.cur.x = w.world.bounds.x + 100;
  w.cur.y = w.world.bounds.y + 50 - 60;
  assert.ok(await advanceUntil(w.advance, () => w.inputCalls[w.inputCalls.length - 1] === false, 1500, 25), "found: the input window listens again");
  assert.deepStrictEqual(clipOf(w.fx), [], "and the clip is off");
  w.cur.x = 3500;
  w.cur.y = 50;
  assert.ok(await advanceUntil(w.advance, () => w.world.shown.includes("wave.svg"), 3000), "waved: " + w.world.shown.slice(-6).join(","));
  assert.ok(await advanceUntil(w.advance, () => w.world.bounds.x === 500 && w.world.bounds.y === 840 && w.world.state === "idle", 30000, 100), "back home");
  assert.strictEqual(life.stats().rescues, 0);
  assert.deepStrictEqual(life.stats().ladder, [0, 0, 0, 0]);
  life.dispose();
});

test("an unfound round ends after 20 to 60 seconds with the pet standing on the window top, no score, then home", async () => {
  const { w, life } = await startRound();
  life.hideAndSeek();
  assert.ok(await advanceUntil(w.advance, () => hidden(w), 8000));
  const t0 = w.deps.now();
  assert.ok(await advanceUntil(w.advance, () => clipOf(w.fx).length === 0, 65000, 100), "it came out");
  const lasted = w.deps.now() - t0;
  assert.ok(lasted >= 19000 && lasted <= 62000, "hid for " + lasted);
  assert.strictEqual(w.inputCalls[w.inputCalls.length - 1], false);
  assert.ok(w.world.bounds.y <= 520, "on the window top: " + w.world.bounds.y);
  assert.ok(await advanceUntil(w.advance, () => w.world.bounds.x === 500 && w.world.bounds.y === 840 && w.world.state === "idle", 30000, 100), "back home");
  assert.deepStrictEqual(w.world.home, { x: 500, y: 840 });
  life.dispose();
});

test("busy ends a round at once: the clip comes off, the input window is given back and the pet goes home", async () => {
  const { w, life } = await startRound();
  life.hideAndSeek();
  assert.ok(await advanceUntil(w.advance, () => hidden(w), 8000));
  w.world.level = "busy";
  w.world.idleMs = 300;
  await w.advance(1500);
  assert.deepStrictEqual(clipOf(w.fx), []);
  assert.strictEqual(w.inputCalls[w.inputCalls.length - 1], false);
  assert.ok(await advanceUntil(w.advance, () => w.world.bounds.x === 500 && w.world.bounds.y === 840, 20000, 100), "home");
  life.dispose();
});

for (const [label, change, rescues] of [
  ["moved", (w) => { w.win.x += 60; }, 1],
  ["resized", (w) => { w.win.width = 320; }, 1],
  ["closed", (w) => { w.world.windows = []; }, 1],
]) {
  test(`the hiding window ${label} mid-round: one clean exit, the clip off, the input back, the pet finite and home`, async () => {
    const { w, life } = await startRound();
    life.hideAndSeek();
    assert.ok(await advanceUntil(w.advance, () => hidden(w), 8000));
    await w.advance(1000);
    change(w);
    await w.advance(4000);
    assert.deepStrictEqual(clipOf(w.fx), [], "no clip left");
    assert.strictEqual(w.inputCalls[w.inputCalls.length - 1], false, "input back");
    const b = w.world.bounds;
    assert.ok([b.x, b.y].every(Number.isFinite));
    assert.ok(life.stats().rescues <= rescues, "rescues " + life.stats().rescues);
    assert.ok(await advanceUntil(w.advance, () => w.world.bounds.x === 500 && w.world.bounds.y === 840 && w.world.state === "idle", 40000, 100), "home: " + JSON.stringify(w.world.bounds));
    assert.deepStrictEqual(life.stats().ladder, [0, 0, 0, 0]);
    life.dispose();
  });
}

test("disabling pet life mid-round gives the clip and the input window back at once", async () => {
  const { w, life } = await startRound();
  life.hideAndSeek();
  assert.ok(await advanceUntil(w.advance, () => hidden(w), 8000));
  life.setEnabled(false);
  assert.deepStrictEqual(clipOf(w.fx), []);
  assert.strictEqual(w.inputCalls[w.inputCalls.length - 1], false);
});

test("a drag mid-round gives them back too", async () => {
  const { w, life } = await startRound();
  life.hideAndSeek();
  assert.ok(await advanceUntil(w.advance, () => hidden(w), 8000));
  life.onDragStart();
  assert.deepStrictEqual(clipOf(w.fx), []);
  assert.strictEqual(w.inputCalls[w.inputCalls.length - 1], false);
  life.dispose();
});

test("a round starts even with the cursor on the pet, as it is when Find me was just chosen from its menu", async () => {
  const { w, life } = await startRound();
  w.cur.x = w.world.bounds.x + 100;
  w.cur.y = w.world.bounds.y + 150;
  assert.strictEqual(life.hideAndSeek(), true);
  assert.ok(await advanceUntil(w.advance, () => hidden(w), 8000), "hid: " + JSON.stringify(w.world.bounds));
  life.dispose();
});

test("a second request during a round changes nothing", async () => {
  const { w, life } = await startRound();
  assert.strictEqual(life.hideAndSeek(), true);
  assert.strictEqual(life.hideAndSeek(), false);
  life.dispose();
});

test("a theme with no perch, jump or wave art still completes a round", async () => {
  const { w, life } = await startRound({ resolveFile: () => null, motionDuration: () => 0 });
  assert.strictEqual(life.hideAndSeek(), true);
  assert.ok(await advanceUntil(w.advance, () => hidden(w), 8000));
  w.cur.x = w.world.bounds.x + 100;
  w.cur.y = w.world.bounds.y - 10;
  assert.ok(await advanceUntil(w.advance, () => clipOf(w.fx).length === 0, 2000, 25));
  assert.ok(await advanceUntil(w.advance, () => w.world.bounds.x === 500 && w.world.bounds.y === 840, 30000, 100));
  assert.deepStrictEqual(w.logs.filter((m) => m.includes(" failed: ")), []);
  life.dispose();
});

test("under reduced motion a round still hides, never peeks and still comes out", async () => {
  const { w, life } = await startRound({ reducedMotion: () => true });
  assert.strictEqual(life.hideAndSeek(), true);
  assert.ok(await advanceUntil(w.advance, () => hidden(w), 8000));
  await w.advance(700);
  const tucked = w.world.bounds.y;
  let min = tucked;
  for (let t = 0; t < 19000; t += 100) { await w.advance(100); min = Math.min(min, w.world.bounds.y); } // peeks come at 12-18 s, the round ends at 20 s at the earliest
  assert.strictEqual(min, tucked, "no peek");
  assert.ok(await advanceUntil(w.advance, () => w.inputCalls[w.inputCalls.length - 1] === false, 50000, 100), "the round still ends");
  assert.deepStrictEqual(w.fx.filter((e) => e.kind !== "clip" && e.kind !== "reset"), [], "only the clip: no squash or other motion");
  life.dispose();
});

test("without setInputIgnored a round still works", async () => {
  const { w, life } = await startRound({ setInputIgnored: undefined });
  assert.strictEqual(life.hideAndSeek(), true);
  assert.ok(await advanceUntil(w.advance, () => hidden(w), 8000));
  life.dispose();
});

test("canHideAndSeek is true only while pet life is on, calm and not already in a round", async () => {
  const { w, life } = await startRound();
  assert.strictEqual(life.canHideAndSeek(), true);
  w.world.level = "busy";
  w.world.idleMs = 300;
  assert.strictEqual(life.canHideAndSeek(), false, "busy");
  w.world.level = "present";
  w.world.idleMs = 120000;
  assert.strictEqual(life.canHideAndSeek(), true);
  assert.strictEqual(life.hideAndSeek(), true);
  assert.strictEqual(life.canHideAndSeek(), false, "a round is on");
  life.setEnabled(false);
  assert.strictEqual(life.canHideAndSeek(), false, "disabled");
  const noFx = hideWorld({ playFx: undefined });
  const l2 = createPetLife(noFx.deps);
  l2.setEnabled(true);
  assert.strictEqual(l2.canHideAndSeek(), false, "no effects channel");
  l2.dispose();
});

// --- Pet-started rounds: the setting nyxPetPlayHide (off by default) ---

const HOUR = 3600 * 1000;

async function playWorld(extra = {}) {
  const w = hideWorld({ random: () => 0.01, ...extra });
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  return { w, life };
}

function away(w) { w.world.level = "away"; w.world.idleMs = 3600000; }
function present(w) { w.world.level = "present"; w.world.idleMs = 120000; }

test("with the setting on and the owner quiet, the brain starts a round instead of a trip", async () => {
  const { w, life } = await playWorld({ playHide: () => true });
  await w.advance(20000);
  assert.strictEqual(life.stats().rounds, 1, "a round started: " + w.logs.filter((m) => m.includes("hide and seek")).join(" | "));
  assert.ok(w.logs.some((m) => m.includes("(pet)")), "and it was the pet's own");
  assert.ok(w.fx.some((e) => e.kind === "clip" && e.rects.length), "it hid behind the window");
  life.dispose();
});

test("a second pet-started round waits 48 hours from the first, and the first owner round does not count", async () => {
  const { w, life } = await playWorld({ playHide: () => true });
  await w.advance(20000);
  assert.strictEqual(life.stats().rounds, 1);
  await advanceUntil(w.advance, () => clipOf(w.fx).length === 0 && w.world.state === "idle", 120000, 500);
  away(w);
  await w.advance(47 * HOUR);
  present(w);
  await w.advance(30 * 60 * 1000);
  assert.strictEqual(life.stats().rounds, 1, "47 h later: still the first");
  away(w);
  await w.advance(1.2 * HOUR);
  present(w);
  await w.advance(5 * 60 * 1000);
  assert.strictEqual(life.stats().rounds, 2, "48 h later: the second");
  life.dispose();
});

test("an owner round neither uses up nor waits for the 48 hours", async () => {
  const { w, life } = await playWorld({ playHide: () => true });
  await w.advance(1000);
  assert.strictEqual(life.hideAndSeek(), true);
  await advanceUntil(w.advance, () => clipOf(w.fx).length === 0 && w.world.state === "idle" && w.world.bounds.y === 840, 120000, 500);
  const before = life.stats().rounds;
  await w.advance(60000);
  assert.ok(life.stats().rounds >= before + 1, "the pet's own round came soon after the owner's: " + life.stats().rounds);
  life.dispose();
});

for (const [label, extra, setup] of [
  ["off", { playHide: () => false }, null],
  ["missing from the deps", {}, null],
  ["on but liveliness is calm", { playHide: () => true, liveliness: () => "calm" }, null],
  ["on but the owner is busy", { playHide: () => true }, (w) => { w.world.level = "busy"; w.world.idleMs = 300; }],
  ["on but the owner is away", { playHide: () => true }, (w) => { away(w); }],
]) {
  test(`no pet-started round while the setting is ${label}`, async () => {
    const { w, life } = await playWorld(extra);
    if (setup) setup(w);
    await w.advance(20 * 60 * 1000);
    assert.strictEqual(life.stats().rounds, 0);
    assert.deepStrictEqual(w.fx.filter((e) => e.kind === "clip"), []);
    assert.deepStrictEqual(w.inputCalls, []);
    life.dispose();
  });
}

test("a pet-started round with no window to hide behind falls back to an ordinary trip and does not use up the 48 hours", async () => {
  const { w, life } = await playWorld({ playHide: () => true });
  w.world.windows = [];
  await w.advance(60000);
  assert.strictEqual(life.stats().rounds, 0);
  assert.ok(w.world.shown.length > 0, "trips still happen");
  w.world.windows = [{ id: 77, x: 400, y: 700, width: 500, height: 300 }];
  await w.advance(60000);
  assert.strictEqual(life.stats().rounds, 1, "the first window that appears is used at once");
  life.dispose();
});

test("with the setting off or missing a seeded run is identical, draw for draw", async () => {
  async function run(extra) {
    let draws = 0;
    const base = mulberry32(42);
    const w = hideWorld({ random: () => { draws++; return base(); }, ...extra });
    const life = createPetLife(w.deps);
    life.setEnabled(true);
    await w.advance(30 * 60 * 1000);
    life.dispose();
    return { draws, shown: w.world.shown.join(","), bounds: JSON.stringify(w.world.bounds) };
  }
  const missing = await run({});
  const off = await run({ playHide: () => false });
  assert.ok(missing.draws > 50, "the run did something: " + missing.draws);
  assert.deepStrictEqual(off, missing);
});
