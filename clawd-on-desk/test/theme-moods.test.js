"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const schema = require("../src/theme-schema");
const adapter = require("../src/codex-pet-adapter");
const themeLoader = require("../src/theme-loader");
const createThemeContext = require("../src/theme-context");

function baseTheme(overrides = {}) {
  return {
    schemaVersion: 1,
    name: "Moods",
    version: "1.0.0",
    viewBox: { x: 0, y: 0, width: 100, height: 100 },
    states: {
      idle: ["idle.svg"],
      thinking: ["thinking.svg"],
      working: ["working.svg"],
      sleeping: ["sleeping.svg"],
    },
    sleepSequence: { mode: "direct" },
    ...overrides,
  };
}

test("(a) validateTheme rejects unknown mood keys and non-file values", () => {
  const errors = schema.validateTheme(baseTheme({ moods: { dancing: "d.svg", success: 3 } }));
  assert.ok(errors.some((e) => /moods\.dancing/.test(e)), errors.join("; "));
  assert.ok(errors.some((e) => /moods\.success must be a file name/.test(e)), errors.join("; "));
  assert.ok(errors.some((e) => /moods must be an object/.test(e)) === false);
  const objErrors = schema.validateTheme(baseTheme({ moods: ["x"] }));
  assert.ok(objErrors.some((e) => /moods must be an object/.test(e)), objErrors.join("; "));
  assert.deepStrictEqual(schema.validateTheme(baseTheme({ moods: { success: "yay.svg" } })), []);
});

test("(b) mergeDefaults basenames mood files", () => {
  const theme = schema.mergeDefaults(baseTheme({ moods: { success: "../../evil/a.svg" } }), "moods", false);
  assert.strictEqual(theme.moods.success, "a.svg");
  assert.deepStrictEqual(schema.normalizeMoodBindings({ success: "../x/b.svg", dancing: "c.svg", error: 4 }), { success: "b.svg" });
  assert.deepStrictEqual(schema.normalizeMoodBindings(null), {});
  assert.deepStrictEqual(schema.mergeDefaults(baseTheme(), "moods", false).moods, {});
});

test("(c) collectRequiredAssetFiles includes mood-only files", () => {
  const theme = schema.mergeDefaults(baseTheme({ moods: { reading: "mood-only.svg" } }), "moods", false);
  assert.ok(schema.collectRequiredAssetFiles(theme).includes("mood-only.svg"));
});

test("(d) an external theme's mood file is sanitized in the cache", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-theme-moods-"));
  try {
    const appDir = path.join(tmp, "src");
    fs.mkdirSync(appDir, { recursive: true });
    fs.mkdirSync(path.join(tmp, "themes"), { recursive: true });
    fs.mkdirSync(path.join(tmp, "assets", "svg"), { recursive: true });
    const userData = path.join(tmp, "userData");
    const themeDir = path.join(userData, "themes", "moody");
    fs.mkdirSync(path.join(themeDir, "assets"), { recursive: true });
    fs.writeFileSync(path.join(themeDir, "theme.json"), JSON.stringify(baseTheme({ moods: { reading: "read.svg" } })));
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>';
    for (const f of ["idle.svg", "thinking.svg", "working.svg", "sleeping.svg"]) {
      fs.writeFileSync(path.join(themeDir, "assets", f), svg);
    }
    fs.writeFileSync(
      path.join(themeDir, "assets", "read.svg"),
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect width="1" height="1"/></svg>'
    );
    themeLoader.init(appDir, userData);
    const theme = themeLoader.loadTheme("moody", { strict: true });
    assert.strictEqual(theme.moods.reading, "read.svg");
    const cached = fs.readFileSync(path.join(theme._assetsDir, "read.svg"), "utf8");
    assert.ok(!/<script/i.test(cached), cached);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("(e) Codex pets get the default atlas mood mapping", () => {
  assert.strictEqual(adapter.ADAPTER_VERSION, 7);
  const info = {
    id: "pet", displayName: "Pet", description: "", packageDir: "/x/pet",
    spritesheetPath: "spritesheet.webp", manifest: {},
  };
  const json = adapter.buildThemeJson(info, "codex-pet-pet");
  assert.deepStrictEqual(json.moods, {
    idle: "codex-pet-idle-loop.svg",
    reminder: "codex-pet-waving-loop.svg",
    success: "codex-pet-jumping-loop.svg",
    error: "codex-pet-failed-loop.svg",
    confused: "codex-pet-failed-loop.svg",
    listening: "codex-pet-waiting-loop.svg",
    thinking: "codex-pet-review-loop.svg",
    reading: "codex-pet-review-loop.svg",
    sleeping: "codex-pet-idle-loop.svg",
    remembering: "codex-pet-idle-loop.svg",
    speaking: "codex-pet-idle-loop.svg",
  });
  assert.deepStrictEqual(json.states.thinking, ["codex-pet-review-loop.svg"]);
  assert.deepStrictEqual(json.states.roam, ["codex-pet-running-right-loop.svg"]);
  assert.deepStrictEqual(schema.validateTheme(json), []);
});

test("(f) cybercat resolves every mood through the state fallback", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-theme-moods-cy-"));
  try {
    themeLoader.init(path.join(__dirname, "..", "src"), tmp);
    const theme = themeLoader.loadTheme("cybercat", { strict: true });
    const moods = themeLoader.createThemeContext(theme).getRendererConfig().moods;
    assert.strictEqual(moods.success, "cybercat-happy.gif");
    assert.strictEqual(moods.listening, "cybercat-idle.gif");
    assert.strictEqual(moods.reading, "cybercat-thinking.gif");
    assert.strictEqual(moods.reminder, "cybercat-notification.gif");
    assert.strictEqual(Object.keys(moods).length, 11);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("renderer config tolerates a theme object without moods", () => {
  const ctx = createThemeContext({
    _id: "t", _builtin: false, _themeDir: "", viewBox: { x: 0, y: 0, width: 1, height: 1 },
    eyeTracking: { enabled: false, states: [] }, miniMode: null, reactions: {},
    states: { idle: ["idle.svg"] },
  }, {});
  const moods = ctx.getRendererConfig().moods;
  assert.strictEqual(moods.success, "idle.svg");
});
