"use strict";

// The tired pet (src/nyx-pet-tired.js, and its state in src/nyx-pet-life.js): art, spot, pose, and what wins over it.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const themeLoader = require("../src/theme-loader");
const { createPetLife } = require("../src/nyx-pet-life");
const { tiredArt, tiredFeet } = require("../src/nyx-pet-tired");
const { nearCursor, CURSOR_PLAN_MARGIN_PX } = require("../src/nyx-pet-rescue");
const { resolveMotionFile } = require("../src/nyx-pet-motion");
const { fakeWorld, WA, CODEX_THEME, mulberry32 } = require("./helpers/nyx-pet-life-world");

const MINUTE = 60000;
const HOME = { x: 500, y: 840 };
const POINT = { x: 1500, y: 1000 };
const SLEEPY = { steps: [{ file: "yawn.svg", ms: 3000 }, { file: "doze.svg", ms: 9000 }], slump: false, wake: { file: "wake.svg", ms: 1500 } };
const SAGGING = { steps: [{ file: "idle.svg", ms: 9000 }], slump: true, wake: null };

function tiredWorld(extra = {}) {
  const w = fakeWorld({
    random: mulberry32(5),
    getCursor: () => w.cursor,
    tiredArt: () => w.art,
    alerting: () => w.alert,
    pinned: () => w.pinned,
    agentWorking: () => w.working,
    playFx: (p) => w.fx.push(p),
    log: (m) => w.logs.push(m),
    setHome: (h) => { w.homes.push(h); w.world.home = h; },
    ...extra,
  });
  Object.assign(w, { cursor: { ...POINT }, art: SLEEPY, alert: false, pinned: false, working: false, fx: [], logs: [], homes: [] });
  const moves = [];
  const move = w.deps.moveWindow;
  w.deps.moveWindow = (x, y, size) => { moves.push({ x, y }); move(x, y, size); };
  w.moves = moves;
  w.at = () => ({ x: w.world.bounds.x, y: w.world.bounds.y });
  w.last = () => w.world.shown[w.world.shown.length - 1];
  w.life = createPetLife(w.deps);
  return w;
}

async function settledTired(extra) {
  const w = tiredWorld(extra);
  w.life.setEnabled(true);
  await w.advance(1000);
  w.life.setTired(true, POINT);
  await w.advance(30000);
  w.spot = w.at();
  return w;
}

// --- the art ---

test("tiredArt gives every bundled pet files that exist, and only the pets without sleep art slump", () => {
  themeLoader.init(path.join(__dirname, "..", "src"));
  const root = path.join(__dirname, "..", "themes");
  const slumping = [];
  let seen = 0;
  for (const id of fs.readdirSync(root)) {
    const raw = JSON.parse(fs.readFileSync(path.join(root, id, "theme.json"), "utf8"));
    if (raw._scaffoldOnly) continue;
    seen++;
    const theme = themeLoader.loadTheme(id, { strict: true });
    const art = tiredArt(theme);
    assert.ok(art && art.steps.length, id + " has tired art");
    for (const step of [...art.steps, ...(art.wake ? [art.wake] : [])]) {
      assert.ok(fs.existsSync(path.join(root, id, "assets", step.file)) || fs.existsSync(path.join(__dirname, "..", "assets", "svg", step.file)), id + ": " + step.file);
      assert.ok(step.ms > 0, id + ": " + step.file + " has a time");
    }
    if (art.slump) slumping.push(id);
  }
  assert.ok(seen > 15);
  assert.deepStrictEqual(slumping.sort(), ["byte-bunny", "codex-frog", "prompt-penguin", "red-panda"]);
});

test("tiredArt: yawn and doze in turn, else sleep, else the idle art slumping", () => {
  const states = { idle: ["i.svg"], yawning: ["y.svg"], dozing: ["d.svg"], sleeping: ["s.svg"], waking: ["w.svg"] };
  const full = tiredArt({ states, timings: { yawnDuration: 8000, wakeDuration: 2000 } });
  assert.deepStrictEqual(full.steps.map((s) => s.file), ["y.svg", "d.svg"]);
  assert.strictEqual(full.steps[0].ms, 8000);
  assert.strictEqual(full.slump, false);
  assert.deepStrictEqual(full.wake, { file: "w.svg", ms: 2000 });
  const files = (s) => tiredArt({ states: s });
  assert.deepStrictEqual(files({ ...states, dozing: undefined }).steps.map((s) => s.file), ["s.svg"], "a yawn alone is not enough");
  for (const sleeping of [undefined, [], ["i.svg"], ["codex-pet-idle-static.svg"]]) {
    const art = files({ idle: ["i.svg"], sleeping });
    assert.deepStrictEqual(art.steps.map((s) => s.file), ["i.svg"]);
    assert.strictEqual(art.slump, true);
    assert.strictEqual(art.wake, null);
  }
  assert.strictEqual(tiredArt(null), null);
  assert.strictEqual(tiredArt({ states: {} }), null);
});

