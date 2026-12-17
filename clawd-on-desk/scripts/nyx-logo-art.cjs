"use strict";

// The Nyx logo ("Orb"): a luminous orb with two ears and two bright eyes on a
// glass-style tile. Every vector and raster the app ships comes from here:
// scripts/render-nyx-icons.mjs rasterises it into the icons and writes the SVG
// and CSS the windows use. Edit this file, then run: npm run render:icons

const INK = "#0B0D14";

// Continuous-corner tile outline (superellipse, n = 5) on a 100 x 100 box.
const SQUIRCLE = (() => {
  const n = 5;
  const steps = 96;
  let d = "";
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * 2 * Math.PI;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const x = 50 + 50 * Math.sign(c) * Math.pow(Math.abs(c), 2 / n);
    const y = 50 + 50 * Math.sign(s) * Math.pow(Math.abs(s), 2 / n);
    d += (i ? "L" : "M") + x.toFixed(2) + " " + y.toFixed(2);
  }
  return d + "Z";
})();

// Gradient stops: [offset, colour, opacity?]. The React mark reads these too (generated TS).
const GRAD = {
  bg: [[0, "#303659"], [1, INK]],
  gloss: [[0, "#fff", 0.26], [0.5, "#fff", 0.05], [1, "#fff", 0]],
  rim: [[0, "#fff", 0.65], [0.35, "#fff", 0.12], [0.7, "#000", 0], [1, "#000", 0.38]],
  sphere: [[0, "#E6F8FF"], [0.32, "#A78BFA"], [0.7, "#6D28D9"], [1, "#2E1065"]],
  ear: [[0, "#B9A2FF"], [1, "#5B21B6"]],
  shine: [[0, "#fff", 0.6], [1, "#fff", 0]],
};

const EAR_L = "M22 46 L25 15 L49 30 Z";
const EAR_R = "M78 46 L75 15 L51 30 Z";
const EYE_L = { x: 36, y: 49 };
const EYE_R = { x: 56, y: 49 };

// Animation hooks: .nx-eye blinks, .nx-orb breathes, .nx-glow pulses, .nx-ear twitches.
// data-state on the root: "idle" (blinks now and then), "thinking" (eyes scan), "still".
const ANIMATION_CSS = [
  ".nx-root .nx-eye,.nx-root .nx-orb{transform-box:fill-box;transform-origin:center}",
  ".nx-root .nx-ear{transform-box:fill-box;transform-origin:50% 100%}",
  '.nx-root[data-state="idle"] .nx-eye{animation:nx-blink 6.4s ease-in-out infinite}',
  '.nx-root[data-state="idle"] .nx-glow{animation:nx-glow 5.2s ease-in-out infinite}',
  '.nx-root[data-state="idle"] .nx-ear-l{animation:nx-twitch-l 11s ease-in-out 2s infinite}',
  '.nx-root[data-state="idle"] .nx-ear-r{animation:nx-twitch-r 13s ease-in-out 5s infinite}',
  '.nx-root[data-state="thinking"] .nx-eye{animation:nx-scan 1.5s ease-in-out infinite}',
  '.nx-root[data-state="thinking"] .nx-orb{animation:nx-breathe 1.6s ease-in-out infinite}',
  '.nx-root[data-state="thinking"] .nx-glow{animation:nx-glow 1.2s ease-in-out infinite}',
  "#shake-slot{transform-box:fill-box;transform-origin:center}",
  "#shake-slot.shake{animation:nx-shake .55s ease-in-out}",
  "@keyframes nx-blink{0%,90%,100%{transform:scaleY(1)}94%{transform:scaleY(.1)}}",
  "@keyframes nx-breathe{0%,100%{transform:scale(1)}50%{transform:scale(1.035)}}",
  "@keyframes nx-glow{0%,100%{opacity:.55}50%{opacity:.95}}",
  "@keyframes nx-twitch-l{0%,92%,100%{transform:rotate(0)}95%{transform:rotate(-7deg)}98%{transform:rotate(2deg)}}",
  "@keyframes nx-twitch-r{0%,92%,100%{transform:rotate(0)}95%{transform:rotate(7deg)}98%{transform:rotate(-2deg)}}",
  "@keyframes nx-scan{0%,100%{transform:translateX(-4.5px)}50%{transform:translateX(4.5px)}}",
  "@keyframes nx-shake{0%,100%{transform:rotate(0)}15%{transform:rotate(-9deg)}35%{transform:rotate(8deg)}55%{transform:rotate(-5deg)}75%{transform:rotate(3deg)}}",
  "@media (prefers-reduced-motion:reduce){.nx-root *,#shake-slot{animation:none!important}}",
  '[data-motion="reduce"] .nx-root *,[data-motion="reduce"] #shake-slot{animation:none!important}',
].join("\n");

