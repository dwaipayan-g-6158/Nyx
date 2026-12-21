"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const { create, SNIP_AFTER_RING_MS } = require("../src/nyx-ui-chat");
const { registerAll } = require("../src/nyx-ui-domains");

const workArea = { x: 0, y: 0, width: 1920, height: 1040 };
const pet = { x: 1000, y: 300, width: 200, height: 200 };
const CHAT = { id: "chat-webcontents" };
const PALETTE = { id: "palette-webcontents" };
const RADIAL = { id: "radial-webcontents" };

class FakeWindow {
  constructor() {
    this.bounds = { x: 5, y: 5, width: 440, height: 380 };
    this.handlers = {};
    this.visible = true;
    this.destroyed = false;
  }
  on(name, fn) { (this.handlers[name] ||= []).push(fn); return this; }
  removeListener(name, fn) { this.handlers[name] = (this.handlers[name] || []).filter(f => f !== fn); return this; }
  emit(name) { for (const fn of [...(this.handlers[name] || [])]) fn(); }
  getBounds() { return { ...this.bounds }; }
  setBounds(b) { this.bounds = { ...b }; }
  setMinimumSize() {}
  hide() { this.visible = false; }
  showInactive() { this.visible = true; }
  isVisible() { return this.visible; }
  isDestroyed() { return this.destroyed; }
  destroy() { this.destroyed = true; this.emit("closed"); }
}

function makeHost() {
  const host = {
    holds: 0,
    win: null,
    opened: 0,
    broadcasts: [],
    surfaces: new Map([[CHAT, "chat"], [PALETTE, "palette"]]),
    open(id) {
      assert.equal(id, "chat");
      if (!host.win || host.win.destroyed) { host.win = new FakeWindow(); host.opened += 1; }
      return host.win;
    },
    isOpen: () => !!host.win && !host.win.destroyed,
    closed: [],
    close(id) { host.closed.push(id); if (host.win && (id === undefined || id === "chat")) host.win.destroy(); },
    hold() { host.holds += 1; let done = false; return () => { if (!done) { done = true; host.holds -= 1; } }; },
    broadcast(domain, event, data) { host.broadcasts.push([domain, event, data]); },
    getSurfaceForSender: (sender) => host.surfaces.get(sender) || null,
  };
  return host;
}

function makeChatHost(log) {
  const speech = {
    voices: async () => ["Zira", "David"],
    speak: async (data) => { log.push(["speak", data]); return true; },
    stop: () => log.push(["stopSpeech"]),
  };
  const neural = {
    request: async (data) => { log.push(["neural", data]); return "BASE64"; },
    close: () => {},
  };
  return {
    launch: { binary: "B.exe", python: "py", cwd: "cwd" },
    getChatParams: () => ({ temperature: 0.7, max_new_tokens: 512 }),
    loadAdapter: async (p) => { log.push(["loadAdapter", p]); return { ok: true, adapter: p }; },
    getBubblePos: () => ({ side: "left", dx: -45, dy: 45 }),
    warmup: async () => { log.push(["warmup"]); },
    ensureSidecar: async () => { log.push(["ensureSidecar"]); return { ok: true, status: "started", url: "http://127.0.0.1:18765" }; },
    getI18n: () => ({ lang: "en", strings: {} }),
    getVoice: () => ({ speech, neural }),
    getGatewayToken: () => "0123456789abcdef0123456789abcdef",
    legacy: { open: () => log.push(["legacy.open"]), pushToTalk: () => log.push(["legacy.pushToTalk"]) },
  };
}

function setup(over = {}) {
  const log = [];
  const host = over.host || makeHost();
  const powerMonitor = new EventEmitter();
  const sizes = { value: {} };
  const deps = {
    host,
    powerMonitor,
    getPrefs: () => ({ nyxUiChat: true }),
    getPetBounds: () => pet,
    getWorkAreaFor: () => workArea,
    chatHost: makeChatHost(log),
    windowFor: (sender) => (sender === CHAT ? host.win : null),
    env: {},
    platform: "win32",
    readSizes: () => sizes.value,
    writeSizes: (next) => { sizes.value = next; },
    setTimeoutFn: () => 1,
    clearTimeoutFn: () => {},
    log: () => {},
  };
  // defineProperties, not spread: a test may pass a getter (minicpmChat) that must stay lazy.
  Object.defineProperties(deps, Object.getOwnPropertyDescriptors(over.deps || {}));
  const mod = create(deps);
  // ipcMain.handle runs handlers inside an async function, so a throw is a rejection there too.
  const call = async (method, payload, sender = CHAT) => mod.handlers[method](payload, { sender });
  return { mod, call, deps, host, log, powerMonitor };
}

test("create touches nothing in deps and exposes the C14 and surface methods", () => {
  const trap = new Proxy({}, { get() { throw new Error("create read deps"); }, has() { throw new Error("create read deps"); } });
  const mod = create(trap);
  const names = [
    "open", "startVoice", "startWithDocument", "ask", "snipAndOpen",
    "takeIntent", "setMode", "hold", "ensureSidecar", "getParams", "getI18n", "voices", "speak", "stopSpeech",
    "neural", "installVoice", "readContext", "snip", "loadAdapter", "getGatewayToken", "snipSave", "snipLoad", "snipRemove", "setActive", "getActive",
  ];
  for (const name of names) assert.equal(typeof mod.handlers[name], "function", name);
  for (const name of ["enabled", "open", "openWithNote", "toggle", "startVoice", "reposition", "setPetDragging", "isOpen", "dismiss", "toggleThinking", "start", "dispose"]) {
    assert.equal(typeof mod[name], "function", name);
  }
});

test("the convention registry loads the chat domain from its file", () => {
  const domains = {};
  const registry = { registerDomain: (name, handlers) => { domains[name] = handlers; } };
  const host = makeHost();
  const result = registerAll(registry, {
    host, settingsController: {}, store: {}, app: { getVersion: () => "1" }, log: () => {},
  }, { names: ["chat"], log: (m) => { throw new Error(m); } });
  assert.equal(typeof domains.chat.open, "function");
  assert.equal(typeof result.modules.chat.toggle, "function");
});

test("the flag off leaves the old chat in charge of open and startVoice", async () => {
  const { call, host, log } = setup({ deps: { getPrefs: () => ({ nyxUiChat: false }) } });
  assert.deepEqual(await call("open", { mode: "compact" }, PALETTE), { ok: true });
  assert.deepEqual(await call("startVoice", undefined, PALETTE), { ok: true });
  assert.deepEqual(log.filter(([n]) => n.startsWith("legacy")), [["legacy.open"], ["legacy.pushToTalk"]]);
  assert.equal(host.opened, 0);
});

