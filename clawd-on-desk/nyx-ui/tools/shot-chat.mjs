// Screenshots the chat surface in realistic states (plan A1 Tasks 6-9 visual gate).
// shot.mjs answers from static JSON and cannot reach a streamed reply, so this
// driver also fakes the sidecar with page.route and drives the page.
//   npm --prefix clawd-on-desk/nyx-ui run build
//   node clawd-on-desk/nyx-ui/tools/shot-chat.mjs --scenario reply --theme dark --size 420x560 [--out f.png]
// Scenarios: reply, streaming, draft, history, workspace, workspace-history,
// sources, offline, voice, voice-settings, thinking, empty, narration (a coding-agent
// toast above the Compact reply), image-text (a dropped picture's recognised text),
// snip (Compact with a reply, a screen-snip chip and the voice row open),
// claude, claude-conversation (a reply the gateway says Claude wrote: the engine chip joins the header; --measure
// reports whether the status word and the chip text fit, are clipped or are hidden for screen readers only).
// --measure also prints the heights of the header, thread, voice row and composer as JSON,
// taken again after a notice (snip) or a narration toast (narration) appears.
// The fake sidecar lives at http://127.0.0.1:9 (discard port) and every request
// to it is answered by page.route, so a real Nyx on 18765 is never touched.
import { createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const toolsDir = dirname(fileURLToPath(import.meta.url));
const distDir = resolve(toolsDir, "..", "..", "ui-dist");
const repoRoot = resolve(toolsDir, "..", "..", "..");
const SIDECAR = "http://127.0.0.1:9";
// The gateway's first event when Claude answers: the header then shows the engine chip.
const CLAUDE_START = "data: " + JSON.stringify({ event: "start", engine: "claude", model: "claude-sonnet-5-5" }) + "\n\n";
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };

const HOUR = 3_600_000;
const NOW = Date.now();

export const REPLY = [
  "Here's a quick comparison of the three formats, with a snippet to convert between them.",
  "",
  "| Format | Size | Best for |",
  "| --- | --- | --- |",
  "| CSV | 1.2 MB | Spreadsheets and quick edits |",
  "| JSON | 2.8 MB | APIs and nested data |",
  "| Parquet | 0.4 MB | Analytics on large tables |",
  "",
  "```python",
  "import pandas as pd",
  "",
  "df = pd.read_csv(\"sales.csv\")",
  "df.to_parquet(\"sales.parquet\")  # about 70% smaller",
  "```",
  "",
  "Parquet is **columnar**, so a query that reads two columns skips the rest of the file.",
].join("\n");

// A 34x24 violet thumbnail for the snip chip.
const SNIP_THUMB = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="34" height="24"><rect width="34" height="24" rx="3" fill="#3a2f6b"/></svg>');

const QUESTION = "Which file format should I use for the sales export: CSV, JSON or Parquet?";

