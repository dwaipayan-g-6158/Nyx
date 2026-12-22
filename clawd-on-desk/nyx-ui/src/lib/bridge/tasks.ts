// Typed wrappers over the tasks domain (src/nyx-ui-tasks.js, contract C11). Built for the Reminders window, the chat's
// Workspace sidebar and the Settings reminders list.
import type { NyxBridge } from "@/lib/bridge";

export type TaskRepeat = "daily" | "weekdays" | "weekly" | "monthly";

export type Task = {
  id: string;
  text: string;
  /** Epoch ms, or null for a task without a due time. */
  due: number | null;
  done: boolean;
  source: "manual" | "brief";
  createdAt: number;
  /** Set on a repeating reminder: its due time is always the next run. */
  repeat?: TaskRepeat;
  /** Monthly only: the day of the month the reminder keeps. */
  repeatDay?: number;
  /** Epoch ms of one extra alert (a snooze). */
  snoozed?: number;
};

export type TaskInput = { text: string; due?: number; source?: "manual" | "brief"; repeat?: TaskRepeat };

/** What is left out stays. due null clears the time (and the repeat); repeat null makes it a one-off. */
export type TaskPatch = { id: string; text?: string; due?: number | null; repeat?: TaskRepeat | null };

/** The time and repeat the host reads out of a line of text. */
export type ParsedReminder = { text: string; due: number | null; repeat?: TaskRepeat };

export function createTasksApi(bridge: NyxBridge) {
  const call = <T>(method: string, payload?: unknown) => bridge.invoke("tasks", method, payload) as Promise<T>;
  return {
    /** Open tasks by due time, open undated tasks next, done tasks last. */
    list: () => call<Task[]>("list"),
    add: (input: TaskInput) => call<Task>("add", input),
    /** Marks done or open again. The host refuses a repeating reminder: skip, edit or delete it instead. */
    toggle: (id: string) => call<Task>("toggle", id),
    update: (patch: TaskPatch) => call<Task>("update", patch),
    /** One extra alert at `until` (epoch ms, in the future); the due time and the repeat stay. */
    snooze: (id: string, until: number) => call<Task>("snooze", { id, until }),
    /** Skips the next run of a repeating reminder. */
    skip: (id: string) => call<Task>("skip", id),
    /** Puts a deleted task back with its own id (Undo). */
    restore: (task: Task) => call<Task>("restore", task),
    /** Reads the time and repeat out of a line of text; writes nothing. */
    parse: (text: string) => call<ParsedReminder>("parse", { text }),
    remove: (id: string) => call<void>("remove", id),
    /** Fires with the new ordered list after every change; returns the unsubscribe. */
    onChanged: (cb: (tasks: Task[]) => void) => bridge.on("tasks", "changed", (data) => cb(data as Task[])),
    /** Fires with the ids of the tasks a clicked reminder toast was about (the window was already open). */
    onFocus: (cb: (ids: string[]) => void) =>
      bridge.on("tasks", "focus", (data) => {
        const ids = data && typeof data === "object" ? (data as { ids?: unknown }).ids : null;
        if (Array.isArray(ids)) cb(ids.filter((id): id is string => typeof id === "string"));
      }),
  };
}
export type TasksApi = ReturnType<typeof createTasksApi>;
