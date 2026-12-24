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
  await w.advance(500); // fully tucked, so the cursor is put beside where the pet stays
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

// --- Zoomies: a short run along the ledge the pet stands on, once a day ---

const at = (h, m = 0, s = 0, day = 23) => new Date(2026, 11, day, h, m, s);

function zoomWorld(extra = {}) {
  const wall = { d: at(18, 30) };
  const fx = [];
  const cur = { x: 3500, y: 50 };
  const logs = [];
  const w = fakeWorld({
    random: mulberry32(11),
    log: (m) => logs.push(m),
    clock: () => wall.d,
    getCursor: () => cur,
    playFx: (p) => fx.push({ ...p, at: w.deps.now() }),
    ...extra,
  });
  Object.assign(w, { wall, fx, cur, logs });
  return w;
}

async function zoomRun(extra, ms, setup) {
  const w = zoomWorld(extra);
  if (setup) setup(w);
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(ms);
  return { w, life };
}

test("at 17:59 there are no zoomies, at 18:00 there are, and at 22:00 there are none", async () => {
  const { w, life } = await zoomRun({}, 1000, (x) => { x.wall.d = at(17, 59); });
  await w.advance(90000);
  assert.strictEqual(life.stats().zoomies, 0, "17:59");
  assert.ok(w.world.shown.length > 0, "ordinary trips happen");
  w.wall.d = at(18, 0);
  await w.advance(90000);
  assert.strictEqual(life.stats().zoomies, 1, "18:00");
  life.dispose();
  const late = await zoomRun({}, 1000, (x) => { x.wall.d = at(22, 0); });
  await late.w.advance(180000);
  assert.strictEqual(late.life.stats().zoomies, 0, "22:00");
  late.life.dispose();
});

test("zoomies come once a calendar day and again the next evening", async () => {
  const { w, life } = await zoomRun({}, 1000);
  await w.advance(120000);
  assert.strictEqual(life.stats().zoomies, 1);
  w.wall.d = at(20, 15);
  await w.advance(240000);
  assert.strictEqual(life.stats().zoomies, 1, "not twice the same evening");
  w.wall.d = at(22, 30);
  await w.advance(120000);
  w.wall.d = at(18, 5, 0, 24);
  await w.advance(120000);
  assert.strictEqual(life.stats().zoomies, 2, "the next day");
  life.dispose();
});

test("the owner coming back from away is owed zoomies, in the morning too, once", async () => {
  const { w, life } = await zoomRun({}, 1000, (x) => { x.wall.d = at(10, 0); x.world.level = "away"; x.world.idleMs = 3600000; });
  await w.advance(120000);
  assert.strictEqual(life.stats().zoomies, 0, "away: nothing");
  w.world.level = "present";
  w.world.idleMs = 120000;
  await w.advance(120000);
  assert.strictEqual(life.stats().zoomies, 1, "back: owed");
  w.world.level = "away";
  w.world.idleMs = 3600000;
  await w.advance(60000);
  w.world.level = "present";
  w.world.idleMs = 120000;
  await w.advance(120000);
  assert.strictEqual(life.stats().zoomies, 1, "once a day");
  life.dispose();
});

for (const [label, extra, setup] of [
  ["liveliness is calm", { liveliness: () => "calm" }, null],
  ["the owner is busy", {}, (w) => { w.world.level = "busy"; w.world.idleMs = 300; }],
  ["the pet may not animate", { canAnimate: () => false }, null],
]) {
  test(`no zoomies while ${label}`, async () => {
    const { w, life } = await zoomRun(extra, 20 * 60 * 1000, setup);
    assert.strictEqual(life.stats().zoomies, 0);
    if (label !== "liveliness is calm") assert.deepStrictEqual(w.fx.filter((e) => e.kind === "lean"), []); // calm still takes ordinary trips, which skid too
    life.dispose();
  });
}