function conversations() {
  const topics = [
    ["Plan for Friday's demo", "Draft the agenda and a two-minute intro."],
    ["Sales export format", "Parquet for analytics, CSV for sharing."],
    ["Tea brewing temperatures", "Green tea at 80°C, black at 95°C."],
    ["Fix the PowerShell profile", "Move the alias above the import."],
    ["Summary: Q3 board notes", "Revenue up 12 percent; hiring paused."],
    ["Regex for invoice numbers", "Use ^INV-\\d{6}$ with the m flag."],
    ["Birthday gift ideas for Mum", "A pottery class or a herb garden kit."],
    ["Explain async/await", "An async function returns a promise."],
    ["Weekend hike checklist", "Water, layers, map, snacks, first aid."],
    ["SQL: top customers by revenue", "GROUP BY customer, ORDER BY SUM DESC."],
    ["Rewrite the cover letter", "Lead with the migration project."],
    ["Translate menu to Spanish", "Sopa del día, ensalada de la casa."],
  ];
  const long = [];
  const turns = [
    ["Can you help me plan Friday's demo? It's 15 minutes.", "Sure. A 15-minute demo works best in three parts:\n\n1. **Hook** (2 min): the problem in one sentence.\n2. **Walkthrough** (10 min): two flows, no slides.\n3. **Ask** (3 min): what you need from the room."],
    ["What should the hook say?", "Try: *\"Every week our team loses three hours copying numbers between tools. Here's how that ends.\"* It names the pain and promises a fix."],
    ["Good. Which two flows?", "Pick the ones with the clearest before-and-after:\n\n- Importing a sales export in one click\n- The weekly summary that writes itself\n\nSkip settings and onboarding; they read as plumbing."],
    ["Any tips for the Q&A?", "Prepare answers for cost, data privacy and timeline. If you don't know, say when you'll follow up. Keep each answer under 30 seconds."],
  ];
  turns.forEach(([q, a], i) => { long.push({ role: "user", content: q, at: NOW - 3 * HOUR + i * 60000 }); long.push({ role: "assistant", content: a, at: NOW - 3 * HOUR + i * 60000 + 5000 }); });
  return topics.map(([title, preview], i) => ({
    id: "c" + i,
    title,
    pinned: i === 0 || i === 4,
    createdAt: NOW - i * 20 * HOUR,
    updatedAt: NOW - i * 20 * HOUR - HOUR,
    messages: i === 0 ? long : [{ role: "user", content: title, at: NOW - i * 20 * HOUR }, { role: "assistant", content: preview, at: NOW - i * 20 * HOUR + 3000 }],
  }));
}

function tasks() {
  return [
    { id: "t1", text: "Send the demo agenda to Priya", due: NOW + 2 * HOUR, done: false, source: "manual", createdAt: NOW - HOUR },
    { id: "t2", text: "Book the meeting room for Friday", due: NOW - 30 * 60000, done: false, source: "manual", createdAt: NOW - 5 * HOUR },
    { id: "t3", text: "Share the Q3 numbers with finance", due: NOW + 26 * HOUR, done: false, source: "brief", createdAt: NOW - 2 * HOUR },
    { id: "t4", text: "Water the plants", due: null, done: false, source: "manual", createdAt: NOW - 9 * HOUR },
    { id: "t5", text: "Renew the domain", due: null, done: true, source: "manual", createdAt: NOW - 30 * HOUR },
  ];
}

function answers(scenario) {
  const doc = { version: 3, notes: [], tasks: tasks(), conversations: scenario === "empty" || scenario === "offline" ? [] : conversations(), settings: { recall: false, incognito: false, historyDays: 30 }, meta: {} };
  return {
    "app.getInfo": { version: "1.0.0", platform: "win32", sidecarUrl: SIDECAR, surface: "chat" },
    "store.read": doc,
    "store.patch": doc,
    "chat.takeIntent": scenario.startsWith("workspace") || scenario === "sources" ? { mode: "workspace" }
      : scenario === "history" || scenario.startsWith("voice") || scenario === "streaming" || scenario === "claude-conversation" ? { mode: "conversation" }
      : scenario === "image-text" ? { mode: "conversation", document: { name: "invoice-0417.png", action: "extract", truncated: false, text: "ACME Supplies Ltd\nInvoice 0417\nDate: 14 Dec 2026\n\nUSB-C dock x2    $118.00\nHDMI cable x4    $36.00\nTotal due        $154.00\n\nPay within 14 days to avoid a late fee." } }
      : null,
    "chat.readContext": "Quarterly business review, Q3\n\nRevenue grew 12 percent to 4.1 million, led by the analytics add-on. Gross margin held at 71 percent.\n\nRisks: two enterprise renewals slip to Q4; hiring is paused until January.\n\nNext steps: finance to share the regional split by Friday.",
    "engine.status": { state: "ready", device: "cpu", rssMb: 1180, tokensPerSec: 14.2 },
    "chat.getParams": { max_new_tokens: 768 },
    "chat.getI18n": null,
    "chat.ensureSidecar": scenario === "offline" ? { ok: false, error: "llama-server exited (code 1). Check the model file in Settings." } : { ok: true },
    "chat.setMode": null,
    "chat.hold": null,
    "personality.getInstructions": "",
    "memory.recallCandidates": [],
    "memory.observe": [],
    "tasks.list": tasks(),
    "chat.snip": { ok: true, text: "Build report\nStatus: Failed\nError: EADDRINUSE 18765", thumb: SNIP_THUMB },
  };
}

