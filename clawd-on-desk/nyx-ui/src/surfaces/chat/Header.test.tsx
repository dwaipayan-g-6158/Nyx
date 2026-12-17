import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { EngineInfo } from "@/lib/chat/engine";
import { blockingFindings, formatFindings, runAxe } from "@/test/a11y";
import { Header } from "./Header";

function renderHeader(engine?: EngineInfo | null) {
  const noop = vi.fn();
  return render(
    <Header mode="conversation" onMode={noop} health={{ kind: "online" }} incognito={false} historyOpen={false} onToggleHistory={noop} onNew={noop} onClose={noop} engine={engine} />,
  );
}
const chip = () => screen.queryByRole("status", { name: /^Answered by/ });

describe("Header engine chip", () => {
  it("shows Claude and the model's name when Claude answered", () => {
    renderHeader({ engine: "claude", model: "claude-sonnet-5-5" });
    expect(chip()).toHaveTextContent("Claude · Sonnet 5.5");
    expect(chip()).toHaveAccessibleName("Answered by Claude, Sonnet 5.5");
  });

  it("shows the model id itself when it is not one the chat knows, and plain Claude without a model", () => {
    const { unmount } = renderHeader({ engine: "claude", model: "claude-future-9" });
    expect(chip()).toHaveTextContent("Claude · claude-future-9");
    unmount();
    renderHeader({ engine: "claude" });
    expect(chip()).toHaveTextContent(/^Claude$/);
    expect(chip()).toHaveAccessibleName("Answered by Claude");
  });

  it("says the local model answered when Claude was unavailable, never the raw reason code", () => {
    renderHeader({ engine: "local", fallback: "first_event_timeout" });
    expect(chip()).toHaveTextContent("Local · Claude unavailable");
    expect(chip()).toHaveAccessibleName("Answered by the local model because Claude was unavailable");
    expect(document.body).not.toHaveTextContent("first_event_timeout");
    expect(chip()?.getAttribute("title") ?? "").not.toContain("first_event_timeout");
  });

  it.each([
    ["Claude", { engine: "claude", model: "claude-sonnet-5-5" }],
    ["a local fallback", { engine: "local", fallback: "timeout" }],
  ] as [string, EngineInfo][])("has no serious axe violations with the chip for %s", async (_name, engine) => {
    const { container } = renderHeader(engine);
    expect(chip()).not.toBeNull();
    const blocking = blockingFindings(await runAxe(container));
    expect(formatFindings(blocking)).toBe("");
  });

  it("shows nothing for a local reply without a fallback, before any reply, or with no engine info", () => {
    const { unmount } = renderHeader({ engine: "local" });
    expect(chip()).toBeNull();
    expect(screen.queryByText(/Local/)).toBeNull();
    unmount();
    const again = renderHeader(null);
    expect(chip()).toBeNull();
    again.unmount();
    renderHeader();
    expect(chip()).toBeNull();
  });
});
