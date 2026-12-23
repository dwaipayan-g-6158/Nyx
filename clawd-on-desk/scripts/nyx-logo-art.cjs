"use strict";

// The Nyx logo ("Stander"): the n of Nyx standing up, with two eyes in its shoulder.
// Every vector and raster the app ships comes from here: scripts/render-nyx-icons.mjs
// rasterises it into the icons and writes the SVG and CSS the windows use.
// Edit this file, then run: npm run render:icons

const RED = "#E8381B";
const WHITE = "#fff";

// All shapes sit on a 100 x 100 box. FULL is the drawing; LITE is redrawn on a 16 px grid
// (6.25 units a pixel) for 32 px and below, with square eyes that land on whole pixels.
const FULL = {
  body: "M4.4 5.6H51.2A44.4 44.4 0 0 1 95.6 50V94.4H63.2V66.8A13.2 13.2 0 0 0 36.8 66.8V94.4H4.4Z",
  eyes: [{ x: 52.9, y: 23.6, w: 11, h: 16.8, rx: 5.5, ry: 8.4 }, { x: 70.9, y: 23.6, w: 11, h: 16.8, rx: 5.5, ry: 8.4 }],
};
const LITE = {
  body: "M6.25 6.25H50A43.75 43.75 0 0 1 93.75 50V93.75H62.5V62.5A12.5 12.5 0 0 0 37.5 62.5V93.75H6.25Z",
  eyes: [{ x: 50, y: 25, w: 12.5, h: 18.75, rx: 0, ry: 0 }, { x: 68.75, y: 25, w: 12.5, h: 18.75, rx: 0, ry: 0 }],
};

// The y and x that follow the n in the wordmark. They share a baseline with the n placed by WORD_N.
const WORD_N = "translate(50 51) scale(.83333) translate(-50 -50)";
const WORD_YX =
  "M96 14H123V37A11 11 0 0 0 145 37V14H172V114H145V88H133A37 37 0 0 1 96 51Z" +
  "M178 14H207L219 32L231 14H260L236 51L260 88H231L219 70L207 88H178L202 51Z";

// Animation hooks: .nx-eye blinks, .nx-eyes looks around.
// data-state on the root: "idle" (blinks and glances now and then), "thinking" (eyes scan), "still".
const ANIMATION_CSS = [
  ".nx-root .nx-eye{transform-box:fill-box;transform-origin:center}",
  '.nx-root[data-state="idle"] .nx-eye{animation:nx-blink 6.4s ease-in-out infinite}',
  '.nx-root[data-state="idle"] .nx-eyes{animation:nx-glance 13s ease-in-out 3s infinite}',
  '.nx-root[data-state="thinking"] .nx-eyes{animation:nx-scan 1.5s ease-in-out infinite}',
  "#shake-slot{transform-box:fill-box;transform-origin:center}",
  "#shake-slot.shake{animation:nx-shake .55s ease-in-out}",
  "@keyframes nx-blink{0%,90%,100%{transform:scaleY(1)}94%{transform:scaleY(.1)}}",
  "@keyframes nx-glance{0%,70%,92%,100%{transform:translateX(0)}76%,86%{transform:translateX(-17px)}}",
  "@keyframes nx-scan{0%,100%{transform:translateX(-20px)}50%{transform:translateX(0)}}",
  "@keyframes nx-shake{0%,100%{transform:rotate(0)}15%{transform:rotate(-9deg)}35%{transform:rotate(8deg)}55%{transform:rotate(-5deg)}75%{transform:rotate(3deg)}}",
  "@media (prefers-reduced-motion:reduce){.nx-root *,#shake-slot{animation:none!important}}",
  '[data-motion="reduce"] .nx-root *,[data-motion="reduce"] #shake-slot{animation:none!important}',
].join("\n");

function figure(shape, body, eyes) {
  return (
    '<path d="' + shape.body + '" fill="' + body + '"/><g class="nx-eyes" fill="' + eyes + '">' +
    shape.eyes.map((e) => '<rect class="nx-eye" x="' + e.x + '" y="' + e.y + '" width="' + e.w + '" height="' + e.h + '" rx="' + e.rx + '" ry="' + e.ry + '"/>').join("") +
    "</g>"
  );
}

/**
 * The logo.
 *  variant  "mark" (red, standing free on transparency: Windows, tray, About, UI)
 *           or "fullbleed" (white on an edge-to-edge red square: macOS, phone home screens)
 *  state    "still" | "idle" | "thinking" (see ANIMATION_CSS)
 *  size     optional width/height attributes
 *  lite     the 16 px grid drawing, for 32 px and below
 *  flash    adds a cyan notification badge on the empty shoulder (tray flash frame)
 *  shakeSlot wraps the art in <g id="shake-slot"> for the About click shake
 */
function logoSvg(o) {
  const { variant = "mark", state = "still", size = null, lite = false, flash = false, shakeSlot = false } = o || {};
  const shape = lite ? LITE : FULL;
  const dim = size ? ' width="' + size + '" height="' + size + '"' : "";
  const art =
    variant === "fullbleed"
      ? '<rect width="100" height="100" fill="' + RED + '"/><g transform="translate(18 18) scale(.64)">' + figure(shape, WHITE, RED) + "</g>"
      : figure(shape, RED, WHITE);
  const badge = flash ? '<circle cx="20" cy="20" r="14" fill="#22D3EE" stroke="#fff" stroke-width="6"/>' : "";
  const body = shakeSlot ? '<g id="shake-slot">' + art + badge + "</g>" : art + badge;
  return '<svg xmlns="http://www.w3.org/2000/svg" class="nx-root" data-state="' + state + '" viewBox="0 0 100 100"' + dim + ">" + body + "</svg>";
}

/** The one-colour glyph (macOS template tray image): the eyes are holes. */
function glyphSvg(o) {
  const { color = "#000", size = null } = o || {};
  const dim = size ? ' width="' + size + '" height="' + size + '"' : "";
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"' + dim + ">" +
    '<defs><mask id="nyx-g">' + figure(LITE, "#fff", "#000") + "</mask></defs>" +
    '<rect width="100" height="100" fill="' + color + '" mask="url(#nyx-g)"/></svg>'
  );
}

/** The wordmark "nyx" as SVG content on a "12 14 248 100" box. */
function wordmark(color, eyes) {
  return '<g transform="' + WORD_N + '">' + figure(FULL, color, eyes) + '</g><path d="' + WORD_YX + '" fill="' + color + '"/>';
}

/** The About hero: the animated logo, with the id the About click shake looks for and its CSS. */
function aboutHeroSvg() {
  return logoSvg({ state: "idle", shakeSlot: true }).replace('<g id="shake-slot">', "<style>" + ANIMATION_CSS + '</style><g id="shake-slot">');
}

module.exports = { RED, WHITE, FULL, LITE, ANIMATION_CSS, logoSvg, glyphSvg, wordmark, aboutHeroSvg };
