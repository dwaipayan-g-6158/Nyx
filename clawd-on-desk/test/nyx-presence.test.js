"use strict";

// The presences (src/nyx-presence.js, src/nyx-presences): every animation card has a stage of its own, every stage moves
// only what exists, stages flow into each other, and the pictures and themes are current.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const presence = require("../src/nyx-presence");
const { themeFor, stampOf, ORDER, load } = require("../scripts/build-presence-pets.cjs");
const themeLoader = require("../src/theme-loader");
const { artItems } = require("../src/nyx-pet-deck");
const { listThemesWithMetadata } = require("../src/theme-metadata");
const { normalizeRendering } = require("../src/theme-schema");
const { MOODS } = require("../src/nyx-mood-map");

const { STAGES, CHANNELS, createMind, stageOf } = presence;
const THEMES = path.join(__dirname, "..", "themes");
themeLoader.init(path.join(__dirname, "..", "src"));
const read = (file) => fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
const BODY = { vx: 1.2, vy: -0.4, speed: 1.3, going: 1, facing: -1, travelled: 3, clock: 9, impact: 0.2 };

// The file of every card in Settings > Animation and Sound Overrides, in the order the cards are built
// (settings-animation-overrides-main.js).
function cards(theme) {
  const out = [];
  const add = (card, file) => out.push([card, file]);
  add("thinking", theme.states.thinking[0]);
  for (const t of theme.workingTiers) add("working " + t.minSessions, t.file);
  for (const t of theme.jugglingTiers) add("juggling " + t.minSessions, t.file);
  add("idle", theme.states.idle[0]);
  theme.idleAnimations.forEach((e, i) => add("idle extra " + i, e.file));
  for (const s of ["roam", "error", "attention", "notification", "sweeping", "carrying", "yawning", "dozing", "collapsing", "sleeping", "waking"]) add(s, theme.states[s][0]);
  for (const r of ["drag", "clickLeft", "clickRight", "annoyed", "double"]) add(r, theme.reactions[r].file || theme.reactions[r].files[0]);
  for (const m of ["walk", "run", "jump", "fall", "wave", "perch"]) add(m, theme.movement[m].file);
  for (const [dir, file] of Object.entries(theme.movement.look)) add("look " + dir, file);
  for (const s of ["mini-idle", "mini-enter", "mini-enter-sleep", "mini-crabwalk", "mini-peek", "mini-working", "mini-alert", "mini-happy", "mini-sleep"]) add(s, theme.miniMode.states[s][0]);
  return out;
}

test("there are fifteen presences", () => {
  assert.deepStrictEqual(ORDER, ["vigil", "quorum", "choir", "null", "shroud", "ichor", "thorn", "maw", "helio", "tempest", "tide", "refrain", "medusa", "rime", "relief"]);
  for (const id of ORDER) assert.strictEqual(load(id).id, id);
  const page = read(path.join(__dirname, "..", "src", "index.html"));
  for (const id of ORDER) assert.ok(page.includes(`nyx-presences/${id}.js`), id + " is loaded by the pet window");
});

