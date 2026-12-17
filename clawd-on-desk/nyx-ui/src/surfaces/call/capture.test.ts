import { describe, expect, it, vi } from "vitest";
import { startCapture } from "./capture";

describe("startCapture", () => {
  it("stops the video track, reports a lost device and stops both streams on stop()", async () => {
    const listeners: Record<string, () => void> = {};
    const track = (kind: string) => ({ kind, stop: vi.fn(), getSettings: () => ({ echoCancellation: true }), addEventListener: (e: string, f: () => void) => { listeners[kind + e] = f; } });
    const video = track("video"), loop = track("loopback"), mic = track("mic");
    const md = {
      getDisplayMedia: vi.fn().mockResolvedValue({ getVideoTracks: () => [video], getAudioTracks: () => [loop], getTracks: () => [video, loop] }),
      getUserMedia: vi.fn().mockResolvedValue({ getAudioTracks: () => [mic], getTracks: () => [mic] }),
    };
    const invoke = vi.fn().mockResolvedValue({ ok: true });
    const audio = { makeContext: vi.fn().mockResolvedValue({ tap: vi.fn(), flush: vi.fn().mockResolvedValue(undefined), close: vi.fn() }) };
    const cap = await startCapture({ invoke } as any, () => {}, { mediaDevices: md as any, audio });
    expect(video.stop).toHaveBeenCalled();
    listeners["micended"]();
    expect(invoke).toHaveBeenCalledWith("brief", "trackEnded", { track: "you" });
    await cap.stop();
    expect(loop.stop).toHaveBeenCalled();
    expect(mic.stop).toHaveBeenCalled();
  });
});