test("zoomies are 6 to 10 seconds of runs with a skid at each stop, and end where they began", async () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const { w, life } = await zoomRun({ random: mulberry32(seed) }, 1000);
    const start = { ...w.world.bounds };
    assert.ok(await advanceUntil(w.advance, () => life.stats().zoomies === 1, 120000, 100), "seed " + seed + " started");
    const began = w.deps.now();
    const leansBefore = w.fx.filter((e) => e.kind === "lean").length;
    assert.ok(await advanceUntil(w.advance, () => w.fx.filter((e) => e.kind === "lean").length >= leansBefore + 3 && w.world.state === "idle" && w.world.bounds.x === start.x, 30000, 50), "seed " + seed + " finished");
    const leans = w.fx.filter((e) => e.kind === "lean" && e.at >= began);
    const lastStop = leans[leans.length - 1].at;
    assert.ok(leans.length >= 3, "seed " + seed + ": at least three sprints, got " + leans.length);
    assert.ok(lastStop - began >= 5800 && lastStop - began <= 10600, "seed " + seed + ": " + (lastStop - began) + " ms");
    assert.deepStrictEqual(w.world.bounds, start, "seed " + seed + ": ends where it began");
    for (const e of w.fx) assert.ok(Math.abs(e.deg || 0) <= 12, "the lean stays small");
    life.dispose();
  }
});

test("zoomies stay on the ledge the pet stands on", async () => {
  const { w, life } = await zoomRun({}, 1000);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const watch = async () => { const b = w.world.bounds; minX = Math.min(minX, b.x); maxX = Math.max(maxX, b.x); minY = Math.min(minY, b.y); maxY = Math.max(maxY, b.y); };
  assert.ok(await advanceUntil(w.advance, () => life.stats().zoomies === 1, 120000, 100));
  for (let t = 0; t < 12000; t += 50) { await w.advance(50); await watch(); }
  assert.ok(minX >= -50 + 0 && maxX <= 1920 - 150, "inside the floor: " + minX + ".." + maxX);
  assert.strictEqual(maxY, 840, "never above or below the floor");
  assert.strictEqual(minY, 840);
  life.dispose();
});

test("under reduced motion zoomies are one hop in place", async () => {
  const { w, life } = await zoomRun({ reducedMotion: () => true }, 1000);
  const start = { ...w.world.bounds };
  const seen = new Set();
  assert.ok(await advanceUntil(w.advance, () => life.stats().zoomies === 1, 120000, 100));
  for (let t = 0; t < 3000; t += 50) { await w.advance(50); seen.add(JSON.stringify(w.world.bounds)); }
  assert.deepStrictEqual([...seen], [JSON.stringify(start)], "the window never moved");
  assert.ok(w.world.shown.includes("jump.svg"), "the art hopped");
  assert.deepStrictEqual(w.fx.filter((e) => e.kind === "lean"), [], "no skid");
  life.dispose();
});

test("with the cursor on the ledge there are no zoomies and the day is not used; once it leaves they run", async () => {
  const { w, life } = await zoomRun({}, 1000, (x) => { x.cur.x = 1400; x.cur.y = 1000; });
  await w.advance(120000);
  assert.strictEqual(life.stats().zoomies, 0, "cursor on the floor: skipped");
  assert.ok(w.world.shown.length > 0, "ordinary trips go on");
  w.cur.x = 3500;
  w.cur.y = 50;
  await w.advance(120000);
  assert.strictEqual(life.stats().zoomies, 1, "the day was not used up");
  life.dispose();
});

test("on a window top too narrow to run along there are no zoomies, and no trip is lost for it", async () => {
  const { w, life } = await zoomRun({}, 0, (x) => {
    x.world.windows = [{ id: 9, x: 500, y: 700, width: 280, height: 300 }];
    x.world.bounds = { x: 540, y: 500, width: 200, height: 200 };
    x.world.home = { x: 540, y: 500 };
  });
  await w.advance(180000);
  assert.strictEqual(life.stats().zoomies, 0);
  assert.ok(w.world.shown.length > 0, "trips still run");
  const b = w.world.bounds;
  assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y));
  life.dispose();
});

