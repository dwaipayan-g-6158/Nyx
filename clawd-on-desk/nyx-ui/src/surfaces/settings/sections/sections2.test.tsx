import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "@/App";
import { fakeBridge } from "@/lib/fake-bridge";
import { SHORTCUT_DEFAULTS } from "@/lib/shortcuts";
import "@/lib/test-dom";
import Settings from "../Settings";
import { SECTION_IDS, SECTIONS } from "../sections";

const playBase64Audio = vi.hoisted(() => vi.fn(async (_base64: string) => {}));
vi.mock("@/lib/audio", () => ({ playBase64Audio }));
vi.mock("@/surfaces/memory/MemoryManager", () => ({
  default: ({ bridge }: { bridge: { surface: string } }) => <div data-testid="memory-manager">memory manager on {bridge.surface}</div>,
}));

function open(section: string) {
  window.history.replaceState(null, "", "/host.html?surface=settings&section=" + section);
}

beforeEach(() => {
  window.localStorage.clear();
  playBase64Audio.mockClear();
});

afterEach(() => {
  window.history.replaceState(null, "", "/");
  for (const name of ["data-theme", "data-contrast", "data-motion"]) document.documentElement.removeAttribute(name);
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "mediaDevices");
});

async function show(section: string, heading: string, answers = {}, initial = {}) {
  open(section);
  const user = userEvent.setup();
  const bridge = fakeBridge(answers, initial);
  const view = render(<Settings bridge={bridge} />);
  await screen.findByRole("heading", { level: 1, name: heading });
  return { user, bridge, view };
}

const voiceStore = () => JSON.parse(window.localStorage.getItem("nyx.voice") ?? "{}") as Record<string, unknown>;

describe("section registry", () => {
  it("has a component for all eleven sections now", () => {
    expect(SECTIONS.map((s) => s.id)).toEqual([...SECTION_IDS]);
  });
});

// ---- Personality -------------------------------------------------------------

const PERSONALITIES = [
  { id: "companion", label: "Companion", summary: "Warm, playful and encouraging. The default." },
  { id: "professional", label: "Professional", summary: "Concise and neutral, no small talk." },
  { id: "architect", label: "Architect", summary: "Structured answers with fixed headings." },
  { id: "creative", label: "Creative", summary: "Imaginative ideas and playful wording." },
  { id: "minimalist", label: "Minimalist", summary: "As few words as possible." },
  { id: "custom", label: "Custom", summary: "Your own description, up to 600 characters." },
];

function personalityAnswers(initial = { id: "companion", custom: "" }) {
  let state = { ...initial, instructions: "" };
  return {
    "personality.list": PERSONALITIES,
    "personality.get": () => state,
    "personality.set": (req: unknown) => {
      const { id, custom } = req as { id: string; custom?: string };
      state = { id, custom: custom ?? state.custom, instructions: "" };
      return { status: "ok" };
    },
  };
}

describe("Personality", () => {
  it("shows six cards with the current one selected", async () => {
    await show("personality", "Personality", personalityAnswers());
    const radios = await screen.findAllByRole("radio");
    expect(radios).toHaveLength(6);
    expect(screen.getByRole("radio", { name: /companion/i })).toBeChecked();
    expect(screen.getByText("Imaginative ideas and playful wording.")).toBeInTheDocument();
  });

  it("Architect calls personality.set and lists the six headings in order", async () => {
    const { user, bridge } = await show("personality", "Personality", personalityAnswers());
    await user.click(await screen.findByRole("radio", { name: /architect/i }));
    await waitFor(() => expect(bridge.payloads("personality", "set")).toEqual([{ id: "architect" }]));
    const list = await screen.findByRole("list", { name: /architect answers every substantive request/i });
    expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Executive summary",
      "Architecture considerations",
      "Options and trade-offs",
      "Risks and dependencies",
      "Recommendations",
      "Next steps",
    ]);
    expect(screen.getByRole("radio", { name: /architect/i })).toBeChecked();
  });

  it("a refused change shows the message and keeps the old card", async () => {
    const answers = { ...personalityAnswers(), "personality.set": () => { throw new Error("The setting could not be saved"); } };
    const { user } = await show("personality", "Personality", answers);
    await user.click(await screen.findByRole("radio", { name: /professional/i }));
    expect(await screen.findByText("The setting could not be saved")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /companion/i })).toBeChecked();
    expect(screen.getByRole("radio", { name: /professional/i })).not.toBeChecked();
  });

  it("Custom has a 600-character box and Save stays disabled until there is text", async () => {
    const { user, bridge } = await show("personality", "Personality", personalityAnswers());
    await user.click(await screen.findByRole("radio", { name: /custom/i }));
    expect(bridge.payloads("personality", "set")).toEqual([]);
    const box = screen.getByRole("textbox", { name: /describe how nyx should behave/i });
    expect(box).toHaveAttribute("maxlength", "600");
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    await user.type(box, "   ");
    expect(save).toBeDisabled();
    await user.type(box, "Be brief");
    expect(save).toBeEnabled();
    expect(screen.getByText("11 of 600 characters")).toBeInTheDocument();
    await user.click(save);
    await waitFor(() => expect(bridge.payloads("personality", "set")).toEqual([{ id: "custom", custom: "Be brief" }]));
    expect(await screen.findByText(/saved\. nyx will use it/i)).toBeInTheDocument();
  });

  it("shows the stored custom text when Custom is already chosen", async () => {
    await show("personality", "Personality", personalityAnswers({ id: "custom", custom: "Speak like a pirate" }));
    expect(await screen.findByRole("textbox", { name: /describe how nyx should behave/i })).toHaveValue("Speak like a pirate");
    expect(screen.getByRole("radio", { name: /custom/i })).toBeChecked();
  });

  it("says so when the personalities cannot be read", async () => {
    await show("personality", "Personality", {});
    expect(await screen.findByText("Personalities could not be loaded")).toBeInTheDocument();
  });
});

