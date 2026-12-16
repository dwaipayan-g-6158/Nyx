"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { registerAll } = require("../src/nyx-ui-domains");
const { runSettingsCommand } = require("../src/settings-ipc");
const { emptyDoc } = require("../src/nyx-store-ops");

function makeRegistry() {
  const domains = {};
  return {
    domains,
    registerDomain(name, handlers) {
      assert.equal(domains[name], undefined);
      domains[name] = handlers;
    },
  };
}

function setup() {
  const sender = { id: "wc" };
  const closed = [];
  const host = {
    getSurfaceForSender: wc => (wc === sender ? "hello" : null),
    closeForSender: wc => { closed.push(wc); return true; },
  };
  const commands = [];
  const settingsController = {
    getSnapshot: () => ({ lang: "en" }),
    applyCommand: (action, payload) => { commands.push([action, payload]); return { status: "ok", action }; },
  };
  let doc = emptyDoc();
  const store = {
    read: () => JSON.parse(JSON.stringify(doc)),
    update: mutator => { doc = mutator(JSON.parse(JSON.stringify(doc))); return JSON.parse(JSON.stringify(doc)); },
  };
  const app = { getVersion: () => "0.19.2" };
  const registry = makeRegistry();
  registerAll(registry, { host, settingsController, store, app, platform: "win32", getSidecarUrl: () => "http://127.0.0.1:18765" });
  const call = (domain, method, payload) => registry.domains[domain][method](payload, { sender });
  return { registry, call, sender, closed, commands, settingsController };
}

test("registerAll registers the app, settings and store domains", () => {
  const { registry } = setup();
  assert.deepEqual(Object.keys(registry.domains).sort(), ["app", "settings", "store"]);
});

test("app.getInfo reports version, platform, sidecar URL and the calling surface", async () => {
  const { call } = setup();
  assert.deepEqual(await call("app", "getInfo"), { version: "0.19.2", platform: "win32", sidecarUrl: "http://127.0.0.1:18765", surface: "hello" });
});

test("app.getInfo defaults the sidecar URL from MINICPM_PORT handling", async () => {
  const registry = makeRegistry();
  require("../src/nyx-ui-app").register(registry, { host: { getSurfaceForSender: () => "hello" }, app: { getVersion: () => "1" } });
  const info = await registry.domains.app.getInfo(undefined, { sender: {} });
  assert.match(info.sidecarUrl, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.equal(info.platform, process.platform);
});

test("app.closeSurface closes the calling window", async () => {
  const { call, sender, closed } = setup();
  assert.equal(await call("app", "closeSurface"), undefined);
  assert.deepEqual(closed, [sender]);
});

test("settings.getSnapshot returns the controller snapshot", async () => {
  const { call } = setup();
  assert.deepEqual(await call("settings", "getSnapshot"), { lang: "en" });
});

test("settings.command runs the same code path as settings:command", async () => {
  const { call, commands, settingsController } = setup();
  assert.deepEqual(await call("settings", "command", { action: "resizePet", payload: "P:30" }), { status: "ok", action: "resizePet" });
  assert.deepEqual(commands, [["resizePet", "P:30"]]);
  assert.deepEqual(runSettingsCommand(settingsController, "x", 1), { status: "ok", action: "x" });
  assert.deepEqual(await call("settings", "command", null), { status: "error", message: "settings:command payload must be { action, payload }" });
  assert.equal(commands.length, 2);
});

test("store.read returns the document and store.patch applies ops through update", async () => {
  const { call } = setup();
  assert.deepEqual(await call("store", "read"), emptyDoc());
  const next = await call("store", "patch", [{ op: "setSetting", key: "recall", value: true }, { op: "add", collection: "notes", value: { text: "Hi" } }]);
  assert.equal(next.settings.recall, true);
  assert.equal(next.notes.length, 1);
  assert.equal(next.notes[0].text, "Hi");
  assert.deepEqual(await call("store", "read"), next);
  await assert.rejects(async () => call("store", "patch", { op: "add" }), /ops must be an array/);
  await assert.rejects(async () => call("store", "patch", [{ op: "setSetting", key: "nope", value: 1 }]), /unknown setting/);
  assert.deepEqual(await call("store", "read"), next);
});
