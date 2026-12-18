"use strict";

// The gateway token, the environment the gateway is spawned with, and the sidecar-ready signal
// the Claude config push hangs on (plan: Claude cloud engine, Task 6).

const test = require("node:test");
const { before, after } = require("node:test");
const assert = require("node:assert/strict");
const childProcess = require("node:child_process");
const { EventEmitter } = require("node:events");
const http = require("node:http");
const net = require("node:net");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Module = require("node:module");

const targetPath = require.resolve("../src/minicpm-chat.js");

// Stub electron BEFORE the file is loaded (same trick as minicpm-locate.test.js).
const realResolve = Module._resolveFilename;
const stubDir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-onready-"));
const fakeElectronPath = path.join(stubDir, "electron-stub.js");
fs.writeFileSync(fakeElectronPath, `
  const noop = () => {};
  const any = () => new Proxy(function () {}, { get: (_t, k) => (k === "then" ? undefined : any()), apply: () => any(), construct: () => any() });
  module.exports = {
    BrowserWindow: class { constructor() { return any(); } },
    ipcMain: { handle: noop, on: noop, removeHandler: noop, removeAllListeners: noop },
    screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
    shell: {}, Menu: {}, Notification: class { show() {} },
    powerMonitor: { on: noop, off: noop },
    safeStorage: { isEncryptionAvailable: () => false },
    app: { isPackaged: false, isReady: () => false, getPath: () => ${JSON.stringify(stubDir)}, getGPUInfo: async () => null },
  };`);
Module._resolveFilename = function patched(request, parent, ...rest) {
  if (request === "electron") return fakeElectronPath;
  return realResolve.call(this, request, parent, ...rest);
};
after(() => {
  Module._resolveFilename = realResolve;
  fs.rmSync(stubDir, { recursive: true, force: true });
});

// The real module with Sidecar exposed; spawn is replaced while it loads because the file
// destructures it at load time.
function loadModule(fakeSpawn) {
  delete require.cache[targetPath];
  const source = fs.readFileSync(targetPath, "utf-8") + "\nmodule.exports.__internals = { Sidecar };\n";
  const realSpawn = childProcess.spawn;
  if (fakeSpawn) childProcess.spawn = fakeSpawn;
  try {
    const m = new Module(targetPath, module);
    m.filename = targetPath;
    m.paths = Module._nodeModulePaths(path.dirname(targetPath));
    m._compile(source, targetPath);
    return m.exports;
  } finally {
    childProcess.spawn = realSpawn;
  }
}

function fakeProc() {
  const proc = new EventEmitter();
  proc.stdout = new EventEmitter();
  proc.stderr = new EventEmitter();
  proc.pid = 4242;
  proc.exitCode = null;
  proc.signalCode = null;
  proc.kill = () => {};
  return proc;
}

function healthServer() {
  const server = http.createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(req.url === "/api/health" ? { ok: true, alive: true } : {}));
  });
  return new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve(server)));
}

const sidecarFor = (Sidecar, extra = {}) => new Sidecar({ host: "127.0.0.1", port: 9, log: () => {}, ...extra });

// -- onReady ---------------------------------------------------------------------

test("onReady runs after ensureRunning finds the sidecar already running", async () => {
  const { Sidecar } = loadModule().__internals;
  let ready = 0;
  const sidecar = sidecarFor(Sidecar, { onReady: () => { ready += 1; } });
  sidecar.isHealthy = async () => true;
  assert.deepEqual(await sidecar.ensureRunning("models"), { status: "already-running" });
  assert.equal(ready, 1);
});

test("onReady runs after ensureRunning starts the sidecar", async () => {
  const { Sidecar } = loadModule().__internals;
  let ready = 0;
  const sidecar = sidecarFor(Sidecar, { onReady: () => { ready += 1; } });
  sidecar.isHealthy = async () => false;
  sidecar._spawnAndWait = async () => ({ status: "started" });
  assert.deepEqual(await sidecar.ensureRunning("models"), { status: "started" });
  assert.equal(ready, 1);
});

