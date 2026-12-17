"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { create } = require("../src/nyx-call-recorder");
const { buildConsentLog } = require("../src/nyx-call-consent");

function rig(over = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rec-"));
  const records = new Map();
  const store = {
    begin: (m) => { const r = { id: "c-1", status: "recording", taskIds: {}, ...m }; records.set(r.id, r); return r; },
    update: (id, f) => { const r = f(records.get(id)); records.set(id, r); return r; },
    get: (id) => records.get(id),
    audioDir: (id) => path.join(dir, id),
  };
  let t = 1000; const finished = [];
  const call = { id: 1 }, other = { id: 2 };
  const rec = create({
    store, consent: { buildConsentLog }, fs, now: () => t, getSources: async () => [{ id: "screen:0" }],
    isCallSender: (wc) => wc === call, policyAckAt: () => 1, hold: () => () => {}, onState: () => {},
    onFinished: (r) => finished.push(r), freeBytes: () => 10e9, ...over,
  });
  return { rec, store, records, call, other, finished, dir, advance: (ms) => { t += ms; } };
}
const click = (r, extra = {}) => r.rec.begin({ type: "click", isTrusted: true, sender: r.call, mode: "local-only", app: "teams", title: "t", ...extra });
const ask = (r, request) => new Promise((resolve) => r.rec.displayMediaHandler(request, resolve));

test("recorder refuses every start that is not a trusted click in the call surface", async () => {
  const r = rig();
  assert.equal((await ask(r, { userGesture: true, frame: r.call })), null, "nothing before a click");
  assert.equal(r.rec.begin({ type: "click", isTrusted: false, sender: r.call, mode: "local-only" }).ok, false);
  assert.equal(r.rec.begin({ type: "focus", isTrusted: true, sender: r.call, mode: "local-only" }).ok, false);
  assert.equal(r.rec.begin({ type: "click", isTrusted: true, sender: r.other, mode: "local-only" }).ok, false);
  assert.equal(r.rec.begin({ type: "click", isTrusted: true, sender: r.call, mode: "announced" }).ok, false, "announced needs confirmedAt");
  assert.equal(r.records.size, 0);
  assert.equal(click(r).ok, true);
  assert.equal(click(r).ok, false, "one start per call");
  assert.equal(await ask(r, { userGesture: false, frame: r.call }), null);
  assert.equal(await ask(r, { userGesture: true, frame: r.other }), null);
  assert.deepEqual(await ask(r, { userGesture: true, frame: r.call }), { video: { id: "screen:0" }, audio: "loopback" });
});

test("the partition grants media only while arming or recording", () => {
  const r = rig();
  const grant = (perm, details = {}) => { let g; r.rec.permissionHandler(r.call, perm, (v) => { g = v; }, details); return g; };
  assert.equal(grant("media", { mediaTypes: ["audio"] }), false);
  assert.equal(grant("display-capture"), false);
  click(r);
  assert.equal(grant("media", { mediaTypes: ["audio"] }), true);
  assert.equal(grant("media", { mediaTypes: [] }), true, "getDisplayMedia asks for media with empty mediaTypes (spike NOTES 2)");
  assert.equal(grant("display-capture"), true);
  assert.equal(grant("media", { mediaTypes: ["video"] }), false, "no camera");
  assert.equal(grant("notifications"), false);
});

test("a recording writes two tracks, finishes with a consent log and hides the indicator", () => {
  const r = rig();
  const { callId } = click(r);
  r.rec.started({ echoCancellation: true });
  assert.equal(r.rec.indicatorVisible(), true);
  r.rec.pcm({ track: "you", seq: 0, data: new Float32Array(4096) });
  r.rec.pcm({ track: "them", seq: 0, data: new Float32Array(4096).fill(0.1) });
  r.advance(60000);
  const done = r.rec.finish();
  assert.equal(r.rec.indicatorVisible(), false);
  assert.equal(done.status, "queued");
  assert.equal(done.consent.mode, "local-only");
  assert.equal(done.durationMs, 60000);
  for (const f of ["you.wav", "them.wav"]) assert.equal(fs.statSync(path.join(r.dir, callId, f)).size, 44 + 8192);
  assert.equal(r.finished.length, 1);
});

test("too little free disk refuses to start", () => {
  const r = rig({ freeBytes: () => 100 * 1024 * 1024 });
  assert.match(click(r).error, /disk/i);
});

test("abort discards the call and its audio", () => {
  const r = rig();
  const { callId } = click(r);
  r.rec.started({ echoCancellation: false });
  r.rec.pcm({ track: "them", seq: 0, data: new Float32Array(128) });
  r.rec.abort("window-closed");
  assert.equal(r.records.get(callId).status, "discarded");
  assert.equal(fs.existsSync(path.join(r.dir, callId)), false);
  assert.equal(r.rec.state, "idle");
  assert.equal(r.finished.length, 0);
});

test("pcm is ignored unless recording, and levels follow the last batch", () => {
  const r = rig();
  const { callId } = click(r);
  r.rec.pcm({ track: "you", seq: 0, data: new Float32Array(128).fill(0.5) });
  r.rec.started({ echoCancellation: true });
  r.rec.pcm({ track: "them", seq: 0, data: new Float32Array(128).fill(0.5) });
  r.rec.pcm({ track: "bogus", seq: 0, data: new Float32Array(128) });
  assert.ok(Math.abs(r.rec.levels().them - 0.5) < 1e-6);
  assert.equal(r.rec.levels().you, 0);
  r.rec.finish();
  assert.equal(fs.statSync(path.join(r.dir, callId, "you.wav")).size, 44);
});

test("a lost track finishes the call as partial", () => {
  const r = rig();
  click(r);
  r.rec.started({ echoCancellation: true });
  r.rec.trackEnded("you");
  assert.equal(r.finished.length, 1);
  assert.equal(r.finished[0].partial, "device-lost");
  assert.equal(r.finished[0].consent.partial, "device-lost");
});
