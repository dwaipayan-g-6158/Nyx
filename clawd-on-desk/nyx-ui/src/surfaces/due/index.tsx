import { useEffect, useRef, useState } from "react";
import { BellRing, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { NyxBridge } from "@/lib/bridge";
import type { Task } from "@/lib/bridge/tasks";
import { snoozeTimes } from "../reminders/model";
import "./due.css";

export default function DueSurface({ bridge }: { bridge: NyxBridge }) {
  const call = useRef((method: string, payload?: unknown) => bridge.invoke("tasks", method, payload) as Promise<Task[]>).current;
  const [tasks, setTasks] = useState<Task[] | null>(null);

  useEffect(() => {
    const off = bridge.on("tasks", "due", (data) => setTasks(data as Task[]));
    call("dueState").then(setTasks, () => setTasks([]));
    return off;
  }, [bridge, call]);

  if (!tasks) return null;
  const act = (method: string, payload?: unknown) => void call(method, payload).then(setTasks, () => {});

  return (
    <section className="flex h-full flex-col p-4" aria-labelledby="due-title">
      <header className="flex items-center gap-3">
        <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/15 text-[var(--nyx-primary-soft)]">
          <BellRing className="size-[18px]" aria-hidden="true" />
        </div>
        <h1 id="due-title" className="min-w-0 flex-1 text-sm leading-5 font-semibold">
          Reminder
        </h1>
        <Button variant="ghost" size="icon-xs" className="-mr-1.5" aria-label="Dismiss" onClick={() => act("dueDismiss")}>
          <X />
        </Button>
      </header>

      <ul className="due-list mt-3 min-h-0 flex-1 overflow-y-auto" tabIndex={0} aria-label="Reminders">
        {tasks.map((task) => (
          <li key={task.id} className="py-1.5">
            <p className="line-clamp-2 text-[13px] leading-4 font-medium break-words">{task.text}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {task.repeat ? null : (
                <Button size="sm" aria-label={"Done: " + task.text} onClick={() => act("dueDone", { id: task.id })}>
                  Done
                </Button>
              )}
              {snoozeTimes(Date.now())
                .slice(0, 2)
                .map((choice) => (
                  <Button
                    key={choice.id}
                    variant="outline"
                    size="sm"
                    aria-label={"Snooze " + task.text + " for " + choice.label}
                    onClick={() => act("dueSnooze", { id: task.id, until: snoozeTimes(Date.now()).find((c) => c.id === choice.id)!.at })}
                  >
                    Snooze {choice.label.replace("minutes", "min")}
                  </Button>
                ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
