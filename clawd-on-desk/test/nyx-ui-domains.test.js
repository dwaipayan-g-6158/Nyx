"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { registerAll, CONVENTION_DOMAINS, moduleFileFor } = require("../src/nyx-ui-domains");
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
  const opened = [];
  const host = {
    getSurfaceForSender: wc => (wc === sender ? "hello" : null),
    closeForSender: wc => { closed.push(wc); return true; },
    open: (id) => { opened.push(id); return { fakeWindow: true }; },
  };
  const commands = [];
  const settingsController = {
    getSnapshot: () => ({ lang: "en" }),
    applyCommand: (action, payload) => { commands.push([action, payload]); return { status: "ok", action }; },
    applyUpdate: (key, value) => { updates.push([key, value]); return { status: "ok", key }; },
  };
  const updates = [];
  let doc = emptyDoc();
  const store = {
    read: () => JSON.parse(JSON.stringify(doc)),
    update: mutator => { doc = mutator(JSON.parse(JSON.stringify(doc))); return JSON.parse(JSON.stringify(doc)); },
  };
  const app = { getVersion: () => "0.19.2" };
  const registry = makeRegistry();
  registerAll(registry, { host, settingsController, store, app, platform: "win32", getSidecarUrl: () => "http://127.0.0.1:18765" }, { exists: () => false });
  const call = (domain, method, payload) => registry.domains[domain][method](payload, { sender });
  return { registry, call, sender, closed, commands, settingsController, opened, updates };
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

test("app.openSurface opens a surface by id and returns nothing cloneable-unsafe", async () => {
  const { call, opened } = setup();
  assert.equal(await call("app", "openSurface", { id: "gallery" }), undefined);
  assert.deepEqual(opened, ["gallery"]);
  await assert.rejects(async () => call("app", "openSurface", {}), /openSurface needs \{ id \}/);
  await assert.rejects(async () => call("app", "openSurface", null), /openSurface needs \{ id \}/);
  assert.deepEqual(opened, ["gallery"]);
});

test("settings.update goes through applyUpdate and rejects the gated keys like settings:update", async () => {
  const { call, updates } = setup();
  assert.deepEqual(await call("settings", "update", { key: "nyxTheme", value: "dark" }), { status: "ok", key: "nyxTheme" });
  assert.deepEqual(updates, [["nyxTheme", "dark"]]);
  assert.match((await call("settings", "update", { key: "tgMigration", value: {} })).message, /internal/);
  assert.match((await call("settings", "update", { key: "autoApproveAllPermissions", value: true })).message, /gated/);
  assert.match((await call("settings", "update", null)).message, /payload must be/);
  assert.equal(updates.length, 1);
});

// ── Convention-based registry ──

function fakeModules(mods) {
  const files = Object.fromEntries(Object.entries(mods).map(([name, mod]) => [moduleFileFor(name), mod]));
  return {
    exists: file => Object.prototype.hasOwnProperty.call(files, file),
    load: file => {
      const mod = files[file];
      if (typeof mod === "function") return mod();
      return mod;
    },
  };
}

function coreDeps(extra = {}) {
  return {
    host: { getSurfaceForSender: () => null, closeForSender: () => false, open: () => {} },
    settingsController: { getSnapshot: () => ({}) },
    store: { read: () => ({}), update: () => ({}) },
    app: { getVersion: () => "1" },
    ...extra,
  };
}

test("the convention list and file names match the plans", () => {
  assert.deepEqual(CONVENTION_DOMAINS, ["memory", "tasks", "palette", "radial", "engine", "personality", "voiceSetup", "advanced", "onboarding", "chat", "mood", "pets", "brief", "cloud", "calendar", "care"]);
  assert.equal(moduleFileFor("voiceSetup"), "nyx-ui-voice-setup");
  assert.equal(moduleFileFor("memory"), "nyx-ui-memory");
});

test("a present module is created with deps and its handlers registered; missing ones are skipped silently", async () => {
  const seen = [];
  const deps = coreDeps({ marker: 1 });
  const registry = makeRegistry();
  const logs = [];
  const nyxUi = registerAll(registry, deps, {
    ...fakeModules({
      tasks: { create: d => { seen.push(d); return { handlers: { list: () => ["t"] }, count: () => 7 }; } },
    }),
    log: (...a) => logs.push(a.join(" ")),
  });
  assert.deepEqual(Object.keys(registry.domains).sort(), ["app", "settings", "store", "tasks"]);
  assert.equal(seen[0], deps, "create gets the shared deps bag itself");
  assert.deepEqual(await registry.domains.tasks.list(undefined, { sender: {} }), ["t"]);
  assert.equal(nyxUi.modules.tasks.count(), 7, "main.js reaches the instance through modules");
  assert.equal(nyxUi.modules.memory, undefined);
  assert.deepEqual(logs, []);
});

