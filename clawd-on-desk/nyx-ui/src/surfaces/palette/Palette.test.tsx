import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { NyxBridge } from "@/lib/bridge";
import Palette from "./Palette";
import { allActions } from "./registry";
import type { PaletteAction } from "./types";

// cmdk measures and scrolls; jsdom has neither.
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});

const act1 = (id: string, title: string, extra: Partial<PaletteAction> = {}): PaletteAction => ({
  id,
  title,
  section: "Actions",
  keywords: [],
  invoke: { domain: "chat", method: "open" },
  ...extra,
});

const LIST: PaletteAction[] = [
  act1("voice.start", "Start voice conversation", { keywords: ["voice", "talk"], invoke: { domain: "chat", method: "startVoice" } }),
  act1("screen.explain", "Explain screen selection", { keywords: ["screen", "snip"], invoke: { domain: "palette", method: "explainSnip" } }),
  act1("memory.remember", "Remember something", {
    keywords: ["memory"],
    invoke: { domain: "memory", method: "add", payload: { category: "general" } },
    input: { placeholder: "What should Nyx remember?" },
  }),
  act1("settings.open", "Open settings", { keywords: ["preferences"], invoke: { domain: "palette", method: "openSettings" } }),
];

type Answers = Record<string, (payload: unknown) => unknown>;

function setup(answers: Answers = {}, stored: string | null = null) {
  const invoke = vi.fn(async (domain: string, method: string, payload?: unknown) => {
    const answer = answers[domain + "." + method];
    return answer ? answer(payload) : undefined;
  });
  const listeners: Record<string, () => void> = {};
  const on = vi.fn((domain: string, event: string, cb: () => void) => {
    listeners[domain + ":" + event] = cb;
    return () => {
      delete listeners[domain + ":" + event];
    };
  });
  const bridge = { invoke, on, surface: "palette" } as unknown as NyxBridge;
  const storage = { getItem: vi.fn(() => stored), setItem: vi.fn() };
  return { bridge, invoke, listeners, storage };
}

const calledMethods = (invoke: ReturnType<typeof vi.fn>) => invoke.mock.calls.map((c) => c[0] + "." + c[1]);
const input = () => screen.getByRole("combobox");

