import { useEffect, useRef, useState } from "react";
import { CalendarClock, Plus, Repeat } from "lucide-react";
import type { ParsedReminder, TaskRepeat, TasksApi } from "@/lib/bridge/tasks";
import { REPEAT_CHOICES, REPEAT_LABEL, formatDue, fromLocalInput, messageOf, quickTimes, toLocalInput } from "./model";
import { S } from "./strings";

/** A date and time field that reads "No time" while empty. Put it inside a label. */
export function DateField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <span className="relative flex">
      <input
        type="datetime-local"
        value={value}
        data-empty={value ? undefined : "true"}
        onChange={(event) => onChange(event.target.value)}
        className={FIELD + " nyx-datetime peer h-8 w-52 text-xs"}
      />
      {value ? null : (
        <span aria-hidden className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-xs text-muted-foreground peer-focus:hidden">
          No time
        </span>
      )}
    </span>
  );
}

export const FIELD =
  "h-9 rounded-md border border-border bg-background px-2.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40";
const CHIP =
  "inline-flex h-7 items-center rounded-full border border-border px-2.5 text-xs font-medium text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring aria-pressed:border-primary aria-pressed:bg-primary/15";

/** The box at the top: a line of text, a live read of the time in it, quick times, and a custom time and repeat. */
export function QuickAdd({ api, now }: { api: TasksApi; now: number }) {
  const [text, setText] = useState("");
  const [parsed, setParsed] = useState<ParsedReminder | null>(null);
  const [pickedDue, setPickedDue] = useState<number | null>(null);
  const [pickedChip, setPickedChip] = useState<string | null>(null);
  const [repeat, setRepeat] = useState<"" | TaskRepeat>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [added, setAdded] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const typed = text.trim();

  // The preview is asked from the host a moment after typing stops; Add asks again, so it never goes by a stale read.
  useEffect(() => {
    if (!typed) {
      setParsed(null);
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      api.parse(typed).then(
        (read) => current && setParsed(read),
        () => current && setParsed(null),
      );
    }, 120);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [api, typed]);

  const due = pickedDue ?? parsed?.due ?? null;
  const every = repeat || parsed?.repeat || "";

  async function submit(event?: { preventDefault(): void }) {
    event?.preventDefault();
    if (!typed || busy) return;
    setBusy(true);
    setError("");
    setAdded("");
    try {
      // The time words come out of the text whichever way the time was chosen; a quick time or the repeat list only overrides the read.
      const fresh = await api.parse(typed);
      const when = pickedDue ?? fresh.due;
      const again = repeat || fresh.repeat;
      await api.add({ text: fresh.text, ...(when !== null ? { due: when } : {}), ...(again ? { repeat: again } : {}) });
      setText("");
      setParsed(null);
      setPickedDue(null);
      setPickedChip(null);
      setRepeat("");
      setAdded(S.added);
      inputRef.current?.focus();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-2.5 border-b border-border px-5 pt-3 pb-4">
      <div className="flex gap-2">
        <input
          ref={inputRef}
          aria-label={S.addLabel}
          placeholder={S.addPlaceholder}
          value={text}
          autoFocus
          onChange={(event) => {
            setText(event.target.value);
            setError("");
            setAdded("");
          }}
          className={FIELD + " min-w-0 flex-1"}
        />
        <button
          type="submit"
          disabled={!typed || busy}
          className="inline-flex h-9 shrink-0 items-center gap-1 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
        >
          <Plus aria-hidden className="size-4" />
          {S.add}
        </button>
      </div>
      {typed ? (
        <p role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <CalendarClock aria-hidden className="size-3.5 shrink-0" />
          {due !== null ? (
            <span>
              <span className="font-medium text-foreground">{formatDue(due, now)}</span>
              {every ? " · " + REPEAT_LABEL[every] : ""}
            </span>
          ) : (
            <span>{S.noTime}</span>
          )}
        </p>
      ) : null}
      <div role="group" aria-label={S.quickTimes} className="flex flex-wrap items-center gap-1.5">
        {quickTimes(now).map((choice) => (
          <button
            key={choice.id}
            type="button"
            aria-pressed={pickedChip === choice.id}
            className={CHIP}
            onClick={() => {
              const same = pickedChip === choice.id;
              setPickedChip(same ? null : choice.id);
              setPickedDue(same ? null : choice.at);
            }}
          >
            {choice.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <CalendarClock aria-hidden className="size-3.5" />
          {S.customTime}
          <DateField
            value={toLocalInput(pickedDue)}
            onChange={(value) => {
              setPickedDue(fromLocalInput(value));
              setPickedChip(null);
              setError("");
            }}
          />
        </label>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Repeat aria-hidden className="size-3.5" />
          {S.repeat}
          <select value={repeat} onChange={(event) => setRepeat(event.target.value as "" | TaskRepeat)} className={FIELD + " h-8 text-xs"}>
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
      <p role="status" className="sr-only">
        {added}
      </p>
    </form>
  );
}
