"use strict";

// On-demand windows for nyx-ui surfaces: one window per surface id, created
// when opened and destroyed after the surface's idle timeout.

const defaultFs = require("fs");
const os = require("os");
const path = require("path");
const { getSurface: defaultGetSurface } = require("./nyx-ui-surfaces");

const EVENT_CHANNEL = "nyx-ui:event";
const GAP = 8;
const EDGE_MARGIN = 8;
// Electron's backgroundMaterial needs Windows 11 22H2 (build 22621) or later.
const MATERIAL_MIN_BUILD = 22621;
const FALLBACK_WORK_AREA = { x: 0, y: 0, width: 1280, height: 800 };
const DARK_BG = "#0B0D14";
const LIGHT_BG = "#F8FAFC";

function requiredDependency(value, name) {
  if (!value) throw new Error(`createNyxUiHost requires ${name}`);
  return value;
}

// undefined off Windows (leave backgroundMaterial unset); "none" where the
// material is unsupported.
function pickMaterial(material, osRelease, platform = process.platform) {
  if (platform !== "win32") return undefined;
  if (!material || material === "none") return "none";
  const build = Number(String(osRelease || "").split(".")[2]);
  return Number.isFinite(build) && build >= MATERIAL_MIN_BUILD ? material : "none";
}

function clamp(bounds, workArea) {
  const maxX = workArea.x + workArea.width - EDGE_MARGIN - bounds.width;
  const maxY = workArea.y + workArea.height - EDGE_MARGIN - bounds.height;
  return {
    x: Math.round(Math.max(workArea.x + EDGE_MARGIN, Math.min(bounds.x, maxX))),
    y: Math.round(Math.max(workArea.y + EDGE_MARGIN, Math.min(bounds.y, maxY))),
    width: Math.round(bounds.width),
    height: Math.round(bounds.height),
  };
}

// Same side order and spacing as the chat bubble (minicpm-chat.js pickSide /
// computeBubbleBoundsForSide, which are not exported): right, left, below,
// above, then right; clamped to the work area.
function placeNextToPet(pet, workArea, width, height) {
  const right = workArea.x + workArea.width - EDGE_MARGIN;
  const bottom = workArea.y + workArea.height - EDGE_MARGIN;
  const cx = pet.x + pet.width / 2;
  const cy = pet.y + pet.height / 2;
  let x;
  let y;
  if (pet.x + pet.width + GAP + width <= right) {
    x = pet.x + pet.width + GAP; y = cy - height / 2;
  } else if (pet.x - GAP - width >= workArea.x + EDGE_MARGIN) {
    x = pet.x - GAP - width; y = cy - height / 2;
  } else if (pet.y + pet.height + GAP + height <= bottom) {
    x = cx - width / 2; y = pet.y + pet.height + GAP;
  } else if (pet.y - GAP - height >= workArea.y + EDGE_MARGIN) {
    x = cx - width / 2; y = pet.y - GAP - height;
  } else {
    x = pet.x + pet.width + GAP; y = cy - height / 2;
  }
  return clamp({ x, y, width, height }, workArea);
}

function isUsable(bounds) {
  return !!bounds && [bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite)
    && bounds.width > 0 && bounds.height > 0;
}

function workAreaOf(display) {
  return display && isUsable(display.workArea) ? display.workArea : FALLBACK_WORK_AREA;
}

function computeBounds(def, { screen, getPetBounds }) {
  const { width, height } = def;
  if (def.anchor === "pet") {
    const pet = typeof getPetBounds === "function" ? getPetBounds() : null;
    if (isUsable(pet)) return placeNextToPet(pet, workAreaOf(screen.getDisplayMatching(pet)), width, height);
  } else if (def.anchor === "cursor") {
    const point = screen.getCursorScreenPoint();
    return clamp({ x: point.x, y: point.y, width, height }, workAreaOf(screen.getDisplayNearestPoint(point)));
  }
  const wa = workAreaOf(screen.getPrimaryDisplay());
  return {
    x: Math.round(wa.x + (wa.width - width) / 2),
    y: Math.round(wa.y + (wa.height - height) / 2),
    width,
    height,
  };
}

