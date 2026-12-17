import { describe, expect, it } from "vitest";
import type { Note } from "@/lib/bridge/memory";
import { allTags, groupNotes, HISTORY_CHOICES, historyChoices } from "./model";

const note = (id: string, text: string, category: Note["category"], extra: Partial<Note> = {}): Note => ({
  id,
  text,
  category,
  tags: [],
  pinned: false,
  createdAt: Number(id),
  ...extra,
});

const NOTES: Note[] = [
  note("1", "Prefers technical explanations", "preferences", { tags: ["style"] }),
  note("2", "Name: Giri", "personal", { pinned: true }),
  note("3", "Nyx Desktop Assistant", "projects", { tags: ["work", "nyx"] }),
  note("4", "Prefers concise responses", "preferences", { tags: ["style"], pinned: true }),
  note("5", "Role: Enterprise Architect", "personal"),
];

describe("groupNotes", () => {
  it("orders the groups personal, preferences, projects, general and drops the empty ones", () => {
    const groups = groupNotes(NOTES, { query: "" });
    expect(groups.map((g) => g.category)).toEqual(["personal", "preferences", "projects"]);
  });

  it("puts pinned notes first and keeps the given order otherwise", () => {
    const groups = groupNotes(NOTES, { query: "" });
    expect(groups[0].notes.map((n) => n.id)).toEqual(["2", "5"]);
    expect(groups[1].notes.map((n) => n.id)).toEqual(["4", "1"]);
  });

  it("matches the query against the text or a tag, ignoring case and surrounding spaces", () => {
    expect(groupNotes(NOTES, { query: "  CONCISE " }).flatMap((g) => g.notes.map((n) => n.id))).toEqual(["4"]);
    expect(groupNotes(NOTES, { query: "style" }).flatMap((g) => g.notes.map((n) => n.id))).toEqual(["4", "1"]);
    expect(groupNotes(NOTES, { query: "zzz" })).toEqual([]);
  });

  it("filters by one tag", () => {
    expect(groupNotes(NOTES, { query: "", tag: "work" }).flatMap((g) => g.notes.map((n) => n.id))).toEqual(["3"]);
    expect(groupNotes(NOTES, { query: "technical", tag: "work" })).toEqual([]);
  });

  it("files a note with an unknown category under general", () => {
    const odd = { ...note("9", "Mystery", "general"), category: "other" } as unknown as Note;
    expect(groupNotes([odd], { query: "" }).map((g) => g.category)).toEqual(["general"]);
  });
});

describe("allTags", () => {
  it("lists each tag once, most used first, then alphabetically", () => {
    expect(allTags(NOTES)).toEqual(["style", "nyx", "work"]);
  });
});

describe("historyChoices", () => {
  it("offers the usual windows and keeps a stored value that is not one of them", () => {
    expect(HISTORY_CHOICES).toEqual([7, 14, 30, 90, 180, 365]);
    expect(historyChoices(30)).toEqual([7, 14, 30, 90, 180, 365]);
    expect(historyChoices(45)).toEqual([7, 14, 30, 45, 90, 180, 365]);
  });
});