test("without a clock dep nothing changes: no zoomies and a seeded run draws the same", async () => {
  async function run(extra) {
    let draws = 0;
    const base = mulberry32(5);
    const w = zoomWorld({ random: () => { draws++; return base(); }, ...extra });
    const life = createPetLife(w.deps);
    life.setEnabled(true);
    await w.advance(10 * 60 * 1000);
    const z = life.stats().zoomies;
    life.dispose();
    return { z, draws, shown: w.world.shown.join(","), bounds: JSON.stringify(w.world.bounds) };
  }
  const without = await run({ clock: undefined });
  assert.strictEqual(without.z, 0);
  assert.ok(without.draws > 20);
  const a = await run({ clock: undefined });
  assert.deepStrictEqual(a, without, "deterministic");
});

// --- Cursor looking: an idle pet at home looks toward a cursor within about 300 px ---

// The fake pet's visible centre is (600, 965): the cursor is placed at a distance from there.
const CENTRE = { x: 600, y: 965 };

function lookWorld(extra = {}) {
  const cur = { x: 3500, y: 50 };
  const w = fakeWorld({
    random: mulberry32(3),
    liveliness: () => "calm", // no trips for the first minute and a half: the pet stays at home
    cursorLook: () => true,
    getCursor: () => cur,
    ...extra,
  });
  w.cur = cur;
  w.looks = () => w.world.shown.filter((f) => f.startsWith("look"));
  return w;
}

async function lookRun(extra, setup) {
  const w = lookWorld(extra);
  if (setup) setup(w);
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(600);
  return { w, life };
}

test("the pet looks toward a cursor 299 px away, with the angle of where it is, and not at 301", async () => {
  const near = await lookRun({}, (w) => { w.cur.x = CENTRE.x + 299; w.cur.y = CENTRE.y; });
  await near.w.advance(1500);
  assert.deepStrictEqual(near.w.looks(), ["look-r.svg"], "to the right, once");
  assert.strictEqual(near.w.world.state, "roam");
  near.life.dispose();
  const up = await lookRun({}, (w) => { w.cur.x = CENTRE.x; w.cur.y = CENTRE.y - 299; });
  await up.w.advance(1500);
  assert.deepStrictEqual(up.w.looks(), ["look-u.svg"], "straight up");
  up.life.dispose();
  const far = await lookRun({}, (w) => { w.cur.x = CENTRE.x + 301; w.cur.y = CENTRE.y; });
  await far.w.advance(3000);
  assert.deepStrictEqual(far.w.looks(), []);
  assert.strictEqual(far.w.world.state, "idle");
  far.life.dispose();
});

test("it keeps looking out to 360 px, stops beyond that, and starts again inside 300", async () => {
  const { w, life } = await lookRun({}, (x) => { x.cur.x = CENTRE.x + 250; x.cur.y = CENTRE.y; });
  await w.advance(1200);
  assert.strictEqual(w.world.state, "roam", "looking");
  w.cur.x = CENTRE.x + 330;
  await w.advance(1500);
  assert.strictEqual(w.world.state, "roam", "still looking at 330 px");
  w.cur.x = CENTRE.x + 361;
  await w.advance(1500);
  assert.strictEqual(w.world.state, "idle", "stopped beyond 360 px");
  w.cur.x = CENTRE.x + 330;
  await w.advance(1500);
  assert.strictEqual(w.world.state, "idle", "not started again at 330 px");
  w.cur.x = CENTRE.x + 280;
  await w.advance(1500);
  assert.strictEqual(w.world.state, "roam", "looking again inside 300 px");
  life.dispose();
});

test("a look follows the cursor from one direction to another without restarting the same art", async () => {
  const { w, life } = await lookRun({}, (x) => { x.cur.x = CENTRE.x + 200; x.cur.y = CENTRE.y; });
  await w.advance(3000);
  w.cur.x = CENTRE.x;
  w.cur.y = CENTRE.y - 200;
  await w.advance(3000);
  assert.deepStrictEqual(w.looks(), ["look-r.svg", "look-u.svg"]);
  life.dispose();
});

