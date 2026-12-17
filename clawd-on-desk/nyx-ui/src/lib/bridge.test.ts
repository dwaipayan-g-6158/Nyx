import { describe, expect, it, vi } from "vitest";
import { createBridge, getRawBridge, type RawNyx } from "./bridge";

function makeRaw(invoke: RawNyx["invoke"]): RawNyx {
  return { surface: "hello", invoke, on: vi.fn(() => () => {}) };
}

describe("createBridge", () => {
  it("resolves app.getInfo through raw.invoke", async () => {
    const info = { version: "0.19.2", platform: "win32", sidecarUrl: "http://127.0.0.1:18765", surface: "hello" };
    const invoke = vi.fn().mockResolvedValue(info);
    const bridge = createBridge(makeRaw(invoke));
    await expect(bridge.app.getInfo()).resolves.toEqual(info);
    expect(invoke).toHaveBeenCalledWith("app", "getInfo", undefined);
  });

  it("rejects with the same message when raw.invoke rejects", async () => {
    const invoke = vi.fn().mockRejectedValue(new Error("sender not allowed"));
    const bridge = createBridge(makeRaw(invoke));
    await expect(bridge.app.getInfo()).rejects.toThrow("sender not allowed");
  });

  it("maps the settings and store wrappers onto their domains", async () => {
    const invoke = vi.fn().mockResolvedValue(null);
    const bridge = createBridge(makeRaw(invoke));
    await bridge.app.closeSurface();
    await bridge.settings.getSnapshot();
    await bridge.settings.command("setTheme", { id: "x" });
    await bridge.store.read();
    await bridge.store.patch([{ op: "setSetting", key: "recall", value: true }]);
    expect(invoke.mock.calls).toEqual([
      ["app", "closeSurface", undefined],
      ["settings", "getSnapshot", undefined],
      ["settings", "command", { action: "setTheme", payload: { id: "x" } }],
      ["store", "read", undefined],
      ["store", "patch", [{ op: "setSetting", key: "recall", value: true }]],
    ]);
  });
});

describe("app.openSurface and settings.update", () => {
  it("call app.openSurface with { id } and settings.update with { key, value }", async () => {
    const invoke = vi.fn().mockResolvedValue({ status: "ok" });
    const bridge = createBridge(makeRaw(invoke));
    await expect(bridge.app.openSurface("gallery")).resolves.toEqual({ status: "ok" });
    await expect(bridge.settings.update("nyxTheme", "dark")).resolves.toEqual({ status: "ok" });
    expect(invoke.mock.calls).toEqual([
      ["app", "openSurface", { id: "gallery" }],
      ["settings", "update", { key: "nyxTheme", value: "dark" }],
    ]);
  });
});

describe("work 3 wrappers", () => {
  it("map openSurface sections, openExternal, minimize, setSize, reset and shortcut recording onto their domains", async () => {
    const invoke = vi.fn().mockResolvedValue(undefined);
    const bridge = createBridge(makeRaw(invoke));
    await bridge.app.openSurface("settings", { section: "ai-engine" });
    await bridge.app.openSurface("settings", {});
    await bridge.app.openExternal("https://github.com/x");
    await bridge.app.minimize();
    await bridge.app.setSize({ width: 360, height: 96 });
    await bridge.settings.resetToDefaults();
    await bridge.settings.getShortcutFailures();
    await bridge.settings.enterShortcutRecording("togglePet");
    await bridge.settings.exitShortcutRecording();
    expect(invoke.mock.calls).toEqual([
      ["app", "openSurface", { id: "settings", section: "ai-engine" }],
      ["app", "openSurface", { id: "settings" }],
      ["app", "openExternal", { url: "https://github.com/x" }],
      ["app", "minimize", undefined],
      ["app", "setSize", { width: 360, height: 96 }],
      ["settings", "resetToDefaults", undefined],
      ["settings", "getShortcutFailures", undefined],
      ["settings", "enterShortcutRecording", { actionId: "togglePet" }],
      ["settings", "exitShortcutRecording", undefined],
    ]);
  });
});

describe("getRawBridge", () => {
  it("throws when window.nyx is missing", () => {
    expect(() => getRawBridge({})).toThrow(/window.nyx is not available/);
  });

  it("returns window.nyx when present", () => {
    const raw = makeRaw(vi.fn());
    expect(getRawBridge({ nyx: raw })).toBe(raw);
  });
});
