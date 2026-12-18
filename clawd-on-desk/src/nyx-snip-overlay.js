"use strict";

// The Electron half of the screen snip: one frameless overlay per display that
// shows the frozen frame and returns the dragged rectangle, plus the factory
// that wires nyx-snip.js to desktopCapturer, BrowserWindow and fs. Electron is
// injected so the tests run under plain node.

const path = require("node:path");
const crypto = require("node:crypto");
const fs = require("node:fs");
const { createSnip, SNIP_TIMEOUT_MS, MIN_SELECTION_DIP } = require("./nyx-snip");

const FRAME_CHANNEL = "nyx-snip:frame";
const SELECT_CHANNEL = "nyx-snip:select";
const CANCEL_CHANNEL = "nyx-snip:cancel";

// Dragging to a display's edge leaves x + width a float rounding above the
// width, so the edge check allows this much.
const EDGE_TOLERANCE_DIP = 0.001;

// bounds is the display's own bounds; only its size matters, as the rect is
// relative to the display.
function validRect(rect, bounds) {
  if (!rect || typeof rect !== "object") return null;
  const { x, y, width, height } = rect;
  for (const n of [x, y, width, height]) {
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0) return null;
  }
  if (width < MIN_SELECTION_DIP || height < MIN_SELECTION_DIP) return null;
  if (x + width > bounds.width + EDGE_TOLERANCE_DIP || y + height > bounds.height + EDGE_TOLERANCE_DIP) return null;
  return { x, y, width, height };
}

// Returns open(frames) -> Promise<{ displayId, rect } | null>. rect is in
// points relative to the display the owner dragged on.
function createOverlayOpener({
  BrowserWindow,
  ipcMain,
  screen,
  htmlPath,
  preloadPath,
  setTimeoutFn = setTimeout,
  clearTimeoutFn = clearTimeout,
  showWindows = true,
}) {
  let active = false;

  return function open(frames) {
    if (active) return Promise.resolve(null);
    active = true;
    return new Promise((resolve) => {
      const overlays = [];
      let settled = false;
      let timer = null;

      function finish(result) {
        if (settled) return;
        settled = true;
        clearTimeoutFn(timer);
        ipcMain.removeListener(SELECT_CHANNEL, onSelect);
        ipcMain.removeListener(CANCEL_CHANNEL, onCancel);
        if (screen) screen.removeListener("display-removed", onDisplayRemoved);
        for (const { win } of overlays) {
          try { if (!win.isDestroyed()) win.close(); } catch { /* already gone */ }
        }
        overlays.length = 0;
        active = false;
        resolve(result);
      }

      function ownerOf(event) {
        return overlays.find(o => event && o.win.webContents === event.sender) || null;
      }

      function onSelect(event, rect) {
        const owner = ownerOf(event);
        if (!owner) return;
        const clean = validRect(rect, owner.display.bounds);
        // The overlay page stops listening once it has sent a rect, so one the host refuses ends the snip:
        // ignoring it would leave Esc and right-click dead and Nyx hidden until the 60 s timeout.
        if (!clean) { finish(null); return; }
        finish({ displayId: owner.display.id, rect: clean });
      }

      function onCancel(event) {
        if (ownerOf(event)) finish(null);
      }

      function onDisplayRemoved() {
        finish(null);
      }

      ipcMain.on(SELECT_CHANNEL, onSelect);
      ipcMain.on(CANCEL_CHANNEL, onCancel);
      if (screen) screen.on("display-removed", onDisplayRemoved);
      timer = setTimeoutFn(() => finish(null), SNIP_TIMEOUT_MS);

      for (const { display, image } of frames) {
        const { x, y, width, height } = display.bounds;
        const win = new BrowserWindow({
          x, y, width, height,
          // Shown once its frame is on the way, so the owner never sees a black window.
          show: false,
          frame: false,
          transparent: false,
          backgroundColor: "#000000",
          alwaysOnTop: true,
          skipTaskbar: true,
          resizable: false,
          movable: false,
          minimizable: false,
          maximizable: false,
          fullscreenable: false,
          hasShadow: false,
          enableLargerThanScreen: true,
          webPreferences: {
            preload: preloadPath,
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            spellcheck: false,
          },
        });
        overlays.push({ win, display });
        // A window created on a display with another scale factor can land a
        // little off; set the bounds again once it exists.
        win.setBounds({ x, y, width, height });
        win.setAlwaysOnTop(true, "screen-saver");
        const wc = win.webContents;
        wc.setWindowOpenHandler(() => ({ action: "deny" }));
        wc.on("will-navigate", (event) => event.preventDefault());
        wc.once("did-finish-load", () => {
          if (settled) return;
          wc.send(FRAME_CHANNEL, { dataUrl: image.toDataURL(), width, height });
          if (showWindows) { win.show(); win.focus(); }
        });
        wc.once("did-fail-load", () => finish(null));
        win.on("closed", () => finish(null));
        Promise.resolve(win.loadFile(htmlPath)).catch(() => finish(null));
      }
    });
  };
}

function physicalSize(display) {
  const scale = display.scaleFactor || 1;
  return {
    width: Math.round(display.bounds.width * scale),
    height: Math.round(display.bounds.height * scale),
  };
}

// The real snip. selectRegion, delay and showWindows exist for tests and the
// smoke; the app passes only electron, ocrImageFile, tmpDir and shouldHide.
function createElectronSnip({ electron, ocrImageFile, tmpDir, shouldHide, selectRegion, delay, showWindows = true }) {
  const { BrowserWindow, ipcMain, screen, desktopCapturer } = electron;
  const open = selectRegion || createOverlayOpener({
    BrowserWindow,
    ipcMain,
    screen,
    htmlPath: path.join(__dirname, "nyx-snip.html"),
    preloadPath: path.join(__dirname, "preload-nyx-snip.js"),
    showWindows,
  });

  async function captureDisplay(display) {
    const all = screen.getAllDisplays();
    const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: physicalSize(display) });
    let source = sources.find(s => s.display_id && String(s.display_id) === String(display.id));
    if (!source) {
      const index = all.findIndex(d => d.id === display.id);
      source = sources[index];
    }
    if (!source || !source.thumbnail || source.thumbnail.isEmpty()) throw new Error("Nyx could not capture the screen");
    return source.thumbnail;
  }

  return createSnip({
    listWindows: () => BrowserWindow.getAllWindows(),
    shouldHide,
    displays: () => screen.getAllDisplays(),
    captureDisplay,
    selectRegion: open,
    ocr: ocrImageFile,
    fs: fs.promises,
    tmpPath: () => path.join(tmpDir, `nyx-snip-${crypto.randomBytes(8).toString("hex")}.png`),
    delay: delay || ((ms) => new Promise(resolve => setTimeout(resolve, ms))),
  });
}

module.exports = { createOverlayOpener, createElectronSnip, FRAME_CHANNEL, SELECT_CHANNEL, CANCEL_CHANNEL };
