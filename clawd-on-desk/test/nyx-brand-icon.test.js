"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { ICON_PATH, nyxBrandIcon, resetNyxBrandIcon } = require("../src/nyx-brand-icon");

function fakeElectron(image) {
  const calls = [];
  return { calls, nativeImage: { createFromPath: (p) => { calls.push(p); return image; } } };
}

test("the brand icon is the 256 px Nyx logo and is loaded once", () => {
  resetNyxBrandIcon();
  assert.equal(path.basename(ICON_PATH), "256x256.png");
  const image = { isEmpty: () => false };
  const electron = fakeElectron(image);
  assert.equal(nyxBrandIcon(electron, "win32"), image);
  assert.equal(nyxBrandIcon(electron, "win32"), image);
  assert.deepEqual(electron.calls, [ICON_PATH]);
});

test("macOS gets no window icon (the dock and notifications use the app icon)", () => {
  resetNyxBrandIcon();
  const electron = fakeElectron({ isEmpty: () => false });
  assert.equal(nyxBrandIcon(electron, "darwin"), undefined);
  assert.deepEqual(electron.calls, []);
});

test("a missing or unreadable icon means no icon option, not a crash", () => {
  resetNyxBrandIcon();
  assert.equal(nyxBrandIcon(fakeElectron({ isEmpty: () => true }), "win32"), undefined);
  resetNyxBrandIcon();
  assert.equal(nyxBrandIcon({ nativeImage: { createFromPath: () => { throw new Error("nope"); } } }, "win32"), undefined);
  resetNyxBrandIcon();
});
