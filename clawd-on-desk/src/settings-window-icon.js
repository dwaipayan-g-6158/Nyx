"use strict";

const path = require("path");

// The installed app: the installer's Start menu and desktop shortcuts carry this id.
const WINDOWS_APP_USER_MODEL_ID = "app.nyx.desktop";
// A run from source uses its own id. When two shortcuts claim one id, Windows picks either of them for the
// taskbar button, so a dev run's Electron.lnk made the installed app's Settings window show the Electron logo.
const WINDOWS_DEV_APP_USER_MODEL_ID = "app.nyx.desktop.dev";

function getWindowsAppUserModelId(isPackaged) {
  return isPackaged === false ? WINDOWS_DEV_APP_USER_MODEL_ID : WINDOWS_APP_USER_MODEL_ID;
}
const SETTINGS_WINDOW_TITLE = "Settings";
const SETTINGS_WINDOW_LAUNCH_ARG = "--open-settings-window";

function quoteWindowsCommandArg(value) {
  const text = String(value || "");
  return `"${text.replace(/"/g, '\\"')}"`;
}

function shouldOpenSettingsWindowFromArgv(argv) {
  return Array.isArray(argv) && argv.includes(SETTINGS_WINDOW_LAUNCH_ARG);
}

function getSettingsWindowIconPath({
  platform,
  isPackaged,
  resourcesPath,
  appDir,
  existsSync,
}) {
  if (platform === "darwin") return undefined;
  if (platform !== "win32") return undefined;

  const hasFile = typeof existsSync === "function" ? existsSync : () => true;
  const candidates = [];

  if (isPackaged) {
    candidates.push(
      path.join(resourcesPath || "", "app.asar.unpacked", "assets", "icons", "256x256.png"),
      path.join(resourcesPath || "", "app.asar", "assets", "icons", "256x256.png"),
      path.join(resourcesPath || "", "icon.ico")
    );
  } else {
    candidates.push(
      path.join(appDir || "", "assets", "icons", "256x256.png"),
      path.join(appDir || "", "assets", "icon.ico")
    );
  }

  return candidates.find((candidate) => candidate && hasFile(candidate));
}

function getWindowsShellIconPath({
  isPackaged,
  resourcesPath,
  appDir,
  existsSync,
}) {
  const hasFile = typeof existsSync === "function" ? existsSync : () => true;
  const candidates = isPackaged
    ? [
        path.join(resourcesPath || "", "icon.ico"),
        path.join(resourcesPath || "", "app.asar.unpacked", "assets", "icon.ico"),
        path.join(resourcesPath || "", "app.asar", "assets", "icon.ico"),
      ]
    : [
        path.join(appDir || "", "assets", "icon.ico"),
      ];

  return candidates.find((candidate) => candidate && hasFile(candidate));
}

function getSettingsWindowTaskbarDetails({
  platform,
  isPackaged,
  resourcesPath,
  appDir,
  execPath,
  appPath,
  existsSync,
}) {
  if (platform !== "win32") return null;

  const appIconPath = getWindowsShellIconPath({
    isPackaged,
    resourcesPath,
    appDir,
    existsSync,
  }) || getSettingsWindowIconPath({
    platform,
    isPackaged,
    resourcesPath,
    appDir,
    existsSync,
  });

  const relaunchParts = [execPath];
  if (!isPackaged && appPath) relaunchParts.push(appPath);
  relaunchParts.push(SETTINGS_WINDOW_LAUNCH_ARG);
  const relaunchCommand = relaunchParts
    .filter(Boolean)
    .map(quoteWindowsCommandArg)
    .join(" ");

  return {
    appId: getWindowsAppUserModelId(isPackaged),
    appIconPath,
    appIconIndex: 0,
    relaunchCommand,
    relaunchDisplayName: SETTINGS_WINDOW_TITLE,
  };
}

function applyWindowsAppUserModelId(app, platform = process.platform) {
  if (platform !== "win32") return;
  if (!app || typeof app.setAppUserModelId !== "function") return;
  app.setAppUserModelId(getWindowsAppUserModelId(app.isPackaged));
}

module.exports = {
  WINDOWS_APP_USER_MODEL_ID,
  WINDOWS_DEV_APP_USER_MODEL_ID,
  getWindowsAppUserModelId,
  SETTINGS_WINDOW_TITLE,
  SETTINGS_WINDOW_LAUNCH_ARG,
  getSettingsWindowIconPath,
  getWindowsShellIconPath,
  getSettingsWindowTaskbarDetails,
  shouldOpenSettingsWindowFromArgv,
  applyWindowsAppUserModelId,
};
