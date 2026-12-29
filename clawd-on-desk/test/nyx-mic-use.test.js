"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createMicUse } = require("../src/nyx-mic-use");

const ROOT = "HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone";
const STORE_APP = "Example.Recorder_abc123";
const DESKTOP_APP = "NonPackaged\\C:#Program Files#Example#call.exe";
const HOUR = 3600000;
const STOPPED = "0x1dd579bc399fadf";
const IN_USE = "0x0";

// The form reg.exe prints: a blank line, the key, its value, and a count at the end.
function regOutput(apps) {
  const entries = Object.entries(apps);
  return entries.map(([app, stop]) => `\r\n${ROOT}\\${app}\r\n    LastUsedTimeStop    REG_QWORD    ${stop}\r\n`).join("")
    + `\r\nEnd of search: ${entries.length} match(es) found.\r\n`;
}

function harness(apps) {
  const h = { apps, t: 0 };
  h.mic = createMicUse({ platform: "win32", now: () => h.t, run: async () => regOutput(h.apps) });
  return h;
}

test("an app with no stop time is using the microphone", async () => {
  assert.equal(await harness({ [STORE_APP]: STOPPED, [DESKTOP_APP]: IN_USE }).mic.inUse(), true);
  assert.equal(await harness({ [STORE_APP]: IN_USE, [DESKTOP_APP]: STOPPED }).mic.inUse(), true);
});

test("nothing is using it when every app has a stop time", async () => {
  assert.equal(await harness({ [STORE_APP]: STOPPED, [DESKTOP_APP]: STOPPED }).mic.inUse(), false);
});

test("a query that fails, times out or says nothing useful gives null", async () => {
  const timeout = Object.assign(new Error("timed out"), { killed: true, signal: "SIGTERM" });
  for (const run of [
    async () => { throw new Error("exit 1"); },
    async () => { throw timeout; },
    () => { throw new Error("no such file"); },
    async () => "",
    async () => "\r\nEnd of search: 0 match(es) found.\r\n",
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

test("an app that holds the microphone for over 4 hours stops counting, another one still counts", async () => {
  const h = harness({ [STORE_APP]: IN_USE, [DESKTOP_APP]: STOPPED });
  assert.equal(await h.mic.inUse(), true);
  h.t = 4 * HOUR - 1;
  assert.equal(await h.mic.inUse(), true);
  h.t = 4 * HOUR + 1;
  assert.equal(await h.mic.inUse(), false);
  h.apps[DESKTOP_APP] = IN_USE;
  assert.equal(await h.mic.inUse(), true);
});

test("an app that let go of the microphone starts its 4 hours again", async () => {
  const h = harness({ [STORE_APP]: IN_USE });
  await h.mic.inUse();
  h.t = 5 * HOUR;
  assert.equal(await h.mic.inUse(), false);
  h.apps[STORE_APP] = STOPPED;
  assert.equal(await h.mic.inUse(), false);
  h.apps[STORE_APP] = IN_USE;
  assert.equal(await h.mic.inUse(), true);
});
