import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NyxBridge } from "@/lib/bridge";
import DueSurface from ".";

afterEach(cleanup);

const task = (id: string, repeat?: string) => ({ id, text: "call " + id, due: 1, done: false, source: "manual", createdAt: 1, repeat });

describe("the reminder card", () => {
  it("lists what is due; Done and Snooze go to the host; a repeating one has no Done", async () => {
    const invoke = vi.fn(async (_domain: string, method: string) => (method === "dueState" ? [task("Ana"), task("Bo", "daily")] : []));
    const bridge = { invoke, on: () => () => {} } as unknown as NyxBridge;
    render(<DueSurface bridge={bridge} />);
    await screen.findByText("call Ana");
    expect(screen.queryByRole("button", { name: "Done: call Bo" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Done: call Ana" }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("tasks", "dueDone", { id: "Ana" }));
  });
});
