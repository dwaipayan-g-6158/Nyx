"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../src/nyx-call-jobs");

function gateway(script) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push([init.method || "GET", url.replace("http://gw", ""), init.body ? JSON.parse(init.body) : undefined, init.headers || {}]);
    const r = await script(calls.at(-1));
    return { ok: r.status < 400, status: r.status, json: async () => r.body };
  };
  return { fetch, calls };
}
function rig(script, over = {}) {
  const gw = gateway(script);
  const rec = { id: "c-1", status: "queued", mode: "local-only", taskIds: {}, consent: { app: "nyx" } };
  const events = [];
  const store = {
    get: () => rec, update: (_, f) => Object.assign(rec, f({ ...rec })),
    audioDir: () => "C:/p/nyx-calls/audio/c-1",
    saveBrief: (_, result, opts) => Object.assign(rec, { status: "done", brief: result, savedWith: opts }),
    removeAudio: () => events.push("audio-removed"),
    inState: (...s) => (s.includes(rec.status) ? [rec] : []),
  };
  const timers = [];
  const delays = [];
  const jobs = create({
    fetch: gw.fetch, baseUrl: () => "http://gw", store, scope: () => "actions", log: () => {},
    onProgress: (p) => events.push(p.status), onDone: () => events.push("done"), onFailed: () => events.push("failed"),
    setTimeout: (f, ms) => { timers.push(f); delays.push(ms); return timers.length; }, clearTimeout: () => {},
    ...over,
  });
  const pump = async () => { while (timers.length) await timers.shift()(); };
  return { jobs, gw, rec, store, events, pump, timers, delays };
}
const RESULT = { items: [], metrics: {}, summary: [], email: "", transcript: [], dropped: 0, markdown: "#" };
const post = ([m]) => m === "POST";

test("submit polls to done, stores the brief, forgets the job and deletes the audio", async () => {
  const states = ["transcribing", "waiting_for_chat", "done"];
  const r = rig(([m, u]) => m === "POST" ? { status: 202, body: { job_id: "j1" } }
    : m === "DELETE" ? { status: 200, body: { cancelled: false, forgotten: true } }
    : { status: 200, body: states[0] === "done" ? { status: states.shift(), progress: 1, result: RESULT } : { status: states.shift(), progress: 0.5 } });
  await r.jobs.submit("c-1"); await r.pump();
  assert.deepEqual(r.gw.calls[0].slice(0, 3), ["POST", "/api/brief", { you: "C:/p/nyx-calls/audio/c-1/you.wav", them: "C:/p/nyx-calls/audio/c-1/them.wav", scope: "actions" }]);
  assert.deepEqual(r.events, ["transcribing", "waiting_for_chat", "audio-removed", "done"]);
  assert.equal(r.rec.status, "done");
  assert.ok(r.gw.calls.some(([m, u]) => m === "DELETE" && u === "/api/brief/j1"));
  assert.equal(r.jobs.active(), null);
  assert.equal(r.rec.savedWith.key, undefined, "only redacted calls get a key");
  assert.equal(r.rec.scope, "actions", "the scope used is kept on the record");
});

test("a gateway error keeps the audio for retry", async () => {
  const r = rig(([m]) => m === "POST" ? { status: 202, body: { job_id: "j1" } } : { status: 200, body: { status: "error", progress: 0.3, error: "whisper-server did not start" } });
  await r.jobs.submit("c-1"); await r.pump();
  assert.equal(r.rec.status, "failed");
  assert.equal(r.rec.error, "whisper-server did not start");
  assert.equal(r.rec.jobId, undefined, "the engine job is forgotten, so there is nothing to poll on retry");
  assert.equal(r.events.includes("audio-removed"), false);
  assert.deepEqual(r.events, ["failed"]);
  assert.equal(r.jobs.active(), null);
});

test("cancel discards the call and its audio but keeps the consent record", async () => {
  const r = rig(([m]) => m === "POST" ? { status: 202, body: { job_id: "j1" } } : m === "DELETE" ? { status: 200, body: { cancelled: true, forgotten: false } } : { status: 200, body: { status: "transcribing", progress: 0.1 } });
  await r.jobs.submit("c-1");
  await r.jobs.cancel("c-1");
  assert.equal(r.rec.status, "discarded");
  assert.deepEqual(r.rec.consent, { app: "nyx" });
  assert.ok(r.events.includes("audio-removed"));
  assert.ok(r.gw.calls.some(([m, u]) => m === "DELETE" && u === "/api/brief/j1"));
  await r.pump();
  assert.equal(r.gw.calls.filter(([m]) => m === "GET").length, 0, "no poll after cancel");
  assert.equal(r.jobs.active(), null);
});