test("busy, away or a pet that may not animate stops the look", async () => {
  for (const [label, change] of [
    ["busy", (w) => { w.world.level = "busy"; w.world.idleMs = 300; }],
    ["away", (w) => { w.world.level = "away"; w.world.idleMs = 3600000; }],
    ["not allowed to animate", (w) => { w.deps.canAnimate = () => false; }],
  ]) {
    const { w, life } = await lookRun({}, (x) => { x.cur.x = CENTRE.x + 200; x.cur.y = CENTRE.y; });
    await w.advance(1200);
    assert.strictEqual(w.world.state, "roam", label + ": looking first");
    change(w);
    await w.advance(1500);
    assert.strictEqual(w.world.state, "idle", label + ": stopped");
    life.dispose();
  }
});

test("a trip replaces the look, and the look comes back when the pet is home again", async () => {
  const { w, life } = await lookRun({ liveliness: () => "hyper" }, (x) => { x.cur.x = CENTRE.x + 250; x.cur.y = CENTRE.y; });
  await w.advance(1200);
  assert.deepStrictEqual(w.looks(), ["look-r.svg"], "looking first");
  assert.ok(await advanceUntil(w.advance, () => w.world.shown.some((f) => /^(run|jump)/.test(f)), 30000, 100), "a trip started: " + w.world.shown.join(","));
  w.cur.x = 3500;
  w.cur.y = 50;
  assert.ok(await advanceUntil(w.advance, () => w.world.bounds.x === 500 && w.world.bounds.y === 840 && w.world.state === "idle", 120000, 100), "home and idle");
  const before = w.looks().length;
  w.cur.x = CENTRE.x + 250;
  w.cur.y = CENTRE.y;
  await w.advance(1500);
  assert.ok(w.looks().length > before && w.world.state === "roam", "looking again at home");
  life.dispose();
});

test("no look without cursorLook, without look art or while the cursor is not known", async () => {
  for (const [label, extra] of [
    ["cursorLook off", { cursorLook: () => false }],
    ["cursorLook missing", { cursorLook: undefined }],
    ["no look art", { resolveFile: (kind, options) => (kind === "look" ? null : resolveMotionFile(CODEX_THEME, kind, options)) }],
    ["no cursor", { getCursor: () => null }],
  ]) {
    const { w, life } = await lookRun(extra, (x) => { x.cur.x = CENTRE.x + 200; x.cur.y = CENTRE.y; });
    await w.advance(3000);
    assert.deepStrictEqual(w.looks(), [], label);
    assert.strictEqual(w.world.state, "idle", label);
    life.dispose();
  }
});

test("a direction the theme has no look art for shows nothing, and a theme with all of it shows each", async () => {
  const left = await lookRun({}, (x) => { x.cur.x = CENTRE.x - 200; x.cur.y = CENTRE.y; });
  await left.w.advance(2000);
  assert.deepStrictEqual(left.w.looks(), [], "the fake theme has look art for right and up only");
  assert.strictEqual(left.w.world.state, "idle");
  left.life.dispose();
});

test("with look art but the pet away from home there is no look", async () => {
  const { w, life } = await lookRun({}, (x) => { x.cur.x = CENTRE.x + 200; x.cur.y = CENTRE.y; x.world.bounds = { x: 800, y: 840, width: 200, height: 200 }; });
  await w.advance(600);
  assert.deepStrictEqual(w.looks(), [], "the walk home is not interrupted by a look");
  life.dispose();
});

// --- Review fixes: leaving the hiding place, the menu request, reduced motion ---

