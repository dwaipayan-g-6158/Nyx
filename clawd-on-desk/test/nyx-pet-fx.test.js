"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { createFxController } = require("../src/nyx-pet-fx");

// A container whose animate() records each call and returns a cancellable animation.
function fakeContainer() {
  const calls = [];
  return {
    calls,
    animate(keyframes, options) {
      const anim = { keyframes, options, cancelled: false, cancel() { anim.cancelled = true; }, finished: Promise.resolve() };
      calls.push(anim);
      return anim;
    },
  };
}

test("a windup squashes toward the feet and is held until the next effect", () => {
  const c = fakeContainer();
  const fx = createFxController({ container: c, reducedMotion: () => false });
  fx.play({ kind: "windup", ms: 180 });
  assert.strictEqual(c.calls.length, 1);
  const [a] = c.calls;
  assert.strictEqual(a.options.duration, 180);
  assert.strictEqual(a.options.fill, "forwards");
  const last = a.keyframes[a.keyframes.length - 1];
  assert.ok(String(last.scale).startsWith("1.08") && String(last.scale).endsWith("0.82"), "squashed: " + last.scale);
  fx.play({ kind: "land", ms: 160 });
  assert.ok(a.cancelled, "the held windup is released by the landing");
  assert.strictEqual(c.calls[1].options.fill, "none");
});

test("lean goes out and back through --nyx-lean, topple goes out and stays, fade ends at its target", () => {
  const c = fakeContainer();
  const fx = createFxController({ container: c, reducedMotion: () => false });
  fx.play({ kind: "lean", deg: 14, ms: 250 });
  const lean = c.calls[0];
  assert.deepStrictEqual(lean.keyframes.map((k) => k["--nyx-lean"]), ["0deg", "14deg", "0deg"]);
  fx.play({ kind: "topple", deg: 40, ms: 200 });
  const topple = c.calls[1];
  assert.strictEqual(topple.options.fill, "forwards");
  assert.strictEqual(topple.keyframes[topple.keyframes.length - 1]["--nyx-lean"], "40deg");
  fx.play({ kind: "fade", to: 0, ms: 125 });
  const fade = c.calls[2];
  assert.strictEqual(fade.keyframes[fade.keyframes.length - 1].opacity, 0);
  assert.strictEqual(fade.options.fill, "forwards");
});

test("reset cancels every running effect at once", () => {
  const c = fakeContainer();
  const fx = createFxController({ container: c, reducedMotion: () => false });
  fx.play({ kind: "windup", ms: 150 });
  fx.play({ kind: "topple", deg: 30, ms: 200 });
  fx.play({ kind: "fade", to: 0, ms: 100 });
  fx.play({ kind: "reset" });
  assert.ok(c.calls.every((a) => a.cancelled));
});

test("unknown kinds, non-finite numbers and out-of-range values are ignored or clamped", () => {
  const c = fakeContainer();
  const fx = createFxController({ container: c, reducedMotion: () => false });
  fx.play({ kind: "spin", ms: 100 });
  fx.play({ kind: "windup", ms: NaN });
  fx.play({ kind: "lean", deg: Infinity, ms: 100 });
  fx.play(null);
  fx.play("windup");
  assert.strictEqual(c.calls.length, 0);
  fx.play({ kind: "lean", deg: 90, ms: 5000 });
  const k = c.calls[0];
  assert.strictEqual(k.options.duration, 1500, "duration clamped");
  assert.strictEqual(k.keyframes[1]["--nyx-lean"], "45deg", "angle clamped");
  fx.play({ kind: "fade", to: 7, ms: 100 });
  assert.strictEqual(c.calls[1].keyframes[c.calls[1].keyframes.length - 1].opacity, 1);
});

