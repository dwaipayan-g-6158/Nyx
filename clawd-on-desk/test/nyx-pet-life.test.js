"use strict";

const test = require("node:test");
const assert = require("node:assert");
const { computeLedges, ledgeAt, ledgeBelow, subtractSpan, createTerrainTracker } = require("../src/nyx-pet-world");
const { classifyActivity } = require("../src/nyx-activity");
const { resolveMotionFile, motionDuration, lookDirection } = require("../src/nyx-pet-motion");
const { planTrip, isOuterEdge, footFrame, windowForFeet, createPetLife, seamBetween, createMisstepLimiter } = require("../src/nyx-pet-life");
const { fakeWorld, seq, WA, CODEX_THEME, mulberry32 } = require("./helpers/nyx-pet-life-world");
const { nearCursor } = require("../src/nyx-pet-rescue");


test("subtractSpan cuts covered parts out of a span", () => {
  assert.deepStrictEqual(subtractSpan([[0, 100]], 20, 40), [[0, 20], [40, 100]]);
  assert.deepStrictEqual(subtractSpan([[0, 100]], -10, 200), []);
  assert.deepStrictEqual(subtractSpan([[0, 100]], 200, 300), [[0, 100]]);
});

test("computeLedges gives each floor and the uncovered top of each window", () => {
  const windows = [
    { x: 100, y: 300, width: 400, height: 300 }, // topmost
    { x: 50, y: 400, width: 1000, height: 500 }, // its top edge is partly covered by the first
    { x: 0, y: 0, width: 1920, height: 1040 }, // maximised: no room above it
  ];
  const ledges = computeLedges({ workAreas: WA, windows, petHeight: 100, minWidth: 80 });
  const floors = ledges.filter((l) => l.kind === "floor");
  assert.strictEqual(floors.length, 2);
  assert.deepStrictEqual(floors[0], { left: 0, right: 1920, y: 1040, kind: "floor", displayIndex: 0 });
  const tops = ledges.filter((l) => l.kind === "window");
  assert.deepStrictEqual(tops.map((l) => [l.left, l.right, l.y]), [[100, 500, 300], [500, 1050, 400]]);
});

test("ledgeAt and ledgeBelow find where the pet stands and where it falls", () => {
  const ledges = computeLedges({ workAreas: WA, windows: [{ x: 100, y: 500, width: 400, height: 300 }], petHeight: 100 });
  assert.strictEqual(ledgeAt(ledges, 200, 502).kind, "window");
  assert.strictEqual(ledgeAt(ledges, 800, 500), null);
  assert.strictEqual(ledgeBelow(ledges, 200, 500).kind, "floor");
  assert.strictEqual(ledgeBelow(ledges, 200, 100).y, 500);
});

test("createTerrainTracker marks a rect stable only after it was unchanged for 200 ms", () => {
  const tracker = createTerrainTracker({ stableMs: 200 });
  const rect = { id: 7, x: 100, y: 300, width: 400, height: 300 };
  assert.strictEqual(tracker.observe([rect], 0)[0].stable, false);
  assert.strictEqual(tracker.observe([rect], 199)[0].stable, false);
  assert.strictEqual(tracker.observe([rect], 200)[0].stable, true);
  const moved = { ...rect, x: 140 };
  assert.strictEqual(tracker.observe([moved], 300)[0].stable, false);
  assert.strictEqual(tracker.observe([moved], 500)[0].stable, true);
  // a window without an id cannot be tracked: it counts as stable
  assert.strictEqual(tracker.observe([{ id: null, x: 0, y: 300, width: 400, height: 300 }], 510)[0].stable, true);
  // an id that left the list is forgotten: when it returns it starts unstable
  tracker.observe([], 600);
  assert.strictEqual(tracker.observe([moved], 700)[0].stable, false);
});

test("computeLedges carries windowId and stable onto window ledges, and leaves floor ledges alone", () => {
  const windows = [{ id: 42, x: 100, y: 300, width: 400, height: 300, stable: false }, { id: 43, x: 700, y: 400, width: 400, height: 300 }];
  const ledges = computeLedges({ workAreas: WA, windows, petHeight: 100, minWidth: 80 });
  const tops = ledges.filter((l) => l.kind === "window");
  assert.deepStrictEqual(tops.map((l) => [l.windowId, l.stable]), [[42, false], [43, true]]);
  const floor = ledges.find((l) => l.kind === "floor");
  assert.ok(!("windowId" in floor) && !("stable" in floor));
});

test("computeLedges ignores a window whose rect is not finite or has no area", () => {
  const windows = [
    { x: NaN, y: 300, width: 400, height: 300 },
    { x: 100, y: 300, width: 0, height: 300 },
    { x: 100, y: 300, width: -50, height: 300 },
    { x: 100, y: Infinity, width: 400, height: 300 },
    { x: 700, y: 400, width: 400, height: 300 },
  ];
  const ledges = computeLedges({ workAreas: WA, windows, petHeight: 100, minWidth: 80 });
  assert.deepStrictEqual(ledges.filter((l) => l.kind === "window").map((l) => [l.left, l.right, l.y]), [[700, 1100, 400]]);
});

test("classifyActivity: typing, calls, fullscreen and agent work are busy; 5 min idle is away", () => {
  assert.strictEqual(classifyActivity({ inputIdleMs: 1000 }), "busy");
  assert.strictEqual(classifyActivity({ inputIdleMs: 60000 }), "present");
  assert.strictEqual(classifyActivity({ inputIdleMs: 60000, inCall: true }), "busy");
  assert.strictEqual(classifyActivity({ inputIdleMs: 60000, fullscreen: true }), "busy");
  assert.strictEqual(classifyActivity({ inputIdleMs: 60000, agentState: "working" }), "busy");
  assert.strictEqual(classifyActivity({ inputIdleMs: 60000, agentState: "idle" }), "present");
  assert.strictEqual(classifyActivity({ inputIdleMs: 6 * 60000 }), "away");
});


test("resolveMotionFile uses the movement block, then reactions, then states", () => {
  assert.strictEqual(resolveMotionFile(CODEX_THEME, "walk", { dx: -3 }), "run-l.svg");
  assert.strictEqual(resolveMotionFile(CODEX_THEME, "run", { dx: 3 }), "run-r.svg");
  assert.strictEqual(resolveMotionFile(CODEX_THEME, "jump"), "jump.svg");
  assert.strictEqual(resolveMotionFile(CODEX_THEME, "fall"), "jump.svg");
  assert.strictEqual(resolveMotionFile(CODEX_THEME, "wave"), "wave.svg");
  assert.strictEqual(resolveMotionFile(CODEX_THEME, "perch"), "idle.svg");
  assert.strictEqual(resolveMotionFile(CODEX_THEME, "look", { angle: 80 }), "look-r.svg");
  assert.strictEqual(resolveMotionFile(CODEX_THEME, "look", { angle: 180 }), null);
  assert.strictEqual(motionDuration(CODEX_THEME, "jump"), 840);
  assert.strictEqual(motionDuration(CODEX_THEME, "wave"), 700);
  // A theme with no movement art still walks with its idle file.
  assert.strictEqual(resolveMotionFile({ states: { idle: ["i.svg"] } }, "walk", { dx: 1 }), "i.svg");
  assert.strictEqual(lookDirection(-90), "left");
  assert.strictEqual(lookDirection(359), "up");
});

test("footFrame and windowForFeet round-trip the window position", () => {
  const bounds = { x: 100, y: 200, width: 200, height: 200 };
  const f = footFrame(bounds, { left: 150, right: 250, top: 230, bottom: 380 });
  assert.deepStrictEqual(f.feet, { x: 200, y: 380 });
  assert.deepStrictEqual(windowForFeet(f, f.feet), { x: 100, y: 200 });
});


test("planTrip always ends at home and only uses reachable ledges", () => {
  const ledges = computeLedges({ workAreas: WA, windows: [{ x: 300, y: 700, width: 600, height: 300 }], petHeight: 100 });
  for (let r = 0; r < 20; r++) {
    const random = seq([r / 20, 0.3, 0.7, 0.1, 0.9, 0.5]);
    const legs = planTrip({ feet: { x: 1000, y: 1040 }, ledges, halfWidth: 40, random, displayCount: 2 });
    assert.strictEqual(legs[legs.length - 1].type, "home");
    for (const leg of legs) {
      if (leg.type === "jump" && !leg.long) assert.ok(leg.to.y === 700, JSON.stringify(leg));
      assert.ok(["walk", "run", "jump", "fall", "sit", "peek", "home"].includes(leg.type));
    }
  }
});

test("planTrip with reduced motion only walks and sits", () => {
  const ledges = computeLedges({ workAreas: WA, windows: [{ x: 300, y: 700, width: 600, height: 300 }], petHeight: 100 });
  for (let r = 0; r < 10; r++) {
    const legs = planTrip({ feet: { x: 1000, y: 1040 }, ledges, halfWidth: 40, random: seq([r / 10, 0.4, 0.8]), reducedMotion: true, displayCount: 2 });
    for (const leg of legs) assert.ok(["walk", "sit", "home"].includes(leg.type), leg.type);
  }
});


test("pet life takes a trip while the owner is quiet and comes back home", async () => {
  const { world, deps, advance } = fakeWorld();
  const life = createPetLife(deps);
  life.setEnabled(true);
  await advance(60000);
  assert.ok(world.shown.length > 0, "showed movement art");
  // Settle: the owner turns busy so any trip ends, and the pet goes home.
  world.level = "busy";
  await advance(30000);
  assert.deepStrictEqual({ x: world.bounds.x, y: world.bounds.y }, world.home);
  assert.strictEqual(world.state, "idle");
  life.dispose();
});

test("busy owner: the pet stays home and takes no trip", async () => {
  const { world, deps, advance } = fakeWorld();
  world.level = "busy";
  world.idleMs = 1000;
  const life = createPetLife(deps);
  life.setEnabled(true);
  await advance(120000);
  assert.deepStrictEqual(world.shown, []);
  assert.deepStrictEqual({ x: world.bounds.x, y: world.bounds.y }, world.home);
  life.dispose();
});

test("a pet away from home glides back quietly when it may not animate", async () => {
  const { world, deps, advance } = fakeWorld();
  world.level = "busy";
  world.canAnimate = false; // e.g. an agent is working
  world.bounds.x = 1200;
  const life = createPetLife(deps);
  life.setEnabled(true);
  await advance(5000);
  assert.deepStrictEqual({ x: world.bounds.x, y: world.bounds.y }, world.home);
  assert.deepStrictEqual(world.shown, [], "kept the current state's art");
  life.dispose();
});

test("the drop sets the new home; a closed gate stops the walk home", async () => {
  const { world, deps, advance } = fakeWorld();
  const life = createPetLife(deps);
  life.setEnabled(true);
  world.bounds.x = 900;
  life.onDragEnd();
  assert.deepStrictEqual(world.home, { x: 900, y: 840 });
  world.bounds.x = 100;
  world.gate = false;
  await advance(5000);
  assert.strictEqual(world.bounds.x, 100);
  life.dispose();
});

test("a window moved by something else (resize, Send to display) becomes the new home", async () => {
  const { world, deps, advance } = fakeWorld();
  world.level = "busy";
  const life = createPetLife(deps);
  life.setEnabled(true);
  await advance(1000);
  world.bounds.x = 1500; // e.g. Send to display
  await advance(1000);
  assert.deepStrictEqual(world.home, { x: 1500, y: 840 });
  assert.strictEqual(world.bounds.x, 1500);
  life.dispose();
});

