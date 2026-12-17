import { useEffect, useId, useMemo, useState } from "react";
import { CircleAlertIcon } from "lucide-react";
import { cn } from "cn";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import type { StringKey } from "@/i18n";
import { createPersonalityApi, type PersonalityInfo, type PersonalityState } from "@/lib/bridge/personality";
import type { SectionProps } from "../sections";
import { SectionHeader } from "../ui";

// Mirrors CUSTOM_MAX in src/nyx-personality.js (pinned by host-contract.test.ts).
const CUSTOM_MAX = 600;

// The headings Architect answers with (ARCHITECT_SCAFFOLD in src/nyx-personality.js).
const ARCHITECT_HEADINGS: StringKey[] = [
  "settings.personality.heading1",
  "settings.personality.heading2",
  "settings.personality.heading3",
  "settings.personality.heading4",
  "settings.personality.heading5",
  "settings.personality.heading6",
];

type Data = { list: PersonalityInfo[]; state: PersonalityState };

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

function readData(list: unknown, state: unknown): Data | null {
  if (!Array.isArray(list) || !list.length || !state || typeof state !== "object") return null;
  const s = state as Partial<PersonalityState>;
  if (typeof s.id !== "string") return null;
  return { list: list as PersonalityInfo[], state: { id: s.id, custom: typeof s.custom === "string" ? s.custom : "", instructions: "" } as PersonalityState };
}

export default function Personality({ bridge, t }: SectionProps) {
  const api = useMemo(() => createPersonalityApi(bridge), [bridge]);
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [choice, setChoice] = useState<string>("companion");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const boxId = useId();
  const headingsId = useId();

  useEffect(() => {
    let alive = true;
    Promise.all([api.list(), api.get()]).then(
      ([list, state]) => {
        if (!alive) return;
        const next = readData(list, state);
        if (!next) {
          setLoadError("");
          return;
        }
        setData(next);
        setChoice(next.state.id);
        setDraft(next.state.custom);
      },
      (err: unknown) => {
        if (alive) setLoadError(messageOf(err));
      },
    );
    return () => {
      alive = false;
    };
  }, [api]);

  const header = <SectionHeader title={t("settings.personality.title")} description={t("settings.personality.subtitle")} />;

  if (loadError !== null) {
    return (
      <>
        {header}
        <Alert variant="destructive" className="grid-cols-[calc(var(--spacing)*4)_1fr] gap-x-3">
          <CircleAlertIcon />
          <AlertTitle>{t("settings.personality.loadFailed")}</AlertTitle>
          {loadError ? <AlertDescription>{loadError}</AlertDescription> : null}
        </Alert>
      </>
    );
  }
  if (!data) {
    return (
      <>
        {header}
        <div className="grid gap-3 min-[800px]:grid-cols-2" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <Skeleton key={n} className="h-[88px]" />
          ))}
        </div>
      </>
    );
  }

  const stored = data.state;

  // Re-read what the host kept; the optimistic value stands if the read fails.
  async function confirm(optimistic: PersonalityState) {
    setData({ list: data!.list, state: optimistic });
    try {
      const next = readData(data!.list, await api.get());
      if (next) setData(next);
    } catch {
      // keep the optimistic state
    }
  }

  async function choose(id: string) {
    if (busy) return;
    setError(null);
    setSaved(false);
    setChoice(id);
    // Custom needs its text first; Save writes it.
    if (id === "custom" || id === stored.id) return;
    setBusy(true);
    try {
      await api.set({ id });
      await confirm({ ...stored, id: id as PersonalityState["id"] });
    } catch (err) {
      setChoice(stored.id);
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function saveCustom() {
    const text = draft.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await api.set({ id: "custom", custom: text });
      await confirm({ ...stored, id: "custom", custom: text });
      setSaved(true);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  const unchanged = stored.id === "custom" && draft.trim() === stored.custom;

  return (
    <>
      {header}
      <RadioGroup
        value={choice}
        onValueChange={(next) => void choose(next)}
        disabled={busy}
        aria-label={t("settings.personality.choices")}
        className="gap-3 min-[800px]:grid-cols-2"
      >
        {data.list.map((p) => {
          const selected = choice === p.id;
          return (
            <label
              key={p.id}
              htmlFor={"personality-" + p.id}
              className={cn(
                "flex cursor-pointer flex-col gap-1.5 rounded-lg border bg-card p-4 shadow-xs transition-colors hover:bg-foreground/[0.03]",
                selected ? "border-primary bg-primary/[0.08]" : "border-border/70",
              )}
            >
              <span className="flex items-center justify-between gap-3">
                <span id={"personality-" + p.id + "-name"} className="text-sm font-medium">
                  {p.label}
                </span>
                <RadioGroupItem
                  id={"personality-" + p.id}
                  value={p.id}
                  aria-labelledby={"personality-" + p.id + "-name"}
                  aria-describedby={"personality-" + p.id + "-desc"}
                  className="border-muted-foreground/60"
                />
              </span>
              <span id={"personality-" + p.id + "-desc"} className="text-[13px] leading-[18px] text-muted-foreground">
                {p.summary}
              </span>
            </label>
          );
        })}
      </RadioGroup>

      {choice === "architect" ? (
        <section className="mt-5 rounded-lg border border-border/70 bg-card p-4 shadow-xs">
          <p id={headingsId} className="text-sm font-medium">
            {t("settings.personality.architectTitle")}
          </p>
          <ol aria-labelledby={headingsId} className="mt-3 list-decimal space-y-1.5 pl-5 text-sm marker:text-muted-foreground">
            {ARCHITECT_HEADINGS.map((key) => (
              <li key={key}>{t(key)}</li>
            ))}
          </ol>
        </section>
      ) : null}

      {choice === "custom" ? (
        <section className="mt-5 rounded-lg border border-border/70 bg-card p-4 shadow-xs">
          <label htmlFor={boxId} className="text-sm font-medium">
            {t("settings.personality.customLabel")}
          </label>
          <Textarea
            id={boxId}
            value={draft}
            maxLength={CUSTOM_MAX}
            rows={4}
            placeholder={t("settings.personality.customPlaceholder")}
            onChange={(event) => {
              setDraft(event.target.value);
              setSaved(false);
            }}
            className="mt-2 min-h-24 resize-none"
          />
          <div className="mt-3 flex items-center gap-3">
            <span className="text-[13px] text-muted-foreground tabular-nums">{t("settings.personality.customCount", { n: draft.length, max: CUSTOM_MAX })}</span>
            <span role="status" className="min-w-0 flex-1 text-[13px] text-[color:var(--nyx-ok)]">
              {saved ? t("settings.personality.customSaved") : ""}
            </span>
            <Button disabled={busy || !draft.trim() || unchanged} onClick={() => void saveCustom()}>
              {t("common.save")}
            </Button>
          </div>
        </section>
      ) : null}

      {error ? (
        <Alert variant="destructive" className="mt-5 grid-cols-[calc(var(--spacing)*4)_1fr] gap-x-3">
          <CircleAlertIcon />
          <AlertTitle>{t("settings.personality.saveFailed")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
    </>
  );
}