test("under reduced motion nothing plays, but a reset still clears what is held", () => {
  let reduced = false;
  const c = fakeContainer();
  const fx = createFxController({ container: c, reducedMotion: () => reduced });
  fx.play({ kind: "topple", deg: 30, ms: 200 });
  reduced = true;
  fx.play({ kind: "windup", ms: 150 });
  fx.play({ kind: "lean", deg: 10, ms: 100 });
  assert.strictEqual(c.calls.length, 1, "only the first played");
  fx.play({ kind: "reset" });
  assert.ok(c.calls[0].cancelled);
});

test("a container that cannot animate does not throw", () => {
  const fx = createFxController({ container: {}, reducedMotion: () => false });
  assert.doesNotThrow(() => fx.play({ kind: "land", ms: 100 }));
  assert.doesNotThrow(() => fx.play({ kind: "reset" }));
  assert.doesNotThrow(() => createFxController({ container: null }).play({ kind: "land", ms: 100 }));
});

// Found in a real Electron window: with "transition: rotate" on the container, a cursor tilt change starts a rotate
// transition that replaces the composed calc(tilt + lean) for 0.3 s, so a topple held at 40deg read 2.6deg the moment
// the tilt moved. The smoothing belongs on --nyx-tilt (a registered angle), leaving rotate to follow both variables live.
test("the stylesheet smooths the cursor tilt itself, so a lean or topple is never replaced by a rotate transition", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "src", "styles.css"), "utf8");
  const rule = [...css.matchAll(/(?:^|\n)#pet-container\s*\{[^}]*\}/g)].map((m) => m[0]).filter((r) => /\brotate:/.test(r));
  assert.strictEqual(rule.length, 1, "one #pet-container rule sets rotate");
  assert.match(rule[0], /rotate:\s*calc\(\s*var\(--nyx-tilt[^)]*\)\s*\+\s*var\(--nyx-lean[^)]*\)\s*\+\s*var\(--nyx-flow-lean[^)]*\)\s*\)/, "rotate composes tilt, lean and the pet's own movement");
  assert.doesNotMatch(rule[0], /transition:[^;]*\brotate\b/, "rotate itself is not transitioned");
  assert.match(rule[0], /transition:[^;]*--nyx-tilt/, "the tilt is what eases");
  assert.match(css, /@property\s+--nyx-tilt\s*\{[^}]*syntax:\s*'<angle>'/, "--nyx-tilt is a registered angle, so it can be transitioned");
});

// --- Tier C: the clip effect (hide and seek) ---

function clipContainer(w = 200, h = 200) {
  const c = fakeContainer();
  c.style = { clipPath: "" };
  c.clientWidth = w;
  c.clientHeight = h;
  return c;
}

test("a clip draws the pet everywhere but inside the rectangles, as an even-odd path over the whole container", () => {
  const c = clipContainer(200, 200);
  const fx = createFxController({ container: c, reducedMotion: () => false });
  fx.play({ kind: "clip", rects: [{ x: 0, y: 90, w: 200, h: 110 }, { x: 150.4, y: 10, w: 30, h: 20 }] });
  assert.strictEqual(c.style.clipPath, "path(evenodd, 'M0 0H200V200H0Z M0 90H200V200H0Z M150 10H180V30H150Z')");
});

test("an empty clip, a reset and a new clip each replace the last one", () => {
  const c = clipContainer();
  const fx = createFxController({ container: c, reducedMotion: () => false });
  fx.play({ kind: "clip", rects: [{ x: 0, y: 90, w: 200, h: 110 }] });
  assert.ok(c.style.clipPath.startsWith("path("));
  fx.play({ kind: "clip", rects: [] });
  assert.strictEqual(c.style.clipPath, "");
  fx.play({ kind: "clip", rects: [{ x: 0, y: 50, w: 200, h: 150 }] });
  fx.play({ kind: "reset" });
  assert.strictEqual(c.style.clipPath, "");
  fx.play({ kind: "clip", rects: [{ x: 0, y: 50, w: 200, h: 150 }] });
  fx.play({ kind: "clip", rects: [{ x: 0, y: 120, w: 200, h: 80 }] });
  assert.strictEqual(c.style.clipPath, "path(evenodd, 'M0 0H200V200H0Z M0 120H200V200H0Z')");
});

