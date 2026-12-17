"use strict";
// Plan C2 Task 10, idle budget: nothing of the call feature is resident while the owner is idle.
// Loading the modules, create() and start() with no meeting start no timer, no probe, no request
// and no worker; turning detection on adds exactly one unref'd 3 s interval, and nothing else.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const MODULES = ["nyx-ui-brief.js", "nyx-call-store.js", "nyx-call-recorder.js", "nyx-call-jobs.js", "nyx-call-tasks.js", "nyx-call-consent.js", "nyx-call-redact.js", "nyx-call-wav.js", "nyx-meeting-detect.js"];

function countTimers() {
  const saved = { setTimeout: globalThis.setTimeout, setInterval: globalThis.setInterval, setImmediate: globalThis.setImmediate };
  const made = [];
  globalThis.setTimeout = (fn, ms) => { const h = { kind: "timeout", ms, unref() { h.unrefed = true; return h; } }; made.push(h); return h; };
  globalThis.setInterval = (fn, ms) => { const h = { kind: "interval", ms, unref() { h.unrefed = true; return h; } }; made.push(h); return h; };
  return { made, restore: () => Object.assign(globalThis, saved) };
}

function deps(prefs, extra = {}) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "call-idle-"));
  const counts = { probes: 0, fetches: 0 };
  return {
    counts,
    deps: {
      app: { getPath: () => userData },
      platform: "win32",
      log: () => {},
      getPrefs: () => prefs,
      host: { open() {}, isOpen: () => false, hold: () => () => {}, close() {}, onSurfaceClosed: () => () => {} },
      broadcast() {},
      settingsController: { subscribeKey: () => () => {} },
      electron: {
        safeStorage: { isEncryptionAvailable: () => true, getSelectedStorageBackend: () => "dpapi", encryptString: (s) => Buffer.from(s), decryptString: (b) => Buffer.from(b).toString() },
        session: { fromPartition: () => ({ setDisplayMediaRequestHandler() {}, setPermissionRequestHandler() {} }) },
        webContents: { fromFrame: (f) => f },
      },
      createMeetingProbe: () => { counts.probes += 1; return { foreground: () => null, inspect: () => ({ alive: false }) }; },
      fetch: async () => { counts.fetches += 1; throw new Error("no gateway"); },
      sidecarUrl: () => "http://gw",
      ...extra,
    },
  };
}

test("the call modules start no worker or child process", () => {
  for (const f of MODULES) {
    const src = fs.readFileSync(path.join(__dirname, "..", "src", f), "utf8");
    assert.doesNotMatch(src, /require\(["'](?:node:)?(?:worker_threads|child_process|cluster)["']\)/, f);
  }
});

test("idle with detection off: no timer, no probe, no request", async () => {
  const t = countTimers();
  try {
    for (const f of MODULES) require(path.join(__dirname, "..", "src", f));
    const { create } = require("../src/nyx-ui-brief");
    const d = deps({ nyxCallDetect: false, nyxCallRetentionDays: 30 });
    const mod = create(d.deps);
    await mod.start();
    assert.deepEqual(t.made, []);
    assert.deepEqual(d.counts, { probes: 0, fetches: 0 });
    assert.equal(mod.isRecording(), false);
    mod.dispose();
  } finally {
    t.restore();
  }
});

test("idle with detection on: one unref'd 3 s interval and one probe, nothing else", async () => {
  const t = countTimers();
  try {
    const { create } = require("../src/nyx-ui-brief");
    const d = deps({ nyxCallDetect: true, nyxCallRetentionDays: 30 });
    const mod = create(d.deps);
    assert.deepEqual(t.made, [], "create starts nothing");
    await mod.start();
    assert.equal(t.made.length, 1);
    assert.deepEqual([t.made[0].kind, t.made[0].ms, t.made[0].unrefed], ["interval", 3000, true]);
    assert.deepEqual(d.counts, { probes: 1, fetches: 0 });
    mod.dispose();
  } finally {
    t.restore();
  }
});
