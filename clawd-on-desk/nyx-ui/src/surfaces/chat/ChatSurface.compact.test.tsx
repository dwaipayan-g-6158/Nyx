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

function expectOverlay(el: Element | null) {
  expect(el).not.toBeNull();
  const overlay = overlayOf(el!);
  expect(overlay).not.toBeNull();
  expect(overlay!.parentElement!.tagName).toBe("MAIN");
  expect(overlay!.parentElement).toHaveClass("relative");
}

describe("compact header", () => {
  const props = { onMode: vi.fn(), health: { kind: "online" } as const, incognito: false, historyOpen: false, onToggleHistory: vi.fn(), onNew: vi.fn(), onClose: vi.fn() };

  it("header is 36 px (h-9) in compact", () => {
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
  it("a notice floats over the top of the thread", async () => {
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    act(() => bridge.emit("chat", "toggleThinking", undefined));
    await tick(10);
    expectOverlay(screen.getByText("Thinking mode on"));
  });

  it("the offline banner floats over the top of the thread", async () => {
    vi.useFakeTimers();
    sidecar.down();
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick();
    await tick(2600);
    expectOverlay(screen.getByText("Nyx's engine isn't running"));
  });

  it("the narration toast floats over the top of the thread", async () => {
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    act(() => bridge.emit("chat", "narration", { text: "Claude finished the refactor" }));
    await tick(10);
    expectOverlay(document.querySelector("[data-narration]"));
  });
});
