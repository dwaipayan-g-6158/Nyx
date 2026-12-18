import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@/lib/chat/types";
import { MessageList } from "./MessageList";

const m = (id: string, role: "user" | "assistant", content: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({ id, role, content, at: 1, ...extra });
const thread = [m("1", "user", "hi"), m("2", "assistant", "Hello **there**"), m("3", "user", "more"), m("4", "assistant", "Sure.")];
const noop = () => {};

function list(props: Partial<Parameters<typeof MessageList>[0]> = {}) {
  return render(<MessageList messages={thread} phase="idle" onRegenerate={noop} onSpeak={noop} speakingId={null} {...props} />);
}

describe("MessageList", () => {
  afterEach(() => vi.useRealTimers());

  it("is a log", () => {
    list();
    expect(screen.getByRole("log")).toBeInTheDocument();
  });

  it("tags every row with its role so a smoke can count replies", () => {
    const { container } = list();
    expect([...container.querySelectorAll("[data-role]")].map((el) => el.getAttribute("data-role"))).toEqual(["user", "assistant", "user", "assistant"]);
  });

  it("shows Regenerate only on the last assistant message and not while streaming", () => {
    const onRegenerate = vi.fn();
    const { rerender } = list({ onRegenerate });
    const buttons = screen.getAllByRole("button", { name: "Regenerate" });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);
    expect(onRegenerate).toHaveBeenCalledWith("4");
    rerender(<MessageList messages={thread} phase="streaming" onRegenerate={onRegenerate} onSpeak={noop} speakingId={null} />);
    expect(screen.queryByRole("button", { name: "Regenerate" })).toBeNull();
  });

  it("offers no Regenerate on a reply that cannot be regenerated, only Copy and Read aloud", () => {
    list({ messages: [m("1", "user", "Summarize notes.md"), m("2", "assistant", "A summary.", { canRegenerate: false })] });
    expect(screen.queryByRole("button", { name: "Regenerate" })).toBeNull();
    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Read aloud" })).toBeInTheDocument();
  });

  it("a note renders as plain text", () => {
    const text = "[x](https://evil.example) **b**";
    const { container } = list({ messages: [m("1", "assistant", text, { note: true, canRegenerate: false })] });
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(container.querySelector("a, strong")).toBeNull();
  });

  it("a note after a reply leaves Regenerate and the streaming mark on the real reply", () => {
    const onRegenerate = vi.fn();
    const messages = [m("1", "user", "hi"), m("2", "assistant", "Hello"), m("3", "assistant", "Reminder", { note: true, canRegenerate: false })];
    const { container, rerender } = list({ messages, onRegenerate });
    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    expect(onRegenerate).toHaveBeenCalledWith("2");
    rerender(<MessageList messages={messages} phase="streaming" onRegenerate={onRegenerate} onSpeak={noop} speakingId={null} />);
    expect(container.querySelector(".nyx-streaming")).toHaveTextContent("Hello");
  });

  it("marks a stopped message", () => {
    list({ messages: [m("1", "user", "hi"), m("2", "assistant", "Hel", { stopped: true })] });
    expect(screen.getByText("Stopped")).toBeInTheDocument();
  });

  it("Speak passes the message", () => {
    const onSpeak = vi.fn();
    list({ onSpeak });
    fireEvent.click(screen.getAllByRole("button", { name: "Read aloud" }).at(-1)!);
    expect(onSpeak).toHaveBeenCalledWith(thread[3]);
  });

  it("shows a thinking indicator while waiting for the first delta", () => {
    list({ messages: [m("1", "user", "hi")], phase: "thinking" });
    expect(screen.getByRole("status", { name: "Nyx is thinking" })).toBeInTheDocument();
  });

  describe("copy", () => {
    let writeText: ReturnType<typeof vi.fn>;
    beforeEach(() => {
      writeText = vi.fn(() => Promise.resolve());
      Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    });

    it("writes the raw markdown and shows Copied for 1800 ms", async () => {
      vi.useFakeTimers();
      list();
      await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: "Copy" })[0]); });
      expect(writeText).toHaveBeenCalledWith("Hello **there**");
      expect(screen.getByText("Copied")).toBeInTheDocument();
      await act(async () => { vi.advanceTimersByTime(1799); });
      expect(screen.getByText("Copied")).toBeInTheDocument();
      await act(async () => { vi.advanceTimersByTime(2); });
      expect(screen.queryByText("Copied")).toBeNull();
    });

    it("a failed write shows Select text to copy", async () => {
      writeText.mockImplementation(() => Promise.reject(new Error("denied")));
      list();
      await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: "Copy" })[0]); });
      expect(screen.getByText("Select text to copy")).toBeInTheDocument();
    });
  });

  describe("scroll follow", () => {
    function geometry(el: HTMLElement, g: { scrollHeight: number; clientHeight: number; scrollTop: number }) {
      Object.defineProperty(el, "scrollHeight", { value: g.scrollHeight, configurable: true });
      Object.defineProperty(el, "clientHeight", { value: g.clientHeight, configurable: true });
      Object.defineProperty(el, "scrollTop", { value: g.scrollTop, writable: true, configurable: true });
    }

    it("follows the bottom within 32 px", () => {
      const { rerender } = list();
      const log = screen.getByRole("log");
      geometry(log, { scrollHeight: 1000, clientHeight: 400, scrollTop: 570 });
      fireEvent.scroll(log);
      geometry(log, { scrollHeight: 1200, clientHeight: 400, scrollTop: 570 });
      rerender(<MessageList messages={[...thread, m("5", "user", "next")]} phase="thinking" onRegenerate={noop} onSpeak={noop} speakingId={null} />);
      expect(log.scrollTop).toBe(1200);
      expect(screen.queryByRole("button", { name: /Latest/ })).toBeNull();
    });

    it("otherwise keeps the position and offers ↓ Latest", () => {
      const { rerender } = list();
      const log = screen.getByRole("log");
      geometry(log, { scrollHeight: 1000, clientHeight: 400, scrollTop: 100 });
      fireEvent.scroll(log);
      rerender(<MessageList messages={[...thread, m("5", "user", "next")]} phase="thinking" onRegenerate={noop} onSpeak={noop} speakingId={null} />);
      expect(log.scrollTop).toBe(100);
      const latest = screen.getByRole("button", { name: "↓ Latest" });
      fireEvent.click(latest);
      expect(log.scrollTop).toBe(1000);
    });
  });
});
