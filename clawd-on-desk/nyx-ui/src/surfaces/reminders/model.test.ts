import { describe, expect, it } from "vitest";
import type { Task } from "@/lib/bridge/tasks";
import { focusFromSearch, formatDue, fromLocalInput, groupTasks, messageOf, quickTimes, snoozeTimes, summary, toLocalInput } from "./model";

const NOW = new Date(2026, 11, 22, 10, 0).getTime();
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
const task = (id: string, due: number | null, extra: Partial<Task> = {}): Task => ({ id, text: id, due, done: false, source: "manual", createdAt: 1, ...extra });

describe("groupTasks", () => {
  it("puts each task in one group, in a fixed order, soonest first", () => {
    const groups = groupTasks(
      [
        task("later", at(28, 9)),
        task("today-late", at(22, 18)),
        task("none", null),
        task("done", null, { done: true }),
        task("tomorrow", at(23, 8)),
        task("today-early", at(22, 11)),
        task("overdue", at(22, 9)),
        task("done-with-time", at(22, 9), { done: true }),
      ],
      NOW,
    );
    expect(groups.map((g) => [g.id, g.tasks.map((t) => t.id)])).toEqual([
      ["overdue", ["overdue"]],
      ["today", ["today-early", "today-late"]],
      ["tomorrow", ["tomorrow"]],
      ["later", ["later"]],
      ["none", ["none"]],
      ["done", ["done", "done-with-time"]],
    ]);
  });

  it("leaves out the groups that are empty", () => {
    expect(groupTasks([task("a", at(22, 12))], NOW).map((g) => g.id)).toEqual(["today"]);
    expect(groupTasks([], NOW)).toEqual([]);
  });

  it("treats the end of today and the start of tomorrow exactly", () => {
    const midnight = new Date(2026, 11, 23, 0, 0).getTime();
    expect(groupTasks([task("a", midnight - 1), task("b", midnight)], NOW).map((g) => g.id)).toEqual(["today", "tomorrow"]);
    const dayAfter = new Date(2026, 11, 24, 0, 0).getTime();
    expect(groupTasks([task("a", dayAfter - 1), task("b", dayAfter)], NOW).map((g) => g.id)).toEqual(["tomorrow", "later"]);
  });
});

describe("summary", () => {
  it("counts the open tasks with a time on each side of now", () => {
    expect(summary([task("a", at(22, 12)), task("b", at(23, 9)), task("c", at(22, 8)), task("d", null), task("e", at(22, 8), { done: true })], NOW)).toBe("2 upcoming · 1 overdue");
    expect(summary([task("a", at(22, 8))], NOW)).toBe("1 overdue");
    expect(summary([task("a", null)], NOW)).toBe("Nothing coming up");
  });
});

describe("formatDue", () => {
  it("says Today and Tomorrow, and a date otherwise", () => {
    expect(formatDue(at(22, 15), NOW)).toMatch(/^Today /);
    expect(formatDue(at(23, 9), NOW)).toMatch(/^Tomorrow /);
    expect(formatDue(at(27, 9), NOW)).not.toMatch(/^(Today|Tomorrow)/);
    // Another year shows the year.
    expect(formatDue(new Date(2027, 0, 5, 9, 0).getTime(), NOW)).toContain("2027");
    expect(formatDue(at(27, 9), NOW)).not.toContain("2026");
  });
});

describe("quick times", () => {
  it("offers Tonight only while 20:00 is still ahead", () => {
    expect(quickTimes(NOW).map((c) => c.id)).toEqual(["in10", "in60", "tonight", "tomorrow"]);
    expect(quickTimes(at(22, 20, 30)).map((c) => c.id)).toEqual(["in10", "in60", "tomorrow"]);
    expect(quickTimes(at(22, 19, 30)).map((c) => c.id)).toContain("tonight");
    expect(quickTimes(at(22, 19, 59)).map((c) => c.id)).not.toContain("tonight");
  });

  it("makes tomorrow 9 AM in local time and the others relative to now", () => {
    const byId = Object.fromEntries(quickTimes(NOW).map((c) => [c.id, c.at]));
    expect(byId.in10).toBe(NOW + 600000);
    expect(byId.in60).toBe(NOW + 3600000);
    expect(byId.tonight).toBe(at(22, 20));
    expect(byId.tomorrow).toBe(at(23, 9));
    expect(snoozeTimes(NOW).map((c) => c.at)).toEqual([NOW + 600000, NOW + 3600000, at(23, 9)]);
  });
});

describe("datetime-local values", () => {
  it("round-trips a time and treats nothing and nonsense as no time", () => {
    expect(toLocalInput(at(22, 9, 5))).toBe("2026-12-22T09:05");
    expect(fromLocalInput("2026-12-22T09:05")).toBe(at(22, 9, 5));
    expect(toLocalInput(null)).toBe("");
    expect(fromLocalInput("")).toBeNull();
    expect(fromLocalInput("not a time")).toBeNull();
  });
});

describe("messageOf", () => {
  it("keeps only the host's sentence from what Electron's invoke rejects with", () => {
    expect(messageOf(new Error("Error invoking remote method 'nyx-ui:invoke': Error: That time has already passed"))).toBe("That time has already passed");
    expect(messageOf(new Error("Error: Pick a time"))).toBe("Pick a time");
    expect(messageOf(new Error("A plain message"))).toBe("A plain message");
    expect(messageOf("just text")).toBe("just text");
    expect(messageOf(new Error("  "))).toBe("Something went wrong");
  });
});

describe("focusFromSearch", () => {
  it("reads the ids the host passes after a toast click", () => {
    expect(focusFromSearch("?surface=reminders&focus=a,b")).toEqual(["a", "b"]);
    expect(focusFromSearch("?surface=reminders&focus=a,,%20b%20,")).toEqual(["a", "b"]);
    expect(focusFromSearch("?surface=reminders")).toEqual([]);
    expect(focusFromSearch("?surface=reminders&focus=")).toEqual([]);
  });
});
