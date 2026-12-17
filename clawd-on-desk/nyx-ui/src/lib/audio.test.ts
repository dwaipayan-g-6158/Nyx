import { describe, expect, it, vi } from "vitest";
import { playBase64Audio } from "./audio";

function fakeContext() {
  const source = { buffer: null as unknown, connect: vi.fn(), start: vi.fn(function (this: { onended?: () => void }) { queueMicrotask(() => this.onended?.()); }), onended: undefined as undefined | (() => void) };
  const ctx = {
    resume: vi.fn(async () => {}),
    decodeAudioData: vi.fn(async () => ({ duration: 1 })),
    createBufferSource: vi.fn(() => source),
    destination: {},
    close: vi.fn(async () => {}),
  };
  return { ctx, source };
}

describe("playBase64Audio", () => {
  it("decodes the base64 bytes through Web Audio and resolves when playback ends", async () => {
    const { ctx, source } = fakeContext();
    await playBase64Audio(btoa("RIFFdata"), () => ctx as unknown as AudioContext);
    expect(ctx.decodeAudioData).toHaveBeenCalledTimes(1);
    const bytes = new Uint8Array((ctx.decodeAudioData.mock.calls[0] as unknown as [ArrayBuffer])[0]);
    expect(String.fromCharCode(...bytes)).toBe("RIFFdata");
    expect(source.connect).toHaveBeenCalledWith(ctx.destination);
    expect(source.start).toHaveBeenCalledTimes(1);
    expect(ctx.close).toHaveBeenCalledTimes(1);
  });

  it("closes the context and rethrows when the audio cannot be decoded", async () => {
    const { ctx } = fakeContext();
    ctx.decodeAudioData.mockRejectedValueOnce(new Error("bad data"));
    await expect(playBase64Audio("AAAA", () => ctx as unknown as AudioContext)).rejects.toThrow("bad data");
    expect(ctx.close).toHaveBeenCalledTimes(1);
  });
});
