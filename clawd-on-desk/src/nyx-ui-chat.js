"use strict";

// Domain "chat" for the nyx-ui surfaces (contract C14, plan A1 Task 4).
//
// Callable from any surface (palette, radial, dropcard): open, startVoice,
// startWithDocument, ask. Callable only from the chat window itself: takeIntent,
// setMode, hold, ensureSidecar, getParams, getI18n, voices, speak, stopSpeech,
// neural, installVoice, readContext, loadAdapter.
//
// Pushes to the renderer (nyx.on("chat", <event>)): "intent" (an Intent for a
// window that already loaded), "pause" (suspend and lock-screen), and
// "toggleThinking". With the nyxUiChat flag off, open and startVoice hand over
// to the old chat and the rest answer { ok: false } or reject.
//
// Reads nothing from deps in create(); the chat host comes from
// deps.chatHost or, late, deps.minicpmChat.getNyxUiChatDeps().

const fs = require("node:fs");
const path = require("node:path");
const { createChatWindow } = require("./nyx-ui-chat-window");
const { readDocumentFile: defaultReadDocumentFile, MAX_CHARS } = require("./nyx-ui-chat-docs");

const SURFACE = "chat";
const DOC_ACTIONS = Object.freeze(["summarize", "extract", "ask", "risks", "rewrite", "translate"]);
const MAX_ASK_CHARS = 8000;
const MAX_DOCUMENT_FILES = 8;
const DEFAULT_CTX_TOKENS = 4096;
const OFF_MESSAGE = "Turn on Try the new chat in Settings";

