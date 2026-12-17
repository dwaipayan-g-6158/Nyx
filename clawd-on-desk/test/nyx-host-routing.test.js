"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { activeNyxChat, hasBuiltSurface, openSettingsRoute, toggleThinkingRoute } = require("../src/nyx-host-routing");

test("activeNyxChat returns the chat module only when it is enabled", () => {
  const on = { enabled: () => true };
  assert.equal(activeNyxChat({ chat: on }), on);
  assert.equal(activeNyxChat({ chat: { enabled: () => false } }), null);
  assert.equal(activeNyxChat({ chat: { enabled: () => { throw new Error("x"); } } }), null);
  assert.equal(activeNyxChat({ chat: {} }), null);
  assert.equal(activeNyxChat({}), null);
  assert.equal(activeNyxChat(null), null);
});

function dist(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-ui-dist-"));
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
  return dir;
}

test("hasBuiltSurface finds the surface's glob key in the bundle", () => {
  const dir = dist({
    "host.html": "<html></html>",
    "assets/host-abc.js": 'const m={"./hello/index.tsx":()=>import("./hello-x.js"),"./settings/index.tsx":()=>1};',
    "assets/host-abc.css": '"./chat/index.tsx"',
  });
  try {
    assert.equal(hasBuiltSurface(dir, "settings"), true);
    assert.equal(hasBuiltSurface(dir, "hello"), true);
    assert.equal(hasBuiltSurface(dir, "chat"), false, "only scripts count");
    assert.equal(hasBuiltSurface(dir, "onboarding"), false);
    assert.equal(hasBuiltSurface(dir, "../x"), false);
    assert.equal(hasBuiltSurface(dir, ""), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("hasBuiltSurface is false without host.html or ui-dist", () => {
  const dir = dist({ "assets/host-abc.js": '"./settings/index.tsx"' });
  try {
    assert.equal(hasBuiltSurface(dir, "settings"), false);
    assert.equal(hasBuiltSurface(path.join(dir, "missing"), "settings"), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("openSettingsRoute opens the surface when built, else the classic window", () => {
  const calls = [];
  const io = (built, failUi = false) => ({
    hasSurface: (id) => { calls.push(["has", id]); return built; },
    openUi: (id) => { calls.push(["ui", id]); if (failUi) throw new Error("boom"); },
    openClassic: () => calls.push(["classic"]),
    log: () => {},
  });
  assert.equal(openSettingsRoute(io(true)), "ui");
  assert.deepEqual(calls.splice(0), [["has", "settings"], ["ui", "settings"]]);
  assert.equal(openSettingsRoute(io(false)), "classic");
  assert.deepEqual(calls.splice(0), [["has", "settings"], ["classic"]]);
  assert.equal(openSettingsRoute(io(true, true)), "classic");
  assert.deepEqual(calls.splice(0), [["has", "settings"], ["ui", "settings"], ["classic"]]);
});

function fakeChat(open, calls, name) {
  return {
    isOpen: () => open,
    open: (intent) => calls.push([name, "open", intent]),
    toggle: () => calls.push([name, "toggle"]),
    toggleThinking: () => calls.push([name, "toggleThinking"]),
  };
}

test("toggleThinkingRoute uses the new chat when it is enabled", () => {
  const calls = [];
  toggleThinkingRoute(fakeChat(false, calls, "new"), fakeChat(false, calls, "old"));
  assert.deepEqual(calls.splice(0), [["new", "open", { mode: "compact" }], ["new", "toggleThinking"]]);
  toggleThinkingRoute(fakeChat(true, calls, "new"), fakeChat(false, calls, "old"));
  assert.deepEqual(calls.splice(0), [["new", "toggleThinking"]]);
});

test("toggleThinkingRoute falls back to the old chat", () => {
  const calls = [];
  toggleThinkingRoute(null, fakeChat(false, calls, "old"));
  assert.deepEqual(calls.splice(0), [["old", "toggle"], ["old", "toggleThinking"]]);
  toggleThinkingRoute(null, fakeChat(true, calls, "old"));
  assert.deepEqual(calls.splice(0), [["old", "toggleThinking"]]);
  assert.doesNotThrow(() => toggleThinkingRoute(null, null));
});
