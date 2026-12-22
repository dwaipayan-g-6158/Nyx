"use strict";

const test = require("node:test");
const assert = require("node:assert");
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
