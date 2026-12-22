import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { fakeBridge, type Answer } from "@/lib/fake-bridge";
import Radial from "./Radial";
import { RADIAL_ITEMS } from "./items";

const MORE = [
  { id: "mini", label: "Mini Mode", enabled: true },
  { id: "dnd", label: "Sleep (Do Not Disturb)", enabled: true },
  { id: "hide", label: "Hide Pet", enabled: false },
  {
    id: "display",
    label: "Send to Display",
    enabled: true,
    children: [
      { id: "display:0", label: "Display 1 (primary)", enabled: false },
      { id: "display:1", label: "Display 2", enabled: true },
    ],
  },
  { id: "login", label: "Start on Login", enabled: true, checked: true },
  { id: "dashboard", label: "Open Dashboard", enabled: true },
  { id: "quit", label: "Quit", enabled: true },
];

const NAMES = ["Voice", "Screen", "Reminders", "Settings", "Memory", "Document"];

function setup(answers: Record<string, Answer> = {}, stored: string | null = null) {
  const bridge = fakeBridge({ "radial.getMore": MORE, ...answers });
  const storage = { getItem: (key: string) => (key === "nyx.radial.layout" ? stored : null), setItem: (key: string, value: string) => { setItems.push([key, value]); } };
  const setItems: [string, string][] = [];
  return { bridge, storage, setItems };
}

const calls = (bridge: ReturnType<typeof fakeBridge>) => bridge.calls.map((c) => c.domain + "." + c.method);

describe("RADIAL_ITEMS", () => {
  it("run clockwise from the top: voice, screen, reminders, settings, memory, document", () => {
    expect(RADIAL_ITEMS.map((item) => item.id)).toEqual(["voice", "screen", "reminders", "settings", "memory", "document"]);
    expect(RADIAL_ITEMS.map((item) => item.label)).toEqual(NAMES);
    const invokes = Object.fromEntries(RADIAL_ITEMS.map((item) => [item.id, item.invoke]));
    expect(invokes.voice).toEqual({ domain: "chat", method: "startVoice" });
    expect(invokes.screen).toEqual({ domain: "chat", method: "snipAndOpen" });
    expect(invokes.reminders).toEqual({ domain: "app", method: "openSurface", payload: { id: "reminders" } });
    expect(invokes.settings).toEqual({ domain: "palette", method: "openSettings" });
    expect(invokes.memory).toEqual({ domain: "palette", method: "openMemory" });
    expect(invokes.document).toEqual({ domain: "palette", method: "analyseDocument" });
  });
});

