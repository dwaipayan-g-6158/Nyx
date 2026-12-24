"use strict";

// Pure helpers for Nyx pet life (src/nyx-pet-life.js): whether a spot is too close to the owner's cursor for the pet to choose it.

const CURSOR_PLAN_MARGIN_PX = 120; // the pet never chooses a destination this close to the cursor
const CURSOR_YIELD_MARGIN_PX = 90; // a trip in progress ends when the cursor comes this close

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

module.exports = { CURSOR_PLAN_MARGIN_PX, CURSOR_YIELD_MARGIN_PX, nearCursor };
