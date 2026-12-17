"use strict";

// Domain "onboarding" (plan A2 Task 6): the v2 wizard's calls into the existing
// onboarding logic in minicpm-onboarding.js, which is reached through
// deps.onboarding.invoke (a getter: the wizard is created after the domains
// register) and never required here. Settings are written only through
// deps.settingsController; the name goes into the encrypted store as a pinned
// personal note.

const { applyOps } = require("./nyx-store-ops");
const { recommendProfile } = require("./nyx-profile");
const { PERSONALITY_IDS } = require("./nyx-personality");
const { hardwareFor } = require("./nyx-ui-engine");

const NAME_MAX = 40;
const NAME_NOTE = /^Name:\s*(\S.*)$/i;

function createWith(deps, overrides = {}) {
  function wizard() {
    const ob = deps.onboarding;
    if (!ob || typeof ob.invoke !== "function") throw new Error("Onboarding is not ready yet");
    return ob;
  }

  const call = (channel, payload) => wizard().invoke(channel, payload);

  function snapshot() {
    return deps.settingsController.getSnapshot() || {};
  }

  function findNameNote(doc) {
    for (const note of (doc && doc.notes) || []) {
      if (note && note.category === "personal" && typeof note.text === "string" && NAME_NOTE.test(note.text)) return note;
    }
    return null;
  }

  function storedName() {
    try {
      const note = findNameNote(deps.store.read());
      return note ? NAME_NOTE.exec(note.text)[1].trim() : "";
    } catch {
      return "";
    }
  }

  // Empty is allowed (the owner may skip the name); anything else is plain text.
  function cleanName(value) {
    if (value === undefined || value === null) return "";
    if (typeof value !== "string") throw new Error("name must be text");
    const name = value.trim();
    if (name.length > NAME_MAX) throw new Error("name must be at most " + NAME_MAX + " characters");
    if (/[\u0000-\u001f\u007f]/.test(name)) throw new Error("name cannot contain control characters");
    return name;
  }

  async function probe(channel) {
    try { return (await call(channel)) || {}; } catch { return {}; }
  }

  async function saveName(name) {
    try {
      deps.store.update((doc) => {
        const text = "Name: " + name;
        const existing = findNameNote(doc);
        return applyOps(doc, [existing
          ? { op: "set", collection: "notes", id: existing.id, value: { text } }
          : { op: "add", collection: "notes", value: { text, category: "personal", tags: [], pinned: true } }]);
      });
      return true;
    } catch {
      return false;
    }
  }

  const handlers = {
    getState: async () => {
      const state = await call("onboarding:get-state");
      const [disk, platform] = await Promise.all([probe("onboarding:disk-info"), probe("onboarding:platform-info")]);
      const hardware = overrides.getHardware ? overrides.getHardware() : hardwareFor(deps);
      const prefs = snapshot();
      return {
        ...state,
        hardware,
        recommended: recommendProfile(hardware),
        profile: prefs.nyxProfile,
        personality: prefs.nyxPersonality,
        name: storedName(),
        diskOk: disk.ok === true,
        chip: typeof platform.chip === "string" && platform.chip ? platform.chip : null,
      };
    },
    startModelDownload: () => call("onboarding:start-model-download"),
    pickLocalModel: () => call("onboarding:pick-local-model"),
    warmup: () => call("onboarding:warmup"),
    restartSidecar: () => call("onboarding:restart-sidecar"),

    // The sentinel is written last, so an interrupted finish shows the wizard again.
    complete: async (req) => {
      wizard();
      const name = cleanName(req && req.name);
      const personality = req && req.personality;
      if (!PERSONALITY_IDS.includes(personality) || personality === "custom") {
        throw new Error("personality must be one of the built-in personalities");
      }
      const written = await deps.settingsController.applyUpdate("nyxPersonality", personality);
      if (!written || written.status !== "ok") {
        throw new Error((written && written.message) || "The personality could not be saved");
      }
      const nameSaved = name ? await saveName(name) : false;
      const profile = snapshot().nyxProfile;
      await call("onboarding:complete", { extra: { onboardingVersion: 2, profile, personality } });
      return { ok: true, nameSaved };
    },
  };

  return { handlers };
}

function create(deps) {
  return createWith(deps);
}

module.exports = { create, createWith };
