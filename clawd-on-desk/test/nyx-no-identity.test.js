"use strict";

// Nyx users are not told who maintains it or where its repository is, and are not told about updates.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const pkg = require("../package.json");
const OWNER = /dwaipayan/i;

function filesUnder(entry) {
  if (!fs.existsSync(entry)) return [];
  if (fs.statSync(entry).isFile()) return [entry];
  return fs.readdirSync(entry).flatMap((name) => (name === "__pycache__" ? [] : filesUnder(path.join(entry, name))));
}

test("nothing that ships names the maintainer's account", () => {
  const shipped = [
    ...pkg.build.files.map((pattern) => pattern.replace(/\/?\*.*$/, "")).filter((dir) => dir !== "ui-dist"),
    "package.json",
    "nyx-ui/src",
    "../minicpm-sidecar/gateway",
    "../minicpm-sidecar/pyproject.toml",
    "../minicpm-sidecar/README.md",
  ].flatMap((entry) => filesUnder(path.join(ROOT, entry)));
  assert.ok(shipped.length > 500, "the list of shipped files is not empty");
  const named = shipped.filter((file) => OWNER.test(fs.readFileSync(file, "latin1")));
  assert.deepEqual(named.map((file) => path.relative(ROOT, file)), []);
});

test("the build writes no update feed, and the app has no updater", () => {
  assert.equal(pkg.build.publish, null);
  assert.equal(pkg.author, "Nyx");
  assert.ok(!pkg.dependencies["electron-updater"]);
  assert.ok(!fs.existsSync(path.join(ROOT, "src", "updater.js")));
});
