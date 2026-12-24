"use strict";

// How busy the owner is, for Nyx pet life: "busy", "present" or "away".
// Input idle time comes from GetLastInputInfo (koffi, Windows): only the time
// since the last key or mouse input, never which key. Off Windows the probe
// falls back to the caller's mouse-still time.

const BUSY_INPUT_MS = 5000;
const AWAY_INPUT_MS = 5 * 60 * 1000;

function createInputIdleProbe(options = {}) {
  const isWin = options.isWin != null ? !!options.isWin : process.platform === "win32";
  const fallback = typeof options.fallback === "function" ? options.fallback : () => null;
  if (!isWin) return fallback;
  let GetLastInputInfo;
  let GetTickCount;
  try {
    const koffi = options.koffi || require("koffi");
    const user32 = koffi.load("user32.dll");
    const kernel32 = koffi.load("kernel32.dll");
    try { koffi.struct("NyxLASTINPUTINFO", { cbSize: "uint32", dwTime: "uint32" }); } catch { /* declared already */ }
    GetLastInputInfo = user32.func("bool __stdcall GetLastInputInfo(_Inout_ NyxLASTINPUTINFO* plii)");
    GetTickCount = kernel32.func("uint32 __stdcall GetTickCount()");
  } catch (err) {
    if (typeof options.onError === "function") options.onError(err);
    return fallback;
  }
  // ms since the last input anywhere on the session, or the fallback's answer.
  return function inputIdleMs() {
    try {
      const info = { cbSize: 8, dwTime: 0 };
      if (!GetLastInputInfo(info)) return fallback();
      return (GetTickCount() - info.dwTime) >>> 0; // both wrap at 2^32 ms
    } catch {
      return fallback();
    }
  };
}

// Keyboard-only activity for "only typing counts as busy". The pet's own window
// registers for keyboard Raw Input with RIDEV_INPUTSINK, so WM_INPUT arrives
// while another app has focus. Each message only stamps the time: the key is
// never read (GetRawInputData is not called). Re-registers when the window is
// recreated. Returns null from typingIdleMs() when it cannot listen, so the
// caller falls back to all input.
const WM_INPUT = 0x00ff;
const RIDEV_INPUTSINK = 0x00000100;
const HID_USAGE_PAGE_GENERIC = 0x01;
const HID_USAGE_GENERIC_KEYBOARD = 0x06;

function createTypingProbe(options = {}) {
  const isWin = options.isWin != null ? !!options.isWin : process.platform === "win32";
  const getWindow = typeof options.getWindow === "function" ? options.getWindow : () => null;
  const now = typeof options.now === "function" ? options.now : Date.now;
  const onError = typeof options.onError === "function" ? options.onError : () => {};
  let register = null;
  let attached = null; // the BrowserWindow we hooked
  let lastKeyAt = now();
  let failed = !isWin;

  function load() {
    const koffi = options.koffi || require("koffi");
    const user32 = koffi.load("user32.dll");
    let device;
    try {
      device = koffi.struct("NyxRAWINPUTDEVICE", { usUsagePage: "uint16", usUsage: "uint16", dwFlags: "uint32", hwndTarget: "uintptr_t" });
    } catch {
      device = "NyxRAWINPUTDEVICE"; // declared already
    }
    const fn = user32.func("bool __stdcall RegisterRawInputDevices(NyxRAWINPUTDEVICE* devices, uint32 count, uint32 size)");
    const size = koffi.sizeof(device);
    return (hwnd) => fn([{ usUsagePage: HID_USAGE_PAGE_GENERIC, usUsage: HID_USAGE_GENERIC_KEYBOARD, dwFlags: RIDEV_INPUTSINK, hwndTarget: hwnd }], 1, size);
  }

  function attach() {
    const win = getWindow();
    if (!win || (typeof win.isDestroyed === "function" && win.isDestroyed())) return false;
    if (win === attached) return true;
    try {
      if (!register) register = load();
      const handle = win.getNativeWindowHandle();
      const hwnd = handle.length >= 8 ? handle.readBigUInt64LE(0) : BigInt(handle.readUInt32LE(0));
      if (!register(hwnd)) throw new Error("RegisterRawInputDevices failed");
      win.hookWindowMessage(WM_INPUT, () => { lastKeyAt = now(); });
      attached = win;
      return true;
    } catch (err) {
      failed = true;
      onError(err);
      return false;
    }
  }

  return {
    // ms since the last key press anywhere in the session, or null when unknown.
    typingIdleMs() {
      if (failed || !attach()) return null;
      return Math.max(0, now() - lastKeyAt);
    },
  };
}

const AGENT_BUSY_STATES = new Set(["thinking", "working", "juggling", "sweeping", "carrying", "notification", "attention", "error"]);

// An agent getting on with its work. The rest of the busy states want the owner's eye.
const AGENT_WORK_STATES = new Set(["thinking", "working", "juggling", "sweeping", "carrying"]);

// signals: { inputIdleMs, typingIdleMs, agentState, inCall, fullscreen, roamWhileWorking }
// Busy is typing (any input when typingIdleMs is unknown); away is no input at all.
function classifyActivity(signals = {}) {
  const idle = Number.isFinite(signals.inputIdleMs) ? signals.inputIdleMs : 0;
  const busyIdle = Number.isFinite(signals.typingIdleMs) ? signals.typingIdleMs : idle;
  if (signals.inCall || signals.fullscreen) return "busy";
  if (AGENT_BUSY_STATES.has(signals.agentState) && !(signals.roamWhileWorking && AGENT_WORK_STATES.has(signals.agentState))) return "busy";
  if (busyIdle < BUSY_INPUT_MS) return "busy";
  if (idle >= AWAY_INPUT_MS) return "away";
  return "present";
}

module.exports = { createInputIdleProbe, createTypingProbe, classifyActivity, BUSY_INPUT_MS, AWAY_INPUT_MS, AGENT_BUSY_STATES, AGENT_WORK_STATES };
