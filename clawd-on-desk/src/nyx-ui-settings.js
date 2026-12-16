"use strict";

const { runSettingsCommand } = require("./settings-ipc");

function register(registry, { settingsController }) {
  registry.registerDomain("settings", {
    getSnapshot: () => settingsController.getSnapshot(),
    command: (payload) => {
      if (!payload || typeof payload !== "object") {
        return { status: "error", message: "settings:command payload must be { action, payload }" };
      }
      return runSettingsCommand(settingsController, payload.action, payload.payload);
    },
  });
}

module.exports = { register };
