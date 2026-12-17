"use strict";

// Step to the previous or next Windows virtual desktop from the session HUD, the way Win+Ctrl+Left / Win+Ctrl+Right
// do. The Win+Tab (Task View) button lives in main.js; this keeps the new chord out of the vendored file.

const CHANNEL = "session-hud:desktop";

// Virtual-key codes. keybd_event flag bits: 1 = extended key, 2 = key up. LWIN and the arrows are extended keys.
const KEY = Object.freeze({ LWIN: 0x5b, CONTROL: 0x11, LEFT: 0x25, RIGHT: 0x27 });
const EXTENDED = 1;
const KEYUP = 2;

function desktopChord(direction) {
  if (direction !== "prev" && direction !== "next") return null;
  return { modifiers: [KEY.LWIN, KEY.CONTROL], key: direction === "prev" ? KEY.LEFT : KEY.RIGHT };
}

const isExtended = (vk) => vk === KEY.LWIN || vk === KEY.LEFT || vk === KEY.RIGHT;

// Presses the modifiers, taps the key, then releases only the modifiers that went down, in reverse order, even when
// a keybd_event call throws: a stuck Windows key would swallow the user's next keystrokes.
function pressChord(keyEvent, { modifiers, key }) {
  const down = [];
  const send = (vk, up) => keyEvent(vk, 0, (isExtended(vk) ? EXTENDED : 0) | (up ? KEYUP : 0), 0);
  try {
    for (const vk of modifiers) {
      send(vk, false);
      down.push(vk);
    }
    send(key, false);
    send(key, true);
  } finally {
    for (const vk of down.reverse()) {
      try { send(vk, true); } catch { /* keep releasing the rest */ }
    }
  }
}

function loadKeyEvent() {
  const user32 = require("koffi").load("user32.dll");
  return user32.func("void __stdcall keybd_event(uint8_t, uint8_t, uint32_t, uintptr_t)");
}

function registerDesktopSwitch({ ipcMain, getHudWebContents, loadKeyEvent: load = loadKeyEvent }) {
  let keyEvent = null;
  ipcMain.handle(CHANNEL, (event, direction) => {
    if (event.sender !== getHudWebContents()) throw new Error("HUD only");
    const chord = desktopChord(direction);
    if (!chord) throw new Error("direction must be prev or next");
    if (!keyEvent) keyEvent = load();
    pressChord(keyEvent, chord);
  });
}

module.exports = { CHANNEL, KEY, desktopChord, pressChord, registerDesktopSwitch };
