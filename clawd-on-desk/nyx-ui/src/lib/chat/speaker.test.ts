// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createSpeaker } from "./speaker";
import type { VoicePrefs } from "./types";

function prefsStore(over: Partial<VoicePrefs> = {}) {
  let p: VoicePrefs = { live: true, silence: false, aloud: true, auto: false, language: "", engine: "", voice: "", micId: "", rate: 0, ...over };
  return { get: () => p, set: (patch: Partial<VoicePrefs>) => { p = { ...p, ...patch }; return p; } };
}
function deferred() { let resolve!: () => void; const promise = new Promise<void>((r) => { resolve = r; }); return { promise, resolve }; }

describe("createSpeaker", () => {
  it("speaks sentences in order through Windows speech and reports state", async () => {
    const spoken: string[] = [];
    const states: boolean[] = [];
    const chat = { speak: vi.fn(async ({ text }: { text: string }) => { spoken.push(text); return true; }), stopSpeech: vi.fn(async () => {}), neural: vi.fn() };
    const s = createSpeaker({ chat, prefs: prefsStore(), native: true, onState: (v) => states.push(v) });
    const feed = s.stream();
    feed("One two. Three");
    feed(" four!", true);
    expect(await s.drained()).toBe(true);
    expect(spoken).toEqual(["One two.", "Three four!"]);
    expect(s.last).toBe("One two. Three four!");
    expect(states.at(-1)).toBe(false);
    expect(s.speaking).toBe(false);
  });
  it("stays quiet when aloud is off unless forced", async () => {
    const chat = { speak: vi.fn(async () => true), stopSpeech: vi.fn(async () => {}), neural: vi.fn() };
    const s = createSpeaker({ chat, prefs: prefsStore({ aloud: false }), native: true });
    await s.speak("Hello there.");
    expect(chat.speak).not.toHaveBeenCalled();
    await s.speak("Hello there.", true);
    expect(chat.speak).toHaveBeenCalledTimes(1);
  });
  it("says nothing, even when forced, while the host reports a call is being recorded", async () => {
    const chat = { speak: vi.fn(async () => true), stopSpeech: vi.fn(async () => {}), neural: vi.fn() };
    let quiet = true;
    const s = createSpeaker({ chat, prefs: prefsStore(), native: true, quiet: () => quiet });
    await s.speak("Hello there.", true);
    await s.speak("Hello there.");
    expect(chat.speak).not.toHaveBeenCalled();
    quiet = false;
    await s.speak("Hello there.");
    expect(chat.speak).toHaveBeenCalledTimes(1);
  });
  it("stop() drops queued sentences", async () => {
    const gate = deferred();
    const spoken: string[] = [];
    const chat = { speak: vi.fn(async ({ text }: { text: string }) => { spoken.push(text); await gate.promise; return true; }), stopSpeech: vi.fn(async () => {}), neural: vi.fn() };
    const s = createSpeaker({ chat, prefs: prefsStore(), native: true });
    s.stream()("First. Second. Third.", true);
    await vi.waitFor(() => expect(spoken).toEqual(["First."]));
    const drained = s.drained();
    s.stop();
    gate.resolve();
    expect(await drained).toBe(false);
    await new Promise((r) => setTimeout(r, 0));
    expect(spoken).toEqual(["First."]);
    expect(chat.stopSpeech).toHaveBeenCalled();
  });
  it("a Kokoro failure falls back to Windows speech with a notice", async () => {
    const notices: string[] = [];
    const prefs = prefsStore({ engine: "af_heart" });
    const chat = { speak: vi.fn(async () => true), stopSpeech: vi.fn(async () => {}), neural: vi.fn(async () => { throw new Error("Local voice unavailable"); }) };
    const s = createSpeaker({ chat, prefs, native: true, onNotice: (n) => notices.push(n) });
    await s.speak("Hi.");
    expect(chat.speak).toHaveBeenCalledWith({ text: "Hi.", voice: "", rate: 0 });
    expect(notices).toEqual(["Kokoro unavailable. Using Windows speech."]);
    expect(prefs.get().engine).toBe("");
  });
  it("plays Kokoro audio through an analyser", async () => {
    const ended: (() => void)[] = [];
    const ctx = {
      resume: async () => {}, destination: {}, sampleRate: 24000,
      decodeAudioData: async () => ({ sampleRate: 24000, numberOfChannels: 1, length: 10, getChannelData: () => new Float32Array(10) }),
      createBuffer: () => ({ copyToChannel() {} }),
      createAnalyser: () => ({ fftSize: 0, connect() {} }),
      createBufferSource: () => { const src = { buffer: null, onended: null as null | (() => void), connect() {}, start() { ended.push(() => src.onended?.()); }, stop() {} }; return src; },
    };
    const chat = { speak: vi.fn(async () => true), stopSpeech: vi.fn(async () => {}), neural: vi.fn(async () => btoa("RIFF")) };
    const s = createSpeaker({ chat, prefs: prefsStore({ engine: "af_heart" }), native: true, audio: () => ctx as unknown as AudioContext });
    const done = s.speak("Hi.");
    await vi.waitFor(() => expect(ended).toHaveLength(1));
    expect(s.analyser).not.toBeNull();
    expect(s.speaking).toBe(true);
    ended[0]();
    expect(await done).toBe(true);
    expect(chat.speak).not.toHaveBeenCalled();
  });
});
