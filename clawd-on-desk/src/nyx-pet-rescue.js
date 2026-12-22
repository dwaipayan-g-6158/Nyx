"use strict";

// Pure helpers for Nyx pet life (src/nyx-pet-life.js): where a pet whose surface left should land, and
// whether a spot is too close to the owner's cursor for the pet to choose it.

const CURSOR_PLAN_MARGIN_PX = 120; // the pet never chooses a destination this close to the cursor
const CURSOR_YIELD_MARGIN_PX = 90; // a trip in progress ends when the cursor comes this close
const REACH_X = 700;
const REACH_Y = 520;

function isPoint(p) {
  return !!p && Number.isFinite(p.x) && Number.isFinite(p.y);
}

// True when the pet's visible box (x +- halfWidth, y - height .. y, feet at y) is within margin px of the cursor.
function nearCursor(feet, halfWidth, height, cursor, margin) {
  if (!isPoint(cursor) || !isPoint(feet)) return false;
  const dx = Math.max(feet.x - halfWidth - cursor.x, 0, cursor.x - (feet.x + halfWidth));
  const dy = Math.max(feet.y - height - cursor.y, 0, cursor.y - feet.y);
  return Math.hypot(dx, dy) < margin;
}

// Where a pet standing on a surface that is gone should go: the nearest stable ledge it can hop up to (reachY)
// or drop to, within reachX sideways, away from the cursor. { kind: "hop" | "fall", to: { x, y }, ledge } or null.
// "fall" is a drop onto a ledge below the feet, "hop" anything level or higher. When every candidate is near the
// cursor the one farthest from it wins: getting off a vanished surface matters more than manners.
function pickRescue({ feet, ledges, halfWidth, height, cursor = null, reachX = REACH_X, reachY = REACH_Y }) {
  const candidates = [];
  for (const ledge of ledges || []) {
    if (ledge.stable === false) continue;
    const gapX = feet.x < ledge.left ? ledge.left - feet.x : feet.x > ledge.right ? feet.x - ledge.right : 0;
    if (gapX > reachX) continue;
    const dy = ledge.y - feet.y;
    if (dy < -reachY) continue;
    const lo = ledge.left + halfWidth;
    const hi = ledge.right - halfWidth;
    const x = hi <= lo ? (ledge.left + ledge.right) / 2 : Math.min(hi, Math.max(lo, feet.x));
    candidates.push({ ledge, to: { x, y: ledge.y }, dist: Math.hypot(x - feet.x, dy) });
  }
  if (!candidates.length) return null;
  const clear = candidates.filter((c) => !nearCursor(c.to, halfWidth, height, cursor, CURSOR_PLAN_MARGIN_PX));
  const pick = clear.length
    ? clear.reduce((a, b) => (b.dist < a.dist ? b : a))
    : candidates.reduce((a, b) => (Math.hypot(b.to.x - cursor.x, b.to.y - cursor.y) > Math.hypot(a.to.x - cursor.x, a.to.y - cursor.y) ? b : a));
  return { kind: pick.ledge.y > feet.y + 6 ? "fall" : "hop", to: pick.to, ledge: pick.ledge };
}

module.exports = { CURSOR_PLAN_MARGIN_PX, CURSOR_YIELD_MARGIN_PX, nearCursor, pickRescue };
