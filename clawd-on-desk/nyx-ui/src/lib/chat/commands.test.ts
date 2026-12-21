// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createCommands, deserializePatterns, pickAdapterByKeyword } from "./commands";

const EN = {
  lang: "en",
  strings: { chatAdapterSwitched: "Switched to {name}", chatAdapterSwitching: "Switching to {name}…", chatAdapterOff: "Switched off; back to the base model" },
  commandPatterns: {
    status: { source: "\\b(what|which|current|now)\\b.{0,30}\\b(model|persona|adapter|lora)\\b", flags: "i" },
    list: { source: "\\b(list|show|what).{0,12}\\b(personas?|adapters?|loras?|skins?)\\b", flags: "i" },
    off: { source: "\\b(disable|remove|unload|turn off|take off|drop)\\b.{0,12}\\b(adapter|lora|persona|skin)\\b", flags: "i" },
    off2: { source: "\\b(back to|reset to|use)\\b.{0,12}\\b(base|default|original|plain|vanilla)\\b", flags: "i" },
    swap: { source: "\\b(switch to|change to|put on|use|load)\\b\\s+([\\w\\u4e00-\\u9fff-]{1,16})", flags: "i" },
    hints: { source: "\\b(adapter|lora|persona|skin|model|version|switch|load|disable|unload|hf|huggingface|default|vanilla|base)\\b", flags: "i" },
  },
  classifierPrompt: "classify",
};
const items = [
  { name: "nekomata.gguf", path: "a/nekomata.gguf", aliases: ["nekomata"] },
  { name: "neko.gguf", path: "a/neko.gguf", aliases: ["neko"], displayName: "Neko" },
];
function fakeFetch(extra: Record<string, unknown> = {}) {
  return vi.fn(async (url: string) => {
    if (url.endsWith("/api/adapters")) return new Response(JSON.stringify({ items, current: null }));
    if (url.endsWith("/api/health")) return new Response(JSON.stringify({ model_name: "m.gguf", persona: "default" }));
    if (url.endsWith("/api/chat")) return new Response(JSON.stringify(extra.chat ?? { content: "NONE" }));
    return new Response("{}", { status: 404 });
  });
}

describe("commands", () => {
  it("deserializes patterns and drops broken ones", () => {
    const p = deserializePatterns({ a: { source: "x", flags: "i" }, b: { source: "(", flags: "" } });
    expect(p.a).toBeInstanceOf(RegExp);
    expect(p.b).toBeNull();
  });
  it('"switch to neko" loads a/neko.gguf (exact alias beats nekomata)', async () => {
    const loadAdapter = vi.fn(async () => ({ ok: true, persona: "neko" }));
    const progress = vi.fn(async () => {});
    const cmds = createCommands({ url: "http://x", fetchImpl: fakeFetch(), payload: EN, loadAdapter });
    const r = await cmds.tryHandle("switch to neko", progress);
    expect(loadAdapter).toHaveBeenCalledWith("a/neko.gguf");
    expect(r).toEqual({ ok: true, text: "Switched to Neko", resetHistory: true, persona: "neko" });
    expect(progress).toHaveBeenCalledWith("Switching to Neko…");
  });
  it('"what is a cat" returns null without calling the model', async () => {
    const fetchImpl = fakeFetch();
    const cmds = createCommands({ url: "http://x", fetchImpl, payload: EN, loadAdapter: async () => ({ ok: true }) });
    expect(await cmds.tryHandle("what is a cat", async () => {})).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("disable keywords unload the adapter without listing", async () => {
    const loadAdapter = vi.fn(async () => ({ ok: true }));
    const cmds = createCommands({ url: "http://x", fetchImpl: fakeFetch(), payload: EN, loadAdapter });
    const r = await cmds.tryHandle("back to default", async () => {});
    expect(loadAdapter).toHaveBeenCalledWith(null);
    expect(r?.resetHistory).toBe(true);
  });
  it("uses the classifier for fuzzy hints", async () => {
    const loadAdapter = vi.fn(async () => ({ ok: true, persona: "neko" }));
    const cmds = createCommands({ url: "http://x", fetchImpl: fakeFetch({ chat: { content: "SWITCH_TO=neko" } }), payload: EN, loadAdapter });
    await cmds.tryHandle("gimme the neko persona", async () => {});
    expect(loadAdapter).toHaveBeenCalledWith("a/neko.gguf");
  });
  it("answers status and works without a payload", async () => {
    const cmds = createCommands({ url: "http://x", fetchImpl: fakeFetch(), payload: EN, loadAdapter: async () => ({ ok: true }) });
    expect((await cmds.tryHandle("which model are you", async () => {}))?.text).toContain("m.gguf");
    const none = createCommands({ url: "http://x", fetchImpl: fakeFetch(), payload: null, loadAdapter: async () => ({ ok: true }) });
    expect(await none.tryHandle("switch to neko", async () => {})).toBeNull();
  });
  it("picks by alias, then alias substring, display name, file name", () => {
    expect(pickAdapterByKeyword(items, "neko")?.path).toBe("a/neko.gguf");
    expect(pickAdapterByKeyword(items, "mata")?.path).toBe("a/nekomata.gguf");
    expect(pickAdapterByKeyword([{ name: "x.gguf", path: "p", missing: true, aliases: ["x"] }], "x")).toBeNull();
  });
  it("the classifier sends the gateway token when it is given one, so Claude classifies, and none otherwise", async () => {
    const fetchImpl = fakeFetch();
    const cmds = createCommands({ url: "http://x", fetchImpl, payload: EN, loadAdapter: vi.fn() });
    await cmds.tryHandle("is the base one nice", undefined, "tok-1");
    await cmds.tryHandle("is the base one nice");
    const chats = (fetchImpl.mock.calls as unknown as [string, RequestInit][]).filter(([u]) => u.endsWith("/api/chat"));
    expect(chats).toHaveLength(2);
    expect(chats[0][1].headers).toEqual({ "Content-Type": "application/json", "X-Nyx-Token": "tok-1" });
    expect(chats[1][1].headers).toEqual({ "Content-Type": "application/json" });
  });
});
