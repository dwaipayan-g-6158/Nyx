"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const CSS_PATH = path.join(__dirname, "..", "src", "nyx-tokens.css");

// Contract C5: every variable below exists in each theme block.
const VARS = [
  "--nyx-bg",
  "--nyx-surface",
  "--nyx-surface-2",
  "--nyx-text",
  "--nyx-muted",
  "--nyx-border",
  "--nyx-primary",
  "--nyx-primary-soft",
  "--nyx-ai",
  "--nyx-ok",
  "--nyx-danger",
  "--nyx-radius-sm",
  "--nyx-radius-md",
  "--nyx-radius-lg",
  "--nyx-font",
];

const DARK_PALETTE = {
  "--nyx-bg": "#0B0D14",
  "--nyx-surface": "#141824",
  "--nyx-primary": "#E8381B",
  "--nyx-primary-soft": "#FF9B85",
  "--nyx-ai": "#22D3EE",
  "--nyx-ok": "#34D399",
  "--nyx-text": "#F8FAFC",
};

const LIGHT_MEDIA = "@media (prefers-color-scheme: light)";

// Minimal CSS reader: one entry per declaration block, with the at-rule preludes around it.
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

function findBlock(blocks, selector, atRule) {
  return blocks.find(
    (b) =>
      b.selectors.includes(selector) &&
      (atRule ? b.atRules.length === 1 && b.atRules[0] === atRule : b.atRules.length === 0)
  );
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

const css = fs.readFileSync(CSS_PATH, "utf8");
const blocks = parseBlocks(css);

// Dark is the default palette (bare :root); the light set applies through
// [data-theme="light"] or, with no explicit theme, the OS light preference.
const THEMES = {
  dark: findBlock(blocks, '[data-theme="dark"]'),
  light: findBlock(blocks, '[data-theme="light"]'),
  "os light": findBlock(blocks, ':root:not([data-theme="dark"])', LIGHT_MEDIA),
};

describe("nyx-tokens.css", () => {
  for (const [name, block] of Object.entries(THEMES)) {
    it(`${name} theme block defines all ${VARS.length} contract variables`, () => {
      assert.ok(block, `${name} theme block is missing`);
      for (const v of VARS) assert.ok(block.decls[v], `${name} theme is missing ${v}`);
    });
  }

  it("uses :root as the dark default", () => {
    assert.ok(THEMES.dark && THEMES.dark.selectors.includes(":root"), "dark block should also match :root");
  });

  it("keeps the spec palette in the dark theme", () => {
    for (const [name, hex] of Object.entries(DARK_PALETTE)) {
      assert.strictEqual(THEMES.dark.decls[name].toUpperCase(), hex, `dark ${name}`);
    }
  });

  it("uses Segoe UI Variable first in the font stack", () => {
    assert.match(THEMES.dark.decls["--nyx-font"], /^"Segoe UI Variable",/);
  });

  it("repeats the explicit light set inside the OS-light media block", () => {
    for (const v of VARS) assert.strictEqual(THEMES["os light"].decls[v], THEMES.light.decls[v], v);
  });

  it("has a forced-colors block that maps colors to system colors", () => {
    const forced = blocks.filter((b) => b.atRules.includes("@media (forced-colors: active)"));
    assert.ok(forced.length > 0, "missing @media (forced-colors: active)");
    assert.ok(forced.some((b) => /Canvas/.test(b.decls["--nyx-bg"] || "")), "forced-colors should map --nyx-bg to Canvas");
  });

  it("has a prefers-reduced-motion block that shortens animation and transition durations", () => {
    const reduced = blocks.filter((b) => b.atRules.includes("@media (prefers-reduced-motion: reduce)"));
    assert.ok(reduced.length > 0, "missing @media (prefers-reduced-motion: reduce)");
    assert.ok(
      reduced.some((b) => b.decls["animation-duration"] && b.decls["transition-duration"]),
      "reduced-motion should set animation-duration and transition-duration"
    );
  });

  for (const [name, block] of Object.entries(THEMES)) {
    it(`${name} theme text colors reach 4.5:1 on --nyx-bg`, () => {
      const bg = block.decls["--nyx-bg"];
      for (const v of ["--nyx-text", "--nyx-muted", "--nyx-primary", "--nyx-primary-soft", "--nyx-ai", "--nyx-ok", "--nyx-danger"]) {
        const ratio = contrast(block.decls[v], bg);
        assert.ok(ratio >= 4.5, `${name} ${v} ${block.decls[v]} on ${bg} is ${ratio.toFixed(2)}:1`);
      }
    });
  }

  it("the dark primary is the logo red, and danger is a different colour from it in every theme", () => {
    assert.strictEqual(THEMES.dark.decls["--nyx-primary"], require("../scripts/nyx-logo-art.cjs").RED);
    const blueLead = (hex) => parseInt(hex.slice(5, 7), 16) - parseInt(hex.slice(3, 5), 16);
    for (const [name, block] of Object.entries(THEMES)) {
      assert.ok(blueLead(block.decls["--nyx-primary"]) < 0, name + " primary should lean orange");
      assert.ok(blueLead(block.decls["--nyx-danger"]) > 0, name + " danger should lean rose");
    }
  });

  it("white labels reach 4.5:1 on the button fill, a shade under --nyx-primary", () => {
    const globals = fs.readFileSync(path.join(__dirname, "..", "nyx-ui", "src", "styles", "globals.css"), "utf8");
    const keep = Number(globals.match(/--primary: color-mix\(in srgb, var\(--nyx-primary\) (\d+)%, #000\)/)[1]) / 100;
    for (const [name, block] of Object.entries(THEMES)) {
      const n = parseInt(block.decls["--nyx-primary"].slice(1), 16);
      const fill = "#" + [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v * keep).toString(16).padStart(2, "0")).join("");
      const ratio = contrast(block.decls["--nyx-on-primary"], fill);
      assert.ok(ratio >= 4.5, `${name} label on ${fill} is ${ratio.toFixed(2)}:1`);
    }
  });

  it("light primary reaches 4.5:1 against white", () => {
    const ratio = contrast(THEMES.light.decls["--nyx-primary"], "#FFFFFF");
    assert.ok(ratio >= 4.5, `light --nyx-primary on white is ${ratio.toFixed(2)}:1`);
  });
});
