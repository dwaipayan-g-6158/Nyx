"use strict";
// The brief domain's viewer methods, live detection, quiet pushes and the call surface's closed
// hook (plan C2 Tasks 6, 8 and 9), with the real call store on a temp folder and fakes elsewhere.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { create } = require("../src/nyx-ui-brief");
const { create: createStore } = require("../src/nyx-call-store");

const safeStorage = {
  isEncryptionAvailable: () => true,
  getSelectedStorageBackend: () => "dpapi",
  encryptString: (s) => Buffer.from(s, "utf8"),
  decryptString: (b) => Buffer.from(b).toString("utf8"),
};
const consent = { app: "nyx", mode: "local-only" };
const ITEMS = [{ kind: "commitment", text: "Send the deck", due: "by Friday", quote: "I'll send the deck by Friday.", speaker: "You", owner: "You", start_ms: 1000 }];
const RESULT = { items: ITEMS, metrics: {}, summary: ["s"], email: "e", transcript: [], dropped: 0, timings: {}, markdown: "# x" };

function rig(over = {}) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "brief-domain-"));
  const pushed = [], opened = [], closed = [], copied = [], intervals = [], subs = {};
  const prefs = { nyxCallDetect: false, nyxCallBriefScope: "actions", nyxCallPolicyAck: true, nyxCallRetentionDays: 30, ...(over.prefs || {}) };
  const doc = { tasks: [], meta: {} };
  const callWc = { id: "call-wc" };
  let closedHook = null;
  const deps = {
    app: { getPath: () => userData },
    platform: over.platform || "linux",
    log: () => {},
    getPrefs: () => prefs,
    host: {
      open: (id, o) => { opened.push([id, o]); return { fake: "BrowserWindow" }; },
      isOpen: () => false, send: () => true, hold: () => () => {}, close: (id) => closed.push(id),
      getSurfaceForSender: (wc) => (wc === callWc ? "call" : null),
      onSurfaceClosed: (fn) => { closedHook = fn; return () => { closedHook = null; }; },
    },
    broadcast: (d, e, p) => pushed.push([d, e, p]),
    store: { read: () => doc, update: (m) => { m(doc); return doc; } },
    settingsController: {
      applyUpdate: () => ({ status: "ok" }),
      subscribeKey: (key, fn) => { subs[key] = fn; return () => { delete subs[key]; }; },
    },
    electron: {
      safeStorage,
      clipboard: { writeText: (t) => copied.push(t) },
      Notification: class { constructor(o) { this.o = o; } on() {} show() {} },
      session: { fromPartition: () => ({ setDisplayMediaRequestHandler() {}, setPermissionRequestHandler() {} }) },
      webContents: { fromFrame: (f) => f },
      desktopCapturer: { getSources: async () => [{}] },
    },
    sidecarUrl: () => "http://gw",
    fetch: async () => { throw new Error("ECONNREFUSED"); },
    setTimeout: () => 0,
    clearTimeout() {},
    setInterval: (fn, ms) => { intervals.push(ms); return intervals.length; },
    clearInterval() {},
    freeBytes: () => 50e9,
    ...(over.deps || {}),
  };
  const mod = create(deps);
  const calls = createStore({ dir: path.join(userData, "nyx-calls"), safeStorage, windows: false });
  const add = (status = "done", startedAt) => {
    const rec = calls.begin({ app: "teams", title: "Weekly sync", consent, mode: "local-only" });
    let r = calls.update(rec.id, (x) => ({ ...x, status, startedAt: startedAt ?? x.startedAt, jobId: "j9", scope: "actions" }));
    if (status === "done") r = calls.saveBrief(rec.id, RESULT, { mode: "local-only" });
    return r;
  };
  return { mod, deps, calls, add, pushed, opened, closed, copied, intervals, subs, prefs, doc, callWc, closedHook: () => closedHook, userData };
}

test("list answers the stored calls newest first", () => {
  const r = rig();
  const a = r.add("done", 1000);
  const b = r.add("failed", 3000);
  const list = r.mod.handlers.list();
  assert.deepEqual(list.map((s) => s.id), [b.id, a.id]);
  assert.equal(list[1].commitments, 1);
});

