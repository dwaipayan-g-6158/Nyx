"use strict";

const test = require("node:test");
const assert = require("node:assert");
const {
  HIDE_MIN_MS, HIDE_MAX_MS, PEEK_MIN_MS, PEEK_MAX_MS, PEEK_HOLD_MS, FOUND_RADIUS_PX, FOUND_POLL_MS, TUCK_FRACTION, PEEK_FRACTION, LOOK_RADIUS_PX,
  hideFeet, coverRects, clipRects, foundBy, routeTo, pickHidingSpot, planZoomies, lookAngle,
} = require("../src/nyx-pet-play");

const mulberry32 = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const FLOOR = { left: 0, right: 1920, y: 1040, kind: "floor", displayIndex: 0 };
const win = (id, left, right, y, extra = {}) => ({ left, right, y, kind: "window", displayIndex: 0, windowId: id, stable: true, ...extra });

test("the constants are the spec's numbers", () => {
  assert.deepStrictEqual([HIDE_MIN_MS, HIDE_MAX_MS, PEEK_MIN_MS, PEEK_MAX_MS, PEEK_HOLD_MS, FOUND_RADIUS_PX, FOUND_POLL_MS, LOOK_RADIUS_PX], [20000, 60000, 12000, 18000, 200, 80, 100, 300]);
  assert.ok(TUCK_FRACTION > PEEK_FRACTION && TUCK_FRACTION < 1);
});

test("hideFeet puts the feet below the edge by a share of the pet's height", () => {
  assert.deepStrictEqual(hideFeet({ y: 500 }, 700, 150, 0.6), { x: 700, y: 590 });
  assert.deepStrictEqual(hideFeet({ y: 500 }, 700, 150, 0.12), { x: 700, y: 518 });
});

test("coverRects lists every window from the topmost down to and including the hiding one", () => {
  const windows = [
    { id: 1, x: 0, y: 0, width: 100, height: 100 },
    { id: 2, x: 200, y: 0, width: 100, height: 100 },
    { id: 3, x: 400, y: 0, width: 100, height: 100 },
  ];
  assert.deepStrictEqual(coverRects(windows, 2).map((r) => r.x), [0, 200]);
  assert.deepStrictEqual(coverRects(windows, 1).map((r) => r.x), [0]);
  assert.deepStrictEqual(coverRects(windows, 99), []);
});

test("clipRects keeps the covers that touch the pet window, relative to it and clamped to it", () => {
  const bounds = { x: 1000, y: 500, width: 200, height: 200 };
  const covers = [
    { x: 900, y: 590, width: 400, height: 300 },   // covers the lower part: from y 90 down, wider than the pet
    { x: 3000, y: 0, width: 100, height: 100 },     // nowhere near
    { x: 1100, y: 400, width: 50, height: 50 },     // above the pet window
  ];
  assert.deepStrictEqual(clipRects(covers, bounds), [{ x: 0, y: 90, w: 200, h: 110 }]);
  assert.deepStrictEqual(clipRects([], bounds), []);
  assert.deepStrictEqual(clipRects([{ x: NaN, y: 0, width: 5, height: 5 }], bounds), []);
});

test("foundBy is true within 80 px of the visible part and false beyond", () => {
  const visible = { left: 100, right: 200, top: 100, bottom: 160 };
  assert.ok(foundBy({ x: 150, y: 130 }, visible), "inside");
  assert.ok(foundBy({ x: 279, y: 130 }, visible), "79 px to the right");
  assert.ok(!foundBy({ x: 281, y: 130 }, visible), "81 px to the right");
  assert.ok(foundBy({ x: 150, y: 80 + 1 }, visible), "just above");
  assert.ok(!foundBy({ x: 150, y: 400 }, visible));
  assert.ok(!foundBy(null, visible));
  assert.ok(foundBy({ x: 300, y: 130 }, visible, 120), "a wider radius");
});

test("routeTo is empty on the target, one jump up within reach, a drop down, three hops, and null when out of reach", () => {
  const a = win(1, 100, 800, 700);
  const b = win(2, 300, 900, 450);
  const c = win(3, 600, 1300, 100);
  const far = win(4, 1500, 1900, 600);
  const ledges = [a, b, c, far, FLOOR];
  const halfWidth = 50;
  assert.deepStrictEqual(routeTo({ from: { x: 400, y: 700 }, ledges, target: a, halfWidth }), []);
  const one = routeTo({ from: { x: 400, y: 700 }, ledges, target: b, halfWidth });
  assert.strictEqual(one.length, 1);
  assert.strictEqual(one[0].ledge, b);
  assert.deepStrictEqual(one[0].to, { x: 400, y: 450 }, "lands at the nearest point of the target");
  const down = routeTo({ from: { x: 400, y: 450 }, ledges, target: a, halfWidth });
  assert.strictEqual(down.length, 1);
  assert.strictEqual(down[0].to.y, 700);
  const three = routeTo({ from: { x: 400, y: 1040 }, ledges, target: c, halfWidth });
  assert.deepStrictEqual(three.map((h) => h.ledge), [a, b, c]);
  assert.strictEqual(routeTo({ from: { x: 400, y: 1040 }, ledges: [a, FLOOR, win(9, 1500, 1900, 100)], target: win(9, 1500, 1900, 100), halfWidth }), null);
  assert.strictEqual(routeTo({ from: { x: 400, y: 1040 }, ledges, target: far, halfWidth }), null, "too far sideways from every hop");
});

