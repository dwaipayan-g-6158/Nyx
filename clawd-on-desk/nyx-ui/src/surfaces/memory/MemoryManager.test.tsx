import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { NyxBridge } from "@/lib/bridge";
import type { MemoryState, Note, Suggestion } from "@/lib/bridge/memory";
import MemoryManager from "./MemoryManager";

// Radix Select and cmdk-style popovers call browser APIs jsdom does not have.
beforeAll(() => {
  const proto = Element.prototype as unknown as Record<string, unknown>;
  proto.hasPointerCapture ??= () => false;
  proto.setPointerCapture ??= () => {};
  proto.releasePointerCapture ??= () => {};
  proto.scrollIntoView ??= () => {};
});

const NOTES: Note[] = [
  { id: "2", text: "Prefers concise responses", category: "preferences", tags: ["style"], pinned: true, createdAt: 2 },
  { id: "1", text: "Name: Alex", category: "personal", tags: [], pinned: false, createdAt: 1 },
];
const STATE: MemoryState = { incognito: false, recall: true, historyDays: 30, noteCount: 2 };

type Handlers = Record<string, (payload: unknown) => unknown>;

function makeBridge(overrides: Handlers = {}, notes: Note[] = NOTES, suggestions: Suggestion[] = []) {
  const handlers: Handlers = {
    list: () => notes,
    suggestions: () => suggestions,
    getState: () => STATE,
    update: () => ({}),
    remove: () => undefined,
    add: () => ({}),
    acceptSuggestion: () => ({}),
    dismissSuggestion: () => undefined,
    setIncognito: () => undefined,
    setHistoryDays: () => undefined,
    setRecall: () => undefined,
    clearAll: () => ({ notes: 2, conversations: 5 }),
    exportNotes: () => '{"version":3,"notes":[]}',
    importNotes: () => ({ added: 1, skipped: 3 }),
    ...overrides,
  };
  const invoke = vi.fn(async (domain: string, method: string, payload?: unknown) => {
    if (domain !== "memory") throw new Error("unexpected domain " + domain);
    return handlers[method](payload);
  });
  const listeners: Record<string, () => void> = {};
  const on = vi.fn((domain: string, event: string, cb: () => void) => {
    listeners[domain + ":" + event] = cb;
    return () => {
      delete listeners[domain + ":" + event];
    };
  });
  const bridge = { invoke, on, surface: "settings" } as unknown as NyxBridge;
  return { bridge, invoke, listeners };
}

const calls = (invoke: ReturnType<typeof vi.fn>, method: string) => invoke.mock.calls.filter((c) => c[1] === method);

