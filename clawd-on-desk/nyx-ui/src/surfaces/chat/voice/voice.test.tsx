import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VoiceLoop, VoiceState } from "@/lib/chat/voice-loop";
import { createVoicePrefs } from "@/lib/chat/voice-prefs";
import { ChatStringsProvider } from "../strings";
import { DeviceTests } from "./DeviceTests";
import { MicPicker } from "./MicPicker";
import { useVoiceLevel } from "./useVoice";
import { VoicePanel } from "./VoicePanel";
import { Waveform } from "./Waveform";

function fakeAnalyser(level = 0.5): AnalyserNode {
  return {
    fftSize: 256,
    getByteTimeDomainData(buf: Uint8Array) { for (let i = 0; i < buf.length; i++) buf[i] = i % 2 ? 128 + level * 127 : 128 - level * 127; },
  } as unknown as AnalyserNode;
}

function fakeLoop(initial: VoiceState = "idle") {
  let state: VoiceState = initial;
  const subs = new Set<(s: VoiceState) => void>();
  const loop = {
    state: () => state,
    subscribe: (cb: (s: VoiceState) => void) => { subs.add(cb); return () => { subs.delete(cb); }; },
    start: vi.fn((o?: { handsFree?: boolean }) => { void o; loop.set("listening"); }),
    stopListening: vi.fn(async () => { loop.set("transcribing"); }),
    interrupt: vi.fn(),
    end: vi.fn(() => { loop.set("idle"); }),
    draft: () => "",
    analyser: vi.fn(() => null as AnalyserNode | null),
    dispose: vi.fn(),
    set(s: VoiceState) { state = s; act(() => { for (const cb of subs) cb(s); }); },
  };
  return loop;
}

function memoryStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
}

function fakeMedia(devices: Partial<MediaDeviceInfo>[]) {
  const listeners = new Set<() => void>();
  const tracks: { stop: ReturnType<typeof vi.fn> }[] = [];
  const media = {
    devices,
    enumerateDevices: vi.fn(async () => media.devices as MediaDeviceInfo[]),
    getUserMedia: vi.fn(async () => {
      const t = { stop: vi.fn() };
      tracks.push(t);
      return { getTracks: () => [t] } as unknown as MediaStream;
    }),
    addEventListener: (e: string, cb: () => void) => { if (e === "devicechange") listeners.add(cb); },
    removeEventListener: (e: string, cb: () => void) => { if (e === "devicechange") listeners.delete(cb); },
    fire: () => { for (const cb of listeners) cb(); },
    tracks,
  };
  return media;
}

let ctx: { fillRect: ReturnType<typeof vi.fn>; clearRect: ReturnType<typeof vi.fn>; fillStyle: string; setTransform: ReturnType<typeof vi.fn> };
let frames: FrameRequestCallback[];

beforeEach(() => {
  ctx = { fillRect: vi.fn(), clearRect: vi.fn(), fillStyle: "", setTransform: vi.fn() };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => ctx as unknown as CanvasRenderingContext2D);
  frames = [];
  vi.stubGlobal("requestAnimationFrame", vi.fn((cb: FrameRequestCallback) => { frames.push(cb); return frames.length; }));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.documentElement.removeAttribute("data-motion");
});

const runFrame = () => { const f = frames.shift(); f?.(16); };

describe("Waveform", () => {
  it("an analyser at 0.5 draws at least 24 bars", () => {
    render(<Waveform analyser={fakeAnalyser(0.5)} active />);
    runFrame();
    expect(ctx.fillRect.mock.calls.length).toBeGreaterThanOrEqual(24);
  });

  it("requests no animation frame while inactive", () => {
    render(<Waveform analyser={fakeAnalyser()} active={false} />);
    expect(requestAnimationFrame).not.toHaveBeenCalled();
  });

  it("requests no animation frame while the document is hidden", () => {
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    render(<Waveform analyser={fakeAnalyser()} active />);
    expect(requestAnimationFrame).not.toHaveBeenCalled();
    hidden.mockRestore();
  });

  it("a narrow canvas draws fewer bars, none of them negative", () => {
    const width = vi.spyOn(HTMLCanvasElement.prototype, "clientWidth", "get").mockReturnValue(96);
    render(<Waveform analyser={fakeAnalyser(0.5)} active />);
    runFrame();
    width.mockRestore();
    const widths = ctx.fillRect.mock.calls.map((c) => c[2] as number);
    expect(widths.length).toBeGreaterThanOrEqual(8);
    expect(widths.length).toBeLessThan(24);
    expect(widths.every((w) => w >= 1)).toBe(true);
    expect(ctx.fillRect.mock.calls.at(-1)![0] + widths.at(-1)!).toBeLessThanOrEqual(96);
  });

  it("under reduced motion shows a meter instead of bars", () => {
    document.documentElement.setAttribute("data-motion", "reduce");
    render(<Waveform analyser={fakeAnalyser()} active />);
    expect(screen.getByRole("meter")).toBeInTheDocument();
    expect(requestAnimationFrame).not.toHaveBeenCalled();
  });
});

