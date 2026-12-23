"use strict";

// Nyx pet play (petlife tier C): the pure parts of hide and seek, zoomies and cursor looking. The engine
// (nyx-pet-life.js) runs them; everything here takes its randomness and its world as parameters so it can be tested
// without a clock or a window.

const { ledgeAt, ledgeBelow } = require("./nyx-pet-world");
const { nearCursor, CURSOR_PLAN_MARGIN_PX } = require("./nyx-pet-rescue");

const HIDE_MIN_MS = 20000; // a round the owner does not end lasts this long at least...
const HIDE_MAX_MS = 60000; // ...and this long at most
const PEEK_MIN_MS = 12000; // the pet peeks over the edge this often
const PEEK_MAX_MS = 18000;
const PEEK_HOLD_MS = 200;
const FOUND_RADIUS_PX = 80; // found: the cursor this close to the part of the pet that shows
const FOUND_POLL_MS = 100;
const TUCK_FRACTION = 0.6; // feet this share of the pet's height below the edge: the head shows
const PEEK_FRACTION = 0.12; // a peek rises to this
const LOOK_RADIUS_PX = 300; // the pet looks at a cursor this close
const REACH_X = 700; // the planner's jump reach (nyx-pet-life.js JUMP_REACH_X / JUMP_REACH_Y)
const REACH_Y = 520;
const MIN_WINDOW_SLACK_PX = 40; // a hiding window top is at least a pet and this much wide
const MAX_HOPS = 3;
const RUN_PX_PER_S = 260;
const ZOOMIES_MIN_MS = 6000;
const ZOOMIES_MAX_MS = 10000;
const ZOOMIES_MIN_SPAN_PX = 300; // less room to run than this and there are no zoomies
const ZOOMIES_MIN_SPRINT_PX = 200;
const ZOOMIES_MAX_LEGS = 10;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const isPoint = (p) => !!p && Number.isFinite(p.x) && Number.isFinite(p.y);

// Feet placed below a ledge's edge by a share of the pet's visible height.
function hideFeet(ledge, x, height, fraction) {
  return { x, y: ledge.y + Math.round(height * fraction) };
}

// The rectangles of every window from the topmost (the list's first) down to and including the hiding one.
function coverRects(windowsTopFirst, hidingId) {
  const out = [];
  for (const w of windowsTopFirst || []) {
    out.push({ x: w.x, y: w.y, width: w.width, height: w.height });
    if (w.id === hidingId) return out;
  }
  return [];
}

// Disjoint rectangles with the same union as the given ones. The renderer draws the pet outside the union with an even-odd
// path, where a point under two overlapping rectangles would be crossed twice and drawn: windows overlap all the time.
function unionRects(rects) {
  const xs = [...new Set(rects.flatMap((r) => [r.x, r.x + r.w]))].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < xs.length - 1; i++) {
    const x0 = xs[i];
    const x1 = xs[i + 1];
    const spans = rects.filter((r) => r.x < x1 && r.x + r.w > x0).map((r) => [r.y, r.y + r.h]).sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const s of spans) {
      const last = merged[merged.length - 1];
      if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]);
      else merged.push([s[0], s[1]]);
    }
    for (const [y0, y1] of merged) {
      const left = out.find((o) => o.x + o.w === x0 && o.y === y0 && o.y + o.h === y1);
      if (left) left.w = x1 - left.x;
      else out.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    }
  }
  return out;
}

// The covers that touch the pet window, relative to it and clamped to it, as disjoint { x, y, w, h }.
function clipRects(covers, bounds) {
  const out = [];
  for (const c of covers || []) {
    if (!c || ![c.x, c.y, c.width, c.height].every(Number.isFinite) || c.width <= 0 || c.height <= 0) continue;
    const left = Math.max(c.x, bounds.x) - bounds.x;
    const top = Math.max(c.y, bounds.y) - bounds.y;
    const right = Math.min(c.x + c.width, bounds.x + bounds.width) - bounds.x;
    const bottom = Math.min(c.y + c.height, bounds.y + bounds.height) - bounds.y;
    if (right > left && bottom > top) out.push({ x: left, y: top, w: right - left, h: bottom - top });
  }
  return unionRects(out);
}

// The cursor is within radius of the rectangle that shows ({ left, right, top, bottom }).
function foundBy(cursor, visible, radius = FOUND_RADIUS_PX) {
  if (!isPoint(cursor) || !visible) return false;
  const dx = Math.max(visible.left - cursor.x, 0, cursor.x - visible.right);
  const dy = Math.max(visible.top - cursor.y, 0, cursor.y - visible.bottom);
  return Math.hypot(dx, dy) <= radius;
}

function sameLedge(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  return a.kind === b.kind && a.windowId === b.windowId && a.displayIndex === b.displayIndex && a.left === b.left && a.right === b.right && Math.abs(a.y - b.y) <= 2;
}

