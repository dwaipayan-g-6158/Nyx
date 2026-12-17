"use strict";

// Domain "voiceSetup" (plan A2 Task 5): the Settings voice section's voice list,
// preview and local-voice install. It drives the chat's own speech and Kokoro
// workers (minicpmChat.getVoice()); it never starts a second worker. While the
// chat does not exist yet every call answers "unavailable".

const SAMPLE_TEXT = "Hi, I'm Nyx. This is my voice.";
const KOKORO = Object.freeze([
  { id: "af_heart", label: "Heart" },
  { id: "am_michael", label: "Michael" },
  { id: "bf_emma", label: "Emma" },
]);
const WINDOWS_VOICE_MAX = 200;
const UNAVAILABLE = Object.freeze({ kind: "error", code: "unavailable" });

function clampRate(value) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.max(-5, Math.min(5, n)) : 0;
}

function create(deps) {
  // Read late: the chat is created after the domains register.
  function voice() {
    const chat = deps.minicpmChat;
    const v = chat && typeof chat.getVoice === "function" ? chat.getVoice() : null;
    return v && v.speech && v.neural ? v : null;
  }

  const handlers = {
    listVoices: async () => {
      let windows = [];
      const v = voice();
      if (v) {
        try {
          const names = await v.speech.voices();
          windows = Array.isArray(names) ? names.filter((n) => typeof n === "string") : [];
        } catch {
          windows = [];
        }
      }
      return { windows, kokoro: KOKORO.map((k) => ({ ...k })) };
    },

    sample: async (req) => {
      const engine = req && req.engine;
      if (engine !== "kokoro" && engine !== "windows") throw new Error("unknown engine: " + String(engine));
      const rate = clampRate(req.rate);
      const name = req.voice === undefined || req.voice === "" ? undefined : req.voice;
      if (engine === "kokoro") {
        const id = name === undefined ? KOKORO[0].id : name;
        if (!KOKORO.some((k) => k.id === id)) throw new Error("unknown voice: " + String(name));
        const v = voice();
        if (!v) return { ...UNAVAILABLE };
        try {
          return { kind: "audio", base64: await v.neural.request({ text: SAMPLE_TEXT, voice: id, rate }) };
        } catch {
          return { ...UNAVAILABLE };
        }
      }
      if (name !== undefined && (typeof name !== "string" || name.length > WINDOWS_VOICE_MAX)) {
        throw new Error("unknown voice: " + String(name).slice(0, 40));
      }
      const v = voice();
      if (!v) return { ...UNAVAILABLE };
      try {
        await v.speech.speak({ text: SAMPLE_TEXT, voice: name || "", rate });
        return { kind: "played" };
      } catch {
        return { ...UNAVAILABLE };
      }
    },

    installKokoro: async () => {
      const v = voice();
      if (!v) return { ok: false };
      try {
        await v.neural.request({ install: true });
        return { ok: true };
      } catch {
        return { ok: false };
      }
    },

    stop: () => {
      const v = voice();
      if (v) v.speech.stop();
    },
  };

  return { handlers };
}

module.exports = { create };
