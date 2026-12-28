"use strict";

const test = require("node:test");
const assert = require("node:assert");
const { setAnimationOverride, setSoundOverride } = require("../src/settings-actions-theme-overrides");
const { normalizeThemeOverrides } = require("../src/prefs");
const { applyUserOverridesPatch } = require("../src/theme-variants");
const { isMovementOverrideSlot } = require("../src/theme-schema");

const deps = (themeOverrides) => ({ snapshot: { theme: "other", themeOverrides } });

test("movement slots name a move and its field, or a look direction", () => {
  for (const slot of ["walk.fileLeft", "run.fileRight", "jump.file", "perch.file", "look.upLeft"]) assert.ok(isMovementOverrideSlot(slot), slot);
  for (const slot of ["walk", "walk.duration", "look.file", "fly.file", "jump.file.x", null]) assert.ok(!isMovementOverrideSlot(slot), String(slot));
});

test("a movement override swaps one file and survives a later sound override", () => {
  const r = setAnimationOverride({ themeId: "byte-bunny", slotType: "movement", movementSlot: "walk.fileLeft", file: "codex-pet-waving-loop.svg" }, deps({}));
  assert.strictEqual(r.status, "ok");
  const overrides = r.commit.themeOverrides;
  assert.deepStrictEqual(overrides["byte-bunny"].movement, { "walk.fileLeft": { file: "codex-pet-waving-loop.svg" } });
  const s = setSoundOverride({ themeId: "byte-bunny", soundName: "complete", file: "ding.mp3" }, deps(overrides));
  assert.deepStrictEqual(s.commit.themeOverrides["byte-bunny"].movement, { "walk.fileLeft": { file: "codex-pet-waving-loop.svg" } });
  const back = setAnimationOverride({ themeId: "byte-bunny", slotType: "movement", movementSlot: "walk.fileLeft", file: null }, deps(overrides));
  assert.strictEqual(back.commit.themeOverrides["byte-bunny"], undefined);
});

test("a movement override refuses bad slots and timing knobs", () => {
  assert.strictEqual(setAnimationOverride({ themeId: "t", slotType: "movement", movementSlot: "walk", file: "a.svg" }, deps({})).status, "error");
  assert.strictEqual(setAnimationOverride({ themeId: "t", slotType: "movement", movementSlot: "jump.file", durationMs: 900 }, deps({})).status, "error");
});

test("prefs keep movement overrides and do not read them as a legacy state", () => {
  const clean = normalizeThemeOverrides({ t: { movement: { "jump.file": { file: "a.svg", junk: 1 }, "bogus.file": { file: "b.svg" } } } }, {});
  assert.deepStrictEqual(clean, { t: { movement: { "jump.file": { file: "a.svg" } } } });
});

test("applying overrides patches a movement file, creating the entry for a theme without one", () => {
  const codex = applyUserOverridesPatch({ states: {}, movement: { walk: { file: "w.svg", fileLeft: "l.svg", fileRight: "r.svg" } } },
    { movement: { "walk.fileLeft": { file: "x.svg" }, "look.up": { file: "u.svg" } } });
  assert.deepStrictEqual(codex.movement.walk, { file: "w.svg", fileLeft: "x.svg", fileRight: "r.svg" });
  assert.deepStrictEqual(codex.movement.look, { up: "u.svg" });
  const calico = applyUserOverridesPatch({ states: {} }, { movement: { "jump.file": { file: "j.apng" } } });
  assert.deepStrictEqual(calico.movement, { jump: { file: "j.apng" } });
});

// --- The "Free roam walk" card ---

const themeLoader = require("../src/theme-loader");
const { resolveMotionFile, roamChoice } = require("../src/nyx-pet-motion");
themeLoader.init(require("node:path").join(__dirname, "..", "src"));
const load = (id, overrides) => themeLoader.loadTheme(id, { overrides });
const going = (theme, kind, dx, more) => resolveMotionFile(theme, kind, { dx, ...more });

for (const id of ["cloudling", "calico", "hamster", "cybercat", "byte-bunny", "codex-frog", "prompt-penguin", "red-panda", "pip", "vigil"]) {
  test(id + ": the art chosen for the free roam walk is what the pet walks and runs with, both ways", () => {
    const plain = load(id);
    const pick = plain.states.thinking[0];
    const theme = load(id, { states: { roam: { file: pick } } });
    for (const kind of ["walk", "run"]) for (const dx of [-9, 9]) {
      assert.notStrictEqual(going(plain, kind, dx), pick, "the test needs a file the pet does not walk with");
      assert.strictEqual(going(theme, kind, dx), pick, kind + " " + dx);
    }
    assert.strictEqual(roamChoice(plain, 9), null, "nothing chosen, nothing changed");
  });
}

test("choosing one of a left and right pair keeps the pet facing the way it goes", () => {
  const theme = load("red-panda", { states: { roam: { file: "codex-pet-running-left-loop.svg" } } });
  assert.strictEqual(going(theme, "walk", -9), "codex-pet-running-left-loop.svg");
  assert.strictEqual(going(theme, "walk", 9), "codex-pet-running-right-loop.svg");
});

test("a Movement card the owner changed wins over the free roam walk, for its own move only", () => {
  const theme = load("red-panda", { states: { roam: { file: "codex-pet-review-loop.svg" } }, movement: { "walk.fileLeft": { file: "codex-pet-waving-loop.svg" } } });
  assert.strictEqual(going(theme, "walk", -9), "codex-pet-waving-loop.svg");
  assert.strictEqual(going(theme, "run", -9), "codex-pet-review-loop.svg");
});

test("chosen art that reports an agent gives way to the pet's own walk while one works", () => {
  const theme = load("red-panda", { states: { roam: { file: "codex-pet-jumping-loop.svg" } } });
  assert.strictEqual(going(theme, "walk", -9), "codex-pet-jumping-loop.svg");
  assert.strictEqual(going(theme, "walk", -9, { working: true }), "codex-pet-running-left-loop.svg");
});