test("a home that is missing is seeded from the window on the first tick", async () => {
  const { world, deps, advance } = fakeWorld();
  world.home = null;
  world.level = "busy";
  const life = createPetLife(deps);
  life.setEnabled(true);
  await advance(1000);
  assert.deepStrictEqual(world.home, { x: 500, y: 840 });
  life.dispose();
});

test("cancelling a walk home mid-way settles it, so the pet is not left 'moving'", async () => {
  const { world, deps, advance } = fakeWorld();
  world.level = "away";
  world.bounds.x = 1800;
  const life = createPetLife(deps);
  life.setEnabled(true);
  await advance(700); // the walk home has started
  assert.strictEqual(life.isBusyMoving(), true);
  world.gate = false; // e.g. the owner grabs the pet
  await advance(1000);
  assert.strictEqual(life.isBusyMoving(), false);
  assert.strictEqual(life.allowSleep(), true);
  life.dispose();
});

test("sleep and idle flourishes wait for the owner's activity while life is on", async () => {
  const { world, deps } = fakeWorld();
  const life = createPetLife(deps);
  assert.strictEqual(life.allowSleep(), true, "off: no change to sleep");
  life.setEnabled(true);
  world.level = "present";
  assert.strictEqual(life.allowSleep(), false);
  assert.strictEqual(life.allowIdleFlourish(), true);
  world.level = "away";
  assert.strictEqual(life.allowSleep(), true);
  world.level = "busy";
  assert.strictEqual(life.allowIdleFlourish(), false);
  life.dispose();
});

test("isOuterEdge: the seam between two monitors is not an outer edge", () => {
  assert.strictEqual(isOuterEdge(WA[0], "left", WA), true);
  assert.strictEqual(isOuterEdge(WA[0], "right", WA), false);
  assert.strictEqual(isOuterEdge(WA[1], "left", WA), false);
  assert.strictEqual(isOuterEdge(WA[1], "right", WA), true);
});

test("planTrip peeks only past outer screen edges and sits in corners looking out", () => {
  const ledges = computeLedges({ workAreas: WA, windows: [], petHeight: 100 });
  let peeks = 0;
  let corners = 0;
  for (let r = 0; r < 200; r++) {
    const random = seq([(r % 40) / 40, ((r * 7) % 13) / 13, 0.35, 0.65, 0.15, 0.85]);
    const feet = { x: r % 2 ? 900 : 2900, y: 1040 };
    const legs = planTrip({ feet, ledges, halfWidth: 40, random, displayCount: 2, workAreas: WA });
    for (const leg of legs) {
      if (leg.type === "peek") {
        peeks++;
        // Outer edges are x=0 and x=3840; the pet's center sits a fifth past the edge.
        const outer = leg.to.x < 1920 ? 0 : 3840;
        assert.ok(Math.abs(leg.to.x - outer) <= 8 + 1e-9, JSON.stringify(leg));
        assert.ok(Math.abs(leg.back.x - outer) === 40, JSON.stringify(leg));
      }
      if (leg.type === "sit" && leg.look && leg.ms !== 600) { // a 600 ms look is the seam over-look, not a corner
        corners++;
        assert.ok(["upLeft", "upRight"].includes(leg.look));
      }
    }
  }
  assert.ok(peeks > 0, "some trip peeked");
  assert.ok(corners > 0, "some trip sat in a corner");
});

test("planTrip with reduced motion never peeks", () => {
  const ledges = computeLedges({ workAreas: WA, windows: [], petHeight: 100 });
  for (let r = 0; r < 40; r++) {
    const legs = planTrip({ feet: { x: 100, y: 1040 }, ledges, halfWidth: 40, random: seq([r / 40, 0.5, 0.9]), reducedMotion: true, displayCount: 2, workAreas: WA });
    assert.ok(!legs.some((leg) => leg.type === "peek"));
  }
});


test("a trip that peeks past the outer left edge and sits in the corner comes back home", async () => {
  // planTrip draws: leg count, then per leg the visit roll and the pick (see planTrip).
  const draws = [0, 0.99, 0.9, 0, 0, 0.99, 0.7, 0];
  let i = 0;
  const { world, deps, advance } = fakeWorld({ random: () => (i < draws.length ? draws[i++] : 0.99) });
  const xs = [];
  const move = deps.moveWindow;
  deps.moveWindow = (x, y) => { xs.push(x); move(x, y); };
  const life = createPetLife(deps);
  life.setEnabled(true);
  await advance(40000);
  // Feet sit 100 px right of the window x; the peek puts them a fifth of the pet (10 px) past x=0.
  assert.strictEqual(Math.min(...xs), -90, "peeked past the edge");
  const peekAt = xs.indexOf(-90);
  assert.ok(xs.slice(peekAt).includes(-50), "came back in from the edge");
  assert.ok(world.shown.includes("look-r.svg"), "looked back toward the screen");
  assert.deepStrictEqual(world.home, { x: 500, y: 840 }, "home kept");
  assert.deepStrictEqual({ x: world.bounds.x, y: world.bounds.y }, world.home, "back home");
  assert.strictEqual(world.state, "idle");
  life.dispose();
});

test("after mini mode the home follows the pet to where mini put it back", async () => {
  const { world, deps, advance } = fakeWorld();
  world.level = "busy";
  const life = createPetLife(deps);
  life.setEnabled(true);
  await advance(1000);
  world.gate = false; // mini mode: life stands aside while mini moves the window
  world.bounds.x = 1825;
  await advance(2000);
  assert.deepStrictEqual(world.home, { x: 500, y: 840 }, "mini itself does not move home");
  world.bounds.x = 1690; // exit puts the pet just inside the snap zone
  world.gate = true;
  await advance(1000);
  assert.deepStrictEqual(world.home, { x: 1690, y: 840 });
  assert.strictEqual(world.bounds.x, 1690);
  life.dispose();
});

// On a fractionally scaled display (150 %) the host reads a window's size back rounded outward, so applying
// { ...getBounds(), x, y } on every frame grows the pet by a pixel or two each step. Pet life sets the size on every
// frame instead, as a drag does.
function driftingMoveWindow(world, sizes) {
  return (x, y, size) => {
    sizes.push(size);
    world.bounds.x = x;
    world.bounds.y = y;
    world.bounds.width = size ? size.width : world.bounds.width + 1;
    world.bounds.height = size ? size.height : world.bounds.height + 1;
  };
}

test("every frame of a trip and of the walk home sets the pet's size, so the read-back cannot grow it", async () => {
  const sizes = [];
  const { world, deps, advance } = fakeWorld({
    getPetSize: () => ({ width: 200, height: 200 }),
    moveWindow: (x, y, size) => driftingMoveWindow(world, sizes)(x, y, size),
  });
  const life = createPetLife(deps);
  life.setEnabled(true);
  await advance(60000);
  assert.ok(sizes.length > 0, "the pet moved");
  world.level = "busy"; // ends any trip and sends the pet home
  await advance(30000);
  assert.deepStrictEqual(sizes.filter((s) => !s || s.width !== 200 || s.height !== 200), [], "every frame carried the size");
  assert.deepStrictEqual({ w: world.bounds.width, h: world.bounds.height }, { w: 200, h: 200 });
  assert.deepStrictEqual({ x: world.bounds.x, y: world.bounds.y }, world.home);
  life.dispose();
});

test("a pet that already grew shrinks back to its size on the walk home", async () => {
  const sizes = [];
  const { world, deps, advance } = fakeWorld({
    getPetSize: () => ({ width: 200, height: 200 }),
    moveWindow: (x, y, size) => driftingMoveWindow(world, sizes)(x, y, size),
  });
  world.level = "busy";
  world.canAnimate = false;
  world.bounds = { x: 1200, y: 840, width: 215, height: 221 };
  const life = createPetLife(deps);
  life.setEnabled(true);
  await advance(5000);
  assert.deepStrictEqual({ w: world.bounds.width, h: world.bounds.height }, { w: 200, h: 200 });
  assert.deepStrictEqual({ x: world.bounds.x, y: world.bounds.y }, world.home);
  life.dispose();
});

test("without getPetSize a walk keeps the size the pet had when it set off", async () => {
  const sizes = [];
  const { world, deps, advance } = fakeWorld({
    moveWindow: (x, y, size) => driftingMoveWindow(world, sizes)(x, y, size),
  });
  world.level = "busy";
  world.canAnimate = false;
  world.bounds.x = 1200;
  const life = createPetLife(deps);
  life.setEnabled(true);
  await advance(5000);
  assert.ok(sizes.length > 0);
  assert.deepStrictEqual(sizes.filter((s) => !s || s.width !== 200 || s.height !== 200), []);
  assert.deepStrictEqual({ w: world.bounds.width, h: world.bounds.height }, { w: 200, h: 200 });
  life.dispose();
});

// --- Live terrain: the windows are read during every leg, not only at the start of a trip ---

// A pet whose first leg climbs onto a window top and sits there. Draws: leg count (2), visit roll, pick (climb),
// target, x on the ledge (650), sit time (1.5 s).
function climbWorld({ withIds = true, ...extra } = {}) {
  const draws = [0, 0.99, 0.5, 0, 0.5, 0];
  let i = 0;
  const win = { x: 400, y: 700, width: 500, height: 300 };
  if (withIds) win.id = 77;
  const w = fakeWorld({ random: () => (i < draws.length ? draws[i++] : 0.99), ...extra });
  w.world.windows = [win];
  return w;
}

async function advanceUntil(advance, cond, maxMs, step = 50) {
  for (let t = 0; t < maxMs; t += step) {
    if (cond()) return true;
    await advance(step);
  }
  return cond();
}

async function climbed({ world, advance }) {
  await advance(8000); // quiet for the hyper preset, then the trip starts
  assert.ok(await advanceUntil(advance, () => world.bounds.y === 500, 4000), "climbed onto the window top (feet at y 700)");
}

for (const withIds of [true, false]) {
  test(`a window closed under a sitting pet makes it fall to the floor and walk home (${withIds ? "with" : "without"} window ids)`, async () => {
    const w = climbWorld({ withIds });
    const life = createPetLife(w.deps);
    life.setEnabled(true);
    await climbed(w);
    const shownBefore = w.world.shown.length;
    w.world.windows = [];
    await w.advance(1300); // read within 250 ms, fall in under 900 ms
    assert.strictEqual(w.world.bounds.y, 840, "on the floor again");
    assert.ok(w.world.shown.slice(shownBefore).includes("jump.svg"), "showed the fall art");
    await w.advance(10000);
    assert.deepStrictEqual({ x: w.world.bounds.x, y: w.world.bounds.y }, w.world.home, "back home");
    assert.strictEqual(life.stats().rescues, 1);
    life.dispose();
  });
}

test("a window that keeps moving under the pet is waited on for the grace period, then the pet steps off", async () => {
  const w = climbWorld();
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await climbed(w);
  let steppedOffAt = null;
  for (let t = 0; t < 4000; t += 50) {
    w.world.windows[0].x = 400 + ((t / 50) % 40); // dragged: a new rect every 50 ms, the feet stay over the window
    await w.advance(50);
    if (steppedOffAt === null && w.world.bounds.y !== 500) steppedOffAt = t + 50;
  }
  assert.ok(steppedOffAt !== null, "stepped off");
  assert.ok(steppedOffAt >= 1100 && steppedOffAt <= 1800, `held for the grace period first: ${steppedOffAt} ms`);
  assert.strictEqual(life.stats().rescues, 1);
  await w.advance(10000);
  assert.deepStrictEqual({ x: w.world.bounds.x, y: w.world.bounds.y }, w.world.home);
  life.dispose();
});

