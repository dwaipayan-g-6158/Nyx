"use strict";

// A resting pet stands on a surface the owner can see, entirely inside one screen. Checked on a three-monitor
// layout with different heights (the floors are at 1032, 1237 and 1992; the seams at x 1920 and 4480).

const test = require("node:test");
const assert = require("node:assert");
const { createPetLife } = require("../src/nyx-pet-life");
const { computeLedges, ledgeAt } = require("../src/nyx-pet-world");
const { fakeWorld, mulberry32 } = require("./helpers/nyx-pet-life-world");

const AREAS = [
  { x: 0, y: 0, width: 1920, height: 1032 },
  { x: 1920, y: -156, width: 2560, height: 1393 },
  { x: 4480, y: 120, width: 1080, height: 1872 },
];
const PERCH = { id: 3, x: 2400, y: 600, width: 900, height: 400 };
// the fake pet: a 200 px window whose visible part is x+50..x+150, feet at y+200
const at = (feetX, feetY) => ({ x: feetX - 100, y: feetY - 200 });

function world(over = {}) {
  const flags = { anchored: false, pinned: false, hold: false };
  const w = fakeWorld({ getWorkAreas: () => AREAS, ...over });
  Object.assign(w.deps, {
    groundHome: () => true,
    clampHome: (h) => h,
    pinned: () => flags.pinned,
    isAnchored: () => flags.anchored,
    holdStill: () => flags.hold,
  });
  const put = (p) => { Object.assign(w.world.bounds, p); w.world.home = { ...p }; };
  return { w, flags, put };
}

function wrong(w) {
  const { x, y } = w.world.bounds;
  const feet = y + 200;
  // The whole window, not only the art: past a shared edge it takes the other screen's scale. 4480+1080 and 0 are outer.
  if (!AREAS.some((a) => x >= a.x - (a.x === 0 ? 100 : 0) && x + 200 <= a.x + a.width + (a.x === 4480 ? 100 : 0))) return "window across a screen edge at x " + x;
  const ledges = computeLedges({ workAreas: AREAS, windows: w.world.windows, petHeight: 150, minWidth: 100 });
  return ledgeAt(ledges, x + 100, feet) ? null : "floating at " + (x + 100) + "," + feet;
}

async function onPerch(over, perch = PERCH, feetX = 2700) {
  const t = world(over);
  t.w.world.windows = [{ ...perch }];
  t.put(at(feetX, perch.y));
  t.life = createPetLife(t.w.deps);
  t.life.setEnabled(true);
  t.life.onDragEnd(null);
  await t.w.advance(1500);
  return t;
}

const CHANGES = {
  closed: (w) => { w.world.windows = []; },
  moved: (w) => { w.world.windows[0].x = 3600; },
  "moved down": (w) => { w.world.windows[0].y = 900; },
  covered: (w) => { w.world.windows.unshift({ id: 9, x: 2000, y: 100, width: 2000, height: 1100 }); },
};
const WHILE = {
  idle: () => {},
  typing: (w) => { w.world.level = "busy"; },
  "an agent works": (w) => { w.world.level = "busy"; w.world.canAnimate = false; },
};

for (const [change, apply] of Object.entries(CHANGES)) {
  for (const [name, busy] of Object.entries(WHILE)) {
    test("perch " + change + " while " + name + ": the pet falls at once", async () => {
      const { w, life } = await onPerch();
      busy(w);
      apply(w);
      await w.advance(3000);
      assert.strictEqual(wrong(w), null);
      assert.ok(w.world.bounds.y + 200 > PERCH.y, "it went down, not up or sideways");
      assert.strictEqual(w.world.bounds.x + 100, 2700, "straight down");
      assert.deepStrictEqual(w.world.home, { x: w.world.bounds.x, y: w.world.bounds.y });
      life.dispose();
    });
  }
}

test("a perch that ends at a screen edge: its pet never rests across the edge", async () => {
  const { w, life } = await onPerch({}, { id: 4, x: 1300, y: 600, width: 620, height: 300 }, 1900);
  await w.advance(500); // the step inside, with its gentle start and stop, takes a little over 1.5 s
  assert.strictEqual(wrong(w), null);
  w.world.windows = [];
  await w.advance(3000);
  assert.strictEqual(wrong(w), null);
  life.dispose();
});

test("coming to rest logs what is under the pet and which app's window it is, once per spot", async () => {
  const lines = [];
  const appOf = (id) => (id === PERCH.id ? "notepad.exe" : "");
  const { w, life } = await onPerch({ appOf, log: (m) => { if (/resting/.test(m)) lines.push(m); } });
  await w.advance(1000);
  w.world.windows = [];
  await w.advance(5000);
  assert.deepStrictEqual(lines.map((l) => l.replace(/^pet life: /, "")), [
    "resting at 2700,600 on window 2400,600 900x400 (notepad.exe)",
    "resting at 2700,1237 on the floor",
  ]);
  life.dispose();
});