function stops(list) {
  return list.map((s) => '<stop offset="' + s[0] + '" stop-color="' + s[1] + '"' + (s[2] !== undefined ? ' stop-opacity="' + s[2] + '"' : "") + "/>").join("");
}

/**
 * The logo tile.
 *  variant  "squircle" (clipped, transparent corners, rim light: Windows, tray, About, UI)
 *           or "fullbleed" (edge-to-edge square: macOS, phone home screens)
 *  prefix   id prefix; use a unique one per inline instance
 *  state    "still" | "idle" | "thinking" (see ANIMATION_CSS)
 *  size     optional width/height attributes
 *  flash    adds a cyan notification badge (tray flash frame)
 *  lite     drops the blur filters (small avatars) and, unless bold is given, draws the glyph larger
 *  bold     draws the glyph larger so it reads at 16-32 px (the tray image and its flash frame share it)
 *  shakeSlot wraps the art in <g id="shake-slot"> for the About click shake
 */
function tileSvg(o) {
  const { variant = "squircle", prefix = "nyx", state = "still", size = null, flash = false, lite = false, shakeSlot = false } = o || {};
  const bold = o && o.bold !== undefined ? o.bold : lite;
  const p = prefix;
  const sq = variant === "squircle";
  const dim = size ? ' width="' + size + '" height="' + size + '"' : "";
  const defs =
    (sq ? '<clipPath id="' + p + '-c"><path d="' + SQUIRCLE + '"/></clipPath>' : "") +
    '<linearGradient id="' + p + '-bg" x1="0" y1="0" x2="0" y2="1">' + stops(GRAD.bg) + "</linearGradient>" +
    '<linearGradient id="' + p + '-gl" x1="0" y1="0" x2="0" y2="1">' + stops(GRAD.gloss) + "</linearGradient>" +
    (sq ? '<linearGradient id="' + p + '-rm" x1="0" y1="0" x2="0" y2="1">' + stops(GRAD.rim) + "</linearGradient>" : "") +
    '<radialGradient id="' + p + '-s" cx=".36" cy=".3" r=".82">' + stops(GRAD.sphere) + "</radialGradient>" +
    '<linearGradient id="' + p + '-e" gradientUnits="userSpaceOnUse" x1="0" y1="12" x2="0" y2="46">' + stops(GRAD.ear) + "</linearGradient>" +
    '<linearGradient id="' + p + '-h" x1="0" y1="0" x2="0" y2="1">' + stops(GRAD.shine) + "</linearGradient>" +
    (lite ? "" :
      '<filter id="' + p + '-b" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="2.6"/></filter>' +
      '<filter id="' + p + '-ds" x="-25%" y="-25%" width="150%" height="165%"><feDropShadow dx="0" dy="2.4" stdDeviation="2.6" flood-color="#000" flood-opacity=".3"/></filter>');
  const eye = (e, cls, extra) => '<rect class="' + cls + '" x="' + e.x + '" y="' + e.y + '" width="8" height="16" rx="4"' + extra + "/>";
  const art =
    '<g stroke="url(#' + p + '-e)" stroke-width="6" stroke-linejoin="round" fill="url(#' + p + '-e)">' +
    '<path class="nx-ear nx-ear-l" d="' + EAR_L + '"/><path class="nx-ear nx-ear-r" d="' + EAR_R + '"/></g>' +
    '<circle class="nx-orb" cx="50" cy="57" r="34" fill="url(#' + p + '-s)"/>' +
    '<ellipse cx="38" cy="40" rx="15" ry="8" transform="rotate(-28 38 40)" fill="url(#' + p + '-h)"/>' +
    (lite ? "" :
      '<g class="nx-glow" fill="#22D3EE" opacity=".85" filter="url(#' + p + '-b)">' +
      '<rect class="nx-eye" x="35" y="48" width="10" height="18" rx="5"/><rect class="nx-eye" x="55" y="48" width="10" height="18" rx="5"/></g>') +
    eye(EYE_L, "nx-eye", ' fill="#fff"') + eye(EYE_R, "nx-eye", ' fill="#fff"');
  const placed =
    '<g transform="' + (bold ? "translate(5.5 5.5) scale(.89)" : "translate(11 11) scale(.78)") + '"' + (lite ? "" : ' filter="url(#' + p + '-ds)"') + ">" + art + "</g>";
  const badge = flash ? '<circle cx="77" cy="23" r="11" fill="#22D3EE" stroke="#fff" stroke-width="3.5"/>' : "";
  const body =
    '<rect width="100" height="100" fill="url(#' + p + '-bg)"/>' +
    '<rect width="100" height="58" fill="url(#' + p + '-gl)"/>' +
    placed + badge +
    (sq ? '<path d="' + SQUIRCLE + '" fill="none" stroke="url(#' + p + '-rm)" stroke-width="2.4"/>' : "");
  const clipped = sq ? '<g clip-path="url(#' + p + '-c)">' + body + "</g>" : body;
  const wrapped = shakeSlot ? '<g id="shake-slot">' + clipped + "</g>" : clipped;
  return '<svg xmlns="http://www.w3.org/2000/svg" class="nx-root" data-state="' + state + '" viewBox="0 0 100 100"' + dim + "><defs>" + defs + "</defs>" + wrapped + "</svg>";
}

