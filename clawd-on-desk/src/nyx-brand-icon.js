"use strict";

// The Nyx logo as an Electron image, for the windows and notifications that would
// otherwise show Electron's own icon (any window run from source, the onboarding
// wizard, reminder toasts). The installed exe, shortcuts and taskbar entry take
// theirs from assets/icon.ico; macOS takes the dock and notification icon from the app.

const path = require("path");

const ICON_PATH = path.join(__dirname, "..", "assets", "icons", "256x256.png");
let cached;

function nyxBrandIcon(electron, platform = process.platform) {
  if (platform === "darwin") return undefined;
  if (cached !== undefined) return cached || undefined;
  try {
    const api = electron || require("electron");
    const image = api && api.nativeImage && api.nativeImage.createFromPath(ICON_PATH);
    cached = image && !image.isEmpty() ? image : null;
  } catch {
    cached = null;
  }
  return cached || undefined;
}

// Test seam: forget the cached image.
function resetNyxBrandIcon() {
  cached = undefined;
}

module.exports = { ICON_PATH, nyxBrandIcon, resetNyxBrandIcon };
