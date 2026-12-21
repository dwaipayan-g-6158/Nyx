"use strict";

// Screen snip core: hide Nyx's windows, capture every display, let the owner
// drag a region on one of them, crop it, read it with OCR and hand back the
// text, a small thumbnail and the cropped PNG. Every Electron part is injected
// (see nyx-snip-overlay.js for the real ones), so this file runs under plain
// node in tests.
//
// Privacy: full-display frames and the crop live in memory only. The only file
// written is the OCR temp file, deleted in the finally below (one retry if Windows
// still holds it). Nothing here logs
// anything derived from the screen.

const MIN_SELECTION_DIP = 8;
const MAX_LONG_EDGE = 2000;
// The picture Claude gets: the API's recommended long edge (a larger one is resized by the server anyway), and under
// the 5 MB the API accepts for one picture. A busy screen that still exceeds it is sent as a JPEG instead.
const CLAUDE_LONG_EDGE = 1568;
const MAX_CLAUDE_IMAGE_BYTES = 4_500_000;
const CLAUDE_JPEG_QUALITY = 85;
const SNIP_TIMEOUT_MS = 60000;
const CAPTURE_TIMEOUT_MS = 10000;
const HIDE_SETTLE_MS = 120;
const UNLINK_RETRY_MS = 250;
const THUMB_HEIGHT = 48;
const THUMB_MAX_WIDTH = 256;

function normalizeSelection(a, b) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
}

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

// selection is in points relative to its display; the image is that display's
// own capture in physical pixels. scale is points to pixels: one number for
// both axes, or { x, y } when the frame is not exactly the display times its
// factor. Edges are rounded first and the size derived from them, so a
// fractional scale cannot drift the far edge by a pixel.
function cropRect(selection, scale, imageSize) {
  const scaleX = typeof scale === "number" ? scale : scale.x;
  const scaleY = typeof scale === "number" ? scale : scale.y;
  const left = clamp(Math.round(selection.x * scaleX), 0, imageSize.width);
  const top = clamp(Math.round(selection.y * scaleY), 0, imageSize.height);
  const right = clamp(Math.round((selection.x + selection.width) * scaleX), 0, imageSize.width);
  const bottom = clamp(Math.round((selection.y + selection.height) * scaleY), 0, imageSize.height);
  return { x: left, y: top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

function fitLongEdge(size, max) {
  const long = Math.max(size.width, size.height);
  if (long <= max) return { width: size.width, height: size.height };
  const scale = max / long;
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
  };
}

// The chip shows the thumbnail at most 256x48, so a 2000x16 crop must not come
// out 6000x48. Scales to the box, keeping the aspect; never below 1 px.
function fitThumb(size) {
  const scale = Math.min(THUMB_MAX_WIDTH / size.width, THUMB_HEIGHT / size.height);
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
  };
}

