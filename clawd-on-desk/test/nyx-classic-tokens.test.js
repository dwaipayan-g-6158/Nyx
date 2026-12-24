"use strict";

// Plan A2 Task 8: the vanilla windows that stay (classic settings, permission bubble,
// the old onboarding) take their colours from src/nyx-tokens.css.

const { describe, it } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "..", "src");
const read = (name) => fs.readFileSync(path.join(SRC, name), "utf8");

// Declarations of the first :root block, and of the :root block inside a media query.
function declarations(block) {
  const decls = {};
  for (const part of block.split(";")) {
    const i = part.indexOf(":");
    if (i > 0) decls[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return decls;
}
function rootBlock(css) {
  const m = /(?:^|\n):root\s*\{([^}]*)\}/.exec(css);
  assert.ok(m, "no :root block");
  return declarations(m[1]);
}
function mediaRootBlock(css, query) {
  const i = css.indexOf("@media (" + query + ")");
  assert.ok(i >= 0, "no @media (" + query + ") block");
  const m = /:root\s*\{([^}]*)\}/.exec(css.slice(i));
  assert.ok(m, "no :root inside @media (" + query + ")");
  return declarations(m[1]);
}

describe("classic windows link the token stylesheet first", () => {
  for (const [html, own] of [
    ["settings.html", "settings.css"],
    ["bubble.html", "bubble.css"],
    ["minicpm-onboarding.html", "minicpm-onboarding.css"],
  ]) {
    it(`${html} links nyx-tokens.css before ${own}`, () => {
      const text = read(html);
      const tokens = text.indexOf('href="nyx-tokens.css"');
      const own_ = text.indexOf('href="' + own + '"');
      assert.ok(tokens >= 0, "nyx-tokens.css is not linked");
      assert.ok(own_ > tokens, own + " must come after the tokens");
      assert.ok(fs.existsSync(path.join(SRC, "nyx-tokens.css")));
    });
  }

  it("dashboard.html, session-hud.html and update-bubble.html do not link tokens (their CSP allows inline styles only)", () => {
    for (const html of ["dashboard.html", "session-hud.html", "update-bubble.html"]) {
      const text = read(html);
      assert.doesNotMatch(text, /nyx-tokens\.css/, html);
      assert.match(text, /style-src 'unsafe-inline'(?!\s*'self')/, html + " CSP changed; revisit this test");
    }
  });
});

describe("settings.css", () => {
  const css = read("settings.css");
  const root = rootBlock(css);

  it("maps its palette onto the tokens", () => {
    assert.strictEqual(root["--bg"], "var(--nyx-bg)");
    assert.strictEqual(root["--panel-bg"], "var(--nyx-surface)");
    assert.strictEqual(root["--text-primary"], "var(--nyx-text)");
    assert.strictEqual(root["--accent"], "var(--nyx-primary)");
    assert.strictEqual(root["--switch-on"], "var(--nyx-primary)");
  });

  it("keeps the accent tint as the logo red, and attention in amber so it does not read as an error", () => {
    assert.strictEqual(root["--accent-rgb"], "232, 56, 27");
    assert.strictEqual(root["--status-attention"], "#b45309");
    assert.strictEqual(root["--status-attention-rgb"], "180, 83, 9");
  });

  it("no longer contains the old indigo", () => {
    assert.doesNotMatch(css, /#373ED8/i);
    assert.doesNotMatch(css, /#2D34C4/i);
    assert.doesNotMatch(css, /55,\s*62,\s*216/);
  });

  it("does not redefine the mapped colours in its dark media block", () => {
    const dark = mediaRootBlock(css, "prefers-color-scheme: dark");
    for (const name of ["--bg", "--panel-bg", "--text-primary", "--accent"]) {
      assert.ok(!(name in dark), name + " is redefined in the dark block");
    }
  });

  it("uses the Nyx font first and keeps the CJK fallbacks", () => {
    assert.match(css, /font-family:\s*var\(--nyx-font\),[^;]*"Microsoft YaHei"/);
  });
});

describe("bubble.css", () => {
  it("takes its accent from the tokens", () => {
    const css = read("bubble.css");
    assert.strictEqual(rootBlock(css)["--accent"], "var(--nyx-primary)");
    assert.doesNotMatch(css, /#373ED8/i);
  });
});

describe("minicpm-onboarding.css", () => {
  const css = read("minicpm-onboarding.css");
  const root = rootBlock(css);

  it("maps its palette onto the tokens", () => {
    assert.strictEqual(root["--bg"], "var(--nyx-bg)");
    assert.strictEqual(root["--surface"], "var(--nyx-surface)");
    assert.strictEqual(root["--text"], "var(--nyx-text)");
    assert.strictEqual(root["--accent"], "var(--nyx-primary)");
    assert.doesNotMatch(css, /#373ED8/i);
  });

  it("leaves the light block to the tokens", () => {
    const light = mediaRootBlock(css, "prefers-color-scheme: light");
    for (const name of ["--bg", "--surface", "--text", "--accent"]) assert.ok(!(name in light), name);
  });
});