function missingBundlePage(htmlPath) {
  const html = "<!doctype html><html><head><meta charset=\"utf-8\"><title>Nyx</title></head>"
    + "<body style=\"font-family:'Segoe UI Variable','Segoe UI',sans-serif;background:#0B0D14;color:#F8FAFC;padding:24px\">"
    + "<h2>Nyx UI is not built</h2>"
    + "<p>The surface bundle is missing:</p><p><code>" + htmlPath.replace(/[<>&"]/g, "") + "</code></p>"
    + "<p>Run <code>npm run build:ui</code> in clawd-on-desk, then reopen this window.</p>"
    + "</body></html>";
  return "data:text/html;charset=utf-8," + encodeURIComponent(html);
}

function createNyxUiHost(options = {}) {
  const BrowserWindow = requiredDependency(options.BrowserWindow, "BrowserWindow");
  const screen = requiredDependency(options.screen, "screen");
  const distDir = requiredDependency(options.distDir, "distDir");
  const preloadPath = requiredDependency(options.preloadPath, "preloadPath");
  const nativeTheme = options.nativeTheme || { shouldUseDarkColors: true };
  const getPetBounds = options.getPetBounds || (() => null);
  const fs = options.fs || defaultFs;
  const setTimeoutFn = options.setTimeoutFn || setTimeout;
  const clearTimeoutFn = options.clearTimeoutFn || clearTimeout;
  const osRelease = options.osRelease || os.release();
  const platform = options.platform || process.platform;
  const log = options.log || ((...args) => console.warn(...args));
  const getSurface = options.getSurface || defaultGetSurface;
  const icon = options.icon;

  // id -> { id, def, win, webContents, timer, idle, holds }
  const records = new Map();
  // id -> opener for surfaces with external: true (no nyx-ui window)
  const openers = new Map();
  // (id, "closed" | "crashed") listeners: the brief module stops a recording whose indicator went away.
  const closedListeners = new Set();

  function reportClosed(record, reason) {
    if (record.reported) return;
    record.reported = true;
    for (const fn of [...closedListeners]) {
      try { fn(record.id, reason); } catch (err) { log("Nyx UI: surface closed listener failed:", err && err.message); }
    }
  }

  function onSurfaceClosed(fn) {
    if (typeof fn !== "function") throw new TypeError("onSurfaceClosed needs a function");
    closedListeners.add(fn);
    return () => { closedListeners.delete(fn); };
  }

  function isLive(record) {
    return !!record && !record.win.isDestroyed();
  }

  function clearIdle(record) {
    if (record.timer != null) clearTimeoutFn(record.timer);
    record.timer = null;
  }

  function startIdle(record) {
    clearIdle(record);
    record.idle = true;
    // A held surface stays idle-marked but arms no timer; release re-arms it.
    if (record.holds.size > 0) return;
    const timer = setTimeoutFn(() => {
      record.timer = null;
      if (records.get(record.id) === record) close(record.id);
    }, record.def.idleCloseMs);
    if (timer && typeof timer.unref === "function") timer.unref();
    record.timer = timer;
  }

  function forget(record) {
    clearIdle(record);
    record.holds.clear();
    if (records.get(record.id) === record) records.delete(record.id);
  }

  function load(record, query) {
    const { win, id } = record;
    const htmlPath = path.join(distDir, "host.html");
    let pending;
    if (fs.existsSync(htmlPath)) {
      pending = win.loadFile(htmlPath, { query: { ...(query || {}), surface: id } });
    } else {
      log(`Nyx UI: ${htmlPath} is missing; run npm run build:ui`);
      pending = win.loadURL(missingBundlePage(htmlPath));
    }
    Promise.resolve(pending).catch((err) => {
      log(`Nyx UI: loading surface ${id} failed:`, err && err.message ? err.message : String(err));
    });
  }

  function open(id, opts = {}) {
    const def = getSurface(id);
    if (!def) throw new Error(`unknown surface: ${String(id)}`);
    if (def.external) {
      const opener = openers.get(id);
      if (!opener) throw new Error(`no opener registered for surface ${id}`);
      return opener(opts);
    }
    const existing = records.get(id);
    if (isLive(existing)) {
      if (typeof existing.win.isVisible === "function" && !existing.win.isVisible()) existing.win.show();
      existing.win.focus();
      return existing.win;
    }
    if (existing) forget(existing);

    const bounds = computeBounds(def, { screen, getPetBounds });
    const windowOptions = {
      ...bounds,
      title: "Nyx",
      ...(icon ? { icon } : {}),
      show: false,
      frame: def.frame,
      transparent: def.transparent,
      alwaysOnTop: def.alwaysOnTop,
      ...(def.resizable !== undefined ? { resizable: def.resizable } : {}),
      ...(def.minWidth !== undefined ? { minWidth: def.minWidth } : {}),
      ...(def.minHeight !== undefined ? { minHeight: def.minHeight } : {}),
      skipTaskbar: false,
      backgroundColor: def.transparent ? "#00000000" : (nativeTheme.shouldUseDarkColors ? DARK_BG : LIGHT_BG),
      webPreferences: {
        preload: preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        ...(def.partition !== undefined ? { partition: def.partition } : {}),
      },
    };
    const material = pickMaterial(def.material, osRelease, platform);
    if (material !== undefined) windowOptions.backgroundMaterial = material;

    const win = new BrowserWindow(windowOptions);
    // Electron's default File, Edit, View, Window and Help bar has nothing for Nyx. Windows and Linux windows
    // carry their own menu; macOS has one app menu and no removeMenu.
    if (typeof win.removeMenu === "function") win.removeMenu();
    const record = { id, def, win, webContents: win.webContents, timer: null, idle: false, holds: new Set() };
    records.set(id, record);

    win.once("ready-to-show", () => {
      if (!win.isDestroyed()) win.show();
    });
    win.on("closed", () => {
      forget(record);
      reportClosed(record, "closed");
    });
    // A crashed page cannot answer any more: report it and close its window.
    if (win.webContents && typeof win.webContents.on === "function") {
      win.webContents.on("render-process-gone", () => {
        reportClosed(record, "crashed");
        if (records.get(id) === record) close(id);
      });
    }
    win.on("blur", () => startIdle(record));
    win.on("hide", () => startIdle(record));
    win.on("focus", () => { record.idle = false; clearIdle(record); });

    // Idle from the start: a window that never gets focus (a failed load, or a
    // startup window Windows does not activate) still closes after idleCloseMs.
    startIdle(record);
    load(record, opts && opts.query);
    return win;
  }

  function close(id) {
    const record = records.get(id);
    if (!record) return;
    forget(record);
    if (!record.win.isDestroyed()) record.win.destroy();
  }

  function isOpen(id) {
    return isLive(records.get(id));
  }

  function recordFor(webContents) {
    if (!webContents) return null;
    for (const record of records.values()) {
      if (record.webContents === webContents && isLive(record)) return record;
    }
    return null;
  }

  function ownsWebContents(webContents) {
    return !!recordFor(webContents);
  }

  function getSurfaceForSender(webContents) {
    const record = recordFor(webContents);
    return record ? record.id : null;
  }

  function closeForSender(webContents) {
    const record = recordFor(webContents);
    if (!record) return false;
    close(record.id);
    return true;
  }

  function minimizeForSender(webContents) {
    const record = recordFor(webContents);
    if (!record) return false;
    record.win.minimize();
    return true;
  }

  // Resizes the sender's window (the call pill grows and shrinks itself); false when it is not ours.
  function resizeForSender(webContents, width, height) {
    const record = recordFor(webContents);
    if (!record) return false;
    // On Windows a window that is not resizable keeps the size it has: setSize is ignored (measured
    // on the call window), so resizing is unlocked for the call and locked again.
    const win = record.win;
    const locked = typeof win.isResizable === "function" && !win.isResizable();
    if (locked) win.setResizable(true);
    try { win.setSize(width, height); }
    finally { if (locked) win.setResizable(false); }
    return true;
  }

  // A push to one open surface (app:section); false when it is not open.
  function send(id, domain, event, data) {
    const record = records.get(id);
    if (!isLive(record)) return false;
    try { record.webContents.send(EVENT_CHANNEL, domain, event, data); }
    catch (err) { log("Nyx UI: send failed:", err && err.message); return false; }
    return true;
  }

  function broadcast(domain, event, data) {
    for (const record of records.values()) {
      if (!isLive(record)) continue;
      try { record.webContents.send(EVENT_CHANNEL, domain, event, data); }
      catch (err) { log("Nyx UI: broadcast failed:", err && err.message); }
    }
  }

  // Closes every surface that is blurred or hidden now; returns how many.
  function closeIdle() {
    let count = 0;
    for (const record of [...records.values()]) {
      if (!record.idle || record.holds.size > 0) continue;
      close(record.id);
      count += 1;
    }
    return count;
  }

  // Keeps an open surface from being idle-closed (a stream, a recording, a
  // native dialog) until the returned release() runs. Holds are per window:
  // closing the window drops them, and explicit close() still closes it.
  function hold(id, reason) {
    if (!getSurface(id)) throw new Error(`unknown surface: ${String(id)}`);
    const record = records.get(id);
    if (!isLive(record)) return () => {};
    const token = { reason: String(reason || "") };
    record.holds.add(token);
    clearIdle(record);
    return () => {
      if (!record.holds.delete(token)) return;
      if (record.holds.size === 0 && record.idle && records.get(id) === record && isLive(record)) startIdle(record);
    };
  }

  function registerOpener(id, fn) {
    if (typeof fn !== "function") throw new TypeError("registerOpener needs a function");
    openers.set(id, fn);
  }

  function dispose() {
    for (const id of [...records.keys()]) close(id);
  }

  return { open, close, isOpen, onSurfaceClosed, closeForSender, minimizeForSender, resizeForSender, ownsWebContents, getSurfaceForSender, send, broadcast, closeIdle, hold, registerOpener, dispose };
}

module.exports = { createNyxUiHost, pickMaterial, placeNextToPet, computeBounds };
