import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { fakeBridge } from "@/lib/fake-bridge";
import "@/lib/test-dom";
import Settings from "../Settings";

// Radix Select and dialogs call browser APIs jsdom does not have.
beforeAll(() => {
  const proto = Element.prototype as unknown as Record<string, unknown>;
  proto.hasPointerCapture ??= () => false;
  proto.setPointerCapture ??= () => {};
  proto.releasePointerCapture ??= () => {};
  proto.scrollIntoView ??= () => {};
});
afterEach(() => window.history.replaceState(null, "", "/"));

const NOTE = { id: "n1", text: "Name: Alex", category: "personal", tags: [], pinned: false, createdAt: 1 };

async function show(answers: Record<string, unknown> = {}) {
  window.history.replaceState(null, "", "/host.html?surface=settings&section=memory");
  const user = userEvent.setup();
  const bridge = fakeBridge({
    "memory.list": [NOTE],
    "memory.suggestions": [],
    "memory.getState": { incognito: false, recall: false, historyDays: 30, noteCount: 1 },
    "memory.setRecall": undefined,
    "memory.clearAll": { notes: 1, conversations: 0 },
    ...answers,
  });
  render(<Settings bridge={bridge} />);
  await screen.findByRole("heading", { level: 1, name: "Memory" });
  return { user, bridge };
}

describe("Settings > Memory", () => {
  it("has the Recall switch and writes it through the memory domain", async () => {
    const { user, bridge } = await show();
    const recall = await screen.findByRole("switch", { name: "Recall recent chats" });
    expect(recall).not.toBeChecked();
    await user.click(recall);
    expect(bridge.payloads("memory", "setRecall")).toEqual([{ on: true }]);
  });

  it("Delete all memory asks for confirmation, then clears everything in one call", async () => {
    const { user, bridge } = await show();
    await user.click(await screen.findByRole("button", { name: "Delete all memory" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete all memory?" });
    expect(bridge.payloads("memory", "clearAll")).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: "Delete all" }));
    await waitFor(() => expect(bridge.payloads("memory", "clearAll")).toHaveLength(1));
  });
});
