"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const file = path.join(__dirname, "..", "src", "preload-nyx-ui.js");
const source = fs.readFileSync(file, "utf8");

test("preload exposes window.nyx over the nyx-ui channels only", () => {
  assert.match(source, /contextBridge\.exposeInMainWorld\("nyx"/);
  assert.ok(source.includes("nyx-ui:invoke"));
  assert.ok(source.includes("nyx-ui:event"));
  const exposed = source.slice(source.indexOf("exposeInMainWorld"));
  assert.doesNotMatch(exposed, /(^|[{,\s])ipcRenderer\s*[,}]/, "ipcRenderer is never an exposed shorthand property");
  assert.doesNotMatch(exposed, /:\s*ipcRenderer\s*[,}]/, "ipcRenderer is never an exposed value");
  assert.doesNotMatch(exposed, /ipcRenderer\s*:/);
});

function load(search) {
  const exposed = {};
  const listeners = [];
  const invokes = [];
  const ipcRenderer = {
    invoke: (...args) => { invokes.push(args); return Promise.resolve("ok"); },
    on: (channel, fn) => listeners.push({ channel, fn }),
    removeListener: (channel, fn) => {
      const index = listeners.findIndex(l => l.channel === channel && l.fn === fn);
      if (index >= 0) listeners.splice(index, 1);
    },
  };
  const electron = { contextBridge: { exposeInMainWorld: (key, api) => { exposed[key] = api; } }, ipcRenderer };
  const sandbox = { require: name => { assert.equal(name, "electron"); return electron; }, location: { search }, URLSearchParams };
  vm.runInNewContext(source, sandbox, { filename: file });
  return { nyx: exposed.nyx, listeners, invokes, exposed, ipcRenderer };
}

test("window.nyx reads the surface, forwards invoke and filters events", async () => {
  const { nyx, listeners, invokes, exposed, ipcRenderer } = load("?surface=hello");
  assert.deepEqual(Object.keys(exposed), ["nyx"]);
  assert.deepEqual(Object.keys(nyx).sort(), ["invoke", "on", "surface"]);
  assert.ok(Object.values(nyx).every(v => v !== ipcRenderer));
  assert.equal(nyx.surface, "hello");
  assert.equal(await nyx.invoke("app", "getInfo", { a: 1 }), "ok");
  assert.deepEqual(invokes, [["nyx-ui:invoke", "app", "getInfo", { a: 1 }]]);
  const got = [];
  const off = nyx.on("settings", "changed", data => got.push(data));
  assert.equal(listeners.length, 1);
  assert.equal(listeners[0].channel, "nyx-ui:event");
  listeners[0].fn({ sender: "event" }, "settings", "changed", 1);
  listeners[0].fn({ sender: "event" }, "settings", "other", 2);
  listeners[0].fn({ sender: "event" }, "store", "changed", 3);
  assert.deepEqual(got, [1]);
  off();
  assert.equal(listeners.length, 0);
});

test("a missing surface query yields an empty string", () => {
  assert.equal(load("").nyx.surface, "");
});
