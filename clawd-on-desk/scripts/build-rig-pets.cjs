"use strict";

// Writes the files of the jointed pets: one file per pose for Pip (src/nyx-pet-rig.js), and for every character in
// src/nyx-pet-skins.js its poses and its theme.json, which is Pip's with that character's name, files and size. Run it
// after changing a drawing or a pose: node scripts/build-rig-pets.cjs

const fs = require("node:fs");
const path = require("node:path");
const { poseSvg, POSE_NAMES } = require("../src/nyx-pet-rig");
const skins = require("../src/nyx-pet-skins");

const THEMES = path.join(__dirname, "..", "themes");

function writePoses(id, skin) {
  const dir = path.join(THEMES, id, "assets");
  fs.mkdirSync(dir, { recursive: true });
  for (const pose of POSE_NAMES) fs.writeFileSync(path.join(dir, `${id}-${pose}.svg`), poseSvg(pose, skin));
}

function themeFor(id, skin) {
  const theme = JSON.parse(fs.readFileSync(path.join(THEMES, "pip", "theme.json"), "utf8").replace(/\bpip-(?=[\w-]+\.svg)/g, id + "-"));
  const [x, y, width, height] = skin.box;
  Object.assign(theme, { name: skin.name, description: skin.description });
  theme.layout.contentBox = { x, y, width, height };
  theme.rendering.rigSkin = id;
  theme.hitBoxes = {
    default: { x, y, w: width, h: height },
    sleeping: { x, y: y + 20, w: width, h: height - 20 },
    wide: { x: x - 10, y, w: width + 20, h: height },
  };
  return JSON.stringify(theme, null, 2) + "\n";
}

if (require.main === module) {
  writePoses("pip");
  for (const [id, skin] of Object.entries(skins)) {
    writePoses(id, skin);
    fs.writeFileSync(path.join(THEMES, id, "theme.json"), themeFor(id, skin));
  }
  console.log(`${POSE_NAMES.length} poses each written for pip, ${Object.keys(skins).join(", ")}`);
}

module.exports = { themeFor };
