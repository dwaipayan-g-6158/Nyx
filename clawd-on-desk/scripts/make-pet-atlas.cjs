#!/usr/bin/env node
"use strict";

// Codex pet atlas packer and validator (plan B Task 11). Node built-ins only.
//
//   node scripts/make-pet-atlas.cjs pack --frames <dir> --out <png>
//       Frames are <rowKey>-<n>.png (n from 0), 192x208 RGBA, with the frame
//       counts of ATLAS_ROWS: idle 6, running-right 8, running-left 8,
//       waving 4, jumping 5, failed 8, waiting 6, running 6, review 6.
//   node scripts/make-pet-atlas.cjs validate <packageDir>
//       Exit 0, or 1 with one error per line. PNG sheets are also checked so
//       that every row animates and no frame is empty.
//   node scripts/make-pet-atlas.cjs theme <packageDir> --id <id> --out themes
//       Writes a built-in theme (theme.json, sheet, the 12 wrapper SVGs) with
//       no absolute paths, so it can ship under themes/.

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const adapter = require("../src/codex-pet-adapter");

const { ATLAS, ATLAS_ROWS, WRAPPER_SPECS } = adapter;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const FRAME_BYTES = ATLAS.frameWidth * ATLAS.frameHeight * 4;
const MIN_OPAQUE_FRACTION = 0.01;

// ---- PNG ----

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typed = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typed));
  return Buffer.concat([length, typed, crc]);
}

function encodePngRgba(width, height, rgba) {
  if (!Buffer.isBuffer(rgba) || rgba.length !== width * height * 4) {
    throw new Error(`RGBA buffer must be ${width * height * 4} bytes`);
  }
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter 0
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

// Non-interlaced 8-bit RGBA only, filters 0-4.
function decodePngRgba(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 33 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error("not a PNG file");
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  const idat = [];
  while (offset + 12 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString("ascii", offset + 4, offset + 8);
    const data = buf.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8 || data[9] !== 6 || data[12] !== 0) {
        throw new Error("only non-interlaced 8-bit RGBA PNG is supported");
      }
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
  }
  if (!width || !height) throw new Error("PNG is missing IHDR");
  const inflated = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  if (inflated.length < (stride + 1) * height) throw new Error("PNG image data is shorter than expected");
  const rgba = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = inflated[y * (stride + 1)];
    const line = inflated.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = y * stride;
    const prev = out - stride;
    for (let i = 0; i < stride; i++) {
      const left = i >= 4 ? rgba[out + i - 4] : 0;
      const up = y > 0 ? rgba[prev + i] : 0;
      const upLeft = y > 0 && i >= 4 ? rgba[prev + i - 4] : 0;
      let v;
      if (filter === 0) v = line[i];
      else if (filter === 1) v = line[i] + left;
      else if (filter === 2) v = line[i] + up;
      else if (filter === 3) v = line[i] + ((left + up) >> 1);
      else if (filter === 4) v = line[i] + paeth(left, up, upLeft);
      else throw new Error(`unsupported PNG filter type ${filter}`);
      rgba[out + i] = v & 0xff;
    }
  }
  return { width, height, rgba };
}

// ---- atlas ----

function packAtlas(frames) {
  const errors = [];
  for (const row of ATLAS_ROWS) {
    const list = frames.get(row.key) || [];
    const need = row.durations.length;
    if (list.length !== need) errors.push(`${row.key} needs ${need} frames, got ${list.length}`);
    list.forEach((frame, i) => {
      if (!Buffer.isBuffer(frame) || frame.length !== FRAME_BYTES) {
        errors.push(`${row.key} frame ${i} must be ${ATLAS.frameWidth}x${ATLAS.frameHeight} RGBA`);
      }
    });
  }
  for (const key of frames.keys()) {
    if (!ATLAS_ROWS.some((row) => row.key === key)) errors.push(`unknown atlas row: ${key}`);
  }
  if (errors.length) throw new Error(errors.join("\n"));

  const stride = ATLAS.width * 4;
  const rgba = Buffer.alloc(stride * ATLAS.height);
  for (const row of ATLAS_ROWS) {
    frames.get(row.key).forEach((frame, column) => {
      for (let y = 0; y < ATLAS.frameHeight; y++) {
        const dst = (row.row * ATLAS.frameHeight + y) * stride + column * ATLAS.frameWidth * 4;
        frame.copy(rgba, dst, y * ATLAS.frameWidth * 4, (y + 1) * ATLAS.frameWidth * 4);
      }
    });
  }
  return { width: ATLAS.width, height: ATLAS.height, rgba };
}

function cellBytes(rgba, width, row, column) {
  const out = Buffer.alloc(FRAME_BYTES);
  for (let y = 0; y < ATLAS.frameHeight; y++) {
    const src = (row * ATLAS.frameHeight + y) * width * 4 + column * ATLAS.frameWidth * 4;
    rgba.copy(out, y * ATLAS.frameWidth * 4, src, src + ATLAS.frameWidth * 4);
  }
  return out;
}