// ---- Voice -------------------------------------------------------------------

const VOICES = { windows: ["Microsoft Zira Desktop", "Microsoft David Desktop"], kokoro: [] };

function stubMic(onTrackStop = vi.fn()) {
  const track = { stop: onTrackStop };
  const getUserMedia = vi.fn(async () => ({ getTracks: () => [track] }));
  const enumerateDevices = vi.fn(async () => [
    { kind: "audioinput", deviceId: "default", label: "Default - Headset Mic" },
    { kind: "audioinput", deviceId: "usb1", label: "USB Microphone" },
    { kind: "videoinput", deviceId: "cam", label: "Camera" },
  ]);
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia, enumerateDevices } });
  class FakeAudioContext {
    resume = async () => {};
    close = async () => {};
    createMediaStreamSource = () => ({ connect() {} });
    createAnalyser = () => ({ fftSize: 0, getFloatTimeDomainData: (a: Float32Array) => a.fill(0.25) });
  }
  vi.stubGlobal("AudioContext", FakeAudioContext);
  return { getUserMedia, enumerateDevices, stop: onTrackStop };
}

describe("Voice", () => {
  it("writes engine for each choice and keeps the other nyx.voice fields", async () => {
    window.localStorage.setItem("nyx.voice", JSON.stringify({ legacy: 1, rate: 2, engine: "" }));
    const { user } = await show("voice", "Voice", { "voiceSetup.listVoices": VOICES });
    await user.click(screen.getByRole("combobox", { name: /voice engine/i }));
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual([
      "Windows voice",
      "Kokoro \u00b7 Heart",
      "Kokoro \u00b7 Michael",
      "Kokoro \u00b7 Emma",
    ]);
    await user.click(screen.getByRole("option", { name: "Kokoro \u00b7 Michael" }));
    expect(voiceStore()).toMatchObject({ engine: "am_michael", legacy: 1, rate: 2 });
    await user.click(screen.getByRole("combobox", { name: /voice engine/i }));
    await user.click(await screen.findByRole("option", { name: "Windows voice" }));
    expect(voiceStore()).toMatchObject({ engine: "", legacy: 1 });
  });

  it("offers the installed Windows voices only for the Windows engine", async () => {
    const { user } = await show("voice", "Voice", { "voiceSetup.listVoices": VOICES });
    await user.click(await screen.findByRole("combobox", { name: "Windows voice" }));
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["System voice", "Microsoft Zira Desktop", "Microsoft David Desktop"]);
    await user.click(screen.getByRole("option", { name: "Microsoft David Desktop" }));
    expect(voiceStore().voice).toBe("Microsoft David Desktop");
  });

  it("hides the Windows voice picker when a Kokoro voice is chosen", async () => {
    window.localStorage.setItem("nyx.voice", JSON.stringify({ engine: "af_heart" }));
    await show("voice", "Voice", { "voiceSetup.listVoices": VOICES });
    expect(screen.queryByRole("combobox", { name: "Windows voice" })).toBeNull();
  });

  it("Preview plays the audio of a Kokoro sample", async () => {
    window.localStorage.setItem("nyx.voice", JSON.stringify({ engine: "af_heart", rate: 2 }));
    const { user, bridge } = await show("voice", "Voice", { "voiceSetup.listVoices": VOICES, "voiceSetup.sample": { kind: "audio", base64: "UklGRg==" } });
    await user.click(screen.getByRole("button", { name: /play preview/i }));
    await waitFor(() => expect(playBase64Audio).toHaveBeenCalledWith("UklGRg=="));
    expect(bridge.payloads("voiceSetup", "sample")).toEqual([{ engine: "kokoro", voice: "af_heart", rate: 2 }]);
  });

  it("Preview with a Windows voice lets the host speak it", async () => {
    window.localStorage.setItem("nyx.voice", JSON.stringify({ voice: "Microsoft Zira Desktop" }));
    const { user, bridge } = await show("voice", "Voice", { "voiceSetup.listVoices": VOICES, "voiceSetup.sample": { kind: "played" } });
    await user.click(screen.getByRole("button", { name: /play preview/i }));
    await waitFor(() => expect(bridge.payloads("voiceSetup", "sample")).toEqual([{ engine: "windows", voice: "Microsoft Zira Desktop", rate: 0 }]));
    expect(playBase64Audio).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("button", { name: /play preview/i })).toBeEnabled());
  });

  it("a Kokoro error offers Install local voices", async () => {
    window.localStorage.setItem("nyx.voice", JSON.stringify({ engine: "bf_emma" }));
    const { user, bridge } = await show("voice", "Voice", {
      "voiceSetup.listVoices": VOICES,
      "voiceSetup.sample": { kind: "error", code: "unavailable" },
      "voiceSetup.installKokoro": { ok: true },
    });
    expect(screen.queryByRole("button", { name: /install local voices/i })).toBeNull();
    await user.click(screen.getByRole("button", { name: /play preview/i }));
    expect(await screen.findByText("Local voices are not installed yet.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /install local voices/i }));
    await waitFor(() => expect(bridge.payloads("voiceSetup", "installKokoro")).toHaveLength(1));
    expect(await screen.findByText(/local voices are ready/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /install local voices/i })).toBeNull();
  });

  it("says when installing fails", async () => {
    window.localStorage.setItem("nyx.voice", JSON.stringify({ engine: "af_heart" }));
    const { user } = await show("voice", "Voice", {
      "voiceSetup.listVoices": VOICES,
      "voiceSetup.sample": { kind: "error", code: "unavailable" },
      "voiceSetup.installKokoro": { ok: false },
    });
    await user.click(screen.getByRole("button", { name: /play preview/i }));
    await user.click(await screen.findByRole("button", { name: /install local voices/i }));
    expect(await screen.findByText(/voice setup failed/i)).toBeInTheDocument();
  });

  it("writes the speed when the slider is released", async () => {
    const { user } = await show("voice", "Voice", { "voiceSetup.listVoices": VOICES });
    const slider = screen.getByRole("slider", { name: /speaking speed/i });
    expect(slider).toHaveAttribute("aria-valuenow", "0");
    slider.focus();
    await user.keyboard("{ArrowRight}{ArrowRight}");
    await waitFor(() => expect(voiceStore().rate).toBe(2));
  });

  it("keeps what the chat changed while the section was open", async () => {
    window.localStorage.setItem("nyx.voice", JSON.stringify({ language: "en" }));
    const { user } = await show("voice", "Voice", { "voiceSetup.listVoices": VOICES });
    window.localStorage.setItem("nyx.voice", JSON.stringify({ language: "ja", legacy: 2 }));
    await user.click(screen.getByRole("switch", { name: /speak replies aloud/i }));
    expect(voiceStore()).toMatchObject({ aloud: false, language: "ja", legacy: 2 });
  });

  // The new chat always ends a turn on a pause and sends it unless the box holds a draft; only the classic chat reads these two.
  it("says which chat Stop after a pause and Send dictation automatically apply to", async () => {
    await show("voice", "Voice", { "voiceSetup.listVoices": VOICES });
    expect(screen.getByText(/classic chat only.*after 0\.8 seconds of silence.*new chat always/i)).toBeInTheDocument();
    expect(screen.getByText(/classic chat only.*as soon as you stop speaking.*new chat always/i)).toBeInTheDocument();
  });

  it("writes the dictation switches and language", async () => {
    const { user } = await show("voice", "Voice", { "voiceSetup.listVoices": VOICES });
    await user.click(screen.getByRole("switch", { name: /speak replies aloud/i }));
    await user.click(screen.getByRole("switch", { name: /send dictation automatically/i }));
    await user.click(screen.getByRole("switch", { name: /stop after a pause/i }));
    await user.click(screen.getByRole("switch", { name: /show live transcript/i }));
    expect(voiceStore()).toMatchObject({ aloud: false, auto: true, silence: true, live: false });
    await user.click(screen.getByRole("combobox", { name: /dictation language/i }));
    await user.click(await screen.findByRole("option", { name: "Hindi" }));
    expect(voiceStore().language).toBe("hi");
    await user.click(screen.getByRole("combobox", { name: /dictation language/i }));
    await user.click(await screen.findByRole("option", { name: "Detect automatically" }));
    expect(voiceStore().language).toBe("");
  });

  it("lists the microphones and remembers the choice", async () => {
    stubMic();
    const { user } = await show("voice", "Voice", { "voiceSetup.listVoices": VOICES });
    await user.click(await screen.findByRole("combobox", { name: "Microphone" }));
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["System default", "Default - Headset Mic", "USB Microphone"]);
    await user.click(screen.getByRole("option", { name: "USB Microphone" }));
    expect(voiceStore().micId).toBe("usb1");
  });

  it("the mic meter follows the level, shows the light, and stopping releases every track", async () => {
    const mic = stubMic();
    const { user } = await show("voice", "Voice", { "voiceSetup.listVoices": VOICES });
    expect(screen.queryByRole("meter")).toBeNull();
    await user.click(screen.getByRole("button", { name: /start test/i }));
    expect(await screen.findByText("Microphone on")).toBeInTheDocument();
    const meter = screen.getByRole("meter", { name: /microphone level/i });
    await waitFor(() => expect(Number(meter.getAttribute("aria-valuenow"))).toBeGreaterThan(0));
    expect(mic.getUserMedia).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: /stop test/i }));
    expect(mic.stop).toHaveBeenCalled();
    expect(screen.queryByRole("meter")).toBeNull();
    expect(screen.queryByText("Microphone on")).toBeNull();
  });

  it("opens the chosen microphone for the test", async () => {
    window.localStorage.setItem("nyx.voice", JSON.stringify({ micId: "usb1" }));
    const mic = stubMic();
    const { user } = await show("voice", "Voice", { "voiceSetup.listVoices": VOICES });
    await user.click(screen.getByRole("button", { name: /start test/i }));
    await screen.findByText("Microphone on");
    expect(mic.getUserMedia).toHaveBeenCalledWith({ audio: { deviceId: { exact: "usb1" } } });
  });

  it("closes the microphone when the section is left", async () => {
    const mic = stubMic();
    const { user } = await show("voice", "Voice", { "voiceSetup.listVoices": VOICES });
    await user.click(screen.getByRole("button", { name: /start test/i }));
    await screen.findByText("Microphone on");
    await user.click(screen.getByRole("tab", { name: "General" }));
    await screen.findByRole("heading", { level: 1, name: "General" });
    expect(mic.stop).toHaveBeenCalled();
  });

  it("explains a denied microphone and leaves no light on", async () => {
    stubMic();
    (navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("denied"));
    const { user } = await show("voice", "Voice", { "voiceSetup.listVoices": VOICES });
    await user.click(screen.getByRole("button", { name: /start test/i }));
    expect(await screen.findByText(/microphone could not be opened/i)).toBeInTheDocument();
    expect(screen.queryByText("Microphone on")).toBeNull();
  });
});

