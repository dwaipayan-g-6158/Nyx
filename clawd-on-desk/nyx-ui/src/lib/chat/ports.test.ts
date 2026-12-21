// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createChatApi, createChatPorts, createMoodPort } from "./ports";
import type { NyxBridge } from "@/lib/bridge";

function fakeBridge(invoke: (d: string, m: string, p?: unknown) => Promise<unknown>) {
  return { surface: "chat", invoke, on: () => () => {}, store: { read: () => invoke("store", "read"), patch: (ops: unknown[]) => invoke("store", "patch", ops) } } as unknown as NyxBridge;
}

describe("ports", () => {
  it("createMoodPort never throws, even when the domain is missing", async () => {
    const port = createMoodPort(() => Promise.reject(new Error("No handler for mood.set")));
    await expect(port.set("thinking")).resolves.toBeUndefined();
    const sync = createMoodPort(() => { throw new Error("boom"); });
    await expect(sync.level(0.5)).resolves.toBeUndefined();
  });
  it("sends mood payloads as { mood } and { level }", async () => {
    const calls: unknown[] = [];
    const port = createMoodPort((method, payload) => { calls.push([method, payload]); return Promise.resolve(); });
    await port.set("listening");
    await port.level(0.25);
    expect(calls).toEqual([["set", { mood: "listening" }], ["level", { level: 0.25 }]]);
  });
  it("createChatApi maps each method to the chat domain", async () => {
    const invoke = vi.fn(async () => ({ ok: true }));
    const api = createChatApi(fakeBridge(invoke));
    await api.open({ mode: "workspace" });
    await api.setMode("conversation");
    await api.hold(true);
    await api.loadAdapter(null);
    await api.readContext("snip");
    await api.ask("Explain this");
    expect(invoke.mock.calls).toEqual([
      ["chat", "open", { mode: "workspace" }],
      ["chat", "setMode", { mode: "conversation" }],
      ["chat", "hold", { busy: true }],
      ["chat", "loadAdapter", { path: null }],
      ["chat", "readContext", { kind: "snip" }],
      ["chat", "ask", { text: "Explain this" }],
    ]);
  });
  it("snip calls chat.snip", async () => {
    const result = { ok: true, text: "Build failed", thumb: "data:image/png;base64,AAAA" };
    const invoke = vi.fn(async () => result);
    expect(await createChatApi(fakeBridge(invoke)).snip()).toBe(result);
    expect(invoke).toHaveBeenCalledWith("chat", "snip", undefined);
  });
  it("the kept snip and the chat to resume use the payloads the host's chat module reads", async () => {
    const saved = { text: "Build failed", thumb: "data:image/png;base64,AAAA", capturedAt: 5 };
    const invoke = vi.fn(async (_d: string, m: string) => (m === "snipLoad" ? saved : m === "getActive" ? { id: "c1", at: 9 } : { ok: true }));
    const api = createChatApi(fakeBridge(invoke));
    await expect(api.snipSave("c1", saved)).resolves.toBeUndefined();
    await expect(api.snipLoad("c1")).resolves.toBe(saved);
    await expect(api.snipRemove("c1")).resolves.toBeUndefined();
    await expect(api.setActive("c1")).resolves.toBeUndefined();
    await expect(api.setActive(null)).resolves.toBeUndefined();
    await expect(api.getActive()).resolves.toEqual({ id: "c1", at: 9 });
    expect(invoke.mock.calls).toEqual([
      ["chat", "snipSave", { id: "c1", snip: saved }],
      ["chat", "snipLoad", { id: "c1" }],
      ["chat", "snipRemove", { id: "c1" }],
      ["chat", "setActive", { id: "c1" }],
      ["chat", "setActive", { id: null }],
      ["chat", "getActive", undefined],
    ]);
  });
  it("gatewayToken asks the chat domain for the token and hands back the string", async () => {
    const invoke = vi.fn(async () => "0123456789abcdef0123456789abcdef");
    expect(await createChatApi(fakeBridge(invoke)).gatewayToken()).toBe("0123456789abcdef0123456789abcdef");
    expect(invoke.mock.calls[0].slice(0, 2)).toEqual(["chat", "getGatewayToken"]);
  });
  it("gatewayToken never rejects: a failing host or a non-string answer is an empty token", async () => {
    await expect(createChatApi(fakeBridge(async () => { throw new Error("The chat engine is not ready yet"); })).gatewayToken()).resolves.toBe("");
    for (const answer of [undefined, null, "", 42, { token: "x" }]) {
      await expect(createChatApi(fakeBridge(async () => answer)).gatewayToken()).resolves.toBe("");
    }
  });
  it("createChatPorts routes memory, personality and tasks", async () => {
    const invoke = vi.fn(async (d: string, m: string) => (d === "memory" && m === "recallCandidates" ? ["a"] : d === "personality" ? "Be kind" : []));
    const ports = createChatPorts(fakeBridge(invoke));
    expect(await ports.memory.recallCandidates()).toEqual(["a"]);
    expect(await ports.personality.getInstructions()).toBe("Be kind");
    await ports.memory.add({ text: "x", category: "general" });
    await ports.memory.observe({ turns: [] });
    await ports.tasks.toggle("t1");
    expect(invoke).toHaveBeenCalledWith("memory", "add", { text: "x", category: "general" });
    expect(invoke).toHaveBeenCalledWith("memory", "observe", { turns: [] });
    expect(invoke).toHaveBeenCalledWith("tasks", "toggle", "t1");
  });
});