function sse(text) {
  const parts = text.match(/[\s\S]{1,24}/g) || [];
  return parts.map((p) => "data: " + JSON.stringify({ event: "delta", content: p }) + "\n\n").join("");
}

function parse(argv) {
  const o = { scenario: "reply", theme: "dark", width: 420, height: 560, out: null, measure: false };
  for (let i = 0; i < argv.length; i += 2) {
    const [k, v] = [argv[i], argv[i + 1]];
    if (k === "--measure") { o.measure = true; i -= 1; }
    else if (k === "--scenario") o.scenario = v;
    else if (k === "--theme") o.theme = v;
    else if (k === "--out") o.out = v;
    else if (k === "--size") { const m = /^(\d+)x(\d+)$/.exec(v); o.width = +m[1]; o.height = +m[2]; }
    else throw new Error("unknown argument " + k);
  }
  return o;
}

function serve(root) {
  const server = createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    const file = resolve(root, "." + pathname);
    if ((file !== root && !file.startsWith(root + sep)) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "content-type": MIME[extname(file).toLowerCase()] || "application/octet-stream" });
    createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}

async function main() {
  const o = parse(process.argv.slice(2));
  const out = o.out ? resolve(o.out) : join(repoRoot, ".nyx-dev", "shots", "ui", `chat-${o.scenario}-${o.theme}.png`);
  mkdirSync(dirname(out), { recursive: true });
  const { chromium } = createRequire(join(repoRoot, "scripts", "nyx-capture", "package.json"))("playwright-core");
  const server = await serve(distDir);
  let browser;
  for (const channel of ["msedge", "chrome"]) { try { browser = await chromium.launch({ channel, headless: true }); break; } catch { /* next */ } }
  if (!browser) throw new Error("no Edge or Chrome");
  try {
    const context = await browser.newContext({ viewport: { width: o.width, height: o.height }, deviceScaleFactor: 1, colorScheme: o.theme, reducedMotion: "no-preference" });
    const page = await context.newPage();
    page.on("pageerror", (e) => console.error("page error: " + e.message));
    page.on("console", (m) => { if (m.type() === "error") console.error("console: " + m.text()); });
    const offline = o.scenario === "offline";
    await context.route(SIDECAR + "/**", async (route) => {
      const url = route.request().url();
      if (offline) return route.abort("connectionrefused");
      if (url.endsWith("/api/health")) return route.fulfill({ contentType: "application/json", body: JSON.stringify({ alive: true, persona: "default" }) });
      if (url.endsWith("/api/recall")) return route.fulfill({ status: 503, body: "{}" });
      if (url.endsWith("/api/chat")) {
        if (o.scenario === "thinking") return; // never answers: the thinking dots stay
        return route.fulfill({ contentType: "text/event-stream", body: (o.scenario.startsWith("claude") ? CLAUDE_START : "") + sse(REPLY) });
      }
      return route.fulfill({ status: 404, body: "{}" });
    });
    await page.addInitScript(({ answers, streaming, reply, sidecar }) => {
      if (streaming) {
        // Half a reply, then the stream stays open: caret, Stop, an open fence.
        const real = window.fetch.bind(window);
        window.fetch = (url, init) => {
          if (String(url) !== sidecar + "/api/chat") return real(url, init);
          const enc = new TextEncoder();
          const cut = reply.slice(0, reply.indexOf("df.to_parquet"));
          const body = new ReadableStream({ start(c) { for (const p of cut.match(/[\s\S]{1,24}/g)) c.enqueue(enc.encode("data: " + JSON.stringify({ event: "delta", content: p }) + "\n\n")); } });
          return Promise.resolve(new Response(body, { headers: { "content-type": "text/event-stream" } }));
        };
      }
      // Pushes from the host (nyx.on) stay quiet until a scenario calls __nyxEmit.
      const listeners = [];
      window.__nyxEmit = (d, e, data) => { for (const l of [...listeners]) if (l.d === d && l.e === e) l.cb(data); };
      window.nyx = {
        surface: "chat",
        invoke: (d, m) => Promise.resolve(Object.prototype.hasOwnProperty.call(answers, d + "." + m) ? answers[d + "." + m] : undefined),
        on: (d, e, cb) => {
          const l = { d, e, cb };
          listeners.push(l);
          return () => { const i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); };
        },
      };
      // A scripted microphone for the voice capture (the smoke seam).
      window.__NYX_CHAT_TEST__ = {
        makeRecorder: () => {
          let t = 0;
          const analyser = { fftSize: 256, getByteTimeDomainData(buf) { t += 0.35; for (let i = 0; i < buf.length; i++) { const env = 0.35 + 0.3 * Math.sin(i / 9 + t); buf[i] = 128 + Math.round(127 * env * Math.sin(i / 2.3 + t * 3)); } } };
          return { start: async () => {}, stop: async () => null, cancel() {}, analyser };
        },
      };
    }, { answers: answers(o.scenario), streaming: o.scenario === "streaming", reply: REPLY, sidecar: SIDECAR });
    const port = server.address().port;
    await page.goto(`http://127.0.0.1:${port}/host.html?surface=chat`, { waitUntil: "load" });
    await page.evaluate((theme) => { document.documentElement.dataset.theme = theme; }, o.theme);
    const box = page.getByRole("textbox", { name: "Ask Nyx" });
    await box.waitFor({ timeout: 10000 });
    const sizes = [];
    const measure = async (label) => {
      if (!o.measure) return;
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      sizes.push(await page.evaluate((label) => {
        const h = (el) => (el ? Math.round(el.getBoundingClientRect().height * 10) / 10 : null);
        const main = document.querySelector("main");
        const thread = main && [...main.children].find((c) => c.querySelector('[role="log"]') || c.querySelector("h1"));
        const card = document.querySelector(".nyx-composer");
        const hd = document.querySelector("header");
        // "hidden" is screen-reader-only text (about 1px wide); "clipped" is text cut off with an ellipsis; "fits" is whole.
        const state = (el) => (!el ? null : el.clientWidth <= 1 ? "hidden" : el.scrollWidth > el.clientWidth + 1 ? "clipped" : "fits");
        const statusEl = hd?.querySelector("span[title]:not([role]) > .truncate");
        const chip = hd?.querySelector('[role="status"]');
        const chipText = chip?.querySelector(".truncate");
        const head = { statusWord: state(statusEl), statusW: statusEl ? Math.round(statusEl.getBoundingClientRect().width) : null, chipText: state(chipText), chipW: chip ? Math.round(chip.getBoundingClientRect().width) : null };
        return { ...head, label, window: innerHeight, header: h(document.querySelector("header")), thread: h(thread), voice: h(document.querySelector('section[aria-label="Voice"]')), composer: h(card?.parentElement), composerCard: h(card) };
      }, label));
    };
    if (o.scenario === "streaming") {
      await page.waitForFunction(() => !document.querySelector("textarea")?.disabled, null, { timeout: 5000 });
      await box.fill(QUESTION);
      await box.press("Enter");
      await page.getByRole("button", { name: "Stop" }).waitFor();
      await page.waitForSelector("span.hljs-keyword", { timeout: 5000 });
    }
    if (o.scenario === "draft") {
      await page.waitForFunction(() => !document.querySelector("textarea")?.disabled, null, { timeout: 5000 });
      await box.fill("Summarize the attached quarterly notes in three bullet points");
    }
    if (o.scenario === "narration") {
      await page.waitForFunction(() => !document.querySelector("textarea")?.disabled, null, { timeout: 5000 });
      await box.fill(QUESTION);
      await box.press("Enter");
      await page.getByText("Parquet is").waitFor();
      await page.waitForSelector("span.hljs-keyword", { timeout: 5000 });
      await page.waitForFunction(() => !document.querySelector("textarea")?.disabled && !document.querySelector('[aria-label="Stop"]'), null, { timeout: 5000 });
      await measure("base");
      await page.evaluate(() => window.__nyxEmit("chat", "narration", { text: "Claude finished: refactored the sales export" }));
      await page.waitForSelector("[data-narration]");
      await measure("toast");
    }
    if (o.scenario === "image-text") await page.getByText("Extract text from invoice-0417.png").waitFor({ timeout: 8000 });
    if (o.scenario === "reply" || o.scenario.startsWith("workspace") || o.scenario === "thinking" || o.scenario === "snip" || o.scenario.startsWith("claude")) {
      await page.waitForFunction(() => !document.querySelector("textarea")?.disabled, null, { timeout: 5000 });
      await box.fill(QUESTION);
      await box.press("Enter");
      if (o.scenario === "thinking") await page.getByRole("status", { name: "Nyx is thinking" }).waitFor();
      else {
        await page.getByText("Parquet is").waitFor();
        await page.waitForSelector("span.hljs-keyword", { timeout: 5000 });
      }
    }
    if (o.scenario === "snip") {
      await page.waitForFunction(() => !document.querySelector("textarea")?.disabled && !document.querySelector('[aria-label="Stop"]'), null, { timeout: 5000 });
      await page.getByRole("button", { name: "Snip a screen area" }).click();
      await page.waitForSelector(".nyx-composer img");
      await page.getByRole("button", { name: "Voice", exact: true }).click();
      await page.getByText("Listening").waitFor();
      await page.waitForTimeout(300);
      await measure("base");
      if (o.measure) {
        await page.evaluate(() => window.__nyxEmit("chat", "toggleThinking"));
        await page.getByRole("button", { name: "Dismiss" }).waitFor();
        await measure("notice");
      }
    }
    if (o.scenario.startsWith("claude")) {
      await page.waitForFunction(() => !document.querySelector("textarea")?.disabled && !document.querySelector('[aria-label="Stop"]'), null, { timeout: 5000 });
      await page.locator('header [role="status"]').waitFor({ timeout: 5000 });
      await measure("base");
    }
    if (o.scenario === "empty") await measure("base");
    if (o.scenario === "workspace-history") await page.getByRole("button", { name: "Show chats" }).click();
    if (o.scenario === "sources") {
      await page.getByRole("tab", { name: "Sources" }).click();
      await page.getByRole("button", { name: "Choose file" }).click();
      await page.getByRole("button", { name: "Attach to next question" }).click();
      await page.getByRole("button", { name: "Choose file" }).click();
      await page.getByRole("textbox", { name: "Source text" }).waitFor();
    }
    if (o.scenario === "history") {
      await page.getByRole("button", { name: "Show chats" }).click();
      await page.getByRole("button", { name: "Open Plan for Friday's demo" }).click();
      await page.getByText("Any tips for the Q&A?").waitFor();
    }
    if (o.scenario === "offline") {
      await page.getByText("Nyx's engine isn't running").waitFor({ timeout: 8000 });
      await measure("base");
    }
    if (o.scenario.startsWith("voice")) {
      await page.getByRole("button", { name: "Show chats" }).click();
      await page.getByRole("button", { name: "Open Plan for Friday's demo" }).click();
      await page.getByRole("button", { name: "Hide chats" }).click();
      await page.getByRole("button", { name: "Voice", exact: true }).click();
      await page.getByText("Listening").waitFor();
      if (o.scenario === "voice-settings") await page.getByRole("button", { name: "Voice settings" }).click();
      await page.waitForTimeout(300);
    }
    await page.mouse.move(o.width - 2, o.height - 2);
    await page.evaluate(() => document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));
    await page.waitForTimeout(250);
    await page.screenshot({ path: out });
    console.log(out);
    if (o.measure) console.log(JSON.stringify(sizes));
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((e) => { console.error("shot-chat: " + (e && e.message ? e.message : e)); process.exit(1); });
