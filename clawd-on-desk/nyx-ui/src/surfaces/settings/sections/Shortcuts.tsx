import { useEffect, useRef, useState } from "react";
import { RotateCcwIcon, XIcon } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import type { StringKey, T } from "@/i18n";
import { commandSetting, type Result } from "@/lib/settings";
import {
  SHORTCUT_DEFAULTS,
  buildAccelerator,
  classifyShortcutError,
  formatAccelerator,
  formatPartial,
  type ShortcutActionId,
} from "@/lib/shortcuts";
import type { SectionProps } from "../sections";
import { Group, SectionHeader } from "../ui";

type Entry = { id: ShortcutActionId; labelKey: StringKey };

const GLOBAL: Entry[] = [
  { id: "togglePet", labelKey: "settings.shortcuts.togglePet" },
  { id: "toggleChat", labelKey: "settings.shortcuts.toggleChat" },
  { id: "toggleThinking", labelKey: "settings.shortcuts.toggleThinking" },
  { id: "pushToTalk", labelKey: "settings.shortcuts.pushToTalk" },
  { id: "togglePalette", labelKey: "settings.shortcuts.togglePalette" },
];
const PERMISSION: Entry[] = [
  { id: "permissionAllow", labelKey: "settings.shortcuts.permissionAllow" },
  { id: "permissionDeny", labelKey: "settings.shortcuts.permissionDeny" },
];
const ALL = [...GLOBAL, ...PERMISSION];

function KeyCaps({ keys, active }: { keys: string[]; active?: boolean }) {
  return (
    <span className="flex flex-wrap items-center justify-end gap-1">
      {keys.map((key, index) => (
        <kbd
          key={index}
          className={cn(
            "inline-flex h-6 min-w-6 items-center justify-center rounded-[5px] border border-border bg-muted px-1.5 text-xs font-medium text-foreground shadow-[0_1px_0_var(--border)]",
            active && "border-primary text-[color:var(--nyx-primary-soft)]",
          )}
        >
          {key}
        </kbd>
      ))}
    </span>
  );
}

function describe(message: string | undefined, t: T): string {
  const error = classifyShortcutError(message);
  if (error.kind === "conflict") {
    const other = ALL.find((entry) => entry.id === error.actionId);
    return t("settings.shortcuts.conflict", { name: other ? t(other.labelKey) : error.actionId });
  }
  if (error.kind === "system") return t("settings.shortcuts.systemConflict");
  if (error.kind === "reserved") return t("settings.shortcuts.reserved");
  return error.message || t("settings.saveFailed");
}

