"use strict";
// One whole call through the brief domain with fakes (plan C2 Task 10): a Teams meeting is
// detected, the owner clicks Start, both tracks send PCM, the call stops, the gateway answers
// with a brief, a commitment goes to the tasks list and the viewer reads it back. The sentinel
// sits in the meeting title, both transcript lines, a commitment quote and the email, so a test
// can prove no log line carries any of them.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { create } = require("../../src/nyx-ui-brief");

const safeStorage = {
  isEncryptionAvailable: () => true,
  getSelectedStorageBackend: () => "dpapi",
  encryptString: (s) => Buffer.from(s, "utf8"),
  decryptString: (b) => Buffer.from(b).toString("utf8"),
};

async function runFixtureCall({ sentinel, log }) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "call-fixture-"));
  const callWc = { id: "call-wc" };
  const doc = { tasks: [], meta: {} };
  const timers = [];
  const result = {
    items: [{ kind: "commitment", text: "Send the " + sentinel + " deck", due: "by Friday", quote: "I'll send the " + sentinel + " deck by Friday.", speaker: "You", owner: "You", start_ms: 0 }],
    metrics: { talk_ms: { You: 3000, Them: 4000 } },
    summary: ["We talked about " + sentinel],
    email: "Subject: " + sentinel + "\n\nHi,",
    transcript: [
      { speaker: "You", start_ms: 0, end_ms: 3000, text: "I'll send the " + sentinel + " deck by Friday." },
      { speaker: "Them", start_ms: 4000, end_ms: 8000, text: "Our budget for " + sentinel + " is tight." },
    ],
    dropped: 0,
    timings: {},
    markdown: "# " + sentinel,
  };
  const deps = {
    app: { getPath: () => userData },
    platform: "win32",
    log,
    getPrefs: () => ({ nyxCallDetect: true, nyxCallPolicyAck: true, nyxCallBriefScope: "actions", nyxCallRetentionDays: 30 }),
    host: {
      open() {}, isOpen: () => false, send: () => true, hold: () => () => {}, close() {},
      getSurfaceForSender: (wc) => (wc === callWc ? "call" : null),
    },
    broadcast() {},
    store: { read: () => doc, update: (m) => { m(doc); return doc; } },
    settingsController: { applyUpdate: () => ({ status: "ok" }) },
    electron: {
      safeStorage,
      clipboard: { writeText() {} },
      Notification: class { on() {} show() {} },
      session: { fromPartition: () => ({ setDisplayMediaRequestHandler() {}, setPermissionRequestHandler() {} }) },
      webContents: { fromFrame: (f) => f },
      desktopCapturer: { getSources: async () => [{}] },
    },
    createMeetingProbe: () => ({ foreground: () => null, inspect: () => ({ alive: true, title: sentinel + " | Microsoft Teams" }) }),
    sidecarUrl: () => "http://gw",
    fetch: async (_url, init = {}) => {
      const method = init.method || "GET";
      const body = method === "POST" ? { job_id: "j1" } : method === "DELETE" ? { cancelled: false } : { status: "done", progress: 1, result };
      return { ok: true, status: method === "POST" ? 202 : 200, json: async () => body };
    },
    setTimeout: (f) => { timers.push(f); return timers.length; },
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    freeBytes: () => 50e9,
  };
  const mod = create(deps);
  await mod.start();
  mod._meeting({ app: "teams", id: "w1", handle: 1 });
  const begun = mod.handlers.begin({ type: "click", isTrusted: true, mode: "local-only" }, { sender: callWc });
  if (!begun.ok) throw new Error("the fixture call did not start: " + begun.error);
  mod.handlers.started({ echoCancellation: true }, { sender: callWc });
  for (const track of ["you", "them"]) mod.handlers.pcm({ track, seq: 0, data: new Float32Array(1600).fill(0.1) }, { sender: callWc });
  mod.handlers.stop(undefined, { sender: callWc });
  await new Promise((res) => setImmediate(res));
  while (timers.length) await timers.shift()();
  const detail = mod.handlers.get({ id: begun.callId });
  if (!detail || detail.status !== "done") throw new Error("the fixture call was not briefed");
  mod.handlers.addTask({ id: begun.callId, index: 0 });
  mod.handlers.copy({ text: detail.brief.email });
  mod.handlers.list();
  mod.handlers.remove({ id: begun.callId });
  mod.dispose();
  return detail;
}

module.exports = { runFixtureCall };
