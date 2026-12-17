// "Reset settings to defaults" (Advanced). The host does the writes: settings.resetToDefaults in
// src/nyx-ui-settings.js resets RESET_PREF_KEYS to the prefs.js defaults, then the pet size
// (resizePet) and the shortcuts (resetAllShortcuts), stopping at the first refusal. This list
// mirrors it for the UI and its tests; host-contract.test.ts pins it to the host. Left alone on
// purpose: nyxProfile (changing it restarts the engine, so it goes through AI Engine), the
// language, the pet theme, onboarding, the memory vault, reminders and the agent integrations.
import type { NyxBridge } from "@/lib/bridge";
import type { Result } from "@/lib/settings";

export const RESET_PREFS: readonly (readonly [key: string, value: unknown])[] = [
  ["nyxTheme", "system"],
  ["nyxHighContrast", false],
  ["nyxReducedMotion", false],
  ["openAtLogin", false],
  ["autoUpdateCheck", false],
  ["soundMuted", false],
  ["soundVolume", 1],
  ["notificationBubbleAutoCloseSeconds", 6],
  ["nyxUiChat", false],
  ["nyxPersonality", "companion"],
  ["nyxPersonalityCustom", ""],
];

/** The pet size the host's reset writes through the resizePet command. */
export const RESET_PET_SIZE = "P:9";

/** Runs the host reset once; the caller has already asked for confirmation. */
export async function resetSettingsToDefaults(bridge: NyxBridge): Promise<Result> {
  try {
    const result = await bridge.settings.resetToDefaults();
    if (result && typeof result === "object" && result.status === "error") {
      return { status: "error", message: result.message || "Settings could not be reset" };
    }
    return { status: "ok" };
  } catch (err) {
    return { status: "error", message: err instanceof Error ? err.message : String(err) };
  }
}
