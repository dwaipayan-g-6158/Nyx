"use strict";

// Locks the additive edits to minicpm-chat.js that the new chat (plan A1 R5)
// depends on. The first group reads the source, the second runs the real
// initMinicpmChat against a stubbed Electron.

const test = require("node:test");
const { before, after } = require("node:test");
const http = require("node:http");
const net = require("node:net");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Module = require("node:module");

const targetPath = require.resolve("../src/minicpm-chat.js");
// minicpm-chat.js is checked out with CRLF line endings on Windows.
const source = fs.readFileSync(targetPath, "utf8").replace(/\r\n/g, "\n");

test("toggle() hands over to the new chat first when nyxUiChat is enabled", () => {
  const body = source.slice(source.indexOf("function toggle() {"));
  const firstLine = body.split("\n")[1].trim();
  assert.equal(firstLine, "if (ctx.nyxUiChat && ctx.nyxUiChat.enabled()) return ctx.nyxUiChat.toggle();");
});

test("the returned API gains getVoice, getSidecarPid and getNyxUiChatDeps", () => {
  const api = source.slice(source.lastIndexOf("return {\n    open,"));
  for (const name of ["getVoice", "getSidecarPid", "getNyxUiChatDeps"]) {
    assert.ok(api.includes(name), name);
  }
});

// -- the real thing, with Electron stubbed -----------------------------------

// Nothing here may reach a real sidecar (the owner's Nyx listens on 18765): the
// chat under test gets a port nobody listens on.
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

function anything() {
  const target = function stub() {};
  return new Proxy(target, {
    get: (_t, key) => (key === "then" || key === Symbol.toPrimitive ? undefined : anything()),
    apply: () => anything(),
    construct: () => anything(),
  });
}

function loadInit(userData) {
  const stubPath = path.join(userData, "electron-stub.js");
  fs.writeFileSync(stubPath, `
    const noop = () => {};
    const any = () => new Proxy(function () {}, { get: (_t, k) => (k === "then" ? undefined : any()), apply: () => any(), construct: () => any() });
    module.exports = {
      BrowserWindow: class { constructor() { return any(); } },
      ipcMain: { handle: noop, on: noop, removeHandler: noop, removeAllListeners: noop },
      screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
      shell: {}, Menu: {}, Notification: class { show() {} },
      powerMonitor: { on: noop, off: noop },
      safeStorage: { isEncryptionAvailable: () => false },
      app: { isPackaged: false, isReady: () => false, getPath: () => ${JSON.stringify(userData)}, getGPUInfo: async () => null },
    };`);
  const realResolve = Module._resolveFilename;
  Module._resolveFilename = function patched(request, parent, ...rest) {
    if (request === "electron") return stubPath;
    return realResolve.call(this, request, parent, ...rest);
  };
  try {
    delete require.cache[targetPath];
    return require(targetPath);
  } finally {
    Module._resolveFilename = realResolve;
  }
}

function startChat(ctxExtra = {}) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-chat-toggle-"));
  const init = loadInit(userData);
  const chat = init({
    getPetWindowBounds: () => ({ x: 100, y: 100, width: 200, height: 200 }),
    getNearestWorkArea: () => ({ x: 0, y: 0, width: 1920, height: 1040 }),
    getLang: () => "en",
    ...ctxExtra,
  });
  return { chat, userData };
}

test("toggle() calls ctx.nyxUiChat.toggle() and never touches the old bubble when enabled", () => {
  const calls = [];
  const { chat, userData } = startChat({ nyxUiChat: { enabled: () => true, toggle: () => { calls.push("toggle"); return "new"; } } });
  try {
    assert.equal(chat.toggle(), "new");
    assert.deepEqual(calls, ["toggle"]);
    assert.equal(chat.isOpen(), false);
  } finally {
    chat.shutdown();
    fs.rmSync(userData, { recursive: true, force: true });
  }
});

test("toggle() ignores ctx.nyxUiChat when it is disabled or absent", () => {
  for (const nyxUiChat of [{ enabled: () => false, toggle: () => assert.fail("must not be called") }, undefined]) {
    const { chat, userData } = startChat({ nyxUiChat });
    try {
      assert.doesNotThrow(() => chat.toggle());
    } finally {
      chat.shutdown();
      fs.rmSync(userData, { recursive: true, force: true });
    }
  }
});

test("getVoice() returns the one speech and neural pair", () => {
  const { chat, userData } = startChat();
  try {
    const voice = chat.getVoice();
    assert.equal(typeof voice.speech.speak, "function");
    assert.equal(typeof voice.speech.voices, "function");
    assert.equal(typeof voice.speech.stop, "function");
    assert.equal(typeof voice.neural.request, "function");
    assert.equal(chat.getVoice().speech, voice.speech);
    assert.equal(chat.getVoice().neural, voice.neural);
  } finally {
    chat.shutdown();
    fs.rmSync(userData, { recursive: true, force: true });
  }
});

test("getSidecarPid() is null while the sidecar is not running", () => {
  const { chat, userData } = startChat();
  try {
    assert.equal(chat.getSidecarPid(), null);
  } finally {
    chat.shutdown();
    fs.rmSync(userData, { recursive: true, force: true });
  }
});

test("getNyxUiChatDeps() offers what the chat domain needs", () => {
  const { chat, userData } = startChat();
  try {
    const deps = chat.getNyxUiChatDeps();
    assert.deepEqual(Object.keys(deps.launch).sort(), ["binary", "cwd", "python"]);
    for (const name of [
      "getChatParams", "loadAdapter", "getBubblePos", "warmup", "getVoice", "getI18n", "ensureSidecar", "getPetBounds", "stopVoice",
    ]) {
      assert.equal(typeof deps[name], "function", name);
    }
    assert.equal(typeof deps.legacy.open, "function");
    assert.equal(typeof deps.legacy.pushToTalk, "function");
    assert.deepEqual(deps.getBubblePos(), { side: "left", dx: -45, dy: 45 });
    assert.equal(typeof deps.getChatParams().temperature, "number");
    assert.equal(typeof deps.getI18n(), "object");
    assert.deepEqual(deps.getPetBounds(), { x: 100, y: 100, width: 200, height: 200 });
    assert.equal(deps.getVoice().speech, chat.getVoice().speech);
  } finally {
    chat.shutdown();
    fs.rmSync(userData, { recursive: true, force: true });
  }
});

test("getNyxUiChatDeps().loadAdapter goes through the Settings load-adapter handler against the sidecar port", async () => {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", () => {
      seen.push([req.method, req.url, body ? JSON.parse(body) : null]);
      res.setHeader("content-type", "application/json");
      res.end(req.url === "/api/health" ? JSON.stringify({ alive: true, adapter: "x.gguf", persona: "default" }) : JSON.stringify({ ok: false }));
    });
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const previous = process.env.MINICPM_PORT;
  process.env.MINICPM_PORT = String(server.address().port);
  const { chat, userData } = startChat();
  try {
    const deps = chat.getNyxUiChatDeps();
    assert.deepEqual(await deps.loadAdapter("a/neko.gguf"), { ok: false });
    assert.deepEqual(await deps.loadAdapter(null), { ok: false });
    assert.deepEqual(seen.filter(([method]) => method === "POST"), [
      ["POST", "/api/load-adapter", { path: "a/neko.gguf" }],
      ["POST", "/api/load-adapter", { path: null }],
    ]);
  } finally {
    if (previous === undefined) delete process.env.MINICPM_PORT; else process.env.MINICPM_PORT = previous;
    chat.shutdown();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(userData, { recursive: true, force: true });
  }
});
