import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { fakeBridge } from "@/lib/fake-bridge";
import "@/lib/test-dom";
import Settings from "../Settings";

function open(section: string) {
  window.history.replaceState(null, "", "/host.html?surface=settings&section=" + section);
}

afterEach(() => {
  window.history.replaceState(null, "", "/");
  for (const name of ["data-theme", "data-contrast", "data-motion"]) document.documentElement.removeAttribute(name);
});

async function show(section: string, heading: string, answers = {}, initial = {}) {
  open(section);
  const user = userEvent.setup();
  const bridge = fakeBridge(answers, initial);
  render(<Settings bridge={bridge} />);
  await screen.findByRole("heading", { level: 1, name: heading });
  return { user, bridge };
}

describe("Appearance", () => {
  it("Dark writes nyxTheme and sets data-theme", async () => {
    const { user, bridge } = await show("appearance", "Appearance");
    await user.click(screen.getByRole("radio", { name: "Dark" }));
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe("dark"));
    expect(bridge.payloads("settings", "update")).toEqual([{ key: "nyxTheme", value: "dark" }]);
  });

  it("System goes back to following Windows", async () => {
    const { user, bridge } = await show("appearance", "Appearance", {}, { nyxTheme: "light" });
    expect(screen.getByRole("radio", { name: "Light" })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: "System" }));
    await waitFor(() => expect(document.documentElement.hasAttribute("data-theme")).toBe(false));
    expect(bridge.payloads("settings", "update")).toEqual([{ key: "nyxTheme", value: "system" }]);
  });

  it("High contrast writes nyxHighContrast and sets data-contrast", async () => {
    const { user, bridge } = await show("appearance", "Appearance");
    await user.click(screen.getByRole("switch", { name: /high contrast/i }));
    await waitFor(() => expect(document.documentElement.dataset.contrast).toBe("high"));
    expect(bridge.payloads("settings", "update")).toEqual([{ key: "nyxHighContrast", value: true }]);
  });

  it("Reduce motion writes nyxReducedMotion and sets data-motion", async () => {
    const { user, bridge } = await show("appearance", "Appearance");
    await user.click(screen.getByRole("switch", { name: /reduce motion/i }));
    await waitFor(() => expect(document.documentElement.dataset.motion).toBe("reduce"));
    expect(bridge.payloads("settings", "update")).toEqual([{ key: "nyxReducedMotion", value: true }]);
  });

  it("pet size 30 previews the pet live and commits P:9 when the slider commits", async () => {
    const { user, bridge } = await show("appearance", "Appearance", {}, { size: "P:8.7" });
    const slider = screen.getByRole("slider", { name: /pet size/i });
    expect(slider).toHaveAttribute("aria-valuenow", "29");
    slider.focus();
    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(bridge.payloads("settings", "endSizePreview")).toEqual([{ size: "P:9" }]));
    expect(bridge.payloads("settings", "previewSize")).toEqual([{ size: "P:9" }]);
  });
});

const INSTALLED_PETS = [
  { id: "cyber-cat", name: "Cyber Cat", builtin: true },
  { id: "red-panda", name: "Red Panda", builtin: true },
  { id: "codex-pet-yuki", name: "Yuki", builtin: false },
];

describe("Appearance pet picker", () => {
  it("lists the installed pets, shows the active one and switches with setThemeSelection", async () => {
    const { user, bridge } = await show("appearance", "Appearance", { "pets.listInstalled": INSTALLED_PETS }, { theme: "cyber-cat" });
    const picker = await screen.findByRole("combobox", { name: /^pet$/i });
    await waitFor(() => expect(picker).toHaveTextContent("Cyber Cat"));
    await user.click(picker);
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["Cyber Cat", "Red Panda", "Yuki"]);
    await user.click(screen.getByRole("option", { name: "Red Panda" }));
    await waitFor(() =>
      expect(bridge.payloads("settings", "command")).toEqual([{ action: "setThemeSelection", payload: { themeId: "red-panda" } }]),
    );
  });

  it("opens the gallery from Browse pets", async () => {
    const { user, bridge } = await show("appearance", "Appearance", { "pets.listInstalled": INSTALLED_PETS }, { theme: "cyber-cat" });
    await user.click(screen.getByRole("button", { name: /browse pets/i }));
    await waitFor(() => expect(bridge.payloads("app", "openSurface")).toEqual([{ id: "gallery" }]));
  });

  it("still shows an active pet the host did not list, and Browse pets when the list is empty", async () => {
    await show("appearance", "Appearance", { "pets.listInstalled": [] }, { theme: "old-pet" });
    expect(await screen.findByRole("combobox", { name: /^pet$/i })).toHaveTextContent("old-pet");
    expect(screen.getByRole("button", { name: /browse pets/i })).toBeInTheDocument();
  });
});

