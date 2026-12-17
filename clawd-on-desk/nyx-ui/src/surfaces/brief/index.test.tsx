import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { fakeBridge, type Answer } from "@/lib/fake-bridge";
import "@/lib/test-dom";
import BriefSurface from "./index";
import fixture from "../../../tools/fixtures/brief.json";

const first = fixture["brief.list"][0];
const second = fixture["brief.list"][1];
const NAME = fixture["brief.get"].title;

// brief.get answers by id: the fixture call for the first, a bare done call for any other.
function answers(over: Record<string, Answer> = {}): Record<string, Answer> {
  return {
    "brief.list": fixture["brief.list"],
    "brief.get": (p: unknown) => {
      const id = (p as { id: string }).id;
      if (id === first.id) return fixture["brief.get"];
      const row = fixture["brief.list"].find((c) => c.id === id);
      return row ? { ...row, scope: "actions", taskIds: {}, brief: { items: [], summary: [], email: "", transcript: [] } } : null;
    },
    ...over,
  };
}

afterEach(() => window.history.replaceState(null, "", "/"));

describe("Brief surface", () => {
  it("lists the calls and opens the newest", async () => {
    const bridge = fakeBridge(answers());
    render(<BriefSurface bridge={bridge} />);
    expect(await screen.findByRole("heading", { level: 1, name: NAME })).toBeTruthy();
    const list = screen.getByRole("list", { name: "Calls" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(fixture["brief.list"].length);
    expect(within(list).getByRole("button", { name: /^Q3 pricing review/ }).getAttribute("aria-current")).toBe("true");
    expect(bridge.payloads("brief", "get")).toEqual([{ id: first.id }]);
  });

  it("reads the call you pick from the host", async () => {
    const bridge = fakeBridge(answers());
    render(<BriefSurface bridge={bridge} />);
    await screen.findByRole("heading", { level: 1, name: NAME });
    await userEvent.click(screen.getByRole("button", { name: /^Weekly sync with Acme/ }));
    expect(await screen.findByRole("heading", { level: 1, name: second.title })).toBeTruthy();
    expect(bridge.payloads("brief", "get").at(-1)).toEqual({ id: second.id });
  });

  it("opens the call named by ?section=, as app.openSurface sends it", async () => {
    window.history.replaceState(null, "", "/host.html?surface=brief&section=" + second.id);
    render(<BriefSurface bridge={fakeBridge(answers())} />);
    expect(await screen.findByRole("heading", { level: 1, name: second.title })).toBeTruthy();
  });

  it("switches to the call pushed as app:section on the open window", async () => {
    const bridge = fakeBridge(answers());
    render(<BriefSurface bridge={bridge} />);
    await screen.findByRole("heading", { level: 1, name: NAME });
    act(() => bridge.emit("app", "section", { section: second.id }));
    expect(await screen.findByRole("heading", { level: 1, name: second.title })).toBeTruthy();
  });

  it("asks before deleting a call, then removes it and reads the list again", async () => {
    const bridge = fakeBridge(answers());
    render(<BriefSurface bridge={bridge} />);
    await screen.findByRole("heading", { level: 1, name: NAME });
    await userEvent.click(screen.getByRole("button", { name: "Delete Weekly sync with Acme" }));
    expect(await screen.findByText("Delete this call?")).toBeTruthy();
    expect(bridge.payloads("brief", "remove")).toEqual([]);
    const before = bridge.payloads("brief", "list").length;
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(bridge.payloads("brief", "remove")).toEqual([{ id: second.id }]));
    await waitFor(() => expect(bridge.payloads("brief", "list").length).toBeGreaterThan(before));
    await waitFor(() => expect(screen.queryByText("Delete this call?")).toBeNull());
  });

  it("keeps the dialog open and says why when a delete is refused", async () => {
    const bridge = fakeBridge(answers({ "brief.remove": () => Promise.reject(new Error("Stop the recording first")) }));
    render(<BriefSurface bridge={bridge} />);
    await screen.findByRole("heading", { level: 1, name: NAME });
    await userEvent.click(screen.getByRole("button", { name: "Delete Weekly sync with Acme" }));
    await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Stop the recording first");
    expect(screen.getByText("Delete this call?")).toBeTruthy();
  });

  it("does not delete when the dialog is cancelled", async () => {
    const bridge = fakeBridge(answers());
    render(<BriefSurface bridge={bridge} />);
    await screen.findByRole("heading", { level: 1, name: NAME });
    await userEvent.click(screen.getByRole("button", { name: "Delete Weekly sync with Acme" }));
    await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByText("Delete this call?")).toBeNull());
    expect(bridge.payloads("brief", "remove")).toEqual([]);
  });

  it("reads the calls again when the host says they changed", async () => {
    const bridge = fakeBridge(answers());
    render(<BriefSurface bridge={bridge} />);
    await screen.findByRole("heading", { level: 1, name: NAME });
    const before = bridge.payloads("brief", "list").length;
    act(() => bridge.emit("brief", "calls-changed", undefined));
    await waitFor(() => expect(bridge.payloads("brief", "list").length).toBeGreaterThan(before));
  });

  it("shows the stage a running brief is in from the progress push", async () => {
    const running = { ...first, status: "processing", scope: "actions", taskIds: {} };
    const bridge = fakeBridge(answers({ "brief.list": [running], "brief.get": running }));
    render(<BriefSurface bridge={bridge} />);
    expect(await screen.findByText("Making the brief")).toBeTruthy();
    act(() => bridge.emit("brief", "progress", { callId: first.id, status: "waiting_for_chat", progress: 0.3 }));
    expect(await screen.findByText("Waiting for your chat to finish")).toBeTruthy();
    expect(screen.getByText("30%")).toBeTruthy();
  });

  it("says so when the host cannot be read, and recovers on Try again", async () => {
    let fail = true;
    const bridge = fakeBridge(answers({ "brief.list": () => (fail ? Promise.reject(new Error("No handler for brief.list")) : fixture["brief.list"]) }));
    render(<BriefSurface bridge={bridge} />);
    expect(await screen.findByText("Call briefs could not be loaded")).toBeTruthy();
    expect(screen.getByText(/No handler for brief.list/)).toBeTruthy();
    fail = false;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { level: 1, name: NAME })).toBeTruthy();
  });

  it("explains an empty list and offers to take notes", async () => {
    const bridge = fakeBridge(answers({ "brief.list": [] }));
    render(<BriefSurface bridge={bridge} />);
    expect(await screen.findByText("No call briefs yet")).toBeTruthy();
    expect(screen.getByText(/Nothing is recorded until you click Start/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Take notes on this call" }));
    expect(bridge.payloads("brief", "offer")).toHaveLength(1);
  });

  it("says when the open call has gone", async () => {
    const bridge = fakeBridge(answers({ "brief.get": null }));
    render(<BriefSurface bridge={bridge} />);
    expect(await screen.findByText("This call is no longer available")).toBeTruthy();
  });
});