// --- the spot ---

test("tiredFeet: the floor of the pointer's screen, beside the pointer and inside the screen", () => {
  const f = { feet: { x: 600, y: 1040 }, halfWidth: 50, height: 150, seamGap: 50 };
  const free = (feet, point) => !nearCursor(feet, f.halfWidth, f.height, point, CURSOR_PLAN_MARGIN_PX);
  assert.deepStrictEqual(tiredFeet(f, { x: 900, y: 300 }, WA), { x: 900, y: 1040 }, "a pointer high above does not touch it");
  for (const x of [0, 40, 900, 1500, 1919]) {
    const feet = tiredFeet(f, { x, y: 1000 }, WA);
    assert.ok(free(feet, { x, y: 1000 }), "not under the pointer at " + x);
    assert.ok(feet.x >= 50 && feet.x <= 1920 - 50 - 50, "inside the first screen: " + feet.x);
    assert.ok(Math.abs(feet.x - x) <= 250, "near the pointer: " + feet.x + " for " + x);
  }
  assert.ok(tiredFeet(f, { x: 3000, y: 1000 }, WA).x > 1920, "on the second screen");
  assert.strictEqual(tiredFeet(f, { x: 900, y: 1070 }, WA).y, 1040, "a pointer on the taskbar still has a screen");
  assert.strictEqual(tiredFeet(f, null, WA), null);
  assert.strictEqual(tiredFeet(f, { x: 1, y: 1 }, []), null);
});

// --- the engine ---

test("a tired pet walks to the floor near the pointer once and stays, and the saved home never changes", async () => {
  const w = await settledTired();
  assert.strictEqual(w.life.isTired, true);
  assert.strictEqual(w.spot.y, 840, "on the floor");
  assert.ok(Math.abs(w.spot.x + 100 - POINT.x) <= 250 && Math.abs(w.spot.x + 100 - POINT.x) >= 50, "beside the pointer: " + w.spot.x);
  const moves = w.moves.length;
  w.cursor = { x: 100, y: 1000 };
  for (let i = 0; i < 30; i++) {
    await w.advance(MINUTE);
    if (i === 10) w.life.setTired(true, { x: 200, y: 900 });
  }
  assert.strictEqual(w.moves.length, moves, "it does not follow the pointer or take a trip");
  assert.deepStrictEqual(w.at(), w.spot);
  assert.deepStrictEqual(w.homes, [], "nothing saved a home");
  assert.deepStrictEqual(w.world.home, HOME);
  assert.ok(!w.logs.some((m) => /trip of|zoomies|hide and seek/.test(m)), w.logs.join("\n"));
});

test("the art plays in turn while the owner types and over a working agent, each pose drawn once", async () => {
  const w = await settledTired();
  w.world.level = "busy";
  w.world.idleMs = 0;
  w.working = true;
  w.world.shown.length = 0;
  await w.advance(2 * MINUTE);
  assert.ok(w.world.shown.length >= 16 && w.world.shown.length <= 22, "poses: " + w.world.shown.length);
  w.world.shown.forEach((file, i) => {
    assert.ok(["yawn.svg", "doze.svg"].includes(file), file);
    if (i) assert.notStrictEqual(file, w.world.shown[i - 1]);
  });
  assert.deepStrictEqual(w.at(), w.spot);
});

test("a tired pet does not react, fidget, look, flourish, sleep or play hide and seek", async () => {
  const w = await settledTired({ direct: () => ({ legs: [{ type: "act", ms: 1000 }], label: "x" }), fidget: () => [{ file: "fidget.svg", ms: 500 }], cursorLook: () => true, playHide: () => true });
  w.world.windows = [{ id: 7, x: 1200, y: 700, width: 500, height: 300 }];
  w.cursor = { x: w.spot.x + 100, y: 700 };
  assert.strictEqual(w.life.react({ type: "opened" }), false);
  assert.strictEqual(w.life.requestHideAndSeek(), false);
  assert.strictEqual(w.life.allowSleep(), false);
  assert.strictEqual(w.life.allowIdleFlourish(), false);
  w.working = true;
  w.world.shown.length = 0;
  await w.advance(5 * MINUTE);
  assert.strictEqual(w.life.isInRound(), false);
  assert.deepStrictEqual([...new Set(w.world.shown)].sort(), ["doze.svg", "yawn.svg"]);
  assert.deepStrictEqual(w.at(), w.spot);
});

