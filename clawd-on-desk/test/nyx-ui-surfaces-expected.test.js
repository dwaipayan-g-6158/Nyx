"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { SURFACES } = require("../src/nyx-ui-surfaces");

const expected = JSON.parse(fs.readFileSync(path.join(__dirname, "nyx-ui-surfaces.expected.json"), "utf8"));
const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "visual-baselines", "manifest.json"), "utf8"));

test("the expected list is a non-empty array of surface ids", () => {
  assert.ok(Array.isArray(expected.required) && expected.required.length > 0);
  assert.equal(new Set(expected.required).size, expected.required.length, "an id is listed twice");
});

test("every required surface is a plain id, a nyx-ui window of the host, and has a visual baseline entry", () => {
  for (const id of expected.required) {
    assert.match(id, /^[a-z][a-z0-9-]*$/, id);
    assert.ok(Object.hasOwn(SURFACES, id), id + " is not in src/nyx-ui-surfaces.js");
    assert.ok(!SURFACES[id].external, id + " is external and has no nyx-ui page");
    assert.ok(Object.hasOwn(manifest.surfaces, "surface-" + id), "surface-" + id + " is not in test/visual-baselines/manifest.json");
  }
});