// ---- Memory ------------------------------------------------------------------

describe("Memory", () => {
  it("mounts the memory manager with the bridge and honours ?section=memory", async () => {
    const { bridge } = await show("memory", "Memory");
    expect(await screen.findByTestId("memory-manager")).toHaveTextContent("memory manager on " + bridge.surface);
    expect(screen.getByRole("tab", { name: "Memory" })).toHaveAttribute("aria-selected", "true");
  });
});

// ---- Shortcuts ---------------------------------------------------------------

const ROW = (label: string) => screen.getByText(label).closest("li") as HTMLElement;
const keys = (row: HTMLElement) => within(row).getAllByText((_, el) => el?.tagName === "KBD").map((k) => k.textContent);

describe("Shortcuts", () => {
  it("lists all seven host actions with their keys, togglePalette included", async () => {
    await show("shortcuts", "Shortcuts");
    expect(Object.keys(SHORTCUT_DEFAULTS)).toHaveLength(7);
    expect(screen.getAllByRole("listitem")).toHaveLength(7);
    expect(keys(ROW("Open the command palette"))).toEqual(["Ctrl", "Shift", "Alt", "Space"]);
    expect(keys(ROW("Show or hide the pet"))).toEqual(["Ctrl", "Shift", "Alt", "C"]);
    expect(keys(ROW("Start or stop voice input"))).toEqual(["Ctrl", "Shift", "Space"]);
    expect(keys(ROW("Allow the request"))).toEqual(["Ctrl", "Shift", "Y"]);
  });

  it("shows what the snapshot holds, including a cleared shortcut", async () => {
    await show("shortcuts", "Shortcuts", {}, { shortcuts: { ...SHORTCUT_DEFAULTS, toggleChat: "CommandOrControl+Alt+K", togglePet: null } });
    expect(keys(ROW("Open or close the chat"))).toEqual(["Ctrl", "Alt", "K"]);
    expect(within(ROW("Show or hide the pet")).getByText("Not set")).toBeInTheDocument();
  });

  it("Change records the next combination and registers it", async () => {
    const { user, bridge } = await show("shortcuts", "Shortcuts");
    await user.click(screen.getByRole("button", { name: "Change shortcut for Open or close the chat" }));
    expect(within(ROW("Open or close the chat")).getByText("Press the new keys. Esc cancels.")).toBeInTheDocument();
    await user.keyboard("{Control>}{Shift>}k{/Shift}{/Control}");
    await waitFor(() =>
      expect(bridge.payloads("settings", "command")[0]).toEqual({ action: "registerShortcut", payload: { actionId: "toggleChat", accelerator: "CommandOrControl+Shift+K" } }),
    );
    await waitFor(() => expect(screen.queryByText("Press the new keys. Esc cancels.")).toBeNull());
  });

  it("suspends the action's global shortcut while it listens and restores it after", async () => {
    const { user, bridge } = await show("shortcuts", "Shortcuts");
    await user.click(screen.getByRole("button", { name: "Change shortcut for Open the command palette" }));
    await waitFor(() => expect(bridge.payloads("settings", "enterShortcutRecording")).toEqual([{ actionId: "togglePalette" }]));
    expect(bridge.payloads("settings", "exitShortcutRecording")).toEqual([]);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(bridge.payloads("settings", "exitShortcutRecording")).toHaveLength(1));
  });

  it("shows the keys held so far", async () => {
    const { user } = await show("shortcuts", "Shortcuts");
    await user.click(screen.getByRole("button", { name: "Change shortcut for Open the command palette" }));
    await user.keyboard("{Control>}{Alt>}");
    expect(await screen.findByText("Ctrl+Alt+\u2026")).toBeInTheDocument();
    await user.keyboard("{/Alt}{/Control}");
  });

  it("shows a conflict when the host refuses and keeps listening", async () => {
    const { user, bridge } = await show("shortcuts", "Shortcuts", {
      "settings.command": () => ({ status: "error", message: "conflict: already bound to toggleThinking" }),
    });
    await user.click(screen.getByRole("button", { name: "Change shortcut for Open or close the chat" }));
    await user.keyboard("{Control>}{Shift>}t{/Shift}{/Control}");
    expect(await screen.findByText("Conflict: already used by Show or hide thinking in the chat.")).toBeInTheDocument();
    expect(bridge.payloads("settings", "command")).toHaveLength(1);
    expect(screen.queryByText("That setting could not be saved")).toBeNull();
    expect(screen.getByText("Press the new keys. Esc cancels.")).toBeInTheDocument();
  });

  it("explains a system conflict and a reserved combination", async () => {
    const replies = ["system conflict: accelerator is in use", "reserved accelerator"];
    const { user } = await show("shortcuts", "Shortcuts", { "settings.command": () => ({ status: "error", message: replies.shift() }) });
    await user.click(screen.getByRole("button", { name: "Change shortcut for Allow the request" }));
    await user.keyboard("{Control>}{Shift>}q{/Shift}{/Control}");
    expect(await screen.findByText("Conflict: another app is using that combination.")).toBeInTheDocument();
    await user.keyboard("{Control>}c{/Control}");
    expect(await screen.findByText("That combination is reserved for common Windows actions.")).toBeInTheDocument();
  });

  it("asks for a modifier when a bare key is pressed", async () => {
    const { user, bridge } = await show("shortcuts", "Shortcuts");
    await user.click(screen.getByRole("button", { name: "Change shortcut for Open or close the chat" }));
    await user.keyboard("k");
    expect(await screen.findByText("Include Ctrl, Shift or Alt with the key.")).toBeInTheDocument();
    expect(bridge.payloads("settings", "command")).toHaveLength(0);
  });

  it("Escape cancels the recording without closing the window", async () => {
    open("shortcuts");
    const user = userEvent.setup();
    const bridge = fakeBridge();
    render(<App search="?surface=settings" win={{ nyx: bridge.raw }} />);
    await screen.findByRole("heading", { level: 1, name: "Shortcuts" });
    await user.click(screen.getByRole("button", { name: "Change shortcut for Open or close the chat" }));
    expect(screen.getByText("Press the new keys. Esc cancels.")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByText("Press the new keys. Esc cancels.")).toBeNull();
    expect(bridge.payloads("app", "closeSurface")).toHaveLength(0);
    expect(bridge.payloads("settings", "command")).toHaveLength(0);
    await user.keyboard("{Escape}");
    expect(bridge.payloads("app", "closeSurface")).toHaveLength(1);
  });

  it("Reset and Remove call the host commands, and Reset is off at the default", async () => {
    const { user, bridge } = await show("shortcuts", "Shortcuts", {}, { shortcuts: { ...SHORTCUT_DEFAULTS, toggleChat: "CommandOrControl+Alt+K" } });
    expect(screen.getByRole("button", { name: "Reset Show or hide the pet to its default" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Reset Open or close the chat to its default" }));
    await waitFor(() => expect(bridge.payloads("settings", "command")[0]).toEqual({ action: "resetShortcut", payload: { actionId: "toggleChat" } }));
    await user.click(screen.getByRole("button", { name: "Remove the shortcut for Start or stop voice input" }));
    await waitFor(() =>
      expect(bridge.payloads("settings", "command")).toContainEqual({ action: "registerShortcut", payload: { actionId: "pushToTalk", accelerator: null } }),
    );
  });

  it("Reset all calls resetAllShortcuts", async () => {
    const { user, bridge } = await show("shortcuts", "Shortcuts");
    await user.click(screen.getByRole("button", { name: "Reset all" }));
    await waitFor(() => expect(bridge.payloads("settings", "command")[0]).toEqual({ action: "resetAllShortcuts", payload: undefined }));
  });
});

// ---- Advanced ----------------------------------------------------------------

const DIAGNOSTICS = {
  appVersion: "0.19.4",
  electron: "41.2.0",
  os: "Windows 11 Pro 10.0.26200 (x64)",
  sidecarUrl: "http://127.0.0.1:18765",
  logsDir: "C:\\Users\\Alex\\AppData\\Roaming\\nyx\\logs",
};

describe("Advanced", () => {
  it("Try the new chat writes nyxUiChat (on means the new chat)", async () => {
    const { user, bridge } = await show("advanced", "Advanced", { "advanced.getDiagnostics": DIAGNOSTICS });
    const sw = screen.getByRole("switch", { name: "Try the new chat" });
    expect(sw).not.toBeChecked();
    await user.click(sw);
    await waitFor(() => expect(bridge.payloads("settings", "update")).toEqual([{ key: "nyxUiChat", value: true }]));
    await waitFor(() => expect(screen.getByRole("switch", { name: "Try the new chat" })).toBeChecked());
  });

  it("shows the switch on when the stored pref is on", async () => {
    await show("advanced", "Advanced", { "advanced.getDiagnostics": DIAGNOSTICS }, { nyxUiChat: true });
    expect(screen.getByRole("switch", { name: "Try the new chat" })).toBeChecked();
  });

  it("opens the classic settings as the classic-settings surface", async () => {
    const { user, bridge } = await show("advanced", "Advanced", { "advanced.getDiagnostics": DIAGNOSTICS });
    await user.click(screen.getByRole("button", { name: "Open classic settings" }));
    await waitFor(() => expect(bridge.payloads("app", "openSurface")).toEqual([{ id: "classic-settings" }]));
  });

  it("says so when the classic settings cannot be opened", async () => {
    const { user } = await show("advanced", "Advanced", {
      "advanced.getDiagnostics": DIAGNOSTICS,
      "app.openSurface": () => { throw new Error("unknown surface"); },
    });
    await user.click(screen.getByRole("button", { name: "Open classic settings" }));
    expect(await screen.findByText("The classic settings could not be opened")).toBeInTheDocument();
  });

  it("shows the diagnostics and opens the logs folder", async () => {
    const { user, bridge } = await show("advanced", "Advanced", { "advanced.getDiagnostics": DIAGNOSTICS, "advanced.openLogsFolder": { ok: true } });
    expect(await screen.findByText("0.19.4")).toBeInTheDocument();
    for (const text of ["41.2.0", "Windows 11 Pro 10.0.26200 (x64)", "http://127.0.0.1:18765", DIAGNOSTICS.logsDir]) expect(screen.getByText(text)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Open logs folder" }));
    await waitFor(() => expect(bridge.payloads("advanced", "openLogsFolder")).toHaveLength(1));
  });

  it("shows why the logs folder did not open", async () => {
    const { user } = await show("advanced", "Advanced", {
      "advanced.getDiagnostics": DIAGNOSTICS,
      "advanced.openLogsFolder": { ok: false, error: "Access is denied" },
    });
    await user.click(await screen.findByRole("button", { name: "Open logs folder" }));
    expect(await screen.findByText("Access is denied")).toBeInTheDocument();
  });

  it("disables Open logs folder before the engine has a logs folder", async () => {
    await show("advanced", "Advanced", { "advanced.getDiagnostics": { ...DIAGNOSTICS, logsDir: null } });
    expect(await screen.findByText("Not available yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open logs folder" })).toBeDisabled();
  });

  it("copies the diagnostics as text", async () => {
    const { user } = await show("advanced", "Advanced", { "advanced.getDiagnostics": DIAGNOSTICS });
    // userEvent.setup() installs its own clipboard on navigator.
    const writeText = vi.spyOn(navigator.clipboard, "writeText");
    await user.click(await screen.findByRole("button", { name: "Copy diagnostics" }));
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toContain("Nyx version: 0.19.4");
    expect(writeText.mock.calls[0][0]).toContain("Local engine address: http://127.0.0.1:18765");
    expect(await screen.findByText("Copied to the clipboard.")).toBeInTheDocument();
  });

  it("says when diagnostics are unavailable", async () => {
    await show("advanced", "Advanced", { "advanced.getDiagnostics": () => { throw new Error("no domain"); } });
    expect(await screen.findByText("Diagnostics are not available right now.")).toBeInTheDocument();
  });

  it("asks before resetting and Cancel changes nothing", async () => {
    const { user, bridge } = await show("advanced", "Advanced", { "advanced.getDiagnostics": DIAGNOSTICS });
    await user.click(screen.getByRole("button", { name: /reset settings/i }));
    const dialog = await screen.findByRole("dialog", { name: "Reset settings to defaults?" });
    expect(within(dialog).getByText(/memories, chats, reminders and the ai engine profile are not changed/i)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByText("Reset settings to defaults?")).toBeNull());
    expect(bridge.payloads("settings", "update")).toEqual([]);
    expect(bridge.payloads("settings", "command")).toEqual([]);
    expect(bridge.payloads("settings", "resetToDefaults")).toEqual([]);
  });

  it("Reset runs the host's resetToDefaults once and resets the voice choices", async () => {
    window.localStorage.setItem("nyx.voice", JSON.stringify({ engine: "af_heart", rate: 3, legacy: 1 }));
    const { user, bridge } = await show("advanced", "Advanced", { "advanced.getDiagnostics": DIAGNOSTICS }, { nyxTheme: "dark", nyxUiChat: true });
    await user.click(screen.getByRole("button", { name: /reset settings/i }));
    const dialog = await screen.findByRole("dialog", { name: "Reset settings to defaults?" });
    await user.click(within(dialog).getByRole("button", { name: "Reset settings" }));
    expect(await screen.findByText("Settings were reset to their defaults.")).toBeInTheDocument();
    expect(bridge.payloads("settings", "resetToDefaults")).toEqual([undefined]);
    // The host does every write; the UI sends none of its own.
    expect(bridge.payloads("settings", "update")).toEqual([]);
    expect(bridge.payloads("settings", "command")).toEqual([]);
    expect(voiceStore()).toMatchObject({ engine: "", rate: 0, aloud: true, legacy: 1 });
  });

  it("shows the host's refusal and keeps the voice choices", async () => {
    window.localStorage.setItem("nyx.voice", JSON.stringify({ engine: "af_heart", rate: 3 }));
    const { user } = await show("advanced", "Advanced", {
      "advanced.getDiagnostics": DIAGNOSTICS,
      "settings.resetToDefaults": { status: "error", message: "locked", key: "soundMuted" },
    });
    await user.click(screen.getByRole("button", { name: /reset settings/i }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Reset settings" }));
    expect(await screen.findByText("locked")).toBeInTheDocument();
    expect(screen.queryByText("Settings were reset to their defaults.")).toBeNull();
    expect(voiceStore()).toMatchObject({ engine: "af_heart", rate: 3 });
  });
});

// ---- About -------------------------------------------------------------------

describe("About", () => {
  it("shows the version, licence and copyright from getAbout", async () => {
    await show("about", "About", {
      "advanced.getAbout": { version: "0.19.4", appName: "Nyx", repoUrl: "https://github.com/example/nyx", license: "AGPL-3.0", copyright: "Copyright 2026 the Nyx authors" },
    });
    expect(await screen.findByText("Version 0.19.4")).toBeInTheDocument();
    expect(screen.getByText("AGPL-3.0")).toBeInTheDocument();
    expect(screen.getByText("Copyright 2026 the Nyx authors")).toBeInTheDocument();
  });

  it("shows no source code link, even when the host sends a repository URL", async () => {
    await show("about", "About", {
      "advanced.getAbout": { version: "0.19.4", appName: "Nyx", repoUrl: "https://github.com/example/nyx", license: "AGPL-3.0", copyright: "" },
    });
    expect(await screen.findByText("Version 0.19.4")).toBeInTheDocument();
    expect(screen.queryByText("https://github.com/example/nyx")).not.toBeInTheDocument();
    expect(screen.queryByText("Source code")).not.toBeInTheDocument();
  });

  it("credits Zoho and Dwai with a beating heart", async () => {
    await show("about", "About", {
      "advanced.getAbout": { version: "0.19.4", appName: "Nyx", repoUrl: "", license: "AGPL-3.0", copyright: "" },
    });
    const credit = await screen.findByLabelText("Created with love by Zoho and Dwai");
    expect(credit).toHaveTextContent("Created with love");
    expect(credit).toHaveTextContent("by Zoho and Dwai");
    expect(credit.querySelector(".nyx-heartbeat")).not.toBeNull();
  });

  it("says so when the host does not answer", async () => {
    await show("about", "About", {});
    expect(await screen.findByText("About information is not available right now.")).toBeInTheDocument();
    await act(async () => {});
  });
});

// ---- Claude in AI Engine and Privacy -----------------------------------------------

const CLOUD_PROFILE = {
  profile: "balanced",
  runtime: { threads: 0, ctx: 4096, device: "cpu", animationFps: 30, neuralVoice: true },
  hardware: { ramGb: 16, cores: 8, hasVulkan: true },
  recommended: "balanced",
};
const CLOUD_MODELS = [
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5" },
  { id: "claude-opus-5-5", label: "Claude Opus 5.5" },
];

describe("Privacy and Claude", () => {
  const ROW = "Claude is on";

  it("adds a row about replies leaving the PC only while Claude is on", async () => {
    const on = await show("privacy", "Privacy", {}, { nyxCloudEnabled: true });
    expect(screen.getByText(ROW)).toBeInTheDocument();
    const sent = screen.getByText(/sent to Anthropic over the internet/);
    for (const clause of [
      "chat messages and the conversation so far",
      "Nyx's personality instructions (a Custom persona is text you wrote)",
      "the memories Nyx recalls for them",
      "the end of your last chat (up to 12 messages) when Recall recent chats is on",
      "text you ask Nyx to summarize, explain or rewrite (files dropped on the pet, screen text)",
    ]) expect(sent).toHaveTextContent(clause);
    expect(screen.getByText(/Call briefs, pet narration and the classic chat window stay on this PC/)).toBeInTheDocument();
    on.view.unmount();
    await show("privacy", "Privacy", {}, { nyxCloudEnabled: false });
    expect(screen.queryByText(ROW)).toBeNull();
  });

  it("no longer says the language model always runs here", async () => {
    await show("privacy", "Privacy");
    expect(screen.queryByText(/Nyx runs its language model here/)).toBeNull();
    expect(screen.getByText(/Nyx's built-in model runs here and needs no account/)).toBeInTheDocument();
  });

  it("follows the Claude switch made in AI Engine without reopening Settings", async () => {
    const host = { enabled: false };
    const ref: { bridge?: { snapshot: Record<string, unknown> } } = {};
    const state = () => ({ enabled: host.enabled, configured: true, keyHint: "ab12", model: "claude-sonnet-5-5", models: CLOUD_MODELS, gateway: null });
    const { user, bridge } = await show("ai-engine", "AI Engine", {
      "engine.getProfile": CLOUD_PROFILE,
      "cloud.getState": () => state(),
      "cloud.refresh": () => state(),
      "cloud.setEnabled": (p: unknown) => {
        host.enabled = (p as { enabled: boolean }).enabled;
        if (ref.bridge) ref.bridge.snapshot.nyxCloudEnabled = host.enabled;
        return { ok: true };
      },
    });
    ref.bridge = bridge;
    await user.click(await screen.findByRole("switch", { name: "Ask Claude first" }));
    await waitFor(() => expect(screen.getByRole("switch", { name: "Ask Claude first" })).toBeChecked());
    await user.click(screen.getByRole("tab", { name: "Privacy" }));
    expect(await screen.findByText(ROW)).toBeInTheDocument();
  });
});

describe("AI Engine and Claude", () => {
  it("says the local model can be asked second and Claude first", async () => {
    await show("ai-engine", "AI Engine", { "engine.getProfile": CLOUD_PROFILE });
    expect(
      screen.getByText(
        "Nyx thinks on this PC with one small local model, and can ask Claude first when you add a key below. A profile changes how the local model runs, not what it is.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/with one small local model\. A profile/)).toBeNull();
  });

  const CONNECTED_CLOUD = { enabled: true, configured: true, keyHint: "ab12", model: "claude-sonnet-5-5", models: CLOUD_MODELS, gateway: { state: "ready", reason: null, retryInS: 0 } };

  it("keeps the Claude group, with its switch and Remove key, while the profile is still loading, and does not remount it when the profile arrives", async () => {
    let finish: (profile: unknown) => void = () => {};
    const { bridge } = await show("ai-engine", "AI Engine", {
      "engine.getProfile": () => new Promise((resolve) => { finish = resolve; }),
      "cloud.getState": CONNECTED_CLOUD,
      "cloud.refresh": CONNECTED_CLOUD,
    });
    const sw = await screen.findByRole("switch", { name: "Ask Claude first" });
    expect(screen.getByRole("button", { name: "Remove key" })).toBeEnabled();
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    await waitFor(() => expect(bridge.payloads("cloud", "refresh")).toHaveLength(1));
    await act(async () => { finish(CLOUD_PROFILE); });
    expect(await screen.findAllByRole("radio")).toHaveLength(3);
    expect(screen.getByRole("switch", { name: "Ask Claude first" })).toBe(sw);
    expect(bridge.payloads("cloud", "getState")).toHaveLength(1);
    expect(bridge.payloads("cloud", "refresh")).toHaveLength(1);
  });

  it("keeps the Claude group when the profile cannot be read, and Remove key still works", async () => {
    const { user, bridge } = await show("ai-engine", "AI Engine", {
      "engine.getProfile": () => { throw new Error("no such domain"); },
      "cloud.getState": CONNECTED_CLOUD,
      "cloud.refresh": CONNECTED_CLOUD,
      "cloud.disconnect": { ok: true },
    });
    expect(await screen.findByText("no such domain")).toBeInTheDocument();
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(await screen.findByRole("switch", { name: "Ask Claude first" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Remove key" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Remove your Anthropic key?" })).getByRole("button", { name: "Remove key" }));
    await waitFor(() => expect(bridge.payloads("cloud", "disconnect")).toHaveLength(1));
  });

  it("shows the Claude group under the profile controls", async () => {
    await show("ai-engine", "AI Engine", { "engine.getProfile": CLOUD_PROFILE, "cloud.getState": { enabled: false, configured: false, keyHint: null, model: "claude-sonnet-5-5", models: CLOUD_MODELS, gateway: null } });
    const apply = await screen.findByRole("button", { name: "Apply" });
    const claude = await screen.findByRole("heading", { level: 2, name: "Claude" });
    expect(apply.compareDocumentPosition(claude) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
  });
});
