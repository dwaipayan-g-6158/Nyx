// Screenshots one nyx-ui surface from the built bundle, without Electron.
//   npm --prefix clawd-on-desk/nyx-ui run build
//   node clawd-on-desk/nyx-ui/tools/shot.mjs --surface hello --theme dark [--size 420x640] [--fixture f.json] [--out file.png]
// Serves ui-dist over http on a random local port, opens host.html?surface=<id>
// (the query the Electron host passes) in headless Edge or Chrome through
// playwright-core, and injects a fake window.nyx whose invoke(domain, method)
// answers from the fixture: { "domain.method": value, ... } (absent keys resolve
// undefined). Prints the PNG path; default .nyx-dev/shots/ui/<surface>-<theme>.png.
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const toolsDir = dirname(fileURLToPath(import.meta.url));
const distDir = resolve(toolsDir, "..", "..", "ui-dist");
const repoRoot = resolve(toolsDir, "..", "..", "..");
const captureDir = join(repoRoot, "scripts", "nyx-capture");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};

export function parseArgs(argv) {
  const opts = { surface: "", theme: "dark", width: 420, height: 640, fixture: null, out: null };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!["--surface", "--theme", "--size", "--fixture", "--out"].includes(key)) throw new Error("unknown argument " + key);
    if (value === undefined) throw new Error(key + " needs a value");
    i++;
    if (key === "--surface") opts.surface = value;
    else if (key === "--theme") opts.theme = value;
    else if (key === "--fixture") opts.fixture = value;
    else if (key === "--out") opts.out = value;
    else {
      const m = /^(\d{2,4})x(\d{2,4})$/.exec(value);
      if (!m) throw new Error("--size must be WIDTHxHEIGHT, e.g. 420x640");
      opts.width = Number(m[1]);
      opts.height = Number(m[2]);
    }
  }
  if (!/^[a-z][a-z0-9-]*$/.test(opts.surface)) throw new Error("--surface <id> is required (lowercase id)");
  if (opts.theme !== "light" && opts.theme !== "dark") throw new Error("--theme must be light or dark");
  return opts;
}

function serve(root) {
  const server = createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    if (pathname === "/favicon.ico") {
      res.writeHead(204);
      res.end();
      return;
    }
    const file = resolve(root, "." + pathname);
    if ((file !== root && !file.startsWith(root + sep)) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("not found");
      return;
    }
    res.writeHead(200, { "content-type": MIME[extname(file).toLowerCase()] || "application/octet-stream" });
    createReadStream(file).pipe(res);
  });
  return new Promise((ok, fail) => {
    server.once("error", fail);
    server.listen(0, "127.0.0.1", () => ok(server));
  });
}

function loadPlaywright() {
  try {
    return createRequire(join(captureDir, "package.json"))("playwright-core");
  } catch {
    throw new Error("playwright-core is missing; run: npm --prefix scripts/nyx-capture install");
  }
}

async function launchBrowser(chromium) {
  const errors = [];
  for (const channel of ["msedge", "chrome"]) {
    try {
      return await chromium.launch({ channel, headless: true });
    } catch (err) {
      errors.push(channel + ": " + String(err && err.message ? err.message : err).split("\n")[0]);
    }
  }
  throw new Error("no system browser found (Microsoft Edge or Google Chrome is required)\n  " + errors.join("\n  "));
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!existsSync(join(distDir, "host.html"))) {
    throw new Error(`${join(distDir, "host.html")} is missing; run npm --prefix clawd-on-desk/nyx-ui run build first`);
  }
  const fixture = opts.fixture ? JSON.parse(readFileSync(resolve(opts.fixture), "utf8")) : {};
  if (!fixture || typeof fixture !== "object" || Array.isArray(fixture)) throw new Error("--fixture must hold a JSON object");
  const out = opts.out ? resolve(opts.out) : join(repoRoot, ".nyx-dev", "shots", "ui", `${opts.surface}-${opts.theme}.png`);
  mkdirSync(dirname(out), { recursive: true });

  const { chromium } = loadPlaywright();
  const server = await serve(distDir);
  let browser;
  try {
    browser = await launchBrowser(chromium);
    const context = await browser.newContext({
      viewport: { width: opts.width, height: opts.height },
      deviceScaleFactor: 1,
      colorScheme: opts.theme,
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    page.on("pageerror", (err) => console.error("page error: " + err.message));
    page.on("console", (msg) => { if (msg.type() === "error") console.error("console: " + msg.text()); });
    await page.addInitScript(({ surface, answers }) => {
      window.nyx = {
        surface,
        invoke: (domain, method) => {
          const key = domain + "." + method;
          return Promise.resolve(Object.prototype.hasOwnProperty.call(answers, key) ? answers[key] : undefined);
        },
        on: () => () => {},
      };
    }, { surface: opts.surface, answers: fixture });
    const { port } = server.address();
    await page.goto(`http://127.0.0.1:${port}/host.html?surface=${encodeURIComponent(opts.surface)}`, { waitUntil: "load" });
    await page.evaluate((theme) => { document.documentElement.dataset.theme = theme; }, opts.theme);
    try {
      await page.waitForFunction(() => {
        const el = document.querySelector("[data-nyx-surface]");
        return !!el && el.childElementCount > 0;
      }, null, { timeout: 10000 });
    } catch {
      const alert = await page.evaluate(() => document.querySelector("[role=alert]")?.textContent || "");
      throw new Error(`surface ${opts.surface} did not render within 10 s${alert ? ": " + alert : ""}`);
    }
    await page.evaluate(() => document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));
    await page.screenshot({ path: out });
    console.log(out);
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error("shot: " + (err && err.message ? err.message : err));
    process.exit(1);
  });
}
