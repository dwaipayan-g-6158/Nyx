"use strict";

// Main-process routing for the pet's hit-window actions (plan B R2, contract
// C13) and the small gate/voice decisions main.js makes for the mood engine
// and the pet behaviours. Pure: every effect comes in through deps, so it is
// tested without Electron (test/nyx-pet-actions.test.js).

const path = require("path");
const { isMood } = require("./nyx-mood-map");

const PET_ACTIONS = Object.freeze(["openChat", "startVoice", "openRadial", "dropFiles"]);
const MAX_DROP_PATHS = 64;
const MAX_PATH_LENGTH = 32767;

function isPlainObject(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// { action, anchor?, paths? } from the hit window, or null when malformed.
function parsePetAction(payload) {
  if (!isPlainObject(payload) || !PET_ACTIONS.includes(payload.action)) return null;
  const { action } = payload;
  if (action === "openRadial") {
    const anchor = payload.anchor;
    if (anchor == null) return { action, anchor: null };
    if (!isPlainObject(anchor) || !Number.isFinite(anchor.x) || !Number.isFinite(anchor.y)) return null;
    return { action, anchor: { x: anchor.x, y: anchor.y } };
  }
  if (action === "dropFiles") {
    const paths = payload.paths;
    if (!Array.isArray(paths) || paths.length === 0 || paths.length > MAX_DROP_PATHS) return null;
    if (!paths.every((p) => typeof p === "string" && p.length > 0 && p.length <= MAX_PATH_LENGTH)) return null;
    return { action, paths: paths.slice() };
  }
  return { action };
}

// deps: isHitSender(sender), isMacPlatform, isMiniBlocked(), openChat(),
// startVoice(), openRadial(anchor), classifyDrop(paths), openTerminalAt(dir),
// openDropcard(files) -> true when the dropcard surface took the files, log().
// Resolves "rejected" | "ignored" | "done" | "accepted" (drop acknowledged).
function createPetActionRouter(deps) {
  const log = typeof deps.log === "function" ? deps.log : () => {};

  function acknowledge(sender) {
    if (sender && typeof sender.send === "function"
      && !(typeof sender.isDestroyed === "function" && sender.isDestroyed())) {
      sender.send("pet-drop-accepted");
    }
  }

  async function openTerminal(dir, sender) {
    const result = await deps.openTerminalAt(dir);
    if (result && result.ok) {
      log(`drop opened terminal=${result.terminal} dir=${dir}`);
      acknowledge(sender);
      return "accepted";
    }
    log(`drop terminal launch failed: ${(result && result.message) || "unknown"}`);
    return "done";
  }

  async function drop(paths, sender) {
    // Same guards as the old pet-drop-paths handler (#459).
    if (deps.isMacPlatform) {
      log("drop ignored: OS file drop is disabled on macOS");
      return "ignored";
    }
    if (deps.isMiniBlocked()) return "ignored";
    const result = await deps.classifyDrop(paths);
    if (!result) {
      log("drop ignored: nothing usable was dropped");
      return "ignored";
    }
    if (result.kind === "terminal") return openTerminal(result.dir, sender);
    if (deps.openDropcard(result.files)) {
      acknowledge(sender);
      return "accepted";
    }
    // No pets domain or no dropcard build yet: keep the old behaviour, a
    // terminal in the first file's folder.
    return openTerminal(path.win32.dirname(result.files[0].path), sender);
  }

  async function handle(event, payload) {
    const sender = event && event.sender;
    if (!deps.isHitSender(sender)) {
      log("pet action rejected: sender is not the hit window");
      return "rejected";
    }
    const parsed = parsePetAction(payload);
    if (!parsed) {
      log("pet action rejected: malformed payload");
      return "rejected";
    }
    try {
      switch (parsed.action) {
        case "openChat": deps.openChat(); return "done";
        case "startVoice": deps.startVoice(); return "done";
        case "openRadial": deps.openRadial(parsed.anchor); return "done";
        case "dropFiles": return await drop(parsed.paths, sender);
        default: return "rejected";
      }
    } catch (err) {
      log(`pet action ${parsed.action} failed: ${(err && err.message) || err}`);
      return "done";
    }
  }

  return { handle };
}

// The mood a voice state maps to (plan B R2: the state itself when it is a mood).
function voiceStateMood(state) {
  return isMood(state) ? state : null;
}

// Calls onChange() once, on a later turn, when the gate key changed since the
// last check. Callers fire check() from inside the code that flips the flags,
// so the work is deferred until that code has finished.
function createGateWatcher({ readKey, onChange, defer = (fn) => setImmediate(fn) }) {
  let lastKey = null;
  let pending = false;
  function check() {
    if (pending) return;
    pending = true;
    defer(() => {
      pending = false;
      let key;
      try { key = readKey(); } catch { return; }
      if (key === lastKey) return;
      lastKey = key;
      onChange();
    });
  }
  return { check };
}

module.exports = {
  PET_ACTIONS,
  MAX_DROP_PATHS,
  parsePetAction,
  createPetActionRouter,
  voiceStateMood,
  createGateWatcher,
};
