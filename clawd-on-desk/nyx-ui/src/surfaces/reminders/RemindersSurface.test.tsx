import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBridge, type Answer } from "@/lib/fake-bridge";
import "@/lib/test-dom";
import type { Task } from "@/lib/bridge/tasks";
import RemindersSurface from "./RemindersSurface";
import { formatDue } from "./model";

const NOW = new Date(2026, 11, 22, 10, 0).getTime();
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
const task = (id: string, text: string, due: number | null, extra: Partial<Task> = {}): Task => ({ id, text, due, done: false, source: "manual", createdAt: 1, ...extra });

// Whitespace in a formatted time can be a narrow no-break space; compare as plain spaces.
const same = (want: string) => (content: string) => content.replace(/\s+/g, " ").trim() === want.replace(/\s+/g, " ").trim();

const LIST: Task[] = [
  task("od", "Send the deck", at(22, 9)),
  task("sam", "Call Sam", at(22, 15)),
  task("str", "Stretch", at(22, 11), { repeat: "daily" }),
  task("rent", "Pay rent", at(23, 9)),
  task("bud", "Review budget", at(28, 9)),
  task("brief", "Read the brief", null, { source: "brief", createdAt: 2 }),
  task("wet", "Water the plants", null, { done: true, createdAt: 3 }),
];

