"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createCloudKey, isValidKey, KEY_FILE, KEY_PREFIX } = require("../src/nyx-cloud-key");
const { createVault } = require("../src/nyx-vault");

const fake = { isEncryptionAvailable: () => true, getSelectedStorageBackend: () => "dpapi", encryptString: s => Buffer.from("E:" + s), decryptString: b => b.toString().slice(2) };
const locked = { ...fake, isEncryptionAvailable: () => false };
const KEY = "sk-ant-api03-AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-ab12";

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-cloud-key-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const open = (dir, safeStorage = fake) => createCloudKey({ dir, safeStorage, windows: false });
const keyFile = dir => path.join(dir, KEY_FILE);

test("uses the documented file name and prefix", () => {
  assert.equal(KEY_FILE, "nyx-cloud.dat");
  assert.equal(KEY_PREFIX, "encrypted:cloud:v1:");
});

test("with no file get and hint are null and nothing is created", t => {
  const dir = tempDir(t);
  const key = open(dir);
  assert.equal(key.get(), null);
  assert.equal(key.hint(), null);
  assert.deepEqual(fs.readdirSync(dir), []);
});

test("set then get round-trips, also from a fresh instance", t => {
  const dir = tempDir(t);
  open(dir).set(KEY);
  assert.equal(open(dir).get(), KEY);
});

test("the file holds the encrypted prefix and no readable key", t => {
  const dir = tempDir(t);
  open(dir).set(KEY);
  const text = fs.readFileSync(keyFile(dir), "utf8");
  assert.ok(text.startsWith(KEY_PREFIX));
  assert.equal(text.includes("sk-ant-"), false);
  assert.equal(text.includes(KEY), false);
  assert.deepEqual(fs.readdirSync(dir), [KEY_FILE], "no temp file is left behind");
});

test("hint is the last four characters", t => {
  const dir = tempDir(t);
  const key = open(dir);
  key.set(KEY);
  assert.equal(key.hint(), "ab12");
});

test("set trims surrounding whitespace and stores the trimmed key", t => {
  const dir = tempDir(t);
  const key = open(dir);
  key.set("  " + KEY + "\r\n");
  assert.equal(key.get(), KEY);
});

test("set replaces the previous key", t => {
  const dir = tempDir(t);
  const key = open(dir);
  const other = "sk-ant-api03-ZyXwVuTsRqPoNmLlKjIhGfEdCbA9876543210-cd34";
  key.set(KEY);
  key.set(other);
  assert.equal(key.get(), other);
  assert.equal(key.hint(), "cd34");
});

test("an invalid key throws without echoing it and writes nothing", t => {
  const dir = tempDir(t);
  const key = open(dir);
  const bad = [
    "not-a-key",
    "",
    "sk-ant-short",
    "sk-ant-" + "a".repeat(294),
    "sk-ant-api03-with whitespace inside-0123456789",
    "sk-ant-api03-with\ttab-inside-0123456789",
    "sk-other-api03-AbCdEfGhIjKlMnOpQrStUvWxYz0123456789",
    null,
    undefined,
    42,
    {},
  ];
  for (const value of bad) {
    assert.throws(() => key.set(value), err => {
      assert.ok(err instanceof Error);
      if (typeof value === "string" && value.trim()) {
        for (const part of value.trim().split(/\s+/)) assert.equal(err.message.includes(part), false, "message must not echo the key: " + err.message);
      }
      return true;
    }, String(value));
  }
  assert.deepEqual(fs.readdirSync(dir), []);
  assert.equal(key.get(), null);
});

// Each row is wrong for one reason only; the length is in range unless the row is about length.
const MISPASTED = {
  "a password": "hunter2",
  "an empty string": "",
  "19 characters": "sk-ant-" + "a".repeat(12),
  "301 characters": "sk-ant-" + "a".repeat(294),
  "a space inside": "sk-ant-api03-AAAAAAAAAA BBBBBBBBBB",
  "a newline inside": "sk-ant-api03-AAAAAAAAAA\nBBBBBBBBBB",
  "a tab inside": "sk-ant-api03-AAAAAAAAAA\tBBBBBBBBBB",
  "a non-ASCII letter": "sk-ant-api03-\u00e9AAAAAAAAAABBBBBBBBBB",
  "an upper-case prefix": "SK-ANT-api03-AAAAAAAAAABBBBBBBBBB",
  "another token": "ghp_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
};

