// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createMicTest, listMics } from "./devices";

describe("devices", () => {
  it("lists audio inputs with fallback labels", async () => {
    const media = { enumerateDevices: async () => [
      { kind: "audioinput", deviceId: "default", label: "Default - Mic" },
      { kind: "videoinput", deviceId: "cam", label: "Cam" },
      { kind: "audioinput", deviceId: "b", label: "" },
    ] } as unknown as MediaDevices;
    expect(await listMics(media)).toEqual([{ deviceId: "default", label: "Default - Mic" }, { deviceId: "b", label: "Microphone 2" }]);
  });
  it("the mic test reports levels and releases the mic on stop", async () => {
    const track = { stops: 0, stop() { this.stops++; } };
    let tick: (() => void) | null = null;
    const ctx = {
      resume: async () => {}, close: vi.fn(async () => {}),
      createMediaStreamSource: () => ({ connect() {} }),
      createAnalyser: () => ({ fftSize: 0, getFloatTimeDomainData(a: Float32Array) { a.fill(0.5); } }),
    };
    const t = createMicTest({
      media: { getUserMedia: async () => ({ getTracks: () => [track] }) } as unknown as MediaDevices,
      audio: () => ctx as unknown as AudioContext,
      setIntervalFn: (fn) => { tick = fn; return 1; }, clearIntervalFn: () => { tick = null; },
    });
    const levels: number[] = [];
    t.onLevel((l) => levels.push(l));
    await t.start("b");
    tick!();
    expect(levels[0]).toBeCloseTo(0.5);
    t.stop();
    expect(track.stops).toBe(1);
    expect(ctx.close).toHaveBeenCalled();
    expect(tick).toBeNull();
  });
});
