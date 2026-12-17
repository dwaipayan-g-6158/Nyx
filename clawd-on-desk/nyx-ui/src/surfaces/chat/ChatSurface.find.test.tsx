import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ChatSurface from "./ChatSurface";
import { chatBridge, fakeSidecar, tick } from "./test-helpers";

let sidecar: ReturnType<typeof fakeSidecar>;
let scrolled: Element[];

beforeEach(() => {
  localStorage.clear();
  sidecar = fakeSidecar();
  vi.stubGlobal("fetch", sidecar.fetch);
  scrolled = [];
  // jsdom has no scrollIntoView; record which element a step brings into view.
  (Element.prototype as unknown as Record<string, unknown>).scrollIntoView = function (this: Element) { scrolled.push(this); };
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (Element.prototype as unknown as Record<string, unknown>).scrollIntoView;
  delete (globalThis as Record<string, unknown>).Highlight;
  delete (globalThis as { CSS?: unknown }).CSS;
});

const textbox = () => screen.getByRole("textbox", { name: "Ask Nyx" });
const findBox = () => screen.getByRole("textbox", { name: "Find in this chat" });
async function type(text: string) {
  fireEvent.change(textbox(), { target: { value: text } });
  fireEvent.keyDown(textbox(), { key: "Enter" });
  await tick(10);
}
const ctrlF = () => fireEvent.keyDown(document.body, { key: "f", ctrlKey: true });

/** A Conversation-mode window with one exchange: "hi" and "Hello there." */
async function chatted(answers: Record<string, unknown> = {}) {
  const { bridge } = chatBridge({ answers: { "chat.takeIntent": { mode: "conversation" }, ...answers } });
  render(<ChatSurface bridge={bridge} />);
  await tick(20);
  await type("hi");
  await screen.findByText("Hello there.");
  return bridge;
}

describe("find in the open conversation", () => {
  it("is offered in Conversation mode once there is a thread, and not in Compact", async () => {
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    expect(screen.queryByRole("button", { name: "Find in chat" })).toBeNull();
    await type("hi");
    await screen.findByText("Hello there.");
    ctrlF();
    await tick(10);
    expect(screen.queryByRole("search")).toBeNull();
    expect(screen.queryByRole("button", { name: "Find in chat" })).toBeNull();
  });

  it("Ctrl+F or the header button opens the bar with the cursor in the box; Ctrl+F again reselects", async () => {
    await chatted();
    expect(screen.queryByRole("search")).toBeNull();
    ctrlF();
    await tick(10);
    expect(screen.getByRole("search")).toBeInTheDocument();
    expect(findBox()).toHaveFocus();
    const button = screen.getByRole("button", { name: "Find in chat" });
    expect(button).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(findBox(), { target: { value: "there" } });
    textbox().focus();
    ctrlF();
    await tick(10);
    expect(findBox()).toHaveFocus();
    fireEvent.click(button);
    await tick(10);
    expect(screen.queryByRole("search")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Find in chat" }));
    await tick(10);
    expect(findBox()).toHaveValue("");
  });

  it("counts matches in both sides of the thread, steps with Enter and Shift+Enter and wraps", async () => {
    await chatted();
    ctrlF();
    await tick(10);
    fireEvent.change(findBox(), { target: { value: "h" } });
    await tick(10);
    // hi, Hello, there
    expect(within(screen.getByRole("search")).getByRole("status")).toHaveTextContent("1 of 3");
    fireEvent.keyDown(findBox(), { key: "Enter" });
    await tick(10);
    expect(screen.getByRole("search")).toHaveTextContent("2 of 3");
    fireEvent.keyDown(findBox(), { key: "Enter" });
    fireEvent.keyDown(findBox(), { key: "Enter" });
    await tick(10);
    expect(screen.getByRole("search")).toHaveTextContent("1 of 3");
    fireEvent.keyDown(findBox(), { key: "Enter", shiftKey: true });
    await tick(10);
    expect(screen.getByRole("search")).toHaveTextContent("3 of 3");
    fireEvent.change(findBox(), { target: { value: "zzz" } });
    await tick(10);
    expect(screen.getByRole("search")).toHaveTextContent("No results");
  });

  it("highlights the matches and the current one, and brings the current one into view", async () => {
    const registry = new Map<string, { ranges: Range[]; priority: number }>();
    (globalThis as Record<string, unknown>).Highlight = class { ranges: Range[]; priority = 0; constructor(...r: Range[]) { this.ranges = r; } };
    (globalThis as { CSS?: unknown }).CSS = { highlights: registry };
    await chatted();
    ctrlF();
    await tick(10);
    fireEvent.change(findBox(), { target: { value: "h" } });
    await tick(10);
    expect(registry.get("nyx-find")?.ranges.map((r) => r.toString())).toEqual(["h", "H", "h"]);
    expect(registry.get("nyx-find-current")?.ranges.map((r) => r.toString())).toEqual(["h"]);
    expect(scrolled.at(-1)?.closest("[data-role]")?.getAttribute("data-role")).toBe("user");
    fireEvent.keyDown(findBox(), { key: "Enter" });
    await tick(10);
    expect(registry.get("nyx-find-current")?.ranges[0]).toBe(registry.get("nyx-find")?.ranges[1]);
    expect(scrolled.at(-1)?.closest("[data-role]")?.getAttribute("data-role")).toBe("assistant");
    // Closing paints nothing.
    fireEvent.keyDown(findBox(), { key: "Escape" });
    await tick(10);
    expect(registry.size).toBe(0);
  });

  it("matches only the thread's text, not the window's own labels", async () => {
    await chatted();
    ctrlF();
    await tick(10);
    fireEvent.change(findBox(), { target: { value: "Copy" } });
    await tick(10);
    expect(screen.getByRole("search")).toHaveTextContent("No results");
  });

  it("follows a new reply while the bar is open", async () => {
    await chatted();
    ctrlF();
    await tick(10);
    fireEvent.change(findBox(), { target: { value: "there" } });
    await tick(10);
    expect(screen.getByRole("search")).toHaveTextContent("1 of 1");
    await type("again");
    await screen.findAllByText("Hello there.");
    await tick(10);
    expect(screen.getByRole("search")).toHaveTextContent("1 of 2");
  });

  it("Escape closes the bar first and leaves the window open; the next Escape closes the window", async () => {
    const bridge = await chatted();
    ctrlF();
    await tick(10);
    fireEvent.change(findBox(), { target: { value: "there" } });
    const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    findBox().dispatchEvent(event);
    await tick(10);
    expect(event.defaultPrevented).toBe(true);
    expect(screen.queryByRole("search")).toBeNull();
    expect(bridge.app.closeSurface).not.toHaveBeenCalled();
    // From the composer, with the bar open, Escape also closes the bar before the window.
    ctrlF();
    await tick(10);
    textbox().focus();
    fireEvent.keyDown(textbox(), { key: "Escape" });
    await tick(10);
    expect(screen.queryByRole("search")).toBeNull();
    expect(bridge.app.closeSurface).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "Escape" });
    await tick(10);
    expect(bridge.app.closeSurface).toHaveBeenCalledTimes(1);
  });

  it("shrinking to Compact closes the bar", async () => {
    const bridge = await chatted();
    ctrlF();
    await tick(10);
    expect(screen.getByRole("search")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Compact" }));
    await tick(10);
    expect(screen.queryByRole("search")).toBeNull();
    expect(bridge.payloads("chat", "setMode")).toContainEqual({ mode: "compact" });
  });
});
