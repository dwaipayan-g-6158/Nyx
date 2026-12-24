"use strict";

// Particles for the pet render window: a canvas over the whole window, drawn only while a burst is alive.
// Payload (through nyx-pet-fx.js): { name, ms, at }. at is "feet", "body" (default) or "head".
// No require(): index.html loads this file through a <script> tag, as it does nyx-pet-fx.js.

(function initNyxPetParticles(root) {
  const MAX_PARTICLES = 90;
  const MS_MAX = 20000;
  // rate: particles a second; vx, vy: px a second at a 400 px window; g: gravity; life: seconds; size: px; spread: share of the width
  const KINDS = Object.freeze({
    sparkle:  { shape: "star", colors: ["#fff6c2", "#ffd86b", "#9fe8ff"], rate: 14, vx: 30, vy: -35, g: 0, life: 1.1, size: 9, spread: 0.34 },
    dust:     { shape: "dot", colors: ["#cfd3e0", "#aab0c4"], rate: 60, vx: 90, vy: -18, g: 60, life: 0.55, size: 6, spread: 0.22 },
    hearts:   { shape: "heart", colors: ["#ff6b8b", "#ff9ab0"], rate: 5, vx: 18, vy: -55, g: 0, life: 1.8, size: 12, spread: 0.24 },
    notes:    { shape: "note", colors: ["#c9a6ff", "#7fd4ff"], rate: 4, vx: 34, vy: -48, g: 0, life: 1.8, size: 13, spread: 0.3 },
    stars:    { shape: "star", colors: ["#ffffff", "#b9c8ff"], rate: 7, vx: 8, vy: 10, g: 0, life: 1.6, size: 7, spread: 0.6 },
    bubbles:  { shape: "ring", colors: ["#9fe8ff", "#e2d4ff"], rate: 6, vx: 14, vy: -40, g: 0, life: 2.2, size: 9, spread: 0.3 },
    fireflies:{ shape: "glow", colors: ["#e8ff8a", "#ffe98a"], rate: 4, vx: 22, vy: -8, g: 0, life: 2.6, size: 5, spread: 0.55 },
    confetti: { shape: "bit", colors: ["#e2492d", "#ffd86b", "#7fd4ff", "#c9a6ff"], rate: 45, vx: 110, vy: -130, g: 260, life: 1.3, size: 6, spread: 0.18 },
    trail:    { shape: "star", colors: ["#fff6c2", "#c9a6ff", "#7fd4ff"], rate: 40, vx: 14, vy: 26, g: 40, life: 0.7, size: 7, spread: 0.14 },
  });
  const HEIGHT = Object.freeze({ feet: 0.76, body: 0.58, head: 0.42 }); // share of the window height

  function createParticles(d = {}) {
    const canvas = d.canvas || null;
    const ctx = canvas && canvas.getContext ? canvas.getContext("2d") : null;
    const raf = d.requestAnimationFrame || ((fn) => root.requestAnimationFrame(fn));
    const caf = d.cancelAnimationFrame || ((id) => root.cancelAnimationFrame(id));
    const now = d.now || (() => root.performance.now());
    const random = d.random || Math.random;
    let emitters = [];
    let parts = [];
    let frame = null;
    let last = 0;

    function burst(payload) {
      const kind = payload && Object.prototype.hasOwnProperty.call(KINDS, payload.name) ? KINDS[payload.name] : null;
      if (!ctx || !kind) return;
      const ms = Math.min(MS_MAX, Math.max(100, Number(payload.ms) || 600));
      const t = now();
      emitters.push({ kind, until: t + ms, owed: 1, y: HEIGHT[payload.at] || HEIGHT.body });
      if (frame === null) { last = t; frame = raf(tick); }
    }

    function spawn(e, w, h) {
      if (parts.length >= MAX_PARTICLES) return;
      const k = e.kind;
      const unit = w / 400;
      const side = random() < 0.5 ? -1 : 1;
      parts.push({
        kind: k,
        x: w / 2 + (random() - 0.5) * w * k.spread,
        y: h * e.y + (random() - 0.5) * h * 0.08,
        vx: side * random() * k.vx * unit,
        vy: k.vy * (0.5 + random()) * unit,
        size: k.size * (0.6 + random() * 0.8) * unit,
        color: k.colors[Math.floor(random() * k.colors.length) % k.colors.length],
        age: 0,
        life: k.life * (0.7 + random() * 0.6),
      });
    }

    function draw(p) {
      const alpha = Math.min(1, p.age * 8) * Math.max(0, 1 - p.age / p.life);
      const s = p.size;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.strokeStyle = p.color;
      ctx.beginPath();
      if (p.kind.shape === "star") {
        ctx.moveTo(p.x, p.y - s);
        ctx.quadraticCurveTo(p.x, p.y, p.x + s, p.y);
        ctx.quadraticCurveTo(p.x, p.y, p.x, p.y + s);
        ctx.quadraticCurveTo(p.x, p.y, p.x - s, p.y);
        ctx.quadraticCurveTo(p.x, p.y, p.x, p.y - s);
        ctx.fill();
      } else if (p.kind.shape === "heart") {
        ctx.moveTo(p.x, p.y + s * 0.7);
        ctx.bezierCurveTo(p.x - s * 1.4, p.y - s * 0.3, p.x - s * 0.5, p.y - s * 1.1, p.x, p.y - s * 0.35);
        ctx.bezierCurveTo(p.x + s * 0.5, p.y - s * 1.1, p.x + s * 1.4, p.y - s * 0.3, p.x, p.y + s * 0.7);
        ctx.fill();
      } else if (p.kind.shape === "note") {
        ctx.arc(p.x, p.y, s * 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(p.x + s * 0.28, p.y - s, s * 0.16, s);
        ctx.fillRect(p.x + s * 0.28, p.y - s, s * 0.6, s * 0.22);
      } else if (p.kind.shape === "ring") {
        ctx.lineWidth = Math.max(1, s * 0.18);
        ctx.arc(p.x, p.y, s * 0.6, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind.shape === "glow") {
        ctx.globalAlpha = alpha * 0.3;
        ctx.arc(p.x, p.y, s * 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.globalAlpha = alpha;
        ctx.arc(p.x, p.y, s * 0.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind.shape === "bit") {
        ctx.fillRect(p.x, p.y, s, s * (0.4 + Math.abs(Math.sin(p.age * 12))));
      } else {
        ctx.arc(p.x, p.y, s * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function tick() {
      const t = now();
      const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
      last = t;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      emitters = emitters.filter((e) => t < e.until);
      for (const e of emitters) {
        e.owed += e.kind.rate * dt;
        while (e.owed >= 1) { e.owed -= 1; spawn(e, w, h); }
      }
      parts = parts.filter((p) => (p.age += dt) < p.life);
      for (const p of parts) {
        p.vy += p.kind.g * (w / 400) * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        draw(p);
      }
      ctx.globalAlpha = 1;
      frame = emitters.length || parts.length ? raf(tick) : null;
    }

    function clear() {
      emitters = [];
      parts = [];
      if (frame !== null) { caf(frame); frame = null; }
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    return { burst, clear, get running() { return frame !== null; }, get count() { return parts.length; } };
  }

  const api = { createParticles, KINDS, MAX_PARTICLES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.NyxPetParticles = api;
})(typeof globalThis !== "undefined" ? globalThis : null);