test("a pet the owner is holding is not logged as resting", async () => {
  const lines = [];
  const { w, life } = await onPerch({ log: (m) => { if (/resting/.test(m)) lines.push(m); } });
  await w.advance(1000);
  lines.length = 0;
  life.onDragStart();
  Object.assign(w.world.bounds, at(3000, 300));
  await w.advance(3000);
  assert.deepStrictEqual(lines, []);
  life.onDragEnd(null);
  await w.advance(5000);
  assert.strictEqual(lines.at(-1), "pet life: resting at 3000,600 on window 2400,600 900x400 (unknown app)");
  life.dispose();
});

test("a trip held back by a busy agent says so once in the log", async () => {
  const lines = [];
  const t = world({ log: (m) => { if (/trip waits/.test(m)) lines.push(m); } });
  t.put(at(2700, 1237));
  t.w.world.level = "busy";
  t.w.world.state = "working";
  const life = createPetLife(t.w.deps);
  life.setEnabled(true);
  await t.w.advance(120000);
  assert.deepStrictEqual(lines, ["pet life: trip waits, activity is busy, state working"]);
  life.dispose();
});

test("an approval bubble or the chat attached to the pet holds it until it goes", async () => {
  const { w, flags, life } = await onPerch();
  flags.anchored = true;
  w.world.windows = [];
  await w.advance(5000);
  assert.strictEqual(w.world.bounds.y + 200, PERCH.y);
  flags.anchored = false;
  await w.advance(3000);
  assert.strictEqual(wrong(w), null);
  life.dispose();
});

test("perch lost while the pet is away on a trip: it still comes to rest on something", async () => {
  for (let delay = 500; delay <= 15000; delay += 500) {
    const { w, life } = await onPerch({ random: mulberry32(delay), liveliness: () => "hyper" });
    w.world.idleMs = 600000 - 1;
    await w.advance(delay);
    w.world.windows = [];
    await w.advance(1000);
    w.world.level = "busy";
    await w.advance(20000);
    assert.strictEqual(wrong(w), null, "after " + delay + " ms");
    life.dispose();
  }
});

test("fullscreen or Sleep starting mid-walk or mid-leap never leaves it frozen in the air or across screens", async () => {
  for (let delay = 100; delay <= 12000; delay += 100) {
    const t = world({ random: mulberry32(delay), liveliness: () => "hyper" });
    t.put(at(2100, 1237));
    const life = createPetLife(t.w.deps);
    life.setEnabled(true);
    for (let i = 0; i < 6000 && t.w.world.bounds.x === 2000; i++) await t.w.advance(100); // until a trip is under way
    assert.notStrictEqual(t.w.world.bounds.x, 2000, "a trip started");
    await t.w.advance(delay);
    t.w.world.gate = false;
    await t.w.advance(1500);
    assert.strictEqual(wrong(t.w), null, "after " + delay + " ms");
    life.dispose();
  }
});

test("stand() ends a motion with the pet at rest, for the ring and a meeting visit", async () => {
  for (let delay = 100; delay <= 6000; delay += 100) {
    const t = world({ random: mulberry32(delay), liveliness: () => "hyper" });
    t.put(at(2100, 1237));
    const life = createPetLife(t.w.deps);
    life.setEnabled(true);
    for (let i = 0; i < 6000 && t.w.world.bounds.x === 2000; i++) await t.w.advance(100); // until a trip is under way
    assert.notStrictEqual(t.w.world.bounds.x, 2000, "a trip started");
    await t.w.advance(delay);
    life.stand();
    assert.strictEqual(wrong(t.w), null, "after " + delay + " ms");
    life.dispose();
  }
});

test("while the pet is dragged, in mini mode or stepped aside it is left alone", async () => {
  const { w, flags, life } = await onPerch();
  flags.hold = true;
  w.world.gate = false;
  Object.assign(w.world.bounds, { x: 1850, y: 100 });
  await w.advance(3000);
  assert.deepStrictEqual([w.world.bounds.x, w.world.bounds.y], [1850, 100]);
  life.dispose();
});

test("a perch dragged away step by step while an agent works: the pet falls and the working art is left alone", async () => {
  const { w, life } = await onPerch();
  w.world.level = "busy";
  w.world.canAnimate = false;
  w.world.state = "working";
  const shown = w.world.shown.length;
  for (let i = 0; i < 30; i++) { w.world.windows[0].x += 20; await w.advance(100); }
  await w.advance(3000);
  assert.strictEqual(wrong(w), null);
  assert.deepStrictEqual([w.world.shown.length, w.world.state], [shown, "working"]);
  life.dispose();
});

