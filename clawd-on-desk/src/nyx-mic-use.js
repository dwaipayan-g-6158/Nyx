"use strict";

// Whether an app is using the microphone, from Windows' own privacy record: an app that is
// using it has a stop time of 0. Read only when asked; nothing is kept between readings, and app
// names are never logged.

const path = require("node:path");
const { execFile } = require("node:child_process");

const KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone";
const TIMEOUT_MS = 3000;
// Noise removal or a voice assistant can hold the microphone all day, which is not a call.
const HELD_MS = 4 * 3600000;
const FILETIME_EPOCH_MS = 11644473600000; // 1601 to 1970

function queryRegistry() {
  const reg = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "reg.exe");
  return new Promise((resolve, reject) => {
    execFile(reg, ["query", KEY, "/s"], { windowsHide: true, timeout: TIMEOUT_MS },
      (err, stdout) => (err ? reject(err) : resolve(stdout)));
  });
}

// One { LastUsedTimeStart, LastUsedTimeStop } per registry key, in ms; a value that is not there is left out.
function readTimes(output) {
  const keys = [];
  for (const line of String(output || "").split(/\r?\n/)) {
    if (line.startsWith("HKEY_")) keys.push({});
    const value = /^\s+(LastUsedTime(?:Start|Stop))\s+REG_QWORD\s+(0x[0-9a-f]+)\s*$/i.exec(line);
    if (value && keys.length) keys[keys.length - 1][value[1]] = Number(value[2]) / 10000;
  }
  return keys;
}

function createMicUse({ platform = process.platform, run = queryRegistry, now = Date.now } = {}) {
  return {
    // null when it cannot be read.
    async inUse() {
      if (platform !== "win32") return null;
      let apps = [];
      try {
        apps = readTimes(await run()).filter((app) => app.LastUsedTimeStop !== undefined);
      } catch { /* the known meeting detection stands alone */ }
      if (!apps.length) return null;
      const at = now() + FILETIME_EPOCH_MS;
      return apps.some(({ LastUsedTimeStart: start, LastUsedTimeStop: stop }) =>
        stop === 0 && (start === undefined || at - start < HELD_MS));
    },
  };
}

module.exports = { createMicUse };