describe("Palette", () => {
  it("tells the host it is ready when it mounts", async () => {
    const { bridge, invoke, storage } = setup();
    render(<Palette bridge={bridge} actions={LIST} storage={storage} />);
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("palette", "ready", undefined));
  });

  it("asks for a question or an action", () => {
    const { bridge, storage } = setup();
    render(<Palette bridge={bridge} actions={LIST} storage={storage} />);
    expect(screen.getByPlaceholderText("Ask Nyx or search actions\u2026")).toBeInTheDocument();
  });

  it("lists every action under Actions, with the key hints underneath", () => {
    const { bridge, storage } = setup();
    render(<Palette bridge={bridge} actions={LIST} storage={storage} />);
    expect(screen.getByText("Actions")).toBeInTheDocument();
    for (const title of ["Start voice conversation", "Explain screen selection", "Remember something", "Open settings"]) expect(screen.getByText(title)).toBeInTheDocument();
    expect(screen.queryByText("Recent")).not.toBeInTheDocument();
    expect(screen.getByText("Navigate")).toBeInTheDocument();
    expect(screen.getByText("Close")).toBeInTheDocument();
  });

  it("shows stored recents under Recent, above Actions, and not a second time under Actions", () => {
    const { bridge, storage } = setup({}, JSON.stringify(["screen.explain", "gone.id"]));
    render(<Palette bridge={bridge} actions={LIST} storage={storage} />);
    const recent = screen.getByText("Recent");
    const actions = screen.getByText("Actions");
    expect(recent.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText("Explain screen selection")).toHaveLength(1);
    const items = screen.getAllByRole("option").map((el) => el.textContent);
    expect(items[0]).toContain("Explain screen selection");
    expect(items).toHaveLength(LIST.length);
  });

  it("finds an action by its keywords with the real action files", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup();
    render(<Palette bridge={bridge} actions={allActions} storage={storage} />);
    await user.type(input(), "snip");
    const items = screen.getAllByRole("option");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent("Explain screen selection");
  });

  it("runs the selected row on Enter and the next one after ArrowDown", async () => {
    const user = userEvent.setup();
    const { bridge, invoke, storage } = setup();
    render(<Palette bridge={bridge} actions={LIST} storage={storage} />);
    await user.keyboard("{ArrowDown}{Enter}");
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("palette", "explainSnip", undefined));
  });

  it("starts voice, then hides the palette, and remembers the choice", async () => {
    const user = userEvent.setup();
    const { bridge, invoke, storage } = setup();
    render(<Palette bridge={bridge} actions={LIST} storage={storage} />);
    await user.click(screen.getByText("Start voice conversation"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("palette", "hide", undefined));
    expect(invoke).toHaveBeenCalledWith("chat", "startVoice", undefined);
    expect(calledMethods(invoke).filter((m) => m !== "palette.ready")).toEqual(["chat.startVoice", "palette.hide"]);
    expect(storage.setItem).toHaveBeenCalledWith("nyx.palette.recents", '["voice.start"]');
  });

  it("collects a line for an action that needs one, then merges it into the payload", async () => {
    const user = userEvent.setup();
    const { bridge, invoke, storage } = setup();
    render(<Palette bridge={bridge} actions={LIST} storage={storage} />);
    await user.click(screen.getByText("Remember something"));
    expect(screen.queryByText("Open settings")).not.toBeInTheDocument();
    const field = screen.getByPlaceholderText("What should Nyx remember?");
    await user.type(field, "tea{Enter}");
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("memory", "add", { category: "general", text: "tea" }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("palette", "hide", undefined));
  });

  it("goes back to the list when an input action answers with a message, so the same line cannot be sent twice", async () => {
    const user = userEvent.setup();
    const { bridge, invoke, storage } = setup({ "memory.add": () => ({ message: "Saved, but nothing will remind you." }) });
    render(<Palette bridge={bridge} actions={LIST} storage={storage} />);
    await user.click(screen.getByText("Remember something"));
    await user.type(screen.getByPlaceholderText("What should Nyx remember?"), "tea{Enter}");
    expect(await screen.findByRole("status")).toHaveTextContent("Saved, but nothing will remind you.");
    expect(screen.queryByPlaceholderText("What should Nyx remember?")).not.toBeInTheDocument();
    expect(input()).toHaveValue("");
    expect(input()).toHaveFocus();
    expect(invoke.mock.calls.filter((c) => c[0] === "memory")).toHaveLength(1);
    expect(calledMethods(invoke)).not.toContain("palette.hide");
  });

  it("keeps the line focused while the action runs: it is read-only, not disabled, so Escape still reaches the palette", async () => {
    const user = userEvent.setup();
    let finish: (value: unknown) => void = () => {};
    const { bridge, invoke, storage } = setup({ "memory.add": () => new Promise((resolve) => { finish = resolve; }) });
    render(<Palette bridge={bridge} actions={LIST} storage={storage} />);
    await user.click(screen.getByText("Remember something"));
    const field = screen.getByPlaceholderText("What should Nyx remember?");
    await user.type(field, "tea{Enter}");
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("memory", "add", { category: "general", text: "tea" }));
    expect(field).not.toBeDisabled();
    expect(field).toHaveAttribute("readonly");
    expect(field).toHaveFocus();
    await act(async () => finish(undefined));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("palette", "hide", undefined));
  });

  it("ignores an empty line in input mode", async () => {
    const user = userEvent.setup();
    const { bridge, invoke, storage } = setup();
    render(<Palette bridge={bridge} actions={LIST} storage={storage} />);
    await user.click(screen.getByText("Remember something"));
    await user.type(screen.getByPlaceholderText("What should Nyx remember?"), "   {Enter}");
    expect(invoke.mock.calls.filter((c) => c[0] === "memory")).toHaveLength(0);
  });

  it("Escape in input mode goes back to the list; Escape in the list hides the palette and the window stays", async () => {
    const user = userEvent.setup();
    const { bridge, invoke, storage } = setup();
    const defaults: boolean[] = [];
    const listener = (event: KeyboardEvent) => defaults.push(event.defaultPrevented);
    window.addEventListener("keydown", listener);
    render(<Palette bridge={bridge} actions={LIST} storage={storage} />);
    await user.click(screen.getByText("Remember something"));
    await user.keyboard("{Escape}");
    expect(screen.getByText("Open settings")).toBeInTheDocument();
    expect(calledMethods(invoke)).not.toContain("palette.hide");

    await user.keyboard("{Escape}");
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("palette", "hide", undefined));
    window.removeEventListener("keydown", listener);
    expect(defaults).toEqual([true, true]);
  });

  it("shows a rejection in an alert and stays open", async () => {
    const user = userEvent.setup();
    const { bridge, invoke, storage } = setup({ "chat.startVoice": () => Promise.reject(new Error("Microphone is busy")) });
    render(<Palette bridge={bridge} actions={LIST} storage={storage} />);
    await user.click(screen.getByText("Start voice conversation"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Microphone is busy");
    expect(calledMethods(invoke)).not.toContain("palette.hide");
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(screen.getByText("Open settings")).toBeInTheDocument();
  });

  it("shows a { message } answer as a status and stays open", async () => {
    const user = userEvent.setup();
    const { bridge, invoke, storage } = setup({ "palette.explainSnip": () => ({ message: "No readable text found in the copied snip." }) });
    render(<Palette bridge={bridge} actions={LIST} storage={storage} />);
    await user.click(screen.getByText("Explain screen selection"));
    expect(await screen.findByRole("status")).toHaveTextContent("No readable text found in the copied snip.");
    expect(calledMethods(invoke)).not.toContain("palette.hide");
  });

  it("follows a { next } answer once, then hides", async () => {
    const user = userEvent.setup();
    const { bridge, invoke, storage } = setup({
      "palette.explainSnip": () => ({ next: { domain: "chat", method: "ask", payload: { source: "snip", text: "Explain this" } } }),
    });
    render(<Palette bridge={bridge} actions={LIST} storage={storage} />);
    await user.click(screen.getByText("Explain screen selection"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("palette", "hide", undefined));
    expect(calledMethods(invoke).filter((m) => m !== "palette.ready")).toEqual(["palette.explainSnip", "chat.ask", "palette.hide"]);
    expect(invoke).toHaveBeenCalledWith("chat", "ask", { source: "snip", text: "Explain this" });
  });

  it("offers to ask Nyx when no action matches", async () => {
    const user = userEvent.setup();
    const { bridge, invoke, storage } = setup();
    render(<Palette bridge={bridge} actions={LIST} storage={storage} />);
    await user.type(input(), "what is a mutex");
    expect(screen.getByRole("option")).toHaveTextContent("Ask Nyx");
    expect(screen.getByRole("option")).toHaveTextContent("what is a mutex");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("chat", "ask", { text: "what is a mutex", source: "palette" }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("palette", "hide", undefined));
  });

  it("does not offer Ask Nyx while an action matches", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup();
    render(<Palette bridge={bridge} actions={LIST} storage={storage} />);
    await user.type(input(), "voice");
    expect(screen.queryByText(/^Ask Nyx/)).not.toBeInTheDocument();
  });

  it("clears the query and the input mode when a kept-alive palette is shown again, and reports ready", async () => {
    const user = userEvent.setup();
    const { bridge, invoke, listeners, storage } = setup();
    render(<Palette bridge={bridge} actions={LIST} storage={storage} />);
    await user.type(input(), "voice");
    expect(input()).toHaveValue("voice");
    await act(async () => listeners["palette:shown"]());
    expect(input()).toHaveValue("");
    await user.click(screen.getByText("Remember something"));
    await act(async () => listeners["palette:shown"]());
    expect(screen.getByText("Open settings")).toBeInTheDocument();
    expect(invoke.mock.calls.filter((c) => c[1] === "ready")).toHaveLength(3);
  });

  it("stops listening when it unmounts", () => {
    const { bridge, listeners, storage } = setup();
    const view = render(<Palette bridge={bridge} actions={LIST} storage={storage} />);
    expect(listeners["palette:shown"]).toBeDefined();
    view.unmount();
    expect(listeners["palette:shown"]).toBeUndefined();
  });

  it("says so when there are no actions at all", () => {
    const { bridge, storage } = setup();
    render(<Palette bridge={bridge} actions={[]} storage={storage} />);
    expect(screen.getByText("No actions yet")).toBeInTheDocument();
  });

  it("clicking an action behaves like Enter on it", async () => {
    const { bridge, invoke, storage } = setup();
    render(<Palette bridge={bridge} actions={LIST} storage={storage} />);
    fireEvent.click(screen.getByText("Open settings"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("palette", "openSettings", undefined));
  });
});
