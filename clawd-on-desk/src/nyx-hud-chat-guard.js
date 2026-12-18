"use strict";

// Keeps the hover strip (the session HUD) and the chat window from overlapping.
// main.js builds one once the HUD exists:
//   - the chat window calls onChatOpen() as it opens: the strip drops its hover reveal
//     and re-syncs, so it is hidden before the chat shows;
//   - the revealSessionHud handler asks allowReveal() and ignores hover reveals while
//     the chat is open.
// A pinned strip (the always-show setting) is the owner's choice: the re-sync keeps it.

function createHudChatGuard({ getHud, syncHud, isChatOpen }) {
  function onChatOpen() {
    let hud = null;
    // main.js hands over a const that may not be initialised yet.
    try { hud = getHud(); } catch { hud = null; }
    if (hud && typeof hud.clearReveal === "function") hud.clearReveal();
    syncHud();
  }

  function allowReveal() {
    return !isChatOpen();
  }

  return { onChatOpen, allowReveal };
}

// True while the chat window is open. Reads the module itself, not nyxChat(): that is null while
// the nyxUiChat flag is off, yet ask and startWithDocument still open this window.
function isChatModuleOpen(getChat) {
  try {
    const chat = getChat();
    return !!chat && typeof chat.isOpen === "function" && !!chat.isOpen();
  } catch {
    return false;
  }
}

module.exports = { createHudChatGuard, isChatModuleOpen };