test("getting tired ends a trip, and the pet goes to its spot from there", async () => {
  const w = tiredWorld();
  w.cursor = { x: 3500, y: 50 };
  w.life.setEnabled(true);
  for (let i = 0; i < 400 && !w.logs.some((m) => /trip of/.test(m)); i++) await w.advance(100);
  await w.advance(1000);
  assert.strictEqual(w.life.isBusyMoving(), true);
  w.life.setTired(true, POINT);
  await w.advance(40000);
  assert.ok(Math.abs(w.at().x + 100 - POINT.x) <= 250 && w.at().y === 840, JSON.stringify(w.at()));
  assert.deepStrictEqual(w.homes, []);
});

test("an alert takes the pose down, also a slump, and the pose returns after it", async () => {
  const w = await settledTired();
  w.art = SAGGING;
  await w.advance(1000);
  assert.strictEqual(w.last(), "idle.svg");
  assert.strictEqual(w.fx.at(-1).kind, "slump");
  w.alert = true;
  w.world.state = "error";
  w.world.shown.length = 0;
  await w.advance(10000);
  assert.deepStrictEqual(w.world.shown, []);
  assert.strictEqual(w.fx.at(-1).kind, "reset", "it stands up for the alert");
  assert.strictEqual(w.world.state, "error", "the alert's art is left alone");
  w.alert = false;
  w.world.state = "idle";
  await w.advance(1000);
  assert.deepStrictEqual(w.world.shown, ["idle.svg"]);
  assert.strictEqual(w.fx.at(-1).kind, "slump");
  assert.deepStrictEqual(w.at(), w.spot);
});

test("the ring or a visit: stand() takes the pose down, and it returns when the gate opens", async () => {
  const w = await settledTired({ holdStill: () => !w.world.gate });
  w.life.stand();
  assert.strictEqual(w.world.state, "idle");
  w.world.gate = false;
  w.world.bounds.x += 300; // hopped aside
  w.world.shown.length = 0;
  await w.advance(5000);
  assert.deepStrictEqual(w.world.shown, []);
  w.world.bounds.x = w.spot.x;
  w.world.gate = true;
  await w.advance(1000);
  assert.strictEqual(w.last(), "yawn.svg");
  assert.deepStrictEqual(w.at(), w.spot);
  assert.deepStrictEqual(w.homes, []);
});

test("a pinned pet is tired where it is", async () => {
  const w = tiredWorld();
  w.pinned = true;
  w.life.setEnabled(true);
  w.life.setTired(true, POINT);
  await w.advance(5 * MINUTE);
  assert.deepStrictEqual(w.moves, []);
  assert.ok(w.world.shown.includes("yawn.svg") && w.world.shown.includes("doze.svg"));
  w.life.setTired(false);
  await w.advance(MINUTE);
  assert.deepStrictEqual(w.moves, []);
});

test("a pet pinned beside the pointer while tired stays there afterwards", async () => {
  const w = await settledTired();
  w.pinned = true;
  await w.advance(1000);
  assert.deepStrictEqual(w.homes, [w.spot], "saved at once: a restart must not send it back");
  w.life.setEnabled(false);
  w.life.setEnabled(true);
  await w.advance(MINUTE);
  assert.deepStrictEqual(w.at(), w.spot);
  w.life.setTired(false);
  await w.advance(MINUTE);
  assert.deepStrictEqual(w.at(), w.spot);
  assert.deepStrictEqual(w.world.home, w.spot);
});

test("pinned at its tired spot while pet life is off, it stays there when pet life comes back", async () => {
  const w = await settledTired();
  w.life.setEnabled(false);
  w.pinned = true;
  w.life.setEnabled(true);
  await w.advance(MINUTE);
  assert.deepStrictEqual(w.at(), w.spot);
  assert.deepStrictEqual(w.world.home, w.spot);
});

