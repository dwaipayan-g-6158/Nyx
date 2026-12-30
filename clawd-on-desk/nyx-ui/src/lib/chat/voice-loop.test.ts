// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createMoodDriver } from "./mood";
import { createSpeaker } from "./speaker";
import type { VoicePrefs } from "./types";
import { createVoiceLoop, NO_SPEECH_MS, STOPPED_LISTENING_NOTICE, type LoopRecorder, type RecorderHooks, type VoiceState } from "./voice-loop";

const tick = () => new Promise((r) => setTimeout(r, 0));
async function until(cond: () => boolean, label = "condition") {
  for (let i = 0; i < 400; i++) { if (cond()) return; await new Promise((r) => setTimeout(r, 2)); }
  throw new Error("timeout: " + label);
}

function harness(o: { prefs?: Partial<VoicePrefs>; transcribe?: (wav: unknown, signal: AbortSignal) => Promise<string>; moodReject?: boolean; canSend?: () => boolean; startGate?: Promise<void> } = {}) {
  const prefsValue: VoicePrefs = { live: false, silence: false, aloud: true, auto: false, language: "", engine: "", voice: "", micId: "", rate: 0, ...o.prefs };
  const prefs = { get: () => prefsValue, set: (p: Partial<VoicePrefs>) => Object.assign(prefsValue, p) };
  const rec = {
    started: 0, released: 0, listening: false, hooks: null as RecorderHooks | null,
    finish() { this.hooks?.onSilence?.(); }, lose() { this.hooks?.onLost?.(); }, voice() { this.hooks?.onVoice?.(); },
  };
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
  const noSpeech: { fn: () => void; cleared: boolean }[] = [];
  const notices: string[] = [];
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
        async start() { if (speaker.speaking) overlap = true; rec.started++; rec.listening = true; if (rec.started === 1) await o.startGate; },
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
    onNotice: (t) => notices.push(t),
    // The 15 s no-speech timers are recorded with a cleared flag so a test can fire one by hand, even a cleared one.
    setTimeoutFn: (fn, ms) => {
      if (ms === NO_SPEECH_MS) { const t = { fn, cleared: false }; noSpeech.push(t); return t; }
      if (ms >= 60000) { timers.push({ fn, ms }); return -1; }
      return setTimeout(fn, Math.min(ms, 5));
    },
    clearTimeoutFn: (id) => {
      const t = noSpeech.find((x) => x === id);
      if (t) t.cleared = true;
      else if (id !== -1) clearTimeout(id as ReturnType<typeof setTimeout>);
    },
  });
  const states: VoiceState[] = [];
  loop.subscribe((s) => { states.push(s); if (s === "listening" && speaker.speaking) overlap = true; });
  return { loop, rec, spoken, speaker, moods, timers, noSpeech, notices, transcripts, submitted, get submits() { return submits; }, get overlap() { return overlap; }, setHidden: (v: boolean) => { hidden = v; }, states, prefs };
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

describe("createVoiceLoop when no words were made out", () => {
  it("push-to-talk looks confused after a recording without words", async () => {
    const h = harness({ transcribe: async () => "" });
    h.loop.start({ handsFree: false });
    await until(() => h.rec.listening);
    await h.loop.stopListening();
    await until(() => h.moods.includes("confused") && h.moods.at(-1) === "idle");
    expect(h.moods).toEqual(["listening", "idle", "confused", "idle"]);
  });
  it("hands-free looks confused only once it stops listening", async () => {
    const h = harness({ transcribe: async () => "" });
    h.loop.start({ handsFree: true });
    for (const n of [1, 2]) {
      await until(() => h.rec.started === n && h.rec.listening);
      expect(h.moods).not.toContain("confused");
      h.rec.voice();
      h.rec.finish();
    }
    await until(() => h.moods.includes("confused"));
    expect(h.loop.state()).toBe("idle");
  });
});

