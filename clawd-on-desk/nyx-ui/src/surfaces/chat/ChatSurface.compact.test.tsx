// Compact chat: a 36 px header, a one-row composer and notices that float over the top of the
// thread instead of pushing it, so the thread keeps its height. Other modes keep their sizes.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ChatSurface from "./ChatSurface";
import { Header } from "./Header";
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

const header = () => document.querySelector("header")!;
const overlayOf = (el: Element) => el.closest(".absolute.inset-x-0.top-0");
const mainOf = () => document.querySelector("main")!;
// The thread's own box: the child of <main> that holds the message list or the empty state.
const threadBox = () => [...mainOf().children].find((c) => c.querySelector('[role="log"]') || c.querySelector("h1"))!;

// The transient notice and the narration toast float over the thread's box, which is their positioning
// parent, so a banner in the column above the thread is never covered by them.
function expectOverlay(el: Element | null) {
  expect(el).not.toBeNull();
  const overlay = overlayOf(el!);
  expect(overlay).not.toBeNull();
  expect(overlay!.parentElement).toBe(threadBox());
  expect(overlay!.parentElement).toHaveClass("relative");
}

// The offline banner and a failed turn's error stay in the column: not absolutely positioned and outside
// the thread's box, so they take their own row and cover nothing.
function expectInColumn(el: Element | null, where: "above" | "below") {
  expect(el).not.toBeNull();
  expect(el!.closest(".absolute")).toBeNull();
  expect(el!.parentElement).toBe(mainOf());
  const side = threadBox().compareDocumentPosition(el!);
  expect(side & (where === "above" ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING)).toBeTruthy();
}

describe("compact header", () => {
  const props = { onMode: vi.fn(), health: { kind: "online" } as const, incognito: false, historyOpen: false, onToggleHistory: vi.fn(), onNew: vi.fn(), onClose: vi.fn() };

  it("header is 36 px (h-9)", () => {
    render(<Header {...props} mode="compact" compact />);
    expect(header()).toHaveClass("h-9");
    expect(header()).not.toHaveClass("h-11");
  });

  it("other modes keep the 44 px header (h-11)", () => {
    render(<Header {...props} mode="conversation" />);
    expect(header()).toHaveClass("h-11");
  });

  it("the window passes compact to the header and drops it in another mode", async () => {
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    expect(header()).toHaveClass("h-9");
    fireEvent.click(screen.getByRole("radio", { name: "Conversation" }));
    await tick(10);
    expect(header()).toHaveClass("h-11");
  });
});

describe("notices take no layout space", () => {
  it("the notice and the narration toast float over the thread (absolutely positioned on its box)", async () => {
    vi.useFakeTimers();
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    act(() => bridge.emit("chat", "toggleThinking", undefined));
    await tick(10);
    expectOverlay(screen.getByText("Thinking mode on"));
    act(() => bridge.emit("chat", "narration", { text: "Claude finished the refactor" }));
    await tick(10);
    expectOverlay(document.querySelector("[data-narration]"));
  });

  it("the offline banner stays in the column above the thread, so no notice covers its Retry", async () => {
    sidecar.down();
    vi.useFakeTimers();
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick();
    await tick(2600);
    const banner = screen.getByText("Nyx's engine isn't running").closest('[role="alert"]');
    expectInColumn(banner, "above");
    // A notice that arrives now still floats over the thread, below the banner.
    act(() => bridge.emit("chat", "toggleThinking", undefined));
    await tick(10);
    expectOverlay(screen.getByText("Thinking mode on"));
  });

  it("a failed turn's error takes a row under the thread, so it never sits on the owner's own message", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/api/chat") && JSON.parse(String(init?.body)).stream) return new Response("down", { status: 500 });
      return sidecar.fetch(url, init);
    }));
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    const box = screen.getByRole("textbox", { name: "Ask Nyx" });
    fireEvent.change(box, { target: { value: "hi" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await tick(60);
    const alert = screen.getByText(/Reply interrupted/).closest('[role="alert"]');
    expectInColumn(alert, "below");
  });
});