test("a window that settles inside the grace period ends the trip without a rescue", async () => {
  const w = climbWorld();
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await climbed(w);
  w.world.windows[0].x += 30; // one nudge: unstable for 200 ms, then settled
  await w.advance(12000);
  assert.strictEqual(life.stats().rescues, 0);
  assert.deepStrictEqual({ x: w.world.bounds.x, y: w.world.bounds.y }, w.world.home, "the trip ended and the pet is home");
  life.dispose();
});

test("a jump to a ledge whose window vanished before take-off becomes a look and the trip ends at home", async () => {
  // Leg 1 strolls to x 778 and sits; leg 2 would climb the window (draws as in climbWorld).
  const draws = [0, 0.99, 0, 0.4, 0, 0.99, 0.5, 0, 0.5, 0];
  let i = 0;
  const w = fakeWorld({ random: () => (i < draws.length ? draws[i++] : 0.99) });
  w.world.windows = [{ id: 77, x: 400, y: 700, width: 500, height: 300 }];
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(8000);
  assert.ok(await advanceUntil(w.advance, () => w.world.shown.length > 0, 3000), "the trip started");
  await w.advance(1000);
  w.world.windows = [];
  const shownBefore = w.world.shown.length;
  await w.advance(15000);
  assert.strictEqual(life.stats().refusals, 1);
  assert.ok(!w.world.shown.slice(shownBefore).includes("jump.svg"), "never jumped at the vanished window");
  assert.deepStrictEqual({ x: w.world.bounds.x, y: w.world.bounds.y }, w.world.home);
  life.dispose();
});

test("a window flapping every 100 ms under the pet causes one rescue and the pet ends home with finite positions", async () => {
  const w = climbWorld();
  const seen = [];
  const move = w.deps.moveWindow;
  w.deps.moveWindow = (x, y, size) => { seen.push([x, y]); move(x, y, size); };
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await climbed(w);
  const win = w.world.windows[0];
  for (let k = 0; k < 30; k++) {
    w.world.windows = k % 2 ? [] : [win];
    await w.advance(100);
  }
  w.world.windows = [win];
  await w.advance(12000);
  assert.strictEqual(life.stats().rescues, 1);
  assert.ok(seen.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
  assert.deepStrictEqual({ x: w.world.bounds.x, y: w.world.bounds.y }, w.world.home);
  life.dispose();
});

// --- The cursor: the pet never chooses a spot under it and gives way when it comes close ---

test("planTrip never plans a leg whose landing is within the margin of the cursor", () => {
  const ledges = computeLedges({ workAreas: WA, windows: [{ x: 300, y: 700, width: 600, height: 300 }], petHeight: 100 });
  const cursor = { x: 1000, y: 1000 };
  const mulberry32 = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  let planned = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const legs = planTrip({ feet: { x: 600, y: 1040 }, ledges, halfWidth: 50, height: 100, random: mulberry32(seed), liveliness: "hyper", displayCount: 2, cursor });
    for (const leg of legs) {
      if (!leg.to) continue;
      planned++;
      assert.ok(!nearCursor(leg.to, 50, 100, cursor, 120), `leg ${JSON.stringify(leg.type)} lands at ${leg.to.x},${leg.to.y} by the cursor`);
    }
  }
  assert.ok(planned > 0, "some legs were still planned");
});

// Leg 1: a dash right along the floor (draws: 2 legs, no visit, pick the dash). Feet start at x 600 and run to 1870.
const DASH_DRAWS = [0, 0.99, 0.5];

test("a trip ends and the pet walks home with walking art when the cursor comes near it", async () => {
  let i = 0;
  const w = fakeWorld({ random: () => (i < DASH_DRAWS.length ? DASH_DRAWS[i++] : 0.99) });
  w.world.cursor = null;
  w.deps.getCursor = () => w.world.cursor;
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(8000);
  assert.ok(await advanceUntil(w.advance, () => w.world.shown.length > 0, 3000), "the trip started");
  await w.advance(2500);
  const xAtCursor = w.world.bounds.x;
  assert.ok(xAtCursor > 800, "still running away from home: " + xAtCursor);
  const shownBefore = w.world.shown.length;
  w.world.cursor = { x: xAtCursor + 100, y: w.world.bounds.y + 150 }; // on the pet
  await w.advance(600);
  assert.ok(w.world.bounds.x < xAtCursor, "heading home, not on to the far edge");
  assert.ok(["run-l.svg", "run-r.svg"].some((f) => w.world.shown.slice(shownBefore).includes(f)), "walking art");
  w.world.cursor = null;
  await w.advance(15000);
  assert.deepStrictEqual({ x: w.world.bounds.x, y: w.world.bounds.y }, w.world.home);
  life.dispose();
});

test("a cursor on home does not stop the walk home and keeps trips from starting", async () => {
  const logs = [];
  const w = fakeWorld({ log: (m) => logs.push(m) });
  w.world.bounds.x = 1200; // away from home (500, 840)
  w.world.level = "busy";
  w.world.cursor = { x: 600, y: 1000 }; // on the pet at home
  w.deps.getCursor = () => w.world.cursor;
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(10000);
  assert.deepStrictEqual({ x: w.world.bounds.x, y: w.world.bounds.y }, w.world.home, "walked home under the cursor");
  w.world.level = "present";
  await w.advance(60000);
  assert.strictEqual(logs.filter((m) => m.includes("trip of")).length, 0, "no trip while the cursor is on the pet");
  assert.deepStrictEqual({ x: w.world.bounds.x, y: w.world.bounds.y }, w.world.home);
  w.world.cursor = null;
  await w.advance(40000);
  assert.ok(logs.some((m) => m.includes("trip of")), "trips resume once the cursor leaves");
  life.dispose();
});

for (const [name, getCursor] of [["throws", () => { throw new Error("no cursor"); }], ["returns null", () => null], ["returns NaN", () => ({ x: NaN, y: NaN })]]) {
  test(`a getCursor that ${name} means no avoidance and no crash`, async () => {
    const w = fakeWorld();
    w.deps.getCursor = getCursor;
    const life = createPetLife(w.deps);
    life.setEnabled(true);
    await w.advance(60000);
    assert.ok(w.world.shown.length > 0, "still takes trips");
    w.world.level = "busy";
    await w.advance(30000);
    assert.deepStrictEqual({ x: w.world.bounds.x, y: w.world.bounds.y }, w.world.home);
    life.dispose();
  });
}

// --- A pet resting on a window: its home follows the window's rescue ---

// Home on a window top: feet at y 700 (window y 500), over the window 400..900.
function windowHomeWorld(overrides = {}) {
  const w = fakeWorld(overrides);
  w.world.windows = [{ id: 5, x: 400, y: 700, width: 500, height: 300 }];
  w.world.bounds = { x: 500, y: 500, width: 200, height: 200 };
  w.world.home = { x: 500, y: 500 };
  return w;
}

test("a pet resting on a window drops to the ledge below when that window closes, and that spot becomes home", async () => {
  const w = windowHomeWorld();
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(3000);
  assert.strictEqual(w.world.bounds.y, 500, "stays while the window is there");
  w.world.windows = [];
  await w.advance(2500);
  assert.strictEqual(w.world.bounds.y, 840, "on the floor");
  assert.deepStrictEqual(w.world.home, { x: w.world.bounds.x, y: 840 }, "the new spot is home");
  assert.strictEqual(life.stats().rescues, 1);
  life.dispose();
});

test("while the owner is busy a pet on a closed window stays still, and rescues itself when busy ends", async () => {
  const w = windowHomeWorld();
  w.world.level = "busy";
  w.world.idleMs = 500;
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(2000);
  w.world.windows = [];
  await w.advance(5000);
  assert.strictEqual(w.world.bounds.y, 500, "did not move while busy");
  assert.strictEqual(life.stats().rescues, 0);
  w.world.level = "present";
  await w.advance(3000);
  assert.strictEqual(w.world.bounds.y, 840);
  assert.strictEqual(life.stats().rescues, 1);
  life.dispose();
});

test("a home on the floor or in mid-air is never followed: the windows are not read again", async () => {
  for (const home of [{ x: 500, y: 840 }, { x: 500, y: 300 }]) {
    const w = fakeWorld();
    w.world.level = "busy"; // no trips, so only the home check could read the windows
    w.world.idleMs = 500;
    w.world.bounds = { x: home.x, y: home.y, width: 200, height: 200 };
    w.world.home = { ...home };
    let reads = 0;
    const list = w.deps.listWindows;
    w.deps.listWindows = () => { reads++; return list(); };
    const life = createPetLife(w.deps);
    life.setEnabled(true);
    await w.advance(3000);
    const early = reads;
    await w.advance(30000);
    assert.ok(early <= 2, `at most the first look at where home is: ${early}`);
    assert.strictEqual(reads, early, "no more reads at home");
    assert.deepStrictEqual({ x: w.world.bounds.x, y: w.world.bounds.y }, home, "never moved");
    life.dispose();
  }
});

test("the home window is checked about once a second, not every tick", async () => {
  const w = windowHomeWorld();
  w.world.level = "busy";
  w.world.idleMs = 500;
  let reads = 0;
  const list = w.deps.listWindows;
  w.deps.listWindows = () => { reads++; return list(); };
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(10000);
  assert.ok(reads >= 5 && reads <= 12, `reads in 10 s: ${reads}`);
  life.dispose();
});

// --- The watchdog: a stuck pet is walked home, one rung at a time ---

const atHome = (w) => w.world.bounds.x === w.world.home.x && w.world.bounds.y === w.world.home.y;

test("a trip that outlives its cap is cancelled and the pet walks home", async () => {
  const logs = [];
  let i = 0;
  const w = fakeWorld({ random: () => (i < DASH_DRAWS.length ? DASH_DRAWS[i++] : 0.99), log: (m) => logs.push(m), watchdog: { tripCapMs: 3000 } });
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(8000);
  assert.ok(await advanceUntil(w.advance, () => w.world.shown.length > 0, 3000), "the trip started");
  await w.advance(6000);
  assert.deepStrictEqual(life.stats().ladder, [1, 0, 0, 0]);
  assert.ok(logs.some((m) => m.includes("watchdog rung 1 (trip overran)")), "logged the rung and why");
  await w.advance(15000);
  assert.ok(atHome(w), "home");
  life.dispose();
});

test("the ladder starts again at the first rung after the pet reaches home", async () => {
  const w = fakeWorld({ watchdog: { tripCapMs: 3000 } });
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(120000); // several trips, each cut short by the cap
  const [first, second] = life.stats().ladder;
  assert.ok(first >= 2, "more than one overrun: " + first);
  assert.strictEqual(second, 0, "never climbed past the first rung");
  life.dispose();
});

test("a walk home whose glide hangs climbs one rung every 5 s and the fourth puts the pet home", async () => {
  const logs = [];
  const w = fakeWorld({ log: (m) => logs.push(m) });
  w.world.bounds.x = 1200; // away from home (500, 840)
  w.world.level = "busy";
  w.world.idleMs = 500;
  const realSet = w.deps.setTimeout;
  w.deps.setTimeout = (fn, ms) => (ms === 16 ? { alive: false } : realSet(fn, ms)); // glide frames never run
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(6100);
  assert.deepStrictEqual(life.stats().ladder, [1, 0, 0, 0]);
  await w.advance(5500);
  assert.deepStrictEqual(life.stats().ladder, [1, 1, 0, 0]);
  await w.advance(5500);
  assert.deepStrictEqual(life.stats().ladder, [1, 1, 1, 0]);
  assert.ok(!atHome(w), "still stuck before the last rung");
  await w.advance(5500);
  assert.deepStrictEqual(life.stats().ladder, [1, 1, 1, 1]);
  assert.ok(atHome(w), "placed at home");
  await w.advance(10000);
  assert.deepStrictEqual(life.stats().ladder, [1, 1, 1, 1], "no more rungs once home");
  for (let rung = 1; rung <= 4; rung++) assert.ok(logs.some((m) => m.includes(`watchdog rung ${rung} (`)), `rung ${rung} logged`);
  life.dispose();
});

