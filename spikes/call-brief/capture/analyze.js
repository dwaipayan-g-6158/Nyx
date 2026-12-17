"use strict";

// node analyze.js <capture-folder> [--marker]
// Prints { you: {seconds, seqGaps, rmsDb}, them: {seconds, seqGaps, rmsDb, pips?} } and exits 1 on any gap.
// A loopback-only run (no microphone track) reports just "them".
// seqGaps come from consent.json (worklet frame counters, checked while recording); with --marker the
// pip timing and second numbers are checked on the loopback track (them.wav).
const fs = require("node:fs");
const path = require("node:path");
const { detectPips, checkContinuity } = require("./continuity");

function readWav(file) {
  const buf = fs.readFileSync(file);
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error(file + " is not a WAV file");
  }
  let fmt = null;
  let at = 12;
  while (at + 8 <= buf.length) {
    const id = buf.toString("ascii", at, at + 4);
    const size = buf.readUInt32LE(at + 4);
    if (id === "fmt ") {
      fmt = { format: buf.readUInt16LE(at + 8), channels: buf.readUInt16LE(at + 10), rate: buf.readUInt32LE(at + 12), bits: buf.readUInt16LE(at + 22) };
    } else if (id === "data") {
      if (!fmt || fmt.format !== 1 || fmt.channels !== 1 || fmt.bits !== 16) throw new Error(file + ": expected mono PCM16");
      // A recording that was cut off before close() still has a zero or oversized length: read to the end.
      const avail = buf.length - (at + 8);
      const bytes = (size === 0 || size > avail ? avail : size) & ~1;
      const start = buf.byteOffset + at + 8;
      return { rate: fmt.rate, pcm: new Int16Array(buf.buffer.slice(start, start + bytes)) };
    }
    at += 8 + size + (size & 1);
  }
  throw new Error(file + " has no data chunk");
}

function rmsDb(pcm) {
  if (pcm.length === 0) return -96;
  let sum = 0;
  for (let i = 0; i < pcm.length; i += 1) sum += pcm[i] * pcm[i];
  return Math.max(-96, Math.round(20 * Math.log10(Math.sqrt(sum / pcm.length) / 32768 || 1e-5) * 10) / 10);
}

function analyzeFolder(dir, { marker = false } = {}) {
  const consentFile = path.join(dir, "consent.json");
  if (!fs.existsSync(consentFile)) throw new Error("consent.json missing in " + dir + " (recording did not stop cleanly)");
  const consent = JSON.parse(fs.readFileSync(consentFile, "utf8"));
  const report = {};
  let ok = true;
  for (const name of ["you", "them"]) {
    const file = name + ".wav";
    const wavPath = path.join(dir, file);
    const entry = (consent.tracks || []).find((t) => t.file === file);
    if (name === "you" && !entry && !fs.existsSync(wavPath)) continue; // a loopback-only run has no microphone track
    if (!fs.existsSync(wavPath)) throw new Error(file + " missing in " + dir);
    const { rate, pcm } = readWav(wavPath);
    const track = {
      seconds: Math.round((pcm.length / rate) * 100) / 100,
      seqGaps: entry ? entry.seqGaps : null,
      rmsDb: rmsDb(pcm),
    };
    if (!Array.isArray(track.seqGaps) || track.seqGaps.length > 0) ok = false;
    if (marker && name === "them") {
      track.pips = checkContinuity(detectPips(pcm, rate));
      if (track.pips.count === 0 || track.pips.gaps.length > 0 || track.pips.codeErrors > 0) ok = false;
    }
    report[name] = track;
  }
  return { report, ok };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const dir = args.find((a) => !a.startsWith("--"));
  if (!dir) {
    console.error("usage: node analyze.js <capture-folder> [--marker]");
    process.exit(2);
  }
  try {
    const { report, ok } = analyzeFolder(dir, { marker: args.includes("--marker") });
    console.log(JSON.stringify(report, null, 2));
    process.exit(ok ? 0 : 1);
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
}

module.exports = { analyzeFolder, readWav };
