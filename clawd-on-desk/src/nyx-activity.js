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

const AGENT_BUSY_STATES = new Set(["thinking", "working", "juggling", "sweeping", "carrying", "notification", "attention", "error"]);

// signals: { inputIdleMs, agentState, inCall, fullscreen }
function classifyActivity(signals = {}) {
  const idle = Number.isFinite(signals.inputIdleMs) ? signals.inputIdleMs : 0;
  if (signals.inCall || signals.fullscreen) return "busy";
  if (AGENT_BUSY_STATES.has(signals.agentState)) return "busy";
  if (idle < BUSY_INPUT_MS) return "busy";
  if (idle >= AWAY_INPUT_MS) return "away";
  return "present";
}

module.exports = { createInputIdleProbe, classifyActivity, BUSY_INPUT_MS, AWAY_INPUT_MS, AGENT_BUSY_STATES };
