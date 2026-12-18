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

module.exports = { createHudChatGuard };
