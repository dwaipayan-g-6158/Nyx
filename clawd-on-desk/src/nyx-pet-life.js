"use strict";

// Nyx pet life: the pet lives on the screen. It has a home (where the owner
// last dropped it), takes short trips while the owner is quiet (walks, runs,
// jumps onto window tops, sits, looks around, visits another monitor, waves)
// and always comes back home. The moment the owner is busy (typing, a call,
// a fullscreen app, an agent at work) it heads home and stays there.
//
// main.js wires it (deps below). Movement goes through deps.moveWindow, the
// same path roam.js and the radial hop use; art goes through deps.showMotion
// (the "roam" visual state with the movement file) and deps.endMotion.
//
// Pure planning helpers are exported for tests; createPetLife owns timers.

const { isOuterEdge, insideScreen, workAreaContaining, SEAM_GAP_PX, computeLedges, ledgeAt, ledgeBelow, createTerrainTracker } = require("./nyx-pet-world");
const { nearCursor, CURSOR_PLAN_MARGIN_PX, CURSOR_YIELD_MARGIN_PX } = require("./nyx-pet-rescue");
const { tiredFeet } = require("./nyx-pet-tired");
const PET_ROUND_GAP_MS = 48 * 3600 * 1000; // a pet-started round at most this often
const PET_ROUND_CHANCE = 0.2; // of the trips it would start while the setting is on and the gap has passed
const REQUEST_RETRY_MS = 250; // a refused Find me request is tried again this often...
const REQUEST_TRIES = 8; // ...this many times
const ROUND_SETTLE_MS = 250; // a window listed for the first time settles after 200 ms (nyx-pet-world.js STABLE_MS)
const ZOOMIES_FROM_HOUR = 18; // zoomies in the evening: from 18:00 up to, not including, 22:00
const ZOOMIES_TO_HOUR = 22;
const LOOK_STOP_PX = 360; // looking starts inside LOOK_RADIUS_PX (300) and stops beyond this: no flicker at the edge
const { HIDE_MIN_MS, HIDE_MAX_MS, PEEK_MIN_MS, PEEK_MAX_MS, PEEK_HOLD_MS, FOUND_POLL_MS, TUCK_FRACTION, PEEK_FRACTION, LOOK_RADIUS_PX, hideFeet, coverRects, clipRects, foundBy, pickHidingSpot, planZoomies, lookAngle } = require("./nyx-pet-play");

const LIVELINESS = Object.freeze({
  calm: { quietMs: 90000, tripMinMs: 180000, tripMaxMs: 360000, minLegs: 1, maxLegs: 2, visitChance: 0.1 },
  playful: { quietMs: 30000, tripMinMs: 60000, tripMaxMs: 120000, minLegs: 1, maxLegs: 3, visitChance: 0.2 },
  hyper: { quietMs: 8000, tripMinMs: 12000, tripMaxMs: 30000, minLegs: 2, maxLegs: 4, visitChance: 0.3 },
});
const WORKING_GAP = 2; // trips come this many times further apart while an agent works
const WALK_PX_PER_S = 90;
const RUN_PX_PER_S = 260;
// Four gaits from the same two rows of art: walk and trot show the walk row, scamper and run the run row.
const GAIT_PX_PER_S = Object.freeze({ walk: WALK_PX_PER_S, trot: 150, scamper: 210, run: RUN_PX_PER_S });
// Windows fires a 16 ms timer after about 31 ms (30 frames a second); an 8 ms one comes about every 16.4 ms. The host's
// clock (nyx-pet-clock.js) takes a wait of exactly this length for "the next screen refresh".
const { FRAME_MS } = require("./nyx-pet-clock");
const SEEN_MS = 650; // a pose on screen this long has been seen (the shortest card is 700 ms)
const FIDGET_REST_MS = 5000; // beside a working agent the working pose holds this long, then another pose has its turn
const FIDGET_REST_SPREAD_MS = 3000;
const HOME_LEAP_PX = 900; // from further away than this the pet leaps home every other time, not to be seen only running
const STROLL_MAX_PX = 800; // the furthest a stroll goes; a dash crosses the whole ledge
const RAMP_MS = 220; // a walk takes this long to reach its speed, and as long to stop
const BRAIN_MS = 500;
const PERCH_CHECK_MS = 1500;
const TERRAIN_POLL_MS = 250; // how often the windows are read while a leg depends on them
const GRACE_MS = 1200; // a window that is snapping, resizing or opening gets this long to settle before the pet steps off
const GRACE_STEP_MS = 200;
const REFUSE_HOLD_MS = 1500; // a jump at a vanished target becomes a look this long
const HOME_CHECK_MS = 1000; // how often a home on a window top is checked against that window
const TERRAIN_POLL_SLOW_MS = 500; // the poll rate once reading the windows has become slow
const PROBE_SLOW_MS = 3; // p95 of the window read above which the poll rate halves
const PROBE_FAST_MS = 1.5; // p95 below which it recovers
const PROBE_SAMPLES = 64;
const PROBE_MIN_SAMPLES = 16;
const PROGRESS_PX = 8; // a walk home must close at least this much distance within stallMs
const RUNG4_GAP_MS = 10000; // placing the pet at home is the last resort: not again within this
// The watchdog: caps on a trip and on a walk home, and how long a walk home may make no progress.
const WATCHDOG = Object.freeze({ tripCapMs: 180000, homingCapMs: 60000, stallMs: 5000 });
const HOME_TOLERANCE_PX = 6;
const GRAB_FRACTION = 0.5; // a dropped pet steps up onto an edge at most this share of its height above its feet
// Riding a dragged window (setting nyxPetRideWindows): windows are read every 33 ms while the pet is carried, and the
// ride ends once the window has stood still for 400 ms (or after two minutes: no ride goes on for ever).
const RIDE_POLL_MS = 33;
const RIDE_STABLE_MS = 400;
const RIDE_FEED_MS = 100; // once the window has stood still this long, the terrain tracker is shown its final rect
const RIDE_MAX_MS = 120000;
const RIDE_CATCH_UP = 0.5; // each 33 ms step the pet closes this share of the distance it trails the window by
// A rare slip on a window edge: 3 % of the walks that end within 80 px of a window end, never for a calm pet, at most
// one every 10 minutes and two an hour. The pet stumbles to 40 px from the edge, leans, topples, falls to the ledge
// below, lands and shakes it off (the failed art, at most 1.4 s), then walks home.
const EDGE_ZONE_PX = 80;
const MISSTEP_CHANCE = 0.03;
const MISSTEP_EDGE_PX = 40;
const MISSTEP_LEAN_DEG = 14;
const MISSTEP_LEAN_MS = 250;
const MISSTEP_TOPPLE_DEG = 40;
const MISSTEP_TOPPLE_MS = 200;
const MISSTEP_MAX_MS = 1400;
const MISSTEP_GAP_MS = 10 * 60000;
const MISSTEP_HOUR_MS = 60 * 60000;
const MISSTEP_PER_HOUR = 2;
// What a trip is for, rotated per trip (no random draw): explore is the unbiased plan, watch climbs to a window top
// and sits at its corner, rest goes to a corner for a long sit, window climbs the topmost window.
const PURPOSES = Object.freeze({
  calm: ["rest", "watch"],
  playful: ["explore", "watch", "rest", "window"],
  hyper: ["explore", "window", "explore", "watch"],
});
// Effects on the pet's body (src/nyx-pet-fx.js): squash before and after a jump, a lean when a run stops, a fade
// when the watchdog places the pet. They need no art, so they work on every pet.
const WINDUP_MS_MIN = 120;
const WINDUP_MS_MAX = 250;
const LAND_MS = 420;
const WADDLE_PX = 40; // what a left and a right step of a rocking pet cover together
const STOP_LEAN_MS = 260;
const STOP_LEAN_DEG = 8;
const FADE_MS = 125;
const SLUMP_MS = 1400;
const TIRED_RUN_PX = 3000; // a tired pet walks, unless its spot is further away than this
const MIN_STROLL_PX = 120;
const JUMP_REACH_X = 700;
const JUMP_REACH_Y = 520;
// Look angles, clockwise from up (see nyx-pet-motion lookDirection).
const LOOK_ANGLES = Object.freeze({ up: 0, upRight: 45, right: 90, downRight: 135, down: 180, downLeft: 225, left: 270, upLeft: 315 });
// During a longer sit the pet glances around, one direction after another: down from a window top, up from a floor.
const GLANCES = Object.freeze({
  window: ["down", "left", "downRight", "right", "downLeft"],
  floor: ["up", "left", "upRight", "right", "upLeft"],
});
const GLANCE_MS = 1000;
const GLANCE_SIT_MS = 3000; // a shorter sit has none
const GLAD_MS = 10 * 60000; // how long after a break or a focus timer the happy art may come beside a working agent
// Side-by-side work areas share a seam when their edges meet within this and they overlap this much vertically.
const SEAM_TOUCH_PX = 2;
const SEAM_MIN_OVERLAP_PX = 100;
const SEAM_LOOK_MS = 600;

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

function livelinessOf(name) {
  return LIVELINESS[name] || LIVELINESS.playful;
}

// Where the feet are, and the window offset that puts them there.
// box is the visible pet rect in screen coords; without one the window is used.
function footFrame(bounds, box) {
  const b = box || { left: bounds.x, right: bounds.x + bounds.width, top: bounds.y, bottom: bounds.y + bounds.height };
  const cx = (b.left + b.right) / 2;
  return {
    feet: { x: cx, y: b.bottom },
    offsetX: bounds.x - cx,
    offsetY: bounds.y - b.bottom,
    halfWidth: Math.max(10, (b.right - b.left) / 2),
    // how far the window reaches past the visible pet: the room it needs from a shared screen edge
    seamGap: Math.max(SEAM_GAP_PX, b.left - bounds.x, bounds.x + bounds.width - b.right),
    height: Math.max(10, b.bottom - b.top),
  };
}

function windowForFeet(frame, feet) {
  return { x: Math.round(feet.x + frame.offsetX), y: Math.round(feet.y + frame.offsetY) };
}

// Share of the way done at share t of the time: speeds up, keeps one speed, slows down.
function cruise(t, ms) {
  const r = Math.min(0.5, RAMP_MS / ms);
  const v = 1 / (1 - r);
  if (t < r) return (v * t * t) / (2 * r);
  if (t > 1 - r) return 1 - (v * (1 - t) * (1 - t)) / (2 * r);
  return v * (t - r / 2);
}

function pickRandom(list, random) {
  return list.length ? list[Math.floor(random() * list.length) % list.length] : null;
}

function randomXOn(ledge, halfWidth, random) {
  const lo = ledge.left + halfWidth;
  const hi = ledge.right - halfWidth;
  if (hi <= lo) return (ledge.left + ledge.right) / 2;
  return lo + random() * (hi - lo);
}

// One trip: a list of legs from the feet position, ending with "home".
// Each leg is { type: "walk"|"run"|"jump"|"fall"|"sit"|"wave", to?, ms?, ledge? }.
// The vertical edge two work areas share, with the side of `from` it is on, or null when they do not meet
// (a gap, stacked, or barely overlapping), so a walk to it could cross empty space.
function seamBetween(from, to) {
  if (!from || !to) return null;
  const overlap = Math.min(from.y + from.height, to.y + to.height) - Math.max(from.y, to.y);
  if (overlap < SEAM_MIN_OVERLAP_PX) return null;
  if (Math.abs(from.x + from.width - to.x) <= SEAM_TOUCH_PX) return { x: from.x + from.width, side: "right" };
  if (Math.abs(to.x + to.width - from.x) <= SEAM_TOUCH_PX) return { x: from.x, side: "left" };
  return null;
}

// Remembers when the pet last slipped: false inside 10 minutes of the last, and false after two in the last hour.
function createMisstepLimiter(nowFn) {
  let times = [];
  return {
    allows() {
      const t = nowFn();
      times = times.filter((x) => t - x < MISSTEP_HOUR_MS);
      return times.length < MISSTEP_PER_HOUR && (!times.length || t - times[times.length - 1] >= MISSTEP_GAP_MS);
    },
    record() {
      times.push(nowFn());
    },
  };
}

// A walk or run that ends within 80 px of the end of a window top is an edge leg (side and the edge's x), where the
// pet might slip; legs on a floor never are.
function edgeMark(ledge, x) {
  if (!ledge || ledge.kind !== "window") return null;
  if (x - ledge.left <= EDGE_ZONE_PX) return { edge: "left", edgeX: ledge.left };
  if (ledge.right - x <= EDGE_ZONE_PX) return { edge: "right", edgeX: ledge.right };
  return null;
}