test("a non-finite position goes straight to the placement rung and the pet ends home with finite bounds", async () => {
  const w = fakeWorld();
  w.world.level = "busy";
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(2000);
  w.world.bounds.x = NaN;
  await w.advance(1500);
  assert.deepStrictEqual(life.stats().ladder, [0, 0, 0, 1]);
  assert.ok(Number.isFinite(w.world.bounds.x) && atHome(w));
  life.dispose();
});

test("a position off every screen takes the quiet glide home rung", async () => {
  const w = fakeWorld();
  w.world.level = "busy";
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(2000);
  w.world.bounds.x = 20000;
  await w.advance(4000);
  assert.deepStrictEqual(life.stats().ladder, [0, 0, 1, 0]);
  assert.ok(atHome(w));
  life.dispose();
});

test("a window probe slower than 3 ms p95 halves the poll rate and a fast one restores it", async () => {
  const w = windowHomeWorld();
  w.world.level = "busy";
  w.world.idleMs = 500;
  let hr = 0;
  let probeMs = 5;
  w.deps.hrNow = () => hr;
  const list = w.deps.listWindows;
  w.deps.listWindows = () => { hr += probeMs; return list(); };
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  assert.strictEqual(life.stats().pollMs, 250);
  await w.advance(30000);
  assert.ok(life.stats().pollMsP95 >= 5, "p95 " + life.stats().pollMsP95);
  assert.strictEqual(life.stats().pollMs, 500);
  probeMs = 0.2;
  await w.advance(90000);
  assert.ok(life.stats().pollMsP95 < 1.5);
  assert.strictEqual(life.stats().pollMs, 250);
  life.dispose();
});

// --- Displays and sleep: a trip planned on the old screens is void ---

async function dashTrip(extra = {}) {
  let i = 0;
  const logs = [];
  const w = fakeWorld({ random: () => (i < DASH_DRAWS.length ? DASH_DRAWS[i++] : 0.99), log: (m) => logs.push(m), ...extra });
  w.logs = logs;
  w.trips = () => logs.filter((m) => m.includes("trip of")).length;
  w.life = createPetLife(w.deps);
  w.life.setEnabled(true);
  await w.advance(8000);
  assert.ok(await advanceUntil(w.advance, () => w.world.shown.length > 0, 3000), "the trip started");
  await w.advance(2500);
  assert.ok(w.world.bounds.x > 800, "running away from home: " + w.world.bounds.x);
  return w;
}

test("a display change mid-trip ends the trip, and the pet is home with no new trip for a while", async () => {
  const w = await dashTrip();
  const xAtChange = w.world.bounds.x;
  w.life.onDisplaysChanged();
  await w.advance(600);
  assert.ok(w.world.bounds.x < xAtChange, "heading home, not on to the far edge");
  await w.advance(7000);
  assert.deepStrictEqual({ x: w.world.bounds.x, y: w.world.bounds.y }, w.world.home);
  assert.strictEqual(w.trips(), 1, "no second trip yet");
  w.life.dispose();
});

test("a monitor removed under the pet moves its home onto the screen that is left and walks it there without the watchdog", async () => {
  let areas = WA;
  const w = fakeWorld({ getWorkAreas: () => areas, clampHome: (h) => ({ x: Math.min(h.x, 1700), y: h.y }) });
  w.world.level = "busy";
  w.world.bounds = { x: 2500, y: 840, width: 200, height: 200 };
  w.world.home = { x: 2500, y: 840 };
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(2000);
  areas = [WA[0]];
  life.onDisplaysChanged();
  await w.advance(4000);
  assert.deepStrictEqual(w.world.home, { x: 1700, y: 840 });
  assert.deepStrictEqual({ x: w.world.bounds.x, y: w.world.bounds.y }, w.world.home);
  assert.deepStrictEqual(life.stats().ladder, [0, 0, 0, 0], "a removed monitor is not a stuck pet");
  life.dispose();
});

test("sleep and wake end a trip and hold the next one back", async () => {
  const w = await dashTrip();
  w.life.onSuspend();
  w.life.onResume();
  await w.advance(7000);
  assert.deepStrictEqual({ x: w.world.bounds.x, y: w.world.bounds.y }, w.world.home);
  assert.strictEqual(w.trips(), 1, "no new trip right after waking");
  await w.advance(45000);
  assert.ok(w.trips() >= 2, "trips resume");
  w.life.dispose();
});

test("a rescue at home that busy interrupts is taken up again when busy ends", async () => {
  const w = windowHomeWorld();
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(3000); // home is classified as a window top
  w.world.windows = [];
  assert.ok(await advanceUntil(w.advance, () => w.world.bounds.y > 500, 3000, 20), "the rescue began");
  w.world.level = "busy"; // the owner starts typing while the pet is in the air
  w.world.idleMs = 300;
  await w.advance(6000);
  assert.ok(w.world.bounds.y < 840, "no rescue while busy");
  w.world.level = "present";
  w.world.idleMs = 3000;
  await w.advance(4000);
  assert.strictEqual(w.world.bounds.y, 840, "on the floor once busy ends, not floating where the window was");
  assert.deepStrictEqual(w.world.home, { x: w.world.bounds.x, y: 840 });
  life.dispose();
});

test("a jump between window tops near the top of the screen keeps the pet's visible part on the screen", async () => {
  // Pet on window A (feet y 180, window y -20); it climbs to window B (feet y 150): the arc must not leave the screen.
  const draws = [0, 0.99, 0.5, 0, 0.5, 0];
  let i = 0;
  const w = fakeWorld({ random: () => (i < draws.length ? draws[i++] : 0.99) });
  w.world.windows = [{ id: 1, x: 100, y: 180, width: 500, height: 400 }, { id: 2, x: 800, y: 150, width: 500, height: 400 }];
  w.world.bounds = { x: 300, y: -20, width: 200, height: 200 };
  w.world.home = { x: 300, y: -20 };
  const ys = [];
  const move = w.deps.moveWindow;
  w.deps.moveWindow = (x, y, size) => { ys.push(y); move(x, y, size); };
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(8000);
  assert.ok(await advanceUntil(w.advance, () => ys.length > 20, 4000), "the jump ran");
  await w.advance(15000);
  // The window's transparent top margin is 50 px: the visible pet is on screen while the window y is at least -50.
  assert.ok(Math.min(...ys) >= -50, "highest the window went: " + Math.min(...ys));
  assert.ok(ys.some((y) => y === -50), "it did jump up to window B (window y -50)");
  life.dispose();
});

// --- Review fixes (whole-branch review of tier A) ---

test("a window dragged out from under a sitting pet starts the rescue within 700 ms of leaving, not after the grace period", async () => {
  const logs = [];
  const w = climbWorld({ log: (m) => logs.push(m) });
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await climbed(w);
  const feetX = w.world.bounds.x + 100;
  let leftAt = null;
  let movedAt = null;
  for (let t = 0; t < 4000 && movedAt === null; t += 50) {
    w.world.windows[0].x = 400 + (t / 50) * 20; // dragged away at 400 px/s: seen moving while still under the feet, gone 600 ms later
    if (leftAt === null && w.world.windows[0].x > feetX) leftAt = t;
    await w.advance(50);
    if (w.world.bounds.y !== 500) movedAt = t;
  }
  assert.ok(leftAt !== null && movedAt !== null, "the window left and the pet moved");
  assert.ok(movedAt - leftAt <= 700, `on air for ${movedAt - leftAt} ms`);
  assert.ok(logs.some((m) => m.includes("rescue (lost)")), "a lost surface, not an unstable one: " + JSON.stringify(logs.slice(-3)));
  life.dispose();
});

test("a jump whose landing the cursor has moved onto before take-off is refused, not launched and aborted mid-air", async () => {
  const draws = [0, 0.99, 0, 0.4, 0, 0.99, 0.5, 0, 0.5, 0];
  let i = 0;
  let cursor = { x: -5000, y: -5000 };
  const w = fakeWorld({ random: () => (i < draws.length ? draws[i++] : 0.99), getCursor: () => cursor });
  w.world.windows = [{ id: 77, x: 400, y: 700, width: 500, height: 300 }];
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(8000);
  assert.ok(await advanceUntil(w.advance, () => w.world.shown.length > 0, 3000), "the trip started");
  await w.advance(1000);
  cursor = { x: 650, y: 640 }; // on the planned landing, far from the pet
  const shownBefore = w.world.shown.length;
  await w.advance(15000);
  assert.strictEqual(life.stats().refusals, 1, "refused");
  assert.ok(!w.world.shown.slice(shownBefore).includes("jump.svg"), "never took off");
  assert.deepStrictEqual({ x: w.world.bounds.x, y: w.world.bounds.y }, w.world.home);
  life.dispose();
});

test("a larger window raised over a window home leaves the pet and its home where they were", async () => {
  const w = windowHomeWorld();
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(3000);
  w.world.windows = [{ id: 6, x: 0, y: 300, width: 1900, height: 700 }, ...w.world.windows]; // covers the perch, which has not moved
  await w.advance(4000); // inside the quiet spell before a first trip
  assert.deepStrictEqual({ x: w.world.bounds.x, y: w.world.bounds.y }, { x: 500, y: 500 }, "the pet stays");
  assert.deepStrictEqual(w.world.home, { x: 500, y: 500 }, "home is not rewritten");
  assert.strictEqual(life.stats().rescues, 0);
  // and when the perch's window really goes while another covers it, the pet is still rescued
  w.world.windows = [w.world.windows[0]]; // the covering window stays, the perch's own is gone
  await w.advance(1800);
  assert.notStrictEqual(w.world.bounds.y, 500, "rescued once its own window is gone");
  assert.strictEqual(life.stats().rescues, 1);
  life.dispose();
});

test("a home that is off every screen is moved onto one, once, and the watchdog does not keep placing the pet", async () => {
  const logs = [];
  const w = fakeWorld({ log: (m) => logs.push(m), clampHome: (h) => ({ x: Math.min(h.x, 1700), y: h.y }) });
  w.world.bounds = { x: 20000, y: 500, width: 200, height: 200 };
  w.world.home = { x: 20000, y: 500 };
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(20000);
  const ladder = life.stats().ladder;
  assert.ok(ladder[0] + ladder[1] + ladder[2] + ladder[3] <= 2, "few rungs: " + JSON.stringify(ladder));
  assert.ok(w.world.bounds.x < 1920, "back on a screen: " + w.world.bounds.x);
  assert.deepStrictEqual(w.world.home, { x: 1700, y: 500 }, "home repaired");
  life.dispose();
});

test("a pet whose window will not move is placed at home at most once every ten seconds", async () => {
  const logs = [];
  const w = fakeWorld({ log: (m) => logs.push(m), moveWindow: () => {} });
  w.world.bounds = { x: NaN, y: 500, width: 200, height: 200 };
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(10000);
  assert.ok(life.stats().ladder[3] <= 1, "rung 4: " + life.stats().ladder[3]);
  assert.ok(logs.filter((m) => m.includes("watchdog rung 4")).length <= 1);
  life.dispose();
});

