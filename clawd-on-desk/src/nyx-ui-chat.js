"use strict";

// Domain "chat" for the nyx-ui surfaces (contract C14, plan A1 Task 4).
//
// Callable from any surface (palette, radial, dropcard): open, startVoice,
// startWithDocument, ask, snipAndOpen. startWithDocument and ask are new-chat-only features,
// so they open the new chat window whatever the nyxUiChat flag says. Callable
// only from the chat window itself: takeIntent,
// setMode, hold, ensureSidecar, getParams, getI18n, voices, speak, stopSpeech,
// neural, installVoice, readContext, snip, loadAdapter, getGatewayToken, and snipSave, snipLoad and snipRemove (a
// conversation's screen snip, kept encrypted for three days by deps.snips, src/nyx-snip-store.js), and setActive and
// getActive (the saved chat used last, so a chat window opened soon after resumes it).
//
// Pushes to the renderer (nyx.on("chat", <event>)): "intent" (an Intent for a
// window that already loaded), "pause" (suspend and lock-screen), and
// "toggleThinking", "narration" (see narrate below), "lang" (the display language
// changed in Settings; the surface re-reads it and the command phrases) and "persona"
// (a persona or adapter swap in Settings: `{ source: "personality"|"adapter", resetHistory,
// text? }`). With the nyxUiChat flag off, open, startVoice and toggle hand over to the
// old chat.
//
// Narration (a coding agent's progress, called by main.js through narrate): an open chat
// window gets the push "narration" and shows a one-line toast in Compact mode. A closed
// chat gets a quiet system notification instead. host.open() always activates the window it
// shows, and "never steal focus" matters more than the old bubble opening itself, so the
// notification is the whole path: nothing opens until the owner clicks it. A click runs the
// caller's onClick (main.js jumps to the agent's terminal); it never opens the chat, which
// would only repeat the line. Bursts are throttled (one notification per 5 s, the same line
// at most once a minute).
//
// Reads nothing from deps in create(); the chat host comes from
// deps.chatHost or, late, deps.minicpmChat.getNyxUiChatDeps().

const fs = require("node:fs");
const path = require("node:path");
const { createChatWindow } = require("./nyx-ui-chat-window");
const { readDocumentFile: defaultReadDocumentFile, ocrImageFile, MAX_CHARS } = require("./nyx-ui-chat-docs");

const SURFACE = "chat";
const DOC_ACTIONS = Object.freeze(["summarize", "extract", "ask", "risks", "rewrite", "translate"]);
const MAX_ASK_CHARS = 8000;
const MAX_DOCUMENT_FILES = 8;
const DEFAULT_CTX_TOKENS = 4096;
const NARRATION_GAP_MS = 5000;
const NARRATION_REPEAT_MS = 60000;
const NARRATION_MAX_CHARS = 200;
const KEEP_TOASTS = 10;
// The radial ring fades out in 140 ms (nyx-ui-surfaces.js); the snip freezes the screen, so it starts after that.
const SNIP_AFTER_RING_MS = 200;
// Expired snips are deleted at start and then this often, so a Nyx that runs for weeks keeps none past three days.
const SNIP_SWEEP_MS = 6 * 60 * 60 * 1000;