test("a poll that is in flight when the call is cancelled does not save a brief", async () => {
  let release;
  const gate = new Promise((res) => { release = res; });
  const r = rig(async ([m]) => {
    if (m === "POST") return { status: 202, body: { job_id: "j1" } };
    if (m === "DELETE") return { status: 200, body: { cancelled: true, forgotten: false } };
    await gate;
    return { status: 200, body: { status: "done", progress: 1, result: RESULT } };
  });
  await r.jobs.submit("c-1");
  const polling = r.timers.shift()();
  await r.jobs.cancel("c-1");
  release();
  await polling;
  assert.equal(r.rec.status, "discarded");
  assert.equal(r.rec.brief, undefined);
  assert.equal(r.events.includes("done"), false);
});

test("a brief that cannot be saved fails the call and leaves the gateway job alone", async () => {
  const r = rig(([m]) => m === "POST" ? { status: 202, body: { job_id: "j1" } } : { status: 200, body: { status: "done", progress: 1, result: RESULT } });
  r.store.saveBrief = () => { throw new Error("vault is full"); };
  await r.jobs.submit("c-1"); await r.pump();
  assert.equal(r.rec.status, "failed");
  assert.equal(r.gw.calls.some(([m]) => m === "DELETE"), false, "the gateway copy is the only one left");
  assert.equal(r.events.includes("audio-removed"), false);
  assert.deepEqual(r.events, ["failed"]);
});

test("retry after a failed save polls the engine job that was kept instead of sending the call again", async () => {
  const r = rig(([m]) => m === "POST" ? { status: 202, body: { job_id: "j1" } } : m === "DELETE" ? { status: 200, body: {} } : { status: 200, body: { status: "done", progress: 1, result: RESULT } });
  const save = r.store.saveBrief;
  let fails = 1;
  r.store.saveBrief = (...args) => { if (fails-- > 0) throw new Error("vault is full"); return save(...args); };
  await r.jobs.submit("c-1"); await r.pump();
  assert.equal(r.rec.status, "failed");
  assert.equal(r.rec.jobId, "j1", "the kept job is what a retry polls");
  r.gw.calls.length = 0;
  await r.jobs.retry("c-1"); await r.pump();
  assert.equal(r.gw.calls.filter(post).length, 0, "no second submit");
  assert.equal(r.rec.status, "done");
  assert.deepEqual(r.events.slice(-2), ["audio-removed", "done"]);
});

test("a call cancelled while its submit is in flight does not leave the engine job running", async () => {
  let release;
  const gate = new Promise((res) => { release = res; });
  const r = rig(async ([m]) => {
    if (m === "POST") { await gate; return { status: 202, body: { job_id: "j1" } }; }
    return { status: 200, body: { cancelled: true, forgotten: false } };
  });
  const submitting = r.jobs.submit("c-1");
  await new Promise((res) => setImmediate(res));
  await r.jobs.cancel("c-1");
  release();
  await submitting;
  assert.deepEqual(r.gw.calls.map(([m, u]) => m + " " + u), ["POST /api/brief", "DELETE /api/brief/j1"]);
  assert.equal(r.rec.status, "discarded");
  assert.equal(r.rec.jobId, undefined);
  assert.equal(r.jobs.active(), null);
});

test("a redacted call is saved with a fresh random key, a full-scope setting is sent as full", async () => {
  const r = rig(([m]) => m === "POST" ? { status: 202, body: { job_id: "j1" } } : m === "DELETE" ? { status: 200, body: {} } : { status: 200, body: { status: "done", progress: 1, result: RESULT } }, { scope: () => "full" });
  r.rec.mode = "redacted";
  await r.jobs.submit("c-1"); await r.pump();
  assert.equal(r.gw.calls[0][2].scope, "full");
  assert.equal(r.rec.savedWith.mode, "redacted");
  assert.ok(Buffer.isBuffer(r.rec.savedWith.key) && r.rec.savedWith.key.length === 32);
});

test("an unknown scope setting is sent as actions", async () => {
  const r = rig(([m]) => ({ status: 202, body: { job_id: "j1" } }), { scope: () => "everything" });
  await r.jobs.submit("c-1");
  assert.equal(r.gw.calls[0][2].scope, "actions");
});

test("a gateway that is not reachable leaves the call queued and retries with a growing delay", async () => {
  let up = false;
  const r = rig(([m]) => { if (!up) throw new Error("ECONNREFUSED"); return m === "POST" ? { status: 202, body: { job_id: "j1" } } : { status: 200, body: { status: "queued", progress: 0 } }; });
  await r.jobs.submit("c-1");
  assert.equal(r.rec.status, "queued");
  assert.deepEqual(r.events, ["waiting_for_engine"]);
  assert.equal(r.delays.at(-1), 30000);
  await r.timers.shift()();
  assert.equal(r.delays.at(-1), 60000);
  up = true;
  await r.timers.shift()();
  assert.equal(r.rec.status, "processing");
  assert.equal(r.rec.jobId, "j1");
  assert.equal(r.delays.at(-1), 2000, "back to the normal poll interval");
});

