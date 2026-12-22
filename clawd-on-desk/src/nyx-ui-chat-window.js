"use strict";

// Controller for the new chat window (surface "chat"). The nyx-ui host creates
// and destroys the window; this decides where it sits, how big each mode is,
// when it follows the pet, and how the first intent reaches the renderer.
//
// It follows the old bubble's rules (side picked by pickSide, the owner's saved
// offsets) and adds three sizes: compact, conversation and workspace.

const { pickSide, computeBubbleBoundsForSide, EDGE_MARGIN } = require("./nyx-bubble-placement");
const { keepOutOfTaskbar: defaultKeepOutOfTaskbar } = require("./taskbar");

const SURFACE = "chat";
const SAVE_DELAY_MS = 400;
const NOTE_MAX_CHARS = 500;
const FALLBACK_WORK_AREA = Object.freeze({ x: 0, y: 0, width: 1280, height: 800 });

const MODES = Object.freeze({
  compact: Object.freeze({ width: 440, height: 380, minWidth: 360, minHeight: 240 }),
  conversation: Object.freeze({ width: 560, height: 620, minWidth: 420, minHeight: 360 }),
  workspace: Object.freeze({ width: 960, height: 680, minWidth: 720, minHeight: 480 }),
});

function isRect(rect) {
  return !!rect && [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) && rect.width > 0 && rect.height > 0;
}

function assertMode(value) {
  if (typeof value !== "string" || !Object.prototype.hasOwnProperty.call(MODES, value)) {
    throw new Error("Unknown chat mode: " + String(value).slice(0, 32));
  }
  return value;
}

// The text a toast hands to the chat (intent.note) is untrusted: one line of plain text,
// at most 500 characters (code points: the cut never splits a surrogate pair). Anything that is
// not a string gives "". Format characters (direction overrides, zero-width space, the byte order
// mark, tag characters) are removed without a gap, except the joiners that emoji sequences and
// Indic and Persian scripts need (ZWJ, ZWNJ); control characters become spaces.
function normalizeNote(text) {
  if (typeof text !== "string") return "";
  const clean = text
    .replace(/\p{Cf}/gu, (c) => (c === "\u200C" || c === "\u200D" ? c : ""))
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(clean).slice(0, NOTE_MAX_CHARS).join("").trim();
}

function clampInto(bounds, workArea) {
  const maxX = workArea.x + workArea.width - EDGE_MARGIN - bounds.width;
  const maxY = workArea.y + workArea.height - EDGE_MARGIN - bounds.height;
  return {
    x: Math.round(Math.max(workArea.x + EDGE_MARGIN, Math.min(bounds.x, maxX))),
    y: Math.round(Math.max(workArea.y + EDGE_MARGIN, Math.min(bounds.y, maxY))),
    width: Math.round(bounds.width),
    height: Math.round(bounds.height),
  };
}

