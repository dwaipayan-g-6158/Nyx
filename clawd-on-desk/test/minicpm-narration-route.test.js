"use strict";

// Narration goes to Claude through the gateway token, except while Incognito is on: then it sends no
// token and the local model writes the line, like an Incognito chat.

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Module = require("node:module");

const targetPath = require.resolve("../src/minicpm-chat.js");

// Stub electron just enough to require the file *without* invoking
// initMinicpmChat. We re-evaluate the source in our own context so
// each test sees fresh module state.
function loadInternals() {
  delete require.cache[targetPath];
  const src = fs.readFileSync(targetPath, "utf-8");
  // Append exposes so we can hit the otherwise-module-private helpers.
  const augmented =
    src +
    "\nmodule.exports.__internals = { narrationHeaders };\n";
  const m = new Module(targetPath, module);
  m.filename = targetPath;
  m.paths = Module._nodeModulePaths(path.dirname(targetPath));
  m._compile(augmented, targetPath);
  return m.exports.__internals;
}

// Stub electron BEFORE the file is loaded. We replace require() with a
// shim that intercepts the "electron" import.
const realResolve = Module._resolveFilename;
const fakeElectronPath = path.join(os.tmpdir(), "fake-electron-stub.js");
fs.writeFileSync(
  fakeElectronPath,
  `module.exports = {
     BrowserWindow: class {}, ipcMain: {}, screen: {}, shell: {},
     Menu: {}, app: { isPackaged: false, getPath: () => "${os.tmpdir().replace(/\\/g, "/")}" }
   };`
);
Module._resolveFilename = function patched(request, parent, ...rest) {
  if (request === "electron") return fakeElectronPath;
  return realResolve.call(this, request, parent, ...rest);
};


describe("narration route", () => {
  const { narrationHeaders } = loadInternals();

  it("sends the gateway token so Claude writes the line", () => {
    assert.deepEqual(narrationHeaders("tok", false), { "x-nyx-token": "tok" });
  });

  it("sends no token while Incognito is on, so the local model writes it", () => {
    assert.equal(narrationHeaders("tok", true), null);
  });

  it("sends no token when there is none", () => {
    assert.equal(narrationHeaders("", false), null);
  });
});
