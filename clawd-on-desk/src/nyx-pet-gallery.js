"use strict";

// Petdex gallery backend (plan B Task 9). Nothing touches the network until
// the owner clicks in the gallery: list() fetches the manifest, preview()
// one spritesheet, install() hands the pet's zip to codex-pet-main. Every
// URL must be https on the Petdex asset host, goes through the importer's
// guarded downloader, and each download has a total deadline (the importer's
// own timeout only covers an idle socket).

const { normalizeRemotePetUrl } = require("./codex-pet-importer");

const MANIFEST_URL = "https://petdex.dev/api/manifest";
const ASSET_HOST = "assets.petdex.dev";
const MAX_MANIFEST_BYTES = 8 * 1024 * 1024;
const MAX_PREVIEW_BYTES = 16 * 1024 * 1024;
const DEADLINE_MS = 20000;
const CACHE_MS = 600000;
const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 60;
const MAX_TEXT = 100;

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,99}$/;

function text(value, fallback) {
  const s = typeof value === "string" ? value.trim() : "";
  return (s || fallback || "").slice(0, MAX_TEXT);
}

// Returns the normalized href when url is https on the asset host, else null.
function assetUrl(raw, { zip = false } = {}) {
  if (typeof raw !== "string") return null;
  let url;
  try {
    url = normalizeRemotePetUrl(raw);
  } catch {
    return null;
  }
  if (url.hostname !== ASSET_HOST || url.port) return null;
  if (zip && !url.pathname.toLowerCase().endsWith(".zip")) return null;
  return url.href;
}

function parsePetdexManifest(json) {
  const out = { generatedAt: "", total: 0, pets: [] };
  if (!json || typeof json !== "object") return out;
  out.generatedAt = typeof json.generatedAt === "string" ? json.generatedAt : "";
  out.total = Number.isFinite(json.total) ? json.total : 0;
  if (!Array.isArray(json.pets)) return out;
  for (const entry of json.pets) {
    if (!entry || typeof entry !== "object") continue;
    if (typeof entry.slug !== "string" || !SLUG_RE.test(entry.slug)) continue;
    const zipUrl = assetUrl(entry.zipUrl, { zip: true });
    if (!zipUrl) continue;
    out.pets.push({
      slug: entry.slug,
      displayName: text(entry.displayName, entry.slug),
      kind: text(entry.kind, ""),
      submittedBy: text(entry.submittedBy, ""),
      zipUrl,
      spritesheetUrl: assetUrl(entry.spritesheetUrl),
      atlasVersion: Number(entry.spriteVersionNumber) === 2 ? 2 : 1,
    });
  }
  return out;
}