test("pickHidingSpot picks a reachable stable window wide enough and away from the cursor, and null when there is none", () => {
  const a = win(1, 100, 800, 700);
  const narrow = win(2, 100, 180, 650);
  const unstable = win(3, 100, 800, 600, { stable: false });
  const ledges = [a, narrow, unstable, FLOOR];
  const spot = pickHidingSpot({ ledges, from: { x: 400, y: 1040 }, halfWidth: 50, height: 150, cursor: null, random: mulberry32(1) });
  assert.strictEqual(spot.ledge, a);
  assert.ok(spot.x >= a.left + 50 && spot.x <= a.right - 50);
  assert.ok(Array.isArray(spot.route));
  assert.strictEqual(pickHidingSpot({ ledges: [narrow, unstable, FLOOR], from: { x: 400, y: 1040 }, halfWidth: 50, height: 150, cursor: null, random: mulberry32(1) }), null);
  assert.strictEqual(pickHidingSpot({ ledges: [win(5, 100, 800, 100), FLOOR], from: { x: 400, y: 1040 }, halfWidth: 50, height: 150, cursor: null, random: mulberry32(1) }), null, "out of reach");
  // a cursor on the only window top rules the spot out
  assert.strictEqual(pickHidingSpot({ ledges: [a, FLOOR], from: { x: 400, y: 1040 }, halfWidth: 50, height: 150, cursor: { x: 450, y: 650 }, random: mulberry32(1) }) === null, false, "a cursor on part of it still leaves room elsewhere on a wide ledge");
  const small = win(6, 100, 260, 700);
  assert.strictEqual(pickHidingSpot({ ledges: [small, FLOOR], from: { x: 180, y: 1040 }, halfWidth: 50, height: 150, cursor: { x: 180, y: 650 }, random: mulberry32(1) }), null, "a cursor over a narrow top rules it out");
});

test("planZoomies runs 3 or more sprints for 6-10 s and ends where it began", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const ledge = { left: 0, right: 1200, y: 1040, kind: "floor" };
    const z = planZoomies({ ledge, at: { x: 500, y: 1040 }, halfWidth: 50, random: mulberry32(seed) });
    assert.ok(z, "a plan for seed " + seed);
    assert.ok(z.legs.length >= 3, "sprints " + z.legs.length);
    assert.ok(z.ms >= 6000 && z.ms <= 10000, "ms " + z.ms);
    assert.deepStrictEqual(z.legs[z.legs.length - 1].to, { x: 500, y: 1040 });
    for (const leg of z.legs) { assert.strictEqual(leg.type, "run"); assert.strictEqual(leg.gait, "run"); assert.ok(leg.to.x >= 50 && leg.to.x <= 1150, "on the ledge " + leg.to.x); }
  }
});

test("planZoomies on a barely wide ledge still totals 6-10 s, and on a narrow one gives null", () => {
  const z = planZoomies({ ledge: { left: 0, right: 420, y: 700, kind: "window" }, at: { x: 210, y: 700 }, halfWidth: 50, random: mulberry32(3) });
  assert.ok(z && z.ms >= 6000 && z.ms <= 10000, JSON.stringify(z && z.ms));
  assert.strictEqual(planZoomies({ ledge: { left: 0, right: 300, y: 700, kind: "window" }, at: { x: 150, y: 700 }, halfWidth: 50, random: mulberry32(3) }), null);
});

test("lookAngle is degrees clockwise from up", () => {
  const from = { x: 500, y: 500 };
  assert.strictEqual(Math.round(lookAngle(from, { x: 500, y: 100 })), 0);
  assert.strictEqual(Math.round(lookAngle(from, { x: 900, y: 500 })), 90);
  assert.strictEqual(Math.round(lookAngle(from, { x: 500, y: 900 })), 180);
  assert.strictEqual(Math.round(lookAngle(from, { x: 100, y: 500 })), 270);
});

test("clipRects: windows that overlap (a cascade) become disjoint rectangles with the same union", () => {
  const bounds = { x: 1000, y: 600, width: 200, height: 200 };
  const covers = [
    { x: 1000, y: 740, width: 300, height: 300 }, // above, topmost
    { x: 900, y: 700, width: 200, height: 300 }, // the hiding window
    { x: 1050, y: 700, width: 60, height: 40 }, // inside both
    { x: 1000, y: 740, width: 300, height: 300 }, // an exact duplicate
  ];
  const rects = clipRects(covers, bounds);
  const inCovers = (px, py) => covers.some((c) => px >= c.x - bounds.x && px < c.x - bounds.x + c.width && py >= c.y - bounds.y && py < c.y - bounds.y + c.height);
  for (let py = 0; py < 200; py += 5) {
    for (let px = 0; px < 200; px += 5) {
      const n = rects.filter((r) => px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h).length;
      assert.strictEqual(n, inCovers(px, py) ? 1 : 0, `point ${px},${py} is in ${n} rectangles`);
    }
  }
  assert.ok(rects.length <= 4, "no more pieces than needed: " + JSON.stringify(rects));
  assert.deepStrictEqual(clipRects([{ x: 900, y: 590, width: 400, height: 300 }], { x: 1000, y: 500, width: 200, height: 200 }), [{ x: 0, y: 90, w: 200, h: 110 }], "one window is still one rectangle");
});
