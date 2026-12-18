import { fireEvent, render, screen, within } from "@testing-library/react";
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

describe("ChatSurface", () => {
  it("offline shows a banner and a disabled composer, then recovers without remount", async () => {
    vi.useFakeTimers();
    sidecar.down();
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick();
    await tick(2600);
    expect(screen.getByText("Nyx's engine isn't running")).toBeVisible();
    expect(textbox()).toBeDisabled();
    sidecar.up();
    await tick(3000);
    expect(textbox()).toBeEnabled();
    expect(screen.queryByText("Nyx's engine isn't running")).toBeNull();
  });

  it("Retry calls chat.ensureSidecar", async () => {
    sidecar.down();
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    const before = bridge.payloads("chat", "ensureSidecar").length;
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    await tick(20);
    expect(bridge.payloads("chat", "ensureSidecar").length).toBe(before + 1);
  });

  it("an intent { mode: workspace } opens Workspace and calls chat.setMode", async () => {
    const { bridge } = chatBridge({ answers: { "chat.takeIntent": { mode: "workspace" } } });
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    expect(bridge.payloads("chat", "setMode")).toContainEqual({ mode: "workspace" });
    expect(screen.getByRole("complementary", { name: "Workspace" })).toBeInTheDocument();
  });

  it("a pushed intent { ask } sends that text once", async () => {
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    bridge.emit("chat", "intent", { ask: "Explain this" });
    await tick(30);
    expect(sidecar.chats).toHaveLength(1);
    expect(sidecar.chats[0].messages.at(-1)).toEqual({ role: "user", content: "Explain this" });
    expect(await screen.findByText("Hello there.")).toBeInTheDocument();
  });

  it("renders the header engine slot", async () => {
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} engineSlot={<span>ENGINE</span>} />);
    await tick(10);
    expect(within(screen.getByRole("banner")).getByText("ENGINE")).toBeInTheDocument();
  });

  it("Enter sends and the reply streams in", async () => {
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    await type("hi");
    expect(await screen.findByText("Hello there.")).toBeInTheDocument();
    expect(textbox()).toHaveValue("");
  });

  it("holds the window during a stream and releases it after", async () => {
    sidecar.manual();
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    await type("hi");
    sidecar.streams[0].push("Hel");
    await tick(10);
    expect(bridge.payloads("chat", "hold")).toEqual([{ busy: true }]);
    sidecar.streams[0].end();
    await tick(20);
    expect(bridge.payloads("chat", "hold")).toEqual([{ busy: true }]);
    await tick(900);
    expect(bridge.payloads("chat", "hold")).toEqual([{ busy: true }, { busy: false }]);
  });

  it("Escape stops while generating and otherwise closes the window", async () => {
    sidecar.manual();
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    await type("hi");
    sidecar.streams[0].push("Hel");
    await tick(10);
    // The shell's own Escape listener sits on window and was registered first.
    const seen: boolean[] = [];
    const shell = (e: KeyboardEvent) => { if (e.key === "Escape") seen.push(e.defaultPrevented); };
    const ev = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    window.addEventListener("keydown", shell);
    document.body.dispatchEvent(ev);
    window.removeEventListener("keydown", shell);
    await tick(10);
    expect(ev.defaultPrevented).toBe(true);
    expect(seen).toEqual([true]);
    expect(bridge.app.closeSurface).not.toHaveBeenCalled();
    expect(screen.getByText("Stopped")).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: "Escape" });
    await tick(10);
    expect(bridge.app.closeSurface).toHaveBeenCalledTimes(1);
  });

  it("toggleThinking warns when a persona is loaded", async () => {
    sidecar.setPersona("neko");
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(30);
    bridge.emit("chat", "toggleThinking", undefined);
    await tick(10);
    expect(screen.getByText(/Thinking mode needs the default persona/)).toBeInTheDocument();
  });

  describe("voice", () => {
    let rec: { started: number; released: number };
    beforeEach(() => {
      rec = { started: 0, released: 0 };
      (globalThis as Record<string, unknown>).__NYX_CHAT_TEST__ = {
        makeRecorder: () => ({ start: async () => { rec.started++; }, stop: async () => null, cancel: () => { rec.released++; }, analyser: null }),
      };
    });
    afterEach(() => { delete (globalThis as Record<string, unknown>).__NYX_CHAT_TEST__; });

    const listening = () => document.querySelector('[data-recording="true"]');

    it("records only after the mic click, and chat:pause ends the loop", async () => {
      const { bridge } = chatBridge();
      render(<ChatSurface bridge={bridge} />);
      await tick(20);
      expect(rec.started).toBe(0);
      fireEvent.click(screen.getByRole("button", { name: "Voice" }));
      await tick(10);
      expect(listening()).not.toBeNull();
      bridge.emit("chat", "pause", undefined);
      await tick(10);
      expect(listening()).toBeNull();
      expect(rec.released).toBe(rec.started);
    });

    it("Escape and a hidden window end the loop; unmount releases the mic", async () => {
      const { bridge } = chatBridge();
      const { unmount } = render(<ChatSurface bridge={bridge} />);
      await tick(20);
      fireEvent.click(screen.getByRole("button", { name: "Voice" }));
      await tick(10);
      fireEvent.keyDown(document.body, { key: "Escape" });
      await tick(10);
      expect(listening()).toBeNull();
      expect(bridge.app.closeSurface).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Talk" }));
      await tick(10);
      expect(listening()).not.toBeNull();
      const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
      document.dispatchEvent(new Event("visibilitychange"));
      await tick(10);
      hidden.mockRestore();
      expect(listening()).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Talk" }));
      await tick(10);
      unmount();
      expect(rec.released).toBe(rec.started);
      expect(rec.started).toBe(3);
    });
  });

  it("the Incognito switch patches the setting and shows the badge", async () => {
    const { bridge, store } = chatBridge({ answers: { "chat.takeIntent": { mode: "conversation" } } });
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    fireEvent.click(screen.getByRole("button", { name: "Show chats" }));
    await tick(10);
    fireEvent.click(screen.getByRole("switch", { name: "Incognito" }));
    await tick(10);
    expect(store.patch).toHaveBeenCalledWith([{ op: "setSetting", key: "incognito", value: true }]);
    expect(within(screen.getByRole("banner")).getByText("Incognito")).toBeInTheDocument();
  });

  it("the mode buttons call chat.setMode", async () => {
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    fireEvent.click(screen.getByRole("radio", { name: "Conversation" }));
    await tick(10);
    expect(bridge.payloads("chat", "setMode")).toContainEqual({ mode: "conversation" });
  });
});

