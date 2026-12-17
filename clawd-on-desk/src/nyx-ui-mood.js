"use strict";

// nyx-ui domain "mood" (contract C7): nyx.invoke("mood", "set", { mood })
// and nyx.invoke("mood", "level", { level }). Both forward to the engine that
// main.js installs with nyx-mood.installMoodEngine(); before that they are
// no-ops that return false.

const nyxMood = require("./nyx-mood");

function create() {
  return {
    handlers: {
      set(payload) {
        const mood = payload && payload.mood;
        if (typeof mood !== "string" || !mood) throw new Error("mood.set needs { mood }");
        const opts = payload && Number.isFinite(payload.ttlMs) ? { ttlMs: payload.ttlMs } : undefined;
        return nyxMood.setMood(mood, opts);
      },
      level(payload) {
        const level = typeof payload === "number" ? payload : payload && payload.level;
        return nyxMood.setLevel(level);
      },
    },
  };
}

module.exports = { create };
