"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { PNG } = require("pngjs");
const {
  compareImages, isBlank, surfaceKey, refusalReason, planCompare, validateManifest, evaluate,
} = require("./compare.cjs");

function solid(width, height, rgba = [30, 40, 60, 255]) {
  const png = new PNG({ width, height });
  for (let i = 0; i < width * height; i++) png.data.set(rgba, i * 4);
  return png;
}
function setPixels(png, points, rgba) {
  for (const [x, y] of points) png.data.set(rgba, (y * png.width + x) * 4);
  return png;
}
const encode = (png) => PNG.sync.write(png);

// A screenshot that is not blank: a bright block on the background.
function picture(extra = []) {
  const png = solid(20, 20);
  for (let y = 4; y < 10; y++) for (let x = 4; x < 16; x++) png.data.set([248, 250, 252, 255], (y * 20 + x) * 4);
  return encode(setPixels(png, extra, [139, 92, 246, 255]));
}
const GOOD_PROBE = {
  url: "file:///C:/n/ui-dist/host.html?surface=hello", bridgeSurface: "hello", markerSurface: "hello", markerChildren: 3, text: "Hi",
};
const DATA_PROBE = { url: "data:text/html,x", bridgeSurface: null, markerSurface: null, markerChildren: 0, text: "npm run build:ui" };

test("identical images match", () => {
  const result = compareImages(encode(solid(10, 10)), encode(solid(10, 10)));
  assert.equal(result.status, "match");
  assert.equal(result.diffPixels, 0);
  assert.equal(result.diffRatio, 0);
  assert.equal(result.diffPng, null);
  assert.deepEqual([result.width, result.height], [10, 10]);
});

test("3 of 100 pixels changed is a diff with a diff image", () => {
  const changed = setPixels(solid(10, 10), [[1, 1], [5, 5], [8, 2]], [255, 0, 0, 255]);
  const result = compareImages(encode(changed), encode(solid(10, 10)));
  assert.equal(result.status, "diff");
  assert.equal(result.diffPixels, 3);
  assert.equal(result.diffRatio, 0.03);
  assert.ok(Buffer.isBuffer(result.diffPng));
  assert.deepEqual([PNG.sync.read(result.diffPng).width, PNG.sync.read(result.diffPng).height], [10, 10]);
});

test("a one-step channel change is within the threshold", () => {
  const nudged = solid(10, 10, [31, 40, 60, 255]);
  assert.equal(compareImages(encode(nudged), encode(solid(10, 10))).status, "match");
});

test("a few differing pixels under maxDiffRatio still match, and a stricter ratio turns them into a diff", () => {
  const changed = encode(setPixels(solid(100, 100), [[10, 10]], [255, 0, 0, 255]));
  const base = encode(solid(100, 100));
  assert.equal(compareImages(changed, base).status, "match");
  assert.equal(compareImages(changed, base, { maxDiffRatio: 0 }).status, "diff");
});

test("different sizes are a size-mismatch that never reads as a small diff", () => {
  const result = compareImages(encode(solid(10, 10)), encode(solid(12, 10)));
  assert.equal(result.status, "size-mismatch");
  assert.equal(result.diffRatio, 1);
});

test("random bytes are unreadable", () => {
  const junk = Buffer.from("definitely not a png, just bytes");
  assert.equal(compareImages(junk, encode(solid(10, 10))).status, "unreadable");
  assert.equal(compareImages(encode(solid(10, 10)), junk).status, "unreadable");
  assert.equal(compareImages(junk, encode(solid(10, 10))).diffRatio, 1);
});

test("isBlank is true for a uniform image and false with one odd pixel", () => {
  assert.equal(isBlank(encode(solid(10, 10))), true);
  assert.equal(isBlank(encode(setPixels(solid(10, 10), [[3, 3]], [255, 255, 255, 255]))), false);
  assert.equal(isBlank(Buffer.from("junk")), true);
});

test("update refuses a blank image", () => {
  const blank = encode(solid(20, 20));
  assert.match(refusalReason(blank, GOOD_PROBE, "hello"), /blank/);
  assert.match(refusalReason(picture(), DATA_PROBE, "hello"), /bundle/);
  assert.equal(refusalReason(picture(), GOOD_PROBE, "hello"), null);
  assert.match(refusalReason(Buffer.from("junk"), GOOD_PROBE, "hello"), /unreadable/);
  assert.match(refusalReason(picture(), GOOD_PROBE, "chat"), /chat/);
});

test("surfaceKey names a nyx-ui page by its surface and any other page by its file stem", () => {
  assert.equal(surfaceKey("file:///C:/n/ui-dist/host.html?surface=chat"), "surface-chat");
  assert.equal(surfaceKey("file:///C:/n/ui-dist/host.html?foo=1&surface=settings#top"), "surface-settings");
  assert.equal(surfaceKey("file:///C:/n/clawd-on-desk/src/settings.html"), "settings");
  assert.equal(surfaceKey("file:///C:/n/ui-dist/host.html"), "host");
  assert.equal(surfaceKey("file:///C:/n/ui-dist/host.html?surface=../../etc"), "host");
  assert.equal(surfaceKey("data:text/html,x"), "html-x");
  assert.equal(surfaceKey(""), "page");
});