function setup(over: Record<string, Answer> = {}, list: Task[] = LIST) {
  const bridge = fakeBridge({ "tasks.list": () => list, "tasks.parse": (p: unknown) => ({ text: (p as { text: string }).text, due: null }), ...over });
  render(<RemindersSurface bridge={bridge} />);
  return { bridge, user: userEvent.setup() };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

const region = (name: string) => screen.getByRole("region", { name });

describe("Reminders list", () => {
  it("groups the reminders and keeps Done collapsed", async () => {
    setup();
    await screen.findByText("Call Sam");
    expect(screen.getAllByRole("region").map((r) => r.getAttribute("aria-label"))).toEqual(["Overdue", "Today", "Tomorrow", "Later", "No time", "Done"]);
    expect(within(region("Overdue")).getByText("Send the deck")).toBeTruthy();
    expect(within(region("Today")).getAllByRole("listitem").map((li) => li.textContent?.slice(0, 7))).toEqual(["Stretch", "Call Sa"]);
    expect(within(region("No time")).getByText("From call brief")).toBeTruthy();
    expect(screen.queryByText("Water the plants")).toBeNull();
    const toggle = screen.getByRole("button", { name: /^Done \(1\)/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    await userEvent.setup().click(toggle);
    expect(within(region("Done")).getByText("Water the plants")).toBeTruthy();
  });

  it("says how many are upcoming and overdue", async () => {
    setup();
    expect(await screen.findByText("4 upcoming · 1 overdue")).toBeTruthy();
  });

  it("shows a repeat icon in place of the checkbox, and the repeat as a badge", async () => {
    setup();
    await screen.findByText("Stretch");
    expect(screen.queryByRole("checkbox", { name: "Stretch" })).toBeNull();
    expect(screen.getByRole("img", { name: "Every day" })).toBeTruthy();
    expect(within(region("Today")).getByText("Every day")).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Call Sam" })).toBeTruthy();
  });

  it("shows an empty state when there is nothing", async () => {
    setup({}, []);
    expect(await screen.findByText("No reminders yet")).toBeTruthy();
  });

  it("says when the reminders cannot be read, and tries again", async () => {
    let calls = 0;
    const { user } = setup({
      "tasks.list": () => {
        calls += 1;
        if (calls === 1) throw new Error("The vault is locked");
        return LIST;
      },
    });
    expect(await screen.findByText("Reminders are unavailable")).toBeTruthy();
    expect(screen.getByText("The vault is locked")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Call Sam")).toBeTruthy();
  });

  it("follows the changes the host pushes", async () => {
    const { bridge } = setup();
    await screen.findByText("Call Sam");
    act(() => bridge.emit("tasks", "changed", [task("new", "Book the room", at(22, 16))]));
    expect(await screen.findByText("Book the room")).toBeTruthy();
    expect(screen.queryByText("Call Sam")).toBeNull();
  });
});

describe("Quick add", () => {
  it("reads the time out of what you type and adds it with that time", async () => {
    const due = at(24, 7, 30);
    const { bridge, user } = setup({ "tasks.parse": () => ({ text: "call Ana", due }) });
    await screen.findByText("Call Sam");
    await user.type(screen.getByRole("textbox", { name: "New reminder" }), "call Ana on thursday at 7:30am");
    expect(await screen.findByText(same(formatDue(due, NOW)))).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(bridge.payloads("tasks", "add")).toEqual([{ text: "call Ana", due }]));
    expect((screen.getByRole("textbox", { name: "New reminder" }) as HTMLInputElement).value).toBe("");
  });

  it("adds a repeat the host read, and a repeat picked by hand", async () => {
    const due = at(23, 10);
    const { bridge, user } = setup({ "tasks.parse": () => ({ text: "stand-up", due, repeat: "weekdays" }) });
    await screen.findByText("Call Sam");
    await user.type(screen.getByRole("textbox", { name: "New reminder" }), "stand-up every weekday at 10");
    expect(await screen.findByText(/Every weekday/)).toBeTruthy();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(bridge.payloads("tasks", "add")).toEqual([{ text: "stand-up", due, repeat: "weekdays" }]));
  });

  it("uses a quick time over the text, and the typed words as they are", async () => {
    const { bridge, user } = setup();
    await screen.findByText("Call Sam");
    await user.type(screen.getByRole("textbox", { name: "New reminder" }), "stretch");
    const chip = screen.getByRole("button", { name: "In 1 hour" });
    await user.click(chip);
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    await user.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(bridge.payloads("tasks", "add")).toEqual([{ text: "stretch", due: NOW + 3600000 }]));
  });

  it("lets a picked quick time be taken back", async () => {
    const { bridge, user } = setup();
    await screen.findByText("Call Sam");
    await user.type(screen.getByRole("textbox", { name: "New reminder" }), "stretch");
    await user.click(screen.getByRole("button", { name: "In 1 hour" }));
    await user.click(screen.getByRole("button", { name: "In 1 hour" }));
    await user.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(bridge.payloads("tasks", "add")).toEqual([{ text: "stretch" }]));
  });

  it("says when no time was found and still adds the text", async () => {
    const { bridge, user } = setup();
    await screen.findByText("Call Sam");
    await user.type(screen.getByRole("textbox", { name: "New reminder" }), "buy milk");
    expect(await screen.findByText(/No time found/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(bridge.payloads("tasks", "add")).toEqual([{ text: "buy milk" }]));
  });

  it("keeps what you typed and shows the host's reason when it refuses, without Electron's wrapper", async () => {
    const { user } = setup({ "tasks.add": () => { throw new Error("Error invoking remote method 'nyx-ui:invoke': Error: Pick a time in the future"); } });
    await screen.findByText("Call Sam");
    await user.type(screen.getByRole("textbox", { name: "New reminder" }), "too late");
    await user.click(screen.getByRole("button", { name: "Add" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Pick a time in the future");
    expect((screen.getByRole("textbox", { name: "New reminder" }) as HTMLInputElement).value).toBe("too late");
  });

  it("takes the time words out of the text when only the repeat is picked by hand", async () => {
    const due = at(23, 9);
    const { bridge, user } = setup({ "tasks.parse": () => ({ text: "pay rent", due }) });
    await screen.findByText("Call Sam");
    await user.type(screen.getByRole("textbox", { name: "New reminder" }), "pay rent tomorrow at 9am");
    await user.selectOptions(screen.getAllByRole("combobox", { name: "Repeat" })[0], "monthly");
    await user.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(bridge.payloads("tasks", "add")).toEqual([{ text: "pay rent", due, repeat: "monthly" }]));
  });

  it("does not offer Add for an empty box", async () => {
    setup();
    await screen.findByText("Call Sam");
    expect((screen.getByRole("button", { name: "Add" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("Row actions", () => {
  it("marks a reminder done", async () => {
    const { bridge, user } = setup();
    await user.click(await screen.findByRole("checkbox", { name: "Call Sam" }));
    await waitFor(() => expect(bridge.payloads("tasks", "toggle")).toEqual(["sam"]));
  });

  it("snoozes to a chosen time", async () => {
    const { bridge, user } = setup();
    await user.click(await screen.findByRole("button", { name: "Snooze Call Sam" }));
    await user.click(within(screen.getByRole("group", { name: "Snooze Call Sam for" })).getByRole("button", { name: "1 hour" }));
    await waitFor(() => expect(bridge.payloads("tasks", "snooze")).toEqual([{ id: "sam", until: NOW + 3600000 }]));
    expect(screen.queryByRole("group", { name: "Snooze Call Sam for" })).toBeNull();
  });

  it("skips the next run of a repeating reminder, and offers it only there", async () => {
    const { bridge, user } = setup();
    await screen.findByText("Stretch");
    expect(screen.queryByRole("button", { name: /^Skip next run: Call Sam/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Skip next run: Stretch" }));
    await waitFor(() => expect(bridge.payloads("tasks", "skip")).toEqual(["str"]));
  });

  it("shows a snoozed reminder as snoozed", async () => {
    setup({}, [task("sam", "Call Sam", at(22, 15), { snoozed: at(22, 10, 30) })]);
    expect(await screen.findByText(/^Snoozed until/)).toBeTruthy();
  });

  it("edits only what changed", async () => {
    const { bridge, user } = setup();
    await user.click(await screen.findByRole("button", { name: "Edit Call Sam" }));
    const box = screen.getByRole("textbox", { name: "Reminder text" });
    await user.clear(box);
    await user.type(box, "Call Sam back");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(bridge.payloads("tasks", "update")).toEqual([{ id: "sam", text: "Call Sam back" }]));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Reminder text" })).toBeNull());
  });

  it("changes the repeat and clears it", async () => {
    const { bridge, user } = setup();
    await user.click(await screen.findByRole("button", { name: "Edit Stretch" }));
    const form = within(screen.getByRole("textbox", { name: "Reminder text" }).closest("form")!);
    expect((form.getByRole("combobox", { name: "Repeat" }) as HTMLSelectElement).value).toBe("daily");
    await user.selectOptions(form.getByRole("combobox", { name: "Repeat" }), "");
    await user.click(form.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(bridge.payloads("tasks", "update")).toEqual([{ id: "str", repeat: null }]));
  });

  it("closes the editor without a call when nothing changed, and on Escape", async () => {
    const { bridge, user } = setup();
    await user.click(await screen.findByRole("button", { name: "Edit Call Sam" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.queryByRole("textbox", { name: "Reminder text" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Edit Call Sam" }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("textbox", { name: "Reminder text" })).toBeNull();
    expect(bridge.payloads("tasks", "update")).toEqual([]);
  });

  it("keeps the editor open with the host's reason when it refuses", async () => {
    const { user } = setup({ "tasks.update": () => { throw new Error("That time has already passed"); } });
    await user.click(await screen.findByRole("button", { name: "Edit Call Sam" }));
    await user.type(screen.getByRole("textbox", { name: "Reminder text" }), "!");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toBe("That time has already passed");
    expect(screen.getByRole("textbox", { name: "Reminder text" })).toBeTruthy();
  });

  it("deletes, then puts the same reminder back with Undo", async () => {
    const { bridge, user } = setup();
    await user.click(await screen.findByRole("button", { name: "Delete Call Sam" }));
    await waitFor(() => expect(bridge.payloads("tasks", "remove")).toEqual(["sam"]));
    expect(await screen.findByText("Deleted “Call Sam”")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(bridge.payloads("tasks", "restore")).toEqual([LIST[1]]));
    expect(screen.queryByText("Deleted “Call Sam”")).toBeNull();
  });
});

describe("Due now", () => {
  it("shows the reminders a toast was about, from the address the host opened", async () => {
    window.history.replaceState(null, "", "/host.html?surface=reminders&focus=sam,str");
    setup();
    const banner = await screen.findByRole("region", { name: "Due now" });
    expect(within(banner).getByText("Call Sam")).toBeTruthy();
    expect(within(banner).getByText("Stretch")).toBeTruthy();
    // A repeating reminder is never done.
    expect(within(banner).getByRole("button", { name: "Done: Call Sam" })).toBeTruthy();
    expect(within(banner).queryByRole("button", { name: "Done: Stretch" })).toBeNull();
  });

  it("marks done, snoozes and dismisses from the banner", async () => {
    window.history.replaceState(null, "", "/host.html?surface=reminders&focus=sam,rent,bud");
    const { bridge, user } = setup();
    const banner = await screen.findByRole("region", { name: "Due now" });
    await user.click(within(banner).getByRole("button", { name: "Done: Call Sam" }));
    await waitFor(() => expect(bridge.payloads("tasks", "toggle")).toEqual(["sam"]));
    await user.click(within(banner).getByRole("button", { name: "Snooze Pay rent for 10 minutes" }));
    await waitFor(() => expect(bridge.payloads("tasks", "snooze")).toEqual([{ id: "rent", until: NOW + 600000 }]));
    await user.click(within(banner).getByRole("button", { name: "Dismiss: Review budget" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Due now" })).toBeNull());
  });

  it("shows the reminders pushed to a window that is already open", async () => {
    const { bridge } = setup();
    await screen.findByText("Call Sam");
    expect(screen.queryByRole("region", { name: "Due now" })).toBeNull();
    act(() => bridge.emit("tasks", "focus", { ids: ["rent", 7, "nobody"] }));
    const banner = await screen.findByRole("region", { name: "Due now" });
    expect(within(banner).getAllByRole("listitem")).toHaveLength(1);
    expect(within(banner).getByText("Pay rent")).toBeTruthy();
  });

  it("drops a reminder from the card once it is done somewhere else", async () => {
    window.history.replaceState(null, "", "/host.html?surface=reminders&focus=sam,rent");
    const { bridge } = setup();
    const banner = await screen.findByRole("region", { name: "Due now" });
    expect(within(banner).getAllByRole("listitem")).toHaveLength(2);
    act(() => bridge.emit("tasks", "changed", LIST.map((t) => (t.id === "sam" ? { ...t, done: true } : t))));
    await waitFor(() => expect(within(screen.getByRole("region", { name: "Due now" })).getAllByRole("listitem")).toHaveLength(1));
    expect(within(screen.getByRole("region", { name: "Due now" })).queryByText("Call Sam")).toBeNull();
    act(() => bridge.emit("tasks", "changed", LIST.map((t) => (t.id === "sam" || t.id === "rent" ? { ...t, done: true } : t))));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Due now" })).toBeNull());
  });

  it("highlights the row of a reminder that fired", async () => {
    window.history.replaceState(null, "", "/host.html?surface=reminders&focus=sam");
    setup();
    await screen.findByRole("region", { name: "Due now" });
    expect(document.querySelector('[data-focused="true"]')?.textContent).toContain("Call Sam");
  });
});