test("behind a fullscreen app a pet on a floor does not keep reading the windows", async () => {
  const t = world();
  let reads = 0;
  t.w.deps.listWindows = () => { reads++; return []; };
  t.put(at(2700, 1237));
  const life = createPetLife(t.w.deps);
  life.setEnabled(true);
  t.w.world.gate = false;
  await t.w.advance(2000);
  const first = reads;
  await t.w.advance(30000);
  assert.strictEqual(reads, first);
  life.dispose();
});

test("a gate closing while something else holds the pet still ends its trip", async () => {
  const t = world({ random: mulberry32(5), liveliness: () => "hyper" });
  t.put(at(2100, 1237));
  const life = createPetLife(t.w.deps);
  life.setEnabled(true);
  for (let i = 0; i < 6000 && t.w.world.bounds.x === 2000; i++) await t.w.advance(100);
  t.flags.hold = true;
  t.w.world.gate = false;
  await t.w.advance(1000);
  const where = { ...t.w.world.bounds };
  await t.w.advance(5000);
  assert.deepStrictEqual(t.w.world.bounds, where);
  life.dispose();
});

test("a drop across a screen edge, in mid-air or under a title bar ends on a surface inside one screen", async () => {
  const drops = [at(1920, 1032), at(1930, 400), at(1890, 1032), at(4470, 1237), at(4500, 1992), at(3000, 300), at(2700, PERCH.y + 30)];
  for (const drop of drops) {
    const { w, life } = await onPerch();
    life.onDragStart();
    Object.assign(w.world.bounds, drop);
    life.onDragEnd(null);
    await w.advance(5000);
    assert.strictEqual(wrong(w), null, JSON.stringify(drop));
    life.dispose();
  }
});

test("pinned: it stays when its window closes, but is still kept inside one screen", async () => {
  const { w, flags, life } = await onPerch();
  flags.pinned = true;
  w.world.windows = [];
  await w.advance(5000);
  assert.strictEqual(w.world.bounds.y + 200, PERCH.y);
  life.onDragStart();
  Object.assign(w.world.bounds, at(1920, 500));
  life.onDragEnd(null);
  await w.advance(5000);
  assert.strictEqual(w.world.bounds.y + 200, 500, "not dropped");
  assert.ok(w.world.bounds.x >= 1920 || w.world.bounds.x + 200 <= 1920, "inside one screen");
  life.dispose();
});

test("a monitor unplugged: the pet ends on a surface of the screens that are left", async () => {
  let areas = AREAS;
  const t = world({ getWorkAreas: () => areas });
  t.put(at(5000, 1992));
  const life = createPetLife({ ...t.w.deps, clampHome: (h) => ({ x: Math.min(h.x, 4280), y: Math.min(h.y, 1037) }) });
  life.setEnabled(true);
  await t.w.advance(1500);
  areas = AREAS.slice(0, 2);
  life.onDisplaysChanged();
  await t.w.advance(5000);
  assert.strictEqual(wrong(t.w), null);
  life.dispose();
});

// An alert stops a trip where it is (nyx-pet-working-roam.test.js), but never in a place a pet may not rest.
async function alertDuring(leg, when) {
  let alert = false;
  const { w, put } = world();
  put(at(1500, 1032));
  const life = createPetLife({ ...w.deps, alerting: () => alert, canAnimate: () => !alert,
    direct: () => ({ label: "t", legs: [leg, { type: "act", art: null, ms: 9000 }, { type: "home" }] }) });
  life.setEnabled(true);
  for (let t = 0; t < 60000 && !when(w.world.bounds.x); t += 20) await w.advance(20);
  assert.ok(when(w.world.bounds.x), "the moment came");
  alert = true;
  await w.advance(3000);
  life.dispose();
  return w;
}

test("an alert while the pet crosses to another monitor: it does not stop across the edge", async () => {
  const w = await alertDuring({ type: "jump", to: { x: 2300, y: 1237 }, long: true }, (x) => x > 1780 && x < 1880);
  assert.strictEqual(wrong(w), null);
});

test("an alert while the pet peeks in from the screen edge: all of it comes into view", async () => {
  const w = await alertDuring({ type: "peek", to: { x: -10, y: 1032 }, back: { x: 200, y: 1032 }, ms: 5000, steps: [{ file: "p.svg", ms: 9000 }] }, (x) => x <= -108);
  assert.strictEqual(wrong(w), null);
  assert.ok(w.world.bounds.x + 50 >= 0, "visible part from " + (w.world.bounds.x + 50));
});