test("get answers the call with scope, brief, error and live task ids, never consent, job id or markdown", () => {
  const r = rig();
  const rec = r.add("done");
  const first = r.mod.handlers.addTask({ id: rec.id, index: 0 });
  const got = r.mod.handlers.get({ id: rec.id });
  assert.equal(got.id, rec.id);
  assert.equal(got.scope, "actions");
  assert.equal(got.brief.items.length, 1);
  assert.deepEqual(Object.values(got.taskIds), [first.taskId]);
  assert.equal("consent" in got, false);
  assert.equal("jobId" in got, false);
  assert.equal("markdown" in got.brief, false);
  r.doc.tasks = [];
  assert.deepEqual(r.mod.handlers.get({ id: rec.id }).taskIds, {}, "a removed task offers Add to tasks again");
  const failed = r.add("failed");
  r.calls.update(failed.id, (x) => ({ ...x, error: "The engine restarted and the audio is gone." }));
  assert.equal(r.mod.handlers.get({ id: failed.id }).error, "The engine restarted and the audio is gone.");
  assert.equal(r.mod.handlers.get({ id: "c-00000000-0000-0000-0000-00000000dead" }), null);
  assert.throws(() => r.mod.handlers.get({ id: "../x" }), /invalid call id/);
});

test("get carries the last progress push of a call that is still being made", async () => {
  const r = rig();
  const rec = r.add("queued");
  r.mod._finished(rec);
  await new Promise((res) => setImmediate(res));
  assert.deepEqual(r.mod.handlers.get({ id: rec.id }).progress, { status: "waiting_for_engine", progress: 0 });
});

test("get tolerates an unreadable tasks store", () => {
  const r = rig();
  const rec = r.add("done");
  r.doc.meta.storeError = "locked";
  assert.deepEqual(r.mod.handlers.get({ id: rec.id }).taskIds, {});
});

test("remove deletes one call; it refuses the call being recorded and one still being briefed", () => {
  const r = rig();
  const done = r.add("done");
  const busy = r.add("processing");
  assert.deepEqual(r.mod.handlers.remove({ id: done.id }), { ok: true });
  assert.equal(r.calls.get(done.id), null);
  assert.throws(() => r.mod.handlers.remove({ id: busy.id }), /Wait for the brief or cancel it/);
  assert.ok(r.pushed.some(([d, e, p]) => d === "brief" && e === "calls-changed" && p.id === done.id));
});

test("removeAll refuses while recording or while a brief is being made, else deletes everything", () => {
  const r = rig();
  r.mod.start();
  r.add("done");
  const busy = r.add("queued");
  assert.throws(() => r.mod.handlers.removeAll(), /^Error: Wait for the brief or cancel it$/);
  r.calls.update(busy.id, (x) => ({ ...x, status: "discarded" }));
  r.mod.handlers.offer();
  r.mod.handlers.begin({ type: "click", isTrusted: true, mode: "local-only" }, { sender: r.callWc });
  assert.throws(() => r.mod.handlers.removeAll(), /^Error: Stop the recording first$/);
  r.mod.handlers.abort({ reason: "test" }, { sender: r.callWc });
  r.mod.handlers.dismissOffer();
  assert.deepEqual(r.mod.handlers.removeAll(), { ok: true });
  assert.deepEqual(r.mod.handlers.list(), []);
  assert.ok(r.pushed.some(([d, e]) => d === "brief" && e === "calls-changed"));
  r.mod.dispose();
});

test("copy writes text to the clipboard; openBriefs opens the viewer and answers plain data", () => {
  const r = rig();
  assert.deepEqual(r.mod.handlers.copy({ text: "Hello" }), { ok: true });
  assert.deepEqual(r.copied, ["Hello"]);
  assert.throws(() => r.mod.handlers.copy({ text: 5 }), /text/);
  assert.equal(r.mod.handlers.openBriefs(), undefined, "a BrowserWindow cannot cross IPC");
  assert.deepEqual(r.opened.at(-1), ["brief", undefined]);
  assert.equal(r.mod.openBriefs(), undefined);
});

