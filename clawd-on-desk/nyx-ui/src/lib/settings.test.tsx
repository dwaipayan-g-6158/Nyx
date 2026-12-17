import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeBridge } from "./fake-bridge";
import { petSizeToPref, prefToPetSize, updateSetting, useSettings } from "./settings";

describe("updateSetting", () => {
  it("invokes settings.update with { key, value } and returns the result", async () => {
    const bridge = fakeBridge();
    await expect(updateSetting(bridge, "nyxTheme", "dark")).resolves.toEqual({ status: "ok" });
    expect(bridge.payloads("settings", "update")).toEqual([{ key: "nyxTheme", value: "dark" }]);
  });

  it("turns a missing result into ok and a rejection into an error result", async () => {
    await expect(updateSetting(fakeBridge({ "settings.update": undefined }), "a", 1)).resolves.toEqual({ status: "ok" });
    const failing = fakeBridge({ "settings.update": () => { throw new Error("sender not allowed"); } });
    await expect(updateSetting(failing, "a", 1)).resolves.toEqual({ status: "error", message: "sender not allowed" });
  });
});

describe("useSettings", () => {
  it("loads the snapshot, writes a key and refetches", async () => {
    const bridge = fakeBridge();
    const { result } = renderHook(() => useSettings(bridge));
    await waitFor(() => expect(result.current.snapshot).not.toBeNull());
    expect(result.current.snapshot?.nyxTheme).toBe("system");
    let ok = false;
    await act(async () => { ok = await result.current.update("nyxTheme", "dark"); });
    expect(ok).toBe(true);
    expect(result.current.snapshot?.nyxTheme).toBe("dark");
    expect(result.current.error).toBeNull();
    expect(bridge.payloads("settings", "getSnapshot")).toHaveLength(2);
  });

  it("keeps the snapshot, sets error and returns false when the controller refuses", async () => {
    const bridge = fakeBridge({ "settings.update": { status: "error", message: "locked" } });
    const { result } = renderHook(() => useSettings(bridge));
    await waitFor(() => expect(result.current.snapshot).not.toBeNull());
    let ok = true;
    await act(async () => { ok = await result.current.update("nyxHighContrast", true); });
    expect(ok).toBe(false);
    expect(result.current.error).toBe("locked");
    expect(result.current.snapshot?.nyxHighContrast).toBe(false);
    expect(bridge.payloads("settings", "getSnapshot")).toHaveLength(1);
  });

  it("clears an old error on the next successful write", async () => {
    let refuse = true;
    const bridge = fakeBridge({ "settings.update": () => (refuse ? { status: "error", message: "locked" } : { status: "ok" }) });
    const { result } = renderHook(() => useSettings(bridge));
    await waitFor(() => expect(result.current.snapshot).not.toBeNull());
    await act(async () => { await result.current.update("soundMuted", true); });
    expect(result.current.error).toBe("locked");
    refuse = false;
    await act(async () => { await result.current.update("soundMuted", true); });
    expect(result.current.error).toBeNull();
  });

  it("reports a snapshot that cannot be read", async () => {
    const bridge = fakeBridge({ "settings.getSnapshot": () => { throw new Error("no controller"); } });
    const { result } = renderHook(() => useSettings(bridge));
    await waitFor(() => expect(result.current.error).toBe("no controller"));
    expect(result.current.snapshot).toBeNull();
  });
});

describe("command", () => {
  it("runs a settings command and refetches", async () => {
    const bridge = fakeBridge();
    const { result } = renderHook(() => useSettings(bridge));
    await waitFor(() => expect(result.current.snapshot).not.toBeNull());
    let ok = false;
    await act(async () => { ok = await result.current.command("resizePet", "P:12"); });
    expect(ok).toBe(true);
    expect(bridge.payloads("settings", "command")).toEqual([{ action: "resizePet", payload: "P:12" }]);
    expect(result.current.snapshot?.size).toBe("P:12");
  });

  it("returns false and sets the error when the command is refused", async () => {
    const bridge = fakeBridge({ "settings.command": { status: "error", message: "no window" } });
    const { result } = renderHook(() => useSettings(bridge));
    await waitFor(() => expect(result.current.snapshot).not.toBeNull());
    let ok = true;
    await act(async () => { ok = await result.current.command("resizePet", "P:12"); });
    expect(ok).toBe(false);
    expect(result.current.error).toBe("no window");
  });
});

describe("pet size", () => {
  it("maps the 1..100 slider to the P:<n> pref and back", () => {
    expect(petSizeToPref(30)).toBe("P:9");
    expect(petSizeToPref(100)).toBe("P:30");
    expect(petSizeToPref(1)).toBe("P:0.3");
    expect(prefToPetSize("P:9")).toBe(30);
    expect(prefToPetSize("P:30")).toBe(100);
  });

  it("tolerates the legacy S, M and L keys and junk", () => {
    for (const legacy of ["S", "M", "L", "", "huge", undefined]) {
      const ui = prefToPetSize(legacy as string | undefined);
      expect(ui).toBeGreaterThanOrEqual(1);
      expect(ui).toBeLessThanOrEqual(100);
    }
  });
});
