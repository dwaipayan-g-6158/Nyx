"use strict";

const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const themeLoader = require("../src/theme-loader");
const { artItems, createArtDeck } = require("../src/nyx-pet-deck");
const { createPetLife } = require("../src/nyx-pet-life");
const { createSceneDirector } = require("../src/nyx-pet-scenes");
const { resolveMotionFile, motionDuration } = require("../src/nyx-pet-motion");
const { buildThemeJson } = require("../src/codex-pet-adapter");
const { fakeWorld, mulberry32, WA } = require("./helpers/nyx-pet-life-world");

const THEMES = ["cybercat", "calico", "cloudling", "hamster", "byte-bunny", "codex-frog", "prompt-penguin", "red-panda"];
themeLoader.init(path.join(__dirname, "..", "src"), path.join(__dirname, "tmp-deck"));
const themeOf = (id) => themeLoader.loadTheme(id);

// Every distinct file behind the cards of classic settings > Animation and Sound Overrides.
function cardFiles(theme) {
  const files = new Set();
  const add = (v) => { if (typeof v === "string" && v) files.add(v); };
  const STATES = ["idle", "roam", "thinking", "error", "attention", "notification", "sweeping", "carrying", "sleeping",
    ...(theme.sleepSequence && theme.sleepSequence.mode === "direct" ? [] : ["yawning", "dozing", "collapsing", "waking"])];
  for (const s of STATES) add(((theme.states || {})[s] || [])[0]);
  for (const t of [...(theme.workingTiers || []), ...(theme.jugglingTiers || []), ...(theme.idleAnimations || [])]) add(t.file);
  for (const r of Object.values(theme.reactions || {})) for (const f of [r.file, r.fileLeft, r.fileRight, ...(r.files || [])]) add(f);
  for (const m of Object.values(theme.movement || {})) for (const f of [m.file, m.fileLeft, m.fileRight]) add(f);
  if (theme.miniMode && theme.miniMode.supported) {
    for (const s of ["mini-idle", "mini-enter", "mini-enter-sleep", "mini-crabwalk", "mini-peek", "mini-working", "mini-alert", "mini-happy", "mini-sleep"]) add(((theme.miniMode.states || {})[s] || [])[0]);
  }
  return files;
}

const ALERTS = ["error", "attention", "notification"];
const alertFiles = (theme) => new Set(ALERTS.map((s) => theme.states[s][0]));

test("the deck deals every card once before any repeats, and never the same one twice in a row", () => {
  const items = ["a", "b", "c", "d"].map((f) => ({ files: [f], kind: "work", alert: false, steps: [{ file: f, ms: 1000 }] }));
  const deck = createArtDeck({ random: mulberry32(1) });
  const dealt = [];
  for (let i = 0; i < 40; i++) dealt.push(deck.deal(items).files[0]);
  for (let i = 0; i < 40; i += 4) assert.strictEqual(new Set(dealt.slice(i, i + 4)).size, 4, "round " + i);
  dealt.forEach((f, i) => { if (i) assert.notStrictEqual(f, dealt[i - 1]); });
});

test("a card that may not be played now is kept for later, and the others go on", () => {
  const items = ["a", "b", "c"].map((f) => ({ files: [f], kind: "work", alert: f === "b", steps: [{ file: f, ms: 1000 }] }));
  const deck = createArtDeck({ random: mulberry32(2) });
  const dealt = [];
  for (let i = 0; i < 6; i++) dealt.push(deck.deal(items, (x) => !x.alert).files[0]);
  assert.ok(!dealt.includes("b"));
  assert.strictEqual(deck.deal(items).files[0], "b");
  assert.strictEqual(deck.deal([], () => true), null);
});

test("another pet starts a deck of its own", () => {
  const item = (f) => ({ files: [f], kind: "work", alert: false, steps: [{ file: f, ms: 1000 }] });
  const deck = createArtDeck({ random: mulberry32(3) });
  deck.deal([item("a"), item("b"), item("c")]);
  for (let i = 0; i < 6; i++) assert.match(deck.deal([item("x"), item("y")]).files[0], /x|y/);
});

test("a bare theme still gets a deck, and the finished, error and waiting art is marked as an alert", () => {
  assert.deepStrictEqual(artItems(null), []);
  assert.deepStrictEqual(artItems({ states: { idle: ["i.svg"], working: ["w.svg"] } }).map((x) => x.files), [["w.svg"]]);
  const theme = themeOf("red-panda");
  for (const item of artItems(theme)) {
    assert.strictEqual(item.alert, item.files.some((f) => alertFiles(theme).has(f)), item.files.join());
    for (const step of item.steps) assert.ok(step.ms >= 600 && step.ms <= 15000, JSON.stringify(step));
  }
});