test("a clip ignores bad rectangles and a container with no size", () => {
  const c = clipContainer();
  const fx = createFxController({ container: c, reducedMotion: () => false });
  fx.play({ kind: "clip", rects: [{ x: NaN, y: 0, w: 5, h: 5 }, { x: 0, y: 0, w: -5, h: 5 }, null, "x", { x: 10, y: 10, w: 20, h: 20 }] });
  assert.strictEqual(c.style.clipPath, "path(evenodd, 'M0 0H200V200H0Z M10 10H30V30H10Z')");
  fx.play({ kind: "clip", rects: "nope" });
  assert.strictEqual(c.style.clipPath, "path(evenodd, 'M0 0H200V200H0Z M10 10H30V30H10Z')", "a payload without a list changes nothing");
  const empty = clipContainer(0, 0);
  const fx2 = createFxController({ container: empty, reducedMotion: () => false });
  fx2.play({ kind: "clip", rects: [{ x: 0, y: 0, w: 5, h: 5 }] });
  assert.strictEqual(empty.style.clipPath, "");
  assert.doesNotThrow(() => createFxController({ container: {}, reducedMotion: () => false }).play({ kind: "clip", rects: [{ x: 0, y: 0, w: 5, h: 5 }] }));
});

test("a clip is not motion: it applies under reduced motion too", () => {
  const c = clipContainer();
  const fx = createFxController({ container: c, reducedMotion: () => true });
  fx.play({ kind: "clip", rects: [{ x: 0, y: 90, w: 200, h: 110 }] });
  assert.ok(c.style.clipPath.startsWith("path("));
  fx.play({ kind: "windup", ms: 150 });
  assert.strictEqual(c.calls.length, 0, "motion still does not play");
});

test("a clip is drawn on the clip target when there is one, sized by it, and the container keeps none", () => {
  const container = clipContainer(10, 10);
  const target = clipContainer(200, 200);
  const fx = createFxController({ container, clipTarget: target, reducedMotion: () => false });
  fx.play({ kind: "clip", rects: [{ x: 0, y: 90, w: 200, h: 110 }] });
  assert.strictEqual(target.style.clipPath, "path(evenodd, 'M0 0H200V200H0Z M0 90H200V200H0Z')");
  assert.strictEqual(container.style.clipPath, "", "not on the layer that rotates");
  fx.play({ kind: "reset" });
  assert.strictEqual(target.style.clipPath, "");
});

test("a slump sinks and dims, stays until a reset, and a repeat does not sink again", () => {
  const c = fakeContainer();
  const fx = createFxController({ container: c, reducedMotion: () => false });
  fx.play({ kind: "slump", ms: 1400 });
  const [a] = c.calls;
  const last = a.keyframes[a.keyframes.length - 1];
  assert.deepStrictEqual([last.scale, last.opacity], ["1.04 0.9", 0.8]);
  assert.strictEqual(a.options.fill, "forwards");
  assert.strictEqual(a.options.duration, 1400);
  fx.play({ kind: "slump", ms: 1400 });
  assert.strictEqual(c.calls.length, 1);
  assert.ok(!a.cancelled);
  fx.play({ kind: "reset" });
  assert.ok(a.cancelled);
  fx.play({ kind: "slump", ms: 1400 });
  assert.strictEqual(c.calls.length, 2, "after a reset it can sink again");
});

test("a slump is a pose: under reduced motion, or with no time, it is there at once", () => {
  for (const [reduced, ms] of [[true, 1400], [false, 0]]) {
    const c = fakeContainer();
    const fx = createFxController({ container: c, reducedMotion: () => reduced });
    fx.play({ kind: "slump", ms });
    assert.strictEqual(c.calls.length, 1);
    assert.strictEqual(c.calls[0].options.duration, 0);
    assert.strictEqual(c.calls[0].options.fill, "forwards");
  }
});
