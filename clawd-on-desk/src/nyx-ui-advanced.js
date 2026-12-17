"use strict";

// Domain "advanced" (plan A2 Task 5): the Advanced and About sections of the
// Settings surface. Thin handlers over injected deps.

const os = require("os");
const { sidecarUrl } = require("./nyx-sidecar-url");
const metadata = require("./product-metadata");

function create(deps) {
  function chat() {
    return deps.minicpmChat || null;
  }

  function logsDir() {
    const c = chat();
    return c && typeof c.getLogsDir === "function" ? c.getLogsDir() || null : null;
  }

  const handlers = {
    // The vanilla settings window; the old window stays reachable from Advanced.
    openClassic: () => {
      deps.settingsWindowRuntime.open();
    },

    getDiagnostics: () => {
      const c = chat();
      return {
        appVersion: deps.app.getVersion(),
        electron: process.versions.electron || "n/a",
        os: os.version() + " " + os.release() + " (" + os.arch() + ")",
        sidecarUrl: (c && typeof c.getSidecarUrl === "function" && c.getSidecarUrl()) || sidecarUrl(),
        logsDir: logsDir(),
      };
    },

    openLogsFolder: async () => {
      const dir = logsDir();
      if (!dir) return { ok: false, error: "No logs folder is available yet" };
      try {
        // shell.openPath resolves with an error message, or "" on success.
        const failure = await deps.shell.openPath(dir);
        return failure ? { ok: false, error: String(failure) } : { ok: true };
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    },

    getAbout: () => ({
      version: deps.app.getVersion(),
      appName: metadata.appDisplayName,
      repoUrl: metadata.repoUrl,
      license: metadata.licenseId,
      copyright: metadata.copyrightLine,
    }),
  };

  return { handlers };
}

module.exports = { create };
