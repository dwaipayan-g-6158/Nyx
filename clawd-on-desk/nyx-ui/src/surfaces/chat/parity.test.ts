// @vitest-environment node
// The old chat's capabilities against the new chat (plan A1 Task 10). The manifest is the list;
// this test keeps it honest: every test it cites exists, every window.minicpm member and every
// element id of the old chat is accounted for, and the checklist document says the same.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PARITY, STATUSES } from "./parity.manifest";

// clawd-on-desk/ is four levels up from this file; the repository root is five.
const app = (rel: string) => fileURLToPath(new URL("../../../../" + rel, import.meta.url));
const repo = (rel: string) => fileURLToPath(new URL("../../../../../" + rel, import.meta.url));
const read = (file: string) => fs.readFileSync(file, "utf8");

const preload = read(app("src/preload-minicpm-chat.js"));
const html = read(app("src/minicpm-chat.html"));
const checklist = read(repo("docs/superpowers/specs/chat-parity-checklist.md"));

const MEMBERS = [...preload.matchAll(/^ {2}(\w+):/gm)].map((m) => "minicpm." + m[1]);
const IDS = [...new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => "#" + m[1]))];
const TOKEN = /^(minicpm\.\w+|#[\w-]+)$/;

const quoted = (title: string) =>
  ['"', "'", "`"].map((q) => q + title.replace(/\\/g, "\\\\").split(q).join("\\" + q) + q);

/** True when file holds a test (it or test, also it.each) with exactly this title. */
function hasTest(ref: string): boolean {
  const at = ref.indexOf("::");
  if (at < 0) return false;
  const file = app(ref.slice(0, at));
  if (!fs.existsSync(file)) return false;
  const lines = read(file).split("\n");
  const title = ref.slice(at + 2);
  const caller = /\b(?:it|test)(?:\.each\b|\()/;
  return lines.some((line, i) => quoted(title).some((q) => line.includes(q)) && (caller.test(line) || caller.test(lines[i - 1] ?? "")));
}

describe("the parity manifest", () => {
  it("has unique ids, a known status and words for every row", () => {
    expect(new Set(PARITY.map((r) => r.id)).size).toBe(PARITY.length);
    for (const r of PARITY) {
      expect(STATUSES, r.id).toContain(r.status);
      expect(r.area.length, r.id).toBeGreaterThan(0);
      expect(r.feature.length, r.id).toBeGreaterThan(5);
      expect(r.now.length, r.id).toBeGreaterThan(5);
      expect(r.old.length, r.id).toBeGreaterThan(0);
    }
  });

  it("names a test that exists for every ported or changed row", () => {
    for (const r of PARITY.filter((x) => x.status === "ported" || x.status === "changed")) {
      expect(r.tests?.length ?? 0, r.id + " cites no test").toBeGreaterThan(0);
    }
  });

  it("resolves every cited test to an it() or test() title in its file", () => {
    const missing = PARITY.flatMap((r) => (r.tests ?? []).filter((t) => !hasTest(t)).map((t) => r.id + ": " + t));
    expect(missing).toEqual([]);
  });

  it("gives moved, dropped and gap rows a note, and moved rows the plan they went to", () => {
    for (const r of PARITY.filter((x) => x.status === "moved" || x.status === "dropped" || x.status === "gap")) {
      expect((r.note ?? "").length, r.id + " needs a note").toBeGreaterThan(30);
    }
    for (const r of PARITY.filter((x) => x.status === "moved")) expect(r.note, r.id).toMatch(/plan [AB]\d/i);
  });

  it("accounts for every window.minicpm member of the old preload", () => {
    expect(MEMBERS.length).toBeGreaterThan(30);
    const listed = new Set(PARITY.flatMap((r) => r.old));
    expect(MEMBERS.filter((m) => !listed.has(m))).toEqual([]);
  });

  it("accounts for every element id of the old chat page", () => {
    expect(IDS.length).toBeGreaterThan(50);
    const listed = new Set(PARITY.flatMap((r) => r.old));
    expect(IDS.filter((id) => !listed.has(id))).toEqual([]);
  });

  it("lists no member or id that the old chat does not have", () => {
    const real = new Set([...MEMBERS, ...IDS]);
    const stale = PARITY.flatMap((r) => r.old.filter((o) => TOKEN.test(o) && !real.has(o)).map((o) => r.id + ": " + o));
    expect(stale).toEqual([]);
  });
});

describe("the checklist document", () => {
  it("has a line for every row with its status", () => {
    for (const r of PARITY) {
      const line = checklist.split("\n").find((l) => l.startsWith("| `" + r.id + "` |"));
      expect(line, r.id + " is missing from the checklist").toBeDefined();
      expect(line, r.id).toContain("| " + r.status + " |");
    }
  });

  it("repeats every gap in its Gaps section", () => {
    const gaps = checklist.slice(checklist.indexOf("## Gaps"));
    for (const r of PARITY.filter((x) => x.status === "gap")) expect(gaps, r.id).toContain("`" + r.id + "`");
  });

  it("says plainly that the old chat had no slash commands", () => {
    expect(checklist).toMatch(/no slash commands/i);
  });
});
