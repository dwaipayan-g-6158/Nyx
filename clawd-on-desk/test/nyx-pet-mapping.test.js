"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const adapter = require("../src/codex-pet-adapter");
const schema = require("../src/theme-schema");
const { buildThemeMetadata } = require("../src/theme-metadata");

const INFO = { id: "pet", displayName: "Pet", description: "", packageDir: "/x/pet", spritesheetPath: "spritesheet.webp", manifest: {} };

function filesOf(json) {
  return new Set(schema.collectRequiredAssetFiles(schema.mergeDefaults(json, "codex-pet-pet", false)));
}

test("every petdex animation row is played by some Nyx animation", () => {
  const json = adapter.buildThemeJson({ ...INFO, image: { height: adapter.ATLAS.height } }, "codex-pet-pet");
  const used = filesOf(json);
  for (const spec of adapter.WRAPPER_SPECS) {
    assert.ok(used.has(spec.filename), `${spec.filename} (${spec.rowKey}) is not mapped`);
  }
  for (const row of adapter.ATLAS_ROWS) {
    assert.ok(adapter.WRAPPER_SPECS.some((s) => s.rowKey === row.key && used.has(s.filename)), `row ${row.key} unused`);
  }
  assert.deepStrictEqual(Object.keys(json.movement), ["walk", "run", "jump", "fall", "wave", "perch"]);
  assert.deepStrictEqual(schema.validateTheme(json), []);
});

test("a v2 atlas maps its look rows to the eight look directions", () => {
  const json = adapter.buildThemeJson({ ...INFO, image: { height: 2288 } }, "codex-pet-pet");
  assert.deepStrictEqual(Object.keys(json.movement.look), schema.LOOK_DIRECTIONS);
  const used = filesOf(json);
  for (const spec of adapter.wrapperSpecsFor(2288)) assert.ok(used.has(spec.filename), spec.filename);
  assert.strictEqual(adapter.wrapperSpecsFor(1872).length, adapter.WRAPPER_SPECS.length);
  const svg = adapter.generateSpecSvg(adapter.LOOK_SPECS[2], "sheet.webp", 2288);
  assert.match(svg, /x="-768" y="-1872"/); // row 9, column 4: facing right
});

test("normalizeMovementBindings keeps known slots and basenames files", () => {
  const out = schema.normalizeMovementBindings({
    walk: { fileLeft: "../evil/l.svg", fileRight: "r.svg" },
    jump: { file: "j.svg", duration: 500 },
    look: { right: "lr.svg", sideways: "x.svg" },
    dance: { file: "d.svg" },
    wave: "w.svg",
  });
  assert.deepStrictEqual(out, {
    walk: { fileLeft: "l.svg", fileRight: "r.svg" },
    jump: { file: "j.svg", duration: 500 },
    look: { right: "lr.svg" },
  });
});

test("a Codex pet theme's metadata carries its atlas for the Theme tab preview", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-meta-"));
  try {
    fs.mkdirSync(path.join(dir, "assets"));
    fs.writeFileSync(path.join(dir, "assets", "spritesheet.webp"), "x");
    const codex = buildThemeMetadata("bunny", { name: "Bunny", source: { type: "codex-pet", bundled: true }, states: { idle: ["a.svg"] } }, true, dir);
    assert.match(codex.codexPetAtlasUrl, /^file:.*spritesheet\.webp$/);
    const plain = buildThemeMetadata("cat", { name: "Cat", states: { idle: ["a.svg"] } }, true, dir);
    assert.strictEqual(plain.codexPetAtlasUrl, null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the bundled Codex pets in themes/ carry movement art", () => {
  for (const id of ["byte-bunny", "codex-frog", "prompt-penguin", "red-panda"]) {
    const json = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "themes", id, "theme.json"), "utf8"));
    assert.ok(json.movement && json.movement.walk && json.movement.jump, id);
    assert.deepStrictEqual(json.states.roam, ["codex-pet-running-right-loop.svg"], id);
  }
});

test("agent states, idle flourishes and the annoyed reaction get their own petdex rows", () => {
  const json = adapter.buildThemeJson({ ...INFO, image: { height: adapter.ATLAS.height } }, "codex-pet-pet");
  const working = json.states.working[0];
  assert.notStrictEqual(json.states.sweeping[0], working);
  // the rows that run left and right are for a pet that travels, and these are shown standing still
  for (const state of ["sweeping", "carrying"]) assert.doesNotMatch(json.states[state][0], /running-(left|right)/);
  assert.notStrictEqual(json.states.sweeping[0], json.states.carrying[0]);
  assert.strictEqual(json.reactions.annoyed.file, "codex-pet-failed-loop.svg");
  const flourishes = json.idleAnimations.map((entry) => entry.file);
  assert.strictEqual(new Set(flourishes).size, flourishes.length);
  assert.ok(!flourishes.includes(json.states.idle[0]));
  for (const entry of json.idleAnimations) assert.ok(entry.duration > 0);
});

test("mini mode peeks with petdex rows and passes the schema's eight-state check", () => {
  const json = adapter.buildThemeJson({ ...INFO, image: { height: adapter.ATLAS.height } }, "codex-pet-pet");
  assert.strictEqual(json.miniMode.supported, true);
  for (const state of ["mini-idle", "mini-enter", "mini-enter-sleep", "mini-crabwalk", "mini-peek", "mini-alert", "mini-happy", "mini-sleep"]) {
    assert.ok(adapter.WRAPPER_SPECS.some((s) => s.filename === json.miniMode.states[state][0]), state);
  }
  assert.deepStrictEqual(schema.validateTheme(json), []);
});
