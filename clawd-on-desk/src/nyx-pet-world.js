"use strict";

// What Nyx pet life (src/nyx-pet-life.js) can stand on: the floor of every
// display (the bottom of its work area, i.e. the taskbar line) and the top
// edge of every visible window that nothing above it covers.
//
// Windows are read on Windows only, through koffi: EnumWindows walks the
// top-level windows in z-order (topmost first), and each visible, not
// minimised, not cloaked (another virtual desktop), not tool window gives its
// DWM frame rect. The list holds rects only, never titles; appOf() names the
// program of one window, for the local log line about what the pet rests on. Of our
// own process's windows only those ownIds() names are listed. Everything is best effort: without koffi or
// off Windows the probe lists nothing and the pet keeps to the floors.

const WS_EX_TOOLWINDOW = 0x80;
const GWL_EXSTYLE = -20;
const DWMWA_EXTENDED_FRAME_BOUNDS = 9;
const DWMWA_CLOAKED = 14;
const MIN_WINDOW_PX = 120;
const STABLE_MS = 200; // a rect unchanged this long is settled: a window still opening, snapping or dragged is not
// Surfaces stop at least this far from a screen edge shared with another monitor. The engine passes a wider gap, so the
// whole pet window fits: a window that pokes onto a screen of another scale keeps that screen's size and is drawn
// shifted across the edge.
const SEAM_GAP_PX = 24;

// True when no other work area touches this side of wa: what goes past it is hidden, not on a neighbouring monitor.
function isOuterEdge(wa, side, workAreas) {
  const x = side === "left" ? wa.x : wa.x + wa.width;
  return !(workAreas || []).some((o) => o !== wa
    && Math.abs((side === "left" ? o.x + o.width : o.x) - x) <= 2
    && o.y < wa.y + wa.height && o.y + o.height > wa.y);
}

// The x range of a work area a resting pet may cover: the whole of it, less a gap at each shared edge.
function insideScreen(wa, workAreas, gap = SEAM_GAP_PX) {
  return {
    left: wa.x + (isOuterEdge(wa, "left", workAreas) ? 0 : gap),
    right: wa.x + wa.width - (isOuterEdge(wa, "right", workAreas) ? 0 : gap),
  };
}

let koffiTypes = null; // koffi type names are process-global: declare them once

