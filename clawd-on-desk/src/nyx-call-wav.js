"use strict";

// 16 kHz mono PCM16 WAV tracks for call capture, ported from spikes/call-brief/capture/wav-writer.js,
// plus repairWavHeader for a file left with zero sizes by a crash or quit mid-call.

// 44-byte header for mono PCM16. dataBytes is the size of the sample data that follows.
function wavHeader(dataBytes, rate = 16000) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0, "ascii");
  h.writeUInt32LE(36 + dataBytes, 4);
  h.write("WAVE", 8, "ascii");
  h.write("fmt ", 12, "ascii");
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(1, 22); // mono
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28); // byte rate
  h.writeUInt16LE(2, 32); // block align
  h.writeUInt16LE(16, 34);
  h.write("data", 36, "ascii");
  h.writeUInt32LE(dataBytes, 40);
  return h;
}

function floatToPcm16(f) {
  const out = new Int16Array(f.length);
  for (let i = 0; i < f.length; i += 1) {
    const v = f[i];
    out[i] = Math.round((v > 1 ? 1 : v < -1 ? -1 : v) * 32767);
  }
  return out;
}

function writeAll(fs, fd, buf, position) {
  let done = 0;
  while (done < buf.length) {
    done += fs.writeSync(fd, buf, done, buf.length - done, position === undefined ? null : position + done);
  }
}

// Appends samples as they arrive; the sizes are unknown until close(), so the header starts at zero.
// Samples are written in the machine's byte order, which is little-endian on every Windows target.
function createWavFileWriter(fs, path, rate = 16000) {
  const fd = fs.openSync(path, "w");
  writeAll(fs, fd, wavHeader(0, rate));
  let samples = 0;
  let result = null;
  return {
    append(pcm) {
      if (result) throw new Error("wav writer is closed");
      if (pcm.length === 0) return;
      writeAll(fs, fd, Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength));
      samples += pcm.length;
    },
    close() {
      if (result) return result;
      writeAll(fs, fd, wavHeader(samples * 2, rate), 0);
      fs.closeSync(fd);
      result = { bytes: 44 + samples * 2, samples };
      return result;
    },
  };
}

// A writer that never reached close() leaves both size fields at zero, which the gateway's
// read_wav_pcm16 rejects. Rewrites them from the file size, dropping a torn half sample.
function repairWavHeader(fs, path) {
  const size = fs.statSync(path).size;
  const dataBytes = Math.max(0, size - 44);
  const whole = dataBytes - (dataBytes % 2);
  if (whole !== dataBytes) fs.truncateSync(path, 44 + whole);
  const fd = fs.openSync(path, "r+");
  try {
    const header = Buffer.alloc(44);
    fs.readSync(fd, header, 0, 44, 0);
    const rate = header.toString("ascii", 0, 4) === "RIFF" ? header.readUInt32LE(24) || 16000 : 16000;
    writeAll(fs, fd, wavHeader(whole, rate), 0);
  } finally {
    fs.closeSync(fd);
  }
  return { samples: whole / 2 };
}

module.exports = { wavHeader, floatToPcm16, createWavFileWriter, repairWavHeader };
