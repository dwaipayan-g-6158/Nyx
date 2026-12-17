"use strict";

const { sidecarUrl } = require("./nyx-sidecar-url");

function register(registry, { host, app, platform = process.platform, getSidecarUrl = () => sidecarUrl() }) {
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
    // Returns nothing: host.open() gives a BrowserWindow, which IPC cannot clone.
    openSurface: (payload) => {
      if (!payload || typeof payload.id !== "string" || !payload.id) throw new Error("app.openSurface needs { id }");
      host.open(payload.id);
    },
  });
}

module.exports = { register };
