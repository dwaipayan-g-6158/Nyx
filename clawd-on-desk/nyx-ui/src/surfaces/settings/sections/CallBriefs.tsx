import { useEffect, useMemo, useState } from "react";
import { ShieldCheckIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { createBriefApi, errorText } from "@/surfaces/brief/api";
import type { SectionProps } from "../sections";
import { ChoiceSelect, Group, Row, SectionHeader, SwitchRow } from "../ui";

type Mode = "local-only" | "announced" | "redacted";
const MODES: readonly Mode[] = ["local-only", "announced", "redacted"];
const MIN_DAYS = 1;
const MAX_DAYS = 365;

/** A whole number of days that is written when the field is left or Enter is pressed, never per keystroke. */
function DaysField({ value, labelId, onCommit }: { value: number; labelId: string; onCommit: (days: number) => Promise<unknown> }) {
  const [draft, setDraft] = useState<string | null>(null);

  function commit() {
    if (draft === null) return;
    const parsed = Number.parseInt(draft, 10);
    if (!Number.isFinite(parsed)) {
      setDraft(null);
      return;
    }
    const days = Math.min(MAX_DAYS, Math.max(MIN_DAYS, parsed));
    if (days === value) {
      setDraft(null);
      return;
    }
    setDraft(String(days));
    void onCommit(days).finally(() => setDraft(null));
  }

  return (
    <Input
      type="number"
      inputMode="numeric"
      min={MIN_DAYS}
      max={MAX_DAYS}
      aria-labelledby={labelId}
      value={draft ?? String(value)}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") commit();
      }}
      className="h-8 w-20 bg-card text-right tabular-nums"
    />
  );
}

export default function CallBriefs({ bridge, settings, t }: SectionProps) {
  const s = settings.snapshot ?? {};
  const api = useMemo(() => createBriefApi(bridge), [bridge]);
  const mode: Mode = MODES.includes(s.nyxCallConsentDefault as Mode) ? (s.nyxCallConsentDefault as Mode) : "local-only";
  const days = typeof s.nyxCallRetentionDays === "number" && Number.isFinite(s.nyxCallRetentionDays) ? s.nyxCallRetentionDays : 30;

  // null: not counted (yet, or the host did not answer), which the dialog words as "every call brief".
  const [count, setCount] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleted, setDeleted] = useState(false);

  useEffect(() => {
    let alive = true;
    api.list().then(
      (list) => alive && setCount(list.length),
      () => alive && setCount(null),
    );
    return () => {
      alive = false;
    };
  }, [api]);

  async function deleteAll() {
    setBusy(true);
    setError(null);
    try {
      await api.removeAll();
      setCount(0);
      setDeleted(true);
      setAsking(false);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const what = count === null ? t("settings.calls.countUnknown") : count === 1 ? t("settings.calls.countOne") : t("settings.calls.countMany", { n: count });

  return (
    <>
      <SectionHeader title={t("settings.calls.title")} description={t("settings.calls.subtitle")} />
      <Group title={t("settings.calls.meetings")}>
        <SwitchRow
          label={t("settings.calls.detect")}
          description={t("settings.calls.detectDesc")}
          checked={s.nyxCallDetect !== false}
          onChange={(next) => void settings.update("nyxCallDetect", next)}
        />
        <Row label={t("settings.calls.consent")} description={t("settings.calls.consentDesc")}>
          {({ labelId }) => (
            <ChoiceSelect
              value={mode}
              labelledBy={labelId}
              options={[
                { value: "local-only", label: t("settings.calls.consentLocal") },
                { value: "announced", label: t("settings.calls.consentAnnounced") },
                { value: "redacted", label: t("settings.calls.consentRedacted") },
              ]}
              onChange={(next) => void settings.update("nyxCallConsentDefault", next)}
            />
          )}
        </Row>
      </Group>
      <Group title={t("settings.calls.briefs")}>
        <SwitchRow
          label={t("settings.calls.scope")}
          description={t("settings.calls.scopeDesc")}
          checked={s.nyxCallBriefScope === "full"}
          onChange={(next) => void settings.update("nyxCallBriefScope", next ? "full" : "actions")}
        />
        <SwitchRow
          label={t("settings.calls.claude")}
          description={t("settings.calls.claudeDesc")}
          checked={s.nyxCallBriefsClaude === true}
          onChange={(next) => void settings.update("nyxCallBriefsClaude", next)}
        />
        <Row label={t("settings.calls.retention")} description={t("settings.calls.retentionDesc")}>
          {({ labelId }) => <DaysField value={days} labelId={labelId} onCommit={(next) => settings.update("nyxCallRetentionDays", next)} />}
        </Row>
      </Group>
      <Group>
        <Row
          label={t("settings.calls.policy")}
          description={t("settings.calls.policyNotice")}
          icon={<ShieldCheckIcon className="text-[color:var(--nyx-ok)]" aria-hidden="true" />}
        />
      </Group>
      <Group title={t("settings.calls.data")}>
        <Row label={t("settings.calls.deleteAll")} description={deleted ? t("settings.calls.deleted") : t("settings.calls.deleteAllDesc")}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={count === 0}
            onClick={() => {
              setError(null);
              setDeleted(false);
              setAsking(true);
            }}
            className="text-destructive hover:text-destructive"
          >
            <Trash2Icon aria-hidden="true" />
            {t("settings.calls.deleteAll")}
          </Button>
        </Row>
      </Group>
      <Dialog open={asking} onOpenChange={(open) => !busy && setAsking(open)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("settings.calls.deleteTitle")}</DialogTitle>
            <DialogDescription>{t("settings.calls.deleteBody", { what })}</DialogDescription>
          </DialogHeader>
          {error ? (
            <p role="alert" className="text-[13px] text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setAsking(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="button" variant="destructive" disabled={busy} onClick={() => void deleteAll()}>
              {t("settings.calls.deleteConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
