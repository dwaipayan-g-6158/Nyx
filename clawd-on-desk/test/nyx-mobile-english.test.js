"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// The mobile companion page (/mobile/) is the one Nyx screen that was still written in Chinese.
// Nyx's UI languages are English, Korean and Japanese only; the page is English.

const PWA_DIR = path.join(__dirname, "..", "pwa");
const HAN = /[\u3400-\u4dbf\u4e00-\u9fff]/;

function pwaTextFiles() {
  return fs.readdirSync(PWA_DIR).filter((name) => /\.(js|html|css|json)$/.test(name));
}

test("the mobile page files contain no Chinese text, comments included", () => {
  const offenders = [];
  for (const name of pwaTextFiles()) {
    fs.readFileSync(path.join(PWA_DIR, name), "utf8").split(/\r?\n/).forEach((line, i) => {
      if (HAN.test(line)) offenders.push(`${name}:${i + 1}: ${line.trim().slice(0, 60)}`);
    });
  }
  assert.deepEqual(offenders, []);
});

test("the mobile page declares English as its language", () => {
  const html = fs.readFileSync(path.join(PWA_DIR, "index.html"), "utf8");
  assert.match(html, /<html lang="en">/);
  assert.doesNotMatch(html, /lang="zh/i);
});

test("the mobile page keeps its status labels, in English", () => {
  const app = fs.readFileSync(path.join(PWA_DIR, "app.js"), "utf8");
  for (const label of ["Needs attention", "Working", "Thinking", "Idle", "Sleeping", "Connected", "Reconnecting...", "Authentication failed", "Active sessions"]) {
    assert.ok(app.includes(`"${label}"`) || app.includes(label), `app.js shows "${label}"`);
  }
});

test("the service worker cache name moved on, so phones that cached the Chinese page fetch the English one", () => {
  const sw = fs.readFileSync(path.join(PWA_DIR, "sw.js"), "utf8");
  const version = Number((sw.match(/CACHE_NAME = "clawd-mobile-v(\d+)"/) || [])[1]);
  assert.ok(version >= 7, "cache name is v7 or newer");
});
