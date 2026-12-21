"use strict";

const { sidecarUrl } = require("./nyx-sidecar-url");

// Section ids as the surfaces name them (settings "ai-engine", "memory").
const SECTION_PATTERN = /^[a-z][a-z0-9-]{0,39}$/;

// app.setSize bounds (the call pill resizes itself between these). The recording pill is one
// row of controls and one of meters, so the height may go well below the width's floor.
const MIN_SURFACE_SIZE = 200;
const MIN_SURFACE_HEIGHT = 64;
const MAX_SURFACE_SIZE = 1200;

function boundedSize(value, name, min = MIN_SURFACE_SIZE) {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`app.setSize needs a finite number for ${name}`);
  return Math.min(MAX_SURFACE_SIZE, Math.max(min, Math.round(value)));
}

// app.openExternal opens GitHub pages only (the repository, its releases and docs).
function externalUrl(raw) {
  if (typeof raw !== "string" || raw.length > 2048) return null;
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== "https:" || url.hostname !== "github.com") return null;
  if (url.username || url.password || url.port) return null;
  return url.href;
}

function register(registry, { host, app, shell, platform = process.platform, getSidecarUrl = () => sidecarUrl() }) {
  registry.registerDomain("app", {
    getInfo: (_payload, { sender }) => ({
      version: app.getVersion(),
      platform,
      sidecarUrl: getSidecarUrl(),
      surface: host.getSurfaceForSender(sender),
    }),
    closeSurface: (_payload, { sender }) => {
      host.closeForSender(sender);
    },
    minimize: (_payload, { sender }) => {
      host.minimizeForSender(sender);
    },
    // Hides the calling window; host.open(id) shows it again (the call pill's hide to tray).
    hide: (_payload, { sender }) => {
      host.hideForSender(sender);
    },
    // { width, height } in DIP, rounded and clamped (width 200..1200, height 64..1200), for the calling window.
    setSize: (payload, { sender }) => {
      if (!payload || typeof payload !== "object") throw new Error("app.setSize needs { width, height }");
      host.resizeForSender(sender, boundedSize(payload.width, "width"), boundedSize(payload.height, "height", MIN_SURFACE_HEIGHT));
    },
    // { id, section? }. A window that is already open gets the section as the
    // push "app:section" ({ section }); a new one gets it as ?section=.
    // Returns nothing: host.open() gives a BrowserWindow, which IPC cannot clone.
    openSurface: (payload) => {
      if (!payload || typeof payload.id !== "string" || !payload.id) throw new Error("app.openSurface needs { id }");
      const { id, section } = payload;
      if (section === undefined || section === null || section === "") {
        host.open(id);
        return;
      }
      if (typeof section !== "string" || !SECTION_PATTERN.test(section)) throw new Error("app.openSurface: invalid section");
      if (host.isOpen(id)) {
        host.open(id);
        host.send(id, "app", "section", { section });
      } else {
        host.open(id, { query: { section } });
      }
    },
    openExternal: async (payload) => {
      const url = externalUrl(payload && payload.url);
      if (!url) throw new Error("app.openExternal opens https://github.com/ links only");
      if (!shell || typeof shell.openExternal !== "function") throw new Error("app.openExternal is unavailable");
      await shell.openExternal(url);
    },
  });
}

module.exports = { register, externalUrl, MIN_SURFACE_SIZE, MIN_SURFACE_HEIGHT, MAX_SURFACE_SIZE };
