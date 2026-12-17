"use strict";

const test = require("node:test");
const assert = require("node:assert");

const map = require("../src/nyx-mood-map");
const { STATE_PRIORITY } = require("../src/state-priority");

test("MOODS follows the C7 order and every mood has an overlay", () => {
  assert.deepStrictEqual(map.MOODS, [
    "idle", "listening", "thinking", "speaking", "reading", "remembering",
    "success", "confused", "error", "sleeping", "reminder",
  ]);
  assert.deepStrictEqual(map.OVERLAY_BY_MOOD, {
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
});

test("(b) agent permission, error and mini states win over a mood", () => {
  for (const state of ["error", "notification", "sweeping", "attention", "mini-idle"]) {
    assert.strictEqual(map.moodWins(state, "listening"), false, state);
  }
  for (const state of ["working", "thinking", "juggling", "carrying", "idle", "roam", "sleeping", "dozing"]) {
    assert.strictEqual(map.moodWins(state, "listening"), true, state);
  }
});

test("(b) the idle mood never wins and unknown moods never win", () => {
  assert.strictEqual(map.moodWins("working", "idle"), false);
  assert.strictEqual(map.moodWins("working", "dancing"), false);
});

test("the inlined priority table matches state-priority.js", () => {
  for (const [state, priority] of Object.entries(STATE_PRIORITY)) {
    assert.strictEqual(map.AGENT_PRIORITY[state], priority, state);
  }
});

test("(e) resolveMoodFile falls back through the state table", () => {
  assert.deepStrictEqual(map.MOOD_STATE_FALLBACK, {
    thinking: "thinking",
    reading: "thinking",
    success: "attention",
    error: "error",
    reminder: "notification",
  });
  const states = { attention: ["att.gif"], idle: ["i.gif"], thinking: ["t.gif"], error: ["e.gif"], notification: ["n.gif"] };
  assert.strictEqual(map.resolveMoodFile(null, "success", { attention: ["att.gif"], idle: ["i.gif"] }), "att.gif");
  assert.strictEqual(map.resolveMoodFile(null, "success", { attention: [], idle: ["i.gif"] }), "i.gif");
  assert.strictEqual(map.resolveMoodFile(null, "reading", states), "t.gif");
  assert.strictEqual(map.resolveMoodFile(null, "error", states), "e.gif");
  assert.strictEqual(map.resolveMoodFile(null, "reminder", states), "n.gif");
  assert.strictEqual(map.resolveMoodFile(null, "listening", states), "i.gif");
  assert.strictEqual(map.resolveMoodFile(null, "sleeping", states), "i.gif");
  assert.strictEqual(map.resolveMoodFile({ success: "yay.svg" }, "success", states), "yay.svg");
  assert.strictEqual(map.resolveMoodFile(null, "success", {}), null);
});

test("(f) pickDisplay keeps the agent visual for idle and shows the mood when it wins", () => {
  assert.deepStrictEqual(
    map.pickDisplay({ agentState: "working", agentSvg: "w.gif", mood: "idle", moodFile: "i.gif" }),
    { file: "w.gif", source: "agent" }
  );
  assert.deepStrictEqual(
    map.pickDisplay({ agentState: "working", agentSvg: "w.gif", mood: "thinking", moodFile: "t.svg" }),
    { file: "t.svg", source: "mood" }
  );
  // A permission request mid-mood keeps the agent visual; when the mood decays
  // to idle the last agent visual comes back.
  assert.deepStrictEqual(
    map.pickDisplay({ agentState: "notification", agentSvg: "n.gif", mood: "thinking", moodFile: "t.svg" }),
    { file: "n.gif", source: "agent" }
  );
  assert.deepStrictEqual(
    map.pickDisplay({ agentState: "working", agentSvg: "w.gif", mood: "thinking", moodFile: null }),
    { file: "w.gif", source: "agent" }
  );
});

test("the map is also published on globalThis for the renderer", () => {
  assert.strictEqual(globalThis.NyxMoodMap.pickDisplay, map.pickDisplay);
});
