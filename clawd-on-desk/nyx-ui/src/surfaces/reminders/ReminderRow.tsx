import { AlarmClock, Pencil, Repeat, SkipForward, Trash2, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import type { Task, TaskPatch, TaskRepeat } from "@/lib/bridge/tasks";
import { DateField, FIELD } from "./QuickAdd";
import { REPEAT_CHOICES, REPEAT_LABEL, formatClock, formatDue, fromLocalInput, messageOf, snoozeTimes, toLocalInput } from "./model";
import { S } from "./strings";

const ICON_BUTTON =
  "inline-flex size-7 items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring";

function IconButton({ label, icon: Icon, onClick, expanded }: { label: string; icon: LucideIcon; onClick: () => void; expanded?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} aria-expanded={expanded} onClick={onClick} className={ICON_BUTTON}>
      <Icon aria-hidden className="size-3.5" />
    </button>
  );
}

type Props = {
  task: Task;
  now: number;
  highlighted: boolean;
  onToggle: (task: Task) => void;
  onRemove: (task: Task) => void;
  onSnooze: (task: Task, until: number) => void;
  onSkip: (task: Task) => void;
  onSave: (patch: TaskPatch) => Promise<void>;
};

function EditForm({ task, onSave, onCancel }: { task: Task; onSave: Props["onSave"]; onCancel: () => void }) {
  const [text, setText] = useState(task.text);
  const [due, setDue] = useState(toLocalInput(task.due));
  const [repeat, setRepeat] = useState<"" | TaskRepeat>(task.repeat ?? "");
  const [error, setError] = useState("");

  async function save(event: { preventDefault(): void }) {
    event.preventDefault();
    // Only what changed goes to the host: a time that has passed is refused, even when it is the one the task already has.
    const patch: TaskPatch = { id: task.id };
    if (text.trim() !== task.text) patch.text = text.trim();
    if (due !== toLocalInput(task.due)) patch.due = fromLocalInput(due);
    if (repeat !== (task.repeat ?? "")) patch.repeat = repeat || null;
    if (Object.keys(patch).length === 1) {
      onCancel();
      return;
    }
    try {
      await onSave(patch);
      onCancel();
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <form
      onSubmit={(event) => void save(event)}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        // Escape ends the edit; the window closes on Escape only when nothing else took it.
        event.preventDefault();
        onCancel();
      }}
      className="space-y-2 px-3 py-3"
    >
      <input aria-label="Reminder text" value={text} autoFocus onChange={(event) => { setText(event.target.value); setError(""); }} className={FIELD + " w-full"} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          Time
          <DateField value={due} onChange={(value) => { setDue(value); setError(""); }} />
        </label>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {S.repeat}
          <select value={repeat} onChange={(event) => { setRepeat(event.target.value as "" | TaskRepeat); setError(""); }} className={FIELD + " h-8 text-xs"}>
            {REPEAT_CHOICES.map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="h-8 rounded-md px-3 text-xs font-medium text-muted-foreground hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
          {S.cancel}
        </button>
        <button type="submit" className="h-8 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          {S.save}
        </button>
      </div>
    </form>
  );
}

export function ReminderRow({ task, now, highlighted, onToggle, onRemove, onSnooze, onSkip, onSave }: Props) {
  const [mode, setMode] = useState<"view" | "edit" | "snooze">("view");
  const ref = useRef<HTMLLIElement>(null);
  const overdue = !task.done && task.due !== null && task.due < now;

  useEffect(() => {
    if (highlighted) ref.current?.scrollIntoView({ block: "nearest" });
  }, [highlighted]);

  if (mode === "edit") {
    return (
      <li ref={ref} className="rounded-lg bg-accent/50">
        <EditForm task={task} onSave={onSave} onCancel={() => setMode("view")} />
      </li>
    );
  }

  return (
    <li ref={ref} data-focused={highlighted ? "true" : undefined} className={cn("group rounded-lg hover:bg-accent/50", highlighted && "bg-accent/60 ring-2 ring-ring")}>
      <div className="flex items-start gap-3 px-3 py-2.5">
        {task.repeat ? (
          <Repeat role="img" aria-label={REPEAT_LABEL[task.repeat]} className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        ) : (
          <Checkbox aria-label={task.text} checked={task.done} onCheckedChange={() => onToggle(task)} className="mt-0.5" />
        )}
        <div className="min-w-0 flex-1">
          <p className={cn("text-sm leading-5 break-words", task.done && "text-muted-foreground line-through")}>{task.text}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground empty:hidden">
            {task.due !== null ? <span className={overdue ? "text-destructive" : undefined}>{formatDue(task.due, now)}</span> : null}
            {task.repeat ? <Badge variant="secondary">{REPEAT_LABEL[task.repeat]}</Badge> : null}
            {overdue ? <Badge variant="destructive">{S.overdue}</Badge> : null}
            {task.snoozed !== undefined && !task.done ? <Badge variant="outline">{S.snoozedUntil + " " + formatClock(task.snoozed)}</Badge> : null}
            {task.source === "brief" ? <Badge variant="outline">{S.fromBrief}</Badge> : null}
          </div>
        </div>
        <div className="flex shrink-0 gap-0.5 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
          {!task.done ? <IconButton label={S.snooze + " " + task.text} icon={AlarmClock} expanded={mode === "snooze"} onClick={() => setMode(mode === "snooze" ? "view" : "snooze")} /> : null}
          {task.repeat && !task.done ? <IconButton label={S.skipNext + ": " + task.text} icon={SkipForward} onClick={() => onSkip(task)} /> : null}
          <IconButton label={S.edit + " " + task.text} icon={Pencil} onClick={() => setMode("edit")} />
          <IconButton label={S.delete + " " + task.text} icon={Trash2} onClick={() => onRemove(task)} />
        </div>
      </div>
      {mode === "snooze" ? (
        <div role="group" aria-label={S.snooze + " " + task.text + " for"} className="flex flex-wrap gap-1.5 pr-3 pb-2.5 pl-10">
          {snoozeTimes(now).map((choice) => (
            <button
              key={choice.id}
              type="button"
              onClick={() => {
                onSnooze(task, choice.at);
                setMode("view");
              }}
              className="inline-flex h-7 items-center rounded-full border border-border px-2.5 text-xs font-medium hover:bg-background focus-visible:outline-2 focus-visible:outline-ring"
            >
              {choice.label}
            </button>
          ))}
        </div>
      ) : null}
    </li>
  );
}