describe("Radial ring", () => {
  it("is a menu of six items in order, and a labelled More pill outside the menu", () => {
    const { bridge, storage } = setup();
    render(<Radial bridge={bridge} storage={storage} />);
    const menu = screen.getByRole("menu", { name: "Nyx quick actions" });
    expect(within(menu).getAllByRole("menuitem").map((el) => el.getAttribute("aria-label") ?? el.textContent)).toEqual(NAMES);
    expect(within(menu).queryByRole("button", { name: "More" })).not.toBeInTheDocument();
    const more = screen.getByRole("button", { name: "More" });
    expect(more).toHaveTextContent("More");
    // The pill replaces the old corner toggle: the pet lands in the top-right corner of the ring window.
    expect(screen.queryByRole("button", { name: "List view" })).not.toBeInTheDocument();
  });

  it("keeps one tab stop (roving tabindex) and focuses it on mount", () => {
    const { bridge, storage } = setup();
    render(<Radial bridge={bridge} storage={storage} />);
    const items = within(screen.getByRole("menu", { name: "Nyx quick actions" })).getAllByRole("menuitem");
    expect(items.map((el) => el.getAttribute("tabindex"))).toEqual(["0", "-1", "-1", "-1", "-1", "-1"]);
    expect(items[0]).toHaveFocus();
  });

  it("ArrowRight moves Voice to Screen; ArrowLeft from Voice wraps to Document; Home and End jump", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup();
    render(<Radial bridge={bridge} storage={storage} />);
    const item = (name: string) => screen.getByRole("menuitem", { name });
    await user.keyboard("{ArrowRight}");
    expect(item("Screen")).toHaveFocus();
    expect(item("Screen")).toHaveAttribute("tabindex", "0");
    expect(item("Voice")).toHaveAttribute("tabindex", "-1");
    await user.keyboard("{Home}{ArrowLeft}");
    expect(item("Document")).toHaveFocus();
    await user.keyboard("{Home}{End}");
    expect(item("Document")).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(item("Voice")).toHaveFocus();
  });

  it("Enter on Voice starts the voice chat, then closes the surface", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup();
    render(<Radial bridge={bridge} storage={storage} />);
    await user.keyboard("{Enter}");
    await waitFor(() => expect(calls(bridge)).toContain("app.closeSurface"));
    expect(calls(bridge).filter((c) => c !== "radial.getMore")).toEqual(["chat.startVoice", "app.closeSurface"]);
    expect(bridge.payloads("chat", "startVoice")).toEqual([undefined]);
  });

  it("clicking an item does the same; Reminders opens its own window", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup();
    render(<Radial bridge={bridge} storage={storage} />);
    await user.click(screen.getByRole("menuitem", { name: "Reminders" }));
    await waitFor(() => expect(calls(bridge)).toContain("app.closeSurface"));
    expect(bridge.payloads("app", "openSurface")).toEqual([{ id: "reminders" }]);
    expect(bridge.payloads("chat", "open")).toEqual([]);
  });

  it("Escape closes the surface and does nothing else, and tells the shell it handled the key", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup();
    const defaults: boolean[] = [];
    const listener = (event: KeyboardEvent) => defaults.push(event.defaultPrevented);
    window.addEventListener("keydown", listener);
    render(<Radial bridge={bridge} storage={storage} />);
    await user.keyboard("{Escape}");
    window.removeEventListener("keydown", listener);
    await waitFor(() => expect(calls(bridge)).toContain("app.closeSurface"));
    expect(calls(bridge).filter((c) => c !== "radial.getMore")).toEqual(["app.closeSurface"]);
    expect(defaults).toEqual([true]);
  });

  it("Screen asks the host to snip and open the chat, then closes", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup();
    render(<Radial bridge={bridge} storage={storage} />);
    await user.click(screen.getByRole("menuitem", { name: "Screen" }));
    await waitFor(() => expect(calls(bridge)).toContain("app.closeSurface"));
    expect(calls(bridge).filter((c) => c !== "radial.getMore")).toEqual(["chat.snipAndOpen", "app.closeSurface"]);
  });

  it("follows a { next } answer from Screen once (the host's fallback off Windows), then closes", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup({
      "chat.snipAndOpen": () => ({ next: { domain: "chat", method: "ask", payload: { source: "snip", text: "Explain this" } } }),
    });
    render(<Radial bridge={bridge} storage={storage} />);
    await user.click(screen.getByRole("menuitem", { name: "Screen" }));
    await waitFor(() => expect(calls(bridge)).toContain("app.closeSurface"));
    expect(calls(bridge).filter((c) => c !== "radial.getMore")).toEqual(["chat.snipAndOpen", "chat.ask", "app.closeSurface"]);
    expect(bridge.payloads("chat", "ask")).toEqual([{ source: "snip", text: "Explain this" }]);
  });

  it("follows a { next } answer from Document", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup({
      "palette.analyseDocument": () => ({ next: { domain: "chat", method: "startWithDocument", payload: { paths: ["a.pdf"], action: "summarize" } } }),
    });
    render(<Radial bridge={bridge} storage={storage} />);
    await user.click(screen.getByRole("menuitem", { name: "Document" }));
    await waitFor(() => expect(bridge.payloads("chat", "startWithDocument")).toHaveLength(1));
    await waitFor(() => expect(calls(bridge)).toContain("app.closeSurface"));
  });

  it("shows a { message } answer in a status and stays open", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup({ "chat.snipAndOpen": () => ({ message: "No readable text found in the copied snip." }) });
    render(<Radial bridge={bridge} storage={storage} />);
    await user.click(screen.getByRole("menuitem", { name: "Screen" }));
    expect(await screen.findByRole("status")).toHaveTextContent("No readable text found in the copied snip.");
    expect(calls(bridge)).not.toContain("app.closeSurface");
  });

  it("shows a rejection in an alert and stays open", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup({ "chat.startVoice": () => Promise.reject(new Error("The microphone is busy")) });
    render(<Radial bridge={bridge} storage={storage} />);
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("The microphone is busy");
    expect(calls(bridge)).not.toContain("app.closeSurface");
  });

  it("has no transitions when the owner asks for reduced motion", () => {
    const { bridge, storage } = setup();
    render(<Radial bridge={bridge} storage={storage} />);
    for (const el of [...screen.getAllByRole("menuitem"), screen.getByRole("button", { name: "More" })]) {
      expect(el.className).toContain("motion-reduce:transition-none");
    }
    // The entrance animation is keyed off the same preference in radial.css, so the flag the CSS reads is on the root.
    expect(document.querySelector("[data-nyx-ring]")).not.toBeNull();
  });
});

