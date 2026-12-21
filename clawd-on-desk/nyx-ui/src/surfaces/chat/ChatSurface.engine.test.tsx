// What the host feeds the chat engine (personality, context window, documents) and what happens
// when an optional host domain (mood, memory, personality, tasks) is not there.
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
  vi.unstubAllGlobals();
  delete (globalThis as Record<string, unknown>).__NYX_CHAT_TEST__;
});

const textbox = () => screen.getByRole("textbox", { name: "Ask Nyx" });
async function type(text: string) {
  fireEvent.change(textbox(), { target: { value: text } });
  fireEvent.keyDown(textbox(), { key: "Enter" });
  await tick(10);
}
const missing = (name: string) => () => { throw new Error("No handler for " + name); };

describe("ChatSurface engine inputs", () => {
  it("the personality instructions and the generation limits from the host reach the sidecar request", async () => {
    const { bridge } = chatBridge({
      answers: {
        "personality.getInstructions": "You are Nyx the Architect.",
        "chat.getParams": { ctxWindowTokens: 8192, max_new_tokens: 256, temperature: 0.2 },
      },
    });
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    await type("hi");
    expect(await screen.findByText("Hello there.")).toBeInTheDocument();
    const body = sidecar.chats[0] as unknown as { system: string; max_new_tokens: number; temperature: number };
    expect(body.system).toContain("You are Nyx the Architect.");
    expect(body.max_new_tokens).toBe(256);
    expect(body.temperature).toBe(0.2);
  });

  it("a dropped image's text: Extract text shows it in the thread without a model call", async () => {
    const { bridge } = chatBridge({
      answers: {
        "chat.takeIntent": { mode: "conversation", document: { name: "invoice.png", text: "Invoice 42\nTotal 10", action: "extract", truncated: false } },
      },
    });
    render(<ChatSurface bridge={bridge} />);
    await tick(30);
    expect(screen.getByText("Extract text from invoice.png")).toBeInTheDocument();
    const block = document.querySelector(".nyx-code code");
    expect(block?.textContent).toBe("Invoice 42\nTotal 10");
    expect(sidecar.chats).toHaveLength(0);
  });

  it("a dropped image's text: Ask about it attaches the text and the next answer quotes it", async () => {
    const { bridge } = chatBridge({
      answers: {
        "chat.takeIntent": { mode: "conversation", document: { name: "invoice.png", text: "Invoice 42\nTotal 10", action: "ask", truncated: false } },
      },
    });
    render(<ChatSurface bridge={bridge} />);
    await tick(30);
    expect(screen.getByText(/I read invoice\.png/)).toBeInTheDocument();
    await type("What is the total?");
    expect(await screen.findByText(/Screenshot · line 2/)).toBeInTheDocument();
    expect(sidecar.chats).toHaveLength(0);
  });
});

