import { screen } from "@testing-library/react";
import { describeSurfaceA11y, type SurfaceStep } from "@/test/surface-a11y";
import fixtures from "../../../tools/fixtures/settings-full.json";

// Every section after the first, opened from the navigation and checked once its heading is up.
const SECTIONS = ["General", "Personality", "Voice", "Memory", "AI Engine", "Privacy", "Shortcuts", "Reminders", "Advanced", "About"];
const steps: SurfaceStep[] = SECTIONS.map((name) => ({
  name: `${name} section`,
  run: async (user) => {
    await user.click(screen.getByRole("tab", { name }));
  },
  ready: () => screen.findByRole("heading", { level: 1, name }),
}));

describeSurfaceA11y("settings", {
  fixtures,
  ready: () => screen.findByRole("heading", { level: 1, name: "Appearance" }),
  offlineReady: () => screen.findByText("Settings could not be loaded"),
  steps,
});
