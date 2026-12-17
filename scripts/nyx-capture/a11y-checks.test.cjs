"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { blockingViolations, focusIndicatorVisible, findLoopingAnimations } = require("./a11y-checks.cjs");

test("blockingViolations keeps serious and critical results and drops minor and moderate", () => {
  const results = {
    violations: [
      { id: "color-contrast", impact: "serious", nodes: [{}, {}] },
      { id: "button-name", impact: "critical", nodes: [{}] },
      { id: "heading-order", impact: "moderate", nodes: [{}] },
      { id: "aria-allowed-role", impact: "minor", nodes: [{}] },
    ],
  };
  assert.deepEqual(blockingViolations(results), [
    { id: "color-contrast", impact: "serious", count: 2 },
    { id: "button-name", impact: "critical", count: 1 },
  ]);
});

test("blockingViolations is empty for no violations and fails closed on a result with no impact", () => {
  assert.deepEqual(blockingViolations({ violations: [] }), []);
  // axe reports impact null for rules it could not grade; treat that as blocking, not as clean.
  assert.deepEqual(blockingViolations({ violations: [{ id: "x", impact: null, nodes: [{}] }] }), [{ id: "x", impact: "unknown", count: 1 }]);
  assert.throws(() => blockingViolations(null), /results/);
  assert.throws(() => blockingViolations({}), /results/);
});

test("an outline is a visible focus indicator, with or without forced colors", () => {
  const style = { outlineStyle: "solid", outlineWidth: "2px", boxShadow: "none" };
  assert.equal(focusIndicatorVisible(style, { forcedColors: true }), true);
  assert.equal(focusIndicatorVisible(style, { forcedColors: false }), true);
});

test("box-shadow does not count in forced colors", () => {
  const style = { outlineStyle: "none", outlineWidth: "0px", boxShadow: "rgb(139, 92, 246) 0px 0px 0px 3px" };
  assert.equal(focusIndicatorVisible(style, { forcedColors: true }), false);
  assert.equal(focusIndicatorVisible(style, { forcedColors: false }), true);
});

test("no outline and no shadow is not a focus indicator", () => {
  assert.equal(focusIndicatorVisible({ outlineStyle: "none", outlineWidth: "0px", boxShadow: "none" }, { forcedColors: false }), false);
  assert.equal(focusIndicatorVisible({ outlineStyle: "solid", outlineWidth: "0px", boxShadow: "none" }, { forcedColors: false }), false);
  assert.equal(focusIndicatorVisible({ outlineStyle: "none", outlineWidth: "0px", boxShadow: "rgba(0, 0, 0, 0) 0px 0px 0px 0px" }, { forcedColors: false }), false);
});

test("the browser's default auto outline counts", () => {
  assert.equal(focusIndicatorVisible({ outlineStyle: "auto", outlineWidth: "1px", boxShadow: "none" }, { forcedColors: true }), true);
});

test("findLoopingAnimations names only running animations that never end", () => {
  const list = [
    { name: "spin", playState: "running", iterations: Infinity },
    { name: "fade", playState: "running", iterations: 1 },
    { name: "pulse", playState: "paused", iterations: Infinity },
    { name: "wave", playState: "running", iterations: Infinity },
    { name: "done", playState: "finished", iterations: Infinity },
  ];
  assert.deepEqual(findLoopingAnimations(list), ["spin", "wave"]);
  assert.deepEqual(findLoopingAnimations([]), []);
});
