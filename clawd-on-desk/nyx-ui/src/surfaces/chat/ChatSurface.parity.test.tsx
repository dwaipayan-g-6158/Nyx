// Old-chat features the parity checklist (parity.manifest.ts) maps to a ChatSurface behaviour that
// no other test names: the empty state, New chat, Attach, Screen snip, Close, the sidecar URL and
// the header status.
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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
});

const textbox = () => screen.getByRole("textbox", { name: "Ask Nyx" });

describe("ChatSurface parity with the old chat", () => {
  it("an empty chat greets and offers suggestions that fill the composer without sending", async () => {
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    expect(screen.getByRole("heading", { name: "Hi, I'm Nyx" })).toBeInTheDocument();
    // Starters a small local model does well, each ending where the owner types or pastes.
    // Compact shows the first two; the larger layouts show all five.
    expect(screen.getByRole("button", { name: "Rewrite this to sound more professional:" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Summarize this in 3 bullet points:" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Explain this error and how to fix it:" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Conversation" }));
    await tick(20);
    for (const name of ["Rewrite this to sound more professional:", "Summarize this in 3 bullet points:", "Explain this error and how to fix it:", "Draft a polite reply to this message:", "Turn these notes into action items:"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
    expect(screen.queryByRole("button", { name: "Plan my afternoon" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Summarize a document" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Summarize this in 3 bullet points:" }));
    expect(textbox()).toHaveValue("Summarize this in 3 bullet points: ");
    await tick(20);
    expect(sidecar.chats).toHaveLength(0);
  });

  it("the header says Ready while the engine is up", async () => {
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    expect(screen.getByText("Ready")).toBeInTheDocument();
  });

  it("requests go to the sidecar URL the host reports in app.getInfo", async () => {
    const { bridge } = chatBridge({
      answers: { "app.getInfo": { version: "1.0.0", platform: "win32", sidecarUrl: "http://127.0.0.1:19999/", surface: "chat" } },
    });
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    fireEvent.change(textbox(), { target: { value: "hi" } });
    fireEvent.keyDown(textbox(), { key: "Enter" });
    await tick(30);
    const urls = sidecar.fetch.mock.calls.map((c) => String(c[0]));
    expect(urls).toContain("http://127.0.0.1:19999/api/chat");
    expect(urls.every((u) => u.startsWith("http://127.0.0.1:19999/"))).toBe(true);
  });

  it("New chat empties the thread and keeps the earlier conversation in the store", async () => {
    const { bridge, store } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    fireEvent.change(textbox(), { target: { value: "Remind me what a monad is" } });
    fireEvent.keyDown(textbox(), { key: "Enter" });
    await tick(30);
    expect(await screen.findByText("Hello there.")).toBeInTheDocument();
    expect(store.doc.conversations).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "New chat" }));
    await tick(20);
    expect(screen.queryByText("Hello there.")).toBeNull();
    expect(screen.getByRole("heading", { name: "Hi, I'm Nyx" })).toBeInTheDocument();
    expect(store.doc.conversations).toHaveLength(1);
    expect(store.doc.conversations[0].messages[0].content).toBe("Remind me what a monad is");
  });

  it("Attach reads a file through chat.readContext and shows the source chip", async () => {
    const { bridge } = chatBridge({ answers: { "chat.readContext": "Quarterly notes. Revenue up 12 percent.\n\nChurn is flat." } });
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    fireEvent.click(screen.getByRole("button", { name: "Attach a file" }));
    await tick(30);
    expect(bridge.payloads("chat", "readContext")).toEqual([{ kind: "file" }]);
    expect(screen.getByText(/Source attached · \d+ passages?/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Remove source/ }));
    await tick(10);
    expect(screen.queryByText(/Source attached/)).toBeNull();
  });

  it("a failing file read shows its message and attaches nothing", async () => {
    const { bridge } = chatBridge({
      answers: { "chat.readContext": () => { throw new Error("Pick a file under 10 MB"); } },
    });
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    fireEvent.click(screen.getByRole("button", { name: "Attach a file" }));
    await tick(30);
    expect(screen.getByText("Pick a file under 10 MB")).toBeInTheDocument();
    expect(screen.queryByText(/Source attached/)).toBeNull();
  });

  it("Screen snip in the Workspace reads a snip and attaches it as a screenshot", async () => {
    const user = userEvent.setup();
    const { bridge } = chatBridge({
      answers: { "chat.takeIntent": { mode: "workspace" }, "chat.readContext": "Total 10\nTax 2" },
    });
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    await user.click(screen.getByRole("tab", { name: "Sources" }));
    await user.click(screen.getByRole("button", { name: "Screen snip" }));
    await tick(30);
    expect(bridge.payloads("chat", "readContext")).toEqual([{ kind: "snip" }]);
    expect((screen.getByRole("textbox", { name: "Source text" }) as HTMLTextAreaElement).value).toBe("Total 10\nTax 2");
    await user.click(screen.getByRole("button", { name: "Attach to this chat" }));
    await tick(20);
    expect(screen.getAllByText(/Source attached · \d+ passages?/).length).toBeGreaterThan(0);
  });

  it("Close asks the host to close the chat window", async () => {
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await tick(10);
    expect(bridge.payloads("app", "closeSurface")).toHaveLength(1);
  });
});