function createPetGallery(options = {}) {
  const download = options.download;
  const importFromUrl = options.importFromUrl;
  const now = options.now || Date.now;
  const setTimeoutFn = options.setTimeoutFn || setTimeout;
  const clearTimeoutFn = options.clearTimeoutFn || clearTimeout;
  // Optional { get(url) -> Buffer|null, put(url, buffer) }: spritesheets seen before load from disk.
  const sheetCache = options.sheetCache || null;

  let cache = null; // { at, manifest }
  let inflight = null;

  function withDeadline(promise, label) {
    return new Promise((resolve, reject) => {
      const timer = setTimeoutFn(() => reject(new Error(`${label} timed out after ${DEADLINE_MS / 1000} s`)), DEADLINE_MS);
      Promise.resolve(promise).then(
        (value) => { clearTimeoutFn(timer); resolve(value); },
        (err) => { clearTimeoutFn(timer); reject(err); }
      );
    });
  }

  async function fetchCapped(url, maxBytes, label) {
    const buffer = await withDeadline(download(url, { maxBytes, timeoutMs: DEADLINE_MS }), label);
    if (!buffer || buffer.length > maxBytes) throw new Error(`${label} exceeds ${maxBytes} bytes`);
    return buffer;
  }

  async function loadManifest(refresh) {
    if (!refresh && cache && now() - cache.at < CACHE_MS) return cache.manifest;
    if (inflight) return inflight;
    inflight = (async () => {
      const buffer = await fetchCapped(MANIFEST_URL, MAX_MANIFEST_BYTES, "Petdex manifest");
      let json;
      try {
        json = JSON.parse(buffer.toString("utf8"));
      } catch (err) {
        throw new Error(`Petdex manifest is not JSON: ${err.message}`);
      }
      const manifest = parsePetdexManifest(json);
      cache = { at: now(), manifest };
      return manifest;
    })();
    try {
      return await inflight;
    } finally {
      inflight = null;
    }
  }

  async function findPet(slug) {
    const manifest = await loadManifest(false);
    const pet = manifest.pets.find((p) => p.slug === slug);
    if (!pet) throw new Error(`unknown pet: ${slug}`);
    return pet;
  }

  async function list({ query, offset, limit, refresh } = {}) {
    const manifest = await loadManifest(!!refresh);
    const q = typeof query === "string" ? query.trim().toLowerCase() : "";
    const matches = q
      ? manifest.pets.filter((p) => (
        p.slug.includes(q) || p.displayName.toLowerCase().includes(q) || p.submittedBy.toLowerCase().includes(q)
      ))
      : manifest.pets;
    const start = Number.isInteger(offset) && offset > 0 ? offset : 0;
    const size = Math.min(MAX_LIMIT, Number.isInteger(limit) && limit > 0 ? limit : DEFAULT_LIMIT);
    return {
      generatedAt: manifest.generatedAt,
      total: matches.length,
      offset: start,
      limit: size,
      pets: matches.slice(start, start + size),
    };
  }

  async function preview(slug) {
    const pet = await findPet(slug);
    const url = assetUrl(pet.spritesheetUrl);
    if (!url) throw new Error(`pet ${slug} has no previewable spritesheet`);
    let buffer = null;
    try { buffer = sheetCache ? sheetCache.get(url) : null; } catch { buffer = null; }
    if (!buffer) {
      buffer = await fetchCapped(url, MAX_PREVIEW_BYTES, "Pet preview");
      try { if (sheetCache) sheetCache.put(url, buffer); } catch { /* a cache miss next time */ }
    }
    const mime = url.toLowerCase().endsWith(".png") ? "image/png" : "image/webp";
    return { dataUrl: `data:${mime};base64,${buffer.toString("base64")}` };
  }

  async function install(slug) {
    try {
      const pet = await findPet(slug);
      const url = assetUrl(pet.zipUrl, { zip: true });
      if (!url) throw new Error(`pet ${slug} has no installable package`);
      // The importer downloads the zip through this fetchBuffer, so the
      // download (not the install that follows it) has the total deadline.
      const fetchBuffer = (href, opts = {}) => withDeadline(
        download(href, { maxBytes: opts.maxBytes, timeoutMs: DEADLINE_MS }),
        "Pet download"
      );
      return await importFromUrl(url, { fetchBuffer });
    } catch (err) {
      return { status: "error", message: (err && err.message) || String(err) };
    }
  }

  return { list, preview, install };
}

// Spritesheets on disk under dir, keyed by a hash of their URL; at most maxFiles,
// the oldest dropped first.
function createSheetCache({ dir, maxFiles = 90, fs = require("fs"), path = require("path"), crypto = require("crypto") } = {}) {
  if (!dir) return null;
  const fileFor = (url) => path.join(dir, crypto.createHash("sha256").update(url).digest("hex").slice(0, 32) + ".bin");
  function prune() {
    let entries;
    try {
      entries = fs.readdirSync(dir).filter((n) => n.endsWith(".bin")).map((n) => {
        const full = path.join(dir, n);
        return { full, at: fs.statSync(full).mtimeMs };
      });
    } catch {
      return;
    }
    if (entries.length <= maxFiles) return;
    entries.sort((a, b) => a.at - b.at);
    for (const e of entries.slice(0, entries.length - maxFiles)) {
      try { fs.unlinkSync(e.full); } catch {}
    }
  }
  return {
    get(url) {
      const file = fileFor(url);
      if (!fs.existsSync(file)) return null;
      const buffer = fs.readFileSync(file);
      if (!buffer.length || buffer.length > MAX_PREVIEW_BYTES) return null;
      return buffer;
    },
    put(url, buffer) {
      if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > MAX_PREVIEW_BYTES) return;
      fs.mkdirSync(dir, { recursive: true });
      const file = fileFor(url);
      fs.writeFileSync(file + ".tmp", buffer);
      fs.renameSync(file + ".tmp", file);
      prune();
    },
  };
}

module.exports = {
  createSheetCache,
  MANIFEST_URL,
  ASSET_HOST,
  MAX_MANIFEST_BYTES,
  MAX_PREVIEW_BYTES,
  DEADLINE_MS,
  CACHE_MS,
  parsePetdexManifest,
  createPetGallery,
};