/** The one-colour glyph (macOS template tray image). Cropped square around the orb and ears. */
function glyphSvg(o) {
  const { color = "#000", size = null } = o || {};
  const dim = size ? ' width="' + size + '" height="' + size + '"' : "";
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="10 11.5 80 80"' + dim + ">" +
    '<defs><mask id="nyx-g"><rect x="0" y="0" width="100" height="100" fill="#fff"/>' +
    '<rect x="' + EYE_L.x + '" y="' + EYE_L.y + '" width="8" height="16" rx="4" fill="#000"/>' +
    '<rect x="' + EYE_R.x + '" y="' + EYE_R.y + '" width="8" height="16" rx="4" fill="#000"/></mask></defs>' +
    '<g mask="url(#nyx-g)" fill="' + color + '"><circle cx="50" cy="57" r="34"/>' +
    '<g stroke="' + color + '" stroke-width="6" stroke-linejoin="round"><path d="' + EAR_L + '"/><path d="' + EAR_R + '"/></g></g></svg>'
  );
}

/** The About hero: the animated tile, with the id the About click shake looks for and its CSS. */
function aboutHeroSvg() {
  return tileSvg({ variant: "squircle", prefix: "nyx", state: "idle", shakeSlot: true }).replace("<defs>", "<style>" + ANIMATION_CSS + "</style><defs>");
}

module.exports = { INK, SQUIRCLE, GRAD, EAR_L, EAR_R, EYE_L, EYE_R, ANIMATION_CSS, tileSvg, glyphSvg, aboutHeroSvg };
