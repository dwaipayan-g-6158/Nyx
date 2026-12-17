"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const frames = require("../scripts/make-nyx-pet-frames.cjs");
const atlas = require("../scripts/make-pet-atlas.cjs");
const { ATLAS_ROWS } = require("../src/codex-pet-adapter");

test("the procedural Nyx frames have every row's frame count", () => {
  const poses = frames.poses();
  for (const row of ATLAS_ROWS) assert.strictEqual(poses[row.key].length, row.durations.length, row.key);
});

test("the procedural Nyx frames pack into an atlas where every row animates", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-frames-"));
  try {
    const log = console.log;
    console.log = () => {};
    try {
      assert.strictEqual(frames.main(["--out", dir]), 0);
    } finally {
      console.log = log;
    }
    const packed = atlas.packAtlas(atlas.readFramesDir(dir));
    assert.deepStrictEqual(atlas.checkAnimates(packed.rgba, packed.width), []);
    // The white background is keyed out: cell corners stay transparent.
    const idle = atlas.decodePngRgba(fs.readFileSync(path.join(dir, "idle-0.png")));
    assert.strictEqual(idle.rgba[3], 0);
    assert.strictEqual(idle.rgba[idle.rgba.length - 1], 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
