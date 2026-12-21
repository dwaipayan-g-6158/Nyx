import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RecorderHooks } from "@/lib/chat/voice-loop";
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

  it("an intent with a note shows it in the thread", async () => {
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    bridge.emit("chat", "intent", { note: "Reminder: call Rahul" });
    await tick(30);
    expect(await screen.findByText("Reminder: call Rahul")).toBeInTheDocument();
    expect(sidecar.chats).toHaveLength(0);
  });

  it("an intent with a blank note adds nothing", async () => {
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    bridge.emit("chat", "intent", { note: "   " });
    await tick(30);
    expect(screen.queryByRole("log")).toBeNull();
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
    let rec: { started: number; stopped: number; released: number; hooks: RecorderHooks[]; wav: boolean; opening: boolean };
    beforeEach(() => {
      rec = { started: 0, stopped: 0, released: 0, hooks: [], wav: false, opening: false };
      (globalThis as Record<string, unknown>).__NYX_CHAT_TEST__ = {
        makeRecorder: (hooks: RecorderHooks) => {
          rec.hooks.push(hooks);
          return {
            start: async () => { rec.started++; if (rec.opening) await new Promise(() => {}); },
            stop: async () => { rec.stopped++; return rec.wav ? { wav: new ArrayBuffer(8) } : null; },
            cancel: () => { rec.released++; },
            analyser: null,
          };
        },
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
      fireEvent.click(screen.getByRole("button", { name: "Voice" }));
      await tick(10);
      expect(listening()).not.toBeNull();
      const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
      document.dispatchEvent(new Event("visibilitychange"));
      await tick(10);
      hidden.mockRestore();
      expect(listening()).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Voice" }));
      await tick(10);
      unmount();
      expect(rec.released).toBe(rec.started);
      expect(rec.started).toBe(3);
    });

    // Hands-free is the only mode: the recorder is asked to wait for speech and to say when it hears some.
    const handsFree = () => rec.hooks.length > 0 && rec.hooks.every((h) => h.requireDetection === true && typeof h.onVoice === "function");
    const chord = { key: " ", code: "Space", ctrlKey: true, shiftKey: true };
    const row = () => screen.queryByRole("region", { name: "Voice" });
    // The transcript of a spoken turn: the gateway's speech endpoints answer, then the model's.
    const speech = (text: string) => vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/api/stt/status")) return new Response(JSON.stringify({ status: "ready" }));
      if (url.endsWith("/api/transcribe")) return new Response(JSON.stringify({ text }));
      return sidecar.fetch(url, init);
    }));

    it("the mic button starts hands-free", async () => {
      const { bridge } = chatBridge();
      render(<ChatSurface bridge={bridge} />);
      await tick(20);
      fireEvent.click(screen.getByRole("button", { name: "Voice" }));
      await tick(10);
      expect(rec.started).toBe(1);
      expect(handsFree()).toBe(true);
      expect(listening()).not.toBeNull();
    });

    it("a pet voice intent starts hands-free", async () => {
      const { bridge } = chatBridge();
      render(<ChatSurface bridge={bridge} />);
      await tick(20);
      bridge.emit("chat", "intent", { voice: true });
      await tick(10);
      expect(rec.started).toBe(1);
      expect(handsFree()).toBe(true);
      expect(row()).not.toBeNull();
    });

    // The talk chord is a registered global shortcut, so the window never sees its keydown: a second press
    // reaches the chat as one more voice intent (the same path as the first). A held chord auto-repeats,
    // so the first second after listening starts ignores the press.
    it("a voice intent 1.2 s into listening finishes the turn instead of starting again", async () => {
      vi.useFakeTimers();
      rec.wav = true;
      speech("Tell me a joke");
      const { bridge } = chatBridge();
      render(<ChatSurface bridge={bridge} />);
      await tick(20);
      act(() => bridge.emit("chat", "intent", { voice: true }));
      await tick(10);
      expect(rec.started).toBe(1);
      expect(listening()).not.toBeNull();
      await tick(1190);
      act(() => bridge.emit("chat", "intent", { voice: true }));
      await tick(60);
      expect(rec.stopped).toBe(1);
      expect(rec.started).toBe(1);
      expect(screen.getByText("Tell me a joke")).toBeInTheDocument();
      expect(sidecar.chats).toHaveLength(1);
    });

    it("a voice intent 300 ms into listening is a repeat of the held chord and does nothing", async () => {
      vi.useFakeTimers();
      rec.wav = true;
      speech("Tell me a joke");
      const { bridge } = chatBridge();
      render(<ChatSurface bridge={bridge} />);
      await tick(20);
      act(() => bridge.emit("chat", "intent", { voice: true }));
      await tick(10);
      expect(listening()).not.toBeNull();
      await tick(290);
      act(() => bridge.emit("chat", "intent", { voice: true }));
      await tick(10);
      expect(rec.stopped).toBe(0);
      expect(listening()).not.toBeNull();
      // Ignored, not postponed: nothing finishes the turn later either.
      await tick(600);
      expect(rec.stopped).toBe(0);
      expect(rec.started).toBe(1);
      expect(sidecar.chats).toHaveLength(0);
    });

    it("a voice intent right after End starts a new session: the guard covers only a listening session", async () => {
      vi.useFakeTimers();
      const { bridge } = chatBridge();
      render(<ChatSurface bridge={bridge} />);
      await tick(20);
      act(() => bridge.emit("chat", "intent", { voice: true }));
      await tick(10);
      fireEvent.click(screen.getByRole("button", { name: "End" }));
      await tick(10);
      expect(listening()).toBeNull();
      act(() => bridge.emit("chat", "intent", { voice: true }));
      await tick(10);
      expect(rec.started).toBe(2);
      expect(rec.stopped).toBe(0);
      expect(listening()).not.toBeNull();
    });

    it("a voice intent while Nyx is thinking leaves the turn alone", async () => {
      rec.wav = true;
      sidecar.manual();
      speech("Tell me a joke");
      const { bridge } = chatBridge();
      render(<ChatSurface bridge={bridge} />);
      await tick(20);
      fireEvent.click(screen.getByRole("button", { name: "Voice" }));
      await tick(10);
      fireEvent.keyDown(window, chord);
      await tick(60);
      expect(screen.getByText("Thinking…")).toBeInTheDocument();
      expect(sidecar.chats).toHaveLength(1);
      act(() => bridge.emit("chat", "intent", { voice: true }));
      await tick(30);
      // Not ended, interrupted or restarted: the row still says Thinking and the reply goes on to finish.
      expect(screen.getByText("Thinking…")).toBeInTheDocument();
      expect(rec.started).toBe(1);
      expect(rec.stopped).toBe(1);
      act(() => { sidecar.streams[0].push("Why did the chicken cross the road?"); sidecar.streams[0].end(); });
      expect(await screen.findByText("Why did the chicken cross the road?")).toBeInTheDocument();
    });

    it("a voice intent the chat opens with starts hands-free once the chat is up", async () => {
      const { bridge } = chatBridge({ answers: { "chat.takeIntent": { voice: true } } });
      render(<ChatSurface bridge={bridge} />);
      await tick(30);
      expect(rec.started).toBe(1);
      expect(handsFree()).toBe(true);
      expect(row()).not.toBeNull();
      expect(listening()).not.toBeNull();
    });

    it("Ctrl+Shift+Space opens the row and starts hands-free", async () => {
      const { bridge } = chatBridge();
      render(<ChatSurface bridge={bridge} />);
      await tick(20);
      expect(row()).toBeNull();
      fireEvent.keyDown(document.body, chord);
      await tick(10);
      expect(rec.started).toBe(1);
      expect(handsFree()).toBe(true);
      expect(row()).not.toBeNull();
    });

    it("there is no voice row until a session starts", async () => {
      const { bridge } = chatBridge();
      render(<ChatSurface bridge={bridge} />);
      await tick(20);
      expect(row()).toBeNull();
      expect(screen.queryByText("Ready to listen")).toBeNull();
      expect(screen.queryByRole("button", { name: "Hands-free" })).toBeNull();
    });

    it("the panel closes when the session goes from active to idle", async () => {
      const { bridge } = chatBridge();
      render(<ChatSurface bridge={bridge} />);
      await tick(20);
      fireEvent.click(screen.getByRole("button", { name: "Voice" }));
      await tick(10);
      expect(row()).not.toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Voice settings" }));
      expect(screen.getByRole("button", { name: "Voice settings" })).toHaveAttribute("aria-expanded", "true");
      fireEvent.keyDown(document.body, { key: "Escape" });
      await tick(10);
      expect(row()).toBeNull();
      // A new session opens a fresh row: the settings did not stay open behind the closed panel.
      fireEvent.click(screen.getByRole("button", { name: "Voice" }));
      await tick(10);
      expect(row()).not.toBeNull();
      expect(screen.getByRole("button", { name: "Voice settings" })).toHaveAttribute("aria-expanded", "false");
    });

    it("the panel does not close in the render before the first state change", async () => {
      rec.opening = true;
      const { bridge } = chatBridge();
      render(<ChatSurface bridge={bridge} />);
      await tick(20);
      fireEvent.click(screen.getByRole("button", { name: "Voice" }));
      await tick(30);
      expect(rec.started).toBe(1);
      expect(row()).not.toBeNull();
      expect(listening()).not.toBeNull();
    });

    it("a click on End closes the panel and the mic opens a new session at once", async () => {
      const { bridge } = chatBridge();
      render(<ChatSurface bridge={bridge} />);
      await tick(20);
      fireEvent.click(screen.getByRole("button", { name: "Voice" }));
      await tick(10);
      fireEvent.click(screen.getByRole("button", { name: "End" }));
      fireEvent.click(screen.getByRole("button", { name: "Voice" }));
      await tick(10);
      expect(rec.started).toBe(2);
      expect(listening()).not.toBeNull();
    });

    it("with a file attached and an empty draft a transcript is sent", async () => {
      rec.wav = true;
      speech("What is the revenue?");
      const { bridge } = chatBridge({ answers: { "chat.readContext": "Quarterly notes. Revenue up 12 percent.\n\nChurn is flat." } });
      render(<ChatSurface bridge={bridge} />);
      await tick(20);
      fireEvent.click(screen.getByRole("button", { name: "Attach a file" }));
      await tick(30);
      expect(screen.getByText(/Source attached/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Voice" }));
      await tick(10);
      fireEvent.keyDown(window, chord);
      await tick(60);
      // A file stays attached: the question goes to the model with the file's matching passages.
      expect(await screen.findByText("What is the revenue?")).toBeInTheDocument();
      expect(await screen.findByText("Hello there.")).toBeInTheDocument();
      expect(sidecar.chats).toHaveLength(1);
      expect(sidecar.chats[0].messages.at(-1)?.content).toContain("Revenue up 12 percent");
      expect(screen.getByText(/Source attached/)).toBeInTheDocument();
      expect(textbox()).toHaveValue("");
    });

    it("with a single-use source attached (a dropped picture's text) the transcript waits in the draft", async () => {
      rec.wav = true;
      speech("What is the revenue?");
      const { bridge } = chatBridge();
      render(<ChatSurface bridge={bridge} />);
      await tick(20);
      act(() => bridge.emit("chat", "intent", { document: { name: "shot.png", text: "Quarterly notes. Revenue up 12 percent.", action: "ask" } }));
      await tick(30);
      expect(screen.getByText(/Source attached/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Voice" }));
      await tick(10);
      fireEvent.keyDown(window, chord);
      await tick(60);
      // Sending it would spend the source on a possibly misheard question: it waits for Send instead.
      expect(textbox()).toHaveValue("What is the revenue?");
      expect(sidecar.chats).toHaveLength(0);
      expect(screen.getByText(/Source attached/)).toBeInTheDocument();
    });

    it("with a screen snip attached and an empty draft a transcript is sent, and the snip stays", async () => {
      rec.wav = true;
      speech("What does this mean?");
      const { bridge } = chatBridge({ answers: { "chat.snip": { ok: true, text: "Build failed: exit 1", thumb: "data:image/png;base64,AAAA" } } });
      render(<ChatSurface bridge={bridge} />);
      await tick(20);
      fireEvent.click(screen.getByRole("button", { name: "Snip a screen area" }));
      await tick(10);
      expect(screen.getByText("Screenshot · sent to Claude if connected")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Voice" }));
      await tick(10);
      fireEvent.keyDown(window, chord);
      await tick(60);
      expect(await screen.findByText("Hello there.")).toBeInTheDocument();
      expect(sidecar.chats).toHaveLength(1);
      expect(sidecar.chats[0].messages.at(-1)!.content).toContain("Build failed: exit 1");
      expect(textbox()).toHaveValue("");
      expect(screen.getByText("Screenshot · sent to Claude if connected")).toBeInTheDocument();
    });

    it("with a non-empty draft the transcript is appended to the draft", async () => {
      rec.wav = true;
      speech("What is the revenue?");
      const { bridge } = chatBridge({ answers: { "chat.readContext": "Quarterly notes. Revenue up 12 percent." } });
      render(<ChatSurface bridge={bridge} />);
      await tick(20);
      fireEvent.click(screen.getByRole("button", { name: "Attach a file" }));
      await tick(30);
      fireEvent.change(textbox(), { target: { value: "Dear team" } });
      fireEvent.click(screen.getByRole("button", { name: "Voice" }));
      await tick(10);
      fireEvent.keyDown(window, chord);
      await tick(60);
      expect(textbox()).toHaveValue("Dear team What is the revenue?");
      expect(screen.queryByRole("log")).toBeNull();
      expect(screen.getByText(/Source attached/)).toBeInTheDocument();
      // Hands-free listens again after dictating.
      expect(rec.started).toBe(2);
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

  it("deleting another chat from the history also removes the snip kept for it, and never the open chat's", async () => {
    const { bridge, store } = chatBridge({ answers: { "chat.takeIntent": { mode: "conversation" }, "chat.snipRemove": { ok: true } }, init: (d) => { d.conversations.push(stored("old", "Old chat")); } });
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
    expect(bridge.payloads("chat", "snipRemove")).toEqual([{ id: "old" }]);
  });

  it("a store that refuses to delete another chat leaves its snip alone", async () => {
    const { bridge, store } = chatBridge({ answers: { "chat.takeIntent": { mode: "conversation" }, "chat.snipRemove": { ok: true } }, init: (d) => { d.conversations.push(stored("old", "Old chat")); } });
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    await type("hi");
    await tick(30);
    fireEvent.click(screen.getByRole("button", { name: "Show chats" }));
    await tick(20);
    store.patch.mockRejectedValueOnce(new Error("disk"));
    fireEvent.click(screen.getByRole("button", { name: "Delete Old chat" }));
    await tick(10);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Delete" }));
    await tick(30);
    expect(store.doc.conversations).toHaveLength(2);
    expect(bridge.payloads("chat", "snipRemove")).toEqual([]);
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
