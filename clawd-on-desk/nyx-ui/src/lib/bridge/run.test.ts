import { describe, expect, it, vi } from "vitest";
import type { NyxBridge } from "@/lib/bridge";
import { invokeWithNext } from "./run";

function fake(answers: Record<string, unknown>) {
  const invoke = vi.fn(async (domain: string, method: string) => {
    const answer = answers[domain + "." + method];
    if (answer instanceof Error) throw answer;
    return answer;
  });
  return { bridge: { invoke, on: vi.fn(), surface: "palette" } as unknown as NyxBridge, invoke };
}

describe("invokeWithNext", () => {
  it("invokes the action with its payload untouched", async () => {
    const { bridge, invoke } = fake({});
    expect(await invokeWithNext(bridge, { domain: "chat", method: "startVoice" })).toEqual({});
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith("chat", "startVoice", undefined);
  });

  it("merges typed text into an object payload, or makes the payload { text }", async () => {
    const { bridge, invoke } = fake({});
    await invokeWithNext(bridge, { domain: "memory", method: "add", payload: { category: "general" } }, "tea");
    expect(invoke).toHaveBeenLastCalledWith("memory", "add", { category: "general", text: "tea" });
    await invokeWithNext(bridge, { domain: "palette", method: "createReminder" }, "call Ana");
    expect(invoke).toHaveBeenLastCalledWith("palette", "createReminder", { text: "call Ana" });
  });

  it("follows one { next } hop and no more", async () => {
    const { bridge, invoke } = fake({
      "palette.analyseDocument": { next: { domain: "chat", method: "startWithDocument", payload: { paths: ["a.pdf"], action: "summarize" } } },
      "chat.startWithDocument": { next: { domain: "chat", method: "open" } },
    });
    expect(await invokeWithNext(bridge, { domain: "palette", method: "analyseDocument" })).toEqual({});
    expect(invoke.mock.calls).toEqual([
      ["palette", "analyseDocument", undefined],
      ["chat", "startWithDocument", { paths: ["a.pdf"], action: "summarize" }],
    ]);
  });

  it("returns a { message } without following anything", async () => {
    const { bridge, invoke } = fake({ "palette.explainSnip": { message: "No readable text found in the copied snip." } });
    expect(await invokeWithNext(bridge, { domain: "palette", method: "explainSnip" })).toEqual({ message: "No readable text found in the copied snip." });
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("turns { ok: false, error } from the chat (new chat switched off) into a message, on either hop", async () => {
    const off = { ok: false, error: "Turn on the new chat in Settings first." };
    const direct = fake({ "chat.ask": off });
    expect(await invokeWithNext(direct.bridge, { domain: "chat", method: "ask", payload: { source: "palette" } }, "hi")).toEqual({ message: off.error });
    const hop = fake({ "palette.explainSnip": { next: { domain: "chat", method: "ask", payload: { text: "x" } } }, "chat.ask": off });
    expect(await invokeWithNext(hop.bridge, { domain: "palette", method: "explainSnip" })).toEqual({ message: off.error });
  });

  it("lets a rejection through for the caller to show", async () => {
    const { bridge } = fake({ "memory.add": new Error("Memory is full (200 notes). Delete one first.") });
    await expect(invokeWithNext(bridge, { domain: "memory", method: "add" }, "x")).rejects.toThrow("Memory is full");
  });

  it("ignores a next hop that is not a plain { domain, method }", async () => {
    const { bridge, invoke } = fake({ "palette.x": { next: { domain: 4, method: "y" } } });
    expect(await invokeWithNext(bridge, { domain: "palette", method: "x" })).toEqual({});
    expect(invoke).toHaveBeenCalledTimes(1);
  });
});
