import { CalendarClock, ChevronRight, Plus, Repeat, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import type { TasksPort } from "@/lib/chat/ports";
import type { Task } from "@/lib/chat/types";

/** C11 tasks plus the "tasks:changed" push. */
export type TasksPanelPort = TasksPort & { onChanged(cb: (tasks: Task[]) => void): () => void };

export const TASK_TEXT_MAX = 180;

function byDue(a: Task, b: Task) {
  if (a.due === null && b.due === null) return a.createdAt - b.createdAt;
  if (a.due === null) return 1;
  if (b.due === null) return -1;
  return a.due - b.due;
}

function dueLabel(due: number, now: number) {
  const d = new Date(due);
  const sameDay = new Date(now).toDateString() === d.toDateString();
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return sameDay ? "Today " + time : d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) + " " + time;
}

function TaskRow({ task, now, onToggle, onRemove }: { task: Task; now: number; onToggle: () => void; onRemove: () => void }) {
  const overdue = !task.done && task.due !== null && task.due < now;
  return (
    <li className="group/task flex items-start gap-2.5 rounded-md px-2 py-1.5 hover:bg-accent/60">
      {task.repeat ? (
        // A repeating reminder is never "done": the host refuses the tick. Skip, edit and delete live in the Reminders window.
        <Repeat role="img" aria-label={"Repeats " + task.repeat} className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      ) : (
        <Checkbox aria-label={task.text} checked={task.done} onCheckedChange={onToggle} className="mt-0.5" />
      )}
      <div className="min-w-0 flex-1">
        <p className={"text-[13px] leading-5 break-words " + (task.done ? "text-muted-foreground line-through" : "text-foreground")}>{task.text}</p>
        <div className="flex flex-wrap items-center gap-1.5 empty:hidden">
          {task.due !== null ? (
            <span className={"inline-flex items-center gap-1 text-[11px] " + (overdue ? "text-destructive" : "text-muted-foreground")}>
              <CalendarClock aria-hidden className="size-3" />
              {dueLabel(task.due, now)}
            </span>
          ) : null}
          {overdue ? <span className="rounded-full bg-destructive/15 px-1.5 text-[10px] font-semibold text-destructive">Overdue</span> : null}
          {task.source === "brief" ? <span className="rounded-full bg-secondary px-1.5 text-[10px] font-medium text-muted-foreground">From call brief</span> : null}
        </div>
      </div>
      <button
        type="button"
        aria-label={"Delete " + task.text}
        title="Delete"
        onClick={onRemove}
        className="inline-flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 group-hover/task:opacity-100 hover:bg-background hover:text-destructive focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-ring"
      >
        <Trash2 aria-hidden className="size-3.5" />
      </button>
    </li>
  );
}

export function TasksPanel({ tasks }: { tasks: TasksPanelPort }) {
  const [list, setList] = useState<Task[] | null>(null);
  const [text, setText] = useState("");
  const [due, setDue] = useState("");
  const [error, setError] = useState("");
  const [showDone, setShowDone] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let live = true;
    tasks.list().then((l) => { if (live) setList(Array.isArray(l) ? l : []); }, (e: unknown) => { if (live) { setList([]); setError(e instanceof Error ? e.message : "Tasks are unavailable"); } });
    const off = tasks.onChanged((l) => { if (Array.isArray(l)) { setList(l); setNow(Date.now()); } });
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => { live = false; off(); clearInterval(id); };
  }, [tasks]);

  const open = useMemo(() => (list ?? []).filter((t) => !t.done).sort(byDue), [list]);
  const done = useMemo(() => (list ?? []).filter((t) => t.done), [list]);

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    const value = text.trim();
    if (!value) return;
    if (value.length > TASK_TEXT_MAX) { setError("Keep it under 180 characters"); return; }
    let at: number | undefined;
    if (due) {
      at = new Date(due).getTime();
      if (!Number.isFinite(at) || at <= Date.now()) { setError("Pick a time in the future"); return; }
    }
    setError("");
    try {
      const added = await tasks.add(at === undefined ? { text: value } : { text: value, due: at });
      setText("");
      setDue("");
      if (added) setList((l) => (l && !l.some((t) => t.id === added.id) ? [...l, added] : l));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't add the task");
    }
  };

  const act = (fn: () => Promise<unknown>) => { fn().then(() => tasks.list().then(setList, () => {}), (err: unknown) => setError(err instanceof Error ? err.message : String(err))); };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-2 border-b border-border px-3 pt-1 pb-3">
        <div className="flex items-center gap-2">
          <input
            aria-label="New task"
            placeholder="Add a task"
            value={text}
            onChange={(e) => { setText(e.target.value); setError(""); }}
            aria-invalid={error ? true : undefined}
            className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2.5 text-[13px] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
          />
          <button
            type="submit"
            aria-label="Add task"
            disabled={!text.trim()}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
          >
            <Plus aria-hidden className="size-3.5" />
            Add
          </button>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="nyx-task-due" className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
            <CalendarClock aria-hidden className="size-3.5" />
            Due
          </label>
          <span className="relative flex min-w-0 flex-1">
            <input
              id="nyx-task-due"
              type="datetime-local"
              value={due}
              data-empty={due ? undefined : "true"}
              onChange={(e) => { setDue(e.target.value); setError(""); }}
              className="nyx-datetime peer h-7 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1.5 text-xs text-foreground outline-none hover:border-border focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
            />
            {due ? null : (
              <span aria-hidden className="pointer-events-none absolute inset-y-0 left-1.5 flex items-center text-xs text-muted-foreground peer-focus:hidden">
                Optional
              </span>
            )}
          </span>
        </div>
        {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
      </form>
      <div className="nyx-scroll min-h-0 flex-1 overflow-y-auto px-1.5 py-2">
        {list && !open.length ? (
          <p className="px-3 py-6 text-center text-xs text-muted-foreground">{done.length ? "All done. Nice." : "No tasks yet. Add one above or ask Nyx to remind you."}</p>
        ) : null}
        <ul aria-label="Open tasks" className="flex flex-col">
          {open.map((t) => (
            <TaskRow key={t.id} task={t} now={now} onToggle={() => act(() => tasks.toggle(t.id))} onRemove={() => act(() => tasks.remove(t.id))} />
          ))}
        </ul>
        {done.length ? (
          <div className="mt-2">
            <button
              type="button"
              aria-expanded={showDone}
              onClick={() => setShowDone((v) => !v)}
              className="flex w-full items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <ChevronRight aria-hidden className={"size-3.5 transition-transform " + (showDone ? "rotate-90" : "")} />
              Done ({done.length})
            </button>
            {showDone ? (
              <ul aria-label="Done tasks" className="flex flex-col">
                {done.map((t) => (
                  <TaskRow key={t.id} task={t} now={now} onToggle={() => act(() => tasks.toggle(t.id))} onRemove={() => act(() => tasks.remove(t.id))} />
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
