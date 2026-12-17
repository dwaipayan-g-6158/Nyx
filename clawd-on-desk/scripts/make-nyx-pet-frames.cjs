#!/usr/bin/env node
"use strict";

// Procedural first pass at the Nyx pet frames (plan B Task 11), drawn from
// assets/source/nyx-base.png with squash, stretch, tilt and bob per row.
// It is a stand-in until hand-drawn frames per ART-BRIEF.md exist.
//
//   node scripts/make-nyx-pet-frames.cjs --out <framesDir>
//   node scripts/make-pet-atlas.cjs pack --frames <framesDir> --out assets/source/nyx-pet/spritesheet.png

const fs = require("fs");
const path = require("path");

const { decodePngRgba, encodePngRgba } = require("./make-pet-atlas.cjs");
const { ATLAS_ROWS } = require("../src/codex-pet-adapter");

const FW = 192;
const FH = 208;
const BASELINE = 200; // feet line inside the 208 px cell
const SPRITE_W = 150; // on-screen width of the body at rest
const SS = 3; // supersamples per axis
const CYAN = [0x22, 0xd3, 0xee];
const VIOLET = [0x8b, 0x5c, 0xf6];

// ---- source: key out the white background, crop the creature ----

function keyedSprite(png) {
  const { width, height, rgba } = png;
  const bg = new Uint8Array(width * height);
  const isWhite = (i) => rgba[i * 4] >= 240 && rgba[i * 4 + 1] >= 240 && rgba[i * 4 + 2] >= 240;
  const stack = [];
  for (let x = 0; x < width; x++) { stack.push(x, (height - 1) * width + x); }
  for (let y = 0; y < height; y++) { stack.push(y * width, y * width + width - 1); }
  while (stack.length) {
    const i = stack.pop();
    if (bg[i] || !isWhite(i)) continue;
    bg[i] = 1;
    const x = i % width;
    const y = (i - x) / width;
    if (x > 0) stack.push(i - 1);
    if (x < width - 1) stack.push(i + 1);
    if (y > 0) stack.push(i - width);
    if (y < height - 1) stack.push(i + width);
  }
  // The "Desk Pet" label sits above y=330; the creature starts below it.
  const top = 330;
  let minX = width; let maxX = 0; let minY = height; let maxY = 0;
  for (let y = top; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (bg[y * width + x]) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const out = new Float32Array(w * h * 4); // premultiplied, 0..1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const si = (y + minY) * width + (x + minX);
      if (bg[si]) continue;
      let nearBg = false;
      for (let dy = -2; dy <= 2 && !nearBg; dy++) {
        for (let dx = -2; dx <= 2 && !nearBg; dx++) {
          const nx = x + minX + dx;
          const ny = y + minY + dy;
          if (nx >= 0 && ny >= 0 && nx < width && ny < height && bg[ny * width + nx]) nearBg = true;
        }
      }
      const r = rgba[si * 4] / 255;
      const g = rgba[si * 4 + 1] / 255;
      const b = rgba[si * 4 + 2] / 255;
      let a = 1;
      if (nearBg) a = Math.max(0, Math.min(1, (1 - Math.min(r, g)) / 0.55));
      // un-blend from white, then premultiply
      const un = (c) => (a > 0 ? Math.max(0, Math.min(1, (c - (1 - a)) / a)) : 0);
      const o = (y * w + x) * 4;
      out[o] = un(r) * a;
      out[o + 1] = un(g) * a;
      out[o + 2] = un(b) * a;
      out[o + 3] = a;
    }
  }
  return { w, h, px: out };
}

function sample(sprite, x, y) {
  const { w, h, px } = sprite;
  if (x < 0 || y < 0 || x > w - 1 || y > h - 1) return null;
  const x0 = Math.floor(x); const y0 = Math.floor(y);
  const x1 = Math.min(w - 1, x0 + 1); const y1 = Math.min(h - 1, y0 + 1);
  const fx = x - x0; const fy = y - y0;
  const res = [0, 0, 0, 0];
  for (let c = 0; c < 4; c++) {
    const a = px[(y0 * w + x0) * 4 + c] * (1 - fx) + px[(y0 * w + x1) * 4 + c] * fx;
    const b = px[(y1 * w + x0) * 4 + c] * (1 - fx) + px[(y1 * w + x1) * 4 + c] * fx;
    res[c] = a * (1 - fy) + b * fy;
  }
  return res;
}

// ---- frame rendering ----

// pose: { sx, sy, rot (deg), dx, dy, flip, dim, dots, sparkle }
function renderFrame(sprite, pose) {
  const scale = SPRITE_W / sprite.w;
  const sx = scale * (pose.sx || 1);
  const sy = scale * (pose.sy || 1);
  const rot = ((pose.rot || 0) * Math.PI) / 180;
  const cos = Math.cos(rot); const sin = Math.sin(rot);
  const pivotX = FW / 2 + (pose.dx || 0);
  const pivotY = BASELINE + (pose.dy || 0);
  const acc = new Float32Array(FW * FH * 4);
  for (let y = 0; y < FH; y++) {
    for (let x = 0; x < FW; x++) {
      let r = 0; let g = 0; let b = 0; let a = 0;
      for (let j = 0; j < SS; j++) {
        for (let i = 0; i < SS; i++) {
          // cell point relative to the pivot (bottom centre of the body)
          let px = x + (i + 0.5) / SS - pivotX;
          const py = y + (j + 0.5) / SS - pivotY;
          // inverse rotate
          let ux = cos * px + sin * py;
          const uy = -sin * px + cos * py;
          if (pose.flip) ux = -ux;
          px = ux / sx + sprite.w / 2;
          const qy = uy / sy + sprite.h;
          const s = sample(sprite, px, qy);
          if (!s) continue;
          r += s[0]; g += s[1]; b += s[2]; a += s[3];
        }
      }
      const n = SS * SS;
      const o = (y * FW + x) * 4;
      acc[o] = r / n; acc[o + 1] = g / n; acc[o + 2] = b / n; acc[o + 3] = a / n;
    }
  }
  if (pose.dim) {
    for (let i = 0; i < acc.length; i += 4) {
      const lum = 0.3 * acc[i] + 0.59 * acc[i + 1] + 0.11 * acc[i + 2];
      for (let c = 0; c < 3; c++) acc[i + c] = (acc[i + c] * (1 - pose.dim) + lum * pose.dim) * (1 - pose.dim * 0.25);
    }
  }
  for (const dot of pose.dots || []) disc(acc, dot.x, dot.y, dot.r, dot.colour, dot.alpha == null ? 1 : dot.alpha);
  return toBytes(acc);
}

