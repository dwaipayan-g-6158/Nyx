export const RECENTS_KEY = "nyx.palette.recents";
const MAX_RECENTS = 5;

type Reader = { getItem(key: string): string | null };
type Writer = { setItem(key: string, value: string): void };

/** The id moves to the front, without a repeat, and the list stays at `max`. */
export function pushRecent(ids: string[], id: string, max = MAX_RECENTS): string[] {
  return [id, ...ids.filter((existing) => existing !== id)].slice(0, max);
}

export function loadRecents(storage: Reader): string[] {
  try {
    const value: unknown = JSON.parse(storage.getItem(RECENTS_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").slice(0, MAX_RECENTS) : [];
  } catch {
    return [];
  }
}

export function saveRecents(storage: Writer, ids: string[]): void {
  try {
    storage.setItem(RECENTS_KEY, JSON.stringify(ids));
  } catch {
    // Private mode or a full quota: recents are a convenience.
  }
}