test("the walk home a watchdog rung starts keeps its walking art", async () => {
  const w = fakeWorld({ watchdog: { tripCapMs: 3000 } });
  let i = 0;
  w.deps.random = () => (i < DASH_DRAWS.length ? DASH_DRAWS[i++] : 0.99);
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(8000);
  assert.ok(await advanceUntil(w.advance, () => w.world.shown.length > 0, 3000), "the trip started");
  assert.ok(await advanceUntil(w.advance, () => life.stats().ladder[0] === 1, 6000), "rung 1 fired");
  await w.advance(200);
  assert.strictEqual(w.world.state, "roam", "walking art on while the pet walks home");
  assert.ok(/walk|run|jump|fall/.test(w.world.shown[w.world.shown.length - 1]), "last art: " + w.world.shown[w.world.shown.length - 1]);
  life.dispose();
});

test("a display change, sleep or wake leaves another module's art alone while pet life is off", async () => {
  const w = fakeWorld({ clampHome: (h) => h });
  const life = createPetLife(w.deps); // never enabled
  w.world.state = "roam";
  life.onDisplaysChanged();
  life.onSuspend();
  life.onResume();
  assert.strictEqual(w.world.state, "roam");
  life.dispose();
});

// --- Tier B, Task 2: wind-up, landing squash, stop lean, fade on placement ---

function fxWorld(world = {}) {
  const fx = [];
  const w = world.make ? world.make(fx) : fakeWorld({ playFx: (p) => fx.push({ ...p, at: w.deps.now(), x: w.world.bounds.x, y: w.world.bounds.y }), ...(world.overrides || {}) });
  w.fx = fx;
  return w;
}

function climbFxWorld(overrides = {}) {
  const draws = [0, 0.99, 0.5, 0, 0.5, 0];
  let i = 0;
  const fx = [];
  const w = fakeWorld({ random: () => (i < draws.length ? draws[i++] : 0.99), playFx: (p) => fx.push({ ...p, at: w.deps.now(), x: w.world.bounds.x, y: w.world.bounds.y }), ...overrides });
  w.world.windows = [{ id: 77, x: 400, y: 700, width: 500, height: 300 }];
  w.fx = fx;
  return w;
}

test("a jump starts with a 120-250 ms squash during which the pet has not left the ground, and lands with a squash", async () => {
  const w = climbFxWorld();
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(8000);
  assert.ok(await advanceUntil(w.advance, () => w.fx.some((e) => e.kind === "windup"), 5000), "a wind-up was sent");
  const wind = w.fx.find((e) => e.kind === "windup");
  assert.ok(wind.ms >= 120 && wind.ms <= 250, "wind-up ms " + wind.ms);
  assert.strictEqual(wind.y, 840, "on the floor when the squash starts");
  await w.advance(wind.ms - 30);
  assert.strictEqual(w.world.bounds.y, 840, "still on the floor while the squash plays");
  await w.advance(200);
  assert.ok(w.world.bounds.y < 840, "airborne after it");
  assert.ok(await advanceUntil(w.advance, () => w.world.bounds.y === 500, 3000), "landed on the window top");
  await w.advance(100);
  const land = w.fx.find((e) => e.kind === "land");
  assert.ok(land && land.at > wind.at, "a landing squash followed");
  life.dispose();
});

test("a run that stops leans the pet the way it was heading", async () => {
  const w = fxWorld({ make: (fx) => { let i = 0; const x = fakeWorld({ random: () => (i < DASH_DRAWS.length ? DASH_DRAWS[i++] : 0.99), playFx: (p) => fx.push({ ...p, x: x.world.bounds.x }) }); return x; } });
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(8000);
  assert.ok(await advanceUntil(w.advance, () => w.world.shown.length > 0, 3000), "the trip started");
  const startX = w.world.bounds.x;
  assert.ok(await advanceUntil(w.advance, () => w.fx.some((e) => e.kind === "lean"), 12000), "a lean was sent when the run stopped");
  const lean = w.fx.find((e) => e.kind === "lean");
  assert.ok(Math.abs(lean.deg) > 0 && Math.abs(lean.deg) <= 14, "lean " + lean.deg);
  assert.strictEqual(Math.sign(lean.deg), Math.sign(lean.x - startX), "leans the way it ran");
  life.dispose();
});

test("under reduced motion no effect is sent, not even for a rescue fall", async () => {
  const fx = [];
  const w = windowHomeWorld({ reducedMotion: () => true, playFx: (p) => fx.push(p) });
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(3000);
  w.world.windows = [];
  await w.advance(2500);
  assert.strictEqual(w.world.bounds.y, 840, "the rescue still happened");
  assert.deepStrictEqual(fx, []);
  life.dispose();
});

test("a rescue lands with a squash when motion is allowed", async () => {
  const fx = [];
  const w = windowHomeWorld({ playFx: (p) => fx.push(p) });
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(3000);
  w.world.windows = [];
  await w.advance(2500);
  assert.strictEqual(w.world.bounds.y, 840);
  assert.ok(fx.some((e) => e.kind === "land"), JSON.stringify(fx));
  life.dispose();
});

test("busy cancelling a trip in the middle of a wind-up resets the effect", async () => {
  const w = climbFxWorld();
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(8000);
  assert.ok(await advanceUntil(w.advance, () => w.fx.some((e) => e.kind === "windup"), 5000), "winding up");
  w.world.level = "busy";
  w.world.idleMs = 300;
  await w.advance(1500);
  assert.strictEqual(w.fx[w.fx.length - 1].kind, "reset", "nothing left held: " + JSON.stringify(w.fx.map((e) => e.kind)));
  life.dispose();
});

test("the watchdog's last rung fades the pet out, places it home and fades it in", async () => {
  const fx = [];
  const w = fakeWorld({ playFx: (p) => fx.push({ ...p, y: w.world.bounds.y, x: w.world.bounds.x }) });
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(2000);
  w.world.bounds.x = NaN;
  await w.advance(1500);
  assert.deepStrictEqual(life.stats().ladder, [0, 0, 0, 1]);
  const kinds = fx.map((e) => e.kind + (e.to !== undefined ? ":" + e.to : ""));
  assert.deepStrictEqual(kinds.slice(0, 2), ["fade:0", "fade:1"], JSON.stringify(kinds));
  assert.ok(Number.isFinite(fx[1].x) && fx[1].x === w.world.home.x, "placed home between the two fades");
  life.dispose();
});

test("a world without playFx behaves as before (no throw, no wait)", async () => {
  const w = climbWorld();
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await climbed(w);
  life.dispose();
});

// --- Tier B, Task 3: gaits ---

const FLOOR0 = { left: 0, right: 1920, y: 1040, kind: "floor", displayIndex: 0 };
function gaitPlan(draws, opts = {}) {
  let i = 0;
  return planTrip({ feet: { x: 960, y: 1040 }, ledges: [FLOOR0], halfWidth: 50, height: 150, random: () => (i < draws.length ? draws[i++] : 0.5), ...opts });
}

test("a stroll's gait follows the liveliness and the purpose, a dash is a run", () => {
  assert.strictEqual(gaitPlan([0, 0, 0.9], { liveliness: "calm" }).find((l) => l.type === "walk").gait, "walk");
  assert.strictEqual(gaitPlan([0, 0, 0.9], { liveliness: "playful" }).find((l) => l.type === "walk").gait, "walk");
  assert.strictEqual(gaitPlan([0, 0, 0.9], { liveliness: "hyper" }).find((l) => l.type === "walk").gait, "scamper");
  assert.strictEqual(gaitPlan([0, 0, 0.9], { liveliness: "hyper", purpose: "window" }).find((l) => l.type === "walk").gait, "trot");
  assert.strictEqual(gaitPlan([0, 0, 0.9], { liveliness: "calm", purpose: "window" }).find((l) => l.type === "walk").gait, "trot");
  const dash = gaitPlan([0, 0.6, 0.5], { liveliness: "playful" }).find((l) => l.type === "run");
  assert.ok(dash, "a dash was planned");
  assert.strictEqual(dash.gait, "run");
});

test("the gaits run at 90, 150, 210 and 260 px/s", () => {
  const { GAIT_PX_PER_S } = require("../src/nyx-pet-life");
  assert.deepStrictEqual(GAIT_PX_PER_S, { walk: 90, trot: 150, scamper: 210, run: 260 });
});

function strollSpeed(liveliness, advanceMs) {
  const marks = [];
  const w = fakeWorld({
    random: (() => { let i = 0; const d = [0, 0.99, 0, 0.5]; return () => (i < d.length ? d[i++] : 0.5); })(), // leg count, visit roll, pick (stroll), x
    liveliness: () => liveliness,
    resolveFile: (kind) => (kind === "look" ? null : kind + ".svg"),
  });
  const wrap = w.deps.resolveFile;
  w.deps.resolveFile = (kind, o) => { marks.push({ kind, at: w.deps.now(), x: w.world.bounds.x }); return wrap(kind, o); };
  return { w, marks, advanceMs };
}

for (const [liveliness, kind, speed, ms] of [["hyper", "run", 210, 20000], ["calm", "walk", 90, 200000]]) {
  test(`a ${liveliness} stroll shows the ${kind} art and takes distance / ${speed} px/s`, async () => {
    const { w, marks } = strollSpeed(liveliness, ms);
    const life = createPetLife(w.deps);
    life.setEnabled(true);
    assert.ok(await advanceUntil(w.advance, () => marks.some((m) => m.kind === "perch"), ms, 100), "the first leg finished");
    const art = marks.find((m) => m.kind === "walk" || m.kind === "run");
    const done = marks.find((m) => m.kind === "perch");
    assert.strictEqual(art.kind, kind);
    const dist = Math.abs(w.world.bounds.x - art.x);
    const seconds = (done.at - art.at) / 1000;
    assert.ok(dist > 300, "a real stroll: " + dist);
    assert.ok(Math.abs(dist / seconds - speed) <= speed * 0.06, `speed ${(dist / seconds).toFixed(1)} px/s`);
    life.dispose();
  });
}

// --- Tier B, Task 4: trips with a purpose ---

const WIN_LOW = { left: 300, right: 800, y: 760, kind: "window", displayIndex: 0, windowId: 1, stable: true };
const WIN_TOP = { left: 1100, right: 1700, y: 700, kind: "window", displayIndex: 0, windowId: 2, stable: true };

function purposePlans(purpose, n = 200, extra = {}) {
  const plans = [];
  for (let s = 1; s <= n; s++) {
    plans.push(planTrip({ feet: { x: 960, y: 1040 }, ledges: [FLOOR0, WIN_TOP, WIN_LOW], halfWidth: 50, height: 150, random: mulberry32(s), liveliness: "playful", purpose, ...extra }));
  }
  return plans;
}

test("explore plans are the same with or without a purpose argument", () => {
  const a = purposePlans("explore", 60);
  const b = purposePlans(undefined, 60);
  assert.deepStrictEqual(a, b);
});

test("a watching trip starts by climbing to a window top whenever one is reachable, an exploring trip often does not", () => {
  const watch = purposePlans("watch");
  assert.ok(watch.every((p) => p[0].type === "jump"), "every watch plan opens with a climb");
  const explore = purposePlans("explore");
  assert.ok(explore.filter((p) => p[0].type === "jump").length <= 130, "explore climbs first only sometimes");
});

test("a resting trip goes to a corner and sits there for a long while", () => {
  const rest = purposePlans("rest");
  for (const p of rest) {
    const sit = p.find((l) => l.type === "sit");
    assert.ok(sit && sit.look, "a corner sit, looking out");
    assert.ok(sit.ms >= 6000, "a long rest: " + sit.ms);
  }
});

