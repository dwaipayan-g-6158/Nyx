"use strict";

const { runSettingsCommand, runSettingsUpdate } = require("./settings-ipc");

function register(registry, { settingsController }) {
  registry.registerDomain("settings", {
    getSnapshot: () => settingsController.getSnapshot(),
    command: (payload) => {
      if (!payload || typeof payload !== "object") {
        return { status: "error", message: "settings:command payload must be { action, payload }" };
      }
      return runSettingsCommand(settingsController, payload.action, payload.payload);
    },
    // Same path and guards as settings:update (tgMigration and
    // autoApproveAllPermissions are refused); returns the controller result.
    update: (payload) => runSettingsUpdate(settingsController, payload),
  });
}

module.exports = { register };