for (const id of ORDER) {
  const def = load(id);

  test(id + ": every animation card has a stage of its own, no two share one", () => {
    const theme = themeLoader.loadTheme(id);
    const all = cards(theme);
    assert.strictEqual(all.length, 49);
    assert.strictEqual(new Set(all.map(([, file]) => file)).size, 49);
    for (const [card, file] of all) {
      assert.ok(theme.rendering.presenceStages[file], card);
      assert.ok(fs.existsSync(path.join(THEMES, id, "assets", file)), file);
    }
    for (const mood of MOODS) assert.ok(theme.rendering.presenceStages[theme.moods[mood]], "mood " + mood);
    // Pet life deals every one of them onto the screen, but for the resting art (shown between trips) and nothing else.
    const dealt = new Set(artItems(theme).flatMap((x) => x.files));
    const missing = all.map(([, file]) => file).filter((file) => !dealt.has(file) && !file.includes("-look-"));
    assert.deepStrictEqual(missing.map((f) => f.replace(id + "-", "").replace(".svg", "")).sort(), ["idle"]);
  });

  test(id + ": every stage is written, sets only channels that exist, and stays finite", () => {
    const known = new Set([...Object.keys(CHANNELS), ...Object.keys(def.channels)]);
    for (const key of Object.keys(def.channels)) assert.ok(!(key in CHANNELS), key + " is a shared channel already");
    assert.deepStrictEqual(Object.keys(def.stages).filter((name) => !STAGES.includes(name)), []);
    for (const name of STAGES) {
      const stage = stageOf(def, name);
      assert.strictEqual(typeof stage, "function", name);
      for (let t = 0; t < 40; t += 0.13) {
        for (const [key, value] of Object.entries(stage(t, BODY))) {
          assert.ok(known.has(key), name + " sets " + key);
          assert.ok(Number.isFinite(value), name + ": " + key + " is " + value + " at " + t);
        }
      }
    }
  });

  test(id + ": no two stages are the same movement", () => {
    const trace = (name) => {
      const stage = stageOf(def, name);
      const rest = { ...CHANNELS, ...Object.fromEntries(Object.entries(def.channels).map(([k, v]) => [k, typeof v === "number" ? v : v.rest])) };
      return Array.from({ length: 24 }, (_, i) => ({ ...rest, ...stage(0.1 + i * 0.25, BODY) }));
    };
    const traces = STAGES.map((name) => [name, trace(name)]);
    for (let a = 0; a < traces.length; a++) {
      for (let b = a + 1; b < traces.length; b++) {
        const apart = Math.max(...traces[a][1].map((s, i) => Object.keys(s).reduce((sum, key) => sum + Math.abs(s[key] - traces[b][1][i][key]), 0)));
        assert.ok(apart > 0.3, traces[a][0] + " and " + traces[b][0] + " differ by " + apart);
      }
    }
  });

  test(id + ": any stage flows into any other", () => {
    for (const from of STAGES) {
      for (const to of STAGES) {
        const mind = createMind(def, { stage: from, random: () => 0.5 });
        let was = mind.settle(0.5);
        mind.setStage(to);
        for (let i = 0; i < 10; i++) {
          const s = mind.update(1 / 60, { x: 0, y: 0, scale: 1.4 });
          for (const [key, limit] of [["x", 0.25], ["y", 0.25], ["size", 0.25], ["tilt", 25], ["light", 0.3], ["form", 0.3]]) {
            const moved = key === "tilt" ? ((s[key] - was[key] + 540) % 360) - 180 : s[key] - was[key]; // a whole turn is no turn
            assert.ok(Math.abs(moved) < limit, from + " -> " + to + ": " + key + " jumped " + moved);
          }
          was = s;
        }
      }
    }
  });

  test(id + ": mini mode keeps to the half of the window that is on the screen", () => {
    for (const name of STAGES.filter((s) => s.startsWith("mini-"))) {
      const s = createMind(def, { stage: name, random: () => 0.5 }).settle(3);
      assert.ok(s.x < 0.05, name + " rests at x " + s.x);
      assert.ok(s.ground < 0.1, name + " has no ground below it");
    }
  });

  test(id + ": pictures and theme are current", () => {
    assert.strictEqual(read(path.join(THEMES, id, "theme.json")), themeFor(id), "stale: scripts/build-presence-pets.cjs --write");
    const files = fs.readdirSync(path.join(THEMES, id, "assets")).sort();
    assert.deepStrictEqual(files, STAGES.map((s) => id + "-" + s + ".svg").sort());
    const stamp = 'data-drawn-from="' + stampOf(id) + '"';
    for (const file of files) assert.ok(read(path.join(THEMES, id, "assets", file)).includes(stamp), file + " is stale: scripts/build-presence-pets.cjs --write");
  });

  test(id + ": is a built-in pet that Settings lists", () => {
    const pet = listThemesWithMetadata({ builtinThemesDir: THEMES }).find((p) => p.id === id);
    assert.ok(pet && pet.builtin && pet.previewFileUrl);
    assert.strictEqual(pet.name, def.name);
  });
}

