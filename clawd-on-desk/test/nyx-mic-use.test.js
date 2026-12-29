"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createMicUse } = require("../src/nyx-mic-use");

const ROOT = "HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone";
const STORE_APP = "Example.Recorder_abc123";
const DESKTOP_APP = "NonPackaged\\C:#Program Files#Example#call.exe";
const HOUR = 3600000;
const NOW = Date.UTC(2026, 11, 29, 12);
const fileTime = (ms) => `0x${(BigInt(ms + 11644473600000) * 10000n).toString(16)}`;
const stopped = { start: fileTime(NOW - 2 * HOUR), stop: fileTime(NOW - HOUR) };
const usingSince = (ms) => ({ start: fileTime(ms), stop: "0x0" });

// The form reg.exe prints: a blank line, the key, then its values. Keys without a use have no times.
function regOutput(apps) {
  const key = (name, lines) => `\r\n${ROOT}${name}\r\n${lines.map((l) => `    ${l}\r\n`).join("")}`;
  const asked = ["Value    REG_SZ    Allow", "LastSetTime    REG_QWORD    0x1dd5796cfa480be"];
  return key("", asked) + key("\\Example.NeverUsed_abc123", asked) + key("\\NonPackaged", [])
    + Object.entries(apps).map(([app, { start, stop }]) => key(`\\${app}`, [
      ...(start ? [`LastUsedTimeStart    REG_QWORD    ${start}`] : []),
      "LastUserAnnotatedLabel    REG_DWORD    0x2",
      `LastUsedTimeStop    REG_QWORD    ${stop}`,
      "PersistedInDatabase    REG_DWORD    0x1",
    ])).join("") + "\r\n";
}

const inUse = (apps, now = NOW) =>
  createMicUse({ platform: "win32", now: () => now, run: async () => regOutput(apps) }).inUse();

test("an app with no stop time is using the microphone", async () => {
  assert.equal(await inUse({ [STORE_APP]: stopped, [DESKTOP_APP]: usingSince(NOW - HOUR) }), true);
  assert.equal(await inUse({ [STORE_APP]: usingSince(NOW - HOUR), [DESKTOP_APP]: stopped }), true);
});

test("nothing is using it when every app has a stop time", async () => {
  assert.equal(await inUse({ [STORE_APP]: stopped, [DESKTOP_APP]: stopped }), false);
});

test("a query that fails, times out or says nothing useful gives null", async () => {
  const timeout = Object.assign(new Error("timed out"), { killed: true, signal: "SIGTERM" });
  for (const run of [
    async () => { throw new Error("exit 1"); },
    async () => { throw timeout; },
    () => { throw new Error("no such file"); },
    async () => "",
    async () => regOutput({}),
  ]) {
    assert.equal(await createMicUse({ platform: "win32", run, now: () => 0 }).inUse(), null);
  }
});

test("off Windows it gives null and runs nothing", async () => {
  let runs = 0;
  const mic = createMicUse({ platform: "darwin", run: async () => { runs += 1; return ""; }, now: () => 0 });
  assert.equal(await mic.inUse(), null);
  assert.equal(runs, 0);
});

test("an app that started 4 hours ago or more does not count, another one still does", async () => {
  assert.equal(await inUse({ [STORE_APP]: usingSince(NOW - 4 * HOUR + 1000) }), true);
  assert.equal(await inUse({ [STORE_APP]: usingSince(NOW - 4 * HOUR) }), false);
  assert.equal(await inUse({ [STORE_APP]: usingSince(NOW - 9 * HOUR), [DESKTOP_APP]: usingSince(NOW - 1000) }), true);
});

test("an app in use counts when its start is missing, zero, unreadable or in the future", async () => {
  assert.equal(await inUse({ [STORE_APP]: { start: "0x0", stop: "0x0" } }), true);
  assert.equal(await inUse({ [DESKTOP_APP]: usingSince(NOW - 9 * HOUR), [STORE_APP]: { stop: "0x0" } }), true);
  assert.equal(await inUse({ [STORE_APP]: { start: "garbled", stop: "0x0" } }), true);
  assert.equal(await inUse({ [STORE_APP]: usingSince(NOW + 2 * HOUR) }), true);
});

test("two calls 5 hours apart read once each are both in use", async () => {
  let now = NOW;
  const mic = createMicUse({
    platform: "win32", now: () => now, run: async () => regOutput({ [DESKTOP_APP]: usingSince(now - 60000) }),
  });
  assert.equal(await mic.inUse(), true);
  now += 5 * HOUR;
  assert.equal(await mic.inUse(), true);
});
