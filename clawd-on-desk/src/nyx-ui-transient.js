"use strict";

// Shared by the palette and the radial menu: windows that close when they lose
// focus, without closing while a native dialog or a slow native call runs for them.

const holds = new Map();

function isHeld(id) {
  return (holds.get(id) || 0) > 0;
}

// Keeps the window armed for id from closing on blur until the promise settles.
// The promise's value or rejection passes through; the hold is released either way.
function holdOpen(id, promise) {
  holds.set(id, (holds.get(id) || 0) + 1);
  const release = () => {
    const left = (holds.get(id) || 1) - 1;
    if (left > 0) holds.set(id, left);
    else holds.delete(id);
  };
  return Promise.resolve(promise).finally(release);
}

// Calls close() when win loses focus. A blur before the first focus is ignored
// (Windows can blur a window it has just created), and so is a blur while
// holdOpen(id, ...) is pending: a native file dialog takes the focus away.
// Re-arm on every show of a window that is kept alive.
function armBlurClose(id, win, close) {
  let focused = false;
  const onFocus = () => { focused = true; };
  const onBlur = () => {
    if (!focused || isHeld(id)) return;
    close();
  };
  win.on("focus", onFocus);
  win.on("blur", onBlur);
  let disposed = false;
  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      win.removeListener("focus", onFocus);
      win.removeListener("blur", onBlur);
    },
  };
}

module.exports = { armBlurClose, holdOpen, isHeld };
