import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { CareCard } from "@/lib/bridge/care";
import { fakeBridge } from "@/lib/fake-bridge";
import "@/lib/test-dom";
import CareSurface from "./index";

const INTRO = "You can change this in Settings > Reminders.";
const state = (card: Partial<CareCard> | null) => ({
  card: card && { kind: "break", text: "Time for a pause.", author: null, intro: null, ...card },
  focus: null,
});

async function show(card: Partial<CareCard> | null, answers = {}) {
  const user = userEvent.setup();
  const bridge = fakeBridge({ "care.getState": state(card), ...answers });
  render(<CareSurface bridge={bridge} />);
  await screen.findByRole("heading", { level: 1 });
  return { user, bridge };
}

const labels = () => screen.queryAllByRole("button").map((button) => button.getAttribute("aria-label") ?? button.textContent);
const button = (name: string) => screen.getByRole("button", { name });

describe("care card", () => {
  it.each<[CareCard["kind"], string[]]>([
    ["break", ["Taking a break", "In 10 min", "Not now"]],
    ["meeting", ["Taking a break", "In 10 min", "Not now"]],
    ["water", ["Had some", "Not now"]],
    ["late", ["Good night"]],
    ["welcome", []],
  ])("%s has exactly its buttons, and the X", async (kind, names) => {
    await show({ kind });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Time for a pause.");
    expect(labels()).toEqual(["Dismiss", ...names]);
  });

  it.each<[CareCard["kind"], string, string]>([
    ["break", "Taking a break", "break"],
    ["break", "In 10 min", "later"],
    ["break", "Not now", "no"],
    ["break", "Dismiss", "no"],
    ["meeting", "Taking a break", "break"],
    ["meeting", "Dismiss", "no"],
    ["water", "Had some", "had"],
    ["water", "Not now", "no"],
    ["water", "Dismiss", "no"],
    ["late", "Good night", "night"],
  ])("%s: %s answers %s", async (kind, name, answer) => {
    const { user, bridge } = await show({ kind });
    await user.click(button(name));
    expect(bridge.payloads("care", "answer")).toEqual([{ button: answer }]);
    expect(bridge.app.closeSurface).not.toHaveBeenCalled();
  });

  it.each<CareCard["kind"]>(["late", "welcome"])("%s: the X only closes", async (kind) => {
    const { user, bridge } = await show({ kind });
    await user.click(button("Dismiss"));
    expect(bridge.app.closeSurface).toHaveBeenCalledTimes(1);
    expect(bridge.payloads("care", "answer")).toEqual([]);
  });

  it("takes one answer per card, and answers the next card again", async () => {
    const { user, bridge } = await show({});
    await user.click(button("In 10 min"));
    for (const each of screen.getAllByRole("button")) expect(each).toBeDisabled();
    await user.click(button("Taking a break"));
    await user.click(button("Dismiss"));
    expect(bridge.payloads("care", "answer")).toEqual([{ button: "later" }]);
    act(() => bridge.emit("care", "changed", state({ kind: "water" })));
    await user.click(button("Had some"));
    expect(bridge.payloads("care", "answer")).toEqual([{ button: "later" }, { button: "had" }]);
  });

  it("can be answered again when the answer did not arrive", async () => {
    const { user } = await show({}, { "care.answer": () => Promise.reject(new Error("gone")) });
    await user.click(button("Not now"));
    await waitFor(() => expect(button("Not now")).toBeEnabled());
  });

  it("names the author of a quote and draws each line of a verse as a block of its own", async () => {
    const text = "What is this life if, full of care,\nWe have no time to stand and stare.";
    await show({ kind: "welcome", text, author: "W. H. Davies" });
    expect(screen.getByText("W. H. Davies")).toBeInTheDocument();
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.textContent).toBe(text);
    expect([...heading.children].map((line) => line.textContent?.trim())).toEqual(text.split("\n"));
    for (const line of heading.children) expect(line).toHaveClass("block", "pl-3", "-indent-3");
  });

  it("draws other words without an indent", async () => {
    await show({});
    expect(screen.getByRole("heading", { level: 1 }).children).toHaveLength(0);
  });

  it("shows the introduction only when it is sent", async () => {
    const { bridge } = await show({ intro: INTRO });
    expect(screen.getByText(INTRO)).toBeInTheDocument();
    act(() => bridge.emit("care", "changed", state({})));
    expect(screen.queryByText(INTRO)).not.toBeInTheDocument();
  });

  it("shows nothing without a card, and never takes the focus", async () => {
    const { bridge } = await show(null);
    expect(screen.getByRole("heading", { level: 1 })).toHaveClass("sr-only");
    expect(labels()).toEqual([]);
    act(() => bridge.emit("care", "changed", state({})));
    expect(button("Not now")).toBeInTheDocument();
    expect(document.body).toHaveFocus();
    act(() => bridge.emit("care", "changed", state(null)));
    expect(labels()).toEqual([]);
  });
});
