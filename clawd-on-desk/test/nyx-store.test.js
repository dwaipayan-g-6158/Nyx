"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createVault, memoryCodec } = require("../src/nyx-vault");
const { createStore } = require("../src/nyx-store");
const { emptyDoc, applyOps } = require("../src/nyx-store-ops");

const fake = { isEncryptionAvailable: () => true, getSelectedStorageBackend: () => "dpapi", encryptString: s => Buffer.from("E:" + s), decryptString: b => b.toString().slice(2) };
const locked = { ...fake, isEncryptionAvailable: () => false };
const DAY = 86400000;

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-store-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function writeV2(dir, data) {
  const vault = createVault(dir, fake, false);
  assert.equal(vault("commit", "encrypted:v2:" + vault("seal", JSON.stringify(data))), true);
  return fs.readFileSync(path.join(dir, "nyx-memory.dat"));
}
const v2Data = { notes: ["Blue Mango"], recent: [{ role: "user", content: "Fruit?" }, { role: "assistant", content: "Mango" }], recall: true };
const open = (dir, opts = {}) => createStore({ dir, safeStorage: fake, windows: false, now: () => 50 * DAY, ...opts });
const storeFile = dir => path.join(dir, "nyx-store.dat");

test("first read with no files returns the empty v3 document", t => {
  const dir = tempDir(t);
  const doc = open(dir).read();
  assert.deepEqual(doc, emptyDoc());
  assert.equal(doc.version, 3);
  assert.deepEqual(fs.readdirSync(dir), []);
});

test("v2 vault data is copied in and nyx-memory.dat stays byte-identical", t => {
  const dir = tempDir(t);
  const before = writeV2(dir, v2Data);
  const store = open(dir);
  const doc = store.read();
  assert.equal(doc.notes.length, 1);
  assert.equal(doc.notes[0].text, "Blue Mango");
  assert.equal(doc.notes[0].category, "general");
  assert.equal(doc.conversations.length, 1);
  assert.equal(doc.conversations[0].title, "Imported");
  assert.equal(doc.conversations[0].messages.length, 2);
  assert.equal(doc.settings.recall, true);
  assert.equal(doc.meta.migrationError, undefined);
  assert.equal(fs.existsSync(storeFile(dir)), false, "read never writes");
  // The imported messages are stamped with the migration time, so the first update keeps them.
  const updated = store.update(d => d);
  assert.equal(updated.conversations[0].messages.length, 2);
  assert.equal(open(dir).read().conversations[0].messages.length, 2);
  assert.deepEqual(fs.readFileSync(path.join(dir, "nyx-memory.dat")), before);
});

test("a corrupt v2 file yields an empty document with migrationError and no throw", t => {
  const dir = tempDir(t);
  const v2 = path.join(dir, "nyx-memory.dat");
  for (const broken of ["broken", "encrypted:v2:" + memoryCodec(fake, "seal", "not json"), "encrypted:v2:" + memoryCodec(fake, "seal", "{\"notes\":3}")]) {
    fs.writeFileSync(v2, broken);
    const doc = open(dir).read();
    assert.deepEqual({ ...doc, meta: {} }, emptyDoc());
    assert.equal(typeof doc.meta.migrationError, "string");
    assert.ok(doc.meta.migrationError.length > 0);
    assert.doesNotMatch(doc.meta.migrationError, /not json/);
    assert.equal(fs.readFileSync(v2, "utf8"), broken);
  }
});

test("unavailable encryption yields an empty document and never writes the store", t => {
  const dir = tempDir(t);
  const before = writeV2(dir, v2Data);
  const store = open(dir, { safeStorage: locked });
  const doc = store.read();
  assert.deepEqual({ ...doc, meta: {} }, emptyDoc());
  assert.match(doc.meta.migrationError, /encryption unavailable/);
  assert.throws(() => store.update(d => d), /encryption unavailable/);
  assert.equal(fs.existsSync(storeFile(dir)), false);
  assert.deepEqual(fs.readFileSync(path.join(dir, "nyx-memory.dat")), before);
});

function flaky(failures) {
  let calls = 0;
  const safeStorage = { ...fake, decryptString: b => { calls += 1; if (calls <= failures) throw new Error("transient decrypt failure"); return fake.decryptString(b); } };
  return { safeStorage, calls: () => calls };
}

