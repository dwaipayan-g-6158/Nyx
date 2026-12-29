"use strict";

// Whether an app is using the microphone, from Windows' own privacy record: an app that is
// using it has a stop time of 0. Read only when asked. App names stay in memory and are never logged.

const path = require("node:path");
const { execFile } = require("node:child_process");

const KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone";
const TIMEOUT_MS = 3000;
// Noise removal or a voice assistant can hold the microphone all day, which is not a call.
const HELD_MS = 4 * 3600000;

function queryRegistry() {
  const reg = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "reg.exe");
  return new Promise((resolve, reject) => {
    execFile(reg, ["query", KEY, "/s", "/v", "LastUsedTimeStop"], { windowsHide: true, timeout: TIMEOUT_MS },
      (err, stdout) => (err ? reject(err) : resolve(stdout)));
  });
}

// The apps using the microphone, or null when the output holds no stop time at all.
function appsInUse(output) {
  const apps = new Set();
  let app = "";
  let read = false;
  for (const line of String(output || "").split(/\r?\n/)) {
    if (line.startsWith("HKEY_")) app = line;
    const stop = /^\s+LastUsedTimeStop\s+REG_QWORD\s+(0x[0-9a-f]+)\s*$/i.exec(line);
    if (!stop) continue;
    read = true;
    if (Number(stop[1]) === 0) apps.add(app);
  }
  return read ? apps : null;
}

function createMicUse({ platform = process.platform, run = queryRegistry, now = Date.now } = {}) {
  const since = new Map(); // app -> when it was first seen in use

  return {
    // null when it cannot be read.
    async inUse() {
      if (platform !== "win32") return null;
      let apps = null;
      try { apps = appsInUse(await run()); } catch { /* the known meeting detection stands alone */ }
      if (!apps) return null;
      const at = now();
      for (const app of since.keys()) if (!apps.has(app)) since.delete(app);
      for (const app of apps) if (!since.has(app)) since.set(app, at);
      return [...since.values()].some((start) => at - start < HELD_MS);
    },
  };
}

module.exports = { createMicUse };
