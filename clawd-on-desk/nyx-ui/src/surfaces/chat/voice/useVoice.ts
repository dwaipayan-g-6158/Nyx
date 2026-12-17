// Builds the speaker and the voice loop for the chat window, and feeds the pet's
// mood level while Nyx listens or speaks.
import { useEffect } from "react";
import type { MoodDriver } from "@/lib/chat/mood";
import type { ChatApi } from "@/lib/chat/ports";
import { createRecorder } from "@/lib/chat/recorder";
import { sessionSubmit, type Session } from "@/lib/chat/session";
import { createSpeaker, type Speaker } from "@/lib/chat/speaker";
import { prepare, transcribe } from "@/lib/chat/transcribe";
import { createVoiceLoop, type LoopRecorder, type RecorderHooks, type VoiceLoop, type VoiceState } from "@/lib/chat/voice-loop";
import type { VoicePrefsStore } from "@/lib/chat/voice-prefs";

/** Smoke seam: a test page can swap the microphone for a scripted recorder. */
type ChatTestSeam = { makeRecorder?: (hooks: RecorderHooks) => LoopRecorder };
const seam = () => (globalThis as { __NYX_CHAT_TEST__?: ChatTestSeam }).__NYX_CHAT_TEST__;

export const WINDOWS_SPEECH_LEVEL = 0.35;
export const LEVEL_MS = 50;

export function createVoice(o: { url: string; chat: ChatApi; prefs: VoicePrefsStore; mood: MoodDriver | null; onNotice: (t: string) => void; quiet?: () => boolean }) {
  const speaker = createSpeaker({ chat: o.chat, prefs: o.prefs, native: true, onNotice: o.onNotice, quiet: o.quiet });
  let ready: Promise<void> | null = null;
  const sttReady = () => (ready ??= prepare(o.url).catch((err) => { ready = null; throw err; }));

  function connect(session: Pick<Session, "send" | "stop" | "getState">, hooks: { onTranscript: (t: string) => void; canSend: () => boolean }): VoiceLoop {
    return createVoiceLoop({
      makeRecorder: (h) => (seam()?.makeRecorder ?? ((x: RecorderHooks) => createRecorder(x)))(h),
      transcribe: (wav, signal) => transcribe(o.url, wav, { language: o.prefs.get().language || undefined, signal, ready: sttReady() }),
      submit: sessionSubmit(session),
      speaker,
      prefs: o.prefs,
      mood: o.mood,
      isHidden: () => document.hidden,
      onTranscript: hooks.onTranscript,
      onNotice: o.onNotice,
      canSend: hooks.canSend,
    });
  }
  return { speaker, connect };
}

/** RMS (0..1) of an analyser's current time-domain frame. */
export function analyserLevel(a: AnalyserNode, buf?: Uint8Array<ArrayBuffer>): number {
  const data = buf ?? new Uint8Array(a.fftSize || 256);
  a.getByteTimeDomainData(data);
  let power = 0;
  for (const v of data) { const x = (v - 128) / 128; power += x * x; }
  return Math.min(1, Math.sqrt(power / data.length));
}

/** While listening or speaking, sends the recorder or speaker level to the mood every 50 ms. */
export function useVoiceLevel(loop: VoiceLoop | null, speaker: Pick<Speaker, "analyser"> | null, mood: Pick<MoodDriver, "level"> | null, state: VoiceState) {
  useEffect(() => {
    if (!loop || !mood || (state !== "listening" && state !== "speaking")) return;
    const id = setInterval(() => {
      const a = loop.analyser() ?? (state === "speaking" ? speaker?.analyser ?? null : null);
      mood.level(a ? analyserLevel(a) : state === "speaking" ? WINDOWS_SPEECH_LEVEL : 0);
    }, LEVEL_MS);
    return () => clearInterval(id);
  }, [loop, speaker, mood, state]);
}
