import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BellOff, ChevronRight, CircleAlert } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import type { NyxBridge } from "@/lib/bridge";
import { createTasksApi, type Task, type TaskPatch } from "@/lib/bridge/tasks";
import "./reminders.css";
import { DueBanner } from "./DueBanner";
import { QuickAdd } from "./QuickAdd";
import { ReminderRow } from "./ReminderRow";
import { focusFromSearch, groupTasks, messageOf, summary } from "./model";
import { S } from "./strings";

const UNDO_MS = 6000;
const CLOCK_MS = 60000;

export default function RemindersSurface({ bridge }: { bridge: NyxBridge }) {
  const api = useMemo(() => createTasksApi(bridge), [bridge]);
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [focus, setFocus] = useState<string[]>(() => focusFromSearch(window.location.search));
  const [showDone, setShowDone] = useState(false);
  const [undo, setUndo] = useState<Task | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(() => {
    setLoadError("");
    api.list().then(setTasks, (err) => setLoadError(messageOf(err)));
  }, [api]);

  useEffect(() => {
    load();
    const offChanged = api.onChanged(setTasks);
    const offFocus = api.onFocus((ids) => setFocus(ids));
    const clock = setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => {
      offChanged();
      offFocus();
      clearInterval(clock);
      if (undoTimer.current) clearTimeout(undoTimer.current);
    };
  }, [api, load]);

  // One action at a time reports its failure here; the list itself never goes stale because the host pushes every change.
  const run = useCallback(async (action: () => Promise<unknown>) => {
    setNotice("");
    try {
      await action();
    } catch (err) {
      setNotice(messageOf(err));
    }
  }, []);

  const dismiss = useCallback((id: string) => setFocus((ids) => ids.filter((one) => one !== id)), []);

  const toggle = (task: Task) => void run(() => api.toggle(task.id));
  const snooze = (task: Task, until: number) =>
    void run(async () => {
      await api.snooze(task.id, until);
      dismiss(task.id);
    });
  const skip = (task: Task) => void run(() => api.skip(task.id));
  const save = (patch: TaskPatch) => api.update(patch).then(() => undefined);
  const remove = (task: Task) =>
    void run(async () => {
      await api.remove(task.id);
      dismiss(task.id);
      setUndo(task);
      if (undoTimer.current) clearTimeout(undoTimer.current);
      undoTimer.current = setTimeout(() => setUndo(null), UNDO_MS);
    });
  const undelete = () => {
    const back = undo;
    if (!back) return;
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setUndo(null);
    void run(() => api.restore(back));
  };

  if (loadError && tasks === null) {
    return (
      <div className="flex h-screen items-center justify-center bg-background p-8 text-foreground">
        <div className="flex max-w-sm flex-col items-center text-center">
          <div className="mb-4 grid size-14 place-items-center rounded-full bg-muted text-muted-foreground">
            <CircleAlert className="size-6" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-semibold">{S.unavailable}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{loadError}</p>
          <button type="button" onClick={load} className="mt-5 h-8 rounded-md border border-border px-3 text-sm font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
            {S.tryAgain}
          </button>
        </div>
      </div>
    );
  }

  if (tasks === null) {
    return (
      <div className="flex h-screen flex-col bg-background" aria-busy="true">
        <div role="status" className="sr-only">
          Loading reminders
        </div>
        <div className="space-y-3 p-5" aria-hidden="true">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      </div>
    );
  }

  const groups = groupTasks(tasks, now);
  // A reminder finished somewhere else (the list, the chat's Tasks tab) leaves the card.
  const due = focus.map((id) => tasks.find((task) => task.id === id)).filter((task): task is Task => task !== undefined && !task.done);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <header className="flex items-baseline justify-between gap-3 px-5 pt-4">
        <h1 className="text-lg font-semibold">{S.title}</h1>
        <p className="text-xs text-muted-foreground">{summary(tasks, now)}</p>
      </header>
      <QuickAdd api={api} now={now} />
      <main className="min-h-0 flex-1 overflow-y-auto pb-6 [scrollbar-width:thin]">
        <DueBanner
          tasks={due}
          now={now}
          onDone={(task) =>
            void run(async () => {
              await api.toggle(task.id);
              dismiss(task.id);
            })
          }
          onSnooze={snooze}
          onDismiss={(task) => dismiss(task.id)}
        />
        {notice ? (
          <p role="alert" className="mx-5 mt-3 text-xs text-destructive">
            {notice}
          </p>
        ) : null}
        {groups.length === 0 ? (
          <div className="flex flex-col items-center px-8 pt-14 text-center">
            <div className="mb-4 grid size-14 place-items-center rounded-full bg-muted text-muted-foreground">
              <BellOff className="size-6" aria-hidden="true" />
            </div>
            <h2 className="text-base font-semibold">{S.empty}</h2>
            <p className="mt-1.5 max-w-sm text-sm leading-6 text-muted-foreground">{S.emptyHint}</p>
          </div>
        ) : (
          groups.map((group) => {
            const collapsed = group.id === "done" && !showDone;
            return (
              <section key={group.id} aria-label={group.label} className="mt-4 px-3">
                {group.id === "done" ? (
                  <h2 className="px-2">
                    <button
                      type="button"
                      aria-expanded={!collapsed}
                      onClick={() => setShowDone((open) => !open)}
                      className="flex items-center gap-1 rounded text-xs font-semibold tracking-wide text-muted-foreground uppercase hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <ChevronRight aria-hidden className={"size-3.5 transition-transform " + (collapsed ? "" : "rotate-90")} />
                      {group.label} ({group.tasks.length})
                    </button>
                  </h2>
                ) : (
                  <h2 className={"px-2 text-xs font-semibold tracking-wide uppercase " + (group.id === "overdue" ? "text-destructive" : "text-muted-foreground")}>
                    {group.label} <span className="font-normal">({group.tasks.length})</span>
                  </h2>
                )}
                {collapsed ? null : (
                  <ul className="mt-1 space-y-0.5">
                    {group.tasks.map((task) => (
                      <ReminderRow
                        key={task.id}
                        task={task}
                        now={now}
                        highlighted={focus.includes(task.id)}
                        onToggle={toggle}
                        onRemove={remove}
                        onSnooze={snooze}
                        onSkip={skip}
                        onSave={save}
                      />
                    ))}
                  </ul>
                )}
              </section>
            );
          })
        )}
      </main>
      {undo ? (
        <div role="status" className="flex items-center justify-between gap-3 border-t border-border bg-card px-5 py-2.5 text-sm">
          <span className="min-w-0 truncate">Deleted “{undo.text}”</span>
          <button type="button" onClick={undelete} className="shrink-0 rounded px-2 py-1 text-sm font-medium text-[var(--nyx-primary-soft)] hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
            {S.undo}
          </button>
        </div>
      ) : null}
    </div>
  );
}