test("a poll that gets 404 resubmits once, then fails", async () => {
  let jobs = 0;
  const r = rig(([m]) => m === "POST" ? { status: 202, body: { job_id: "j" + (++jobs) } } : { status: 404, body: { error: "unknown job" } });
  await r.jobs.submit("c-1"); await r.pump();
  assert.equal(jobs, 2);
  assert.equal(r.rec.status, "failed");
  assert.match(r.rec.error, /lost this job twice/);
});

test("a resubmit whose audio is gone says so", async () => {
  let posts = 0;
  const r = rig(([m]) => m === "POST" ? (++posts === 1 ? { status: 202, body: { job_id: "j1" } } : { status: 404, body: { error: "C:/x/you.wav does not exist" } }) : { status: 404, body: {} });
  await r.jobs.submit("c-1"); await r.pump();
  assert.equal(r.rec.status, "failed");
  assert.equal(r.rec.error, "The engine restarted and the audio is gone.");
});

test("an answer without a job id fails the call instead of throwing", async () => {
  const r = rig(() => ({ status: 202, body: {} }));
  await r.jobs.submit("c-1");
  assert.equal(r.rec.status, "failed");
});

test("a refused submit fails the call with the gateway's message", async () => {
  const r = rig(() => ({ status: 403, body: { error: "outside the calls folder" } }));
  await r.jobs.submit("c-1");
  assert.equal(r.rec.status, "failed");
  assert.equal(r.rec.error, "outside the calls folder");
  assert.deepEqual(r.events, ["failed"]);
});

test("submit on a call that is already running is ignored, and a done call is refused", async () => {
  const r = rig(([m]) => m === "POST" ? { status: 202, body: { job_id: "j1" } } : { status: 200, body: { status: "queued", progress: 0 } });
  await r.jobs.submit("c-1");
  await r.jobs.submit("c-1");
  assert.equal(r.gw.calls.filter(post).length, 1);
  assert.equal(r.jobs.active(), "c-1");
  const r2 = rig(() => ({ status: 202, body: {} }));
  r2.rec.status = "done";
  await assert.rejects(() => r2.jobs.submit("c-1"), /not waiting/);
});

test("retry puts a failed call back in the queue and submits it again", async () => {
  const r = rig(([m]) => m === "POST" ? { status: 202, body: { job_id: "j2" } } : { status: 200, body: { status: "queued", progress: 0 } });
  r.rec.status = "failed"; r.rec.error = "boom";
  await r.jobs.retry("c-1");
  assert.equal(r.rec.status, "processing");
  assert.equal(r.rec.jobId, "j2");
  assert.equal(r.rec.error, undefined);
  const r2 = rig(() => ({ status: 202, body: {} }));
  await assert.rejects(() => r2.jobs.retry("c-1"), /failed/);
});

test("resume polls a processing call and submits a queued one", async () => {
  const r = rig(([m, u]) => m === "POST" ? { status: 202, body: { job_id: "j9" } } : { status: 200, body: { status: "extracting", progress: 0.6 } });
  r.rec.status = "processing"; r.rec.jobId = "j7";
  await r.jobs.resume();
  assert.equal(r.gw.calls.length, 0, "the first poll waits for its timer");
  await r.timers.shift()();
  assert.deepEqual(r.gw.calls[0].slice(0, 3), ["GET", "/api/brief/j7", undefined]);
  assert.deepEqual(r.events, ["extracting"]);
  const q = rig(([m]) => ({ status: 202, body: { job_id: "j9" } }));
  await q.jobs.resume();
  assert.equal(q.gw.calls[0][0], "POST");
  assert.equal(q.rec.jobId, "j9");
});

test("Claude briefs: only an Announced call with the switch on asks for Claude, with the gateway token", async () => {
  const cases = [
    { mode: "announced", on: true, claude: true },
    { mode: "local-only", on: true, claude: false },
    { mode: "redacted", on: true, claude: false },
    { mode: "announced", on: false, claude: false },
  ];
  for (const c of cases) {
    const r = rig(([m]) => m === "POST" ? { status: 202, body: { job_id: "j1" } } : { status: 200, body: { status: "transcribing", progress: 0.1 } },
      { claudeBriefs: () => c.on, token: () => "tok" });
    r.rec.mode = c.mode;
    await r.jobs.submit("c-1");
    const [, , body, headers] = r.gw.calls.find(post);
    assert.equal(body.claude === true, c.claude, JSON.stringify(c));
    assert.equal(headers["x-nyx-token"], c.claude ? "tok" : undefined, JSON.stringify(c));
  }
});

test("Claude briefs: without a gateway token the call goes to the local engine", async () => {
  const r = rig(([m]) => m === "POST" ? { status: 202, body: { job_id: "j1" } } : { status: 200, body: { status: "transcribing", progress: 0.1 } },
    { claudeBriefs: () => true, token: () => null });
  r.rec.mode = "announced";
  await r.jobs.submit("c-1");
  const [, , body, headers] = r.gw.calls.find(post);
  assert.equal(body.claude, undefined);
  assert.equal(headers["x-nyx-token"], undefined);
});