test("a trip to the last-used window climbs the topmost window's ledge when it is reachable, and plans normally when it is not", () => {
  for (const p of purposePlans("window")) {
    assert.strictEqual(p[0].type, "jump");
    assert.strictEqual(p[0].ledge, WIN_TOP);
  }
  const far = { ...WIN_TOP, y: 100 }; // 940 px above the floor: out of reach
  for (const p of purposePlans("window", 40, { ledges: [FLOOR0, far, WIN_LOW] })) {
    assert.strictEqual(p[p.length - 1].type, "home", "a normal plan ends at home");
    assert.ok(!p.some((l) => l.ledge === far), "never at the unreachable window");
  }
});

for (const [liveliness, expected] of [["calm", ["rest", "watch", "rest", "watch"]], ["playful", ["explore", "watch", "rest", "window", "explore"]], ["hyper", ["explore", "window", "explore", "watch", "explore"]]]) {
  test(`${liveliness} trips rotate through their purposes and say so in the log`, async () => {
    const logs = [];
    const w = fakeWorld({ liveliness: () => liveliness, log: (m) => logs.push(m) });
    w.world.windows = [{ id: 1, x: 300, y: 760, width: 500, height: 280 }, { id: 2, x: 1100, y: 700, width: 600, height: 320 }];
    const life = createPetLife(w.deps);
    life.setEnabled(true);
    await w.advance(5400000); // 90 minutes of an owner who is not typing
    const seen = logs.map((m) => (m.match(/trip of \d+ legs \((\w+)\)/) || [])[1]).filter(Boolean);
    assert.ok(seen.length >= expected.length, "enough trips: " + seen.length);
    assert.deepStrictEqual(seen.slice(0, expected.length), expected);
    life.dispose();
  });
}

// --- Tier B, Task 5: walk to the seam between monitors ---

const SEAM_A = { x: 0, y: 0, width: 1920, height: 1040 };

test("seamBetween finds the shared vertical edge of touching work areas and nothing else", () => {
  assert.deepStrictEqual(seamBetween(SEAM_A, { x: 1920, y: 0, width: 1920, height: 840 }), { x: 1920, side: "right" });
  assert.deepStrictEqual(seamBetween({ x: 1920, y: 0, width: 1920, height: 840 }, SEAM_A), { x: 1920, side: "left" });
  assert.deepStrictEqual(seamBetween(SEAM_A, { x: 1921, y: 0, width: 1920, height: 1040 }), { x: 1920, side: "right" }, "within 2 px counts");
  assert.strictEqual(seamBetween(SEAM_A, { x: 1930, y: 0, width: 1920, height: 1040 }), null, "a gap");
  assert.strictEqual(seamBetween(SEAM_A, { x: 0, y: 1040, width: 1920, height: 1040 }), null, "stacked, not side by side");
  assert.strictEqual(seamBetween(SEAM_A, { x: 1920, y: 950, width: 1920, height: 1040 }), null, "overlapping by 90 px");
  assert.deepStrictEqual(seamBetween(SEAM_A, { x: 1920, y: 940, width: 1920, height: 1040 }), { x: 1920, side: "right" }, "overlapping by 100 px");
});

const SEAM_FLOOR_A = { left: 0, right: 1920, y: 1040, kind: "floor", displayIndex: 0 };
const SEAM_FLOOR_B = { left: 1920, right: 3840, y: 840, kind: "floor", displayIndex: 1 }; // 200 px higher
const SEAM_WA = [SEAM_A, { x: 1920, y: 0, width: 1920, height: 840 }];

function visitPlans(workAreas, floorB, n = 600) {
  const plans = [];
  for (let s = 1; s <= n; s++) {
    plans.push(planTrip({ feet: { x: 960, y: 1040 }, ledges: [SEAM_FLOOR_A, floorB], halfWidth: 50, height: 150, random: mulberry32(s), liveliness: "hyper", displayCount: 2, workAreas }));
  }
  return plans.filter((p) => p.some((l) => l.type === "jump" && l.ledge === floorB));
}

test("a visit to a touching monitor is a walk to the seam, a 600 ms look over and a hop, never a long jump", () => {
  const visits = visitPlans(SEAM_WA, SEAM_FLOOR_B);
  assert.ok(visits.length >= 10, "enough visits to judge: " + visits.length);
  for (const p of visits) {
    const j = p.findIndex((l) => l.type === "jump" && l.ledge === SEAM_FLOOR_B);
    assert.ok(!p[j].long, "a normal jump");
    assert.deepStrictEqual(p[j].to, { x: 1970, y: 840 }, "lands one half pet past the seam, on the neighbour's floor");
    assert.strictEqual(p[j - 1].type, "sit");
    assert.strictEqual(p[j - 1].ms, 600);
    assert.strictEqual(p[j - 1].look, "right");
    if (p[j - 2] && p[j - 2].type === "walk") assert.deepStrictEqual(p[j - 2].to, { x: 1870, y: 1040 }, "stops one half pet short of the seam");
    assert.ok(!p.some((l) => l.long), "no long jump anywhere in the plan");
  }
});

test("a visit to a monitor that does not touch keeps the long jump", () => {
  const apart = [SEAM_A, { x: 1990, y: 0, width: 1920, height: 840 }];
  const floorB = { ...SEAM_FLOOR_B, left: 1990, right: 3910 };
  const visits = visitPlans(apart, floorB);
  assert.ok(visits.length >= 10);
  for (const p of visits) {
    const jump = p.find((l) => l.type === "jump" && l.ledge === floorB);
    assert.strictEqual(jump.long, true);
    assert.ok(!p.some((l) => l.type === "sit" && l.ms === 600));
  }
});

test("a pet on a window top visits the other monitor with a long jump, since there is no floor to walk to the seam on", () => {
  const win = { left: 300, right: 800, y: 700, kind: "window", displayIndex: 0, windowId: 5, stable: true };
  let judged = 0;
  for (let s = 1; s <= 600; s++) {
    const p = planTrip({ feet: { x: 500, y: 700 }, ledges: [win, SEAM_FLOOR_A, SEAM_FLOOR_B], halfWidth: 50, height: 150, random: mulberry32(s), liveliness: "hyper", displayCount: 2, workAreas: SEAM_WA });
    const j = p.findIndex((l) => l.type === "jump" && l.ledge === SEAM_FLOOR_B);
    // A trip that first dropped to a floor may legitimately walk to the seam from there; only a visit made straight
    // from the window top is judged.
    if (j < 0 || p.slice(0, j).some((l) => l.ledge && l.ledge.kind === "floor")) continue;
    judged++;
    assert.strictEqual(p[j].long, true);
  }
  assert.ok(judged >= 5, "enough visits from a window top: " + judged);
});

test("the engine walks to the seam, looks over and hops onto the other monitor's higher floor", async () => {
  const seamWorld = (extra = {}) => {
    // leg count (1), visit roll (visit), pick: found by the search below.
    return fakeWorld({ getWorkAreas: () => SEAM_WA, liveliness: () => "hyper", ...extra });
  };
  // Find the pick draw that selects the visit for this world.
  let pickDraw = null;
  for (let r = 0; r < 1; r += 0.01) {
    const plan = planTrip({ feet: { x: 600, y: 1040 }, ledges: [SEAM_FLOOR_A, SEAM_FLOOR_B], halfWidth: 50, height: 150, random: seq([0, 0, r, 0.5, 0.5, 0.5]), liveliness: "hyper", displayCount: 2, workAreas: SEAM_WA });
    if (plan.some((l) => l.type === "jump" && l.ledge === SEAM_FLOOR_B)) { pickDraw = r; break; }
  }
  assert.notStrictEqual(pickDraw, null, "a draw that picks the visit exists");
  const draws = [0, 0, pickDraw, 0.5, 0.5, 0.5];
  let i = 0;
  const w = seamWorld({ random: () => (i < draws.length ? draws[i++] : 0.5) });
  const xs = [];
  const move = w.deps.moveWindow;
  w.deps.moveWindow = (x, y) => { xs.push({ x, y, shown: w.world.shown.length }); move(x, y); };
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  const hopped = await advanceUntil(w.advance, () => w.world.bounds.x >= 1970 - 100 && w.world.bounds.y === 640, 40000, 100);
  assert.ok(hopped, "stood on the other monitor's floor: " + JSON.stringify(w.world.bounds));
  const atSeam = xs.findIndex((p) => p.x + 100 >= 1870 - 1 && p.y === 840);
  assert.ok(atSeam >= 0, "reached the seam on its own floor first");
  const after = w.world.shown.slice(xs[atSeam].shown);
  assert.ok(after.includes("look-r.svg") && after.indexOf("look-r.svg") < after.indexOf("jump.svg"), "looked over the seam before the hop: " + after.join(","));
  const home = () => w.world.bounds.x === w.world.home.x && w.world.bounds.y === w.world.home.y && w.world.state === "idle";
  assert.ok(await advanceUntil(w.advance, home, 40000, 100), "and walked home again: " + JSON.stringify(w.world.bounds));
  life.dispose();
});

// --- Tier B, Task 6: missteps ---

test("the failed art is the annoyed reaction, else the error state, else none", () => {
  const annoyed = { reactions: { annoyed: { file: "annoyed.svg", duration: 900 } }, states: { error: ["err.svg"] } };
  assert.strictEqual(resolveMotionFile(annoyed, "failed"), "annoyed.svg");
  assert.strictEqual(motionDuration(annoyed, "failed"), 900);
  const many = { reactions: { annoyed: { files: ["a1.svg", "a2.svg"], duration: 700 } } };
  assert.strictEqual(resolveMotionFile(many, "failed"), "a1.svg");
  const onlyError = { states: { error: ["err.svg"] } };
  assert.strictEqual(resolveMotionFile(onlyError, "failed"), "err.svg");
  assert.strictEqual(motionDuration(onlyError, "failed"), null);
  assert.strictEqual(resolveMotionFile({ states: { idle: ["idle.svg"] } }, "failed"), null);
  assert.strictEqual(resolveMotionFile(null, "failed"), null);
});

test("the misstep limiter allows one every 10 minutes and two an hour", () => {
  let t = 0;
  const lim = createMisstepLimiter(() => t);
  assert.strictEqual(lim.allows(), true, "a fresh pet may");
  lim.record(); // 0
  t = 9 * 60000;
  assert.strictEqual(lim.allows(), false, "not within 10 minutes");
  t = 10 * 60000;
  assert.strictEqual(lim.allows(), true, "10 minutes later");
  lim.record(); // 10 min
  t = 25 * 60000;
  assert.strictEqual(lim.allows(), false, "a third inside the hour");
  t = 59 * 60000;
  assert.strictEqual(lim.allows(), false, "still inside the hour of the first");
  t = 60 * 60000 + 1;
  assert.strictEqual(lim.allows(), true, "the first aged out of the hour");
});

const EDGE_WINDOW = { left: 400, right: 900, y: 700, kind: "window", displayIndex: 0, windowId: 77, stable: true };
const EDGE_FLOORS = [{ left: 0, right: 1920, y: 1040, kind: "floor", displayIndex: 0 }, { left: 1920, right: 3840, y: 1040, kind: "floor", displayIndex: 1 }];

// The pet rests on a window top (feet 600,700); its first leg is a dash to the right end (edge x 900). The engine's
// random is the planner's draws followed by the misstep roll.
function edgeDraws(roll, liveliness = "hyper") {
  const script = [0, 0.99, 0.5, 0.99, 0.5];
  const used = [];
  const counting = () => { const v = script[used.length] ?? 0.5; used.push(v); return v; };
  const legs = planTrip({ feet: { x: 600, y: 700 }, ledges: [EDGE_WINDOW, ...EDGE_FLOORS], halfWidth: 50, height: 150, random: counting, liveliness, displayCount: 2, workAreas: WA, purpose: liveliness === "calm" ? "rest" : "explore" });
  return { draws: [...used, roll], legs };
}