function planTrip({ feet, ledges, halfWidth, height = 100, cursor = null, random = Math.random, liveliness = "playful", reducedMotion = false, displayCount = 1, workAreas = [], purpose = "explore", seamGap = SEAM_GAP_PX }) {
  const cfg = livelinessOf(liveliness);
  const legs = [];
  // A purposeful trip trots, an excitable pet scampers, otherwise the pet strolls.
  const strollGait = purpose === "window" ? "trot" : liveliness === "hyper" ? "scamper" : "walk";
  const topWindow = ledges.find((l) => l.kind === "window") || null; // windows arrive topmost first
  let at = { ...feet };
  let ledge = ledgeAt(ledges, at.x, at.y) || null;
  const count = cfg.minLegs + Math.floor(random() * (cfg.maxLegs - cfg.minLegs + 1));
  // The pet never chooses a spot by the cursor: a leg that would land there is skipped.
  const clear = (p) => !nearCursor(p, halfWidth, height, cursor, CURSOR_PLAN_MARGIN_PX);

  for (let i = 0; i < count; i++) {
    const options = [];
    if (ledge && ledge.right - ledge.left > halfWidth * 2 + MIN_STROLL_PX) options.push("stroll", "stroll");
    if (ledge && !reducedMotion && ledge.right - ledge.left > halfWidth * 2 + 300) options.push("dash");
    const reachable = reducedMotion ? [] : ledges.filter((l) => l !== ledge
      && l.kind === "window"
      && l.y < at.y - 20 && at.y - l.y <= JUMP_REACH_Y
      && Math.min(Math.abs(l.left - at.x), Math.abs(l.right - at.x), (at.x >= l.left && at.x <= l.right) ? 0 : Infinity) <= JUMP_REACH_X);
    if (reachable.length) options.push("climb", "climb");
    if ((!ledge || ledge.kind === "window") && !reducedMotion && ledgeBelow(ledges, at.x, at.y)) options.push("drop");
    const otherFloors = ledges.filter((l) => l.kind === "floor" && ledge && l.displayIndex !== ledge.displayIndex);
    if (!reducedMotion && displayCount > 1 && otherFloors.length && random() < cfg.visitChance) options.push("visit");
    // Sit in a corner of the ledge (a window top or the screen floor), looking out.
    if (ledge && ledge.right - ledge.left > halfWidth * 2 + MIN_STROLL_PX) options.push("corner");
    // Peek past an outer screen edge from the floor, then come back.
    const wa = ledge && ledge.kind === "floor" ? workAreas[ledge.displayIndex] : null;
    const peekSides = wa && !reducedMotion ? ["left", "right"].filter((side) => isOuterEdge(wa, side, workAreas)
      && Math.abs((side === "left" ? ledge.left : ledge.right) - (side === "left" ? wa.x : wa.x + wa.width)) <= 2) : [];
    if (peekSides.length) options.push("peek");
    // A purpose steers the first leg (and weights the rest) without adding a draw to the explore path.
    let pick;
    let forcedTarget = null;
    if (i === 0 && purpose === "watch" && reachable.length) pick = "climb";
    else if (i === 0 && purpose === "window" && topWindow && reachable.includes(topWindow)) { pick = "climb"; forcedTarget = topWindow; }
    else if (i === 0 && purpose === "rest" && options.includes("corner")) pick = "corner";
    else {
      if (purpose === "watch" && ledge && ledge.kind === "window" && options.includes("corner")) options.push("corner", "corner", "corner");
      pick = pickRandom(options, random);
    }
    if (!pick) break;

    if (pick === "stroll" || pick === "dash") {
      let x = Math.min(at.x + STROLL_MAX_PX, Math.max(at.x - STROLL_MAX_PX, randomXOn(ledge, halfWidth, random)));
      if (pick === "dash") x = Math.abs(ledge.left + halfWidth - at.x) > Math.abs(ledge.right - halfWidth - at.x) ? ledge.left + halfWidth : ledge.right - halfWidth;
      if (Math.abs(x - at.x) < MIN_STROLL_PX && pick === "stroll") continue;
      if (!clear({ x, y: ledge.y })) continue;
      at = { x, y: ledge.y };
      legs.push({ type: pick === "dash" ? "run" : "walk", gait: pick === "dash" ? "run" : strollGait, to: { ...at }, ...edgeMark(ledge, x) });
    } else if (pick === "climb") {
      const target = forcedTarget || pickRandom(reachable, random);
      const spot = { x: randomXOn(target, halfWidth, random), y: target.y };
      if (!clear(spot)) continue;
      at = spot;
      ledge = target;
      legs.push({ type: "jump", to: { ...at }, ledge: target });
    } else if (pick === "drop") {
      const below = ledgeBelow(ledges, at.x, at.y);
      if (!below || !clear({ x: at.x, y: below.y })) continue;
      at = { x: at.x, y: below.y };
      ledge = below;
      legs.push({ type: "fall", to: { ...at }, ledge: below });
    } else if (pick === "corner") {
      const side = Math.abs(ledge.left - at.x) < Math.abs(ledge.right - at.x) ? "left" : "right";
      const x = side === "left" ? ledge.left + halfWidth : ledge.right - halfWidth;
      if (!clear({ x, y: ledge.y })) continue;
      if (Math.abs(x - at.x) >= MIN_STROLL_PX / 2) {
        const far = Math.abs(x - at.x) > 600 && !reducedMotion;
        legs.push({ type: far ? "run" : "walk", gait: far ? "run" : "walk", to: { x, y: ledge.y }, ...edgeMark(ledge, x) });
      }
      at = { x, y: ledge.y };
      legs.push({ type: "sit", ms: (purpose === "rest" ? 6000 : 3000) + Math.floor(random() * (purpose === "rest" ? 5000 : 4000)), ledge, look: side === "left" ? "upLeft" : "upRight" });
      continue;
    } else if (pick === "peek") {
      const side = pickRandom(peekSides, random);
      const edgeX = side === "left" ? ledge.left : ledge.right;
      const inX = side === "left" ? edgeX + halfWidth : edgeX - halfWidth;
      // Center past the edge by a fifth of the pet: about 60 % stays on screen.
      const outX = side === "left" ? edgeX + halfWidth * 0.2 : edgeX - halfWidth * 0.2;
      if (!clear({ x: outX, y: ledge.y }) || !clear({ x: inX, y: ledge.y })) continue;
      if (Math.abs(inX - at.x) >= 2) legs.push({ type: "walk", to: { x: inX, y: ledge.y } });
      legs.push({ type: "peek", to: { x: outX, y: ledge.y }, back: { x: inX, y: ledge.y }, ms: 1500 + Math.floor(random() * 2000) });
      at = { x: inX, y: ledge.y };
      continue;
    } else if (pick === "visit") {
      const target = pickRandom(otherFloors, random);
      const spot = { x: randomXOn(target, halfWidth, random), y: target.y }; // drawn either way: seeded plans keep their sequence
      // From a floor next to a touching monitor the pet walks to the seam, looks over and hops; otherwise it leaps.
      const seam = ledge.kind === "floor" ? seamBetween(workAreas[ledge.displayIndex], workAreas[target.displayIndex]) : null;
      const dir = seam && seam.side === "right" ? 1 : -1;
      const stand = seam ? { x: seam.x - dir * (halfWidth + seamGap), y: ledge.y } : null;
      const land = seam ? { x: seam.x + dir * (halfWidth + seamGap), y: target.y } : null;
      const fits = seam && stand.x >= ledge.left + halfWidth - SEAM_TOUCH_PX && stand.x <= ledge.right - halfWidth + SEAM_TOUCH_PX
        && land.x >= target.left + halfWidth - SEAM_TOUCH_PX && land.x <= target.right - halfWidth + SEAM_TOUCH_PX;
      if (fits) {
        if (!clear(stand) || !clear(land)) continue;
        if (Math.abs(stand.x - at.x) >= 2) legs.push({ type: "walk", gait: strollGait, to: stand });
        legs.push({ type: "sit", ms: SEAM_LOOK_MS, ledge, look: seam.side });
        legs.push({ type: "jump", to: { ...land }, ledge: target });
        at = land;
        ledge = target;
      } else {
        if (!clear(spot)) continue;
        at = spot;
        ledge = target;
        legs.push({ type: "jump", to: { ...at }, ledge: target, long: true });
      }
    }
    legs.push({ type: "sit", ms: 3000 + Math.floor(random() * 4500), ledge });
  }
  legs.push({ type: "home" });
  return legs;
}

