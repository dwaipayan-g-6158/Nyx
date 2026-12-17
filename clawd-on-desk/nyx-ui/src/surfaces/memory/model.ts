import { CATEGORIES, type Category, type Note } from "@/lib/bridge/memory";

export { CATEGORIES };
export type { Category };

// Headings are upper case in the text itself so screen readers and tests read the same words.
export const CATEGORY_LABEL: Record<Category, string> = {
  personal: "PERSONAL",
  preferences: "PREFERENCES",
  projects: "PROJECTS",
  general: "GENERAL",
};

export const NOTE_MAX = 200;
export const TAG_MAX = 24;
export const TAGS_MAX = 5;

export type NoteGroup = { category: Category; notes: Note[] };

const isCategory = (value: unknown): value is Category => (CATEGORIES as readonly unknown[]).includes(value);

/**
 * Notes grouped by category in a fixed order (empty groups dropped). Inside a group the pinned notes
 * come first and the given order (newest first from the host) is kept. The query matches the text
 * or a tag; `tag` keeps only notes carrying that tag.
 */
export function groupNotes(notes: Note[], q: { query: string; tag?: string }): NoteGroup[] {
  const query = q.query.trim().toLowerCase();
  const matches = (note: Note) =>
    (!q.tag || note.tags.includes(q.tag)) &&
    (!query || note.text.toLowerCase().includes(query) || note.tags.some((tag) => tag.toLowerCase().includes(query)));
  const kept = notes.filter(matches);
  return CATEGORIES.map((category) => {
    const inGroup = kept.filter((note) => (isCategory(note.category) ? note.category : "general") === category);
    return { category, notes: [...inGroup.filter((n) => n.pinned), ...inGroup.filter((n) => !n.pinned)] };
  }).filter((group) => group.notes.length > 0);
}

/** Each tag once, the most used first, then alphabetically. */
export function allTags(notes: Note[]): string[] {
  const counts = new Map<string, number>();
  for (const note of notes) for (const tag of note.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([tag]) => tag);
}

export const HISTORY_CHOICES = [7, 14, 30, 90, 180, 365];

/** The retention choices, plus the stored value when it is not one of them. */
export function historyChoices(current: number): number[] {
  return HISTORY_CHOICES.includes(current) ? HISTORY_CHOICES : [...HISTORY_CHOICES, current].sort((a, b) => a - b);
}

/** "a, b ,A" -> ["a", "b"]: lower case, trimmed, de-duplicated. The host rejects more than five or longer than 24. */
export function parseTags(text: string): string[] {
  const tags: string[] = [];
  for (const raw of text.split(",")) {
    const tag = raw.trim().toLowerCase();
    if (tag && !tags.includes(tag)) tags.push(tag);
  }
  return tags;
}
