// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createMoodDriver } from "./mood";
import { createSpeaker } from "./speaker";
import type { VoicePrefs } from "./types";
import { createVoiceLoop, type LoopRecorder, type RecorderHooks, type VoiceState } from "./voice-loop";

const tick = () => new Promise((r) => setTimeout(r, 0));
async function until(cond: () => boolean, label = "condition") {
  for (let i = 0; i < 400; i++) { if (cond()) return; await new Promise((r) => setTimeout(r, 2)); }
  throw new Error("timeout: " + label);
}

function harness(o: { prefs?: Partial<VoicePrefs>; transcribe?: (wav: unknown, signal: AbortSignal) => Promise<string>; moodReject?: boolean; canSend?: () => boolean } = {}) {
  const prefsValue: VoicePrefs = { live: false, silence: false, aloud: true, auto: false, language: "", engine: "", voice: "", micId: "", rate: 0, ...o.prefs };
  const prefs = { get: () => prefsValue, set: (p: Partial<VoicePrefs>) => Object.assign(prefsValue, p) };
  const rec = { started: 0, released: 0, listening: false, hooks: null as RecorderHooks | null, finish() { this.hooks?.onSilence?.(); }, lose() { this.hooks?.onLost?.(); } };
  let overlap = false;
  const spoken: string[] = [];
  const chat = {
    speak: async ({ text }: { text: string }) => { if (rec.listening) overlap = true; spoken.push(text); await new Promise((r) => setTimeout(r, 3)); return true; },
    stopSpeech: async () => {},
    neural: async () => "",
  };
  const speaker = createSpeaker({ chat, prefs, native: true });
  let submits = 0;
  const submitted: string[] = [];
  const moods: unknown[] = [];
  const timers: { fn: () => void; ms: number }[] = [];
  const mood = createMoodDriver(
    { set: (m) => { moods.push(m); return o.moodReject ? Promise.reject(new Error("no mood")) : Promise.resolve(); }, level: async () => {} },
    { setTimeoutFn: (fn, ms) => setTimeout(fn, ms > 1000 ? 0 : ms), clearTimeoutFn: (id) => clearTimeout(id as ReturnType<typeof setTimeout>) },
  );
  let hidden = false;
  const transcripts: string[] = [];
  const loop = createVoiceLoop({
    makeRecorder(hooks): LoopRecorder {
      rec.hooks = hooks;
      let released = false;
      const release = () => { if (released) return; released = true; rec.released++; rec.listening = false; };
      return {
        async start() { if (speaker.speaking) overlap = true; rec.started++; rec.listening = true; },
        async stop() { release(); return { wav: new ArrayBuffer(8) }; },
        cancel: release,
        analyser: null,
      };
    },
    transcribe: o.transcribe ?? (async () => "Good morning"),
    async submit(text, signal) {
      submits++;
      submitted.push(text);
      const feed = speaker.stream();
      for (const c of ["😁 One ", "two. Three", " four! 👋"]) { if (signal.aborted) return; feed(c); await tick(); }
      feed("", true);
    },
    speaker,
    prefs,
    mood,
    isHidden: () => hidden,
    canSend: o.canSend,
    onTranscript: (t) => transcripts.push(t),
    setTimeoutFn: (fn, ms) => { if (ms >= 60000) { timers.push({ fn, ms }); return -1; } return setTimeout(fn, Math.min(ms, 5)); },
    clearTimeoutFn: (id) => { if (id !== -1) clearTimeout(id as ReturnType<typeof setTimeout>); },
  });
  const states: VoiceState[] = [];
  loop.subscribe((s) => { states.push(s); if (s === "listening" && speaker.speaking) overlap = true; });
  return { loop, rec, spoken, speaker, moods, timers, transcripts, submitted, get submits() { return submits; }, get overlap() { return overlap; }, setHidden: (v: boolean) => { hidden = v; }, states, prefs };
}

