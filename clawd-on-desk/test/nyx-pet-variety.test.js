"use strict";

// Every pose gets its turn: the chat's poses in the deck, glances while sitting, happy art after a rest, a look at a
// window that opened, and poses that fit the app in front.

const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const themeLoader = require("../src/theme-loader");
const { artItems } = require("../src/nyx-pet-deck");
const { createPetLife } = require("../src/nyx-pet-life");
const { createSceneDirector } = require("../src/nyx-pet-scenes");
const { resolveMotionFile, motionDuration } = require("../src/nyx-pet-motion");
const { fakeWorld, mulberry32 } = require("./helpers/nyx-pet-life-world");

themeLoader.init(path.join(__dirname, "..", "src"), path.join(__dirname, "tmp-variety"));
const WINDOWS = [{ id: 3, x: 300, y: 560, width: 800, height: 400 }, { id: 4, x: 2200, y: 500, width: 900, height: 450 }];

function pet(id, { seed = 5, working = false, chatOpen = false, category = "other", log = () => {} } = {}) {
  const theme = themeLoader.loadTheme(id);
  const w = fakeWorld();
  w.world.windows = WINDOWS.map((x) => ({ ...x }));
  const random = mulberry32(seed);
  const director = createSceneDirector({ random, clock: () => new Date(2026, 11, 24, 15), category: () => category });
  const items = artItems(theme);
  const life = createPetLife({
    ...w.deps, log, random, clock: () => new Date(2026, 11, 24, 15), playFx: () => {}, groundHome: () => true,
    agentWorking: () => working, chatOpen: () => chatOpen, artItems: () => items,
    direct: (ctx) => director.direct(ctx), fidget: (ctx) => director.fidget(ctx), shown: (file) => director.shown(file),
    resolveFile: (kind, o) => resolveMotionFile(theme, kind, { ...o, working }), motionDuration: (kind) => motionDuration(theme, kind),
  });
  return { theme, w, life, items };
}

async function run(p, minutes) {
  for (let i = 0; i < minutes * 60; i++) await p.w.advance(1000);
}

for (const id of ["tide", "shroud"]) {
  test(id + ": by itself it shows every drawing it has but the listening one", async () => {
    const p = pet(id);
    p.life.setEnabled(true);
    await run(p, 60);
    p.life.dispose();
    const all = Object.keys(p.theme.rendering.presenceStages);
    assert.strictEqual(all.length, 54);
    const never = all.filter((f) => !p.w.world.shown.includes(f));
    assert.deepStrictEqual(never.sort(), [id + "-idle.svg", id + "-listen.svg"], "idle is what the host shows between trips");
  });
}

test("a pet whose listening art is also a look keeps the look, and no theme deals listening as a pose", () => {
  for (const id of ["tide", "pip", "cybercat", "calico-fluid"]) {
    const theme = themeLoader.loadTheme(id);
    for (const item of artItems(theme)) assert.ok(!item.states.includes("listening") && item.files[0] !== theme.moods.listening, id);
  }
});

test("with the chat open the pet does not seem to speak or to be unsure", async () => {
  const p = pet("tide", { chatOpen: true, category: "media" });
  p.life.setEnabled(true);
  await run(p, 45);
  p.life.dispose();
  assert.ok(p.w.world.shown.includes("tide-read.svg"));
  for (const f of ["tide-speak.svg", "tide-confused.svg"]) assert.ok(!p.w.world.shown.includes(f), f);
});

test("beside a working agent the happy art comes only within ten minutes of a rest or a focus timer", async () => {
  const happy = ["tide-attention.svg", "tide-mini-happy.svg"];
  const p = pet("tide", { working: true });
  p.life.setEnabled(true);
  await run(p, 20);
  for (const f of happy) assert.ok(!p.w.world.shown.includes(f), "before: " + f);
  p.life.setGlad();
  await run(p, 10);
  for (const f of happy) assert.ok(p.w.world.shown.includes(f), "glad: " + f);
  p.w.world.shown.length = 0;
  await run(p, 1);
  p.w.world.shown.length = 0;
  await run(p, 20);
  p.life.dispose();
  for (const f of [...happy, "tide-error.svg", "tide-notification.svg", "tide-mini-alert.svg"]) assert.ok(!p.w.world.shown.includes(f), "after: " + f);
});

test("a window that opens gets a look first", async () => {
  const p = pet("tide");
  p.life.setEnabled(true);
  p.w.world.windows.push({ id: 9, x: 450, y: 100, width: 300, height: 200 });
  await p.w.advance(3000); // seen twice: settled
  p.w.world.shown.length = 0;
  let started = false;
  for (let i = 0; i < 40 && !started; i++) {
    started = p.life.react({ type: "opened", category: "other", window: { id: 9, x: 450, y: 100, width: 300, height: 200 } });
    if (!started) await p.w.advance(500);
  }
  await p.w.advance(100);
  p.life.dispose();
  assert.strictEqual(started, true);
  assert.strictEqual(p.w.world.shown[0], "tide-look-up.svg");
});

test("a quarter of what is seen of a quiet pet is running at most, and every trip stays short of the watchdog's cap", async () => {
  let running = 0;
  let all = 0;
  for (const seed of [5, 6, 7]) {
    const lines = [];
    const p = pet("tide", { seed, log: (line) => lines.push(line) });
    p.life.setEnabled(true);
    await run(p, 60);
    p.life.dispose();
    assert.ok(!lines.some((l) => /watchdog/.test(l)), "watchdog");
    for (const l of lines) {
      const m = l.match(/showed tide-(.+)\.svg for ([\d.]+)/);
      if (!m) continue;
      all += +m[2];
      if (m[1] === "run") running += +m[2];
    }
  }
  assert.ok(all > 1000);
  assert.ok(running / all < 0.25, Math.round((running / all) * 100) + " %");
});

test("in front of a document the pet reads more often than in front of a player", async () => {
  const count = async (category) => {
    let n = 0;
    for (const seed of [5, 6, 7]) {
      const p = pet("tide", { category, seed });
      p.life.setEnabled(true);
      await run(p, 30);
      p.life.dispose();
      n += p.w.world.shown.filter((f) => f === "tide-read.svg").length;
    }
    return n;
  };
  const [writing, media] = [await count("writing"), await count("media")];
  assert.ok(writing > media, writing + " against " + media);
});