test("isValidKey refuses a mis-pasted secret and accepts the shape of a key", () => {
  for (const [name, value] of Object.entries(MISPASTED)) assert.equal(isValidKey(value), false, name);
  for (const value of [null, undefined, 42, {}, []]) assert.equal(isValidKey(value), false, String(value));
  for (const value of [KEY, "sk-ant-" + "a".repeat(13), "sk-ant-" + "b".repeat(293), "sk-ant-api03-FAKE-~!#%^&*()_+=[]{}|;:,.<>?/"]) {
    assert.equal(isValidKey(value), true, value.length + " characters");
  }
});

test("set refuses every mis-pasted secret without echoing it and writes nothing", t => {
  const dir = tempDir(t);
  const key = open(dir);
  for (const [name, value] of Object.entries(MISPASTED)) {
    assert.throws(() => key.set(value), err => {
      for (const part of value.trim().split(/\s+/).filter(Boolean)) assert.equal(err.message.includes(part), false, name + ": " + err.message);
      return err instanceof Error;
    }, name);
  }
  assert.deepEqual(fs.readdirSync(dir), []);
});

test("get still reads a key an earlier build stored, even one the strict shape would refuse", t => {
  const dir = tempDir(t);
  const vault = createVault(dir, fake, false, { file: KEY_FILE, prefix: KEY_PREFIX });
  const earlier = "sk-ant-api03-caf\u00e9-stored-by-an-earlier-build";
  assert.equal(isValidKey(earlier), false, "the strict shape refuses it");
  for (const stored of [KEY, earlier]) {
    vault("commit", KEY_PREFIX + vault("seal", stored));
    assert.equal(open(dir).get(), stored);
  }
  assert.equal(open(dir).hint(), "uild");
});

test("an invalid key leaves the stored key untouched", t => {
  const dir = tempDir(t);
  const key = open(dir);
  key.set(KEY);
  assert.throws(() => key.set("not-a-key"));
  assert.equal(key.get(), KEY);
});

test("accepts the shortest and the longest valid key", t => {
  const dir = tempDir(t);
  const key = open(dir);
  const shortest = "sk-ant-" + "a".repeat(13);
  const longest = "sk-ant-" + "b".repeat(293);
  assert.equal(shortest.length, 20);
  assert.equal(longest.length, 300);
  key.set(shortest);
  assert.equal(key.get(), shortest);
  key.set(longest);
  assert.equal(key.get(), longest);
});

test("locked secure storage throws and creates no file", t => {
  const dir = tempDir(t);
  assert.throws(() => open(dir, locked).set(KEY), /Secure storage unavailable/);
  assert.deepEqual(fs.readdirSync(dir), []);
});

test("locked secure storage reads as no key without throwing", t => {
  const dir = tempDir(t);
  open(dir).set(KEY);
  const key = open(dir, locked);
  assert.equal(key.get(), null);
  assert.equal(key.hint(), null);
  assert.equal(fs.existsSync(keyFile(dir)), true, "a locked read never deletes the file");
});

test("clear removes the file", t => {
  const dir = tempDir(t);
  const key = open(dir);
  key.set(KEY);
  key.clear();
  assert.equal(fs.existsSync(keyFile(dir)), false);
  assert.equal(key.get(), null);
  assert.equal(key.hint(), null);
});

test("clear with no file does not throw", t => {
  const dir = tempDir(t);
  assert.doesNotThrow(() => open(dir).clear());
});

test("a corrupt file reads as no key without throwing", t => {
  const dir = tempDir(t);
  const key = open(dir);
  for (const content of ["garbage", "", KEY_PREFIX, KEY_PREFIX + "!!not base64!!", KEY_PREFIX + Buffer.from("E:something else").toString("base64"), "encrypted:v2:" + Buffer.from("E:nyx-memory-v2:" + KEY).toString("base64")]) {
    fs.writeFileSync(keyFile(dir), content);
    assert.equal(key.get(), null, JSON.stringify(content));
    assert.equal(key.hint(), null);
  }
});

test("a stored value that is not an API key reads as no key", t => {
  const dir = tempDir(t);
  fs.writeFileSync(keyFile(dir), KEY_PREFIX + Buffer.from("E:nyx-memory-v2:not-a-key").toString("base64"));
  assert.equal(open(dir).get(), null);
});

test("an unreadable path reads as no key without throwing", t => {
  const dir = tempDir(t);
  fs.mkdirSync(keyFile(dir));
  const key = open(dir);
  assert.equal(key.get(), null);
  assert.equal(key.hint(), null);
});

test("set after a corrupt file replaces it", t => {
  const dir = tempDir(t);
  fs.writeFileSync(keyFile(dir), "garbage");
  const key = open(dir);
  key.set(KEY);
  assert.equal(key.get(), KEY);
});
