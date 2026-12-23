import { useEffect, useRef, useState } from "react";
import { Check, Clock, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { NyxBridge } from "@/lib/bridge";
import type { Task } from "@/lib/bridge/tasks";
import { useFitHeight } from "@/lib/useFitHeight";
import { formatClock, REPEAT_LABEL, snoozeTimes } from "../reminders/model";
import "./due.css";

const SHORT: Record<string, string> = { "10m": "10 min", "1h": "1 hour" };

const meta = (task: Task) => {
  if (task.repeat) return "Reminder · " + REPEAT_LABEL[task.repeat].toLowerCase();
  return task.due === null ? "Reminder" : "Reminder for " + formatClock(task.due);
};

export default function DueSurface({ bridge }: { bridge: NyxBridge }) {
  const call = useRef((method: string, payload?: unknown) => bridge.invoke("tasks", method, payload) as Promise<Task[]>).current;
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const fit = useFitHeight(bridge, 360, 360);

  useEffect(() => {
    const off = bridge.on("tasks", "due", (data) => setTasks(data as Task[]));
    call("dueState").then(setTasks, () => setTasks([]));
    return off;
  }, [bridge, call]);

  if (!tasks) return null;
  const act = (method: string, payload?: unknown) => void call(method, payload).then(setTasks, () => {});
  const snooze = (task: Task, id: string) => act("dueSnooze", { id: task.id, until: snoozeTimes(Date.now()).find((c) => c.id === id)!.at });

  return (
    <section ref={fit} className="due-card relative" aria-labelledby="due-title">
      <h1 id="due-title" className="sr-only">
        Reminder
      </h1>
      <Button variant="ghost" size="icon-sm" className="absolute top-2 right-2 text-muted-foreground" aria-label="Dismiss" onClick={() => act("dueDismiss")}>
        <X />
      </Button>

      <ul className="due-list max-h-[356px] overflow-y-auto" tabIndex={0} aria-label="Reminders">
        {tasks.map((task) => (
          <li key={task.id} className="px-4 pt-3.5 pb-3">
            <p className="line-clamp-3 pr-8 text-base leading-[22px] font-semibold tracking-[-0.01em] text-balance break-words">{task.text}</p>
            <p className="mt-0.5 text-xs leading-4 text-muted-foreground tabular-nums">{meta(task)}</p>
            <div className="mt-3 flex items-center gap-1">
              {task.repeat ? null : (
                <Button size="sm" className="mr-auto rounded-full px-3.5" aria-label={"Done: " + task.text} onClick={() => act("dueDone", { id: task.id })}>
                  <Check aria-hidden="true" />
                  Done
                </Button>
              )}
              <Clock className="size-3.5 text-muted-foreground" aria-hidden="true" />
              <span className="mr-0.5 text-xs text-muted-foreground" aria-hidden="true">
                Snooze
              </span>
              {snoozeTimes(Date.now())
                .slice(0, 2)
                .map((choice) => (
                  <Button key={choice.id} variant="ghost" size="sm" className="rounded-full px-2.5" aria-label={"Snooze " + task.text + " for " + choice.label} onClick={() => snooze(task, choice.id)}>
                    {SHORT[choice.id] ?? choice.label}
                  </Button>
                ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
