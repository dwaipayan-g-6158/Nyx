import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "@/App";
import type { OnboardingState } from "@/lib/bridge/onboarding";
import { fakeBridge, type FakeBridge } from "@/lib/fake-bridge";
import "@/lib/test-dom";
import Onboarding from "./Onboarding";
import { Tutorial } from "./Tutorial";

const STATE: OnboardingState = {
  sidecarUrl: "http://127.0.0.1:18765",
  sidecarReachable: false,
  modelDir: null,
  defaultModelDir: "C:\\Users\\me\\AppData\\Roaming\\nyx\\models",
  modelPresent: false,
  device: null,
  platform: "win32",
  appVersion: "0.19.2",
  hardware: { ramGb: 16, cores: 8, hasVulkan: true },
  recommended: "balanced",
  profile: "balanced",
  personality: "companion",
  name: "",
  diskOk: true,
  chip: "Intel(R) Core(TM) i7",
};

const PERSONALITIES = [
  { id: "companion", label: "Companion", summary: "Warm, playful and encouraging." },
  { id: "professional", label: "Professional", summary: "Concise and neutral." },
  { id: "architect", label: "Architect", summary: "Structured answers with fixed headings." },
  { id: "creative", label: "Creative", summary: "Imaginative ideas." },
  { id: "minimalist", label: "Minimalist", summary: "As few words as possible." },
  { id: "custom", label: "Custom", summary: "Your own description." },
];

function fakeMic() {
  let level: (n: number) => void = () => {};
  return {
    start: vi.fn(async () => {}),
    stop: vi.fn(),
    onLevel: vi.fn((cb: (n: number) => void) => { level = cb; return () => {}; }),
    emit: (n: number) => level(n),
  };
}

type Setup = { answers?: Record<string, unknown>; state?: Partial<OnboardingState>; playAudio?: (b64: string) => Promise<void>; mic?: ReturnType<typeof fakeMic> };

function setup({ answers = {}, state = {}, playAudio = vi.fn(async () => {}), mic = fakeMic() }: Setup = {}) {
  const bridge = fakeBridge({
    "onboarding.getState": { ...STATE, ...state },
    "personality.list": PERSONALITIES,
    ...answers,
  });
  const user = userEvent.setup();
  render(<Onboarding bridge={bridge} mic={mic} playAudio={playAudio} />);
  return { bridge, user, mic, playAudio };
}

async function next(user: ReturnType<typeof userEvent.setup>, name = "Next") {
  await user.click(await screen.findByRole("button", { name }));
}
const heading = (name: string | RegExp) => screen.findByRole("heading", { level: 1, name });

afterEach(() => {
  for (const name of ["data-theme", "data-contrast", "data-motion"]) document.documentElement.removeAttribute(name);
});

describe("welcome and you", () => {
  it("starts on the welcome step with no Back button", async () => {
    setup();
    expect(await heading(/small companion/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    expect(screen.getByRole("list", { name: "Setup steps" })).toBeInTheDocument();
  });

  it("explains itself when the setup state cannot be read, and retries", async () => {
    let fail = true;
    const user = userEvent.setup();
    const bridge = fakeBridge({ "onboarding.getState": () => { if (fail) throw new Error("not ready"); return STATE; } });
    render(<Onboarding bridge={bridge} mic={fakeMic()} playAudio={async () => {}} />);
    expect(await screen.findByText("not ready")).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await heading(/small companion/i)).toBeInTheDocument();
  });

  it("the you step accepts an empty name and offers five presets, not Custom", async () => {
    const { user } = setup();
    await next(user, "Get started");
    await heading("About you");
    const group = screen.getByRole("radiogroup", { name: /how should nyx sound/i });
    const labels = within(group).getAllByRole("radio").map((r) => r.getAttribute("aria-labelledby") && document.getElementById(r.getAttribute("aria-labelledby")!)!.textContent);
    expect(labels).toEqual(["Companion", "Professional", "Architect", "Creative", "Minimalist"]);
    expect(screen.getByRole("textbox", { name: /what should nyx call you/i })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: /what should nyx call you/i })).toHaveAttribute("maxlength", "40");
    await next(user);
    expect(await heading("Choose how Nyx runs")).toBeInTheDocument();
  });

  it("starts from the name and personality already stored", async () => {
    const { user } = setup({ state: { name: "Mira", personality: "architect" } });
    await next(user, "Get started");
    expect(await screen.findByRole("textbox", { name: /what should nyx call you/i })).toHaveValue("Mira");
    expect(screen.getByRole("radio", { name: "Architect" })).toBeChecked();
  });
});

