// test/nyx-call-failures.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const recorderMod = require("../src/nyx-call-recorder");
const jobsMod = require("../src/nyx-call-jobs");
const { create: createBrief } = require("../src/nyx-ui-brief");
const { buildConsentLog } = require("../src/nyx-call-consent");
const { createWavFileWriter } = require("../src/nyx-call-wav");

function recorderRig(over = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fail-"));
  const records = new Map(); let t = 0; const finished = []; let failing = false;
  const store = {
    begin: (m) => { const r = { id: "c-1", status: "recording", taskIds: {}, ...m }; records.set(r.id, r); return r; },
    update: (id, f) => { if (failing) { const e = new Error("full"); e.code = "ENOSPC"; throw e; } const r = f(records.get(id)); records.set(id, r); return r; },
    audioDir: (id) => path.join(dir, id),
  };
  const call = {};
  const rec = recorderMod.create({ store, consent: { buildConsentLog }, fs, now: () => t, getSources: async () => [{}],
    isCallSender: (wc) => wc === call, policyAckAt: () => 1, hold: () => () => {}, onState: () => {},
    onFinished: (r) => finished.push(r), freeBytes: () => 10e9, ...over });
  rec.begin({ type: "click", isTrusted: true, sender: call, mode: "local-only", app: "teams", title: "t" });
  rec.started({ echoCancellation: true });
  return { rec, finished, dir, advance: (ms) => { t += ms; }, failUpdate: () => { failing = true; } };
}
const loud = () => new Float32Array(4096).fill(0.2);

test("a PCM stall or a lost track finishes the call as partial", () => {
  const a = recorderRig();
  a.rec.pcm({ track: "them", seq: 0, data: loud() });
  a.advance(5001); a.rec.tick();
  assert.equal(a.finished[0].partial, "stalled");
  assert.equal(a.rec.indicatorVisible(), false);
  const b = recorderRig();
  b.rec.trackEnded("you");
  assert.equal(b.finished[0].partial, "device-lost");
});

test("ENOSPC while writing keeps what was written", () => {
  let writes = 0;
  // Appends (position null) fail after the two headers and one batch; the positioned header patch in close() still works.
  const fsFull = { ...fs, writeSync: (fd, buf, off, len, pos) => { if (pos === null && ++writes > 3) { const e = new Error("full"); e.code = "ENOSPC"; throw e; } return fs.writeSync(fd, buf, off, len, pos); } };
  const r = recorderRig({ fs: fsFull });
  for (let i = 0; i < 4; i += 1) r.rec.pcm({ track: "you", seq: i * 4096, data: loud() });
  assert.equal(r.finished[0].partial, "disk-full");
  assert.equal(fs.readFileSync(path.join(r.dir, "c-1", "you.wav")).readUInt32LE(40), 8192, "header patched to what was written");
});

test("long silence stops; it never starts", () => {
  const r = recorderRig();
  for (let s = 0; s <= 600; s += 1) { r.rec.pcm({ track: "you", seq: s, data: new Float32Array(4096) }); r.rec.pcm({ track: "them", seq: s, data: new Float32Array(4096) }); r.advance(1000); r.rec.tick(); }
  assert.equal(r.finished.length, 1);
  assert.equal(r.finished[0].partial, undefined);
});

test("an offline sidecar leaves the call queued and backs off", async () => {
  const rec = { id: "c-1", status: "queued", mode: "local-only", taskIds: {} };
  const delays = [];
  const jobs = jobsMod.create({ fetch: async () => { throw new Error("ECONNREFUSED"); }, baseUrl: () => "http://gw",
    store: { get: () => rec, update: (_, f) => Object.assign(rec, f({ ...rec })), audioDir: () => "x" }, scope: () => "actions",
    log: () => {}, onProgress() {}, onDone() {}, onFailed() {}, setTimeout: (f, ms) => { delays.push(ms); return 1; }, clearTimeout() {} });
  await jobs.submit("c-1");
  assert.equal(rec.status, "queued");
  assert.equal(delays[0], 30000);
});

test("start recovers a call left in recording", async () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "ud-"));
  const audio = path.join(userData, "nyx-calls", "audio", "c-00000000-0000-0000-0000-000000000001");
  fs.mkdirSync(audio, { recursive: true });
  for (const f of ["you.wav", "them.wav"]) { const w = createWavFileWriter(fs, path.join(audio, f)); w.append(new Int16Array(1600)); }
  const submitted = [];
  const fakeStore = {
    inState: (...s) => s.includes("recording") ? [{ id: "c-00000000-0000-0000-0000-000000000001", status: "recording", consent: { app: "nyx", mode: "local-only", clickAt: "1970-01-01T00:00:00.000Z" } }] : [],
    update: (id, f) => f({ id, status: "recording", consent: {} }), audioDir: () => audio, purge: () => [], list: () => [],
  };
  const electron = { session: { fromPartition: () => ({ setDisplayMediaRequestHandler() {}, setPermissionRequestHandler() {} }) }, webContents: { fromFrame: (f) => f } };
  const mod = createBrief({ app: { getPath: () => userData }, getPrefs: () => ({ nyxCallDetect: false, nyxCallRetentionDays: 30 }), log: () => {},
    host: { open() {}, hold: () => () => {} }, broadcast() {}, settingsController: {}, electron,
    _test: { store: fakeStore, jobs: { submit: async (id) => submitted.push(id), resume: async () => {} } } });
  await mod.start();
  assert.equal(fs.readFileSync(path.join(audio, "you.wav")).readUInt32LE(40), 3200);
  assert.deepEqual(submitted, ["c-00000000-0000-0000-0000-000000000001"]);
});

test("a store that cannot write at stop still frees the recorder and its hold", () => {
  let released = 0;
  const r = recorderRig({ hold: () => () => { released += 1; } });
  r.rec.pcm({ track: "you", seq: 0, data: loud() });
  const real = r.rec;
  // The rig's store: make the final update fail like a full disk would.
  r.failUpdate();
  assert.equal(real.finish(), null);
  assert.equal(real.state, "idle");
  assert.equal(released, 1);
  assert.equal(real.indicatorVisible(), false);
});
