"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { createWavFileWriter } = require("../wav-writer");
const { markerWav } = require("../continuity");
const { analyzeFolder } = require("../analyze");

const RATE = 16000;
const analyzeJs = path.join(__dirname, "..", "analyze.js");
const makeMarkerJs = path.join(__dirname, "..", "make-marker-wav.js");

function writeWav(file, pcm) {
  const w = createWavFileWriter(fs, file);
  w.append(pcm);
  w.close();
}

function tone(seconds, hz, amp) {
  const pcm = new Int16Array(seconds * RATE);
  for (let i = 0; i < pcm.length; i += 1) pcm[i] = Math.round(amp * 32767 * Math.sin((2 * Math.PI * hz * i) / RATE));
  return pcm;
}

// A capture folder the way main.js leaves it: you.wav, them.wav and consent.json.
function makeFolder({ them, youSeqGaps = [], themSeqGaps = [] }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-analyze-"));
  writeWav(path.join(dir, "you.wav"), tone(10, 440, 0.1));
  writeWav(path.join(dir, "them.wav"), them);
  fs.writeFileSync(path.join(dir, "consent.json"), JSON.stringify({
    app: "nyx-call-capture-spike",
    tracks: [
      { file: "you.wav", samples: 10 * RATE, seqGaps: youSeqGaps },
      { file: "them.wav", samples: them.length, seqGaps: themSeqGaps },
    ],
  }));
  return dir;
}

function cli(dir, ...flags) {
  const r = spawnSync(process.execPath, [analyzeJs, dir, ...flags], { encoding: "utf8" });
  return { code: r.status, out: r.stdout ? JSON.parse(r.stdout) : null, err: r.stderr };
}

test("a clean folder reports both tracks and exits 0", () => {
  const dir = makeFolder({ them: markerWav(10) });
  try {
    const { code, out } = cli(dir, "--marker");
    assert.equal(code, 0);
    assert.equal(out.you.seconds, 10);
    assert.deepEqual(out.you.seqGaps, []);
    assert.ok(Math.abs(out.you.rmsDb - -23) < 1, "rms " + out.you.rmsDb);
    assert.equal(out.them.seconds, 10);
    assert.equal(out.them.pips.count, 10);
    assert.deepEqual(out.them.pips.gaps, []);
    assert.equal(out.them.pips.codeErrors, 0);
    assert.equal(out.you.pips, undefined, "the marker is only looked for on the loopback track");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("without --marker the pips are not analysed", () => {
  const dir = makeFolder({ them: markerWav(10) });
  try {
    const { code, out } = cli(dir);
    assert.equal(code, 0);
    assert.equal(out.them.pips, undefined);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a planted 400 ms cut in them.wav exits 1 and names the gap", () => {
  const m = markerWav(10);
  const cutMarker = new Int16Array([...m.subarray(0, 3.2 * RATE), ...m.subarray(3.6 * RATE)]);
  const dir = makeFolder({ them: cutMarker });
  try {
    const { code, out } = cli(dir, "--marker");
    assert.equal(code, 1);
    assert.equal(out.them.pips.gaps.length, 1);
    assert.ok(Math.abs(out.them.pips.gaps[0].deltaMs - 600) <= 30);
    assert.ok(Math.abs(out.them.pips.gaps[0].atMs - 3000) <= 30);
    assert.ok(Math.abs(out.them.seconds - 9.6) < 0.01);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a worklet sequence gap exits 1 even when the pips are clean", () => {
  const dir = makeFolder({ them: markerWav(10), themSeqGaps: [8192] });
  try {
    const { code, out } = cli(dir, "--marker");
    assert.equal(code, 1);
    assert.deepEqual(out.them.seqGaps, [8192]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a marker run that finds no pips at all fails", () => {
  const dir = makeFolder({ them: tone(10, 440, 0.2) });
  try {
    const { code, out } = cli(dir, "--marker");
    assert.equal(code, 1);
    assert.equal(out.them.pips.count, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a WAV whose header was never patched is still read to its end", () => {
  const dir = makeFolder({ them: markerWav(10) });
  try {
    const file = path.join(dir, "them.wav");
    const buf = fs.readFileSync(file);
    buf.writeUInt32LE(0, 4);
    buf.writeUInt32LE(0, 40);
    fs.writeFileSync(file, buf);
    const result = analyzeFolder(dir, { marker: true });
    assert.equal(result.report.them.seconds, 10);
    assert.equal(result.ok, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a loopback-only folder (no you track) is analysed on the them track alone", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-analyze-"));
  try {
    writeWav(path.join(dir, "them.wav"), markerWav(10));
    fs.writeFileSync(path.join(dir, "consent.json"), JSON.stringify({ tracks: [{ file: "them.wav", seqGaps: [] }] }));
    const { code, out } = cli(dir, "--marker");
    assert.equal(code, 0);
    assert.equal(out.you, undefined);
    assert.equal(out.them.pips.count, 10);
    // a you track that consent.json lists but that is gone is still an error
    fs.writeFileSync(path.join(dir, "consent.json"), JSON.stringify({ tracks: [{ file: "you.wav", seqGaps: [] }, { file: "them.wav", seqGaps: [] }] }));
    assert.equal(cli(dir, "--marker").code, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a missing folder or consent.json is a usage error, not a clean run", () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-analyze-"));
  try {
    const r = spawnSync(process.execPath, [analyzeJs, empty], { encoding: "utf8" });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /consent\.json missing/);
    fs.writeFileSync(path.join(empty, "consent.json"), JSON.stringify({ tracks: [] }));
    const r2 = spawnSync(process.execPath, [analyzeJs, empty], { encoding: "utf8" });
    assert.equal(r2.status, 2);
    assert.match(r2.stderr, /them\.wav missing/);
    assert.equal(spawnSync(process.execPath, [analyzeJs], { encoding: "utf8" }).status, 2);
  } finally {
    fs.rmSync(empty, { recursive: true, force: true });
  }
});

test("make-marker-wav writes a marker the analyser can read back", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-marker-"));
  try {
    const out = path.join(dir, "m.wav");
    const r = spawnSync(process.execPath, [makeMarkerJs, out, "12", "--amp", "0.2"], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(fs.statSync(out).size, 44 + 12 * RATE * 2);
    writeWav(path.join(dir, "you.wav"), tone(10, 440, 0.1));
    fs.copyFileSync(out, path.join(dir, "them.wav"));
    fs.writeFileSync(path.join(dir, "consent.json"), JSON.stringify({ tracks: [
      { file: "you.wav", seqGaps: [] }, { file: "them.wav", seqGaps: [] },
    ] }));
    const { report, ok } = analyzeFolder(dir, { marker: true });
    assert.equal(ok, true);
    assert.equal(report.them.pips.count, 12);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
