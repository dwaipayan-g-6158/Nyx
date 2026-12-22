"use strict";

// Nyx pet effects for the pet render window (petlife tier B).
//
// The engine (nyx-pet-life.js) sends one small payload per effect on the pet:fx channel; this controller plays it
// on #pet-container with the Web Animations API, so squash, lean and fade need no art and work on every pet:
//
//   { kind: "windup", ms }        squash toward the feet, held until the next effect
//   { kind: "land", ms }          squash on landing, then back to rest (releases a held windup)
//   { kind: "lean", deg, ms }     rotate through --nyx-lean to deg and back
//   { kind: "topple", deg, ms }   rotate through --nyx-lean to deg and stay
//   { kind: "fade", to, ms }      opacity to 0..1 (stays)
//   { kind: "reset" }             cancel everything now
//
// Rotation goes through --nyx-lean, composed in CSS beside --nyx-tilt (which nyxCursorFollow owns), so the two never
// fight. Nothing runs while no payload is playing, and nothing plays under reduced motion.
//
// No require(): index.html loads this file through a <script> tag, so it publishes globalThis.NyxPetFx as well as
// module.exports.

(function initNyxPetFx(root) {
  const MS_MIN = 60;
  const MS_MAX = 1500;
  const DEG_MAX = 45;
  const WINDUP_SCALE = "1.08 0.82"; // wider and lower, anchored at the feet (transform-origin 50% 100%)
  const LAND_SCALE = "1.14 0.8";

  function clamp(n, lo, hi) {
    return Math.min(hi, Math.max(lo, n));
  }

  function createFxController(d = {}) {
    const container = d.container || null;
    const reducedMotion = d.reducedMotion || (() => false);
    const running = new Set(); // animations still playing or held
    let held = []; // windup and topple stay until the next effect
    let fadeLevel = 1;
    let lastFade = null;

    function animate(keyframes, options) {
      if (!container || typeof container.animate !== "function") return null;
      try {
        const anim = container.animate(keyframes, options);
        if (!anim) return null;
        running.add(anim);
        if (options.fill !== "forwards" && anim.finished && typeof anim.finished.then === "function") {
          anim.finished.then(() => running.delete(anim), () => running.delete(anim));
        }
        return anim;
      } catch {
        return null;
      }
    }

    function cancel(anim) {
      running.delete(anim);
      try { if (anim && typeof anim.cancel === "function") anim.cancel(); } catch { /* already gone */ }
    }

    function release() {
      const list = held;
      held = [];
      for (const anim of list) cancel(anim);
    }

    function reset() {
      for (const anim of [...running]) cancel(anim);
      running.clear();
      held = [];
      lastFade = null;
      fadeLevel = 1;
    }

    function play(payload) {
      if (!payload || typeof payload !== "object") return;
      if (payload.kind === "reset") return reset();
      if (reducedMotion()) return;
      const ms = Number(payload.ms);
      if (!Number.isFinite(ms)) return;
      const duration = clamp(ms, MS_MIN, MS_MAX);
      switch (payload.kind) {
        case "windup": {
          release();
          const anim = animate([{ scale: "1 1" }, { scale: WINDUP_SCALE }], { duration, easing: "ease-out", fill: "forwards" });
          if (anim) held.push(anim);
          return;
        }
        case "land": {
          release();
          animate([{ scale: LAND_SCALE }, { scale: "1 1" }], { duration, easing: "ease-out", fill: "none" });
          return;
        }
        case "lean": {
          const deg = Number(payload.deg);
          if (!Number.isFinite(deg)) return;
          const at = clamp(deg, -DEG_MAX, DEG_MAX);
          animate([{ "--nyx-lean": "0deg" }, { "--nyx-lean": at + "deg", offset: 0.3 }, { "--nyx-lean": "0deg" }], { duration, easing: "ease-out", fill: "none" });
          return;
        }
        case "topple": {
          const deg = Number(payload.deg);
          if (!Number.isFinite(deg)) return;
          const at = clamp(deg, -DEG_MAX, DEG_MAX);
          release();
          const anim = animate([{ "--nyx-lean": "0deg" }, { "--nyx-lean": at + "deg" }], { duration, easing: "ease-in", fill: "forwards" });
          if (anim) held.push(anim);
          return;
        }
        case "fade": {
          const to = Number(payload.to);
          if (!Number.isFinite(to)) return;
          const target = clamp(to, 0, 1);
          const anim = animate([{ opacity: fadeLevel }, { opacity: target }], { duration, easing: "ease-in-out", fill: "forwards" });
          if (anim) {
            if (lastFade) cancel(lastFade); // the new one starts from where the last ended, so nothing jumps
            lastFade = anim;
            fadeLevel = target;
          }
          return;
        }
        default:
      }
    }

    return { play, reset };
  }

  const api = { createFxController, MS_MIN, MS_MAX, DEG_MAX };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.NyxPetFx = api;
})(typeof globalThis !== "undefined" ? globalThis : null);
