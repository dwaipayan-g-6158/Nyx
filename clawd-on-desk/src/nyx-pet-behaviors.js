"use strict";

// Nyx pet behaviours (plan B Task 7): sit-on-taskbar, cursor-follow tilt and
// the idle-stretch pref hand-off to the render window. Main wires it (R2):
// createPetBehaviors() with the settings snapshot, pet/work-area probes,
// send() to the render window and the roam module's moveTo(). Nothing polls
// unless cursor-follow is on, the theme has no eye tracking and the pet is
// visible; the stretch itself rides the renderer's wake-from-doze signal.

const CURSOR_POLL_MS = 100;
const MAX_TILT_DEG = 8;
const TILT_SPAN_PX = 400;

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

function pickTaskbarTarget(bounds, wa, visibleBottomMargin, randomFn) {
  const r = clamp(Number(typeof randomFn === "function" ? randomFn() : Math.random()) || 0, 0, 1);
  const span = Math.max(0, wa.width - bounds.width);
  return {
    x: wa.x + Math.round(span * r),
    y: wa.y + wa.height - bounds.height + (Number(visibleBottomMargin) || 0),
  };
}

function cursorTiltDeg(petCenterX, cursorX) {
  const raw = ((cursorX - petCenterX) / TILT_SPAN_PX) * MAX_TILT_DEG;
  const deg = Math.round(clamp(raw, -MAX_TILT_DEG, MAX_TILT_DEG));
  return deg === 0 ? 0 : deg; // no -0
}

function roamSvgFor(dx, reactions) {
  const drag = reactions && reactions.drag;
  if (!drag || !dx) return undefined;
  return (dx < 0 ? drag.fileLeft : drag.fileRight) || undefined;
}

function createPetBehaviors(options = {}) {
  const readPrefs = typeof options.prefs === "function" ? options.prefs : () => options.prefs || {};
  const probes = options.probes || {};
  const send = options.send || (() => {});
  const roam = options.roam || null;
  const setIntervalFn = options.setIntervalFn || setInterval;
  const clearIntervalFn = options.clearIntervalFn || clearInterval;

  let pollTimer = null;
  let lastDeg = 0;

  function probe(name, fallback) {
    try {
      return typeof probes[name] === "function" ? probes[name]() : fallback;
    } catch {
      return fallback;
    }
  }

  function prefs() {
    return readPrefs() || {};
  }

  // Keeps the pet's current x (randomFn maps it back onto the span), so a
  // drop or a pref change only lowers the pet onto the taskbar.
  function sit() {
    if (!roam || typeof roam.moveTo !== "function") return;
    const bounds = probe("getPetBounds", null);
    if (!bounds) return;
    const wa = typeof probes.getWorkArea === "function" ? probes.getWorkArea(bounds) : null;
    if (!wa) return;
    const margin = typeof probes.getVisibleBottomMargin === "function" ? probes.getVisibleBottomMargin(bounds) : 0;
    const span = wa.width - bounds.width;
    const keepX = () => (span > 0 ? (bounds.x - wa.x) / span : 0);
    const target = pickTaskbarTarget(bounds, wa, margin, keepX);
    roam.moveTo(target.x, target.y);
  }

  function sendTilt(deg) {
    lastDeg = deg;
    send("mood:tilt", { deg });
  }

  function stopPoll() {
    if (pollTimer === null) return;
    clearIntervalFn(pollTimer);
    pollTimer = null;
    sendTilt(0);
  }

  function poll() {
    if (!probe("isGateOpen", false)) {
      stopPoll();
      return;
    }
    const bounds = probe("getPetBounds", null);
    const cursor = probe("getCursor", null);
    if (!bounds || !cursor) return;
    const deg = cursorTiltDeg(bounds.x + bounds.width / 2, cursor.x);
    if (deg !== lastDeg) sendTilt(deg);
  }

  function syncCursorFollow(p) {
    // A theme with look art is looked after by the pet life engine (it shows the look frame toward the cursor); the tilt
    // is for the themes without one.
    const want = p.nyxCursorFollow === true && !probe("hasEyeTracking", false) && !probe("hasLookArt", false) && probe("isGateOpen", false);
    if (want && pollTimer === null) {
      pollTimer = setIntervalFn(poll, CURSOR_POLL_MS);
    } else if (!want) {
      stopPoll();
    }
  }

  function refresh() {
    const p = prefs();
    send("mood:behavior", { kind: "prefs", idleStretch: p.nyxIdleStretch === true, petLife: p.nyxPetLife !== false, lessMotion: p.nyxReducedMotion === true });
    if (p.nyxSitOnTaskbar === true && p.nyxPetPinned !== true) sit();
    syncCursorFollow(p);
  }

  function onDragEnd() {
    if (prefs().nyxSitOnTaskbar === true && prefs().nyxPetPinned !== true) sit();
  }

  function dispose() {
    if (pollTimer !== null) clearIntervalFn(pollTimer);
    pollTimer = null;
  }

  return { refresh, onDragEnd, dispose };
}

module.exports = {
  CURSOR_POLL_MS,
  MAX_TILT_DEG,
  pickTaskbarTarget,
  cursorTiltDeg,
  roamSvgFor,
  createPetBehaviors,
};
