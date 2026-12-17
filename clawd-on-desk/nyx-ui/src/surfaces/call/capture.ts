// Two-track capture for the call surface (C2 plan Task 4), ported from the spike's renderer.
// Them: the system loopback from getDisplayMedia (its video track is stopped at once). You: the
// default microphone. Both are tapped by the pcm-tap worklet at 16 kHz and sent to the host in
// batches. Run startCapture only from the Start click handler, after brief.begin succeeded: the
// host grants media only to a recording armed by a trusted click.
import type { NyxBridge } from "@/lib/bridge";
import type { PcmBatch, TrackName } from "@/lib/bridge/brief";
// A file served from 'self', never a data: URL (host.html's CSP allows scripts from 'self' only).
import workletUrl from "./pcm-tap.worklet.js?url&no-inline";

type TrackLike = Pick<MediaStreamTrack, "stop" | "getSettings" | "addEventListener"> & { kind: string };
type StreamLike = { getTracks(): TrackLike[]; getAudioTracks(): TrackLike[]; getVideoTracks?(): TrackLike[] };
type MediaDevicesLike = {
  getDisplayMedia(c: DisplayMediaStreamOptions): Promise<StreamLike>;
  getUserMedia(c: MediaStreamConstraints): Promise<StreamLike>;
};

export type AudioTap = {
  tap(track: TrackLike, name: TrackName): void;
  /** Posts what each worklet still holds. */
  flush(): Promise<void>;
  close(): void;
};
export type AudioFactory = { makeContext(onBatch: (batch: PcmBatch) => void): Promise<AudioTap> };
export type CaptureOptions = { mediaDevices?: MediaDevicesLike; audio?: AudioFactory };
export type Capture = { stop(): Promise<void> };

const SAMPLE_RATE = 16000;

export function rms(data: Float32Array): number {
  if (data.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < data.length; i += 1) sum += data[i] * data[i];
  return Math.sqrt(sum / data.length);
}

// Browser-only pieces stay inside this factory so the module imports cleanly under jsdom.
export const webAudio: AudioFactory = {
  async makeContext(onBatch) {
    const ctx = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: "playback" });
    if (ctx.sampleRate !== SAMPLE_RATE) {
      void ctx.close();
      throw new Error("Audio runs at " + ctx.sampleRate + " Hz, not 16000");
    }
    await ctx.audioWorklet.addModule(workletUrl);
    const flushers: Array<() => Promise<void>> = [];
    return {
      tap(track, name) {
        const source = ctx.createMediaStreamSource(new MediaStream([track as MediaStreamTrack]));
        // No outputs: nothing is played back, so the loopback cannot feed itself.
        const node = new AudioWorkletNode(ctx, "pcm-tap", {
          numberOfInputs: 1,
          numberOfOutputs: 0,
          channelCount: 1,
          channelCountMode: "explicit",
          processorOptions: { track: name },
        });
        let onFlushed: (() => void) | null = null;
        node.port.onmessage = (e: MessageEvent) => {
          if (e.data && e.data.flushed) {
            onFlushed?.();
            return;
          }
          onBatch(e.data as PcmBatch);
        };
        source.connect(node);
        flushers.push(
          () =>
            new Promise<void>((resolve) => {
              onFlushed = resolve;
              node.port.postMessage("flush");
              setTimeout(resolve, 2000);
            }),
        );
        void ctx.resume();
      },
      async flush() {
        await Promise.all(flushers.map((f) => f()));
      },
      close() {
        if (ctx.state !== "closed") void ctx.close().catch(() => {});
      },
    };
  },
};

export async function startCapture(
  bridge: NyxBridge,
  onLevel: (track: TrackName, level: number) => void,
  options: CaptureOptions = {},
): Promise<Capture> {
  const md = options.mediaDevices ?? (navigator.mediaDevices as unknown as MediaDevicesLike);
  const audio = options.audio ?? webAudio;
  const send = (method: string, payload: unknown) => bridge.invoke("brief", method, payload);
  const streams: StreamLike[] = [];
  let tap: AudioTap | null = null;
  const teardown = () => {
    for (const s of streams) s.getTracks().forEach((t) => t.stop());
    tap?.close();
  };
  try {
    // Loopback defaults to AGC, echo cancellation and noise suppression (measured in the spike),
    // which would reshape the other side's voice, so they are off.
    const display = await md.getDisplayMedia({
      video: true,
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    streams.push(display);
    display.getVideoTracks?.().forEach((t) => t.stop());
    const loopback = display.getAudioTracks()[0];
    if (!loopback) throw new Error("System audio was not shared.");
    const mic = await md.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } });
    streams.push(mic);
    const micTrack = mic.getAudioTracks()[0];
    if (!micTrack) throw new Error("No microphone is available.");
    tap = await audio.makeContext((batch) => {
      onLevel(batch.track, rms(batch.data));
      void send("pcm", batch);
    });
    tap.tap(micTrack, "you");
    tap.tap(loopback, "them");
    micTrack.addEventListener("ended", () => void send("trackEnded", { track: "you" }));
    loopback.addEventListener("ended", () => void send("trackEnded", { track: "them" }));
    await send("started", { echoCancellation: micTrack.getSettings().echoCancellation === true });
  } catch (err) {
    teardown();
    throw err;
  }
  let stopped = false;
  return {
    async stop() {
      if (stopped) return;
      stopped = true;
      try {
        await tap?.flush();
      } finally {
        teardown();
      }
    },
  };
}
