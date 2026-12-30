// The voice conversation loop: listen, transcribe, reply, speak, relisten.
// Port of startPtt, stopPtt, cancelPtt, endConversation and completeReply in
// minicpm-chat-renderer.js. Every recorder is released on every exit path, the
// mic never opens while Nyx speaks, and a turn counter voids late results.
import { sentenceStream } from "./sentences";
import type { Mood, VoicePrefs } from "./types";

export type VoiceState = "idle" | "listening" | "transcribing" | "thinking" | "speaking";
export type Audio = ArrayBuffer | Blob;
export type RecorderHooks = {
  deviceId?: string;
  requireDetection?: boolean;
  onSilence?: (() => void) | null;
  /** Fired once when sustained voice is first heard; only hands-free recorders get it. */
  onVoice?: (() => void) | null;
  onPreview?: ((wav: ArrayBuffer) => Promise<unknown>) | null;
  onLost?: (() => void) | null;
};
export type LoopRecorder = {
  start(): Promise<void>;
  stop(): Promise<{ wav: Audio } | null>;
  cancel(): void;
  readonly analyser?: AnalyserNode | null;
};
export type LoopSpeaker = {
  stop(): void;
  drained(): Promise<boolean>;
  readonly speaking: boolean;
  readonly analyser?: AnalyserNode | null;
  subscribe?(cb: (speaking: boolean) => void): () => void;
};
export type VoiceLoopDeps = {
  makeRecorder(hooks: RecorderHooks): LoopRecorder;
  transcribe(wav: Audio, signal: AbortSignal): Promise<string>;
  /** Sends the turn; resolves when the reply has streamed (speech may still be playing). */
  submit(text: string, signal: AbortSignal): Promise<void>;
  speaker: LoopSpeaker;
  prefs: { get(): VoicePrefs };
  mood?: { set(mood: Mood): void; done(ok: boolean): void; unsure?(): void } | null;
  setTimeoutFn?: (fn: () => void, ms: number) => unknown;
  clearTimeoutFn?: (id: unknown) => void;
  isHidden?: () => boolean;
  /** A transcript that is not sent at once (push-to-talk without auto send, or a draft in the composer). */
  onTranscript?: (text: string) => void;
  onNotice?: (text: string) => void;
  /** False while the composer holds a draft: the transcript then goes to onTranscript. */
  canSend?: () => boolean;
};
export type VoiceLoop = {
  state(): VoiceState;
  subscribe(cb: (state: VoiceState) => void): () => void;
  start(o?: { handsFree?: boolean }): void;
  stopListening(): Promise<void>;
  interrupt(): void;
  end(): void;
  draft(): string;
  analyser(): AnalyserNode | null;
  dispose(): void;
};

/** Plan D Request 8: the minimal deps the parity tests drive. */
export type SimpleVoiceDeps = {
  recorder: { start(): Promise<void>; stop(): Promise<Blob>; cancel(): void };
  transcribe(audio: Blob): Promise<string>;
  ask(text: string, signal: AbortSignal): AsyncIterable<string>;
  speak(sentence: string): Promise<void>;
};
export type SimpleVoiceLoop = { start(): void; finishUtterance(): void; stop(): void; readonly state: VoiceState };

export const PTT_MAX_MS = 60_000;
export const RELISTEN_MS = 320;
/** Hands-free: no voice within this long of the mic opening is an empty round. */
export const NO_SPEECH_MS = 15_000;
/** Hands-free ends after this many empty rounds in a row. */
export const MAX_EMPTY_ROUNDS = 2;
export const STOPPED_LISTENING_NOTICE = "Stopped listening";
export const MIC_LOST_NOTICE = "Microphone disconnected";
export const MIC_ERROR_NOTICE = "Microphone unavailable";
export const VOICE_ERROR_NOTICE = "Voice input failed";

export function createVoiceLoop(deps: VoiceLoopDeps): VoiceLoop;
export function createVoiceLoop(deps: SimpleVoiceDeps): SimpleVoiceLoop;
export function createVoiceLoop(deps: VoiceLoopDeps | SimpleVoiceDeps): VoiceLoop | SimpleVoiceLoop {
  if ("ask" in deps) return createSimpleLoop(deps);
  return createLoop(deps);
}

