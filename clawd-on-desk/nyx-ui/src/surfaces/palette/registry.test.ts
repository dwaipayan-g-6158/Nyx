import { afterEach, describe, expect, it, vi } from "vitest";
import { allActions, collectActions } from "./registry";
import type { PaletteAction } from "./types";

const action = (id: string, title: string, section = "Actions", extra: Partial<PaletteAction> = {}): PaletteAction => ({
  id,
  title,
  section,
  keywords: [],
  invoke: { domain: "chat", method: "open" },
  ...extra,
});

afterEach(() => vi.restoreAllMocks());

describe("collectActions", () => {
  it("orders by section, then title, whatever order the modules arrive in", () => {
    const list = collectActions([
      { default: [action("c", "Zebra", "Chat"), action("a", "Beta", "Actions")] },
      { default: [action("b", "Alpha", "Actions"), action("d", "Apple", "Chat")] },
    ]);
    expect(list.map((a) => a.id)).toEqual(["b", "a", "d", "c"]);
  });

  it("accepts the object an import.meta.glob returns", () => {
    const list = collectActions({ "./actions/a3.ts": { default: [action("x", "X")] }, "./actions/b.ts": { default: [action("y", "Y")] } });
    expect(list.map((a) => a.id)).toEqual(["x", "y"]);
  });

  it("drops a duplicate id (the first one wins) and warns", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const list = collectActions([{ default: [action("same", "First")] }, { default: [action("same", "Second")] }]);
    expect(list.map((a) => a.title)).toEqual(["First"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("same"));
  });

  it("drops entries without a domain to call, or without an id or title, and warns", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const broken = [
      { ...action("nodomain", "No domain"), invoke: { method: "open" } },
      { ...action("", "No id") },
      { ...action("notitle", "") },
      null,
      "text",
    ];
    const list = collectActions([{ default: [...(broken as unknown as PaletteAction[]), action("ok", "Fine")] }]);
    expect(list.map((a) => a.id)).toEqual(["ok"]);
    expect(warn).toHaveBeenCalledTimes(5);
  });

  it("skips a module whose default export is not a list", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(collectActions([{ default: "nope" }, {}, { default: [action("a", "A")] }]).map((a) => a.id)).toEqual(["a"]);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("fills in missing keywords so searching never throws", () => {
    const odd = { ...action("k", "K"), keywords: undefined } as unknown as PaletteAction;
    expect(collectActions([{ default: [odd] }])[0].keywords).toEqual([]);
  });
});

describe("allActions (the files in actions/)", () => {
  it("includes the A3 seeds with unique ids", () => {
    const ids = allActions.map((a) => a.id);
    expect(ids).toEqual(expect.arrayContaining(["voice.start", "screen.explain", "document.analyse", "memory.review", "memory.remember", "reminder.create", "reminders.open", "settings.open"]));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("calls the documented host methods", () => {
    const byId = Object.fromEntries(allActions.map((a) => [a.id, a]));
    expect(byId["voice.start"].invoke).toEqual({ domain: "chat", method: "startVoice" });
    expect(byId["screen.explain"].invoke).toEqual({ domain: "palette", method: "explainSnip" });
    expect(byId["screen.explain"].keywords).toContain("snip");
    expect(byId["document.analyse"].invoke).toEqual({ domain: "palette", method: "analyseDocument" });
    expect(byId["memory.review"].invoke).toEqual({ domain: "palette", method: "openMemory" });
    expect(byId["memory.remember"].invoke).toEqual({ domain: "memory", method: "add", payload: { category: "general" } });
    expect(byId["memory.remember"].input?.placeholder).toBeTruthy();
    expect(byId["reminder.create"].invoke).toEqual({ domain: "palette", method: "createReminder" });
    expect(byId["reminder.create"].input?.placeholder).toBeTruthy();
    expect(byId["settings.open"].invoke).toEqual({ domain: "palette", method: "openSettings" });
  });

  it("starts the focus timer for 25 or 50 minutes, and stops it", () => {
    const focus = allActions.filter((a) => a.id.startsWith("care.")).map((a) => [a.id, a.title, a.invoke]);
    expect(focus).toEqual([
      ["care.focus25", "Start focus (25 minutes)", { domain: "care", method: "startFocus", payload: { minutes: 25 } }],
      ["care.focus50", "Start focus (50 minutes)", { domain: "care", method: "startFocus", payload: { minutes: 50 } }],
      ["care.focusStop", "Stop focus", { domain: "care", method: "stopFocus" }],
    ]);
  });
});
