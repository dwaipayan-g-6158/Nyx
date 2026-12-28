"use strict";

// The pet steps aside while the radial ring is open: the ring is centred on the pet, so the pet would sit
// under its middle. It hops to the first free corner beside the ring (top right, top left, bottom right,
// bottom left) and hops back when the ring closes.
//
// Positions are the pet's virtual bounds, moved the way a drag or a roam moves them (applyPosition, then the
// hit window and the anchored surfaces), not the mini-mode animator, which works on real window bounds.
// While the pet is away the surfaces that anchor to it (the host, the ring, the chat) are meant to read the
// pet's HOME bounds, through boundsForSurfaces(), so a chat opened from the ring lands beside home and a ring
// opened again centres on home, not on a pet that is moving.
//
// The pet is never moved back over the owner's own move: the return happens only if the pet is still where
// the hop left it and is not hidden, in mini mode, in a mini transition or being dragged (isBlocked).

const HOP_OUT_MS = 260;
const HOP_BACK_MS = 220;
const HOP_PEAK_PX = 28;
const BACK_PEAK_PX = 18;
const { FRAME_MS } = require("./nyx-pet-clock");
// The ring's popover circle (312 px across in nyx-ui/src/surfaces/radial/Radial.tsx).
const RING_RADIUS = 156;
// Room kept between the pet and the circle, and between the pet and the screen edge.
const RING_GAP = 4;
const EDGE_MARGIN = 8;
const MOVED_TOLERANCE_PX = 2;
// Top right first: the ring's More pill and the quit question sit at the bottom.
const QUADRANTS = Object.freeze([[1, -1], [-1, -1], [1, 1], [-1, 1]]);

const isNumber = (value) => typeof value === "number" && Number.isFinite(value);
const isRect = (rect) => !!rect && isNumber(rect.x) && isNumber(rect.y) && isNumber(rect.width) && isNumber(rect.height) && rect.width > 0 && rect.height > 0;
// The pet's visible rect as { x, y, width, height }. The host answers { left, top, right, bottom } (hit-geometry.js);
// both shapes are read, anything else is null.
function toRect(value) {
  if (isRect(value)) return value;
  if (!value || ![value.left, value.top, value.right, value.bottom].every(isNumber)) return null;
  const rect = { x: value.left, y: value.top, width: value.right - value.left, height: value.bottom - value.top };
  return isRect(rect) ? rect : null;
}
const easeOut = (t) => 1 - (1 - t) ** 3;
const easeInOut = (t) => t * t * (3 - 2 * t);

// Distance from a point to the nearest point of a rect (0 when it is inside).
function gapToRect(point, rect) {
  const dx = Math.max(rect.x - point.x, 0, point.x - (rect.x + rect.width));
  const dy = Math.max(rect.y - point.y, 0, point.y - (rect.y + rect.height));
  return Math.hypot(dx, dy);
}

// Room kept between the pet and the pointer on a visit, and how near the pet must already be to stay where it is.
const BESIDE_GAP = 56;
const BESIDE_NEAR = 240;

// Where the pet window goes so that its visible part stands beside the pointer (a meeting reminder): right, left, below
// or above it, never under it, and never where the card that opens beside the pet (cardBoundsFor) would cover it.
// Null when the pet is already near or no side has room.
function pickBeside({ cursor, pet, hit, area, cardBoundsFor }) {
  const visible = toRect(hit);
  if (!visible || !isRect(area) || !cursor || !isNumber(cursor.x) || !isNumber(cursor.y)) return null;
  if (gapToRect(cursor, visible) < BESIDE_NEAR) return null;
  const { width: w, height: h } = visible;
  const within = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const midY = () => within(cursor.y - h / 2, area.y + EDGE_MARGIN, area.y + area.height - EDGE_MARGIN - h);
  const midX = () => within(cursor.x - w / 2, area.x + EDGE_MARGIN, area.x + area.width - EDGE_MARGIN - w);
  const spots = [
    { x: cursor.x + BESIDE_GAP, y: midY() },
    { x: cursor.x - BESIDE_GAP - w, y: midY() },
    { x: midX(), y: cursor.y + BESIDE_GAP },
    { x: midX(), y: cursor.y - BESIDE_GAP - h },
  ];
  for (const spot of spots) {
    if (spot.x < area.x + EDGE_MARGIN || spot.y < area.y + EDGE_MARGIN) continue;
    if (spot.x + w > area.x + area.width - EDGE_MARGIN || spot.y + h > area.y + area.height - EDGE_MARGIN) continue;
    const window = { x: Math.round(spot.x - (visible.x - pet.x)), y: Math.round(spot.y - (visible.y - pet.y)), width: pet.width, height: pet.height };
    const card = cardBoundsFor ? cardBoundsFor(window) : null;
    if (card && gapToRect(cursor, card) < EDGE_MARGIN) continue;
    return { x: window.x, y: window.y };
  }
  return null;
}