describe("ChatSurface delete", () => {
  const stored = (id: string, title: string) => ({
    id, title, pinned: false, createdAt: 100, updatedAt: 100,
    messages: [{ role: "user" as const, content: title, at: 100 }, { role: "assistant" as const, content: "re " + title, at: 100 }],
  });
  const dialog = () => screen.getByRole("dialog", { name: "Delete this chat?" });

  it("Delete chat in the header asks first, and Keep chat leaves everything as it was", async () => {
    const { bridge, store } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    expect(screen.queryByRole("button", { name: "Delete chat" })).toBeNull();
    await type("hi");
    await tick(30);
    expect(store.doc.conversations).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Delete chat" }));
    await tick(10);
    expect(dialog()).toBeInTheDocument();
    expect(within(dialog()).getByText(/Memories Nyx saved from it stay in Memory/)).toBeInTheDocument();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Keep chat" }));
    await tick(10);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(store.doc.conversations).toHaveLength(1);
    expect(screen.getAllByText("Hello there.").length).toBeGreaterThan(0);
  });

  it("confirming deletes the open chat from the store and starts a new one", async () => {
    const { bridge, store } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    await type("hi");
    await tick(30);
    fireEvent.click(screen.getByRole("button", { name: "Delete chat" }));
    await tick(10);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Delete" }));
    await tick(30);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(store.doc.conversations).toHaveLength(0);
    expect(screen.getByRole("heading", { name: "Hi, I'm Nyx" })).toBeInTheDocument();
    expect(screen.getByText("Chat deleted")).toBeInTheDocument();
  });

  it("deleting another chat from the history leaves the open one alone", async () => {
    const { bridge, store } = chatBridge({ answers: { "chat.takeIntent": { mode: "conversation" } }, init: (d) => { d.conversations.push(stored("old", "Old chat")); } });
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    await type("hi");
    await tick(30);
    fireEvent.click(screen.getByRole("button", { name: "Show chats" }));
    await tick(20);
    fireEvent.click(screen.getByRole("button", { name: "Delete Old chat" }));
    await tick(10);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Delete" }));
    await tick(30);
    expect(store.doc.conversations.map((c) => c.title)).toEqual(["hi"]);
    expect(screen.getAllByText("Hello there.").length).toBeGreaterThan(0);
  });

  it("deleting the open chat from the history starts a new one too", async () => {
    const { bridge, store } = chatBridge({ answers: { "chat.takeIntent": { mode: "conversation" } } });
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    await type("hi");
    await tick(30);
    fireEvent.click(screen.getByRole("button", { name: "Show chats" }));
    await tick(20);
    fireEvent.click(screen.getByRole("button", { name: "Delete hi" }));
    await tick(10);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Delete" }));
    await tick(30);
    expect(store.doc.conversations).toHaveLength(0);
    expect(screen.getByRole("heading", { name: "Hi, I'm Nyx" })).toBeInTheDocument();
  });

  it("a store that refuses leaves the chat in place and says so", async () => {
    const { bridge, store } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    await type("hi");
    await tick(30);
    store.patch.mockRejectedValueOnce(new Error("disk"));
    fireEvent.click(screen.getByRole("button", { name: "Delete chat" }));
    await tick(10);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Delete" }));
    await tick(30);
    expect(screen.getByText("Couldn't delete that chat")).toBeInTheDocument();
    expect(store.doc.conversations).toHaveLength(1);
  });
});
