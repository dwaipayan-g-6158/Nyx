"use strict";

const test = require("node:test");
const assert = require("node:assert");
const { nearCursor, CURSOR_PLAN_MARGIN_PX, CURSOR_YIELD_MARGIN_PX } = require("../src/nyx-pet-rescue");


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

