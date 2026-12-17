import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { error: (message: string) => toastError(message) } }));

import AddToTasks, { itemKey } from "./AddToTasks";

const item = { kind: "commitment", text: "Send the pricing deck", due: "by Friday", quote: "I'll send the pricing deck by Friday.", speaker: "You", owner: "You" as const, start_ms: 65000 };

describe("AddToTasks", () => {
  beforeEach(() => toastError.mockReset());

  it("adds the commitment, then reads In tasks and cannot be clicked again", async () => {
    const invoke = vi.fn().mockResolvedValue({ taskId: "t-1", created: true });
    render(<AddToTasks bridge={{ invoke }} callId="c-1" index={2} item={item} taskIds={{}} />);
    await userEvent.click(screen.getByRole("button", { name: /add to tasks/i }));
    expect(invoke).toHaveBeenCalledWith("brief", "addTask", { id: "c-1", index: 2 });
    const done = await screen.findByRole("button", { name: /in tasks/i });
    expect((done as HTMLButtonElement).disabled).toBe(true);
  });

  it("starts as In tasks when the call already holds this item's key", async () => {
    const key = await itemKey(item);
    render(<AddToTasks bridge={{ invoke: vi.fn() }} callId="c-1" index={0} item={item} taskIds={{ [key]: "t-1" }} />);
    const done = await screen.findByRole("button", { name: /in tasks/i });
    expect((done as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows the host's message in a toast and stays clickable when the list refuses", async () => {
    const invoke = vi.fn().mockRejectedValue(new Error("The task list is full (200). Remove one first."));
    render(<AddToTasks bridge={{ invoke }} callId="c-1" index={0} item={item} taskIds={{}} />);
    await userEvent.click(screen.getByRole("button", { name: /add to tasks/i }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("The task list is full (200). Remove one first."));
    const again = screen.getByRole("button", { name: /add to tasks/i }) as HTMLButtonElement;
    expect(again.disabled).toBe(false);
  });

  it("does not carry In tasks over to another call's item at the same position", async () => {
    const invoke = vi.fn().mockResolvedValue({ taskId: "t-1", created: true });
    const other = { ...item, text: "Book the follow-up", quote: "I'll book the follow-up.", start_ms: 9000 };
    const { rerender } = render(<AddToTasks bridge={{ invoke }} callId="c-1" index={0} item={item} taskIds={{}} />);
    await userEvent.click(screen.getByRole("button", { name: /add to tasks/i }));
    await screen.findByRole("button", { name: /in tasks/i });
    rerender(<AddToTasks bridge={{ invoke }} callId="c-2" index={0} item={other} taskIds={{}} />);
    expect(screen.getByRole("button", { name: /add to tasks: book the follow-up/i })).toBeTruthy();
    const key = await itemKey(other);
    rerender(<AddToTasks bridge={{ invoke }} callId="c-3" index={0} item={other} taskIds={{ [key]: "t-9" }} />);
    await screen.findByRole("button", { name: /in tasks/i });
    rerender(<AddToTasks bridge={{ invoke }} callId="c-4" index={0} item={item} taskIds={{}} />);
    expect(screen.getByRole("button", { name: /add to tasks: send the pricing deck/i })).toBeTruthy();
  });

  it("names the commitment for screen readers", () => {
    render(<AddToTasks bridge={{ invoke: vi.fn() }} callId="c-1" index={0} item={item} taskIds={{}} />);
    expect(screen.getByRole("button", { name: "Add to tasks: Send the pricing deck" })).toBeTruthy();
  });

  it("computes the same key as the host (sha1 of kind, start and quote)", async () => {
    // The value src/nyx-call-tasks.js itemKey gives this item.
    expect(await itemKey(item)).toBe("1985bfa73c81");
    const edited = { ...item, text: "edited" };
    expect(await itemKey(item)).toBe(await itemKey(edited));
    expect(await itemKey(item)).not.toBe(await itemKey({ ...item, start_ms: 1 }));
  });
});
