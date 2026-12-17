"use strict";

// Screenshots every window of a running dev Nyx.
//   nyx-dev start -DebugPort 9333 -AppArgs '--nyx-open=chat,settings'
//   node scripts/nyx-capture/capture.cjs --port 9333 --label before [--out .nyx-dev/shots]
// Writes <out>/<label>/<NN-page-title>.png, one path per line. Exits 1 when it captured nothing.
//
// Visual compare (nyx-ui surfaces only; the pet and hit windows animate and are never compared):
//   node scripts/nyx-capture/capture.cjs --port 9333 --label g1 --compare clawd-on-desk/test/visual-baselines [--theme dark|light]
//   ... --compare <dir> --update-baselines     writes <dir>/<theme>/<key>.png, only for screenshots of a mounted, non-blank surface
// <dir>/manifest.json lists the keys to compare (surface-<id>); each is compared with <dir>/<theme>/<key>.png.
// Prints "visual: <n> match, <d> diff, <m> missing" and exits 1 unless d + m is 0. Diff images go to <out>/<label>/diff/.

const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");
const { shotName } = require("./shot-name.cjs");
const { PROBE_EXPRESSION } = require("./ready.cjs");

const SHOT_TIMEOUT_MS = 8000;

function parseArgs(argv) {
  const opts = {
    port: 9333,
    label: "shot",
    out: path.join(__dirname, "..", "..", ".nyx-dev", "shots"),
    compare: null,
    theme: "dark",
    update: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    const value = argv[i + 1];
    if (key === "--update-baselines") {
      opts.update = true;
    } else if (key === "--port" || key === "--label" || key === "--out" || key === "--compare" || key === "--theme") {
      if (value === undefined) throw new Error(key + " needs a value");
      i++;
      if (key === "--port") opts.port = Number(value);
      else if (key === "--label") opts.label = value;
      else if (key === "--compare") opts.compare = path.resolve(value);
      else if (key === "--theme") opts.theme = value;
      else opts.out = path.resolve(value);
    } else {
      throw new Error("unknown argument " + key);
    }
  }
  if (!Number.isInteger(opts.port) || opts.port < 1 || opts.port > 65535) throw new Error("--port must be 1-65535");
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(opts.label)) throw new Error("--label may only use letters, digits, . _ -");
  if (opts.theme !== "dark" && opts.theme !== "light") throw new Error("--theme must be dark or light");
  if (opts.update && !opts.compare) throw new Error("--update-baselines needs --compare <dir>");
  return opts;
}

function livePages(browser) {
  return browser.contexts()
    .flatMap((context) => context.pages())
    .filter((page) => {
      const url = page.url();
      return !url.startsWith("devtools://") && url !== "about:blank";
    });
}

// One theme, no animation, CSS pixels (display scaling must not change the image size); emulation is lifted afterwards.
// A profile that pins nyxTheme sets <html data-theme>, which beats the media query, so the attribute is set too and put back.
const setTheme = (theme) => {
  const root = document.documentElement;
  const previous = root.getAttribute("data-theme");
  if (theme === null) root.removeAttribute("data-theme"); else root.setAttribute("data-theme", theme);
  return previous;
};

async function takeShot(page, theme) {
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
  const previous = await page.evaluate(setTheme, theme).catch(() => null);
  try {
    const png = await page.screenshot({ timeout: SHOT_TIMEOUT_MS, scale: "css" });
    const probe = await page.evaluate(PROBE_EXPRESSION).catch(() => null);
    return { png, probe };
  } finally {
    await page.evaluate(setTheme, previous).catch(() => {});
    await page.emulateMedia({ colorScheme: null, reducedMotion: null }).catch(() => {});
  }
}

async function runCompare(browser, opts, dir) {
  // Loaded here so a plain capture does not need pngjs and pixelmatch.
  const { evaluate, surfaceKey } = require("./compare.cjs");
  const manifest = JSON.parse(fs.readFileSync(path.join(opts.compare, "manifest.json"), "utf8"));
  const baselineDir = path.join(opts.compare, opts.theme);
  const shots = {};
  for (const page of livePages(browser)) {
    const key = surfaceKey(page.url());
    if (!Object.hasOwn(manifest.surfaces || {}, key)) continue;
    if (shots[key]) {
      console.error("skipped a second window for " + key);
      continue;
    }
    try {
      shots[key] = await takeShot(page, opts.theme);
      fs.writeFileSync(path.join(dir, key + ".png"), shots[key].png);
    } catch (err) {
      console.error("skipped " + page.url() + ": " + (err && err.message ? err.message.split("\n")[0] : err));
    }
  }
  const baselines = {};
  for (const key of Object.keys(manifest.surfaces || {})) {
    const file = path.join(baselineDir, key + ".png");
    if (fs.existsSync(file)) baselines[key] = fs.readFileSync(file);
  }
  const result = evaluate({ manifest, shots, baselines, update: opts.update });
  if (result.writes.length) fs.mkdirSync(baselineDir, { recursive: true });
  for (const { key, png } of result.writes) fs.writeFileSync(path.join(baselineDir, key + ".png"), png);
  if (result.diffs.length) fs.mkdirSync(path.join(dir, "diff"), { recursive: true });
  for (const { key, png } of result.diffs) fs.writeFileSync(path.join(dir, "diff", key + ".png"), png);
  for (const line of result.lines) console.log(line);
  return result.exitCode;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const dir = path.join(opts.out, opts.label);
  fs.mkdirSync(dir, { recursive: true });

  const browser = await chromium.connectOverCDP("http://127.0.0.1:" + opts.port);
  if (opts.compare) {
    // Exit without browser.close(), as below.
    process.exit(await runCompare(browser, opts, dir));
  }
  const pages = livePages(browser);

  let captured = 0;
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    try {
      const file = path.join(dir, shotName(i, await page.title(), page.url()));
      await page.screenshot({ path: file, timeout: SHOT_TIMEOUT_MS });
      console.log(file);
      captured++;
    } catch (err) {
      console.error("skipped " + page.url() + ": " + (err && err.message ? err.message.split("\n")[0] : err));
    }
  }
  if (captured === 0) console.error("No pages captured on port " + opts.port);
  // Exit without browser.close(): the connection is dropped with the process and the dev Nyx keeps running.
  process.exit(captured === 0 ? 1 : 0);
}

module.exports = { parseArgs, runCompare };

if (require.main === module) {
  main().catch((err) => {
    console.error("capture failed: " + (err && err.message ? err.message : err));
    process.exit(1);
  });
}
