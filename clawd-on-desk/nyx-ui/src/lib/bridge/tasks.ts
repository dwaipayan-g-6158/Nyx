// Typed wrappers over the tasks domain (src/nyx-ui-tasks.js, contract C11). Built for the chat's
// Workspace sidebar and the Settings reminders list.
import type { NyxBridge } from "@/lib/bridge";

export type Task = {
  id: string;
  text: string;
  /** Epoch ms, or null for a task without a due time. */
  due: number | null;
  done: boolean;
  source: "manual" | "brief";
  createdAt: number;
};

export type TaskInput = { text: string; due?: number; source?: "manual" | "brief" };

export function createTasksApi(bridge: NyxBridge) {
  const call = <T>(method: string, payload?: unknown) => bridge.invoke("tasks", method, payload) as Promise<T>;
  return {
    /** Open tasks by due time, open undated tasks next, done tasks last. */
    list: () => call<Task[]>("list"),
    add: (input: TaskInput) => call<Task>("add", input),
    toggle: (id: string) => call<Task>("toggle", id),
    remove: (id: string) => call<void>("remove", id),
    /** Fires with the new ordered list after every change; returns the unsubscribe. */
    onChanged: (cb: (tasks: Task[]) => void) => bridge.on("tasks", "changed", (data) => cb(data as Task[])),
  };
}
export type TasksApi = ReturnType<typeof createTasksApi>;
