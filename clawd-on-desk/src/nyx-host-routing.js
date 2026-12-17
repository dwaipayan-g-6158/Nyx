"use strict";

// Small routing decisions main.js makes between the old windows and the
// nyx-ui surfaces, kept here so they can be tested without Electron.

const nodeFs = require("fs");
const path = require("path");

const SURFACE_ID = /^[a-z][a-z0-9-]*$/;

// nyxUi.modules.chat when the new chat is switched on, else null (old chat).
function activeNyxChat(modules) {
  const chat = modules && modules.chat;
  if (!chat || typeof chat.enabled !== "function") return null;
  try { return chat.enabled() ? chat : null; } catch { return null; }
}

// True when ui-dist holds a build of nyx-ui/src/surfaces/<id>/index.tsx. The
// build emits no manifest, so this looks for the surface's import.meta.glob key
// ("./<id>/index.tsx") in the bundled scripts, which is what the renderer's
// SURFACE_REGISTRY resolves. Not cached: ui-dist is rebuilt while Nyx runs in dev.
function hasBuiltSurface(distDir, id, fs = nodeFs) {
  if (typeof id !== "string" || !SURFACE_ID.test(id)) return false;
  try {
    if (!fs.existsSync(path.join(distDir, "host.html"))) return false;
    const assets = path.join(distDir, "assets");
    const key = '"./' + id + '/index.tsx"';
    return fs.readdirSync(assets)
      .filter((name) => name.endsWith(".js"))
      .some((name) => fs.readFileSync(path.join(assets, name), "utf8").includes(key));
  } catch {
    return false;
  }
}

// The real Settings entry points: the nyx-ui settings surface once it is built,
// else (or when opening it throws) the classic window.
function openSettingsRoute({ hasSurface, openUi, openClassic, log }) {
  if (hasSurface("settings")) {
    try {
      openUi("settings");
      return "ui";
    } catch (err) {
      if (typeof log === "function") log("settings surface failed, opening the classic window:", err && err.message);
    }
  }
  openClassic();
  return "classic";
}

// The toggleThinking shortcut: open the chat in charge if it is closed, then
// flip the thinking view.
function toggleThinkingRoute(nyxChat, oldChat) {
  const chat = nyxChat || oldChat;
  if (!chat) return;
  if (typeof chat.isOpen === "function" && !chat.isOpen()) {
    if (nyxChat) nyxChat.open({ mode: "compact" });
    else if (typeof oldChat.toggle === "function") oldChat.toggle();
  }
  if (typeof chat.toggleThinking === "function") chat.toggleThinking();
}

module.exports = { activeNyxChat, hasBuiltSurface, openSettingsRoute, toggleThinkingRoute };