test("ask works while the flag is off: it opens the new chat window and queues the text", async () => {
  const { call, host, log } = setup({ deps: { getPrefs: () => ({ nyxUiChat: false }) } });
  assert.deepEqual(await call("ask", { text: "Explain this", source: "palette" }, PALETTE), { ok: true });
  assert.equal(host.opened, 1);
  assert.deepEqual(await call("takeIntent"), { mode: "conversation", ask: "Explain this" });
  assert.deepEqual(log.filter(([n]) => n.startsWith("legacy")), []);
  await assert.rejects(call("ask", { text: "  " }, PALETTE), /text/i);
});

test("startWithDocument works while the flag is off: it opens the new chat window with the document", async () => {
  const file = path.resolve("docs", "notes.md");
  const { call, host, log } = setup({
    deps: { getPrefs: () => ({ nyxUiChat: false }), readDocumentFile: async () => "# Notes\nhello" },
  });
  assert.deepEqual(await call("startWithDocument", { paths: [file], action: "risks" }, PALETTE), { ok: true, name: "notes.md", truncated: false });
  assert.equal(host.opened, 1);
  assert.deepEqual(await call("takeIntent"), {
    mode: "conversation",
    document: { name: "notes.md", text: "# Notes\nhello", action: "risks", truncated: false },
  });
  assert.deepEqual(log.filter(([n]) => n.startsWith("legacy")), []);
});

test("with the flag off, toggle still goes to the old chat while an ask window is open", async () => {
  const { mod, call, host, log } = setup({ deps: { getPrefs: () => ({ nyxUiChat: false }), readDocumentFile: async () => "x" } });
  await call("ask", { text: "hi" }, PALETTE);
  assert.equal(host.opened, 1);
  mod.toggle();
  assert.deepEqual(log, [["legacy.open"]]);
  assert.equal(host.win.destroyed, false);
});

test("the flag comes from the nyxUiChat pref, from NYX_DEV with NYX_UI_CHAT, or from an enabled() override", () => {
  assert.equal(setup({ deps: { getPrefs: () => ({ nyxUiChat: true }) } }).mod.enabled(), true);
  assert.equal(setup({ deps: { getPrefs: () => ({ nyxUiChat: false }) } }).mod.enabled(), false);
  assert.equal(setup({ deps: { getPrefs: () => ({}), env: { NYX_DEV: "1", NYX_UI_CHAT: "1" } } }).mod.enabled(), true);
  assert.equal(setup({ deps: { getPrefs: () => ({}), env: { NYX_UI_CHAT: "1" } } }).mod.enabled(), false);
  assert.equal(setup({ deps: { getPrefs: () => ({}), env: { NYX_DEV: "1" } } }).mod.enabled(), false);
  assert.equal(setup({ deps: { getPrefs: () => { throw new Error("no snapshot yet"); } } }).mod.enabled(), false);
  assert.equal(setup({ deps: { enabled: () => true, getPrefs: () => ({ nyxUiChat: false }) } }).mod.enabled(), true);
});

test("the chat host is read late from minicpmChat.getNyxUiChatDeps()", async () => {
  const log = [];
  let chat = null;
  const { call } = setup({ deps: { chatHost: undefined, get minicpmChat() { return chat; } } });
  await assert.rejects(call("getParams"), /not ready/i);
  chat = { getNyxUiChatDeps: () => makeChatHost(log) };
  assert.deepEqual((await call("getParams")).temperature, 0.7);
});

test("open shows the window and queues the mode as the renderer's first intent", async () => {
  const { call, host } = setup();
  assert.deepEqual(await call("open", { mode: "workspace" }, PALETTE), { ok: true });
  assert.equal(host.opened, 1);
  assert.deepEqual(host.win.bounds.width, 960);
  assert.deepEqual(await call("takeIntent"), { mode: "workspace" });
  assert.equal(await call("takeIntent"), null);
});

test("opening the chat window calls deps.onChatOpen, read late", async () => {
  const calls = [];
  const { call, host, deps } = setup();
  await call("open", { mode: "compact" }, PALETTE);
  assert.equal(host.opened, 1);
  deps.onChatOpen = () => calls.push("onChatOpen");
  await call("open", { mode: "compact" }, PALETTE);
  assert.deepEqual(calls, ["onChatOpen"]);
});

test("open rejects an unknown mode", async () => {
  const { call } = setup();
  await assert.rejects(call("open", { mode: "huge" }, PALETTE), /mode/i);
});

test("startVoice opens with the voice intent", async () => {
  const { call } = setup();
  assert.deepEqual(await call("startVoice", undefined, PALETTE), { ok: true });
  assert.deepEqual(await call("takeIntent"), { mode: "compact", voice: true });
});

test("ask({ text }) pushes a conversation intent with that text", async () => {
  const { call } = setup();
  assert.deepEqual(await call("ask", { text: "Explain this" }, PALETTE), { ok: true });
  assert.deepEqual(await call("takeIntent"), { mode: "conversation", ask: "Explain this" });
});

test("ask validates and bounds its input", async () => {
  const { call, host } = setup();
  await assert.rejects(call("ask", { text: "   " }, PALETTE), /text/i);
  await assert.rejects(call("ask", undefined, PALETTE), /text/i);
  await assert.rejects(call("ask", { text: 5 }, PALETTE), /text/i);
  await assert.rejects(call("ask", { text: "hi", source: 5 }, PALETTE), /source/i);
  assert.deepEqual(await call("ask", { text: "hi", source: "a-new-caller" }, PALETTE), { ok: true });
  await call("takeIntent");
  await call("ask", { text: "x".repeat(9000), source: "snip" }, PALETTE);
  assert.equal(host.broadcasts.at(-1)[2].ask.length, 8000);
});

test("startWithDocument reads the file and queues it with its action", async () => {
  const read = [];
  const file = path.resolve("docs", "notes.md");
  const { call } = setup({ deps: { readDocumentFile: async (p, launch) => { read.push([p, launch]); return "# Notes\nhello"; } } });
  assert.deepEqual(await call("startWithDocument", { paths: [file], action: "summarize" }, PALETTE), { ok: true, name: "notes.md", truncated: false });
  assert.deepEqual(read, [[file, { binary: "B.exe", python: "py", cwd: "cwd" }]]);
  assert.deepEqual(await call("takeIntent"), {
    mode: "conversation",
    document: { name: "notes.md", text: "# Notes\nhello", action: "summarize", truncated: false },
  });
});