test("a pet dropped while tired stays where it was put, also after the rest", async () => {
  const w = await settledTired();
  w.life.onDragStart();
  w.world.bounds.x = 2600;
  w.life.onDragEnd();
  await w.advance(5 * MINUTE);
  assert.deepStrictEqual(w.at(), { x: 2600, y: 840 });
  assert.ok(["yawn.svg", "doze.svg"].includes(w.last()));
  w.world.level = "busy"; // no trips
  w.life.setTired(false);
  await w.advance(MINUTE);
  assert.deepStrictEqual(w.at(), { x: 2600, y: 840 });
});

test("a press that does not move the tired pet is no drop: its saved home stays", async () => {
  const w = await settledTired();
  w.life.onDragStart();
  w.life.onDragEnd();
  await w.advance(1000);
  assert.deepStrictEqual(w.homes, []);
  assert.deepStrictEqual(w.at(), w.spot);
});

// The host never calls onDragStart: the engine sees a closed gate, a held pet, and then onDragEnd.
test("a real drag while tired: the pose goes once the pet moves, and it is tired where it was dropped", async () => {
  const w = await settledTired({ holdStill: () => !w.world.gate });
  w.world.gate = false;
  for (let i = 0; i < 20; i++) {
    w.world.bounds.x += 40;
    w.world.bounds.y -= 10;
    await w.advance(100);
  }
  assert.strictEqual(w.world.state, "idle", "no tired pose in the owner's hand");
  w.world.bounds.y = 840;
  const drop = w.at();
  w.world.shown.length = 0;
  w.world.gate = true;
  w.life.onDragEnd(null);
  await w.advance(5 * MINUTE);
  assert.deepStrictEqual(w.at(), drop);
  assert.deepStrictEqual(w.homes, [drop]);
  assert.deepStrictEqual([...new Set(w.world.shown)].sort(), ["doze.svg", "yawn.svg"]);
});

test("a press in place leaves the pose up, so the redraw cannot swallow the click", async () => {
  const w = await settledTired({ holdStill: () => !w.world.gate });
  await w.advance(1000);
  w.world.shown.length = 0;
  w.world.gate = false;
  await w.advance(1000);
  assert.strictEqual(w.world.state, "roam");
  assert.strictEqual(w.life.isPosing, true);
  w.world.gate = true;
  await w.advance(500);
  assert.ok(w.world.shown.length <= 1, "at most the pose whose turn it was");
});

test("a poke has the screen for as long as its reaction lasts, then the pet is drawn tired again", async () => {
  const w = await settledTired();
  await w.advance(1000);
  w.world.shown.length = 0;
  w.life.onReaction(3500);
  await w.advance(3400);
  assert.deepStrictEqual(w.world.shown, [], "nothing is drawn over the reaction");
  await w.advance(700);
  assert.strictEqual(w.world.shown.length, 1);
  await w.advance(MINUTE);
  assert.ok(w.world.shown.includes("yawn.svg") && w.world.shown.includes("doze.svg"));
  w.art = SAGGING;
  await w.advance(500);
  w.fx.length = 0;
  w.life.onReaction(2500);
  assert.deepStrictEqual(w.fx.map((p) => p.kind), ["reset"], "it stands up for the reaction");
  await w.advance(2400);
  assert.strictEqual(w.fx.length, 1);
  await w.advance(700);
  assert.deepStrictEqual(w.fx.map((p) => p.kind), ["reset", "slump"]);
});

test("an alert does not wait for a reaction to end, and a reaction means nothing to a pet that is not tired", async () => {
  const w = await settledTired();
  w.life.onReaction(3500);
  w.alert = true;
  await w.advance(500);
  assert.strictEqual(w.life.isPosing, false);
  const fresh = tiredWorld();
  fresh.life.setEnabled(true);
  fresh.life.onReaction(3500);
  await fresh.advance(500);
  assert.deepStrictEqual(fresh.world.shown, []);
});

test("the host hears when the pose goes up and comes down, and when tired or still flips", async () => {
  const poses = [];
  let modes = 0;
  const w = await settledTired({ tiredPose: (on) => poses.push(on), modeChanged: () => { modes++; } });
  await w.advance(MINUTE);
  assert.deepStrictEqual(poses, [true]);
  assert.strictEqual(modes, 1);
  w.life.setTired(true, POINT);
  assert.strictEqual(modes, 1);
  assert.strictEqual(w.life.canHide(), false);
  w.life.setTired(false);
  assert.deepStrictEqual(poses, [true, false]);
  assert.strictEqual(w.life.canHide(), true);
  w.life.setStill(true);
  w.life.setStill(true);
  assert.strictEqual(w.life.canHide(), false);
  w.life.setStill(false);
  assert.strictEqual(modes, 4);
  assert.strictEqual(w.life.canHide(), true);
});