function createPetHop(deps = {}) {
  const getBounds = deps.getBounds;
  const applyPosition = deps.applyPosition;
  const syncHitWin = deps.syncHitWin || (() => {});
  const repositionAnchoredSurfaces = deps.repositionAnchoredSurfaces || (() => {});
  const getHitRect = deps.getHitRect;
  const getPetSize = deps.getPetSize;
  const getWorkArea = deps.getWorkArea;
  const isBlocked = deps.isBlocked || (() => false);
  const reducedMotion = deps.reducedMotion || (() => false);
  const schedule = deps.schedule || ((fn, ms) => setTimeout(fn, ms));
  const cancel = deps.cancel || ((handle) => clearTimeout(handle));
  const now = deps.now || Date.now;
  const ringRadius = isNumber(deps.ringRadius) ? deps.ringRadius : RING_RADIUS;
  const outMs = isNumber(deps.outMs) ? deps.outMs : HOP_OUT_MS;
  const backMs = isNumber(deps.backMs) ? deps.backMs : HOP_BACK_MS;

  let phase = "idle"; // idle | out | hopped | back
  let home = null;    // the pet's bounds before the hop
  let petSize = null; // the size every frame sets (see sizeFor)
  let settled = null; // where the pet was last seen after we moved it
  let timer = null;
  let token = 0;
  let disposed = false;

  function liveBounds() {
    try {
      const bounds = getBounds();
      return isRect(bounds) ? bounds : null;
    } catch {
      return null;
    }
  }

  function blocked() {
    try { return !!isBlocked(); } catch { return true; }
  }

  function stopTimer() {
    if (timer !== null) cancel(timer);
    timer = null;
  }

  function forget() {
    stopTimer();
    token += 1;
    phase = "idle";
    home = null;
    petSize = null;
    settled = null;
  }

  function movedAway(bounds) {
    return !settled || Math.abs(bounds.x - settled.x) > MOVED_TOLERANCE_PX || Math.abs(bounds.y - settled.y) > MOVED_TOLERANCE_PX;
  }

  // The size each frame sets: the one the host gives the pet, else the one it had when the hop began. Never a size
  // read back from the window per frame: on a fractionally scaled display the host reads it back rounded outward,
  // so re-applying it grew the pet a pixel or two per frame (162 px -> 180 px in one hop).
  function sizeFor(bounds) {
    try {
      const given = getPetSize ? getPetSize() : null;
      if (given && isNumber(given.width) && isNumber(given.height) && given.width > 0 && given.height > 0) {
        return { width: given.width, height: given.height };
      }
    } catch { /* fall back to the size the pet had */ }
    return { width: bounds.width, height: bounds.height };
  }

  // One position, the way a drag or a roam moves the pet. False when the pet cannot be moved at all.
  function place(x, y) {
    try {
      applyPosition(Math.round(x), Math.round(y), petSize || undefined);
    } catch {
      return false;
    }
    try { syncHitWin(); } catch { /* the next frame syncs again */ }
    try { repositionAnchoredSurfaces(); } catch { /* the next frame repositions again */ }
    const seen = liveBounds();
    if (seen) settled = { x: seen.x, y: seen.y };
    return true;
  }

  // The window position that puts the pet's visible part in the first free corner beside the ring, or null.
  function pickTarget(ring, pet) {
    let hit;
    try { hit = toRect(getHitRect(pet)); } catch { return null; }
    if (!hit) return null;
    const centre = { x: ring.x + ring.width / 2, y: ring.y + ring.height / 2 };
    if (gapToRect(centre, hit) >= ringRadius) return null; // already clear of the ring
    // The rect's nearest corner goes on the diagonal, just outside the circle; the rest of it lies further out.
    const d = Math.ceil((ringRadius + RING_GAP) / Math.SQRT2);
    for (const [sx, sy] of QUADRANTS) {
      const rect = {
        x: sx > 0 ? centre.x + d : centre.x - d - hit.width,
        y: sy > 0 ? centre.y + d : centre.y - d - hit.height,
        width: hit.width,
        height: hit.height,
      };
      let area;
      try { area = getWorkArea(rect); } catch { area = null; }
      if (!isRect(area)) continue;
      if (rect.x < area.x + EDGE_MARGIN || rect.y < area.y + EDGE_MARGIN) continue;
      if (rect.x + rect.width > area.x + area.width - EDGE_MARGIN || rect.y + rect.height > area.y + area.height - EDGE_MARGIN) continue;
      if (gapToRect(centre, rect) < ringRadius) continue;
      return { x: rect.x - (hit.x - pet.x), y: rect.y - (hit.y - pet.y) };
    }
    return null;
  }

  // An arc from `from` to `to`: eased along the line, and lifted by a parabola that is zero at both ends.
  function animate(from, to, ms, peak, ease, done) {
    stopTimer();
    const mine = (token += 1);
    const start = now();
    const step = () => {
      if (mine !== token) return;
      timer = null;
      const seen = liveBounds();
      if (!seen || blocked() || (settled && movedAway(seen))) { forget(); return; }
      const t = Math.min(1, Math.max(0, (now() - start) / ms));
      const x = t >= 1 ? to.x : from.x + (to.x - from.x) * ease(t);
      const y = t >= 1 ? to.y : from.y + (to.y - from.y) * ease(t) - peak * 4 * t * (1 - t);
      if (!place(x, y)) { forget(); return; }
      if (t < 1) timer = schedule(step, FRAME_MS);
      else done();
    };
    step();
  }

  // Sends the pet out beside the ring (`ring` is the ring window's bounds). True when it started.
  function hop(ring) {
    if (disposed || phase === "out" || phase === "hopped" || !isRect(ring) || blocked()) return false;
    const live = liveBounds();
    if (!live) return false;
    // The ring was centred on the pet as the surfaces saw it: home while the pet is still on its way back.
    // deps.pickTarget: a second use of the hop (the meeting visit) chooses its own spot.
    const target = (deps.pickTarget || pickTarget)(ring, phase === "back" ? home : live);
    if (!target) return false;
    const origin = phase === "back" ? home : { x: live.x, y: live.y, width: live.width, height: live.height };
    stopTimer();
    token += 1;
    home = origin;
    petSize = sizeFor(origin);
    settled = { x: live.x, y: live.y };
    phase = "out";
    if (reducedMotion()) {
      if (!place(target.x, target.y)) { forget(); return false; }
      phase = "hopped";
      return true;
    }
    animate({ x: live.x, y: live.y }, target, outMs, HOP_PEAK_PX, easeOut, () => { phase = "hopped"; });
    return phase !== "idle";
  }

  // The ring closed: the pet goes home, unless it is not ours to move any more.
  function back({ instant = false } = {}) {
    if (phase === "idle") return false;
    stopTimer();
    token += 1;
    const live = liveBounds();
    if (!live || blocked() || movedAway(live)) { forget(); return false; }
    const to = { x: home.x, y: home.y };
    if (instant || reducedMotion()) {
      place(to.x, to.y);
      forget();
      return true;
    }
    phase = "back";
    animate({ x: live.x, y: live.y }, to, backMs, BACK_PEAK_PX, easeInOut, forget);
    return phase !== "idle";
  }

  return {
    hop,
    back,
    // Before mini mode, hide, a move to another display and quit: the hop spot must never be remembered as the pet's place.
    restoreNow: () => back({ instant: true }),
    isHopped: () => phase !== "idle",
    homeBounds: () => (phase !== "idle" && home ? { ...home } : null),
    // Wraps a live-bounds reader for everything that anchors to the pet: home while the pet is away.
    boundsForSurfaces: (live) => () => (phase !== "idle" && home ? { ...home } : live()),
    dispose() {
      disposed = true;
      forget();
    },
  };
}

module.exports = { createPetHop, pickBeside, HOP_OUT_MS, HOP_BACK_MS, RING_RADIUS };