function edgeWorld({ roll = 0, liveliness = "hyper", ...extra } = {}) {
  const { draws, legs } = edgeDraws(roll, liveliness);
  let i = 0;
  const fx = [];
  const w = fakeWorld({
    random: () => (i < draws.length ? draws[i++] : 0.99),
    liveliness: () => liveliness,
    playFx: (p) => fx.push({ ...p, at: w.deps.now(), x: w.world.bounds.x, y: w.world.bounds.y }),
    resolveFile: (kind, o) => (kind === "failed" ? "failed.svg" : resolveMotionFile(CODEX_THEME, kind, o)),
    motionDuration: (kind) => (kind === "failed" ? 900 : motionDuration(CODEX_THEME, kind)),
    ...extra,
  });
  w.world.windows = [{ id: 77, x: 400, y: 700, width: 500, height: 300 }];
  w.world.bounds = { x: 500, y: 500, width: 200, height: 200 };
  w.world.home = { x: 500, y: 500 };
  w.fx = fx;
  w.firstLeg = legs[0];
  return w;
}

test("planTrip marks a window-top leg that ends within 80 px of an end as an edge leg, and a floor leg never", () => {
  const { legs } = edgeDraws(0);
  assert.strictEqual(legs[0].type, "run");
  assert.strictEqual(legs[0].edge, "right");
  assert.strictEqual(legs[0].edgeX, 900);
  const floorLegs = planTrip({ feet: { x: 960, y: 1040 }, ledges: [EDGE_FLOORS[0]], halfWidth: 50, height: 150, random: mulberry32(3), liveliness: "hyper" });
  assert.ok(floorLegs.every((l) => !l.edge), "no edge on a floor");
});

test("a misstep on a window edge leans, topples, falls to the floor, lands, shakes it off within 1.4 s and the pet walks home", async () => {
  const w = edgeWorld();
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  assert.ok(await advanceUntil(w.advance, () => w.fx.some((e) => e.kind === "reset"), 20000, 50), "a misstep happened: " + JSON.stringify(w.fx));
  const kinds = w.fx.map((e) => e.kind);
  assert.deepStrictEqual(kinds, ["lean", "topple", "land", "spark", "reset"]);
  const [lean, topple, land, , reset] = w.fx;
  assert.strictEqual(Math.abs(lean.deg), 14);
  assert.strictEqual(Math.sign(lean.deg), 1, "toward the right edge");
  assert.strictEqual(Math.abs(topple.deg), 40);
  assert.strictEqual(Math.sign(topple.deg), 1);
  assert.strictEqual(lean.ms, 250);
  assert.strictEqual(topple.ms, 200);
  assert.ok(topple.at - lean.at >= 250 && topple.at - lean.at < 400, "the topple follows the lean by its 250 ms");
  assert.strictEqual(land.y, 840, "landed on the floor");
  assert.ok(reset.at - land.at <= 1400, "back on its feet within 1.4 s: " + (reset.at - land.at));
  assert.ok(reset.at - land.at >= 800, "the failed art played: " + (reset.at - land.at));
  assert.ok(w.world.shown.includes("failed.svg"), "the failed art showed");
  assert.ok(await advanceUntil(w.advance, () => w.world.bounds.x === w.world.home.x && w.world.bounds.y === w.world.home.y && w.world.state === "idle", 30000, 100), "back home");
  assert.strictEqual(life.stats().rescues, 0);
  assert.deepStrictEqual(life.stats().ladder, [0, 0, 0, 0]);
  life.dispose();
});

test("a theme with no failed art still completes the misstep with its resting art", async () => {
  const w = edgeWorld({ resolveFile: (kind, o) => (kind === "failed" ? null : resolveMotionFile(CODEX_THEME, kind, o)) });
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  assert.ok(await advanceUntil(w.advance, () => w.fx.some((e) => e.kind === "reset"), 20000, 50));
  assert.deepStrictEqual(w.fx.map((e) => e.kind), ["lean", "topple", "land", "spark", "reset"]);
  assert.ok(!w.world.shown.includes("failed.svg"));
  assert.ok(w.world.shown.includes("idle.svg"), "the resting art showed instead");
  life.dispose();
});

test("no roll below 3 percent means no misstep: the dash simply stops with its lean", async () => {
  const w = edgeWorld({ roll: 0.5 });
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(20000);
  assert.ok(w.fx.every((e) => e.kind !== "topple"), JSON.stringify(w.fx));
  assert.ok(w.fx.some((e) => e.kind === "lean" && Math.abs(e.deg) === 8), "the run's stop lean");
  life.dispose();
});

test("a calm pet never missteps", async () => {
  const w = edgeWorld({ liveliness: "calm" });
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(400000);
  assert.ok(w.fx.every((e) => e.kind !== "topple" && !(e.kind === "lean" && Math.abs(e.deg) === 14)), JSON.stringify(w.fx));
  life.dispose();
});

test("a misstep is refused when busy, under reduced motion, without an effects channel, and by the limiter", () => {
  const w = edgeWorld();
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  assert.strictEqual(life._mayMisstep(), true);
  w.world.level = "busy";
  assert.strictEqual(life._mayMisstep(), false, "busy");
  w.world.level = "present";
  assert.strictEqual(life._mayMisstep(), true);
  life.dispose();
  const reduced = edgeWorld({ reducedMotion: () => true });
  const l2 = createPetLife(reduced.deps);
  l2.setEnabled(true);
  assert.strictEqual(l2._mayMisstep(), false, "reduced motion");
  l2.dispose();
  const bare = fakeWorld();
  const l3 = createPetLife(bare.deps);
  l3.setEnabled(true);
  assert.strictEqual(l3._mayMisstep(), false, "no effects channel");
  l3.dispose();
});

test("a pet that becomes busy mid-topple is reset upright and goes home", async () => {
  const w = edgeWorld();
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  assert.ok(await advanceUntil(w.advance, () => w.fx.some((e) => e.kind === "topple"), 20000, 25), "toppling");
  w.world.level = "busy";
  await w.advance(1500);
  assert.strictEqual(w.fx[w.fx.length - 1].kind, "reset", JSON.stringify(w.fx.map((e) => e.kind)));
  assert.ok(await advanceUntil(w.advance, () => w.world.bounds.x === w.world.home.x && w.world.bounds.y === w.world.home.y, 20000, 100), "home again");
  life.dispose();
});

test("a misstep with nothing below the edge only leans and settles, then the trip goes on", async () => {
  const areas = { list: WA };
  const w = edgeWorld({ getWorkAreas: () => areas.list });
  const playFx = w.deps.playFx;
  // The floors vanish while the pet leans (as if its monitor were unplugged), and are back 255 ms later, after it
  // has looked down: there is nothing to fall to, and the engine must not invent a fall.
  w.deps.playFx = (p) => {
    playFx(p);
    if (p.kind === "lean" && Math.abs(p.deg) === 14) {
      areas.list = [];
      w.deps.setTimeout(() => { areas.list = WA; }, 255);
    }
  };
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(30000);
  const kinds = w.fx.map((e) => e.kind);
  assert.ok(kinds.includes("lean"), "leaned: " + kinds.join(","));
  assert.ok(!kinds.includes("topple") && !kinds.includes("land"), "no fall into nothing: " + kinds.join(","));
  assert.strictEqual(w.fx.filter((e) => e.kind === "lean" && Math.abs(e.deg) === 14).length, 1, "one misstep lean");
  assert.strictEqual(life.stats().rescues, 0);
  life.dispose();
});

// --- Tier B, Task 7: ride a dragged window ---

// The pet is at home on a window top (feet 600,700; window id 5 at x 400..900, 500 px wide), with riding switched on.
function rideWorld(extra = {}) {
  const w = windowHomeWorld({ rideWindows: () => true, ...extra });
  w.win = w.world.windows[0];
  return w;
}

// Drags the window right by dx over ms, one 33 ms step at a time, like a pointer would.
async function dragWindow(w, dx, ms, { until = ms, onStep } = {}) {
  const x0 = w.win.x;
  for (let t = 33; t < until + 33; t += 33) {
    w.win.x = Math.round(x0 + (dx * Math.min(t, ms)) / ms);
    await w.advance(33);
    if (onStep) onStep(t);
  }
}

test("with riding on, a window dragged under a resting pet carries it, and the new spot becomes home", async () => {
  const w = rideWorld();
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(3000);
  const polls0 = life.stats().polls;
  const lags = [];
  await dragWindow(w, 400, 1000, { onStep: (t) => { if (t > 800) lags.push(Math.abs(w.world.bounds.x - (w.win.x + 100))); assert.strictEqual(w.world.bounds.y, 500, "feet stay on the top at " + t + " ms"); } });
  const ridePolls = life.stats().polls - polls0;
  await w.advance(2000);
  assert.deepStrictEqual({ x: w.world.bounds.x, y: w.world.bounds.y }, { x: 900, y: 500 }, "on the window where it was dropped");
  assert.deepStrictEqual(w.world.home, { x: 900, y: 500 }, "and that is home");
  assert.ok(Math.max(...lags) <= 80, "kept up with the window: " + Math.max(...lags));
  assert.strictEqual(life.stats().rescues, 0, "a ride is not a rescue");
  assert.strictEqual(life.stats().rides, 1);
  assert.ok(!w.world.shown.includes("jump.svg"), "no hop or fall art: " + w.world.shown.join(","));
  assert.ok(ridePolls <= 12, "the window list was not read every 33 ms during the ride: " + ridePolls);
  assert.deepStrictEqual(life.stats().ladder, [0, 0, 0, 0]);
  life.dispose();
});

test("a long ride is not cut short by the watchdog's walk-home limits", async () => {
  const w = rideWorld();
  const life = createPetLife({ ...w.deps, watchdog: { tripCapMs: 180000, homingCapMs: 4000, stallMs: 2000 } });
  life.setEnabled(true);
  await w.advance(3000);
  await dragWindow(w, 900, 9000); // nine seconds of dragging, far over the 2 s stall and 4 s cap
  await w.advance(200);
  assert.strictEqual(w.world.bounds.y, 500, "still on the window top");
  assert.ok(Math.abs(w.world.bounds.x - (w.win.x + 100)) <= 8, "still carried: " + (w.world.bounds.x - (w.win.x + 100)));
  assert.deepStrictEqual(life.stats().ladder, [0, 0, 0, 0], "the watchdog stayed out of it");
  await w.advance(600); // the window has been still for 400 ms: the ride is over and the home is where it ended
  assert.deepStrictEqual(life.stats().ladder, [0, 0, 0, 0], "and out of the end of it");
  assert.deepStrictEqual(w.world.home, { x: w.world.bounds.x, y: w.world.bounds.y }, "home is where the pet stands on the window");
  assert.ok(Math.abs(w.world.home.x - (w.win.x + 100)) <= 8, "which is on the window where it ended");
  assert.strictEqual(life.stats().rescues, 0);
  life.dispose();
});

test("a window resized mid-drag steps the pet off into the normal rescue", async () => {
  const w = rideWorld();
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(3000);
  await dragWindow(w, 400, 1000, { until: 700 });
  w.win.width = 60; // too narrow to stand on: the window is still there, but no longer a perch
  await w.advance(2200);
  assert.strictEqual(w.world.bounds.y, 840, "rescued onto the floor: " + JSON.stringify(w.world.bounds));
  assert.strictEqual(life.stats().rescues, 1);
  assert.ok([w.world.bounds.x, w.world.bounds.y].every(Number.isFinite));
  assert.deepStrictEqual({ x: w.world.bounds.x, y: w.world.bounds.y }, w.world.home, "home is where it landed");
  life.dispose();
});