function createPetLife(deps) {
  const random = deps.random || Math.random;
  const now = deps.now || Date.now;
  const setTimeoutFn = deps.setTimeout || setTimeout;
  const clearTimeoutFn = deps.clearTimeout || clearTimeout;
  const setIntervalFn = deps.setInterval || setInterval;
  const clearIntervalFn = deps.clearInterval || clearInterval;
  const log = deps.log || (() => {});

  let enabled = false;
  let brainTimer = null;
  let trip = null; // { token }
  let homing = null; // { token }
  let nextTripAt = 0;
  let nextFidgetAt = 0;
  let lastLevel = "present";
  let waveOwed = false;
  let moving = false;
  let homeOnWindow; // undefined: not read yet; false: home is a floor or mid-air; true: home is a window top
  let homeWindowId = null; // the window a home on a window top sits on
  let lastRestSpot = null; // where and on what the last "resting" log line put the pet
  let pendingRestSpot = null;
  let lastWaitLine = null;
  let homeCheckAt = 0;
  let lastSeen = null; // where life last saw or put the window; any other position was a move by someone else
  const tracker = createTerrainTracker();
  const wd = { ...WATCHDOG, ...(deps.watchdog || {}) };
  const hrNow = deps.hrNow || (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));
  let pollMs = TERRAIN_POLL_MS;
  const probeTimes = [];
  let ladderStep = 0;
  let tripCount = 0; // rotates the trip purpose
  let longWaysHome = 0;
  const glances = { window: 0, floor: 0 }; // rotate the directions of a glance (no random draw)
  let gladUntil = -Infinity;
  const missteps = createMisstepLimiter(now);
  const fxState = { held: false, faded: false, clipped: false }; // a squash or topple held on the pet, the pet faded out, or clipped behind windows
  let roundActive = false; // a round of hide and seek, from its acceptance until its tail has run
  let lastPetRoundAt = -Infinity; // when the pet last started a round itself (the owner's rounds do not count)
  let requestTimer = null; // a Find me request waiting to be tried again
  let lookFile = null; // the look art the pet shows toward the cursor now (null: not looking)
  let zoomiesDay = null; // the calendar day the pet last had its zoomies (in memory: a restart forgets it)
  let zoomiesOwed = false;
  let held = false; // the owner has hold of the pet
  let settleOwed = false; // the pet was just placed (or switched on): check it stands on something // the owner came back from away and the pet has not had its zoomies for it yet
  const hideState = { covers: [], sentKey: null, inputIgnored: false };
  let lastRung4At = -Infinity;
  let progress = null; // { best, at }: the closest the walk home has been to home, and when
  const stats = { rescues: 0, refusals: 0, ladder: [0, 0, 0, 0], polls: 0, rides: 0, rounds: 0, zoomies: 0 };
  let still = false; // the focus timer runs: no trips
  // The owner turned down two breaks (setTired). spot is a home for as long as that lasts, on the floor near point; null
  // before it is chosen, for a pinned pet and once the owner has dropped the pet somewhere: those are tired at home.
  let tired = { on: false, point: null, spot: null, dropped: false };
  let pose = null; // the tired art on screen: { art, step, until }
  let reactUntil = 0; // the owner poked the tired pet: its reaction has the screen until then
  let homeRide = null; // the window a home on a window top sits on, as last seen settled: { id, rect }
  let terrainAt = -Infinity;
  let terrainWindows = [];

  function call(name, ...args) {
    try {
      return typeof deps[name] === "function" ? deps[name](...args) : undefined;
    } catch (err) {
      log(`pet life: ${name} failed: ${err && err.message}`);
      return undefined;
    }
  }

  function cfg() {
    return livelinessOf(call("liveliness"));
  }

  function frame() {
    const bounds = call("getBounds");
    if (!bounds) return null;
    return footFrame(bounds, call("getVisibleBox", bounds));
  }

  // Where the pet belongs: the saved home, or a tired pet's spot. The spot is saved as home only when the owner pins the
  // pet there (keepSpot); a pet the owner drops while it is tired is at home where it was dropped (onDragEnd).
  function readHome() {
    return tired.spot || call("getHome");
  }

  function writeHome(h) {
    if (tired.spot) tired.spot = { x: h.x, y: h.y };
    else call("setHome", h);
  }

  function home() {
    const h = readHome();
    if (h && Number.isFinite(h.x) && Number.isFinite(h.y)) return h;
    const b = call("getBounds");
    return b ? { x: b.x, y: b.y } : null;
  }

  function atHome() {
    const b = call("getBounds");
    const h = home();
    return !!(b && h && Math.abs(b.x - h.x) <= HOME_TOLERANCE_PX && Math.abs(b.y - h.y) <= HOME_TOLERANCE_PX);
  }

  function activity() {
    const a = call("getActivity") || {};
    return { level: a.level || "present", idleMs: Number.isFinite(a.idleMs) ? a.idleMs : 0 };
  }

  // The windows as the last poll saw them (each with a stable flag), polled again at most every TERRAIN_POLL_MS
  // unless forced: a leg reads them every frame of its guard, the window list costs a native call.
  function readWindows(force) {
    const t = now();
    if (force || t - terrainAt >= pollMs) {
      const t0 = hrNow();
      const listed = call("listWindows") || [];
      recordProbe(hrNow() - t0);
      terrainWindows = tracker.observe(listed, t);
      terrainAt = t;
      stats.polls++;
    }
    return terrainWindows;
  }

  // One window's rect by its handle: a direct call when the host offers one (the ride reads it every 33 ms), else the
  // window list. null when the window is gone (closed, minimized, hidden or cloaked).
  function readRect(id) {
    if (typeof deps.getWindowRect === "function") {
      const r = call("getWindowRect", id);
      if (r === null) return null;
      if (r && [r.x, r.y, r.width, r.height].every(Number.isFinite)) return r;
    }
    return readWindows(true).find((x) => x.id === id) || null;
  }

  function probeP95() {
    if (!probeTimes.length) return null;
    const sorted = [...probeTimes].sort((a, b) => a - b);
    return sorted[Math.floor(0.95 * (sorted.length - 1))];
  }

  // Reading the windows is a native call of unknown cost: when it gets slow the poll rate halves, when it is fast again it recovers.
  function recordProbe(ms) {
    probeTimes.push(Number.isFinite(ms) ? ms : 0);
    if (probeTimes.length > PROBE_SAMPLES) probeTimes.shift();
    if (probeTimes.length < PROBE_MIN_SAMPLES) return;
    const p95 = probeP95();
    if (p95 > PROBE_SLOW_MS && pollMs !== TERRAIN_POLL_SLOW_MS) {
      pollMs = TERRAIN_POLL_SLOW_MS;
      log(`pet life: reading the windows is slow (p95 ${p95.toFixed(1)} ms), polling at ${1000 / pollMs} Hz`);
    } else if (p95 < PROBE_FAST_MS && pollMs !== TERRAIN_POLL_MS) {
      pollMs = TERRAIN_POLL_MS;
      log("pet life: reading the windows is fast again, polling at 4 Hz");
    }
  }

  function ledges(f, force) {
    return computeLedges({
      workAreas: call("getWorkAreas") || [],
      windows: readWindows(force),
      petHeight: f ? f.height : 100,
      minWidth: f ? f.halfWidth * 2 : 80,
      seamGap: f ? f.seamGap : undefined,
    });
  }

  // The size every frame of a move sets. Never the window's own read-back size: on a fractionally scaled
  // display (150 %) the host reads a size back rounded outward, so re-applying it grew the pet a pixel or two
  // per frame (162 px -> 180 px in one ring hop). A drag sets a fixed size the same way.
  function petSize() {
    const given = call("getPetSize");
    if (given && Number.isFinite(given.width) && Number.isFinite(given.height) && given.width > 0 && given.height > 0) {
      return { width: given.width, height: given.height };
    }
    const b = call("getBounds");
    return b ? { width: b.width, height: b.height } : null;
  }

  // Moves the window from where it is to (x, y) over ms. path(t) bends it
  // (an arc for a jump, gravity for a fall). Resolves false when cancelled
  // or when guard() turns false on a frame.
  function moveWindow(x, y, size) {
    call("moveWindow", x, y, size || undefined);
    lastSeen = { x, y };
    if (fxState.clipped) refreshClip(x, y, size);
  }

  // The highest the window may go: an arc must not carry the visible pet above the top of the screen it is on. The
  // window may already be higher than that at either end (a window top near the screen top), and it keeps that.
  function arcCeiling(start, to) {
    const f = frame();
    const areas = call("getWorkAreas") || [];
    if (!f || !areas.length) return -Infinity;
    const topAt = (x) => {
      const cx = x - f.offsetX;
      const a = areas.find((w) => cx >= w.x && cx < w.x + w.width) || areas[0];
      return a.y;
    };
    const limit = Math.max(topAt(start.x), topAt(to.x)) + f.offsetY + f.height;
    return Math.min(limit, start.y, to.y);
  }

  function glide(token, to, ms, { arc = 0, gravity = false, guard = null } = {}) {
    return new Promise((resolve) => {
      const start = call("getBounds");
      if (!start || token.cancelled || ![start.x, start.y, to.x, to.y].every(Number.isFinite)) return resolve(false);
      if (!token.size) token.size = petSize(); // one size for the whole trip or walk home
      const t0 = now();
      const duration = Math.max(FRAME_MS, ms);
      const ceiling = arc ? arcCeiling(start, to) : -Infinity;
      moving = true;
      const done = (ok) => {
        moving = false;
        token.settle = null;
        resolve(ok);
      };
      token.settle = done; // cancel() settles a glide whose next frame it cleared
      const step = () => {
        if (token.cancelled || (guard && !guard())) return done(false);
        const t = clamp((now() - t0) / duration, 0, 1);
        const e = gravity ? t * t : arc ? t : cruise(t, duration);
        const x = start.x + (to.x - start.x) * e;
        const y = Math.max(ceiling, start.y + (to.y - start.y) * e - (arc ? 4 * arc * t * (1 - t) : 0));
        moveWindow(Math.round(x), Math.round(y), token.size);
        if (t >= 1) return done(true);
        token.timer = setTimeoutFn(step, FRAME_MS);
      };
      step();
    });
  }

  function wait(token, ms, check) {
    return new Promise((resolve) => {
      if (token.cancelled) return resolve(false);
      const end = now() + ms;
      const done = (ok) => {
        token.settle = null;
        resolve(ok);
      };
      token.settle = done;
      const interval = check ? pollMs : PERCH_CHECK_MS;
      const tickWait = () => {
        if (token.cancelled) return done(false);
        if (check && check() === false) return done(false);
        if (now() >= end) return done(true);
        token.timer = setTimeoutFn(tickWait, Math.min(interval, end - now()));
      };
      token.timer = setTimeoutFn(tickWait, Math.min(interval, ms));
    });
  }

  // Effects are sent only when the pet may animate and reduced motion is off, one payload per effect.
  function fxOn() {
    return typeof deps.playFx === "function" && call("reducedMotion") !== true && calmGuard();
  }

  function fx(payload) {
    if (!fxOn()) return false;
    if (["windup", "topple", "waddle", "sway", "rest"].includes(payload.kind)) fxState.held = true;
    else if (payload.kind === "land") fxState.held = false;
    else if (payload.kind === "fade") fxState.faded = payload.to < 1;
    call("playFx", payload);
    return true;
  }

  // A slip needs the effects channel (the lean and topple are the slip), motion allowed, and the limiter's leave.
  function mayMisstep() {
    return call("liveliness") !== "calm" && fxOn() && missteps.allows();
  }

  // A landing squash; when the effects cannot play now (reduced motion came on mid-flight) it still lets go of a held one.
  function fxLand() {
    if (!fx({ kind: "land", ms: LAND_MS })) return fxSettle();
    fx({ kind: "spark", name: "dust", ms: 150, at: "feet" });
  }

  // A walk or run rocks step by step for as long as it lasts; stepDone lets go once it has arrived.
  // Only for a theme that walks with its resting art: real walk art already steps.
  function stepping(travelMs, pxPerS) {
    const ms = travelMs + RAMP_MS; // the ramps cost time, so the speed in between is the gait's
    if (call("waddles") === true) fx({ kind: "waddle", ms, stepMs: Math.round((WADDLE_PX / pxPerS) * 1000) });
    return ms;
  }

  function stepDone(arrived) {
    if (arrived) fxState.held = false;
    return arrived;
  }

  function fxReset() {
    if (typeof deps.playFx !== "function") return;
    fxState.held = false;
    fxState.faded = false;
    fxState.clipped = false;
    hideState.covers = [];
    hideState.sentKey = null;
    call("playFx", { kind: "reset" });
  }

  // Whatever motion ended, no squash is left held, no fade and no clip left on the pet, and the input window listens again.
  function fxSettle() {
    if (fxState.held || fxState.faded || fxState.clipped) fxReset();
    releaseInput();
  }

  // The pet is drawn behind these window rectangles (screen coordinates, topmost first): the renderer clips it out of
  // them, relative to the pet window, and the clip follows the pet window whenever it moves. Not an effect that
  // reduced motion or busy gates: without it the pet would be drawn over the window it hides behind.
  function setCovers(covers) {
    hideState.covers = covers;
    fxState.clipped = true;
    hideState.sentKey = null;
    const b = call("getBounds");
    if (b) refreshClip(b.x, b.y, null);
  }

  function refreshClip(x, y, size) {
    const s = size || petSize();
    if (!s) return;
    const rects = clipRects(hideState.covers, { x, y, width: s.width, height: s.height });
    const key = JSON.stringify(rects);
    if (key === hideState.sentKey) return;
    hideState.sentKey = key;
    call("playFx", { kind: "clip", rects });
  }

  // While the pet is hidden the input window ignores the mouse, so it cannot swallow a click meant for the window.
  function ignoreInput() {
    if (hideState.inputIgnored) return;
    hideState.inputIgnored = true;
    call("setInputIgnored", true);
  }

  function releaseInput() {
    if (!hideState.inputIgnored) return;
    hideState.inputIgnored = false;
    call("setInputIgnored", false);
  }

  // Every pose goes through here. When the next one replaces it, or the motion ends, what was on screen is logged, and a
  // pose that was there long enough to be seen is reported to the deck (nyx-pet-deck.js), which deals the others again.
  let onScreen = null; // { file, since }

  function draw(file, quiet = false) {
    if (onScreen && onScreen.file === file) return void call("showMotion", file);
    drawn();
    onScreen = { file, since: now(), quiet };
    call("showMotion", file);
  }

  function drawn() {
    if (!onScreen) return;
    const { file, since, quiet } = onScreen;
    onScreen = null;
    const ms = now() - since;
    if (ms < SEEN_MS) return;
    call("shown", file);
    if (quiet) return; // tired poses: the log must not tell how long the owner went without a break
    log(`pet life: showed ${file} for ${(ms / 1000).toFixed(1)} s`);
  }

  // The tired pose, on the brain tick: the theme's yawn and doze in turn. Not held back by typing or a working agent, only
  // by an alert. Drawn when its turn comes, when something else had the screen, and when the theme changed: the host's
  // tiredArt gives the same object as long as the theme is the same.
  function holdPose() {
    const art = alerting() ? null : call("tiredArt");
    if (!art) return endPose();
    if (now() < reactUntil) return;
    if (pose && pose.art !== art) leavePose();
    if (!pose || call("getCurrentState") !== "roam") setPose({ art, step: 0, until: 0 });
    else if (art.steps.length > 1 && now() >= pose.until) pose.step = (pose.step + 1) % art.steps.length;
    else if (!reactUntil) return;
    reactUntil = 0;
    const step = art.steps[pose.step];
    pose.until = now() + step.ms;
    draw(step.file, true);
    if (!art.slump) return;
    fxState.held = true; // whatever takes over lets go of it
    call("playFx", { kind: "slump", ms: call("reducedMotion") === true ? 0 : SLUMP_MS });
  }

  // The input window hears whether the pose is up: a poke then gets its reaction, as over the resting art.
  function setPose(next) {
    if (!!next !== !!pose) call("tiredPose", !!next);
    pose = next;
  }

  // The renderer plays a click reaction for ms. A tired pet stands up for it and is drawn tired again afterwards.
  function onReaction(ms) {
    if (!enabled || !tired.on || !Number.isFinite(ms)) return;
    reactUntil = now() + ms;
    if (pose) fxSettle();
  }

  // Something else is about to be drawn.
  function leavePose() {
    if (!pose) return;
    setPose(null);
    fxSettle();
  }

  // Nothing else is: back to the resting art.
  function endPose() {
    if (!pose) return;
    setPose(null);
    finishMotion();
  }

  async function wakeUp(step) {
    const token = { cancelled: false, timer: null };
    trip = { token, startedAt: now(), waking: true };
    draw(step.file, true);
    await wait(token, step.ms, () => enabled && !alerting());
    if (trip && trip.token === token) trip = null;
    if (!(homing && homing.animate)) finishMotion();
  }

  function tiredSpot() {
    const f = frame();
    const feet = f && tiredFeet(f, tired.point, call("getWorkAreas") || []);
    return feet ? windowForFeet(f, feet) : null;
  }

  // The spot is chosen once, when the pet is free to go there: a chat or a permission bubble would be dragged along.
  function chooseSpot() {
    if (tired.spot || tired.dropped || alerting() || call("isAnchored") === true) return;
    tired.spot = tiredSpot();
    if (tired.spot) homeOnWindow = undefined;
  }

  // Pinned while it is tired beside the pointer: that is where the owner stuck it, so it is saved as its home.
  function keepSpot() {
    const { spot } = tired;
    tired = { ...tired, spot: null, dropped: true };
    writeHome(spot);
  }

  // The owner turned down two breaks: until they rest, the pet looks tired near point, where the pointer was. Remembered,
  // with nothing drawn, while pet life is off. Saying it again changes nothing.
  function setTired(on, point) {
    if (!!on === tired.on) return;
    if (on) {
      tired = { on: true, point: point || null, spot: null, dropped: false };
      call("modeChanged");
      return;
    }
    const { spot } = tired;
    const wake = pose && pose.art.wake;
    if (spot) homeOnWindow = undefined;
    if (spot && call("pinned") === true) keepSpot();
    tired = { on: false, point: null, spot: null, dropped: false };
    reactUntil = 0;
    call("modeChanged");
    if (!enabled) return;
    if (wake) {
      leavePose();
      void wakeUp(wake);
      return;
    }
    endPose();
    if (spot && homing) { // on its way to the spot: it turns round where it is
      cancel(homing);
      homing = null;
      brain();
    }
  }

  // The focus timer runs: no trips, zoomies or rounds. The rest goes on as usual.
  function setStill(on) {
    if (!!on === still) return;
    still = !!on;
    call("modeChanged");
  }

  // The owner is back from a rest or finished a focus timer: a reason of its own to look happy, whatever an agent does.
  function setGlad() {
    gladUntil = now() + GLAD_MS;
  }

  function show(kind, options) {
    const file = call("resolveFile", kind, options || {});
    if (file) draw(file);
    return !!file;
  }

  // A short look toward where the pet heads next, when the theme has look art.
  async function lookToward(token, from, to) {
    const angle = (Math.atan2(to.x - from.x, -(to.y - from.y)) * 180) / Math.PI;
    const file = call("resolveFile", "look", { angle });
    if (!file) return true;
    draw(file);
    return wait(token, 500, calmGuard);
  }

  // Speed over the ground. A pet whose only travel art is a run (one file for both, facing each way) is never slower
  // than its legs look: at a walking pace they would spin.
  function pace(gait) {
    const px = GAIT_PX_PER_S[gait];
    const right = call("resolveFile", "walk", { dx: 1 });
    const runs = right && right === call("resolveFile", "run", { dx: 1 }) && right !== call("resolveFile", "walk", { dx: -1 });
    return runs ? Math.max(px, GAIT_PX_PER_S.scamper) : px;
  }

  function calmGuard() {
    return enabled && call("canAnimate") !== false && activity().level !== "busy";
  }

  // The cursor is close to the pet: the pet gives way (a trip ends and the walk home starts).
  function cursorNearPet() {
    const f = frame();
    const cursor = call("getCursor");
    return !!(f && cursor && nearCursor(f.feet, f.halfWidth, f.height, cursor, CURSOR_YIELD_MARGIN_PX));
  }

  // A round ignores the cursor's nearness: the owner has just chosen Find me with the cursor on the pet or its menu.
  function tripGuard() {
    return calmGuard() && (roundActive || !cursorNearPet());
  }

  // The ledge under the pet's feet right now (null when there is none).
  function ledgeUnder(f, force) {
    const cur = call("getBounds");
    return cur ? ledgeAt(ledges(f, force), cur.x - f.offsetX, cur.y - f.offsetY) : null;
  }

  // False once the window the pet stands on is gone, covered or moving; token.terrain says which.
  function groundOk(token, f, force) {
    if (!token.onWindow || !call("getBounds")) return true;
    const under = ledgeUnder(f, force);
    if (under && under.stable !== false) {
      token.ride = rideSnapshot(under) || token.ride; // where the window was while it held still, for a ride
      return true;
    }
    token.terrain = under ? "unstable" : "lost";
    return false;
  }

  // The window a ledge belongs to, as it is now: what a ride measures the window's drag against.
  function rideSnapshot(under) {
    if (!under || under.kind !== "window" || under.windowId == null) return null;
    const w = terrainWindows.find((x) => x.id === under.windowId);
    return w ? { id: w.id, rect: { x: w.x, y: w.y, width: w.width, height: w.height } } : null;
  }

  // The window under the pet is being dragged and the owner has switched riding on: the pet is carried by the
  // window's translation (the same dx and dy, windows read every 33 ms) until the window has stood still for 400 ms.
  // Resolves null when this is not a ride (setting off, no snapshot, the window did not move or changed size),
  // "settled" when the ride ended with the pet on the window where it was put down, "cancelled" when the pet was
  // told to stop (busy, disabled), and "gone" or "resized" when the window left or changed size mid-ride, in which
  // case the normal rescue takes over.
  async function rideWindow(token) {
    const ride = token.ride;
    if (!ride || call("rideWindows") !== true || !calmGuard()) return null;
    const first = readRect(ride.id);
    if (!first || first.width !== ride.rect.width || first.height !== ride.rect.height) return null;
    if (first.x === ride.rect.x && first.y === ride.rect.y) return null; // a covered or hidden window did not move
    stats.rides++;
    log("pet life: riding a dragged window");
    token.riding = true;
    show("perch");
    let rect = ride.rect;
    const total = { dx: 0, dy: 0 };
    const moved = { dx: 0, dy: 0 }; // what the pet itself has been carried
    let fed = false; // whether the tracker has been shown the rect the window now holds still at
    const lag = { x: 0, y: 0 }; // how far the pet still trails the window: closed in steps, so a late start glides
    const startedAt = now();
    let stableSince = startedAt;
    let result = "resized";
    for (;;) {
      const w = readRect(ride.id);
      if (!w) { result = "gone"; break; }
      if (w.width !== rect.width || w.height !== rect.height) { result = "resized"; break; }
      const dx = w.x - rect.x;
      const dy = w.y - rect.y;
      if (dx || dy) {
        rect = { x: w.x, y: w.y, width: w.width, height: w.height };
        total.dx += dx;
        total.dy += dy;
        lag.x += dx;
        lag.y += dy;
        stableSince = now();
        fed = false;
      }
      if (lag.x || lag.y) {
        const b = call("getBounds");
        if (!b) { result = "cancelled"; break; }
        const step = (v) => (Math.abs(v) < 2 ? v : Math.round(v * RIDE_CATCH_UP));
        const mx = step(lag.x);
        const my = step(lag.y);
        // A window dragged off the screens must not take the pet along: step off while its centre is still on one.
        if (!centreOnScreen(b.x + mx + b.width / 2, b.y + my + b.height / 2)) { result = "resized"; break; }
        moveWindow(b.x + mx, b.y + my, petSize() || undefined);
        moved.dx += mx;
        moved.dy += my;
        lag.x -= mx;
        lag.y -= my;
      } else {
        if (!fed && now() - stableSince >= RIDE_FEED_MS) { readWindows(true); fed = true; } // stable in the tracker by the time the ride ends
        if (now() - stableSince >= RIDE_STABLE_MS) { result = "settled"; break; }
      }
      if (now() - startedAt >= RIDE_MAX_MS) { result = "resized"; break; }
      if (!(await wait(token, RIDE_POLL_MS, calmGuard))) { result = "cancelled"; break; }
    }
    token.riding = false;
    log(`pet life: ride ended (${result}), carried ${total.dx},${total.dy}`);
    // A home on the ridden window rode with the pet, however the ride ended (unless the window is gone: that is a rescue).
    if (result !== "gone" && (moved.dx || moved.dy) && homeOnWindow === true && homeWindowId === ride.id) {
      const h = readHome();
      if (h) writeHome({ x: h.x + moved.dx, y: h.y + moved.dy });
    }
    // The watchdog's walk and trip caps measure from here, not from before a drag that may have lasted minutes.
    const slot = [trip, homing].find((s) => s && s.token === token);
    if (slot) slot.startedAt = now();
    return result;
  }

  function legGuard(token, f) {
    return () => tripGuard() && groundOk(token, f);
  }

  // The ledge a jump leg planned to land on is still there, in the same place and settled.
  function targetStillThere(leg, f) {
    const target = leg.ledge;
    if (!target) return true;
    return ledges(f, true).some((l) => {
      if (l.stable === false || l.kind !== target.kind) return false;
      if (target.kind === "floor") return l.displayIndex === target.displayIndex;
      if (target.windowId != null && l.windowId !== target.windowId) return false;
      return leg.to.x >= l.left && leg.to.x <= l.right && Math.abs(l.y - leg.to.y) <= 6;
    });
  }

  // The surface under the pet left (token.terrain). A window that is only unstable gets GRACE_MS to settle: a pet
  // on a window that settles keeps its perch and the trip simply ends. Otherwise it hops to the nearest ledge in
  // reach or falls to the one below; the walk home follows (startTrip), since the later legs were planned on the
  // old ledges.
  async function handleTerrainLoss(token, f) {
    if (token.rescuing) return false;
    token.rescuing = true;
    const rode = await rideWindow(token);
    if (rode === "settled") return true;
    if (rode === "cancelled") return false;
    if (rode === "gone") token.terrain = "lost";
    else if (rode === "resized") token.terrain = "unstable";
    if (token.terrain === "unstable") {
      if (call("canAnimate") !== false) show("perch"); // never over a working agent's art
      for (let held = 0; held < GRACE_MS; held += GRACE_STEP_MS) {
        if (!(await wait(token, GRACE_STEP_MS))) return false;
        const under = ledgeUnder(f, true);
        if (!under) {
          token.terrain = "lost"; // it left from under the feet while it was being waited on
          break;
        }
        if (under.stable !== false) return false;
      }
    }
    const b = call("getBounds");
    if (!b) return false;
    const all = ledges(f, true).filter((l) => l.stable !== false);
    const feet = { x: pullOnScreen(f, { x: b.x - f.offsetX, y: b.y - f.offsetY }), y: b.y - f.offsetY };
    // Straight down, never a hop to something else: a surface that left takes the pet's footing with it.
    const ledge = ledgeAt(all, feet.x, feet.y) || ledgeBelow(all, feet.x, feet.y);
    if (!ledge) return false;
    stats.rescues++;
    log(`pet life: fall (${token.terrain}) to ${Math.round(feet.x)},${Math.round(ledge.y)}`);
    const to = windowForFeet(f, { x: feet.x, y: ledge.y });
    const dist = Math.hypot(to.x - b.x, to.y - b.y);
    if (call("canAnimate") !== false) show("fall", { dx: to.x - b.x });
    // Gravity is not an antic: it falls while the owner types or an agent works too.
    const ok = await glide(token, to, clamp(Math.sqrt(dist) * 40, 250, 900), { gravity: true, guard: () => enabled && call("isGateOpen") !== false });
    token.onWindow = ledge.kind === "window";
    if (ok) fxLand();
    return ok;
  }

  async function runLeg(token, leg, f) {
    const b = call("getBounds");
    if (!b) return false;
    const feet = { x: b.x - f.offsetX, y: b.y - f.offsetY };
    if (leg.type === "sit") {
      if (leg.look) {
        const file = call("resolveFile", "look", { angle: LOOK_ANGLES[leg.look] });
        if (file) {
          draw(file);
          if (!(await wait(token, 700, calmGuard))) return false;
        }
      }
      show("perch");
      // A pet on a window ledge is rescued when the window leaves or moves under it.
      const guard = legGuard(token, f);
      const around = leg.ledge && GLANCES[leg.ledge.kind];
      const way = around && leg.ms >= GLANCE_SIT_MS ? around[glances[leg.ledge.kind]++ % around.length] : null;
      const glance = way && call("resolveFile", "look", { angle: LOOK_ANGLES[way] });
      if (!glance) return wait(token, leg.ms, guard);
      const before = Math.round((leg.ms - GLANCE_MS) / 2);
      if (!(await wait(token, before, guard))) return false;
      draw(glance);
      if (!(await wait(token, GLANCE_MS, guard))) return false;
      // The rest of the sit is another card of the deck, or the seat again for a pet without one.
      const steps = nextCard();
      if (!steps) {
        show("perch");
        return wait(token, leg.ms - GLANCE_MS - before, guard);
      }
      for (const step of steps) {
        draw(step.file);
        if (!(await wait(token, step.ms, guard))) return false;
      }
      return true;
    }
    if (leg.type === "peek") {
      const out = windowForFeet(f, leg.to);
      const back = windowForFeet(f, leg.back);
      show("walk", { dx: out.x - b.x });
      if (!(await glide(token, out, Math.max(300, (Math.abs(out.x - b.x) / pace("walk")) * 1000), { guard: tripGuard }))) return false;
      if (leg.steps) {
        for (const step of leg.steps) {
          draw(step.file);
          if (!(await wait(token, step.ms, tripGuard))) return false;
        }
      } else {
        if (!(await lookToward(token, leg.to, leg.back))) return false;
        show("perch");
        if (!(await wait(token, leg.ms))) return false;
      }
      show("walk", { dx: back.x - out.x });
      return glide(token, back, Math.max(300, (Math.abs(back.x - out.x) / pace("walk")) * 1000), { guard: tripGuard });
    }
    // A scene's activity: the theme's own art for it, with particles and a body motion, where the pet stands.
    if (leg.type === "act") {
      if (leg.file) draw(leg.file);
      else if (!(leg.art && show("state", { name: leg.art }))) show("perch");
      if (leg.spark) fx({ kind: "spark", name: leg.spark, ms: leg.ms, at: leg.at });
      if (leg.sway) fx({ kind: "sway", deg: leg.sway, ms: leg.ms });
      if (leg.lean) fx({ kind: "rest", deg: leg.lean, ms: leg.ms });
      const done = await wait(token, leg.ms, legGuard(token, f));
      if (done) fxState.held = false; // each effect eased out by itself
      return done;
    }
    if (leg.type === "look") return lookToward(token, feet, leg.at);
    if (leg.type === "wave") {
      show("wave");
      return wait(token, call("motionDuration", "wave") || 700);
    }
    if (leg.type === "hop") {
      // Zoomies under reduced motion: the jump art once, the window stays where it is.
      show("jump");
      return wait(token, call("motionDuration", "jump") || 700);
    }
    const to = windowForFeet(f, leg.to);
    const dx = to.x - b.x;
    const dist = Math.hypot(to.x - b.x, to.y - b.y);
    if (leg.type === "walk" || leg.type === "run") {
      if (!leg.noLook && !(await lookToward(token, feet, leg.to))) return false;
      if (leg.edge && mayMisstep() && random() < MISSTEP_CHANCE) return misstep(token, leg, f);
      const gait = leg.gait || (leg.type === "run" ? "run" : "walk");
      show(gait === "run" || gait === "scamper" ? "run" : "walk", { dx });
      const arrived = stepDone(await glide(token, to, stepping((dist / pace(gait)) * 1000, pace(gait)), { guard: legGuard(token, f) }));
      if (arrived && leg.type === "run" && Math.abs(dx) > 1) fx({ kind: "lean", deg: Math.sign(dx) * STOP_LEAN_DEG, ms: STOP_LEAN_MS });
      return arrived;
    }
    if (leg.type === "jump") {
      // Never a failed jump at a target that is gone or moving: look at it a moment, then the trip ends.
      const gone = !targetStillThere(leg, f);
      if (gone || nearCursor(leg.to, f.halfWidth, f.height, call("getCursor"), CURSOR_PLAN_MARGIN_PX)) {
        stats.refusals++;
        log(`pet life: jump refused, its target is ${gone ? "gone" : "under the cursor"}`);
        if (!(await lookToward(token, feet, leg.to))) return false;
        show("perch");
        await wait(token, REFUSE_HOLD_MS);
        return false;
      }
      if (!(await lookToward(token, feet, leg.to))) return false;
      const windup = clamp(WINDUP_MS_MIN + dist * 0.1, WINDUP_MS_MIN, WINDUP_MS_MAX);
      if (fx({ kind: "windup", ms: windup }) && !(await wait(token, windup))) return false;
      show("jump", { dx });
      const rise = Math.max(0, b.y - to.y);
      const arc = leg.long ? 160 + rise * 0.5 : 60 + rise * 0.6 + Math.abs(dx) * 0.1;
      const ms = leg.trail ? clamp(900 + dist * 0.4, 900, 1800) : leg.long ? 1400 : clamp(450 + dist * 0.8, 450, 1100);
      if (leg.trail) fx({ kind: "spark", name: "trail", ms, at: "body" });
      return landed(token, leg, f, await glide(token, to, ms, { arc, guard: tripGuard }));
    }
    if (leg.type === "fall") {
      show("fall", { dx });
      return landed(token, leg, f, await glide(token, to, clamp(Math.sqrt(dist) * 40, 250, 900), { gravity: true, guard: tripGuard }));
    }
    return true;
  }

  // The slip itself (see MISSTEP_*): returns false when it ended the trip, true when there was nothing to fall to.
  async function misstep(token, leg, f) {
    const dir = leg.edge === "right" ? 1 : -1;
    const stand = { x: leg.edgeX - dir * MISSTEP_EDGE_PX, y: leg.to.y };
    const b = call("getBounds");
    if (!b) return false;
    const to = windowForFeet(f, stand);
    missteps.record();
    log(`pet life: misstep at the ${leg.edge} edge`);
    show("walk", { dx: to.x - b.x });
    if (!(await glide(token, to, Math.max(150, (Math.abs(to.x - b.x) / pace("walk")) * 1000), { guard: legGuard(token, f) }))) return false;
    show("perch"); // it stands at the edge: no running legs
    fx({ kind: "lean", deg: dir * MISSTEP_LEAN_DEG, ms: MISSTEP_LEAN_MS });
    if (!(await wait(token, MISSTEP_LEAN_MS))) return false;
    // Read after the lean, so the fall goes where the terrain is now.
    const below = ledgeBelow(ledges(f, true).filter((l) => l.stable !== false), stand.x, stand.y);
    if (!below) return true; // nothing to fall to: the lean settles in place and the trip goes on
    fx({ kind: "topple", deg: dir * MISSTEP_TOPPLE_DEG, ms: MISSTEP_TOPPLE_MS });
    if (!(await wait(token, MISSTEP_TOPPLE_MS))) return false;
    show("fall", { dx: 0 });
    const down = windowForFeet(f, { x: stand.x, y: below.y });
    const dist = Math.abs(down.y - to.y);
    if (!landed(token, { ledge: below }, f, await glide(token, down, clamp(Math.sqrt(dist) * 40, 250, 900), { gravity: true, guard: tripGuard }))) return false;
    const failed = call("resolveFile", "failed");
    if (failed) draw(failed); else show("perch");
    const held = await wait(token, Math.min(call("motionDuration", "failed") || 1000, MISSTEP_MAX_MS));
    if (held) fxReset();
    return false; // the trip ends here: the walk home follows
  }

  // --- Hide and seek (petlife tier C) ---

  // The part of the pet that shows above the hiding window's top edge, as a rectangle on screen.
  function showingPart(ledge) {
    const b = call("getBounds");
    const box = b && call("getVisibleBox", b);
    if (!box) return null;
    const bottom = Math.min(box.bottom, ledge.y);
    return { left: box.left, right: box.right, top: box.top, bottom: bottom > box.top ? bottom : box.top + 1 };
  }

  // Tucked below the edge of the hiding window, clipped out of it and everything above it. Resolves how the round
  // ended: "found" (the cursor came within 80 px of the part that shows), "timeout", "window" (the hiding window
  // moved, resized or went), "busy" or "cancelled".
  async function hideBehind(token, ledge, x, f) {
    const id = ledge.windowId;
    const rect0 = readRect(id);
    if (!rect0) return "window";
    if (trip && trip.token === token) trip.hide = { ledge, x, f }; // cancel() puts the pet back on the window top from here
    setCovers(coverRects(readWindows(true), id));
    ignoreInput();
    show("perch");
    const tuck = windowForFeet(f, hideFeet(ledge, x, f.height, TUCK_FRACTION));
    const ended = () => (token.cancelled ? "cancelled" : "busy");
    if (!(await glide(token, tuck, 450, { guard: calmGuard }))) return ended();
    const deadline = now() + HIDE_MIN_MS + random() * (HIDE_MAX_MS - HIDE_MIN_MS);
    let nextPeek = now() + PEEK_MIN_MS + random() * (PEEK_MAX_MS - PEEK_MIN_MS);
    let coverAt = now();
    for (;;) {
      if (!(await wait(token, FOUND_POLL_MS))) return ended();
      if (!calmGuard()) return "busy";
      const r = readRect(id);
      if (!r || r.x !== rect0.x || r.y !== rect0.y || r.width !== rect0.width || r.height !== rect0.height) return "window";
      if (now() - coverAt >= pollMs) {
        coverAt = now();
        setCovers(coverRects(readWindows(), id));
      }
      const part = showingPart(ledge);
      if (part && foundBy(call("getCursor"), part)) return "found";
      if (now() >= deadline) return "timeout";
      if (now() >= nextPeek) {
        nextPeek = now() + PEEK_MIN_MS + random() * (PEEK_MAX_MS - PEEK_MIN_MS);
        if (call("reducedMotion") === true) continue; // a peek is motion
        const up = windowForFeet(f, hideFeet(ledge, x, f.height, PEEK_FRACTION));
        if (!(await glide(token, up, 150, { guard: calmGuard }))) return ended();
        if (!(await wait(token, PEEK_HOLD_MS))) return ended();
        if (!(await glide(token, tuck, 150, { guard: calmGuard }))) return ended();
      }
    }
  }

  // A round of hide and seek as a trip: jump to the window top (and walk to the spot), hide, and when it is over come
  // out and walk home. Home is never changed.
  async function runRound(first, f, source, settle) {
    const token = { cancelled: false, timer: null, onWindow: false, terrain: null };
    const under = ledgeAt(ledges(f, false), f.feet.x, f.feet.y);
    token.onWindow = !!under && under.kind === "window";
    token.ride = rideSnapshot(under);
    trip = { token, startedAt: now(), round: true };
    stats.rounds++;
    try {
      let spot = first;
      if (settle) {
        // A window seen for the first time is not settled for 200 ms: the pet stays put until the second look, then
        // picks again from the windows that really are.
        const calm = await wait(token, ROUND_SETTLE_MS, calmGuard);
        spot = calm ? pickHidingSpot({ ledges: ledges(f, true), from: f.feet, halfWidth: f.halfWidth, height: f.height, cursor: call("getCursor"), random }) : null;
        if (!spot) {
          log("pet life: hide and seek ended before it began: no settled window to hide behind");
          return;
        }
      }
      const { ledge, x, route } = spot;
      log(`pet life: hide and seek (${source}), ${route.length} hops to window ${ledge.windowId}`);
      let ok = true;
      for (const hop of route) {
        ok = await runLeg(token, { type: "jump", to: hop.to, ledge: hop.ledge }, f);
        if (!ok) break;
      }
      const at = route.length ? route[route.length - 1].to : f.feet;
      if (ok && Math.abs(x - at.x) >= 2) ok = await runLeg(token, { type: "walk", gait: "walk", to: { x, y: ledge.y } }, f);
      if (!ok) {
        fxSettle();
        if (token.terrain && !token.cancelled) await handleTerrainLoss(token, f);
      } else {
        const result = await hideBehind(token, ledge, x, f);
        log(`pet life: round ended (${result})`);
        if (result === "found" || result === "timeout") {
          const top = windowForFeet(f, { x, y: ledge.y });
          const rose = await glide(token, top, result === "found" ? 250 : 400, { guard: calmGuard });
          fxSettle(); // the clip comes off and the input window listens again
          if (rose && result === "found") {
            show("jump");
            if (await glide(token, top, 350, { arc: 40, guard: calmGuard })) {
              fxLand();
              show("wave");
              await wait(token, call("motionDuration", "wave") || 700);
            }
          } else if (rose) {
            show("perch");
            await wait(token, 1500);
          }
        } else if (result === "window") {
          fxSettle();
          token.onWindow = true;
          token.terrain = "lost";
          await handleTerrainLoss(token, f);
        } else {
          fxSettle();
          if (result === "busy") popOut(trip && trip.hide, token); // typing: up on the window top, then home
        }
      }
      if (trip && trip.token === token) trip.hide = null;
      if (!token.cancelled && trip && trip.token === token) await goHome(token, { animate: calmGuard() });
    } finally {
      fxSettle();
      if (trip && trip.token === token) trip = null;
      roundActive = false;
      if (!(homing && homing.animate)) finishMotion();
      nextTripAt = now() + cfg().tripMinMs + random() * (cfg().tripMaxMs - cfg().tripMinMs);
    }
  }

  // The owner asked for a round (the pet's menu or the tray): true when one started. Whatever the pet was doing ends.
  // False, and nothing changes, when pet life is off, the pet may not animate, the effects channel is missing, a round
  // is on, or no window top is within its reach.
  // Find me chosen from a menu: the menu's own window may still hold the focus when the click arrives (the pet may not
  // animate while a Nyx window has it), so a refused request is tried again for about two seconds. True when a round
  // started at once.
  function requestHideAndSeek() {
    if (hideAndSeek("owner")) return true;
    if (!enabled || roundActive || still || tired.on || requestTimer !== null) return false;
    let tries = 0;
    const again = () => {
      requestTimer = null;
      if (!enabled || roundActive) return;
      if (hideAndSeek("owner")) return;
      if (++tries < REQUEST_TRIES) requestTimer = setTimeoutFn(again, REQUEST_RETRY_MS);
    };
    requestTimer = setTimeoutFn(again, REQUEST_RETRY_MS);
    return false;
  }

  function hideAndSeek(source = "owner") {
    if (!enabled || roundActive || still || tired.on || typeof deps.playFx !== "function") return false;
    if (call("isGateOpen") === false || !calmGuard()) return false;
    const f = frame();
    if (!f) return false;
    // Accepted on the windows as first seen, settled or not: refusing a window only because it was just listed would make
    // Find me fail on its first use. runRound waits for the settle before the pet moves.
    const all = ledges(f, true);
    const settle = all.some((l) => l.kind === "window" && l.stable === false);
    const spot = pickHidingSpot({ ledges: all.map((l) => ({ ...l, stable: true })), from: f.feet, halfWidth: f.halfWidth, height: f.height, cursor: call("getCursor"), random });
    if (!spot) return false;
    roundActive = true;
    if (trip) { cancel(trip); trip = null; }
    if (homing) { cancel(homing); homing = null; }
    void runRound(spot, f, source, settle);
    return true;
  }

  // A pet at home on a window top follows that window: when it closes, minimises, is dragged away or goes under another
  // window, the pet falls and the spot it lands on becomes home. Returns true when a fall started.
  function followHomeWindow() {
    const f = frame();
    if (!f) return false;
    if (homeOnWindow === undefined) {
      const floors = computeLedges({ workAreas: call("getWorkAreas") || [], windows: [], petHeight: f.height, minWidth: f.halfWidth * 2, seamGap: f.seamGap });
      if (ledgeAt(floors, f.feet.x, f.feet.y)) {
        homeOnWindow = false;
      } else {
        const under = ledgeUnder(f, true);
        homeOnWindow = !!under && under.kind === "window";
        homeWindowId = homeOnWindow && under.windowId != null ? under.windowId : null;
        homeRide = homeOnWindow ? rideSnapshot(under) : null;
        if (!under) settleOwed = true;
      }
      return false;
    }
    if (!homeOnWindow) return false;
    const under = ledgeUnder(f, true);
    const here = under && under.kind === "window";
    if (here && under.stable !== false) {
      homeRide = rideSnapshot(under) || homeRide;
      return false;
    }
    if (call("isAnchored") === true) return false; // an approval bubble or the chat hangs on the pet: it waits
    void rescueAtHome(f, here ? "unstable" : "lost");
    return true;
  }

  async function rescueAtHome(f, terrain) {
    leavePose();
    const token = { cancelled: false, timer: null, onWindow: true, terrain, ride: homeRide };
    homing = { token, startedAt: now() };
    const landed = await handleTerrainLoss(token, f);
    const b = call("getBounds");
    if (landed && b) {
      writeHome({ x: b.x, y: b.y });
      lastSeen = { x: b.x, y: b.y };
      homeOnWindow = undefined; // the new spot is classified afresh
    }
    // An interrupted or unneeded rescue keeps the home a window top, so the follower tries again later: the pet
    // must not be walked back to where the window was and treat that mid-air spot as its home.
    if (homing && homing.token === token) homing = null;
    if (!(homing && homing.animate)) finishMotion();
  }

  // After a jump or fall: the pet now stands on the leg's ledge, and that ledge must still be there.
  function landed(token, leg, f, ok) {
    if (!ok || !leg.ledge) return ok;
    token.onWindow = leg.ledge.kind === "window";
    fxLand();
    return groundOk(token, f, true);
  }

  // An alert is up (the agent's error, question or finished art, or a permission bubble hanging on the pet): the pet
  // stays where the owner sees it, straight down on the ground when it was in the air, and goes home afterwards.
  function alerting() {
    return call("alerting") === true;
  }

  async function stayPut(token) {
    const f = frame();
    const b = call("getBounds");
    if (!f || !b || token.cancelled || atHome()) return false;
    // Not half off the desktop (a peek) or across two screens either: a short glide inside first.
    const x = pullOnScreen(f, f.feet, true);
    if (Math.abs(x - f.feet.x) >= 1) {
      const to = windowForFeet(f, { x, y: f.feet.y });
      if (!(await glide(token, to, clamp(Math.abs(to.x - b.x) * 2, 200, 500), { guard: () => enabled && call("isGateOpen") !== false }))) return false;
    }
    if (ledgeUnder(f, true)) return false;
    token.onWindow = true;
    token.terrain = "lost";
    token.rescuing = false;
    return handleTerrainLoss(token, f);
  }

  async function goHome(token, { animate }) {
    if (alerting()) return stayPut(token);
    const ok = await walkHome(token, { animate });
    return !ok && alerting() ? stayPut(token) : ok;
  }

  // Back home from wherever the pet is: walking art when it may animate,
  // a quiet glide (the current state's art stays) when it may not.
  async function walkHome(token, { animate }) {
    settleHome(); // never head for an empty spot or across a screen edge
    const h = home();
    const b = call("getBounds");
    if (!h || !b) return false;
    const dist = Math.hypot(h.x - b.x, h.y - b.y);
    if (dist <= HOME_TOLERANCE_PX) return true;
    const gateGuard = () => enabled && call("isGateOpen") !== false && !alerting();
    if (!animate) return glide(token, h, clamp(dist * 0.8, 250, 700), { guard: gateGuard });
    const dy = h.y - b.y;
    const reduced = call("reducedMotion") === true;
    if (Math.abs(dy) > 24 && !reduced) {
      show(dy > 0 ? "fall" : "jump", { dx: h.x - b.x });
      const home = await glide(token, h, clamp(450 + dist * 0.6, 450, 1300), dy > 0 && Math.abs(h.x - b.x) < 40
        ? { gravity: true, guard: gateGuard }
        : { arc: 60 + Math.max(0, -dy) * 0.6, guard: gateGuard });
      if (home) fxLand();
      return home;
    }
    if (dist > HOME_LEAP_PX && !reduced && !tired.on && longWaysHome++ % 2 === 0) {
      const ms = clamp(450 + dist * 0.6, 900, 1600);
      show("jump", { dx: h.x - b.x });
      fx({ kind: "spark", name: "trail", ms, at: "body" });
      const landed = await glide(token, h, ms, { arc: 120, guard: gateGuard });
      if (landed) fxLand();
      return landed;
    }
    const kind = dist > (tired.on ? TIRED_RUN_PX : 500) && !reduced ? "run" : "walk";
    show(kind, { dx: h.x - b.x });
    return stepDone(await glide(token, h, stepping((dist / pace(kind)) * 1000, pace(kind)), { guard: gateGuard }));
  }

  function cancel(handle) {
    if (!handle) return;
    const token = handle.token;
    token.cancelled = true;
    if (token.timer) clearTimeoutFn(token.timer);
    if (typeof token.settle === "function") token.settle(false);
    fxSettle();
    popOut(handle.hide, token);
  }

  // A round cut short (the gate closed, pet life switched off) must not leave the pet tucked below the edge of the window
  // it hid behind, drawn over that window's title bar with nothing clipping it any more: it is put on the window top.
  // Not when the owner has hold of the pet (a drag) or the screens changed under it: those have their own way home.
  function popOut(hide, token) {
    if (!hide || token.noPop) return;
    const b = call("getBounds");
    if (!b) return;
    const top = windowForFeet(hide.f, { x: hide.x, y: hide.ledge.y });
    if (b.y <= top.y + 2) return;
    moveWindow(b.x, top.y, token.size);
  }

  function finishMotion() {
    drawn();
    if (roundActive) return; // a round ends its own motion when its tail has run
    if (call("getCurrentState") === "roam") call("endMotion");
    fxSettle();
  }

  // preset: { legs, label } runs those legs instead of planning a trip (zoomies); it does not advance the purposes or
  // take the trip's closing wave, so the seeded plans of ordinary trips are as they were.
  // The scene director (nyx-pet-scenes.js, the host's direct dep) picks what an ordinary trip does; event is what
  // happened on screen, when something did. Null leaves the trip to planTrip.
  function directScene(f, all, event) {
    return call("direct", {
      feet: f.feet,
      halfWidth: f.halfWidth,
      height: f.height,
      ledges: all.filter((l) => l.stable !== false),
      workAreas: call("getWorkAreas") || [],
      cursor: call("getCursor"),
      reducedMotion: call("reducedMotion") === true,
      liveliness: call("liveliness"),
      art: call("artItems") || null, // the theme's art deck (nyx-pet-deck.js)
      working: call("agentWorking") === true,
      pinned: call("pinned") === true,
      glad: now() < gladUntil,
      chatOpen: call("chatOpen") === true,
      event,
    }) || null;
  }

  // Something happened on screen: the pet answers with a scene when it is free to. True when one started.
  function react(event) {
    if (!enabled || trip || homing || moving || roundActive || still || tired.on || call("pinned") === true) return false;
    if (call("isGateOpen") === false || call("canAnimate") === false || activity().level !== "present" || cursorNearPet()) return false;
    const f = frame();
    if (!f || !atHome()) return false;
    const all = ledges(f, true);
    // A window seen for the first time is not settled for 200 ms: refuse, the host offers the event again.
    const id = event && event.window ? event.window.id : null;
    if (id != null && all.some((l) => l.windowId === id && l.stable === false)) return false;
    const scene = directScene(f, all, event);
    if (!scene) return false;
    const w = event && event.type === "opened" ? event.window : null;
    if (w) scene.legs.unshift({ type: "look", at: { x: w.x + w.width / 2, y: w.y + w.height / 2 } });
    void startTrip(scene);
    return true;
  }

  async function startTrip(given) {
    const f = frame();
    if (!f) return;
    const all = ledges(f, true);
    const preset = given || directScene(f, all, null);
    const rotation = PURPOSES[call("liveliness")] || PURPOSES.playful;
    const purpose = preset ? preset.label : rotation[tripCount++ % rotation.length];
    const legs = preset ? preset.legs : planTrip({
      feet: f.feet,
      seamGap: f.seamGap,
      ledges: all.filter((l) => l.stable !== false),
      halfWidth: f.halfWidth,
      random,
      liveliness: call("liveliness"),
      reducedMotion: call("reducedMotion") === true,
      displayCount: (call("getWorkAreas") || []).length,
      workAreas: call("getWorkAreas") || [],
      height: f.height,
      cursor: call("getCursor"),
      purpose,
    });
    const token = { cancelled: false, timer: null, onWindow: false, terrain: null };
    const under = ledgeAt(all, f.feet.x, f.feet.y);
    token.onWindow = !!under && under.kind === "window" && call("pinned") !== true; // a pinned pet does not fall
    token.ride = rideSnapshot(under);
    trip = { token, startedAt: now() };
    log(`pet life: trip of ${legs.length} legs (${purpose})`);
    for (const leg of legs) {
      if (token.cancelled) break;
      if (leg.type === "home") break;
      const ok = await runLeg(token, leg, f);
      if (!ok) {
        fxSettle(); // a leg that ends early (cursor, busy, terrain) must not leave a squash or topple held on the walk home
        if (token.terrain && !token.cancelled) await handleTerrainLoss(token, f);
        break;
      }
    }
    const completed = !token.cancelled && trip && trip.token === token;
    if (completed) {
      await goHome(token, { animate: calmGuard() });
      if (!preset && !token.cancelled && random() < 0.35 && calmGuard()) {
        show("wave");
        await wait(token, call("motionDuration", "wave") || 700);
      }
    }
    if (trip && trip.token === token) trip = null;
    if (!(homing && homing.animate)) finishMotion(); // a cancelled trip must not end the art of the walk home that replaced it
    nextTripAt = now() + tripGap();
  }

  // The rest between trips, twice as long while an agent works.
  function tripGap() {
    const gap = cfg().tripMinMs + random() * (cfg().tripMaxMs - cfg().tripMinMs);
    return call("agentWorking") === true ? gap * WORKING_GAP : gap;
  }

  // The steps of a card that can be played where the pet is, or null.
  function nextCard() {
    return call("fidget", { art: call("artItems") || null, current: call("getCurrentSvg"), glad: now() < gladUntil, chatOpen: call("chatOpen") === true }) || null;
  }

  // Beside a working agent the pet does not hold one looping pose until the next trip: every few seconds another card of
  // the deck, where it stands, also while the owner types.
  async function fidget() {
    const steps = nextCard();
    const token = { cancelled: false, timer: null };
    trip = { token, startedAt: now(), still: true };
    for (const step of steps || []) {
      draw(step.file);
      if (!(await wait(token, step.ms, mayFidget))) break;
    }
    if (trip && trip.token === token) trip = null;
    if (!(homing && homing.animate)) finishMotion();
    nextFidgetAt = now() + FIDGET_REST_MS + random() * FIDGET_REST_SPREAD_MS;
  }

  function mayFidget() {
    return enabled && call("agentWorking") === true && call("canAnimate") !== false;
  }

  // A pinned pet's turn: art from the deck where it stands.
  function playPinned() {
    const f = frame();
    const scene = f ? directScene(f, ledges(f, true), null) : null;
    if (scene) void startTrip(scene);
    else nextTripAt = now() + tripGap();
  }

  // The feet x pulled inside the screen that holds it, clear of the edges shared with another monitor.
  function pullOnScreen(f, feet, outerToo = false) {
    const areas = call("getWorkAreas") || [];
    let wa = workAreaContaining(areas, feet.x, feet.y) || areas.find((a) => feet.x >= a.x && feet.x < a.x + a.width);
    if (!wa && outerToo) { // the feet are past the desktop's edge: the nearest screen
      const gap = (a) => Math.max(a.x - feet.x, feet.x - a.x - a.width, 0) + Math.max(a.y - feet.y, feet.y - a.y - a.height, 0);
      wa = [...areas].sort((a, c) => gap(a) - gap(c))[0];
    }
    if (!wa) return feet.x;
    const { left, right } = insideScreen(wa, areas, f.seamGap);
    // An outer edge is left alone: the owner may tuck the pet half off the desktop.
    const lo = isOuterEdge(wa, "left", areas) && !outerToo ? -Infinity : left + f.halfWidth;
    const hi = isOuterEdge(wa, "right", areas) && !outerToo ? Infinity : right - f.halfWidth;
    return clamp(feet.x, lo, hi);
  }

  // A line for pet-life.log when the pet has come to rest somewhere new: what is under it. One look, half a second after
  // it got there, with its own window list so the engine's window tracking is left alone.
  function noteRest() {
    const f = frame();
    if (!f || roundActive || held) return;
    const spot = `${Math.round(f.feet.x)},${Math.round(f.feet.y)}`;
    if (spot === lastRestSpot) return;
    if (spot !== pendingRestSpot) { pendingRestSpot = spot; return; }
    lastRestSpot = spot;
    const windows = call("listWindows") || [];
    const all = computeLedges({ workAreas: call("getWorkAreas") || [], windows, petHeight: f.height, minWidth: f.halfWidth * 2, seamGap: f.seamGap });
    const under = ledgeAt(all, f.feet.x, f.feet.y);
    const win = under && under.kind === "window" ? windows.find((w) => w.id === under.windowId) : null;
    const on = win ? `window ${win.x},${win.y} ${win.width}x${win.height}` : under ? "the floor" : "nothing";
    log(`pet life: resting at ${spot} on ${on}${win ? ` (${call("appOf", win.id) || "unknown app"})` : ""}`);
  }

  // Let go with the feet a little below a window's top edge, the pet steps up onto it instead of falling past it.
  function ledgeToGrab(all, x, y, reach) {
    return all.filter((l) => l.kind === "window" && x >= l.left && x <= l.right && l.y < y && y - l.y <= reach)
      .sort((a, b) => b.y - a.y)[0] || null;
  }

  // Where the pet rests: home inside one screen and, unless pinned or placed by sit-on-taskbar, on a surface the owner
  // can see, the one below when there is none under it. Run on a drop, at start and before the pet goes home.
  function settleHome() {
    const f = frame();
    if (!f) return;
    settleOwed = false;
    // Where the feet are when the pet is at home, which need not be where it is now.
    const b = call("getBounds");
    const h = home();
    if (!b || !h) return;
    const at = { x: f.feet.x + h.x - b.x, y: f.feet.y + h.y - b.y };
    let x = pullOnScreen(f, at);
    let y = at.y;
    if (call("pinned") !== true && call("groundHome") === true) {
      const all = ledges(f, true);
      const ledge = ledgeAt(all, x, y) || ledgeToGrab(all, x, y, f.height * GRAB_FRACTION) || ledgeBelow(all, x, y);
      if (ledge) y = ledge.y;
      else {
        // Under every surface (a screen that shrank): up onto the floor of the screen it is over.
        const floor = all.find((l) => l.kind === "floor" && x >= l.left && x <= l.right);
        if (floor) y = floor.y;
      }
    }
    if (Math.abs(x - at.x) < 1 && Math.abs(y - at.y) <= 6) return;
    lastSeen = null;
    homeOnWindow = undefined;
    writeHome(windowForFeet(f, { x, y }));
  }

  // Ends whatever the pet is doing with it already at rest: before the ring or a meeting visit moves it, and when the
  // gate closes under a moving pet. A drag, mini mode and a pet stepped aside are left alone (holdStill).
  function stand() {
    if (!enabled) return;
    endPose();
    const wasMoving = !!(trip || homing);
    if (wasMoving) {
      cancel(trip);
      cancel(homing);
      trip = null;
      homing = null;
      finishMotion();
    }
    if (held || call("holdStill") === true) return; // whatever holds it decides where it is
    if (!wasMoving) syncHome(); // something else moved the pet: that is its home now
    settleHome();
    const h = home();
    if (h && !atHome()) {
      moveWindow(h.x, h.y, petSize() || undefined);
      lastSeen = { x: h.x, y: h.y };
    }
  }

  async function startHoming({ animate = call("canAnimate") !== false, hop = false } = {}) {
    leavePose();
    const token = { cancelled: false, timer: null };
    homing = { token, startedAt: now(), animate };
    if (hop && animate) {
      // Watchdog rung 2: a short hop in place before the walk home.
      const at = call("getBounds");
      if (at) {
        show("jump");
        await glide(token, { x: at.x, y: at.y }, 400, { arc: 30, guard: () => enabled && call("isGateOpen") !== false });
      }
    }
    await goHome(token, { animate });
    if (homing && homing.token === token) homing = null;
    if (animate && !(homing && homing.animate)) finishMotion(); // not the art a walk that replaced this one is showing
  }

  // Seeds a missing home, and moves home to where the window went when
  // something other than pet life moved it (a resize, Send to display,
  // sit-on-taskbar, mini mode coming back).
  function syncHome() {
    const b = call("getBounds");
    if (!b) return;
    const cur = { x: b.x, y: b.y };
    if (!readHome()) {
      writeHome(cur);
      homeOnWindow = undefined;
    } else if (lastSeen && (Math.abs(lastSeen.x - cur.x) > HOME_TOLERANCE_PX || Math.abs(lastSeen.y - cur.y) > HOME_TOLERANCE_PX)) {
      writeHome(cur);
      homeOnWindow = undefined;
      settleOwed = true; // it may have been put in mid-air
    }
    lastSeen = cur;
  }

  function centreOnScreen(x, y) {
    const areas = call("getWorkAreas") || [];
    return !areas.length || areas.some((wa) => x >= wa.x && x <= wa.x + wa.width && y >= wa.y && y <= wa.y + wa.height);
  }

  function onAnyScreen(b) {
    const areas = call("getWorkAreas") || [];
    return !areas.length || areas.some((wa) => b.x < wa.x + wa.width && b.x + b.width > wa.x && b.y < wa.y + wa.height && b.y + b.height > wa.y);
  }

  // One rung up: 1 walk home with art, 2 a short hop then the walk, 3 a quiet glide home, 4 placed at home.
  function escalate(reason, minRung = 1) {
    const rung = Math.min(4, Math.max(ladderStep + 1, minRung));
    if (rung === 4) {
      // The last resort, and it does not repeat every tick when its cause persists (a window that will not move).
      if (now() - lastRung4At < RUNG4_GAP_MS) return;
      lastRung4At = now();
    }
    ladderStep = rung;
    stats.ladder[rung - 1]++;
    log(`pet life: watchdog rung ${rung} (${reason})`);
    cancel(trip);
    cancel(homing);
    trip = null;
    homing = null;
    progress = null;
    if (rung === 1) void startHoming();
    else if (rung === 2) void startHoming({ hop: true });
    else if (rung === 3) void startHoming({ animate: false });
    else {
      const h = home();
      const size = petSize();
      if (h && fx({ kind: "fade", to: 0, ms: FADE_MS })) {
        // Out, placed, back in, rather than a pop: the pet is gone for FADE_MS, then comes back at home.
        setTimeoutFn(() => {
          if (enabled) moveWindow(h.x, h.y, size);
          fx({ kind: "fade", to: 1, ms: FADE_MS }) || fxReset();
          finishMotion();
        }, FADE_MS);
      } else {
        if (h) moveWindow(h.x, h.y, size);
        finishMotion();
      }
    }
  }

  // A trip or a walk home that never ends, a position that is not finite or on no screen, a walk home that closes no
  // distance: each climbs the ladder. Returns true when it acted.
  function watchdog() {
    const b = call("getBounds");
    if (b && ![b.x, b.y, b.width, b.height].every(Number.isFinite)) return escalate("non-finite position", 4), true;
    if (b && !homing && !onAnyScreen(b)) {
      // A pet off every screen has usually a home off every screen (a monitor unplugged while Nyx was closed): both come back.
      repairHome();
      return escalate("off screen", 3), true; // a walk home already under way is bringing it back
    }
    const t = now();
    // A ride is the owner's drag, not a walk that stalled: it has its own limit (RIDE_MAX_MS).
    const riding = !!((trip && trip.token.riding) || (homing && homing.token && homing.token.riding));
    if (trip && !riding && t - trip.startedAt > wd.tripCapMs) return escalate("trip overran", 1), true;
    if (homing && !riding && t - homing.startedAt > wd.homingCapMs) return escalate("walk home overran", 1), true;
    const h = home();
    if (homing && b && h && !riding) {
      const d = Math.hypot(h.x - b.x, h.y - b.y);
      if (!progress || d < progress.best - PROGRESS_PX) progress = { best: d, at: t };
      else if (t - progress.at >= wd.stallMs) return escalate("no progress toward home", 1), true;
    } else {
      progress = null;
    }
    return false;
  }

  function brain() {
    if (!enabled) return;
    if (call("agentWorking") !== true) nextFidgetAt = now() + FIDGET_REST_MS;
    if (still || tired.on) nextTripAt = Math.max(nextTripAt, now() + cfg().quietMs);
    const gate = call("isGateOpen") !== false;
    const { level, idleMs } = activity();
    if (lastLevel === "away" && level !== "away") { waveOwed = true; zoomiesOwed = true; }
    lastLevel = level;
    if (gate && watchdog()) return;
    if (!trip && !homing && !moving && atHome()) ladderStep = 0;
    if (lookFile && (trip || homing || moving)) lookFile = null; // the art belongs to the trip now
    if (!gate) {
      stopLook();
      // A press holds the pet as a drag does: the pose stays until it moves, or the redraw would swallow the click.
      if (!(call("holdStill") === true && atHome())) endPose();
    }

    if (!gate && (trip || homing)) {
      stand(); // a fullscreen app, Sleep and the like must not freeze it mid-air or across two screens
      return;
    }
    if (trip) {
      const over = trip.waking ? false : trip.still ? !mayFidget() : still || level === "busy" || call("canAnimate") === false;
      if (over || tired.on) {
        cancel(trip);
        trip = null;
        finishMotion();
      }
      return;
    }
    if (homing) return;
    if (!gate) {
      // It may stay in view on another monitor, and its window can still close. A home already known to be on a floor
      // needs no look at the windows.
      if (held || call("holdStill") === true) return;
      syncHome();
      if (settleOwed || !atHome() || homeOnWindow === true) stand();
      else if (homeOnWindow === undefined) followHomeWindow();
      return;
    }
    syncHome();
    const pinned = call("pinned") === true; // the owner stuck it here: no falling, riding or trips
    if (settleOwed && atHome()) settleHome();
    if (pinned && tired.spot) keepSpot();
    if (tired.on && !pinned) chooseSpot();
    if (!atHome()) {
      void startHoming();
      return;
    }
    noteRest();
    if (waveOwed && !tired.on && call("canAnimate") !== false && level !== "away") {
      waveOwed = false;
      const token = { cancelled: false, timer: null };
      trip = { token };
      show("wave");
      void wait(token, call("motionDuration", "wave") || 700).then(() => {
        if (trip && trip.token === token) trip = null;
        finishMotion();
      });
      return;
    }
    // With riding on, a home on a window is checked every tick so a drag is noticed within half a second.
    if (pinned) {
      if (tired.on) return holdPose();
      updateLook(level);
      if (level === "present" && idleMs >= cfg().quietMs && now() >= nextTripAt && call("canAnimate") !== false && !cursorNearPet()) playPinned();
      else if (now() >= nextFidgetAt && mayFidget()) void fidget();
      return;
    }
    if (now() - homeCheckAt >= (homeOnWindow === true ? BRAIN_MS : HOME_CHECK_MS)) {
      homeCheckAt = now();
      if (followHomeWindow()) return;
    }
    if (tired.on) return holdPose();
    updateLook(level);
    // Read the windows a little before a trip may start, so each rect has settled in the tracker by then.
    if (level === "present" && idleMs >= cfg().quietMs - 1000 && now() >= nextTripAt - 1000 && call("canAnimate") !== false) readWindows();
    if (level === "present" && idleMs >= cfg().quietMs && now() >= nextTripAt && call("canAnimate") !== false && !cursorNearPet()) {
      if (zoomiesStart(level)) return;
      if (petStartsRound(level)) return;
      void startTrip();
      return;
    }
    if (now() >= nextFidgetAt && mayFidget()) {
      void fidget();
      return;
    }
    // For pet-life.log: a trip is due but held back. One line each time the reason changes, to answer "why is it still?".
    if (now() >= nextTripAt) {
      const why = level !== "present" ? `activity is ${level}` : idleMs < cfg().quietMs ? null
        : call("canAnimate") === false ? "no animation allowed" : "the cursor is near";
      if (why) {
        const line = `${why}, state ${call("getCurrentState")}`;
        if (line !== lastWaitLine) log(`pet life: trip waits, ${line}`);
        lastWaitLine = line;
      }
    }
  }

  // Cursor looking (the host's cursorLook dep: nyxCursorFollow on and a theme with no eye tracking): an idle pet at home
  // looks toward a cursor within LOOK_RADIUS_PX and stops beyond LOOK_STOP_PX, only with look art in the theme. It runs on
  // the brain tick and has no timer of its own; a trip, a round or any other art replaces it.
  function updateLook(level) {
    const wanted = call("cursorLook") === true && level === "present" && call("canAnimate") !== false;
    const f = wanted ? frame() : null;
    const cursor = f ? call("getCursor") : null;
    if (!f || !cursor || !Number.isFinite(cursor.x) || !Number.isFinite(cursor.y)) return stopLook();
    if (lookFile && call("getCurrentState") !== "roam") lookFile = null; // something else changed the art: show the look again
    const centre = { x: f.feet.x, y: f.feet.y - f.height / 2 };
    if (Math.hypot(cursor.x - centre.x, cursor.y - centre.y) > (lookFile ? LOOK_STOP_PX : LOOK_RADIUS_PX)) return stopLook();
    const file = call("resolveFile", "look", { angle: lookAngle(centre, cursor) });
    if (!file) return stopLook();
    if (file !== lookFile) {
      lookFile = file;
      draw(file);
    }
  }

  function stopLook() {
    if (lookFile === null) return;
    lookFile = null;
    finishMotion();
  }

  // Zoomies: 6-10 s of runs along the ledge the pet stands on, once a calendar day, after the owner came back from
  // away or in the evening, in place of a trip. Needs the clock dep; nothing is drawn and nothing changes without it.
  // True when a trip of zoomies started. A ledge too narrow, or the cursor on it, skips them and the day is not used.
  function zoomiesStart(level) {
    const d = call("clock");
    if (!(d instanceof Date) || Number.isNaN(d.getTime())) return false;
    if (level !== "present" || call("liveliness") === "calm") return false;
    const day = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
    if (day === zoomiesDay) { zoomiesOwed = false; return false; }
    const hour = d.getHours();
    if (!zoomiesOwed && !(hour >= ZOOMIES_FROM_HOUR && hour < ZOOMIES_TO_HOUR)) return false;
    const f = frame();
    if (!f) return false;
    const stable = ledges(f, true).filter((l) => l.stable !== false);
    const ledge = ledgeAt(stable, f.feet.x, f.feet.y);
    if (!ledge) return false;
    const cursor = call("getCursor");
    const m = CURSOR_PLAN_MARGIN_PX;
    if (cursor && cursor.x >= ledge.left - m && cursor.x <= ledge.right + m && cursor.y >= ledge.y - f.height - m && cursor.y <= ledge.y + m) return false;
    const reduced = call("reducedMotion") === true;
    const plan = reduced ? { legs: [{ type: "hop" }], ms: 0 } : planZoomies({ ledge, at: f.feet, halfWidth: f.halfWidth, random });
    if (!plan) return false;
    zoomiesDay = day;
    zoomiesOwed = false;
    stats.zoomies++;
    log(`pet life: zoomies (${reduced ? "a hop" : plan.legs.length + " sprints, " + plan.ms + " ms"})`);
    void startTrip({ legs: plan.legs.map((leg) => ({ ...leg, noLook: true })), label: "zoomies" });
    return true;
  }

  // The setting nyxPetPlayHide: in place of a trip the pet may hide behind a window. No random draw is made unless the
  // setting is on and every other condition holds, so a seeded run with the setting off draws exactly what it did.
  function petStartsRound(level) {
    if (call("playHide") !== true || call("liveliness") === "calm" || level !== "present") return false;
    if (call("reducedMotion") === true) return false; // a round jumps; the pet does not do that unprompted under Reduce motion
    if (now() - lastPetRoundAt < PET_ROUND_GAP_MS) return false;
    if (!(random() < PET_ROUND_CHANCE)) return false;
    if (!hideAndSeek("pet")) return false;
    lastPetRoundAt = now();
    return true;
  }

  function setEnabled(value) {
    const next = !!value;
    if (next === enabled) return;
    enabled = next;
    if (enabled) {
      nextTripAt = now() + cfg().quietMs;
      if (tired.spot && call("pinned") === true) keepSpot();
      tired.spot = null; // chosen again: the screens may have changed
      lastSeen = null;
      homeOnWindow = undefined;
      homeCheckAt = 0;
      settleOwed = true;
      brainTimer = setIntervalFn(brain, BRAIN_MS);
    } else {
      lookFile = null;
      setPose(null);
      if (requestTimer !== null) { clearTimeoutFn(requestTimer); requestTimer = null; }
      if (brainTimer) clearIntervalFn(brainTimer);
      brainTimer = null;
      cancel(trip);
      cancel(homing);
      trip = null;
      homing = null;
      finishMotion();
    }
  }

  // The owner grabbed the pet: stop everything; the drop sets the new home.
  function onDragStart() {
    held = true;
    endPose();
    drawn();
    if (trip) trip.token.noPop = true;
    cancel(trip);
    cancel(homing);
    trip = null;
    homing = null;
  }

  function onDragEnd(homeOverride) {
    held = false;
    if (tired.spot && atHome()) return; // a press, not a drop: the saved home is somewhere else
    if (tired.on) tired = { ...tired, spot: null, dropped: true }; // the owner put it here: this is its home
    const b = call("getBounds");
    const target = homeOverride || (b && { x: b.x, y: b.y });
    if (target) call("setHome", { x: target.x, y: target.y });
    lastSeen = null;
    homeOnWindow = undefined;
    settleOwed = true;
    nextTripAt = now() + cfg().quietMs;
  }

  // A display changed or the PC slept: whatever a trip or a walk home planned on the old screens is void.
  function endForNewTerrain() {
    if (trip) trip.token.noPop = true;
    cancel(trip);
    cancel(homing);
    trip = null;
    homing = null;
    progress = null;
    terrainAt = -Infinity;
    homeOnWindow = undefined;
    nextTripAt = Math.max(nextTripAt, now() + cfg().quietMs);
    finishMotion();
  }

  // A home that is off every screen moves onto one. A tired pet's spot is worked out again.
  function repairHome() {
    if (tired.spot) tired.spot = tiredSpot() || tired.spot;
    const h = call("getHome");
    if (!h || !Number.isFinite(h.x) || !Number.isFinite(h.y)) return;
    const fixed = call("clampHome", h);
    if (fixed && Number.isFinite(fixed.x) && Number.isFinite(fixed.y) && (fixed.x !== h.x || fixed.y !== h.y)) call("setHome", fixed);
  }

  // Displays changed: the trip ends, home is moved onto a screen, and the pet walks there quietly. With pet life off
  // only home is repaired: the art and the position belong to another module then.
  function onDisplaysChanged() {
    if (enabled) endForNewTerrain();
    repairHome();
    if (enabled && call("isGateOpen") !== false && !atHome()) void startHoming({ animate: false });
  }

  function onSuspend() {
    if (enabled) endForNewTerrain();
  }

  // Awake again: the screens and windows may be different, so treat it like a display change.
  function onResume() {
    onDisplaysChanged();
  }

  return {
    setEnabled,
    stand,
    onDragStart,
    onDragEnd,
    onDisplaysChanged,
    onSuspend,
    onResume,
    get enabled() { return enabled; },
    // tick.js: sleep only once the owner is away and the pet is home and still.
    allowSleep: () => !enabled || (activity().level === "away" && !tired.on && !trip && !homing && !moving),
    // tick.js: an idle flourish only while the owner is quiet and the pet is home.
    allowIdleFlourish: () => !enabled || (activity().level === "present" && !tired.on && !trip && !homing && !moving),
    isBusyMoving: () => !!(trip || homing || moving || pose), // the tired pose stays up like a walk when an agent starts
    setTired,
    get isTired() { return tired.on; },
    setStill,
    setGlad,
    get isStill() { return still; },
    get isPosing() { return !!pose; },
    onReaction,
    // Find me in the menus: refused as long as the pet is tired or stays put.
    canHide: () => !still && !tired.on,
    hideAndSeek,
    requestHideAndSeek,
    react,
    isInRound: () => roundActive,
    stats: () => ({ rescues: stats.rescues, refusals: stats.refusals, rides: stats.rides, rounds: stats.rounds, zoomies: stats.zoomies, requestPending: requestTimer !== null, ladder: [...stats.ladder], polls: stats.polls, pollMs, pollMsP95: probeP95() }),
    dispose: () => setEnabled(false),
    _brain: brain,
    _mayMisstep: mayMisstep,
  };
}

module.exports = {
  LIVELINESS,
  GAIT_PX_PER_S,
  createPetLife,
  planTrip,
  seamBetween,
  createMisstepLimiter,
  isOuterEdge,
  footFrame,
  windowForFeet,
  livelinessOf,
};