test("nyxCallDetect is honoured live: turning it on starts the detector, off stops it, and a late meeting is ignored", () => {
  const r = rig({ platform: "win32", deps: { createMeetingProbe: () => ({ foreground: () => null, inspect: () => ({ alive: false }) }) } });
  r.mod.start();
  assert.deepEqual(r.intervals, [], "detection off: no timer");
  r.prefs.nyxCallDetect = true;
  r.subs.nyxCallDetect(true);
  assert.deepEqual(r.intervals, [3000]);
  r.prefs.nyxCallDetect = false;
  r.subs.nyxCallDetect(false);
  r.mod._meeting({ app: "teams", id: "w1" });
  assert.deepEqual(r.opened, [], "no offer with detection off");
  r.mod.dispose();
  assert.equal(r.subs.nyxCallDetect, undefined, "dispose unsubscribes");
});

test("recording start and stop broadcast chat quiet once each; isQuiet follows", () => {
  const r = rig();
  r.mod.start();
  r.mod.handlers.offer();
  r.mod.handlers.begin({ type: "click", isTrusted: true, mode: "local-only" }, { sender: r.callWc });
  r.mod.handlers.started({ echoCancellation: true }, { sender: r.callWc });
  assert.equal(r.mod.isQuiet(), true);
  r.mod.handlers.pcm({ track: "you", seq: 0, data: new Float32Array(160).fill(0.1) }, { sender: r.callWc });
  r.mod.handlers.stop(undefined, { sender: r.callWc });
  assert.equal(r.mod.isQuiet(), false);
  const quiet = r.pushed.filter(([d, e]) => d === "chat" && e === "quiet").map(([, , p]) => p);
  assert.deepEqual(quiet, [{ on: true }, { on: false }]);
  r.mod.dispose();
});

test("the tray menu is rebuilt when a recording starts and ends, and showRecording opens the call window", () => {
  let rebuilt = 0;
  const r = rig({ deps: { getMenu: () => ({ buildTrayMenu: () => { rebuilt += 1; } }) } });
  r.mod.start();
  r.mod.handlers.offer();
  r.mod.handlers.begin({ type: "click", isTrusted: true, mode: "local-only" }, { sender: r.callWc });
  assert.equal(rebuilt, 1, "arming shows the tray item");
  r.mod.handlers.started({ echoCancellation: true }, { sender: r.callWc });
  assert.equal(rebuilt, 1, "arming to recording changes nothing in the tray");
  r.mod.handlers.pcm({ track: "you", seq: 0, data: new Float32Array(160).fill(0.1) }, { sender: r.callWc });
  const before = r.opened.length;
  r.mod.showRecording();
  assert.deepEqual(r.opened.slice(before), [["call", undefined]]);
  r.mod.handlers.stop(undefined, { sender: r.callWc });
  assert.equal(rebuilt, 2, "stopping removes it");
  r.mod.dispose();
});

test("closing or crashing the call window stops the recording as stalled; closing an offer forgets it", () => {
  const r = rig();
  r.mod.start();
  r.mod.handlers.offer();
  r.closedHook()("call", "closed");
  assert.equal(r.mod.handlers.callState().phase, "idle", "an Escape-closed offer does not block later offers");
  r.mod.handlers.offer();
  const begun = r.mod.handlers.begin({ type: "click", isTrusted: true, mode: "local-only" }, { sender: r.callWc });
  r.mod.handlers.started({ echoCancellation: false }, { sender: r.callWc });
  r.mod.handlers.pcm({ track: "them", seq: 0, data: new Float32Array(160).fill(0.1) }, { sender: r.callWc });
  r.closedHook()("brief", "closed");
  assert.equal(r.mod.isRecording(), true, "other surfaces do not matter");
  r.closedHook()("call", "crashed");
  assert.equal(r.mod.isRecording(), false);
  const rec = r.calls.get(begun.callId);
  assert.equal(rec.partial, "stalled");
  assert.equal(rec.status, "queued");
  r.mod.dispose();
  assert.equal(r.closedHook(), null, "dispose unsubscribes");
});

