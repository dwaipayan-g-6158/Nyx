"use strict";

// How the pet window changes from one art file to the next. Pet life (state "roam") changes art often, and a hard cut
// between two poses reads as a stutter: the new art fades in over the old, which stays underneath until the new one is
// fully there and only then fades, so the pet never turns see-through and a bigger old pose does not pop away. A theme's own transitions win, and an alert cuts in at once.
//
// No require(): index.html loads this file through a <script> tag, so it publishes globalThis.NyxPetSwap as well as
// module.exports.

(function initNyxPetSwap(root) {
  const SOFT_IN_MS = 120;
  const SOFT_HOLD_MS = 160; // a little past the fade in, which starts a frame or two late
  const SOFT_OUT_MS = 90;
  const ALERTS = new Set(["error", "notification", "attention"]);

  // { inMs, holdMs, outMs }: fade the new art in; keep the old for holdMs, then fade it out (0: it goes at once).
  function swapFades({ to, from, state, fromState, transitions }) {
    const own = transitions || {};
    const inMs = (own[to] && own[to].in) || 0;
    const outMs = (from && own[from] && own[from].out) || 0;
    const soft = !inMs && !outMs && !!from && !ALERTS.has(state) && (state === "roam" || fromState === "roam");
    return soft ? { inMs: SOFT_IN_MS, holdMs: SOFT_HOLD_MS, outMs: SOFT_OUT_MS } : { inMs, holdMs: 0, outMs };
  }

  const api = { swapFades };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.NyxPetSwap = api;
})(typeof globalThis !== "undefined" ? globalThis : null);
