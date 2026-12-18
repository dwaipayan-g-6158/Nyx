"use strict";

// Encrypted Anthropic API key (<userData>/nyx-cloud.dat), kept apart from the memory
// store so removing the key never touches memory. Same vault as nyx-store.js. The key is
// never logged, and no error thrown here quotes it.

const nodeFs = require("node:fs");
const path = require("node:path");
const { createVault } = require("./nyx-vault");

const KEY_FILE = "nyx-cloud.dat";
const KEY_PREFIX = "encrypted:cloud:v1:";
const KEY_MIN = 20;
const KEY_MAX = 300;

// What may be saved and sent to Anthropic: non-space printable ASCII after the prefix, so a pasted password, another
// token or text with a space, newline or non-ASCII letter in it is refused. The caller has already trimmed it.
// The gateway applies the same rule (minicpm-sidecar/gateway/server.py).
const isValidKey = value => typeof value === "string" && value.length >= KEY_MIN && value.length <= KEY_MAX && /^sk-ant-[\x21-\x7e]+$/.test(value);

// What get() still reads: the looser rule earlier builds saved with, so a stored key never becomes unreadable.
const isStoredKey = value => typeof value === "string" && value.length >= KEY_MIN && value.length <= KEY_MAX && /^sk-ant-\S+$/.test(value);

function createCloudKey({ dir, safeStorage, windows = process.platform === "win32", fs = nodeFs }) {
  const vault = createVault(dir, safeStorage, windows, { file: KEY_FILE, prefix: KEY_PREFIX });

  function get() {
    try {
      const saved = vault("load");
      if (saved === false || !saved.startsWith(KEY_PREFIX)) return null;
      const key = vault("open", saved.slice(KEY_PREFIX.length));
      return isStoredKey(key) ? key : null;
    } catch {
      return null;
    }
  }

  function set(key) {
    const value = typeof key === "string" ? key.trim() : "";
    if (!isValidKey(value)) throw new Error("Not a valid Anthropic API key");
    vault("commit", KEY_PREFIX + vault("seal", value));
  }

  function clear() {
    fs.rmSync(path.join(dir, KEY_FILE), { force: true });
  }

  function hint() {
    return get()?.slice(-4) ?? null;
  }

  return { get, set, clear, hint };
}

module.exports = { createCloudKey, isValidKey, KEY_FILE, KEY_PREFIX };