test("startWithDocument reads an image through the host OCR and queues the recognised text as the document", async () => {
  const { readDocumentFile: realRead } = require("../src/nyx-ui-chat-docs");
  const file = path.resolve("shots", "invoice.PNG");
  const seen = [];
  const io = {
    stat: async () => ({ size: 2048, isFile: () => true }),
    execute: async (exe, args, options) => { seen.push({ exe, args, options }); return { stdout: "Invoice 42\r\nTotal 10\r\n" }; },
  };
  const { call, host } = setup({ deps: { readDocumentFile: (p, launch) => realRead(p, launch, io) } });
  const out = await call("startWithDocument", { paths: [file], action: "extract" }, PALETTE);
  assert.deepEqual(out, { ok: true, name: "invoice.PNG", truncated: false });
  assert.equal(seen.length, 1);
  assert.match(seen[0].exe, /powershell\.exe$/i);
  assert.equal(seen[0].options.env.NYX_OCR_PATH, file);
  assert.equal(seen[0].args.some((a) => a.includes(file)), false);
  assert.deepEqual(await call("takeIntent"), {
    mode: "conversation",
    document: { name: "invoice.PNG", text: "Invoice 42\r\nTotal 10", action: "extract", truncated: false },
  });
  assert.equal(host.opened, 1);
});

test("startWithDocument says so when OCR finds no text in an image", async () => {
  const { readDocumentFile: realRead } = require("../src/nyx-ui-chat-docs");
  const io = { stat: async () => ({ size: 10, isFile: () => true }), execute: async () => ({ stdout: "\r\n" }) };
  const { call, host } = setup({ deps: { readDocumentFile: (p, launch) => realRead(p, launch, io) } });
  await assert.rejects(call("startWithDocument", { paths: [path.resolve("blank.jpg")], action: "extract" }, PALETTE), /no readable text found in blank\.jpg/i);
  assert.equal(host.opened, 0);
});

test("startWithDocument joins several files, names them and flags a cut", async () => {
  const a = path.resolve("a.pdf");
  const b = path.resolve("b.pdf");
  const texts = { [a]: "alpha", [b]: "x".repeat(50000) };
  const { call } = setup({ deps: { readDocumentFile: async (p) => texts[p] } });
  const out = await call("startWithDocument", { paths: [a, b], action: "risks" }, PALETTE);
  assert.equal(out.ok, true);
  assert.equal(out.truncated, true);
  const { document } = await call("takeIntent");
  assert.equal(document.name, "a.pdf, b.pdf");
  assert.equal(document.action, "risks");
  assert.equal(document.truncated, true);
  assert.ok(document.text.startsWith("[a.pdf]\nalpha\n\n[b.pdf]\n"));
  assert.ok(document.text.length <= 50000);
});

test("startWithDocument refuses a document with no text in it", async () => {
  const { call, host } = setup({ deps: { readDocumentFile: async () => "  \n" } });
  await assert.rejects(call("startWithDocument", { paths: [path.resolve("scan.pdf")], action: "summarize" }, PALETTE), /no readable text/i);
  assert.equal(host.opened, 0);
});

test("startWithDocument reads at most eight files and says so", async () => {
  const files = Array.from({ length: 10 }, (_, i) => path.resolve("f" + i + ".txt"));
  const seen = [];
  const { call } = setup({ deps: { readDocumentFile: async (p) => { seen.push(p); return "t"; } } });
  const out = await call("startWithDocument", { paths: files, action: "summarize" }, PALETTE);
  assert.equal(seen.length, 8);
  assert.equal(out.truncated, true);
});

test("startWithDocument rejects an unknown action, a bad path list and a failed read", async () => {
  const file = path.resolve("notes.md");
  const { call, host } = setup({ deps: { readDocumentFile: async () => { throw new Error("Nyx reads files under 10 MB"); } } });
  await assert.rejects(call("startWithDocument", { paths: [file], action: "nope" }, PALETTE), /action/i);
  await assert.rejects(call("startWithDocument", { paths: [], action: "summarize" }, PALETTE), /paths/i);
  await assert.rejects(call("startWithDocument", { paths: "a.md", action: "summarize" }, PALETTE), /paths/i);
  await assert.rejects(call("startWithDocument", { paths: [file], action: "summarize" }, PALETTE), /10 MB/);
  assert.equal(host.opened, 0);
});

test("getParams adds the context window from MINICPM_CTX", async () => {
  assert.equal((await setup({ deps: { env: { MINICPM_CTX: "8192" } } }).call("getParams")).ctxWindowTokens, 8192);
  assert.equal((await setup().call("getParams")).ctxWindowTokens, 4096);
  assert.equal((await setup({ deps: { env: { MINICPM_CTX: "oops" } } }).call("getParams")).ctxWindowTokens, 4096);
  assert.equal((await setup().call("getParams")).temperature, 0.7);
});

test("getParams follows the engine profile: Performance applies an 8192 window, Balanced goes back to 4096", async () => {
  const { createRuntimeApplier } = require("../src/nyx-runtime-apply");
  const env = {};
  const prefs = { nyxProfile: "balanced" };
  const applier = createRuntimeApplier({
    env,
    platform: "win32",
    settingsController: { getSnapshot: () => prefs, applyUpdate: async (key, value) => { prefs[key] = value; return { status: "ok" }; } },
    getHardware: () => ({ ramGb: 16, cores: 8, hasVulkan: false }),
    isSidecarRunning: async () => false,
    restartSidecar: async () => ({ ok: true }),
    engine: { noteRuntimeChanged() {} },
  });
  const { call } = setup({ deps: { env } });
  assert.equal((await call("getParams")).ctxWindowTokens, 4096);
  await applier.applyProfile({ profile: "performance", restart: false });
  assert.equal(env.MINICPM_CTX, "8192");
  assert.equal((await call("getParams")).ctxWindowTokens, 8192);
  await applier.applyProfile({ profile: "balanced", restart: false });
  assert.equal((await call("getParams")).ctxWindowTokens, 4096);
});

