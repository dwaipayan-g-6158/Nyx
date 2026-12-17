import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createBridge } from "@/lib/bridge";
import CallSurface from "./index";
import offer from "../../../tools/fixtures/call-offer.json";
import recording from "../../../tools/fixtures/call-recording.json";

function bridgeWith(answers: Record<string, unknown>) {
  const invoke = vi.fn(async (domain: string, method: string) => answers[domain + "." + method]);
  const raw = { surface: "call", invoke, on: () => () => {} };
  return { bridge: createBridge(raw), invoke };
}

describe("CallSurface", () => {
  it("never touches media on mount, even in the recording state", async () => {
    const getDisplayMedia = vi.fn();
    vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getDisplayMedia, getUserMedia: getDisplayMedia } });
    const { bridge } = bridgeWith(recording);
    render(<CallSurface bridge={bridge} />);
    expect(await screen.findByText("12:34")).toBeTruthy();
    expect(getDisplayMedia).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("opened with no call, offers to take notes on request", async () => {
    const idle = { ...offer["brief.callState"], phase: "idle", app: null };
    const { bridge, invoke } = bridgeWith({ "brief.callState": idle, "brief.offer": { ...idle, phase: "offer", app: "manual" } });
    render(<CallSurface bridge={bridge} />);
    await userEvent.click(await screen.findByRole("button", { name: "Take notes now" }));
    expect(invoke).toHaveBeenCalledWith("brief", "offer", undefined);
    expect(await screen.findByText("Manual recording")).toBeTruthy();
  });

  it("sends the click to brief.begin and shows the host's refusal", async () => {
    const { bridge, invoke } = bridgeWith({ ...offer, "brief.begin": { ok: false, error: "Recording starts only from a click on Start." } });
    render(<CallSurface bridge={bridge} />);
    await userEvent.click(await screen.findByRole("button", { name: /start recording/i }));
    expect(invoke).toHaveBeenCalledWith("brief", "begin", { type: "click", isTrusted: false, mode: "local-only" });
    expect((await screen.findByRole("alert")).textContent).toMatch(/click on Start/);
  });
});
