"use strict";

// Legs and body agree: art of a pet running left or right is on screen only while the pet travels, at a speed that fits
// the stride, and a pet beside a working agent does not hold one pose for minutes.

const { test } = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const themeLoader = require("../src/theme-loader");
const { artItems } = require("../src/nyx-pet-deck");
const { createPetLife } = require("../src/nyx-pet-life");
const { createSceneDirector } = require("../src/nyx-pet-scenes");
const { resolveMotionFile, motionDuration, travelFiles } = require("../src/nyx-pet-motion");
const { buildThemeJson } = require("../src/codex-pet-adapter");
const { fakeWorld, mulberry32 } = require("./helpers/nyx-pet-life-world");

themeLoader.init(path.join(__dirname, "..", "src"));
const gallery = () => buildThemeJson({ id: "p", displayName: "P", description: "", packageDir: "C:/p", spritesheetPath: "s.webp", manifest: {}, image: { height: 1872 } }, "codex-pet-p");
const PETS = Object.fromEntries(["cybercat", "calico", "cloudling", "hamster", "byte-bunny", "codex-frog", "prompt-penguin", "red-panda", "pip", "vigil", "maw"]
  .map((id) => [id, () => themeLoader.loadTheme(id)]).concat([["a gallery pet", gallery]]));

function setup(theme, { seed = 5, working = false, pinned = false, ...over } = {}) {
  const w = fakeWorld();
  const random = mulberry32(seed);
  w.world.windows = [{ id: 3, x: 700, y: 500, width: 600, height: 300 }];
  const clock = () => new Date(2026, 1, 1, 12);
  const director = createSceneDirector({ random, clock });
  const items = artItems(theme);
  const seen = { file: null, log: [] };
  const base = theme.states.working[0];
  const life = createPetLife({
    ...w.deps, random, clock, playFx: () => {}, groundHome: () => true, agentWorking: () => working, pinned: () => pinned,
    direct: (c) => director.direct(c), fidget: (c) => director.fidget(c), artItems: () => items,
    getCurrentSvg: () => seen.file || base,
    resolveFile: (k, o) => resolveMotionFile(theme, k, { ...o, working }), motionDuration: (k) => motionDuration(theme, k),
    showMotion: (f) => { seen.file = f; seen.log.push(f); w.deps.showMotion(f); },
    endMotion: () => { seen.file = null; w.deps.endMotion(); },
    ...over,
  });
  return { w, life, seen, base };
}

for (const [id, load] of Object.entries(PETS)) {
  for (const mode of ["free", "working", "pinned"]) {
    test(id + ", " + mode + ": never runs on the spot", async () => {
      const theme = load();
      const travel = travelFiles(theme);
      for (const seed of [5, 6]) {
        const { w, life, seen } = setup(theme, { seed, working: mode === "working", pinned: mode === "pinned" });
        life.setEnabled(true);
        let at = "";
        let still = 0;
        for (let t = 0; t < 40 * 60000; t += 50) {
          await w.advance(50);
          const now = w.world.bounds.x + "," + w.world.bounds.y;
          still = now === at && travel.has(seen.file) ? still + 50 : 0;
          at = now;
          assert.ok(still <= 150, seen.file + " for " + still + " ms at " + now + ", " + t + " ms in");
        }
        life.dispose();
      }
    });
  }
}

test("travel art is the art that faces left or right", () => {
  assert.deepStrictEqual([...travelFiles(gallery())].sort(), ["codex-pet-running-left-loop.svg", "codex-pet-running-right-loop.svg"]);
  assert.deepStrictEqual([...travelFiles(null)], []);
});

test("a downloaded pet has no travel art behind a state it stands still in", () => {
  for (const load of [gallery, PETS["red-panda"], PETS["byte-bunny"], PETS["codex-frog"], PETS["prompt-penguin"]]) {
    const theme = load();
    const travel = travelFiles(theme);
    for (const state of ["idle", "thinking", "working", "juggling", "sweeping", "carrying", "notification", "attention", "error", "sleeping"]) {
      assert.ok(!travel.has(theme.states[state][0]), state);
    }
  }
});

test("a pet with only running art never crosses the floor slower than it runs", async () => {
  const speed = async (theme) => {
    const { w, life } = setup(theme, { direct: () => ({ label: "t", legs: [{ type: "walk", gait: "walk", to: { x: 1500, y: 1040 }, noLook: true }, { type: "home" }] }) });
    life.setEnabled(true);
    for (let t = 0; t < 60000 && w.world.bounds.x < 700; t += 20) await w.advance(20);
    const from = w.world.bounds.x;
    await w.advance(1000);
    life.dispose();
    return w.world.bounds.x - from;
  };
  const runner = await speed(gallery());
  assert.ok(runner >= 200 && runner <= 270, runner + " px/s");
  const walker = await speed(PETS.cloudling());
  assert.ok(walker < 110, walker + " px/s");
});

for (const id of ["red-panda", "a gallery pet", "cloudling"]) {
  test(id + ": at home beside a working agent it changes pose every few seconds, also while the owner types", async () => {
    const { w, life, seen, base } = setup(PETS[id](), { working: true });
    w.world.level = "busy";
    w.world.idleMs = 0;
    life.setEnabled(true);
    const start = { ...w.world.bounds };
    let held = 0;
    let longest = 0;
    let last = null;
    const poses = new Set();
    for (let t = 0; t < 5 * 60000; t += 250) {
      await w.advance(250);
      const file = seen.file || base;
      poses.add(file);
      held = file === last ? held + 250 : 0;
      last = file;
      longest = Math.max(longest, held);
    }
    life.dispose();
    assert.ok(longest <= 14500, "one pose for " + longest + " ms"); // cloudling has one idle performance of 14 s
    assert.ok(poses.size >= 5, [...poses].join());
    assert.deepStrictEqual(w.world.bounds, start, "it stays where it is");
    const alerts = ["error", "attention", "notification"].map((s) => PETS[id]().states[s][0]);
    assert.ok(![...poses].some((f) => alerts.includes(f)));
  });
}

test("the pose changes stop with the agent, and for an alert", async () => {
  let working = true;
  const { w, life, seen } = setup(gallery(), { agentWorking: () => working });
  w.world.level = "busy";
  life.setEnabled(true);
  for (let t = 0; t < 20000 && !seen.file; t += 100) await w.advance(100);
  assert.ok(seen.file, "a pose came");
  w.world.canAnimate = false;
  await w.advance(600);
  assert.strictEqual(seen.file, null);
  const n = seen.log.length;
  await w.advance(30000);
  w.world.canAnimate = true;
  working = false;
  await w.advance(30000);
  assert.strictEqual(seen.log.length, n);
  life.dispose();
});