describe("MicPicker", () => {
  it("two inputs and one output list two options", async () => {
    const media = fakeMedia([
      { kind: "audioinput", deviceId: "a", label: "Headset" },
      { kind: "audioinput", deviceId: "b", label: "Webcam mic" },
      { kind: "audiooutput", deviceId: "c", label: "Speakers" },
    ]);
    render(<MicPicker prefs={createVoicePrefs(memoryStorage())} media={media as unknown as MediaDevices} />);
    await act(async () => {});
    expect(screen.getAllByRole("option")).toHaveLength(2);
  });

  it("an unplugged chosen device falls back to default with a notice", async () => {
    const media = fakeMedia([{ kind: "audioinput", deviceId: "a", label: "Headset" }, { kind: "audioinput", deviceId: "b", label: "USB mic" }]);
    const prefs = createVoicePrefs(memoryStorage());
    prefs.set({ micId: "b" });
    render(<MicPicker prefs={prefs} media={media as unknown as MediaDevices} />);
    await act(async () => {});
    media.devices = [{ kind: "audioinput", deviceId: "a", label: "Headset" }];
    await act(async () => { media.fire(); });
    expect(prefs.get().micId).toBe("");
    expect(screen.getByText(/USB mic was unplugged/)).toBeInTheDocument();
  });

  it("choosing a mic writes prefs.micId", async () => {
    const media = fakeMedia([{ kind: "audioinput", deviceId: "a", label: "Headset" }, { kind: "audioinput", deviceId: "b", label: "USB mic" }]);
    const prefs = createVoicePrefs(memoryStorage());
    render(<MicPicker prefs={prefs} media={media as unknown as MediaDevices} />);
    await act(async () => {});
    fireEvent.change(screen.getByRole("combobox", { name: "Microphone" }), { target: { value: "b" } });
    expect(prefs.get().micId).toBe("b");
  });
});

