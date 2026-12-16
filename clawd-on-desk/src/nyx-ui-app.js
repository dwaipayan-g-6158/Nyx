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
  });
}

module.exports = { register };
