"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { create, MAX_CALL_BYTES } = require("../src/nyx-call-store");

// Identity "encryption" keeps sizes honest: base64 of N bytes is ceil(N/3)*4 characters.
const safeStorage = {
  isEncryptionAvailable: () => true,
  getSelectedStorageBackend: () => "dpapi",
  encryptString: (s) => Buffer.from(s, "utf8"),
  decryptString: (b) => Buffer.from(b).toString("utf8"),
};
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "nyx-calls-"));
const consent = { app: "nyx", mode: "local-only" };
let n = 0;
const mk = (dir, extra = {}) => create({ dir, safeStorage, windows: false, now: () => 1000, newId: () => "c-00000000-0000-0000-0000-00000000000" + (n++ % 10), ...extra });

test("begin writes an encrypted record and an encrypted index", () => {
  const dir = tmp(); const store = mk(dir);
  const r = store.begin({ app: "teams", title: "Acme pricing", consent, mode: "local-only" });
  assert.equal(r.status, "recording");
  for (const f of [r.id + ".dat", "index.dat"]) {
    const raw = fs.readFileSync(path.join(dir, f), "utf8");
    assert.ok(raw.startsWith("encrypted:call:v1:"));
    assert.equal(raw.includes("Acme"), false, f + " leaks the title");
  }
  assert.equal(mk(dir).list()[0].title, "Acme pricing");
});

test("a call at MAX_CALL_BYTES seals, commits, loads and opens", () => {
  const dir = tmp(); const store = mk(dir);
  const r = store.begin({ app: "teams", title: "t", consent, mode: "local-only" });
  const skeleton = JSON.stringify({ ...store.get(r.id), pad: "" });
  const pad = "\u00e9".repeat(Math.floor((MAX_CALL_BYTES - Buffer.byteLength(skeleton)) / 2));
  store.update(r.id, (rec) => ({ ...rec, pad }));
  assert.equal(mk(dir).get(r.id).pad.length, pad.length);
});

test("saveBrief drops markdown, and a transcript that does not fit", () => {
  const dir = tmp(); const store = mk(dir);
  const r = store.begin({ app: "teams", title: "t", consent, mode: "local-only" });
  const big = Array.from({ length: 60000 }, (_, i) => ({ speaker: "Them", start_ms: i, end_ms: i, text: "x".repeat(80) }));
  const saved = store.saveBrief(r.id, { items: [], metrics: {}, summary: [], email: "", transcript: big, dropped: 0, markdown: "# x", failed_windows: 0 }, { mode: "local-only" });
  assert.equal("markdown" in saved.brief, false);
  assert.equal(saved.brief.transcriptDropped, true);
  assert.equal(saved.status, "done");
});

test("purge removes calls older than the retention and their audio; removeAll empties the folder", () => {
  const dir = tmp(); let t = 0;
  const store = mk(dir, { now: () => t });
  const old = store.begin({ app: "teams", title: "old", consent, mode: "local-only" });
  fs.mkdirSync(store.audioDir(old.id), { recursive: true });
  t = 31 * 86400000;
  const fresh = store.begin({ app: "zoho", title: "new", consent, mode: "local-only" });
  assert.deepEqual(store.purge(30), [old.id]);
  assert.equal(fs.existsSync(store.audioDir(old.id)), false);
  assert.deepEqual(store.list().map((c) => c.id), [fresh.id]);
  store.removeAll();
  assert.deepEqual(fs.readdirSync(dir), []);
});

test("ids that are not call ids are refused", () => {
  const store = mk(tmp());
  assert.throws(() => store.get("..\\..\\nyx-store"), /invalid call id/);
});
