import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import BriefView from "./BriefView";
import type { CallDetail } from "./types";
import fixture from "../../../tools/fixtures/brief.json";

const call = fixture["brief.get"] as unknown as CallDetail;
// BriefView needs only invoke and on, so the test bridge is exactly that.
const bridge = (over = {}) => ({ invoke: vi.fn().mockResolvedValue(undefined), on: () => () => {}, ...over }) as any;
const items = call.brief!.items;

describe("BriefView", () => {
  it("shows every commitment with its verbatim quote, who and when", () => {
    render(<BriefView call={call} bridge={bridge()} />);
    const section = screen.getByRole("region", { name: /commitments/i });
    for (const item of items.filter((i) => i.kind === "commitment")) {
      expect(within(section).getByText(item.quote, { exact: false })).toBeTruthy();
    }
    expect(within(section).getAllByText(/^(You|Them)$/).length).toBeGreaterThan(0);
    expect(within(section).getAllByText("No date said").length).toBeGreaterThan(0);
    expect(within(section).getByText("by the 3rd", { selector: "span" })).toBeTruthy();
    expect(within(section).getByText("[01:18]", { exact: false })).toBeTruthy();
  });

  it("labels objections and signals as possible, and hides them when absent", () => {
    const { rerender } = render(<BriefView call={call} bridge={bridge()} />);
    expect(screen.getByRole("region", { name: /possible objections/i })).toBeTruthy();
    const signals = screen.getByRole("region", { name: /possible signals/i });
    expect(within(signals).getByText("Decision maker")).toBeTruthy();
    expect(within(signals).getByText("Competitor")).toBeTruthy();
    expect(screen.getAllByText(/Possible: check the quote/).length).toBe(2);
    const actionsOnly = { ...call, brief: { ...call.brief!, items: items.filter((i) => i.kind === "commitment") } };
    rerender(<BriefView call={actionsOnly} bridge={bridge()} />);
    expect(screen.queryByRole("region", { name: /objections/i })).toBeNull();
    expect(screen.queryByRole("region", { name: /signals/i })).toBeNull();
  });

  it("says when Claude wrote the brief, and says nothing for a local one", () => {
    const { rerender } = render(<BriefView call={{ ...call, brief: { ...call.brief!, engine: "claude" } }} bridge={bridge()} />);
    expect(screen.getByText(/Written by Claude from the transcript/)).toBeTruthy();
    rerender(<BriefView call={{ ...call, brief: { ...call.brief!, engine: "local" } }} bridge={bridge()} />);
    expect(screen.queryByText(/Written by Claude/)).toBeNull();
  });

  it("hides objections and signals unless the call was made with the full scope", () => {
    render(<BriefView call={{ ...call, scope: "actions" }} bridge={bridge()} />);
    expect(screen.getByRole("region", { name: /commitments/i })).toBeTruthy();
    expect(screen.queryByRole("region", { name: /objections/i })).toBeNull();
    expect(screen.queryByRole("region", { name: /signals/i })).toBeNull();
  });

  it("copies the email through the host and filters the transcript", async () => {
    const b = bridge();
    render(<BriefView call={call} bridge={b} />);
    await userEvent.click(screen.getByRole("button", { name: /copy/i }));
    expect(b.invoke).toHaveBeenCalledWith("brief", "copy", { text: call.brief!.email });
    expect(await screen.findByText("Copied to the clipboard.")).toBeTruthy();
    await userEvent.type(screen.getByRole("searchbox", { name: /search transcript/i }), "pricing");
    const lines = screen.getAllByTestId("transcript-line");
    expect(lines.length).toBeGreaterThan(0);
    lines.forEach((l) => expect(l.textContent!.toLowerCase()).toContain("pricing"));
    expect(document.querySelectorAll("mark").length).toBeGreaterThan(0);
  });

  it("says so when the copy fails", async () => {
    const b = bridge({ invoke: vi.fn().mockRejectedValue(new Error("no clipboard")) });
    render(<BriefView call={call} bridge={b} />);
    await userEvent.click(screen.getByRole("button", { name: /copy/i }));
    expect(await screen.findByText("Nyx could not copy the email.")).toBeTruthy();
  });

  it("shows no transcript or summary for a redacted call", () => {
    render(<BriefView call={{ ...call, mode: "redacted", brief: { ...call.brief!, summary: [], transcript: [] } }} bridge={bridge()} />);
    expect(screen.getByText(/transcript not kept/i)).toBeTruthy();
    expect(screen.queryByRole("region", { name: /summary/i })).toBeNull();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("says when a transcript was too long to keep and when there is none", () => {
    const { rerender } = render(<BriefView call={{ ...call, brief: { ...call.brief!, transcript: [], transcriptDropped: true } }} bridge={bridge()} />);
    expect(screen.getByText(/transcript too long to keep/i)).toBeTruthy();
    rerender(<BriefView call={{ ...call, brief: { ...call.brief!, transcript: [] } }} bridge={bridge()} />);
    expect(screen.getByText(/no speech was transcribed/i)).toBeTruthy();
  });

  it("shows 400 transcript lines at a time", async () => {
    const lines = Array.from({ length: 450 }, (_, i) => ({ speaker: i % 2 ? "Them" : "You", start_ms: i * 1000, text: "line number " + i }));
    render(<BriefView call={{ ...call, brief: { ...call.brief!, transcript: lines } }} bridge={bridge()} />);
    expect(screen.getAllByTestId("transcript-line")).toHaveLength(400);
    await userEvent.click(screen.getByRole("button", { name: /show more \(50 left\)/i }));
    expect(screen.getAllByTestId("transcript-line")).toHaveLength(450);
    expect(screen.queryByRole("button", { name: /show more/i })).toBeNull();
  });

  it("explains a call that is still being made, and cancels it", async () => {
    const b = bridge();
    const running: CallDetail = { ...call, status: "processing", brief: undefined, progress: { status: "waiting_for_chat", progress: 0.4 } };
    render(<BriefView call={running} bridge={b} />);
    expect(screen.getByText("Waiting for your chat to finish")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Brief progress" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: /commitments/i })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(b.invoke).toHaveBeenCalledWith("brief", "cancel", { id: call.id });
  });

  it("while the engine cannot be reached, says so and shows no progress bar", () => {
    const waiting: CallDetail = { ...call, status: "processing", brief: undefined, progress: { status: "waiting_for_engine", progress: 0 } };
    render(<BriefView call={waiting} bridge={bridge()} />);
    expect(screen.getByRole("heading", { name: "Waiting for Nyx's engine to start" })).toBeTruthy();
    expect(screen.queryByRole("progressbar", { name: "Brief progress" })).toBeNull();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
  });

  it("prefers the live progress push over the stored one", () => {
    const running: CallDetail = { ...call, status: "processing", brief: undefined, progress: 0.1 };
    render(<BriefView call={running} bridge={bridge()} live={{ status: "writing", progress: 0.9 }} />);
    expect(screen.getByText("Writing the follow-up")).toBeTruthy();
    expect(screen.getByText("90%")).toBeTruthy();
  });

  it("shows why a brief failed and retries it", async () => {
    const b = bridge();
    render(<BriefView call={{ ...call, status: "failed", brief: undefined, error: "whisper-server did not start" }} bridge={b} />);
    expect(screen.getByText("whisper-server did not start")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(b.invoke).toHaveBeenCalledWith("brief", "retry", { id: call.id });
  });

  it("shows a refused action as an alert", async () => {
    const b = bridge({ invoke: vi.fn().mockRejectedValue(new Error("Nothing to retry")) });
    render(<BriefView call={{ ...call, status: "failed", brief: undefined, error: "x" }} bridge={b} />);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Nothing to retry");
  });

  it("waits for the engine while a call is queued", () => {
    render(<BriefView call={{ ...call, status: "queued", brief: undefined }} bridge={bridge()} />);
    expect(screen.getByText("Waiting for Nyx's engine to start")).toBeTruthy();
  });

  it("explains a partial call and a redacted one", () => {
    render(<BriefView call={{ ...call, partial: "device-lost", mode: "redacted" }} bridge={bridge()} />);
    expect(screen.getByText(/audio device disconnected/i)).toBeTruthy();
    expect(screen.getByText(/names and numbers are replaced/i)).toBeTruthy();
    expect(screen.getByText("Partial")).toBeTruthy();
  });

  it("copes with a call whose brief is missing or empty", () => {
    render(<BriefView call={{ ...call, brief: { items: [], summary: [], email: "", transcript: [] } }} bridge={bridge()} />);
    expect(screen.getByText(/no commitments were found/i)).toBeTruthy();
    expect(screen.getByText(/no follow-up email/i)).toBeTruthy();
    expect(screen.getByText(/no speech was measured/i)).toBeTruthy();
  });
});
