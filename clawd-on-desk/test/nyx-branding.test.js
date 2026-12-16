"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const pkg = require("../package.json");
const metadata = require("../src/product-metadata");
require("../src/settings-i18n");

test("About shows Nyx's exact chat identity in every language", () => {
  assert.equal(metadata.appDisplayName, "Nyx");
  assert.equal(pkg.description, "Nyx - your personal Desktop pet powered by local LLM.");
  for (const strings of Object.values(globalThis.ClawdSettingsI18n.STRINGS)) {
    assert.equal(strings.aboutTagline, pkg.description);
    assert.match(strings.aboutTitle, /Nyx/);
  }
});

test("Nyx Windows upgrades use the existing installer ID and fork update feed", () => {
  assert.equal(pkg.build.nsis.guid, "ffbe7b81-2b5d-5c68-82a5-63017456e094");
  assert.equal(pkg.build.win.artifactName, "Nyx-Setup-${version}-${arch}.${ext}");
  assert.equal(metadata.githubOwner, "dwaipayan-g-6158");
  assert.equal(pkg.build.publish[0].owner, metadata.githubOwner);
});
