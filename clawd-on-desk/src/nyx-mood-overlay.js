"use strict";

// Nyx mood overlays for the pet render window (plan B Task 3).
//
// createOverlayController() turns mood:change / mood:level / mood:behavior
// pushes into a CSS class on #pet-container and, only for the frame kinds
// (waveform, bob, particles), a requestAnimationFrame loop throttled to
// 30 fps (15 fps in low-resource mode). Nothing runs while the overlay is
// "none" or under reduced motion. frameFor() is the pure frame function and
// paintFrame() draws it on the 96x40 canvas.
//
// No require(): index.html loads this file through a <script> tag, so it
// publishes globalThis.NyxMoodOverlay as well as module.exports.

(function initNyxMoodOverlay(root) {
  const FRAME_KINDS = Object.freeze(["waveform", "bob", "particles"]);
  const LEVEL_STALE_MS = 500;
  const STRETCH_MS = 1200;
  const CYAN = "#22D3EE";
  const LAVENDER = "#C4B5FD";
  const BAR_ENVELOPE = [0.45, 0.7, 0.9, 1, 0.9, 0.7, 0.45];
  const BAR_WIDTH = 6;
  const BAR_GAP = 4;
  const PARTICLE_COUNT = 6;

  function frameIntervalMs(lowResource) {
    return lowResource ? 66 : 33;
  }

  function clamp(n, lo, hi) {
    return Math.min(hi, Math.max(lo, n));
  }

  // Mic/TTS level stand-in when no level arrives (the old chat sends none):
  // always within 0.3 +- 0.2 and never flat.
  function syntheticLevel(t) {
    return 0.3 + 0.15 * Math.sin(t / 170) + 0.05 * Math.sin(t / 53);
  }

  function frameFor(kind, t, level, opts) {
    const lv = clamp(Number(level) || 0, 0, 1);
    if (kind === "waveform") {
      const bars = BAR_ENVELOPE.map((env, i) => {
        const wobble = 0.6 + 0.4 * Math.sin(t / 90 + i * 1.3);
        return clamp(0.12 + lv * env * wobble, 0.08, 1);
      });
      return { kind, bars };
    }
    if (kind === "bob") {
      const lift = (1 + lv * 4) * (0.5 + 0.5 * Math.sin(t / 110));
      return { kind, bobPx: Math.round(lift * 10) / 10 };
    }
    if (kind === "particles") {
      if (!(opts && opts.particles)) return { kind, dots: [] };
      const dots = [];
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const rise = ((t / 25) + i * 7) % 40; // 0..40 px up the canvas
        dots.push({
          x: 48 + 34 * Math.sin(i * 2.1 + t / 700),
          y: 38 - rise,
          r: 1.2 + (i % 3) * 0.5,
          a: clamp(1 - rise / 40, 0.1, 1),
        });
      }
      return { kind, dots };
    }
    return { kind };
  }

  function paintFrame(ctx, frame, width, height) {
    if (!ctx || !frame) return;
    ctx.clearRect(0, 0, width, height);
    if (Array.isArray(frame.bars)) {
      const total = frame.bars.length * BAR_WIDTH + (frame.bars.length - 1) * BAR_GAP;
      const x0 = Math.max(0, (width - total) / 2);
      ctx.fillStyle = CYAN;
      frame.bars.forEach((b, i) => {
        const bh = Math.max(2, b * (height - 4));
        ctx.fillRect(x0 + i * (BAR_WIDTH + BAR_GAP), (height - bh) / 2, BAR_WIDTH, bh);
      });
    }
    if (Array.isArray(frame.dots) && frame.dots.length) {
      ctx.fillStyle = LAVENDER;
      for (const d of frame.dots) {
        ctx.globalAlpha = d.a;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  function createOverlayController(deps) {
    const d = deps || {};
    const now = d.now || (() => Date.now());
    const requestFrame = d.requestFrame;
    const cancelFrame = d.cancelFrame;
    const reducedMotion = d.reducedMotion || (() => false);
    const draw = d.draw || (() => {});
    const setClass = d.setClass || (() => {});
    const clear = d.clear || (() => {});
    const setTimeoutFn = d.setTimeoutFn || ((cb, ms) => setTimeout(cb, ms));
    const clearTimeoutFn = d.clearTimeoutFn || ((t) => clearTimeout(t));

    let kind = "none";
    let lowResource = false;
    let frameId = null;
    let lastDrawAt = -Infinity;
    let level = 0;
    let levelAt = -Infinity;
    let idleStretch = false;
    let stretchTimer = null;
    let currentClass = null;

    function applyClass(cls) {
      if (cls === currentClass) return;
      currentClass = cls;
      setClass(cls);
    }

    function isFrameKind(k) {
      return FRAME_KINDS.indexOf(k) !== -1;
    }

    function currentLevel(t) {
      return t - levelAt <= LEVEL_STALE_MS ? level : syntheticLevel(t);
    }

    function drawNow(t) {
      lastDrawAt = t;
      draw(kind, t, currentLevel(t), { particles: kind === "particles" && !lowResource });
    }

    function onFrame() {
      frameId = null;
      if (!isFrameKind(kind) || reducedMotion()) return;
      const t = now();
      if (t - lastDrawAt >= frameIntervalMs(lowResource)) drawNow(t);
      frameId = requestFrame(onFrame);
    }

    function startLoop() {
      if (frameId !== null || typeof requestFrame !== "function") return;
      lastDrawAt = -Infinity;
      frameId = requestFrame(onFrame);
    }

    function stopLoop() {
      if (frameId === null) return;
      if (typeof cancelFrame === "function") cancelFrame(frameId);
      frameId = null;
    }

    function clearStretch() {
      if (stretchTimer !== null) clearTimeoutFn(stretchTimer);
      stretchTimer = null;
    }

    function apply(change) {
      const next = (change && typeof change.overlay === "string") ? change.overlay : "none";
      const nextLow = !!(change && change.lowResource);
      if (next === kind && nextLow === lowResource && (frameId !== null || !isFrameKind(next) || reducedMotion())) {
        return;
      }
      kind = next;
      lowResource = nextLow;
      if (kind === "none") {
        stopLoop();
        clear();
        if (stretchTimer === null) applyClass(null);
        return;
      }
      clearStretch();
      applyClass("nyx-ov-" + kind);
      if (isFrameKind(kind) && !reducedMotion()) {
        startLoop();
      } else {
        stopLoop();
        clear();
      }
    }

    function setLevel(value) {
      const n = Number(value);
      level = Number.isFinite(n) ? clamp(n, 0, 1) : 0;
      levelAt = now();
    }

    function onBehavior(payload) {
      if (payload && payload.kind === "prefs") idleStretch = !!payload.idleStretch;
    }

    // Rides the existing wake-from-doze signal: one stretch, only when no
    // mood overlay is showing.
    function onWake() {
      if (!idleStretch || reducedMotion() || kind !== "none") return;
      clearStretch();
      applyClass("nyx-ov-stretch");
      stretchTimer = setTimeoutFn(() => {
        stretchTimer = null;
        if (kind === "none") applyClass(null);
      }, STRETCH_MS);
    }

    function isRunning() {
      return frameId !== null;
    }

    function dispose() {
      stopLoop();
      clearStretch();
    }

    return { apply, setLevel, onBehavior, onWake, isRunning, dispose };
  }

  const api = {
    FRAME_KINDS,
    STRETCH_MS,
    LEVEL_STALE_MS,
    frameIntervalMs,
    syntheticLevel,
    frameFor,
    paintFrame,
    createOverlayController,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.NyxMoodOverlay = api;
})(typeof globalThis !== "undefined" ? globalThis : null);