test("surface-only methods reject any sender that is not the chat window", async () => {
  const { call, log } = setup();
  const surfaceOnly = [
    ["takeIntent"], ["setMode", { mode: "compact" }], ["hold", { busy: true }], ["ensureSidecar"], ["getParams"], ["getI18n"],
    ["voices"], ["speak", { text: "a" }], ["stopSpeech"], ["neural", { text: "a" }], ["installVoice"],
    ["readContext", { kind: "file" }], ["loadAdapter", { path: null }],
  ];
  for (const [method, payload] of surfaceOnly) {
    await assert.rejects(call(method, payload, PALETTE), /chat window required/i, method);
    await assert.rejects(call(method, payload, { id: "stranger" }), /chat window required/i, method);
  }
  assert.deepEqual(log, []);
});

test("takeIntent from the palette cannot steal the chat window's intent", async () => {
  const { call } = setup();
  await call("ask", { text: "keep me" }, PALETTE);
  await assert.rejects(call("takeIntent", undefined, PALETTE));
  assert.deepEqual(await call("takeIntent"), { mode: "conversation", ask: "keep me" });
});

test("setMode accepts a mode or { mode } and returns the size", async () => {
  const { call, host } = setup();
  await call("open", { mode: "compact" }, PALETTE);
  assert.deepEqual(await call("setMode", { mode: "workspace" }), { width: 960, height: 680 });
  assert.deepEqual(await call("setMode", "conversation"), { width: 560, height: 620 });
  assert.equal(host.win.bounds.height, 620);
  await assert.rejects(call("setMode", { mode: "wide" }), /mode/i);
});

test("hold({ busy }) keeps the window alive and releases it", async () => {
  const { call, host } = setup();
  await call("open", {}, PALETTE);
  await call("hold", { busy: true });
  await call("hold", { busy: true });
  assert.equal(host.holds, 1);
  await call("hold", { busy: false });
  assert.equal(host.holds, 0);
});

test("ensureSidecar, getI18n, loadAdapter and warmup go to the chat host", async () => {
  const { call, log } = setup();
  assert.deepEqual(await call("ensureSidecar"), { ok: true, status: "started", url: "http://127.0.0.1:18765" });
  assert.deepEqual(await call("getI18n"), { lang: "en", strings: {} });
  assert.deepEqual(await call("loadAdapter", { path: "a/neko.gguf" }), { ok: true, adapter: "a/neko.gguf" });
  await call("loadAdapter", { path: null });
  await call("loadAdapter");
  assert.deepEqual(log.filter(([n]) => n === "loadAdapter"), [["loadAdapter", "a/neko.gguf"], ["loadAdapter", null], ["loadAdapter", null]]);
  await assert.rejects(call("loadAdapter", { path: 7 }), /path/i);
});

test("loadAdapter always answers with an object, even when the engine did not", async () => {
  const chatHost = makeChatHost([]);
  chatHost.loadAdapter = async () => null;
  const { call } = setup({ deps: { chatHost } });
  assert.deepEqual(await call("loadAdapter", { path: "a.gguf" }), { ok: false, error: "The engine did not answer" });
});

test("a chat window the host opened by itself is adopted by the first chat-only call", async () => {
  const { call, host } = setup();
  host.open("chat"); // --nyx-open=ui:chat or app.openSurface({ id: "chat" })
  assert.equal(await call("takeIntent"), null);
  assert.equal(host.win.bounds.width, 440);
  assert.equal(host.win.bounds.x, 597);
  await call("hold", { busy: true });
  assert.equal(host.holds, 1);
  assert.deepEqual(await call("setMode", { mode: "workspace" }), { width: 960, height: 680 });
  assert.equal(host.win.bounds.width, 960);
  await call("ask", { text: "later" }, PALETTE);
  assert.deepEqual(host.broadcasts, [["chat", "intent", { mode: "conversation", ask: "later" }]]);
  assert.equal(await call("takeIntent"), null);
});

test("ensureSidecar falls back to warmup when the host has no ensureSidecar", async () => {
  const log = [];
  const chatHost = makeChatHost(log);
  delete chatHost.ensureSidecar;
  const { call } = setup({ deps: { chatHost } });
  assert.deepEqual(await call("ensureSidecar"), { ok: true });
  assert.deepEqual(log, [["warmup"]]);
});

test("voice methods use the one speech and neural pair from getVoice()", async () => {
  const { call, log } = setup();
  assert.deepEqual(await call("voices"), ["Zira", "David"]);
  assert.equal(await call("speak", { text: "hello", voice: "Zira", rate: 1 }), true);
  assert.equal(await call("neural", { text: "hello", voice: "af_heart", rate: 1 }), "BASE64");
  assert.equal(await call("installVoice"), "BASE64");
  await call("stopSpeech");
  assert.deepEqual(log, [
    ["speak", { text: "hello", voice: "Zira", rate: 1 }],
    ["neural", { text: "hello", voice: "af_heart", rate: 1 }],
    ["neural", { install: true }],
    ["stopSpeech"],
  ]);
});

test("readContext reads a file or a snip, holding the window during the dialog", async () => {
  const calls = [];
  const parent = { id: "chat-window" };
  let holdsDuring = null;
  const harness = setup({
    deps: {
      windowFor: (sender) => (sender === CHAT ? parent : null),
      tools: {
        readDocument: async (...args) => { calls.push(["readDocument", ...args]); holdsDuring = harness.host.holds; return "file text"; },
        readSnip: async () => "snip text",
      },
    },
  });
  await harness.call("open", {}, PALETTE);
  assert.equal(await harness.call("readContext", { kind: "file" }), "file text");
  assert.deepEqual(calls, [["readDocument", parent, "B.exe", "py", "cwd"]]);
  assert.equal(holdsDuring, 1);
  assert.equal(harness.host.holds, 0);
  assert.equal(await harness.call("readContext", { kind: "snip" }), "snip text");
  await assert.rejects(harness.call("readContext", { kind: "camera" }), /unsupported/i);
  await assert.rejects(harness.call("readContext"), /unsupported/i);
});

test("a snip is Windows only", async () => {
  const { call } = setup({ deps: { platform: "linux", tools: { readSnip: async () => "x", readDocument: async () => null } } });
  await assert.rejects(call("readContext", { kind: "snip" }), /unsupported/i);
});

function fakeSnips() {
  const kept = new Map();
  const calls = [];
  return {
    calls,
    save: (id, snip) => { calls.push(["save", id]); if (id === "bad") throw new Error("invalid conversation id"); kept.set(id, snip); },
    load: (id) => { calls.push(["load", id]); return kept.get(id) || null; },
    remove: (id) => { calls.push(["remove", id]); kept.delete(id); },
    sweep: () => { calls.push(["sweep"]); return []; },
  };
}

