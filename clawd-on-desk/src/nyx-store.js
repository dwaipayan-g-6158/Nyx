"use strict";

// Encrypted v3 document store (<userData>/nyx-store.dat). The first open copies
// the v2 vault in; nyx-memory.dat is only ever read, never written.

const fs = require("node:fs");
const path = require("node:path");
const { createVault } = require("./nyx-vault");
const { emptyDoc, validateDoc, pruneDoc, LIMIT } = require("./nyx-store-ops");

const FILE = "nyx-store.dat";
const PREFIX = "encrypted:v3:";
const MAX_CHARS = 1000000;
// The vault checks its limit against the plaintext on seal and against the
// base64 ciphertext on open, so it must fit base64 of worst-case UTF-8
// (3 bytes per character) plus encryption overhead. The 1,000,000-character
// document cap is enforced here, on the JSON.
const VAULT_LIMIT = 4100000;
const DAY = 86400000;

function reason(err) {
  const text = String(err?.message || err || "unknown error");
  return text === "Secure storage unavailable" ? "encryption unavailable" : text;
}

// JSON.parse errors quote the input, which here is decrypted memory: never pass them on.
function parse(text, what) {
  try { return JSON.parse(text); }
  catch { throw new Error(`${what} is not valid JSON`); }
}

function createStore({ dir, safeStorage, windows = process.platform === "win32", now = Date.now }) {
  const vault = createVault(dir, safeStorage, windows, { file: FILE, prefix: PREFIX, limit: VAULT_LIMIT });
  let cache = null;
  // "migrate" while the cached document came from a migration and nothing is on disk yet.
  let source = null;
  let retried = false;
  const clone = doc => JSON.parse(JSON.stringify(doc));

  function migrate() {
    const doc = emptyDoc();
    try {
      const v2 = createVault(dir, safeStorage, windows);
      const saved = v2("load");
      if (saved === false) return doc;
      if (typeof saved !== "string" || !saved.startsWith("encrypted:v2:")) throw new Error("v2 vault is not encrypted Nyx memory");
      const data = parse(v2("open", saved.slice("encrypted:v2:".length)), "v2 vault");
      if (!Array.isArray(data?.notes) || !Array.isArray(data.recent) || typeof data.recall !== "boolean") throw new Error("v2 vault has an unexpected shape");
      const at = now();
      const notes = data.notes.filter(n => typeof n === "string" && n.trim()).slice(0, 200);
      const messages = data.recent
        .filter(m => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string")
        .map(m => ({ role: m.role, content: m.content.slice(0, 8000), at }));
      return validateDoc({
        ...doc,
        notes: notes.map((n, i) => ({ id: `v2-note-${i}`, text: n.slice(0, 400), category: "general", tags: [], pinned: false, createdAt: at })),
        conversations: messages.length ? [{ id: "v2-recent", title: "Imported", pinned: false, createdAt: at, updatedAt: at, messages }] : [],
        settings: { ...doc.settings, recall: data.recall },
        meta: { migratedFrom: "v2", migratedAt: at },
      });
    } catch (err) {
      return { ...doc, meta: { migrationError: reason(err) } };
    }
  }

  // Adds imported items whose ids the document lacks; keeps the document's own data and settings.
  function merge(doc, imported) {
    const out = clone(doc);
    for (const name of ["notes", "conversations"]) {
      const ids = new Set(out[name].map(entry => entry.id));
      for (const entry of imported[name]) {
        if (out[name].length >= LIMIT) break;
        if (!ids.has(entry.id)) out[name].push(entry);
      }
    }
    const { migrationError, ...meta } = out.meta;
    out.meta = { ...meta, migratedFrom: "v2", migratedAt: imported.meta.migratedAt };
    return validateDoc(out);
  }

  // A failed migration is retried once per store (main.js creates one per process) while
  // nyx-memory.dat exists, so a transient failure never hides v2 data. Nothing is written
  // here: the next update persists the result.
  function retryMigration(doc) {
    if (retried || !doc.meta.migrationError || !fs.existsSync(path.join(dir, "nyx-memory.dat"))) return doc;
    retried = true;
    const imported = migrate();
    if (imported.meta.migrationError) return doc;
    if (source === "migrate") return imported;
    try { return merge(doc, imported); }
    catch { return doc; }
  }

  // Returns { doc, error }; error is set when nyx-store.dat exists but cannot be opened.
  function load() {
    if (cache) {
      cache = retryMigration(cache);
      return { doc: cache };
    }
    let saved;
    try {
      saved = vault("load");
      if (saved === false) {
        cache = migrate();
        source = "migrate";
        return { doc: cache };
      }
      if (!saved.startsWith(PREFIX)) throw new Error("not an encrypted Nyx store");
      cache = validateDoc(parse(vault("open", saved.slice(PREFIX.length)), "Nyx store"));
      source = "file";
      cache = retryMigration(cache);
      return { doc: cache };
    } catch (err) {
      // Not cached: the next read retries, and update refuses to overwrite.
      return { doc: { ...emptyDoc(), meta: { storeError: reason(err) } }, error: reason(err) };
    }
  }

  function read() {
    try { return clone(load().doc); }
    catch (err) { return { ...emptyDoc(), meta: { storeError: reason(err) } }; }
  }

  function prune(doc) {
    const cutoff = now() - doc.settings.historyDays * DAY;
    return pruneDoc({
      ...doc,
      conversations: doc.conversations.map(c => c.pinned ? c : { ...c, messages: c.messages.filter(m => m.at >= cutoff) }),
    }, now());
  }

  function update(mutator) {
    const current = load();
    if (current.error) throw new Error(`Nyx store is unreadable (${current.error}); refusing to overwrite it`);
    const next = prune(validateDoc(mutator(clone(current.doc))));
    const text = JSON.stringify(next);
    if (text.length > MAX_CHARS) throw new Error(`Nyx store too large (${text.length} characters)`);
    try {
      if (vault("commit", PREFIX + vault("seal", text)) !== true) throw new Error("commit failed");
    } catch (err) {
      throw new Error(reason(err));
    }
    cache = next;
    source = "file";
    return clone(next);
  }

  function exportJson() {
    const current = load();
    if (current.error) throw new Error(`Nyx store is unreadable (${current.error}); nothing to export`);
    return JSON.stringify(clone(current.doc), null, 2);
  }

  function importJson(text) {
    const doc = validateDoc(parse(text, "Import"));
    return update(() => doc);
  }

  return { read, update, exportJson, importJson };
}

module.exports = { createStore };
