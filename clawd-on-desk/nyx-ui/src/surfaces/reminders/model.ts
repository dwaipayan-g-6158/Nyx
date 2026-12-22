import type { Task, TaskRepeat } from "@/lib/bridge/tasks";

export const REPEAT_LABEL: Record<TaskRepeat, string> = {
  daily: "Every day",
  weekdays: "Every weekday",
  weekly: "Every week",
  monthly: "Every month",
};

export const REPEAT_CHOICES: { value: "" | TaskRepeat; label: string }[] = [
  { value: "", label: "Does not repeat" },
  { value: "daily", label: REPEAT_LABEL.daily },
  { value: "weekdays", label: REPEAT_LABEL.weekdays },
  { value: "weekly", label: REPEAT_LABEL.weekly },
  { value: "monthly", label: REPEAT_LABEL.monthly },
];

export type GroupId = "overdue" | "today" | "tomorrow" | "later" | "none" | "done";
export type Group = { id: GroupId; label: string; tasks: Task[] };

const GROUP_LABEL: Record<GroupId, string> = {
  overdue: "Overdue",
  today: "Today",
  tomorrow: "Tomorrow",
  later: "Later",
  none: "No time",
  done: "Done",
};
const ORDER: GroupId[] = ["overdue", "today", "tomorrow", "later", "none", "done"];

const startOfDay = (ms: number, plusDays = 0) => {
  const day = new Date(ms);
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() + plusDays);
  return day.getTime();
};

/** The list the window shows: only the groups that have a task, in a fixed order, soonest first inside each. */
export function groupTasks(tasks: Task[], now: number): Group[] {
  const tomorrow = startOfDay(now, 1);
  const dayAfter = startOfDay(now, 2);
  const buckets: Record<GroupId, Task[]> = { overdue: [], today: [], tomorrow: [], later: [], none: [], done: [] };
  for (const task of tasks) {
    let id: GroupId;
    if (task.done) id = "done";
    else if (task.due === null) id = "none";
    else if (task.due < now) id = "overdue";
    else if (task.due < tomorrow) id = "today";
    else if (task.due < dayAfter) id = "tomorrow";
    else id = "later";
    buckets[id].push(task);
  }
  for (const id of ORDER) {
    if (id === "none" || id === "done") buckets[id].sort((a, b) => a.createdAt - b.createdAt);
    else buckets[id].sort((a, b) => (a.due ?? 0) - (b.due ?? 0));
  }
  return ORDER.filter((id) => buckets[id].length > 0).map((id) => ({ id, label: GROUP_LABEL[id], tasks: buckets[id] }));
}

/** "3 upcoming · 1 overdue": open tasks with a time, split at now. */
export function summary(tasks: Task[], now: number): string {
  let upcoming = 0;
  let overdue = 0;
  for (const task of tasks) {
    if (task.done || task.due === null) continue;
    if (task.due < now) overdue += 1;
    else upcoming += 1;
  }
  if (!upcoming && !overdue) return "Nothing coming up";
  return [upcoming ? upcoming + " upcoming" : "", overdue ? overdue + " overdue" : ""].filter(Boolean).join(" · ");
}

export const formatClock = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** "Today 3:00 PM", "Tomorrow 9:00 AM", "Mon, Dec 21, 9:00 AM" (with the year when it is not this one). */
export function formatDue(due: number, now: number): string {
  const day = startOfDay(due);
  if (day === startOfDay(now)) return "Today " + formatClock(due);
  if (day === startOfDay(now, 1)) return "Tomorrow " + formatClock(due);
  const sameYear = new Date(due).getFullYear() === new Date(now).getFullYear();
  const date = new Date(due).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) });
  return date + ", " + formatClock(due);
}

export type TimeChoice = { id: string; label: string; at: number };

const tomorrowAtNine = (now: number) => {
  const day = new Date(startOfDay(now, 1));
  day.setHours(9, 0, 0, 0);
  return day.getTime();
};

/** The quick times for a new reminder. "Tonight" (20:00) is offered only while it is still ahead. */
export function quickTimes(now: number): TimeChoice[] {
  const tonight = new Date(now);
  tonight.setHours(20, 0, 0, 0);
  return [
    { id: "in10", label: "In 10 min", at: now + 10 * 60000 },
    { id: "in60", label: "In 1 hour", at: now + 60 * 60000 },
    ...(tonight.getTime() > now + 60000 ? [{ id: "tonight", label: "Tonight", at: tonight.getTime() }] : []),
    { id: "tomorrow", label: "Tomorrow 9 AM", at: tomorrowAtNine(now) },
  ];
}

/** The times a due reminder can be snoozed to. */
export function snoozeTimes(now: number): TimeChoice[] {
  return [
    { id: "10m", label: "10 minutes", at: now + 10 * 60000 },
    { id: "1h", label: "1 hour", at: now + 60 * 60000 },
    { id: "tomorrow", label: "Tomorrow 9 AM", at: tomorrowAtNine(now) },
  ];
}

const two = (n: number) => String(n).padStart(2, "0");

/** The value of a datetime-local input for a time ("" for none). */
export function toLocalInput(ms: number | null): string {
  if (ms === null) return "";
  const d = new Date(ms);
  return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()) + "T" + two(d.getHours()) + ":" + two(d.getMinutes());
}

/** The time of a datetime-local value, or null when it is empty or not a time. */
export function fromLocalInput(value: string): number | null {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/** The task ids in ?focus=a,b (what the host passes when a reminder toast opens the window). */
export function focusFromSearch(search: string): string[] {
  const raw = new URLSearchParams(search).get("focus");
  return raw ? raw.split(",").map((id) => id.trim()).filter(Boolean).slice(0, 20) : [];
}

/** The host's sentence. Electron's invoke rejects with "Error invoking remote method '<channel>': Error: <message>"; only the message is for the owner. */
export function messageOf(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const text = raw.replace(/^Error invoking remote method '[^']*':\s*/, "").replace(/^Error:\s*/, "").trim();
  return text || "Something went wrong";
}