function createWindowRectProbe(options = {}) {
  const isWin = options.isWin != null ? !!options.isWin : process.platform === "win32";
  const none = { list: () => [], rectOf: () => undefined, appOf: () => "" };
  if (!isWin) return none;
  let fn;
  let byId;
  let koffi;
  try {
    koffi = options.koffi || require("koffi");
    const user32 = koffi.load("user32.dll");
    const dwm = koffi.load("dwmapi.dll");
    if (!koffiTypes) {
      koffiTypes = {
        rect: koffi.struct("NyxWorldRECT", { left: "int32", top: "int32", right: "int32", bottom: "int32" }),
        proc: koffi.proto("bool __stdcall NyxWorldEnumProc(void* hwnd, intptr lParam)"),
      };
    }
    fn = {
      EnumWindows: user32.func("bool __stdcall EnumWindows(NyxWorldEnumProc* cb, intptr lParam)"),
      IsWindowVisible: user32.func("bool __stdcall IsWindowVisible(void* hWnd)"),
      IsIconic: user32.func("bool __stdcall IsIconic(void* hWnd)"),
      GetWindowLongW: user32.func("int32 __stdcall GetWindowLongW(void* hWnd, int nIndex)"),
      GetWindowThreadProcessId: user32.func("uint32 __stdcall GetWindowThreadProcessId(void* hWnd, _Out_ uint32* pid)"),
      DwmRect: dwm.func("int32 __stdcall DwmGetWindowAttribute(void* hwnd, uint32 attr, _Out_ NyxWorldRECT* pv, uint32 cb)"),
      DwmInt: dwm.func("int32 __stdcall DwmGetWindowAttribute(void* hwnd, uint32 attr, _Out_ uint32* pv, uint32 cb)"),
    };
    // The same calls taking the window id (an integer) instead of the handle a window list hands over: rectOf().
    byId = {
      IsWindowVisible: user32.func("bool __stdcall IsWindowVisible(intptr hWnd)"),
      IsIconic: user32.func("bool __stdcall IsIconic(intptr hWnd)"),
      DwmRect: dwm.func("int32 __stdcall DwmGetWindowAttribute(intptr hwnd, uint32 attr, _Out_ NyxWorldRECT* pv, uint32 cb)"),
      DwmInt: dwm.func("int32 __stdcall DwmGetWindowAttribute(intptr hwnd, uint32 attr, _Out_ uint32* pv, uint32 cb)"),
    };
  } catch (err) {
    if (typeof options.onError === "function") options.onError(err);
    return none;
  }
  const ownPid = options.pid || process.pid;
  const ownIds = typeof options.ownIds === "function" ? options.ownIds : () => null;
  const toDip = typeof options.toDip === "function" ? options.toDip : (r) => r;

  // Window rects in DIP, topmost first, as { x, y, width, height }.
  function list() {
    const out = [];
    let own = null;
    try { own = ownIds(); } catch { /* only other programs' windows then */ }
    let cb = null;
    try {
      cb = koffi.register((hwnd) => {
        try {
          if (!fn.IsWindowVisible(hwnd) || fn.IsIconic(hwnd)) return true;
          if (fn.GetWindowLongW(hwnd, GWL_EXSTYLE) & WS_EX_TOOLWINDOW) return true;
          const pid = [0];
          fn.GetWindowThreadProcessId(hwnd, pid);
          if (pid[0] === ownPid && !(own && own.has(Number(koffi.address(hwnd))))) return true;
          const cloaked = [0];
          fn.DwmInt(hwnd, DWMWA_CLOAKED, cloaked, 4);
          if (cloaked[0]) return true;
          const r = {};
          if (fn.DwmRect(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, r, 16) !== 0) return true;
          const physical = { x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top };
          if (physical.width < MIN_WINDOW_PX || physical.height < MIN_WINDOW_PX) return true;
          let id = null;
          try { id = Number(koffi.address(hwnd)); } catch { /* the rect is still useful without an id */ }
          out.push({ ...toDip(physical), id: Number.isFinite(id) ? id : null });
        } catch { /* skip this window */ }
        return true;
      }, koffi.pointer(koffiTypes.proc));
      fn.EnumWindows(cb, 0);
    } catch {
      return [];
    } finally {
      if (cb) { try { koffi.unregister(cb); } catch {} }
    }
    return out;
  }

  // One window's rect in DIP by the id list() reported, with the same checks and the same bounds as list(): a direct
  // call, so a ride can follow a dragged window every 33 ms without listing every window. null when the window is
  // gone (closed, hidden, minimized, cloaked, too small); undefined when the call itself failed.
  function rectOf(id) {
    if (!Number.isFinite(id)) return null;
    try {
      if (!byId.IsWindowVisible(id) || byId.IsIconic(id)) return null;
      const cloaked = [0];
      byId.DwmInt(id, DWMWA_CLOAKED, cloaked, 4);
      if (cloaked[0]) return null;
      const r = {};
      if (byId.DwmRect(id, DWMWA_EXTENDED_FRAME_BOUNDS, r, 16) !== 0) return null;
      const physical = { x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top };
      if (physical.width < MIN_WINDOW_PX || physical.height < MIN_WINDOW_PX) return null;
      return { ...toDip(physical), id };
    } catch {
      return undefined;
    }
  }

  // The program file name of one window ("notepad.exe"), "" when it cannot be told.
  let appFns = null;
  function appOf(id) {
    try {
      if (!appFns) {
        const user32 = koffi.load("user32.dll");
        const kernel32 = koffi.load("kernel32.dll");
        appFns = {
          pidOf: user32.func("uint32 __stdcall GetWindowThreadProcessId(intptr hWnd, _Out_ uint32* pid)"),
          open: kernel32.func("intptr __stdcall OpenProcess(uint32 access, int inherit, uint32 pid)"),
          name: kernel32.func("int __stdcall QueryFullProcessImageNameW(intptr process, uint32 flags, void* name, _Inout_ uint32* size)"),
          close: kernel32.func("int __stdcall CloseHandle(intptr handle)"),
        };
      }
      const pid = [0];
      appFns.pidOf(id, pid);
      const proc = pid[0] ? appFns.open(0x1000, 0, pid[0]) : 0; // PROCESS_QUERY_LIMITED_INFORMATION
      if (!proc) return "";
      try {
        const buf = Buffer.alloc(1024);
        const size = [512];
        if (!appFns.name(proc, 0, buf, size)) return "";
        return buf.toString("utf16le", 0, Math.min(size[0], 512) * 2).split(/[\\/]/).pop().toLowerCase();
      } finally {
        appFns.close(proc);
      }
    } catch {
      return "";
    }
  }

  return { list, rectOf, appOf };
}

