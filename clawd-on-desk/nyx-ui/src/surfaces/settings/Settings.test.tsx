import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "@/App";
import { fakeBridge } from "@/lib/fake-bridge";
import "@/lib/test-dom";
import Settings from "./Settings";
import { SECTION_IDS, SECTIONS } from "./sections";

const NAV = { name: "Settings sections" };

function open(search = "") {
  window.history.replaceState(null, "", "/host.html?surface=settings" + search);
}

afterEach(() => {
  window.history.replaceState(null, "", "/");
  for (const name of ["data-theme", "data-contrast", "data-motion"]) document.documentElement.removeAttribute(name);
});

describe("section registry", () => {
  it("knows the twelve sections in the planned order", () => {
    expect(SECTION_IDS).toEqual([
      "appearance", "general", "personality", "voice", "memory", "ai-engine", "privacy", "call-briefs", "shortcuts", "reminders", "advanced", "about",
    ]);
  });

  it("lists every section that has a component, in that order, and at least Task 9's four", () => {
    const ids = SECTIONS.map((s) => s.id);
    expect(ids).toEqual(SECTION_IDS.filter((id) => ids.includes(id)));
    for (const id of ["appearance", "general", "privacy", "reminders"]) expect(ids).toContain(id);
  });
});

describe("Settings shell", () => {
  it("shows one navigation entry per registered section", async () => {
    open();
    render(<Settings bridge={fakeBridge()} />);
    const tabs = within(await screen.findByRole("tablist", NAV)).getAllByRole("tab");
    expect(tabs).toHaveLength(SECTIONS.length);
    expect(tabs[0]).toHaveTextContent("Appearance");
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByRole("heading", { level: 1, name: "Appearance" })).toBeInTheDocument();
  });

  it("opens the section named by ?section=", async () => {
    open("&section=privacy");
    render(<Settings bridge={fakeBridge()} />);
    expect(await screen.findByRole("heading", { level: 1, name: "Privacy" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Privacy" })).toHaveAttribute("aria-selected", "true");
  });

  it("falls back to the first section for an unknown ?section=", async () => {
    open("&section=nope");
    render(<Settings bridge={fakeBridge()} />);
    expect(await screen.findByRole("heading", { level: 1, name: "Appearance" })).toBeInTheDocument();
  });

  it("moves to the section pushed as app:section to the open window, ignoring unknown ones", async () => {
    open();
    const bridge = fakeBridge();
    render(<Settings bridge={bridge} />);
    expect(await screen.findByRole("heading", { level: 1, name: "Appearance" })).toBeInTheDocument();
    act(() => bridge.emit("app", "section", { section: "nope" }));
    expect(screen.getByRole("tab", { name: "Appearance" })).toHaveAttribute("aria-selected", "true");
    act(() => bridge.emit("app", "section", { section: "privacy" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Privacy" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Privacy" })).toHaveAttribute("aria-selected", "true");
  });

  it("switches sections on click", async () => {
    open();
    const user = userEvent.setup();
    render(<Settings bridge={fakeBridge()} />);
    await user.click(await screen.findByRole("tab", { name: "General" }));
    expect(await screen.findByRole("heading", { level: 1, name: "General" })).toBeInTheDocument();
  });

  it("ArrowDown and ArrowUp move focus through the navigation", async () => {
    open();
    const user = userEvent.setup();
    render(<Settings bridge={fakeBridge()} />);
    const tabs = within(await screen.findByRole("tablist", NAV)).getAllByRole("tab");
    tabs[0].focus();
    await user.keyboard("{ArrowDown}");
    expect(tabs[1]).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(tabs[0]).toHaveFocus();
    await user.keyboard("{End}");
    expect(tabs[tabs.length - 1]).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(tabs[0]).toHaveFocus();
  });

  it("applies the stored theme, contrast and motion to the document", async () => {
    open();
    render(<Settings bridge={fakeBridge({}, { nyxTheme: "dark", nyxHighContrast: true, nyxReducedMotion: true })} />);
    await screen.findByRole("heading", { level: 1, name: "Appearance" });
    await act(async () => {});
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.dataset.contrast).toBe("high");
    expect(document.documentElement.dataset.motion).toBe("reduce");
  });

  it("says so when the settings cannot be read", async () => {
    open();
    render(<Settings bridge={fakeBridge({ "settings.getSnapshot": () => { throw new Error("no controller"); } })} />);
    expect(await screen.findByText("no controller")).toBeInTheDocument();
  });

  it("a failed write reverts the control and shows the message", async () => {
    open();
    const user = userEvent.setup();
    const bridge = fakeBridge({ "settings.update": async () => ({ status: "error", message: "locked" }) });
    render(<Settings bridge={bridge} />);
    await user.click(await screen.findByRole("switch", { name: /high contrast/i }));
    expect(await screen.findByText("locked")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: /high contrast/i })).not.toBeChecked();
  });
});

describe("Escape through the window shell", () => {
  function shell() {
    open();
    const bridge = fakeBridge();
    const view = render(<App search="?surface=settings" win={{ nyx: bridge.raw }} />);
    return { bridge, view };
  }

  it("closes the surface", async () => {
    const user = userEvent.setup();
    const { bridge } = shell();
    await screen.findByRole("heading", { level: 1, name: "Appearance" });
    await user.keyboard("{Escape}");
    expect(bridge.payloads("app", "closeSurface")).toHaveLength(1);
  });

  it("does not close while a dropdown is open", async () => {
    const user = userEvent.setup();
    const { bridge } = shell();
    await user.click(await screen.findByRole("tab", { name: "General" }));
    await user.click(await screen.findByRole("combobox", { name: /language/i }));
    expect(await screen.findByRole("option", { name: "English" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("option", { name: "English" })).toBeNull();
    expect(bridge.payloads("app", "closeSurface")).toHaveLength(0);
  });
});