function create(deps) {
  let controller = null;
  let cachedHost = null;
  let monitorListener = null;
  let unsubscribers = [];
  let selfSwaps = 0;
  let snipRunner = null;
  let sweepTimer = null;
  // The saved chat used last and when (this run only): the chat window resumes it when it opens again soon after.
  // New chat and deleting a chat clear it. Nothing about it is written to disk.
  let activeChat = null;
  let lastToast = { text: "", at: -Infinity };
  const toasts = new Set();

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
      // main.js closes the hover strip when the chat opens (nyx-hud-chat-guard.js).
      onOpen: () => { if (typeof deps.onChatOpen === "function") deps.onChatOpen(); },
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

  // A clicked toast: a closed chat opens compact on the note; an open one keeps its mode.
  function openWithNote(note) {
    return open(controller && controller.isOpen() ? { note } : { mode: "compact", note });
  }

  function startVoice() {
    if (!enabled()) return legacy("pushToTalk");
    windowCtl().open({ voice: true });
    return { ok: true };
  }

  function ask(payload) {
    const text = payload && typeof payload.text === "string" ? payload.text.trim() : "";
    if (!text) throw new Error("chat.ask needs { text }");
    if (payload.source !== undefined && typeof payload.source !== "string") throw new Error("chat.ask: source must be a string");
    windowCtl().open({ mode: "conversation", ask: text.slice(0, MAX_ASK_CHARS) });
    return { ok: true };
  }

  // The ring's Screen item. The ring goes away, the owner drags a region, and the chat opens with what was read, as
  // if the snip button in the chat had been used. The answer comes at once, so the ring's page (about to be destroyed)
  // is not left waiting on the snip. What was on the screen goes only into the intent for the chat window: the
  // errors logged here carry a message and nothing else.
  function snipAndOpen() {
    const platform = deps.platform || process.platform;
    if (platform !== "win32" || !enabled()) return { next: { domain: "palette", method: "explainSnip" } };
    deps.host.close("radial");
    const setTimer = deps.setTimeoutFn || setTimeout;
    setTimer(() => { void snipThenOpen(); }, SNIP_AFTER_RING_MS);
    return { ok: true };
  }

  async function snipThenOpen() {
    let result;
    try {
      result = await runSnip();
    } catch (err) {
      result = { ok: false, reason: "error", message: (err && err.message) || "The snip failed" };
      if (typeof deps.log === "function") deps.log("Nyx chat: the snip from the ring failed:", result.message);
    }
    if (!result || result.reason === "cancelled" || result.reason === "busy" || result.reason === "unsupported") return;
    try {
      windowCtl().open({ mode: "compact", snip: result });
    } catch (err) {
      if (typeof deps.log === "function") deps.log("Nyx chat: opening the chat after the snip failed:", err && err.message);
    }
  }

  async function startWithDocument(payload) {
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

  // The Electron snip is built on the first use, so nothing here touches Electron before then.
  // Its text, thumbnail and image go back to the chat window and nowhere else: nothing is logged.
  function runSnip() {
    if (typeof deps.runSnip === "function") return deps.runSnip();
    if (!snipRunner) {
      const { createElectronSnip } = require("./nyx-snip-overlay");
      snipRunner = createElectronSnip({ electron: require("electron"), ocrImageFile, tmpDir: deps.app.getPath("temp") });
    }
    return snipRunner.run();
  }

  // The overlay takes focus from the chat window and every Nyx window is hidden meanwhile:
  // hold the chat open, and give it focus back whatever the outcome.
  async function snip(_payload, { sender }) {
    const platform = deps.platform || process.platform;
    if (platform !== "win32") return { ok: false, reason: "unsupported" };
    const release = deps.host.hold(SURFACE, "snip");
    try {
      return await runSnip();
    } catch (err) {
      return { ok: false, reason: "error", message: (err && err.message) || "The snip failed" };
    } finally {
      try {
        const win = windowOf(sender);
        if (win && !win.isDestroyed()) win.focus();
      } catch { /* the chat window is gone */ }
      release();
    }
  }

  function snips() {
    if (!deps.snips) throw new Error("Saved screenshots are not available");
    return deps.snips;
  }

  function setActive(payload) {
    const id = payload ? payload.id : undefined;
    if (id === null) {
      activeChat = null;
      return { ok: true };
    }
    if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(id)) throw new Error("invalid conversation id");
    activeChat = { id, at: (deps.nowFn || Date.now)() };
    return { ok: true };
  }

  function sweepSnips() {
    try { if (deps.snips) deps.snips.sweep(); } catch { /* the next sweep tries again */ }
  }

  async function ensureSidecar() {
    const host = chatHost();
    if (typeof host.ensureSidecar === "function") return host.ensureSidecar();
    if (typeof host.warmup !== "function") throw new Error("The chat engine is not ready yet");
    await host.warmup();
    return { ok: true };
  }

  // The per-run token the gateway wants in X-Nyx-Token before it answers with Claude.
  function getGatewayToken() {
    const host = chatHost();
    if (typeof host.getGatewayToken !== "function") throw new Error("The chat engine is not ready yet");
    return host.getGatewayToken();
  }

  function getParams() {
    const env = deps.env || process.env;
    return { ...chatHost().getChatParams(), ctxWindowTokens: Number(env.MINICPM_CTX) || DEFAULT_CTX_TOKENS };
  }

  // The chat's own "switch to neko" runs through the same Settings handler as a swap made
  // in Settings; the chat prints its own reply, so personaChanged stays quiet meanwhile.
  async function loadAdapter(payload) {
    const adapter = payload ? payload.path : null;
    if (adapter !== null && adapter !== undefined && typeof adapter !== "string") {
      throw new Error("chat.loadAdapter: path must be a string or null");
    }
    selfSwaps += 1;
    let result;
    try {
      result = await chatHost().loadAdapter(adapter || null);
    } finally {
      selfSwaps -= 1;
    }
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
    snipAndOpen,
    takeIntent: onChatWindow(() => windowCtl().takeIntent()),
    setMode: onChatWindow((payload) => windowCtl().setMode(typeof payload === "string" ? payload : payload && payload.mode)),
    hold: onChatWindow((payload) => { windowCtl().hold(!!(payload && payload.busy)); }),
    ensureSidecar: fromChat(ensureSidecar),
    getParams: fromChat(getParams),
    getGatewayToken: fromChat(getGatewayToken),
    snipSave: fromChat((payload) => {
      const { id, snip: kept } = payload || {};
      snips().save(id, kept);
      return { ok: true };
    }),
    snipLoad: fromChat((payload) => snips().load(payload && payload.id)),
    setActive: fromChat(setActive),
    getActive: fromChat(() => (activeChat ? { ...activeChat } : null)),
    snipRemove: fromChat((payload) => {
      snips().remove(payload && payload.id);
      return { ok: true };
    }),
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
    snip: fromChat(snip),
    loadAdapter: fromChat(loadAdapter),
  };

  // -- API for main.js (nyxUi.modules.chat) -----------------------------------

  function pause() {
    if (controller) controller.pause();
  }

  // A persona or adapter swap made outside the chat (Settings): minicpm-chat.js calls this
  // with the notice text it used to print in the old bubble.
  function personaChanged(info) {
    if (selfSwaps > 0) return false;
    const data = { source: "adapter", resetHistory: !(info && info.resetHistory === false) };
    if (info && typeof info.text === "string" && info.text) data.text = info.text.slice(0, NARRATION_MAX_CHARS);
    deps.host.broadcast("chat", "persona", data);
    return true;
  }

  function defaultNotify({ title, body, onClick }) {
    const { Notification } = require("electron");
    if (!Notification || (typeof Notification.isSupported === "function" && !Notification.isSupported())) return;
    const note = new Notification({ title, body, silent: true, icon: require("./nyx-brand-icon").nyxBrandIcon() });
    // Electron drops a notification that nothing references before its click arrives.
    toasts.add(note);
    if (toasts.size > KEEP_TOASTS) toasts.delete(toasts.values().next().value);
    const done = () => toasts.delete(note);
    note.on("click", () => { done(); onClick(); });
    note.on("close", done);
    note.on("failed", done);
    note.show();
  }

  // Returns true when the line was delivered to the open chat or shown as a notification.
  function narrate(payload) {
    const text = payload && typeof payload.text === "string" ? payload.text.replace(/\s+/g, " ").trim().slice(0, NARRATION_MAX_CHARS) : "";
    if (!text || !enabled()) return false;
    if (controller && controller.isOpen()) {
      deps.host.broadcast("chat", "narration", { text });
      return true;
    }
    const at = typeof deps.now === "function" ? deps.now() : Date.now();
    if (at - lastToast.at < NARRATION_GAP_MS || (text === lastToast.text && at - lastToast.at < NARRATION_REPEAT_MS)) return false;
    try {
      (typeof deps.notify === "function" ? deps.notify : defaultNotify)({
        title: "Nyx",
        body: text,
        onClick: () => { if (typeof payload.onClick === "function") { try { payload.onClick(); } catch { /* the target is gone */ } } },
      });
    } catch (err) {
      if (typeof deps.log === "function") deps.log("Nyx chat: narration notification failed:", err && err.message);
      return false;
    }
    lastToast = { text, at };
    return true;
  }

  function subscribeSettings() {
    const settings = deps.settingsController;
    if (unsubscribers.length || !settings || typeof settings.subscribeKey !== "function") return;
    // What the model is actually told: the custom text only counts while the personality is "custom",
    // and Settings may write both keys in one save. A change that leaves this the same is not a swap.
    const effective = (snap) => {
      if (!snap || typeof snap !== "object" || typeof snap.nyxPersonality !== "string") return null;
      return snap.nyxPersonality === "custom" ? "custom:" + String(snap.nyxPersonalityCustom || "").trim() : snap.nyxPersonality;
    };
    let last = null;
    try { last = typeof settings.getSnapshot === "function" ? effective(settings.getSnapshot()) : null; } catch { /* unknown until the first change */ }
    const personality = (_value, snap) => {
      const now = effective(snap);
      if (now !== null && now === last) return;
      last = now;
      deps.host.broadcast("chat", "persona", { source: "personality", resetHistory: true });
    };
    unsubscribers = [
      settings.subscribeKey("lang", () => deps.host.broadcast("chat", "lang")),
      settings.subscribeKey("nyxPersonality", personality),
      settings.subscribeKey("nyxPersonalityCustom", personality),
    ];
  }

  return {
    handlers,
    start() {
      subscribeSettings();
      if (!sweepTimer) {
        sweepSnips();
        const setEvery = deps.setIntervalFn || setInterval;
        sweepTimer = setEvery(sweepSnips, SNIP_SWEEP_MS);
        if (sweepTimer && typeof sweepTimer.unref === "function") sweepTimer.unref();
      }
      const monitor = deps.powerMonitor;
      if (!monitor || monitorListener) return;
      monitorListener = pause;
      monitor.on("suspend", monitorListener);
      monitor.on("lock-screen", monitorListener);
    },
    dispose() {
      if (sweepTimer) (deps.clearIntervalFn || clearInterval)(sweepTimer);
      sweepTimer = null;
      for (const off of unsubscribers) { try { off(); } catch { /* already gone */ } }
      unsubscribers = [];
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
    openWithNote,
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
    narrate,
    personaChanged,
  };
}

module.exports = { create, DOC_ACTIONS, SNIP_AFTER_RING_MS };
