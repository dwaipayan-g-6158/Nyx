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

  // jsdom applies no media query, so this pins the classes that the screenshots at 360, 440 and 560 px checked:
  // under 400px the chip stays visible as an icon (only its text is sr-only), and the text is cut to its first word under 520px.
  it("keeps the chip itself visible at every width: only its text is hidden under 400px", () => {
    renderHeader({ engine: "local", fallback: "timeout" });
    const pill = chip()!;
    expect(pill.className).not.toContain("sr-only");
    expect(pill.querySelector("svg")).not.toBeNull();
    const text = pill.querySelector("span.truncate")!;
    expect(text.className).toContain("[@media(max-width:400px)]:sr-only");
    expect(text.querySelector("span")!.className).toContain("[@media(max-width:520px)]:hidden");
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

// With a chip the row is short of room from 401px up to about 620px (measured with tools/shot-chat.mjs, scenarios claude
// and claude-conversation): the status word and the chip text both got cut to "Re…" and "Cla…". The chip says which
// engine answered, so it keeps the room and the word steps aside, up to the width where both fit. jsdom applies no media
// query, so these pin the classes that the screenshot sweep checked.
describe("Header status word beside the engine chip", () => {
  const word = () => screen.getByText("Ready");

  it.each([
    ["Claude", { engine: "claude", model: "claude-sonnet-5-5" }],
    ["a local fallback", { engine: "local", fallback: "timeout" }],
  ] as [string, EngineInfo][])("leaves the word to screen readers up to 625px when the chip for %s shows, and keeps the dot and the tooltip", (_name, engine) => {
    renderHeader(engine);
    expect(word().className).toContain("[@media(max-width:625px)]:sr-only");
    expect(word().parentElement).toHaveAttribute("title", "Ready");
    expect(word().parentElement!.querySelector("span[aria-hidden]")).not.toBeNull();
  });

  it("keeps the word visible down to 400px when there is no chip", () => {
    renderHeader(null);
    expect(word().className).toContain("[@media(max-width:400px)]:sr-only");
    expect(word().className).not.toContain("625px");
  });
});

describe("Header delete", () => {
  const renderDelete = (canDelete: boolean) => {
    const onDelete = vi.fn();
    const noop = vi.fn();
    render(<Header mode="compact" onMode={noop} health={{ kind: "online" }} incognito={false} historyOpen={false} onToggleHistory={noop} onNew={noop} onClose={noop} canDelete={canDelete} onDelete={onDelete} />);
    return onDelete;
  };

  it("offers Delete chat when there is a conversation to delete, and only then", () => {
    const onDelete = renderDelete(true);
    screen.getByRole("button", { name: "Delete chat" }).click();
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("has no Delete chat button for an empty chat", () => {
    renderDelete(false);
    expect(screen.queryByRole("button", { name: "Delete chat" })).toBeNull();
  });
});

// The 440 px Compact window was checked with tools/shot-chat.mjs (snip scenario): the delete control fits beside
// New chat and Close in the 36 px header. jsdom does no layout, so this pins the parts that check relied on.
describe("Header in Compact with a chat to delete", () => {
  it("keeps the 36 px header and shows Delete chat beside New chat and Close, on one row", () => {
    const noop = vi.fn();
    render(<Header mode="compact" compact onMode={noop} health={{ kind: "online" }} incognito={false} historyOpen={false} onToggleHistory={noop} onNew={noop} onClose={noop} canDelete onDelete={noop} />);
    const header = screen.getByRole("banner");
    expect(header.className).toContain("h-9");
    expect(header.className).not.toContain("h-11");
    expect(header.className).not.toContain("flex-wrap");
    const names = [...header.querySelectorAll("button")].map((b) => b.getAttribute("aria-label"));
    expect(names.slice(-3)).toEqual(["Delete chat", "New chat", "Close"]);
    expect(names).not.toContain("Show chats");
  });
});
// The grouped look (checked with tools/shot-chat.mjs at 360 to 760 px, dark and light). jsdom does no layout or paint, so these pin
// the parts that look relied on: the hairlines are decoration only and leave first when the row is short, the engine chip and the
// selected mode carry the accent, and Delete chat turns red on hover instead of looking like New chat.
describe("Header grouping and accents", () => {
  const renderFull = (engine?: EngineInfo | null) => {
    const noop = vi.fn();
    render(
      <Header mode="conversation" onMode={noop} health={{ kind: "online" }} incognito={false} historyOpen={false} onToggleHistory={noop} onNew={noop} onClose={noop} engine={engine} engineSlot={<button type="button">Engine</button>} canFind onFind={noop} canDelete onDelete={noop} />,
    );
    return screen.getByRole("banner");
  };
  const dividers = (header: HTMLElement) => [...header.querySelectorAll("span.w-px")];

  it("separates engine, modes, actions and Close with hairlines that screen readers skip and short rows drop", () => {
    const header = renderFull();
    expect(dividers(header)).toHaveLength(3);
    for (const d of dividers(header)) {
      expect(d).toHaveAttribute("aria-hidden", "true");
      expect(d.className).toContain("[@media(max-width:480px)]:hidden");
    }
    const kids = [...header.children];
    const close = screen.getByRole("button", { name: "Close" });
    expect(kids[kids.indexOf(close) - 1]).toBe(dividers(header)[2]);
  });

  it("has no hairline for the engine group when there is no engine control", () => {
    const noop = vi.fn();
    render(<Header mode="compact" onMode={noop} health={{ kind: "online" }} incognito={false} historyOpen={false} onToggleHistory={noop} onNew={noop} onClose={noop} />);
    expect(dividers(screen.getByRole("banner"))).toHaveLength(2);
  });

  it("gives the Claude chip the accent and the local fallback chip a quiet tone", () => {
    renderFull({ engine: "claude", model: "claude-sonnet-5-5" });
    expect(chip()!.className).toContain("var(--nyx-primary-soft)");
  });

  it("keeps the fallback chip neutral, with only its icon in amber", () => {
    renderFull({ engine: "local", fallback: "timeout" });
    expect(chip()!.className).toContain("bg-secondary");
    expect(chip()!.className).not.toContain("var(--nyx-primary");
    expect(chip()!.className).toContain("[&>svg]:text-amber-500");
  });

  it("tints the selected mode with the accent and marks Delete chat as the red one", () => {
    renderFull();
    const selected = screen.getByRole("radio", { checked: true });
    expect(selected.className).toContain("aria-checked:text-[var(--nyx-primary-soft)]");
    expect(screen.getByRole("radio", { name: "Conversation" })).toBe(selected);
    expect(screen.getByRole("button", { name: "Delete chat" }).className).toContain("hover:text-[var(--nyx-danger)]");
    expect(screen.getByRole("button", { name: "New chat" }).className).not.toContain("--nyx-danger");
  });
});
