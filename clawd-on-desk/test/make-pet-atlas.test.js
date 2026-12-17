"use strict";

const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const atlas = require("../scripts/make-pet-atlas.cjs");
const adapter = require("../src/codex-pet-adapter");
const themeLoader = require("../src/theme-loader");

const FW = 192;
const FH = 208;
const SCRIPT = path.join(__dirname, "..", "scripts", "make-pet-atlas.cjs");
const tempDirs = [];

afterEach(() => {
  while (tempDirs.length) fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
});

function tmp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-pet-atlas-"));
  tempDirs.push(dir);
  return dir;
}

// A 40x40 opaque square whose position moves with the frame index.
function frame(index, colour = [139, 92, 246]) {
  const rgba = Buffer.alloc(FW * FH * 4);
  const x0 = 40 + index * 6;
  for (let y = 80; y < 120; y++) {
    for (let x = x0; x < x0 + 40; x++) {
      const i = (y * FW + x) * 4;
      rgba[i] = colour[0];
      rgba[i + 1] = colour[1];
      rgba[i + 2] = colour[2];
      rgba[i + 3] = 255;
    }
  }
  return rgba;
}

function allFrames() {
  const frames = new Map();
  for (const row of adapter.ATLAS_ROWS) frames.set(row.key, row.durations.map((_d, i) => frame(i)));
  return frames;
}

function writePackage(dir, sheet, id = "packed") {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "spritesheet.png"), sheet);
  fs.writeFileSync(path.join(dir, "pet.json"), JSON.stringify({ id, displayName: "Packed", description: "Test pet", spritesheetPath: "spritesheet.png" }));
  return dir;
}

