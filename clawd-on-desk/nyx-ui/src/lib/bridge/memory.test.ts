import { describe, expect, it, vi } from "vitest";
import type { NyxBridge } from "@/lib/bridge";
import { createMemoryApi } from "./memory";
import { createTasksApi } from "./tasks";

function fake() {
  const invoke = vi.fn(async () => undefined);
  const off = vi.fn();
  const on = vi.fn(() => off);
  return { bridge: { invoke, on, surface: "settings" } as unknown as NyxBridge, invoke, on, off };
}

describe("createMemoryApi", () => {
  it("calls the memory domain with the payload shapes the host expects", async () => {
    const { bridge, invoke } = fake();
    const api = createMemoryApi(bridge);
    await api.list();
    await api.add({ text: "a", category: "general", tags: ["x"] });
    await api.update({ id: "1", pinned: true });
    await api.remove("1");
    await api.exportNotes();
    await api.importNotes('{"version":3}');
    await api.getState();
    await api.setIncognito(true);
    await api.setHistoryDays(90);
    await api.suggestions();
    await api.acceptSuggestion("s1");
    await api.acceptSuggestion("s2", "edited");
    await api.dismissSuggestion("s1");
    expect(invoke.mock.calls).toEqual([
      ["memory", "list", undefined],
      ["memory", "add", { text: "a", category: "general", tags: ["x"] }],
      ["memory", "update", { id: "1", pinned: true }],
      ["memory", "remove", { id: "1" }],
      ["memory", "exportNotes", undefined],
      ["memory", "importNotes", '{"version":3}'],
      ["memory", "getState", undefined],
      ["memory", "setIncognito", { on: true }],
      ["memory", "setHistoryDays", { days: 90 }],
      ["memory", "suggestions", undefined],
      ["memory", "acceptSuggestion", { id: "s1" }],
      ["memory", "acceptSuggestion", { id: "s2", text: "edited" }],
      ["memory", "dismissSuggestion", { id: "s1" }],
    ]);
  });

  it("subscribes to memory:changed and hands back the unsubscribe", () => {
    const { bridge, on, off } = fake();
    const cb = vi.fn();
    const stop = createMemoryApi(bridge).onChanged(cb);
    expect(on).toHaveBeenCalledWith("memory", "changed", expect.any(Function));
    (on.mock.calls[0] as unknown as [string, string, (d: unknown) => void])[2]({ ignored: true });
    expect(cb).toHaveBeenCalledWith();
    stop();
    expect(off).toHaveBeenCalled();
  });
});

describe("createTasksApi", () => {
  it("passes the task id bare to toggle and remove, as contract C11 says", async () => {
    const { bridge, invoke } = fake();
    const api = createTasksApi(bridge);
    await api.list();
    await api.add({ text: "Call Ana", due: 5 });
    await api.toggle("t1");
    await api.remove("t1");
    expect(invoke.mock.calls).toEqual([
      ["tasks", "list", undefined],
      ["tasks", "add", { text: "Call Ana", due: 5 }],
      ["tasks", "toggle", "t1"],
      ["tasks", "remove", "t1"],
    ]);
  });

  it("delivers the ordered list pushed with tasks:changed", () => {
    const { bridge, on } = fake();
    const cb = vi.fn();
    createTasksApi(bridge).onChanged(cb);
    expect(on).toHaveBeenCalledWith("tasks", "changed", expect.any(Function));
    const push = (on.mock.calls[0] as unknown as [string, string, (d: unknown) => void])[2];
    push([{ id: "t1" }]);
    expect(cb).toHaveBeenCalledWith([{ id: "t1" }]);
  });
});