describe("createVoiceLoop hands-free with nobody talking", () => {
  // Every listen here is hands-free, so listen n has armed no-speech timer n once its mic has opened.
  const listenTo = (h: ReturnType<typeof harness>, n: number) => until(() => h.rec.started === n && h.rec.listening && h.noSpeech.length === n, "listen " + n);
  const lastTimer = (h: ReturnType<typeof harness>) => h.noSpeech[h.noSpeech.length - 1];

  it("waits 15 s for the first sound", () => { expect(NO_SPEECH_MS).toBe(15_000); });

  it("hands-free ends after two silent rounds with the notice and a released mic", async () => {
    const h = harness();
    h.loop.start({ handsFree: true });
    await listenTo(h, 1);
    expect(h.noSpeech).toHaveLength(1);
    h.noSpeech[0].fn();
    await listenTo(h, 2);
    expect(h.rec.released).toBe(1);
    expect(h.notices).toEqual([]);
    h.noSpeech[1].fn();
    await until(() => h.loop.state() === "idle");
    expect(h.notices).toEqual(["Stopped listening"]);
    expect(h.notices).toEqual([STOPPED_LISTENING_NOTICE]);
    await new Promise((r) => setTimeout(r, 20));
    expect(h.rec.started).toBe(2);
    expect(h.rec.released).toBe(2);
    expect(h.rec.listening).toBe(false);
    expect(h.submits).toBe(0);
    expect(h.transcripts).toEqual([]);
  });

  it("voice heard cancels the no-speech timer", async () => {
    const h = harness();
    h.loop.start({ handsFree: true });
    await listenTo(h, 1);
    expect(h.rec.hooks?.onVoice).toBeTypeOf("function");
    expect(h.noSpeech[0].cleared).toBe(false);
    h.rec.voice();
    expect(h.noSpeech[0].cleared).toBe(true);
    expect(h.loop.state()).toBe("listening");
    h.loop.end();
  });

  it("voice heard but an empty transcript counts as an empty round", async () => {
    const h = harness({ transcribe: async () => "" });
    h.loop.start({ handsFree: true });
    await listenTo(h, 1);
    h.rec.voice();
    h.rec.finish();
    await listenTo(h, 2);
    expect(h.notices).toEqual([]);
    h.rec.voice();
    h.rec.finish();
    await until(() => h.loop.state() === "idle");
    expect(h.notices).toEqual(["Stopped listening"]);
    expect(h.rec.started).toBe(2);
    expect(h.rec.released).toBe(2);
    expect(h.submits).toBe(0);
    expect(h.transcripts).toEqual([]);
  });

  it.each([["sent", true], ["routed to the draft", false]])("a non-empty transcript, %s, resets the count", async (_label, canSend) => {
    const h = harness({ canSend: () => canSend });
    h.loop.start({ handsFree: true });
    await listenTo(h, 1);
    h.noSpeech[0].fn(); // silent
    await listenTo(h, 2);
    h.rec.voice(); // spoken
    h.rec.finish();
    await listenTo(h, 3);
    expect(canSend ? h.submits : h.transcripts.length).toBe(1);
    lastTimer(h).fn(); // silent
    await listenTo(h, 4);
    expect(h.notices).toEqual([]);
    expect(h.loop.state()).toBe("listening");
    lastTimer(h).fn(); // silent again: the second in a row
    await until(() => h.loop.state() === "idle");
    expect(h.notices).toEqual(["Stopped listening"]);
    expect(h.rec.released).toBe(h.rec.started);
  });

  it.each([{}, { silence: true }, { live: true }])("push-to-talk (handsFree false) never arms the no-speech timer, prefs %o", async (prefs) => {
    const h = harness({ prefs });
    h.loop.start({ handsFree: false });
    await until(() => h.rec.listening);
    expect(h.rec.hooks?.onVoice).toBeNull();
    expect(h.noSpeech).toHaveLength(0);
    expect(h.timers.map((t) => t.ms)).toEqual([60000]);
    await new Promise((r) => setTimeout(r, 20));
    expect(h.loop.state()).toBe("listening");
    h.loop.end();
  });

  it("end() clears the timer", async () => {
    const h = harness();
    h.loop.start({ handsFree: true });
    await listenTo(h, 1);
    h.loop.end();
    expect(h.noSpeech[0].cleared).toBe(true);
    expect(h.notices).toEqual([]);
  });

  it("interrupt() while the no-speech timer is pending leaves it armed", async () => {
    const h = harness();
    h.loop.start({ handsFree: true });
    await listenTo(h, 1);
    h.loop.interrupt();
    expect(h.noSpeech[0].cleared).toBe(false);
    expect(h.loop.state()).toBe("listening");
    expect(h.rec.started).toBe(1);
    h.loop.end();
  });

  it("stopping before anyone spoke counts one empty round even if the timer then fires", async () => {
    let release!: (t: string) => void;
    const h = harness({ transcribe: () => new Promise((r) => { release = r; }) });
    h.loop.start({ handsFree: true });
    await listenTo(h, 1);
    void h.loop.stopListening(); // Ctrl+Shift+Space with no voice heard
    expect(h.noSpeech[0].cleared).toBe(true);
    await until(() => h.loop.state() === "transcribing" && typeof release === "function");
    h.noSpeech[0].fn(); // the timer fires anyway during the transcription
    expect(h.loop.state()).toBe("transcribing");
    release("");
    await listenTo(h, 2);
    expect(h.notices).toEqual([]); // one empty round, not two
    expect(h.loop.state()).toBe("listening");
    lastTimer(h).fn();
    await until(() => h.loop.state() === "idle");
    expect(h.notices).toEqual(["Stopped listening"]);
    expect(h.rec.released).toBe(h.rec.started);
  });

  it("a late voice or silence callback from a listen the timer closed is ignored", async () => {
    const transcribe = vi.fn(async () => "Good morning");
    const h = harness({ transcribe });
    h.loop.start({ handsFree: true });
    await listenTo(h, 1);
    const old = h.rec.hooks!;
    h.noSpeech[0].fn();
    await listenTo(h, 2);
    old.onVoice?.();
    old.onSilence?.();
    await new Promise((r) => setTimeout(r, 20));
    expect(h.noSpeech[1].cleared).toBe(false);
    expect(transcribe).not.toHaveBeenCalled();
    expect(h.rec.started).toBe(2);
    expect(h.loop.state()).toBe("listening");
    h.noSpeech[1].fn(); // the second empty round, the first and only other count
    await until(() => h.loop.state() === "idle");
    expect(h.notices).toEqual(["Stopped listening"]);
  });

  it("a timer left from an ended session counts against nothing, and the new session needs two fresh rounds", async () => {
    const h = harness();
    h.loop.start({ handsFree: true });
    await listenTo(h, 1);
    h.noSpeech[0].fn();
    await listenTo(h, 2);
    h.loop.end();
    h.loop.start({ handsFree: true });
    await listenTo(h, 3);
    h.noSpeech[1].fn(); // the old session's timer
    await new Promise((r) => setTimeout(r, 20));
    expect(h.rec.started).toBe(3);
    expect(h.loop.state()).toBe("listening");
    h.noSpeech[2].fn();
    await listenTo(h, 4);
    expect(h.notices).toEqual([]);
    h.noSpeech[3].fn();
    await until(() => h.loop.state() === "idle");
    expect(h.notices).toEqual(["Stopped listening"]);
  });

  it("a hidden window at expiry releases the mic without relistening, and the next session starts the count over", async () => {
    const h = harness();
    h.loop.start({ handsFree: true });
    await listenTo(h, 1);
    h.setHidden(true);
    h.noSpeech[0].fn();
    await until(() => h.loop.state() === "idle");
    expect(h.rec.released).toBe(1);
    expect(h.rec.started).toBe(1);
    h.setHidden(false);
    h.loop.start({ handsFree: true });
    await listenTo(h, 2);
    h.noSpeech[1].fn(); // the first empty round of the new session
    await listenTo(h, 3);
    expect(h.notices).toEqual([]);
    h.loop.end();
  });

  it("the no-speech clock starts when the mic has opened", async () => {
    let open!: () => void;
    const h = harness({ startGate: new Promise<void>((r) => { open = r; }) });
    h.loop.start({ handsFree: true });
    await until(() => h.rec.started === 1);
    expect(h.noSpeech).toHaveLength(0);
    open();
    await until(() => h.noSpeech.length === 1);
    h.loop.end();
  });

  it("a mic that finishes opening after end() arms nothing, even when a new session has started", async () => {
    let open!: () => void;
    const h = harness({ startGate: new Promise<void>((r) => { open = r; }) });
    h.loop.start({ handsFree: true });
    await until(() => h.rec.started === 1);
    h.loop.end();
    open();
    await new Promise((r) => setTimeout(r, 20));
    expect(h.noSpeech).toHaveLength(0);

    let open2!: () => void;
    const g = harness({ startGate: new Promise<void>((r) => { open2 = r; }) });
    g.loop.start({ handsFree: true });
    await until(() => g.rec.started === 1);
    g.loop.end();
    g.loop.start({ handsFree: true }); // a new session while the first mic is still opening
    await until(() => g.rec.started === 2 && g.noSpeech.length === 1);
    open2();
    await new Promise((r) => setTimeout(r, 20));
    expect(g.noSpeech).toHaveLength(1); // only the new listen's timer
    g.rec.voice();
    expect(g.noSpeech[0].cleared).toBe(true);
    g.loop.end();
  });

  it("hands-free ends after two 60 s caps when voice is heard but no pause comes", async () => {
    const h = harness();
    h.loop.start({ handsFree: true });
    await listenTo(h, 1);
    h.rec.voice(); // noise that never pauses
    h.timers[0].fn();
    await listenTo(h, 2);
    expect(h.rec.released).toBe(1);
    expect(h.notices).toEqual([]);
    expect(h.noSpeech[1].cleared).toBe(false); // the restart arms a fresh no-speech timer
    h.rec.voice();
    h.timers[1].fn();
    await until(() => h.loop.state() === "idle");
    expect(h.notices).toEqual(["Stopped listening"]);
    await new Promise((r) => setTimeout(r, 20));
    expect(h.rec.started).toBe(2);
    expect(h.rec.released).toBe(2);
    expect(h.rec.listening).toBe(false);
    expect(h.submits).toBe(0);
    expect(h.transcripts).toEqual([]);
  });

  it.each([["sent", true], ["routed to the draft", false]])("a cap followed by a spoken turn, %s, resets the count", async (_label, canSend) => {
    const h = harness({ canSend: () => canSend });
    h.loop.start({ handsFree: true });
    await listenTo(h, 1);
    h.rec.voice();
    h.timers[0].fn(); // cap
    await listenTo(h, 2);
    h.rec.voice(); // spoken
    h.rec.finish();
    await listenTo(h, 3);
    expect(canSend ? h.submits : h.transcripts.length).toBe(1);
    h.rec.voice();
    h.timers[2].fn(); // cap
    await listenTo(h, 4);
    expect(h.notices).toEqual([]);
    expect(h.loop.state()).toBe("listening");
    h.rec.voice();
    h.timers[3].fn(); // cap again: the second in a row
    await until(() => h.loop.state() === "idle");
    expect(h.notices).toEqual(["Stopped listening"]);
    expect(h.rec.released).toBe(h.rec.started);
  });

  it("a cap from an ended or replaced listen counts against nothing", async () => {
    const h = harness();
    h.loop.start({ handsFree: true });
    await listenTo(h, 1);
    h.loop.end();
    h.loop.start({ handsFree: true });
    await listenTo(h, 2);
    h.timers[0].fn(); // the ended session's cap
    await new Promise((r) => setTimeout(r, 20));
    expect(h.rec.started).toBe(2);
    expect(h.loop.state()).toBe("listening");
    h.noSpeech[1].fn(); // the no-speech timer closes listen 2: one empty round
    await listenTo(h, 3);
    h.timers[1].fn(); // listen 2's cap, now a replaced listen
    await new Promise((r) => setTimeout(r, 20));
    expect(h.rec.started).toBe(3);
    expect(h.notices).toEqual([]);
    expect(h.loop.state()).toBe("listening");
    h.timers[2].fn(); // the live cap is the second round
    await until(() => h.loop.state() === "idle");
    expect(h.notices).toEqual(["Stopped listening"]);
  });

  it("a no-speech timer firing after the cap closed the listen counts nothing", async () => {
    const h = harness();
    h.loop.start({ handsFree: true });
    await listenTo(h, 1);
    h.timers[0].fn(); // cap: one round
    await listenTo(h, 2);
    h.noSpeech[0].fn(); // listen 1's no-speech timer, now stale
    await new Promise((r) => setTimeout(r, 20));
    expect(h.rec.started).toBe(2);
    expect(h.notices).toEqual([]);
    expect(h.loop.state()).toBe("listening");
    h.noSpeech[1].fn(); // the second round
    await until(() => h.loop.state() === "idle");
    expect(h.notices).toEqual(["Stopped listening"]);
  });

  it("push-to-talk at the cap is unchanged: it hands the transcript over and never counts", async () => {
    const h = harness({ transcribe: async () => "" });
    for (let n = 1; n <= 3; n++) {
      h.loop.start({ handsFree: false });
      await until(() => h.rec.started === n && h.rec.listening);
      h.timers[n - 1].fn();
      await until(() => h.loop.state() === "idle");
    }
    expect(h.notices).toEqual([]);
    expect(h.noSpeech).toHaveLength(0);
    expect(h.rec.started).toBe(3);
    expect(h.rec.released).toBe(3);
    expect(h.transcripts).toEqual([]);
    expect(h.submits).toBe(0);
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
