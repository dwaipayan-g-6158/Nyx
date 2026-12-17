"use strict";

// Domain "personality" (plan A2 Task 4): list, get, set and the resolved
// instructions. main.js and the chat reach getInstructions() through
// nyxUi.modules.personality (plan A2 Request 5). Settings are written only
// through deps.settingsController.

const { PERSONALITY_IDS, listPersonalities, getInstructions, cleanCustom } = require("./nyx-personality");

const NAME_NOTE = /^Name:\s*(\S.*)$/i;

function errorText(result, fallback) {
  return result && typeof result.message === "string" && result.message ? result.message : fallback;
}

function create(deps) {
  function prefs() {
    return deps.settingsController.getSnapshot() || {};
  }

  // The personal note "Name: X" the onboarding writes. A locked or unreadable
  // vault just means no name.
  function userName() {
    try {
      const notes = (deps.store.read() || {}).notes || [];
      for (const note of notes) {
        const m = note && note.category === "personal" && typeof note.text === "string" ? NAME_NOTE.exec(note.text) : null;
        if (m) return m[1].trim();
      }
    } catch {
      // fall through
    }
    return undefined;
  }

  function instructions() {
    return getInstructions(prefs(), { userName: userName() });
  }

  async function write(key, value) {
    const result = await deps.settingsController.applyUpdate(key, value);
    if (!result || result.status !== "ok") throw new Error(errorText(result, "The setting could not be saved"));
  }

  const handlers = {
    list: () => listPersonalities(),
    get: () => {
      const p = prefs();
      return {
        id: PERSONALITY_IDS.includes(p.nyxPersonality) ? p.nyxPersonality : "companion",
        custom: typeof p.nyxPersonalityCustom === "string" ? p.nyxPersonalityCustom : "",
        instructions: instructions(),
      };
    },
    set: async (payload) => {
      const id = payload && payload.id;
      if (!PERSONALITY_IDS.includes(id)) throw new Error("unknown personality: " + String(id));
      if (id !== "custom") {
        await write("nyxPersonality", id);
        return { status: "ok" };
      }
      const text = cleanCustom(payload.custom);
      if (!text) throw new Error("Write a few words describing how Nyx should behave");
      const before = prefs().nyxPersonality;
      await write("nyxPersonality", "custom");
      try {
        await write("nyxPersonalityCustom", text);
      } catch (err) {
        if (before !== "custom") await deps.settingsController.applyUpdate("nyxPersonality", before);
        throw err;
      }
      return { status: "ok" };
    },
    getInstructions: () => instructions(),
  };

  return { handlers, getInstructions: instructions };
}

module.exports = { create };
