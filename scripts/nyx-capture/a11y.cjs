"use strict";

// Accessibility checks in the real windows of a running dev Nyx (Plan D Task 4): every axe rule
// including color-contrast, forced colors, reduced motion. jsdom (nyx-ui's Vitest) has no layout,
// so contrast and focus rings can only be judged here.
//   nyx-dev start -DebugPort 9333 -AppArgs '--nyx-open=hello,ui:chat,ui:settings,ui:palette,ui:radial'
//   node scripts/nyx-capture/a11y.cjs --port 9333 --label g2 [--out .nyx-dev/shots] [--require chat,settings]
// For every nyx-ui window (host.html?surface=<id>) that rendered: axe (wcag2a, wcag2aa, wcag21aa) in dark
// then light; with forced colors a screenshot to <out>/<label>/forced-colors/<key>.png and a Tab press
// that must land on an element with a visible focus indicator; with reduced motion no animation may loop.
// Fails (exit 1) when a surface listed in clawd-on-desk/test/nyx-ui-surfaces.expected.json or --require has
// no window, when a window did not render, or when anything blocks. Prints "a11y: <n> surfaces, <b> blocking".

const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const { chromium } = require("playwright-core");
const { PROBE_EXPRESSION, isSurfaceRendered } = require("./ready.cjs");
const { planCompare, surfaceKey } = require("./compare.cjs");
const { blockingViolations, focusIndicatorVisible, findLoopingAnimations } = require("./a11y-checks.cjs");

const REPO = path.join(__dirname, "..", "..");
const EXPECTED = path.join(REPO, "clawd-on-desk", "test", "nyx-ui-surfaces.expected.json");
const TAGS = ["wcag2a", "wcag2aa", "wcag21aa"];
const ID = /^[a-z][a-z0-9-]*$/;

function parseArgs(argv) {
  const opts = { port: 9333, label: "a11y", out: path.join(REPO, ".nyx-dev", "shots"), require: [] };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    const value = argv[i + 1];
    if (key !== "--port" && key !== "--label" && key !== "--out" && key !== "--require") throw new Error("unknown argument " + key);
    if (value === undefined) throw new Error(key + " needs a value");
    i++;
    if (key === "--port") opts.port = Number(value);
    else if (key === "--label") opts.label = value;
    else if (key === "--out") opts.out = path.resolve(value);
    else opts.require = value.split(",").map((s) => s.trim()).filter(Boolean);
  }
  if (!Number.isInteger(opts.port) || opts.port < 1 || opts.port > 65535) throw new Error("--port must be 1-65535");
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(opts.label)) throw new Error("--label may only use letters, digits, . _ -");
  for (const id of opts.require) if (!ID.test(id)) throw new Error("--require ids look like chat,settings; got " + JSON.stringify(id));
  return opts;
}

// axe-core is a devDependency of nyx-ui, not of this folder.
function readAxe() {
  try {
    return fs.readFileSync(createRequire(path.join(REPO, "clawd-on-desk", "nyx-ui", "package.json")).resolve("axe-core/axe.min.js"), "utf8");
  } catch {
    throw new Error("axe-core is missing; run: npm --prefix clawd-on-desk/nyx-ui ci");
  }
}

function requiredIds(extra) {
  const expected = JSON.parse(fs.readFileSync(EXPECTED, "utf8"));
  if (!expected || !Array.isArray(expected.required) || expected.required.length === 0) throw new Error(EXPECTED + " needs a non-empty required list");
  return [...new Set([...expected.required, ...extra])];
}

function livePages(browser) {
  return browser.contexts()
    .flatMap((context) => context.pages())
    .filter((page) => /host\.html/.test(page.url()));
}

// One theme with no motion (a half-faded element would skew contrast); data-theme beats the media query, so both are set.
const setTheme = (theme) => {
  const root = document.documentElement;
  const previous = root.getAttribute("data-theme");
  if (theme === null) root.removeAttribute("data-theme"); else root.setAttribute("data-theme", theme);
  return previous;
};

// Theme switches fade colors (transition-colors); axe must not read half-faded ones. Waits for finite
// animations and transitions, never for a spinner that loops forever.
async function settleVisuals(page) {
  await page.evaluate(() => Promise.race([
    Promise.all(document.getAnimations()
      .filter((a) => !a.effect || a.effect.getComputedTiming().iterations !== Infinity)
      .map((a) => a.finished.catch(() => {}))),
    new Promise((resolve) => setTimeout(resolve, 2000)),
  ]).then(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
}

async function runAxe(page, axeSource) {
  await page.evaluate(axeSource);
  // CDP evaluation ignores the page's CSP; confirm the injection took before trusting an empty result.
  if (!(await page.evaluate(() => typeof axe === "object" && typeof axe.run === "function"))) throw new Error("axe did not load in the page");
  return page.evaluate(async (tags) => {
    const results = await axe.run(document, { runOnly: { type: "tag", values: tags } });
    return {
      violations: results.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => ({ target: n.target.join(" "), summary: n.failureSummary })),
      })),
    };
  }, TAGS);
}

const MAX_TABS = 12;

