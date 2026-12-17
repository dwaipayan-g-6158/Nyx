"use strict";

// Nyx mood precedence and file resolution (plan B Task 1).
//
// Pure, with no require(): the pet render window loads this file through a
// <script> tag, so it publishes globalThis.NyxMoodMap as well as
// module.exports (the same dual export as default-theme.js).

(function initNyxMoodMap(root) {
  const MOODS = Object.freeze([
    "idle", "listening", "thinking", "speaking", "reading", "remembering",
    "success", "confused", "error", "sleeping", "reminder",
  ]);

  /** @typedef {"none"|"waveform"|"glow-tilt"|"bob"|"particles"|"bounce"|"tilt"|"concern"|"dim"|"wave"} OverlayKind */
  const OVERLAY_BY_MOOD = Object.freeze({
    idle: "none",
    listening: "waveform",
    thinking: "glow-tilt",
    speaking: "bob",
    reading: "none",
    remembering: "particles",
    success: "bounce",
    confused: "tilt",
    error: "concern",
    sleeping: "dim",
    reminder: "wave",
  });

  // Inlined from src/state-priority.js (the browser has no require);
  // test/nyx-mood-map.test.js keeps the two in step.
  const AGENT_PRIORITY = Object.freeze({
    error: 8,
    notification: 7,
    sweeping: 6,
    attention: 5,
    carrying: 4,
    juggling: 4,
    working: 3,
    thinking: 2,
    idle: 1,
    roam: 1,
    sleeping: 0,
  });

  // A theme without a "moods" key shows the file of this agent state;
  // moods not listed fall back to idle.
  const MOOD_STATE_FALLBACK = Object.freeze({
    thinking: "thinking",
    reading: "thinking",
    success: "attention",
    error: "error",
    reminder: "notification",
  });

  function isMood(mood) {
    return typeof mood === "string" && MOODS.indexOf(mood) !== -1;
  }

  function moodWins(agentState, mood) {
    if (!isMood(mood) || mood === "idle") return false;
    if (typeof agentState === "string" && agentState.indexOf("mini-") === 0) return false;
    const priority = AGENT_PRIORITY[agentState] || 0;
    return priority < 5;
  }

  function firstFile(files) {
    return Array.isArray(files) && typeof files[0] === "string" && files[0] ? files[0] : null;
  }

  function resolveMoodFile(moods, mood, stateFiles) {
    if (moods && typeof moods[mood] === "string" && moods[mood]) return moods[mood];
    const states = stateFiles || {};
    const fallbackState = MOOD_STATE_FALLBACK[mood] || "idle";
    return firstFile(states[fallbackState]) || firstFile(states.idle);
  }

  function pickDisplay({ agentState, agentSvg, mood, moodFile } = {}) {
    if (moodFile && moodWins(agentState, mood)) return { file: moodFile, source: "mood" };
    return { file: agentSvg, source: "agent" };
  }

  const api = {
    MOODS,
    OVERLAY_BY_MOOD,
    AGENT_PRIORITY,
    MOOD_STATE_FALLBACK,
    isMood,
    moodWins,
    resolveMoodFile,
    pickDisplay,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.NyxMoodMap = api;
})(typeof globalThis !== "undefined" ? globalThis : null);
