// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createVoicePrefs, VOICE_PREFS_KEY } from "./voice-prefs";

function storage(initial?: string) {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set("nyx.voice", initial);
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
}

describe("createVoicePrefs", () => {
  it("uses the old key and defaults: live and aloud on", () => {
    const p = createVoicePrefs(storage());
    expect(VOICE_PREFS_KEY).toBe("nyx.voice");
    expect(p.get()).toEqual({ live: true, silence: false, aloud: true, auto: false, language: "", engine: "", voice: "", micId: "", rate: 0 });
  });
  it("keeps unknown fields and persists patches", () => {
    const s = storage(JSON.stringify({ engine: "af_heart", legacy: 1 }));
    const p = createVoicePrefs(s);
    p.set({ rate: 2 });
    expect(JSON.parse(s.data.get("nyx.voice")!)).toEqual({ live: true, silence: false, aloud: true, auto: false, language: "", engine: "af_heart", voice: "", micId: "", rate: 2, legacy: 1 });
    expect(createVoicePrefs(s).get().rate).toBe(2);
  });
  it("maps a stored Chinese language to English and survives bad JSON", () => {
    const s = storage(JSON.stringify({ language: "zh-CN" }));
    expect(createVoicePrefs(s).get().language).toBe("en");
    expect(JSON.parse(s.data.get("nyx.voice")!).language).toBe("en");
    expect(createVoicePrefs(storage("{")).get().aloud).toBe(true);
  });
});
