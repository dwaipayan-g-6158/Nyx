"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { armBlurClose, holdOpen, isHeld } = require("../src/nyx-ui-transient");

function fakeWindow() {
  const handlers = {};
  return {
    handlers,
    on(name, fn) { (handlers[name] ||= []).push(fn); return this; },
    removeListener(name, fn) { handlers[name] = (handlers[name] || []).filter((f) => f !== fn); return this; },
    emit(name) { for (const fn of [...(handlers[name] || [])]) fn(); },
    count(name) { return (handlers[name] || []).length; },
  };
}

test("a blur before the first focus is ignored, one after it closes", () => {
  const win = fakeWindow();
  let closed = 0;
  armBlurClose("t1", win, () => { closed += 1; });
  win.emit("blur");
  assert.equal(closed, 0, "Windows can blur a window that never had focus");
  win.emit("focus");
  win.emit("blur");
  assert.equal(closed, 1);
});

test("a blur while a native operation is held keeps the window and later blurs close it", async () => {
  const win = fakeWindow();
  let closed = 0;
  armBlurClose("t2", win, () => { closed += 1; });
  win.emit("focus");
  let finish;
  const pending = holdOpen("t2", new Promise((resolve) => { finish = resolve; }));
  assert.equal(isHeld("t2"), true);
  win.emit("blur");
  assert.equal(closed, 0);
  finish("done");
  assert.equal(await pending, "done", "the held promise's value passes through");
  assert.equal(isHeld("t2"), false);
  win.emit("blur");
  assert.equal(closed, 1);
});

test("a rejected hold is released and the rejection reaches the caller", async () => {
  await assert.rejects(holdOpen("t3", Promise.reject(new Error("dialog failed"))), /dialog failed/);
  assert.equal(isHeld("t3"), false);
});

test("holds nest per id and do not affect other ids", async () => {
  let a;
  let b;
  const first = holdOpen("t4", new Promise((r) => { a = r; }));
  const second = holdOpen("t4", new Promise((r) => { b = r; }));
  assert.equal(isHeld("t4"), true);
  assert.equal(isHeld("t5"), false);
  a();
  await first;
  assert.equal(isHeld("t4"), true, "one hold is still pending");
  b();
  await second;
  assert.equal(isHeld("t4"), false);
});

test("dispose removes the listeners", () => {
  const win = fakeWindow();
  let closed = 0;
  const arm = armBlurClose("t6", win, () => { closed += 1; });
  assert.equal(win.count("focus"), 1);
  assert.equal(win.count("blur"), 1);
  arm.dispose();
  arm.dispose();
  assert.equal(win.count("focus"), 0);
  assert.equal(win.count("blur"), 0);
  win.emit("focus");
  win.emit("blur");
  assert.equal(closed, 0);
});
