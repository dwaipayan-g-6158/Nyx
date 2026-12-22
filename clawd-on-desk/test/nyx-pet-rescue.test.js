"use strict";

const test = require("node:test");
const assert = require("node:assert");
const { nearCursor, pickRescue, CURSOR_PLAN_MARGIN_PX, CURSOR_YIELD_MARGIN_PX } = require("../src/nyx-pet-rescue");

const FLOOR = { left: 0, right: 1920, y: 1040, kind: "floor", displayIndex: 0 };
const win = (left, right, y, extra = {}) => ({ left, right, y, kind: "window", displayIndex: 0, windowId: 1, stable: true, ...extra });
const PET = { halfWidth: 40, height: 100 };

test("the cursor margins are 120 px for planning and 90 px for yielding", () => {
  assert.strictEqual(CURSOR_PLAN_MARGIN_PX, 120);
  assert.strictEqual(CURSOR_YIELD_MARGIN_PX, 90);
});

test("nearCursor is false without a usable cursor and true inside the margin", () => {
  const feet = { x: 500, y: 600 };
  assert.strictEqual(nearCursor(feet, 40, 100, null, 120), false);
  assert.strictEqual(nearCursor(feet, 40, 100, { x: NaN, y: 0 }, 120), false);
  assert.strictEqual(nearCursor(feet, 40, 100, { x: 500, y: 560 }, 120), true, "inside the pet's box");
  assert.strictEqual(nearCursor(feet, 40, 100, { x: 500 + 40 + 119, y: 600 }, 120), true, "119 px off the box side");
  assert.strictEqual(nearCursor(feet, 40, 100, { x: 500 + 40 + 121, y: 600 }, 120), false, "121 px off the box side");
  assert.strictEqual(nearCursor(feet, 40, 100, { x: 500, y: 600 - 100 - 121 }, 120), false, "above the box");
});

test("pickRescue prefers the nearest stable ledge within reach and hops to it", () => {
  const near = win(100, 600, 380);
  const farther = win(100, 600, 700);
  const r = pickRescue({ feet: { x: 300, y: 500 }, ledges: [FLOOR, farther, near], ...PET });
  assert.strictEqual(r.ledge, near);
  assert.strictEqual(r.kind, "hop");
  assert.deepStrictEqual(r.to, { x: 300, y: 380 });
});

test("pickRescue never picks an unstable ledge, one too high to hop to, or one too far sideways", () => {
  const ledges = [
    FLOOR,
    win(100, 600, 450, { stable: false }),
    win(100, 600, 500 - 521),
    win(1500, 1800, 480),
  ];
  const r = pickRescue({ feet: { x: 300, y: 500 }, ledges, ...PET });
  assert.strictEqual(r.ledge.kind, "floor");
});

test("pickRescue drops straight down to the floor when nothing else is in reach", () => {
  const r = pickRescue({ feet: { x: 300, y: 500 }, ledges: [FLOOR], ...PET });
  assert.strictEqual(r.kind, "fall");
  assert.deepStrictEqual(r.to, { x: 300, y: 1040 });
});

test("pickRescue keeps the landing inside the ledge by half the pet's width", () => {
  const r = pickRescue({ feet: { x: 110, y: 500 }, ledges: [win(100, 600, 450)], ...PET });
  assert.strictEqual(r.to.x, 140);
  const r2 = pickRescue({ feet: { x: 590, y: 500 }, ledges: [win(100, 600, 450)], ...PET });
  assert.strictEqual(r2.to.x, 560);
});

test("pickRescue skips a ledge near the cursor, and when all are near takes the one farthest from it", () => {
  const a = win(100, 600, 380);
  const b = win(100, 600, 700);
  const feet = { x: 300, y: 500 };
  assert.strictEqual(pickRescue({ feet, ledges: [a, b], cursor: { x: 300, y: 350 }, ...PET }).ledge, b);
  const onlyNear = pickRescue({ feet, ledges: [a, b], cursor: { x: 300, y: 490 }, ...PET });
  assert.strictEqual(onlyNear.ledge, b, "both are within 120 px of the cursor (110 px each): the landing farther from it (y 700) wins");
});

test("pickRescue returns null when nothing is in reach", () => {
  assert.strictEqual(pickRescue({ feet: { x: 300, y: 500 }, ledges: [], ...PET }), null);
  assert.strictEqual(pickRescue({ feet: { x: 300, y: 500 }, ledges: [win(1500, 1800, 480)], ...PET }), null);
});
