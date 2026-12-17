"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { wavHeader, floatToPcm16, createWavFileWriter } = require("../wav-writer");

test("wavHeader describes 16 kHz mono PCM16", () => {
  const h = wavHeader(32000);
  assert.equal(h.length, 44);
  assert.equal(h.toString("ascii", 0, 4), "RIFF");
  assert.equal(h.readUInt32LE(4), 36 + 32000);
  assert.equal(h.toString("ascii", 8, 12), "WAVE");
  assert.equal(h.toString("ascii", 12, 16), "fmt ");
  assert.deepEqual(
    [h.readUInt32LE(16), h.readUInt16LE(20), h.readUInt16LE(22), h.readUInt32LE(24), h.readUInt32LE(28), h.readUInt16LE(32), h.readUInt16LE(34)],
    [16, 1, 1, 16000, 32000, 2, 16]
  );
  assert.equal(h.toString("ascii", 36, 40), "data");
  assert.equal(h.readUInt32LE(40), 32000);
});

test("wavHeader takes another sample rate", () => {
  const h = wavHeader(0, 48000);
  assert.equal(h.readUInt32LE(24), 48000);
  assert.equal(h.readUInt32LE(28), 96000);
});

test("floatToPcm16 clamps to [-1, 1] and scales by 32767", () => {
  const out = floatToPcm16(Float32Array.of(-2, -1, 0, 0.5, 1, 2));
  assert.ok(out instanceof Int16Array);
  assert.deepEqual(Array.from(out), [-32767, -32767, 0, 16384, 32767, 32767]);
});

test("the writer starts with a zero-size header and patches the sizes on close", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-wav-"));
  try {
    const file = path.join(dir, "a.wav");
    const w = createWavFileWriter(fs, file);
    assert.equal(fs.readFileSync(file).length, 44, "header is written first");
    assert.equal(fs.readFileSync(file).readUInt32LE(40), 0);
    w.append(new Int16Array(160).fill(1000));
    w.append(new Int16Array(160).fill(-1000));
    assert.deepEqual(w.close(), { bytes: 684, samples: 320 });
    const buf = fs.readFileSync(file);
    assert.equal(buf.length, 684);
    assert.equal(buf.readUInt32LE(4), 676);
    assert.equal(buf.readUInt32LE(40), 640);
    assert.equal(buf.readInt16LE(44), 1000);
    assert.equal(buf.readInt16LE(44 + 2 * 160), -1000);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("append honours the typed array's view offset", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-wav-"));
  try {
    const file = path.join(dir, "view.wav");
    const w = createWavFileWriter(fs, file);
    const big = Int16Array.of(1, 2, 3, 4, 5, 6);
    w.append(big.subarray(2, 4));
    assert.deepEqual(w.close(), { bytes: 48, samples: 2 });
    const buf = fs.readFileSync(file);
    assert.deepEqual([buf.readInt16LE(44), buf.readInt16LE(46)], [3, 4]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
