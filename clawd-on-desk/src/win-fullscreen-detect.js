"use strict";

// ── Windows: detect whether the foreground window is fullscreen ──
//
// The topmost watchdog (topmost-runtime.js) re-asserts the pet/hit windows to
// the "pop-up-menu" level every few seconds, and guardAlwaysOnTop fights back
// whenever something else grabs topmost. On Windows that means a fullscreen
// game/video keeps getting interrupted: the pet claws its way back on top
// roughly every watchdog tick (#538).
//
// This probe lets the watchdog ask "is a real fullscreen app the foreground
// right now?" and, if so, stand down for that cycle — the pet naturally falls
// behind the fullscreen content and pops back once the user exits fullscreen.
//
// Everything here is best-effort: if koffi/user32 is unavailable the factory
// returns a probe that always answers false, so the watchdog keeps its current
// behavior rather than ever hiding the pet because the FFI broke.

// A maximized normal window covers the work area but leaves the taskbar strip,
// so its rect stops short of the full monitor. A fullscreen app covers the
// whole monitor (rcMonitor). A couple of px of slack absorbs DPI rounding
// without mistaking a maximized window for fullscreen.
const FULLSCREEN_TOLERANCE_PX = 2;

const MONITOR_DEFAULTTONEAREST = 2;

// Pure geometry: does the window rect cover the entire monitor rect (not just
// the work area)? Exported so the decision logic is unit-testable without FFI.
function rectCoversMonitor(winRect, monitorRect, tolerance = FULLSCREEN_TOLERANCE_PX) {
  if (!winRect || !monitorRect) return false;
  return (
    winRect.left <= monitorRect.left + tolerance &&
    winRect.top <= monitorRect.top + tolerance &&
    winRect.right >= monitorRect.right - tolerance &&
    winRect.bottom >= monitorRect.bottom - tolerance
  );
}

// Returns a function `() => boolean` that reports whether the current
// foreground window covers its whole monitor. Never throws; degrades to a
// constant-false probe off Windows or when the FFI cannot be loaded.
function createForegroundFullscreenProbe(options = {}) {
  const isWin = options.isWin != null ? !!options.isWin : process.platform === "win32";
  const noop = () => false;
  if (!isWin) return noop;

  let GetForegroundWindow;
  let GetWindowRect;
  let MonitorFromWindow;
  let GetMonitorInfoW;
  let monitorInfoSize;
  try {
    const koffi = options.koffi || require("koffi");
    const user32 = koffi.load("user32.dll");
    // LONG is 32-bit even on Win64 (LLP64); use int32 to be unambiguous.
    koffi.struct("ClawdRECT", { left: "int32", top: "int32", right: "int32", bottom: "int32" });
    koffi.struct("ClawdMONITORINFO", {
      cbSize: "uint32",
      rcMonitor: "ClawdRECT",
      rcWork: "ClawdRECT",
      dwFlags: "uint32",
    });
    monitorInfoSize = koffi.sizeof("ClawdMONITORINFO");
    GetForegroundWindow = user32.func("void* __stdcall GetForegroundWindow()");
    GetWindowRect = user32.func("bool __stdcall GetWindowRect(void* hWnd, _Out_ ClawdRECT* lpRect)");
    MonitorFromWindow = user32.func("void* __stdcall MonitorFromWindow(void* hWnd, uint32 dwFlags)");
    GetMonitorInfoW = user32.func("bool __stdcall GetMonitorInfoW(void* hMonitor, _Inout_ ClawdMONITORINFO* lpmi)");
  } catch (err) {
    if (typeof options.onError === "function") options.onError(err);
    return noop;
  }

  return function isForegroundFullscreen() {
    try {
      const hwnd = GetForegroundWindow();
      if (!hwnd) return false;

      const winRect = {};
      if (!GetWindowRect(hwnd, winRect)) return false;

      const hMonitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
      if (!hMonitor) return false;

      const info = { cbSize: monitorInfoSize, rcMonitor: {}, rcWork: {}, dwFlags: 0 };
      if (!GetMonitorInfoW(hMonitor, info)) return false;

      return rectCoversMonitor(winRect, info.rcMonitor);
    } catch {
      // Any FFI hiccup at call time: behave as "not fullscreen" so the
      // watchdog keeps the pet visible rather than hiding it on an error.
      return false;
    }
  };
}

