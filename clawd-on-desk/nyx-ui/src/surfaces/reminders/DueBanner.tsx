import { BellRing } from "lucide-react";
import type { Task } from "@/lib/bridge/tasks";
import { formatDue, snoozeTimes } from "./model";
import { S } from "./strings";

const BUTTON =
  "inline-flex h-7 items-center rounded-full border border-border bg-background px-2.5 text-xs font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring";

/** The reminders a clicked toast was about: done, snooze or dismiss them without hunting through the list. */
export function DueBanner({
  tasks,
  now,
  onDone,
  onSnooze,
  onDismiss,
}: {
  tasks: Task[];
  now: number;
  onDone: (task: Task) => void;
  onSnooze: (task: Task, until: number) => void;
  onDismiss: (task: Task) => void;
}) {
  if (!tasks.length) return null;
  return (
    <section aria-label={S.dueNow} className="mx-5 mt-4 rounded-lg border border-primary/50 bg-primary/10 p-3">
      <h2 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase">
        <BellRing aria-hidden className="size-3.5" />
        {S.dueNow}
      </h2>
      <ul className="mt-2 space-y-3">
        {tasks.map((task) => (
          <li key={task.id}>
            <p className="text-sm leading-5 font-medium break-words">{task.text}</p>
            {task.due !== null ? <p className="text-xs text-muted-foreground">{formatDue(task.due, now)}</p> : null}
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {!task.repeat ? (
                <button type="button" aria-label={S.done + ": " + task.text} className={BUTTON} onClick={() => onDone(task)}>
                  {S.done}
                </button>
              ) : null}
              {snoozeTimes(now).map((choice) => (
                <button key={choice.id} type="button" aria-label={S.snooze + " " + task.text + " for " + choice.label} className={BUTTON} onClick={() => onSnooze(task, choice.at)}>
                  {S.snooze} {choice.label}
                </button>
              ))}
              <button type="button" aria-label={S.dismiss + ": " + task.text} className={BUTTON} onClick={() => onDismiss(task)}>
                {S.dismiss}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