test("a module that throws on load, on create or returns no handlers is logged and skipped", () => {
  const registry = makeRegistry();
  const logs = [];
  const nyxUi = registerAll(registry, coreDeps(), {
    ...fakeModules({
      memory: () => { throw new Error("syntax boom"); },
      tasks: () => { const e = new Error("Cannot find module 'left-pad'"); e.code = "MODULE_NOT_FOUND"; throw e; },
      palette: { create: () => { throw new Error("create boom"); } },
      radial: { create: () => ({}) },
      engine: { nope: true },
      mood: { create: () => ({ handlers: { set: () => "ok" } }) },
    }),
    log: (...a) => logs.push(a.join(" ")),
  });
  assert.deepEqual(Object.keys(registry.domains).sort(), ["app", "mood", "settings", "store"]);
  assert.deepEqual(Object.keys(nyxUi.modules), ["mood"]);
  for (const name of ["memory", "tasks", "palette", "radial", "engine"]) {
    assert.ok(logs.some(l => l.includes(name)), name + " is logged");
  }
  assert.ok(logs.some(l => l.includes("left-pad")), "a missing dependency inside a present module is logged, not skipped silently");
});

test("a domain name that is already registered is logged and skipped", () => {
  const registry = {
    domains: {},
    registerDomain(name, handlers) {
      if (this.domains[name]) throw new Error("nyx-ui: domain " + name + " already registered");
      this.domains[name] = handlers;
    },
  };
  registry.domains.chat = { existing: () => 1 };
  const logs = [];
  const nyxUi = registerAll(registry, coreDeps(), {
    ...fakeModules({ chat: { create: () => ({ handlers: { open: () => 1 } }) } }),
    log: (...a) => logs.push(a.join(" ")),
  });
  assert.equal(nyxUi.modules.chat, undefined);
  assert.ok(logs.some(l => /chat/.test(l) && /already registered/.test(l)));
});

test("start runs once, only when called, and never at registration; failures are logged", () => {
  const calls = [];
  const registry = makeRegistry();
  const logs = [];
  const nyxUi = registerAll(registry, coreDeps(), {
    ...fakeModules({
      memory: { create: () => ({ handlers: {}, start: () => calls.push("memory.start"), dispose: () => calls.push("memory.dispose") }) },
      tasks: { create: () => ({ handlers: {}, start: () => { throw new Error("start boom"); } }) },
      mood: { create: () => ({ handlers: {} }), start: d => calls.push("mood.module.start:" + typeof d), dispose: () => { throw new Error("dispose boom"); } },
    }),
    log: (...a) => logs.push(a.join(" ")),
  });
  assert.deepEqual(calls, []);
  nyxUi.start();
  nyxUi.start();
  assert.deepEqual(calls, ["memory.start", "mood.module.start:object"]);
  assert.ok(logs.some(l => /tasks/.test(l) && /start boom/.test(l)));
  nyxUi.dispose();
  assert.deepEqual(calls.slice(2), ["memory.dispose"]);
  assert.ok(logs.some(l => /mood/.test(l) && /dispose boom/.test(l)));
});

test("deps read lazily in handlers see values assigned after registration", async () => {
  let late = null;
  const deps = coreDeps();
  Object.defineProperty(deps, "minicpmChat", { get: () => late, enumerable: true });
  const registry = makeRegistry();
  registerAll(registry, deps, {
    ...fakeModules({ chat: { create: d => ({ handlers: { ready: () => !!d.minicpmChat } }) } }),
  });
  assert.equal(await registry.domains.chat.ready(), false);
  late = { warmup() {} };
  assert.equal(await registry.domains.chat.ready(), true);
});

test("the real module directory loads without crashing", () => {
  const registry = makeRegistry();
  const logs = [];
  const nyxUi = registerAll(registry, coreDeps(), { log: (...a) => logs.push(a.join(" ")) });
  assert.ok(registry.domains.app && registry.domains.settings && registry.domains.store);
  assert.equal(typeof nyxUi.start, "function");
  assert.deepEqual(logs, [], "every module present in src loads and creates cleanly");
});
