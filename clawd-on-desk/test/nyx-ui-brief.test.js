"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { create } = require("../src/nyx-ui-brief");

// Shared by every host test that calls start(): under node, require("electron") is not the API.
function fakeElectron() {
  const handlers = {};
  return {
    handlers,
    session: { fromPartition: (p) => ({ setDisplayMediaRequestHandler: (f) => { handlers[p + ":display"] = f; }, setPermissionRequestHandler: (f) => { handlers[p + ":permission"] = f; } }) },
    desktopCapturer: { getSources: async () => [{ id: "screen:0" }] },
    clipboard: { writeText: (t) => { handlers.copied = t; } },
    Notification: class { constructor(o) { handlers.notified = o; } show() {} },
    safeStorage: { isEncryptionAvailable: () => true, getSelectedStorageBackend: () => "dpapi", encryptString: (t) => Buffer.from(t), decryptString: (b) => Buffer.from(b).toString() },
    webContents: { fromFrame: (f) => f },
  };
}

function fakeDeps(prefs = {}) {
  const opened = [], pushed = [], writes = [];
  const deps = {
    host: { open: (id) => opened.push(id), isOpen: () => false, hold: () => () => {}, close() {} },
    broadcast: (d, e, p) => pushed.push([d, e, p]),
    settingsController: { applyUpdate: (k, v) => { writes.push([k, v]); return { status: "ok" }; } },
    getPrefs: () => ({ nyxCallDetect: true, nyxCallConsentDefault: "local-only", nyxCallPolicyAck: false, ...prefs }),
    log: () => {},
    app: { getPath: () => "C:/tmp/nyx-test-profile" },
    electron: fakeElectron(),
  };
  return { deps, opened, pushed, writes };
}

test("create does no I/O and starts nothing", () => {
  const { deps, opened } = fakeDeps();
  const mod = create(deps);
  assert.equal(typeof mod.handlers.callState, "function");
  assert.deepEqual(opened, []);
});

test("a detected meeting opens one offer; dismissing it keeps it closed for that meeting", () => {
  const { deps, opened, pushed } = fakeDeps();
  const mod = create(deps);
  mod._meeting({ app: "teams", id: "w1" });
  mod._meeting({ app: "teams", id: "w1" });
  assert.deepEqual(opened, ["call"]);
  assert.equal(mod.handlers.callState().phase, "offer");
  mod.handlers.dismissOffer();
  assert.equal(mod.handlers.callState().phase, "idle");
  assert.equal(pushed.at(-1)[1], "call-state");
});

test("ackPolicy writes through the settings controller", () => {
  const { deps, writes } = fakeDeps();
  create(deps).handlers.ackPolicy();
  assert.deepEqual(writes, [["nyxCallPolicyAck", true]]);
});

// Task 4 wiring. The profile is a temp folder; the electron API, the clock and the probe are fakes,
// so no test touches a real window, device or the owner's profile.
function captureDeps(prefs = {}) {
  const f = fakeDeps({ nyxCallPolicyAck: true, nyxCallDetect: false, ...prefs });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-brief-"));
  const callWc = { id: "call-wc" }, otherWc = { id: "other-wc" };
  const holds = [], closed = [];
  f.deps.app = { getPath: () => profile };
  f.deps.platform = "win32";
  f.deps.host.getSurfaceForSender = (wc) => (wc === callWc ? "call" : wc === otherWc ? "chat" : null);
  f.deps.host.hold = (id, reason) => { holds.push([id, reason, "held"]); return () => holds.push([id, reason, "released"]); };
  f.deps.host.close = (id) => closed.push(id);
  f.deps.freeBytes = () => 50e9;
  f.deps.setInterval = () => 1;
  f.deps.clearInterval = () => {};
  // A finished call is submitted to the gateway (Task 5): no real sidecar, no real timers here.
  f.deps.fetch = async () => ({ ok: false, status: 503, json: async () => ({}) });
  f.deps.sidecarUrl = () => "http://gateway.invalid";
  f.deps.setTimeout = () => 0;
  f.deps.clearTimeout = () => {};
  return { ...f, profile, callWc, otherWc, holds, closed };
}

test("start installs the nyx-call partition handlers and no detector when detection is off", () => {
  const c = captureDeps();
  const mod = create(c.deps);
  mod.start();
  const h = c.deps.electron.handlers;
  assert.equal(typeof h["nyx-call:display"], "function");
  assert.equal(typeof h["nyx-call:permission"], "function");
  mod.dispose();
});

test("start runs the detector on Windows when nyxCallDetect is on", () => {
  const c = captureDeps({ nyxCallDetect: true });
  const timers = [];
  c.deps.setInterval = (fn, ms) => { timers.push(ms); return 7; };
  c.deps.createMeetingProbe = () => ({ foreground: () => null, inspect: () => ({ alive: false, title: "" }) });
  const mod = create(c.deps);
  mod.start();
  assert.deepEqual(timers, [3000]);
  mod.dispose();
});

test("isMeetingNamed and meetingWindow follow the detector, and say nothing without one", () => {
  const c = captureDeps({ nyxCallDetect: true });
  let tick;
  c.deps.setInterval = (fn) => { tick = fn; return 7; };
  const title = "Q3 pricing review | Microsoft Teams";
  c.deps.createMeetingProbe = () => ({
    foreground: () => ({ id: "2", handle: 2, exe: "ms-teams.exe", title }),
    inspect: () => ({ alive: true, title }),
  });
  const mod = create(c.deps);
  assert.deepEqual([mod.isMeetingNamed(), mod.meetingWindow()], [false, null]);
  mod.start();
  tick();
  assert.deepEqual([mod.isMeetingNamed(), mod.meetingWindow()], [true, "2"]);
  mod.dispose();
  assert.deepEqual([mod.isMeetingNamed(), mod.meetingWindow()], [false, null]);
});

