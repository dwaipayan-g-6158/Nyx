"use strict";

// How the pet's body follows its own movement, for pets made of pictures (a jointed pet, nyx-pet-rig.js, does this with
// its joints). While the pet window moves, for whatever reason, the picture leans into its way, leans back as it brakes
// and stretches in a leap or a drop, on springs. Art that shows walking steps as fast as the pet travels.
//
// It writes only its own CSS variables (--nyx-flow-lean, -x, -y), so it adds to the effects of nyx-pet-fx.js and to the
// cursor tilt instead of replacing them. A still pet costs one look at the window's place every POLL_MS.
//
// No require(): index.html loads this file through a <script> tag, so it publishes globalThis.NyxPetFlow as well as
// module.exports.

(function initNyxPetFlow(root) {
  const POLL_MS = 100;
  const TELEPORT_PX = 300; // a jump this far in one frame is a placement, not a movement
  const LEAN_MAX = 9;
  const STRETCH_MAX = 0.08;
  const STRIDE = 0.6; // one round of walk art at its own speed covers this share of the picture's height
  const RATE_MIN = 0.6;
  const RATE_MAX = 2.2;

  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

  function createSpring(hz, damping) {
    const w = Math.PI * 2 * hz;
    return {
      x: 0, v: 0,
      step(target, h) {
        this.v += (w * w * (target - this.x) - 2 * damping * w * this.v) * h;
        this.x += this.v * h;
      },
    };
  }

  // The way the body bends for where the window is, frame by frame. Pure.
  function createFlowBody() {
    const lean = createSpring(2.6, 0.6);
    const stretch = createSpring(3.4, 0.55);
    let last = null;
    let vx = 0;
    let vy = 0;
    let quiet = 0;

    function update(dt, { x, y, held = false }) {
      const step = clamp(dt, 0.001, 0.05);
      const jumped = !last || Math.abs(x - last.x) >= TELEPORT_PX || Math.abs(y - last.y) >= TELEPORT_PX;
      const dx = jumped ? 0 : x - last.x;
      const dy = jumped ? 0 : y - last.y;
      last = { x, y };
      const was = vx;
      const k = 1 - Math.exp(-step / 0.06);
      vx += (dx / step - vx) * k;
      vy += (dy / step - vy) * k;
      const ax = clamp((vx - was) / step, -1500, 1500);
      // A pet held by the pointer trails behind it; one on its own feet leans into its way.
      const leanTo = held
        ? clamp(-vx * 0.02, -LEAN_MAX, LEAN_MAX)
        : clamp(vx * 0.018, -5, 5) + clamp(ax * 0.006, -4, 4);
      const stretchTo = clamp(Math.abs(vy) * 0.00012, 0, STRETCH_MAX);
      for (let left = step; left > 1e-6; left -= 1 / 240) {
        const h = Math.min(left, 1 / 240);
        lean.step(leanTo, h);
        stretch.step(stretchTo, h);
      }
      const moving = dx !== 0 || dy !== 0 || Math.abs(lean.x) > 0.05 || Math.abs(lean.v) > 0.5 || Math.abs(stretch.x) > 0.002;
      quiet = moving ? 0 : quiet + step;
      return { lean: clamp(lean.x, -LEAN_MAX, LEAN_MAX), stretch: clamp(stretch.x, -0.04, STRETCH_MAX), speed: Math.hypot(vx, vy), still: quiet > 0.15 };
    }

    function reset() {
      last = null;
      vx = vy = quiet = 0;
      lean.x = lean.v = stretch.x = stretch.v = 0;
    }

    return { update, reset };
  }

  // How fast walk art drawn this many px tall plays when the pet covers pxPerLoop in one round of it, in tenths. The
  // square root: a faster pet takes quicker steps and longer ones, and legs at three times their speed only blur.
  function walkRate(pxPerLoop, height) {
    if (!(pxPerLoop > 0) || !(height > 0)) return 1;
    return clamp(Math.round(Math.sqrt(pxPerLoop / (height * STRIDE)) * 10) / 10, RATE_MIN, RATE_MAX);
  }

  // where(): { x, y, held }. walkArt(): the walk art on screen as { height, animations, loopMs }, or null.
  function createFlow(d) {
    const { target, where, now, requestFrame, cancelFrame, active, reducedMotion } = d;
    const walkArt = d.walkArt || (() => null);
    const body = createFlowBody();
    let frame = null;
    let place = null;
    let lastT = null;
    const paced = new Map(); // animation -> the rate it was given

    const set = (name, value) => target.style.setProperty(name, value);

    function pace(speed) {
      const art = speed > 5 ? walkArt() : null;
      const list = art ? art.animations : [];
      for (const anim of [...paced.keys()]) if (!list.includes(anim)) { anim.playbackRate = 1; paced.delete(anim); }
      if (!art) return;
      const rate = walkRate(speed * (art.loopMs / 1000), art.height);
      for (const anim of list) {
        if (paced.get(anim) === rate) continue;
        anim.playbackRate = rate;
        paced.set(anim, rate);
      }
    }

    function stop() {
      if (frame !== null) cancelFrame(frame);
      frame = null;
      lastT = null;
      body.reset();
      pace(0);
      for (const name of ["--nyx-flow-lean", "--nyx-flow-x", "--nyx-flow-y"]) target.style.removeProperty(name);
    }

    const allowed = () => active() && !reducedMotion();

    function tick() {
      if (!allowed()) return stop();
      frame = requestFrame(tick);
      const t = now();
      const dt = lastT === null ? 1 / 60 : (t - lastT) / 1000;
      lastT = t;
      place = where();
      const s = body.update(dt, place);
      pace(s.speed);
      if (s.still) return stop();
      set("--nyx-flow-lean", s.lean.toFixed(2) + "deg");
      set("--nyx-flow-x", (1 - s.stretch * 0.6).toFixed(4));
      set("--nyx-flow-y", (1 + s.stretch).toFixed(4));
    }

    // Call every POLL_MS: starts the frames once the window has moved.
    function poll() {
      if (frame !== null) return;
      const w = where();
      const moved = place && (w.x !== place.x || w.y !== place.y);
      const from = place;
      place = w;
      if (!moved || !allowed()) return;
      if (Math.abs(w.x - from.x) >= TELEPORT_PX || Math.abs(w.y - from.y) >= TELEPORT_PX) return;
      frame = requestFrame(tick);
    }

    return { poll, stop, get running() { return frame !== null; } };
  }

  const api = { createFlow, createFlowBody, walkRate, POLL_MS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.NyxPetFlow = api;
})(typeof globalThis !== "undefined" ? globalThis : null);