test("snipSave, snipLoad and snipRemove keep a conversation's snip through the host store", async () => {
  const snips = fakeSnips();
  const { call } = setup({ deps: { snips } });
  const snip = { text: "t", thumb: "data:image/png;base64,AA==", image: { mediaType: "image/png", data: "AAAA", width: 1, height: 1 } };
  assert.deepEqual(await call("snipSave", { id: "c-1", snip }), { ok: true });
  assert.deepEqual(await call("snipLoad", { id: "c-1" }), snip);
  assert.equal(await call("snipLoad", { id: "c-2" }), null);
  assert.deepEqual(await call("snipRemove", { id: "c-1" }), { ok: true });
  assert.equal(await call("snipLoad", { id: "c-1" }), null);
});

test("the snip methods are callable only from the chat window", async () => {
  const snips = fakeSnips();
  const { call } = setup({ deps: { snips } });
  for (const method of ["snipSave", "snipLoad", "snipRemove"]) {
    await assert.rejects(call(method, { id: "c-1", snip: {} }, PALETTE), /chat window/i, method);
    await assert.rejects(call(method, { id: "c-1", snip: {} }, { id: "stranger" }), /chat window/i, method);
  }
  assert.deepEqual(snips.calls, []);
});

test("a snip the store refuses rejects, and without a snip store the methods say so", async () => {
  await assert.rejects(setup({ deps: { snips: fakeSnips() } }).call("snipSave", { id: "bad", snip: {} }), /invalid conversation id/);
  await assert.rejects(setup().call("snipLoad", { id: "c-1" }), /not available/i);
});

test("start sweeps expired snips once and then every six hours, and dispose stops it", () => {
  const snips = fakeSnips();
  const timers = [];
  const { mod } = setup({ deps: { snips, setIntervalFn: (fn, ms) => { const t = { fn, ms, cleared: false, unref() {} }; timers.push(t); return t; }, clearIntervalFn: (t) => { t.cleared = true; } } });
  mod.start();
  assert.deepEqual(snips.calls, [["sweep"]]);
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 6 * 60 * 60 * 1000);
  timers[0].fn();
  assert.deepEqual(snips.calls, [["sweep"], ["sweep"]]);
  mod.start();
  assert.equal(timers.length, 1, "a second start adds no second timer");
  mod.dispose();
  assert.equal(timers[0].cleared, true);
});

test("getActive says which saved chat was used last and when, and a new chat or a delete clears it", async () => {
  let at = 1_000_000;
  const { call } = setup({ deps: { nowFn: () => at } });
  assert.equal(await call("getActive"), null);
  assert.deepEqual(await call("setActive", { id: "c-1" }), { ok: true });
  assert.deepEqual(await call("getActive"), { id: "c-1", at: 1_000_000 });
  at += 5000;
  await call("setActive", { id: "c-2" });
  assert.deepEqual(await call("getActive"), { id: "c-2", at: 1_005_000 });
  await call("setActive", { id: null });
  assert.equal(await call("getActive"), null);
});

test("setActive refuses anything that is not a conversation id or null, and both are chat-window only", async () => {
  const { call } = setup();
  for (const id of [undefined, 7, {}, "../x", "", "x".repeat(101)]) await assert.rejects(call("setActive", { id }), /invalid/i, String(id));
  await assert.rejects(call("setActive", { id: "c-1" }, PALETTE), /chat window/i);
  await assert.rejects(call("getActive", undefined, PALETTE), /chat window/i);
});

test("a sweep that throws never stops start", () => {
  const snips = { ...fakeSnips(), sweep: () => { throw new Error("disk"); } };
  const { mod } = setup({ deps: { snips, setIntervalFn: () => ({ unref() {} }), clearIntervalFn: () => {} } });
  assert.doesNotThrow(() => mod.start());
});

function snipHarness(runSnip, over = {}) {
  const win = { focused: 0, destroyed: false, isDestroyed() { return this.destroyed; }, focus() { this.focused += 1; } };
  const harness = setup({ deps: { windowFor: (sender) => (sender === CHAT ? win : null), runSnip, ...over } });
  return { ...harness, win };
}

test("snip is callable only from the chat window", async () => {
  let ran = 0;
  const { call } = snipHarness(async () => { ran += 1; return { ok: true }; });
  await assert.rejects(call("snip", undefined, PALETTE), /chat window/i);
  await assert.rejects(call("snip", undefined, { id: "stranger" }), /chat window/i);
  assert.equal(ran, 0);
});

test("snip on a non-Windows platform returns { ok: false, reason: \"unsupported\" } without running", async () => {
  let ran = 0;
  const { call, host, win } = snipHarness(async () => { ran += 1; return { ok: true }; }, { platform: "linux" });
  assert.deepEqual(await call("snip"), { ok: false, reason: "unsupported" });
  assert.equal(ran, 0);
  assert.equal(host.holds, 0);
  assert.equal(win.focused, 0);
});

test("snip holds the chat window while running and releases the hold on success, cancel and error", async () => {
  const outcomes = [
    ["success", async () => ({ ok: true, text: "t", thumb: "data:image/png;base64,x" })],
    ["cancel", async () => ({ ok: false, reason: "cancelled" })],
    ["error", async () => ({ ok: false, reason: "error", message: "no OCR language" })],
    ["a throw", async () => { throw new Error("capture exploded"); }],
  ];
  for (const [name, outcome] of outcomes) {
    let holdsDuring = null;
    const harness = snipHarness(async () => { holdsDuring = harness.host.holds; return outcome(); });
    const result = await harness.call("snip");
    assert.equal(holdsDuring, 1, name);
    assert.equal(harness.host.holds, 0, name);
    if (name === "a throw") assert.deepEqual(result, { ok: false, reason: "error", message: "capture exploded" });
  }
});

test("snip refocuses the chat window after it finishes", async () => {
  const order = [];
  const harness = snipHarness(async () => { order.push("run"); return { ok: false, reason: "cancelled" }; });
  harness.win.focus = () => { order.push("focus"); };
  await harness.call("snip");
  assert.deepEqual(order, ["run", "focus"]);
});

test("snip refocuses the chat window after a throw and leaves a closed window alone", async () => {
  const failing = snipHarness(async () => { throw new Error("x"); });
  await failing.call("snip");
  assert.equal(failing.win.focused, 1);
  const closing = snipHarness(async () => { closing.win.destroyed = true; return { ok: false, reason: "cancelled" }; });
  await closing.call("snip");
  assert.equal(closing.win.focused, 0);
});

