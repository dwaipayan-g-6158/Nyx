"use strict";

// Short loopback test for the capture page, driven from outside over the DevTools protocol so the page
// itself has no auto-start path: the Start and Stop clicks are real mouse events (isTrusted, user gesture).
//   node tools/cdp-drive.js (--loopback-only | --fake-mic <wav>) [--play <wav>] [--seconds 13] [--out <dir>] [--shots <dir>] [--port 9341]
// --loopback-only: real system audio, no microphone at all. --fake-mic: a file-fed fake microphone; Chromium's
// fake-device switch also replaces the loopback stream, so that mode proves the page, not the loopback.
// The real microphone is never recorded. The run is capped at 20 s after the Start click.
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const args = {};
for (let i = 2; i < process.argv.length;) {
  const key = process.argv[i].replace(/^--/, "");
  if (key === "loopback-only") { args[key] = true; i += 1; } else { args[key] = process.argv[i + 1]; i += 2; }
}
const captureDir = path.resolve(__dirname, "..");
const repo = path.resolve(captureDir, "..", "..", "..");
const electronExe = path.join(repo, "clawd-on-desk", "node_modules", "electron", "dist", "electron.exe");
const loopbackOnly = args["loopback-only"] === true;
const fakeMic = args["fake-mic"] && path.resolve(args["fake-mic"]);
const playWav = args.play && path.resolve(args.play);
const seconds = Math.min(Number(args.seconds || 13), 15);
const outDir = path.resolve(args.out || path.join(repo, ".nyx-dev", "spike", "loopback-test"));
const shots = path.resolve(args.shots || path.join(outDir, "shots"));
const port = Number(args.port || 9341);
const CAP_MS = 20000;

if (loopbackOnly === Boolean(fakeMic) || (fakeMic && !fs.existsSync(fakeMic))) {
  console.error("give exactly one of --loopback-only or --fake-mic <existing wav>: the real microphone must never be recorded");
  process.exit(2);
}
fs.mkdirSync(shots, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let app = null;
let player = null;

function killAll() {
  if (player && player.pid) spawnSync("taskkill", ["/PID", String(player.pid), "/T", "/F"]);
  if (app && app.pid) spawnSync("taskkill", ["/PID", String(app.pid), "/T", "/F"]);
}

function fail(code, message) {
  console.error(message);
  killAll();
  process.exit(code);
}

async function waitFor(fn, ms, what) {
  const end = Date.now() + ms;
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
    } catch { /* retry */ }
    if (Date.now() > end) throw new Error("timed out waiting for " + what);
    await sleep(150);
  }
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let id = 0;
    const pending = new Map();
    ws.onmessage = (m) => {
      const msg = JSON.parse(m.data);
      const p = pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
      else p.resolve(msg.result);
    };
    ws.onerror = () => reject(new Error("devtools socket failed"));
    ws.onopen = () => resolve({
      send: (method, params = {}) => new Promise((res, rej) => {
        id += 1;
        pending.set(id, { resolve: res, reject: rej });
        ws.send(JSON.stringify({ id, method, params }));
      }),
    });
  });
}

(async () => {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const userData = path.join(repo, ".nyx-dev", "spike-profile");
  app = spawn(electronExe, [
    captureDir,
    "--user-data-dir=" + userData,
    "--out=" + outDir,
    "--remote-debugging-port=" + port,
    ...(loopbackOnly ? ["--loopback-only"] : ["--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + fakeMic]),
  ], { env, stdio: ["ignore", "pipe", "pipe"] });
  const log = [];
  app.stdout.on("data", (d) => log.push(String(d).trim()));
  app.stderr.on("data", (d) => log.push(String(d).trim()));
  app.on("exit", () => { app = null; });

  const target = await waitFor(async () => {
    const list = await (await fetch("http://127.0.0.1:" + port + "/json")).json();
    return list.find((t) => t.type === "page" && t.url.endsWith("index.html"));
  }, 15000, "the capture page");
  const cdp = await connect(target.webSocketDebuggerUrl);
  const run = async (expression, { userGesture = false } = {}) => {
    const r = await cdp.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails.exception || r.exceptionDetails));
    return r.result.value;
  };
  const shot = async (name) => {
    const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(shots, name), Buffer.from(data, "base64"));
  };
  const click = async (id) => {
    const p = await run("(() => { const r = document.getElementById('" + id + "').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()");
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
      await cdp.send("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: type === "mouseMoved" ? 0 : 1 });
    }
  };

  await waitFor(() => run("typeof captureApi === 'object' && document.body.dataset.fake !== undefined"), 10000, "page scripts");
  const safeMic = loopbackOnly ? "loopbackOnly" : "fake";
  if ((await run("document.body.dataset." + safeMic)) !== "true") fail(3, "the app did not report the " + safeMic + " switch; not clicking Start");

  // Gate checks before any click: the handler and the permission handler must refuse while idle.
  const gate = await run("(async () => { const out = {}; const tries = { display: () => navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }), mic: () => navigator.mediaDevices.getUserMedia({ audio: true }) };"
    + " for (const [k, fn] of Object.entries(tries)) { try { const s = await Promise.race([fn(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000))]); s.getTracks().forEach((t) => t.stop()); out[k] = 'GRANTED'; } catch (e) { out[k] = e.name + ': ' + e.message; } } return out; })()", { userGesture: true });
  const foldersBefore = fs.existsSync(outDir) ? fs.readdirSync(outDir).filter((n) => n !== "shots") : [];
  await shot("idle.png");

  await click("start");
  const clickedAt = Date.now();
  const watchdog = setTimeout(() => fail(4, "20 s cap reached: killed Electron"), CAP_MS);
  await waitFor(() => run("document.getElementById('status').textContent.startsWith('Recording:') || document.body.dataset.state === 'error'"), 10000, "recording to start");
  const state = await run("document.body.dataset.state");
  if (state === "error") fail(5, "capture did not start: " + (await run("document.getElementById('status').textContent")) + "\n" + log.join("\n"));
  const status = await run("document.getElementById('status').textContent");
  if (!(loopbackOnly ? /microphone off/ : /fake/i).test(status)) {
    fs.rmSync(outDir, { recursive: true, force: true });
    fail(6, "the microphone is neither off nor the fake device (" + status + "); recording deleted");
  }
  const indicatorWhileRecording = await run("!document.getElementById('rec-bar').hidden");
  if (playWav) {
    await sleep(1500);
    player = spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(__dirname, "play-wav.ps1"), "-Path", playWav], { stdio: "ignore" });
  }
  await sleep(3000);
  await shot("recording.png");
  await sleep(Math.max(0, seconds * 1000 - (Date.now() - clickedAt)));
  await click("stop");
  await waitFor(() => run("document.body.dataset.state === 'stopped'"), 8000, "the recording to be saved");
  const indicatorAfterStop = await run("!document.getElementById('rec-bar').hidden");
  const result = await run("document.getElementById('result').textContent");
  await shot("stopped.png");
  clearTimeout(watchdog);
  console.log(JSON.stringify({ gate, indicatorWhileRecording, indicatorAfterStop, status, result, foldersBeforeStart: foldersBefore, shots }, null, 2));
  killAll();
  await sleep(500);
  process.exit(0);
})().catch((err) => fail(1, err.stack || String(err)));
