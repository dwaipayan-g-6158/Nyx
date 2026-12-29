import { useEffect, useState } from "react";
import { BellIcon, CircleCheckIcon, CircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "cn";
import type { NyxBridge } from "@/lib/bridge";
import type { T } from "@/i18n";
import type { SectionProps } from "../sections";
import { ChoiceSelect, Group, RangeControl, Row, SectionHeader, SwitchRow } from "../ui";
import WellbeingGroup from "./WellbeingGroup";
import ZohoCalendarGroup from "./ZohoCalendarGroup";

type Task = { id: string; text: string; due: number | null; done: boolean };
type Tasks = { state: "loading" } | { state: "unavailable" } | { state: "ready"; items: Task[] };

function readTasks(value: unknown): Task[] | null {
  if (!Array.isArray(value)) return null;
  return value.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const r = raw as Record<string, unknown>;
    if (typeof r.id !== "string" || typeof r.text !== "string") return [];
    return [{ id: r.id, text: r.text, due: typeof r.due === "number" ? r.due : null, done: r.done === true }];
  });
}

// The tasks domain is the store's task list (contract C11); it may not be registered yet.
function useTasks(bridge: NyxBridge): Tasks {
  const [tasks, setTasks] = useState<Tasks>({ state: "loading" });
  useEffect(() => {
    let alive = true;
    const load = () =>
      bridge.invoke("tasks", "list").then(
        (value) => {
          const items = readTasks(value);
          if (alive) setTasks(items ? { state: "ready", items } : { state: "unavailable" });
        },
        () => {
          if (alive) setTasks({ state: "unavailable" });
        },
      );
    void load();
    const off = bridge.on("tasks", "changed", () => void load());
    return () => {
      alive = false;
      off();
    };
  }, [bridge]);
  return tasks;
}

function dueText(due: number, t: T) {
  const when = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(due));
  return t("settings.reminders.due", { when });
}

function TaskList({ tasks, t }: { tasks: Tasks; t: T }) {
  if (tasks.state === "loading") return <div className="h-[60px]" aria-hidden="true" />;
  if (tasks.state === "unavailable") {
    return <Row label={t("settings.reminders.unavailable")} description={t("settings.reminders.unavailableDesc")} icon={<BellIcon aria-hidden="true" />} />;
  }
  if (!tasks.items.length) {
    return <Row label={t("settings.reminders.empty")} icon={<BellIcon aria-hidden="true" />} />;
  }
  const items = [...tasks.items].sort((a, b) => Number(a.done) - Number(b.done) || (a.due ?? Infinity) - (b.due ?? Infinity));
  return (
    <ul aria-label={t("settings.reminders.upcoming")} className="[&>li+li]:border-t [&>li+li]:border-border/60">
      {items.map((task) => (
        <li key={task.id} className="flex items-center gap-3 px-4 py-3">
          {task.done ? (
            <CircleCheckIcon className="size-5 shrink-0 text-[color:var(--nyx-ok)]" aria-label={t("settings.reminders.done")} />
          ) : (
            <CircleIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          )}
          <div className="min-w-0 flex-1">
            <div className={cn("truncate text-sm", task.done && "text-muted-foreground line-through")}>{task.text}</div>
            {task.due !== null ? <div className="text-[13px] text-muted-foreground">{dueText(task.due, t)}</div> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

const PRESET_SECONDS = [0, 3, 6, 10, 30, 60];

export default function Reminders({ bridge, settings, t }: SectionProps) {
  const s = settings.snapshot ?? {};
  const tasks = useTasks(bridge);
  const seconds = typeof s.notificationBubbleAutoCloseSeconds === "number" ? s.notificationBubbleAutoCloseSeconds : 6;
  const choices = (PRESET_SECONDS.includes(seconds) ? PRESET_SECONDS : [...PRESET_SECONDS, seconds].sort((a, b) => a - b)).map((n) => ({
    value: String(n),
    label: n === 0 ? t("settings.reminders.bubbleOff") : t("settings.reminders.seconds", { n }),
  }));
  const stored = typeof s.soundVolume === "number" ? Math.round(s.soundVolume * 100) : 100;
  const [draft, setDraft] = useState<number | null>(null);
  const volume = draft ?? stored;

  return (
    <>
      <SectionHeader title={t("settings.reminders.title")} description={t("settings.reminders.subtitle")} />
      <Group title={t("settings.reminders.sound")}>
        <SwitchRow
          label={t("settings.reminders.mute")}
          description={t("settings.reminders.muteDesc")}
          checked={s.soundMuted === true}
          onChange={(next) => void settings.update("soundMuted", next)}
        />
        <Row label={t("settings.reminders.volume")} description={t("settings.reminders.volumeDesc")}>
          {({ labelId }) => (
            <>
              <RangeControl
                value={volume}
                min={0}
                max={100}
                step={5}
                labelledBy={labelId}
                onChange={setDraft}
                onCommit={(v) => {
                  setDraft(v);
                  void settings.update("soundVolume", v / 100).then(() => setDraft(null));
                }}
              />
              <span className="w-10 text-right text-sm tabular-nums text-muted-foreground">{volume}%</span>
            </>
          )}
        </Row>
        <Row label={t("settings.reminders.bubble")} description={t("settings.reminders.bubbleDesc")}>
          {({ labelId }) => (
            <ChoiceSelect
              value={String(seconds)}
              labelledBy={labelId}
              options={choices}
              onChange={(next) => void settings.update("notificationBubbleAutoCloseSeconds", Number(next))}
            />
          )}
        </Row>
      </Group>
      <WellbeingGroup settings={settings} t={t} />
      <ZohoCalendarGroup bridge={bridge} settings={settings} t={t} />
      <Group title={t("settings.reminders.upcoming")}>
        <Row label={t("settings.reminders.open")} description={t("settings.reminders.openDesc")} icon={<BellIcon aria-hidden="true" />}>
          <Button variant="outline" size="sm" onClick={() => void bridge.app.openSurface("reminders").catch(() => {})}>
            {t("settings.reminders.open")}
          </Button>
        </Row>
        <TaskList tasks={tasks} t={t} />
      </Group>
    </>
  );
}