test("snip returns the runner's result unchanged", async () => {
  const result = {
    ok: true, text: "Build failed", thumb: "data:image/png;base64,AAAA",
    image: { mediaType: "image/png", data: "BBBB", width: 100, height: 60 },
  };
  const { call } = snipHarness(async () => result);
  assert.equal(await call("snip"), result);
  const busy = snipHarness(async () => ({ ok: false, reason: "busy" }));
  assert.deepEqual(await busy.call("snip"), { ok: false, reason: "busy" });
});

test("start listens for suspend and lock-screen and sends chat:pause once each; dispose stops listening", async () => {
  const { mod, call, host, powerMonitor } = setup();
  await call("open", {}, PALETTE);
  assert.equal(powerMonitor.listenerCount("suspend"), 0);
  mod.start();
  assert.equal(powerMonitor.listenerCount("suspend"), 1);
  powerMonitor.emit("suspend");
  assert.deepEqual(host.broadcasts, [["chat", "pause", undefined]]);
  powerMonitor.emit("lock-screen");
  assert.equal(host.broadcasts.length, 2);
  mod.dispose();
  assert.equal(powerMonitor.listenerCount("suspend"), 0);
  assert.equal(powerMonitor.listenerCount("lock-screen"), 0);
  powerMonitor.emit("suspend");
  assert.equal(host.broadcasts.length, 2);
});

test("an intent for a window that already loaded goes out as chat:intent", async () => {
  const { call, host } = setup();
  await call("open", { mode: "compact" }, PALETTE);
  await call("takeIntent");
  await call("ask", { text: "Again" }, PALETTE);
  assert.deepEqual(host.broadcasts, [["chat", "intent", { mode: "conversation", ask: "Again" }]]);
});

test("toggle, dismiss, isOpen and toggleThinking drive the window", async () => {
  const { mod, host } = setup();
  assert.equal(mod.isOpen(), false);
  mod.toggle();
  assert.equal(mod.isOpen(), true);
  mod.toggleThinking();
  assert.deepEqual(host.broadcasts.at(-1).slice(0, 2), ["chat", "toggleThinking"]);
  mod.dismiss();
  assert.equal(mod.isOpen(), false);
});

test("stopSpeech and closing the window use the host's stopVoice, which also resets the pet's voice state", async () => {
  const log = [];
  const chatHost = makeChatHost(log);
  chatHost.stopVoice = () => log.push(["stopVoice"]);
  const { call, host } = setup({ deps: { chatHost } });
  await call("open", {}, PALETTE);
  await call("stopSpeech");
  host.win.destroy();
  assert.deepEqual(log, [["stopVoice"], ["stopVoice"]]);
});

test("closing the chat window stops Windows speech", async () => {
  const { call, host, log } = setup();
  await call("open", {}, PALETTE);
  host.win.destroy();
  assert.deepEqual(log, [["stopSpeech"]]);
});

test("with the flag off the pet helpers do nothing and toggle falls back to the old chat", () => {
  const { mod, host, log } = setup({ deps: { getPrefs: () => ({ nyxUiChat: false }) } });
  mod.reposition();
  mod.setPetDragging(true);
  assert.equal(mod.isOpen(), false);
  mod.toggle();
  assert.deepEqual(log, [["legacy.open"]]);
  assert.equal(host.opened, 0);
});

// ---- language, persona and narration pushes ----

function fakeController() {
  const ctl = {
    listeners: {},
    subscribeKey(key, fn) {
      (ctl.listeners[key] ||= []).push(fn);
      return () => { ctl.listeners[key] = ctl.listeners[key].filter(f => f !== fn); };
    },
    // Like the real controller, subscribers get the new value and the new snapshot.
    change(key, value) { for (const fn of [...(ctl.listeners[key] || [])]) fn(value, ctl.getSnapshot ? ctl.getSnapshot() : {}); },
    count: () => Object.values(ctl.listeners).reduce((n, list) => n + list.length, 0),
  };
  return ctl;
}

test("a language change is pushed to the open chat as chat:lang, and dispose stops it", () => {
  const settingsController = fakeController();
  const { mod, host } = setup({ deps: { settingsController } });
  mod.start();
  mod.start();
  assert.equal(settingsController.listeners.lang.length, 1, "started once");
  settingsController.change("lang", "ko");
  assert.deepEqual(host.broadcasts, [["chat", "lang", undefined]]);
  mod.dispose();
  assert.equal(settingsController.count(), 0);
  settingsController.change("lang", "ja");
  assert.equal(host.broadcasts.length, 1);
});

test("a personality change in Settings is pushed as chat:persona that clears the history", () => {
  const settingsController = fakeController();
  const { mod, host } = setup({ deps: { settingsController } });
  mod.start();
  settingsController.change("nyxPersonality", "professional");
  settingsController.change("nyxPersonalityCustom", "Be brief");
  assert.deepEqual(host.broadcasts, [
    ["chat", "persona", { source: "personality", resetHistory: true }],
    ["chat", "persona", { source: "personality", resetHistory: true }],
  ]);
});

test("a custom personality text only counts while the personality is custom, and one save is one push", () => {
  const settingsController = fakeController();
  let snap = { nyxPersonality: "professional", nyxPersonalityCustom: "" };
  settingsController.getSnapshot = () => snap;
  const { mod, host } = setup({ deps: { settingsController } });
  mod.start();
  const change = (key, next) => { snap = { ...snap, ...next }; settingsController.change(key, snap[key]); };
  change("nyxPersonalityCustom", { nyxPersonalityCustom: "Be brief" });
  assert.deepEqual(host.broadcasts, [], "text edited while another personality is active");
  // One Save in Settings writes both keys: a single push, not one per key.
  snap = { ...snap, nyxPersonality: "custom" };
  settingsController.change("nyxPersonality", "custom");
  settingsController.change("nyxPersonalityCustom", "Be brief");
  assert.equal(host.broadcasts.length, 1);
  assert.deepEqual(host.broadcasts[0], ["chat", "persona", { source: "personality", resetHistory: true }]);
  change("nyxPersonalityCustom", { nyxPersonalityCustom: "Be brief  " });
  assert.equal(host.broadcasts.length, 1, "trailing spaces are not a new personality");
  change("nyxPersonalityCustom", { nyxPersonalityCustom: "Be playful" });
  assert.equal(host.broadcasts.length, 2);
  change("nyxPersonality", { nyxPersonality: "companion" });
  assert.equal(host.broadcasts.length, 3);
});

