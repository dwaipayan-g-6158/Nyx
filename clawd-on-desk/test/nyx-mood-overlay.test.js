"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const {
  createOverlayController,
  FRAME_KINDS,
  frameIntervalMs,
  frameFor,
  paintFrame,
  STRETCH_MS,
} = require("../src/nyx-mood-overlay");

const SRC = path.join(__dirname, "..", "src");

function harness({ reduced = false } = {}) {
  let t = 1000;
  let frameSeq = 0;
  let pendingFrames = [];
  const timers = [];
  const log = { draws: [], classes: [], requested: 0, cancelled: 0, clears: 0 };
  const ctl = createOverlayController({
    now: () => t,
    requestFrame(cb) { log.requested++; const id = ++frameSeq; pendingFrames.push({ id, cb }); return id; },
    cancelFrame(id) { log.cancelled++; pendingFrames = pendingFrames.filter((f) => f.id !== id); },
    reducedMotion: () => reduced,
    draw(kind, time, level, opts) { log.draws.push({ kind, time, level, particles: !!(opts && opts.particles) }); },
    setClass(cls) { log.classes.push(cls); },
    clear() { log.clears++; },
    setTimeoutFn(cb, ms) { const x = { cb, due: t + ms, cleared: false }; timers.push(x); return x; },
    clearTimeoutFn(x) { if (x) x.cleared = true; },
  });
  // Run display frames at 60 Hz for ms milliseconds.
  function runFrames(ms) {
    const end = t + ms;
    while (t < end) {
      t += 1000 / 60;
      const frames = pendingFrames;
      pendingFrames = [];
      for (const f of frames) f.cb(t);
      for (const x of timers) if (!x.cleared && x.due <= t) { x.cleared = true; x.cb(); }
    }
  }
  function advance(ms) {
    t += ms;
    for (const x of timers) if (!x.cleared && x.due <= t) { x.cleared = true; x.cb(); }
  }
  return { ctl, log, runFrames, advance, setReduced: (v) => { reduced = v; }, pendingFrames: () => pendingFrames.length };
}

function gaps(draws) {
  const out = [];
  for (let i = 1; i < draws.length; i++) out.push(draws[i].time - draws[i - 1].time);
  return out;
}

describe("nyx-mood-overlay constants", () => {
  it("exports the frame kinds and intervals", () => {
    assert.deepStrictEqual([...FRAME_KINDS], ["waveform", "bob", "particles"]);
    assert.strictEqual(frameIntervalMs(false), 33);
    assert.strictEqual(frameIntervalMs(true), 66);
    assert.ok(STRETCH_MS > 0);
  });
});

