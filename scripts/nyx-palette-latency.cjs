"use strict";

// Measures how long the command palette takes to open in a running dev Nyx.
//   nyx-dev start -DebugPort 9333 -AppArgs '--nyx-open=ui:hello'
//   node scripts/nyx-palette-latency.cjs --port 9333 --runs 10
// Drives nyx.invoke("palette", "toggle") from the hello surface: each run opens the
// palette, waits for the page's ready call to be recorded, then closes it. Prints the
// recorded opens and the median cold open, and exits 1 when palette.stats says the
// median is over the 300 ms budget (then set PALETTE_KEEP_ALIVE in src/nyx-ui-palette.js
// and the palette's idleCloseMs in src/nyx-ui-surfaces.js to 1800000; see plan A3 Task 8).
// Exits 2 when the measurement itself could not be taken.

const path = require("node:path");
const { createRequire } = require("node:module");

const READY_TIMEOUT_MS = 5000;
const SETTLE_MS = 400;

function parseArgs(argv) {
  const opts = { port: 9333, runs: 10 };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    const value = argv[i + 1];
    if (key !== "--port" && key !== "--runs") throw new Error("unknown argument " + key);
    if (value === undefined) throw new Error(key + " needs a value");
    i++;
    opts[key.slice(2)] = Number(value);
  }
  if (!Number.isInteger(opts.port) || opts.port < 1 || opts.port > 65535) throw new Error("--port must be 1-65535");
  if (!Number.isInteger(opts.runs) || opts.runs < 1 || opts.runs > 100) throw new Error("--runs must be 1-100");
  return opts;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function loadPlaywright() {
  try {
    return createRequire(path.join(__dirname, "nyx-capture", "package.json"))("playwright-core");
  } catch {
    throw new Error("playwright-core is missing; run: npm --prefix scripts/nyx-capture install");
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const { chromium } = loadPlaywright();
  const browser = await chromium.connectOverCDP("http://127.0.0.1:" + opts.port);
  const pages = browser.contexts().flatMap((context) => context.pages());
  const driver = pages.find((page) => /[?&]surface=hello\b/.test(page.url()));
  if (!driver) throw new Error("no hello surface is open; start with -AppArgs '--nyx-open=ui:hello'");
  const call = (method) => driver.evaluate((name) => window.nyx.invoke("palette", name), method);

  // Leave nothing open from an earlier run, then start from a clean history.
  await call("hide");
  await sleep(SETTLE_MS);
  const before = (await call("stats")).opens.length;

  for (let run = 1; run <= opts.runs; run++) {
    const seen = (await call("stats")).opens.length;
    const state = await call("toggle");
    if (state !== "opened") throw new Error("run " + run + ": toggle returned " + state + ", expected opened");
    const deadline = Date.now() + READY_TIMEOUT_MS;
    while ((await call("stats")).opens.length <= seen) {
      if (Date.now() > deadline) throw new Error("run " + run + ": the palette did not report ready within " + READY_TIMEOUT_MS + " ms");
      await sleep(25);
    }
    await call("toggle");
    await sleep(SETTLE_MS);
  }

  const stats = await call("stats");
  const measured = stats.opens.slice(before);
  for (const [index, entry] of measured.entries()) console.log("open " + (index + 1) + ": " + entry.ms + " ms (" + (entry.cold ? "cold" : "warm") + ")");
  console.log("median cold open: " + stats.p50ColdMs + " ms (budget 300 ms)");
  console.log(stats.overBudget ? "over budget: switch the palette to kept-alive" : "within budget");
  // Not browser.close(): that would end the Electron app being measured.
  process.exit(stats.overBudget ? 1 : 0);
}

main().catch((err) => {
  console.error("palette latency: " + (err && err.message ? err.message : err));
  process.exit(2);
});
