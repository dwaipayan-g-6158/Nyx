import { act, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEngineApi, type ApplyResult, type EngineStatus, type ProfileInfo } from "@/lib/bridge/engine";
import { fakeBridge } from "@/lib/fake-bridge";
import "@/lib/test-dom";
import Settings from "../Settings";
import { SECTIONS } from "../sections";
import { EnginePopover } from "./EnginePopover";
import { useEngineStatus } from "./useEngineStatus";

const READY: EngineStatus = { state: "ready", device: "cpu", rssMb: 1047, tokensPerSec: null, modelName: "MiniCPM5-1B" };
const OFFLINE: EngineStatus = { state: "offline", device: null, rssMb: null, tokensPerSec: null, modelName: null };
const PROFILE: ProfileInfo = {
  profile: "balanced",
  runtime: { threads: 0, ctx: 4096, device: "cpu", animationFps: 30, neuralVoice: true },
  hardware: { ramGb: 16, cores: 8, hasVulkan: true },
  recommended: "balanced",
};

afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

describe("useEngineStatus", () => {
  beforeEach(() => vi.useFakeTimers());

  it("makes no request and starts no timer while closed", async () => {
    const bridge = fakeBridge({ "engine.status": READY });
    const api = createEngineApi(bridge);
    renderHook(() => useEngineStatus(api, false));
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(bridge.payloads("engine", "status")).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("fetches at once when opened, then every poll interval, and stops when closed", async () => {
    const bridge = fakeBridge({ "engine.status": READY });
    const api = createEngineApi(bridge);
    const { result, rerender } = renderHook(({ open }) => useEngineStatus(api, open, 5000), { initialProps: { open: true } });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(result.current.status).toEqual(READY);
    expect(bridge.payloads("engine", "status")).toHaveLength(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(bridge.payloads("engine", "status")).toHaveLength(3);
    rerender({ open: false });
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(bridge.payloads("engine", "status")).toHaveLength(3);
  });

  it("never starts a second status call while one is still running", async () => {
    let release: (s: EngineStatus) => void = () => {};
    const bridge = fakeBridge({ "engine.status": () => new Promise<EngineStatus>((resolve) => { release = resolve; }) });
    const api = createEngineApi(bridge);
    const { result } = renderHook(() => useEngineStatus(api, true, 1000));
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
    expect(bridge.payloads("engine", "status")).toHaveLength(1);
    await act(async () => { release(READY); await vi.advanceTimersByTimeAsync(0); });
    expect(result.current.status).toEqual(READY);
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(bridge.payloads("engine", "status")).toHaveLength(2);
  });

  it("reads a failing status call as an offline engine", async () => {
    const bridge = fakeBridge({ "engine.status": () => { throw new Error("no such domain"); } });
    const api = createEngineApi(bridge);
    const { result } = renderHook(() => useEngineStatus(api, true));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(result.current.status?.state).toBe("offline");
  });
});

describe("EnginePopover", () => {
  it("makes no status call until it is opened", async () => {
    vi.useFakeTimers();
    const bridge = fakeBridge({ "engine.status": READY });
    render(<EnginePopover bridge={bridge} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(bridge.payloads("engine", "status")).toHaveLength(0);
  });

  it("shows status, processing, acceleration and memory, and offers to measure", async () => {
    const user = userEvent.setup();
    const bridge = fakeBridge({ "engine.status": READY });
    render(<EnginePopover bridge={bridge} />);
    await user.click(screen.getByRole("button", { name: /local engine/i }));
    const panel = await screen.findByRole("dialog");
    expect(await within(panel).findByText("Ready")).toBeInTheDocument();
    const value = (label: string) => within(panel).getByText(label).nextElementSibling;
    expect(value("Status")).toHaveTextContent("Ready");
    expect(value("Processing")).toHaveTextContent("Local");
    expect(value("Acceleration")).toHaveTextContent("CPU");
    expect(value("Memory")).toHaveTextContent("1.0 GB");
    expect(value("Speed")).toHaveTextContent("Not measured yet");
    expect(within(panel).getByRole("button", { name: "Measure" })).toBeEnabled();
  });

  it("Measure makes one benchmark call, disables meanwhile and shows the rate", async () => {
    const user = userEvent.setup();
    let finish: (v: unknown) => void = () => {};
    const bridge = fakeBridge({
      "engine.status": READY,
      "engine.benchmark": () => new Promise((resolve) => { finish = resolve; }),
    });
    render(<EnginePopover bridge={bridge} />);
    await user.click(screen.getByRole("button", { name: /local engine/i }));
    const measure = await screen.findByRole("button", { name: "Measure" });
    await user.click(measure);
    expect(screen.getByRole("button", { name: /measuring/i })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /measuring/i }));
    await act(async () => { finish({ rate: 24.5, tokens: 64, ms: 2612, model: "MiniCPM5-1B", device: "cpu" }); });
    expect(await screen.findByText("24.5 tokens/sec (includes prompt processing)")).toBeInTheDocument();
    expect(bridge.payloads("engine", "benchmark")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Measure" })).toBeEnabled();
  });

  it("shows a failed measurement instead of a number", async () => {
    const user = userEvent.setup();
    const bridge = fakeBridge({ "engine.status": READY, "engine.benchmark": () => { throw new Error("The engine is not ready (starting)."); } });
    render(<EnginePopover bridge={bridge} />);
    await user.click(screen.getByRole("button", { name: /local engine/i }));
    await user.click(await screen.findByRole("button", { name: "Measure" }));
    expect(await screen.findByText(/not ready \(starting\)/)).toBeInTheDocument();
    expect(screen.queryByText(/tokens\/sec/)).toBeNull();
  });

  it("shows the measured rate the host already holds", async () => {
    const user = userEvent.setup();
    const bridge = fakeBridge({ "engine.status": { ...READY, tokensPerSec: 31.2 } });
    render(<EnginePopover bridge={bridge} />);
    await user.click(screen.getByRole("button", { name: /local engine/i }));
    expect(await screen.findByText("31.2 tokens/sec (includes prompt processing)")).toBeInTheDocument();
  });

  it("shows Engine offline and dashes when the engine is not running", async () => {
    const user = userEvent.setup();
    const bridge = fakeBridge({ "engine.status": OFFLINE });
    render(<EnginePopover bridge={bridge} />);
    await user.click(screen.getByRole("button", { name: /local engine/i }));
    const panel = await screen.findByRole("dialog");
    expect(await within(panel).findByText("Engine offline")).toBeInTheDocument();
    for (const label of ["Acceleration", "Memory", "Speed"]) expect(within(panel).getByText(label).nextElementSibling).toHaveTextContent("\u2014");
    expect(within(panel).queryByRole("button", { name: "Measure" })).toBeNull();
  });

  it("Engine settings calls onAdvanced", async () => {
    const user = userEvent.setup();
    const onAdvanced = vi.fn();
    render(<EnginePopover bridge={fakeBridge({ "engine.status": READY })} onAdvanced={onAdvanced} />);
    await user.click(screen.getByRole("button", { name: /local engine/i }));
    await user.click(await screen.findByRole("button", { name: /engine settings/i }));
    expect(onAdvanced).toHaveBeenCalledTimes(1);
  });

  it("Engine settings opens Settings at the AI Engine section by default", async () => {
    const user = userEvent.setup();
    const bridge = fakeBridge({ "engine.status": READY });
    render(<EnginePopover bridge={bridge} />);
    await user.click(screen.getByRole("button", { name: /local engine/i }));
    await user.click(await screen.findByRole("button", { name: /engine settings/i }));
    expect(bridge.payloads("app", "openSurface")).toEqual([{ id: "settings", section: "ai-engine" }]);
  });
});

function open(search = "") {
  window.history.replaceState(null, "", "/host.html?surface=settings&section=ai-engine" + search);
}

describe("AI Engine section", () => {
  it("is registered and opens from ?section=ai-engine", async () => {
    expect(SECTIONS.map((s) => s.id)).toContain("ai-engine");
    open();
    render(<Settings bridge={fakeBridge({ "engine.getProfile": PROFILE })} />);
    expect(await screen.findByRole("heading", { level: 1, name: "AI Engine" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "AI Engine" })).toHaveAttribute("aria-selected", "true");
  });

  it("shows three profiles, the hardware line and the recommendation", async () => {
    open();
    render(<Settings bridge={fakeBridge({ "engine.getProfile": { ...PROFILE, recommended: "lightweight" } })} />);
    const radios = await screen.findAllByRole("radio");
    expect(radios.map((r) => r.getAttribute("aria-labelledby") && document.getElementById(r.getAttribute("aria-labelledby")!)?.textContent)).toEqual([
      "Lightweight", "Balanced", "Performance",
    ]);
    expect(screen.getByRole("radio", { name: "Balanced" })).toBeChecked();
    expect(screen.getByText(/16 GB memory/)).toHaveTextContent("8 CPU cores");
    expect(screen.getAllByText("Recommended for this PC")).toHaveLength(1);
    const recommendedCard = screen.getByRole("radio", { name: "Lightweight" }).closest("label")!;
    expect(within(recommendedCard).getByText("Recommended for this PC")).toBeInTheDocument();
  });

  it("describes what is running now with measured values only", async () => {
    open();
    render(<Settings bridge={fakeBridge({ "engine.getProfile": PROFILE })} />);
    expect(await screen.findByText(/4,096/)).toBeInTheDocument();
  });

  it("Apply is disabled until another profile is chosen, then applies once and shows the progress", async () => {
    open();
    const user = userEvent.setup();
    let finish: (v: ApplyResult) => void = () => {};
    const bridge = fakeBridge({
      "engine.getProfile": PROFILE,
      "engine.applyProfile": () => new Promise<ApplyResult>((resolve) => { finish = resolve; }),
    });
    render(<Settings bridge={bridge} />);
    const apply = await screen.findByRole("button", { name: "Apply" });
    expect(apply).toBeDisabled();
    await user.click(screen.getByRole("radio", { name: "Lightweight" }));
    expect(apply).toBeEnabled();
    await user.click(apply);
    await user.click(apply);
    expect(await screen.findByText("Restarting the local engine\u2026")).toBeInTheDocument();
    expect(apply).toBeDisabled();
    await act(async () => {
      finish({ profile: "lightweight", runtime: { ...PROFILE.runtime, threads: 2 }, restarted: true, fellBackToCpu: false });
    });
    expect(await screen.findByText("Profile applied.")).toBeInTheDocument();
    expect(bridge.payloads("engine", "applyProfile")).toEqual([{ profile: "lightweight", restart: undefined }]);
    expect(screen.getByRole("radio", { name: "Lightweight" })).toBeChecked();
  });

  it("says so when the Vulkan backend would not start and the CPU was used", async () => {
    open();
    const user = userEvent.setup();
    const bridge = fakeBridge({
      "engine.getProfile": PROFILE,
      "engine.applyProfile": { profile: "performance", runtime: { ...PROFILE.runtime, device: "cpu" }, restarted: true, fellBackToCpu: true },
    });
    render(<Settings bridge={bridge} />);
    await user.click(await screen.findByRole("radio", { name: "Performance" }));
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByText(/Fell back to CPU/)).toBeInTheDocument();
  });

  it("a rejection shows its message and keeps the old card selected", async () => {
    open();
    const user = userEvent.setup();
    const bridge = fakeBridge({
      "engine.getProfile": PROFILE,
      "engine.applyProfile": () => { throw new Error("The local engine did not restart"); },
    });
    render(<Settings bridge={bridge} />);
    await user.click(await screen.findByRole("radio", { name: "Performance" }));
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByText("The local engine did not restart")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("radio", { name: "Balanced" })).toBeChecked());
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
  });

  it("explains when the engine details cannot be read", async () => {
    open();
    render(<Settings bridge={fakeBridge({ "engine.getProfile": () => { throw new Error("no such domain"); } })} />);
    expect(await screen.findByText("no such domain")).toBeInTheDocument();
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
  });

  it("is keyboard operable: arrows move the choice", async () => {
    open();
    const user = userEvent.setup();
    render(<Settings bridge={fakeBridge({ "engine.getProfile": PROFILE })} />);
    const balanced = await screen.findByRole("radio", { name: "Balanced" });
    balanced.focus();
    // Radix checks the radio the arrow key focuses, on a later tick: hold the key until it has.
    await user.keyboard("{ArrowDown>}");
    await waitFor(() => expect(screen.getByRole("radio", { name: "Performance" })).toBeChecked());
    await user.keyboard("{/ArrowDown}");
  });
});
