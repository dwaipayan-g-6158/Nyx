"use strict";

// Screenshots every window of a running dev Nyx.
//   nyx-dev start -DebugPort 9333 -AppArgs '--nyx-open=chat,settings'
//   node scripts/nyx-capture/capture.cjs --port 9333 --label before [--out .nyx-dev/shots]
// Writes <out>/<label>/<NN-page-title>.png, one path per line. Exits 1 when it captured nothing.

const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");
const { shotName } = require("./shot-name.cjs");

const SHOT_TIMEOUT_MS = 8000;

function parseArgs(argv) {
  const opts = {
    port: 9333,
    label: "shot",
    out: path.join(__dirname, "..", "..", ".nyx-dev", "shots"),
  };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    const value = argv[i + 1];
    if (key === "--port" || key === "--label" || key === "--out") {
      if (value === undefined) throw new Error(key + " needs a value");
      i++;
      if (key === "--port") opts.port = Number(value);
      else if (key === "--label") opts.label = value;
      else opts.out = path.resolve(value);
    } else {
      throw new Error("unknown argument " + key);
    }
  }
  if (!Number.isInteger(opts.port) || opts.port < 1 || opts.port > 65535) throw new Error("--port must be 1-65535");
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(opts.label)) throw new Error("--label may only use letters, digits, . _ -");
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const dir = path.join(opts.out, opts.label);
  fs.mkdirSync(dir, { recursive: true });

  const browser = await chromium.connectOverCDP("http://127.0.0.1:" + opts.port);
  const pages = browser.contexts()
    .flatMap((context) => context.pages())
    .filter((page) => {
      const url = page.url();
      return !url.startsWith("devtools://") && url !== "about:blank";
    });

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

main().catch((err) => {
  console.error("capture failed: " + (err && err.message ? err.message : err));
  process.exit(1);
});