// Tabs through the window (up to MAX_TABS stops) and reports each focused element that shows no indicator.
// Blur alone leaves the focus start point on the old element, so a one-control window needs a second press.
async function checkFocusRings(page) {
  const problems = [];
  let stops = 0;
  await page.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });
  try {
    for (let i = 0; i < MAX_TABS + 2 && stops < MAX_TABS; i++) {
      await page.keyboard.press("Tab");
      const focused = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body || el === document.documentElement) return null;
        if (el.hasAttribute("data-a11y-seen")) return { again: true };
        el.setAttribute("data-a11y-seen", "");
        const style = getComputedStyle(el);
        const label = el.getAttribute("aria-label") || (el.textContent || "").trim().slice(0, 30);
        return {
          name: el.tagName.toLowerCase() + (label ? " " + JSON.stringify(label) : ""),
          style: { outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth, boxShadow: style.boxShadow },
        };
      });
      if (!focused) {
        if (stops > 0) break;
        continue;
      }
      if (focused.again) break;
      stops++;
      if (!focusIndicatorVisible(focused.style, { forcedColors: true })) {
        problems.push("no visible focus indicator on " + focused.name + " in forced colors (needs an outline; box-shadow is dropped)");
      }
    }
  } finally {
    await page.evaluate(() => document.querySelectorAll("[data-a11y-seen]").forEach((el) => el.removeAttribute("data-a11y-seen"))).catch(() => {});
  }
  if (stops === 0) problems.push("Tab did not move focus to anything");
  return problems;
}

async function loopingAnimations(page) {
  const list = await page.evaluate(() => document.getAnimations().map((a) => ({
    name: a.animationName || a.transitionProperty || a.id || "animation",
    playState: a.playState,
    iterations: a.effect ? a.effect.getComputedTiming().iterations : 1,
  })));
  return findLoopingAnimations(list);
}

// Every check for one window; returns the problems as text lines.
async function checkPage(page, key, axeSource, forcedDir) {
  const problems = [];
  for (const theme of ["dark", "light"]) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const previous = await page.evaluate(setTheme, theme);
    try {
      await settleVisuals(page);
      const results = await runAxe(page, axeSource);
      for (const v of blockingViolations(results)) {
        const found = results.violations.find((r) => r.id === v.id);
        const where = found ? found.nodes.slice(0, 3).map((n) => n.target).join(" | ") : "";
        const why = found && found.nodes[0] && found.nodes[0].summary ? " -- " + found.nodes[0].summary.replace(/\s+/g, " ").slice(0, 160) : "";
        problems.push(theme + ": " + v.id + " (" + v.impact + ", " + v.count + " element" + (v.count === 1 ? "" : "s") + ") " + where + why);
      }
    } finally {
      await page.evaluate(setTheme, previous).catch(() => {});
    }
  }
  await page.emulateMedia({ forcedColors: "active", colorScheme: "dark" });
  try {
    fs.mkdirSync(forcedDir, { recursive: true });
    await page.screenshot({ path: path.join(forcedDir, key + ".png"), scale: "css", timeout: 8000 });
    for (const ring of await checkFocusRings(page)) problems.push("forced colors: " + ring);
  } finally {
    await page.emulateMedia({ forcedColors: null, colorScheme: null }).catch(() => {});
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  try {
    await page.waitForTimeout(300);
    const loops = await loopingAnimations(page);
    if (loops.length) problems.push("reduced motion: looping animation " + [...new Set(loops)].join(", "));
  } finally {
    await page.emulateMedia({ reducedMotion: null }).catch(() => {});
  }
  return problems;
}

async function run(browser, opts) {
  const required = requiredIds(opts.require).map((id) => "surface-" + id);
  const axeSource = readAxe();
  const forcedDir = path.join(opts.out, opts.label, "forced-colors");
  const seen = new Map();
  const lines = [];
  let blocking = 0;
  for (const page of livePages(browser)) {
    const key = surfaceKey(page.url());
    if (seen.has(key)) continue;
    const id = key.slice("surface-".length);
    const probe = await page.evaluate(PROBE_EXPRESSION).catch(() => null);
    const state = isSurfaceRendered(probe, id);
    if (!state.ok) {
      lines.push("FAIL " + key + ": not rendered: " + state.reason);
      blocking++;
      continue;
    }
    seen.set(key, page);
  }
  for (const key of planCompare(required, [...seen.keys()], required).missingShot) {
    lines.push("FAIL " + key + ": no page for " + key.slice("surface-".length));
    blocking++;
  }
  for (const [key, page] of seen) {
    let problems;
    try {
      problems = await checkPage(page, key, axeSource, forcedDir);
    } catch (err) {
      problems = ["could not run the checks: " + (err && err.message ? err.message.split("\n")[0] : err)];
    }
    lines.push((problems.length ? "FAIL " : "ok   ") + key);
    for (const problem of problems) lines.push("       " + problem);
    blocking += problems.length;
  }
  for (const line of lines) console.log(line);
  console.log("a11y: " + seen.size + " surfaces, " + blocking + " blocking");
  return blocking === 0 ? 0 : 1;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const browser = await chromium.connectOverCDP("http://127.0.0.1:" + opts.port);
  // Exit without browser.close(): the connection is dropped with the process and the dev Nyx keeps running.
  process.exit(await run(browser, opts));
}

module.exports = { parseArgs, requiredIds, checkPage, run };

if (require.main === module) {
  main().catch((err) => {
    console.error("a11y failed: " + (err && err.message ? err.message : err));
    process.exit(1);
  });
}