test("only a trusted click from the call surface starts a recording, and stop queues it", () => {
  const c = captureDeps();
  const mod = create(c.deps);
  mod.start();
  mod.handlers.offer();
  const click = { type: "click", isTrusted: true, mode: "local-only" };
  assert.equal(mod.handlers.begin(click, { sender: c.otherWc }).ok, false);
  assert.equal(mod.handlers.begin({ ...click, isTrusted: false }, { sender: c.callWc }).ok, false);
  const r = mod.handlers.begin(click, { sender: c.callWc });
  assert.equal(r.ok, true);
  assert.equal(mod.isRecording(), true);
  assert.equal(mod.handlers.callState().phase, "recording");
  assert.deepEqual(c.holds[0], ["call", "recording", "held"]);
  assert.equal(mod.handlers.started({ echoCancellation: true }, { sender: c.otherWc }).ok, false, "other windows cannot drive capture");
  assert.equal(mod.handlers.started({ echoCancellation: true }, { sender: c.callWc }).ok, true);
  mod.handlers.pcm({ track: "them", seq: 0, data: new Float32Array(1600) }, { sender: c.callWc });
  const done = mod.handlers.stop(undefined, { sender: c.callWc });
  assert.equal(done.ok, true);
  assert.equal(mod.isRecording(), false);
  assert.equal(mod.handlers.callState().phase, "idle");
  assert.deepEqual(c.holds.at(-1), ["call", "recording", "released"]);
  const them = path.join(c.profile, "nyx-calls", "audio", r.callId, "them.wav");
  assert.equal(fs.statSync(them).size, 44 + 3200);
  const raw = fs.readFileSync(path.join(c.profile, "nyx-calls", r.callId + ".dat"), "utf8");
  assert.ok(raw.startsWith("encrypted:call:v1:"));
  mod.dispose();
});

test("the display handler maps the request frame to its window before granting", async () => {
  const c = captureDeps();
  c.deps.electron.webContents.fromFrame = (frame) => frame.wc;
  const mod = create(c.deps);
  mod.start();
  mod.handlers.offer();
  mod.handlers.begin({ type: "click", isTrusted: true, mode: "local-only" }, { sender: c.callWc });
  const display = c.deps.electron.handlers["nyx-call:display"];
  const ask = (req) => new Promise((resolve) => display(req, resolve));
  assert.equal(await ask({ userGesture: true, frame: { wc: c.otherWc } }), null);
  assert.deepEqual(await ask({ userGesture: true, frame: { wc: c.callWc } }), { video: { id: "screen:0" }, audio: "loopback" });
  mod.dispose();
});

test("dispose finishes a live recording as interrupted", () => {
  const c = captureDeps();
  const mod = create(c.deps);
  mod.start();
  mod.handlers.offer();
  const r = mod.handlers.begin({ type: "click", isTrusted: true, mode: "local-only" }, { sender: c.callWc });
  mod.handlers.started({ echoCancellation: true }, { sender: c.callWc });
  mod.dispose();
  assert.equal(mod.isRecording(), false);
  assert.ok(fs.existsSync(path.join(c.profile, "nyx-calls", "audio", r.callId, "you.wav")));
});

test("callState reports the policy notice, the default mode and no meeting title", () => {
  const { deps } = fakeDeps({ nyxCallConsentDefault: "redacted" });
  const s = create(deps).handlers.callState();
  assert.equal(s.defaultMode, "redacted");
  assert.equal(s.policyAck, false);
  assert.match(s.policyNotice, /employer/);
  assert.equal("title" in s, false);
});

test("a capture that fails to start keeps the offer, so the error stays on screen", () => {
  const c = captureDeps();
  const mod = create(c.deps);
  mod.start();
  mod.handlers.offer();
  assert.equal(mod.handlers.begin({ type: "click", isTrusted: true, mode: "local-only" }, { sender: c.callWc }).ok, true);
  assert.equal(mod.handlers.abort({ reason: "capture-failed" }, { sender: c.callWc }).ok, true);
  assert.equal(mod.isRecording(), false);
  assert.equal(mod.handlers.callState().phase, "offer");
  mod.dispose();
});

test("redacted calls store no meeting title", () => {
  const c = captureDeps({ nyxCallDetect: true });
  c.deps.createMeetingProbe = () => ({ foreground: () => null, inspect: () => ({ alive: true, title: "Acme pricing | Microsoft Teams" }) });
  const mod = create(c.deps);
  mod.start();
  const readTitle = (mode, id) => {
    mod._meeting({ app: "teams", id, handle: { id } });
    const r = mod.handlers.begin({ type: "click", isTrusted: true, mode }, { sender: c.callWc });
    mod.handlers.started({ echoCancellation: true }, { sender: c.callWc });
    mod.handlers.stop(undefined, { sender: c.callWc });
    const { create: createStore } = require("../src/nyx-call-store");
    // deps.platform also picks the vault (DPAPI through koffi on "win32", as on this PC and on CI).
    const store = createStore({ dir: path.join(c.profile, "nyx-calls"), safeStorage: c.deps.electron.safeStorage, windows: true });
    return store.get(r.callId).title;
  };
  assert.equal(readTitle("local-only", "w1"), "Acme pricing");
  assert.equal(readTitle("redacted", "w2"), "");
  mod.dispose();
});