test("a window closed mid-ride steps the pet off into one rescue", async () => {
  const w = rideWorld();
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(3000);
  await dragWindow(w, 400, 1000, { until: 700 });
  w.world.windows = [];
  await w.advance(3500);
  assert.strictEqual(w.world.bounds.y, 840, "on the floor: " + JSON.stringify(w.world.bounds));
  assert.strictEqual(life.stats().rescues, 1);
  assert.ok([w.world.bounds.x, w.world.bounds.y].every(Number.isFinite));
  life.dispose();
});

for (const [label, extra] of [["off", { rideWindows: () => false }], ["missing from the deps", { rideWindows: undefined }]]) {
  test(`with riding ${label} a dragged window behaves as in tier A: the pet steps off and is rescued`, async () => {
    const w = rideWorld(extra);
    const life = createPetLife(w.deps);
    life.setEnabled(true);
    await w.advance(3000);
    await dragWindow(w, 400, 1000);
    await w.advance(3500);
    assert.strictEqual(w.world.bounds.y, 840, "on the floor, not carried: " + JSON.stringify(w.world.bounds));
    assert.strictEqual(life.stats().rescues, 1);
    assert.ok(!life.stats().rides, "no ride");
    life.dispose();
  });
}

test("a pet on a trip over a window with home on it is carried too, and home moves with the window", async () => {
  const draws = [0, 0.99, 0.0, 0.9];
  let i = 0;
  const w = rideWorld({ random: () => (i < draws.length ? draws[i++] : 0.99) });
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  assert.ok(await advanceUntil(w.advance, () => w.world.state === "roam" && w.world.bounds.x > 560, 15000, 33), "strolling on the window");
  await dragWindow(w, 400, 800);
  assert.strictEqual(w.world.bounds.y, 500, "still on the window top");
  assert.ok(await advanceUntil(w.advance, () => w.world.bounds.x === w.world.home.x && w.world.bounds.y === w.world.home.y && w.world.state === "idle", 15000, 100), "walked home: " + JSON.stringify(w.world.bounds));
  assert.deepStrictEqual(w.world.home, { x: 900, y: 500 }, "home rode along");
  assert.strictEqual(life.stats().rescues, 0);
  assert.strictEqual(life.stats().rides, 1);
  life.dispose();
});

test("a busy owner stops the ride: the pet is not carried further", async () => {
  const w = rideWorld();
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(3000);
  await dragWindow(w, 800, 2000, { until: 700 });
  w.world.level = "busy";
  const xBusy = w.world.bounds.x;
  await dragWindow(w, 0, 1000, { until: 1200 }); // the window keeps moving
  await w.advance(500);
  assert.ok(w.world.bounds.x - xBusy < 200, "not carried while busy: " + (w.world.bounds.x - xBusy));
  life.dispose();
});

test("a window dragged off the screen ends the ride before the pet leaves it, and the pet is rescued back on screen", async () => {
  const w = rideWorld();
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(3000);
  // The work areas span x 0..3840: drag the window far past the right edge in one second.
  await dragWindow(w, 4200, 1000);
  await w.advance(2500);
  const b = w.world.bounds;
  assert.ok([b.x, b.y].every(Number.isFinite));
  assert.ok(b.x + b.width / 2 >= 0 && b.x + b.width / 2 <= 3840, "the pet's centre is on a screen: " + JSON.stringify(b));
  assert.strictEqual(b.y, 840, "back on the floor");
  assert.strictEqual(life.stats().rides, 1);
  assert.strictEqual(life.stats().rescues, 1);
  assert.deepStrictEqual(life.stats().ladder, [0, 0, 0, 0]);
  life.dispose();
});

// --- Tier B, final review: effects released on every exit, rides that end off-settled, the ride's own reads ---

// Whether the renderer would still be holding a squash or topple after these effects.
function heldAfter(fx) {
  let held = false;
  for (const e of fx) {
    if (e.kind === "windup" || e.kind === "topple") held = true;
    else if (e.kind === "land" || e.kind === "reset") held = false;
  }
  return held;
}

test("a jump the cursor interrupts after its wind-up does not leave the squash held on the walk home", async () => {
  const cur = { x: -999, y: -999 };
  const w = climbFxWorld({ getCursor: () => cur });
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(8000);
  assert.ok(await advanceUntil(w.advance, () => w.fx.some((e) => e.kind === "windup"), 5000), "winding up");
  const wind = w.fx.find((e) => e.kind === "windup");
  await w.advance(wind.ms + 80);
  assert.ok(w.world.bounds.y < 840, "airborne");
  cur.x = w.world.bounds.x + 100;
  cur.y = w.world.bounds.y + 100;
  await w.advance(400);
  assert.ok(!heldAfter(w.fx), "the squash was let go: " + JSON.stringify(w.fx.map((e) => e.kind)));
  life.dispose();
});

test("a misstep the cursor interrupts in mid-air does not run the pet home toppled", async () => {
  const cur = { x: -999, y: -999 };
  const w = edgeWorld({ getCursor: () => cur });
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  assert.ok(await advanceUntil(w.advance, () => w.fx.some((e) => e.kind === "topple"), 20000, 25), "toppling");
  await w.advance(260);
  assert.ok(w.world.bounds.y > 500 && w.world.bounds.y < 840, "falling");
  cur.x = w.world.bounds.x + 100;
  cur.y = w.world.bounds.y + 100;
  await w.advance(400);
  assert.ok(!heldAfter(w.fx), "the topple was let go: " + JSON.stringify(w.fx.map((e) => e.kind)));
  life.dispose();
});

test("reduced motion switched on during a wind-up does not leave the squash held after the landing", async () => {
  let reduced = false;
  const w = climbFxWorld({ reducedMotion: () => reduced });
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(8000);
  assert.ok(await advanceUntil(w.advance, () => w.fx.some((e) => e.kind === "windup"), 5000), "winding up");
  reduced = true;
  assert.ok(await advanceUntil(w.advance, () => w.world.bounds.y === 500, 4000), "landed on the window top");
  await w.advance(300);
  assert.ok(!heldAfter(w.fx), "nothing held after the landing: " + JSON.stringify(w.fx.map((e) => e.kind)));
  life.dispose();
});

test("a ride that ends because the window was resized in place leaves the pet and its home on that window", async () => {
  const w = rideWorld();
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(3000);
  await dragWindow(w, 400, 1000, { until: 700 });
  w.win.width = 520; // a little wider, the top edge still under the pet
  const ys = new Set();
  for (let i = 0; i < 30; i++) { await w.advance(100); ys.add(w.world.bounds.y); } // before its next trip, which is allowed to jump off
  assert.deepStrictEqual([...ys], [500], "never left the window top: " + [...ys]);
  assert.strictEqual(life.stats().rescues, 0);
  const b = w.world.bounds;
  assert.ok(b.x + 100 >= w.win.x && b.x + 100 <= w.win.x + w.win.width, "on the window: " + b.x);
  assert.deepStrictEqual(w.world.home, { x: b.x, y: b.y }, "home is where the pet stands");
  life.dispose();
});

test("a ride stopped by busy leaves home where the pet was carried, so it does not fly back through the air", async () => {
  const w = rideWorld();
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(3000);
  await dragWindow(w, 800, 2000, { until: 700 });
  w.world.level = "busy";
  w.world.idleMs = 300;
  await dragWindow(w, 0, 1000, { until: 1200 });
  const carried = w.world.bounds.x;
  const xs = [];
  for (let i = 0; i < 30; i++) { await w.advance(100); xs.push(w.world.bounds.x); }
  assert.ok(carried > 500, "it was carried before busy: " + carried);
  assert.ok(Math.min(...xs) >= carried - 8, "it did not glide back toward the old home: " + carried + " -> " + Math.min(...xs));
  assert.strictEqual(w.world.bounds.y, 500);
  life.dispose();
});

for (const [label, end] of [["closed", (w) => { w.world.windows = []; }], ["resized too narrow to stand on", (w) => { w.win.width = 60; }]]) {
  test(`a nine-second ride that ends with the window ${label} is one rescue, and the watchdog's caps start again`, async () => {
    const w = rideWorld();
    const life = createPetLife({ ...w.deps, watchdog: { tripCapMs: 180000, homingCapMs: 4000, stallMs: 2000 } });
    life.setEnabled(true);
    await w.advance(3000);
    await dragWindow(w, 900, 9000);
    end(w);
    await w.advance(3500);
    assert.deepStrictEqual(life.stats().ladder, [0, 0, 0, 0], "the watchdog did not cut the rescue short");
    assert.strictEqual(life.stats().rescues, 1);
    assert.strictEqual(w.world.bounds.y, 840, "on the floor");
    life.dispose();
  });
}

test("a ride follows the window by its handle instead of listing every window each 33 ms", async () => {
  const w = rideWorld();
  let lists = 0;
  let rects = 0;
  const realList = w.deps.listWindows;
  w.deps.listWindows = (...a) => { lists++; return realList(...a); };
  w.deps.getWindowRect = (id) => { rects++; const x = w.world.windows.find((v) => v.id === id); return x ? { x: x.x, y: x.y, width: x.width, height: x.height } : null; };
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(3000);
  const lists0 = lists;
  await dragWindow(w, 400, 1000);
  await w.advance(1500);
  assert.deepStrictEqual({ x: w.world.bounds.x, y: w.world.bounds.y }, { x: 900, y: 500 }, "carried all the same");
  assert.deepStrictEqual(w.world.home, { x: 900, y: 500 });
  assert.ok(rects >= 25, "the window was read by handle about every 33 ms: " + rects);
  assert.ok(lists - lists0 <= 12, "listing every window stayed at the poll rate: " + (lists - lists0));
  assert.strictEqual(life.stats().rides, 1);
  assert.deepStrictEqual(life.stats().ladder, [0, 0, 0, 0]);
  life.dispose();
});

test("a window that vanishes from the handle read ends the ride as gone", async () => {
  const w = rideWorld();
  w.deps.getWindowRect = (id) => { const x = w.world.windows.find((v) => v.id === id); return x ? { x: x.x, y: x.y, width: x.width, height: x.height } : null; };
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  await w.advance(3000);
  await dragWindow(w, 400, 1000, { until: 700 });
  w.world.windows = [];
  await w.advance(3500);
  assert.strictEqual(w.world.bounds.y, 840);
  assert.strictEqual(life.stats().rescues, 1);
  assert.deepStrictEqual(life.stats().ladder, [0, 0, 0, 0]);
  life.dispose();
});

test("a meeting visit that interrupts a trip leaves the saved home alone", async () => {
  const w = fakeWorld();
  const homes = [];
  w.deps.setHome = (h) => { homes.push(h); w.world.home = h; };
  const life = createPetLife(w.deps);
  life.setEnabled(true);
  for (let i = 0; i < 600 && Math.abs(w.world.bounds.x - 500) < 60; i++) await w.advance(100);
  const at = { ...w.world.bounds };
  assert.ok(Math.abs(at.x - 500) >= 60, "a trip is under way");
  life.onDragStart(); // what the host does before the visit
  w.world.gate = false;
  Object.assign(w.world.bounds, { x: 1200, y: 300 });
  await w.advance(120000);
  Object.assign(w.world.bounds, at); // the visit returns the pet
  w.world.gate = true;
  await w.advance(5000);
  assert.deepStrictEqual(homes.filter((h) => h.x !== 500 || h.y !== 840), []);
  assert.deepStrictEqual(w.world.home, { x: 500, y: 840 });
  life.dispose();
});