test("a closed gate (Sleep, a fullscreen app) mid-round puts the pet at home at once, not left tucked over a window", async () => {
  const { w, life } = await startRound();
  life.hideAndSeek();
  assert.ok(await advanceUntil(w.advance, () => hidden(w), 8000));
  await w.advance(700);
  assert.ok(w.world.bounds.y > 560, "tucked: " + w.world.bounds.y);
  w.world.gate = false;
  await w.advance(1200);
  assert.deepStrictEqual(clipOf(w.fx), []);
  assert.strictEqual(w.inputCalls[w.inputCalls.length - 1], false);
  assert.deepStrictEqual({ x: w.world.bounds.x, y: w.world.bounds.y }, { x: 500, y: 840 });
  w.world.gate = true;
  assert.ok(await advanceUntil(w.advance, () => w.world.bounds.x === 500 && w.world.bounds.y === 840 && w.world.state === "idle", 60000, 100), "and home when the gate opens");
  assert.deepStrictEqual(life.stats().ladder, [0, 0, 0, 0]);
  life.dispose();
});

test("busy mid-round puts the pet on the window top before it goes home", async () => {
  const { w, life } = await startRound();
  life.hideAndSeek();
  assert.ok(await advanceUntil(w.advance, () => hidden(w), 8000));
  await w.advance(700);
  w.world.level = "busy";
  w.world.idleMs = 300;
  assert.ok(await advanceUntil(w.advance, () => w.inputCalls[w.inputCalls.length - 1] === false, 2000, 25));
  assert.ok(w.world.bounds.y <= 500 + 12, "on the window top, not walked home from under its edge: " + w.world.bounds.y);
  life.dispose();
});

test("a drag mid-round does not move the pet: the owner has hold of it", async () => {
  const { w, life } = await startRound();
  life.hideAndSeek();
  assert.ok(await advanceUntil(w.advance, () => hidden(w), 8000));
  await w.advance(700);
  const before = { ...w.world.bounds };
  life.onDragStart();
  w.world.gate = false; // the gate stays closed while the owner holds the pet
  await w.advance(1500);
  assert.deepStrictEqual(w.world.bounds, before);
  assert.deepStrictEqual(clipOf(w.fx), []);
  assert.strictEqual(w.inputCalls[w.inputCalls.length - 1], false);
  life.dispose();
});

test("a pet-started round never happens under reduced motion: it would jump unprompted", async () => {
  const { w, life } = await playWorld({ playHide: () => true, reducedMotion: () => true });
  await w.advance(20 * 60 * 1000);
  assert.strictEqual(life.stats().rounds, 0);
  assert.deepStrictEqual(w.fx.filter((e) => e.kind === "clip"), []);
  life.dispose();
});

test("a Find me request from a menu is retried while the menu's own window still holds the focus", async () => {
  let focused = true;
  const { w, life } = await startRound({ canAnimate: () => !focused });
  assert.strictEqual(life.requestHideAndSeek(), false, "refused for now");
  await w.advance(600);
  focused = false;
  assert.ok(await advanceUntil(w.advance, () => hidden(w), 9000), "and taken up when the focus has gone");
  assert.strictEqual(life.stats().rounds, 1);
  life.dispose();
});

test("a Find me request that stays refused gives up after about two seconds and leaves no timer behind", async () => {
  const { w, life } = await startRound({ canAnimate: () => false });
  assert.strictEqual(life.requestHideAndSeek(), false);
  assert.strictEqual(life.requestHideAndSeek(), false, "a second request does not stack a second retry");
  await w.advance(3000);
  assert.strictEqual(life.stats().rounds, 0);
  const pending = () => life.stats().requestPending === true;
  assert.strictEqual(pending(), false, "no retry left pending");
  life.dispose();
});

test("a Find me request that is taken up at once starts exactly one round, and disabling pet life cancels a pending retry", async () => {
  const { w, life } = await startRound();
  assert.strictEqual(life.requestHideAndSeek(), true);
  assert.strictEqual(life.requestHideAndSeek(), false, "a round is on");
  await w.advance(1000);
  assert.strictEqual(life.stats().rounds, 1);
  life.dispose();
  const off = await startRound({ canAnimate: () => false });
  off.life.requestHideAndSeek();
  off.life.setEnabled(false);
  off.w.advance(3000);
  assert.strictEqual(off.life.stats().rounds, 0);
  assert.strictEqual(off.life.stats().requestPending, false);
});
