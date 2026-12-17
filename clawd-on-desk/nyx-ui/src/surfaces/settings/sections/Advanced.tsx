import { useEffect, useMemo, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { createAdvancedApi, type Diagnostics } from "@/lib/bridge/advanced";
import { VOICE_DEFAULTS, createVoicePrefs } from "@/lib/voicePrefs";
import { Facts } from "../facts";
import { RESET_PET_SIZE, RESET_PREFS } from "../resetDefaults";
import type { SectionProps } from "../sections";
import { Group, Row, SectionHeader, SwitchRow } from "../ui";

type Loaded = { state: "loading" } | { state: "unavailable" } | { state: "ready"; diagnostics: Diagnostics };

function readDiagnostics(value: unknown): Diagnostics | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const text = (x: unknown) => (typeof x === "string" ? x : "");
  return {
    appVersion: text(v.appVersion),
    electron: text(v.electron),
    os: text(v.os),
    sidecarUrl: text(v.sidecarUrl),
    logsDir: typeof v.logsDir === "string" && v.logsDir ? v.logsDir : null,
  };
}

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

export default function Advanced({ bridge, settings, t }: SectionProps) {
  const s = settings.snapshot ?? {};
  const api = useMemo(() => createAdvancedApi(bridge), [bridge]);
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const [classicError, setClassicError] = useState(false);
  const [logsNote, setLogsNote] = useState<string | null>(null);
  const [copyNote, setCopyNote] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetDone, setResetDone] = useState(false);

  useEffect(() => {
    let alive = true;
    api.getDiagnostics().then(
      (value) => {
        const diagnostics = readDiagnostics(value);
        if (alive) setLoaded(diagnostics ? { state: "ready", diagnostics } : { state: "unavailable" });
      },
      () => {
        if (alive) setLoaded({ state: "unavailable" });
      },
    );
    return () => {
      alive = false;
    };
  }, [api]);

  async function openClassic() {
    setClassicError(false);
    try {
      await bridge.app.openSurface("classic-settings");
    } catch {
      setClassicError(true);
    }
  }

  async function openLogs() {
    setLogsNote(null);
    try {
      const result = await api.openLogsFolder();
      if (!result || !result.ok) setLogsNote(result?.error || t("settings.advanced.diagnosticsUnavailable"));
    } catch (err) {
      setLogsNote(messageOf(err));
    }
  }

  const facts = loaded.state === "ready"
    ? [
        { label: t("settings.advanced.version"), value: loaded.diagnostics.appVersion },
        { label: t("settings.advanced.electron"), value: loaded.diagnostics.electron },
        { label: t("settings.advanced.os"), value: loaded.diagnostics.os },
        { label: t("settings.advanced.engineUrl"), value: loaded.diagnostics.sidecarUrl },
        { label: t("settings.advanced.logs"), value: loaded.diagnostics.logsDir ?? t("settings.advanced.logsNone") },
      ]
    : [];

  async function copyDiagnostics() {
    try {
      await navigator.clipboard.writeText(facts.map((fact) => fact.label + ": " + fact.value).join("\n"));
      setCopyNote(t("settings.advanced.copied"));
    } catch {
      setCopyNote(t("settings.advanced.copyFailed"));
    }
  }

  // Each write goes through the controller, which can refuse; the first refusal ends the reset
  // (the window's banner shows its message) and what was written before it stays written.
  async function reset() {
    setResetting(true);
    setResetDone(false);
    let ok = true;
    for (const [key, value] of RESET_PREFS) {
      if (!(await settings.update(key, value))) {
        ok = false;
        break;
      }
    }
    ok = ok && (await settings.command("resizePet", RESET_PET_SIZE)) && (await settings.command("resetAllShortcuts"));
    if (ok) {
      createVoicePrefs(window.localStorage).set(VOICE_DEFAULTS);
      setResetDone(true);
    }
    setResetting(false);
    setConfirming(false);
  }

  const logsDir = loaded.state === "ready" ? loaded.diagnostics.logsDir : null;

  return (
    <>
      <SectionHeader title={t("settings.advanced.title")} description={t("settings.advanced.subtitle")} />

      <Group title={t("settings.advanced.chat")}>
        <SwitchRow
          label={t("settings.advanced.newChat")}
          description={t("settings.advanced.newChatDesc")}
          checked={s.nyxUiChat === true}
          onChange={(next) => void settings.update("nyxUiChat", next)}
        />
      </Group>

      <Group>
        <Row label={t("settings.advanced.classic")} description={t("settings.advanced.classicDesc")}>
          <Button variant="outline" onClick={() => void openClassic()}>
            {t("settings.advanced.classicOpen")}
          </Button>
        </Row>
        {classicError ? (
          <p role="alert" className="px-4 py-3 text-[13px] text-[color:var(--nyx-danger)]">
            {t("settings.advanced.classicFailed")}
          </p>
        ) : null}
      </Group>

      <Group title={t("settings.advanced.diagnostics")}>
        {loaded.state === "loading" ? (
          <div className="space-y-3 p-4" aria-hidden="true">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : loaded.state === "unavailable" ? (
          <p className="px-4 py-4 text-sm text-muted-foreground">{t("settings.advanced.diagnosticsUnavailable")}</p>
        ) : (
          <>
            <Facts items={facts} />
            <div className="flex flex-wrap items-center gap-2 px-4 py-3">
              <Button variant="outline" size="sm" disabled={!logsDir} onClick={() => void openLogs()}>
                {t("settings.advanced.logsOpen")}
              </Button>
              <Button variant="outline" size="sm" onClick={() => void copyDiagnostics()}>
                {t("settings.advanced.copy")}
              </Button>
              <span role="status" className="min-w-0 text-[13px] text-muted-foreground">
                {copyNote ?? ""}
              </span>
            </div>
            {logsNote ? (
              <p role="alert" className="px-4 pb-3 text-[13px] text-[color:var(--nyx-danger)]">
                {logsNote}
              </p>
            ) : null}
          </>
        )}
      </Group>

      <Group title={t("settings.advanced.reset")}>
        <Row label={t("settings.advanced.resetTitle")} description={t("settings.advanced.resetDesc")}>
          <Button variant="outline" onClick={() => { setResetDone(false); setConfirming(true); }}>
            {t("settings.advanced.resetButton")}
          </Button>
        </Row>
      </Group>
      {resetDone ? (
        <Alert className="-mt-2">
          <AlertDescription role="status">{t("settings.advanced.resetDone")}</AlertDescription>
        </Alert>
      ) : null}

      <Dialog open={confirming} onOpenChange={(open) => { if (!resetting) setConfirming(open); }}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{t("settings.advanced.resetConfirmTitle")}</DialogTitle>
            <DialogDescription>{t("settings.advanced.resetConfirmBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={resetting} onClick={() => setConfirming(false)}>
              {t("common.cancel")}
            </Button>
            <Button variant="destructive" disabled={resetting} onClick={() => void reset()}>
              {resetting ? t("settings.advanced.resetting") : t("settings.advanced.resetConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
