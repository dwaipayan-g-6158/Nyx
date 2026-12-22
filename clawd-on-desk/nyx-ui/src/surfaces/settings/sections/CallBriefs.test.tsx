import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { fakeBridge } from "@/lib/fake-bridge";
import "@/lib/test-dom";
import Settings from "../Settings";

const initial = { nyxCallDetect: true, nyxCallConsentDefault: "local-only", nyxCallRetentionDays: 30, nyxCallBriefScope: "actions" };

afterEach(() => window.history.replaceState(null, "", "/"));

async function show(answers = {}, snapshot: Record<string, unknown> = {}) {
  window.history.replaceState(null, "", "/host.html?surface=settings&section=call-briefs");
  const user = userEvent.setup();
  const bridge = fakeBridge(answers, { ...initial, ...snapshot });
  render(<Settings bridge={bridge} />);
  await screen.findByRole("heading", { level: 1, name: "Call briefs" });
  return { user, bridge };
}

describe("Call briefs", () => {
  it("is in the navigation after Privacy", async () => {
    await show();
    const tabs = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(tabs.indexOf("Call briefs")).toBe(tabs.indexOf("Privacy") + 1);
  });

  it("writes each pref through settings.update", async () => {
    const { user, bridge } = await show();
    await user.click(screen.getByRole("switch", { name: /possible objections/i }));
    await user.click(screen.getByRole("switch", { name: /offer to take notes/i }));
    expect(bridge.payloads("settings", "update")).toEqual([
      { key: "nyxCallBriefScope", value: "full" },
      { key: "nyxCallDetect", value: false },
    ]);
  });

  it("starts from the stored prefs and says the possible items are less reliable", async () => {
    await show({}, { nyxCallBriefScope: "full", nyxCallDetect: false });
    expect(screen.getByRole("switch", { name: /possible objections/i })).toBeChecked();
    expect(screen.getByRole("switch", { name: /offer to take notes/i })).not.toBeChecked();
    expect(screen.getByText(/less reliable than commitments/i)).toBeInTheDocument();
  });

  it("has a Claude briefs switch, off by default, that says only Announced calls go to Anthropic", async () => {
    const { user, bridge } = await show();
    const sw = screen.getByRole("switch", { name: /write briefs with claude/i });
    expect(sw).not.toBeChecked();
    expect(screen.getByText(/transcript of a call recorded as Announced is sent to Anthropic/i)).toBeInTheDocument();
    expect(screen.getByText(/Local only and Redacted calls always stay on this PC/i)).toBeInTheDocument();
    await user.click(sw);
    expect(bridge.payloads("settings", "update")).toEqual([{ key: "nyxCallBriefsClaude", value: true }]);
  });

  it("writes the default consent mode", async () => {
    const { user, bridge } = await show();
    await user.click(screen.getByRole("combobox", { name: /default consent mode/i }));
    await user.click(await screen.findByRole("option", { name: "Redacted" }));
    await waitFor(() => expect(bridge.payloads("settings", "update")).toEqual([{ key: "nyxCallConsentDefault", value: "redacted" }]));
  });

  it("keeps calls for 1 to 365 days and writes when the field is left, not on each key", async () => {
    const { user, bridge } = await show();
    const days = screen.getByRole("spinbutton", { name: /keep calls for/i });
    expect(days).toHaveValue(30);
    await user.clear(days);
    await user.type(days, "7");
    expect(bridge.payloads("settings", "update")).toEqual([]);
    await user.tab();
    await waitFor(() => expect(bridge.payloads("settings", "update")).toEqual([{ key: "nyxCallRetentionDays", value: 7 }]));
    await user.clear(days);
    await user.type(days, "9999{Enter}");
    await waitFor(() => expect(bridge.payloads("settings", "update").at(-1)).toEqual({ key: "nyxCallRetentionDays", value: 365 }));
    expect(days).toHaveValue(365);
  });

  it("puts the stored days back when the field is left empty", async () => {
    const { user, bridge } = await show();
    const days = screen.getByRole("spinbutton", { name: /keep calls for/i });
    await user.clear(days);
    await user.tab();
    expect(days).toHaveValue(30);
    expect(bridge.payloads("settings", "update")).toEqual([]);
  });

  it("shows the recording policy notice", async () => {
    await show();
    expect(screen.getByText(/employer's recording policy applies, Zoho Meeting included/)).toBeInTheDocument();
    expect(screen.getByText(/deletes the audio once it has been transcribed/)).toBeInTheDocument();
  });

  it("deletes all calls only after confirming, and names the count", async () => {
    const { user, bridge } = await show({ "brief.list": [{ id: "c-1" }, { id: "c-2" }] });
    await user.click(screen.getByRole("button", { name: /delete all calls/i }));
    expect(bridge.payloads("brief", "removeAll")).toEqual([]);
    expect(await screen.findByText(/2 calls/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /^delete$/i }));
    await waitFor(() => expect(bridge.payloads("brief", "removeAll")).toHaveLength(1));
    expect(await screen.findByText("All calls were deleted.")).toBeInTheDocument();
  });

  it("says 1 call for one, and nothing is deleted when cancelled", async () => {
    const { user, bridge } = await show({ "brief.list": [{ id: "c-1" }] });
    await user.click(screen.getByRole("button", { name: /delete all calls/i }));
    expect(await screen.findByText(/1 call\b/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(bridge.payloads("brief", "removeAll")).toEqual([]);
  });

  it("keeps the dialog open and shows why when the host refuses", async () => {
    const { user } = await show({ "brief.list": [{ id: "c-1" }], "brief.removeAll": () => Promise.reject(new Error("Stop the recording first")) });
    await user.click(screen.getByRole("button", { name: /delete all calls/i }));
    await user.click(await screen.findByRole("button", { name: /^delete$/i }));
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Stop the recording first")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^delete$/i })).toBeInTheDocument();
  });

  it("treats the host's { ok: false } refusal as a refusal, not as deleted", async () => {
    const { user, bridge } = await show({ "brief.list": [{ id: "c-1" }], "brief.removeAll": { ok: false, error: "Wait for the brief or cancel it" } });
    await user.click(screen.getByRole("button", { name: /delete all calls/i }));
    await user.click(await screen.findByRole("button", { name: /^delete$/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Wait for the brief or cancel it");
    expect(bridge.payloads("brief", "removeAll")).toHaveLength(1);
    expect(screen.queryByText("All calls were deleted.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^delete$/i })).toBeInTheDocument();
  });

  it("drops Electron's wrapper from a thrown refusal", async () => {
    const wrapped = new Error("Error invoking remote method 'nyx-ui:invoke': Error: Stop the recording first");
    const { user } = await show({ "brief.list": [{ id: "c-1" }], "brief.removeAll": () => Promise.reject(wrapped) });
    await user.click(screen.getByRole("button", { name: /delete all calls/i }));
    await user.click(await screen.findByRole("button", { name: /^delete$/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/^Stop the recording first$/);
  });

  it("still offers to delete when the calls cannot be counted", async () => {
    const { user } = await show({ "brief.list": () => Promise.reject(new Error("offline")) });
    await user.click(screen.getByRole("button", { name: /delete all calls/i }));
    expect(await screen.findByText(/every call brief/i)).toBeTruthy();
  });
});
