"use strict";

// An owner's 0.19.2 profile must survive the upgrade: encrypted v2 memory, prefs, the onboarding sentinel.
// The vault is sealed at test time with the real createVault (real DPAPI on Windows, the fake codec elsewhere),
// so no encrypted bytes are ever committed.

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { buildFixtureProfile, FAKE_SAFE_STORAGE, FIXTURE_DIR } = require("../../scripts/make-fixture-profile.cjs");
const { createStore } = require("../src/nyx-store");
const { applyOps } = require("../src/nyx-store-ops");
const prefs = require("../src/prefs");

const WIN = process.platform === "win32";
const SCRIPT = path.join(__dirname, "..", "..", "scripts", "make-fixture-profile.cjs");
const sha = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

function tempDir(t, name = "nyx-upgrade-") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), name));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function profile(t) {
  const built = buildFixtureProfile({ dir: path.join(tempDir(t), "profile") });
  return { ...built, v2: path.join(built.dir, "nyx-memory.dat"), v3: path.join(built.dir, "nyx-store.dat") };
}
const open = (dir) => createStore({ dir, safeStorage: FAKE_SAFE_STORAGE, windows: WIN });
const addNote = (text) => (doc) => applyOps(doc, [{ op: "add", collection: "notes", value: { text } }]);

test("the committed fixture really is a 0.19.2 profile", () => {
  const stored = JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, "clawd-prefs.json"), "utf8"));
  assert.equal(stored.version, 11, "prefs written by 0.19.2 are schema version 11");
  assert.equal(stored.autoUpdateCheck, true, "0.19.2 checked for updates by default");
  const v2 = JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, "vault-v2.json"), "utf8"));
  assert.equal(v2.notes.length, 12, "the v2 cap");
  assert.ok(v2.notes.some((n) => n.length === 200));
  assert.ok(v2.notes.some((n) => /[^\x00-\x7f]/.test(n)));
  assert.equal(v2.recent.length, 6);
  assert.equal(v2.recall, true);
});

test("no encrypted file is committed under test/fixtures", () => {
  const found = [];
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.dat$/i.test(entry.name)) found.push(full);
    }
  })(path.join(__dirname, "fixtures"));
  assert.deepEqual(found, []);
});

test("real DPAPI round trip", { skip: !WIN && "needs Windows DPAPI" }, (t) => {
  // Encryption is reported unavailable to prove the win: entries do not go through Electron's safeStorage.
  const noSafeStorage = { ...FAKE_SAFE_STORAGE, isEncryptionAvailable: () => false };
  const dir = path.join(tempDir(t), "profile");
  const { expected } = buildFixtureProfile({ dir, windows: true, safeStorage: noSafeStorage });
  const raw = fs.readFileSync(path.join(dir, "nyx-memory.dat"), "utf8");
  assert.match(raw, /^encrypted:v2:win:/);
  for (const note of expected.notes) assert.equal(raw.includes(note), false, "no plaintext note in the file");
  assert.equal(Buffer.from(raw.slice("encrypted:v2:win:".length), "base64").includes(expected.notes[0]), false);

  const store = createStore({ dir, safeStorage: noSafeStorage, windows: true });
  assert.deepEqual(store.read().notes.map((n) => n.text), expected.notes);
  store.update(addNote("Sealed with DPAPI"));
  assert.match(fs.readFileSync(path.join(dir, "nyx-store.dat"), "utf8"), /^encrypted:v3:win:/);
  assert.equal(createStore({ dir, safeStorage: noSafeStorage, windows: true }).read().notes.length, 13);
});

test("the v3 store opens the v2 vault with every note, the recent chat and the recall switch", (t) => {
  const { dir, expected } = profile(t);
  const doc = open(dir).read();
  assert.equal(doc.version, 3);
  assert.deepEqual(doc.notes.map((n) => n.text), expected.notes);
  const imported = doc.conversations.filter((c) => c.title === "Imported");
  assert.equal(imported.length, 1);
  assert.deepEqual(imported[0].messages.map(({ role, content }) => ({ role, content })), expected.messages);
  assert.equal(doc.settings.recall, true);
  assert.equal(doc.meta.migrationError, undefined);
  assert.equal(doc.meta.storeError, undefined);
  assert.equal(doc.meta.migratedFrom, "v2");
});

test("v2 file is byte-identical after read, update and reopen", (t) => {
  const { dir, v2, v3 } = profile(t);
  const before = sha(v2);
  const store = open(dir);
  store.read();
  assert.equal(sha(v2), before);
  assert.equal(fs.existsSync(v3), false, "read never writes the new store");
  store.update(addNote("One more"));
  assert.equal(sha(v2), before);
  open(dir).read();
  assert.equal(sha(v2), before);
});

test("an update then a second createStore keeps all 12 notes plus the new one, with no duplicates", (t) => {
  const { dir, expected } = profile(t);
  open(dir).update(addNote("Added after the upgrade"));
  const later = open(dir).read();
  assert.equal(later.notes.length, 13);
  assert.deepEqual(later.notes.slice(0, 12).map((n) => n.text), expected.notes);
  assert.equal(later.notes[12].text, "Added after the upgrade");
  assert.equal(new Set(later.notes.map((n) => n.id)).size, 13);
  assert.equal(new Set(later.notes.map((n) => n.text)).size, 13);
  assert.equal(later.conversations.filter((c) => c.title === "Imported").length, 1);
  assert.equal(later.settings.recall, true);
});

