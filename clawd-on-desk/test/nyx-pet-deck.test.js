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

const THEMES = ["cybercat", "calico", "cloudling", "hamster", "byte-bunny", "codex-frog", "prompt-penguin", "red-panda", "pip", "vigil", "ichor", "helio"];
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
    resolveFile: (kind, o) => resolveMotionFile(theme, kind, { ...o, working }), motionDuration: (kind) => motionDuration(theme, kind),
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
  test(id + ": every animation behind its cards is on screen within 15 quiet minutes, or 30 when each card has its own", async () => {
    const theme = themeOf(id);
    const minutes = cardFiles(theme).size > 40 ? 30 : 15;
    const resting = theme.states.idle[0]; // on screen between the trips
    for (const seed of [5, 6, 7]) {
      const { shown } = await live(theme, minutes, { seed });
      const missing = [...cardFiles(theme)].filter((f) => !shown.includes(f) && (f !== resting || minutes === 15));
      assert.deepStrictEqual(missing, [], "seed " + seed);
    }
  });

  test(id + ": pinned, it plays its art on the spot", async () => {
    const theme = themeOf(id);
    const { shown, moved } = await live(theme, cardFiles(theme).size > 40 ? 30 : 15, { pinned: true });
    assert.strictEqual(moved, false);
    const wanted = artItems(theme).filter((x) => x.kind !== "peek").flatMap((x) => x.files);
    assert.deepStrictEqual(wanted.filter((f) => !shown.includes(f)), []);
  });

  test(id + ": while an agent works it plays everything except the art that reports one", async () => {
    const theme = themeOf(id);
    const { shown } = await live(theme, cardFiles(theme).size > 40 ? 45 : 30, { working: true });
    const alerts = artItems(theme).filter((x) => x.alert).flatMap((x) => x.files);
    for (const f of alerts) assert.ok(!shown.includes(f), "alert art shown: " + f);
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

// --- A card counts once it has been on screen ---

const card = (f, ...more) => ({ files: [f, ...more], kind: "work", alert: false, steps: [f, ...more].map((x) => ({ file: x, ms: 1000 })) });

test("a card that never reached the screen comes back before the round ends; one that did does not", () => {
  const items = ["a", "b", "c", "d"].map((f) => card(f));
  const deck = createArtDeck({ random: mulberry32(4) });
  const lost = deck.deal(items).files[0];
  deck.takeBack();
  const round = [];
  for (let i = 0; i < 4; i++) { const f = deck.deal(items).files[0]; round.push(f); deck.shown(f); deck.takeBack(); }
  assert.deepStrictEqual([...round].sort(), ["a", "b", "c", "d"], "all four, the lost one included");
  assert.ok(round.includes(lost));
});

test("a sleep cut short goes on with the part not seen yet", () => {
  const items = [card("yawn", "doze", "sleep", "wake"), card("x"), card("y")];
  const deck = createArtDeck({ random: mulberry32(4) });
  const nap = (c) => c.files[0] === "yawn";
  assert.strictEqual(deck.deal(items, nap).steps.length, 4);
  deck.shown("yawn");
  deck.shown("doze");
  deck.takeBack();
  deck.shown(deck.deal(items, (c) => !nap(c)).files[0]);
  assert.deepStrictEqual(deck.deal(items, nap).steps.map((s) => s.file), ["sleep", "wake"]);
  deck.shown("sleep");
  deck.shown("wake");
  deck.takeBack();
  deck.shown(deck.deal(items, (c) => !nap(c)).files[0]);
  assert.strictEqual(deck.deal(items, nap).steps.length, 4, "the next time it is whole again");
});

test("the files that no card showed are in the deck", () => {
  const files = (id) => artItems(themeOf(id)).flatMap((x) => x.files);
  assert.ok(files("cloudling").includes("cloudling-idle-to-sleeping.svg"));
  assert.ok(files("hamster").includes("hamster-mini-sleep-peek.svg"));
  const calico = themeOf("calico");
  assert.strictEqual(calico.reactions.clickLeft.file, "calico-react-left.apng");
  assert.strictEqual(calico.reactions.clickRight.file, "calico-react-poke.apng");
});

test("a nap shows the sleeping art, not a borrowed card", () => {
  const theme = themeOf("red-panda");
  const director = createSceneDirector({ random: mulberry32(3), classicShare: 0, clock: () => new Date(2026, 1, 1, 23) });
  const floor = { kind: "floor", left: 0, right: 1920, y: 1040, displayIndex: 0 };
  const ctx = { feet: { x: 600, y: 1040 }, halfWidth: 50, height: 150, ledges: [floor], workAreas: [WA[0]], cursor: null, art: artItems(theme) };
  let naps = 0;
  for (let i = 0; i < 300; i++) {
    const scene = director.direct(ctx);
    if (!scene || !scene.label.startsWith("nap@")) continue;
    naps++;
    const act = scene.legs.find((l) => l.type === "act");
    assert.strictEqual(act.art, "sleeping");
    assert.strictEqual(act.file, undefined);
  }
  assert.ok(naps > 3);
});

for (const id of ["cloudling", "calico", "hamster", "red-panda"]) {
  test(id + ": all of its art gets on screen although typing keeps cutting trips short, and the log names it", async () => {
    const theme = themeOf(id);
    const items = artItems(theme);
    const w = fakeWorld();
    const random = mulberry32(9);
    const typing = mulberry32(77);
    const clock = () => new Date(2026, 11, 24, 15);
    const director = createSceneDirector({ random, clock });
    const logs = [];
    const held = {}; // file -> longest time on screen
    let cur = null;
    let since = 0;
    const put = (f) => { if (cur) held[cur] = Math.max(held[cur] || 0, w.deps.now() - since); cur = f; since = w.deps.now(); };
    const life = createPetLife({
      ...w.deps, random, clock, playFx: () => {}, groundHome: () => true, artItems: () => items, log: (m) => logs.push(m),
      direct: (c) => director.direct(c), shown: (f) => director.shown(f),
      resolveFile: (k, o) => resolveMotionFile(theme, k, o), motionDuration: (k) => motionDuration(theme, k),
      showMotion: (f) => { put(f); w.deps.showMotion(f); }, endMotion: () => { put(null); w.deps.endMotion(); },
    });
    life.setEnabled(true);
    for (let t = 0; t < 4 * 3600000;) {
      const quiet = 20000 + typing() * 100000;
      w.world.level = "present"; w.world.idleMs = 60000;
      await w.advance(quiet);
      const busy = 3000 + typing() * 12000;
      w.world.level = "busy"; w.world.idleMs = 0;
      await w.advance(busy);
      t += quiet + busy;
    }
    life.dispose();
    const missing = items.flatMap((x) => x.files).filter((f) => !(held[f] >= 600));
    assert.deepStrictEqual(missing, []);
    for (const f of items.flatMap((x) => x.files)) assert.ok(logs.some((m) => m.startsWith("pet life: showed " + f)), "logged " + f);
  });
}
