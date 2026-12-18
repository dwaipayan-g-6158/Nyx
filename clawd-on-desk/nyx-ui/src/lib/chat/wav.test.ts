// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { downmixToMono, encodeWav, isPttCombo, silenceDetector } from "./wav";

describe("wav helpers", () => {
  it("writes a 52-byte 16 kHz mono PCM16 WAV and clamps samples", () => {
    const buf = encodeWav(Float32Array.of(0, 1, -1, 2), 16000);
    const v = new DataView(buf);
    const ascii = (off: number) => String.fromCharCode(...new Uint8Array(buf, off, 4));
    expect(buf.byteLength).toBe(52);
    expect([ascii(0), ascii(8), ascii(36)]).toEqual(["RIFF", "WAVE", "data"]);
    expect(v.getUint32(4, true)).toBe(44);
    expect(v.getUint32(24, true)).toBe(16000);
    expect(v.getUint16(34, true)).toBe(16);
    expect([0, 1, 2, 3].map((i) => v.getInt16(44 + i * 2, true))).toEqual([0, 32767, -32768, 32767]);
  });
  it("silence can end a turn only after speech and a sustained pause", () => {
    const detect = silenceDetector();
    const q = new Float32Array(1600);
    const l = new Float32Array(3200).fill(0.08);
    for (let i = 0; i < 15; i++) expect(detect(q)).toBe(false);
    expect(detect(l)).toBe(false);
    for (let i = 0; i < 7; i++) expect(detect(q)).toBe(false);
    expect(detect(l)).toBe(false);
    for (let i = 0; i < 9; i++) expect(detect(q)).toBe(false);
    expect(detect(q)).toBe(true);
  });
  it("ends a turn only after 16,000 quiet samples following voice", () => {
    const detect = silenceDetector();
    const voiced = new Float32Array(1024).fill(0.08);
    const quiet = new Float32Array(1024);
    for (let i = 0; i < 3; i++) expect(detect(voiced)).toBe(false);
    for (let i = 0; i < 15; i++) expect(detect(quiet)).toBe(false);
    expect(detect(new Float32Array(639))).toBe(false);
    expect(detect(new Float32Array(1))).toBe(true);
  });
  it("onVoice fires once when voice first reaches 2,880 samples", () => {
    const onVoice = vi.fn();
    const detect = silenceDetector(onVoice);
    const voiced = new Float32Array(1024).fill(0.08);
    detect(voiced);
    detect(voiced);
    expect(onVoice).not.toHaveBeenCalled();
    detect(voiced);
    expect(onVoice).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 5; i++) detect(voiced);
    for (let i = 0; i < 20; i++) detect(new Float32Array(1024));
    expect(onVoice).toHaveBeenCalledTimes(1);
  });
  it("a click shorter than 2,880 samples never fires onVoice", () => {
    const onVoice = vi.fn();
    const detect = silenceDetector(onVoice);
    const click = new Float32Array(1024).fill(0.08);
    const quiet = new Float32Array(1024);
    for (let i = 0; i < 2; i++) expect(detect(click)).toBe(false);
    for (let i = 0; i < 5; i++) expect(detect(quiet)).toBe(false);
    for (let i = 0; i < 2; i++) expect(detect(click)).toBe(false);
    for (let i = 0; i < 20; i++) expect(detect(quiet)).toBe(false);
    expect(onVoice).not.toHaveBeenCalled();
  });
  it("matches Ctrl/Cmd+Shift+Space only", () => {
    expect(isPttCombo({ code: "Space", shiftKey: true, ctrlKey: true })).toBe(true);
    expect(isPttCombo({ code: "Space", shiftKey: true, metaKey: true })).toBe(true);
    expect(isPttCombo({ code: "Space", shiftKey: true })).toBe(false);
    expect(isPttCombo(null)).toBe(false);
  });
  it("averages channels", () => {
    expect(Array.from(downmixToMono([Float32Array.of(1, 0.5), Float32Array.of(0, -0.5)]))).toEqual([0.5, 0]);
    expect(downmixToMono([]).length).toBe(0);
  });
});
