// WAV encoding, silence detection and the push-to-talk combo. Port of src/minicpm-ptt.js.

export const TARGET_SAMPLE_RATE = 16000;
/** Clips shorter than this are almost always an accidental tap. */
export const MIN_CLIP_MS = 300;

export function isPttCombo(e: { code?: string; shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean } | null | undefined): boolean {
  return !!(e && e.code === "Space" && e.shiftKey && (e.ctrlKey || e.metaKey));
}

export function downmixToMono(channels: Float32Array[]): Float32Array {
  if (!channels || channels.length === 0) return new Float32Array(0);
  if (channels.length === 1) return Float32Array.from(channels[0]);
  const len = channels[0].length;
  const out = new Float32Array(len);
  for (const ch of channels) for (let i = 0; i < len; i++) out[i] += ch[i];
  for (let i = 0; i < len; i++) out[i] /= channels.length;
  return out;
}

/** Mono float samples in [-1, 1] as a 16-bit PCM WAV. */
export function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const dataBytes = samples.length * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const v = new DataView(buf);
  const ascii = (off: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); };
  ascii(0, "RIFF");
  v.setUint32(4, 36 + dataBytes, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  ascii(36, "data");
  v.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buf;
}

/** Decodes a MediaRecorder blob and resamples it to 16 kHz mono (browser only). */
export async function blobToWav16k(blob: Blob): Promise<{ wav: ArrayBuffer; durationMs: number }> {
  const raw = await blob.arrayBuffer();
  const ctx = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(raw);
  } finally {
    ctx.close().catch(() => {});
  }
  const frames = Math.max(1, Math.ceil(decoded.duration * TARGET_SAMPLE_RATE));
  const offline = new OfflineAudioContext(1, frames, TARGET_SAMPLE_RATE);
  const src = offline.createBufferSource();
  const channels: Float32Array[] = [];
  for (let c = 0; c < decoded.numberOfChannels; c++) channels.push(decoded.getChannelData(c));
  const mono = offline.createBuffer(1, decoded.length, decoded.sampleRate);
  mono.copyToChannel(downmixToMono(channels) as Float32Array<ArrayBuffer>, 0);
  src.buffer = mono;
  src.connect(offline.destination);
  src.start();
  const rendered = await offline.startRendering();
  return { wav: encodeWav(rendered.getChannelData(0), TARGET_SAMPLE_RATE), durationMs: decoded.duration * 1000 };
}

/** Quiet that ends a turn once speech has started: 1.0 s at 16 kHz. */
export const END_OF_TURN_SAMPLES = 16_000;
/** Voice needed before a pause can end a turn, and before onVoice fires: 0.18 s at 16 kHz. */
export const MIN_VOICE_SAMPLES = 2_880;

/**
 * Sustained energy must come before silence can end a turn; timing counts samples, not wall time.
 * onVoice fires once, when voice first reaches MIN_VOICE_SAMPLES.
 */
export function silenceDetector(onVoice?: () => void): (samples: Float32Array) => boolean {
  let voiced = 0;
  let quiet = 0;
  let floor = 0.002;
  let announced = false;
  return (samples) => {
    let power = 0;
    for (const x of samples) power += x * x;
    const level = Math.sqrt(power / samples.length);
    if (level > Math.max(0.012, floor * 3)) {
      voiced += samples.length;
      quiet = 0;
      if (!announced && voiced >= MIN_VOICE_SAMPLES) {
        announced = true;
        onVoice?.();
      }
    } else {
      floor = 0.97 * floor + 0.03 * level;
      quiet += samples.length;
      if (quiet > 4800 && voiced < MIN_VOICE_SAMPLES) voiced = 0;
    }
    return voiced >= MIN_VOICE_SAMPLES && quiet >= END_OF_TURN_SAMPLES;
  };
}
