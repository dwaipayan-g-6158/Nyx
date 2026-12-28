"use strict";

// Pets made of pictures follow their own movement (src/nyx-pet-flow.js).

const test = require("node:test");
const assert = require("node:assert");
const { createFlow, createFlowBody, walkRate } = require("../src/nyx-pet-flow");

const drive = (body, n, at) => Array.from({ length: n }, (_, i) => body.update(1 / 60, at(i)));

test("the pet leans into its way, leans back as it brakes, and comes to rest upright", () => {
  for (const way of [1, -1]) {
    const body = createFlowBody();
    const going = drive(body, 60, (i) => ({ x: i * 4 * way, y: 0 }));
    assert.ok(going[59].lean * way > 2, "leans " + going[59].lean);
    const after = drive(body, 90, () => ({ x: 59 * 4 * way, y: 0 }));
    assert.ok(Math.min(...after.map((s) => s.lean * way)) < -0.3, "leans back");
    assert.ok(after[89].still && Math.abs(after[89].lean) < 0.1);
  }
});

test("a pet held by the pointer trails behind it", () => {
  const s = drive(createFlowBody(), 40, (i) => ({ x: i * 10, y: 0, held: true }));
  assert.ok(s[39].lean < -4);
});

test("a drop stretches it, within bounds; a placement far away does nothing", () => {
  const drop = drive(createFlowBody(), 30, (i) => ({ x: 0, y: i * 18 }));
  assert.ok(drop[29].stretch > 0.04 && drop.every((s) => s.stretch <= 0.08));
  const body = createFlowBody();
  drive(body, 5, () => ({ x: 0, y: 0 }));
  assert.ok(Math.abs(body.update(1 / 60, { x: 2000, y: 0 }).lean) < 0.01);
});

test("no lean jumps from one frame to the next, however wild the way", () => {
  let was = 0;
  for (const s of drive(createFlowBody(), 400, (i) => ({ x: Math.sin(i * 1.3) * 140, y: Math.cos(i * 2.1) * 140 }))) {
    assert.ok(Number.isFinite(s.lean) && Math.abs(s.lean - was) < 3, "moved " + (s.lean - was));
    was = s.lean;
  }
});

test("walk art plays faster the faster the pet travels, within what the eye accepts", () => {
  const h = 114;
  assert.strictEqual(walkRate(0, h), 1);
  const rates = [90, 150, 210, 260].map((pxPerS) => walkRate(pxPerS * 1.06, h)); // the engine's gaits, a downloaded pet's loop
  assert.ok(rates.every((r, i) => r < 2.2 && (!i || r > rates[i - 1])), "each gait steps faster, none at the limit: " + rates);
  assert.strictEqual(walkRate(5000, h), 2.2);
  assert.strictEqual(walkRate(1, h), 0.6);
});

function harness(over = {}) {
  const h = { t: 0, x: 0, y: 0, cb: null, vars: {}, anim: { playbackRate: 1 }, active: true, less: false };
  h.flow = createFlow({
    target: { style: { setProperty: (k, v) => { h.vars[k] = v; }, removeProperty: (k) => { delete h.vars[k]; } } },
    where: () => ({ x: h.x, y: h.y }),
    now: () => h.t,
    requestFrame: (cb) => { h.cb = cb; return 1; },
    cancelFrame: () => { h.cb = null; },
    active: () => h.active,
    reducedMotion: () => h.less,
    walkArt: () => ({ animations: [h.anim], loopMs: 1060, height: 160 }),
    ...over,
  });
  h.frames = (n, dx) => { for (let i = 0; i < n && h.cb; i++) { h.t += 16.67; h.x += dx; const cb = h.cb; h.cb = null; cb(); } };
  return h;
}

test("frames run only while the pet moves, and nothing is left on it", () => {
  const h = harness();
  h.flow.poll();
  h.flow.poll();
  assert.strictEqual(h.flow.running, false);
  h.x = 3;
  h.flow.poll();
  assert.ok(h.flow.running);
  h.frames(60, 4);
  assert.ok(parseFloat(h.vars["--nyx-flow-lean"]) > 2);
  assert.ok(h.anim.playbackRate > 1.4, "steps quickly at 240 px/s");
  h.frames(200, 0);
  assert.strictEqual(h.flow.running, false);
  assert.deepStrictEqual(h.vars, {});
  assert.strictEqual(h.anim.playbackRate, 1);
});

test("nothing under reduced motion, in mini mode or for a jointed pet, also when that starts on the way", () => {
  for (const [key, value] of [["less", true], ["active", false]]) {
    const h = harness();
    h.flow.poll();
    h[key] = value;
    h.x = 3;
    h.flow.poll();
    assert.strictEqual(h.flow.running, false);
    h[key] = !value;
    h.x = 6;
    h.flow.poll();
    h.frames(20, 4);
    h[key] = value;
    h.frames(1, 4);
    assert.strictEqual(h.flow.running, false);
    assert.deepStrictEqual(h.vars, {});
  }
});