describe("overlay controller", () => {
  it("(a) a waveform draws at intervals of 33 ms or more and sets its class", () => {
    const h = harness();
    h.ctl.apply({ mood: "listening", overlay: "waveform", base: true, lowResource: false });
    assert.strictEqual(h.ctl.isRunning(), true);
    assert.deepStrictEqual(h.log.classes, ["nyx-ov-waveform"]);
    h.runFrames(1000);
    assert.ok(h.log.draws.length >= 25 && h.log.draws.length <= 31, String(h.log.draws.length));
    for (const g of gaps(h.log.draws)) assert.ok(g >= 33, "gap " + g);
    assert.ok(h.log.draws.every((d) => d.kind === "waveform"));
  });

  it("(b) low resource draws at 66 ms or more and never with particles", () => {
    const h = harness();
    h.ctl.apply({ mood: "remembering", overlay: "particles", base: true, lowResource: true });
    h.runFrames(1000);
    assert.ok(h.log.draws.length >= 12 && h.log.draws.length <= 16, String(h.log.draws.length));
    for (const g of gaps(h.log.draws)) assert.ok(g >= 66, "gap " + g);
    assert.ok(h.log.draws.every((d) => d.particles === false));

    const full = harness();
    full.ctl.apply({ mood: "remembering", overlay: "particles", base: true, lowResource: false });
    full.runFrames(200);
    assert.ok(full.log.draws.length > 0 && full.log.draws.every((d) => d.particles === true));
  });

  it("(c) overlay none cancels the frame once and stops", () => {
    const h = harness();
    h.ctl.apply({ mood: "listening", overlay: "waveform", base: true, lowResource: false });
    h.runFrames(100);
    h.ctl.apply({ mood: "listening", overlay: "none", base: false, lowResource: false });
    assert.strictEqual(h.log.cancelled, 1);
    assert.strictEqual(h.ctl.isRunning(), false);
    assert.strictEqual(h.pendingFrames(), 0);
    assert.strictEqual(h.log.classes.at(-1), null);
    assert.ok(h.log.clears >= 1);
    const drawn = h.log.draws.length;
    h.runFrames(500);
    assert.strictEqual(h.log.draws.length, drawn);
    h.ctl.apply({ mood: "idle", overlay: "none", base: true, lowResource: false });
    assert.strictEqual(h.log.cancelled, 1, "no second cancel");
  });

  it("(c) reduced motion never requests a frame but still sets the static class", () => {
    const h = harness({ reduced: true });
    h.ctl.apply({ mood: "listening", overlay: "waveform", base: true, lowResource: false });
    h.runFrames(500);
    assert.strictEqual(h.log.requested, 0);
    assert.strictEqual(h.ctl.isRunning(), false);
    assert.deepStrictEqual(h.log.classes, ["nyx-ov-waveform"]);
    h.ctl.apply({ mood: "thinking", overlay: "glow-tilt", base: true, lowResource: false });
    assert.strictEqual(h.log.classes.at(-1), "nyx-ov-glow-tilt");
    assert.strictEqual(h.log.requested, 0);
  });

  it("CSS-only overlays set their class and run no frames", () => {
    const h = harness();
    for (const overlay of ["glow-tilt", "tilt", "bounce", "concern", "dim", "wave"]) {
      h.ctl.apply({ mood: "x", overlay, base: true, lowResource: false });
      assert.strictEqual(h.log.classes.at(-1), "nyx-ov-" + overlay);
    }
    assert.strictEqual(h.log.requested, 0);
  });

  it("re-applying the same frame overlay does not restart the loop", () => {
    const h = harness();
    const change = { mood: "speaking", overlay: "bob", base: true, lowResource: false };
    h.ctl.apply(change);
    h.ctl.apply({ ...change });
    assert.strictEqual(h.log.requested, 1);
    assert.deepStrictEqual(h.log.classes, ["nyx-ov-bob"]);
  });

  it("(e) setLevel reaches the next draw; without levels for 500 ms the level is synthetic 0.3 +- 0.2", () => {
    const h = harness();
    h.ctl.apply({ mood: "speaking", overlay: "bob", base: true, lowResource: false });
    h.runFrames(100);
    h.ctl.setLevel(0.5);
    h.runFrames(40);
    assert.strictEqual(h.log.draws.at(-1).level, 0.5);
    const mark = h.log.draws.length;
    h.runFrames(1500);
    const late = h.log.draws.slice(mark).filter((d) => d.time - h.log.draws[mark - 1].time > 520);
    assert.ok(late.length > 10);
    for (const d of late) assert.ok(d.level >= 0.1 && d.level <= 0.5, "level " + d.level);
    assert.ok(new Set(late.map((d) => d.level.toFixed(3))).size > 3, "never flat");

    const w = harness();
    w.ctl.apply({ mood: "listening", overlay: "waveform", base: true, lowResource: false });
    w.runFrames(1000);
    for (const d of w.log.draws) assert.ok(d.level >= 0.1 && d.level <= 0.5);
  });

  it("(g) idle stretch plays once on wake-from-doze, never when off or under reduced motion", () => {
    const h = harness();
    h.ctl.onBehavior({ kind: "prefs", idleStretch: true });
    h.ctl.onWake();
    assert.deepStrictEqual(h.log.classes, ["nyx-ov-stretch"]);
    h.advance(STRETCH_MS + 10);
    assert.deepStrictEqual(h.log.classes, ["nyx-ov-stretch", null]);

    const off = harness();
    off.ctl.onBehavior({ kind: "prefs", idleStretch: false });
    off.ctl.onWake();
    assert.deepStrictEqual(off.log.classes, []);

    const rm = harness({ reduced: true });
    rm.ctl.onBehavior({ kind: "prefs", idleStretch: true });
    rm.ctl.onWake();
    assert.deepStrictEqual(rm.log.classes, []);
  });

  it("a stretch does not replace an active mood overlay", () => {
    const h = harness();
    h.ctl.onBehavior({ kind: "prefs", idleStretch: true });
    h.ctl.apply({ mood: "sleeping", overlay: "dim", base: true, lowResource: false });
    h.ctl.onWake();
    assert.deepStrictEqual(h.log.classes, ["nyx-ov-dim"]);
  });

  it("dispose stops the loop", () => {
    const h = harness();
    h.ctl.apply({ mood: "listening", overlay: "waveform", base: true, lowResource: false });
    h.ctl.dispose();
    assert.strictEqual(h.ctl.isRunning(), false);
    assert.strictEqual(h.pendingFrames(), 0);
  });
});

