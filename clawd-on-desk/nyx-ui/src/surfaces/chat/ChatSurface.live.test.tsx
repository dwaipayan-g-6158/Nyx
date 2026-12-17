import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ChatSurface from "./ChatSurface";
import { chatBridge, fakeSidecar, tick } from "./test-helpers";

let sidecar: ReturnType<typeof fakeSidecar>;

beforeEach(() => {
  localStorage.clear();
  sidecar = fakeSidecar();
  vi.stubGlobal("fetch", sidecar.fetch);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const textbox = () => screen.getByRole("textbox", { name: "Ask Nyx" });
async function type(text: string) {
  fireEvent.change(textbox(), { target: { value: text } });
  fireEvent.keyDown(textbox(), { key: "Enter" });
  await tick(10);
}

const PATTERNS = {
  lang: "de",
  strings: { chatAdapterSwitched: "Gewechselt zu {name}" },
  commandPatterns: { swap: { source: "\\b(wechsle zu)\\b\\s+([\\w-]{1,16})", flags: "i" } },
};

describe("a language change reaches the open chat", () => {
  it("re-reads the language and the command phrases when the host pushes chat:lang", async () => {
    let phrases: unknown = null;
    const { bridge } = chatBridge({
      answers: {
        "chat.getI18n": () => phrases,
        "chat.loadAdapter": { ok: true, persona: "neko" },
      },
    });
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => (
      url.endsWith("/api/adapters")
        ? new Response(JSON.stringify({ items: [{ name: "neko.gguf", path: "a/neko.gguf", aliases: ["neko"] }], current: null }))
        : sidecar.fetch(url, init)
    )));
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    const i18nCalls = bridge.payloads("chat", "getI18n").length;
    const snapshotCalls = bridge.payloads("settings", "getSnapshot").length;
    expect(i18nCalls).toBe(1);

    // Before the change the German phrase is ordinary chat.
    await type("wechsle zu neko");
    expect(bridge.payloads("chat", "loadAdapter")).toEqual([]);
    expect(sidecar.chats).toHaveLength(1);

    bridge.snapshot.lang = "ko";
    phrases = PATTERNS;
    bridge.emit("chat", "lang", undefined);
    await tick(20);
    expect(bridge.payloads("chat", "getI18n")).toHaveLength(i18nCalls + 1);
    expect(bridge.payloads("settings", "getSnapshot").length).toBeGreaterThan(snapshotCalls);

    await type("wechsle zu neko");
    expect(bridge.payloads("chat", "loadAdapter")).toEqual([{ path: "a/neko.gguf" }]);
    expect(sidecar.chats).toHaveLength(1);
    expect(await screen.findByText("Gewechselt zu neko.gguf")).toBeInTheDocument();
  });

  it("an engine that answers nothing keeps the phrases the chat already has", async () => {
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    bridge.emit("chat", "lang", undefined);
    await tick(20);
    await type("hi");
    expect(await screen.findByText("Hello there.")).toBeInTheDocument();
  });

  it("keeps working in Korean and Japanese, where every string still reads English", async () => {
    for (const lang of ["ko", "ja"]) {
      const { bridge } = chatBridge();
      bridge.snapshot.lang = lang;
      const { unmount } = render(<ChatSurface bridge={bridge} />);
      await tick(20);
      expect(textbox()).toHaveAttribute("placeholder", "Message Nyx");
      expect(screen.getByRole("button", { name: "New chat" })).toBeInTheDocument();
      unmount();
    }
  });
});

describe("a persona swap made outside the chat", () => {
  async function chatted(answers: Record<string, unknown> = {}) {
    const { bridge } = chatBridge({ answers });
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    await type("hi");
    await screen.findByText("Hello there.");
    return bridge;
  }

  it("shows the notice, keeps the thread on screen and starts the model fresh", async () => {
    const bridge = await chatted();
    bridge.emit("chat", "persona", { source: "adapter", text: "Switched to LoRA · neko. Chat history cleared.", resetHistory: true });
    await tick(10);
    expect(screen.getByText("Switched to LoRA · neko. Chat history cleared.")).toBeInTheDocument();
    expect(screen.getByText("Hello there.")).toBeInTheDocument();
    await type("again");
    expect(sidecar.chats).toHaveLength(2);
    expect(sidecar.chats[1].messages).toEqual([{ role: "user", content: "again" }]);
  });

  it("a personality change says so in the chat's own words and also starts fresh", async () => {
    const bridge = await chatted();
    bridge.emit("chat", "persona", { source: "personality", resetHistory: true });
    await tick(10);
    expect(screen.getByText("Personality changed. Nyx started fresh.")).toBeInTheDocument();
    await type("again");
    expect(sidecar.chats[1].messages).toEqual([{ role: "user", content: "again" }]);
  });

  it("a notice that did not change the persona leaves the history alone", async () => {
    const bridge = await chatted();
    bridge.emit("chat", "persona", { source: "adapter", text: "Already using the base model.", resetHistory: false });
    await tick(10);
    expect(screen.getByText("Already using the base model.")).toBeInTheDocument();
    await type("again");
    expect(sidecar.chats[1].messages.length).toBeGreaterThan(1);
  });

  it("refreshes the persona the thinking toggle checks without waiting for the next health poll", async () => {
    const bridge = await chatted();
    sidecar.setPersona("neko");
    bridge.emit("chat", "persona", { source: "adapter", resetHistory: true });
    await tick(30);
    bridge.emit("chat", "toggleThinking", undefined);
    await tick(10);
    expect(screen.getByText(/Thinking mode needs the default persona/)).toBeInTheDocument();
  });
});

describe("delete all memory", () => {
  it("an open chat starts a new conversation, so the next reply does not save the deleted thread again", async () => {
    const { bridge, store } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    await type("hi");
    await screen.findByText("Hello there.");
    expect(store.doc.conversations).toHaveLength(1);
    store.doc.conversations.length = 0;
    bridge.emit("memory", "cleared", undefined);
    await tick(10);
    expect(screen.queryByText("Hello there.")).toBeNull();
    expect(screen.getByRole("heading", { name: "Hi, I'm Nyx" })).toBeInTheDocument();
    await type("fresh start");
    await screen.findByText("Hello there.");
    expect(store.doc.conversations).toHaveLength(1);
    expect(store.doc.conversations[0].messages.map((m) => m.content)).toEqual(["fresh start", "Hello there."]);
  });
});
