// The spec's streaming check: a long streamed reply must not commit the message list more often
// than the screen can show it (once per animation frame).
import { fireEvent, render, screen } from "@testing-library/react";
import { useLayoutEffect, type ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ChatSurface from "./ChatSurface";
import { chatBridge, fakeSidecar, tick } from "./test-helpers";

// Counts the commits that bring the list new messages (other renders of the window are not the stream's).
const counter = vi.hoisted(() => ({ commits: 0, last: null as unknown }));
vi.mock("./MessageList", async (importOriginal) => {
  const real = await importOriginal<typeof import("./MessageList")>();
  function MessageList(p: ComponentProps<typeof real.MessageList>) {
    useLayoutEffect(() => {
      if (p.messages === counter.last) return;
      counter.last = p.messages;
      counter.commits++;
    });
    return <real.MessageList {...p} />;
  }
  return { MessageList };
});

let sidecar: ReturnType<typeof fakeSidecar>;
const actEnv = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };

beforeEach(() => {
  localStorage.clear();
  sidecar = fakeSidecar();
  sidecar.manual();
  vi.stubGlobal("fetch", sidecar.fetch);
});
afterEach(() => {
  actEnv.IS_REACT_ACT_ENVIRONMENT = true;
  vi.unstubAllGlobals();
});

describe("streaming", () => {
  it("a 300-delta reply commits the message list at most once per animation frame", async () => {
    const { bridge } = chatBridge();
    render(<ChatSurface bridge={bridge} />);
    await tick(20);
    const box = screen.getByRole("textbox", { name: "Ask Nyx" });
    fireEvent.change(box, { target: { value: "tell me a long story" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await tick(20);
    expect(sidecar.streams).toHaveLength(1);

    // React's real scheduling from here on: inside act() it would batch every update by itself.
    actEnv.IS_REACT_ACT_ENVIRONMENT = false;
    let frames = 0;
    let counting = true;
    const count = () => { if (!counting) return; frames++; requestAnimationFrame(count); };
    requestAnimationFrame(count);
    const before = counter.commits;
    for (let i = 0; i < 300; i++) sidecar.streams[0].push("w" + i + " ");
    const log = () => document.querySelector('[role="log"]')?.textContent ?? "";
    for (let waited = 0; !log().includes("w299") && waited < 3000; waited += 5) await new Promise((r) => setTimeout(r, 5));
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    counting = false;
    const commits = counter.commits - before;
    sidecar.streams[0].end();
    await new Promise((r) => setTimeout(r, 50));
    actEnv.IS_REACT_ACT_ENVIRONMENT = true;
    await tick(10);

    console.info(`message list commits for 300 deltas: ${commits} in ${frames} frames`);
    expect(screen.getByRole("log").textContent).toContain("w299");
    expect(frames).toBeGreaterThan(0);
    expect(commits).toBeLessThanOrEqual(frames);
  });
});