// The real engine and director over a real theme, in a quiet simulated world.
async function live(theme, minutes, { pinned = false, working = false, seed = 5 } = {}) {
  const w = fakeWorld();
  const random = mulberry32(seed);
  w.world.windows = [{ id: 3, x: 300, y: 560, width: 800, height: 400 }, { id: 4, x: 2200, y: 500, width: 900, height: 450 }];
  const clock = () => new Date(2026, 11, 24, 15);
  const director = createSceneDirector({ random, clock });
  const items = artItems(theme);
  const life = createPetLife({
    ...w.deps, random, clock, playFx: () => {}, groundHome: () => true,
    pinned: () => pinned, agentWorking: () => working, artItems: () => items, direct: (ctx) => director.direct(ctx),
    resolveFile: (kind, o) => resolveMotionFile(theme, kind, o), motionDuration: (kind) => motionDuration(theme, kind),
  });
  const start = { ...w.world.bounds };
  let moved = false;
  life.setEnabled(true);
  for (let i = 0; i < minutes * 60; i++) {
    await w.advance(1000);
    if (w.world.bounds.x !== start.x || w.world.bounds.y !== start.y) moved = true;
  }
  life.dispose();
  return { shown: w.world.shown, moved };
}

for (const id of THEMES) {
  test(id + ": every animation behind its cards is on screen within 15 quiet minutes", async () => {
    const theme = themeOf(id);
    for (const seed of [5, 6, 7]) {
      const { shown } = await live(theme, 15, { seed });
      const missing = [...cardFiles(theme)].filter((f) => !shown.includes(f));
      assert.deepStrictEqual(missing, [], "seed " + seed);
    }
  });

  test(id + ": pinned, it plays its art on the spot", async () => {
    const theme = themeOf(id);
    const { shown, moved } = await live(theme, 15, { pinned: true });
    assert.strictEqual(moved, false);
    const wanted = artItems(theme).filter((x) => x.kind !== "peek").flatMap((x) => x.files);
    assert.deepStrictEqual(wanted.filter((f) => !shown.includes(f)), []);
  });

  test(id + ": while an agent works it plays everything except the art that reports one", async () => {
    const theme = themeOf(id);
    const { shown } = await live(theme, 30, { working: true });
    const alerts = artItems(theme).filter((x) => x.alert).flatMap((x) => x.files);
    const travel = new Set(["jump", "fall", "walk", "run", "wave", "perch"].map((k) => resolveMotionFile(theme, k, { dx: 1 })));
    for (const f of alerts) assert.ok(travel.has(f) || !shown.includes(f), "alert art shown: " + f);
    const wanted = artItems(theme).filter((x) => !x.alert).flatMap((x) => x.files);
    assert.deepStrictEqual(wanted.filter((f) => !shown.includes(f)), []);
  });
}

test("a pet from the gallery gets the same: all of its files within 15 quiet minutes", async () => {
  const json = buildThemeJson({ id: "p", displayName: "P", description: "", packageDir: "C:/p", spritesheetPath: "s.webp", manifest: {}, image: { height: 1872 } }, "codex-pet-p");
  const { shown } = await live(json, 15);
  assert.deepStrictEqual([...cardFiles(json)].filter((f) => !shown.includes(f)), []);
});

test("art drawn for mini mode only shows at an outer right screen edge", async () => {
  const theme = themeOf("hamster");
  const peeks = new Set(artItems(theme).filter((x) => x.kind === "peek").flatMap((x) => x.files));
  assert.ok(peeks.size > 3);
  const w = fakeWorld();
  const random = mulberry32(8);
  const director = createSceneDirector({ random, clock: () => new Date(2026, 11, 24, 15) });
  const items = artItems(theme);
  const right = WA[1].x + WA[1].width;
  const at = [];
  const life = createPetLife({
    ...w.deps, random, playFx: () => {}, groundHome: () => true, artItems: () => items, direct: (ctx) => director.direct(ctx),
    resolveFile: (k, o) => resolveMotionFile(theme, k, o), motionDuration: (k) => motionDuration(theme, k),
    showMotion: (file) => { w.world.state = "roam"; if (peeks.has(file)) at.push(w.world.bounds.x + 150); },
  });
  life.setEnabled(true);
  await w.advance(20 * 60000);
  life.dispose();
  assert.ok(at.length >= 3);
  for (const x of at) assert.ok(x > right, "peeked at " + x);
});
