"use strict";
// Plan C2 Task 10: nothing a call says, shows or records reaches a log.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SENTINEL = "Zanzibar-Quokka-7731";
const SRC = path.join(__dirname, "..", "src");
const UI = path.join(__dirname, "..", "nyx-ui", "src");
const FILES = ["nyx-ui-brief.js", "nyx-call-store.js", "nyx-call-recorder.js", "nyx-call-jobs.js", "nyx-call-tasks.js", "nyx-call-consent.js", "nyx-call-redact.js", "nyx-call-wav.js", "nyx-meeting-detect.js"];

function uiFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...uiFiles(full));
    else if (/\.(ts|tsx|js)$/.test(entry.name) && !/\.test\./.test(entry.name)) out.push(full);
  }
  return out;
}

test("no log call in the call modules names transcript, quote, title, text or audio data", () => {
  const bad = /\b(?:log|console\.\w+|warn|error)\s*\([^;]*\b(?:transcript|quote|title|text|segments|items|email|summary|data|pcm|label|devices)\b/;
  for (const f of FILES) {
    const src = fs.readFileSync(path.join(SRC, f), "utf8");
    src.split("\n").forEach((line, i) => assert.doesNotMatch(line, bad, f + ":" + (i + 1)));
  }
});

test("the call and brief surfaces write nothing to the console", () => {
  const files = [
    ...uiFiles(path.join(UI, "surfaces", "call")),
    ...uiFiles(path.join(UI, "surfaces", "brief")),
    path.join(UI, "surfaces", "settings", "sections", "CallBriefs.tsx"),
    path.join(UI, "lib", "bridge", "brief.ts"),
  ];
  assert.ok(files.length > 10);
  for (const f of files) {
    fs.readFileSync(f, "utf8").split("\n").forEach((line, i) => assert.doesNotMatch(line, /\bconsole\.\w+\s*\(/, path.relative(UI, f) + ":" + (i + 1)));
  }
});

test("a whole fixture call through the domain logs no sentinel", async () => {
  const lines = [];
  const { runFixtureCall } = require("./helpers/call-fixture");
  const detail = await runFixtureCall({ sentinel: SENTINEL, log: (...a) => lines.push(a.map(String).join(" ")) });
  assert.ok(detail.title.includes(SENTINEL), "the fixture really carried the sentinel");
  assert.ok(lines.length > 0, "the run logs something");
  for (const l of lines) assert.equal(l.includes(SENTINEL), false, l);
});

test("a recording keeps Nyx's own sounds and the classic chat's speech out of the call", () => {
  const read = (name) => fs.readFileSync(path.join(__dirname, "..", "src", name), "utf8");
  assert.match(read("main.js"), /function playSound\(name\) \{\r?\n  if \(soundMuted \|\| doNotDisturb \|\| nyxUiDeps\.isQuiet\(\)\) return;/);
  const chat = read("minicpm-chat.js");
  assert.match(chat, /"nyx:speak": fromBubble\(data => \(\(ctx\.isQuiet && ctx\.isQuiet\(\)\) \? false : speech\.speak\(data\)\)\)/);
  assert.match(chat, /"nyx:neural": fromBubble\([^)]*\) => \{\r?\n\s+if \(ctx\.isQuiet && ctx\.isQuiet\(\)\) return silentWavBase64\(\);/);
  // The classic voice drops its Kokoro choice when a neural request fails, so quiet must not be an error.
  assert.doesNotMatch(chat, /isQuiet\(\)\) throw/);
});