function createChatWindow(options = {}) {
  const { host, getPetBounds, getWorkAreaFor, getBubblePos, readSizes, writeSizes, send, onClose, onOpen } = options;
  if (!host) throw new Error("createChatWindow requires host");
  const setTimeoutFn = options.setTimeoutFn || setTimeout;
  const clearTimeoutFn = options.clearTimeoutFn || clearTimeout;
  const keepOutOfTaskbar = options.keepOutOfTaskbar || defaultKeepOutOfTaskbar;

  let win = null;
  let mode = "compact";
  let userMoved = false;     // the owner moved or resized the window: stop following the pet
  let applying = false;      // our own setBounds is running
  let dragging = false;      // the pet is being dragged
  let hiddenForDrag = false;
  let ready = false;         // the renderer has taken its first intent
  let pending = null;        // intent waiting for the renderer
  let release = null;        // keep-alive from host.hold
  let saveTimer = null;
  let sizes = null;

  function liveWindow() {
    return win && !win.isDestroyed() && host.isOpen(SURFACE) ? win : null;
  }

  function currentPet() {
    let pet = null;
    try { pet = typeof getPetBounds === "function" ? getPetBounds() : null; } catch { pet = null; }
    return isRect(pet) ? pet : null;
  }

  function workAreaOf(rect) {
    let area = null;
    try { area = typeof getWorkAreaFor === "function" ? getWorkAreaFor(rect) : null; } catch { area = null; }
    return isRect(area) ? area : FALLBACK_WORK_AREA;
  }

  function bubblePos() {
    let pos = null;
    try { pos = typeof getBubblePos === "function" ? getBubblePos() : null; } catch { pos = null; }
    return { side: "auto", dx: 0, dy: 0, ...(pos && typeof pos === "object" ? pos : {}) };
  }

  // Saved sizes, read once. Anything that is not a pair of finite numbers is ignored.
  function savedSizes() {
    if (sizes) return sizes;
    let raw = null;
    try { raw = typeof readSizes === "function" ? readSizes() : null; } catch { raw = null; }
    sizes = {};
    for (const name of Object.keys(MODES)) {
      const entry = raw && raw[name];
      if (entry && Number.isFinite(entry.width) && Number.isFinite(entry.height)) {
        sizes[name] = { width: Math.round(entry.width), height: Math.round(entry.height) };
      }
    }
    return sizes;
  }

  // The size for a mode: the requested size (or the saved one, or the default),
  // at least the mode's minimum and at most the work area.
  function fit(name, wanted, workArea) {
    const def = MODES[name];
    const saved = savedSizes()[name];
    const base = wanted || saved || def;
    let width = Math.max(def.minWidth, Math.round(base.width));
    let height = Math.max(def.minHeight, Math.round(base.height));
    if (workArea) {
      width = Math.min(width, workArea.width - 2 * EDGE_MARGIN);
      height = Math.min(height, workArea.height - 2 * EDGE_MARGIN);
    }
    return { width, height };
  }

  // Where the window goes for a mode: beside the pet, or where the owner left it, at the mode's size.
  function boundsFor(w, name, wanted) {
    const current = w.getBounds();
    const pet = currentPet();
    const follow = !!pet && !userMoved;
    const workArea = workAreaOf(follow ? pet : current);
    const { width, height } = fit(name, wanted, workArea);
    let bounds;
    if (follow) {
      const pos = bubblePos();
      const side = pickSide(pet, workArea, width, height, pos.side);
      bounds = computeBubbleBoundsForSide(side, pet, workArea, width, height, { offsetDx: pos.dx, offsetDy: pos.dy });
    } else {
      bounds = clampInto({ x: current.x, y: current.y, width, height }, workArea);
    }
    return bounds;
  }

  function layout(name, wanted) {
    const w = liveWindow();
    if (!w) return null;
    const bounds = boundsFor(w, name, wanted);
    applying = true;
    try { w.setBounds(bounds); } finally { applying = false; }
    return { width: bounds.width, height: bounds.height };
  }

  function applyMode(name, wanted) {
    const w = liveWindow();
    if (!w) return null;
    const def = MODES[name];
    const current = w.getBounds();
    const bounds = boundsFor(w, name, wanted);
    // One pass, so the window never shows an intermediate size: first a minimum no larger than the
    // current or the new size (shrinking from workspace must not clamp to the old minimum, and a
    // minimum above the current size can make the window grow on its own), then the bounds, then
    // the mode's minimum (never above the bounds a small work area allows).
    applying = true;
    try {
      w.setMinimumSize(Math.min(def.minWidth, current.width, bounds.width), Math.min(def.minHeight, current.height, bounds.height));
      w.setBounds(bounds);
      w.setMinimumSize(Math.min(def.minWidth, bounds.width), Math.min(def.minHeight, bounds.height));
    } finally {
      applying = false;
    }
    return { width: bounds.width, height: bounds.height };
  }

  function saveSize() {
    saveTimer = null;
    const w = liveWindow();
    if (!w) return;
    const bounds = w.getBounds();
    const known = savedSizes()[mode] || MODES[mode];
    if (known.width === bounds.width && known.height === bounds.height) return;
    sizes = { ...savedSizes(), [mode]: { width: bounds.width, height: bounds.height } };
    try { if (typeof writeSizes === "function") writeSizes(sizes); } catch { /* best effort */ }
  }

  function flushSave() {
    if (saveTimer == null) return;
    clearTimeoutFn(saveTimer);
    saveSize();
  }

  function onUserBounds() {
    if (applying) return;
    userMoved = true;
    if (saveTimer != null) clearTimeoutFn(saveTimer);
    saveTimer = setTimeoutFn(saveSize, SAVE_DELAY_MS);
  }

  function onClosed() {
    if (saveTimer != null) clearTimeoutFn(saveTimer);
    saveTimer = null;
    unbind();
    release = null;      // the host dropped its holds with the window
    userMoved = false;
    hiddenForDrag = false;
    ready = false;
    pending = null;
    if (typeof onClose === "function") onClose();
  }

  function bind(w) {
    if (win === w) return;
    unbind();
    win = w;
    ready = false;
    pending = null;
    release = null;
    userMoved = false;
    hiddenForDrag = false;
    w.on("moved", onUserBounds);
    w.on("resized", onUserBounds);
    w.on("closed", onClosed);
  }

  function unbind() {
    if (!win) return;
    for (const [name, fn] of [["moved", onUserBounds], ["resized", onUserBounds], ["closed", onClosed]]) {
      if (typeof win.removeListener === "function") win.removeListener(name, fn);
    }
    win = null;
  }

  // Before the renderer has taken its first intent, intents queue and merge;
  // after that they go out as a push. Each intent is delivered exactly once.
  function pushIntent(intent) {
    if (!intent || typeof intent !== "object") return;
    if (ready && liveWindow()) send("intent", intent);
    else pending = { ...(pending || {}), ...intent };
  }

  function takeIntent() {
    ready = true;
    const intent = pending;
    pending = null;
    return intent;
  }

  // The chat is about to show: the owner of the hook (main.js) closes the hover strip first.
  // A failing hook must not keep the window from opening.
  function notifyOpen() {
    if (typeof onOpen !== "function") return;
    try { onOpen(); } catch { /* the window opens anyway */ }
  }

  function open(intent) {
    const wanted = intent && typeof intent === "object" ? intent : {};
    const next = wanted.mode === undefined ? mode : assertMode(wanted.mode);
    notifyOpen();
    const w = host.open(SURFACE);
    bind(w);
    flushSave();
    mode = next;
    applyMode(mode);
    const sent = { ...wanted, mode };
    if ("note" in sent) {
      const note = normalizeNote(sent.note);
      if (note) sent.note = note;
      else delete sent.note;
    }
    pushIntent(sent);
  }

  // A chat window the host opened without us (--nyx-open=ui:chat, app.openSurface):
  // bind it and place it by the same rules, so holds, modes and intents work.
  function adopt(candidate) {
    if (!candidate || win === candidate || candidate.isDestroyed() || !host.isOpen(SURFACE)) return;
    notifyOpen();
    bind(candidate);
    applyMode(mode);
  }

  function close() {
    host.close(SURFACE);
  }

  function toggle() {
    if (liveWindow()) close();
    else open({});
  }

  function setMode(next) {
    assertMode(next);
    flushSave();
    mode = next;
    if (!liveWindow()) {
      const pet = currentPet();
      return fit(next, null, pet ? workAreaOf(pet) : null);
    }
    return applyMode(next);
  }

  function reposition() {
    const w = liveWindow();
    if (!w || dragging || userMoved || !w.isVisible() || !currentPet()) return;
    const { width, height } = w.getBounds();
    layout(mode, { width, height });
  }

  // The window hides while the pet is dragged and returns on the side that fits
  // the drop, like the old bubble.
  function setPetDragging(value) {
    const was = dragging;
    dragging = !!value;
    const w = liveWindow();
    if (!w) return;
    if (dragging && !was && w.isVisible()) {
      hiddenForDrag = true;
      w.hide();
    } else if (!dragging && was && hiddenForDrag) {
      hiddenForDrag = false;
      if (!userMoved && currentPet()) {
        const { width, height } = w.getBounds();
        layout(mode, { width, height });
      }
      w.showInactive();
      // Windows can drop the creation-time flag when a window is shown without activation (taskbar.js).
      keepOutOfTaskbar(w);
    }
  }

  // One keep-alive however many callers say busy.
  function hold(busy) {
    if (busy) {
      if (release || !liveWindow()) return;
      release = host.hold(SURFACE, "busy");
    } else if (release) {
      const done = release;
      release = null;
      done();
    }
  }

  function pause() {
    if (liveWindow()) send("pause");
  }

  function isOpen() {
    return !!liveWindow();
  }

  function dispose() {
    if (saveTimer != null) clearTimeoutFn(saveTimer);
    saveTimer = null;
    const done = release;
    release = null;
    unbind();
    ready = false;
    pending = null;
    if (done) done();
  }

  return { open, adopt, close, toggle, setMode, reposition, setPetDragging, hold, pause, pushIntent, takeIntent, isOpen, dispose };
}

module.exports = { createChatWindow, normalizeNote, MODES, SURFACE };