// The acceptance check "all 9 rows animate": no frame under 1% opaque, and
// no row whose frames are all identical.
function checkAnimates(rgba, width) {
  const problems = [];
  const pixels = ATLAS.frameWidth * ATLAS.frameHeight;
  for (const row of ATLAS_ROWS) {
    const cells = [];
    for (let column = 0; column < row.durations.length; column++) {
      const cell = cellBytes(rgba, width, row.row, column);
      let opaque = 0;
      for (let i = 3; i < cell.length; i += 4) if (cell[i] !== 0) opaque++;
      if (opaque / pixels < MIN_OPAQUE_FRACTION) problems.push(`row ${row.key} frame ${column} is empty`);
      cells.push(cell);
    }
    if (cells.every((cell) => cell.equals(cells[0]))) problems.push(`row ${row.key} does not animate`);
  }
  return problems;
}

function readFramesDir(dir) {
  const frames = new Map();
  const errors = [];
  for (const row of ATLAS_ROWS) {
    const list = [];
    for (let n = 0; n < row.durations.length; n++) {
      const file = path.join(dir, `${row.key}-${n}.png`);
      if (!fs.existsSync(file)) {
        errors.push(`${row.key} needs ${row.durations.length} frames: missing ${row.key}-${n}.png`);
        continue;
      }
      const png = decodePngRgba(fs.readFileSync(file));
      if (png.width !== ATLAS.frameWidth || png.height !== ATLAS.frameHeight) {
        errors.push(`${row.key}-${n}.png must be ${ATLAS.frameWidth}x${ATLAS.frameHeight}, got ${png.width}x${png.height}`);
        continue;
      }
      list.push(png.rgba);
    }
    frames.set(row.key, list);
  }
  if (errors.length) throw new Error(errors.join("\n"));
  return frames;
}

function validatePackage(packageDir) {
  const result = adapter.validateCodexPetPackage(packageDir);
  const errors = [...result.errors];
  if (result.ok && result.packageInfo.image.format === "png") {
    const png = decodePngRgba(fs.readFileSync(result.packageInfo.spritesheetAbsPath));
    errors.push(...checkAnimates(png.rgba, png.width));
  }
  return { ok: errors.length === 0, errors, warnings: result.warnings, packageInfo: result.packageInfo };
}

function buildBundledThemeJson(packageInfo) {
  const json = adapter.buildThemeJson(packageInfo);
  json.source = { type: "codex-pet", id: packageInfo.id, bundled: true };
  return json;
}

function writeBundledTheme(packageDir, { id, outDir }) {
  if (typeof id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error(`invalid theme id: ${id}`);
  const checked = validatePackage(packageDir);
  if (!checked.ok) throw new Error(checked.errors.join("\n"));
  const info = checked.packageInfo;
  const themeDir = path.join(path.resolve(outDir), id);
  const assetsDir = path.join(themeDir, "assets");
  fs.rmSync(assetsDir, { recursive: true, force: true });
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.copyFileSync(info.spritesheetAbsPath, path.join(assetsDir, info.spritesheetAssetName));
  for (const spec of WRAPPER_SPECS) {
    const svg = adapter.generateWrapperSvg({
      rowKey: spec.rowKey,
      mode: spec.mode,
      spritesheetHref: info.spritesheetAssetName,
      atlasHeight: info.image.height,
    });
    fs.writeFileSync(path.join(assetsDir, spec.filename), svg, "utf8");
  }
  fs.writeFileSync(path.join(themeDir, "theme.json"), `${JSON.stringify(buildBundledThemeJson(info), null, 2)}\n`, "utf8");
  return { themeDir };
}

// ---- CLI ----

function parseFlags(args) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith("--")) flags[args[i].slice(2)] = args[++i];
    else rest.push(args[i]);
  }
  return { flags, rest };
}

function main(argv) {
  const [command, ...args] = argv;
  const { flags, rest } = parseFlags(args);
  try {
    if (command === "pack") {
      if (!flags.frames || !flags.out) throw new Error("usage: pack --frames <dir> --out <png>");
      const atlas = packAtlas(readFramesDir(flags.frames));
      const problems = checkAnimates(atlas.rgba, atlas.width);
      if (problems.length) throw new Error(problems.join("\n"));
      fs.mkdirSync(path.dirname(path.resolve(flags.out)), { recursive: true });
      fs.writeFileSync(flags.out, encodePngRgba(atlas.width, atlas.height, atlas.rgba));
      console.log(`wrote ${flags.out}`);
      return 0;
    }
    if (command === "validate") {
      if (!rest[0]) throw new Error("usage: validate <packageDir>");
      const result = validatePackage(rest[0]);
      for (const warning of result.warnings) console.warn(`warning: ${warning}`);
      if (!result.ok) {
        for (const error of result.errors) console.log(error);
        return 1;
      }
      console.log("ok");
      return 0;
    }
    if (command === "theme") {
      if (!rest[0] || !flags.id || !flags.out) throw new Error("usage: theme <packageDir> --id <id> --out <themesDir>");
      const { themeDir } = writeBundledTheme(rest[0], { id: flags.id, outDir: flags.out });
      console.log(`wrote ${themeDir}`);
      return 0;
    }
    throw new Error("usage: make-pet-atlas.cjs pack|validate|theme ...");
  } catch (err) {
    for (const line of String(err && err.message ? err.message : err).split("\n")) console.log(line);
    return 1;
  }
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = {
  encodePngRgba,
  decodePngRgba,
  packAtlas,
  checkAnimates,
  readFramesDir,
  validatePackage,
  buildBundledThemeJson,
  writeBundledTheme,
  main,
};