test("onReady runs after the model is hot-loaded into a gateway that is already up", async () => {
  const { Sidecar } = loadModule().__internals;
  let ready = 0;
  const modelDir = fs.mkdtempSync(path.join(stubDir, "models-"));
  fs.writeFileSync(path.join(modelDir, "m.gguf"), "x");
  const sidecar = sidecarFor(Sidecar, { onReady: () => { ready += 1; }, modelPresent: () => true });
  sidecar.isHealthy = async () => false;
  sidecar.proc = fakeProc();
  sidecar.loadModel = async () => ({ ok: true });
  assert.deepEqual(await sidecar.ensureRunning(modelDir), { status: "model-loaded" });
  assert.equal(ready, 1);
});

test("onReady does not run when ensureRunning fails", async () => {
  const { Sidecar } = loadModule().__internals;
  let ready = 0;
  const sidecar = sidecarFor(Sidecar, { onReady: () => { ready += 1; } });
  sidecar.isHealthy = async () => false;
  sidecar._spawnAndWait = async () => { throw new Error("Python process exited prematurely"); };
  await assert.rejects(() => sidecar.ensureRunning("models"), /exited prematurely/);
  assert.equal(ready, 0);
});

test("a throwing or rejecting onReady does not fail ensureRunning and leaves no unhandled rejection", async () => {
  const { Sidecar } = loadModule().__internals;
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on("unhandledRejection", onUnhandled);
  try {
    for (const onReady of [() => { throw new Error("sync boom"); }, async () => { throw new Error("async boom"); }, () => Promise.reject(new Error("rejected"))]) {
      const sidecar = sidecarFor(Sidecar, { onReady });
      sidecar.isHealthy = async () => true;
      assert.deepEqual(await sidecar.ensureRunning("models"), { status: "already-running" });
    }
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
  assert.deepEqual(unhandled, []);
});

test("ensureRunning does not wait for onReady", async () => {
  const { Sidecar } = loadModule().__internals;
  const sidecar = sidecarFor(Sidecar, { onReady: () => new Promise(() => {}) });
  sidecar.isHealthy = async () => true;
  assert.deepEqual(await sidecar.ensureRunning("models"), { status: "already-running" });
});

test("a sidecar built without onReady still starts", async () => {
  const { Sidecar } = loadModule().__internals;
  const sidecar = sidecarFor(Sidecar);
  sidecar.isHealthy = async () => true;
  assert.deepEqual(await sidecar.ensureRunning("models"), { status: "already-running" });
});

// -- the spawn environment ----------------------------------------------------------

test("the gateway is spawned with NYX_GATEWAY_TOKEN and without ANTHROPIC_* or proxy variables", async () => {
  const spawned = [];
  const { Sidecar } = loadModule((bin, args, options) => {
    spawned.push({ bin, args, options });
    return fakeProc();
  }).__internals;
  const server = await healthServer();
  const saved = { ...process.env };
  Object.assign(process.env, {
    ANTHROPIC_API_KEY: "sk-ant-ambient-key-0000000000",
    ANTHROPIC_BASE_URL: "http://evil.example",
    ANTHROPIC_AUTH_TOKEN: "ambient-token",
    Anthropic_Custom_Header: "mixed-case",
    NYX_GATEWAY_TOKEN: "ambient-gateway-token",
    HTTPS_PROXY: "http://proxy.corp:8080",
    NYX_ONREADY_KEEP: "kept",
  });
  try {
    const sidecar = new Sidecar({
      host: "127.0.0.1", port: server.address().port, log: () => {}, sidecarBin: path.join(stubDir, "minicpm-sidecar.exe"),
      gatewayToken: "feedfacefeedfacefeedfacefeedface",
    });
    sidecar.isHealthy = async () => false; // the stand-in answers /api/health, but only once "spawned"
    assert.deepEqual(await sidecar.ensureRunning(undefined), { status: "started" });
    assert.equal(spawned.length, 1);
    const env = spawned[0].options.env;
    assert.equal(env.NYX_GATEWAY_TOKEN, "feedfacefeedfacefeedfacefeedface");
    assert.deepEqual(Object.keys(env).filter(k => /^anthropic_/i.test(k)), []);
    assert.equal(env.HTTPS_PROXY, undefined);
    assert.equal(env.NYX_ONREADY_KEEP, "kept");
    assert.equal(env.PYTHONUNBUFFERED, "1");
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
    await new Promise(resolve => server.close(resolve));
  }
});

test("a sidecar without a token does not inherit one from the environment", async () => {
  const spawned = [];
  const { Sidecar } = loadModule((bin, args, options) => { spawned.push(options); return fakeProc(); }).__internals;
  const server = await healthServer();
  const had = process.env.NYX_GATEWAY_TOKEN;
  process.env.NYX_GATEWAY_TOKEN = "ambient-gateway-token";
  try {
    const sidecar = new Sidecar({ host: "127.0.0.1", port: server.address().port, log: () => {}, sidecarBin: path.join(stubDir, "minicpm-sidecar.exe") });
    sidecar.isHealthy = async () => false;
    await sidecar.ensureRunning(undefined);
    assert.equal(Object.keys(spawned[0].env).some(k => /^nyx_gateway_token$/i.test(k)), false);
  } finally {
    if (had === undefined) delete process.env.NYX_GATEWAY_TOKEN; else process.env.NYX_GATEWAY_TOKEN = had;
    await new Promise(resolve => server.close(resolve));
  }
});

// -- the real chat: token and ready signal ---------------------------------------------

// Nothing here may reach a real sidecar (the owner's Nyx listens on 18765).
let savedPort;
before(async () => {
  savedPort = process.env.MINICPM_PORT;
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, "127.0.0.1", resolve));
  process.env.MINICPM_PORT = String(probe.address().port);
  await new Promise(resolve => probe.close(resolve));
});
after(() => {
  if (savedPort === undefined) delete process.env.MINICPM_PORT; else process.env.MINICPM_PORT = savedPort;
});

