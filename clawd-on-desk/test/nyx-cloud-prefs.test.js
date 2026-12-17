"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const prefs = require("../src/prefs");

const V = prefs.CURRENT_VERSION;

test("the Claude preferences default to off and Sonnet", () => {
  const d = prefs.getDefaults();
  assert.strictEqual(d.nyxCloudEnabled, false);
  assert.strictEqual(d.nyxCloudModel, "claude-sonnet-5-5");
  assert.ok(prefs.SCHEMA_KEYS.includes("nyxCloudEnabled"));
  assert.ok(prefs.SCHEMA_KEYS.includes("nyxCloudModel"));
});

test("a profile that predates the keys gets the defaults", () => {
  const out = prefs.validate({ version: V });
  assert.strictEqual(out.nyxCloudEnabled, false);
  assert.strictEqual(out.nyxCloudModel, "claude-sonnet-5-5");
});

test("valid values are kept", () => {
  for (const model of ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5", "claude-fable-5-2", "claude-x", "claude-" + "a".repeat(60)]) {
    const out = prefs.validate({ version: V, nyxCloudEnabled: true, nyxCloudModel: model });
    assert.strictEqual(out.nyxCloudEnabled, true);
    assert.strictEqual(out.nyxCloudModel, model);
  }
});

test("an invalid model falls back to the default", () => {
  const bad = ["", "claude-", "claude", "gpt-4o", "Claude-Sonnet-5-5", "claude-sonnet 5", "claude-sonnet_5", "claude-\u00e9", "claude-" + "a".repeat(61), "claude-sonnet-5-5\n", " claude-sonnet-5-5", 5, null, {}];
  for (const model of bad) {
    assert.strictEqual(prefs.validate({ version: V, nyxCloudModel: model }).nyxCloudModel, "claude-sonnet-5-5", JSON.stringify(model));
  }
});

test("a non-boolean enabled flag falls back to off", () => {
  for (const value of ["true", 1, null, "yes"]) {
    assert.strictEqual(prefs.validate({ version: V, nyxCloudEnabled: value }).nyxCloudEnabled, false, JSON.stringify(value));
  }
});
