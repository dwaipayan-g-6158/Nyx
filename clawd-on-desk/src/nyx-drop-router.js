"use strict";

// Pet drop routing (plan B Task 5). A dropped folder keeps opening a terminal
// there (#459); dropped files go to the dropcard surface with a kind per
// file. The size limit matches minicpm-sidecar/gateway/documents.py.

const path = require("path");

const MAX_DROP_BYTES = 10 * 1024 * 1024;
const MAX_DROP_FILES = 5;

const KIND_BY_EXT = Object.freeze({
  ".pdf": "document",
  ".docx": "document",
  ".txt": "document",
  ".md": "document",
  ".xlsx": "spreadsheet",
  ".csv": "spreadsheet",
  ".png": "image",
  ".jpg": "image",
  ".jpeg": "image",
  ".bmp": "image",
});

function kindForExt(ext) {
  return KIND_BY_EXT[ext] || "unsupported";
}

async function safeStat(statFn, p) {
  try {
    return await statFn(p);
  } catch {
    return null;
  }
}

async function classifyDrop(paths, statFn) {
  if (!Array.isArray(paths)) return null;
  const candidates = paths.filter((p) => typeof p === "string" && p.length > 0);
  const stats = await Promise.all(candidates.map((p) => safeStat(statFn, p)));
  const files = [];
  let firstDir = null;
  candidates.forEach((p, i) => {
    const st = stats[i];
    if (!st) return;
    if (st.isDirectory()) {
      if (firstDir === null) firstDir = p;
      return;
    }
    if (files.length >= MAX_DROP_FILES) return;
    const name = path.win32.basename(p);
    const ext = path.extname(name).toLowerCase();
    const sizeBytes = Number(st.size) || 0;
    files.push({ path: p, name, ext, kind: kindForExt(ext), sizeBytes, tooLarge: sizeBytes > MAX_DROP_BYTES });
  });
  if (files.length > 0) return { kind: "dropcard", files };
  if (firstDir !== null) return { kind: "terminal", dir: firstDir };
  return null;
}

function createDropStore() {
  let pending = [];
  return {
    put(files) {
      pending = Array.isArray(files) ? files.slice() : [];
    },
    take() {
      const out = pending;
      pending = [];
      return out;
    },
  };
}

module.exports = {
  MAX_DROP_BYTES,
  MAX_DROP_FILES,
  KIND_BY_EXT,
  kindForExt,
  classifyDrop,
  createDropStore,
};