function create(deps) {
  let controller = null;
  let cachedHost = null;
  let monitorListener = null;

  // -- late values ------------------------------------------------------------

  function chatHostOrNull() {
    if (cachedHost) return cachedHost;
    let found = deps.chatHost || null;
    if (!found) {
      const chat = deps.minicpmChat;
      if (chat && typeof chat.getNyxUiChatDeps === "function") found = chat.getNyxUiChatDeps();
    }
    if (found) cachedHost = found;
    return found;
  }

  function chatHost() {
    const found = chatHostOrNull();
    if (!found) throw new Error("The chat engine is not ready yet");
    return found;
  }

  function voice() {
    const pair = chatHost().getVoice();
    if (!pair || !pair.speech || !pair.neural) throw new Error("Voice is not available");
    return pair;
  }

  function enabled() {
    if (typeof deps.enabled === "function") return !!deps.enabled();
    let prefs = null;
    try { prefs = typeof deps.getPrefs === "function" ? deps.getPrefs() : null; } catch { prefs = null; }
    if (prefs && prefs.nyxUiChat === true) return true;
    const env = deps.env || process.env;
    return env.NYX_DEV === "1" && env.NYX_UI_CHAT === "1";
  }

  // The old chat's stopVoice also puts the pet's voice state back to idle.
  function stopVoice() {
    const found = chatHostOrNull();
    if (!found) return;
    if (typeof found.stopVoice === "function") {
      found.stopVoice();
      return;
    }
    const pair = typeof found.getVoice === "function" ? found.getVoice() : null;
    if (pair && pair.speech) pair.speech.stop();
  }

  // -- window sizes, kept beside the other userData files ---------------------

  function sizesFile() {
    return path.join(deps.app.getPath("userData"), "nyx-chat-window.json");
  }

  function readSizes() {
    if (typeof deps.readSizes === "function") return deps.readSizes();
    try { return JSON.parse(fs.readFileSync(sizesFile(), "utf8")); } catch { return null; }
  }

  function writeSizes(next) {
    if (typeof deps.writeSizes === "function") return deps.writeSizes(next);
    const file = sizesFile();
    fs.writeFileSync(file + ".tmp", JSON.stringify(next), "utf8");
    fs.renameSync(file + ".tmp", file);
    return undefined;
  }

  function windowCtl() {
    if (controller) return controller;
    controller = createChatWindow({
      host: deps.host,
      // The chat host knows the visible sprite (hit rect); the deps bag has the pet window.
      getPetBounds: () => {
        const hostBounds = chatHostOrNull();
        const sprite = hostBounds && typeof hostBounds.getPetBounds === "function" ? hostBounds.getPetBounds() : null;
        return sprite || (typeof deps.getPetBounds === "function" ? deps.getPetBounds() : null);
      },
      getWorkAreaFor: (rect) => (typeof deps.getWorkAreaFor === "function" ? deps.getWorkAreaFor(rect) : null),
      getBubblePos: () => {
        const hostPos = chatHostOrNull();
        return hostPos && typeof hostPos.getBubblePos === "function" ? hostPos.getBubblePos() : null;
      },
      readSizes,
      writeSizes,
      setTimeoutFn: deps.setTimeoutFn,
      clearTimeoutFn: deps.clearTimeoutFn,
      send: (event, data) => deps.host.broadcast("chat", event, data),
      // Windows speech is a child process of the main process; the renderer
      // cannot stop it once its window is gone.
      onClose: () => {
        try { stopVoice(); } catch { /* nothing left to stop */ }
      },
    });
    return controller;
  }

  // -- flag off: the old chat stays in charge ---------------------------------

  function legacy(method) {
    const old = chatHostOrNull() && chatHostOrNull().legacy;
    if (!old || typeof old[method] !== "function") return { ok: false, error: "The chat is not ready yet" };
    old[method]();
    return { ok: true };
  }

  // -- C14 --------------------------------------------------------------------

  function open(intent) {
    if (!enabled()) return legacy("open");
    windowCtl().open(intent);
    return { ok: true };
  }

  function startVoice() {
    if (!enabled()) return legacy("pushToTalk");
    windowCtl().open({ voice: true });
    return { ok: true };
  }

  function ask(payload) {
    if (!enabled()) return { ok: false, error: OFF_MESSAGE };
    const text = payload && typeof payload.text === "string" ? payload.text.trim() : "";
    if (!text) throw new Error("chat.ask needs { text }");
    if (payload.source !== undefined && typeof payload.source !== "string") throw new Error("chat.ask: source must be a string");
    windowCtl().open({ mode: "conversation", ask: text.slice(0, MAX_ASK_CHARS) });
    return { ok: true };
  }

  async function startWithDocument(payload) {
    if (!enabled()) return { ok: false, error: OFF_MESSAGE };
    const action = payload && payload.action;
    if (!DOC_ACTIONS.includes(action)) throw new Error("chat.startWithDocument: unknown action");
    const paths = payload && payload.paths;
    if (!Array.isArray(paths) || !paths.length || !paths.every(item => typeof item === "string" && item)) {
      throw new Error("chat.startWithDocument needs { paths }");
    }
    const launch = chatHost().launch;
    const read = typeof deps.readDocumentFile === "function" ? deps.readDocumentFile : defaultReadDocumentFile;
    const parts = [];
    let truncated = paths.length > MAX_DOCUMENT_FILES;
    for (const file of paths.slice(0, MAX_DOCUMENT_FILES)) {
      const text = String(await read(file, launch));
      if (text.length >= MAX_CHARS) truncated = true;
      parts.push({ name: path.basename(file), text });
    }
    const name = parts.map(part => part.name).join(", ").slice(0, 200);
    if (parts.every(part => !part.text.trim())) throw new Error("No readable text found in " + name);
    let text = parts.length === 1 ? parts[0].text : parts.map(part => "[" + part.name + "]\n" + part.text).join("\n\n");
    if (text.length > MAX_CHARS) {
      text = text.slice(0, MAX_CHARS);
      truncated = true;
    }
    windowCtl().open({ mode: "conversation", document: { name, text, action, truncated } });
    return { ok: true, name, truncated };
  }

  // -- the chat window only ---------------------------------------------------

  function fromChat(fn) {
    return (payload, context) => {
      const sender = context && context.sender;
      if (!sender || deps.host.getSurfaceForSender(sender) !== SURFACE) throw new Error("Chat window required");
      return fn(payload, context);
    };
  }

  function windowOf(sender) {
    try {
      if (typeof deps.windowFor === "function") return deps.windowFor(sender);
      return require("electron").BrowserWindow.fromWebContents(sender);
    } catch {
      return null;
    }
  }

  async function readContext(payload, { sender }) {
    const kind = payload && payload.kind;
    const tools = deps.tools || require("./nyx-tools");
    const platform = deps.platform || process.platform;
    if (kind === "snip" && platform === "win32") return tools.readSnip();
    if (kind === "file") {
      const launch = chatHost().launch;
      // The native dialog blurs the chat window; keep it from idle-closing meanwhile.
      const release = deps.host.hold(SURFACE, "dialog");
      try {
        return await tools.readDocument(windowOf(sender), launch.binary, launch.python, launch.cwd);
      } finally {
        release();
      }
    }
    throw new Error("Unsupported source");
  }

  async function ensureSidecar() {
    const host = chatHost();
    if (typeof host.ensureSidecar === "function") return host.ensureSidecar();
    if (typeof host.warmup !== "function") throw new Error("The chat engine is not ready yet");
    await host.warmup();
    return { ok: true };
  }

  function getParams() {
    const env = deps.env || process.env;
    return { ...chatHost().getChatParams(), ctxWindowTokens: Number(env.MINICPM_CTX) || DEFAULT_CTX_TOKENS };
  }

  async function loadAdapter(payload) {
    const adapter = payload ? payload.path : null;
    if (adapter !== null && adapter !== undefined && typeof adapter !== "string") {
      throw new Error("chat.loadAdapter: path must be a string or null");
    }
    const result = await chatHost().loadAdapter(adapter || null);
    // The Settings handler answers null when the engine does not reply.
    return result && typeof result === "object" ? result : { ok: false, error: "The engine did not answer" };
  }

  // The chat-only calls that depend on the window. A window the host opened on
  // its own (dev --nyx-open, app.openSurface) is adopted on the first of them.
  function onChatWindow(fn) {
    return fromChat((payload, context) => {
      windowCtl().adopt(windowOf(context.sender));
      return fn(payload, context);
    });
  }

  const handlers = {
    open: (payload) => open({ mode: payload && payload.mode }),
    startVoice,
    startWithDocument,
    ask,
    takeIntent: onChatWindow(() => windowCtl().takeIntent()),
    setMode: onChatWindow((payload) => windowCtl().setMode(typeof payload === "string" ? payload : payload && payload.mode)),
    hold: onChatWindow((payload) => { windowCtl().hold(!!(payload && payload.busy)); }),
    ensureSidecar: fromChat(ensureSidecar),
    getParams: fromChat(getParams),
    getI18n: fromChat(() => chatHost().getI18n()),
    voices: fromChat(() => voice().speech.voices()),
    speak: fromChat((payload) => {
      const { text, voice: name, rate } = payload || {};
      return voice().speech.speak({ text, voice: name, rate });
    }),
    stopSpeech: fromChat(() => { chatHost(); stopVoice(); }),
    neural: fromChat((payload) => {
      const { text, voice: name, rate } = payload || {};
      return voice().neural.request({ text, voice: name, rate });
    }),
    installVoice: fromChat(() => voice().neural.request({ install: true })),
    readContext: fromChat(readContext),
    loadAdapter: fromChat(loadAdapter),
  };

  // -- API for main.js (nyxUi.modules.chat) -----------------------------------

  function pause() {
    if (controller) controller.pause();
  }

  return {
    handlers,
    start() {
      const monitor = deps.powerMonitor;
      if (!monitor || monitorListener) return;
      monitorListener = pause;
      monitor.on("suspend", monitorListener);
      monitor.on("lock-screen", monitorListener);
    },
    dispose() {
      const monitor = deps.powerMonitor;
      if (monitor && monitorListener) {
        monitor.off("suspend", monitorListener);
        monitor.off("lock-screen", monitorListener);
      }
      monitorListener = null;
      if (controller) controller.dispose();
    },
    enabled,
    open,
    startVoice,
    toggle() {
      if (!enabled()) return legacy("open");
      windowCtl().toggle();
      return { ok: true };
    },
    reposition() { if (controller) controller.reposition(); },
    setPetDragging(value) { if (controller) controller.setPetDragging(value); },
    isOpen() { return !!controller && controller.isOpen(); },
    dismiss() { if (controller) controller.close(); },
    toggleThinking() {
      if (controller && controller.isOpen()) deps.host.broadcast("chat", "toggleThinking");
    },
  };
}

module.exports = { create, DOC_ACTIONS };
