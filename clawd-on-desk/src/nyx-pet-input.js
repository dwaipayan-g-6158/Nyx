"use strict";

// Nyx pet input (plan B Task 4, contract C13). Pure gesture logic for the
// hit window: single click opens chat, double click starts voice, three or
// more quick clicks keep the annoyed/flail reaction, and a still 500 ms press
// opens the radial menu. No require(): hit.html loads this file through a
// <script> tag, so it publishes globalThis.NyxPetInput as well as
// module.exports (the same dual export as nyx-mood-map.js).

(function initNyxPetInput(root) {
  const CLICK_WINDOW_MS = 400; // a single resolves this long after its release
  const RAPID_WINDOW_MS = 600; // a double waits this long after the first click
  const LONG_PRESS_MS = 500;
  const HOVER_DWELL_MS = 700;
  const MOVE_TOLERANCE_PX = 3; // same as the hit window's drag threshold

  function call(fn, ...args) {
    if (typeof fn === "function") fn(...args);
  }

  function createPetInput(handlers) {
    const h = handlers || {};
    return {
      onSingleClick() { call(h.openChat); },
      onDoubleClick() { call(h.startVoice); },
      onRapidClicks(count) { call(h.playReaction, count >= 4 ? "flail" : "annoyed"); },
      onLongPress(anchor) { call(h.openRadial, anchor); },
      onDrop(paths) {
        if (!Array.isArray(paths)) return;
        const list = paths.filter((p) => typeof p === "string" && p.length > 0);
        if (list.length) call(h.dropFiles, list);
      },
    };
  }

  function createGestureClassifier(petInput, options) {
    const opts = options || {};
    const now = opts.now || (() => Date.now());
    const setTimeoutFn = opts.setTimeoutFn || ((cb, ms) => setTimeout(cb, ms));
    const clearTimeoutFn = opts.clearTimeoutFn || ((t) => clearTimeout(t));

    let press = null; // { x, y, anchor, timer, fired, moved }
    let seq = null; // { count, firstAt, timer }

    function clearPress() {
      if (press && press.timer !== null) clearTimeoutFn(press.timer);
      press = null;
    }

    function clearSeq() {
      if (seq && seq.timer !== null) clearTimeoutFn(seq.timer);
      seq = null;
    }

    function arm(delay) {
      if (seq.timer !== null) clearTimeoutFn(seq.timer);
      const entry = seq;
      entry.timer = setTimeoutFn(() => {
        if (seq !== entry) return;
        seq = null;
        if (entry.count === 1) petInput.onSingleClick();
        else if (entry.count === 2) petInput.onDoubleClick();
        else petInput.onRapidClicks(entry.count);
      }, Math.max(0, delay));
    }

    function pointerDown(x, y, anchor) {
      clearPress();
      // A sequence already held by an earlier press that never released is
      // stale: drop it so it cannot turn the next click into a double.
      if (seq && seq.timer === null) clearSeq();
      // Another press is under way: hold the pending sequence until its
      // release decides whether it is the next click, a drag or a long press.
      if (seq && seq.timer !== null) {
        clearTimeoutFn(seq.timer);
        seq.timer = null;
      }
      const entry = { x, y, anchor: anchor || null, timer: null, fired: false, moved: false };
      entry.timer = setTimeoutFn(() => {
        if (press !== entry) return;
        entry.timer = null;
        entry.fired = true;
        clearSeq();
        petInput.onLongPress(entry.anchor);
      }, LONG_PRESS_MS);
      press = entry;
    }

    function pointerMove(x, y) {
      if (!press || press.fired || press.moved) return;
      if (Math.abs(x - press.x) > MOVE_TOLERANCE_PX || Math.abs(y - press.y) > MOVE_TOLERANCE_PX) {
        press.moved = true;
        if (press.timer !== null) clearTimeoutFn(press.timer);
        press.timer = null;
        clearSeq();
      }
    }

    // Returns the click's number in the current sequence, or 0 when the
    // release was a long press or a drag and counts as no click.
    function pointerUp() {
      const p = press;
      clearPress();
      if (p && (p.fired || p.moved)) return 0;
      const t = now();
      if (!seq) {
        seq = { count: 1, firstAt: t, timer: null };
        arm(CLICK_WINDOW_MS);
      } else if (seq.count === 1) {
        seq.count = 2;
        arm(seq.firstAt + RAPID_WINDOW_MS - t);
      } else {
        seq.count += 1;
        arm(CLICK_WINDOW_MS);
      }
      return seq.count;
    }

    function cancel() {
      clearPress();
      clearSeq();
    }

    // The press ended without a release (pointercancel, lost capture, blur):
    // drop it unless its long press already fired, and drop a sequence it
    // was holding.
    function abort() {
      if (press && !press.fired) clearPress();
      if (!press && seq && seq.timer === null) clearSeq();
    }

    function cancelBurst() {
      if (seq && seq.count >= 3) clearSeq();
    }

    function isLongPressActive() {
      return !!(press && press.fired);
    }

    return { pointerDown, pointerMove, pointerUp, cancel, cancelBurst, abort, isLongPressActive };
  }

  const api = {
    CLICK_WINDOW_MS,
    RAPID_WINDOW_MS,
    LONG_PRESS_MS,
    HOVER_DWELL_MS,
    MOVE_TOLERANCE_PX,
    createPetInput,
    createGestureClassifier,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.NyxPetInput = api;
})(typeof globalThis !== "undefined" ? globalThis : null);