describe("createVoiceLoop", () => {
  it("runs 10 hands-free turns in order with no echo overlap", async () => {
    const h = harness();
    h.loop.start({ handsFree: true });
    for (let i = 1; i <= 10; i++) {
      await until(() => h.rec.listening, "listening " + i);
      h.rec.finish();
      await until(() => h.submits === i && h.rec.listening, "turn " + i);
      expect(h.spoken.slice(-2)).toEqual(["One two.", "Three four!"]);
    }
    expect(h.spoken).toHaveLength(20);
    expect(h.overlap).toBe(false);
    h.loop.dispose();
  });

  async function exit(h: ReturnType<typeof harness>, x: string) {
    h.loop.start({ handsFree: true });
    await until(() => h.rec.listening);
    if (x === "end()") h.loop.end();
    else if (x === "pause event") { h.rec.finish(); h.loop.end(); }
    else if (x === "hidden window") { h.setHidden(true); h.rec.finish(); await until(() => h.loop.state() === "idle"); }
    else if (x === "mic unplugged") h.rec.lose();
    else if (x === "dispose()") h.loop.dispose();
    await tick();
  }
  it.each(["end()", "pause event", "hidden window", "mic unplugged", "dispose()"])("releases the mic on every exit path: %s", async (x) => {
    const h = harness();
    await exit(h, x);
    expect(h.rec.released).toBe(h.rec.started);
    expect(h.rec.started).toBe(1);
    expect(h.loop.state()).toBe("idle");
    expect(h.submits).toBe(0);
  });
  it("releases the mic on every exit path: transcribe error", async () => {
    const h = harness({ transcribe: async () => { throw new Error("whisper down"); } });
    h.loop.start({ handsFree: true });
    await until(() => h.rec.listening);
    h.rec.finish();
    await until(() => h.loop.state() === "idle");
    expect(h.rec.released).toBe(h.rec.started);
    expect(h.submits).toBe(0);
  });

  it("never listens while speaking", async () => {
    const h = harness();
    h.loop.start({ handsFree: true });
    for (let i = 1; i <= 3; i++) {
      await until(() => h.rec.listening);
      h.rec.finish();
      await until(() => h.submits === i && h.rec.listening);
    }
    expect(h.states).toContain("speaking");
    expect(h.overlap).toBe(false);
    h.loop.end();
  });

  it("discards a transcript that arrives after end()", async () => {
    let release!: (t: string) => void;
    const h = harness({ transcribe: () => new Promise((r) => { release = r; }) });
    h.loop.start({ handsFree: true });
    await until(() => h.rec.listening);
    h.rec.finish();
    await until(() => h.loop.state() === "transcribing" && typeof release === "function");
    h.loop.end();
    release("Good morning");
    await new Promise((r) => setTimeout(r, 20));
    expect(h.submits).toBe(0);
    expect(h.rec.listening).toBe(false);
    expect(h.loop.state()).toBe("idle");
  });

  it("push-to-talk stops at the 60 s cap and hands the transcript over", async () => {
    const h = harness();
    h.loop.start({ handsFree: false });
    await until(() => h.rec.listening);
    expect(h.timers[0].ms).toBe(60000);
    h.timers[0].fn();
    await until(() => h.loop.state() === "idle");
    expect(h.transcripts).toEqual(["Good morning"]);
    expect(h.submits).toBe(0);
    expect(h.rec.released).toBe(1);
  });
  it("push-to-talk with auto send submits once and goes idle", async () => {
    const h = harness({ prefs: { auto: true } });
    h.loop.start({ handsFree: false });
    await until(() => h.rec.listening);
    expect(h.rec.hooks?.onSilence).toBeNull();
    void h.loop.stopListening();
    await until(() => h.submits === 1 && h.loop.state() === "idle");
    await new Promise((r) => setTimeout(r, 20));
    expect(h.rec.started).toBe(1);
  });
  it("a draft or a source in the composer keeps the transcript out of the model, with auto send and hands-free alike", async () => {
    for (const handsFree of [false, true]) {
      const h = harness({ prefs: { auto: true }, canSend: () => false });
      h.loop.start({ handsFree });
      await until(() => h.rec.listening);
      if (handsFree) h.rec.finish(); else void h.loop.stopListening();
      await until(() => h.transcripts.length === 1);
      expect(h.transcripts).toEqual(["Good morning"]);
      await new Promise((r) => setTimeout(r, 20));
      expect(h.submits).toBe(0);
      expect(h.loop.state()).toBe(handsFree ? "listening" : "idle");
      h.loop.dispose();
    }
  });
  it("hands-free restarts listening at the 60 s cap", async () => {
    const h = harness();
    h.loop.start({ handsFree: true });
    await until(() => h.rec.listening);
    h.timers[0].fn();
    await until(() => h.rec.started === 2 && h.rec.listening);
    expect(h.rec.released).toBe(1);
    expect(h.submits).toBe(0);
    h.loop.end();
  });

  it("interrupt() during speech stops it and relistens only when hands-free", async () => {
    for (const handsFree of [true, false]) {
      const h = harness({ prefs: { auto: true } });
      h.loop.start({ handsFree });
      await until(() => h.rec.listening);
      void h.loop.stopListening();
      await until(() => h.speaker.speaking);
      h.loop.interrupt();
      expect(h.speaker.speaking).toBe(false);
      if (handsFree) await until(() => h.rec.started === 2 && h.rec.listening);
      else { await new Promise((r) => setTimeout(r, 20)); expect(h.rec.started).toBe(1); expect(h.loop.state()).toBe("idle"); }
      h.loop.end();
    }
  });

  it("live preview sets draft() to Draft · and the last 155 characters", async () => {
    const long = "x".repeat(200) + "END";
    const h = harness({ prefs: { live: true }, transcribe: async () => long });
    h.loop.start({ handsFree: false });
    await until(() => h.rec.listening);
    await h.rec.hooks?.onPreview?.(new ArrayBuffer(8));
    expect(h.loop.draft()).toBe("Draft · " + long.slice(-155));
    h.loop.end();
    expect(h.loop.draft()).toBe("");
  });

  it("moods run listening, thinking, speaking, success, idle and survive a rejecting port", async () => {
    const h = harness({ prefs: { auto: true }, moodReject: true });
    h.loop.start({ handsFree: false });
    await until(() => h.rec.listening);
    void h.loop.stopListening();
    await until(() => h.moods.at(-1) === "idle" && h.moods.includes("success"));
    expect(h.moods).toEqual(["listening", "thinking", "speaking", "success", "idle"]);
  });
});