test("wild input never breaks a mind", () => {
  for (const id of ORDER) {
    const mind = createMind(load(id), { stage: "drag", random: () => 0.5 });
    for (let i = 0; i < 900; i++) {
      if (i % 40 === 0) mind.setStage(STAGES[(i / 40) % STAGES.length]);
      if (i % 9 === 0) mind.setPointer(i % 2 ? { x: Math.sin(i) * 40, y: 0 } : null);
      if (i % 50 === 0) { mind.windup(); mind.kick(3); mind.setLevel(i % 100 ? "x" : 7); }
      const s = mind.update(i % 7 ? 0.016 : 2, { x: Math.sin(i * 1.7) * 1400, y: Math.cos(i * 2.3) * 900, scale: 1.4 });
      assert.doesNotMatch(JSON.stringify(s), /null/, id + " " + s.stage);
    }
  }
});

test("a speed that changes never makes the pattern lurch, however long Nyx has run", () => {
  const def = { stages: { idle: () => ({}), run: () => ({ spin: 5 }) }, channels: { spin: { rest: 1, flow: true } }, look: () => ({}) };
  const mind = createMind(def, { random: () => 0.5 });
  let was = mind.settle(3000).flows.spin;
  mind.setStage("run");
  for (let i = 0; i < 60; i++) {
    const now = mind.update(1 / 60, {}).flows.spin;
    assert.ok(now - was < 0.15 && now >= was, "ran " + (now - was) + " in one frame");
    was = now;
  }
});

test("after an hour its time starts over while it is dark, so its motion never coarsens", () => {
  const def = { stages: { idle: () => ({}) }, channels: {}, look: () => ({}) };
  const mind = createMind(def, { random: () => 0.5 });
  let was = mind.settle(3500);
  let wrapped = 0;
  for (let i = 0; i < 60 * 200; i++) {
    const s = mind.update(1 / 60, {});
    if (s.time < was.time) { wrapped++; assert.ok(s.light < 0.1, "light " + s.light); }
    was = s;
  }
  assert.strictEqual(wrapped, 1);
  assert.ok(was.light > 0.95);
});

test("a presence follows the cursor, and leans in when it is held still nearby", () => {
  const def = { stages: { idle: () => ({}) }, channels: {}, look: () => ({}) };
  const mind = createMind(def, { random: () => 0.5 });
  mind.setPointer({ x: 1, y: 0.8 });
  const s = mind.settle(2.5);
  assert.ok(s.gaze.x > 0.3 && s.gaze.y > 0.2, JSON.stringify(s.gaze));
  assert.ok(s.near > 0.4, "near " + s.near);
});

test("only a built-in theme can be a presence", () => {
  const raw = { svgChannel: "object", presence: "vigil", presenceStages: { "a.svg": "walk" } };
  assert.strictEqual(normalizeRendering(raw, false).presence, undefined);
  assert.strictEqual(normalizeRendering(raw, true).presence, "vigil");
  assert.deepStrictEqual(normalizeRendering(raw, true).presenceStages, raw.presenceStages);
});

// A page just big enough for the runner, with a drawing that never comes to life by itself.
function fakePage(gl) {
  const node = (name) => ({
    name, attrs: {}, style: {}, children: [], parentNode: null,
    setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; },
    appendChild(c) { this.children.push(c); c.parentNode = this; }, remove() { this.parentNode = null; },
    addEventListener() {}, removeEventListener() {}, getContext: () => gl,
  });
  const still = node("image");
  return { still, doc: { documentElement: node("svg"), getElementById: (id) => (id === "still" ? still : null), createElementNS: (_, name) => node(name) } };
}

test("without WebGL 2 there is no live presence, and the picture stays", () => {
  const { doc, still } = fakePage(null);
  const made = presence.createPresence({ doc, def: load("vigil"), where: () => ({ x: 0, y: 0, scale: 1 }), requestFrame: () => 1, cancelFrame() {}, now: () => 0 });
  assert.strictEqual(made, null);
  assert.strictEqual(still.attrs.display, undefined);
});
