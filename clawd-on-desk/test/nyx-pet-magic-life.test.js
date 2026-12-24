"use strict";

const test = require("node:test");
const assert = require("node:assert");
const { createPetLife } = require("../src/nyx-pet-life");
const { fakeWorld } = require("./helpers/nyx-pet-life-world");
const { createSceneDirector } = require("../src/nyx-pet-scenes");

test("a pet left in mid-air comes down to the floor, and that becomes home", async () => {
  const w = fakeWorld();
  const x = w.world.bounds.x;
  w.world.bounds.y = 200;
  w.world.home = { x, y: 200 };
  const life = createPetLife({ ...w.deps, groundHome: () => true });
  life.setEnabled(true);
  await w.advance(5000);
  assert.strictEqual(w.world.home.x, x);
  assert.ok(w.world.home.y > 200, "home moved down: " + w.world.home.y);
  assert.strictEqual(w.world.bounds.y, w.world.home.y);
  life.dispose();
});

test("a window that just opened is answered once it has settled, on its top", async () => {
  const w = fakeWorld();
  const director = createSceneDirector({ random: () => 0, classicShare: 0 });
  const rect = { id: 7, x: 300, y: 600, width: 600, height: 300 };
  const life = createPetLife({ ...w.deps, playFx: () => {}, direct: (ctx) => (ctx.event ? director.direct(ctx) : null) });
  life.setEnabled(true);
  await w.advance(1000);
  w.world.windows = [rect];
  const event = { type: "opened", window: rect, category: "code" };
  assert.strictEqual(life.react(event), false, "not settled yet");
  await w.advance(500);
  assert.strictEqual(life.react(event), true);
  assert.match(director.recent[0], /@top$/);
  let onTop = false;
  for (let i = 0; i < 100 && !onTop; i++) {
    await w.advance(100);
    onTop = w.world.bounds.y + 200 === rect.y;
  }
  assert.ok(onTop, "the pet's feet reached the window top");
  life.dispose();
});

test("a pinned pet stays where it was put: no falling, no trips, no reactions", async () => {
  const w = fakeWorld();
  w.world.bounds.y = 200;
  w.world.home = { x: w.world.bounds.x, y: 200 };
  const life = createPetLife({ ...w.deps, groundHome: () => true, pinned: () => true });
  life.setEnabled(true);
  await w.advance(30 * 60000);
  assert.deepStrictEqual({ x: w.world.bounds.x, y: w.world.bounds.y }, w.world.home);
  assert.strictEqual(w.world.home.y, 200);
  assert.deepStrictEqual(w.world.shown, []);
  assert.strictEqual(life.react({ type: "closed" }), false);
  life.onDragStart();
  w.world.bounds.y = 120;
  life.onDragEnd(null);
  await w.advance(60000);
  assert.strictEqual(w.world.bounds.y, 120, "a drag moves the pin");
  life.dispose();
});

test("after the window under its home closes, the pet never goes back up to the empty spot", async () => {
  // at several moments: resting on the window, and part way through a trip
  for (let delay = 500; delay <= 20000; delay += 500) {
    const w = fakeWorld();
    w.world.windows = [{ id: 3, x: 400, y: 500, width: 700, height: 400 }];
    w.world.bounds.x = 500;
    w.world.bounds.y = 300; // feet on the window's top
    w.world.home = { x: 500, y: 300 };
    const life = createPetLife({ ...w.deps, groundHome: () => true, clampHome: (h) => h });
    life.setEnabled(true);
    life.onDragEnd(null);
    await w.advance(delay);
    w.world.windows = [];
    let down = false;
    let wentBackUp = false;
    for (let i = 0; i < 900; i++) {
      await w.advance(100);
      if (w.world.bounds.y > 450) down = true;
      else if (down && w.world.bounds.x === 500 && w.world.bounds.y === 300) wentBackUp = true;
    }
    assert.ok(w.world.home.y > 300, "home came down after " + delay + " ms: " + w.world.home.y);
    assert.strictEqual(wentBackUp, false, "after " + delay + " ms");
    life.dispose();
  }
});

test("a screen event starts the director's scene, which plays its art and particles and comes home", async () => {
  const fx = [];
  const w = fakeWorld();
  const home = { ...w.world.bounds };
  const asked = [];
  const direct = (ctx) => {
    if (!ctx.event) return null;
    asked.push(ctx.event.type);
    const floor = ctx.ledges.find((l) => l.kind === "floor");
    return { label: "test", legs: [{ type: "act", art: "sleeping", ms: 2000, spark: "stars", sway: 4, ledge: floor }, { type: "home" }] };
  };
  const life = createPetLife({ ...w.deps, direct, playFx: (p) => fx.push(p.kind) });
  life.setEnabled(true);
  await w.advance(1000);
  assert.strictEqual(life.react({ type: "opened" }), true);
  await w.advance(4000);
  assert.deepStrictEqual(asked, ["opened"]);
  assert.ok(fx.includes("spark") && fx.includes("sway"), fx.join());
  assert.deepStrictEqual({ x: w.world.bounds.x, y: w.world.bounds.y }, { x: home.x, y: home.y });
  life.dispose();
  assert.strictEqual(life.react({ type: "opened" }), false, "off means no reaction");
});