describe("Radial list view", () => {
  it("L shows the six items and the More entries, and is kept in storage", async () => {
    const user = userEvent.setup();
    const { bridge, storage, setItems } = setup();
    render(<Radial bridge={bridge} storage={storage} />);
    await user.keyboard("l");
    expect(setItems).toContainEqual(["nyx.radial.layout", "list"]);
    for (const name of NAMES) expect(await screen.findByRole("menuitem", { name })).toBeInTheDocument();
    await screen.findByRole("menuitem", { name: "Open Dashboard" }); // the More entries come from the host, a moment after the six
    for (const name of ["Mini Mode", "Sleep (Do Not Disturb)", "Hide Pet", "Display 2", "Open Dashboard", "Quit"]) expect(screen.getByRole("menuitem", { name })).toBeInTheDocument();
    expect(screen.getByRole("menuitemcheckbox", { name: "Start on Login" })).toBeInTheDocument();
    expect(screen.getByText("Send to Display")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "More" })).not.toBeInTheDocument();
  });

  it("Ring view goes back to the ring", async () => {
    const user = userEvent.setup();
    const { bridge, storage, setItems } = setup();
    render(<Radial bridge={bridge} storage={storage} />);
    await user.keyboard("l");
    expect(await screen.findByRole("menuitem", { name: "Open Dashboard" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ring view" }));
    expect(screen.queryByRole("menuitem", { name: "Open Dashboard" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "More" })).toBeInTheDocument();
    expect(setItems.map((s) => s[1])).toEqual(["list", "ring"]);
  });

  it("is restored from storage on the next open", async () => {
    const { bridge, storage } = setup({}, "list");
    render(<Radial bridge={bridge} storage={storage} />);
    expect(await screen.findByRole("menuitem", { name: "Quit" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Voice" })).toHaveFocus();
  });

  it("ignores a stored value it does not know", () => {
    const { bridge, storage } = setup({}, "spiral");
    render(<Radial bridge={bridge} storage={storage} />);
    expect(screen.getByRole("button", { name: "More" })).toBeInTheDocument();
  });

  it("the More pill shows the list without changing the saved layout, focused on the first More entry", async () => {
    const user = userEvent.setup();
    const { bridge, storage, setItems } = setup();
    render(<Radial bridge={bridge} storage={storage} />);
    await user.click(screen.getByRole("button", { name: "More" }));
    expect(await screen.findByRole("menuitem", { name: "Mini Mode" })).toHaveFocus();
    expect(setItems).toEqual([]);
  });

  it("the arrow keys walk the rows, past the six items into the More entries", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup({}, "list");
    render(<Radial bridge={bridge} storage={storage} />);
    await screen.findByRole("menuitem", { name: "Quit" });
    await user.keyboard("{ArrowUp}");
    expect(screen.getByRole("menuitem", { name: "Quit" })).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Voice" })).toHaveFocus();
    await user.keyboard("{ArrowDown}".repeat(6));
    expect(screen.getByRole("menuitem", { name: "Mini Mode" })).toHaveFocus();
  });

  it("marks a checked entry with aria-checked", async () => {
    const { bridge, storage } = setup({}, "list");
    render(<Radial bridge={bridge} storage={storage} />);
    expect(await screen.findByRole("menuitemcheckbox", { name: "Start on Login" })).toHaveAttribute("aria-checked", "true");
  });

  it("never runs a disabled entry, with the mouse or the keyboard", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup({}, "list");
    render(<Radial bridge={bridge} storage={storage} />);
    const hide = await screen.findByRole("menuitem", { name: "Hide Pet" });
    expect(hide).toHaveAttribute("aria-disabled", "true");
    await user.click(hide);
    hide.focus();
    await user.keyboard("{Enter}");
    fireEvent.click(screen.getByRole("menuitem", { name: "Display 1 (primary)" }));
    expect(calls(bridge)).not.toContain("radial.run");
    expect(calls(bridge)).not.toContain("app.closeSurface");
  });

  it("Quit runs radial.run({ id: 'quit' })", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup({}, "list");
    render(<Radial bridge={bridge} storage={storage} />);
    await user.click(await screen.findByRole("menuitem", { name: "Quit" }));
    await waitFor(() => expect(bridge.payloads("radial", "run")).toEqual([{ id: "quit" }]));
  });

  it("runs a display option by its id and closes", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup({}, "list");
    render(<Radial bridge={bridge} storage={storage} />);
    await user.click(await screen.findByRole("menuitem", { name: "Display 2" }));
    await waitFor(() => expect(bridge.payloads("radial", "run")).toEqual([{ id: "display:1" }]));
    await waitFor(() => expect(calls(bridge)).toContain("app.closeSurface"));
  });

  it("shows a rejected More entry as an alert and stays open", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup({ "radial.run": () => Promise.reject(new Error("Mini Mode is not available here")) }, "list");
    render(<Radial bridge={bridge} storage={storage} />);
    await user.click(await screen.findByRole("menuitem", { name: "Mini Mode" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Mini Mode is not available here");
    expect(calls(bridge)).not.toContain("app.closeSurface");
  });

  it("still lists the six items when the More entries cannot be loaded", async () => {
    const { bridge, storage } = setup({ "radial.getMore": () => Promise.reject(new Error("The menu is not ready yet")) }, "list");
    render(<Radial bridge={bridge} storage={storage} />);
    expect(await screen.findByRole("menuitem", { name: "Voice" })).toBeInTheDocument();
    await act(async () => {});
    expect(screen.queryByRole("menuitem", { name: "Quit" })).not.toBeInTheDocument();
    expect(screen.getByText("More actions are not available right now.")).toBeInTheDocument();
  });

  it("gives every More entry an icon, so the rows line up", async () => {
    const { bridge, storage } = setup({ "radial.getMore": [...MORE, { id: "other", label: "Something new", enabled: true }] }, "list");
    render(<Radial bridge={bridge} storage={storage} />);
    await screen.findByRole("menuitem", { name: "Quit" });
    for (const name of ["Mini Mode", "Sleep (Do Not Disturb)", "Hide Pet", "Display 2", "Open Dashboard", "Quit", "Something new"]) {
      expect(screen.getByRole("menuitem", { name }).querySelector("svg"), name).not.toBeNull();
    }
    expect(screen.getByRole("menuitemcheckbox", { name: "Start on Login" }).querySelector("svg")).not.toBeNull();
  });

  it("dims the ring while a message is showing, so the message does not fight the items", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup({ "chat.snipAndOpen": () => ({ message: "No readable text found in the copied snip." }) });
    const view = render(<Radial bridge={bridge} storage={storage} />);
    expect(view.container.querySelector("[data-dimmed]")).toBeNull();
    await user.click(screen.getByRole("menuitem", { name: "Screen" }));
    await screen.findByRole("status");
    expect(view.container.querySelector("[data-dimmed]")).not.toBeNull();
    await user.click(screen.getByRole("status"));
    expect(view.container.querySelector("[data-dimmed]")).toBeNull();
  });

  it("lets the list scroll", async () => {
    const { bridge, storage } = setup({}, "list");
    render(<Radial bridge={bridge} storage={storage} />);
    const menu = await screen.findByRole("menu", { name: "Nyx quick actions" });
    expect(menu.className).toContain("overflow-y-auto");
  });

  it("Escape closes from the list too", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup({}, "list");
    render(<Radial bridge={bridge} storage={storage} />);
    await screen.findByRole("menuitem", { name: "Quit" });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(calls(bridge)).toContain("app.closeSurface"));
  });
});

