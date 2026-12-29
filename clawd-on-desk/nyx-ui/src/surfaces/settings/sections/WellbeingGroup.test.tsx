import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createT } from "@/i18n";
import { fakeBridge } from "@/lib/fake-bridge";
import "@/lib/test-dom";
import { formatClock } from "../../reminders/model";
import Reminders from "./Reminders";
import WellbeingGroup from "./WellbeingGroup";

const SWITCHES = [
  ["Look after me", "nyxCare"],
  ["Remind me to drink water", "nyxCareWater"],
  ["Tell me when it is late", "nyxCareLate"],
  ["Jokes and quotes", "nyxCareHumour"],
] as const;
const clock = (hour: number) => formatClock(new Date(2026, 0, 1, hour).getTime());

function show(snapshot: Record<string, unknown> = {}) {
  const user = userEvent.setup();
  const update = vi.fn(async () => true);
  render(<WellbeingGroup settings={{ snapshot, update } as never} t={createT("en")} />);
  return { user, update };
}

describe("Wellbeing settings", () => {
  it("starts with everything on, a break every 50 minutes and late from 22:00", () => {
    show();
    for (const [name] of SWITCHES) expect(screen.getByRole("switch", { name })).toBeChecked();
    expect(screen.getByRole("combobox", { name: "Suggest a break every" })).toHaveTextContent("50 minutes");
    expect(screen.getByRole("combobox", { name: "Late from" })).toHaveTextContent(clock(22));
  });

  it.each(SWITCHES)("%s writes %s", async (name, key) => {
    const { user, update } = show();
    await user.click(screen.getByRole("switch", { name }));
    expect(update.mock.calls).toEqual([[key, false]]);
  });

  it("writes the break length as a number", async () => {
    const { user, update } = show();
    await user.click(screen.getByRole("combobox", { name: "Suggest a break every" }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["30 minutes", "50 minutes", "90 minutes"]);
    await user.click(screen.getByRole("option", { name: "90 minutes" }));
    expect(update.mock.calls).toEqual([["nyxCareBreakMinutes", 90]]);
  });

  it("offers the late hours in the order of the evening and writes midnight as 0", async () => {
    const { user, update } = show();
    await user.click(screen.getByRole("combobox", { name: "Late from" }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([20, 21, 22, 23, 0, 1].map(clock));
    await user.click(screen.getByRole("option", { name: clock(0) }));
    expect(update.mock.calls).toEqual([["nyxCareLateHour", 0]]);
  });

  it("shows midnight when it is stored", () => {
    show({ nyxCareLateHour: 0 });
    expect(screen.getByRole("combobox", { name: "Late from" })).toHaveTextContent(clock(0));
  });

  it("disables the others, still visible, while Look after me is off", () => {
    show({ nyxCare: false });
    expect(screen.getByRole("switch", { name: "Look after me" })).toBeEnabled();
    for (const [name] of SWITCHES.slice(1)) expect(screen.getByRole("switch", { name })).toBeDisabled();
    for (const name of ["Suggest a break every", "Late from"]) expect(screen.getByRole("combobox", { name })).toBeDisabled();
  });

  it("sits above Zoho Calendar in Reminders", async () => {
    const bridge = fakeBridge({
      "tasks.list": [],
      "calendar.getState": { connected: false, host: null, tail: null, checkedAt: null, error: null, next: null, card: [] },
    });
    render(<Reminders bridge={bridge} settings={{ snapshot: {}, update: vi.fn() } as never} t={createT("en")} />);
    const calendar = await screen.findByText("Zoho Calendar");
    expect(screen.getByText("Wellbeing").compareDocumentPosition(calendar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
