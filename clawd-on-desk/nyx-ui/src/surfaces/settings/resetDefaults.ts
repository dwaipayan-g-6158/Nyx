// What "Reset settings to defaults" writes, in order. These are the prefs the Settings window
// shows; host-contract.test.ts pins them to src/prefs.js. Left alone on purpose: nyxProfile
// (changing it restarts the engine, so it goes through AI Engine), the memory vault,
// reminders and the agent integrations.
export const RESET_PREFS: readonly (readonly [key: string, value: unknown])[] = [
  ["nyxTheme", "system"],
  ["nyxHighContrast", false],
  ["nyxReducedMotion", false],
  ["openAtLogin", false],
  ["lang", "system"],
  ["autoUpdateCheck", false],
  ["soundMuted", false],
  ["soundVolume", 1],
  ["notificationBubbleAutoCloseSeconds", 6],
  ["nyxUiChat", false],
  ["nyxPersonality", "companion"],
  ["nyxPersonalityCustom", ""],
];

/** The pet size pref is written by the resizePet command, not by an update. */
export const RESET_PET_SIZE = "P:9";
