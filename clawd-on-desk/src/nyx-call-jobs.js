"use strict";

// Client of the gateway's /api/brief jobs (plan C2, Task 5). The gateway transcribes the two WAV
// tracks, builds the grounded brief at below-normal priority and yields to chat; this module only
// submits a call, polls it, stores the result and removes the audio. It starts no timer until a
// call is submitted: polling is a setTimeout chain, one per call, and it ends with the call.
// Logs carry call ids, statuses and HTTP codes only: never transcript text or gateway messages.

const crypto = require("node:crypto");

const POLL_MS = 2000;
const OFFLINE_FIRST_MS = 30000;
const OFFLINE_MAX_MS = 300000;
const REQUEST_TIMEOUT_MS = 15000;
const WAITING = ["queued", "processing"];

const joinPath = (dir, name) => {
  const base = String(dir).replace(/[\\/]+$/, "");
  return base + (base.includes("\\") ? "\\" : "/") + name;
};

function create(deps) {
  const log = (...args) => deps.log && deps.log(...args);
  const timeout = deps.setTimeout || setTimeout;
  const untimeout = deps.clearTimeout || clearTimeout;
  const pollMs = deps.pollMs || POLL_MS;
  const store = deps.store;
  // callId -> { jobId, timer, delay, resubmitted }; an entry is the call's live submission. Every
  // await re-checks that the entry is still the same object, so a cancelled call never saves.
  const runs = new Map();

  const live = (callId, run) => runs.get(callId) === run;
  const url = (path) => String(deps.baseUrl()).replace(/\/$/, "") + path;
  const request = (path, init = {}) => deps.fetch(url(path), { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  const scope = () => (deps.scope() === "full" ? "full" : "actions");
  // Claude writes the brief only for a call recorded as Announced, with Claude briefs switched on and the gateway
  // token at hand. Local only and Redacted calls never leave this PC (redaction happens here, after the brief).
  function claudeToken(callId) {
    if (!(deps.claudeBriefs && deps.claudeBriefs() === true)) return null;
    const rec = store.get(callId);
    if (!rec || rec.mode !== "announced") return null;
    const token = deps.token ? deps.token() : null;
    return typeof token === "string" && token ? token : null;
  }

  function end(callId, run) {
    if (run.timer != null) untimeout(run.timer);
    if (live(callId, run)) runs.delete(callId);
  }

  function schedule(callId, run, ms, step) {
    if (run.timer != null) untimeout(run.timer);
    run.timer = timeout(() => step(callId, run), ms);
    // A retry or poll timer must never be what keeps the process alive.
    if (run.timer && typeof run.timer.unref === "function") run.timer.unref();
  }

  // Best effort: the gateway keeps a finished job (with its transcript) in memory until it is forgotten.
  async function forgetJob(jobId) {
    try {
      await request("/api/brief/" + encodeURIComponent(jobId), { method: "DELETE" });
    } catch {
      log("Nyx call jobs: could not tell the engine to forget a job");
    }
  }

  function mark(callId, mutator) {
    try {
      return store.update(callId, mutator);
    } catch {
      log("Nyx call jobs: could not update a call", callId);
      return null;
    }
  }

  // keepJob: the engine still holds a finished result for this call (saving it failed), so a retry polls it.
  function fail(callId, run, message, keepJob = false) {
    end(callId, run);
    log("Nyx call jobs: call failed", callId);
    const record = mark(callId, (r) => ({ ...r, status: "failed", error: message, jobId: keepJob ? r.jobId : undefined })) || store.get(callId);
    if (record && deps.onFailed) deps.onFailed(record);
  }

  // The engine cannot be reached (not started yet, restarting): keep the call where it is and try again.
  function offline(callId, run, step) {
    run.delay = run.delay ? Math.min(run.delay * 2, OFFLINE_MAX_MS) : OFFLINE_FIRST_MS;
    log("Nyx call jobs: engine not reachable", callId, "retry in", run.delay);
    if (deps.onProgress) deps.onProgress({ callId, status: "waiting_for_engine", progress: 0 });
    schedule(callId, run, run.delay, step);
  }

  async function finish(callId, run, result) {
    const rec = store.get(callId);
    let record;
    try {
      const opts = { mode: rec.mode };
      if (rec.mode === "redacted") opts.key = crypto.randomBytes(32);
      record = store.saveBrief(callId, result, opts);
    } catch {
      // The gateway already deleted the WAVs, so its in-memory result is the only other copy: leave it.
      return fail(callId, run, "Nyx could not save this brief.", true);
    }
    end(callId, run);
    await forgetJob(run.jobId);
    try {
      store.removeAudio(callId);
    } catch {
      log("Nyx call jobs: could not remove the audio of", callId);
    }
    log("Nyx call jobs: brief stored", callId);
    if (deps.onDone) deps.onDone(record);
  }

  async function poll(callId, run) {
    try {
      if (!live(callId, run)) return;
      let res;
      try {
        res = await request("/api/brief/" + encodeURIComponent(run.jobId));
      } catch {
        if (live(callId, run)) offline(callId, run, poll);
        return;
      }
      if (!live(callId, run)) return;
      if (res.status === 404) {
        // The gateway restarted and no longer knows the job: send it again, once.
        if (run.resubmitted) return fail(callId, run, "The engine restarted and lost this job twice. Try again later.");
        run.resubmitted = true;
        run.jobId = null;
        return await submitJob(callId, run);
      }
      if (!res.ok) return fail(callId, run, "The engine answered with an error (" + res.status + ").");
      const body = await res.json();
      if (!live(callId, run)) return;
      run.delay = 0;
      const status = body && body.status;
      if (status === "done") return await finish(callId, run, body.result);
      if (status === "error") {
        const jobId = run.jobId;
        fail(callId, run, (body.error && String(body.error)) || "The engine could not build the brief.");
        return await forgetJob(jobId);
      }
      if (status === "cancelled") return fail(callId, run, "The engine cancelled this job.");
      if (deps.onProgress) deps.onProgress({ callId, status, progress: body.progress });
      schedule(callId, run, pollMs, poll);
    } catch {
      if (live(callId, run)) fail(callId, run, "Nyx could not read the engine's answer.");
    }
  }

  async function submitJob(callId, run) {
    try {
      const dir = store.audioDir(callId);
      const chosen = scope();
      const token = claudeToken(callId);
      const payload = { you: joinPath(dir, "you.wav"), them: joinPath(dir, "them.wav"), scope: chosen };
      if (token) payload.claude = true;
      let res;
      try {
        res = await request("/api/brief", {
          method: "POST",
          headers: token ? { "content-type": "application/json", "x-nyx-token": token } : { "content-type": "application/json" },
          body: JSON.stringify(payload),
        });
      } catch {
        if (live(callId, run)) offline(callId, run, submitJob);
        return;
      }
      let body = null;
      try {
        body = await res.json();
      } catch {
        body = null;
      }
      if (!live(callId, run)) {
        // Cancelled while the request was in flight: the engine accepted a job nobody wants any more.
        if (res.ok && body && typeof body.job_id === "string") await forgetJob(body.job_id);
        return;
      }
      if (!res.ok) {
        const gone = res.status === 404 && run.resubmitted;
        return fail(callId, run, gone ? "The engine restarted and the audio is gone." : (body && body.error) || "The engine refused this call (" + res.status + ").");
      }
      if (!body || typeof body.job_id !== "string") return fail(callId, run, "Nyx could not read the engine's answer.");
      run.jobId = body.job_id;
      run.delay = 0;
      mark(callId, (r) => ({ ...r, status: "processing", jobId: run.jobId, scope: chosen, error: undefined }));
      log("Nyx call jobs: submitted", callId);
      schedule(callId, run, pollMs, poll);
    } catch {
      if (live(callId, run)) fail(callId, run, "Nyx could not send this call to the engine.");
    }
  }

  async function submit(callId) {
    const rec = store.get(callId);
    if (!rec) throw new Error("Call not found");
    if (!WAITING.includes(rec.status)) throw new Error("This call is not waiting for a brief.");
    if (runs.has(callId)) return;
    const run = { jobId: null, timer: null, delay: 0, resubmitted: false };
    runs.set(callId, run);
    await submitJob(callId, run);
  }

  async function retry(callId) {
    const rec = store.get(callId);
    if (!rec || rec.status !== "failed") throw new Error("Only a failed call can be tried again.");
    // A job the engine kept (the brief was made but not saved) is polled first; otherwise start over.
    const kept = rec.jobId;
    store.update(callId, (r) => ({ ...r, status: kept ? "processing" : "queued", error: undefined }));
    if (kept) adopt(callId, kept, 0);
    else await submit(callId);
  }

  // Follow an engine job that already exists (after a restart, or a retry); a 404 resubmits it.
  function adopt(callId, jobId, ms) {
    const run = { jobId, timer: null, delay: 0, resubmitted: false };
    runs.set(callId, run);
    schedule(callId, run, ms, poll);
  }

  async function cancel(callId) {
    const rec = store.get(callId);
    if (!rec || !(WAITING.includes(rec.status) || rec.status === "failed")) return;
    const run = runs.get(callId);
    const jobId = (run && run.jobId) || rec.jobId;
    if (run) end(callId, run);
    if (jobId) {
      try {
        await request("/api/brief/" + encodeURIComponent(jobId), { method: "DELETE" });
      } catch {
        log("Nyx call jobs: could not cancel the engine job of", callId);
      }
    }
    // The consent record stays; the audio does not.
    store.update(callId, (r) => ({ ...r, status: "discarded", jobId: undefined }));
    store.removeAudio(callId);
  }

  // After a restart: poll what was running (a 404 resubmits it) and submit what was waiting.
  async function resume() {
    for (const rec of store.inState("queued", "processing")) {
      if (runs.has(rec.id)) continue;
      if (rec.status === "processing" && rec.jobId) {
        adopt(rec.id, rec.jobId, pollMs);
      } else {
        await submit(rec.id);
      }
    }
  }

  return { submit, retry, cancel, resume, active: () => (runs.size ? runs.keys().next().value : null) };
}

module.exports = { create };
