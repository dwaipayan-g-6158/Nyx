"use strict";

// ── MiniCPM push-to-talk (experimental) ──
//
// Records the microphone while the user holds the push-to-talk keys, turns
// the clip into 16 kHz mono PCM16 WAV (what whisper.cpp expects), and sends
// it to the sidecar's POST /api/transcribe. Loaded as both a CommonJS module
// (tests cover the pure WAV helpers) and a UMD-style `<script>` (chat
// renderer) via `globalThis.ClawdMinicpmPtt`.

(function initMinicpmPtt(root) {
  const TARGET_SAMPLE_RATE = 16000;
  // Clips shorter than this are almost always an accidental key tap.
  const MIN_CLIP_MS = 300;

  function isPttCombo(e) {
    return !!(e && e.code === "Space" && e.shiftKey && (e.ctrlKey || e.metaKey));
  }

  // Average all channels into one Float32Array.
  function downmixToMono(channels) {
    if (!channels || channels.length === 0) return new Float32Array(0);
    if (channels.length === 1) return Float32Array.from(channels[0]);
    const len = channels[0].length;
    const out = new Float32Array(len);
    for (const ch of channels) {
      for (let i = 0; i < len; i++) out[i] += ch[i];
    }
    for (let i = 0; i < len; i++) out[i] /= channels.length;
    return out;
  }

  // Encode mono float samples in [-1, 1] as a 16-bit PCM WAV.
  function encodeWav(samples, sampleRate) {
    const dataBytes = samples.length * 2;
    const buf = new ArrayBuffer(44 + dataBytes);
    const v = new DataView(buf);
    const ascii = (off, s) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); };
    ascii(0, "RIFF");
    v.setUint32(4, 36 + dataBytes, true);
    ascii(8, "WAVE");
    ascii(12, "fmt ");
    v.setUint32(16, 16, true);          // fmt chunk size
    v.setUint16(20, 1, true);           // PCM
    v.setUint16(22, 1, true);           // mono
    v.setUint32(24, sampleRate, true);
    v.setUint32(28, sampleRate * 2, true); // byte rate
    v.setUint16(32, 2, true);           // block align
    v.setUint16(34, 16, true);          // bits per sample
    ascii(36, "data");
    v.setUint32(40, dataBytes, true);
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return buf;
  }

  // Decode a MediaRecorder blob and resample it to 16 kHz mono with an
  // OfflineAudioContext (browser only).
  async function blobToWav16k(blob) {
    const raw = await blob.arrayBuffer();
    const ctx = new AudioContext();
    let decoded;
    try {
      decoded = await ctx.decodeAudioData(raw);
    } finally {
      ctx.close().catch(() => {});
    }
    const frames = Math.max(1, Math.ceil(decoded.duration * TARGET_SAMPLE_RATE));
    const offline = new OfflineAudioContext(1, frames, TARGET_SAMPLE_RATE);
    const src = offline.createBufferSource();
    const channels = [];
    for (let c = 0; c < decoded.numberOfChannels; c++) channels.push(decoded.getChannelData(c));
    const mono = offline.createBuffer(1, decoded.length, decoded.sampleRate);
    mono.copyToChannel(downmixToMono(channels), 0);
    src.buffer = mono;
    src.connect(offline.destination);
    src.start();
    const rendered = await offline.startRendering();
    return { wav: encodeWav(rendered.getChannelData(0), TARGET_SAMPLE_RATE), durationMs: decoded.duration * 1000 };
  }

  // Require sustained energy before silence can end a turn. All timing is
  // based on sample counts, independent of renderer scheduling jitter.
  function silenceDetector() {
    let voiced = 0, quiet = 0, floor = 0.002;
    return samples => {
      let power = 0;
      for (const x of samples) power += x * x;
      const level = Math.sqrt(power / samples.length);
      if (level > Math.max(.012, floor * 3)) {
        voiced += samples.length;
        quiet = 0;
      } else {
        floor = .97 * floor + .03 * level;
        quiet += samples.length;
        if (quiet > 4800 && voiced < 2880) voiced = 0;
      }
      return voiced >= 2880 && quiet >= 12800;
    };
  }

  function createRecorder({ onPreview, onSilence, onLost, requireDetection } = {}) {
    let stream, ctx, node, fallback;
    let closed = false, pending = false, size = 0, next = 24000;
    const chunks = [];
    const silence = silenceDetector();
    function snapshot(start = 0) {
      const audio = new Float32Array(size - start);
      let offset = -start;
      for (const frame of chunks) {
        if (offset >= 0) audio.set(frame, offset);
        else if (offset + frame.length > 0) audio.set(frame.subarray(-offset));
        offset += frame.length;
      }
      return encodeWav(audio, TARGET_SAMPLE_RATE);
    }
    function receive({ data }) {
      if (closed) return;
      chunks.push(data);
      size += data.length;
      if (onSilence && silence(data)) return onSilence();
      if (onPreview && !pending && size >= next) {
        pending = true;
        next = size + 32000;
        // Preview only the trailing eight seconds. The single final pass
        // replaces the preview, avoiding duplicate words across windows.
        onPreview(snapshot(Math.max(0, size - 128000))).catch(() => {}).finally(() => { pending = false; });
      }
    }
    async function start() {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      if (closed) return s.getTracks().forEach(track => track.stop());
      stream = s;
      if (onLost) for (const track of stream.getTracks()) track.addEventListener('ended', () => { if (!closed) onLost(); });
      if (onSilence || onPreview) {
        try {
          ctx = new AudioContext({ sampleRate: TARGET_SAMPLE_RATE });
          await ctx.resume();
          if (closed) return;
          // The file:// bubble cannot load AudioWorklet modules. Copy PCM
          // immediately, leaving the output buffer silent to avoid feedback.
          node = ctx.createScriptProcessor(1024, 1, 1);
          node.onaudioprocess = e => receive({ data: e.inputBuffer.getChannelData(0).slice() });
          node.connect(ctx.destination);
          ctx.createMediaStreamSource(stream).connect(node);
          return;
        } catch {
          if (closed) return;
          ctx?.close().catch(() => {});
          ctx = null;
        }
      }
      if (requireDetection) throw Error('Silence detection unavailable');
      fallback = new MediaRecorder(stream);
      fallback.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      fallback.start();
    }
    function release() {
      closed = true;
      stream?.getTracks().forEach(track => track.stop());
      node?.disconnect();
      ctx?.close().catch(() => {});
    }
    async function stop() {
      if (fallback) {
        const done = new Promise(resolve => { fallback.onstop = resolve; });
        fallback.stop();
        release();
        await done;
        if (!chunks.length) return null;
        const clip = await blobToWav16k(new Blob(chunks, { type: fallback.mimeType }));
        return clip.durationMs >= MIN_CLIP_MS ? clip : null;
      }
      release();
      const durationMs = size * 1000 / TARGET_SAMPLE_RATE;
      return durationMs < MIN_CLIP_MS ? null : { wav: snapshot(), durationMs };
    }
    return { start, stop, cancel: release };
  }

  async function prepare(baseUrl, f = fetch) {
    const status = await f(baseUrl + "/api/stt/status").then((r) => r.json());
    if (status.status !== "ready") {
      const prep = await f(baseUrl + "/api/stt/prepare", { method: "POST" });
      const body = await prep.json();
      if (!prep.ok) throw new Error(body.error || "speech-to-text unavailable");
    }
  }

  async function transcribe(baseUrl, wav, f = fetch, language = "", ready, signal) {
    await (ready || prepare(baseUrl, f));
    const query = language ? "?language=" + encodeURIComponent(language) : "";
    const r = await f(baseUrl + "/api/transcribe" + query, {
      signal,
      method: "POST",
      headers: { "Content-Type": "audio/wav" },
      body: wav,
    });
    const body = await r.json();
    if (!r.ok) throw new Error(body.error || ("transcribe failed: " + r.status));
    return String(body.text || "").trim();
  }

  const api = {
    TARGET_SAMPLE_RATE,
    MIN_CLIP_MS,
    isPttCombo,
    downmixToMono,
    encodeWav,
    blobToWav16k,
    prepare, silenceDetector, createRecorder,
    transcribe,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root) root.ClawdMinicpmPtt = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
