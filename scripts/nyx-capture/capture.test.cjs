"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { PNG } = require("pngjs");
const { parseArgs, runCompare } = require("./capture.cjs");

function picture(shade = 0) {
  const png = new PNG({ width: 24, height: 24 });
  for (let i = 0; i < 24 * 24; i++) png.data.set([20, 24, 40, 255], i * 4);
  for (let y = 6; y < 12; y++) for (let x = 6; x < 18; x++) png.data.set([248 - shade, 250, 252, 255], (y * 24 + x) * 4);
  return PNG.sync.write(png);
}
const probe = (id) => ({
  url: "file:///C:/n/ui-dist/host.html?surface=" + id, bridgeSurface: id, markerSurface: id, markerChildren: 1, text: id,
});

function fakeBrowser(pages) {
  const calls = [];
  const make = ({ url, png, probe: result }) => ({
    url: () => url,
    emulateMedia: async (options) => { calls.push(options); },
    screenshot: async (options) => { calls.push({ screenshot: options }); return png; },
    // A function is the theme switch (called with the new value); a string is the readiness probe.
    evaluate: async (script, arg) => {
      if (typeof script === "function") { calls.push({ theme: arg }); return "system-default"; }
      return result;
    },
  });
  return { calls, browser: { contexts: () => [{ pages: () => pages.map(make) }] } };
}

function workDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-capture-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const compare = path.join(dir, "baselines");
  fs.mkdirSync(compare);
  fs.writeFileSync(path.join(compare, "manifest.json"), JSON.stringify({ version: 1, surfaces: { "surface-hello": {} } }));
  const out = path.join(dir, "out", "run");
  fs.mkdirSync(out, { recursive: true });
  return { dir, compare, out };
}
const optsFor = (compare, extra = {}) => ({ compare, theme: "dark", update: false, ...extra });
const quiet = (t) => { t.mock.method(console, "log", () => {}); t.mock.method(console, "error", () => {}); };

test("parseArgs keeps the plain capture options and validates the compare ones", () => {
  assert.equal(parseArgs(["--port", "9400", "--label", "x"]).compare, null);
  const opts = parseArgs(["--compare", "base", "--theme", "light", "--update-baselines"]);
  assert.equal(opts.theme, "light");
  assert.equal(opts.update, true);
  assert.ok(path.isAbsolute(opts.compare));
  assert.throws(() => parseArgs(["--theme", "dark", "--update-baselines"]), /needs --compare/);
  assert.throws(() => parseArgs(["--compare", "b", "--theme", "blue"]), /dark or light/);
  assert.throws(() => parseArgs(["--compare"]), /needs a value/);
  assert.throws(() => parseArgs(["--wat"]), /unknown argument/);
});

test("compare mode: update-baselines writes the approved shot, the next run matches and lifts the emulation", async (t) => {
  quiet(t);
  const { compare, out } = workDir(t);
  const png = picture();
  const shot = { url: probe("hello").url, png, probe: probe("hello") };
  const pet = { url: "file:///C:/n/src/index.html", png: picture(40), probe: null };

  const first = fakeBrowser([shot, pet]);
  assert.equal(await runCompare(first.browser, optsFor(compare, { update: true }), out), 0);
  assert.ok(fs.existsSync(path.join(compare, "dark", "surface-hello.png")));
  assert.equal(fs.existsSync(path.join(compare, "dark", "index.png")), false, "windows outside the manifest are not baselined");

  const second = fakeBrowser([shot, pet]);
  assert.equal(await runCompare(second.browser, optsFor(compare), out), 0);
  assert.deepEqual(second.calls, [
    { colorScheme: "dark", reducedMotion: "reduce" },
    { theme: "dark" },
    { screenshot: { timeout: 8000, scale: "css" } },
    { theme: "system-default" },
    { colorScheme: null, reducedMotion: null },
  ]);
});

test("the theme switch sets data-theme on <html> and hands back what was there, and null removes it", () => {
  const src = fs.readFileSync(path.join(__dirname, "capture.cjs"), "utf8");
  const body = /const setTheme = (\([\s\S]*?\n\});/.exec(src);
  assert.ok(body, "setTheme is defined in capture.cjs");
  const attrs = new Map([["data-theme", "dark"]]);
  const root = { getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null), setAttribute: (k, v) => attrs.set(k, v), removeAttribute: (k) => attrs.delete(k) };
  const setTheme = new Function("document", "return " + body[1])({ documentElement: root });
  assert.equal(setTheme("light"), "dark");
  assert.equal(attrs.get("data-theme"), "light");
  assert.equal(setTheme(null), "light");
  assert.equal(attrs.has("data-theme"), false);
});

test("compare mode: a changed screen fails and leaves a diff image", async (t) => {
  quiet(t);
  const { compare, out } = workDir(t);
  fs.mkdirSync(path.join(compare, "dark"));
  fs.writeFileSync(path.join(compare, "dark", "surface-hello.png"), picture());
  const changed = fakeBrowser([{ url: probe("hello").url, png: picture(120), probe: probe("hello") }]);
  assert.equal(await runCompare(changed.browser, optsFor(compare), out), 1);
  assert.ok(fs.existsSync(path.join(out, "diff", "surface-hello.png")));
});

test("compare mode: no baseline, no window, and the missing-bundle page all fail", async (t) => {
  quiet(t);
  const { compare, out } = workDir(t);
  const hello = { url: probe("hello").url, png: picture(), probe: probe("hello") };
  assert.equal(await runCompare(fakeBrowser([hello]).browser, optsFor(compare), out), 1, "no baseline yet");
  assert.equal(await runCompare(fakeBrowser([]).browser, optsFor(compare), out), 1, "no window");
  const dataPage = { url: "data:text/html,x", png: picture(), probe: { url: "data:text/html,x", bridgeSurface: null, markerSurface: null, markerChildren: 0, text: "npm run build:ui" } };
  assert.equal(await runCompare(fakeBrowser([dataPage]).browser, optsFor(compare, { update: true }), out), 1);
  assert.equal(fs.existsSync(path.join(compare, "dark")), false, "nothing was baselined");
});
