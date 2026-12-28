"use strict";

// Writes themes/pip/assets: one file per pose of the jointed pet in src/nyx-pet-rig.js. Run it after changing that
// drawing or a pose: node scripts/build-pip.cjs

const fs = require("node:fs");
const path = require("node:path");
const { poseSvg, POSE_NAMES } = require("../src/nyx-pet-rig");

const dir = path.join(__dirname, "..", "themes", "pip", "assets");
fs.mkdirSync(dir, { recursive: true });
for (const pose of POSE_NAMES) fs.writeFileSync(path.join(dir, `pip-${pose}.svg`), poseSvg(pose));
console.log(`${POSE_NAMES.length} poses written to ${dir}`);