test("unreadable store refuses updates and both files keep their bytes", (t) => {
  const { dir, v2, v3 } = profile(t);
  fs.writeFileSync(v3, "encrypted:v3:garbage");
  const [v2Before, v3Before] = [sha(v2), sha(v3)];
  const store = open(dir);
  assert.equal(typeof store.read().meta.storeError, "string");
  assert.throws(() => store.update(addNote("must not land")), /unreadable/);
  assert.throws(() => store.exportJson(), /unreadable/);
  assert.equal(sha(v2), v2Before);
  assert.equal(sha(v3), v3Before);
});

test("prefs from 0.19.2 load unlocked with every override kept, before and after a save", (t) => {
  const { dir, expected } = profile(t);
  const file = path.join(dir, "clawd-prefs.json");
  const stored = JSON.parse(fs.readFileSync(file, "utf8"));
  const loaded = prefs.load(file);
  assert.equal(loaded.locked, false);
  for (const [key, value] of Object.entries(expected.prefs)) assert.deepEqual(loaded.snapshot[key], value, key);

  prefs.save(file, loaded.snapshot);
  const again = prefs.load(file);
  assert.equal(again.locked, false);
  for (const [key, value] of Object.entries(expected.prefs)) assert.deepEqual(again.snapshot[key], value, key);
  assert.equal(again.snapshot.version, prefs.CURRENT_VERSION);

  // The one intended change is the update check going off; nothing else the owner set moves.
  assert.equal(loaded.snapshot.autoUpdateCheck, false);
  assert.equal(again.snapshot.autoUpdateCheck, false);
  // A release may add shortcut actions (the palette); they join the map, and every stored accelerator stays.
  // v13 also takes Ctrl+Shift+T away from the thinking toggle; a browser needs it.
  for (const [action, accelerator] of Object.entries(stored.shortcuts)) assert.equal(loaded.snapshot.shortcuts[action], action === "toggleThinking" ? null : accelerator, action);
  const changed = Object.keys(stored).filter((key) => key !== "shortcuts" && JSON.stringify(stored[key]) !== JSON.stringify(loaded.snapshot[key]));
  assert.deepEqual(changed.sort(), ["autoUpdateCheck", "version"]);
});

test("an upgrader with no stored theme keeps the cybercat pet", (t) => {
  const { dir } = profile(t);
  const file = path.join(dir, "clawd-prefs.json");
  const stored = JSON.parse(fs.readFileSync(file, "utf8"));
  delete stored.theme;
  fs.writeFileSync(file, JSON.stringify(stored));
  assert.equal(prefs.load(file).snapshot.theme, "cybercat");
});

test("every Nyx 1.0 pref key exists in the schema at its master-plan default", (t) => {
  const { dir } = profile(t);
  const defaults = { nyxUiChat: true, nyxProfile: "balanced", nyxLowResource: false, nyxPersonality: "companion", nyxHistoryDays: 30 };
  const loaded = prefs.load(path.join(dir, "clawd-prefs.json")).snapshot;
  for (const [key, value] of Object.entries(defaults)) {
    assert.ok(prefs.SCHEMA[key], key + " is in the schema");
    assert.deepEqual(prefs.SCHEMA[key].default, value, key + " default");
    assert.deepEqual(loaded[key], value, key + " after loading 0.19.2 prefs");
  }
});

test("the onboarding sentinel stays complete at the current onboarding version", (t) => {
  const { dir } = profile(t);
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "minicpm-onboarding.js"), "utf8");
  const match = /const CURRENT_VERSION = (\d+);/.exec(source);
  assert.ok(match, "src/minicpm-onboarding.js declares CURRENT_VERSION");
  const sentinel = JSON.parse(fs.readFileSync(path.join(dir, "minicpm-onboarding.json"), "utf8"));
  assert.equal(sentinel.complete, true);
  // Upgraders skip onboarding v2, so the version must not be bumped without a migration of this sentinel.
  assert.ok(sentinel.version >= Number(match[1]), "bumping onboarding CURRENT_VERSION would reopen onboarding for every 0.19.2 profile");
});

test("the builder refuses a folder that is not empty and the real Nyx profile", (t) => {
  const dir = tempDir(t);
  fs.writeFileSync(path.join(dir, "keep.txt"), "x");
  assert.throws(() => buildFixtureProfile({ dir }), /not empty/);
  assert.equal(fs.readdirSync(dir).join(), "keep.txt");
  if (process.env.APPDATA) {
    const real = path.join(process.env.APPDATA, "nyx", "nyx-fixture-test");
    assert.throws(() => buildFixtureProfile({ dir: real }), /real Nyx profile/);
    assert.equal(fs.existsSync(real), false);
  }
});

test("make-fixture-profile.cjs --fake-codec writes a profile and refuses to reuse the folder", (t) => {
  const out = path.join(tempDir(t), "profile");
  const run = () => spawnSync(process.execPath, [SCRIPT, "--out", out, "--fake-codec"], { encoding: "utf8" });
  const first = run();
  assert.equal(first.status, 0, first.stdout + first.stderr);
  assert.deepEqual(fs.readdirSync(out).sort(), ["clawd-prefs.json", "minicpm-onboarding.json", "nyx-memory.dat"]);
  assert.equal(createStore({ dir: out, safeStorage: FAKE_SAFE_STORAGE, windows: false }).read().notes.length, 12);
  assert.equal(run().status, 1);
  assert.equal(spawnSync(process.execPath, [SCRIPT], { encoding: "utf8" }).status, 1);
});
