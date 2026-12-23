"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createPetHop, pickBeside } = require("../src/nyx-pet-hop");
const { placeNextToPet } = require("../src/nyx-ui-host");

const AREA = { x: 0, y: 0, width: 1920, height: 1040 };
const PET = { x: 1700, y: 860, width: 160, height: 160 };
const HIT = { left: 1720, top: 890, right: 1840, bottom: 1010 };
const cardFor = (pet) => placeNextToPet(pet, AREA, 360, 220);
const inside = (p, r) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

test("the visit stands beside the pointer, on screen, with neither the pet nor its card over it", () => {
  for (const cursor of [{ x: 500, y: 400 }, { x: 40, y: 40 }, { x: 1900, y: 40 }, { x: 960, y: 1030 }, { x: 1500, y: 300 }]) {
    const to = pickBeside({ cursor, pet: PET, hit: HIT, area: AREA, cardBoundsFor: cardFor });
    assert.ok(to, JSON.stringify(cursor));
    const visible = { x: to.x + 20, y: to.y + 30, width: 120, height: 120 };
    assert.ok(!inside(cursor, visible));
    assert.ok(visible.x >= 0 && visible.y >= 0 && visible.x + 120 <= 1920 && visible.y + 120 <= 1040);
    assert.ok(!inside(cursor, cardFor({ ...PET, ...to })), "card over the pointer at " + JSON.stringify(cursor));
  }
});

test("a pet already near the pointer stays where it is", () => {
  assert.equal(pickBeside({ cursor: { x: 1650, y: 900 }, pet: PET, hit: HIT, area: AREA, cardBoundsFor: cardFor }), null);
});

test("the visit goes there and returns to exactly where it started", () => {
  let bounds = { ...PET };
  let time = 0;
  const queue = [];
  const visit = createPetHop({
    getBounds: () => ({ ...bounds }),
    getPetSize: () => ({ width: 160, height: 160 }),
    applyPosition: (x, y) => { bounds = { ...bounds, x, y }; },
    getHitRect: () => HIT,
    getWorkArea: () => AREA,
    pickTarget: () => ({ x: 556, y: 300 }),
    outMs: 700,
    backMs: 500,
    now: () => time,
    schedule: (fn) => { queue.push(fn); return queue.length; },
    cancel: () => {},
  });
  const run = () => { while (queue.length) { time += 100; queue.shift()(); } };
  assert.equal(visit.hop({ x: 500, y: 300, width: 1, height: 1 }), true);
  run();
  assert.deepEqual([bounds.x, bounds.y], [556, 300]);
  assert.deepEqual(visit.homeBounds(), PET);
  assert.equal(visit.back(), true);
  run();
  assert.deepEqual([bounds.x, bounds.y, visit.isHopped()], [PET.x, PET.y, false]);
});
