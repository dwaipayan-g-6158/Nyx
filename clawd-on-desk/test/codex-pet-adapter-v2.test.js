"use strict";

const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");

const adapter = require("../src/codex-pet-adapter");

const FRAME_WIDTH = 192;
const FRAME_HEIGHT = 208;
const WIDTH = 1536;
const USED_COLUMNS_BY_ROW = [6, 8, 8, 4, 5, 8, 6, 6, 6];
const tempDirs = [];

afterEach(() => {
  while (tempDirs.length > 0) fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
});

function makeTempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-codex-pet-v2-"));
  tempDirs.push(dir);
  return dir;
}

// Copied from codex-pet-adapter.test.js.
function buildWebpBuffer(chunks) {
  const bodyParts = [Buffer.from("WEBP", "ascii")];
  for (const { type, data } of chunks) {
    const payload = Buffer.from(data);
    const header = Buffer.alloc(8);
    header.write(type, 0, 4, "ascii");
    header.writeUInt32LE(payload.length, 4);
    bodyParts.push(header, payload);
    if (payload.length % 2 === 1) bodyParts.push(Buffer.from([0]));
  }
  const body = Buffer.concat(bodyParts);
  const riff = Buffer.alloc(8);
  riff.write("RIFF", 0, 4, "ascii");
  riff.writeUInt32LE(body.length, 4);
  return Buffer.concat([riff, body]);
}

function makeVp8lWebp({ width = WIDTH, height = 2288 } = {}) {
  const data = Buffer.alloc(5);
  data[0] = 0x2f;
  const bits = (width - 1) | ((height - 1) << 14);
  data.writeUInt32LE(bits >>> 0, 1);
  return buildWebpBuffer([{ type: "VP8L", data }]);
}

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

// An RGBA atlas with one opaque pixel in the first cell of each of the nine
// animated rows, plus any extra cells given as [row, column].
function makeAtlasPng(height, extraCells = []) {
  const stride = 1 + WIDTH * 4;
  const raw = Buffer.alloc(stride * height);
  const paint = (row, column) => {
    const y = row * FRAME_HEIGHT + 10;
    const x = column * FRAME_WIDTH + 10;
    raw[y * stride + 1 + x * 4 + 3] = 255;
  };
  for (let row = 0; row < 9; row++) paint(row, 0);
  for (const [row, column] of extraCells) paint(row, column);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(WIDTH, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function writePackage(name, filename, buffer, manifest = {}) {
  const dir = path.join(makeTempDir(), name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, filename), buffer);
  fs.writeFileSync(path.join(dir, "pet.json"), JSON.stringify({ id: name, spritesheetPath: filename, ...manifest }));
  return dir;
}

describe("Codex pet 8x11 v2 atlas", () => {
  it("exposes the v2 layout and detects both sizes", () => {
    assert.deepStrictEqual(adapter.ATLAS_V2, { width: 1536, height: 2288, columns: 8, rows: 11, frameWidth: 192, frameHeight: 208 });
    assert.strictEqual(adapter.detectAtlasLayout({ width: 1536, height: 2288 }), adapter.ATLAS_V2);
    assert.strictEqual(adapter.detectAtlasLayout({ width: 1536, height: 1872 }), adapter.ATLAS);
    assert.strictEqual(adapter.detectAtlasLayout({ width: 1536, height: 2000 }), null);
  });

  it("(a) a 1536x2288 VP8L package validates as v2", () => {
    const result = adapter.validateCodexPetPackage(writePackage("v2pet", "spritesheet.webp", makeVp8lWebp(), { spriteVersionNumber: 2 }));
    assert.strictEqual(result.ok, true, result.errors.join("; "));
    assert.strictEqual(result.packageInfo.atlasVersion, 2);
    assert.deepStrictEqual(result.warnings, []);
  });

  it("(b) a 1536x1872 package still validates as v1", () => {
    const result = adapter.validateCodexPetPackage(writePackage("v1pet", "spritesheet.webp", makeVp8lWebp({ height: 1872 })));
    assert.strictEqual(result.ok, true, result.errors.join("; "));
    assert.strictEqual(result.packageInfo.atlasVersion, 1);
  });

  it("(c) other sizes fail naming both layouts", () => {
    const result = adapter.validateCodexPetPackage(writePackage("bad", "spritesheet.webp", makeVp8lWebp({ height: 2000 })));
    assert.strictEqual(result.ok, false);
    assert.ok(result.errors.some((e) => /1536x1872 or 1536x2288/.test(e)), result.errors.join("; "));
  });

  it("(d) PNG pixels in the look-direction rows pass; unused cells in rows 0-8 still fail", () => {
    const ok = adapter.validateCodexPetPackage(writePackage("pngv2", "spritesheet.png", makeAtlasPng(2288, [[10, 7], [9, 3]])));
    assert.strictEqual(ok.ok, true, ok.errors.join("; "));
    assert.strictEqual(ok.packageInfo.atlasVersion, 2);
    assert.strictEqual(ok.packageInfo.image.checkedUnusedTransparency, true);

    const bad = adapter.validateCodexPetPackage(writePackage("pngv2bad", "spritesheet.png", makeAtlasPng(2288, [[3, 7]])));
    assert.strictEqual(bad.ok, false);
    assert.ok(bad.errors.some((e) => /unused atlas cell row 3 column 7/.test(e)), bad.errors.join("; "));

    const v1 = adapter.validateCodexPetPackage(writePackage("pngv1", "spritesheet.png", makeAtlasPng(1872)));
    assert.strictEqual(v1.ok, true, v1.errors.join("; "));
  });

  it("(e) a v1-sized sheet that declares v2 warns", () => {
    const result = adapter.validateCodexPetPackage(writePackage("liar", "spritesheet.webp", makeVp8lWebp({ height: 1872 }), { spriteVersionNumber: 2 }));
    assert.strictEqual(result.ok, true, result.errors.join("; "));
    assert.ok(result.warnings.some((w) => /declares v2/.test(w)), result.warnings.join("; "));
  });

  it("(f) wrappers take the atlas height; v1 output is unchanged", () => {
    const v2 = adapter.generateWrapperSvg({ rowKey: "idle", mode: "loop", spritesheetHref: "s.webp", atlasHeight: 2288 });
    assert.match(v2, /<image class="atlas" href="s.webp" width="1536" height="2288"/);
    const implicit = adapter.generateWrapperSvg({ rowKey: "idle", mode: "loop", spritesheetHref: "s.webp" });
    const explicit = adapter.generateWrapperSvg({ rowKey: "idle", mode: "loop", spritesheetHref: "s.webp", atlasHeight: 1872 });
    assert.strictEqual(implicit, explicit);
    assert.match(implicit, /width="1536" height="1872"/);
  });

  it("materializes a v2 pet with 2288-high wrappers", () => {
    const pkg = writePackage("v2mat", "spritesheet.webp", makeVp8lWebp());
    const info = adapter.validateCodexPetPackage(pkg).packageInfo;
    const out = adapter.materializeCodexPetTheme(info, path.join(makeTempDir(), "themes"));
    const svg = fs.readFileSync(path.join(out.themeDir, "assets", "codex-pet-idle-loop.svg"), "utf8");
    assert.match(svg, /height="2288"/);
  });
});
