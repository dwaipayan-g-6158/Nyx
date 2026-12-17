"use strict";

// Nyx mood engine (plan B Task 1, contract C7). Holds the current mood, its
// timeout and the overlay gate, and pushes mood:change / mood:level to the pet
// render window through the injected send(). No timer runs while idle: the
// only timers are a mood's TTL and, while a frame overlay is showing, a 2 s
// fullscreen poll.

const { MOODS, OVERLAY_BY_MOOD, isMood } = require("./nyx-mood-map");

const MOOD_TTL_MS = Object.freeze({
  listening: 60000,
  thinking: 60000,
  speaking: 120000,
  reading: 60000,
  remembering: 2500,
  success: 2500,
  confused: 3000,
  error: 4000,
  reminder: 6000,
});

const ONE_SHOT_MOODS = new Set(["remembering", "success", "confused", "error", "reminder"]);
const FRAME_OVERLAYS = new Set(["waveform", "bob", "particles"]);
const LEVEL_MOODS = new Set(["listening", "speaking"]);
const FULLSCREEN_POLL_MS = 2000;
const LEVEL_MIN_GAP_MS = 50;

function createMoodEngine(options = {}) {
  const now = options.now || Date.now;
  const setTimeoutFn = options.setTimeoutFn || setTimeout;
  const clearTimeoutFn = options.clearTimeoutFn || clearTimeout;
  const setIntervalFn = options.setIntervalFn || setInterval;
  const clearIntervalFn = options.clearIntervalFn || clearInterval;
  const send = options.send || (() => {});
  const probes = options.probes || {};

  let held = null; // { mood, ttlMs, timer }
  let oneShot = null; // { mood, timer }
  let pollTimer = null;
  let lastLevelAt = -Infinity;
  let lastSentKey = "";

  function probe(name) {
    try {
      return typeof probes[name] === "function" ? !!probes[name]() : false;
    } catch {
      return false;
    }
  }

  function display() {
    if (oneShot) return oneShot.mood;
    if (held) return held.mood;
    return "idle";
  }

  function softGated() {
    return probe("isPetHidden") || probe("isDnd") || probe("isMiniMode");
  }

  function wantsPoll(mood, lowResource) {
    let overlay = OVERLAY_BY_MOOD[mood] || "none";
    if (lowResource && overlay === "particles") overlay = "none";
    return FRAME_OVERLAYS.has(overlay);
  }

  function syncPoll(mood, lowResource, gatedSoft) {
    const want = !gatedSoft && wantsPoll(mood, lowResource);
    if (want && pollTimer === null) {
      pollTimer = setIntervalFn(() => emit(false), FULLSCREEN_POLL_MS);
    } else if (!want && pollTimer !== null) {
      clearIntervalFn(pollTimer);
      pollTimer = null;
    }
  }

  function computeChange() {
    const mood = display();
    const lowResource = probe("isLowResource");
    const gatedSoft = softGated();
    const gated = gatedSoft || probe("isForegroundFullscreen");
    let overlay = OVERLAY_BY_MOOD[mood] || "none";
    if (lowResource && overlay === "particles") overlay = "none";
    if (gated) overlay = "none";
    return { change: { mood, overlay, base: !gated, lowResource }, gatedSoft };
  }

  function emit(force) {
    const { change, gatedSoft } = computeChange();
    syncPoll(change.mood, change.lowResource, gatedSoft);
    const key = JSON.stringify(change);
    if (!force && key === lastSentKey) return change;
    lastSentKey = key;
    send("mood:change", change);
    return change;
  }

  function clearHeld() {
    if (held && held.timer !== null) clearTimeoutFn(held.timer);
    held = null;
  }

  function clearOneShot() {
    if (oneShot && oneShot.timer !== null) clearTimeoutFn(oneShot.timer);
    oneShot = null;
  }

  function armHeld() {
    if (!held) return;
    if (held.timer !== null) clearTimeoutFn(held.timer);
    held.timer = null;
    if (!(held.ttlMs > 0)) return;
    held.timer = setTimeoutFn(() => {
      held = null;
      emit(false);
    }, held.ttlMs);
  }

  function ttlFor(mood, opts) {
    if (opts && Number.isFinite(opts.ttlMs) && opts.ttlMs > 0) return opts.ttlMs;
    return MOOD_TTL_MS[mood] || 0;
  }

  function setMood(mood, opts) {
    if (!isMood(mood)) return false;
    if (mood === "idle") {
      clearOneShot();
      clearHeld();
    } else if (ONE_SHOT_MOODS.has(mood)) {
      clearOneShot();
      const entry = { mood, timer: null };
      entry.timer = setTimeoutFn(() => {
        if (oneShot !== entry) return;
        oneShot = null;
        emit(false);
      }, ttlFor(mood, opts));
      oneShot = entry;
    } else {
      clearHeld();
      held = { mood, ttlMs: ttlFor(mood, opts), timer: null };
      armHeld();
    }
    emit(true);
    return true;
  }

  function setLevel(level) {
    const mood = display();
    if (!LEVEL_MOODS.has(mood)) return;
    if (held && held.mood === mood) armHeld();
    const t = now();
    if (t - lastLevelAt < LEVEL_MIN_GAP_MS) return;
    if (softGated() || probe("isForegroundFullscreen")) return;
    lastLevelAt = t;
    const n = Number(level);
    const clamped = Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
    send("mood:level", clamped);
  }

  function refreshGate() {
    emit(false);
  }

  function getState() {
    return { held: held ? held.mood : null, oneShot: oneShot ? oneShot.mood : null, display: display() };
  }

  function dispose() {
    clearOneShot();
    clearHeld();
    if (pollTimer !== null) clearIntervalFn(pollTimer);
    pollTimer = null;
  }

  return { setMood, setLevel, refreshGate, getState, dispose };
}

let installed = null;

function installMoodEngine(engine) {
  installed = engine || null;
}

function setMood(mood, opts) {
  if (!installed) return false;
  return installed.setMood(mood, opts) !== false;
}

function setLevel(level) {
  if (!installed) return false;
  installed.setLevel(level);
  return true;
}

module.exports = {
  MOODS,
  MOOD_TTL_MS,
  createMoodEngine,
  installMoodEngine,
  setMood,
  setLevel,
};
