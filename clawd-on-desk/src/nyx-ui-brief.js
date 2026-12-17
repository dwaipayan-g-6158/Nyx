"use strict";

// The brief domain (C2 plan, Tasks 2 and 4): notices a meeting window, offers once to take notes,
// and records two tracks from the call surface through the dedicated "nyx-call" session partition.
// It composes nyx-meeting-detect (detection), nyx-call-consent (offer policy, consent log),
// nyx-call-store (one encrypted file per call) and nyx-call-recorder (capture state, WAVs).
// Nothing records unless the owner clicks Start in the call surface. Logs carry ids and statuses
// only: no titles, audio, device labels or names.
const path = require("node:path");
const nodeFs = require("node:fs");
const { create: createDetector } = require("./nyx-meeting-detect");
const { POLICY_NOTICE, MODES, buildConsentLog, createOfferPolicy } = require("./nyx-call-consent");
const { create: createStore } = require("./nyx-call-store");
const { create: createRecorder } = require("./nyx-call-recorder");
const { create: createJobs } = require("./nyx-call-jobs");
const { addCommitmentTask } = require("./nyx-call-tasks");
const { sidecarUrl } = require("./nyx-sidecar-url");

const PARTITION = "nyx-call";
const SURFACE = "call";

function cleanTitle(title) {
  return String(title || "")
    .replace(/\s*\|\s*Microsoft Teams\s*$/i, "")
    .replace(/^\s*Zoho Meeting\s*-\s*/i, "")
    .trim()
    .slice(0, 200);
}