describe("DeviceTests", () => {
  it("Test microphone shows a level and stops its tracks after 5 s", async () => {
    vi.useFakeTimers();
    const media = fakeMedia([]);
    const audio = () => ({
      resume: async () => {},
      close: async () => {},
      createAnalyser: () => ({ fftSize: 256, getFloatTimeDomainData: (d: Float32Array) => d.fill(0.3), connect() {} }),
      createMediaStreamSource: () => ({ connect() {} }),
    }) as unknown as AudioContext;
    const speaker = { speak: vi.fn(async () => true) };
    render(<DeviceTests media={media as unknown as MediaDevices} audio={audio} speaker={speaker} micId="" />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Test microphone" })); });
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(Number(screen.getByRole("meter", { name: "Microphone level" }).getAttribute("aria-valuenow"))).toBeGreaterThan(0);
    expect(media.tracks[0].stop).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(media.tracks[0].stop).toHaveBeenCalled();
  });

  it("Test speaker speaks the sample line", async () => {
    const speaker = { speak: vi.fn(async () => true) };
    render(<DeviceTests media={fakeMedia([]) as unknown as MediaDevices} speaker={speaker} micId="" />);
    fireEvent.click(screen.getByRole("button", { name: "Test speaker" }));
    expect(speaker.speak).toHaveBeenCalledWith("Hi, I’m Nyx. This is my voice.", true);
  });
});

describe("VoicePanel", () => {
  const prefs = () => createVoicePrefs(memoryStorage());
  const speaker = { speak: vi.fn(async () => true), analyser: null };
  const media = () => fakeMedia([]) as unknown as MediaDevices;
  const panel = (loop: ReturnType<typeof fakeLoop>, extra: { prefs?: ReturnType<typeof prefs>; onClose?: () => void } = {}) =>
    render(<VoicePanel loop={loop as unknown as VoiceLoop} speaker={speaker} prefs={extra.prefs ?? prefs()} media={media()} onClose={extra.onClose} />);

  it("shows a recording status exactly while listening", () => {
    const loop = fakeLoop("thinking");
    const { container } = panel(loop);
    expect(container.querySelector('[data-recording="true"]')).toBeNull();
    loop.set("listening");
    const rec = container.querySelector('[data-recording="true"]');
    expect(rec).not.toBeNull();
    expect(rec).toHaveAttribute("role", "status");
    expect(rec).toHaveTextContent("Listening");
    loop.set("thinking");
    expect(container.querySelector('[data-recording="true"]')).toBeNull();
  });

  it("there is no Talk or Hands-free button and no \"Ready to listen\" row", () => {
    const loop = fakeLoop();
    const { container } = panel(loop);
    const none = () => {
      expect(screen.queryByRole("button", { name: "Talk" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Hands-free" })).toBeNull();
      expect(screen.queryByText("Ready to listen")).toBeNull();
    };
    none();
    expect(container.querySelector("section")).toBeNull();
    loop.set("listening");
    none();
  });

  it("while listening the row shows Listening, the live draft, End and the settings gear, and no Interrupt", () => {
    const loop = fakeLoop("listening");
    loop.draft = () => "Draft · and what should I do";
    panel(loop);
    loop.set("listening");
    const row = screen.getByRole("region", { name: "Voice" });
    expect(within(row).getByRole("status")).toHaveTextContent("Listening");
    expect(within(row).getByText("Draft · and what should I do")).toBeInTheDocument();
    expect(within(row).getByText("Draft · and what should I do").parentElement).toHaveAttribute("data-draft-tail");
    expect(within(row).getByRole("button", { name: "End" })).toBeInTheDocument();
    expect(within(row).getByRole("button", { name: "Voice settings" })).toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: "Interrupt" })).toBeNull();
    expect(within(row).queryByRole("button", { name: "Stop" })).toBeNull();
  });

  it("while thinking or speaking the row shows Interrupt", () => {
    const loop = fakeLoop("listening");
    panel(loop);
    for (const s of ["transcribing", "listening"] as const) {
      loop.set(s);
      expect(screen.queryByRole("button", { name: "Interrupt" })).toBeNull();
    }
    for (const s of ["thinking", "speaking"] as const) {
      loop.set(s);
      fireEvent.click(screen.getByRole("button", { name: "Interrupt" }));
      expect(loop.interrupt).toHaveBeenCalled();
      loop.interrupt.mockClear();
    }
    expect(screen.getByRole("button", { name: "End" })).toBeInTheDocument();
  });

  it("Interrupt, End and Voice settings come from the string table", () => {
    const loop = fakeLoop("thinking");
    const tables = { ko: { voiceInterrupt: "중단", voiceEnd: "끝내기", voiceSettings: "음성 설정" } };
    render(
      <ChatStringsProvider lang="ko" tables={tables}>
        <VoicePanel loop={loop as unknown as VoiceLoop} speaker={speaker} prefs={prefs()} media={media()} />
      </ChatStringsProvider>,
    );
    const row = screen.getByRole("region", { name: "Voice" });
    expect(within(row).getByRole("button", { name: "중단" })).toBeInTheDocument();
    expect(within(row).getByRole("button", { name: "끝내기" })).toBeInTheDocument();
    const gear = within(row).getByRole("button", { name: "음성 설정" });
    expect(gear).toHaveAttribute("title", "음성 설정");
    expect(within(row).queryByRole("button", { name: "Interrupt" })).toBeNull();
  });

  it("the level meter sits in the row only while listening or speaking", () => {
    const loop = fakeLoop("listening");
    const { container } = panel(loop);
    expect(container.querySelector("canvas")).not.toBeNull();
    loop.set("thinking");
    expect(container.querySelector("canvas")).toBeNull();
    loop.set("speaking");
    expect(container.querySelector("canvas")).not.toBeNull();
  });

  it("End ends the loop", () => {
    const loop = fakeLoop("listening");
    const onClose = vi.fn();
    panel(loop, { onClose });
    fireEvent.click(screen.getByRole("button", { name: "End" }));
    expect(loop.end).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("Ctrl+Shift+Space starts hands-free when idle, finishes the turn when listening, ends otherwise", () => {
    const loop = fakeLoop();
    panel(loop);
    const chord = () => fireEvent.keyDown(window, { key: " ", code: "Space", ctrlKey: true, shiftKey: true });
    chord();
    expect(loop.start).toHaveBeenCalledTimes(1);
    expect(loop.start).toHaveBeenCalledWith({ handsFree: true });
    chord();
    expect(loop.stopListening).toHaveBeenCalledTimes(1);
    expect(loop.end).not.toHaveBeenCalled();
    chord();
    expect(loop.end).toHaveBeenCalledTimes(1);
  });

  it("Speed writes prefs.rate", () => {
    const p = prefs();
    panel(fakeLoop("listening"), { prefs: p });
    fireEvent.click(screen.getByRole("button", { name: "Voice settings" }));
    fireEvent.change(screen.getByRole("slider", { name: "Speed" }), { target: { value: "3" } });
    expect(p.get().rate).toBe(3);
  });
});

describe("useVoiceLevel", () => {
  it("sends the level every 50 ms while listening or speaking and nothing while idle", async () => {
    vi.useFakeTimers();
    const mood = { level: vi.fn() };
    const loop = fakeLoop();
    const { rerender } = renderHook(({ state }) => useVoiceLevel(loop as unknown as VoiceLoop, { analyser: null }, mood, state), { initialProps: { state: "idle" as VoiceState } });
    await vi.advanceTimersByTimeAsync(200);
    expect(mood.level).not.toHaveBeenCalled();
    loop.analyser.mockReturnValue(fakeAnalyser(0.5));
    rerender({ state: "listening" });
    await vi.advanceTimersByTimeAsync(200);
    expect(mood.level).toHaveBeenCalledTimes(4);
    expect(mood.level.mock.calls[0][0]).toBeGreaterThan(0.4);
    loop.analyser.mockReturnValue(null);
    mood.level.mockClear();
    rerender({ state: "speaking" });
    await vi.advanceTimersByTimeAsync(100);
    expect(mood.level.mock.calls).toEqual([[0.35], [0.35]]);
    mood.level.mockClear();
    rerender({ state: "idle" });
    await vi.advanceTimersByTimeAsync(200);
    expect(mood.level).not.toHaveBeenCalled();
  });
});