function disc(acc, cx, cy, radius, colour, alpha) {
  for (let y = Math.floor(cy - radius - 1); y <= Math.ceil(cy + radius + 1); y++) {
    for (let x = Math.floor(cx - radius - 1); x <= Math.ceil(cx + radius + 1); x++) {
      if (x < 0 || y < 0 || x >= FW || y >= FH) continue;
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const cover = Math.max(0, Math.min(1, radius + 0.5 - d)) * alpha;
      if (cover <= 0) continue;
      const o = (y * FW + x) * 4;
      for (let c = 0; c < 3; c++) acc[o + c] = (colour[c] / 255) * cover + acc[o + c] * (1 - cover);
      acc[o + 3] = cover + acc[o + 3] * (1 - cover);
    }
  }
}

function toBytes(acc) {
  const out = Buffer.alloc(FW * FH * 4);
  for (let i = 0; i < FW * FH; i++) {
    const a = acc[i * 4 + 3];
    if (a <= 0.002) continue;
    for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round(Math.min(1, acc[i * 4 + c] / a) * 255);
    out[i * 4 + 3] = Math.round(Math.min(1, a) * 255);
  }
  return out;
}

// ---- poses per atlas row ----

function poses() {
  const wave = (n, i, amp) => amp * Math.sin((i / n) * Math.PI * 2);
  const think = (i) => [0, 1, 2].filter((k) => k < (i % 4)).map((k) => ({ x: 128 + k * 14, y: 46, r: 4, colour: CYAN }));
  return {
    idle: [0, 1, 2, 3, 4, 5].map((i) => {
      const t = (1 - Math.cos((i / 6) * Math.PI * 2)) / 2;
      return { sy: 1 + 0.035 * t, sx: 1 - 0.015 * t };
    }),
    "running-right": [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({
      rot: 7, dy: -Math.abs(wave(8, i, 9)), sy: i % 4 === 0 ? 0.95 : 1.02, sx: i % 4 === 0 ? 1.04 : 0.99, dx: wave(8, i, 3),
    })),
    "running-left": [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({
      flip: true, rot: -7, dy: -Math.abs(wave(8, i, 9)), sy: i % 4 === 0 ? 0.95 : 1.02, sx: i % 4 === 0 ? 1.04 : 0.99, dx: -wave(8, i, 3),
    })),
    waving: [-8, 0, 8, 0].map((rot, i) => ({ rot, dy: i % 2 ? -4 : 0, dots: i === 2 ? [{ x: 40, y: 40, r: 4, colour: VIOLET }] : [] })),
    jumping: [
      { sy: 0.9, sx: 1.07 },
      { sy: 1.06, sx: 0.96, dy: -14 },
      { sy: 1.04, sx: 0.97, dy: -26, dots: [{ x: 30, y: 60, r: 3, colour: CYAN }, { x: 162, y: 54, r: 3, colour: VIOLET }] },
      { sy: 1.02, sx: 0.98, dy: -14 },
      { sy: 0.92, sx: 1.06 },
    ],
    failed: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
      const t = Math.min(1, i / 4);
      return { sy: 1 - 0.08 * t, sx: 1 + 0.03 * t, rot: -4 * t + (i >= 5 ? wave(3, i - 5, 1.5) : 0), dim: 0.3 * t };
    }),
    waiting: [0, 1, 2, 3, 4, 5].map((i) => ({ sy: 1.04 + 0.015 * Math.sin((i / 6) * Math.PI * 2), sx: 0.98, dy: -2 })),
    running: [0, 1, 2, 3, 4, 5].map((i) => ({ dy: -Math.abs(wave(6, i, 4)), rot: wave(6, i, 2), dots: think(i) })),
    review: [0, 1, 2, 3, 4, 5].map((i) => ({ dx: wave(6, i, 6), rot: wave(6, i, -3) })),
  };
}

function main(argv) {
  const outIndex = argv.indexOf("--out");
  if (outIndex < 0 || !argv[outIndex + 1]) {
    console.log("usage: make-nyx-pet-frames.cjs --out <framesDir>");
    return 1;
  }
  const outDir = argv[outIndex + 1];
  const base = decodePngRgba(fs.readFileSync(path.join(__dirname, "..", "assets", "source", "nyx-base.png")));
  const sprite = keyedSprite(base);
  const all = poses();
  fs.mkdirSync(outDir, { recursive: true });
  for (const row of ATLAS_ROWS) {
    const list = all[row.key];
    if (!list || list.length !== row.durations.length) throw new Error(`pose table for ${row.key} needs ${row.durations.length} frames`);
    list.forEach((pose, n) => {
      fs.writeFileSync(path.join(outDir, `${row.key}-${n}.png`), encodePngRgba(FW, FH, renderFrame(sprite, pose)));
    });
  }
  console.log(`wrote frames to ${outDir}`);
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { keyedSprite, renderFrame, poses, main };