test("start works without a settings controller and without a power monitor", () => {
  const { mod } = setup({ deps: { powerMonitor: null } });
  assert.doesNotThrow(() => mod.start());
  assert.doesNotThrow(() => mod.dispose());
});

test("personaChanged pushes the adapter swap, except while the chat is swapping the adapter itself", async () => {
  const log = [];
  const chatHost = makeChatHost(log);
  const { mod, call, host } = setup({ deps: { chatHost } });
  assert.equal(mod.personaChanged({ text: "Switched to LoRA \u00b7 neko. Chat history cleared.", resetHistory: true }), true);
  assert.deepEqual(host.broadcasts.at(-1), ["chat", "persona", { source: "adapter", resetHistory: true, text: "Switched to LoRA \u00b7 neko. Chat history cleared." }]);
  assert.equal(mod.personaChanged({ text: "Already using the base model.", resetHistory: false }), true);
  assert.deepEqual(host.broadcasts.at(-1)[2], { source: "adapter", resetHistory: false, text: "Already using the base model." });

  // The same Settings handler runs for the chat's own "switch to neko": no echo into the chat.
  host.broadcasts.length = 0;
  chatHost.loadAdapter = async (p) => {
    mod.personaChanged({ text: "Switched", resetHistory: true });
    return { ok: true, adapter: p };
  };
  await call("loadAdapter", { path: "a/neko.gguf" });
  assert.deepEqual(host.broadcasts, []);
  mod.personaChanged({ resetHistory: true });
  assert.equal(host.broadcasts.length, 1, "pushes again once the chat's own swap is over");
  chatHost.loadAdapter = async () => { throw new Error("engine down"); };
  await assert.rejects(call("loadAdapter", { path: "x" }), /engine down/);
  mod.personaChanged({ resetHistory: true });
  assert.equal(host.broadcasts.length, 2, "a failed swap releases the guard too");
});

function narrationSetup(over = {}) {
  const toasts = [];
  const clock = { at: 1_000_000 };
  const out = setup({ deps: { notify: (toast) => toasts.push(toast), now: () => clock.at, ...over } });
  return { ...out, toasts, clock };
}

test("narration goes to the open chat window as chat:narration and shows no notification", () => {
  const { mod, host, toasts } = narrationSetup();
  mod.toggle();
  assert.equal(mod.narrate({ text: "Claude finished the build" }), true);
  assert.deepEqual(host.broadcasts.at(-1), ["chat", "narration", { text: "Claude finished the build" }]);
  assert.deepEqual(toasts, []);
});

test("narration while the chat is closed is a quiet notification, never a window that takes focus", () => {
  const { mod, host, toasts, log } = narrationSetup();
  assert.equal(mod.isOpen(), false);
  assert.equal(mod.narrate({ text: "  Claude  needs\nyour answer  " }), true);
  assert.equal(host.opened, 0, "the chat window stays closed");
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].title, "Nyx");
  assert.equal(toasts[0].body, "Claude needs your answer");
  assert.deepEqual(host.broadcasts, []);
  // Clicking the notification is the owner's own action, so only then does the chat open.
  toasts[0].onClick();
  assert.equal(host.opened, 1);
  assert.equal(mod.isOpen(), true);
  assert.deepEqual(log.filter(([n]) => n.startsWith("legacy")), []);
});

test("clicking the narration toast, with the chat window closed, opens compact chat with the narration line as the note", async () => {
  const { mod, host, toasts, call } = narrationSetup();
  assert.equal(mod.narrate({ text: "  Claude  needs\nyour answer  " }), true);
  toasts[0].onClick();
  assert.equal(host.opened, 1);
  assert.deepEqual(await call("takeIntent"), { mode: "compact", note: "Claude needs your answer" });
});

test("clicking the narration toast after the chat was opened in a larger mode keeps that mode and carries the note", async () => {
  const { mod, host, toasts, call } = narrationSetup();
  assert.equal(mod.narrate({ text: "Claude finished" }), true);
  mod.open({ mode: "workspace" });
  await call("takeIntent");
  assert.equal(host.win.bounds.width, 960, "workspace size");
  toasts[0].onClick();
  assert.equal(host.opened, 1, "the open window is reused");
  assert.deepEqual(host.broadcasts.at(-1), ["chat", "intent", { mode: "workspace", note: "Claude finished" }]);
  assert.equal(host.win.bounds.width, 960, "not shrunk to compact");
});

test("openWithNote opens a closed chat in compact mode with the note", async () => {
  const { mod, host, call } = setup();
  mod.openWithNote("Reminder: call Ana");
  assert.equal(host.opened, 1);
  assert.deepEqual(await call("takeIntent"), { mode: "compact", note: "Reminder: call Ana" });
});

test("openWithNote on an open chat sends only the note and keeps its mode", async () => {
  const { mod, host, call } = setup();
  mod.open({ mode: "conversation" });
  await call("takeIntent");
  mod.openWithNote("Reminder: call Ana");
  assert.deepEqual(host.broadcasts.at(-1), ["chat", "intent", { mode: "conversation", note: "Reminder: call Ana" }]);
  assert.equal(host.win.bounds.width, 560, "still the conversation size");
});

test("openWithNote with the flag off hands over to the old chat", () => {
  const { mod, host, log } = setup({ deps: { getPrefs: () => ({ nyxUiChat: false }) } });
  mod.openWithNote("Reminder: call Ana");
  assert.equal(host.opened, 0);
  assert.deepEqual(log.filter(([n]) => n.startsWith("legacy")), [["legacy.open"]]);
});

test("a narration toast clicked after the chat was opened and closed again still carries its note", async () => {
  const { mod, host, toasts, call } = narrationSetup();
  mod.toggle();
  await call("takeIntent");
  host.win.destroy();
  assert.equal(mod.narrate({ text: "Claude finished" }), true);
  toasts[0].onClick();
  assert.equal(host.opened, 2, "a fresh window");
  assert.deepEqual(await call("takeIntent"), { mode: "compact", note: "Claude finished" });
});

