"use strict";

// node make-marker-wav.js <out.wav> <seconds> [--amp 0.5]
// Writes the position-coded pip track (see continuity.js) as 16 kHz mono PCM16.
const fs = require("node:fs");
const path = require("node:path");
const { markerWav } = require("./continuity");
const { createWavFileWriter } = require("./wav-writer");

const args = process.argv.slice(2);
const ampAt = args.indexOf("--amp");
const amp = ampAt >= 0 ? Number(args[ampAt + 1]) : 0.5;
const positional = args.filter((a, i) => !a.startsWith("--") && (ampAt < 0 || i !== ampAt + 1));
const [out, secondsText] = positional;
const seconds = Number(secondsText);
if (!out || !(seconds > 0) || !(amp > 0 && amp <= 1)) {
  console.error("usage: node make-marker-wav.js <out.wav> <seconds> [--amp 0.5]");
  process.exit(2);
}
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
const writer = createWavFileWriter(fs, out);
writer.append(markerWav(seconds, 16000, amp));
const { bytes } = writer.close();
console.log(out + ": " + seconds + " s, " + bytes + " bytes, amp " + amp);
