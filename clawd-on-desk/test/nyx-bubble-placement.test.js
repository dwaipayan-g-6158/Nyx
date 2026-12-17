"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { pickSide, computeBubbleBoundsForSide, BUBBLE_GAP, EDGE_MARGIN } = require("../src/nyx-bubble-placement");

const wa = { x: 0, y: 0, width: 1920, height: 1040 };
const W = 410;
const H = 372;

test("the spacing constants match the old bubble", () => {
  assert.equal(BUBBLE_GAP, 8);
  assert.equal(EDGE_MARGIN, 8);
});

test("pickSide honours the preferred side when it fits", () => {
  const pet = { x: 1000, y: 300, width: 200, height: 200 };
  assert.equal(pickSide(pet, wa, W, H, "left"), "left");
  assert.equal(pickSide(pet, wa, W, H, "right"), "right");
  assert.equal(pickSide(pet, wa, W, H, "auto"), "right");
  assert.equal(pickSide(pet, wa, W, H), "right");
});

test("pickSide falls back to the opposite side when the preferred one does not fit", () => {
  assert.equal(pickSide({ x: 1700, y: 300, width: 200, height: 200 }, wa, W, H, "right"), "left");
  assert.equal(pickSide({ x: 20, y: 300, width: 200, height: 200 }, wa, W, H, "left"), "right");
});

test("pickSide goes below, then above, when neither side fits, and keeps the preferred side as a last resort", () => {
  const narrow = { x: 0, y: 0, width: 500, height: 1040 };
  assert.equal(pickSide({ x: 150, y: 400, width: 200, height: 200 }, narrow, W, H, "auto"), "below");
  assert.equal(pickSide({ x: 150, y: 600, width: 200, height: 200 }, narrow, W, H, "auto"), "above");
  const tiny = { x: 0, y: 0, width: 300, height: 300 };
  assert.equal(pickSide({ x: 50, y: 50, width: 100, height: 100 }, tiny, W, H, "left"), "left");
  assert.equal(pickSide({ x: 50, y: 50, width: 100, height: 100 }, tiny, W, H, "auto"), "right");
});

test("computeBubbleBoundsForSide right of the pet, centred vertically and clamped", () => {
  assert.deepEqual(
    computeBubbleBoundsForSide("right", { x: 100, y: 100, width: 200, height: 200 }, wa, W, H),
    { x: 308, y: 14, width: 410, height: 372 }
  );
  assert.deepEqual(
    computeBubbleBoundsForSide("right", { x: 100, y: 900, width: 200, height: 200 }, wa, W, H),
    { x: 308, y: 660, width: 410, height: 372 }
  );
});

test("computeBubbleBoundsForSide applies the saved offsets", () => {
  assert.deepEqual(
    computeBubbleBoundsForSide("left", { x: 1000, y: 300, width: 200, height: 200 }, wa, W, H, { offsetDx: -45, offsetDy: 45 }),
    { x: 627, y: 259, width: 410, height: 372 }
  );
});

test("computeBubbleBoundsForSide above and below centre on the pet", () => {
  assert.deepEqual(
    computeBubbleBoundsForSide("above", { x: 800, y: 500, width: 200, height: 200 }, wa, W, H),
    { x: 695, y: 120, width: 410, height: 372 }
  );
  assert.deepEqual(
    computeBubbleBoundsForSide("below", { x: 800, y: 100, width: 200, height: 200 }, wa, W, H),
    { x: 695, y: 308, width: 410, height: 372 }
  );
});

test("computeBubbleBoundsForSide can keep the bottom edge fixed", () => {
  const out = computeBubbleBoundsForSide("right", { x: 100, y: 300, width: 200, height: 200 }, wa, W, H, { verticalAnchor: "bottom", anchorBottomY: 700 });
  assert.equal(out.y, 700 - H);
});