test("closed-chat narration is throttled, de-duplicated, bounded and ignored when empty or with the flag off", () => {
  const { mod, toasts, clock } = narrationSetup();
  assert.equal(mod.narrate({ text: "one" }), true);
  clock.at += 1000;
  assert.equal(mod.narrate({ text: "two" }), false, "inside the 5 s gap");
  clock.at += 5000;
  assert.equal(mod.narrate({ text: "one" }), false, "same text within a minute");
  assert.equal(mod.narrate({ text: "three" }), true);
  clock.at += 6000;
  assert.equal(mod.narrate({ text: "x".repeat(500) }), true);
  assert.equal(toasts.at(-1).body.length, 200);
  for (const bad of [undefined, null, {}, { text: "" }, { text: "   " }, { text: 5 }]) {
    clock.at += 10_000;
    assert.equal(mod.narrate(bad), false);
  }
  assert.equal(toasts.length, 3);
  const off = narrationSetup({ getPrefs: () => ({ nyxUiChat: false }) });
  assert.equal(off.mod.narrate({ text: "nope" }), false);
  assert.deepEqual(off.toasts, []);
});

test("a notification that cannot be shown does not throw into the narration queue", () => {
  const logged = [];
  const { mod } = narrationSetup({ notify: () => { throw new Error("no toast support"); }, log: (...args) => logged.push(args.join(" ")) });
  assert.equal(mod.narrate({ text: "hello" }), false);
  assert.match(logged.join("\n"), /no toast support/);
});

test("results are structured-cloneable", async () => {
  const { call } = setup();
  const results = [
    await call("open", {}, PALETTE), await call("getParams"), await call("takeIntent"),
    await call("setMode", { mode: "compact" }), await call("hold", { busy: false }),
  ];
  assert.doesNotThrow(() => structuredClone(results));
});

test("getGatewayToken answers the chat window with the host's 32-character hex token, the same every time", async () => {
  const { call } = setup();
  const token = await call("getGatewayToken");
  assert.match(token, /^[0-9a-f]{32}$/);
  assert.equal(await call("getGatewayToken"), token);
});

test("getGatewayToken is for the chat window only", async () => {
  const { call } = setup();
  await assert.rejects(call("getGatewayToken", undefined, PALETTE), /Chat window required/);
  await assert.rejects(call("getGatewayToken", undefined, { id: "somebody-else" }), /Chat window required/);
});

test("getGatewayToken says so when the chat engine cannot give one yet", async () => {
  const { call, deps } = setup();
  delete deps.chatHost.getGatewayToken;
  await assert.rejects(call("getGatewayToken"), /not ready/);
});

// --- chat.snipAndOpen: the radial ring's Screen item -------------------------------------------------------------

const SNIP_OK = {
  ok: true, text: "Build failed", thumb: "data:image/png;base64,AAAA",
  image: { mediaType: "image/png", data: "BBBB", width: 100, height: 60 },
};
const flush = () => new Promise(resolve => setImmediate(resolve));

function ringHarness(runSnip, over = {}) {
  const timers = [];
  const logs = [];
  const harness = setup({
    deps: {
      runSnip,
      setTimeoutFn: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
      log: (...args) => logs.push(args.join(" ")),
      ...over,
    },
  });
  const afterRing = () => timers.find(t => t.ms === SNIP_AFTER_RING_MS);
  // The ring, the wait, then the snip and the chat: lets the whole flow finish.
  async function run() {
    const answer = await harness.call("snipAndOpen", undefined, RADIAL);
    return answer;
  }
  async function finish() {
    afterRing().fn();
    for (let i = 0; i < 5; i++) await flush();
  }
  return { ...harness, timers, logs, run, finish, afterRing };
}

test("snipAndOpen closes the ring and answers at once, without snipping yet", async () => {
  let ran = 0;
  const { host, run, afterRing } = ringHarness(async () => { ran += 1; return SNIP_OK; });
  assert.deepEqual(await run(), { ok: true });
  assert.deepEqual(host.closed, ["radial"]);
  assert.equal(ran, 0, "the ring is still fading: it must not be in the picture");
  assert.ok(afterRing(), "a wait that outlasts the ring's fade");
  assert.ok(SNIP_AFTER_RING_MS > 140, "longer than the ring's own fade-out");
  assert.equal(host.opened, 0);
});

test("snipAndOpen then runs the snip and opens the compact chat with what it read", async () => {
  let ran = 0;
  const { call, host, run, finish } = ringHarness(async () => { ran += 1; return SNIP_OK; });
  await run();
  await finish();
  assert.equal(ran, 1);
  assert.equal(host.opened, 1);
  assert.deepEqual(await call("takeIntent"), { mode: "compact", snip: SNIP_OK });
});

test("a cancelled or busy snip opens nothing", async () => {
  for (const reason of ["cancelled", "busy"]) {
    const { host, run, finish } = ringHarness(async () => ({ ok: false, reason }));
    await run();
    await finish();
    assert.equal(host.opened, 0, reason);
  }
});

test("a snip with no text, or that fails, opens the chat to say so", async () => {
  const noText = ringHarness(async () => ({ ok: false, reason: "no-text" }));
  await noText.run();
  await noText.finish();
  assert.deepEqual(await noText.call("takeIntent"), { mode: "compact", snip: { ok: false, reason: "no-text" } });

  const failed = ringHarness(async () => ({ ok: false, reason: "error", message: "No OCR language is installed" }));
  await failed.run();
  await failed.finish();
  assert.deepEqual(await failed.call("takeIntent"), { mode: "compact", snip: { ok: false, reason: "error", message: "No OCR language is installed" } });

  const thrown = ringHarness(async () => { throw new Error("capture failed"); });
  await thrown.run();
  await thrown.finish();
  assert.deepEqual(await thrown.call("takeIntent"), { mode: "compact", snip: { ok: false, reason: "error", message: "capture failed" } });
});

test("snipAndOpen never writes what was on the screen to the log", async () => {
  const ok = ringHarness(async () => SNIP_OK);
  await ok.run();
  await ok.finish();
  const thrown = ringHarness(async () => { throw new Error("capture failed"); });
  await thrown.run();
  await thrown.finish();
  for (const line of [...ok.logs, ...thrown.logs]) {
    assert.ok(!line.includes("Build failed") && !line.includes("BBBB") && !line.includes("AAAA"), line);
  }
});

test("snipAndOpen off Windows, or with the old chat, hands the ring the clipboard explain instead", async () => {
  const fallback = { next: { domain: "palette", method: "explainSnip" } };
  for (const over of [{ platform: "linux" }, { getPrefs: () => ({ nyxUiChat: false }) }]) {
    let ran = 0;
    const { host, run, timers } = ringHarness(async () => { ran += 1; return SNIP_OK; }, over);
    assert.deepEqual(await run(), fallback);
    assert.deepEqual(host.closed, [], "the ring stays for the next step");
    assert.equal(ran, 0);
    assert.equal(timers.length, 0);
  }
});
