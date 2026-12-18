// Microphone capture to 16 kHz WAV with silence detection and live preview.
// Port of createRecorder in src/minicpm-ptt.js. ScriptProcessor stays: file://
// pages cannot load AudioWorklet modules, and the CSP forbids workers.
import { blobToWav16k, encodeWav, MIN_CLIP_MS, silenceDetector, TARGET_SAMPLE_RATE } from "./wav";

export type Clip = { wav: ArrayBuffer; durationMs: number };
export type Recorder = {
  start(): Promise<void>;
  stop(): Promise<Clip | null>;
  cancel(): void;
  readonly analyser: AnalyserNode | null;
};
export type RecorderOptions = {
  deviceId?: string;
  onSilence?: (() => void) | null;
  onVoice?: (() => void) | null;
  onPreview?: ((wav: ArrayBuffer) => Promise<unknown>) | null;
  onLost?: (() => void) | null;
  requireDetection?: boolean;
  media?: MediaDevices;
  audio?: (o: AudioContextOptions) => AudioContext;
};

export function createRecorder(o: RecorderOptions = {}): Recorder {
  const media = () => o.media ?? navigator.mediaDevices;
  const makeAudio = o.audio ?? ((opts: AudioContextOptions) => new AudioContext(opts));
  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;
  let node: ScriptProcessorNode | null = null;
  let analyser: AnalyserNode | null = null;
  let fallback: MediaRecorder | null = null;
  let closed = false;
  let pending = false;
  let size = 0;
  let next = 24000;
  const chunks: Float32Array[] = [];
  const blobs: Blob[] = [];
  const silence = silenceDetector(o.onVoice ?? undefined);

  function snapshot(start = 0): ArrayBuffer {
    const audio = new Float32Array(size - start);
    let offset = -start;
    for (const frame of chunks) {
      if (offset >= 0) audio.set(frame, offset);
      else if (offset + frame.length > 0) audio.set(frame.subarray(-offset));
      offset += frame.length;
    }
    return encodeWav(audio, TARGET_SAMPLE_RATE);
  }
  function receive(data: Float32Array) {
    if (closed) return;
    chunks.push(data);
    size += data.length;
    if ((o.onSilence || o.onVoice) && silence(data) && o.onSilence) return o.onSilence();
    if (o.onPreview && !pending && size >= next) {
      pending = true;
      next = size + 32000;
      // Preview only the trailing eight seconds; the final pass replaces it.
      o.onPreview(snapshot(Math.max(0, size - 128000))).catch(() => {}).finally(() => { pending = false; });
    }
  }
  async function start() {
    const audio: MediaTrackConstraints = { channelCount: 1, echoCancellation: true, noiseSuppression: true };
    if (o.deviceId) audio.deviceId = { exact: o.deviceId };
    const s = await media().getUserMedia({ audio });
    if (closed) { s.getTracks().forEach((track) => track.stop()); return; }
    stream = s;
    if (o.onLost) for (const track of s.getTracks()) track.addEventListener("ended", () => { if (!closed) o.onLost?.(); });
    if (o.onSilence || o.onPreview || o.onVoice) {
      try {
        ctx = makeAudio({ sampleRate: TARGET_SAMPLE_RATE });
        await ctx.resume();
        if (closed) return;
        // Copy PCM and leave the output buffer silent to avoid feedback.
        node = ctx.createScriptProcessor(1024, 1, 1);
        node.onaudioprocess = (e) => receive(e.inputBuffer.getChannelData(0).slice());
        node.connect(ctx.destination);
        const source = ctx.createMediaStreamSource(s);
        source.connect(node);
        analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        return;
      } catch {
        if (closed) return;
        ctx?.close().catch(() => {});
        ctx = null;
        analyser = null;
      }
    }
    if (o.requireDetection) throw new Error("Silence detection unavailable");
    fallback = new MediaRecorder(s);
    fallback.ondataavailable = (e) => { if (e.data.size) blobs.push(e.data); };
    fallback.start();
  }
  function release() {
    if (closed) return;
    closed = true;
    stream?.getTracks().forEach((track) => track.stop());
    node?.disconnect();
    ctx?.close().catch(() => {});
    analyser = null;
  }
  async function stop(): Promise<Clip | null> {
    if (fallback) {
      const rec = fallback;
      const done = new Promise((resolve) => { rec.onstop = resolve; });
      rec.stop();
      release();
      await done;
      if (!blobs.length) return null;
      const clip = await blobToWav16k(new Blob(blobs, { type: rec.mimeType }));
      return clip.durationMs >= MIN_CLIP_MS ? clip : null;
    }
    release();
    const durationMs = (size * 1000) / TARGET_SAMPLE_RATE;
    return durationMs < MIN_CLIP_MS ? null : { wav: snapshot(), durationMs };
  }
  return { start, stop, cancel: release, get analyser() { return analyser; } };
}
