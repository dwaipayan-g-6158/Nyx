"use strict";

const test = require("node:test");
const assert = require("node:assert");
const { createTypingProbe, classifyActivity } = require("../src/nyx-activity");

function fakeKoffi(calls, ok = true) {
  return {
    load: () => ({ func: () => (devices, count, size) => { calls.push({ devices, count, size }); return ok; } }),
    struct: (name) => name,
    sizeof: () => 16,
  };
}

function fakeWindow() {
  const hooks = {};
  const handle = Buffer.alloc(8);
  handle.writeBigUInt64LE(0x1234n);
  return {
    hooks,
    isDestroyed: () => false,
    getNativeWindowHandle: () => handle,
    hookWindowMessage: (msg, fn) => { hooks[msg] = fn; },
  };
}

test("only typing is busy when the keyboard is known; the mouse alone is not", () => {
  assert.strictEqual(classifyActivity({ inputIdleMs: 100, typingIdleMs: 60000 }), "present");
  assert.strictEqual(classifyActivity({ inputIdleMs: 100, typingIdleMs: 1000 }), "busy");
  // Unknown keyboard: any input counts, as before.
  assert.strictEqual(classifyActivity({ inputIdleMs: 100, typingIdleMs: null }), "busy");
  // Away is still no input of any kind.
  assert.strictEqual(classifyActivity({ inputIdleMs: 6 * 60000, typingIdleMs: 6 * 60000 }), "away");
  assert.strictEqual(classifyActivity({ inputIdleMs: 100, typingIdleMs: 6 * 60000 }), "present");
});

test("the typing probe registers keyboard raw input on the pet window and stamps each WM_INPUT", () => {
  let t = 1000;
  const calls = [];
  const win = fakeWindow();
  const probe = createTypingProbe({ isWin: true, koffi: fakeKoffi(calls), getWindow: () => win, now: () => t });
  t = 4000;
  assert.strictEqual(probe.typingIdleMs(), 3000);
  assert.strictEqual(calls.length, 1);
  assert.deepStrictEqual(calls[0].devices, [{ usUsagePage: 1, usUsage: 6, dwFlags: 0x100, hwndTarget: 0x1234n }]);
  win.hooks[0x00ff]();
  t = 4500;
  assert.strictEqual(probe.typingIdleMs(), 500);
  assert.strictEqual(calls.length, 1, "registers once per window");
});

test("the typing probe re-registers a recreated window and gives up (null) when registration fails", () => {
  const calls = [];
  let win = fakeWindow();
  const probe = createTypingProbe({ isWin: true, koffi: fakeKoffi(calls), getWindow: () => win, now: () => 0 });
  probe.typingIdleMs();
  win = fakeWindow();
  probe.typingIdleMs();
  assert.strictEqual(calls.length, 2);
  const errors = [];
  const bad = createTypingProbe({ isWin: true, koffi: fakeKoffi([], false), getWindow: () => fakeWindow(), onError: (e) => errors.push(e) });
  assert.strictEqual(bad.typingIdleMs(), null);
  assert.strictEqual(errors.length, 1);
  assert.strictEqual(createTypingProbe({ isWin: false }).typingIdleMs(), null);
});