describe("frame function", () => {
  it("waveform gives bars whose height follows the level", () => {
    const quiet = frameFor("waveform", 0, 0.1, { particles: false });
    const loud = frameFor("waveform", 0, 0.9, { particles: false });
    assert.strictEqual(quiet.bars.length, loud.bars.length);
    assert.ok(quiet.bars.length >= 5);
    const sum = (a) => a.reduce((s, x) => s + x, 0);
    assert.ok(sum(loud.bars) > sum(quiet.bars));
    for (const b of loud.bars) assert.ok(b > 0 && b <= 1);
  });

  it("bob gives a lift in pixels between 0 and 6", () => {
    const f = frameFor("bob", 100, 1, {});
    assert.ok(f.bobPx >= 0 && f.bobPx <= 6);
    assert.ok(frameFor("bob", 100, 0, {}).bobPx <= f.bobPx);
  });

  it("particles only with the particles flag", () => {
    assert.ok(frameFor("particles", 500, 0.3, { particles: true }).dots.length > 0);
    assert.deepStrictEqual(frameFor("particles", 500, 0.3, { particles: false }).dots, []);
  });

  it("paintFrame draws waveform bars and dots on a 2D context in the palette colours", () => {
    const ops = [];
    const ctx = new Proxy({}, {
      get(target, prop) {
        if (prop in target) return target[prop];
        return (...args) => ops.push([prop, ...args]);
      },
      set(target, prop, value) { target[prop] = value; ops.push(["set:" + String(prop), value]); return true; },
    });
    paintFrame(ctx, frameFor("waveform", 0, 0.6, {}), 96, 40);
    assert.strictEqual(ops[0][0], "clearRect");
    assert.ok(ops.some((o) => o[0] === "set:fillStyle" && o[1] === "#22D3EE"));
    const rects = ops.filter((o) => o[0] === "fillRect" || o[0] === "roundRect");
    assert.strictEqual(rects.length, frameFor("waveform", 0, 0.6, {}).bars.length);
    for (const r of rects) {
      assert.ok(r[1] >= 0 && r[1] + r[3] <= 96, "x inside");
      assert.ok(r[2] >= 0 && r[2] + r[4] <= 40, "y inside");
    }
    ops.length = 0;
    paintFrame(ctx, frameFor("particles", 300, 0.3, { particles: true }), 96, 40);
    assert.ok(ops.some((o) => o[0] === "arc"));
    assert.ok(ops.some((o) => o[0] === "set:fillStyle" && o[1] === "#C4B5FD"));
  });
});

describe("render window wiring (source checks)", () => {
  const renderer = fs.readFileSync(path.join(SRC, "renderer.js"), "utf8");
  const index = fs.readFileSync(path.join(SRC, "index.html"), "utf8");
  const styles = fs.readFileSync(path.join(SRC, "styles.css"), "utf8");
  const preload = fs.readFileSync(path.join(SRC, "preload.js"), "utf8");

  it("(f) renderer.js no longer animates the pet for voice", () => {
    assert.ok(!renderer.includes("voiceMotion = pet.animate"));
  });

  it("(f) index.html loads the mood map and overlay before renderer.js, with the canvas in the pet container", () => {
    const map = index.indexOf("nyx-mood-map.js");
    const ov = index.indexOf("nyx-mood-overlay.js");
    const rend = index.indexOf("renderer.js\"");
    assert.ok(map !== -1 && ov !== -1 && map < rend && ov < rend);
    assert.match(index, /<canvas id="nyx-mood-overlay" width="96" height="40" aria-hidden="true"><\/canvas>/);
    assert.ok(index.indexOf("nyx-mood-overlay\"") > index.indexOf("pet-container"));
  });

  it("styles.css defines every overlay class, the tilt variable and a reduced-motion block", () => {
    for (const k of ["glow-tilt", "tilt", "bounce", "concern", "dim", "wave", "stretch", "waveform", "particles", "bob"]) {
      assert.ok(styles.includes(".nyx-ov-" + k), k);
    }
    assert.ok(styles.includes("--nyx-tilt"));
    assert.match(styles, /prefers-reduced-motion: reduce/);
  });

  it("preload.js exposes the four mood channels", () => {
    for (const ch of ["mood:change", "mood:level", "mood:behavior", "mood:tilt"]) assert.ok(preload.includes(ch), ch);
    for (const fn of ["onMoodChange", "onMoodLevel", "onMoodBehavior", "onMoodTilt"]) assert.ok(preload.includes(fn), fn);
  });

  it("renderer.js guards the overlay globals so the vm harnesses still load", () => {
    assert.ok(renderer.includes('typeof NyxMoodOverlay !== "undefined"'));
    assert.ok(renderer.includes('typeof NyxMoodMap === "undefined"'));
  });
});