test("the log says nothing about the tired poses or the waking", async () => {
  const w = await settledTired();
  await w.advance(5 * MINUTE);
  w.world.level = "busy";
  w.life.setTired(false);
  await w.advance(20000);
  assert.ok(w.world.shown.includes("wake.svg"));
  assert.deepStrictEqual(w.logs.filter((m) => /yawn|doze|wake|tired/.test(m)), []);
  w.world.level = "present";
  await w.advance(5 * MINUTE);
  assert.ok(w.logs.some((m) => /showed /.test(m)), "other poses are still logged");
});

test("another pet is tired in its own art, also when its files have the same names", async () => {
  const w = await settledTired();
  w.art = SAGGING;
  await w.advance(500);
  assert.strictEqual(w.last(), "idle.svg");
  assert.strictEqual(w.fx.at(-1).kind, "slump");
  w.world.shown.length = 0;
  w.fx.length = 0;
  w.art = { ...SAGGING };
  await w.advance(500);
  assert.deepStrictEqual(w.world.shown, ["idle.svg"]);
  assert.deepStrictEqual(w.fx.map((p) => p.kind), ["reset", "slump"]);
  w.art = SLEEPY;
  w.fx.length = 0;
  await w.advance(500);
  assert.strictEqual(w.last(), "yawn.svg");
  assert.deepStrictEqual(w.fx.map((p) => p.kind), ["reset"], "it no longer slumps");
  w.life.setTired(true, { x: 100, y: 900 });
  await w.advance(MINUTE);
  assert.deepStrictEqual(w.at(), w.spot);
});

test("the slump is sent while the owner types, and at once under Reduce motion", async () => {
  let reduced = false;
  const w = await settledTired({ reducedMotion: () => reduced });
  w.world.level = "busy";
  w.art = SAGGING;
  await w.advance(500);
  assert.ok(w.fx.at(-1).kind === "slump" && w.fx.at(-1).ms > 0);
  reduced = true;
  w.art = { ...SAGGING };
  await w.advance(500);
  assert.deepStrictEqual(w.fx.at(-1), { kind: "slump", ms: 0 });
  const sent = w.fx.length;
  await w.advance(5 * MINUTE);
  assert.strictEqual(w.fx.length, sent, "one slump, not one a tick");
});

test("the rest: the waking art, then home; trips come back", async () => {
  const w = await settledTired();
  w.world.shown.length = 0;
  w.life.setTired(false);
  assert.strictEqual(w.life.isTired, false);
  await w.advance(1000);
  assert.deepStrictEqual(w.world.shown, ["wake.svg"]);
  assert.deepStrictEqual(w.at(), w.spot);
  w.world.level = "busy"; // typing does not cut the waking short, and starts no trip
  await w.advance(20000);
  assert.deepStrictEqual(w.at(), HOME);
  assert.strictEqual(w.world.state, "idle");
  assert.deepStrictEqual(w.homes, []);
  w.world.level = "present";
  await w.advance(5 * MINUTE);
  assert.ok(w.logs.some((m) => /trip of/.test(m)));
});

test("a rest that comes while the pet is still on its way turns it round without a wake or a stop", async () => {
  const w = tiredWorld();
  w.life.setEnabled(true);
  await w.advance(1000);
  w.world.level = "busy";
  w.life.setTired(true, POINT);
  await w.advance(2500);
  assert.notDeepStrictEqual(w.at(), HOME);
  w.life.setTired(false);
  assert.strictEqual(w.life.isBusyMoving(), true);
  await w.advance(20000);
  assert.deepStrictEqual(w.at(), HOME);
  assert.ok(!w.world.shown.includes("wake.svg"));
});

test("pet life off: nothing is drawn or moved; on again while tired, the pose resumes", async () => {
  const w = await settledTired();
  w.life.setEnabled(false);
  assert.strictEqual(w.world.state, "idle");
  w.world.shown.length = 0;
  w.moves.length = 0;
  await w.advance(5 * MINUTE);
  assert.deepStrictEqual([w.world.shown, w.moves], [[], []]);
  w.life.setEnabled(true);
  await w.advance(10000);
  assert.ok(w.world.shown.includes("yawn.svg"));
  assert.deepStrictEqual(w.at(), w.spot);

  const off = tiredWorld();
  off.life.setTired(true, POINT);
  await off.advance(MINUTE);
  off.life.setTired(false);
  await off.advance(MINUTE);
  assert.deepStrictEqual([off.world.shown, off.moves, off.fx], [[], [], []]);
});

