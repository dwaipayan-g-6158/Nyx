"use strict";

// Throwaway Electron page for the call-brief spike. It owns the recorder state, so the display-media
// handler (loopback audio) is only ever granted while a real click has started a recording.
const { app, BrowserWindow, desktopCapturer, ipcMain, nativeImage, session } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { createRecorderState, createDisplayMediaHandler } = require("./recorder-state");
const { createWavFileWriter, floatToPcm16 } = require("./wav-writer");
const { findSeqGaps } = require("./continuity");
const { buildConsentLog } = require("./consent-log");

const TITLE = "Nyx call capture spike";
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");

function switchValue(name) {
  const prefix = "--" + name + "=";
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : null;
}

// Never the default profile: an explicit userData keeps this spike away from every other Electron app.
const userDataDir = path.resolve(switchValue("user-data-dir") || path.join(REPO_ROOT, ".nyx-dev", "spike-profile"));
app.setPath("userData", userDataDir);
const outRoot = path.resolve(switchValue("out") || path.join(REPO_ROOT, ".nyx-dev", "spike", "capture"));

// --loopback-only: no microphone at all (the mic permission is refused and there is no You track). Real
// system-audio test runs use it, because Chromium's fake-device switch also replaces the loopback stream.
const loopbackOnly = app.commandLine.hasSwitch("loopback-only");
const rec = createRecorderState();
let win = null;
let cap = null; // the recording in progress: { dir, clickAt, startedAt, mode, confirmedAt, tracks }

function log(...args) {
  console.log("[capture]", ...args);
}

function stamp(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, "0");
  return "" + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
}

function redDot() {
  const size = 16;
  const px = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if ((x - 7.5) ** 2 + (y - 7.5) ** 2 <= 7 ** 2) px.set([0x26, 0x26, 0xDC, 0xFF], (y * size + x) * 4); // BGRA
    }
  }
  return nativeImage.createFromBitmap(px, { width: size, height: size });
}

// The one place that shows the recording indicator, driven only by the recorder state.
function syncIndicator() {
  if (!win || win.isDestroyed()) return;
  const on = rec.indicatorVisible();
  win.setTitle(on ? "REC - " + TITLE : TITLE);
  win.setOverlayIcon(on ? redDot() : null, on ? "Recording" : "");
  win.webContents.send("capture:state", { state: rec.state, indicator: on });
}

function newTrack(dir, file) {
  return { file, writer: createWavFileWriter(fs, path.join(dir, file)), batches: [], startFrame: null };
}

function closeTracks() {
  return Object.values(cap.tracks).map((t) => {
    const { samples } = t.writer.close();
    return { file: t.file, samples, seqGaps: findSeqGaps(t.batches), startFrame: t.startFrame };
  });
}

function finish() {
  const stoppedAt = Date.now();
  rec.stop();
  const tracks = closeTracks();
  const dir = cap.dir;
  const consent = buildConsentLog({
    clickAt: cap.clickAt,
    startedAt: cap.startedAt,
    stoppedAt,
    mode: cap.mode,
    confirmedAt: cap.confirmedAt,
    tracks,
    echoCancellation: cap.echoCancellation,
    indicator: true,
    devices: cap.devices,
  });
  fs.writeFileSync(path.join(dir, "consent.json"), JSON.stringify(consent, null, 2));
  cap = null;
  syncIndicator();
  log("saved", dir, JSON.stringify(tracks));
  return { ok: true, dir, consent };
}

function abort(reason) {
  rec.stop();
  if (cap) {
    closeTracks();
    fs.rmSync(cap.dir, { recursive: true, force: true });
    cap = null;
  }
  syncIndicator();
  log("aborted", reason || "");
  return { ok: true };
}

function trusted(event) {
  if (!win || event.sender !== win.webContents) throw new Error("untrusted sender");
}

ipcMain.handle("capture:info", (event) => {
  trusted(event);
  return { userData: userDataDir, outRoot, loopbackOnly, fakeDevices: app.commandLine.hasSwitch("use-fake-device-for-media-stream") };
});

ipcMain.handle("capture:begin", (event, payload) => {
  trusted(event);
  const { type, isTrusted, mode, confirmedAt } = payload || {};
  if (mode !== "local-only" && mode !== "announced") return { ok: false, error: "Pick a consent mode first." };
  if (mode === "announced" && !Number.isFinite(confirmedAt)) return { ok: false, error: "Confirm that everyone was told first." };
  if (!rec.start({ type, isTrusted })) {
    return { ok: false, error: rec.state === "idle" ? "Recording starts only from a real click." : "One recording per launch. Restart the app." };
  }
  const clickAt = Date.now();
  const dir = path.join(outRoot, stamp(clickAt));
  fs.mkdirSync(dir, { recursive: true });
  cap = { dir, clickAt, startedAt: null, mode, confirmedAt, echoCancellation: false, devices: null, tracks: loopbackOnly ? { them: newTrack(dir, "them.wav") } : { you: newTrack(dir, "you.wav"), them: newTrack(dir, "them.wav") } };
  syncIndicator();
  log("recording requested by a click; folder", dir);
  return { ok: true, dir };
});

ipcMain.handle("capture:started", (event, payload) => {
  trusted(event);
  if (!cap) return { ok: false };
  cap.startedAt = Date.now();
  cap.echoCancellation = Boolean(payload && payload.echoCancellation);
  cap.devices = payload && payload.devices ? payload.devices : null;
  log("capturing", JSON.stringify(cap.devices));
  return { ok: true };
});

ipcMain.on("capture:pcm", (event, batch) => {
  if (!win || event.sender !== win.webContents || !cap || rec.state !== "recording") return;
  const track = batch && cap.tracks[batch.track];
  if (!track || !(batch.data instanceof Float32Array) || !Number.isFinite(batch.seq)) return;
  if (track.startFrame === null) track.startFrame = batch.seq;
  track.batches.push({ seq: batch.seq, frames: batch.data.length });
  track.writer.append(floatToPcm16(batch.data));
});

ipcMain.handle("capture:end", (event) => {
  trusted(event);
  if (!cap || rec.state !== "recording" || cap.startedAt === null) return { ok: false, error: "not recording" };
  return finish();
});

ipcMain.handle("capture:abort", (event, reason) => {
  trusted(event);
  return abort(reason);
});

app.whenReady().then(() => {
  log("userData", userDataDir);
  const ses = session.defaultSession;
  ses.setDisplayMediaRequestHandler(createDisplayMediaHandler({
    getSources: () => desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 0, height: 0 } }),
    allow: () => rec.state === "recording",
  }));
  ses.setPermissionRequestHandler((_wc, permission, callback, details) => {
    // getDisplayMedia asks for "media" with no mediaTypes; getUserMedia lists "audio". Loopback-only refuses the latter.
    const mediaTypes = (details && details.mediaTypes) || [];
    const micRequest = mediaTypes.length > 0;
    const granted = rec.state === "recording" && ((permission === "media" && !(loopbackOnly && micRequest)) || permission === "display-capture");
    log("permission", permission, JSON.stringify(mediaTypes), granted ? "granted" : "denied");
    callback(granted);
  });

  win = new BrowserWindow({
    width: 540,
    height: 560,
    resizable: false,
    title: TITLE,
    backgroundColor: "#0B0D14",
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.removeMenu();
  win.on("page-title-updated", (event) => event.preventDefault());
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.on("close", () => {
    if (cap && rec.state === "recording" && cap.startedAt !== null) finish();
    else if (cap) abort("window closed");
  });
  win.loadFile(path.join(__dirname, "index.html"));
});

app.on("window-all-closed", () => app.quit());