export default function Shortcuts({ bridge, settings, t }: SectionProps) {
  const stored = (settings.snapshot?.shortcuts ?? {}) as Record<string, string | null | undefined>;
  const current = (id: ShortcutActionId): string | null => (Object.hasOwn(stored, id) ? (stored[id] ?? null) : SHORTCUT_DEFAULTS[id]);

  const [recording, setRecording] = useState<ShortcutActionId | null>(null);
  const [partial, setPartial] = useState<string[]>([]);
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const working = useRef(false);

  function setError(id: string, message: string | null) {
    setErrors((prev) => {
      const next = { ...prev };
      if (message) next[id] = message;
      else delete next[id];
      return next;
    });
  }

  // The refusal message is wanted here, next to the row, not in the window's banner, so the
  // command runs once for its result. useSettings re-reads the snapshot only after its own
  // writes, so a success is repeated through it; the host answers the repeat with a no-op.
  async function run(action: string, payload?: unknown): Promise<Result> {
    const result = await commandSetting(bridge, action, payload);
    if (result.status === "ok") await settings.command(action, payload);
    return result;
  }

  async function register(id: ShortcutActionId, accelerator: string | null) {
    if (working.current) return;
    working.current = true;
    try {
      const result = await run("registerShortcut", { actionId: id, accelerator });
      if (result.status === "ok") {
        setError(id, null);
        setRecording(null);
        setPartial([]);
      } else {
        setError(id, describe(result.message, t));
      }
    } finally {
      working.current = false;
    }
  }

  async function reset(id: ShortcutActionId) {
    const result = await run("resetShortcut", { actionId: id });
    setError(id, result.status === "ok" ? null : describe(result.message, t));
  }

  async function resetAll() {
    const result = await run("resetAllShortcuts");
    setErrors(result.status === "ok" ? {} : { all: describe(result.message, t) });
  }

  // While a row listens, every key belongs to it. Escape is claimed here so the window shell
  // does not close, and keys that would press a focused button are held back.
  const latest = useRef({ register });
  latest.current = { register };
  // While a row listens, the host suspends that action's global shortcut so its keys reach this page.
  useEffect(() => {
    if (!recording) return;
    void bridge.settings.enterShortcutRecording(recording).catch(() => {});
    return () => {
      void bridge.settings.exitShortcutRecording().catch(() => {});
    };
  }, [bridge, recording]);

  useEffect(() => {
    if (!recording) return;
    const id = recording;
    const onDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      const built = buildAccelerator(event);
      if (built.action === "cancel") {
        setRecording(null);
        setPartial([]);
      } else if (built.action === "pending") {
        setPartial(built.modifiers);
      } else if (built.action === "reject") {
        setPartial([]);
        setError(id, t("settings.shortcuts.needModifier"));
      } else {
        setPartial([]);
        void latest.current.register(id, built.accelerator);
      }
    };
    const hold = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("keydown", onDown, true);
    window.addEventListener("keyup", hold, true);
    return () => {
      window.removeEventListener("keydown", onDown, true);
      window.removeEventListener("keyup", hold, true);
    };
  }, [recording, t]);

  function startRecording(id: ShortcutActionId) {
    setError(id, null);
    setPartial([]);
    setRecording(id);
  }

  // A plain function, not a component: a component declared here would remount on every key.
  function renderRow(entry: Entry) {
    const { id } = entry;
    const name = t(entry.labelKey);
    const accelerator = current(id);
    const listening = recording === id;
    const error = errors[id];
    return (
      <li key={id} className="px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <span className="text-sm font-medium">{name}</span>
          <div className="ml-auto flex items-center gap-2">
            {listening ? (
              <KeyCaps active keys={partial.length ? [formatPartial(partial)] : ["\u2026"]} />
            ) : accelerator ? (
              <KeyCaps keys={formatAccelerator(accelerator)} />
            ) : (
              <span className="text-[13px] text-muted-foreground">{t("settings.shortcuts.notSet")}</span>
            )}
            {listening ? (
              <Button variant="outline" size="sm" aria-label={t("settings.shortcuts.cancelOne", { name })} onClick={() => { setRecording(null); setPartial([]); }}>
                {t("settings.shortcuts.cancel")}
              </Button>
            ) : (
              <Button variant="outline" size="sm" aria-label={t("settings.shortcuts.changeOne", { name })} disabled={recording !== null} onClick={() => startRecording(id)}>
                {t("settings.shortcuts.change")}
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("settings.shortcuts.resetOne", { name })}
              disabled={recording !== null || accelerator === SHORTCUT_DEFAULTS[id]}
              onClick={() => void reset(id)}
            >
              <RotateCcwIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("settings.shortcuts.clearOne", { name })}
              disabled={recording !== null || accelerator === null}
              onClick={() => void register(id, null)}
            >
              <XIcon />
            </Button>
          </div>
        </div>
        {listening ? <p className="mt-2 text-[13px] text-muted-foreground">{t("settings.shortcuts.recording")}</p> : null}
        {error ? (
          <p role="alert" className="mt-2 text-[13px] text-[color:var(--nyx-danger)]">
            {error}
          </p>
        ) : null}
      </li>
    );
  }

  return (
    <>
      <SectionHeader title={t("settings.shortcuts.title")} description={t("settings.shortcuts.subtitle")} />
      <Group title={t("settings.shortcuts.global")}>
        <ul>{GLOBAL.map(renderRow)}</ul>
      </Group>
      <Group title={t("settings.shortcuts.permission")}>
        <ul>{PERMISSION.map(renderRow)}</ul>
      </Group>
      <div className="-mt-2 flex items-start gap-4">
        <p className="min-w-0 flex-1 text-[13px] leading-[18px] text-muted-foreground">{t("settings.shortcuts.tip")}</p>
        <Button variant="outline" size="sm" disabled={recording !== null} onClick={() => void resetAll()}>
          {t("settings.shortcuts.resetAll")}
        </Button>
      </div>
      {errors.all ? (
        <p role="alert" className="mt-2 text-[13px] text-[color:var(--nyx-danger)]">
          {errors.all}
        </p>
      ) : null}
    </>
  );
}