describe("make-pet-atlas", () => {
  it("round-trips RGBA through the PNG encoder and decoder", () => {
    const rgba = Buffer.alloc(3 * 2 * 4);
    for (let i = 0; i < rgba.length; i++) rgba[i] = (i * 37) & 0xff;
    const png = atlas.encodePngRgba(3, 2, rgba);
    assert.deepStrictEqual(atlas.decodePngRgba(png), { width: 3, height: 2, rgba });
  });

  it("decodes every PNG filter type (the repo icon master)", () => {
    const decoded = atlas.decodePngRgba(fs.readFileSync(path.join(__dirname, "..", "assets", "source", "nyx-base.png")));
    assert.strictEqual(decoded.width, 1024);
    assert.strictEqual(decoded.rgba.length, 1024 * 1024 * 4);
  });

  it("(b) packs ATLAS_ROWS frames into a sheet the adapter accepts", () => {
    const packed = atlas.packAtlas(allFrames());
    assert.strictEqual(packed.width, 1536);
    assert.strictEqual(packed.height, 1872);
    const dir = writePackage(path.join(tmp(), "packed"), atlas.encodePngRgba(packed.width, packed.height, packed.rgba));
    const result = adapter.validateCodexPetPackage(dir);
    assert.strictEqual(result.ok, true, result.errors.join("; "));
    assert.deepStrictEqual(atlas.checkAnimates(packed.rgba, packed.width), []);
  });

  it("(c) a missing frame file fails the pack", () => {
    const dir = tmp();
    for (const row of adapter.ATLAS_ROWS) {
      row.durations.forEach((_d, i) => {
        if (row.key === "waving" && i === 3) return;
        fs.writeFileSync(path.join(dir, `${row.key}-${i}.png`), atlas.encodePngRgba(FW, FH, frame(i)));
      });
    }
    assert.throws(() => atlas.readFramesDir(dir), /waving needs 4 frames/);
    const frames = allFrames();
    frames.set("waving", frames.get("waving").slice(0, 3));
    assert.throws(() => atlas.packAtlas(frames), /waving needs 4 frames/);
    let out = "";
    try {
      execFileSync(process.execPath, [SCRIPT, "pack", "--frames", dir, "--out", path.join(dir, "out.png")], { encoding: "utf8" });
    } catch (err) {
      out = err.stdout;
      assert.strictEqual(err.status, 1);
    }
    assert.match(out, /waving needs 4 frames/);
  });

  it("(c) the pack CLI writes a sheet from a full frames folder", () => {
    const dir = tmp();
    for (const row of adapter.ATLAS_ROWS) {
      row.durations.forEach((_d, i) => fs.writeFileSync(path.join(dir, `${row.key}-${i}.png`), atlas.encodePngRgba(FW, FH, frame(i))));
    }
    const out = path.join(dir, "sheet", "spritesheet.png");
    execFileSync(process.execPath, [SCRIPT, "pack", "--frames", dir, "--out", out]);
    const decoded = atlas.decodePngRgba(fs.readFileSync(out));
    assert.strictEqual(decoded.height, 1872);
  });

  it("(d) checkAnimates reports empty frames and still rows", () => {
    const frames = allFrames();
    const jumping = frames.get("jumping");
    jumping[2] = Buffer.alloc(FW * FH * 4);
    for (let i = 0; i < 300; i++) jumping[2][i * 4 + 3] = 255; // under 1% of 39936 pixels
    frames.set("idle", frames.get("idle").map(() => frame(0)));
    const packed = atlas.packAtlas(frames);
    const problems = atlas.checkAnimates(packed.rgba, packed.width);
    assert.ok(problems.some((p) => /row jumping frame 2 is empty/.test(p)), problems.join("; "));
    assert.ok(problems.some((p) => /row idle does not animate/.test(p)), problems.join("; "));
  });

  it("validate exits 1 with one error per line, 0 when clean", () => {
    const frames = allFrames();
    frames.set("idle", frames.get("idle").map(() => frame(0)));
    const still = atlas.packAtlas(frames);
    const bad = writePackage(path.join(tmp(), "still"), atlas.encodePngRgba(still.width, still.height, still.rgba));
    let out = "";
    try {
      execFileSync(process.execPath, [SCRIPT, "validate", bad], { encoding: "utf8" });
    } catch (err) {
      assert.strictEqual(err.status, 1);
      out = err.stdout;
    }
    assert.deepStrictEqual(out.trim().split(/\r?\n/), ["row idle does not animate"]);
    const good = atlas.packAtlas(allFrames());
    const ok = writePackage(path.join(tmp(), "good"), atlas.encodePngRgba(good.width, good.height, good.rgba));
    assert.match(execFileSync(process.execPath, [SCRIPT, "validate", ok], { encoding: "utf8" }), /ok/);
  });

  it("(e) theme writes a portable built-in theme that loads", () => {
    const root = tmp();
    const packed = atlas.packAtlas(allFrames());
    const pkg = writePackage(path.join(root, "source", "packed"), atlas.encodePngRgba(packed.width, packed.height, packed.rgba), "packed-pet");
    const themesDir = path.join(root, "themes");
    execFileSync(process.execPath, [SCRIPT, "theme", pkg, "--id", "packed", "--out", themesDir]);
    const themeDir = path.join(themesDir, "packed");
    const raw = fs.readFileSync(path.join(themeDir, "theme.json"), "utf8");
    const json = JSON.parse(raw);
    assert.deepStrictEqual(json.source, { type: "codex-pet", id: "packed-pet", bundled: true });
    assert.ok(!raw.includes(root.replace(/\\/g, "\\\\")) && !raw.includes(root), "no absolute paths");
    assert.deepStrictEqual(json.moods, adapter.CODEX_PET_MOODS);
    const assets = fs.readdirSync(path.join(themeDir, "assets")).sort();
    assert.deepStrictEqual(assets, ["spritesheet.png", ...adapter.WRAPPER_SPECS.map((s) => s.filename)].sort());

    fs.mkdirSync(path.join(root, "src"), { recursive: true });
    fs.mkdirSync(path.join(root, "assets", "svg"), { recursive: true });
    themeLoader.init(path.join(root, "src"), path.join(root, "userData"));
    const theme = themeLoader.loadTheme("packed", { strict: true });
    assert.strictEqual(theme._builtin, true);
    assert.strictEqual(theme.moods.success, "codex-pet-jumping-loop.svg");
  });
});
