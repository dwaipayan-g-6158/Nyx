"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { wavHeader, floatToPcm16, createWavFileWriter, repairWavHeader } = require("../src/nyx-call-wav");

test("ported writer keeps the spike's header and conversion", () => {
  const h = wavHeader(32000);
  assert.equal(h.readUInt32LE(4), 36 + 32000);
  assert.equal(h.readUInt32LE(24), 16000);
  assert.deepEqual(Array.from(floatToPcm16(Float32Array.of(-2, -1, 0, 0.5, 1, 2))), [-32767, -32767, 0, 16384, 32767, 32767]);
});

test("repairWavHeader restores sizes after an abrupt stop", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "wav-")), "them.wav");
  const w = createWavFileWriter(fs, file);
  w.append(new Int16Array(160)); w.append(new Int16Array(160));
  fs.appendFileSync(file, Buffer.from([1]));            // a torn half sample
  assert.equal(fs.readFileSync(file).readUInt32LE(40), 0, "header still zero: never closed");
  assert.deepEqual(repairWavHeader(fs, file), { samples: 320 });
  const buf = fs.readFileSync(file);
  assert.equal(buf.length, 44 + 640);
  assert.equal(buf.readUInt32LE(40), 640);
  assert.equal(buf.readUInt32LE(4), 36 + 640);
});
