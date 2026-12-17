// Recording a keyboard shortcut in the page. This follows buildAcceleratorFromEvent in
// src/shortcut-actions.js (the classic settings window): the physical key comes from
// event.code, so Space, Alt combinations and shifted digits give the same accelerator
// the host validates, and the modifier order is CommandOrControl, Shift, Alt.

export type KeyEventLike = { key: string; code?: string; ctrlKey: boolean; shiftKey: boolean; altKey: boolean };

export type Recorded =
  | { action: "cancel" }
  | { action: "pending"; modifiers: string[] }
  | { action: "reject" }
  | { action: "commit"; accelerator: string };

const MODIFIER_KEYS = new Set(["control", "shift", "alt", "altgraph", "meta", "os", "super"]);
const MODIFIER_CODES = /^(?:control|shift|alt|meta|os)(?:left|right)$/i;

const NAMED: Record<string, string> = {
  space: "Space",
  spacebar: "Space",
  tab: "Tab",
  enter: "Enter",
  escape: "Escape",
  arrowup: "Up",
  arrowdown: "Down",
  arrowleft: "Left",
  arrowright: "Right",
  backspace: "Backspace",
  delete: "Delete",
  insert: "Insert",
  home: "Home",
  end: "End",
  pageup: "PageUp",
  pagedown: "PageDown",
};

function normalizeKey(key: string, code: string): string | null {
  const k = key.trim().toLowerCase();
  const c = code.trim().toLowerCase();
  if (MODIFIER_KEYS.has(k) || MODIFIER_CODES.test(code)) return null;
  if (/^key[a-z]$/.test(c)) return c.slice(-1).toUpperCase();
  if (/^digit[0-9]$/.test(c)) return c.slice(-1);
  if (/^f(?:[1-9]|1\d|2[0-4])$/.test(k)) return k.toUpperCase();
  if (/^f(?:[1-9]|1\d|2[0-4])$/.test(c)) return c.toUpperCase();
  if (key.length === 1 && /^[a-z0-9]$/i.test(key)) return key.toUpperCase();
  if (key === " " || c === "space") return "Space";
  return NAMED[k] ?? NAMED[c] ?? null;
}

export function buildAccelerator(e: KeyEventLike): Recorded {
  if (e.key === "Escape" && !e.ctrlKey && !e.shiftKey && !e.altKey) return { action: "cancel" };
  const modifiers: string[] = [];
  if (e.ctrlKey) modifiers.push("CommandOrControl");
  if (e.shiftKey) modifiers.push("Shift");
  if (e.altKey) modifiers.push("Alt");
  const key = normalizeKey(e.key, e.code ?? "");
  if (!key) return { action: "pending", modifiers };
  if (!modifiers.length) return { action: "reject" };
  return { action: "commit", accelerator: [...modifiers, key].join("+") };
}

/** The accelerator for a finished combination, or null while it is incomplete (bare key, modifiers only). */
export function eventToAccelerator(e: KeyEventLike): string | null {
  const built = buildAccelerator(e);
  return built.action === "commit" ? built.accelerator : null;
}

const DISPLAY: Record<string, string> = { CommandOrControl: "Ctrl" };

/** The keys of an accelerator as shown on key caps: ["Ctrl", "Shift", "Space"]. */
export function formatAccelerator(accelerator: string | null): string[] {
  if (!accelerator) return [];
  return accelerator.split("+").map((part) => DISPLAY[part] ?? part);
}

/** "Ctrl+Shift+\u2026" while the last key is still to come. */
export function formatPartial(modifiers: string[]): string {
  return modifiers.length ? modifiers.map((m) => DISPLAY[m] ?? m).join("+") + "+\u2026" : "";
}

/** The accelerators the host starts with (src/shortcut-actions.js; pinned by host-contract.test.ts). */
export const SHORTCUT_DEFAULTS = {
  togglePet: "CommandOrControl+Shift+Alt+C",
  toggleChat: "CommandOrControl+Shift+M",
  toggleThinking: "CommandOrControl+Shift+T",
  pushToTalk: "CommandOrControl+Shift+Space",
  togglePalette: "CommandOrControl+Shift+Alt+Space",
  permissionAllow: "CommandOrControl+Shift+Y",
  permissionDeny: "CommandOrControl+Shift+N",
} as const;
export type ShortcutActionId = keyof typeof SHORTCUT_DEFAULTS;

export type ShortcutError =
  | { kind: "conflict"; actionId: string }
  | { kind: "system" }
  | { kind: "reserved" }
  | { kind: "other"; message: string };

// registerShortcut answers with raw host messages (settings-actions-shortcuts.js).
export function classifyShortcutError(message: string | undefined): ShortcutError {
  const text = message ?? "";
  const conflict = /^conflict: already bound to (\w+)/.exec(text);
  if (conflict) return { kind: "conflict", actionId: conflict[1] };
  if (/^system conflict/.test(text)) return { kind: "system" };
  if (/^reserved accelerator/.test(text)) return { kind: "reserved" };
  return { kind: "other", message: text };
}