test("planCompare lists what is missing and what is extra", () => {
  assert.deepEqual(planCompare(["a", "b"], ["a", "c"], ["a"]), { missingShot: ["b"], missingBaseline: ["b"], extraShots: ["c"] });
  assert.deepEqual(planCompare([], [], []), { missingShot: [], missingBaseline: [], extraShots: [] });
});

test("validateManifest accepts the shipped shape and rejects anything that could pass vacuously", () => {
  const ok = { version: 1, surfaces: { "surface-hello": { threshold: 0.1, maxDiffRatio: 0.002 } } };
  assert.deepEqual(validateManifest(ok), ok);
  for (const bad of [
    null, [], {}, { version: 2, surfaces: ok.surfaces }, { version: 1 }, { version: 1, surfaces: {} },
    { version: 1, surfaces: { pet: {} } },
    { version: 1, surfaces: { "surface-hello": { threshold: 2 } } },
    { version: 1, surfaces: { "surface-hello": { maxDiffRatio: -1 } } },
    { version: 1, surfaces: { "surface-hello": "x" } },
  ]) {
    assert.throws(() => validateManifest(bad), /invalid manifest/, JSON.stringify(bad));
  }
});

const MANIFEST = { version: 1, surfaces: { "surface-hello": { threshold: 0.1, maxDiffRatio: 0.002 } } };

test("evaluate: matching shot and baseline pass", () => {
  const png = picture();
  const out = evaluate({ manifest: MANIFEST, shots: { "surface-hello": { png, probe: GOOD_PROBE } }, baselines: { "surface-hello": png }, update: false });
  assert.equal(out.exitCode, 0);
  assert.deepEqual(out.counts, { match: 1, diff: 0, missing: 0, updated: 0, refused: 0 });
  assert.ok(out.lines.includes("visual: 1 match, 0 diff, 0 missing"));
});

test("evaluate: a diff fails and carries its diff image", () => {
  const out = evaluate({
    manifest: MANIFEST,
    shots: { "surface-hello": { png: picture([[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [5, 0], [6, 0], [7, 0]]), probe: GOOD_PROBE } },
    baselines: { "surface-hello": picture() },
    update: false,
  });
  assert.equal(out.exitCode, 1);
  assert.equal(out.counts.diff, 1);
  assert.equal(out.diffs.length, 1);
  assert.equal(out.diffs[0].key, "surface-hello");
  assert.ok(Buffer.isBuffer(out.diffs[0].png));
  assert.ok(out.lines.includes("visual: 0 match, 1 diff, 0 missing"));
});

test("evaluate: a missing baseline or a missing window fails closed", () => {
  const png = picture();
  const noBaseline = evaluate({ manifest: MANIFEST, shots: { "surface-hello": { png, probe: GOOD_PROBE } }, baselines: {}, update: false });
  assert.equal(noBaseline.exitCode, 1);
  assert.equal(noBaseline.counts.missing, 1);
  const noShot = evaluate({ manifest: MANIFEST, shots: {}, baselines: { "surface-hello": png }, update: false });
  assert.equal(noShot.exitCode, 1);
  assert.equal(noShot.counts.missing, 1);
  const both = evaluate({ manifest: MANIFEST, shots: {}, baselines: {}, update: false });
  assert.equal(both.counts.missing, 1, "one key, counted once");
});

test("evaluate: windows outside the manifest are ignored, and a manifest key is never compared against an unrendered window", () => {
  const png = picture();
  const extra = evaluate({
    manifest: MANIFEST,
    shots: { "surface-hello": { png, probe: GOOD_PROBE }, pet: { png: picture([[1, 1]]), probe: GOOD_PROBE } },
    baselines: { "surface-hello": png },
    update: false,
  });
  assert.equal(extra.exitCode, 0);
  const broken = evaluate({ manifest: MANIFEST, shots: { "surface-hello": { png, probe: DATA_PROBE } }, baselines: { "surface-hello": png }, update: false });
  assert.equal(broken.exitCode, 1);
  assert.match(broken.lines.join("\n"), /bundle/);
});

test("evaluate: update writes only approved pictures and refuses the rest", () => {
  const png = picture();
  const ok = evaluate({ manifest: MANIFEST, shots: { "surface-hello": { png, probe: GOOD_PROBE } }, baselines: {}, update: true });
  assert.equal(ok.exitCode, 0);
  assert.deepEqual(ok.writes.map((w) => w.key), ["surface-hello"]);
  assert.deepEqual(ok.counts, { match: 0, diff: 0, missing: 0, updated: 1, refused: 0 });

  const blank = evaluate({ manifest: MANIFEST, shots: { "surface-hello": { png: encode(solid(20, 20)), probe: GOOD_PROBE } }, baselines: {}, update: true });
  assert.equal(blank.exitCode, 1);
  assert.deepEqual(blank.writes, []);
  assert.ok(blank.lines.some((l) => /^refused surface-hello: .*blank/.test(l)), blank.lines.join("\n"));

  const missing = evaluate({ manifest: MANIFEST, shots: {}, baselines: {}, update: true });
  assert.equal(missing.exitCode, 1);
  assert.deepEqual(missing.writes, []);
});
