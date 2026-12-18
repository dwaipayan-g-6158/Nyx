// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createRecorder } from "./recorder";

function fakeTrack() {
  const listeners: Record<string, () => void> = {};
  return { stops: 0, stop() { this.stops++; }, addEventListener(e: string, cb: () => void) { listeners[e] = cb; }, end() { listeners.ended?.(); } };
}
function fakeAudio() {
  const made: { node?: { onaudioprocess: ((e: unknown) => void) | null }; closed: number } = { closed: 0 };
  const ctx = {
    resume: async () => {},
    close: async () => { made.closed++; },
    destination: {},
    createScriptProcessor: () => { const node = { onaudioprocess: null, connect() {}, disconnect() {} }; made.node = node; return node; },
    createMediaStreamSource: () => ({ connect() {} }),
    createAnalyser: () => ({ fftSize: 0, connect() {}, disconnect() {} }),
  };
  return { made, factory: () => ctx as unknown as AudioContext };
}
const feed = (made: ReturnType<typeof fakeAudio>["made"], samples: Float32Array) =>
  made.node?.onaudioprocess?.({ inputBuffer: { getChannelData: () => samples } });

describe("createRecorder", () => {
  it("stopping before the permission prompt resolves stops the track once", async () => {
    let grant!: (s: unknown) => void;
    const track = fakeTrack();
    const media = { getUserMedia: () => new Promise((r) => { grant = r; }) } as unknown as MediaDevices;
    const rec = createRecorder({ media, audio: fakeAudio().factory, onSilence: () => {} });
    const starting = rec.start();
    expect(await rec.stop()).toBeNull();
    grant({ getTracks: () => [track] });
    await starting;
    expect(track.stops).toBe(1);
  });
  it("an ended track calls onLost", async () => {
    const track = fakeTrack();
    const onLost = vi.fn();
    const media = { getUserMedia: async () => ({ getTracks: () => [track] }) } as unknown as MediaDevices;
    const rec = createRecorder({ media, audio: fakeAudio().factory, onLost, onSilence: () => {} });
    await rec.start();
    track.end();
    expect(onLost).toHaveBeenCalledTimes(1);
    rec.cancel();
    track.end();
    expect(onLost).toHaveBeenCalledTimes(1);
  });
  it("records PCM, detects silence, taps an analyser and returns a WAV", async () => {
    const track = fakeTrack();
    const audio = fakeAudio();
    const onSilence = vi.fn();
    const getUserMedia = vi.fn(async () => ({ getTracks: () => [track] }));
    const rec = createRecorder({ media: { getUserMedia } as unknown as MediaDevices, audio: audio.factory, onSilence, deviceId: "mic-2" });
    await rec.start();
    expect(getUserMedia.mock.calls[0]).toEqual([{ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, deviceId: { exact: "mic-2" } } }]);
    expect(rec.analyser).not.toBeNull();
    feed(audio.made, new Float32Array(3200).fill(0.08));
    for (let i = 0; i < 10; i++) feed(audio.made, new Float32Array(1600));
    expect(onSilence).toHaveBeenCalled();
    const clip = await rec.stop();
    expect(clip?.durationMs).toBe(1200);
    expect(clip?.wav.byteLength).toBe(44 + 19200 * 2);
    expect(track.stops).toBe(1);
    expect(audio.made.closed).toBe(1);
  });
  it("onVoice alone (no onSilence, no onPreview) still starts the analysis path and fires", async () => {
    const audio = fakeAudio();
    const onVoice = vi.fn();
    const rec = createRecorder({ media: { getUserMedia: async () => ({ getTracks: () => [fakeTrack()] }) } as unknown as MediaDevices, audio: audio.factory, onVoice });
    await rec.start();
    expect(rec.analyser).not.toBeNull();
    feed(audio.made, new Float32Array(1600).fill(0.08));
    expect(onVoice).not.toHaveBeenCalled();
    feed(audio.made, new Float32Array(1600).fill(0.08));
    expect(onVoice).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 12; i++) feed(audio.made, new Float32Array(1600));
    expect(onVoice).toHaveBeenCalledTimes(1);
  });
  it("onSilence still fires as before", async () => {
    const audio = fakeAudio();
    const onSilence = vi.fn();
    const rec = createRecorder({ media: { getUserMedia: async () => ({ getTracks: () => [fakeTrack()] }) } as unknown as MediaDevices, audio: audio.factory, onSilence });
    await rec.start();
    feed(audio.made, new Float32Array(3200).fill(0.08));
    for (let i = 0; i < 9; i++) feed(audio.made, new Float32Array(1600));
    expect(onSilence).not.toHaveBeenCalled();
    feed(audio.made, new Float32Array(1600));
    expect(onSilence).toHaveBeenCalledTimes(1);
  });
  it("with both hooks set, voice is reported before the pause ends the turn", async () => {
    const audio = fakeAudio();
    const calls: string[] = [];
    const rec = createRecorder({ media: { getUserMedia: async () => ({ getTracks: () => [fakeTrack()] }) } as unknown as MediaDevices, audio: audio.factory, onVoice: () => calls.push("voice"), onSilence: () => calls.push("silence") });
    await rec.start();
    feed(audio.made, new Float32Array(3200).fill(0.08));
    for (let i = 0; i < 10; i++) feed(audio.made, new Float32Array(1600));
    expect(calls).toEqual(["voice", "silence"]);
  });
  it("treats clips under 300 ms as accidental", async () => {
    const audio = fakeAudio();
    const rec = createRecorder({ media: { getUserMedia: async () => ({ getTracks: () => [fakeTrack()] }) } as unknown as MediaDevices, audio: audio.factory, onSilence: () => {} });
    await rec.start();
    feed(audio.made, new Float32Array(1600));
    expect(await rec.stop()).toBeNull();
  });
});
