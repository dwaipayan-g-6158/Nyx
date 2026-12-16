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
