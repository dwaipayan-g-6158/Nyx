import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createT } from "@/i18n";
import type { CloudResult, CloudState, ConnectResult } from "@/lib/bridge/cloud";
import { fakeBridge } from "@/lib/fake-bridge";
import "@/lib/test-dom";
import { blockingFindings, formatFindings, runAxe } from "@/test/a11y";
import { CloudGroup } from "./CloudGroup";

const MODELS = [
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5" },
  { id: "claude-opus-5-5", label: "Claude Opus 5.5" },
  { id: "claude-fable-5-2", label: "Claude Fable 5.2" },
];
const READY = { state: "ready", reason: null, retryInS: 0 } as const;
const OFF = { state: "off", reason: null, retryInS: 0 } as const;
const DISCONNECTED: CloudState = { enabled: false, configured: false, keyHint: null, model: "claude-sonnet-5-5", models: MODELS, gateway: OFF };
const CONNECTED: CloudState = { enabled: true, configured: true, keyHint: "ab12", model: "claude-sonnet-5-5", models: MODELS, gateway: READY };
const KEY = "sk-ant-api03-SECRETSECRET-ab12";

// A host that keeps one state and changes it the way src/nyx-ui-cloud.js does.
function fakeHost(initial: CloudState, over: Record<string, unknown> = {}) {
  let state = initial;
  return {
    "cloud.getState": () => ({ ...state }),
    "cloud.refresh": () => ({ ...state }),
    "cloud.connect": (p: unknown): ConnectResult => {
      const apiKey = (p as { apiKey: string }).apiKey;
      state = { ...CONNECTED, keyHint: apiKey.slice(-4), enabled: state.configured ? state.enabled : true };
      return { ok: true, models: MODELS };
    },
    "cloud.disconnect": (): CloudResult => {
      state = { ...DISCONNECTED };
      return { ok: true };
    },
    "cloud.setModel": (p: unknown): CloudResult => {
      state = { ...state, model: (p as { model: string }).model };
      return { ok: true };
    },
    "cloud.setEnabled": (p: unknown): CloudResult => {
      const enabled = (p as { enabled: boolean }).enabled;
      state = { ...state, enabled, gateway: enabled ? READY : OFF };
      return { ok: true };
    },
    ...over,
  };
}

function mount(answers: Record<string, unknown>) {
  const bridge = fakeBridge(answers);
  const onSettingsChanged = vi.fn();
  const view = render(<CloudGroup bridge={bridge} t={createT("en")} onSettingsChanged={onSettingsChanged} />);
  return { bridge, onSettingsChanged, view, user: userEvent.setup() };
}

const keyField = () => screen.getByLabelText("Anthropic API key") as HTMLInputElement;

type User = ReturnType<typeof userEvent.setup>;

// A host whose disconnect stays open until finish() is called, and then removes the key.
function holdDisconnect() {
  let state = CONNECTED;
  let release: () => void = () => {};
  const answers = fakeHost(CONNECTED, {
    "cloud.getState": () => state,
    "cloud.disconnect": () => new Promise<CloudResult>((resolve) => {
      release = () => { state = DISCONNECTED; resolve({ ok: true }); };
    }),
  });
  return { answers, finish: () => release() };
}
const REMOVE_BODY = "Nyx cannot show this key again. Remove it only if you have it saved somewhere else. To stop using Claude without losing the key, use the switch instead.";

// Clicks Remove key and returns the confirmation dialog it opens.
async function askToRemove(user: User) {
  await user.click(await screen.findByRole("button", { name: "Remove key" }));
  return screen.findByRole("dialog", { name: "Remove your Anthropic key?" });
}