// The ids of our own windows the pet may stand on: Settings, the pet gallery and other ordinary windows. The pet's two
// windows are passed in `except`; everything else that floats around the pet (chat, bubbles, the ring) is always on top.
function ownWindowIds(windows, except = []) {
  const ids = new Set();
  for (const w of windows || []) {
    if (!w || except.includes(w) || w.isDestroyed() || !w.isVisible() || w.isAlwaysOnTop()) continue;
    const handle = w.getNativeWindowHandle();
    ids.add(Number(handle.length >= 8 ? handle.readBigUInt64LE(0) : handle.readUInt32LE(0)));
  }
  return ids;
}

// Remembers when each window's rect last changed, by window id, so a window that is opening, snapping,
// resizing or being dragged can be told from one that has settled. observe() returns the windows with a
// `stable` flag. A window without an id cannot be followed and counts as stable.
function createTerrainTracker({ stableMs = STABLE_MS } = {}) {
  let seen = new Map(); // id -> { sig, changedAt }
  function observe(windows, nowMs) {
    const next = new Map();
    const out = (windows || []).map((win) => {
      if (win.id == null) return { ...win, stable: true };
      const sig = `${win.x},${win.y},${win.width},${win.height}`;
      const prev = seen.get(win.id);
      const entry = prev && prev.sig === sig ? prev : { sig, changedAt: nowMs };
      next.set(win.id, entry);
      return { ...win, stable: nowMs - entry.changedAt >= stableMs };
    });
    seen = next;
    return out;
  }
  return { observe };
}

function isUsableRect(win) {
  return !!win && [win.x, win.y, win.width, win.height].every(Number.isFinite) && win.width > 0 && win.height > 0;
}

// Subtracts [a, b] from a list of disjoint [left, right] spans.
function subtractSpan(spans, a, b) {
  const out = [];
  for (const [l, r] of spans) {
    if (b <= l || a >= r) { out.push([l, r]); continue; }
    if (a > l) out.push([l, a]);
    if (b < r) out.push([b, r]);
  }
  return out;
}

function workAreaContaining(workAreas, x, y) {
  return workAreas.find((wa) => x >= wa.x && x < wa.x + wa.width && y >= wa.y && y <= wa.y + wa.height) || null;
}

// Ledges a pet of petHeight (visible px) and minWidth can stand on, as
// { left, right, y, kind: "floor" | "window", displayIndex }; a window ledge also has windowId (or null) and stable.
// A window's top edge counts where no window above it in z-order covers the
// band the pet stands in, it lies inside one work area, and the pet fits
// between it and the work area's top.
function computeLedges({ workAreas = [], windows: allWindows = [], petHeight = 100, minWidth = 80, seamGap = SEAM_GAP_PX }) {
  const windows = allWindows.filter(isUsableRect);
  const ledges = [];
  workAreas.forEach((wa, displayIndex) => {
    ledges.push({ ...insideScreen(wa, workAreas, seamGap), y: wa.y + wa.height, kind: "floor", displayIndex });
  });
  windows.forEach((win, index) => {
    const y = win.y;
    const wa = workAreaContaining(workAreas, win.x + win.width / 2, y);
    if (!wa) return;
    if (y - petHeight < wa.y) return; // no room above (maximised windows)
    if (y >= wa.y + wa.height - 8) return; // at the floor already
    const inside = insideScreen(wa, workAreas, seamGap);
    let spans = [[Math.max(win.x, inside.left), Math.min(win.x + win.width, inside.right)]];
    for (let i = 0; i < index && spans.length; i++) {
      const above = windows[i];
      // covers the band [y - petHeight, y + 2]
      if (above.y < y + 2 && above.y + above.height > y - petHeight) {
        spans = subtractSpan(spans, above.x, above.x + above.width);
      }
    }
    for (const [left, right] of spans) {
      if (right - left >= minWidth) {
        ledges.push({ left, right, y, kind: "window", displayIndex: workAreas.indexOf(wa), windowId: win.id == null ? null : win.id, stable: win.stable !== false });
      }
    }
  });
  return ledges;
}

// The ledge the pet stands on: one spanning x within tolerance of y.
function ledgeAt(ledges, x, y, tolerance = 6) {
  return ledges.find((l) => x >= l.left && x <= l.right && Math.abs(l.y - y) <= tolerance) || null;
}

// The nearest ledge below y that spans x (the floor at worst), or null.
function ledgeBelow(ledges, x, y) {
  let best = null;
  for (const l of ledges) {
    if (x < l.left || x > l.right || l.y <= y + 6) continue;
    if (!best || l.y < best.y) best = l;
  }
  return best;
}

module.exports = {
  createWindowRectProbe,
  ownWindowIds,
  createTerrainTracker,
  computeLedges,
  SEAM_GAP_PX,
  isOuterEdge,
  insideScreen,
  ledgeAt,
  ledgeBelow,
  subtractSpan,
  workAreaContaining,
};
