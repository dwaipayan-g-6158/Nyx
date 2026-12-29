"use strict";

// What a tired pet shows and where it sits. Pure: the state itself, and what wins over it, is in nyx-pet-life.js.

const { insideScreen } = require("./nyx-pet-world");
const { nearCursor, CURSOR_PLAN_MARGIN_PX } = require("./nyx-pet-rescue");

const YAWN_MS = 3000;
const WAKE_MS = 1500;
const DOZE_MS = 20000; // between two yawns

function stateFile(theme, state) {
  const list = theme && theme.states && theme.states[state];
  return Array.isArray(list) && typeof list[0] === "string" && list[0] ? list[0] : null;
}

// { steps: [{ file, ms }], slump, wake }, or null for a theme with no art at all. The steps are played round and round.
// slump: the art is only the resting pose, so the pet sags (nyx-pet-fx.js) to look tired. wake: { file, ms }, played once
// at the end, or null.
function tiredArt(theme) {
  const timings = (theme && theme.timings) || {};
  const idle = stateFile(theme, "idle");
  const yawning = stateFile(theme, "yawning");
  const dozing = stateFile(theme, "dozing");
  const sleeping = stateFile(theme, "sleeping");
  const waking = stateFile(theme, "waking");
  const wake = waking && waking !== idle ? { file: waking, ms: timings.wakeDuration || WAKE_MS } : null;
  if (yawning && dozing) {
    return { steps: [{ file: yawning, ms: timings.yawnDuration || YAWN_MS }, { file: dozing, ms: DOZE_MS }], slump: false, wake };
  }
  if (sleeping && sleeping !== idle && !sleeping.includes("idle-static")) return { steps: [{ file: sleeping, ms: DOZE_MS }], slump: false, wake };
  return idle ? { steps: [{ file: idle, ms: DOZE_MS }], slump: true, wake } : null;
}

function distanceTo(area, p) {
  const dx = Math.max(area.x - p.x, 0, p.x - area.x - area.width);
  const dy = Math.max(area.y - p.y, 0, p.y - area.y - area.height);
  return Math.hypot(dx, dy);
}

// Where the feet of a tired pet go: the floor of the screen the pointer is on (the nearest one when it is on the taskbar),
// as near to the pointer as the pet fits beside it. f is the engine's footFrame. Null without a pointer or a screen.
function tiredFeet(f, point, workAreas) {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y) || !workAreas.length) return null;
  const area = workAreas.reduce((best, a) => (distanceTo(a, point) < distanceTo(best, point) ? a : best));
  const { left, right } = insideScreen(area, workAreas, f.seamGap);
  const lo = left + f.halfWidth;
  const y = area.y + area.height;
  const beside = f.halfWidth + CURSOR_PLAN_MARGIN_PX + 1;
  const spots = [point.x, point.x - beside, point.x + beside].map((x) => ({ x: Math.max(lo, Math.min(right - f.halfWidth, x)), y }));
  const free = spots.filter((s) => !nearCursor(s, f.halfWidth, f.height, point, CURSOR_PLAN_MARGIN_PX));
  const gap = (s) => Math.abs(s.x - point.x);
  // On a screen too narrow to keep clear of the pointer, as far from it as there is room.
  if (!free.length) return spots.reduce((best, s) => (gap(s) > gap(best) ? s : best));
  return free.reduce((best, s) => (gap(s) < gap(best) || (gap(s) === gap(best) && Math.abs(s.x - f.feet.x) < Math.abs(best.x - f.feet.x)) ? s : best));
}

module.exports = { tiredArt, tiredFeet };