function createSnip(deps) {
  const setTimeoutFn = deps.setTimeoutFn || setTimeout;
  const clearTimeoutFn = deps.clearTimeoutFn || clearTimeout;
  let busy = false;

  function hideWindows() {
    const hidden = [];
    for (const win of deps.listWindows()) {
      try {
        if (typeof win.isDestroyed === "function" && win.isDestroyed()) continue;
        if (!win.isVisible()) continue;
        if (deps.shouldHide && !deps.shouldHide(win)) continue;
        const opacity = win.getOpacity();
        win.setOpacity(0);
        hidden.push({ win, opacity });
      } catch {
        // A window closing under us is simply not hidden.
      }
    }
    return hidden;
  }

  function restoreWindows(hidden) {
    for (const entry of hidden.splice(0)) {
      try {
        if (typeof entry.win.isDestroyed === "function" && entry.win.isDestroyed()) continue;
        entry.win.setOpacity(entry.opacity);
      } catch {
        // One failed restore must not stop the others.
      }
    }
  }

  // desktopCapturer can hang (a locked session, a display going to sleep). The
  // walk over the displays gets CAPTURE_TIMEOUT_MS in all; a capture that lands
  // later is dropped, and the walk stops before the next display.
  function captureFrames() {
    let timedOut = false;
    let timer = null;
    const walk = (async () => {
      const taken = [];
      for (const display of deps.displays()) {
        if (timedOut) break;
        taken.push({ display, image: await deps.captureDisplay(display) });
      }
      return taken;
    })();
    const timeout = new Promise((_, reject) => {
      timer = setTimeoutFn(() => {
        timedOut = true;
        reject(new Error("Screen capture timed out."));
      }, CAPTURE_TIMEOUT_MS);
    });
    return Promise.race([walk, timeout]).finally(() => clearTimeoutFn(timer));
  }

  // Windows can hold the file for a moment after OCR (a scanner, the OCR host): one more try, then leave it.
  async function removeTemp(file) {
    try {
      await deps.fs.unlink(file);
    } catch (err) {
      if (err && err.code === "ENOENT") return;
      try {
        await deps.delay(UNLINK_RETRY_MS);
        await deps.fs.unlink(file);
      } catch { /* given up: the OS clears %TEMP% in the end */ }
    }
  }

  async function run() {
    if (busy) return { ok: false, reason: "busy" };
    busy = true;
    let hidden = [];
    let frames = null;
    let tmp = null;
    try {
      hidden = hideWindows();
      await deps.delay(HIDE_SETTLE_MS);
      frames = await captureFrames();
      const choice = await deps.selectRegion(frames);
      // The overlays are gone once a choice is made; give the owner their
      // windows back now rather than after OCR.
      restoreWindows(hidden);
      if (!choice || !choice.rect) return { ok: false, reason: "cancelled" };
      const { rect } = choice;
      if (!(rect.width >= MIN_SELECTION_DIP && rect.height >= MIN_SELECTION_DIP)) return { ok: false, reason: "cancelled" };
      const frame = frames.find(f => f.display.id === choice.displayId);
      if (!frame) return { ok: false, reason: "cancelled" };
      // The overlay stretches this frame over its window, which is the display's bounds give or take a point
      // on a scaled screen, so a point maps to the frame's own pixel by the frame's size over the bounds, per
      // axis; a capture can come out a pixel off bounds x scaleFactor. The window's extra point is not modelled.
      const frameSize = frame.image.getSize();
      const { bounds } = frame.display;
      const pixels = cropRect(rect, { x: frameSize.width / bounds.width, y: frameSize.height / bounds.height }, frameSize);
      if (pixels.width < 1 || pixels.height < 1) return { ok: false, reason: "cancelled" };

      let image = frame.image.crop(pixels);
      frames = null;
      const size = image.getSize();
      const capped = fitLongEdge(size, MAX_LONG_EDGE);
      if (capped.width !== size.width || capped.height !== size.height) image = image.resize(capped);
      const png = image.toPNG();

      tmp = deps.tmpPath();
      await deps.fs.writeFile(tmp, png);
      const text = String((await deps.ocr(tmp)) || "").trim();
      if (!text) return { ok: false, reason: "no-text" };

      const thumb = image.resize(fitThumb(capped)).toDataURL();
      // The text was read from the larger copy; Claude gets the one that fits its limits.
      const forClaude = fitLongEdge(capped, CLAUDE_LONG_EDGE);
      const smaller = forClaude.width !== capped.width || forClaude.height !== capped.height;
      const picture = smaller ? image.resize(forClaude) : image;
      let sent = smaller ? picture.toPNG() : png;
      let mediaType = "image/png";
      if (sent.length > MAX_CLAUDE_IMAGE_BYTES) {
        sent = picture.toJPEG(CLAUDE_JPEG_QUALITY);
        mediaType = "image/jpeg";
      }
      return {
        ok: true,
        text,
        thumb,
        image: { mediaType, data: sent.toString("base64"), width: forClaude.width, height: forClaude.height },
      };
    } catch (err) {
      return { ok: false, reason: "error", message: (err && err.message) || "The snip failed" };
    } finally {
      frames = null;
      if (tmp) await removeTemp(tmp);
      restoreWindows(hidden);
      busy = false;
    }
  }

  return { run };
}

module.exports = {
  MIN_SELECTION_DIP,
  MAX_LONG_EDGE,
  CLAUDE_LONG_EDGE,
  MAX_CLAUDE_IMAGE_BYTES,
  SNIP_TIMEOUT_MS,
  CAPTURE_TIMEOUT_MS,
  HIDE_SETTLE_MS,
  UNLINK_RETRY_MS,
  THUMB_HEIGHT,
  THUMB_MAX_WIDTH,
  normalizeSelection,
  cropRect,
  fitLongEdge,
  fitThumb,
  createSnip,
};
