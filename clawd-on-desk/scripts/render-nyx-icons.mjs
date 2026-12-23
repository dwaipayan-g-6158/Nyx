// Renders the Nyx logo (scripts/nyx-logo-art.cjs) into every icon the app ships:
//   node scripts/render-nyx-icons.mjs          (npm run render:icons)
// It needs a system Edge or Chrome and playwright-core from scripts/nyx-capture
// (npm --prefix ../scripts/nyx-capture install). Nothing is written until every size is drawn.

import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync, inflateSync } from "node:zlib";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const captureDir = resolve(root, "..", "scripts", "nyx-capture");
const require = createRequire(import.meta.url);
const art = require("./nyx-logo-art.cjs");

function loadPlaywright() {
  try {
    return createRequire(join(captureDir, "package.json"))("playwright-core");
  } catch {
    throw new Error("playwright-core is missing; run: npm --prefix scripts/nyx-capture install");
  }
}

async function launch(chromium) {
  const errors = [];
  for (const channel of ["msedge", "chrome"]) {
    try {
      return await chromium.launch({ channel, headless: true });
    } catch (err) {
      errors.push(channel + ": " + String(err && err.message ? err.message : err).split("\n")[0]);
    }
  }
  throw new Error("no system browser found (Microsoft Edge or Google Chrome is required)\n  " + errors.join("\n  "));
}

const out = new Map(); // path (relative to clawd-on-desk) -> Buffer | string
const put = (rel, data) => out.set(rel, Buffer.isBuffer(data) && rel.endsWith(".png") ? toRgba(data) : data);

async function main() {
  const browser = await launch(loadPlaywright().chromium);
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  const cache = new Map();

  async function png(svg, w, h = w) {
    await page.setViewportSize({ width: w, height: h });
    await page.setContent('<!doctype html><body style="margin:0;background:transparent">' + svg + "</body>");
    return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: w, height: h } });
  }
  // The logo at one size. Small sizes use the 16 px grid drawing so edges stay crisp.
  async function logo(variant, size, extra = {}) {
    const key = variant + size + JSON.stringify(extra);
    if (!cache.has(key)) cache.set(key, await png(art.logoSvg({ variant, size, lite: size <= 32, ...extra }), size));
    return cache.get(key);
  }
  const glyph = (size) => png(art.glyphSvg({ size }), size);

  // Windows: the free-standing mark on transparency.
  const icoSizes = [16, 24, 32, 48, 64, 128, 256];
  const ico = [];
  for (const s of icoSizes) ico.push({ size: s, data: await logo("mark", s) });
  put("assets/icon.ico", packIco(ico));
  for (const s of [16, 32, 48, 64, 128, 256, 512]) put("assets/icons/" + s + "x" + s + ".png", await logo("mark", s));

  // macOS / Linux packaging and phones: edge-to-edge square (the OS applies its own mask).
  const full = {};
  for (const s of [32, 64, 128, 256, 512, 1024]) full[s] = await logo("fullbleed", s);
  put("assets/icon.png", full[1024]);
  put("assets/dock-icon.png", full[1024]);
  put("assets/source/dock-icon-fullbleed.png", full[1024]);
  put("assets/icon.icns", packIcns([["ic07", full[128]], ["ic08", full[256]], ["ic09", full[512]], ["ic10", full[1024]], ["ic11", full[32]], ["ic12", full[64]], ["ic13", full[256]], ["ic14", full[512]]]));
  put("pwa/icons/icon-256.png", full[256]);
  put("pwa/icons/icon-512.png", full[512]);

  // Tray, About art, README hero.
  // The tray image is shrunk to 32 px by the app, so it and its flash frame share the 16 px grid drawing.
  const tray = await logo("mark", 1024, { lite: true });
  const trayFlash = await logo("mark", 32, { flash: true });
  const tmpl = await glyph(16);
  const tmpl2 = await glyph(32);
  put("assets/tray-icon.png", tray);
  put("assets/tray-icon-flash.png", trayFlash);
  put("assets/tray-iconTemplate.png", tmpl);
  put("assets/tray-iconTemplate@2x.png", tmpl2);
  put("assets/source/nyx-tray/tray-icon.png", tray);
  put("assets/source/nyx-tray/tray-icon-flash.png", trayFlash);
  put("assets/source/nyx-tray/tray-iconTemplate.png", tmpl);
  put("assets/source/nyx-tray/tray-iconTemplate@2x.png", tmpl2);
  put("assets/source/icon-master.png", await logo("mark", 1920));

  // Vector masters and the animated About hero.
  put("assets/source/nyx-logo/nyx-logo.svg", art.logoSvg({ size: 512 }) + "\n");
  put("assets/source/nyx-logo/nyx-logo-fullbleed.svg", art.logoSvg({ variant: "fullbleed", size: 512 }) + "\n");
  put("assets/source/nyx-logo/nyx-logo-animated.svg", art.logoSvg({ size: 512, state: "idle" }).replace(/^<svg[^>]*>/, (tag) => tag + "<style>" + art.ANIMATION_CSS + "</style>") + "\n");
  put("assets/source/nyx-logo/nyx-glyph.svg", art.glyphSvg({ size: 512 }) + "\n");
  put("assets/svg/nyx-logo.svg", art.aboutHeroSvg() + "\n");
  put(
    "nyx-ui/src/components/nyx-logo-art.generated.ts",
    "// Generated by scripts/render-nyx-icons.mjs from scripts/nyx-logo-art.cjs. Do not edit.\n" +
      "export type Eye = { x: number; y: number; w: number; h: number; rx: number; ry: number };\n" +
      "export const RED = " + JSON.stringify(art.RED) + ";\n" +
      "export const WHITE = " + JSON.stringify(art.WHITE) + ";\n" +
      "export const FULL: { body: string; eyes: Eye[] } = " + JSON.stringify(art.FULL, null, 2) + ";\n" +
      "export const LITE: { body: string; eyes: Eye[] } = " + JSON.stringify(art.LITE, null, 2) + ";\n",
  );
  put("nyx-ui/src/styles/nyx-logo.css", "/* Generated by scripts/render-nyx-icons.mjs from scripts/nyx-logo-art.cjs. Do not edit. */\n" + art.ANIMATION_CSS + "\n");

  // README banner (also the repository's social image): the wordmark on the logo's red.
  const banner =
    '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="600" viewBox="0 0 1600 600">' +
    '<rect width="1600" height="600" fill="' + art.RED + '"/>' +
    '<g transform="translate(354 78) scale(3.6) translate(-12 -14)">' + art.wordmark(art.WHITE, art.RED) + "</g>" +
    '<text x="800" y="524" text-anchor="middle" fill="#fff" font-family="Segoe UI Variable Text,Segoe UI,Helvetica,Arial,sans-serif" font-size="46" font-weight="600">A private desktop pet that runs on your PC.</text></svg>';
  put("../assets/nyx-banner.png", await png(banner, 1600, 600));

  await browser.close();

  for (const [rel, data] of out) {
    const file = resolve(root, rel);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, data);
  }
  console.log("wrote " + out.size + " files");
}

