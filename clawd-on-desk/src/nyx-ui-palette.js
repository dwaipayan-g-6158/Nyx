"use strict";

// Command palette window (plan A3 Task 8). The nyx-ui host creates and destroys
// the window; this decides when it opens and closes, closes it on blur, and times
// how long it takes to become usable.
//
// Latency gate: a cold open is measured from toggle() to the page's ready call. If
// the median cold open is over PALETTE_BUDGET_MS in the real app, set
// PALETTE_KEEP_ALIVE to true and raise the palette's idleCloseMs in
// nyx-ui-surfaces.js to 1800000 (the host destroys a hidden window after it).
// Module conventions: docs/superpowers/plans/SEAMS.md (create(deps) reads nothing).

const { armBlurClose, holdOpen } = require("./nyx-ui-transient");
const { parseDue, buildSnipPrompt } = require("./nyx-palette-text");
const { createTasksService } = require("./nyx-ui-tasks");
const tools = require("./nyx-tools");

const SURFACE = "palette";
const PALETTE_KEEP_ALIVE = true;
const PALETTE_BUDGET_MS = 300;
const HISTORY = 50;

function medianOf(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length / 2) - 1];
}

function createPaletteController(options = {}) {
  const { host } = options;
  if (!host) throw new Error("createPaletteController requires host");
  const now = options.now || Date.now;
  const keepAlive = options.keepAlive === undefined ? PALETTE_KEEP_ALIVE : !!options.keepAlive;
  const log = options.log || (() => {});

  let win = null;
  let shown = false;
  let blurGuard = null;
  let pending = null; // { startedAt, cold } for the open that is waiting for the page's ready call
  const opens = [];

  function live() {
    return win && !win.isDestroyed() && host.isOpen(SURFACE) ? win : null;
  }

  function disarm() {
    if (blurGuard) blurGuard.dispose();
    blurGuard = null;
  }

  function onClosed() {
    disarm();
    win = null;
    shown = false;
    pending = null;
  }

  function bind(next) {
    if (win === next) return;
    disarm();
    win = next;
    next.on("closed", onClosed);
  }

  function isShown() {
    return shown && !!live();
  }

  function show() {
    const cold = !host.isOpen(SURFACE);
    const startedAt = now();
    const next = host.open(SURFACE);
    pending = { startedAt, cold };
    bind(next);
    next.setSkipTaskbar(true);
    disarm();
    blurGuard = armBlurClose(SURFACE, next, hide);
    shown = true;
    // A kept-alive page is not remounted: tell it to clear itself and take focus.
    if (!cold) host.broadcast(SURFACE, "shown", {});
    return "opened";
  }

  function hide() {
    const current = live();
    shown = false;
    pending = null;
    disarm();
    if (!current) return;
    if (keepAlive) current.hide();
    else host.close(SURFACE);
  }

  function toggle() {
    if (isShown()) {
      hide();
      return "closed";
    }
    return show();
  }

  // Called by the page once it is mounted (cold) or has handled "shown" (warm).
  function ready() {
    if (!pending) return null;
    const entry = { ms: Math.max(0, Math.round(now() - pending.startedAt)), cold: pending.cold };
    pending = null;
    opens.push(entry);
    if (opens.length > HISTORY) opens.shift();
    log("[nyx-ui] palette ready in " + entry.ms + " ms (" + (entry.cold ? "cold" : "warm") + ")");
    return entry;
  }

  function stats() {
    const p50ColdMs = medianOf(opens.filter((entry) => entry.cold).map((entry) => entry.ms));
    return { opens: opens.map((entry) => ({ ...entry })), p50ColdMs, overBudget: p50ColdMs !== null && p50ColdMs > PALETTE_BUDGET_MS };
  }

  return { toggle, hide, ready, stats, isShown };
}

// ---- native actions (Task 9) ----
// Shared by the palette and the radial menu: each runs for the surface that called it
// (host.getSurfaceForSender) and returns plain data, optionally { next: { domain, method,
// payload } } for the page to follow once, or { message } to show.

const NO_TIME = "Saved as a task with no reminder time. Add a time like \u201Cin 10 minutes\u201D or \u201Ctomorrow at 9am\u201D to be reminded.";
const SNIP_HELP = "Could not read the copied screen area. Press Win+Shift+S, select an area, then try again.";