test("a screen that goes away takes the tired pet to the nearest one left, and home is still home", async () => {
  let areas = WA;
  const w = tiredWorld({ getWorkAreas: () => areas, clampHome: (h) => ({ x: Math.min(h.x, 1720), y: h.y }) });
  w.life.setEnabled(true);
  await w.advance(1000);
  w.life.setTired(true, { x: 3000, y: 1000 });
  await w.advance(40000);
  assert.ok(w.at().x > 1920);
  areas = [WA[0]];
  w.life.onDisplaysChanged();
  await w.advance(10000);
  assert.ok(w.at().x > 1000 && w.at().x <= 1770 && w.at().y === 840, JSON.stringify(w.at()));
  assert.ok(["yawn.svg", "doze.svg"].includes(w.last()));
  assert.deepStrictEqual(w.world.home, HOME);
});

test("a chat or a permission bubble hanging on the pet is not dragged along: it walks when that has gone", async () => {
  let anchored = true;
  const w = tiredWorld({ isAnchored: () => anchored });
  w.life.setEnabled(true);
  w.life.setTired(true, POINT);
  await w.advance(10000);
  assert.deepStrictEqual(w.at(), HOME);
  assert.ok(w.world.shown.includes("yawn.svg"));
  anchored = false;
  await w.advance(30000);
  assert.notDeepStrictEqual(w.at(), HOME);
});

// --- still: the focus timer ---

test("a still pet starts no trip, zoomies or round in 30 minutes; trips return after", async () => {
  const w = tiredWorld({ clock: () => new Date(2026, 11, 29, 19, 0, 0), playHide: () => true });
  w.cursor = { x: 3500, y: 50 };
  w.world.windows = [{ id: 7, x: 400, y: 700, width: 500, height: 300 }];
  w.life.setStill(true);
  w.life.setEnabled(true);
  assert.strictEqual(w.life.isStill, true);
  await w.advance(30 * MINUTE);
  assert.strictEqual(w.life.requestHideAndSeek(), false);
  assert.strictEqual(w.life.react({ type: "opened" }), false);
  assert.deepStrictEqual(w.moves, []);
  assert.ok(!w.logs.some((m) => /trip|zoomies|hide and seek/.test(m)), w.logs.join("\n"));
  w.life.setStill(false);
  await w.advance(5 * MINUTE);
  assert.ok(w.logs.some((m) => /trip of/.test(m)));
});

test("a still pet still looks at the pointer, varies its pose beside an agent and can be dragged", async () => {
  const w = tiredWorld({ cursorLook: () => true, fidget: () => [{ file: "fidget.svg", ms: 500 }], resolveFile: (kind, options) => resolveMotionFile(CODEX_THEME, kind, options) });
  w.life.setEnabled(true);
  w.life.setStill(true);
  w.cursor = { x: 800, y: 960 };
  await w.advance(1000);
  assert.strictEqual(w.last(), "look-r.svg");
  w.working = true;
  await w.advance(20000);
  assert.ok(w.world.shown.includes("fidget.svg"));
  w.life.onDragStart();
  w.world.bounds.x = 1000;
  w.life.onDragEnd();
  await w.advance(MINUTE);
  assert.deepStrictEqual(w.world.home, { x: 1000, y: 840 });
});

test("going still ends a trip with the pet at home, and tired wins over still", async () => {
  const w = tiredWorld();
  w.cursor = { x: 3500, y: 50 };
  w.life.setEnabled(true);
  for (let i = 0; i < 400 && !w.logs.some((m) => /trip of/.test(m)); i++) await w.advance(100);
  await w.advance(1000);
  w.life.setStill(true);
  await w.advance(20000);
  assert.deepStrictEqual(w.at(), HOME);
  w.life.setTired(true, POINT);
  await w.advance(30000);
  assert.notDeepStrictEqual(w.at(), HOME);
  assert.ok(["yawn.svg", "doze.svg"].includes(w.last()));
  w.life.setTired(false);
  await w.advance(30000);
  assert.deepStrictEqual(w.at(), HOME);
});
