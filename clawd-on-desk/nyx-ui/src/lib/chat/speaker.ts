// Reads replies aloud, one sentence at a time. Port of the generation-counter
// speak queue in src/nyx-companion.js. Kokoro audio plays through Web Audio with an
// AnalyserNode tap; Windows speech runs host-side and has no analyser.
import { sentenceStream } from "./sentences";
import type { VoicePrefs } from "./types";

export type SpeechChat = {
  speak(o: { text: string; voice?: string; rate?: number }): Promise<unknown>;
  stopSpeech(): Promise<unknown> | unknown;
  neural(o: { text: string; voice: string; rate?: number }): Promise<string>;
};
export type Speaker = {
  stream(force?: boolean): (delta: string, final?: boolean) => void;
  speak(text: string, force?: boolean): Promise<boolean>;
  stop(): void;
  drained(): Promise<boolean>;
  readonly speaking: boolean;
  readonly last: string;
  readonly analyser: AnalyserNode | null;
  /** Hears every change of `speaking`. */
  subscribe(cb: (speaking: boolean) => void): () => void;
};

export const KOKORO_FALLBACK_NOTICE = "Kokoro unavailable. Using Windows speech.";
export const SPEECH_UNAVAILABLE_NOTICE = "Speech unavailable. Check your installed voices.";

export function createSpeaker(o: {
  chat: SpeechChat;
  prefs: { get(): VoicePrefs; set(patch: Partial<VoicePrefs>): unknown };
  native: boolean;
  onState?: (speaking: boolean) => void;
  onNotice?: (text: string) => void;
  audio?: () => AudioContext;
  synth?: SpeechSynthesis;
  /** True while a call is being recorded: nothing is spoken, so Nyx never lands in the recording. */
  quiet?: () => boolean;
}): Speaker {
  let speaking = false;
  let generation = 0;
  let last = "";
  let neuralActive = false;
  let ctx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let source: AudioBufferSourceNode | null = null;
  let queue: Promise<void> = Promise.resolve();
  const subs = new Set<(speaking: boolean) => void>();
  const synth = () => o.synth ?? (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis;

  function setSpeaking(value: boolean) {
    speaking = value;
    o.onState?.(value);
    for (const cb of subs) cb(value);
  }

  function stop() {
    generation++;
    queue = Promise.resolve();
    try { source?.stop(); } catch { /* already stopped */ }
    source = null;
    neuralActive = false;
    if (!speaking) return;
    if (o.native) Promise.resolve().then(() => o.chat.stopSpeech()).catch(() => {});
    else synth()?.cancel();
    setSpeaking(false);
  }

  async function neural(text: string, id: number) {
    const p = o.prefs.get();
    const data = await o.chat.neural({ text, voice: p.engine, rate: p.rate });
    if (generation !== id) return;
    ctx ||= (o.audio ?? (() => new AudioContext()))();
    await ctx.resume();
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const buffer = await ctx.decodeAudioData(bytes.buffer);
    if (generation !== id) return;
    if (!analyser) {
      analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.connect(ctx.destination);
    }
    // Feed silence through the output device before the first phoneme.
    const lead = Math.ceil(buffer.sampleRate * 0.28);
    const padded = ctx.createBuffer(buffer.numberOfChannels, buffer.length + lead, buffer.sampleRate);
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) padded.copyToChannel(buffer.getChannelData(ch) as Float32Array<ArrayBuffer>, ch, lead);
    const src = ctx.createBufferSource();
    source = src;
    src.buffer = padded;
    src.connect(analyser);
    neuralActive = true;
    await new Promise<void>((resolve) => { src.onended = () => resolve(); src.start(); });
    if (generation === id) { source = null; neuralActive = false; }
  }

  async function play(text: string, id: number) {
    if (generation !== id) return;
    setSpeaking(true);
    try {
      const p = o.prefs.get();
      if (o.native && p.engine) {
        try { return await neural(text, id); }
        catch {
          if (generation !== id) return;
          neuralActive = false;
          o.prefs.set({ engine: "" });
          o.onNotice?.(KOKORO_FALLBACK_NOTICE);
        }
      }
      if (o.native) {
        await o.chat.speak({ text, voice: p.voice, rate: p.rate });
      } else {
        const s = synth();
        const voices = s?.getVoices().filter((v) => v.localService) ?? [];
        if (!s || !voices.length) throw new Error("No offline voice");
        const u = new SpeechSynthesisUtterance(text);
        u.voice = voices.find((v) => v.name === p.voice) || voices[0];
        u.rate = 1 + p.rate / 10;
        await new Promise((resolve, reject) => { u.onend = resolve; u.onerror = reject; s.speak(u); });
      }
    } catch {
      if (generation === id) o.onNotice?.(SPEECH_UNAVAILABLE_NOTICE);
    } finally {
      if (generation === id) setSpeaking(false);
    }
  }

  function stream(force = false) {
    stop();
    const id = generation;
    last = "";
    const feed = sentenceStream((text) => {
      if (generation !== id || o.quiet?.() || (!force && !o.prefs.get().aloud)) return;
      queue = queue.then(() => play(text, id));
    });
    return (delta: string, final = false) => {
      if (generation !== id) return;
      last += delta;
      feed(delta, final);
    };
  }

  async function drained() {
    const id = generation;
    await queue;
    return generation === id;
  }

  return {
    stream,
    drained,
    stop,
    speak(text, force = false) { stream(force)(text, true); return drained(); },
    get speaking() { return speaking; },
    get last() { return last; },
    get analyser() { return neuralActive ? analyser : null; },
    subscribe(cb) { subs.add(cb); return () => { subs.delete(cb); }; },
  };
}
