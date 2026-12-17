"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");

const {
  createForegroundWindowProbe,
  createForegroundFullscreenProbe,
  rectCoversMonitor,
  FULLSCREEN_TOLERANCE_PX,
} = require("../src/win-fullscreen-detect");

// A koffi stand-in: load().func(signature) returns a stub keyed off the API
// name, mimicking koffi's _Out_/_Inout_ marshalling by writing into the passed
// struct objects. Lets us drive the probe's decision chain without real FFI.
function fakeKoffi(behavior) {
  return {
    load() {
      return {
        func(signature) {
          if (signature.includes("GetForegroundWindow")) {
            return () => behavior.hwnd;
          }
          if (signature.includes("GetWindowRect")) {
            return (_hwnd, rectOut) => {
              if (behavior.winRect) Object.assign(rectOut, behavior.winRect);
              return behavior.getWindowRect !== false;
            };
          }
          if (signature.includes("MonitorFromWindow")) {
            return () => behavior.hMonitor;
          }
          if (signature.includes("GetMonitorInfoW")) {
            return (_h, infoOut) => {
              if (behavior.monitorRect) infoOut.rcMonitor = behavior.monitorRect;
              return behavior.getMonitorInfo !== false;
            };
          }
          throw new Error(`unexpected func: ${signature}`);
        },
      };
    },
    struct() {},
    sizeof() {
      return 40;
    },
  };
}

const MONITOR = { left: 0, top: 0, right: 1920, bottom: 1080 };
const FULLSCREEN_RECT = { left: 0, top: 0, right: 1920, bottom: 1080 };
// Maximized normal window: covers work area but leaves the 40px taskbar strip.
const MAXIMIZED_RECT = { left: 0, top: 0, right: 1920, bottom: 1040 };

describe("rectCoversMonitor", () => {
  it("treats an exact monitor-covering window as fullscreen", () => {
    assert.strictEqual(rectCoversMonitor(FULLSCREEN_RECT, MONITOR), true);
  });

  it("does not treat a maximized (work-area) window as fullscreen", () => {
    assert.strictEqual(rectCoversMonitor(MAXIMIZED_RECT, MONITOR), false);
  });

  it("absorbs sub-tolerance DPI rounding", () => {
    const rect = {
      left: FULLSCREEN_TOLERANCE_PX,
      top: FULLSCREEN_TOLERANCE_PX,
      right: 1920 - FULLSCREEN_TOLERANCE_PX,
      bottom: 1080 - FULLSCREEN_TOLERANCE_PX,
    };
    assert.strictEqual(rectCoversMonitor(rect, MONITOR), true);
  });

  it("returns false for missing rects", () => {
    assert.strictEqual(rectCoversMonitor(null, MONITOR), false);
    assert.strictEqual(rectCoversMonitor(FULLSCREEN_RECT, null), false);
  });
});

describe("createForegroundFullscreenProbe", () => {
  it("returns a constant-false probe off Windows", () => {
    const probe = createForegroundFullscreenProbe({ isWin: false });
    assert.strictEqual(typeof probe, "function");
    assert.strictEqual(probe(), false);
  });

  it("degrades to constant-false (and reports) when the FFI fails to load", () => {
    let reported = null;
    const probe = createForegroundFullscreenProbe({
      isWin: true,
      koffi: { load() { throw new Error("user32 unavailable"); } },
      onError: (err) => { reported = err; },
    });
    assert.strictEqual(probe(), false);
    assert.ok(reported instanceof Error);
  });

  it("reports fullscreen when the foreground window covers the monitor", () => {
    const probe = createForegroundFullscreenProbe({
      isWin: true,
      koffi: fakeKoffi({ hwnd: {}, hMonitor: {}, winRect: FULLSCREEN_RECT, monitorRect: MONITOR }),
    });
    assert.strictEqual(probe(), true);
  });

  it("reports not-fullscreen for a merely maximized foreground window", () => {
    const probe = createForegroundFullscreenProbe({
      isWin: true,
      koffi: fakeKoffi({ hwnd: {}, hMonitor: {}, winRect: MAXIMIZED_RECT, monitorRect: MONITOR }),
    });
    assert.strictEqual(probe(), false);
  });

  it("reports not-fullscreen when there is no foreground window", () => {
    const probe = createForegroundFullscreenProbe({
      isWin: true,
      koffi: fakeKoffi({ hwnd: null }),
    });
    assert.strictEqual(probe(), false);
  });

  it("reports not-fullscreen when a native call fails", () => {
    const probe = createForegroundFullscreenProbe({
      isWin: true,
      koffi: fakeKoffi({ hwnd: {}, getWindowRect: false }),
    });
    assert.strictEqual(probe(), false);
  });
});

describe("createForegroundWindowProbe", () => {
  it("degrades off Windows and on FFI failure", () => {
    const off = createForegroundWindowProbe({ isWin: false });
    assert.strictEqual(off.foreground(), null);
    assert.deepStrictEqual(off.inspect({}), { alive: false, title: "" });
    let seen = null;
    const broken = createForegroundWindowProbe({ isWin: true, koffi: { load() { throw new Error("no ffi"); } }, onError: (e) => { seen = e; } });
    assert.strictEqual(broken.foreground(), null);
    assert.match(seen.message, /no ffi/);
  });

  it("reads the title and lower-cased image name of the foreground window", () => {
    const hwnd = { hwnd: 1 };
    const text = (s, buf) => { buf.write(s, 0, "utf16le"); return s.length; };
    const k = {
      address: () => 4242,
      out: (t) => t, pointer: (t) => t,
      load(name) {
        return {
          func(sig) {
            if (sig.includes("GetForegroundWindow")) return () => hwnd;
            if (sig.includes("GetWindowTextW")) return (_h, buf) => text("Q3 review | Microsoft Teams", buf);
            if (sig.includes("GetWindowThreadProcessId")) return (_h, pid) => { pid[0] = 77; return 1; };
            if (sig.includes("IsWindow")) return () => true;
            if (sig.includes("OpenProcess")) return () => ({ proc: 77 });
            if (sig.includes("QueryFullProcessImageNameW")) return (_h, _f, buf, len) => { const s = "C:\\Apps\\MS-Teams.EXE"; buf.write(s, 0, "utf16le"); len[0] = s.length; return true; };
            if (sig.includes("CloseHandle")) return () => true;
            throw new Error("unexpected " + name + " " + sig);
          },
        };
      },
    };
    const probe = createForegroundWindowProbe({ isWin: true, koffi: k });
    const fg = probe.foreground();
    assert.deepStrictEqual({ id: fg.id, title: fg.title, exe: fg.exe }, { id: "4242", title: "Q3 review | Microsoft Teams", exe: "ms-teams.exe" });
    assert.strictEqual(fg.handle, hwnd);
    assert.deepStrictEqual(probe.inspect(hwnd), { alive: true, title: "Q3 review | Microsoft Teams" });
  });
});
