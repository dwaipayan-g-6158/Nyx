"use strict";

// The screen snip that belongs to a saved conversation, kept for three days so the chat can show it
// and send it to Claude again when the conversation is reopened. One encrypted file per conversation under
// <userData>/nyx-snips/<conversation id>.dat, sealed the way the chat store and the call store are
// (src/nyx-vault.js). It is not part of nyx-store.dat: that document is one JSON text capped at a million
// characters and rewritten whole on every save, which a picture would break.
//
// A snip lives three days from the moment it was captured (SNIP_TTL_MS). It is deleted when it expires, when its
// conversation is removed (sweep with the chat store's live ids), when the owner removes it from the chat, and
// when all memory is cleared. Nothing is created on disk until the first save, and nothing here is logged.
const path = require("node:path");
const { createVault } = require("./nyx-vault");

const PREFIX = "encrypted:snip:v1:";
const DAY_MS = 86400000;
const SNIP_TTL_MS = 3 * DAY_MS;
// About 5 MB of image, the limit the Claude API puts on one picture. The gateway applies the same cap.
const MAX_IMAGE_BASE64_CHARS = 7_000_000;
const MAX_TEXT_CHARS = 20000;
const MAX_THUMB_CHARS = 100000;
const MAX_EDGE = 10000;
// memoryCodec checks its limit against the plaintext on seal and against the base64 ciphertext on open,
// so the limit covers base64 of the largest record (a picture of MAX_IMAGE_BASE64_CHARS plus its text).
const SNIP_VAULT_LIMIT = 12_000_000;
const ID_RE = /^[A-Za-z0-9_-]{1,100}$/;
const DEVICE_NAMES = /^(con|prn|aux|nul|com\d|lpt\d)$/i;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const IMAGE_TYPES = new Set(["image/png", "image/jpeg"]);

function checkId(id) {
  if (typeof id !== "string" || !ID_RE.test(id) || DEVICE_NAMES.test(id)) throw new Error("invalid conversation id");
  return id;
}

function bad(what) {
  throw new Error("invalid snip: " + what);
}

function cleanImage(image) {
  if (image === undefined) return undefined;
  if (!image || typeof image !== "object") bad("image");
  if (!IMAGE_TYPES.has(image.mediaType)) bad("image type");
  const { data, width, height } = image;
  if (typeof data !== "string" || data.length < 4 || data.length > MAX_IMAGE_BASE64_CHARS || !BASE64.test(data)) bad("image data");
  for (const edge of [width, height]) if (!Number.isInteger(edge) || edge < 1 || edge > MAX_EDGE) bad("image size");
  return { mediaType: image.mediaType, data, width, height };
}

function create({ dir, safeStorage, windows, fs = require("node:fs"), now = Date.now, liveIds = null }) {
  const vaults = new Map();

  function vaultFor(id) {
    if (!vaults.has(id)) vaults.set(id, createVault(dir, safeStorage, windows, { file: id + ".dat", prefix: PREFIX, limit: SNIP_VAULT_LIMIT }));
    return vaults.get(id);
  }

  function drop(id) {
    fs.rmSync(path.join(dir, id + ".dat"), { force: true });
    fs.rmSync(path.join(dir, id + ".dat.tmp"), { force: true });
    vaults.delete(id);
  }

  function names() {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter(name => name.endsWith(".dat")).map(name => name.slice(0, -4)).filter(id => ID_RE.test(id));
  }

  // Deletes snips older than the limit (judged by the file's age, so nothing is decrypted) and, when the ids of the
  // saved conversations are known, snips whose conversation is gone. `keep` is never deleted. Returns the ids removed.
  function sweep(live = null, keep = null) {
    const removed = [];
    for (const id of names()) {
      if (id === keep) continue;
      let gone = !!live && !live.has(id);
      if (!gone) {
        try { gone = now() - fs.statSync(path.join(dir, id + ".dat")).mtimeMs >= SNIP_TTL_MS; } catch { gone = false; }
      }
      if (gone) {
        drop(id);
        removed.push(id);
      }
    }
    return removed;
  }

  // The model reads about 3,000 characters of a snip, so a longer screen read is cut, not refused. A cut through a surrogate pair drops its first half.
  function cutText(text) {
    if (text.length <= MAX_TEXT_CHARS) return text;
    const code = text.charCodeAt(MAX_TEXT_CHARS - 1);
    return text.slice(0, code >= 0xd800 && code <= 0xdbff ? MAX_TEXT_CHARS - 1 : MAX_TEXT_CHARS);
  }

  function liveSet() {
    if (typeof liveIds !== "function") return null;
    try {
      const ids = liveIds();
      return ids instanceof Set ? ids : null;
    } catch {
      return null;
    }
  }

  return {
    save(id, snip) {
      checkId(id);
      if (!snip || typeof snip !== "object") bad("snip");
      if (typeof snip.text !== "string") bad("text");
      if (typeof snip.thumb !== "string" || snip.thumb.length > MAX_THUMB_CHARS) bad("thumb");
      const image = cleanImage(snip.image);
      const at = now();
      const capturedAt = Number.isFinite(snip.capturedAt) && snip.capturedAt <= at ? snip.capturedAt : at;
      const record = { v: 1, text: cutText(snip.text), thumb: snip.thumb, capturedAt, ...(image ? { image } : {}) };
      fs.mkdirSync(dir, { recursive: true });
      const vault = vaultFor(id);
      vault("commit", PREFIX + vault("seal", JSON.stringify(record)));
      sweep(liveSet(), id);
      return true;
    },

    // The snip, or null when there is none, it expired, or its file cannot be read (such a file is removed).
    load(id) {
      checkId(id);
      const vault = vaultFor(id);
      let stored;
      try { stored = vault("load"); } catch { return null; }
      if (stored === false) return null;
      let record;
      try {
        if (typeof stored !== "string" || !stored.startsWith(PREFIX)) throw new Error("not a snip file");
        record = JSON.parse(vault("open", stored.slice(PREFIX.length)));
        if (!record || typeof record.text !== "string" || typeof record.thumb !== "string" || !Number.isFinite(record.capturedAt)) throw new Error("not a snip");
      } catch {
        drop(id);
        return null;
      }
      if (now() - record.capturedAt >= SNIP_TTL_MS) {
        drop(id);
        return null;
      }
      return { text: record.text, thumb: record.thumb, capturedAt: record.capturedAt, ...(record.image ? { image: record.image } : {}) };
    },

    remove(id) {
      checkId(id);
      drop(id);
      return true;
    },

    sweep: (live = null) => sweep(live instanceof Set ? live : liveSet()),

    clear() {
      for (const id of names()) drop(id);
      vaults.clear();
      return true;
    },
  };
}

// The ids of the saved chats, read from the chat store (anything with read()). An unreadable store reads as an empty
// one, which must never make every snip look orphaned, so it throws and the sweep skips the orphan check.
function liveConversationIds(chatStore) {
  return () => {
    const doc = chatStore.read();
    if (doc.meta && doc.meta.storeError) throw new Error("the chat store is unreadable");
    return new Set(doc.conversations.map((c) => c.id));
  };
}

module.exports = { createSnipStore: create, liveConversationIds, SNIP_TTL_MS, MAX_IMAGE_BASE64_CHARS, PREFIX };
