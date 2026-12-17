"use strict";
// The brief domain's job runner and task hand-off wiring (plan C2, Tasks 5 and 7), with the real
// call store on a temp folder and fakes for the gateway, Electron and the tasks store.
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
const ITEMS = [
  { kind: "commitment", text: "Send the pricing deck", due: "by Friday", quote: "I'll send the pricing deck by Friday.", speaker: "You", owner: "You", start_ms: 1000 },
  { kind: "objection", text: "Price", due: "", quote: "The price feels high.", speaker: "Them", owner: "Them", start_ms: 9000 },
];
const RESULT = { items: ITEMS, metrics: {}, summary: [], email: "", transcript: [], dropped: 0, timings: {}, markdown: "# x" };

function rig(script = () => ({ status: 202, body: { job_id: "j1" } })) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "brief-jobs-"));
  const pushed = [], opened = [], sent = [], notes = [], timers = [], fetched = [];
  const ui = { open: false };
  const doc = { tasks: [], meta: {} };
  const deps = {
    app: { getPath: () => userData },
    platform: "linux",
    log: () => {},
    getPrefs: () => ({ nyxCallDetect: false, nyxCallBriefScope: "actions" }),
    host: { open: (id, o) => opened.push([id, o]), isOpen: () => ui.open, send: (...a) => { sent.push(a); return true; }, hold: () => () => {}, close() {} },
    broadcast: (d, e, p) => pushed.push([d, e, p]),
    store: { read: () => doc, update: (m) => { m(doc); return doc; } },
    electron: {
      safeStorage,
      Notification: class {
        constructor(o) { this.o = o; notes.push(this); }
        on(ev, f) { this[ev] = f; }
        show() {}
      },
    },
    sidecarUrl: () => "http://gw",
    fetch: async (url, init = {}) => {
      fetched.push([init.method || "GET", url.replace("http://gw", ""), init.body ? JSON.parse(init.body) : undefined]);
      const r = script(fetched.at(-1));
      return { ok: r.status < 400, status: r.status, json: async () => r.body };
    },
    setTimeout: (f) => { timers.push(f); return timers.length; },
    clearTimeout() {},
  };
  const mod = create(deps);
  const calls = createStore({ dir: path.join(userData, "nyx-calls"), safeStorage, windows: false });
  const queued = () => {
    const rec = calls.begin({ app: "teams", title: "t", consent, mode: "local-only" });
    fs.mkdirSync(calls.audioDir(rec.id), { recursive: true });
    fs.writeFileSync(path.join(calls.audioDir(rec.id), "you.wav"), "x");
    return calls.update(rec.id, (r) => ({ ...r, status: "queued" }));
  };
  const pump = async () => { while (timers.length) await timers.shift()(); };
  return { mod, calls, queued, pump, timers, ui, pushed, opened, sent, notes, fetched, doc };
}
const gwDone = ([m]) => (m === "POST" ? { status: 202, body: { job_id: "j1" } } : m === "DELETE" ? { status: 200, body: { cancelled: false, forgotten: true } } : { status: 200, body: { status: "done", progress: 1, result: RESULT } });

test("a finished recording is submitted; the brief is stored, announced once and opens that call", async () => {
  const r = rig(gwDone);
  const rec = r.queued();
  r.mod._finished(rec);
  await new Promise((res) => setImmediate(res));
  assert.equal(r.fetched[0][1], "/api/brief");
  assert.equal(r.fetched[0][2].scope, "actions");
  await r.pump();
  const saved = r.calls.get(rec.id);
  assert.equal(saved.status, "done");
  assert.equal(saved.brief.items.length, 2);
  assert.equal(fs.existsSync(r.calls.audioDir(rec.id)), false, "audio is gone once the brief is stored");
  assert.ok(r.pushed.some(([d, e, p]) => d === "brief" && e === "calls-changed" && p.id === rec.id));
  assert.equal(r.notes.length, 1);
  assert.equal(r.notes[0].o.body, "Your call brief is ready");
  assert.equal(JSON.stringify(r.notes[0].o).includes("Friday"), false, "no content in the notification");
  r.notes[0].click();
  assert.deepEqual(r.opened.at(-1), ["brief", { query: { call: rec.id } }]);
});

