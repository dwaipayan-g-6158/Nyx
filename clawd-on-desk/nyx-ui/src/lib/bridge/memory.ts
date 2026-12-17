// Typed wrappers over the memory domain (src/nyx-ui-memory.js, contract C16).
import type { NyxBridge } from "@/lib/bridge";

export const CATEGORIES = ["personal", "preferences", "projects", "general"] as const;
export type Category = (typeof CATEGORIES)[number];

export type Note = {
  id: string;
  text: string;
  category: Category;
  tags: string[];
  pinned: boolean;
  createdAt: number;
};

export type Suggestion = { id: string; text: string; category: Category };

export type MemoryState = {
  incognito: boolean;
  recall: boolean;
  historyDays: number;
  noteCount: number;
};

export type ImportResult = { added: number; skipped: number };

export type NoteInput = { text: string; category?: Category; tags?: string[] };
export type NoteChanges = { id: string; text?: string; category?: Category; tags?: string[]; pinned?: boolean };

export function createMemoryApi(bridge: NyxBridge) {
  const call = <T>(method: string, payload?: unknown) => bridge.invoke("memory", method, payload) as Promise<T>;
  return {
    list: () => call<Note[]>("list"),
    add: (input: NoteInput) => call<Note>("add", input),
    update: (changes: NoteChanges) => call<Note>("update", changes),
    remove: (id: string) => call<void>("remove", { id }),
    exportNotes: () => call<string>("exportNotes"),
    importNotes: (text: string) => call<ImportResult>("importNotes", text),
    getState: () => call<MemoryState>("getState"),
    setIncognito: (on: boolean) => call<void>("setIncognito", { on }),
    setHistoryDays: (days: number) => call<void>("setHistoryDays", { days }),
    suggestions: () => call<Suggestion[]>("suggestions"),
    acceptSuggestion: (id: string, text?: string) => call<Note>("acceptSuggestion", text === undefined ? { id } : { id, text }),
    dismissSuggestion: (id: string) => call<void>("dismissSuggestion", { id }),
    /** Fires when notes, suggestions or the memory settings change; returns the unsubscribe. */
    onChanged: (cb: () => void) => bridge.on("memory", "changed", () => cb()),
  };
}
export type MemoryApi = ReturnType<typeof createMemoryApi>;
