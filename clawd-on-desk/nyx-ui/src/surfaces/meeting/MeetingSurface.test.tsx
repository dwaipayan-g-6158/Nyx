import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { fakeBridge } from "@/lib/fake-bridge";
import "@/lib/test-dom";
import MeetingSurface, { heading } from "./index";

const state = (card: unknown[]) => ({ connected: true, host: "calendar.zoho.in", tail: "cdef", checkedAt: 0, error: null, next: null, card });
const soon = () => ({ key: "a@1", title: "Planning", start: Date.now() + 5 * 60000, joinable: true });

async function show(card: unknown[], answers = {}) {
  const user = userEvent.setup();
  const bridge = fakeBridge({ "calendar.getState": state(card), ...answers });
  render(<MeetingSurface bridge={bridge} />);
  await screen.findByRole("heading", { level: 1 });
  return { user, bridge };
}

describe("meeting card", () => {
  it("names the time left", () => {
    expect(heading(10 * 60000, 5 * 60000)).toBe("Meeting in 5 min");
    expect(heading(0, 0)).toBe("Meeting starting now");
    expect(heading(0, 3 * 60000)).toBe("Meeting started 3 min ago");
  });

  it("joins by key, never by address", async () => {
    const { user, bridge } = await show([soon()], { "calendar.join": { ok: true } });
    await user.click(screen.getByRole("button", { name: "Join Planning" }));
    await waitFor(() => expect(bridge.payloads("calendar", "join")).toEqual([{ key: "a@1" }]));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says when the meeting could not be opened", async () => {
    const { user } = await show([soon()], { "calendar.join": { ok: false } });
    await user.click(screen.getByRole("button", { name: "Join Planning" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("could not open");
  });

  it("offers Remind me at start and Dismiss", async () => {
    const { user, bridge } = await show([soon()]);
    await user.click(screen.getByRole("button", { name: "Remind me at start" }));
    await user.click(screen.getAllByRole("button", { name: "Dismiss" })[1]);
    await waitFor(() => expect(bridge.payloads("calendar", "dismiss")).toHaveLength(1));
    expect(bridge.payloads("calendar", "snooze")).toHaveLength(1);
  });

  it("has no Join without a link and no snooze once started, and follows a push", async () => {
    const { bridge } = await show([{ ...soon(), start: Date.now() - 60000, joinable: false }]);
    expect(screen.queryByRole("button", { name: /^join/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remind me at start" })).not.toBeInTheDocument();
    bridge.emit("calendar", "changed", state([soon()]));
    expect(await screen.findByRole("button", { name: "Join Planning" })).toBeInTheDocument();
  });
});