test("clicking the notification with the brief window open selects the call there", async () => {
  const r = rig(gwDone);
  const rec = r.queued();
  r.mod._finished(rec);
  await new Promise((res) => setImmediate(res));
  await r.pump();
  r.ui.open = true;
  r.opened.length = 0;
  r.notes[0].click();
  assert.deepEqual(r.opened, [["brief", undefined]]);
  assert.deepEqual(r.sent.at(-1), ["brief", "app", "section", { section: rec.id }]);
});

test("progress is broadcast with the gateway's status", async () => {
  const states = ["transcribing", "waiting_for_chat"];
  const r = rig(([m]) => (m === "POST" ? { status: 202, body: { job_id: "j1" } } : { status: 200, body: { status: states.shift() || "writing", progress: 0.4 } }));
  const rec = r.queued();
  r.mod._finished(rec);
  await new Promise((res) => setImmediate(res));
  await r.timers.shift()();
  await r.timers.shift()();
  const progress = r.pushed.filter(([d, e]) => d === "brief" && e === "progress").map(([, , p]) => [p.callId, p.status]);
  assert.deepEqual(progress, [[rec.id, "transcribing"], [rec.id, "waiting_for_chat"]]);
});

test("cancel discards the call and deletes its audio", async () => {
  const r = rig(([m]) => (m === "DELETE" ? { status: 200, body: { cancelled: true, forgotten: false } } : { status: 202, body: { job_id: "j1" } }));
  const rec = r.queued();
  r.mod._finished(rec);
  await new Promise((res) => setImmediate(res));
  await r.mod.handlers.cancel({ id: rec.id });
  assert.equal(r.calls.get(rec.id).status, "discarded");
  assert.equal(fs.existsSync(r.calls.audioDir(rec.id)), false);
  assert.ok(r.pushed.some(([d, e]) => d === "brief" && e === "calls-changed"));
  await assert.rejects(() => r.mod.handlers.cancel({ id: "..\\..\\x" }), /invalid call id/);
});

test("retry sends a failed call again", async () => {
  const r = rig();
  const rec = r.queued();
  r.calls.update(rec.id, (x) => ({ ...x, status: "failed", error: "boom" }));
  await r.mod.handlers.retry({ id: rec.id });
  assert.equal(r.calls.get(rec.id).status, "processing");
  assert.equal(r.calls.get(rec.id).jobId, "j1");
  await assert.rejects(() => r.mod.handlers.retry({ id: rec.id }), /Only a failed call/);
});

test("addTask puts a commitment on the tasks list once and refuses objections", async () => {
  const r = rig();
  const rec = r.queued();
  r.calls.saveBrief(rec.id, RESULT, { mode: "local-only" });
  const first = r.mod.handlers.addTask({ id: rec.id, index: 0 });
  assert.equal(first.created, true);
  assert.equal(r.doc.tasks.length, 1);
  assert.equal(r.doc.tasks[0].text, "Send the pricing deck (by Friday)");
  assert.equal(r.doc.tasks[0].source, "brief");
  assert.equal(r.doc.tasks[0].due, null, "no date is guessed");
  assert.deepEqual(r.pushed.filter(([d]) => d === "tasks").map(([, e]) => e), ["changed"]);
  const again = r.mod.handlers.addTask({ id: rec.id, index: 0 });
  assert.deepEqual(again, { taskId: first.taskId, created: false });
  assert.equal(r.doc.tasks.length, 1);
  assert.deepEqual(r.calls.get(rec.id).taskIds, { [Object.keys(r.calls.get(rec.id).taskIds)[0]]: first.taskId });
  assert.throws(() => r.mod.handlers.addTask({ id: rec.id, index: 1 }), /only commitments/);
  assert.throws(() => r.mod.handlers.addTask({ id: rec.id, index: "constructor" }), /Item not found/);
  assert.ok(r.pushed.some(([d, e, p]) => d === "brief" && e === "calls-changed" && p.id === rec.id));
});