describe("Radial system dial", () => {
  // The dial names its wedges "Mini mode", "Sleep", "Hide" and "Quit" until the host's labels arrive, and "Quit" is also the host's word, so only a label the host alone sends proves they are in.
  const loaded = () => screen.findByRole("menuitem", { name: "Sleep (Do Not Disturb)" });
  const dial = () => screen.getByRole("menu", { name: "Nyx system actions" });
  const wedge = (name: string) => within(dial()).getByRole("menuitem", { name });

  it("holds Mini mode, Sleep, Hide and Quit, named by the host's labels", async () => {
    const { bridge, storage } = setup();
    render(<Radial bridge={bridge} storage={storage} />);
    await loaded();
    expect(within(dial()).getAllByRole("menuitem").map((el) => el.getAttribute("aria-label"))).toEqual(["Mini Mode", "Sleep (Do Not Disturb)", "Hide Pet", "Quit"]);
    for (const el of within(dial()).getAllByRole("menuitem")) expect(el.querySelector("svg")).not.toBeNull();
  });

  it("is there before the labels arrive, with every wedge switched off", () => {
    const { bridge, storage } = setup({ "radial.getMore": () => new Promise(() => {}) });
    render(<Radial bridge={bridge} storage={storage} />);
    const items = within(dial()).getAllByRole("menuitem");
    expect(items).toHaveLength(4);
    for (const el of items) expect(el).toHaveAttribute("aria-disabled", "true");
  });

  it("stays off when the labels cannot be loaded", async () => {
    const { bridge, storage } = setup({ "radial.getMore": () => Promise.reject(new Error("The menu is not ready yet")) });
    render(<Radial bridge={bridge} storage={storage} />);
    await act(async () => {});
    for (const el of within(dial()).getAllByRole("menuitem")) expect(el).toHaveAttribute("aria-disabled", "true");
  });

  it("runs an enabled wedge by its id and closes", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup();
    render(<Radial bridge={bridge} storage={storage} />);
    await loaded();
    await user.click(wedge("Sleep (Do Not Disturb)"));
    await waitFor(() => expect(bridge.payloads("radial", "run")).toEqual([{ id: "dnd" }]));
    await waitFor(() => expect(calls(bridge)).toContain("app.closeSurface"));
  });

  it("never runs a disabled wedge (mini mode off, or a pet that is already hidden)", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup();
    render(<Radial bridge={bridge} storage={storage} />);
    await loaded();
    const hide = wedge("Hide Pet");
    expect(hide).toHaveAttribute("aria-disabled", "true");
    await user.click(hide);
    hide.focus();
    await user.keyboard("{Enter}");
    expect(calls(bridge)).not.toContain("radial.run");
    expect(calls(bridge)).not.toContain("app.closeSurface");
  });

  it("shows the label of the wedge under the pointer or the keyboard, and hides it again", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup();
    const view = render(<Radial bridge={bridge} storage={storage} />);
    await loaded();
    const caption = () => view.container.querySelector("[data-dial-caption]") as HTMLElement;
    expect(caption()).toHaveTextContent("");
    await user.hover(wedge("Mini Mode"));
    expect(caption()).toHaveTextContent("Mini Mode");
    await user.unhover(wedge("Mini Mode"));
    expect(caption()).toHaveTextContent("");
    act(() => wedge("Sleep (Do Not Disturb)").focus());
    expect(caption()).toHaveTextContent("Sleep (Do Not Disturb)");
  });

  it("Quit asks first: nothing runs until the second click, which quits", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup();
    render(<Radial bridge={bridge} storage={storage} />);
    await loaded();
    await user.click(wedge("Quit"));
    expect(screen.getByRole("alert")).toHaveTextContent("Quit Nyx? Click again");
    expect(wedge("Quit")).toHaveAttribute("data-confirm");
    expect(calls(bridge)).not.toContain("radial.run");
    expect(calls(bridge)).not.toContain("app.closeSurface");
    await user.click(wedge("Quit"));
    await waitFor(() => expect(bridge.payloads("radial", "run")).toEqual([{ id: "quit" }]));
  });

  it("the question goes away by itself after three seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const { bridge, storage } = setup();
      render(<Radial bridge={bridge} storage={storage} />);
      await loaded();
      await user.click(wedge("Quit"));
      expect(screen.getByRole("alert")).toBeInTheDocument();
      act(() => { vi.advanceTimersByTime(3100); });
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(wedge("Quit")).not.toHaveAttribute("data-confirm");
      await user.click(wedge("Quit"));
      expect(calls(bridge)).not.toContain("radial.run");
    } finally {
      vi.useRealTimers();
    }
  });

  it("any other action takes the question back", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup();
    render(<Radial bridge={bridge} storage={storage} />);
    await loaded();
    await user.click(wedge("Quit"));
    await user.click(wedge("Mini Mode"));
    await waitFor(() => expect(bridge.payloads("radial", "run")).toEqual([{ id: "mini" }]));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("is the second tab stop after the ring; the arrows walk the four wedges and wrap", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup();
    render(<Radial bridge={bridge} storage={storage} />);
    await loaded();
    expect(screen.getByRole("menuitem", { name: "Voice" })).toHaveFocus();
    await user.tab();
    expect(wedge("Mini Mode")).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(wedge("Sleep (Do Not Disturb)")).toHaveFocus();
    await user.keyboard("{End}");
    expect(wedge("Quit")).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(wedge("Mini Mode")).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(wedge("Quit")).toHaveFocus();
    // Arrows in the dial never move the ring.
    expect(screen.getByRole("menuitem", { name: "Voice" })).toHaveAttribute("tabindex", "0");
    await user.tab();
    expect(screen.getByRole("button", { name: "More" })).toHaveFocus();
  });

  it("Escape closes from the dial too", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup();
    render(<Radial bridge={bridge} storage={storage} />);
    await loaded();
    wedge("Mini Mode").focus();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(calls(bridge)).toContain("app.closeSurface"));
  });

  it("is not drawn in the list view (the list has the same entries)", async () => {
    const { bridge, storage } = setup({}, "list");
    render(<Radial bridge={bridge} storage={storage} />);
    await loaded();
    expect(screen.queryByRole("menu", { name: "Nyx system actions" })).not.toBeInTheDocument();
  });

  it("has no transitions when the owner asks for reduced motion", async () => {
    const { bridge, storage } = setup();
    render(<Radial bridge={bridge} storage={storage} />);
    await loaded();
    for (const el of within(dial()).getAllByRole("menuitem")) expect(el.className).toContain("motion-reduce:transition-none");
  });
});