describe("engine step", () => {
  async function toEngine(user: ReturnType<typeof userEvent.setup>) {
    await next(user, "Get started");
    await next(user);
    await heading("Choose how Nyx runs");
  }

  it("preselects the recommendation", async () => {
    const { user } = setup({ state: { recommended: "lightweight", profile: "balanced" } });
    await toEngine(user);
    expect(screen.getByRole("radio", { name: "Lightweight" })).toBeChecked();
    expect(screen.getByText("Recommended for this PC")).toBeInTheDocument();
  });

  it("Next applies a chosen profile once", async () => {
    const { user, bridge } = setup({ answers: { "engine.applyProfile": { profile: "lightweight", runtime: {}, restarted: false, fellBackToCpu: false } } });
    await toEngine(user);
    await user.click(screen.getByRole("radio", { name: "Lightweight" }));
    await next(user);
    expect(await heading("Get the language model")).toBeInTheDocument();
    // No model yet, so nothing to restart: the warm-up starts the engine with the new profile.
    expect(bridge.payloads("engine", "applyProfile")).toEqual([{ profile: "lightweight", restart: false }]);
    await user.click(screen.getByRole("button", { name: "Back" }));
    await next(user);
    expect(bridge.payloads("engine", "applyProfile")).toHaveLength(1);
  });

  it("lets the host decide about a restart when the model is already on this PC", async () => {
    const { user, bridge } = setup({ state: { modelPresent: true, recommended: "performance" }, answers: { "engine.applyProfile": { profile: "performance", runtime: {}, restarted: true, fellBackToCpu: false } } });
    await toEngine(user);
    await next(user);
    await heading("Get the language model");
    expect(bridge.payloads("engine", "applyProfile")).toEqual([{ profile: "performance", restart: undefined }]);
  });

  it("does not call the engine when the recommendation is already the stored profile", async () => {
    const { user, bridge } = setup();
    await toEngine(user);
    await next(user);
    await heading("Get the language model");
    expect(bridge.payloads("engine", "applyProfile")).toHaveLength(0);
  });

  it("a failure keeps the step and shows the message", async () => {
    const { user } = setup({ answers: { "engine.applyProfile": () => { throw new Error("The local engine did not restart"); } } });
    await toEngine(user);
    await user.click(screen.getByRole("radio", { name: "Performance" }));
    await next(user);
    expect(await screen.findByText("The local engine did not restart")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Choose how Nyx runs" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
  });
});

describe("model step", () => {
  async function toModel(user: ReturnType<typeof userEvent.setup>) {
    await next(user, "Get started");
    await next(user);
    await next(user);
    await heading("Get the language model");
  }

  it("skips the download when the model is present and warms the engine up", async () => {
    const { user, bridge } = setup({ state: { modelPresent: true }, answers: { "onboarding.warmup": { ok: true } } });
    await toModel(user);
    expect(await screen.findByText("The engine is ready.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Download model" })).toBeNull();
    expect(bridge.payloads("onboarding", "startModelDownload")).toHaveLength(0);
    expect(bridge.payloads("onboarding", "warmup")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
  });

  it("downloads, follows the progress, then warms up", async () => {
    let finish: (v: unknown) => void = () => {};
    const { user, bridge } = setup({
      answers: {
        "onboarding.startModelDownload": () => new Promise((resolve) => { finish = resolve; }),
        "onboarding.warmup": { ok: true },
      },
    });
    await toModel(user);
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Download model" }));
    expect(bridge.payloads("onboarding", "startModelDownload")).toHaveLength(1);
    act(() => bridge.emit("onboarding", "progress", { event: "download", phase: "transfer", bytes_done: 500, bytes_total: 1000 }));
    expect(await screen.findByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
    act(() => bridge.emit("onboarding", "progress", { event: "download", phase: "transfer", bytes_done: 750, bytes_total: 1000 }));
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "75");
    await act(async () => { finish({ ok: true, path: "C:\\m.gguf" }); });
    expect(await screen.findByText("The engine is ready.")).toBeInTheDocument();
    expect(bridge.payloads("onboarding", "warmup")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
  });

  it("offers Retry after a failed download", async () => {
    let attempts = 0;
    const { user, bridge } = setup({
      answers: {
        "onboarding.startModelDownload": () => (++attempts === 1 ? { ok: false, error: "download failed with HTTP 503" } : { ok: true }),
        "onboarding.warmup": { ok: true },
      },
    });
    await toModel(user);
    await user.click(screen.getByRole("button", { name: "Download model" }));
    expect(await screen.findByText(/HTTP 503/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("The engine is ready.")).toBeInTheDocument();
    expect(bridge.payloads("onboarding", "startModelDownload")).toHaveLength(2);
  });

  it("a failed warm-up offers Retry and still lets you continue", async () => {
    let attempts = 0;
    const { user, bridge } = setup({
      state: { modelPresent: true },
      answers: { "onboarding.warmup": () => (++attempts === 1 ? { ok: false, error: "llama-server exited" } : { ok: true }) },
    });
    await toModel(user);
    expect(await screen.findByText(/llama-server exited/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("The engine is ready.")).toBeInTheDocument();
    expect(bridge.payloads("onboarding", "warmup")).toHaveLength(2);
  });

  it("uses a model file the owner picked", async () => {
    const { user, bridge } = setup({ answers: { "onboarding.pickLocalModel": { ok: true, modelDir: "D:\\m.gguf" }, "onboarding.warmup": { ok: true } } });
    await toModel(user);
    await user.click(screen.getByRole("button", { name: /model file i already have/i }));
    expect(await screen.findByText("The engine is ready.")).toBeInTheDocument();
    expect(bridge.payloads("onboarding", "startModelDownload")).toHaveLength(0);
  });

  it("stays put when the file picker is cancelled", async () => {
    const { user, bridge } = setup({ answers: { "onboarding.pickLocalModel": { ok: false, canceled: true } } });
    await toModel(user);
    await user.click(screen.getByRole("button", { name: /model file i already have/i }));
    await waitFor(() => expect(bridge.payloads("onboarding", "pickLocalModel")).toHaveLength(1));
    expect(screen.getByRole("button", { name: "Download model" })).toBeEnabled();
    expect(bridge.payloads("onboarding", "warmup")).toHaveLength(0);
  });

  it("warns when there may not be enough disk space", async () => {
    const { user } = setup({ state: { diskOk: false } });
    await toModel(user);
    expect(screen.getByText(/enough free disk space/i)).toBeInTheDocument();
  });
});

describe("voice step", () => {
  async function toVoice(user: ReturnType<typeof userEvent.setup>) {
    await next(user, "Get started");
    await next(user);
    await next(user);
    await next(user);
    await heading("Voice");
  }
  const modelPresent = { state: { modelPresent: true }, answers: { "onboarding.warmup": { ok: true } } };

  it("plays a sample through Windows speech", async () => {
    const { user, bridge } = setup({ ...modelPresent, answers: { ...modelPresent.answers, "voiceSetup.sample": { kind: "played" } } });
    await next(user, "Get started");
    await next(user);
    await next(user);
    await screen.findByText("The engine is ready.");
    await next(user);
    await heading("Voice");
    await user.click(screen.getByRole("button", { name: "Play sample" }));
    expect(bridge.payloads("voiceSetup", "sample")).toEqual([{ engine: "windows", voice: "", rate: 0 }]);
    await waitFor(() => expect(screen.getByRole("button", { name: "Play sample" })).toBeEnabled());
  });

  it("plays audio the host sends back, in the page", async () => {
    const playAudio = vi.fn(async () => {});
    const { user } = setup({ ...modelPresent, playAudio, answers: { ...modelPresent.answers, "voiceSetup.sample": { kind: "audio", base64: "UklGRg==" } } });
    await next(user, "Get started");
    await next(user);
    await next(user);
    await screen.findByText("The engine is ready.");
    await next(user);
    await user.click(await screen.findByRole("button", { name: "Play sample" }));
    await waitFor(() => expect(playAudio).toHaveBeenCalledWith("UklGRg=="));
  });

  it("says calmly when the voice is not ready", async () => {
    const { user } = setup({ ...modelPresent, answers: { ...modelPresent.answers, "voiceSetup.sample": { kind: "error", code: "unavailable" } } });
    await next(user, "Get started");
    await next(user);
    await next(user);
    await screen.findByText("The engine is ready.");
    await next(user);
    await user.click(await screen.findByRole("button", { name: "Play sample" }));
    expect(await screen.findByText(/voice is not ready yet/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
  });

  async function toVoiceWithMic(mic = fakeMic()) {
    const ctx = setup({ ...modelPresent, mic });
    await next(ctx.user, "Get started");
    await next(ctx.user);
    await next(ctx.user);
    await screen.findByText("The engine is ready.");
    await next(ctx.user);
    await heading("Voice");
    return { ...ctx, mic };
  }

  it("runs the microphone test with a level meter and a visible indicator, and stops it", async () => {
    const { user, mic } = await toVoiceWithMic();
    expect(screen.queryByText("Microphone on")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Test microphone" }));
    expect(await screen.findByText("Microphone on")).toBeInTheDocument();
    expect(mic.start).toHaveBeenCalledTimes(1);
    act(() => mic.emit(0.25));
    expect(screen.getByRole("meter", { name: "Microphone level" })).toHaveAttribute("aria-valuenow", "50");
    act(() => mic.emit(0.01));
    expect(screen.getByRole("meter", { name: "Microphone level" })).toHaveAttribute("aria-valuenow", "10");
    await user.click(screen.getByRole("button", { name: "Stop test" }));
    expect(mic.stop).toHaveBeenCalled();
    expect(screen.queryByText("Microphone on")).toBeNull();
  });

  it("stops the microphone when leaving the step", async () => {
    const { user, mic } = await toVoiceWithMic();
    await user.click(screen.getByRole("button", { name: "Test microphone" }));
    await waitFor(() => expect(mic.start).toHaveBeenCalled());
    mic.stop.mockClear();
    await next(user);
    await heading("Meet Nyx");
    expect(mic.stop).toHaveBeenCalled();
  });

  it("shows a message when the microphone cannot be opened", async () => {
    const mic = fakeMic();
    mic.start.mockRejectedValueOnce(new Error("Permission denied"));
    const { user } = await toVoiceWithMic(mic);
    await user.click(screen.getByRole("button", { name: "Test microphone" }));
    expect(await screen.findByText(/microphone could not be opened/i)).toBeInTheDocument();
    expect(screen.queryByText("Microphone on")).toBeNull();
  });
});

describe("Tutorial", () => {
  it("enables Finish after click, double-click, right-click and Escape on the practice pet", async () => {
    const onDone = vi.fn();
    render(<Tutorial onDone={onDone} />);
    const finish = screen.getByRole("button", { name: "Finish" });
    const pet = screen.getByRole("button", { name: "Practice pet" });
    expect(finish).toBeDisabled();
    fireEvent.click(pet);
    expect(finish).toBeDisabled();
    fireEvent.doubleClick(pet);
    fireEvent.contextMenu(pet);
    expect(finish).toBeDisabled();
    fireEvent.keyDown(pet, { key: "Escape" });
    expect(finish).toBeEnabled();
    await userEvent.setup().dblClick(finish);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("Skip always works, once", async () => {
    const onDone = vi.fn();
    render(<Tutorial onDone={onDone} />);
    const skip = screen.getByRole("button", { name: "Skip" });
    await userEvent.setup().dblClick(skip);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe("finishing", () => {
  async function toTutorial(extra: Setup = {}) {
    const ctx = setup({ state: { modelPresent: true }, answers: { "onboarding.warmup": { ok: true }, ...extra.answers } });
    await next(ctx.user, "Get started");
    const name = await screen.findByRole("textbox", { name: /what should nyx call you/i });
    await ctx.user.type(name, "Mira");
    await ctx.user.click(screen.getByRole("radio", { name: "Creative" }));
    await next(ctx.user);
    await next(ctx.user);
    await screen.findByText("The engine is ready.");
    await next(ctx.user);
    await next(ctx.user);
    await heading("Meet Nyx");
    return ctx;
  }

  it("Finish calls complete once with the name and personality, even when double-clicked, and does not wait for it", async () => {
    const { user, bridge } = await toTutorial({ answers: { "onboarding.complete": () => new Promise(() => {}) } });
    await user.click(screen.getByRole("button", { name: "Skip" }));
    await user.dblClick(screen.getByRole("button", { name: /starting nyx/i }));
    expect(bridge.payloads("onboarding", "complete")).toEqual([{ name: "Mira", personality: "creative" }]);
    expect(await screen.findByText("Starting Nyx\u2026")).toBeInTheDocument();
  });

  it("shows the message and lets you try again when complete is refused", async () => {
    let attempts = 0;
    const { user, bridge } = await toTutorial({ answers: { "onboarding.complete": () => { if (++attempts === 1) throw new Error("The personality could not be saved"); return { ok: true }; } } });
    await user.click(screen.getByRole("button", { name: "Skip" }));
    expect(await screen.findByText("The personality could not be saved")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Skip" }));
    await waitFor(() => expect(bridge.payloads("onboarding", "complete")).toHaveLength(2));
  });
});

describe("window shell", () => {
  it("Escape does not close onboarding", async () => {
    const bridge: FakeBridge = fakeBridge({ "onboarding.getState": STATE, "personality.list": PERSONALITIES });
    render(<App search="?surface=onboarding" win={{ nyx: bridge.raw }} />);
    await screen.findByRole("heading", { level: 1, name: /small companion/i });
    await userEvent.setup().keyboard("{Escape}");
    expect(bridge.payloads("app", "closeSurface")).toHaveLength(0);
  });
});