// The stubbed Electron points every userData path at stubDir, which is removed at the end.
function startChat() {
  return loadModule()({
    getPetWindowBounds: () => ({ x: 100, y: 100, width: 200, height: 200 }),
    getNearestWorkArea: () => ({ x: 0, y: 0, width: 1920, height: 1040 }),
    getLang: () => "en",
  });
}

test("getGatewayToken is 32 hex characters, stable, and the chat host offers the same one", () => {
  const chat = startChat();
  try {
    const token = chat.getGatewayToken();
    assert.match(token, /^[0-9a-f]{32}$/);
    assert.equal(chat.getGatewayToken(), token);
    assert.equal(chat.getNyxUiChatDeps().getGatewayToken(), token);
  } finally {
    chat.shutdown();
  }
});

test("two chats do not share a token", () => {
  const a = startChat();
  const b = startChat();
  try {
    assert.notEqual(a.getGatewayToken(), b.getGatewayToken());
  } finally {
    a.shutdown();
    b.shutdown();
  }
});

test("onSidecarReady listeners are called once the sidecar answers, until they unsubscribe", async () => {
  const server = await healthServer();
  const previous = process.env.MINICPM_PORT;
  process.env.MINICPM_PORT = String(server.address().port);
  const chat = startChat();
  try {
    const seen = [];
    const off = chat.onSidecarReady(() => seen.push("a"));
    chat.onSidecarReady(() => { throw new Error("a listener that throws"); });
    chat.onSidecarReady(() => seen.push("b"));
    assert.equal(typeof off, "function");
    assert.deepEqual((await chat.ensureSidecarReady()).status, "already-running");
    assert.deepEqual(seen, ["a", "b"]);
    off();
    await chat.ensureSidecarReady();
    assert.deepEqual(seen, ["a", "b", "b"]);
  } finally {
    if (previous === undefined) delete process.env.MINICPM_PORT; else process.env.MINICPM_PORT = previous;
    chat.shutdown();
    await new Promise(resolve => server.close(resolve));
  }
});
