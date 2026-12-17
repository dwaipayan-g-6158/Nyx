import { describe, expect, it } from "vitest";
import { buildAccelerator, classifyShortcutError, eventToAccelerator, formatAccelerator, formatPartial } from "./shortcuts";

const key = (o: Partial<Parameters<typeof buildAccelerator>[0]> & { key: string }) => ({ ctrlKey: false, shiftKey: false, altKey: false, ...o });

describe("eventToAccelerator", () => {
  it("joins modifiers in Electron's order and upper-cases letters", () => {
    expect(eventToAccelerator({ key: "K", ctrlKey: true, shiftKey: true, altKey: false })).toBe("CommandOrControl+Shift+K");
    expect(eventToAccelerator(key({ key: "m", ctrlKey: true, altKey: true }))).toBe("CommandOrControl+Alt+M");
  });

  it("is null for a bare key", () => {
    expect(eventToAccelerator(key({ key: "K" }))).toBeNull();
    expect(eventToAccelerator(key({ key: "F5" }))).toBeNull();
  });

  it("is null while only modifiers are held", () => {
    expect(eventToAccelerator(key({ key: "Control", ctrlKey: true }))).toBeNull();
    expect(eventToAccelerator(key({ key: "Shift", ctrlKey: true, shiftKey: true }))).toBeNull();
    expect(eventToAccelerator(key({ key: "Alt", code: "AltLeft", altKey: true }))).toBeNull();
  });

  it("reads the physical key from code, so Space, Alt combos and shifted digits work", () => {
    expect(eventToAccelerator(key({ key: " ", code: "Space", ctrlKey: true, shiftKey: true, altKey: true }))).toBe("CommandOrControl+Shift+Alt+Space");
    expect(eventToAccelerator(key({ key: "!", code: "Digit1", ctrlKey: true, shiftKey: true }))).toBe("CommandOrControl+Shift+1");
    expect(eventToAccelerator(key({ key: "\u00e5", code: "KeyA", ctrlKey: true, altKey: true }))).toBe("CommandOrControl+Alt+A");
  });

  it("accepts function and navigation keys with a modifier", () => {
    expect(eventToAccelerator(key({ key: "F12", ctrlKey: true }))).toBe("CommandOrControl+F12");
    expect(eventToAccelerator(key({ key: "ArrowUp", ctrlKey: true, shiftKey: true }))).toBe("CommandOrControl+Shift+Up");
    expect(eventToAccelerator(key({ key: "PageDown", altKey: true }))).toBe("Alt+PageDown");
  });

  it("does not offer keys Electron cannot register", () => {
    expect(eventToAccelerator(key({ key: ";", code: "Semicolon", ctrlKey: true }))).toBeNull();
    expect(eventToAccelerator(key({ key: "Dead", code: "KeyE", ctrlKey: true }))).toBe("CommandOrControl+E");
  });
});

describe("buildAccelerator", () => {
  it("cancels on a bare Escape only", () => {
    expect(buildAccelerator(key({ key: "Escape" }))).toEqual({ action: "cancel" });
    expect(buildAccelerator(key({ key: "Escape", ctrlKey: true }))).toEqual({ action: "commit", accelerator: "CommandOrControl+Escape" });
  });

  it("reports the modifiers held so far while the combination is incomplete", () => {
    expect(buildAccelerator(key({ key: "Control", ctrlKey: true, shiftKey: true }))).toEqual({ action: "pending", modifiers: ["CommandOrControl", "Shift"] });
  });

  it("rejects a key with no modifier", () => {
    expect(buildAccelerator(key({ key: "K" }))).toEqual({ action: "reject" });
  });
});

describe("display", () => {
  it("shows Ctrl for CommandOrControl and keeps the order", () => {
    expect(formatAccelerator("CommandOrControl+Shift+Alt+Space")).toEqual(["Ctrl", "Shift", "Alt", "Space"]);
    expect(formatAccelerator(null)).toEqual([]);
  });

  it("writes a partial combination with a trailing ellipsis", () => {
    expect(formatPartial(["CommandOrControl", "Shift"])).toBe("Ctrl+Shift+\u2026");
    expect(formatPartial([])).toBe("");
  });
});

describe("classifyShortcutError", () => {
  it("names the other action in a conflict", () => {
    expect(classifyShortcutError("conflict: already bound to toggleChat")).toEqual({ kind: "conflict", actionId: "toggleChat" });
  });
  it("tells a system conflict from a reserved key", () => {
    expect(classifyShortcutError("system conflict: accelerator is in use")).toEqual({ kind: "system" });
    expect(classifyShortcutError("system conflict on togglePet: accelerator in use")).toEqual({ kind: "system" });
    expect(classifyShortcutError("reserved accelerator")).toEqual({ kind: "reserved" });
  });
  it("passes anything else through", () => {
    expect(classifyShortcutError("registerShortcut missing handler for pushToTalk")).toEqual({ kind: "other", message: "registerShortcut missing handler for pushToTalk" });
    expect(classifyShortcutError(undefined)).toEqual({ kind: "other", message: "" });
  });
});
