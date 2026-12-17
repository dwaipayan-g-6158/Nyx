"use strict";

// One recording per launch: idle -> recording -> stopped. Only a real (trusted) click starts it.
function createRecorderState() {
  let state = "idle";
  return {
    get state() { return state; },
    start(evt) {
      if (state !== "idle" || !evt || evt.type !== "click" || evt.isTrusted !== true) return false;
      state = "recording";
      return true;
    },
    stop() {
      if (state !== "recording") return false;
      state = "stopped";
      return true;
    },
    indicatorVisible() { return state === "recording"; },
  };
}

// Electron's session.setDisplayMediaRequestHandler callback. The request must carry a user gesture and
// the recorder must be recording; anything else is denied before a screen is even listed.
function createDisplayMediaHandler({ getSources, allow }) {
  return async function displayMediaHandler(request, callback) {
    if (!request || request.userGesture !== true || !allow()) {
      callback(null);
      return;
    }
    let sources = null;
    try {
      sources = await getSources();
    } catch {
      sources = null;
    }
    if (!sources || sources.length === 0) {
      callback(null);
      return;
    }
    callback({ video: sources[0], audio: "loopback" });
  };
}

module.exports = { createRecorderState, createDisplayMediaHandler };