describe("MemoryManager", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("groups notes under category headings and says the memory stays on this computer", async () => {
    const { bridge } = makeBridge();
    render(<MemoryManager bridge={bridge} />);
    expect(await screen.findByRole("heading", { name: "PERSONAL" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "PREFERENCES" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "GENERAL" })).not.toBeInTheDocument();
    expect(screen.getByText("Name: Alex")).toBeInTheDocument();
    expect(screen.getByText("Stored locally on this computer")).toBeInTheDocument();
  });

  it("filters while typing in the search box", async () => {
    const user = userEvent.setup();
    const { bridge } = makeBridge();
    render(<MemoryManager bridge={bridge} />);
    await screen.findByText("Name: Alex");
    await user.type(screen.getByLabelText("Search memories"), "concise");
    expect(screen.queryByText("Name: Alex")).not.toBeInTheDocument();
    expect(screen.getByText("Prefers concise responses")).toBeInTheDocument();
  });

  it("says so when the search finds nothing", async () => {
    const user = userEvent.setup();
    const { bridge } = makeBridge();
    render(<MemoryManager bridge={bridge} />);
    await screen.findByText("Name: Alex");
    await user.type(screen.getByLabelText("Search memories"), "zzz");
    expect(screen.getByText("No memories match your search.")).toBeInTheDocument();
  });

  it("filters by tag from the chips", async () => {
    const user = userEvent.setup();
    const { bridge } = makeBridge();
    render(<MemoryManager bridge={bridge} />);
    await screen.findByText("Name: Alex");
    const chip = screen.getByRole("button", { name: "Show notes tagged style" });
    expect(chip).toHaveAttribute("aria-pressed", "false");
    await user.click(chip);
    expect(chip).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Name: Alex")).not.toBeInTheDocument();
    await user.click(chip);
    expect(screen.getByText("Name: Alex")).toBeInTheDocument();
  });

  it("pins and unpins", async () => {
    const user = userEvent.setup();
    const { bridge, invoke } = makeBridge();
    render(<MemoryManager bridge={bridge} />);
    await user.click(await screen.findByRole("button", { name: "Unpin Prefers concise responses" }));
    expect(invoke).toHaveBeenCalledWith("memory", "update", { id: "2", pinned: false });
    await user.click(screen.getByRole("button", { name: "Pin Name: Alex" }));
    expect(invoke).toHaveBeenCalledWith("memory", "update", { id: "1", pinned: true });
  });

  it("asks before deleting: Delete removes, Cancel does not", async () => {
    const user = userEvent.setup();
    const { bridge, invoke } = makeBridge();
    render(<MemoryManager bridge={bridge} />);
    await user.click(await screen.findByRole("button", { name: "Delete Name: Alex" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(calls(invoke, "remove")).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "Delete Name: Alex" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
    expect(invoke).toHaveBeenCalledWith("memory", "remove", { id: "1" });
  });

  it("edits a note in place and saves the changed text", async () => {
    const user = userEvent.setup();
    const { bridge, invoke } = makeBridge();
    render(<MemoryManager bridge={bridge} />);
    await user.click(await screen.findByRole("button", { name: "Edit Name: Alex" }));
    const field = screen.getByLabelText("Memory text");
    await user.clear(field);
    await user.type(field, "Name: Alex R");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(invoke).toHaveBeenCalledWith("memory", "update", { id: "1", text: "Name: Alex R", category: "personal", tags: [] });
  });

  it("refuses a note over 200 characters and shows why", async () => {
    const user = userEvent.setup();
    const { bridge, invoke } = makeBridge();
    render(<MemoryManager bridge={bridge} />);
    await user.click(await screen.findByRole("button", { name: "Edit Name: Alex" }));
    fireEvent.change(screen.getByLabelText("Memory text"), { target: { value: "x".repeat(201) } });
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Notes are limited to 200 characters");
    expect(calls(invoke, "update")).toHaveLength(0);
  });

  it("Escape cancels an edit without closing the window", async () => {
    const user = userEvent.setup();
    const { bridge } = makeBridge();
    const seen: boolean[] = [];
    window.addEventListener("keydown", (event) => seen.push(event.defaultPrevented));
    render(<MemoryManager bridge={bridge} />);
    await user.click(await screen.findByRole("button", { name: "Edit Name: Alex" }));
    await user.type(screen.getByLabelText("Memory text"), "{Escape}");
    expect(screen.queryByLabelText("Memory text")).not.toBeInTheDocument();
    expect(seen.at(-1)).toBe(true);
  });

  it("adds a memory with a category and tags", async () => {
    const user = userEvent.setup();
    const { bridge, invoke } = makeBridge();
    render(<MemoryManager bridge={bridge} />);
    await user.click(await screen.findByRole("button", { name: "Add memory" }));
    await user.type(screen.getByLabelText("Memory text"), "Likes green tea");
    await user.type(screen.getByLabelText("Tags (comma separated)"), "Food, drinks");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(invoke).toHaveBeenCalledWith("memory", "add", { text: "Likes green tea", category: "general", tags: ["food", "drinks"] });
  });

  it("shows a suggestion and saves or drops it only when asked", async () => {
    const user = userEvent.setup();
    const { bridge, invoke } = makeBridge({}, NOTES, [{ id: "s1", text: "Prefers tea", category: "preferences" }]);
    render(<MemoryManager bridge={bridge} />);
    expect(await screen.findByText("Prefers tea")).toBeInTheDocument();
    expect(calls(invoke, "acceptSuggestion")).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Remember" }));
    expect(invoke).toHaveBeenCalledWith("memory", "acceptSuggestion", { id: "s1" });
    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(invoke).toHaveBeenCalledWith("memory", "dismissSuggestion", { id: "s1" });
  });

  it("turns incognito on and changes how long history is kept", async () => {
    const user = userEvent.setup();
    const { bridge, invoke } = makeBridge();
    render(<MemoryManager bridge={bridge} />);
    await user.click(await screen.findByRole("switch", { name: "Incognito" }));
    expect(invoke).toHaveBeenCalledWith("memory", "setIncognito", { on: true });

    await user.click(screen.getByRole("combobox", { name: "Keep chat history for" }));
    await user.click(await screen.findByRole("option", { name: "90 days" }));
    expect(invoke).toHaveBeenCalledWith("memory", "setHistoryDays", { days: 90 });
  });

  it("exports the notes", async () => {
    const user = userEvent.setup();
    const { bridge, invoke } = makeBridge();
    render(<MemoryManager bridge={bridge} />);
    await user.click(await screen.findByRole("button", { name: "Export" }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("memory", "exportNotes", undefined));
  });

  it("imports a file and reports how many notes it added and skipped", async () => {
    const user = userEvent.setup();
    const { bridge, invoke } = makeBridge();
    render(<MemoryManager bridge={bridge} />);
    const input = await screen.findByLabelText("Import memory file");
    const file = new File(['{"version":3,"notes":[]}'], "memory.json", { type: "application/json" });
    await user.upload(input, file);
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("memory", "importNotes", '{"version":3,"notes":[]}'));
    expect(await screen.findByRole("status")).toHaveTextContent("Added 1, skipped 3");
  });

  it("shows why memory cannot load and retries on request", async () => {
    const user = userEvent.setup();
    let fail = true;
    const { bridge, invoke } = makeBridge({
      list: () => {
        if (fail) throw new Error("Secure storage unavailable");
        return NOTES;
      },
    });
    render(<MemoryManager bridge={bridge} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Secure storage unavailable");
    fail = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Name: Alex")).toBeInTheDocument();
    expect(calls(invoke, "list")).toHaveLength(2);
  });

  it("reloads when the host says memory changed", async () => {
    const { bridge, invoke, listeners } = makeBridge();
    render(<MemoryManager bridge={bridge} />);
    await screen.findByText("Name: Alex");
    expect(calls(invoke, "list")).toHaveLength(1);
    listeners["memory:changed"]();
    await waitFor(() => expect(calls(invoke, "list")).toHaveLength(2));
  });

  it("invites the owner to add a first memory when there are none", async () => {
    const { bridge } = makeBridge({}, [], []);
    render(<MemoryManager bridge={bridge} />);
    expect(await screen.findByText("Nothing remembered yet")).toBeInTheDocument();
  });

  it("stops listening when it unmounts", async () => {
    const { bridge, listeners } = makeBridge();
    const view = render(<MemoryManager bridge={bridge} />);
    await screen.findByText("Name: Alex");
    expect(listeners["memory:changed"]).toBeDefined();
    view.unmount();
    expect(listeners["memory:changed"]).toBeUndefined();
  });

  it("has a Recall switch that follows the stored setting and writes it", async () => {
    const user = userEvent.setup();
    const { bridge, invoke } = makeBridge({ getState: () => ({ ...STATE, recall: false }) });
    render(<MemoryManager bridge={bridge} />);
    const recall = await screen.findByRole("switch", { name: "Recall recent chats" });
    expect(recall).not.toBeChecked();
    expect(screen.getByText("A new chat starts knowing how your last one ended.")).toBeInTheDocument();
    await user.click(recall);
    expect(invoke).toHaveBeenCalledWith("memory", "setRecall", { on: true });
    expect(recall).toBeChecked();
  });

  it("puts the Recall switch back when the host refuses it", async () => {
    const user = userEvent.setup();
    const { bridge } = makeBridge({ getState: () => ({ ...STATE, recall: false }), setRecall: () => { throw new Error("Memory is unavailable"); } });
    render(<MemoryManager bridge={bridge} />);
    const recall = await screen.findByRole("switch", { name: "Recall recent chats" });
    await user.click(recall);
    expect(await screen.findByRole("alert")).toHaveTextContent("Memory is unavailable");
    await waitFor(() => expect(recall).not.toBeChecked());
  });

  it("Delete all memory asks first, says what goes and what stays, and Cancel changes nothing", async () => {
    const user = userEvent.setup();
    const { bridge, invoke } = makeBridge();
    render(<MemoryManager bridge={bridge} />);
    await user.click(await screen.findByRole("button", { name: "Delete all memory" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete all memory?" });
    expect(dialog).toHaveTextContent("2 memories");
    expect(dialog).toHaveTextContent("every saved chat");
    expect(dialog).toHaveTextContent("pinned ones included");
    expect(dialog).toHaveTextContent("Tasks and settings are kept");
    expect(dialog).toHaveTextContent("can't be undone");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(calls(invoke, "clearAll")).toHaveLength(0);
  });

  it("Delete all removes everything in one call and says so", async () => {
    const user = userEvent.setup();
    const { bridge, invoke } = makeBridge();
    render(<MemoryManager bridge={bridge} />);
    await user.click(await screen.findByRole("button", { name: "Delete all memory" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete all" }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("memory", "clearAll", undefined));
    expect(calls(invoke, "clearAll")).toHaveLength(1);
    expect(await screen.findByRole("status")).toHaveTextContent("All memory deleted");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("shows why Delete all failed and keeps the notes on screen", async () => {
    const user = userEvent.setup();
    const { bridge } = makeBridge({ clearAll: () => { throw new Error("Memory is unavailable: locked"); } });
    render(<MemoryManager bridge={bridge} />);
    await user.click(await screen.findByRole("button", { name: "Delete all memory" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete all" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Memory is unavailable: locked");
    expect(screen.getByText("Name: Alex")).toBeInTheDocument();
  });
});