// Chrome saves a fully opaque screenshot as RGB; every icon here is 8-bit RGBA (the macOS icon
// tests and Electron's image loaders expect an alpha channel), so widen those and re-encode.
const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "ascii");
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}
function toRgba(png) {
  const w = png.readUInt32BE(16);
  const h = png.readUInt32BE(20);
  const depth = png[24];
  const colorType = png[25];
  if (colorType === 6) return png;
  if (colorType !== 2 || depth !== 8 || png[28] !== 0) throw new Error("unexpected PNG encoding " + depth + "/" + colorType);
  const idat = [];
  for (let off = 8; off < png.length; ) {
    const len = png.readUInt32BE(off);
    if (png.toString("ascii", off + 4, off + 8) === "IDAT") idat.push(png.subarray(off + 8, off + 8 + len));
    off += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * 3;
  const rgb = Buffer.alloc(h * stride);
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0, p = 0; y < h; y++) {
    const f = raw[p++];
    for (let i = 0; i < stride; i++, p++) {
      const a = i >= 3 ? rgb[y * stride + i - 3] : 0;
      const b = y ? rgb[(y - 1) * stride + i] : 0;
      const c = i >= 3 && y ? rgb[(y - 1) * stride + i - 3] : 0;
      const add = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : paeth(a, b, c);
      rgb[y * stride + i] = (raw[p] + add) & 0xff;
    }
  }
  // Re-encode with the Up filter on every row: it keeps gradients small.
  const rows = [];
  for (let y = 0; y < h; y++) {
    const row = Buffer.alloc(1 + w * 4);
    row[0] = 2;
    for (let x = 0; x < w; x++) {
      for (let k = 0; k < 3; k++) {
        const v = rgb[y * stride + x * 3 + k];
        const up = y ? rgb[(y - 1) * stride + x * 3 + k] : 0;
        row[1 + x * 4 + k] = (v - up) & 0xff;
      }
      row[1 + x * 4 + 3] = 0; // alpha 255, stored as the difference from the row above (255 - 255)
    }
    if (!y) for (let x = 0; x < w; x++) row[1 + x * 4 + 3] = 255;
    rows.push(row);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([png.subarray(0, 8), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(Buffer.concat(rows), { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

// ICO with PNG-compressed frames, the same encoding the installer already uses.
function packIco(frames) {
  const head = Buffer.alloc(6 + 16 * frames.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(frames.length, 4);
  let offset = head.length;
  frames.forEach((f, i) => {
    const e = 6 + 16 * i;
    head[e] = f.size >= 256 ? 0 : f.size;
    head[e + 1] = f.size >= 256 ? 0 : f.size;
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(f.data.length, e + 8);
    head.writeUInt32LE(offset, e + 12);
    offset += f.data.length;
  });
  return Buffer.concat([head, ...frames.map((f) => f.data)]);
}

// ICNS: a table of contents, then PNG entries (ic07-ic14 cover 16 to 1024 px with retina pairs).
function packIcns(entries) {
  const body = entries.map(([type, data]) => {
    const h = Buffer.alloc(8);
    h.write(type, 0, "ascii");
    h.writeUInt32BE(8 + data.length, 4);
    return Buffer.concat([h, data]);
  });
  const toc = Buffer.alloc(8 + 8 * entries.length);
  toc.write("TOC ", 0, "ascii");
  toc.writeUInt32BE(toc.length, 4);
  entries.forEach(([type], i) => {
    toc.write(type, 8 + 8 * i, "ascii");
    toc.writeUInt32BE(body[i].length, 12 + 8 * i);
  });
  const all = Buffer.concat([toc, ...body]);
  const head = Buffer.alloc(8);
  head.write("icns", 0, "ascii");
  head.writeUInt32BE(8 + all.length, 4);
  return Buffer.concat([head, all]);
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
