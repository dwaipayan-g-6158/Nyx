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