describe("CloudGroup without a key", () => {
  it("says what leaves the PC, takes the key in a password field and keeps Connect off while it is empty", async () => {
    const { user } = mount(fakeHost(DISCONNECTED));
    const sent = await screen.findByText(/are sent to Anthropic/);
    for (const clause of [
      "chat messages and the conversation so far",
      "Nyx's personality instructions (a Custom persona is text you wrote)",
      "the memories Nyx recalls for them",
      "the end of your last chat (up to 12 messages) when Recall recent chats is on",
      "text you ask Nyx to summarize, explain or rewrite (files dropped on the pet, screen text)",
    ]) expect(sent).toHaveTextContent(clause);
    expect(screen.getByText(/Call briefs, pet narration and the classic chat window stay on this PC/)).toBeInTheDocument();
    expect(keyField()).toHaveAttribute("type", "password");
    expect(screen.getByRole("button", { name: "Connect" })).toBeDisabled();
    await user.type(keyField(), "   ");
    expect(screen.getByRole("button", { name: "Connect" })).toBeDisabled();
    await user.type(keyField(), "x");
    expect(screen.getByRole("button", { name: "Connect" })).toBeEnabled();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("Connect sends the trimmed key, clears the field, never puts the key in the DOM and shows the new state", async () => {
    const { bridge, user, onSettingsChanged } = mount(fakeHost(DISCONNECTED));
    await user.type(await screen.findByLabelText("Anthropic API key"), "  " + KEY + "  ");
    await user.click(screen.getByRole("button", { name: "Connect" }));
    expect(await screen.findByText("Key ending in ab12")).toBeInTheDocument();
    expect(bridge.payloads("cloud", "connect")).toEqual([{ apiKey: KEY }]);
    expect(screen.getByRole("switch", { name: "Ask Claude first" })).toBeChecked();
    expect(document.body.innerHTML).not.toContain("SECRETSECRET");
    expect(screen.queryByDisplayValue(KEY)).toBeNull();
    expect(onSettingsChanged).toHaveBeenCalled();
  });

  it("clears the field after a successful Connect even when the group still shows no key", async () => {
    const { user } = mount(fakeHost(DISCONNECTED, { "cloud.connect": { ok: true, models: MODELS } }));
    await user.type(await screen.findByLabelText("Anthropic API key"), KEY);
    await user.click(screen.getByRole("button", { name: "Connect" }));
    await waitFor(() => expect(keyField().value).toBe(""));
    expect(document.body.innerHTML).not.toContain("SECRETSECRET");
    expect(screen.getByRole("button", { name: "Connect" })).toBeDisabled();
  });

  it("shows the host's message under the field for a refusal, adds a hint for a rejected key and keeps what was typed", async () => {
    const refusal = { ok: false, code: "auth", message: "Anthropic rejected the API key." };
    const { user } = mount(fakeHost(DISCONNECTED, { "cloud.connect": refusal }));
    await user.type(await screen.findByLabelText("Anthropic API key"), KEY);
    await user.click(screen.getByRole("button", { name: "Connect" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Anthropic rejected the API key.");
    expect(alert).toHaveTextContent("Check that you copied the whole key");
    expect(keyField().value).toBe(KEY);
    expect(screen.getByRole("button", { name: "Connect" })).toBeEnabled();
  });

  it.each([
    ["timeout", "Anthropic did not answer in time."],
    ["gateway", "Nyx's engine could not check the key just now. Wait a moment, or restart Nyx, and try again."],
    ["storage", "Secure storage is not available on this PC, so the key cannot be saved."],
    ["invalid", "Enter your Anthropic API key."],
  ])("shows the host's message for the %s code", async (code, message) => {
    const { user } = mount(fakeHost(DISCONNECTED, { "cloud.connect": { ok: false, code, message } }));
    await user.type(await screen.findByLabelText("Anthropic API key"), KEY);
    await user.click(screen.getByRole("button", { name: "Connect" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByRole("alert")).not.toHaveTextContent("Check that you copied");
  });

  it("answers a rejected call with fixed text, never the error's own", async () => {
    const { user } = mount(fakeHost(DISCONNECTED, { "cloud.connect": () => { throw new Error("boom " + KEY); } }));
    await user.type(await screen.findByLabelText("Anthropic API key"), KEY);
    await user.click(screen.getByRole("button", { name: "Connect" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The key could not be checked. Try again.");
    expect(document.body.innerHTML).not.toContain("SECRETSECRET");
  });

  it("disables the field and the button while the key is being checked", async () => {
    let finish: (v: ConnectResult) => void = () => {};
    const { user } = mount(fakeHost(DISCONNECTED, { "cloud.connect": () => new Promise<ConnectResult>((resolve) => { finish = resolve; }) }));
    await user.type(await screen.findByLabelText("Anthropic API key"), KEY);
    await user.click(screen.getByRole("button", { name: "Connect" }));
    expect(screen.getByRole("button", { name: "Checking\u2026" })).toBeDisabled();
    expect(keyField()).toBeDisabled();
    finish({ ok: true, models: MODELS });
    await screen.findByRole("button", { name: "Connect" });
  });

  it("shows the connected state when the key was saved but Claude could not be switched on, with the host's message", async () => {
    const partial = { ok: false, code: "storage", message: "The key was saved, but Claude could not be switched on. Use the switch in Settings." };
    let state = DISCONNECTED;
    const { user } = mount(fakeHost(DISCONNECTED, {
      "cloud.getState": () => state,
      "cloud.connect": () => { state = { ...CONNECTED, enabled: false, gateway: OFF }; return partial; },
    }));
    await user.type(await screen.findByLabelText("Anthropic API key"), KEY);
    await user.click(screen.getByRole("button", { name: "Connect" }));
    expect(await screen.findByText("Key ending in ab12")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(partial.message);
    expect(screen.getByRole("switch", { name: "Ask Claude first" })).not.toBeChecked();
    expect(document.body.innerHTML).not.toContain("SECRETSECRET");
  });

  it("makes no refresh call", async () => {
    const { bridge } = mount(fakeHost(DISCONNECTED));
    await screen.findByLabelText("Anthropic API key");
    expect(bridge.payloads("cloud", "refresh")).toHaveLength(0);
  });
});

describe("CloudGroup with a key", () => {
  it("shows the key's last four characters, Remove key, the switch and the host's models", async () => {
    const { user } = mount(fakeHost(CONNECTED));
    expect(await screen.findByText("Key ending in ab12")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove key" })).toBeEnabled();
    expect(screen.getByRole("switch", { name: "Ask Claude first" })).toBeChecked();
    expect(screen.queryByLabelText("Anthropic API key")).toBeNull();
    const select = screen.getByRole("combobox", { name: "Model" });
    expect(select).toHaveTextContent("Claude Sonnet 5.5");
    await user.click(select);
    const options = await screen.findAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(MODELS.map((m) => m.label));
  });

  it("calls refresh once on mount and shows what it answers", async () => {
    const { bridge } = mount(fakeHost(CONNECTED, { "cloud.refresh": { ...CONNECTED, keyHint: "zz99", models: MODELS.slice(0, 2) } }));
    expect(await screen.findByText("Key ending in zz99")).toBeInTheDocument();
    expect(bridge.payloads("cloud", "refresh")).toHaveLength(1);
  });

  it("keeps the state it has when refresh answers nothing usable or fails", async () => {
    for (const refresh of [undefined, () => { throw new Error("gateway down"); }]) {
      const { bridge, view } = mount(fakeHost(CONNECTED, { "cloud.refresh": refresh }));
      expect(await screen.findByText("Key ending in ab12")).toBeInTheDocument();
      await waitFor(() => expect(bridge.payloads("cloud", "refresh")).toHaveLength(1));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(screen.getByText("Key ending in ab12")).toBeInTheDocument();
      expect(screen.queryByRole("alert")).toBeNull();
      view.unmount();
    }
  });

  it("choosing a model calls setModel and the select follows the host", async () => {
    const { bridge, user, onSettingsChanged } = mount(fakeHost(CONNECTED));
    await user.click(await screen.findByRole("combobox", { name: "Model" }));
    await user.click(await screen.findByRole("option", { name: "Claude Opus 5.5" }));
    await waitFor(() => expect(bridge.payloads("cloud", "setModel")).toEqual([{ model: "claude-opus-5-5" }]));
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Model" })).toHaveTextContent("Claude Opus 5.5"));
    expect(onSettingsChanged).toHaveBeenCalled();
  });

  it("the switch calls setEnabled and follows the host", async () => {
    const { bridge, user } = mount(fakeHost(CONNECTED));
    await user.click(await screen.findByRole("switch", { name: "Ask Claude first" }));
    await waitFor(() => expect(bridge.payloads("cloud", "setEnabled")).toEqual([{ enabled: false }]));
    await waitFor(() => expect(screen.getByRole("switch", { name: "Ask Claude first" })).not.toBeChecked());
    await user.click(screen.getByRole("switch", { name: "Ask Claude first" }));
    await waitFor(() => expect(bridge.payloads("cloud", "setEnabled")).toEqual([{ enabled: false }, { enabled: true }]));
  });

  it("confirming the removal calls disconnect, closes the dialog and goes back to the key field", async () => {
    const { bridge, user, onSettingsChanged } = mount(fakeHost(CONNECTED));
    const dialog = await askToRemove(user);
    await user.click(within(dialog).getByRole("button", { name: "Remove key" }));
    expect(await screen.findByLabelText("Anthropic API key")).toBeInTheDocument();
    expect(bridge.payloads("cloud", "disconnect")).toHaveLength(1);
    expect(screen.queryByText(/Key ending in/)).toBeNull();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(onSettingsChanged).toHaveBeenCalled();
  });

  it("a refused change shows the host's message and the controls show what the host still has", async () => {
    const { user } = mount(fakeHost(CONNECTED, { "cloud.setEnabled": { ok: false, code: "storage", message: "The setting could not be saved." } }));
    await user.click(await screen.findByRole("switch", { name: "Ask Claude first" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The setting could not be saved.");
    expect(screen.getByRole("switch", { name: "Ask Claude first" })).toBeChecked();
  });

  it("a removal that fails after the key is gone shows the message and the state read afterwards", async () => {
    let state = CONNECTED;
    const { user } = mount(fakeHost(CONNECTED, {
      "cloud.getState": () => state,
      "cloud.disconnect": () => { state = DISCONNECTED; return { ok: false, code: "storage", message: "The key was removed, but the setting could not be saved." }; },
    }));
    const dialog = await askToRemove(user);
    await user.click(within(dialog).getByRole("button", { name: "Remove key" }));
    expect(await screen.findByLabelText("Anthropic API key")).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent("The key was removed, but the setting could not be saved.");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("a refused removal closes the dialog, keeps the key and shows the host's message", async () => {
    const { user, bridge } = mount(fakeHost(CONNECTED, { "cloud.disconnect": { ok: false, code: "storage", message: "The key could not be removed." } }));
    const dialog = await askToRemove(user);
    await user.click(within(dialog).getByRole("button", { name: "Remove key" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The key could not be removed.");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("Key ending in ab12")).toBeInTheDocument();
    expect(bridge.payloads("cloud", "disconnect")).toHaveLength(1);
  });

  it("a rejected call shows fixed text and keeps the controls", async () => {
    const { user } = mount(fakeHost(CONNECTED, { "cloud.setModel": () => { throw new Error("no such domain"); } }));
    await user.click(await screen.findByRole("combobox", { name: "Model" }));
    await user.click(await screen.findByRole("option", { name: "Claude Haiku 5.5" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The change could not be made. Try again.");
    expect(screen.getByRole("combobox", { name: "Model" })).toHaveTextContent("Claude Sonnet 5.5");
  });
});

describe("CloudGroup Remove key confirmation", () => {
  it("opens a dialog with the warning and calls nothing yet", async () => {
    const { bridge, user } = mount(fakeHost(CONNECTED));
    const dialog = await askToRemove(user);
    expect(within(dialog).getByText(REMOVE_BODY)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Keep key" })).toBeEnabled();
    expect(within(dialog).getByRole("button", { name: "Remove key" })).toBeEnabled();
    expect(bridge.payloads("cloud", "disconnect")).toHaveLength(0);
  });

  it("puts the first focus on Keep key, not on the destructive button", async () => {
    const { user } = mount(fakeHost(CONNECTED));
    const dialog = await askToRemove(user);
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Keep key" })).toHaveFocus());
  });

  it.each([
    ["Keep key", async (user: User, dialog: HTMLElement) => { await user.click(within(dialog).getByRole("button", { name: "Keep key" })); }],
    ["Escape", async (user: User) => { await user.keyboard("{Escape}"); }],
    ["a click outside the dialog", async (user: User) => { await user.click(document.querySelector('[data-slot="dialog-overlay"]') as HTMLElement); }],
  ])("%s closes it, keeps the key and never calls disconnect", async (_name, dismiss) => {
    const { bridge, user, onSettingsChanged } = mount(fakeHost(CONNECTED));
    const dialog = await askToRemove(user);
    await dismiss(user, dialog);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("Key ending in ab12")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove key" })).toBeEnabled();
    expect(bridge.payloads("cloud", "disconnect")).toHaveLength(0);
    expect(onSettingsChanged).not.toHaveBeenCalled();
  });

  it("calls disconnect once when Remove key in the dialog is clicked twice at once", async () => {
    const { answers, finish } = holdDisconnect();
    const { bridge, user } = mount(answers);
    const dialog = await askToRemove(user);
    const confirm = within(dialog).getByRole("button", { name: "Remove key" });
    // Two clicks in the same task, before React can re-render the button as disabled.
    confirm.click();
    confirm.click();
    await waitFor(() => expect(bridge.payloads("cloud", "disconnect")).toHaveLength(1));
    // The second click must not close the dialog under the call that is still running.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.getByRole("dialog", { name: "Remove your Anthropic key?" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Keep key" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Remove key" })).toBeDisabled();
    await user.dblClick(confirm);
    finish();
    expect(await screen.findByLabelText("Anthropic API key")).toBeInTheDocument();
    expect(bridge.payloads("cloud", "disconnect")).toHaveLength(1);
  });

  it("cannot be dismissed in the same task as the confirming click (Escape, Keep key)", async () => {
    const { answers, finish } = holdDisconnect();
    const { bridge, user } = mount(answers);
    const dialog = await askToRemove(user);
    within(dialog).getByRole("button", { name: "Remove key" }).click();
    within(dialog).getByRole("button", { name: "Keep key" }).click();
    dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await waitFor(() => expect(bridge.payloads("cloud", "disconnect")).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.getByRole("dialog", { name: "Remove your Anthropic key?" })).toBeInTheDocument();
    finish();
    expect(await screen.findByLabelText("Anthropic API key")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("cannot be dismissed while disconnect is in flight, and closes when it ends", async () => {
    const { answers, finish } = holdDisconnect();
    const { bridge, user } = mount(answers);
    const dialog = await askToRemove(user);
    await user.click(within(dialog).getByRole("button", { name: "Remove key" }));
    await waitFor(() => expect(bridge.payloads("cloud", "disconnect")).toHaveLength(1));
    expect(within(dialog).getByRole("button", { name: "Keep key" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Remove key" })).toBeDisabled();
    await user.keyboard("{Escape}");
    await user.click(document.querySelector('[data-slot="dialog-overlay"]') as HTMLElement);
    expect(screen.getByRole("dialog", { name: "Remove your Anthropic key?" })).toBeInTheDocument();
    finish();
    expect(await screen.findByLabelText("Anthropic API key")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(bridge.payloads("cloud", "disconnect")).toHaveLength(1);
  });

  it("has no serious axe violations with the dialog open", async () => {
    const { user } = mount(fakeHost(CONNECTED));
    await askToRemove(user);
    const findings = await runAxe(document.body);
    expect(blockingFindings(findings), formatFindings(blockingFindings(findings))).toEqual([]);
  });
});

describe("CloudGroup status line", () => {
  it("says Ready for a gateway that is ready", async () => {
    mount(fakeHost(CONNECTED));
    expect(await screen.findByText("Ready")).toBeInTheDocument();
  });

  it("says the local model is in use while the gateway is in a cooldown", async () => {
    mount(fakeHost({ ...CONNECTED, gateway: { state: "cooldown", reason: "network", retryInS: 22 } }));
    expect(await screen.findByText("Using the local model for now: Claude is unreachable")).toBeInTheDocument();
    expect(screen.queryByText("Ready")).toBeNull();
  });

  it.each([
    ["rate_limit", "Using the local model for now: Anthropic is rate limiting this key"],
    ["overloaded", "Using the local model for now: Claude is overloaded"],
    ["server", "Using the local model for now: Anthropic had a server error"],
    ["timeout", "Using the local model for now: Claude is unreachable"],
    [null, "Using the local model for now: Claude is unreachable"],
  ])("names the cooldown reason %s", async (reason, text) => {
    mount(fakeHost({ ...CONNECTED, gateway: { state: "cooldown", reason, retryInS: 5 } }));
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it.each([
    ["invalid_key", /Claude rejected the key/],
    ["billing", /billing problem/],
    ["bad_model", /cannot use the chosen model/],
    ["unavailable", /not available in this build/],
  ])("explains the %s state", async (state, text) => {
    mount(fakeHost({ ...CONNECTED, gateway: { state, reason: null, retryInS: 0 } as CloudState["gateway"] }));
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByText("Ready")).toBeNull();
  });

  it.each([
    ["no gateway status", null],
    ["a gateway that is off", OFF],
    ["a gateway without a key", { state: "unconfigured", reason: null, retryInS: 0 }],
    ["a state nyx-ui does not know", { state: "something-new", reason: null, retryInS: 0 }],
  ])("is neutral, not Ready, for %s while the switch is on", async (_name, gateway) => {
    mount(fakeHost({ ...CONNECTED, gateway: gateway as CloudState["gateway"] }));
    expect(await screen.findByText("Claude status is unavailable. Restart Nyx if this stays.")).toBeInTheDocument();
    expect(screen.queryByText("Ready")).toBeNull();
  });

  it("says Claude is off, not that something failed, while the switch is off", async () => {
    mount(fakeHost({ ...CONNECTED, enabled: false, gateway: OFF }));
    expect(await screen.findByText("Off. Nyx answers with the local model.")).toBeInTheDocument();
    expect(screen.queryByText(/unavailable|Restart Nyx/)).toBeNull();
  });
});

describe("CloudGroup when the host does not answer", () => {
  it("explains it for an empty answer and for a rejection, and never throws", async () => {
    for (const answers of [{}, { "cloud.getState": () => { throw new Error("no such domain") } }]) {
      const { view } = mount(answers);
      expect(await screen.findByRole("alert")).toHaveTextContent("Claude settings could not be loaded.");
      expect(screen.queryByLabelText("Anthropic API key")).toBeNull();
      view.unmount();
    }
  });
});

describe("CloudGroup accessibility", () => {
  it.each([
    ["without a key", DISCONNECTED],
    ["with a key", CONNECTED],
    ["in a cooldown", { ...CONNECTED, gateway: { state: "cooldown", reason: "network", retryInS: 9 } } as CloudState],
  ])("has no serious axe violations %s", async (_name, state) => {
    const { view } = mount(fakeHost(state));
    await screen.findByRole("heading", { name: "Claude" });
    await screen.findByText(state.configured ? /Key ending in/ : "Anthropic API key");
    const findings = await runAxe(view.container);
    expect(blockingFindings(findings), formatFindings(blockingFindings(findings))).toEqual([]);
  });
});