function create(deps) {
  const fs = deps.fs || nodeFs;
  const log = (...args) => { if (typeof deps.log === "function") deps.log("[brief]", ...args); };
  const policy = createOfferPolicy();
  let electron = null;
  let store = null;
  let recorder = null;
  let detector = null;
  let tickTimer = null;
  let offer = null; // { app, meetingId, handle }
  let policyAckedAt = null;
  let jobs = null;
  let tasks = null;

  const prefs = () => (typeof deps.getPrefs === "function" ? deps.getPrefs() || {} : {});
  const now = () => (typeof deps.now === "function" ? deps.now() : Date.now());
  const platform = () => deps.platform || process.platform;
  const setIntervalFn = (fn, ms) => (deps.setInterval || setInterval)(fn, ms);
  const clearIntervalFn = (id) => (deps.clearInterval || clearInterval)(id);

  function setMood(mood) {
    try { require("./nyx-mood").setMood(mood); } catch {}
  }

  function callsDir() {
    return path.join(deps.app.getPath("userData"), "nyx-calls");
  }

  function getElectron() {
    if (!electron) electron = deps.electron || require("electron");
    return electron;
  }

  function getStore() {
    if (!store) {
      store = createStore({ dir: callsDir(), safeStorage: getElectron().safeStorage, windows: platform() === "win32", fs, now });
    }
    return store;
  }

  function isCallSender(webContents) {
    if (!webContents || !deps.host || typeof deps.host.getSurfaceForSender !== "function") return false;
    try { return deps.host.getSurfaceForSender(webContents) === SURFACE; } catch { return false; }
  }

  function freeBytes(dir) {
    if (typeof deps.freeBytes === "function") return deps.freeBytes(dir);
    fs.mkdirSync(dir, { recursive: true });
    const s = fs.statfsSync(dir);
    return Number(s.bavail) * Number(s.bsize);
  }

  // nyxCallPolicyAck is a boolean, so an acknowledgement from an earlier session has no time: 0.
  function policyAckAt() {
    if (policyAckedAt !== null) return policyAckedAt;
    return prefs().nyxCallPolicyAck === true ? 0 : null;
  }

  function getRecorder() {
    if (!recorder) {
      recorder = createRecorder({
        store: getStore(),
        consent: { buildConsentLog },
        fs,
        now,
        root: callsDir(),
        getSources: () => getElectron().desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 0, height: 0 } }),
        isCallSender,
        frameToSender: (frame) => {
          try { return frame ? getElectron().webContents.fromFrame(frame) : null; } catch { return null; }
        },
        policyAckAt,
        hold: () => deps.host.hold(SURFACE, "recording"),
        onState: onRecorderState,
        onFinished: onCallFinished,
        freeBytes,
        log,
      });
    }
    return recorder;
  }

  // The tasks list is the tasks domain's own service over the same store, with the same push.
  function getTasks() {
    if (!tasks) {
      const { createTasksService } = require("./nyx-ui-tasks");
      tasks = createTasksService({
        store: { read: () => deps.store.read(), update: (mutator) => deps.store.update(mutator) },
        emit: (event, payload) => { if (typeof deps.broadcast === "function") deps.broadcast("tasks", event, payload); },
      });
    }
    return tasks;
  }

  function changed(id) {
    if (typeof deps.broadcast === "function") deps.broadcast("brief", "calls-changed", { id });
  }

  function openBrief(callId) {
    try {
      if (typeof deps.host.isOpen === "function" && deps.host.isOpen("brief")) {
        deps.host.open("brief");
        deps.host.send("brief", "app", "section", { section: callId });
      } else {
        deps.host.open("brief", { query: { call: callId } });
      }
    } catch { log("brief surface failed to open"); }
  }

  function onBriefDone(record) {
    changed(record.id);
    if (phase() !== "recording") setMood("success");
    try {
      // The loopback track records every system sound, so a second call stays silent.
      const note = new (getElectron().Notification)({ title: "Nyx", body: "Your call brief is ready", silent: phase() === "recording" });
      if (typeof note.on === "function") note.on("click", () => openBrief(record.id));
      note.show();
    } catch { log("brief notification failed"); }
  }

  function getJobs() {
    if (!jobs) {
      jobs = createJobs({
        fetch: (...args) => (deps.fetch || globalThis.fetch)(...args),
        baseUrl: () => (typeof deps.sidecarUrl === "function" ? deps.sidecarUrl() : sidecarUrl()),
        store: getStore(),
        scope: () => prefs().nyxCallBriefScope,
        onProgress: (p) => { if (typeof deps.broadcast === "function") deps.broadcast("brief", "progress", p); },
        onDone: onBriefDone,
        onFailed: (record) => changed(record.id),
        setTimeout: deps.setTimeout,
        clearTimeout: deps.clearTimeout,
        log,
      });
    }
    return jobs;
  }

  function onCallFinished(record) {
    log("call", record.id, "queued");
    try { deps.host.close(SURFACE); } catch {}
    changed(record.id);
    try {
      getJobs().submit(record.id).catch(() => log("call", record.id, "could not be submitted"));
    } catch { log("call", record.id, "could not be submitted"); }
  }

  function phase() {
    if (recorder && (recorder.state === "arming" || recorder.state === "recording")) return "recording";
    if (recorder && recorder.state === "saving") return "saving";
    return offer ? "offer" : "idle";
  }

  function callState() {
    const p = prefs();
    const s = {
      phase: phase(),
      app: offer ? offer.app : null,
      defaultMode: MODES.includes(p.nyxCallConsentDefault) ? p.nyxCallConsentDefault : "local-only",
      policyAck: p.nyxCallPolicyAck === true || policyAckedAt !== null,
      policyNotice: POLICY_NOTICE,
    };
    if (s.phase === "recording" && recorder) {
      s.armed = recorder.state === "arming";
      if (recorder.startedAt !== null) {
        s.startedAt = recorder.startedAt;
        s.elapsedMs = Math.max(0, now() - recorder.startedAt);
      }
      s.levels = recorder.levels();
    }
    return s;
  }

  function push() {
    if (typeof deps.broadcast === "function") deps.broadcast("brief", "call-state", callState());
  }

  function onRecorderState(state) {
    if (state === "recording") {
      setMood("listening");
      if (tickTimer === null) tickTimer = setIntervalFn(() => recorder && recorder.tick(), 1000);
    }
    if (state === "idle") {
      if (tickTimer !== null) clearIntervalFn(tickTimer);
      tickTimer = null;
      offer = null;
      setMood("idle");
    }
    push();
  }

  function openOffer(next) {
    offer = next;
    setMood("reminder");
    try { deps.host.open(SURFACE); } catch (err) { log("call surface failed to open", err && err.message); }
    push();
  }

  function onMeeting(m) {
    const recording = !!recorder && recorder.state !== "idle";
    const shown = {
      meetingId: m.id,
      recording,
      petHidden: typeof deps.isPetHidden === "function" ? !!deps.isPetHidden() : false,
      dnd: typeof deps.isDnd === "function" ? !!deps.isDnd() : false,
    };
    if (offer || !policy.shouldOffer(shown)) return;
    policy.offered(m.id);
    log("meeting detected", m.app);
    openOffer({ app: m.app, meetingId: m.id, handle: m.handle });
  }

  function onEnded(m) {
    // Auto-stop of a live recording is Task 9; here an unanswered offer simply goes away.
    if (offer && offer.meetingId === m.id && phase() === "offer") {
      offer = null;
      try { deps.host.close(SURFACE); } catch {}
      setMood("idle");
      push();
    }
  }

  function meetingTitle() {
    if (!offer || !offer.handle || !detector || !detector.probe) return "";
    try { return cleanTitle(detector.probe.inspect(offer.handle).title); } catch { return ""; }
  }

  function fromCall(ctx) {
    return isCallSender(ctx && ctx.sender);
  }

  const handlers = {
    callState: () => callState(),
    cancel: async (payload) => {
      await getJobs().cancel(payload && payload.id);
      changed(payload.id);
      return { ok: true };
    },
    retry: async (payload) => {
      await getJobs().retry(payload && payload.id);
      changed(payload.id);
      return { ok: true };
    },
    addTask: (payload) => {
      const { id, index } = payload || {};
      const { task, created } = addCommitmentTask({ calls: getStore(), tasks: getTasks(), callId: id, index });
      changed(id);
      return { taskId: task.id, created };
    },
    offer: () => {
      if (phase() === "recording" || phase() === "saving") return callState();
      openOffer({ app: "manual", meetingId: null, handle: null });
      return callState();
    },
    dismissOffer: () => {
      if (offer && offer.meetingId) {
        policy.dismissed(offer.meetingId);
        if (detector) detector.forget(offer.meetingId);
      }
      if (phase() === "offer") {
        offer = null;
        setMood("idle");
        try { deps.host.close(SURFACE); } catch {}
      }
      push();
      return callState();
    },
    ackPolicy: () => {
      const result = deps.settingsController.applyUpdate("nyxCallPolicyAck", true);
      if (!result || result.status === "ok") policyAckedAt = now();
      push();
      return result;
    },
    begin: (payload, ctx) => {
      if (phase() !== "offer") return { ok: false, error: "There is no call to record." };
      const p = payload || {};
      return getRecorder().begin({
        type: p.type, isTrusted: p.isTrusted, mode: p.mode, confirmedAt: p.confirmedAt,
        sender: ctx && ctx.sender, app: offer.app,
        // Titles carry client names; Redacted keeps commitments and metrics only.
        title: p.mode === "redacted" ? "" : meetingTitle(),
      });
    },
    started: (payload, ctx) => (fromCall(ctx) && recorder ? recorder.started(payload) : { ok: false }),
    pcm: (payload, ctx) => {
      if (fromCall(ctx) && recorder) recorder.pcm(payload);
    },
    trackEnded: (payload, ctx) => {
      if (fromCall(ctx) && recorder) recorder.trackEnded(payload && payload.track);
    },
    stop: (_payload, ctx) => {
      if (!fromCall(ctx) || !recorder) return { ok: false };
      const record = recorder.finish();
      return record ? { ok: true, callId: record.id } : { ok: false };
    },
    abort: (payload, ctx) => {
      if (!fromCall(ctx) || !recorder) return { ok: false };
      // A capture that failed to start goes back to the offer, so the surface can show why.
      const kept = offer;
      recorder.abort(payload && payload.reason);
      if (kept && phase() === "idle") {
        offer = kept;
        setMood("reminder");
        push();
      }
      return { ok: true };
    },
  };

  return {
    handlers,
    start() {
      const e = getElectron();
      const rec = getRecorder();
      const ses = e.session.fromPartition(PARTITION);
      ses.setDisplayMediaRequestHandler((request, callback) => { void rec.displayMediaHandler(request, callback); });
      ses.setPermissionRequestHandler((wc, permission, callback, details) => rec.permissionHandler(wc, permission, callback, details));
      if (platform() === "win32" && prefs().nyxCallDetect === true) {
        const makeProbe = deps.createMeetingProbe || (() => require("./win-fullscreen-detect").createForegroundWindowProbe());
        const probe = makeProbe();
        detector = createDetector({ probe, onMeeting, onEnded, now, setInterval: deps.setInterval, clearInterval: deps.clearInterval });
        detector.probe = probe;
        detector.start();
      }
    },
    dispose() {
      if (detector) detector.stop();
      detector = null;
      if (recorder && recorder.state !== "idle") recorder.finish("interrupted");
      if (tickTimer !== null) clearIntervalFn(tickTimer);
      tickTimer = null;
    },
    isRecording: () => !!recorder && (recorder.state === "arming" || recorder.state === "recording"),
    _meeting: onMeeting,
    _finished: onCallFinished,
  };
}

module.exports = { create };