function createPaletteNatives(options = {}) {
  const { host, store, broadcast, getMenuCtx } = options;
  const now = options.now || Date.now;
  const dialog = options.dialog || { showOpenDialog: (...args) => require("electron").dialog.showOpenDialog(...args) };
  const readSnip = options.readSnip || (() => tools.readSnip());
  const isWin = options.isWin === undefined ? process.platform === "win32" : options.isWin;
  const getSurface = options.getSurface || ((id) => require("./nyx-ui-surfaces").getSurface(id));
  const getParent = options.getParent || ((sender) => {
    try { return require("electron").BrowserWindow.fromWebContents(sender) || null; } catch { return null; }
  });

  let tasks = null;
  function tasksService() {
    if (!tasks) {
      tasks = createTasksService({
        store,
        now,
        newId: options.newId,
        emit: (event, payload) => broadcast("tasks", event, payload),
      });
    }
    return tasks;
  }

  function surfaceOf(context) {
    const sender = context && context.sender;
    return sender && typeof host.getSurfaceForSender === "function" ? host.getSurfaceForSender(sender) : null;
  }

  // Keeps the calling surface open while a native dialog or a slow native call runs: its blur
  // guard ignores the blur and the host's idle timer does not run.
  async function whileOpen(context, run) {
    const id = surfaceOf(context);
    if (!id) return run();
    let release = () => {};
    try { release = host.hold(id, "native"); } catch { /* not a surface the host can hold */ }
    try {
      return await holdOpen(id, run());
    } finally {
      release();
    }
  }

  async function analyseDocument(_payload, context) {
    return whileOpen(context, async () => {
      const parent = getParent(context && context.sender);
      const settings = { title: "Choose a document to analyse", properties: ["openFile"], filters: tools.documentFilters };
      const result = parent ? await dialog.showOpenDialog(parent, settings) : await dialog.showOpenDialog(settings);
      if (!result || result.canceled || !Array.isArray(result.filePaths) || !result.filePaths.length) return null;
      return { next: { domain: "chat", method: "startWithDocument", payload: { paths: [result.filePaths[0]], action: "summarize" } } };
    });
  }

  async function explainSnip(_payload, context) {
    if (!isWin) return { message: "Screen snips are only available on Windows." };
    return whileOpen(context, async () => {
      let text;
      try {
        text = await readSnip();
      } catch {
        return { message: SNIP_HELP };
      }
      if (!text || !String(text).trim()) return { message: "No readable text found in the copied snip." };
      return { next: { domain: "chat", method: "ask", payload: { source: "snip", text: buildSnipPrompt(text) } } };
    });
  }

  // Without a recognised time the task is still saved, but nothing will remind the owner: say so
  // (the page shows a message instead of closing).
  function createReminder(payload) {
    const { text, due, repeat } = parseDue(payload && payload.text, now());
    const task = tasksService().add(due === null ? { text } : { text, due, ...(repeat ? { repeat } : {}) });
    if (due !== null) return { task, scheduled: true };
    return { task, scheduled: false, message: NO_TIME };
  }

  // The new settings surface when it exists, otherwise the classic window. A settings window that
  // is already open is reopened so the page starts on the requested section.
  function openSettingsAt(section) {
    if (!getSurface("settings")) {
      const menuCtx = typeof getMenuCtx === "function" ? getMenuCtx() : null;
      if (!menuCtx || typeof menuCtx.openSettingsWindow !== "function") throw new Error("Settings are not ready yet");
      menuCtx.openSettingsWindow();
      return { ok: true };
    }
    if (section && host.isOpen("settings")) host.close("settings");
    host.open("settings", section ? { query: { section } } : undefined);
    return { ok: true };
  }

  return {
    analyseDocument,
    explainSnip,
    createReminder,
    openSettings: () => openSettingsAt(null),
    openMemory: () => openSettingsAt("memory"),
  };
}

function create(deps) {
  // Late reads: main.js builds the host and the logger around registration.
  const lateHost = {
    open: (id, opts) => deps.host.open(id, opts),
    close: (id) => deps.host.close(id),
    isOpen: (id) => deps.host.isOpen(id),
    broadcast: (domain, event, data) => deps.host.broadcast(domain, event, data),
    hold: (id, reason) => deps.host.hold(id, reason),
    getSurfaceForSender: (sender) => deps.host.getSurfaceForSender(sender),
  };
  const log = (...args) => { if (deps.log) deps.log(...args); };
  const controller = createPaletteController({ host: lateHost, log });
  let natives = null;
  const native = () => {
    if (!natives) {
      natives = createPaletteNatives({
        host: lateHost,
        store: { read: () => deps.store.read(), update: (mutator) => deps.store.update(mutator) },
        broadcast: (domain, event, payload) => deps.host.broadcast(domain, event, payload),
        getMenuCtx: () => (deps.getMenuCtx ? deps.getMenuCtx() : null),
      });
    }
    return natives;
  };
  return {
    handlers: {
      toggle: () => controller.toggle(),
      hide: () => controller.hide(),
      ready: () => controller.ready(),
      stats: () => controller.stats(),
      analyseDocument: (payload, context) => native().analyseDocument(payload, context),
      explainSnip: (payload, context) => native().explainSnip(payload, context),
      createReminder: (payload) => native().createReminder(payload),
      openSettings: () => native().openSettings(),
      openMemory: () => native().openMemory(),
    },
    // For main.js: nyxUi.modules.palette?.toggle() from the global shortcut.
    toggle: () => controller.toggle(),
    controller,
  };
}

module.exports = { create, createPaletteController, createPaletteNatives, PALETTE_KEEP_ALIVE, PALETTE_BUDGET_MS, SURFACE };
