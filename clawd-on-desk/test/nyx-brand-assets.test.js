"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const ROOT = path.join(__dirname, "..");
const pkg = require("../package.json");
const art = require("../scripts/nyx-logo-art.cjs");
const metadata = require("../src/product-metadata");
require("../src/settings-i18n");

const asset = (...p) => path.join(ROOT, "assets", ...p);

function readPng(file) {
  const buf = fs.readFileSync(file);
  assert.equal(buf.readUInt32BE(0), 0x89504e47, file + " should be a PNG");
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  assert.equal(buf[24], 8, file + " should be 8-bit");
  assert.equal(buf[25], 6, file + " should be RGBA");
  const idat = [];
  for (let off = 8; off < buf.length; ) {
    const len = buf.readUInt32BE(off);
    if (buf.toString("ascii", off + 4, off + 8) === "IDAT") idat.push(buf.subarray(off + 8, off + 8 + len));
    off += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  const px = Buffer.alloc(height * stride);
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0, p = 0; y < height; y++) {
    const f = raw[p++];
    for (let i = 0; i < stride; i++, p++) {
      const a = i >= 4 ? px[y * stride + i - 4] : 0;
      const b = y ? px[(y - 1) * stride + i] : 0;
      const c = i >= 4 && y ? px[(y - 1) * stride + i - 4] : 0;
      const add = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : paeth(a, b, c);
      px[y * stride + i] = (raw[p] + add) & 0xff;
    }
  }
  return { width, height, at: (x, y) => [...px.subarray(y * stride + x * 4, y * stride + x * 4 + 4)], px };
}

test("every Nyx raster has the size its surface needs", () => {
  const sizes = {
    "icon.png": 1024,
    "dock-icon.png": 1024,
    "tray-icon.png": 1024,
    "tray-icon-flash.png": 32,
    "tray-iconTemplate.png": 16,
    "tray-iconTemplate@2x.png": 32,
    "source/icon-master.png": 1920,
    "source/dock-icon-fullbleed.png": 1024,
    "icons/16x16.png": 16,
    "icons/32x32.png": 32,
    "icons/48x48.png": 48,
    "icons/64x64.png": 64,
    "icons/128x128.png": 128,
    "icons/256x256.png": 256,
    "icons/512x512.png": 512,
  };
  for (const [name, size] of Object.entries(sizes)) {
    const png = readPng(asset(...name.split("/")));
    assert.deepEqual([png.width, png.height], [size, size], name);
  }
  for (const [file, size] of [["icon-256.png", 256], ["icon-512.png", 512]]) {
    const png = readPng(path.join(ROOT, "pwa", "icons", file));
    assert.deepEqual([png.width, png.height], [size, size], "pwa " + file);
  }
});

test("Windows icons and the tray are squircles with transparent corners; macOS and phone icons are full-bleed", () => {
  for (const name of ["icons/256x256.png", "tray-icon.png", "source/icon-master.png"]) {
    const png = readPng(asset(...name.split("/")));
    assert.equal(png.at(0, 0)[3], 0, name + " corner should be transparent");
    assert.equal(png.at(png.width >> 1, png.height >> 1)[3], 255, name + " centre should be opaque");
  }
  for (const file of [asset("icon.png"), asset("dock-icon.png"), path.join(ROOT, "pwa", "icons", "icon-512.png")]) {
    const png = readPng(file);
    assert.equal(png.at(0, 0)[3], 255, file + " should reach the corner");
    assert.equal(png.at(png.width - 1, png.height - 1)[3], 255, file + " should reach the corner");
  }
});

test("the macOS template tray image is one colour with alpha, as macOS requires", () => {
  for (const name of ["tray-iconTemplate.png", "tray-iconTemplate@2x.png"]) {
    const png = readPng(asset(name));
    let ink = 0;
    for (let i = 0; i < png.px.length; i += 4) {
      assert.deepEqual([png.px[i], png.px[i + 1], png.px[i + 2]], [0, 0, 0], name + " should be black");
      if (png.px[i + 3] > 0) ink++;
    }
    assert.ok(ink > png.width * png.height * 0.4, name + " should have a solid glyph");
  }
});

test("icon.ico holds PNG frames from 16 to 256 px", () => {
  const ico = fs.readFileSync(asset("icon.ico"));
  assert.equal(ico.readUInt16LE(2), 1);
  const count = ico.readUInt16LE(4);
  const sizes = [];
  for (let i = 0; i < count; i++) {
    const e = 6 + 16 * i;
    const offset = ico.readUInt32LE(e + 12);
    assert.equal(ico.readUInt32BE(offset), 0x89504e47, "frame " + i + " should be a PNG");
    sizes.push(ico.readUInt32BE(offset + 16));
  }
  assert.deepEqual(sizes, [16, 24, 32, 48, 64, 128, 256]);
});

