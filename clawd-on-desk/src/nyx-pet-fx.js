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
//   { kind: "waddle", ms, stepMs }  a step-by-step rock and bob for as long as the pet walks
//   { kind: "sway", deg, ms }     a slow rock either way, for an activity
//   { kind: "rest", deg, ms }       leans against a wall or a window side and straightens again
//   { kind: "spark", name, ms, at }  particles (nyx-pet-particles.js)
//   { kind: "fade", to, ms }      opacity to 0..1 (stays)
//   { kind: "slump", ms }         sags and dims a little, and stays until a reset; ms 0 or reduced motion: at once
//   { kind: "clip", rects }       draw the pet everywhere but inside rects ({x,y,w,h}, window px): hiding behind windows; [] removes it
//   { kind: "reset" }             cancel everything now (the clip too)
//
// Rotation goes through --nyx-lean, composed in CSS beside --nyx-tilt (which nyxCursorFollow owns), so the two never
// fight. Nothing runs while no payload is playing, and nothing plays under reduced motion (a clip and a slump are poses,
// not motion: they apply).
//
// No require(): index.html loads this file through a <script> tag, so it publishes globalThis.NyxPetFx as well as
// module.exports.

(function initNyxPetFx(root) {
  const MS_MIN = 60;
  const MS_MAX = 1500;
  const DEG_MAX = 45;
  const WINDUP_SCALE = "1.08 0.82"; // wider and lower, anchored at the feet (transform-origin 50% 100%)
  // A landing gives way, springs back a little too far and settles.
  const LANDING = [
    { scale: "1 1", easing: "ease-out" },
    { scale: "1.12 0.84", offset: 0.2, easing: "ease-in-out" },
    { scale: "0.96 1.05", offset: 0.52, easing: "ease-in-out" },
    { scale: "1.015 0.985", offset: 0.78, easing: "ease-in-out" },
    { scale: "1 1" },
  ];

  function clamp(n, lo, hi) {
    return Math.min(hi, Math.max(lo, n));
  }

  const STEP_MS = 320; // one waddle: left foot, right foot
  const SWAY_MS = 1400;
  const LOOP_MS_MAX = 20000;
  const CLIP_MAX_RECTS = 64; // the engine sends disjoint rectangles: a cascade of ten windows is a few dozen at most

  const BODY_KINDS = new Set(["windup", "land", "lean", "waddle", "sway"]);

  function createFxController(d = {}) {
    const container = d.container || null;
    // The layer a clip is drawn on: one that is not rotated by the tilt and lean, or the cut edge would tilt with them.
    const clipTarget = d.clipTarget || container;
    const reducedMotion = d.reducedMotion || (() => false);
    const particles = d.particles || null;
    const ownBody = d.ownBody || (() => false); // a jointed pet (nyx-pet-rig.js) bends its own body instead
    const running = new Set(); // animations still playing or held
    let held = []; // windup and topple stay until the next effect
    let fadeLevel = 1;
    let lastFade = null;
    let slumped = false;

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
      slumped = false;
      setClip([]);
      if (particles) particles.clear();
    }

    // The pet is clipped out of rects, so it looks to be behind the windows they belong to. Not motion: it applies
    // under reduced motion as well.
    function setClip(rects) {
      if (!clipTarget || !clipTarget.style) return;
      const W = Number(clipTarget.clientWidth);
      const H = Number(clipTarget.clientHeight);
      const holes = [];
      for (const r of rects) {
        if (!r || typeof r !== "object" || ![r.x, r.y, r.w, r.h].every(Number.isFinite) || r.w <= 0 || r.h <= 0) continue;
        const x = Math.round(r.x);
        const y = Math.round(r.y);
        holes.push(`M${x} ${y}H${x + Math.round(r.w)}V${y + Math.round(r.h)}H${x}Z`);
        if (holes.length >= CLIP_MAX_RECTS) break;
      }
      if (!holes.length || !(W > 0) || !(H > 0)) { clipTarget.style.clipPath = ""; return; }
      clipTarget.style.clipPath = `path(evenodd, 'M0 0H${W}V${H}H0Z ${holes.join(" ")}')`;
    }

    // Repeats for payload.ms and then lets go by itself. "translate" and --nyx-lean compose with a held scale.
    function loop(payload) {
      const total = Number(payload.ms);
      if (!Number.isFinite(total) || total <= 0) return;
      const walking = payload.kind === "waddle";
      const period = walking ? clamp(Number(payload.stepMs) || STEP_MS, 180, 600) : SWAY_MS;
      const deg = walking ? 5 : clamp(Number(payload.deg) || 4, -DEG_MAX, DEG_MAX);
      const rest = walking ? { translate: "0px 0px" } : {};
      const up = walking ? { translate: "0px -3px" } : {};
      animate([
        { "--nyx-lean": "0deg", ...rest },
        { "--nyx-lean": deg + "deg", ...up, offset: 0.25 },
        { "--nyx-lean": "0deg", ...rest, offset: 0.5 },
        { "--nyx-lean": -deg + "deg", ...up, offset: 0.75 },
        { "--nyx-lean": "0deg", ...rest },
      ], { duration: period, iterations: Math.max(1, Math.round(Math.min(total, LOOP_MS_MAX) / period)), easing: "linear", fill: "none" });
    }

    // Leans to deg, stays, and straightens again, all within ms.
    function lean(payload) {
      const deg = Number(payload.deg);
      const total = Number(payload.ms);
      if (!Number.isFinite(deg) || !Number.isFinite(total) || total <= 0) return;
      const at = clamp(deg, -DEG_MAX, DEG_MAX) + "deg";
      animate([{ "--nyx-lean": "0deg" }, { "--nyx-lean": at, offset: 0.12 }, { "--nyx-lean": at, offset: 0.88 }, { "--nyx-lean": "0deg" }],
        { duration: Math.min(total, LOOP_MS_MAX), easing: "ease-in-out", fill: "none" });
    }

    // A tired pet without art for it. Sent again while it already sags, it changes nothing.
    function slump(payload) {
      if (slumped) return;
      const ms = Number(payload.ms);
      const duration = reducedMotion() || !(ms > 0) ? 0 : clamp(ms, MS_MIN, MS_MAX);
      slumped = !!animate([{ scale: "1 1", opacity: 1 }, { scale: "1.04 0.9", opacity: 0.8 }], { duration, easing: "ease-in-out", fill: "forwards" });
    }

    function play(payload) {
      if (!payload || typeof payload !== "object") return;
      if (payload.kind === "reset") return reset();
      if (payload.kind === "clip") { if (Array.isArray(payload.rects)) setClip(payload.rects); return; }
      if (payload.kind === "slump") return slump(payload);
      if (reducedMotion()) return;
      if (payload.kind === "spark") { if (particles) particles.burst(payload); return; }
      if (BODY_KINDS.has(payload.kind) && ownBody(payload)) return release();
      if (payload.kind === "waddle" || payload.kind === "sway") return loop(payload);
      if (payload.kind === "rest") return lean(payload);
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
          animate(LANDING, { duration, easing: "linear", fill: "none" });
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
