import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SnipResult } from "@/lib/chat/snip";
import { snipTurn } from "@/lib/chat/snip";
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

const THUMB = "data:image/png;base64,AAAA";
const OK: SnipResult = { ok: true, text: "Build failed: exit 1", thumb: THUMB, image: { mediaType: "image/png", data: "BBBB", width: 120, height: 40 } };
const textbox = () => screen.getByRole("textbox", { name: "Ask Nyx" });
const snipButton = () => screen.getByRole("button", { name: "Snip a screen area" });
const CHIP = "Screenshot · sent to Claude if connected";
const NO_TEXT = "No text found in that area. Nothing attached.";
const FAILED = "Could not read that area.";

/** A bridge whose chat.snip answers from a queue, one result per call. */
function snipBridge(results: (SnipResult | (() => unknown) | undefined)[], extra: Record<string, unknown> = {}) {
  const queue = [...results];
  return chatBridge({
    answers: {
      "chat.snip": () => {
        const next = queue.shift();
        return typeof next === "function" ? next() : next;
      },
      ...extra,
    },
  });
}

async function openChat(bridge: ReturnType<typeof chatBridge>["bridge"]) {
  render(<ChatSurface bridge={bridge} />);
  await screen.findByRole("button", { name: "Attach a file" });
  await tick(10);
}

async function snip() {
  fireEvent.click(snipButton());
  await tick(10);
}