describe("General", () => {
  it("writes openAtLogin", async () => {
    const { user, bridge } = await show("general", "General");
    await user.click(screen.getByRole("switch", { name: /start nyx when i sign in/i }));
    await waitFor(() => expect(bridge.payloads("settings", "update")).toEqual([{ key: "openAtLogin", value: true }]));
  });

  it("offers System, English, Korean and Japanese and writes lang", async () => {
    const { user, bridge } = await show("general", "General");
    await user.click(screen.getByRole("combobox", { name: /language/i }));
    const names = (await screen.findAllByRole("option")).map((o) => o.textContent);
    expect(names).toEqual(["System default", "English", "\ud55c\uad6d\uc5b4", "\u65e5\u672c\u8a9e"]);
    await user.click(screen.getByRole("option", { name: "\ud55c\uad6d\uc5b4" }));
    await waitFor(() => expect(bridge.payloads("settings", "update")).toEqual([{ key: "lang", value: "ko" }]));
  });

  it("notes that screens that are not translated yet stay in English", async () => {
    await show("general", "General");
    expect(screen.getByText(/not translated yet stay in English/i)).toBeInTheDocument();
  });
});

describe("Privacy", () => {
  it("says the data is stored locally and writes autoUpdateCheck", async () => {
    const { user, bridge } = await show("privacy", "Privacy");
    expect(screen.getByText("Stored locally on this computer")).toBeInTheDocument();
    const sw = screen.getByRole("switch", { name: /check for updates automatically/i });
    expect(sw).not.toBeChecked();
    await user.click(sw);
    await waitFor(() => expect(bridge.payloads("settings", "update")).toEqual([{ key: "autoUpdateCheck", value: true }]));
  });
});

describe("Reminders", () => {
  it("writes soundMuted, soundVolume and notificationBubbleAutoCloseSeconds", async () => {
    const { user, bridge } = await show("reminders", "Reminders");
    await user.click(screen.getByRole("switch", { name: /mute sounds/i }));
    await waitFor(() => expect(bridge.payloads("settings", "update")).toContainEqual({ key: "soundMuted", value: true }));

    const volume = screen.getByRole("slider", { name: /volume/i });
    expect(volume).toHaveAttribute("aria-valuenow", "100");
    volume.focus();
    await user.keyboard("{ArrowLeft}");
    await waitFor(() => expect(bridge.payloads("settings", "update")).toContainEqual({ key: "soundVolume", value: 0.95 }));

    await user.click(screen.getByRole("combobox", { name: /notice bubbles/i }));
    await user.click(await screen.findByRole("option", { name: "30 seconds" }));
    await waitFor(() =>
      expect(bridge.payloads("settings", "update")).toContainEqual({ key: "notificationBubbleAutoCloseSeconds", value: 30 }),
    );
  });

  it("keeps an unusual stored bubble length visible", async () => {
    await show("reminders", "Reminders", {}, { notificationBubbleAutoCloseSeconds: 45 });
    expect(screen.getByRole("combobox", { name: /notice bubbles/i })).toHaveTextContent("45 seconds");
  });

  it("lists the tasks from the tasks domain", async () => {
    await show("reminders", "Reminders", {
      "tasks.list": [
        { id: "t1", text: "Call the dentist", due: Date.parse("2026-12-18T09:00:00"), done: false },
        { id: "t2", text: "Water the plants", due: null, done: true },
      ],
    });
    const list = await screen.findByRole("list", { name: /your reminders/i });
    expect(within(list).getByText("Call the dentist")).toBeInTheDocument();
    expect(within(list).getByText("Water the plants")).toBeInTheDocument();
  });

  it("shows an empty state when there are no tasks", async () => {
    await show("reminders", "Reminders", { "tasks.list": [] });
    expect(await screen.findByText(/nothing is scheduled/i)).toBeInTheDocument();
  });

  it("shows Tasks unavailable when the domain rejects or answers nothing", async () => {
    await show("reminders", "Reminders", { "tasks.list": () => { throw new Error("no such domain"); } });
    expect(await screen.findByText("Tasks unavailable")).toBeInTheDocument();
  });

  it("opens the Reminders window from Open Reminders", async () => {
    const { user, bridge } = await show("reminders", "Reminders", { "tasks.list": [] });
    await user.click(screen.getByRole("button", { name: "Open Reminders" }));
    await waitFor(() => expect(bridge.payloads("app", "openSurface")).toEqual([{ id: "reminders" }]));
  });

  it("does not crash on a tasks answer that is not a list", async () => {
    await show("reminders", "Reminders", { "tasks.list": { oops: true } });
    expect(await screen.findByText("Tasks unavailable")).toBeInTheDocument();
  });
});