test("icon.icns has a table of contents and the PNG sizes macOS asks for", () => {
  const icns = fs.readFileSync(asset("icon.icns"));
  assert.equal(icns.toString("ascii", 0, 4), "icns");
  assert.equal(icns.readUInt32BE(4), icns.length);
  assert.equal(icns.toString("ascii", 8, 12), "TOC ");
  const sizes = {};
  for (let p = 8 + icns.readUInt32BE(12); p < icns.length; ) {
    const type = icns.toString("ascii", p, p + 4);
    const len = icns.readUInt32BE(p + 4);
    assert.equal(icns.readUInt32BE(p + 8), 0x89504e47, type + " should hold a PNG");
    sizes[type] = icns.readUInt32BE(p + 24);
    p += len;
  }
  assert.deepEqual(sizes, { ic07: 128, ic08: 256, ic09: 512, ic10: 1024, ic11: 32, ic12: 64, ic13: 256, ic14: 512 });
});

test("the About hero is the vector logo with the click-shake hook, not a raster", () => {
  const svg = fs.readFileSync(asset("svg", "nyx-logo.svg"), "utf8");
  assert.ok(!svg.includes("<image"), "no embedded raster");
  assert.ok(svg.includes('id="shake-slot"'));
  assert.ok(svg.includes("#shake-slot.shake"));
  assert.ok(svg.includes("nx-blink"));
});

test("generated logo files match scripts/nyx-logo-art.cjs (run npm run render:icons after editing it)", () => {
  const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), "utf8").replace(/\r\n/g, "\n");
  assert.equal(read("assets", "svg", "nyx-logo.svg"), art.aboutHeroSvg() + "\n");
  assert.equal(read("assets", "source", "nyx-logo", "nyx-logo.svg"), art.tileSvg({ variant: "squircle", prefix: "nyx", size: 512 }) + "\n");
  assert.equal(read("assets", "source", "nyx-logo", "nyx-glyph.svg"), art.glyphSvg({ size: 512 }) + "\n");
  assert.ok(read("nyx-ui", "src", "styles", "nyx-logo.css").includes(art.ANIMATION_CSS));
  const ts = read("nyx-ui", "src", "components", "nyx-logo-art.generated.ts");
  for (const piece of [art.SQUIRCLE, art.EAR_L, art.EAR_R]) assert.ok(ts.includes(piece));
  for (const stop of Object.values(art.GRAD).flat()) assert.ok(ts.includes(JSON.stringify(stop[1])));
});

test("the React logo draws the same shapes as the art module", () => {
  const tsx = fs.readFileSync(path.join(ROOT, "nyx-ui", "src", "components", "NyxLogo.tsx"), "utf8");
  const svg = art.tileSvg({ prefix: "x" });
  for (const piece of [
    'cx="50" cy="57" r="34"',
    'cx="38" cy="40" rx="15" ry="8"',
    'rotate(-28 38 40)',
    'x="35" y="48" width="10" height="18" rx="5"',
    'x="55" y="48" width="10" height="18" rx="5"',
    'translate(11 11) scale(.78)',
    'stdDeviation="2.6"',
    "#22D3EE",
  ]) {
    assert.ok(svg.includes(piece), "art module lost " + piece);
    assert.ok(tsx.includes(piece), "NyxLogo.tsx is out of step with the art module: " + piece);
  }
  assert.ok(tsx.includes("translate(5.5 5.5) scale(.89)") && art.tileSvg({ prefix: "x", lite: true }).includes("translate(5.5 5.5) scale(.89)"));
});

test("About shows no copyright line or footer, and the package keeps only the upstream credit", () => {
  assert.equal(metadata.copyrightLine, "");
  assert.ok(!/OpenBMB/.test(pkg.build.copyright), pkg.build.copyright);
  assert.match(pkg.build.copyright, /clawd-on-desk/);
  for (const strings of Object.values(globalThis.ClawdSettingsI18n.STRINGS)) {
    assert.ok(!("aboutFooter" in strings), "aboutFooter should be gone from every language");
  }
  const tab = fs.readFileSync(path.join(ROOT, "src", "settings-tab-about.js"), "utf8");
  assert.ok(!/aboutFooter|about-footer/.test(tab));
});

test("the mobile page has a favicon and home-screen icon, and caches them", () => {
  const html = fs.readFileSync(path.join(ROOT, "pwa", "index.html"), "utf8");
  assert.match(html, /rel="icon"[^>]*icons\/icon-256\.png/);
  assert.match(html, /rel="apple-touch-icon"[^>]*icons\/icon-256\.png/);
  const sw = fs.readFileSync(path.join(ROOT, "pwa", "sw.js"), "utf8");
  assert.ok(sw.includes("/mobile/icons/icon-256.png") && sw.includes("/mobile/icons/icon-512.png"));
});

test("no old brand mark is left in the shipped assets", () => {
  for (const gone of ["svg/minicpm-logo.svg", "source/tray-minicpm-head", "source/tray-starburst", "source/app-logo-beta@4x.png"]) {
    assert.ok(!fs.existsSync(asset(...gone.split("/"))), gone + " should be removed");
  }
});
