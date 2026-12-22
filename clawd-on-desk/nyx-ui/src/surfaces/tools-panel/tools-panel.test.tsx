import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Task } from "@/lib/chat/types";
import { SourcesPanel } from "./SourcesPanel";
import { TasksPanel, type TasksPanelPort } from "./TasksPanel";
import { WorkspaceSidebar } from "./WorkspaceSidebar";

const HOUR = 3_600_000;
const now = Date.now();
const task = (id: string, text: string, due: number | null, extra: Partial<Task> = {}): Task => ({ id, text, due, done: false, source: "manual", createdAt: 1, ...extra });

function fakeTasks(initial: Task[]) {
  let list = initial;
  const listeners = new Set<(l: Task[]) => void>();
  const port = {
    list: vi.fn(async () => list),
    add: vi.fn(async (o: { text: string; due?: number }) => { const t = task("n" + list.length, o.text, o.due ?? null); list = [...list, t]; return t; }),
    toggle: vi.fn(async (id: string) => { list = list.map((t) => (t.id === id ? { ...t, done: !t.done } : t)); return list.find((t) => t.id === id)!; }),
    remove: vi.fn(async (id: string) => { list = list.filter((t) => t.id !== id); }),
    onChanged: (cb: (l: Task[]) => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    emit(next: Task[]) { list = next; for (const cb of listeners) cb(next); },
  };
  return port;
}
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const pad = (n: number) => String(n).padStart(2, "0");
const local = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };

describe("TasksPanel", () => {
  it("sorts open tasks by due time, undated last, flags overdue and collapses done tasks", async () => {
    const tasks = fakeTasks([
      task("u", "Undated", null),
      task("l", "Later", now + 5 * HOUR),
      task("o", "Late one", now - HOUR),
      task("s", "Soon", now + HOUR),
      task("d", "Finished", null, { done: true }),
    ]);
    render(<TasksPanel tasks={tasks as TasksPanelPort} />);
    await settle();
    const open = within(screen.getByRole("list", { name: "Open tasks" })).getAllByRole("listitem").map((li) => li.textContent);
    expect(open.map((t) => t?.match(/Undated|Later|Late one|Soon/)?.[0])).toEqual(["Late one", "Soon", "Later", "Undated"]);
    expect(open[0]).toContain("Overdue");
    expect(screen.queryByText("Finished")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Done \(1\)/ }));
    expect(screen.getByText("Finished")).toBeInTheDocument();
  });

  it("adds a task with a future due time in epoch milliseconds", async () => {
    const tasks = fakeTasks([]);
    render(<TasksPanel tasks={tasks as TasksPanelPort} />);
    await settle();
    const due = now + 2 * HOUR;
    fireEvent.change(screen.getByRole("textbox", { name: "New task" }), { target: { value: "Take a break" } });
    fireEvent.change(screen.getByLabelText("Due"), { target: { value: local(due) } });
    fireEvent.click(screen.getByRole("button", { name: "Add task" }));
    await settle();
    expect(tasks.add).toHaveBeenCalledWith({ text: "Take a break", due: new Date(local(due)).getTime() });
  });

  it("refuses a past time", async () => {
    const tasks = fakeTasks([]);
    render(<TasksPanel tasks={tasks as TasksPanelPort} />);
    await settle();
    fireEvent.change(screen.getByRole("textbox", { name: "New task" }), { target: { value: "Take a break" } });
    fireEvent.change(screen.getByLabelText("Due"), { target: { value: local(now - 2 * HOUR) } });
    fireEvent.click(screen.getByRole("button", { name: "Add task" }));
    await settle();
    expect(screen.getByText("Pick a time in the future")).toBeInTheDocument();
    expect(tasks.add).not.toHaveBeenCalled();
  });

  it("refuses text over 180 characters", async () => {
    const tasks = fakeTasks([]);
    render(<TasksPanel tasks={tasks as TasksPanelPort} />);
    await settle();
    fireEvent.change(screen.getByRole("textbox", { name: "New task" }), { target: { value: "x".repeat(181) } });
    fireEvent.click(screen.getByRole("button", { name: "Add task" }));
    await settle();
    expect(screen.getByText("Keep it under 180 characters")).toBeInTheDocument();
    expect(tasks.add).not.toHaveBeenCalled();
  });

  it("a rejecting add shows an inline error and keeps the draft", async () => {
    const tasks = fakeTasks([]);
    tasks.add.mockRejectedValueOnce(new Error("The task list is full (200). Remove one first."));
    render(<TasksPanel tasks={tasks as TasksPanelPort} />);
    await settle();
    fireEvent.change(screen.getByRole("textbox", { name: "New task" }), { target: { value: "Call Sam" } });
    fireEvent.click(screen.getByRole("button", { name: "Add task" }));
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("The task list is full");
    expect(screen.getByRole("textbox", { name: "New task" })).toHaveValue("Call Sam");
  });

  it("a change event refreshes the list and brief tasks say so", async () => {
    const tasks = fakeTasks([]);
    render(<TasksPanel tasks={tasks as TasksPanelPort} />);
    await settle();
    act(() => tasks.emit([task("b", "Send the deck", null, { source: "brief" })]));
    expect(screen.getByText("Send the deck")).toBeInTheDocument();
    expect(screen.getByText("From call brief")).toBeInTheDocument();
  });

  it("shows a repeat icon instead of a checkbox for a repeating reminder", async () => {
    const tasks = fakeTasks([task("r", "Stretch", now + HOUR, { repeat: "daily" }), task("a", "Water plants", null)]);
    render(<TasksPanel tasks={tasks as TasksPanelPort} />);
    await settle();
    expect(screen.queryByRole("checkbox", { name: "Stretch" })).toBeNull();
    expect(screen.getByRole("img", { name: "Repeats daily" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Water plants" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete Stretch" })).toBeInTheDocument();
  });

  it("toggling a task calls toggle", async () => {
    const tasks = fakeTasks([task("a", "Water plants", null)]);
    render(<TasksPanel tasks={tasks as TasksPanelPort} />);
    await settle();
    fireEvent.click(screen.getByRole("checkbox", { name: "Water plants" }));
    await settle();
    expect(tasks.toggle).toHaveBeenCalledWith("a");
  });
});

