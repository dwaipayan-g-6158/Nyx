"use strict";

// Pure decisions behind a11y.cjs (no browser, no dependencies), so the rules are unit-tested.

const BLOCKING = new Set(["serious", "critical"]);

// axe results -> what fails the run: serious and critical only. A rule axe could not grade
// (impact null) is reported as "unknown" and blocks, so a gap never reads as a pass.
function blockingViolations(results) {
  if (!results || !Array.isArray(results.violations)) throw new Error("blockingViolations needs axe results with a violations array");
  const out = [];
  for (const violation of results.violations) {
    const impact = violation.impact == null ? "unknown" : violation.impact;
    if (impact !== "unknown" && !BLOCKING.has(impact)) continue;
    out.push({ id: violation.id, impact, count: Array.isArray(violation.nodes) ? violation.nodes.length : 0 });
  }
  return out;
}

function lengthPx(value) {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : 0;
}

// A computed box-shadow paints something when any of its offsets, blur or spread is not zero.
function shadowPaints(boxShadow) {
  if (typeof boxShadow !== "string" || boxShadow === "none") return false;
  const lengths = boxShadow.replace(/[a-z-]+\([^)]*\)/gi, "").match(/-?\d*\.?\d+/g) || [];
  return lengths.some((n) => Number(n) !== 0);
}

// Whether the element in :focus-visible shows where focus is. Forced colors (Windows high
// contrast) removes box-shadow, so a focus ring made only of one disappears there.
// style: { outlineStyle, outlineWidth, boxShadow } from getComputedStyle.
function focusIndicatorVisible(style, { forcedColors }) {
  const outline = style.outlineStyle !== "none" && style.outlineStyle !== "hidden" && lengthPx(style.outlineWidth) > 0;
  if (outline) return true;
  return forcedColors ? false : shadowPaints(style.boxShadow);
}

// Names of animations that are running and never end. list: { name, playState, iterations }.
function findLoopingAnimations(list) {
  return list.filter((a) => a.playState === "running" && a.iterations === Infinity).map((a) => a.name);
}

module.exports = { blockingViolations, focusIndicatorVisible, findLoopingAnimations };
