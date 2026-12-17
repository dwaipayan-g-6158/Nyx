"use strict";

// Capture state for call briefs, ported from spikes/call-brief/capture/recorder-state.js and the
// main-side parts of its main.js. One recorder serves many calls; each begin() is a fresh call.
// Only a trusted click in the call surface starts one, and the display-media handler also needs
// request.userGesture from that surface. Measured in the spike (NOTES): getDisplayMedia asks for
// "media" with empty mediaTypes; callback(null) denies; loopback AGC is on by default.
// Logs carry the call id, track names, sample counts and the finish reason only.
const path = require("node:path");
const { MODES } = require("./nyx-call-consent");
const { createWavFileWriter, floatToPcm16 } = require("./nyx-call-wav");

const TRACKS = ["you", "them"];
// No PCM from either track for this long (a crashed or closed page, a stalled worklet) ends the call.
const STALL_MS = 5000;
// Both tracks under -55 dBFS this long ends the call normally; silence never starts one.
const SILENCE_MS = 10 * 60 * 1000;
const SILENCE_RMS = Math.pow(10, -55 / 20);

function rms(data) {
  if (!data || data.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < data.length; i += 1) sum += data[i] * data[i];
  return Math.sqrt(sum / data.length);
}

function create(deps) {
  const minFreeBytes = deps.minFreeBytes != null ? deps.minFreeBytes : 500 * 1024 * 1024;
  const frameToSender = deps.frameToSender || ((frame) => frame);
  const log = deps.log || (() => {});
  const stallMs = deps.stallMs || STALL_MS;
  const silenceStopMs = deps.silenceStopMs || SILENCE_MS;
  let state = "idle"; // idle | arming | recording | saving
  let cap = null;

  function setState(next) {
    state = next;
    try { deps.onState(next); } catch (err) { log("call state listener failed", err && err.message); }
  }

  function release() {
    if (cap && cap.release) {
      try { cap.release(); } catch {}
      cap.release = null;
    }
  }

  function closeWriters() {
    return TRACKS.map((track) => {
      let samples = 0;
      try {
        samples = cap.writers[track].close().samples;
      } catch {
        log("call", cap.id, "could not close", track + ".wav");
      }
      return { file: track + ".wav", samples };
    });
  }

  function refuse(error) {
    return { ok: false, error };
  }

  function begin(evt) {
    const e = evt || {};
    if (state !== "idle") return refuse("A call is already being recorded.");
    if (e.type !== "click" || e.isTrusted !== true) return refuse("Recording starts only from a click on Start.");
    if (!deps.isCallSender(e.sender)) return refuse("Recording starts only from the call window.");
    if (!MODES.includes(e.mode)) return refuse("Pick how this call is recorded first.");
    if (e.mode === "announced" && !Number.isFinite(e.confirmedAt)) return refuse("Confirm that everyone was told first.");
    const policyAckAt = deps.policyAckAt();
    if (policyAckAt === null || policyAckAt === undefined) return refuse("Read the recording notice first.");
    let free = Infinity;
    try { free = deps.freeBytes(deps.root); } catch {}
    if (free < minFreeBytes) return refuse("Not enough free disk space to record this call.");

    const clickAt = deps.now();
    const consent = deps.consent.buildConsentLog({ clickAt, startedAt: clickAt, mode: e.mode, confirmedAt: e.confirmedAt, policyAckAt, indicator: true });
    const record = deps.store.begin({ app: e.app || "manual", title: e.title || "", consent, mode: e.mode });
    const dir = deps.store.audioDir(record.id);
    deps.fs.mkdirSync(dir, { recursive: true });
    cap = {
      id: record.id,
      clickAt,
      startedAt: null,
      mode: e.mode,
      confirmedAt: e.confirmedAt,
      policyAckAt,
      echoCancellation: false,
      writers: Object.fromEntries(TRACKS.map((t) => [t, createWavFileWriter(deps.fs, path.join(dir, t + ".wav"))])),
      levels: { you: 0, them: 0 },
      lastPcmAt: null,
      lastLoudAt: null,
      release: deps.hold(),
    };
    setState("arming");
    log("call", record.id, "arming");
    return { ok: true, callId: record.id };
  }

  function started(payload) {
    if (state !== "arming" || !cap) return { ok: false };
    cap.startedAt = deps.now();
    cap.echoCancellation = Boolean(payload && payload.echoCancellation);
    const consent = deps.consent.buildConsentLog({
      clickAt: cap.clickAt, startedAt: cap.startedAt, mode: cap.mode, confirmedAt: cap.confirmedAt,
      policyAckAt: cap.policyAckAt, indicator: true, echoCancellation: cap.echoCancellation,
    });
    deps.store.update(cap.id, (r) => ({ ...r, consent }));
    setState("recording");
    log("call", cap.id, "recording");
    return { ok: true };
  }

  function pcm(batch) {
    if (state !== "recording" || !cap || !batch || !TRACKS.includes(batch.track)) return;
    const data = batch.data instanceof Float32Array ? batch.data : Float32Array.from(batch.data || []);
    if (data.length === 0) return;
    try {
      cap.writers[batch.track].append(floatToPcm16(data));
    } catch (err) {
      // A full disk keeps what was written: close() patches the header to the samples on disk.
      finish(err && err.code === "ENOSPC" ? "disk-full" : "stalled");
      return;
    }
    const level = rms(data);
    cap.levels[batch.track] = level;
    cap.lastPcmAt = deps.now();
    if (level >= SILENCE_RMS) cap.lastLoudAt = cap.lastPcmAt;
  }

  function finish(reason) {
    if (!cap) return null;
    if (state === "arming") {
      abort(reason || "not-started");
      return null;
    }
    if (state !== "recording") return null;
    setState("saving");
    const stoppedAt = deps.now();
    const tracks = closeWriters();
    const partial = reason || undefined;
    const consent = deps.consent.buildConsentLog({
      callId: cap.id, clickAt: cap.clickAt, startedAt: cap.startedAt, stoppedAt, mode: cap.mode,
      confirmedAt: cap.confirmedAt, policyAckAt: cap.policyAckAt, indicator: true,
      echoCancellation: cap.echoCancellation, tracks, partial,
    });
    let record;
    try {
      record = deps.store.update(cap.id, (r) => {
        const next = { ...r, status: "queued", stoppedAt, durationMs: stoppedAt - cap.startedAt, consent };
        if (partial) next.partial = partial;
        return next;
      });
    } catch {
      // The row stays "recording" with its WAVs; the next start() recovers it as interrupted.
      log("call", cap.id, "could not be saved at stop");
      release();
      cap = null;
      setState("idle");
      return null;
    }
    log("call", cap.id, "finished", reason || "stopped", tracks.map((t) => t.file + ":" + t.samples).join(" "));
    release();
    cap = null;
    setState("idle");
    try { deps.onFinished(record); } catch (err) { log("call finished listener failed", err && err.message); }
    return record;
  }

  function abort(reason) {
    if (!cap) return;
    const id = cap.id;
    try { closeWriters(); } catch {}
    try { deps.store.update(id, (r) => ({ ...r, status: "discarded" })); } catch {}
    try { deps.fs.rmSync(deps.store.audioDir(id), { recursive: true, force: true }); } catch {}
    log("call", id, "aborted", reason || "");
    release();
    cap = null;
    setState("idle");
  }

  function isLive() {
    return state === "arming" || state === "recording";
  }

  return {
    get state() { return state; },
    get callId() { return cap ? cap.id : null; },
    get startedAt() { return cap ? cap.startedAt : null; },
    begin,
    started,
    pcm,
    trackEnded(track) {
      if (state === "recording" && TRACKS.includes(track)) finish("device-lost");
    },
    finish,
    abort,
    // Called every second while recording: a stall ends the call as partial, long silence ends it normally.
    tick() {
      if (state !== "recording" || !cap || cap.startedAt === null) return;
      const at = deps.now();
      if (at - (cap.lastPcmAt === null ? cap.startedAt : cap.lastPcmAt) > stallMs) {
        finish("stalled");
        return;
      }
      if (at - (cap.lastLoudAt === null ? cap.startedAt : cap.lastLoudAt) >= silenceStopMs) finish();
    },
    async displayMediaHandler(request, callback) {
      if (!request || request.userGesture !== true || state !== "arming" || !deps.isCallSender(frameToSender(request.frame))) {
        callback(null);
        return;
      }
      let sources = null;
      try { sources = await deps.getSources(); } catch { sources = null; }
      if (!sources || sources.length === 0 || state !== "arming") {
        callback(null);
        return;
      }
      callback({ video: sources[0], audio: "loopback" });
    },
    permissionHandler(webContents, permission, callback, details) {
      const mediaTypes = (details && details.mediaTypes) || [];
      const ok = isLive() && deps.isCallSender(webContents) &&
        ((permission === "media" && !mediaTypes.includes("video")) || permission === "display-capture");
      callback(ok);
    },
    indicatorVisible: isLive,
    levels: () => (cap ? { ...cap.levels } : { you: 0, them: 0 }),
  };
}

module.exports = { create };
