"use strict";

// ── Nyx pet clock: one move per screen refresh ──
// A timer is not tied to the screen: an 8 ms one lands anywhere between two refreshes, so now and then a refresh got no
// move and the next one got two, and the pet stood still and then jumped. DwmFlush returns when Windows has drawn a
// frame, so a move made then is on every frame once. It waits on a koffi worker thread, never on the main one.
// Same shape as setTimeout and clearTimeout. Only a FRAME_MS wait follows the screen; every other wait, and every wait
// where DwmFlush cannot be used (another OS, switched off, display off, remote session), is an ordinary timer.

const FRAME_MS = 8;
const STUCK_MS = 50; // no frame for this long: the display may be off, so the timer takes the step
const QUICK_MS = 1; // timed after the step's own work, so on a 240 Hz screen a real frame can come after only 2 ms
const QUICK_LIMIT = 3; // this many returns in a row faster than that: DwmFlush is not waiting, use the timer

function loadFlush(options = {}) {
  if ((options.platform || process.platform) !== "win32") return null;
  try {
    const koffi = options.koffi || require("koffi");
    const fn = koffi.load("dwmapi.dll").func("int __stdcall DwmFlush()");
    return (done) => fn.async((err, result) => done(!err && result === 0));
  } catch {
    return null;
  }
}

function createPetClock(options = {}) {
  const setTimeoutFn = options.setTimeout || setTimeout;
  const clearTimeoutFn = options.clearTimeout || clearTimeout;
  const now = options.now || (() => performance.now());
  const isOn = options.isOn || (() => true);
  let flush = options.flush; // undefined until the first frame is asked for
  let waiting = false; // one DwmFlush at a time, so a stuck one never holds more than one worker thread
  let quick = 0;

  function set(fn, ms) {
    const handle = { timer: null, done: false };
    const run = () => {
      if (handle.done) return;
      handle.done = true;
      clearTimeoutFn(handle.timer);
      fn();
    };
    const useTimer = (wait) => { handle.timer = setTimeoutFn(run, wait); };
    if (ms !== FRAME_MS || !isOn()) { useTimer(ms); return handle; }
    if (flush === undefined) flush = loadFlush(options);
    if (!flush || waiting) { useTimer(ms); return handle; }
    const asked = now();
    useTimer(STUCK_MS);
    waiting = true;
    try {
      flush((ok) => {
        waiting = false;
        quick = now() - asked < QUICK_MS ? quick + 1 : 0;
        if (handle.done) return;
        if (ok && quick < QUICK_LIMIT) { run(); return; }
        clearTimeoutFn(handle.timer);
        useTimer(ms);
      });
    } catch {
      waiting = false;
      flush = null;
      clearTimeoutFn(handle.timer);
      useTimer(ms);
    }
    return handle;
  }

  function clear(handle) {
    if (!handle) return;
    handle.done = true;
    clearTimeoutFn(handle.timer);
  }

  return { setTimeout: set, clearTimeout: clear };
}

module.exports = { createPetClock, FRAME_MS };
