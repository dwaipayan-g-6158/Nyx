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
const { addCommitmentTask, liveTaskIds } = require("./nyx-call-tasks");
const { repairWavHeader } = require("./nyx-call-wav");
const { sidecarUrl } = require("./nyx-sidecar-url");

const PARTITION = "nyx-call";
const SURFACE = "call";
const TRACK_FILES = ["you.wav", "them.wav"];
const WAITING = ["queued", "processing"];
const COPY_MAX = 200000;

// Every message the owner can see from this domain (English; zh/ko/ja fall back to it).
const MSG = Object.freeze({
  stopFirst: "Stop the recording first",
  waitOrCancel: "Wait for the brief or cancel it",
  noEncryption: "Call briefs need Windows encryption, which is unavailable.",
  deviceLost: "Recording stopped: the microphone or system audio went away. Nyx kept what it had.",
  diskFull: "Recording stopped: the disk is full. Nyx kept what it had.",
  noAudio: "Nyx was closed before any audio of this call was saved.",
  ready: "Your call brief is ready",
});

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
  let quiet = false;
  let disposing = false;
  let unsubscribes = [];
  // callId -> the last progress push, so a viewer opened mid-job shows where it is.
  const lastProgress = new Map();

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
    if (!store && deps._test && deps._test.store) store = deps._test.store;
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

  // The loopback track records every system sound, so anything shown during a call stays silent.
  // A shown notification is kept until it is clicked or closed: a collected one fires no click.
  const shownNotes = new Set();
  function notify(body, onClick) {
    try {
      const note = new (getElectron().Notification)({ title: "Nyx", body, silent: phase() === "recording" });
      if (typeof note.on === "function") {
        shownNotes.add(note);
        note.on("click", () => { shownNotes.delete(note); if (onClick) onClick(); });
        note.on("close", () => shownNotes.delete(note));
      }
      note.show();
    } catch { log("brief notification failed"); }
  }

  function onBriefDone(record) {
    lastProgress.delete(record.id);
    changed(record.id);
    if (phase() !== "recording") setMood("success");
    notify(MSG.ready, () => openBrief(record.id));
  }

  function encryptionAvailable() {
    try {
      const ss = getElectron().safeStorage;
      return !(ss && typeof ss.isEncryptionAvailable === "function" && ss.isEncryptionAvailable() !== true);
    } catch { return false; }
  }

  function getJobs() {
    if (!jobs && deps._test && deps._test.jobs) jobs = deps._test.jobs;
    if (!jobs) {
      jobs = createJobs({
        fetch: (...args) => (deps.fetch || globalThis.fetch)(...args),
        baseUrl: () => (typeof deps.sidecarUrl === "function" ? deps.sidecarUrl() : sidecarUrl()),
        store: getStore(),
        scope: () => prefs().nyxCallBriefScope,
        claudeBriefs: () => prefs().nyxCallBriefsClaude === true && prefs().nyxCloudEnabled === true,
        token: () => {
          const chat = deps.minicpmChat;
          return chat && typeof chat.getGatewayToken === "function" ? chat.getGatewayToken() : null;
        },
        onProgress: (p) => {
          if (p && typeof p.callId === "string") lastProgress.set(p.callId, { status: p.status, progress: p.progress });
          if (typeof deps.broadcast === "function") deps.broadcast("brief", "progress", p);
        },
        onDone: onBriefDone,
        onFailed: (record) => { lastProgress.delete(record.id); changed(record.id); },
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
    // On quit the call stays queued with its audio; the next start() submits it.
    if (disposing) return;
    if (record.partial === "device-lost" || record.partial === "stalled") notify(MSG.deviceLost);
    else if (record.partial === "disk-full") notify(MSG.diskFull);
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

  // While a call is recorded the chat stays quiet (plan C2 request 9): one push per change.
  function setQuiet(on) {
    if (on === quiet) return;
    quiet = on;
    if (typeof deps.broadcast === "function") deps.broadcast("chat", "quiet", { on });
  }

  // The tray carries "Show call recording" while a call is recorded, so a pill hidden to the tray can come back.
  function refreshTray() {
    try {
      const menu = typeof deps.getMenu === "function" ? deps.getMenu() : null;
      if (menu && typeof menu.buildTrayMenu === "function") menu.buildTrayMenu();
    } catch { log("tray menu refresh failed"); }
  }

  function onRecorderState(state) {
    const wasQuiet = quiet;
    setQuiet(state === "arming" || state === "recording");
    if (quiet !== wasQuiet) refreshTray();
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
    // The pref is read live, so turning detection off silences a detector that is still winding down.
    if (prefs().nyxCallDetect !== true || !encryptionAvailable()) return;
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
    // The meeting window closed: a recording of it finishes (auto-stop is allowed, auto-start never);
    // an unanswered offer simply goes away.
    if (offer && offer.meetingId === m.id && recorder && recorder.state === "recording") {
      recorder.finish("window-closed");
      return;
    }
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

  // The host tells every module when a surface window closes or its page crashes. The call
  // surface is the indicator, so a recording never outlives it (plan C2, Task 9).
  function onSurfaceClosed(id) {
    if (id !== SURFACE) return;
    if (recorder && recorder.state === "arming") recorder.abort("window-closed");
    else if (recorder && recorder.state === "recording") recorder.finish("stalled");
    else if (phase() === "offer") {
      offer = null;
      setMood("idle");
      push();
    }
  }

  function startDetector() {
    if (detector || platform() !== "win32") return;
    const makeProbe = deps.createMeetingProbe || (() => require("./win-fullscreen-detect").createForegroundWindowProbe());
    let probe;
    try { probe = makeProbe(); } catch (err) { log("meeting detection is unavailable", err && err.message); return; }
    detector = createDetector({ probe, onMeeting, onEnded, now, setInterval: deps.setInterval, clearInterval: deps.clearInterval });
    detector.probe = probe;
    detector.start();
  }

  function stopDetector() {
    if (detector) detector.stop();
    detector = null;
  }

  function subscribe(key, fn) {
    const c = deps.settingsController;
    if (!c || typeof c.subscribeKey !== "function") return;
    const off = c.subscribeKey(key, fn);
    if (typeof off === "function") unsubscribes.push(off);
  }

  // After a crash the newest WAV's mtime is the best stop time there is.
  function recoverRecording(s, rec) {
    const dir = s.audioDir(rec.id);
    let stoppedAt = 0;
    for (const name of TRACK_FILES) {
      const file = path.join(dir, name);
      if (!fs.existsSync(file)) continue;
      repairWavHeader(fs, file);
      stoppedAt = Math.max(stoppedAt, fs.statSync(file).mtimeMs);
    }
    if (!stoppedAt) {
      s.update(rec.id, (r) => ({ ...r, status: "failed", error: MSG.noAudio, partial: "interrupted" }));
      return false;
    }
    const started = Date.parse((rec.consent && rec.consent.startedAt) || "") || rec.startedAt || stoppedAt;
    s.update(rec.id, (r) => ({
      ...r,
      status: "queued",
      partial: "interrupted",
      stoppedAt,
      durationMs: Math.max(0, stoppedAt - started),
      consent: { ...(r.consent || {}), stoppedAt: new Date(stoppedAt).toISOString(), durationMs: Math.max(0, stoppedAt - started), partial: "interrupted" },
    }));
    return true;
  }

  // Once at start: drop expired calls, finish calls a crash left in "recording", delete audio
  // folders that belong to no call, then submit or poll whatever still waits for a brief.
  async function recover() {
    const s = getStore();
    const days = Number.isInteger(prefs().nyxCallRetentionDays) ? prefs().nyxCallRetentionDays : 30;
    try { s.purge(days); } catch { log("could not purge old calls"); }
    const queued = [];
    for (const rec of s.inState("recording")) {
      try { if (recoverRecording(s, rec)) queued.push(rec.id); } catch { log("could not recover call", rec.id); }
    }
    let removed = 0;
    const root = path.join(callsDir(), "audio");
    if (fs.existsSync(root)) {
      const keep = new Set(s.inState("recording", "queued", "processing", "failed").map((r) => r.id));
      for (const name of fs.readdirSync(root)) {
        if (keep.has(name)) continue;
        fs.rmSync(path.join(root, name), { recursive: true, force: true });
        removed += 1;
      }
    }
    log("recovered", queued.length, "call(s), removed", removed, "orphan folder(s)");
    for (const id of queued) {
      try { await getJobs().submit(id); } catch { log("call", id, "could not be submitted"); }
    }
    await getJobs().resume();
    if (queued.length) changed(null);
  }

  function summaryFields(r) {
    const out = { id: r.id, status: r.status, app: r.app, title: r.title || "", mode: r.mode, startedAt: r.startedAt, durationMs: r.durationMs || 0 };
    if (r.partial) out.partial = r.partial;
    if (r.brief && Array.isArray(r.brief.items)) out.commitments = r.brief.items.filter((i) => i && i.kind === "commitment").length;
    return out;
  }

  // brief.get: the call without its consent log, job id or markdown.
  function detail(r) {
    const out = summaryFields(r);
    if (r.scope) out.scope = r.scope;
    if (r.error) out.error = r.error;
    if (r.brief) {
      const { markdown: _markdown, ...brief } = r.brief;
      out.brief = brief;
    }
    let ids = {};
    try { ids = liveTaskIds(r, getTasks()); } catch { ids = {}; }
    out.taskIds = ids;
    if (WAITING.includes(r.status) && lastProgress.has(r.id)) out.progress = { ...lastProgress.get(r.id) };
    return out;
  }

  function openBriefs() {
    deps.host.open("brief");
  }

  const handlers = {
    callState: () => callState(),
    list: () => getStore().list(),
    get: (payload) => {
      const r = getStore().get(payload && payload.id);
      return r ? detail(r) : null;
    },
    remove: (payload) => {
      const id = payload && payload.id;
      const r = getStore().get(id);
      if (recorder && recorder.callId === id) throw new Error(MSG.stopFirst);
      if (r && WAITING.includes(r.status)) throw new Error(MSG.waitOrCancel);
      getStore().remove(id);
      lastProgress.delete(id);
      changed(id);
      return { ok: true };
    },
    removeAll: () => {
      if (phase() === "recording" || phase() === "saving") throw new Error(MSG.stopFirst);
      const busy = (jobs && jobs.active()) || getStore().list().some((s) => WAITING.includes(s.status));
      if (busy) throw new Error(MSG.waitOrCancel);
      getStore().removeAll();
      lastProgress.clear();
      changed(null);
      return { ok: true };
    },
    // The renderer has no clipboard permission; the host writes plain text for it.
    copy: (payload) => {
      const text = payload && payload.text;
      if (typeof text !== "string") throw new Error("copy needs { text }");
      getElectron().clipboard.writeText(text.slice(0, COPY_MAX));
      return { ok: true };
    },
    openBriefs: () => { openBriefs(); },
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
      if (!encryptionAvailable()) throw new Error(MSG.noEncryption);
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
    // Returns the recovery promise (tests await it); it never rejects, since the registry does not await it.
    start() {
      const e = getElectron();
      const rec = getRecorder();
      const ses = e.session.fromPartition(PARTITION);
      ses.setDisplayMediaRequestHandler((request, callback) => { void rec.displayMediaHandler(request, callback); });
      ses.setPermissionRequestHandler((wc, permission, callback, details) => rec.permissionHandler(wc, permission, callback, details));
      if (deps.host && typeof deps.host.onSurfaceClosed === "function") {
        const off = deps.host.onSurfaceClosed(onSurfaceClosed);
        if (typeof off === "function") unsubscribes.push(off);
      }
      if (prefs().nyxCallDetect === true) startDetector();
      subscribe("nyxCallDetect", (on) => (on === true ? startDetector() : stopDetector()));
      return recover().catch(() => log("call recovery failed"));
    },
    dispose() {
      disposing = true;
      for (const off of unsubscribes.splice(0)) { try { off(); } catch {} }
      stopDetector();
      if (recorder && recorder.state === "arming") recorder.abort("quit");
      else if (recorder && recorder.state !== "idle") recorder.finish("interrupted");
      if (tickTimer !== null) clearIntervalFn(tickTimer);
      tickTimer = null;
    },
    isRecording: () => !!recorder && (recorder.state === "arming" || recorder.state === "recording"),
    // The tray's "Show call recording": shows the pill again after it was hidden to the tray.
    showRecording() {
      try { deps.host.open(SURFACE); } catch (err) { log("call surface failed to open", err && err.message); }
    },
    // Plan C2 request 9: reminders and voice replies stay silent while a call is recorded.
    isQuiet: () => quiet,
    // Nyx pet life: a Teams or Zoho Meeting window is up (detection only, nothing recorded).
    isInMeeting: () => !!(detector && detector.inMeeting()),
    // Stricter, for Nyx pet care: its title still says so.
    isMeetingNamed: () => !!(detector && detector.named()),
    // The id of that window, to tell one meeting from the next; null without one. Never logged.
    meetingWindow: () => { const current = detector && detector.current(); return current ? current.id : null; },
    openBriefs,
    _meeting: onMeeting,
    _ended: onEnded,
    _finished: onCallFinished,
  };
}

module.exports = { create };
