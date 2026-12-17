import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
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
    expect(invokes.screen).toEqual({ domain: "palette", method: "explainSnip" });
    expect(invokes.reminders).toEqual({ domain: "chat", method: "open", payload: { mode: "workspace" } });
    expect(invokes.settings).toEqual({ domain: "palette", method: "openSettings" });
    expect(invokes.memory).toEqual({ domain: "palette", method: "openMemory" });
    expect(invokes.document).toEqual({ domain: "palette", method: "analyseDocument" });
  });
});

describe("Radial ring", () => {
  it("is a menu of six items in order, and a centre More button outside the menu", () => {
    const { bridge, storage } = setup();
    render(<Radial bridge={bridge} storage={storage} />);
    const menu = screen.getByRole("menu", { name: "Nyx quick actions" });
    expect(within(menu).getAllByRole("menuitem").map((el) => el.getAttribute("aria-label") ?? el.textContent)).toEqual(NAMES);
    expect(within(menu).queryByRole("button", { name: "More" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "More" })).toBeInTheDocument();
  });

  it("keeps one tab stop (roving tabindex) and focuses it on mount", () => {
    const { bridge, storage } = setup();
    render(<Radial bridge={bridge} storage={storage} />);
    const items = screen.getAllByRole("menuitem");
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

  it("clicking an item does the same; Reminders opens the chat workspace", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup();
    render(<Radial bridge={bridge} storage={storage} />);
    await user.click(screen.getByRole("menuitem", { name: "Reminders" }));
    await waitFor(() => expect(calls(bridge)).toContain("app.closeSurface"));
    expect(bridge.payloads("chat", "open")).toEqual([{ mode: "workspace" }]);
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

  it("follows a { next } answer from Screen once, then closes", async () => {
    const user = userEvent.setup();
    const { bridge, storage } = setup({
      "palette.explainSnip": () => ({ next: { domain: "chat", method: "ask", payload: { source: "snip", text: "Explain this" } } }),
    });
    render(<Radial bridge={bridge} storage={storage} />);
    await user.click(screen.getByRole("menuitem", { name: "Screen" }));
    await waitFor(() => expect(calls(bridge)).toContain("app.closeSurface"));
    expect(calls(bridge).filter((c) => c !== "radial.getMore")).toEqual(["palette.explainSnip", "chat.ask", "app.closeSurface"]);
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
    const { bridge, storage } = setup({ "palette.explainSnip": () => ({ message: "No readable text found in the copied snip." }) });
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
    for (const name of ["Mini Mode", "Sleep (Do Not Disturb)", "Hide Pet", "Display 2", "Open Dashboard", "Quit"]) expect(screen.getByRole("menuitem", { name })).toBeInTheDocument();
    expect(screen.getByRole("menuitemcheckbox", { name: "Start on Login" })).toBeInTheDocument();
    expect(screen.getByText("Send to Display")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "More" })).not.toBeInTheDocument();
  });

  it("the List view button does the same, and Ring view goes back", async () => {
    const user = userEvent.setup();
    const { bridge, storage, setItems } = setup();
    render(<Radial bridge={bridge} storage={storage} />);
    await user.click(screen.getByRole("button", { name: "List view" }));
    expect(await screen.findByRole("menuitem", { name: "Quit" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ring view" }));
    expect(screen.queryByRole("menuitem", { name: "Quit" })).not.toBeInTheDocument();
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

  it("the centre More button shows the list without changing the saved layout, focused on the first More entry", async () => {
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
    const { bridge, storage } = setup({ "palette.explainSnip": () => ({ message: "No readable text found in the copied snip." }) });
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
