"use strict";

// Pins the pref keys and validators that plan A2's modules rely on. They live
// in src/prefs.js and src/settings-actions.js (integrator-owned).

const test = require("node:test");
const assert = require("node:assert/strict");
const prefs = require("../src/prefs");
const { updateRegistry } = require("../src/settings-actions");
const { PROFILE_IDS } = require("../src/nyx-profile");
const { PERSONALITY_IDS, CUSTOM_MAX } = require("../src/nyx-personality");

const ctx = { snapshot: prefs.getDefaults() };

test("the A2 defaults", () => {
  const d = prefs.getDefaults();
  assert.strictEqual(d.nyxProfile, "balanced");
  assert.strictEqual(d.nyxPersonality, "companion");
  assert.strictEqual(d.nyxPersonalityCustom, "");
  assert.strictEqual(d.nyxTheme, "system");
  assert.strictEqual(d.nyxHighContrast, false);
  assert.strictEqual(d.nyxReducedMotion, false);
  assert.strictEqual(d.autoUpdateCheck, false);
});

test("the A2 modules share prefs.js's id lists", () => {
  assert.strictEqual(PROFILE_IDS, prefs.NYX_PROFILE_IDS);
  assert.strictEqual(PERSONALITY_IDS, prefs.NYX_PERSONALITY_IDS);
  assert.strictEqual(CUSTOM_MAX, prefs.NYX_PERSONALITY_CUSTOM_MAX);
});

test("prefs.validate falls back to the default for a bad profile or personality", () => {
  assert.strictEqual(prefs.validate({ nyxProfile: "x" }).nyxProfile, "balanced");
  assert.strictEqual(prefs.validate({ nyxPersonality: "x" }).nyxPersonality, "companion");
  assert.strictEqual(prefs.validate({ nyxPersonalityCustom: "x".repeat(601) }).nyxPersonalityCustom, "");
});

test("updateRegistry accepts every profile and personality and rejects the rest", () => {
  for (const id of PROFILE_IDS) assert.strictEqual(updateRegistry.nyxProfile(id, ctx).status, "ok", id);
  for (const id of PERSONALITY_IDS) assert.strictEqual(updateRegistry.nyxPersonality(id, ctx).status, "ok", id);
  assert.strictEqual(updateRegistry.nyxProfile("turbo", ctx).status, "error");
  assert.strictEqual(updateRegistry.nyxPersonality("pirate", ctx).status, "error");
  assert.strictEqual(updateRegistry.nyxPersonalityCustom("x".repeat(600), ctx).status, "ok");
  assert.strictEqual(updateRegistry.nyxPersonalityCustom("x".repeat(601), ctx).status, "error");
  assert.strictEqual(updateRegistry.nyxPersonalityCustom(5, ctx).status, "error");
});

test("the keys Settings writes are all registered", () => {
  for (const key of ["nyxProfile", "nyxPersonality", "nyxPersonalityCustom", "nyxTheme", "nyxHighContrast", "nyxReducedMotion", "nyxLowResource", "autoUpdateCheck"]) {
    assert.strictEqual(typeof updateRegistry[key] === "function" || typeof updateRegistry[key] === "object", true, key);
  }
});