function fakeSession() {
  let attached = 0;
  const subs = new Set<() => void>();
  const s = {
    getState: () => ({ attached }),
    subscribe: (cb: () => void) => { subs.add(cb); return () => { subs.delete(cb); }; },
    attach: vi.fn((text: string, kind: string) => { void kind; attached = Math.max(1, Math.ceil(text.length / 10)); for (const cb of subs) cb(); return attached; }),
    detach: vi.fn(() => { attached = 0; for (const cb of subs) cb(); }),
  };
  return s;
}

describe("SourcesPanel", () => {
  it("Choose file reads into an editable preview and attaches it", async () => {
    const chat = { readContext: vi.fn(async () => "Quarterly notes. Revenue up 12 percent.") };
    const session = fakeSession();
    render(<SourcesPanel chat={chat} session={session} />);
    fireEvent.click(screen.getByRole("button", { name: "Choose file" }));
    await settle();
    expect(chat.readContext).toHaveBeenCalledWith("file");
    const preview = screen.getByRole("textbox", { name: "Source text" });
    expect(preview).toHaveValue("Quarterly notes. Revenue up 12 percent.");
    fireEvent.change(preview, { target: { value: "Edited notes" } });
    fireEvent.click(screen.getByRole("button", { name: "Attach to this chat" }));
    expect(session.attach).toHaveBeenCalledWith("Edited notes", "file");
    const chip = screen.getByRole("button", { name: "Remove source (2 passages) ×" });
    fireEvent.click(chip);
    expect(session.detach).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /Remove source/ })).toBeNull();
  });

  it("caps the preview at 50,000 characters", async () => {
    const chat = { readContext: vi.fn(async () => "y".repeat(60_000)) };
    render(<SourcesPanel chat={chat} session={fakeSession()} />);
    fireEvent.click(screen.getByRole("button", { name: "Choose file" }));
    await settle();
    expect((screen.getByRole("textbox", { name: "Source text" }) as HTMLTextAreaElement).value).toHaveLength(50_000);
  });
});

describe("WorkspaceSidebar", () => {
  it("is a complementary region with Tasks and Sources tabs", async () => {
    render(<WorkspaceSidebar tasks={fakeTasks([]) as TasksPanelPort} chat={{ readContext: vi.fn() }} session={fakeSession()} />);
    await settle();
    const aside = screen.getByRole("complementary", { name: "Workspace" });
    expect(within(aside).getByRole("tab", { name: "Tasks" })).toBeInTheDocument();
    expect(within(aside).getByRole("tab", { name: "Sources" })).toBeInTheDocument();
  });

  it("edited screen text keeps its own kind, and an unedited file keeps its kind", async () => {
    const snip = fakeSession();
    const { unmount } = render(<SourcesPanel chat={{ readContext: vi.fn(async () => "Total 10") }} session={snip} />);
    fireEvent.click(screen.getByRole("button", { name: "Screen snip" }));
    await settle();
    fireEvent.change(screen.getByRole("textbox", { name: "Source text" }), { target: { value: "Total 12" } });
    fireEvent.click(screen.getByRole("button", { name: "Attach to this chat" }));
    expect(snip.attach).toHaveBeenCalledWith("Total 12", "edited");
    unmount();
    const file = fakeSession();
    render(<SourcesPanel chat={{ readContext: vi.fn(async () => "Notes") }} session={file} />);
    fireEvent.click(screen.getByRole("button", { name: "Choose file" }));
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Attach to this chat" }));
    expect(file.attach).toHaveBeenCalledWith("Notes", "file");
  });
});
