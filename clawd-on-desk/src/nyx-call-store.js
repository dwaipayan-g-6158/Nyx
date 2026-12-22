"use strict";

// One encrypted file per call under <userData>/nyx-calls/: <id>.dat (the CallRecord), index.dat
// (an encrypted CallSummary list, since titles are sensitive) and audio/<id>/ for the WAVs, which
// are the only plaintext and live only until transcription. Nothing touches disk in create().
const path = require("node:path");
const crypto = require("node:crypto");
const { createVault } = require("./nyx-vault");
const { redactResult } = require("./nyx-call-redact");

const PREFIX = "encrypted:call:v1:";
const MAX_CALL_BYTES = 4_000_000;
// memoryCodec checks the limit against the plaintext on seal and against the base64 ciphertext
// on open, so the limit must cover the base64 of a sealed MAX_CALL_BYTES record (about 4/3 of it).
const CALL_VAULT_LIMIT = 6_000_000;
const ID_RE = /^c-[0-9a-f-]{36}$/;
const INDEX_FILE = "index.dat";
const DAY_MS = 86400000;
const BRIEF_FIELDS = ["items", "metrics", "summary", "email", "transcript", "dropped", "timings", "engine"];

function checkId(id) {
  if (typeof id !== "string" || !ID_RE.test(id)) throw new Error("invalid call id");
  return id;
}

function summaryOf(r) {
  const s = {
    id: r.id,
    status: r.status,
    app: r.app,
    title: r.title,
    mode: r.mode,
    startedAt: r.startedAt,
    durationMs: r.durationMs || 0,
    commitments: r.brief && Array.isArray(r.brief.items) ? r.brief.items.filter((i) => i && i.kind === "commitment").length : 0,
  };
  if (r.partial) s.partial = r.partial;
  return s;
}

function create({ dir, safeStorage, windows, fs = require("node:fs"), now = Date.now, newId = () => "c-" + crypto.randomUUID() }) {
  const vaults = new Map();

  function vaultFor(name) {
    if (!vaults.has(name)) vaults.set(name, createVault(dir, safeStorage, windows, { file: name, prefix: PREFIX, limit: CALL_VAULT_LIMIT }));
    return vaults.get(name);
  }

  function readJson(name) {
    const vault = vaultFor(name);
    const stored = vault("load");
    if (stored === false) return null;
    if (!stored.startsWith(PREFIX)) throw new Error("call file is not encrypted");
    return JSON.parse(vault("open", stored.slice(PREFIX.length)));
  }

  function writeJson(name, value) {
    const json = JSON.stringify(value);
    if (Buffer.byteLength(json, "utf8") > MAX_CALL_BYTES) throw new Error("call record too large");
    fs.mkdirSync(dir, { recursive: true });
    const vault = vaultFor(name);
    vault("commit", PREFIX + vault("seal", json));
  }

  function readIndex() {
    const list = readJson(INDEX_FILE);
    return Array.isArray(list) ? list : [];
  }

  function writeIndex(list) {
    writeJson(INDEX_FILE, list.slice().sort((a, b) => b.startedAt - a.startedAt));
  }

  function save(record) {
    writeJson(record.id + ".dat", record);
    writeIndex(readIndex().filter((s) => s.id !== record.id).concat(summaryOf(record)));
    return record;
  }

  function get(id) {
    checkId(id);
    return readJson(id + ".dat");
  }

  function audioDir(id) {
    return path.join(dir, "audio", checkId(id));
  }

  function removeAudio(id) {
    fs.rmSync(audioDir(id), { recursive: true, force: true });
  }

  function dropFiles(id) {
    fs.rmSync(path.join(dir, id + ".dat"), { force: true });
    fs.rmSync(path.join(dir, id + ".dat.tmp"), { force: true });
    removeAudio(id);
    vaults.delete(id + ".dat");
  }

  function update(id, mutator) {
    const current = get(id);
    if (!current) throw new Error("unknown call");
    const next = mutator(current);
    if (!next || next.id !== current.id) throw new Error("call update must keep the id");
    return save(next);
  }

  function pickBrief(result) {
    const brief = {};
    for (const k of BRIEF_FIELDS) if (result && result[k] !== undefined) brief[k] = result[k];
    return brief;
  }

  function saveBrief(id, result, { mode, key } = {}) {
    const current = get(id);
    if (!current) throw new Error("unknown call");
    const brief = mode === "redacted" ? redactResult(result, key) : pickBrief(result);
    let record = { ...current, status: "done", brief };
    delete record.error;
    const fits = (r) => Buffer.byteLength(JSON.stringify(r), "utf8") <= MAX_CALL_BYTES;
    if (!fits(record)) record = { ...record, brief: { ...brief, transcript: [], transcriptDropped: true } };
    return save(record);
  }

  return {
    begin(meta) {
      const id = checkId(newId());
      return save({
        id,
        v: 1,
        status: "recording",
        app: meta.app,
        title: meta.title || "",
        mode: meta.mode,
        startedAt: now(),
        consent: meta.consent,
        taskIds: {},
      });
    },
    update,
    get,
    list: () => readIndex(),
    saveBrief,
    remove(id) {
      checkId(id);
      dropFiles(id);
      writeIndex(readIndex().filter((s) => s.id !== id));
    },
    removeAll() {
      vaults.clear();
      if (!fs.existsSync(dir)) return;
      for (const name of fs.readdirSync(dir)) {
        if (name === "audio" || /\.dat(\.tmp)?$/.test(name)) fs.rmSync(path.join(dir, name), { recursive: true, force: true });
      }
    },
    purge(days) {
      const cutoff = now() - days * DAY_MS;
      const index = readIndex();
      const gone = index.filter((s) => s.startedAt < cutoff).map((s) => s.id);
      if (gone.length === 0) return [];
      for (const id of gone) dropFiles(id);
      writeIndex(index.filter((s) => !gone.includes(s.id)));
      return gone;
    },
    audioDir,
    removeAudio,
    inState(...statuses) {
      return readIndex().filter((s) => statuses.includes(s.status)).map((s) => get(s.id)).filter(Boolean);
    },
  };
}

module.exports = { create, PREFIX, MAX_CALL_BYTES, CALL_VAULT_LIMIT };
