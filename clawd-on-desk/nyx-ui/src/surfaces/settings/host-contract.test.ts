// @vitest-environment node
// Facts the Settings sections copy from the host. A host change that this file catches
// needs the matching change in nyx-ui, not a weaker test.
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { en } from "@/i18n/en";
import { SHORTCUT_DEFAULTS } from "@/lib/shortcuts";
import { RESET_PET_SIZE, RESET_PREFS } from "./resetDefaults";
import { BREAK_MINUTES, LATE_HOURS } from "./sections/WellbeingGroup";

const host = createRequire(import.meta.url);
const shortcutActions = host("../../../../src/shortcut-actions.js") as { SHORTCUT_ACTION_IDS: string[]; getDefaultShortcuts(): Record<string, string>; SHORTCUT_ACTIONS: Record<string, { persistent: boolean }> };
const prefs = host("../../../../src/prefs.js") as { getDefaults(): Record<string, unknown>; SCHEMA_KEYS: string[]; NYX_CARE_BREAK_MINUTES: number[]; NYX_CARE_LATE_HOURS: number[] };
const settingsDomain = host("../../../../src/nyx-ui-settings.js") as { RESET_PREF_KEYS: string[] };
const personality = host("../../../../src/nyx-personality.js") as { ARCHITECT_SCAFFOLD: string; CUSTOM_MAX: number; PERSONALITY_IDS: string[] };

describe("wellbeing", () => {
  it("offers exactly the break lengths and late hours the host accepts", () => {
    expect(BREAK_MINUTES).toEqual(prefs.NYX_CARE_BREAK_MINUTES);
    expect(LATE_HOURS).toEqual(prefs.NYX_CARE_LATE_HOURS);
  });
});

describe("shortcuts", () => {
  it("the section covers exactly the host's actions with the host's defaults", () => {
    expect(Object.keys(SHORTCUT_DEFAULTS).sort()).toEqual([...shortcutActions.SHORTCUT_ACTION_IDS].sort());
    expect(SHORTCUT_DEFAULTS).toEqual(shortcutActions.getDefaultShortcuts());
  });

  it("togglePalette is a global shortcut on CommandOrControl+Shift+Alt+Space", () => {
    expect(SHORTCUT_DEFAULTS.togglePalette).toBe("CommandOrControl+Shift+Alt+Space");
    expect(shortcutActions.SHORTCUT_ACTIONS.togglePalette.persistent).toBe(true);
  });
});

describe("reset to defaults", () => {
  const defaults = prefs.getDefaults();

  it("writes the host default for every key it lists", () => {
    for (const [key, value] of RESET_PREFS) {
      expect(prefs.SCHEMA_KEYS, key).toContain(key);
      expect(value, key).toEqual(defaults[key]);
    }
    expect(RESET_PET_SIZE).toBe(defaults.size);
  });

  it("leaves the engine profile and the language alone", () => {
    expect(RESET_PREFS.map(([key]) => key)).not.toContain("nyxProfile");
    expect(RESET_PREFS.map(([key]) => key)).not.toContain("lang");
  });

  it("lists exactly the keys the host's settings.resetToDefaults writes, in its order", () => {
    expect(RESET_PREFS.map(([key]) => key)).toEqual([...settingsDomain.RESET_PREF_KEYS]);
  });
});

describe("personality", () => {
  it("the Architect headings in en.ts match the host scaffold, in order", () => {
    const headings = personality.ARCHITECT_SCAFFOLD.match(/^## (.+)$/gm)!.map((line) => line.slice(3));
    const ours = [1, 2, 3, 4, 5, 6].map((n) => en[("settings.personality.heading" + n) as keyof typeof en]);
    expect(ours).toEqual(headings);
  });

  it("the card ids and the custom limit match the host", () => {
    expect(personality.PERSONALITY_IDS).toEqual(["companion", "professional", "architect", "creative", "minimalist", "custom"]);
    expect(personality.CUSTOM_MAX).toBe(600);
  });
});