test("a failed v2 migration is retried once on the next read and imports the notes", t => {
  const dir = tempDir(t);
  const before = writeV2(dir, v2Data);
  const f = flaky(1);
  const store = open(dir, { safeStorage: f.safeStorage });
  const first = store.read();
  assert.equal(first.notes.length, 0);
  assert.match(first.meta.migrationError, /transient/);
  const second = store.read();
  assert.equal(second.notes.length, 1);
  assert.equal(second.notes[0].text, "Blue Mango");
  assert.equal(second.conversations[0].messages.length, 2);
  assert.equal(second.settings.recall, true);
  assert.equal(second.meta.migrationError, undefined);
  assert.equal(second.meta.migratedFrom, "v2");
  const calls = f.calls();
  assert.deepEqual(store.read(), second);
  assert.equal(f.calls(), calls, "no further migration attempts");
  assert.equal(fs.existsSync(storeFile(dir)), false, "read never writes");
  assert.deepEqual(fs.readFileSync(path.join(dir, "nyx-memory.dat")), before);
});

test("the migration retry happens at most once per store", t => {
  const dir = tempDir(t);
  writeV2(dir, v2Data);
  const f = flaky(100);
  const store = open(dir, { safeStorage: f.safeStorage });
  store.read();
  store.read();
  const calls = f.calls();
  assert.equal(calls, 2);
  assert.match(store.read().meta.migrationError, /transient/);
  assert.equal(f.calls(), calls);
});

test("no retry when nyx-memory.dat is absent", t => {
  const dir = tempDir(t);
  const v2 = path.join(dir, "nyx-memory.dat");
  fs.writeFileSync(v2, "broken");
  const store = open(dir);
  assert.equal(typeof store.read().meta.migrationError, "string");
  fs.rmSync(v2);
  assert.equal(typeof store.read().meta.migrationError, "string");
});

test("a persisted document with migrationError gets the v2 data merged in without losing its own", t => {
  const dir = tempDir(t);
  const before = writeV2(dir, v2Data);
  // Read fails, the retry inside update fails, the commit check succeeds.
  const f = flaky(2);
  const first = open(dir, { safeStorage: f.safeStorage });
  assert.match(first.read().meta.migrationError, /transient/);
  first.update(d => applyOps(d, [{ op: "add", collection: "notes", value: { text: "Mine" } }], { now: () => 49 * DAY, newId: () => "mine" }));
  const raw = fs.readFileSync(storeFile(dir));
  const persisted = open(dir, { safeStorage: { ...fake, decryptString: b => { throw new Error("x"); } } });
  assert.equal(typeof persisted.read().meta.storeError, "string");

  const later = open(dir);
  const doc = later.read();
  assert.deepEqual(doc.notes.map(n => n.text), ["Mine", "Blue Mango"]);
  assert.equal(doc.conversations.length, 1);
  assert.equal(doc.settings.recall, false, "keeps the stored settings");
  assert.equal(doc.meta.migrationError, undefined);
  assert.equal(doc.meta.migratedFrom, "v2");
  assert.deepEqual(fs.readFileSync(storeFile(dir)), raw, "read never writes");
  const saved = later.update(d => d);
  assert.deepEqual(saved.notes.map(n => n.text), ["Mine", "Blue Mango"]);
  assert.deepEqual(open(dir).read().notes.map(n => n.text), ["Mine", "Blue Mango"]);
  assert.deepEqual(fs.readFileSync(path.join(dir, "nyx-memory.dat")), before);
});

test("update writes an encrypted v3 file atomically", t => {
  const dir = tempDir(t);
  const store = open(dir);
  const doc = store.update(d => applyOps(d, [{ op: "add", collection: "notes", value: { text: "Secret note" } }], { now: () => 1, newId: () => "a" }));
  const raw = fs.readFileSync(storeFile(dir), "utf8");
  assert.ok(raw.startsWith("encrypted:v3:"));
  assert.doesNotMatch(raw, /Secret note/);
  assert.equal(fs.existsSync(storeFile(dir) + ".tmp"), false);
  assert.deepEqual(open(dir).read(), doc);
  assert.equal(fs.existsSync(path.join(dir, "nyx-memory.dat")), false);
});

test("update prunes messages older than historyDays except in pinned conversations", t => {
  const dir = tempDir(t);
  const now = 50 * DAY;
  const old = { role: "user", content: "old", at: now - 31 * DAY };
  const fresh = { role: "assistant", content: "fresh", at: now - DAY };
  const doc = open(dir).update(d => ({
    ...d,
    conversations: [
      { id: "c1", title: "Loose", pinned: false, createdAt: 1, updatedAt: 1, messages: [old, fresh] },
      { id: "c2", title: "Kept", pinned: true, createdAt: 1, updatedAt: 1, messages: [old, fresh] },
    ],
  }));
  assert.deepEqual(doc.conversations[0].messages, [fresh]);
  assert.deepEqual(doc.conversations[1].messages, [old, fresh]);
});

