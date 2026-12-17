"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const CSS_PATH = path.join(__dirname, "..", "src", "nyx-a11y.css");

// Same reader as test/nyx-tokens.test.js: one entry per declaration block with its at-rule preludes.
function parseBlocks(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const blocks = [];
  const stack = [];
  let buf = "";
  for (const ch of text) {
    if (ch === "{") {
      if (stack.length) stack[stack.length - 1].hasChildren = true;
      stack.push({ prelude: buf.trim().replace(/\s+/g, " "), hasChildren: false });
      buf = "";
    } else if (ch === "}") {
      const frame = stack.pop();
      if (!frame.hasChildren) {
        const decls = {};
        for (const part of buf.split(";")) {
          const i = part.indexOf(":");
          if (i > 0) decls[part.slice(0, i).trim()] = part.slice(i + 1).trim();
        }
        blocks.push({
          atRules: stack.map((f) => f.prelude).filter((p) => p.startsWith("@")),
          selectors: frame.prelude.split(",").map((s) => s.trim()),
          decls,
        });
      }
      buf = "";
    } else {
      buf += ch;
    }
  }
  return blocks;
}

function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(hexA, hexB) {
  const a = luminance(hexA);
  const b = luminance(hexB);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const blocks = parseBlocks(fs.readFileSync(CSS_PATH, "utf8"));
const find = (selector, atRule) =>
  blocks.find((b) => b.selectors.includes(selector) && (atRule ? b.atRules.length === 1 && b.atRules[0] === atRule : b.atRules.length === 0));

const HIGH_DARK = find(':root:root[data-contrast="high"]');
const HIGH_LIGHT = find(':root:root[data-contrast="high"][data-theme="light"]');
const HIGH_OS_LIGHT = find(':root:root[data-contrast="high"]:not([data-theme="dark"])', "@media (prefers-color-scheme: light)");
const MOTION = blocks.find((b) => b.selectors.some((s) => s.startsWith(':root[data-motion="reduce"]')));

describe("nyx-a11y.css high contrast", () => {
  const variants = { dark: HIGH_DARK, light: HIGH_LIGHT, "os light": HIGH_OS_LIGHT };
  for (const [name, block] of Object.entries(variants)) {
    it(`${name} text on the background reaches 7:1`, () => {
      assert.ok(block, `${name} block is missing`);
      const ratio = contrast(block.decls["--nyx-text"], block.decls["--nyx-bg"]);
      assert.ok(ratio >= 7, `${name} text is ${ratio.toFixed(2)}:1`);
    });

    it(`${name} border, primary and muted text reach 7:1 on the background`, () => {
      for (const v of ["--nyx-border", "--nyx-primary", "--nyx-muted"]) {
        const ratio = contrast(block.decls[v], block.decls["--nyx-bg"]);
        assert.ok(ratio >= 7, `${name} ${v} is ${ratio.toFixed(2)}:1`);
      }
    });

    it(`${name} primary-soft reaches 4.5:1 on the background and on the surface`, () => {
      for (const bg of ["--nyx-bg", "--nyx-surface"]) {
        const ratio = contrast(block.decls["--nyx-primary-soft"], block.decls[bg]);
        assert.ok(ratio >= 4.5, `${name} --nyx-primary-soft on ${bg} is ${ratio.toFixed(2)}:1`);
      }
    });
  }

  it("the OS-light block repeats the explicit light set", () => {
    for (const [name, value] of Object.entries(HIGH_LIGHT.decls)) assert.strictEqual(HIGH_OS_LIGHT.decls[name], value, name);
  });

  it("black on white and white on black are the two extremes", () => {
    assert.strictEqual(HIGH_DARK.decls["--nyx-bg"].toUpperCase(), "#000000");
    assert.strictEqual(HIGH_DARK.decls["--nyx-text"].toUpperCase(), "#FFFFFF");
    assert.strictEqual(HIGH_LIGHT.decls["--nyx-bg"].toUpperCase(), "#FFFFFF");
    assert.strictEqual(HIGH_LIGHT.decls["--nyx-text"].toUpperCase(), "#000000");
  });
});

describe("nyx-a11y.css reduced motion", () => {
  it("makes animations and transitions effectively instant", () => {
    assert.ok(MOTION, "missing [data-motion=reduce] block");
    assert.match(MOTION.decls["animation-duration"], /^0\.01ms !important$/);
    assert.match(MOTION.decls["transition-duration"], /^0\.01ms !important$/);
  });

  it("covers pseudo-elements too", () => {
    assert.ok(MOTION.selectors.some((s) => s.endsWith("::before")));
    assert.ok(MOTION.selectors.some((s) => s.endsWith("::after")));
  });
});
