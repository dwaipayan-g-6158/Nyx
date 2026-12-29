"use strict";

// The countdown ring on the pet window: it fills over the lead time and then reads "now". It lives in the pet's
// own window, so it follows the pet wherever it walks, hops or is dragged, and never takes a click.
//
// The host sends { start, lead } (times only) on pet:countdown, or null to remove the ring. With plain: true (a focus
// timer or a break) the ring hides itself at the end instead of reading "now". Whose ring it is: nyx-pet-rings.js.
//
// No require(): index.html loads this file through a <script> tag.

(function initNyxPetCountdown(root) {
  const RADIUS = 46;
  const LENGTH = 2 * Math.PI * RADIUS;
  const FIT = 1.45; // ring diameter over the pet's longer side
  const MIN_PX = 64;
  const LABEL_ROOM = 8; // the label reaches this far below the ring

  function createCountdown(d) {
    const element = d.element;
    const arc = element.querySelector(".nyx-countdown-arc");
    const label = element.querySelector("span");
    const now = d.now || Date.now;
    let timer = null;
    let shown = null;
    const viewport = d.viewport || (() => ({ width: root.innerWidth, height: root.innerHeight }));

    // Snug around the pet's visible part (payload.pet, window px), kept inside the window with its label.
    function place(pet) {
      if (!pet || ![pet.x, pet.y, pet.width, pet.height].every(Number.isFinite)) return;
      const view = viewport();
      const size = Math.min(Math.max(Math.max(pet.width, pet.height) * FIT, MIN_PX), Math.min(view.width, view.height) - LABEL_ROOM);
      const within = (v, max) => Math.min(Math.max(v, 0), Math.max(0, max));
      element.style.left = within(pet.x + pet.width / 2 - size / 2, view.width - size) + "px";
      element.style.top = within(pet.y + pet.height / 2 - size / 2, view.height - size - LABEL_ROOM) + "px";
      element.style.width = element.style.height = size + "px";
    }

    const ended = (info) => info.plain === true && info.start <= now();

    function draw() {
      const left = shown.start - now();
      const filled = Math.min(1, Math.max(0, 1 - left / shown.lead));
      arc.style.strokeDasharray = String(LENGTH);
      arc.style.strokeDashoffset = String(LENGTH * (1 - filled));
      label.textContent = left > 0 ? Math.ceil(left / 60000) + " min" : "now";
    }

    function tick() {
      if (ended(shown)) show(null);
      else draw();
    }

    function show(payload) {
      const ok = payload && Number.isFinite(payload.start) && Number.isFinite(payload.lead) && payload.lead > 0 && !ended(payload);
      shown = ok ? payload : null;
      element.hidden = !shown;
      if (shown) {
        place(shown.pet);
        draw();
        if (timer === null) timer = (d.setInterval || setInterval)(tick, 1000);
      } else if (timer !== null) {
        (d.clearInterval || clearInterval)(timer);
        timer = null;
      }
    }

    return { show };
  }

  const api = { createCountdown };
  root.NyxPetCountdown = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
