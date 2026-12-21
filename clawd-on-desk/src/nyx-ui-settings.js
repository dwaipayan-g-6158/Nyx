"use strict";

const { runSettingsCommand, runSettingsUpdate } = require("./settings-ipc");
const { getDefaults } = require("./prefs");

// What settings.resetToDefaults writes back to its default, in order (A2).
// Left alone on purpose: nyxProfile and nyxLowResource (the profile writes
// them; changing it restarts the engine), lang, the pet theme (chosen in
// Appearance, but a reset keeps your pet) and the pet behaviour prefs (no
// Settings control yet), the onboarding state, memory
// (nyxHistoryDays) and the agent integrations. nyx-ui/src/surfaces/settings/resetDefaults.ts mirrors this
// list and host-contract.test.ts holds the two together.
const RESET_PREF_KEYS = Object.freeze([
  "nyxTheme",
  "nyxHighContrast",
  "nyxReducedMotion",
  "openAtLogin",
  "autoUpdateCheck",
  "soundMuted",
  "soundVolume",
  "notificationBubbleAutoCloseSeconds",
  "nyxUiChat",
  "nyxPersonality",
  "nyxPersonalityCustom",
]);

function failed(result, fallback) {
  return { status: "error", message: (result && result.message) || fallback };
}

// Each write goes through the controller (applyUpdate runs effects such as the
// login item); then the pet size and the shortcuts through their commands. The
// first refusal stops the reset and what was written before it stays written.
async function resetToDefaults(controller, defaults = getDefaults()) {
  for (const key of RESET_PREF_KEYS) {
    const result = await controller.applyUpdate(key, defaults[key]);
    if (!result || result.status !== "ok") return { ...failed(result, `${key} could not be reset`), key };
  }
  const commands = [["resizePet", defaults.size], ["resetAllShortcuts", undefined]];
  for (const [action, payload] of commands) {
    const result = await controller.applyCommand(action, payload);
    if (!result || result.status !== "ok") return { ...failed(result, `${action} failed`), action };
  }
  return { status: "ok" };
}

function actionIdOf(payload) {
  if (typeof payload === "string") return payload;
  return payload && typeof payload.actionId === "string" ? payload.actionId : "";
}

function register(registry, deps) {
  const { settingsController } = deps;
  // main.js creates the shortcut runtime after the domains register: read it late.
  const shortcuts = () => deps.shortcutRuntime || null;
  // Senders whose recording ends when their window goes away.
  const watched = new WeakSet();
  const watchedPreview = new WeakSet();

  registry.registerDomain("settings", {
    getSnapshot: () => settingsController.getSnapshot(),
    command: (payload) => {
      if (!payload || typeof payload !== "object") {
        return { status: "error", message: "settings:command payload must be { action, payload }" };
      }
      return runSettingsCommand(settingsController, payload.action, payload.payload);
    },
    // Same path and guards as settings:update (tgMigration,
    // autoApproveAllPermissions and every nyxCloud* key are refused); returns the controller result.
    update: (payload) => runSettingsUpdate(settingsController, payload),
    // The UI asks for confirmation first.
    resetToDefaults: () => resetToDefaults(settingsController),
    getShortcutFailures: () => {
      const runtime = shortcuts();
      return runtime ? runtime.getFailures() : {};
    },
    // Suspends the action's global shortcut while the calling window records
    // keys (as settings:enterShortcutRecording does for the classic window);
    // exit, or the window closing, restores it.
    enterShortcutRecording: (payload, { sender } = {}) => {
      const runtime = shortcuts();
      if (!runtime) return { status: "error", message: "shortcuts are not ready" };
      const result = runtime.suspendForRecording(actionIdOf(payload), sender);
      if (result.status === "ok" && sender && typeof sender.once === "function" && !watched.has(sender)) {
        watched.add(sender);
        sender.once("destroyed", () => runtime.resumeFromRecording(sender));
      }
      return result;
    },
    // Live pet size while the Appearance slider drags (the classic slider's
    // settings:preview-size path); endSizePreview commits through resizePet.
    previewSize: (payload, { sender } = {}) => {
      const session = deps.sizePreview || null;
      const size = payload && payload.size;
      if (!session || !deps.isValidSizeKey || !deps.isValidSizeKey(size)) return { status: "error", message: "invalid size" };
      // A Settings window that dies mid-drag must not leave the preview protection on.
      if (sender && typeof sender.once === "function" && !watchedPreview.has(sender)) {
        watchedPreview.add(sender);
        sender.once("destroyed", () => { void session.cleanup(); });
      }
      return session.preview(size).then(() => ({ status: "ok" }));
    },
    endSizePreview: (payload) => {
      const session = deps.sizePreview || null;
      const size = payload && payload.size;
      if (!session) return { status: "error", message: "size preview is not ready" };
      if (size != null && !(deps.isValidSizeKey && deps.isValidSizeKey(size))) return { status: "error", message: "invalid size" };
      return session.end(size || null);
    },
    exitShortcutRecording: (_payload, { sender } = {}) => {
      const runtime = shortcuts();
      if (runtime) runtime.resumeFromRecording(sender);
      return { status: "ok" };
    },
  });
}

module.exports = { register, resetToDefaults, RESET_PREF_KEYS };