function createLoop(deps: VoiceLoopDeps): VoiceLoop {
  const setT = deps.setTimeoutFn ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearT = deps.clearTimeoutFn ?? ((id: unknown) => clearTimeout(id as ReturnType<typeof setTimeout>));
  const isHidden = deps.isHidden ?? (() => false);
  const speaker = deps.speaker;
  const subs = new Set<(s: VoiceState) => void>();
  let state: VoiceState = "idle";
  let handsFree = false;
  let session = 0;
  let turn = 0;
  let disposed = false;
  let rec: LoopRecorder | null = null;
  let preview: AbortController | null = null;
  let transcription: AbortController | null = null;
  let reply: AbortController | null = null;
  let capTimer: unknown = null;
  let relistenTimer: unknown = null;
  let noSpeechTimer: unknown = null;
  let emptyRounds = 0;
  let draftText = "";

  function setState(next: VoiceState) {
    if (next === state) return;
    state = next;
    for (const cb of subs) cb(state);
  }
  function notify() { for (const cb of subs) cb(state); }
  function mood(m: Mood) { try { deps.mood?.set(m); } catch { /* optional */ } }
  function moodDone(ok: boolean) { try { deps.mood?.done(ok); } catch { /* optional */ } }
  function moodUnsure() { try { deps.mood?.unsure?.(); } catch { /* optional */ } }
  function notice(text: string) { try { deps.onNotice?.(text); } catch { /* optional */ } }
  function clearTimers() {
    if (capTimer !== null) clearT(capTimer);
    if (relistenTimer !== null) clearT(relistenTimer);
    clearNoSpeech();
    capTimer = relistenTimer = null;
  }
  function clearNoSpeech() {
    if (noSpeechTimer !== null) clearT(noSpeechTimer);
    noSpeechTimer = null;
  }
  function releaseRecorder() {
    const r = rec;
    rec = null;
    preview?.abort();
    preview = null;
    if (r) { try { r.cancel(); } catch { /* already released */ } }
  }
  function goIdle() {
    handsFree = false;
    setState("idle");
  }

  const unsubscribeSpeaker = speaker.subscribe?.((speaking) => {
    if (speaking && state === "thinking") { setState("speaking"); mood("speaking"); }
  });

  async function listen(sid: number) {
    if (disposed || sid !== session) return;
    if (isHidden()) { goIdle(); mood("idle"); return; }
    speaker.stop();
    clearTimers();
    draftText = "";
    turn++;
    const prefs = deps.prefs.get();
    const pv = new AbortController();
    preview = pv;
    let r: LoopRecorder | null = null;
    const recorder = deps.makeRecorder({
      deviceId: prefs.micId || undefined,
      requireDetection: handsFree,
      // Push-to-talk gets null: a function would switch the recorder to the detection path.
      onVoice: handsFree ? () => { if (rec === r) clearNoSpeech(); } : null,
      onLost: () => { if (rec === r) { end(); notice(MIC_LOST_NOTICE); } },
      onSilence: handsFree || prefs.silence ? () => { if (rec === r) void stopListening(); } : null,
      onPreview: prefs.live
        ? async (wav) => {
          const text = await deps.transcribe(wav, pv.signal);
          if (rec !== r || pv.signal.aborted || !text) return;
          draftText = "Draft · " + text.slice(-155);
          notify();
        }
        : null,
    });
    r = recorder;
    rec = recorder;
    setState("listening");
    mood("listening");
    capTimer = setT(() => {
      capTimer = null;
      if (rec !== recorder) return;
      if (!handsFree) { void stopListening(); return; }
      // The audio is discarded: voice with no pause for the whole cap is an empty round too.
      releaseRecorder();
      void countEmpty(sid);
    }, PTT_MAX_MS);
    try {
      await recorder.start();
      // The clock runs from the mic opening, not from a slow permission prompt.
      if (handsFree && rec === recorder) {
        noSpeechTimer = setT(() => {
          noSpeechTimer = null;
          if (rec !== recorder) return;
          releaseRecorder();
          void countEmpty(sid);
        }, NO_SPEECH_MS);
      }
    } catch (err) {
      if (rec !== recorder) return;
      end();
      notice(MIC_ERROR_NOTICE + (err instanceof Error && err.name && err.name !== "Error" ? " (" + err.name + ")" : ""));
    }
  }

  /** An empty round: relisten, or end hands-free when nobody has talked for two rounds. */
  function countEmpty(sid: number): Promise<void> | void {
    if (++emptyRounds >= MAX_EMPTY_ROUNDS) { end(); notice(STOPPED_LISTENING_NOTICE); return; }
    return listen(sid);
  }

  async function stopListening() {
    if (state !== "listening" || !rec) return;
    if (capTimer !== null) { clearT(capTimer); capTimer = null; }
    clearNoSpeech();
    const r = rec;
    rec = null;
    preview?.abort();
    preview = null;
    const sid = session;
    const id = turn;
    setState("transcribing");
    const ctrl = new AbortController();
    transcription = ctrl;
    let text = "";
    let failure: unknown = null;
    let recorded = false;
    try {
      const clip = await r.stop();
      recorded = !!clip;
      text = clip ? await deps.transcribe(clip.wav, ctrl.signal) : "";
    } catch (err) {
      failure = err;
    }
    if (ctrl.signal.aborted || id !== turn || sid !== session) return;
    transcription = null;
    draftText = "";
    if (failure) { end(); notice(VOICE_ERROR_NOTICE); return; }
    if (isHidden()) { goIdle(); mood("idle"); return; }
    if (!text) {
      // The pet looks unsure when it recorded something and could not make out a word, but never while it listens again.
      if (handsFree) {
        await countEmpty(sid);
        if (recorded && (state as VoiceState) === "idle") moodUnsure();
        return;
      }
      goIdle();
      mood("idle");
      if (recorded) moodUnsure();
      return;
    }
    emptyRounds = 0;
    const send = (handsFree || deps.prefs.get().auto) && (deps.canSend ? deps.canSend() : true);
    if (!send) {
      deps.onTranscript?.(text);
      if (handsFree) return listen(sid);
      goIdle();
      mood("idle");
      return;
    }
    await respond(text, sid, id);
  }

  async function respond(text: string, sid: number, id: number) {
    setState("thinking");
    mood("thinking");
    const ctrl = new AbortController();
    reply = ctrl;
    try {
      await deps.submit(text, ctrl.signal);
    } catch {
      if (id !== turn || sid !== session) return;
      reply = null;
      end();
      moodDone(false);
      return;
    }
    if (id !== turn || sid !== session || ctrl.signal.aborted) return;
    reply = null;
    if (speaker.speaking && state !== "speaking") { setState("speaking"); mood("speaking"); }
    const finished = await speaker.drained();
    if (id !== turn || sid !== session) return;
    moodDone(true);
    if (handsFree && finished) {
      relistenTimer = setT(() => {
        relistenTimer = null;
        if (sid === session && id === turn && !isHidden()) void listen(sid);
        else if (sid === session && id === turn) goIdle();
      }, RELISTEN_MS);
      return;
    }
    goIdle();
  }

  function interrupt() {
    if (state !== "speaking" && state !== "thinking") return;
    turn++;
    reply?.abort();
    reply = null;
    speaker.stop();
    clearTimers();
    if (handsFree && !isHidden()) void listen(session);
    else { goIdle(); mood("idle"); }
  }

  function end() {
    session++;
    turn++;
    clearTimers();
    emptyRounds = 0;
    releaseRecorder();
    transcription?.abort();
    transcription = null;
    reply?.abort();
    reply = null;
    speaker.stop();
    draftText = "";
    goIdle();
    mood("idle");
    notify();
  }

  return {
    state: () => state,
    subscribe(cb) { subs.add(cb); return () => { subs.delete(cb); }; },
    start(o = {}) {
      if (disposed || state !== "idle" || isHidden()) return;
      handsFree = !!o.handsFree;
      emptyRounds = 0;
      session++;
      void listen(session);
    },
    stopListening,
    interrupt,
    end,
    draft: () => draftText,
    analyser() {
      if (state === "listening") return rec?.analyser ?? null;
      if (state === "speaking") return speaker.analyser ?? null;
      return null;
    },
    dispose() {
      end();
      disposed = true;
      unsubscribeSpeaker?.();
      subs.clear();
    },
  };
}

