"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const atlas = require("../scripts/make-pet-atlas.cjs");

const ROOT = path.join(__dirname, "..");
const PETS_DIR = path.join(ROOT, "assets", "source", "pets");
const NYX_DIR = path.join(ROOT, "assets", "source", "nyx-pet");
const NOTICE = fs.readFileSync(path.join(ROOT, "NOTICE.md"), "utf8");

function bundledSlugs() {
  if (!fs.existsSync(PETS_DIR)) return [];
  return fs.readdirSync(PETS_DIR, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
}

function checkGeneratedTheme(packageDir, id) {
  const checked = atlas.validatePackage(packageDir);
  assert.strictEqual(checked.ok, true, `${id}: ${checked.errors.join("; ")}`);
  const themeJsonPath = path.join(ROOT, "themes", id, "theme.json");
  assert.ok(fs.existsSync(themeJsonPath), `themes/${id}/theme.json is missing; run make-pet-atlas.cjs theme`);
  const onDisk = JSON.parse(fs.readFileSync(themeJsonPath, "utf8"));
  assert.deepStrictEqual(onDisk, atlas.buildBundledThemeJson(checked.packageInfo), `themes/${id} is stale; regenerate it`);
  const sheet = path.join(ROOT, "themes", id, "assets", checked.packageInfo.spritesheetAssetName);
  assert.strictEqual(fs.statSync(sheet).size, checked.packageInfo.spritesheetSize, `themes/${id} sheet differs from the source`);
}

test("the starter set has four pets", () => {
  assert.strictEqual(bundledSlugs().length, 4);
});

test("(f) every bundled pet has a current built-in theme and a NOTICE entry", () => {
  for (const slug of bundledSlugs()) {
    checkGeneratedTheme(path.join(PETS_DIR, slug), slug);
    assert.ok(NOTICE.includes(`\`${slug}\``), `NOTICE.md lacks ${slug}`);
    assert.ok(NOTICE.includes(`https://petdex.dev/pets/${slug}`), `NOTICE.md lacks the Petdex URL of ${slug}`);
  }
});

test("(f) the Nyx pet ships as themes/nyx once its sheet exists", { skip: !fs.existsSync(path.join(NYX_DIR, "spritesheet.png")) }, () => {
  checkGeneratedTheme(NYX_DIR, "nyx");
});