test("offer refuses when Windows encryption is unavailable", () => {
  const r = rig();
  r.deps.electron.safeStorage = { ...safeStorage, isEncryptionAvailable: () => false };
  assert.throws(() => r.mod.handlers.offer(), /Call briefs need Windows encryption, which is unavailable\./);
  r.mod._meeting({ app: "teams", id: "w2" });
  assert.deepEqual(r.opened, []);
});

test("quitting mid-call keeps the call queued as interrupted and submits nothing", () => {
  let fetched = 0;
  const r = rig({ deps: { fetch: async () => { fetched += 1; throw new Error("x"); } } });
  r.mod.start();
  r.mod.handlers.offer();
  const begun = r.mod.handlers.begin({ type: "click", isTrusted: true, mode: "local-only" }, { sender: r.callWc });
  r.mod.handlers.started({ echoCancellation: false }, { sender: r.callWc });
  r.mod.dispose();
  const rec = r.calls.get(begun.callId);
  assert.equal(rec.status, "queued");
  assert.equal(rec.partial, "interrupted");
  assert.equal(fetched, 0);
  assert.equal(fs.existsSync(path.join(r.calls.audioDir(begun.callId), "you.wav")), true, "audio kept for the next start");
});

test("a real call id is a valid app.openSurface section, so the viewer opens on that call", () => {
  const r = rig();
  const rec = r.add("done");
  const { register } = require("../src/nyx-ui-app");
  let domain = null;
  const calls = [];
  const host = { isOpen: () => false, open: (id, o) => calls.push(["open", id, o]), send: (...a) => calls.push(["send", ...a]) };
  register({ registerDomain: (_n, h) => { domain = h; } }, { host, app: {}, shell: null, getSidecarUrl: () => "" });
  domain.openSurface({ id: "brief", section: rec.id });
  assert.deepEqual(calls, [["open", "brief", { query: { section: rec.id } }]]);
  host.isOpen = () => true;
  domain.openSurface({ id: "brief", section: rec.id });
  assert.deepEqual(calls.at(-1), ["send", "brief", "app", "section", { section: rec.id }]);
});

test("the meeting window closing mid-recording finishes the call as window-closed", () => {
  const r = rig();
  r.prefs.nyxCallDetect = true;
  r.mod.start();
  r.mod._meeting({ app: "teams", id: "w1", handle: 1 });
  const begun = r.mod.handlers.begin({ type: "click", isTrusted: true, mode: "local-only" }, { sender: r.callWc });
  r.mod.handlers.started({ echoCancellation: false }, { sender: r.callWc });
  r.mod.handlers.pcm({ track: "you", seq: 0, data: new Float32Array(160).fill(0.1) }, { sender: r.callWc });
  r.mod._ended({ app: "teams", id: "other" });
  assert.equal(r.mod.isRecording(), true, "another window does not matter");
  r.mod._ended({ app: "teams", id: "w1", reason: "closed" });
  assert.equal(r.mod.isRecording(), false);
  assert.equal(r.calls.get(begun.callId).partial, "window-closed");
  r.mod.dispose();
});

test("a stale recording row (not the live recorder) can be removed", () => {
  const r = rig();
  const stale = r.add("recording");
  assert.deepEqual(r.mod.handlers.remove({ id: stale.id }), { ok: true });
  r.add("recording");
  assert.deepEqual(r.mod.handlers.removeAll(), { ok: true });
});

test("a detector that cannot start does not stop recovery or the rest of start", async () => {
  const r = rig({ platform: "win32", prefs: { nyxCallDetect: true }, deps: { createMeetingProbe: () => { throw new Error("koffi missing"); } } });
  const queued = r.add("queued");
  await r.mod.start();
  assert.equal(r.calls.get(queued.id).status, "queued", "resume still ran (engine offline)");
  assert.equal(r.mod.handlers.get({ id: queued.id }).progress.status, "waiting_for_engine");
  r.mod.dispose();
});
