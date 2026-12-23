import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { fakeBridge } from "@/lib/fake-bridge";
import { createT } from "@/i18n";
import "@/lib/test-dom";
import ZohoCalendarGroup from "./ZohoCalendarGroup";

const off = { connected: false, host: null, tail: null, checkedAt: null, error: null, next: null, card: [] };
const on = {
  ...off, connected: true, host: "calendar.zoho.in", tail: "cdef", checkedAt: Date.parse("2026-12-23T09:00:00"),
  next: { title: "Planning", start: Date.parse("2026-12-23T10:00:00"), joinable: true },
};
const LINK = "https://calendar.zoho.in/ical/0123456789abcdef0123456789abcdef";

function show(answers: Record<string, unknown>) {
  const user = userEvent.setup();
  const bridge = fakeBridge(answers);
  render(<ZohoCalendarGroup bridge={bridge} t={createT("en")} />);
  return { user, bridge };
}

describe("Zoho Calendar settings", () => {
  it("takes a pasted link in a hidden field and then shows the connection", async () => {
    let state: object = off;
    const { user, bridge } = show({
      "calendar.getState": () => state,
      "calendar.connect": () => { state = on; return { ok: true }; },
    });
    const field = await screen.findByLabelText("Private iCal link");
    expect(field).toHaveAttribute("type", "password");
    await user.type(field, LINK);
    await user.click(screen.getByRole("button", { name: "Connect" }));
    expect(await screen.findByText(/calendar\.zoho\.in.*cdef/)).toBeInTheDocument();
    expect(screen.getByText("Planning")).toBeInTheDocument();
    expect(bridge.payloads("calendar", "connect")).toEqual([{ url: LINK }]);
  });

  it("shows why a link was refused and keeps the field", async () => {
    const { user } = show({ "calendar.getState": off, "calendar.connect": { ok: false, error: "That is not a Zoho Calendar private iCal link." } });
    await user.type(await screen.findByLabelText("Private iCal link"), "nope");
    await user.click(screen.getByRole("button", { name: "Connect" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("not a Zoho Calendar");
    expect(screen.getByLabelText("Private iCal link")).toHaveValue("nope");
  });

  it("checks now and removes the link", async () => {
    const { user, bridge } = show({ "calendar.getState": on, "calendar.checkNow": on, "calendar.disconnect": off });
    await user.click(await screen.findByRole("button", { name: "Check now" }));
    await user.click(screen.getByRole("button", { name: "Remove" }));
    expect(await screen.findByLabelText("Private iCal link")).toBeInTheDocument();
    await waitFor(() => expect(bridge.payloads("calendar", "checkNow")).toHaveLength(1));
  });

  it("offers the spoken line, off unless the setting is on", async () => {
    const update = vi.fn(async () => {});
    render(<ZohoCalendarGroup bridge={fakeBridge({ "calendar.getState": on })} settings={{ snapshot: {}, update } as never} t={createT("en")} />);
    const toggle = await screen.findByRole("switch", { name: "Say when a meeting starts" });
    expect(toggle).not.toBeChecked();
    await userEvent.setup().click(toggle);
    expect(update).toHaveBeenCalledWith("nyxMeetingVoice", true);
  });

  it("shows nothing without the calendar domain", async () => {
    const { bridge } = show({});
    await waitFor(() => expect(bridge.payloads("calendar", "getState")).toHaveLength(1));
    expect(screen.queryByText("Zoho Calendar")).not.toBeInTheDocument();
  });
});