describe("ChatSurface Claude token and engine chip", () => {
  const chip = (name: RegExp | string) => screen.queryByRole("status", { name });

  it("sends the host's gateway token with the reply and shows the engine the gateway names", async () => {
    sidecar.lead([{ event: "start", engine: "claude", model: "claude-opus-5-5" }]);
    const { bridge } = chatBridge({ answers: { "chat.getGatewayToken": "0123456789abcdef0123456789abcdef" } });
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    expect(chip(/^Answered by/)).toBeNull();
    await type("hi");
    expect(await screen.findByText("Hello there.")).toBeInTheDocument();
    expect(sidecar.chatTokens).toEqual(["0123456789abcdef0123456789abcdef"]);
    expect(chip("Answered by Claude, Opus 5.5")).toHaveTextContent("Claude · Opus 5.5");
    fireEvent.click(screen.getByRole("button", { name: "New chat" }));
    await tick(10);
    expect(chip(/^Answered by/)).toBeNull();
  });

  it("a local fallback shows that Claude was unavailable", async () => {
    sidecar.lead([{ event: "start", engine: "claude", model: "claude-sonnet-5-5" }, { event: "engine", engine: "local", fallback: "timeout" }]);
    const { bridge } = chatBridge({ answers: { "chat.getGatewayToken": "0123456789abcdef0123456789abcdef" } });
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    await type("hi");
    expect(await screen.findByText("Hello there.")).toBeInTheDocument();
    expect(chip(/^Answered by/)).toHaveTextContent("Local · Claude unavailable");
  });

  it("an incognito chat never asks the host for the token, sends no header and shows no chip", async () => {
    // Without the token the gateway answers locally (the fake sidecar does not check it, so it says so here).
    sidecar.lead([{ event: "start", engine: "local" }]);
    const { bridge } = chatBridge({ answers: { "chat.getGatewayToken": "0123456789abcdef0123456789abcdef" }, init: (d) => { d.settings.incognito = true; } });
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    await type("hi");
    expect(await screen.findByText("Hello there.")).toBeInTheDocument();
    expect(bridge.payloads("chat", "getGatewayToken")).toEqual([]);
    expect(sidecar.chatTokens).toEqual([null]);
    expect(chip(/^Answered by/)).toBeNull();
  });

  it("a question about a screen snip goes to Claude with the picture, and the chip says so", async () => {
    sidecar.lead([{ event: "start", engine: "claude", model: "claude-opus-5-5" }]);
    const { bridge } = chatBridge({
      answers: {
        "chat.getGatewayToken": "0123456789abcdef0123456789abcdef",
        "chat.snip": { ok: true, text: "Build failed: exit 1", thumb: "data:image/png;base64,AAAA", image: { mediaType: "image/png", data: "iVBORw0KGgo=", width: 40, height: 20 } },
      },
    });
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    await type("hi");
    expect(await screen.findByText("Hello there.")).toBeInTheDocument();
    expect(chip("Answered by Claude, Opus 5.5")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Snip a screen area" }));
    await tick(10);
    await type("what does this mean?");
    await tick(20);
    expect(sidecar.chats).toHaveLength(2);
    const asked = sidecar.chats[1].messages.at(-1)! as { content: string; images?: unknown };
    expect(asked.content).toContain("Build failed: exit 1");
    expect(asked.images).toEqual([{ media_type: "image/png", data: "iVBORw0KGgo=" }]);
    expect(sidecar.chatTokens).toEqual(["0123456789abcdef0123456789abcdef", "0123456789abcdef0123456789abcdef"]);
    expect(chip("Answered by Claude, Opus 5.5")).not.toBeNull();
  });

  it("a host that cannot give a token, and a gateway that names no engine, chat locally with no header and no chip", async () => {
    const { bridge } = chatBridge({ answers: { "chat.getGatewayToken": missing("chat.getGatewayToken") } });
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    await type("hi");
    expect(await screen.findByText("Hello there.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(sidecar.chatTokens).toEqual([null]);
    expect(chip(/^Answered by/)).toBeNull();
  });
});

describe("ChatSurface without the optional host domains", () => {
  const gone = {
    "mood.set": missing("mood.set"),
    "mood.level": missing("mood.level"),
    "memory.recallCandidates": missing("memory.recallCandidates"),
    "memory.observe": missing("memory.observe"),
    "personality.getInstructions": missing("personality.getInstructions"),
    "tasks.list": missing("tasks.list"),
  };

  it("a whole turn completes when the mood domain is missing, and the pet was still told", async () => {
    const { bridge } = chatBridge({ answers: { "mood.set": gone["mood.set"], "mood.level": gone["mood.level"] } });
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    await type("hi");
    expect(await screen.findByText("Hello there.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    // It tried, and the rejection was swallowed.
    expect(bridge.payloads("mood", "set")).toContainEqual({ mood: "thinking" });
    expect(textbox()).toBeEnabled();
  });

  it("a whole turn completes when mood, memory, personality and tasks are all missing", async () => {
    const { bridge, store } = chatBridge({ answers: gone });
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    await type("hi");
    expect(await screen.findByText("Hello there.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(sidecar.chats[0]).toMatchObject({ messages: [{ role: "user", content: "hi" }] });
    // The conversation is still stored.
    expect(store.doc.conversations[0].messages.map((m) => m.content)).toEqual(["hi", "Hello there."]);
  });

  it("voice still listens and releases the mic when the mood domain is missing", async () => {
    const rec = { started: 0, released: 0 };
    (globalThis as Record<string, unknown>).__NYX_CHAT_TEST__ = {
      makeRecorder: () => ({ start: async () => { rec.started++; }, stop: async () => null, cancel: () => { rec.released++; }, analyser: null }),
    };
    const { bridge } = chatBridge({ answers: { "mood.set": gone["mood.set"], "mood.level": gone["mood.level"] } });
    const { unmount } = render(<ChatSurface bridge={bridge} />);
    await tick(20);
    fireEvent.click(screen.getByRole("button", { name: "Voice" }));
    await tick(10);
    expect(document.querySelector('[data-recording="true"]')).not.toBeNull();
    expect(bridge.payloads("mood", "set")).toContainEqual({ mood: "listening" });
    unmount();
    expect(rec.released).toBe(rec.started);
  });
});