// Jumps from where the pet stands to a target ledge: climbs by the planner's reach rule and drops to the ledge below,
// at most three hops, landing at the point of each ledge nearest to where the pet jumped from. [] when it already
// stands on the target, null when it cannot get there.
function routeTo({ from, ledges, target, halfWidth }) {
  const start = ledgeAt(ledges, from.x, from.y);
  if (sameLedge(start, target)) return [];
  const queue = [{ ledge: start, at: { x: from.x, y: from.y }, path: [] }];
  const seen = [start];
  const land = (l, x, y) => ({ x: clamp(x, l.left + halfWidth, l.right - halfWidth), y });
  while (queue.length) {
    const node = queue.shift();
    if (node.path.length >= MAX_HOPS) continue;
    const next = [];
    for (const l of ledges) {
      if (l.kind !== "window" || l.right - l.left < halfWidth * 2) continue;
      if (!(l.y < node.at.y - 20 && node.at.y - l.y <= REACH_Y)) continue;
      const gap = node.at.x >= l.left && node.at.x <= l.right ? 0 : Math.min(Math.abs(l.left - node.at.x), Math.abs(l.right - node.at.x));
      if (gap <= REACH_X) next.push(l);
    }
    const below = ledgeBelow(ledges, node.at.x, node.at.y);
    if (below && below.right - below.left >= halfWidth * 2) next.push(below);
    for (const l of next) {
      if (sameLedge(l, node.ledge) || seen.some((s) => sameLedge(s, l))) continue;
      seen.push(l);
      const to = land(l, node.at.x, l.y);
      const path = [...node.path, { to, ledge: l }];
      if (sameLedge(l, target)) return path;
      queue.push({ ledge: l, at: to, path });
    }
  }
  return null;
}

// A stable window top the pet can reach, wide enough to tuck behind, with a spot on it away from the cursor.
function pickHidingSpot({ ledges, from, halfWidth, height, cursor = null, random }) {
  const stable = (ledges || []).filter((l) => l.stable !== false);
  const pool = stable.filter((l) => l.kind === "window" && l.right - l.left >= halfWidth * 2 + MIN_WINDOW_SLACK_PX);
  const clear = (x, y) => !nearCursor({ x, y }, halfWidth, height, cursor, CURSOR_PLAN_MARGIN_PX);
  while (pool.length) {
    const ledge = pool.splice(Math.floor(random() * pool.length), 1)[0];
    const route = routeTo({ from, ledges: stable, target: ledge, halfWidth });
    if (!route) continue;
    const lo = ledge.left + halfWidth;
    const hi = ledge.right - halfWidth;
    let x = null;
    for (let i = 0; i < 12 && x === null; i++) {
      const c = lo + random() * (hi - lo);
      if (clear(c, ledge.y)) x = c;
    }
    for (let c = lo; c <= hi && x === null; c += 20) if (clear(c, ledge.y)) x = c;
    if (x === null) continue;
    return { ledge, x: Math.round(x), route };
  }
  return null;
}

// Runs back and forth along one ledge for 6-10 s, ending where it began. { legs, ms } or null when there is no room.
function planZoomies({ ledge, at, halfWidth, random, maxMs = ZOOMIES_MAX_MS }) {
  const lo = ledge.left + halfWidth;
  const hi = ledge.right - halfWidth;
  if (!(hi - lo >= ZOOMIES_MIN_SPAN_PX)) return null;
  const startX = clamp(at.x, lo, hi);
  const sprint = (a, b) => (Math.abs(a - b) / RUN_PX_PER_S) * 1000;
  const leg = (x) => ({ type: "run", gait: "run", to: { x: Math.round(x), y: ledge.y } });
  const finish = (xs) => {
    let cur = startX;
    let ms = 0;
    for (const x of [...xs, startX]) { ms += sprint(cur, x); cur = x; }
    return { xs: [...xs, startX], ms };
  };
  const build = (xs) => { const r = finish(xs); return { legs: r.xs.map(leg), ms: Math.round(r.ms) }; };
  for (let attempt = 0; attempt < 25; attempt++) {
    const xs = [];
    let cur = startX;
    let total = 0;
    while (xs.length < ZOOMIES_MAX_LEGS - 1) {
      let p = lo + random() * (hi - lo);
      if (Math.abs(p - cur) < ZOOMIES_MIN_SPRINT_PX) p = cur - lo > hi - cur ? lo : hi;
      xs.push(p);
      total += sprint(cur, p);
      cur = p;
      if (total + sprint(cur, startX) >= ZOOMIES_MIN_MS && xs.length >= 2) break;
    }
    const r = finish(xs);
    if (r.ms >= ZOOMIES_MIN_MS && r.ms <= maxMs && r.xs.length >= 3) return { legs: r.xs.map(leg), ms: Math.round(r.ms) };
  }
  // A short back and forth in the middle of the ledge always totals in range.
  const w = Math.min(hi - lo, 500);
  const a = clamp(startX - w / 2, lo, hi - w);
  const b = a + w;
  const xs = [];
  let cur = startX;
  while (xs.length < ZOOMIES_MAX_LEGS - 1) {
    const p = cur - a > b - cur ? a : b;
    xs.push(p);
    cur = p;
    if (finish(xs).ms >= ZOOMIES_MIN_MS) break;
  }
  return build(xs);
}

// Degrees clockwise from up (0..360) from one point to another: what resolveMotionFile(theme, "look", { angle }) takes.
function lookAngle(from, to) {
  const a = (Math.atan2(to.x - from.x, -(to.y - from.y)) * 180) / Math.PI;
  return (a + 360) % 360;
}

module.exports = {
  HIDE_MIN_MS, HIDE_MAX_MS, PEEK_MIN_MS, PEEK_MAX_MS, PEEK_HOLD_MS, FOUND_RADIUS_PX, FOUND_POLL_MS, TUCK_FRACTION, PEEK_FRACTION, LOOK_RADIUS_PX,
  hideFeet, coverRects, clipRects, foundBy, routeTo, pickHidingSpot, planZoomies, lookAngle,
};