describe("createVoiceLoop with plan D's deps (Request 8)", () => {
  function dHarness(transcribe?: () => Promise<string>) {
    const sim = { listening: false, speaking: false, overlap: false, heard: [] as string[], asks: 0, starts: 0 };
    const loop = createVoiceLoop({
      recorder: {
        async start() { if (sim.listening || sim.speaking) sim.overlap = true; sim.listening = true; sim.starts++; },
        async stop() { sim.listening = false; return new Blob(["audio"]); },
        cancel() { sim.listening = false; },
      },
      transcribe: transcribe ?? (async () => "Good morning"),
      async *ask(_text, signal) { sim.asks++; for (const c of ["😁 One ", "two. Three", " four! 👋"]) { if (signal.aborted) return; yield c; } },
      async speak(sentence) { if (sim.listening) sim.overlap = true; sim.speaking = true; sim.heard.push(sentence); await new Promise((r) => setTimeout(r, 3)); sim.speaking = false; },
    });
    return { loop, sim };
  }
  it("10 turns speak 20 sentences in order, never listening while speaking", async () => {
    const { loop, sim } = dHarness();
    const seen: VoiceState[] = [];
    loop.start();
    for (let i = 1; i <= 10; i++) {
      await until(() => sim.listening && loop.state === "listening");
      loop.finishUtterance();
      await until(() => sim.asks === i && sim.listening);
      seen.push(loop.state);
      expect(sim.heard.slice(-2)).toEqual(["One two.", "Three four!"]);
    }
    expect(sim.heard).toHaveLength(20);
    expect(sim.overlap).toBe(false);
    loop.stop();
    expect(loop.state).toBe("idle");
  });
  it("stop() during transcription sends no further ask", async () => {
    let release!: (t: string) => void;
    const { loop, sim } = dHarness(() => new Promise((r) => { release = r; }));
    loop.start();
    await until(() => sim.listening);
    loop.finishUtterance();
    await until(() => loop.state === "transcribing" && typeof release === "function");
    loop.stop();
    release("Good morning");
    await new Promise((r) => setTimeout(r, 20));
    expect(sim.asks).toBe(0);
    expect(sim.listening).toBe(false);
  });
});
