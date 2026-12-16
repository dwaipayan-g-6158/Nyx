import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { NyxBridge } from "@/lib/bridge";
import Hello from "./Hello";

function makeBridge(getInfo: () => Promise<unknown>, closeSurface = vi.fn().mockResolvedValue(undefined)) {
  const bridge = { app: { getInfo: vi.fn(getInfo), closeSurface } } as unknown as NyxBridge;
  return { bridge, closeSurface };
}

describe("Hello", () => {
  it("shows the version and closes the surface from the Close button", async () => {
    const { bridge, closeSurface } = makeBridge(async () => ({
      version: "0.19.2",
      platform: "win32",
      sidecarUrl: "http://127.0.0.1:18765",
      surface: "hello",
    }));
    render(<Hello bridge={bridge} />);
    expect(await screen.findByText("Nyx 0.19.2")).toBeInTheDocument();
    expect(screen.getByText(/win32/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(closeSurface).toHaveBeenCalledTimes(1);
  });

  it("shows the error instead of a blank card when getInfo rejects", async () => {
    const { bridge } = makeBridge(async () => {
      throw new Error("sender not allowed");
    });
    render(<Hello bridge={bridge} />);
    expect(await screen.findByText(/sender not allowed/)).toBeInTheDocument();
  });
});
