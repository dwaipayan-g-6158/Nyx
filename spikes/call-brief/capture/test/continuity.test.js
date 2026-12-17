"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { markerWav, detectPips, checkContinuity, findSeqGaps } = require("../continuity");

const RATE = 16000;
const ms = (n) => Math.round((n * RATE) / 1000);

function join(...parts) {
  const out = new Int16Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// Remove [fromMs, toMs) from a track.
function cut(pcm, fromMs, toMs) {
  return join(pcm.subarray(0, ms(fromMs)), pcm.subarray(ms(toMs)));
}

// Deterministic uniform noise in [-amp, amp] added in place.
function addNoise(pcm, amp, seed = 12345) {
  let s = seed;
  for (let i = 0; i < pcm.length; i += 1) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const n = ((s / 4294967296) * 2 - 1) * amp * 32767;
    pcm[i] = Math.max(-32768, Math.min(32767, Math.round(pcm[i] + n)));
  }
  return pcm;
}

function analyse(pcm) {
  const pips = detectPips(pcm, RATE);
  return { pips, result: checkContinuity(pips) };
}

test("markerWav is one second per pip and honours the amplitude", () => {
  const loud = markerWav(3);
  const quiet = markerWav(3, RATE, 0.1);
  assert.equal(loud.length, 3 * RATE);
  assert.equal(quiet.length, 3 * RATE);
  const peak = (p) => p.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  assert.ok(Math.abs(peak(loud) - 0.5 * 32767) < 40);
  assert.ok(Math.abs(peak(quiet) - 0.1 * 32767) < 40);
  assert.ok(loud.subarray(ms(250), ms(1000)).every((v) => v === 0), "the rest of each second is silent");
});

test("detectPips finds one pip per second and decodes the second number", () => {
  const { onsetsMs, codes } = detectPips(markerWav(10), RATE);
  assert.equal(onsetsMs.length, 10);
  onsetsMs.forEach((t, i) => assert.ok(Math.abs(t - i * 1000) <= 10, "onset " + i + " at " + t));
  assert.deepEqual(codes, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test("a clean marker has no gaps and no code errors", () => {
  const { result } = analyse(markerWav(10));
  assert.deepEqual(result, { count: 10, gaps: [], codeErrors: 0 });
});

test("detects a missing 400 ms span", () => {
  const { result } = analyse(cut(markerWav(10), 3200, 3600));
  assert.equal(result.count, 10);
  assert.equal(result.gaps.length, 1);
  assert.ok(Math.abs(result.gaps[0].deltaMs - 600) <= 30, "delta " + result.gaps[0].deltaMs);
  assert.ok(Math.abs(result.gaps[0].atMs - 3000) <= 30, "at " + result.gaps[0].atMs);
  assert.equal(result.codeErrors, 0);
});

test("a missing pip shows as a double interval (less the cut) and one code error", () => {
  const { result } = analyse(cut(markerWav(10), 3990, 4060)); // pip 4 plus 30 ms of silence around it
  assert.equal(result.count, 9);
  assert.equal(result.gaps.length, 1);
  assert.ok(Math.abs(result.gaps[0].deltaMs - 1930) <= 30, "delta " + result.gaps[0].deltaMs);
  assert.equal(result.codeErrors, 1);
});

test("repeating second 5 is one code error and no timing gap", () => {
  const m = markerWav(10);
  const repeated = join(m.subarray(0, ms(6000)), m.subarray(ms(5000), ms(6000)), m.subarray(ms(6000)));
  const { result } = analyse(repeated);
  assert.equal(result.count, 11);
  assert.deepEqual(result.gaps, []);
  assert.equal(result.codeErrors, 1);
});

test("a lead-in that is not frame aligned moves every onset by the same amount", () => {
  const lead = 1237;
  const { pips, result } = analyse(join(new Int16Array(lead), markerWav(10)));
  const offset = (lead / RATE) * 1000;
  assert.equal(pips.onsetsMs.length, 10);
  pips.onsetsMs.forEach((t, i) => assert.ok(Math.abs(t - (offset + i * 1000)) <= 10, "onset " + i + " at " + t));
  assert.deepEqual(pips.codes, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(result, { count: 10, gaps: [], codeErrors: 0 });
});

test("a quiet marker under light noise still decodes", () => {
  const pcm = addNoise(markerWav(12, RATE, 0.05), 0.01);
  const { pips, result } = analyse(join(new Int16Array(333), pcm));
  assert.equal(pips.onsetsMs.length, 12);
  assert.deepEqual(pips.codes, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.deepEqual(result, { count: 12, gaps: [], codeErrors: 0 });
});

test("the second counter wraps from 255 to 0 without an error", () => {
  const { pips, result } = analyse(markerWav(260));
  assert.equal(pips.onsetsMs.length, 260);
  assert.equal(pips.codes[255], 255);
  assert.equal(pips.codes[256], 0);
  assert.equal(pips.codes[259], 3);
  assert.deepEqual(result, { count: 260, gaps: [], codeErrors: 0 });
});

test("silence and plain noise contain no pips", () => {
  assert.deepEqual(detectPips(new Int16Array(5 * RATE), RATE), { onsetsMs: [], codes: [] });
  const noise = addNoise(new Int16Array(5 * RATE), 0.2);
  assert.deepEqual(detectPips(noise, RATE).onsetsMs, []);
});

test("checkContinuity honours its tolerance and expected interval", () => {
  const onsetsMs = [0, 1000, 2025, 3025];
  const codes = [7, 8, 9, 10];
  assert.deepEqual(checkContinuity({ onsetsMs, codes }).gaps, []);
  const tight = checkContinuity({ onsetsMs, codes }, { tolMs: 10 });
  assert.equal(tight.gaps.length, 1);
  assert.equal(tight.gaps[0].deltaMs, 1025);
  assert.equal(checkContinuity({ onsetsMs: [0, 500, 1000], codes: [0, 1, 2] }, { expectedMs: 500 }).gaps.length, 0);
  assert.deepEqual(checkContinuity({ onsetsMs: [], codes: [] }), { count: 0, gaps: [], codeErrors: 0 });
});

test("an unreadable code counts as one error", () => {
  const r = checkContinuity({ onsetsMs: [0, 1000, 2000, 3000], codes: [1, -1, 3, 4] });
  assert.equal(r.codeErrors, 1);
});

test("findSeqGaps reports where the expected frame position was missed", () => {
  const b = (seq) => ({ seq, frames: 32 });
  assert.deepEqual(findSeqGaps([b(0), b(32), b(80)]), [64]);
  assert.deepEqual(findSeqGaps([b(0), b(32), b(64)]), []);
  assert.deepEqual(findSeqGaps([b(0), b(64), b(96), b(160)]), [32, 128]);
  assert.deepEqual(findSeqGaps([b(0), b(32), b(32), b(64)]), [64], "a repeated batch is reported too");
  assert.deepEqual(findSeqGaps([]), []);
  assert.deepEqual(findSeqGaps([b(4096)]), []);
});
