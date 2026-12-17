// The coding-agent narration toast (host broadcast "chat" / "narration" { text }): one line in
// Compact mode only, gone after the old dwell time, never in the way of a reply or the mic.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ChatSurface from "./ChatSurface";
import { cleanNarration, narrationDwellMs, NARRATION_MAX_CHARS } from "./useNarration";
import { chatBridge, fakeSidecar, tick } from "./test-helpers";

let sidecar: ReturnType<typeof fakeSidecar>;

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute("data-motion");
  sidecar = fakeSidecar();
  vi.stubGlobal("fetch", sidecar.fetch);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (globalThis as Record<string, unknown>).__NYX_CHAT_TEST__;
});

const textbox = () => screen.getByRole("textbox", { name: "Ask Nyx" });
const toast = () => document.querySelector("[data-narration]");
const note = () => screen.getByRole("status", { name: "Coding agent update" });
const say = (bridge: ReturnType<typeof chatBridge>["bridge"], text: unknown) => act(() => bridge.emit("chat", "narration", { text }));

describe("narrationDwellMs", () => {
  it("follows the old formula: 2400 + 130 per character, between 4000 and 9000 ms", () => {
    expect(narrationDwellMs("")).toBe(4000);
    expect(narrationDwellMs("x".repeat(10))).toBe(4000);
    expect(narrationDwellMs("x".repeat(20))).toBe(5000);
    expect(narrationDwellMs("x".repeat(50))).toBe(8900);
    expect(narrationDwellMs("x".repeat(100))).toBe(9000);
  });
});

describe("cleanNarration", () => {
  it("keeps plain text, strips control characters and collapses white space", () => {
    expect(cleanNarration({ text: "  Claude finished\u0000 the\n\trefactor  " })).toBe("Claude finished the refactor");
  });
  it("ignores anything that is not a non-empty string text", () => {
    for (const bad of [null, undefined, 5, "text", {}, { text: 5 }, { text: "   " }, { text: "\u0007" }]) expect(cleanNarration(bad)).toBeNull();
  });
  it("cuts long text to one line's worth with an ellipsis", () => {
    const out = cleanNarration({ text: "a".repeat(400) })!;
    expect(out).toHaveLength(NARRATION_MAX_CHARS);
    expect(out.endsWith("…")).toBe(true);
  });
});

describe("narration toast", () => {
  it("shows one line in Compact mode and goes away after the dwell time", async () => {
    vi.useFakeTimers();
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    expect(toast()).toBeNull();
    say(bridge, "Claude finished the refactor");
    await tick(10);
    expect(note()).toHaveTextContent("Claude finished the refactor");
    expect(toast()?.querySelector("span")?.className).toContain("truncate");
    await tick(narrationDwellMs("Claude finished the refactor") - 100);
    expect(toast()).not.toBeNull();
    await tick(200);
    expect(toast()).toBeNull();
  });

  it("a new narration replaces the current one and restarts the clock", async () => {
    vi.useFakeTimers();
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    say(bridge, "First thing");
    await tick(3000);
    say(bridge, "Second thing");
    await tick(10);
    expect(toast()).toHaveTextContent("Second thing");
    expect(screen.queryByText("First thing")).toBeNull();
    await tick(narrationDwellMs("Second thing") - 100);
    expect(toast()).not.toBeNull();
    await tick(200);
    expect(toast()).toBeNull();
  });

  it("shows nothing in Conversation or Workspace mode, and hides when the mode changes away from Compact", async () => {
    const { bridge } = chatBridge({ answers: { "chat.takeIntent": { mode: "conversation" } } });
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    say(bridge, "Ignored in Conversation");
    await tick(10);
    expect(toast()).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Compact" }));
    await tick(10);
    say(bridge, "Shown in Compact");
    await tick(10);
    expect(toast()).toHaveTextContent("Shown in Compact");
    fireEvent.click(screen.getByRole("radio", { name: "Workspace" }));
    await tick(10);
    expect(toast()).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Compact" }));
    await tick(10);
    expect(toast()).toBeNull();
  });

  it("never steals focus and is not interactive", async () => {
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    textbox().focus();
    say(bridge, "Build passed");
    await tick(10);
    expect(toast()).not.toBeNull();
    expect(document.activeElement).toBe(textbox());
    expect(toast()?.querySelector("button, a, input, [tabindex]")).toBeNull();
  });

  it("does not interrupt a reply: dropped while generating, and the reply still completes", async () => {
    sidecar.manual();
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    fireEvent.change(textbox(), { target: { value: "hi" } });
    fireEvent.keyDown(textbox(), { key: "Enter" });
    await tick(10);
    sidecar.streams[0].push("Hel");
    await tick(10);
    say(bridge, "Tests failed in the api package");
    await tick(10);
    expect(toast()).toBeNull();
    sidecar.streams[0].push("lo there.");
    sidecar.streams[0].end();
    await tick(30);
    expect(await screen.findByText("Hello there.")).toBeInTheDocument();
    expect(toast()).toBeNull();
  });

  it("a toast on screen when a turn starts goes away instead of competing with the reply", async () => {
    sidecar.manual();
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    say(bridge, "Deploy finished");
    await tick(10);
    expect(toast()).not.toBeNull();
    fireEvent.change(textbox(), { target: { value: "hi" } });
    fireEvent.keyDown(textbox(), { key: "Enter" });
    await tick(10);
    expect(toast()).toBeNull();
  });

  it("is dropped while Nyx is listening", async () => {
    (globalThis as Record<string, unknown>).__NYX_CHAT_TEST__ = {
      makeRecorder: () => ({ start: async () => {}, stop: async () => null, cancel: () => {}, analyser: null }),
    };
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    fireEvent.click(screen.getByRole("button", { name: "Voice" }));
    await tick(10);
    expect(document.querySelector('[data-recording="true"]')).not.toBeNull();
    say(bridge, "Lint is clean");
    await tick(10);
    expect(toast()).toBeNull();
  });

  it("animates in unless motion is reduced", async () => {
    const { bridge } = chatBridge();
    const { unmount } = render(<ChatSurface bridge={bridge} />);
    await tick(20);
    say(bridge, "One");
    await tick(10);
    expect(toast()?.className).toContain("nyx-toast-in");
    unmount();
    // The owner's setting reaches <html data-motion> through initA11y.
    const second = chatBridge({ answers: { "settings.getSnapshot": { nyxReducedMotion: true } } });
    render(<ChatSurface bridge={second.bridge} />);
    await tick(20);
    say(second.bridge, "Two");
    await tick(10);
    expect(document.documentElement.getAttribute("data-motion")).toBe("reduce");
    expect(toast()).toHaveTextContent("Two");
    expect(toast()?.className).not.toContain("nyx-toast-in");
  });

  it("renders the text as text: markup stays inert and bad payloads are ignored", async () => {
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    say(bridge, "<img src=x onerror=alert(1)> done");
    await tick(10);
    expect(toast()?.querySelector("img")).toBeNull();
    expect(toast()).toHaveTextContent("<img src=x onerror=alert(1)> done");
    act(() => bridge.emit("chat", "narration", null));
    act(() => bridge.emit("chat", "narration", { text: 42 }));
    await tick(10);
    expect(toast()).toHaveTextContent("done");
  });

  it("keeps a live region in the page so a screen reader announces the text", async () => {
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    expect(note()).toBeInTheDocument();
    expect(note()).toHaveAttribute("aria-live", "polite");
  });
});