// ── Windows: the foreground window's title and process (Nyx meeting detection) ──
//
// Independent of the fullscreen probe above: it declares no koffi struct (koffi type names are
// global) and needs only handles, ints and UTF-16 buffers. Titles are returned to the caller and
// never logged here. Never throws; off Windows or when the FFI fails, foreground() is null and
// inspect() reports a dead window.
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
const TITLE_CHARS = 512;

function createForegroundWindowProbe(options = {}) {
  const isWin = options.isWin != null ? !!options.isWin : process.platform === "win32";
  const dead = { foreground: () => null, inspect: () => ({ alive: false, title: "" }) };
  if (!isWin) return dead;

  let koffi;
  let fn;
  try {
    koffi = options.koffi || require("koffi");
    const user32 = koffi.load("user32.dll");
    const kernel32 = koffi.load("kernel32.dll");
    fn = {
      GetForegroundWindow: user32.func("void* __stdcall GetForegroundWindow()"),
      GetWindowTextW: user32.func("int __stdcall GetWindowTextW(void* hWnd, void* lpString, int nMaxCount)"),
      GetWindowThreadProcessId: user32.func("uint32 __stdcall GetWindowThreadProcessId(void* hWnd, _Out_ uint32* lpdwProcessId)"),
      IsWindow: user32.func("int __stdcall IsWindow(void* hWnd)"),
      OpenProcess: kernel32.func("void* __stdcall OpenProcess(uint32 dwDesiredAccess, int bInheritHandle, uint32 dwProcessId)"),
      QueryFullProcessImageNameW: kernel32.func("int __stdcall QueryFullProcessImageNameW(void* hProcess, uint32 dwFlags, void* lpExeName, _Inout_ uint32* lpdwSize)"),
      CloseHandle: kernel32.func("int __stdcall CloseHandle(void* hObject)"),
    };
  } catch (err) {
    if (typeof options.onError === "function") options.onError(err);
    return dead;
  }

  function titleOf(hwnd) {
    const buf = Buffer.alloc(TITLE_CHARS * 2);
    const n = fn.GetWindowTextW(hwnd, buf, TITLE_CHARS);
    return n > 0 ? buf.toString("utf16le", 0, Math.min(n, TITLE_CHARS) * 2) : "";
  }

  function exeOf(hwnd) {
    const pid = [0];
    fn.GetWindowThreadProcessId(hwnd, pid);
    if (!pid[0]) return "";
    const proc = fn.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid[0]);
    if (!proc) return "";
    try {
      const buf = Buffer.alloc(1024);
      const len = [512];
      if (!fn.QueryFullProcessImageNameW(proc, 0, buf, len)) return "";
      const full = buf.toString("utf16le", 0, Math.min(len[0], 512) * 2);
      return full.split(/[\\/]/).pop().toLowerCase();
    } finally {
      fn.CloseHandle(proc);
    }
  }

  return {
    // withTitle false: the title is not read at all.
    foreground({ withTitle = true } = {}) {
      try {
        const hwnd = fn.GetForegroundWindow();
        if (!hwnd) return null;
        return { handle: hwnd, id: String(koffi.address(hwnd)), title: withTitle ? titleOf(hwnd) : "", exe: exeOf(hwnd) };
      } catch {
        return null;
      }
    },
    inspect(handle) {
      try {
        if (!handle || !fn.IsWindow(handle)) return { alive: false, title: "" };
        return { alive: true, title: titleOf(handle) };
      } catch {
        return { alive: false, title: "" };
      }
    },
  };
}

module.exports = {
  createForegroundWindowProbe,
  createForegroundFullscreenProbe,
  rectCoversMonitor,
  FULLSCREEN_TOLERANCE_PX,
};
