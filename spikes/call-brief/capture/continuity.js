"use strict";

// Position-coded marker track: at every whole second a 40 ms 1 kHz pip, then the second number
// (mod 256) as eight 20 ms bits, MSB first, 2 kHz for 0 and 3 kHz for 1. Played through the speakers
// and recorded back on the loopback track, it shows dropouts that a worklet sequence check cannot see.
const PIP_HZ = 1000;
const BIT_HZ = [2000, 3000];
const PIP_MS = 40;
const BIT_MS = 20;
const BITS = 8;
const FRAME_MS = 10;
const MIN_AMP = 0.002; // about -54 dBFS: below this a frame is treated as silence
const TONE_SHARE = 0.5; // share of a frame's power that must sit in the 1 kHz tone
const MIN_PIP_FRAMES = 2;
const MIN_PIP_SPACING_MS = 300;

const samplesFor = (ms, rate) => Math.round((ms * rate) / 1000);

function markerWav(seconds, rate = 16000, amp = 0.5) {
  const out = new Int16Array(Math.round(seconds * rate));
  const tone = (start, hz, ms) => {
    const n = Math.min(samplesFor(ms, rate), out.length - start);
    for (let i = 0; i < n; i += 1) out[start + i] = Math.round(amp * 32767 * Math.sin((2 * Math.PI * hz * i) / rate));
  };
  for (let s = 0; s < Math.ceil(seconds); s += 1) {
    const base = s * rate;
    tone(base, PIP_HZ, PIP_MS);
    for (let k = 0; k < BITS; k += 1) {
      const bit = ((s & 255) >> (BITS - 1 - k)) & 1;
      tone(base + samplesFor(PIP_MS + k * BIT_MS, rate), BIT_HZ[bit], BIT_MS);
    }
  }
  return out;
}

// Amplitude (full scale = 1) of one frequency over pcm[start, start + len).
function toneAmp(pcm, start, len, hz, rate) {
  const c = 2 * Math.cos((2 * Math.PI * hz) / rate);
  let s1 = 0;
  let s2 = 0;
  for (let i = start; i < start + len; i += 1) {
    const s0 = pcm[i] + c * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  const power = s1 * s1 + s2 * s2 - c * s1 * s2;
  return (2 * Math.sqrt(Math.max(0, power))) / len / 32768;
}

function readCode(pcm, onset, rate) {
  const len = samplesFor(BIT_MS - 8, rate); // the middle 12 ms of each bit
  let code = 0;
  for (let k = 0; k < BITS; k += 1) {
    const at = onset + samplesFor(PIP_MS + k * BIT_MS + 4, rate);
    if (at + len > pcm.length) return -1;
    const a2 = toneAmp(pcm, at, len, BIT_HZ[0], rate);
    const a3 = toneAmp(pcm, at, len, BIT_HZ[1], rate);
    if (Math.max(a2, a3) < MIN_AMP) return -1;
    code = (code << 1) | (a3 > a2 ? 1 : 0);
  }
  return code;
}

// Goertzel over 10 ms frames finds the pips; the onset is then refined to the first sample that
// reaches 35% of the pip's peak, so the bits are read at the right place whatever the frame alignment.
function detectPips(pcm, rate) {
  const frame = samplesFor(FRAME_MS, rate);
  const frames = Math.floor(pcm.length / frame);
  const onsetsMs = [];
  const codes = [];
  let lastOnset = -Infinity;
  const accept = (first, last) => {
    if (last - first + 1 < MIN_PIP_FRAMES) return;
    let peak = 0;
    for (let i = first * frame; i < (last + 1) * frame; i += 1) peak = Math.max(peak, Math.abs(pcm[i]));
    let onset = first * frame;
    for (let i = Math.max(0, (first - 1) * frame); i < (last + 1) * frame; i += 1) {
      if (Math.abs(pcm[i]) >= 0.35 * peak) { onset = i; break; }
    }
    const at = (onset * 1000) / rate;
    if (at - lastOnset < MIN_PIP_SPACING_MS) return;
    lastOnset = at;
    onsetsMs.push(at);
    codes.push(readCode(pcm, onset, rate));
  };
  let first = -1;
  for (let f = 0; f <= frames; f += 1) {
    let hit = false;
    if (f < frames) {
      const start = f * frame;
      let sum = 0;
      for (let i = start; i < start + frame; i += 1) sum += pcm[i] * pcm[i];
      const meanSquare = sum / frame / 32768 / 32768;
      if (meanSquare >= (MIN_AMP * MIN_AMP) / 2) {
        const a = toneAmp(pcm, start, frame, PIP_HZ, rate);
        hit = a >= MIN_AMP && (a * a) / 2 / meanSquare >= TONE_SHARE;
      }
    }
    if (hit) {
      if (first < 0) first = f;
    } else if (first >= 0) {
      accept(first, f - 1);
      first = -1;
    }
  }
  return { onsetsMs, codes };
}

// A gap is an interval between two pips that is not expectedMs (+/- tolMs); atMs is the earlier pip.
// A code error is a second number that is not the previous one plus one (mod 256).
function checkContinuity({ onsetsMs, codes }, { expectedMs = 1000, tolMs = 30 } = {}) {
  const gaps = [];
  let codeErrors = 0;
  for (let i = 0; i < onsetsMs.length; i += 1) {
    if (codes[i] === -1) codeErrors += 1;
    if (i === 0) continue;
    const deltaMs = onsetsMs[i] - onsetsMs[i - 1];
    if (Math.abs(deltaMs - expectedMs) > tolMs) gaps.push({ atMs: onsetsMs[i - 1], deltaMs });
    if (codes[i] !== -1 && codes[i - 1] !== -1 && codes[i] !== ((codes[i - 1] + 1) & 255)) codeErrors += 1;
  }
  return { count: onsetsMs.length, gaps, codeErrors };
}

// Each batch carries seq, the worklet's frame position of its first frame. Returns the expected
// position at every discontinuity (a missed, repeated or reordered batch).
function findSeqGaps(batches) {
  const gaps = [];
  for (let i = 1; i < batches.length; i += 1) {
    const expected = batches[i - 1].seq + batches[i - 1].frames;
    if (batches[i].seq !== expected) gaps.push(expected);
  }
  return gaps;
}

module.exports = { markerWav, detectPips, checkContinuity, findSeqGaps };
