"use strict";

// Image compare for capture.cjs --compare: pure functions, no browser.
//   compareImages(actual, baseline, { threshold, maxDiffRatio }) -> { status, width, height, diffPixels, diffRatio, diffPng }
//   evaluate({ manifest, shots, baselines, update }) decides every compare or update-baselines run.
// Only this module needs pngjs and pixelmatch; ready.cjs stays dependency-free.

const { PNG } = require("pngjs");
const pixelmatch = require("pixelmatch");
const { isSurfaceRendered } = require("./ready.cjs");

const DEFAULTS = { threshold: 0.1, maxDiffRatio: 0.002 };
const MANIFEST_KEY = /^surface-[a-z][a-z0-9-]*$/;
const SURFACE_ID = /^[a-z][a-z0-9-]*$/;

function decode(buffer) {
  try {
    return PNG.sync.read(buffer);
  } catch {
    return null;
  }
}

// Fail closed: anything that is not a decodable PNG, or that is not equal in size, reads as fully different.
function compareImages(actual, baseline, opts = {}) {
  const threshold = opts.threshold ?? DEFAULTS.threshold;
  const maxDiffRatio = opts.maxDiffRatio ?? DEFAULTS.maxDiffRatio;
  const a = decode(actual);
  const b = decode(baseline);
  if (!a || !b) return { status: "unreadable", width: a ? a.width : 0, height: a ? a.height : 0, diffPixels: 0, diffRatio: 1, diffPng: null };
  if (a.width !== b.width || a.height !== b.height) {
    return { status: "size-mismatch", width: a.width, height: a.height, diffPixels: a.width * a.height, diffRatio: 1, diffPng: null };
  }
  const { width, height } = a;
  const diff = new PNG({ width, height });
  const diffPixels = pixelmatch(a.data, b.data, diff.data, width, height, { threshold });
  const diffRatio = diffPixels / (width * height);
  const status = diffRatio > maxDiffRatio ? "diff" : "match";
  return { status, width, height, diffPixels, diffRatio, diffPng: status === "diff" ? PNG.sync.write(diff) : null };
}

// True for a uniform image and for bytes that are not a PNG (nothing worth keeping either way).
function isBlank(buffer) {
  const png = decode(buffer);
  if (!png) return true;
  const d = png.data;
  for (let i = 4; i < d.length; i += 4) {
    if (d[i] !== d[0] || d[i + 1] !== d[1] || d[i + 2] !== d[2] || d[i + 3] !== d[3]) return false;
  }
  return true;
}

// Key a window is compared under. Every nyx-ui surface is host.html with a different query,
// so the page title and file stem cannot tell them apart.
function surfaceKey(url) {
  const text = String(url || "");
  const [beforeHash] = text.split("#");
  const [pathPart, query = ""] = beforeHash.split("?");
  const last = pathPart.split("/").pop() || "";
  const stem = last.replace(/\.[^.]*$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (last === "host.html") {
    const id = new URLSearchParams(query).get("surface");
    if (id && SURFACE_ID.test(id)) return "surface-" + id;
  }
  return stem || "page";
}

// null when a baseline may be written from this screenshot.
function refusalReason(png, probe, expected) {
  const state = isSurfaceRendered(probe, expected);
  if (!state.ok) return state.reason;
  if (!decode(png)) return "unreadable image";
  if (isBlank(png)) return "image is blank";
  return null;
}

function planCompare(required, shots, baselines) {
  const shotSet = new Set(shots);
  const baselineSet = new Set(baselines);
  const requiredSet = new Set(required);
  return {
    missingShot: required.filter((key) => !shotSet.has(key)),
    missingBaseline: required.filter((key) => !baselineSet.has(key)),
    extraShots: shots.filter((key) => !requiredSet.has(key)),
  };
}

function validateManifest(manifest) {
  const fail = (why) => { throw new Error("invalid manifest: " + why); };
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) fail("not an object");
  if (manifest.version !== 1) fail("version must be 1");
  const surfaces = manifest.surfaces;
  if (!surfaces || typeof surfaces !== "object" || Array.isArray(surfaces)) fail("surfaces must be an object");
  const keys = Object.keys(surfaces);
  if (keys.length === 0) fail("no surfaces listed, so nothing would be compared");
  for (const key of keys) {
    if (!MANIFEST_KEY.test(key)) fail("key " + JSON.stringify(key) + " is not surface-<id>");
    const entry = surfaces[key];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) fail(key + " must be an object");
    for (const field of ["threshold", "maxDiffRatio"]) {
      if (entry[field] !== undefined && !(typeof entry[field] === "number" && entry[field] >= 0 && entry[field] <= 1)) {
        fail(key + "." + field + " must be a number from 0 to 1");
      }
    }
  }
  return manifest;
}

// shots: { [key]: { png, probe } } for every window found; baselines: { [key]: png } for those on disk.
// Returns { exitCode, lines, counts, writes: [{ key, png }], diffs: [{ key, png }] }; the caller does the file I/O.
function evaluate({ manifest, shots, baselines, update }) {
  const keys = Object.keys(validateManifest(manifest).surfaces);
  const counts = { match: 0, diff: 0, missing: 0, updated: 0, refused: 0 };
  const lines = [];
  const writes = [];
  const diffs = [];
  for (const key of keys) {
    const shot = shots[key];
    const surface = key.slice("surface-".length);
    if (!shot) {
      counts.missing++;
      lines.push("missing " + key + ": no window for surface " + surface);
      continue;
    }
    if (update) {
      const reason = refusalReason(shot.png, shot.probe, surface);
      if (reason) {
        counts.refused++;
        lines.push("refused " + key + ": " + reason);
      } else {
        counts.updated++;
        writes.push({ key, png: shot.png });
        lines.push("updated " + key);
      }
      continue;
    }
    if (!baselines[key]) {
      counts.missing++;
      lines.push("missing " + key + ": no approved baseline");
      continue;
    }
    const state = isSurfaceRendered(shot.probe, surface);
    if (!state.ok) {
      counts.diff++;
      lines.push("diff " + key + ": " + state.reason);
      continue;
    }
    const result = compareImages(shot.png, baselines[key], manifest.surfaces[key]);
    if (result.status === "match") {
      counts.match++;
      lines.push("match " + key);
    } else {
      counts.diff++;
      lines.push("diff " + key + ": " + (result.status === "diff"
        ? result.diffPixels + " px differ (" + (result.diffRatio * 100).toFixed(2) + "%)"
        : result.status));
      if (result.diffPng) diffs.push({ key, png: result.diffPng });
    }
  }
  if (update) lines.push("visual: " + counts.updated + " updated, " + counts.refused + " refused, " + counts.missing + " missing");
  else lines.push("visual: " + counts.match + " match, " + counts.diff + " diff, " + counts.missing + " missing");
  const failed = update ? counts.refused + counts.missing : counts.diff + counts.missing;
  return { exitCode: failed === 0 ? 0 : 1, lines, counts, writes, diffs };
}

module.exports = { compareImages, isBlank, surfaceKey, refusalReason, planCompare, validateManifest, evaluate };