describe("ChatSurface snip", () => {
  it("a successful snip attaches it and focuses the textarea", async () => {
    const { bridge } = snipBridge([OK]);
    await openChat(bridge);
    await snip();
    expect(bridge.payloads("chat", "snip")).toHaveLength(1);
    expect(screen.getByText(CHIP)).toBeInTheDocument();
    expect(document.querySelector("img")).toHaveAttribute("src", THUMB);
    expect(document.activeElement).toBe(textbox());
  });

  it("under Incognito the chip says the screenshot stays on this PC", async () => {
    const { bridge } = chatBridge({ init: (d) => { d.settings.incognito = true; }, answers: { "chat.snip": OK } });
    await openChat(bridge);
    await snip();
    expect(screen.getByText("Screenshot · read as text on this PC")).toBeInTheDocument();
    expect(screen.queryByText(CHIP)).toBeNull();
  });

  it("removing the chip detaches the snip", async () => {
    const { bridge } = snipBridge([OK]);
    await openChat(bridge);
    await snip();
    fireEvent.click(screen.getByRole("button", { name: "Remove screenshot ×" }));
    await tick(10);
    expect(screen.queryByText(CHIP)).toBeNull();
  });

  it("no-text shows the notice and attaches nothing, keeping any earlier snip", async () => {
    const { bridge } = snipBridge([{ ok: false, reason: "no-text" }, OK, { ok: false, reason: "no-text" }]);
    await openChat(bridge);
    await snip();
    expect(screen.getByText(NO_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(CHIP)).toBeNull();
    await snip();
    expect(screen.getByText(CHIP)).toBeInTheDocument();
    await snip();
    expect(screen.getByText(NO_TEXT)).toBeInTheDocument();
    expect(screen.getByText(CHIP)).toBeInTheDocument();
  });

  it("error shows the message", async () => {
    const { bridge } = snipBridge([
      { ok: false, reason: "error", message: "No OCR language is installed" },
      { ok: false, reason: "error" },
      () => { throw new Error("Error invoking remote method"); },
      undefined,
    ]);
    await openChat(bridge);
    await snip();
    expect(screen.getByText("No OCR language is installed")).toBeInTheDocument();
    await snip();
    expect(screen.getByText(FAILED)).toBeInTheDocument();
    // a host that rejects, and one that answers nothing, are failures too, not crashes
    await snip();
    expect(screen.getByText(FAILED)).toBeInTheDocument();
    await snip();
    expect(screen.getByText(FAILED)).toBeInTheDocument();
    expect(screen.queryByText(CHIP)).toBeNull();
  });

  it("cancelled and busy are silent", async () => {
    const { bridge } = snipBridge([{ ok: false, reason: "cancelled" }, { ok: false, reason: "busy" }, { ok: false, reason: "unsupported" }]);
    await openChat(bridge);
    for (let i = 0; i < 3; i++) {
      const before = document.body.textContent;
      await snip();
      // nothing appears: no notice, no chip
      expect(document.body.textContent).toBe(before);
      expect(screen.queryByRole("alert")).toBeNull();
      expect(snipButton()).toBeEnabled();
    }
    expect(bridge.payloads("chat", "snip")).toHaveLength(3);
  });

  it("on a non-Windows platform the button is absent", async () => {
    const { bridge } = snipBridge([OK], { "app.getInfo": { version: "1.0.0", platform: "linux", sidecarUrl: "http://sidecar.test", surface: "chat" } });
    await openChat(bridge);
    // The chat is loaded (Attach is there), so the platform answer has landed.
    expect(screen.getByRole("button", { name: "Voice" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Snip a screen area" })).toBeNull();
  });

  it("no button when app info cannot be read", async () => {
    const { bridge } = snipBridge([OK], { "app.getInfo": () => { throw new Error("no info"); } });
    await openChat(bridge);
    expect(screen.queryByRole("button", { name: "Snip a screen area" })).toBeNull();
  });

  it("the button is disabled while a snip is running, so a second click does nothing", async () => {
    let release!: (r: SnipResult) => void;
    const pending = new Promise<SnipResult>((r) => { release = r; });
    const { bridge } = snipBridge([() => pending, { ok: false, reason: "cancelled" }]);
    await openChat(bridge);
    fireEvent.click(snipButton());
    await tick(10);
    expect(snipButton()).toBeDisabled();
    fireEvent.click(snipButton());
    await tick(10);
    expect(bridge.payloads("chat", "snip")).toHaveLength(1);
    release(OK);
    await tick(10);
    expect(screen.getByText(CHIP)).toBeInTheDocument();
    expect(snipButton()).toBeEnabled();
  });

  it("the button is enabled again after a snip that rejects", async () => {
    let fail!: (e: Error) => void;
    const pending = new Promise<SnipResult>((_, reject) => { fail = reject; });
    const { bridge } = snipBridge([() => pending]);
    await openChat(bridge);
    fireEvent.click(snipButton());
    await tick(10);
    expect(snipButton()).toBeDisabled();
    fail(new Error("boom"));
    await tick(10);
    expect(snipButton()).toBeEnabled();
    expect(screen.getByText(FAILED)).toBeInTheDocument();
  });

  it("snip then a typed question sends and the model's user turn carries the snip text before the question", async () => {
    const { bridge } = snipBridge([OK]);
    await openChat(bridge);
    await snip();
    fireEvent.change(textbox(), { target: { value: "what does this mean?" } });
    fireEvent.keyDown(textbox(), { key: "Enter" });
    await tick(20);
    expect(sidecar.chats).toHaveLength(1);
    // The screen text rides in front of the question in the user turn; the system text stays out of it.
    expect(sidecar.chats[0].system).not.toContain("Build failed");
    expect(sidecar.chats[0].messages).toEqual([{ role: "user", content: snipTurn(OK.ok ? OK.text : "", "what does this mean?") }]);
    expect(sidecar.chats[0].messages[0].content).toContain("Build failed: exit 1");
    // the snip stays for a follow-up
    expect(screen.getByText(CHIP)).toBeInTheDocument();
    expect(await screen.findByText("Hello there.")).toBeInTheDocument();
  });
});

// The radial ring's Screen item snips on the host side and opens the chat with the result in the first intent.
describe("ChatSurface snip from the ring (Intent.snip)", () => {
  const fromRing = (snip: SnipResult) => chatBridge({ answers: { "chat.takeIntent": { mode: "compact", snip } } });

  it("attaches a snip that arrives in the intent like the composer's own button, without asking the host again", async () => {
    const { bridge } = fromRing(OK);
    await openChat(bridge);
    expect(screen.getByText(CHIP)).toBeInTheDocument();
    expect(document.querySelector("img")).toHaveAttribute("src", THUMB);
    expect(document.activeElement).toBe(textbox());
    expect(bridge.payloads("chat", "snip")).toHaveLength(0);
  });

  it("the question the owner then types goes to the model with the snip text, as after a click on the button", async () => {
    const { bridge } = fromRing(OK);
    await openChat(bridge);
    fireEvent.change(textbox(), { target: { value: "what does this mean?" } });
    fireEvent.keyDown(textbox(), { key: "Enter" });
    await tick(20);
    expect(sidecar.chats).toHaveLength(1);
    expect(sidecar.chats[0].messages).toEqual([{ role: "user", content: snipTurn(OK.ok ? OK.text : "", "what does this mean?") }]);
  });

  it("no text in the snip opens the chat with the same notice and nothing attached", async () => {
    const { bridge } = fromRing({ ok: false, reason: "no-text" });
    await openChat(bridge);
    expect(screen.getByText(NO_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(CHIP)).toBeNull();
  });

  it("a failed snip shows the host's message, or the usual one without it", async () => {
    const first = fromRing({ ok: false, reason: "error", message: "No OCR language is installed" });
    const view = render(<ChatSurface bridge={first.bridge} />);
    await screen.findByRole("button", { name: "Attach a file" });
    await tick(10);
    expect(screen.getByText("No OCR language is installed")).toBeInTheDocument();
    view.unmount();
    const second = fromRing({ ok: false, reason: "error" });
    await openChat(second.bridge);
    expect(screen.getByText(FAILED)).toBeInTheDocument();
  });

  it("a cancelled or busy snip says nothing", async () => {
    const { bridge } = fromRing({ ok: false, reason: "cancelled" });
    await openChat(bridge);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText(CHIP)).toBeNull();
  });
});


describe("ChatSurface resumes the chat used a moment ago", () => {
  const SAVED = { text: "Build failed: exit 1", thumb: THUMB, image: { mediaType: "image/png", data: "BBBB", width: 120, height: 40 }, capturedAt: 1 };
  const earlier = [{ role: "user" as const, content: "what does this mean?", at: 1 }, { role: "assistant" as const, content: "The build failed at deploy.", at: 2 }];
  const conv = (d: { conversations: unknown[] }) => { d.conversations.push({ id: "c1", title: "Build", pinned: false, createdAt: 1, updatedAt: 1, messages: earlier }); };
  const used = (minutesAgo: number) => ({ id: "c1", at: Date.now() - minutesAgo * 60_000 });
  const resumed = (o: { at?: { id: string; at: number } | null; intent?: unknown } = {}) =>
    chatBridge({ init: conv, answers: { "chat.getActive": o.at === undefined ? used(5) : o.at, "chat.snipLoad": SAVED, "chat.takeIntent": o.intent ?? null } });

  it("a window opened soon after shows the thread and the snip chip again, and asks the host for that chat's snip", async () => {
    const { bridge } = resumed();
    await openChat(bridge);
    expect(await screen.findByText("The build failed at deploy.")).toBeInTheDocument();
    expect(screen.getByText(CHIP)).toBeInTheDocument();
    expect(bridge.payloads("chat", "snipLoad")).toEqual([{ id: "c1" }]);
  });

  it("the question asked next carries the restored snip text, and nothing but the thread before it", async () => {
    const { bridge } = resumed();
    await openChat(bridge);
    await screen.findByText("The build failed at deploy.");
    fireEvent.change(textbox(), { target: { value: "and how do I fix it?" } });
    fireEvent.keyDown(textbox(), { key: "Enter" });
    await tick(20);
    expect(sidecar.chats).toHaveLength(1);
    expect(sidecar.chats[0].messages.at(-1)!.content).toBe(snipTurn(SAVED.text, "and how do I fix it?"));
    expect(sidecar.chats[0].messages[0]).toEqual({ role: "user", content: "what does this mean?" });
  });

  it("a window opened after the half hour, or after New chat, or with nothing used, starts empty", async () => {
    for (const at of [used(31), null]) {
      const { bridge } = resumed({ at });
      const view = render(<ChatSurface bridge={bridge} />);
      await screen.findByRole("button", { name: "Attach a file" });
      await tick(10);
      expect(screen.queryByText("The build failed at deploy.")).toBeNull();
      expect(screen.queryByText(CHIP)).toBeNull();
      expect(bridge.payloads("chat", "snipLoad")).toEqual([]);
      view.unmount();
    }
  });

  it("a question or a document asked from outside starts a chat of its own", async () => {
    const { bridge } = resumed({ intent: { mode: "compact", ask: "what time is it?" } });
    await openChat(bridge);
    await tick(20);
    expect(screen.queryByText("The build failed at deploy.")).toBeNull();
    expect(screen.queryByText(CHIP)).toBeNull();
    expect(bridge.payloads("chat", "snipLoad")).toEqual([]);
    expect(sidecar.chats).toHaveLength(1);
    expect(sidecar.chats[0].messages).toEqual([{ role: "user", content: "what time is it?" }]);
  });

  it("a snip from the ring lands in the resumed chat, in place of the one it had", async () => {
    const fresh: SnipResult = { ok: true, text: "Disk full on drive C", thumb: "data:image/png;base64,CCCC", image: { mediaType: "image/png", data: "DDDD", width: 10, height: 10 } };
    const { bridge } = resumed({ intent: { mode: "compact", snip: fresh } });
    await openChat(bridge);
    expect(await screen.findByText("The build failed at deploy.")).toBeInTheDocument();
    expect(document.querySelector("img")).toHaveAttribute("src", "data:image/png;base64,CCCC");
    fireEvent.change(textbox(), { target: { value: "what now?" } });
    fireEvent.keyDown(textbox(), { key: "Enter" });
    await tick(20);
    expect(sidecar.chats[0].messages.at(-1)!.content).toBe(snipTurn("Disk full on drive C", "what now?"));
  });

  it("a snip pushed while the last chat is still being fetched lands in that chat, after it comes back", async () => {
    let release!: () => void;
    const slow = new Promise((r) => { release = () => r(used(5)); });
    const { bridge } = chatBridge({ init: conv, answers: { "chat.getActive": () => slow, "chat.snipLoad": SAVED } });
    render(<ChatSurface bridge={bridge} />);
    await screen.findByRole("button", { name: "Attach a file" });
    await tick(10);
    const fresh: SnipResult = { ok: true, text: "Disk full on drive C", thumb: "data:image/png;base64,CCCC", image: { mediaType: "image/png", data: "DDDD", width: 10, height: 10 } };
    bridge.emit("chat", "intent", { mode: "compact", snip: fresh });
    await tick(10);
    expect(screen.queryByText(CHIP)).toBeNull();
    release();
    expect(await screen.findByText("The build failed at deploy.")).toBeInTheDocument();
    await tick(10);
    expect(document.querySelector("img")).toHaveAttribute("src", "data:image/png;base64,CCCC");
  });

  it("a host with no resume support just opens an empty chat", async () => {
    const { bridge } = chatBridge({ init: conv });
    await openChat(bridge);
    expect(screen.queryByText("The build failed at deploy.")).toBeNull();
    expect(textbox()).toBeEnabled();
  });
});