/** A sentence queue over a plain speak(sentence) function. */
function createQueueSpeaker(speak: (sentence: string) => Promise<void>) {
  let generation = 0;
  let speaking = false;
  let queue: Promise<void> = Promise.resolve();
  const subs = new Set<(speaking: boolean) => void>();
  const set = (v: boolean) => { speaking = v; for (const cb of subs) cb(v); };
  function stop() {
    generation++;
    queue = Promise.resolve();
    if (speaking) set(false);
  }
  return {
    stream() {
      stop();
      const id = generation;
      const feed = sentenceStream((sentence) => {
        queue = queue.then(async () => {
          if (generation !== id) return;
          set(true);
          try { await speak(sentence); } catch { /* skip the sentence */ } finally { if (generation === id) set(false); }
        });
      });
      return (delta: string, final = false) => { if (generation === id) feed(delta, final); };
    },
    stop,
    async drained() { const id = generation; await queue; return generation === id; },
    get speaking() { return speaking; },
    subscribe(cb: (speaking: boolean) => void) { subs.add(cb); return () => { subs.delete(cb); }; },
  };
}

function createSimpleLoop(deps: SimpleVoiceDeps): SimpleVoiceLoop {
  const speaker = createQueueSpeaker(deps.speak);
  const prefs: VoicePrefs = { live: false, silence: false, aloud: true, auto: true, language: "", engine: "", voice: "", micId: "", rate: 0 };
  const core = createLoop({
    makeRecorder: () => ({
      start: () => deps.recorder.start(),
      stop: async () => { const audio = await deps.recorder.stop(); return audio ? { wav: audio } : null; },
      cancel: () => deps.recorder.cancel(),
    }),
    transcribe: (wav) => deps.transcribe(wav as Blob),
    async submit(text, signal) {
      const feed = speaker.stream();
      for await (const chunk of deps.ask(text, signal)) {
        if (signal.aborted) return;
        feed(chunk);
      }
      if (!signal.aborted) feed("", true);
    },
    speaker,
    prefs: { get: () => prefs },
  });
  return {
    start: () => core.start({ handsFree: true }),
    finishUtterance: () => { void core.stopListening(); },
    stop: () => core.end(),
    get state() { return core.state(); },
  };
}