test("documents over 1,000,000 characters are rejected; just under round-trips", t => {
  const dir = tempDir(t);
  const store = open(dir);
  const big = d => ({ ...d, meta: { pad: "x".repeat(1000001) } });
  assert.throws(() => store.update(big), /too large/);
  assert.equal(fs.existsSync(storeFile(dir)), false);
  const nearly = { ...emptyDoc(), meta: { pad: "\u00e9".repeat(990000) } };
  store.update(() => nearly);
  assert.deepEqual(open(dir).read(), nearly);
});

test("an unreadable nyx-store.dat is never overwritten", t => {
  const dir = tempDir(t);
  writeV2(dir, v2Data);
  fs.writeFileSync(storeFile(dir), "encrypted:v3:garbage");
  const store = open(dir);
  const doc = store.read();
  assert.deepEqual({ ...doc, meta: {} }, emptyDoc());
  assert.equal(typeof doc.meta.storeError, "string");
  assert.throws(() => store.update(d => d), /unreadable/);
  assert.throws(() => store.importJson(JSON.stringify(emptyDoc())), /unreadable/);
  assert.throws(() => store.exportJson(), /unreadable/);
  assert.equal(fs.readFileSync(storeFile(dir), "utf8"), "encrypted:v3:garbage");
});

test("a failed update leaves the cached document and the file unchanged", t => {
  const dir = tempDir(t);
  const store = open(dir);
  const first = store.update(d => applyOps(d, [{ op: "setSetting", key: "recall", value: true }], {}));
  const raw = fs.readFileSync(storeFile(dir));
  assert.throws(() => store.update(() => { throw new Error("boom"); }), /boom/);
  assert.throws(() => store.update(d => ({ ...d, meta: { pad: "x".repeat(1000001) } })), /too large/);
  assert.deepEqual(store.read(), first);
  assert.deepEqual(fs.readFileSync(storeFile(dir)), raw);
});

test("exportJson and importJson round-trip; other versions are refused", t => {
  const dir = tempDir(t);
  const store = open(dir);
  store.update(d => applyOps(d, [{ op: "add", collection: "tasks", value: { text: "Water plants" } }], { now: () => 49 * DAY, newId: () => "t1" }));
  const json = store.exportJson();
  const other = open(tempDir(t));
  assert.deepEqual(other.importJson(json), JSON.parse(json));
  assert.deepEqual(other.read(), store.read());
  assert.throws(() => other.importJson('{"version":2}'), /version/);
  assert.throws(() => other.importJson('{"version":3,"notes":5}'));
  assert.deepEqual(other.read(), store.read());
});

test("a mutator that returns undefined or a non-object throws and changes nothing", t => {
  const dir = tempDir(t);
  const store = open(dir);
  const saved = store.update(d => applyOps(d, [{ op: "add", collection: "notes", value: { text: "Keep me" } }]));
  const bytes = fs.readFileSync(storeFile(dir));
  for (const bad of [() => undefined, () => null, () => 42, () => "doc", () => [], d => { d.notes = []; }]) {
    assert.throws(() => store.update(bad));
    assert.deepEqual(fs.readFileSync(storeFile(dir)), bytes, "file unchanged");
    assert.deepEqual(store.read(), saved, "in-memory copy unchanged");
  }
  assert.deepEqual(open(dir).read(), saved, "a fresh store reads the same document");
});

test("update drops unpinned conversations older than historyDays and keeps pinned and empty ones", t => {
  const dir = tempDir(t);
  let at = 50 * DAY;
  const store = open(dir, { now: () => at });
  const conversation = (id, ageDays, extra = {}) => ({ id, title: id, pinned: false, createdAt: 50 * DAY - ageDays * DAY, updatedAt: 50 * DAY - ageDays * DAY, messages: [], ...extra });
  store.update(d => ({ ...d, conversations: [conversation("old", 31), conversation("edge", 30), conversation("mid", 10), conversation("pin", 400, { pinned: true }), conversation("fresh", 0)] }));
  assert.deepEqual(open(dir, { now: () => at }).read().conversations.map(c => c.id), ["edge", "mid", "pin", "fresh"]);
  at += DAY;
  const saved = store.update(d => d);
  assert.deepEqual(saved.conversations.map(c => c.id), ["mid", "pin", "fresh"], "edge is now 31 days old");
  const shorter = store.update(d => applyOps(d, [{ op: "setSetting", key: "historyDays", value: 7 }], {}));
  assert.deepEqual(shorter.conversations.map(c => c.id), ["pin", "fresh"], "the new setting prunes in the same update");
});
