// Voice settings shared with the old chat through localStorage["nyx.voice"].
import type { VoicePrefs } from "./types";

export type { VoicePrefs };
export const VOICE_PREFS_KEY = "nyx.voice";
export const VOICE_DEFAULTS: VoicePrefs = { live: true, silence: false, aloud: true, auto: false, language: "", engine: "", voice: "", micId: "", rate: 0 };

type StorageLike = { getItem(key: string): string | null; setItem(key: string, value: string): void };

export function createVoicePrefs(storage: StorageLike) {
  let raw: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(storage.getItem(VOICE_PREFS_KEY) || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) raw = parsed;
  } catch {
    raw = {};
  }
  // Unknown fields are kept so the old chat's settings survive a round trip.
  let value = { ...VOICE_DEFAULTS, ...raw } as VoicePrefs & Record<string, unknown>;
  const persist = () => { try { storage.setItem(VOICE_PREFS_KEY, JSON.stringify(value)); } catch { /* storage full or blocked */ } };
  if (/^zh(?:-|$)/i.test(String(value.language))) { value = { ...value, language: "en" }; persist(); }
  return {
    get: (): VoicePrefs => value,
    set(patch: Partial<VoicePrefs>): VoicePrefs { value = { ...value, ...patch }; persist(); return value; },
  };
}
export type VoicePrefsStore = ReturnType<typeof createVoicePrefs>;
