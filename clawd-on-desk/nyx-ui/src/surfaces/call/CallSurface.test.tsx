import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createBridge } from "@/lib/bridge";
import CallSurface, { PILL_SIZE } from "./index";
import offer from "../../../tools/fixtures/call-offer.json";
import recording from "../../../tools/fixtures/call-recording.json";

function bridgeWith(answers: Record<string, unknown>) {
  const invoke = vi.fn(async (domain: string, method: string) => answers[domain + "." + method]);
  const raw = { surface: "call", invoke, on: () => () => {} };
  return { bridge: createBridge(raw), invoke };
}

describe("CallSurface", () => {
  it("shrinks the window to the pill while recording and leaves the offer card at its opening size", async () => {
    const rec = bridgeWith(recording);
    render(<CallSurface bridge={rec.bridge} />);
    expect(await screen.findByText("12:34")).toBeTruthy();
    // The resize is an effect of the render that shows the timer: it can land a moment after the text does.
    await waitFor(() => expect(rec.invoke).toHaveBeenCalledWith("app", "setSize", { width: PILL_SIZE.width, height: PILL_SIZE.height }));
    const off = bridgeWith(offer);
    render(<CallSurface bridge={off.bridge} />);
    await screen.findAllByRole("button", { name: /start recording/i });
    expect(off.invoke.mock.calls.filter(([d, m]) => d === "app" && m === "setSize")).toEqual([]);
  });

  it("hides the recording pill to the tray from its Hide button, without stopping the call", async () => {
    const { bridge, invoke } = bridgeWith(recording);
    render(<CallSurface bridge={bridge} />);
    expect(await screen.findByText("12:34")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Hide to tray" }));
    expect(invoke).toHaveBeenCalledWith("app", "hide", undefined);
    expect(invoke.mock.calls.filter(([d, m]) => d === "brief" && m === "stop")).toEqual([]);
  });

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
