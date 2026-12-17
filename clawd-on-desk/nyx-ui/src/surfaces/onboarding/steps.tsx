import { useEffect, useMemo, useState } from "react";
import { CheckIcon, LoaderCircleIcon, LockKeyholeIcon, MicOffIcon } from "lucide-react";
import { cn } from "cn";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { T } from "@/i18n";
import type { NyxBridge } from "@/lib/bridge";
import type { Hardware, ProfileId } from "@/lib/bridge/engine";
import type { PersonalityInfo } from "@/lib/bridge/personality";
import { createVoiceSetupApi } from "@/lib/bridge/voiceSetup";
import { ProfilePicker } from "../settings/engine/ProfilePicker";
import { Group, Row } from "../settings/ui";
import { PetMark, StepHeader } from "./parts";
import type { ModelSetup } from "./useModelSetup";

export function formatBytes(bytes: number): string {
  if (bytes >= 2 ** 30) return (bytes / 2 ** 30).toFixed(1) + " GB";
  if (bytes >= 2 ** 20) return Math.round(bytes / 2 ** 20) + " MB";
  return Math.max(1, Math.round(bytes / 1024)) + " KB";
}

const Body = ({ children }: { children: React.ReactNode }) => <div className="min-h-0 flex-1 overflow-y-auto px-10 pt-8 pb-4">{children}</div>;

// ---- welcome ---------------------------------------------------------------

export function WelcomeStep({ t }: { t: T }) {
  const points = [
    { icon: <LockKeyholeIcon aria-hidden="true" />, title: t("onboarding.welcome.local"), body: t("onboarding.welcome.localDesc") },
    { icon: <MicOffIcon aria-hidden="true" />, title: t("onboarding.welcome.quiet"), body: t("onboarding.welcome.quietDesc") },
  ];
  return (
    <Body>
      <PetMark className="mb-5 size-20" />
      <StepHeader title={t("onboarding.welcome.headline")} subtitle={t("onboarding.welcome.body")} />
      <ul className="mt-2 space-y-3">
        {points.map((p) => (
          <li key={p.title} className="flex items-start gap-3.5 rounded-lg border border-border/70 bg-card px-4 py-3 shadow-xs">
            <span className="mt-0.5 text-[color:var(--nyx-primary-soft)] [&>svg]:size-5">{p.icon}</span>
            <div>
              <div className="text-sm font-medium">{p.title}</div>
              <p className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground">{p.body}</p>
            </div>
          </li>
        ))}
      </ul>
    </Body>
  );
}

// ---- you -------------------------------------------------------------------

export function YouStep({
  t,
  name,
  onName,
  personality,
  onPersonality,
  options,
}: {
  t: T;
  name: string;
  onName(value: string): void;
  personality: string;
  onPersonality(id: string): void;
  options: PersonalityInfo[];
}) {
  const trimmed = name.trim();
  return (
    <Body>
      <StepHeader title={t("onboarding.you.title")} subtitle={t("onboarding.you.subtitle")} />
      <div className="mb-6 space-y-2">
        <Label htmlFor="onboarding-name" className="text-sm font-medium">
          {t("onboarding.you.name")}
        </Label>
        <Input
          id="onboarding-name"
          value={name}
          maxLength={40}
          autoComplete="off"
          placeholder={t("onboarding.you.namePlaceholder")}
          onChange={(event) => onName(event.target.value)}
          aria-describedby="onboarding-name-hint"
        />
        <p id="onboarding-name-hint" className="text-[13px] text-muted-foreground">
          {trimmed ? t("onboarding.you.greeting", { name: trimmed }) : t("onboarding.you.nameHint")}
        </p>
      </div>
      <div className="mb-2 text-sm font-medium" id="onboarding-personality-label">
        {t("onboarding.you.personality")}
      </div>
      <RadioGroup
        value={personality}
        onValueChange={onPersonality}
        aria-labelledby="onboarding-personality-label"
        className="grid grid-cols-2 gap-2.5"
      >
        {options.map((option) => (
          <label
            key={option.id}
            htmlFor={"personality-" + option.id}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-lg border px-3.5 py-3 transition-colors hover:bg-foreground/[0.03]",
              personality === option.id ? "border-primary/60 bg-primary/[0.08]" : "border-border/70 bg-card",
            )}
          >
            <RadioGroupItem
              id={"personality-" + option.id}
              value={option.id}
              aria-labelledby={"personality-" + option.id + "-name"}
              aria-describedby={"personality-" + option.id + "-desc"}
              className="mt-0.5 border-muted-foreground/60"
            />
            <span className="min-w-0">
              <span id={"personality-" + option.id + "-name"} className="block text-sm font-medium">
                {option.label}
              </span>
              <span id={"personality-" + option.id + "-desc"} className="mt-0.5 block text-[13px] leading-[18px] text-muted-foreground">
                {option.summary}
              </span>
            </span>
          </label>
        ))}
      </RadioGroup>
    </Body>
  );
}

// ---- engine ----------------------------------------------------------------

export function EngineStep({
  t,
  hardware,
  recommended,
  value,
  onChange,
  applying,
  error,
}: {
  t: T;
  hardware: Hardware;
  recommended: ProfileId;
  value: ProfileId;
  onChange(next: ProfileId): void;
  applying: boolean;
  error: string | null;
}) {
  const hardwareLine =
    t("settings.engine.hardwareLine", { ram: hardware.ramGb, cores: hardware.cores }) +
    " \u00b7 " +
    (hardware.hasVulkan ? t("settings.engine.hardwareGpu") : t("settings.engine.hardwareNoGpu"));
  return (
    <Body>
      <StepHeader title={t("onboarding.engine.title")} subtitle={t("onboarding.engine.subtitle")} />
      <p className="-mt-3 mb-4 text-[13px] text-muted-foreground">{hardwareLine}</p>
      <Group className="mb-4">
        <ProfilePicker value={value} onChange={onChange} recommended={recommended} disabled={applying} t={t} />
      </Group>
      <div aria-live="polite" className="min-h-5 text-[13px] text-muted-foreground">
        {applying ? t("settings.engine.applying") : null}
      </div>
      {error ? (
        <Alert variant="destructive" className="mt-2">
          <AlertTitle>{t("onboarding.engine.failed")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
    </Body>
  );
}

// ---- model -----------------------------------------------------------------

export function ModelStep({ t, model, modelPresent, diskOk }: { t: T; model: ModelSetup; modelPresent: boolean; diskOk: boolean }) {
  const { phase, error, transfer, begin } = model;
  useEffect(() => begin(), [begin]);

  const pct = transfer ? Math.min(100, Math.round((transfer.done / transfer.total) * 100)) : null;
  const canChoose = phase === "idle" || phase === "downloadFailed";

  return (
    <Body>
      <StepHeader title={t("onboarding.model.title")} subtitle={t("onboarding.model.subtitle")} />
      {modelPresent && phase !== "downloading" ? <p className="mb-4 text-sm text-muted-foreground">{t("onboarding.model.present")}</p> : null}
      {!modelPresent && !diskOk && canChoose ? (
        <Alert className="mb-4">
          <AlertDescription>{t("onboarding.model.disk")}</AlertDescription>
        </Alert>
      ) : null}

      {phase === "downloading" ? (
        <div className="rounded-lg border border-border/70 bg-card px-4 py-4 shadow-xs">
          <div className="mb-2.5 flex items-baseline justify-between gap-4 text-sm">
            <span className="font-medium">{t("onboarding.model.downloading")}</span>
            {transfer ? <span className="text-[13px] text-muted-foreground tabular-nums">{t("onboarding.model.downloaded", { done: formatBytes(transfer.done), total: formatBytes(transfer.total) })}</span> : null}
          </div>
          <Progress
            value={pct ?? 0}
            aria-valuenow={pct ?? undefined}
            aria-label={t("onboarding.model.downloading")}
            className={cn(pct === null && "animate-pulse")}
          />
        </div>
      ) : null}

      {phase === "warming" ? (
        <div role="status" className="flex items-center gap-3 rounded-lg border border-border/70 bg-card px-4 py-4 text-sm shadow-xs">
          <LoaderCircleIcon className="size-4 animate-spin text-[color:var(--nyx-primary-soft)] motion-reduce:animate-none" aria-hidden="true" />
          {t("onboarding.model.warming")}
        </div>
      ) : null}

      {phase === "ready" ? (
        <div role="status" className="flex items-center gap-3 rounded-lg border border-border/70 bg-card px-4 py-4 text-sm shadow-xs">
          <span className="flex size-5 items-center justify-center rounded-full bg-[color:var(--nyx-ok)] text-white" aria-hidden="true">
            <CheckIcon className="size-3.5" />
          </span>
          {t("onboarding.model.ready")}
        </div>
      ) : null}

      {phase === "downloadFailed" || phase === "warmFailed" ? (
        <Alert variant="destructive" className="mb-3">
          <AlertTitle>{phase === "downloadFailed" ? t("onboarding.model.failed") : t("onboarding.model.warmFailed")}</AlertTitle>
          {error ? <AlertDescription>{error}</AlertDescription> : null}
        </Alert>
      ) : null}

      {phase === "downloadFailed" || phase === "warmFailed" ? (
        <Button variant="outline" onClick={() => void (phase === "downloadFailed" ? model.download() : model.retryWarm())}>
          {t("common.retry")}
        </Button>
      ) : null}

      {phase === "idle" && !modelPresent ? (
        <Button onClick={() => void model.download()}>{t("onboarding.model.download")}</Button>
      ) : null}

      {canChoose && !modelPresent ? (
        <div className="mt-4">
          <Button variant="link" className="h-auto px-0 text-[13px]" onClick={() => void model.pick()}>
            {t("onboarding.model.pick")}
          </Button>
        </div>
      ) : null}
    </Body>
  );
}

// ---- voice -----------------------------------------------------------------

export type MicTest = { start(deviceId?: string): Promise<void>; stop(): void; onLevel(cb: (level: number) => void): () => void };

// A perceptual curve: speech sits around 0.05-0.2 RMS, which would barely move a linear bar.
const meterPercent = (level: number) => Math.round(Math.min(1, Math.sqrt(Math.max(0, level))) * 100);

export function VoiceStep({ t, bridge, mic, playAudio }: { t: T; bridge: NyxBridge; mic: MicTest; playAudio(base64: string): Promise<void> }) {
  const voice = useMemo(() => createVoiceSetupApi(bridge), [bridge]);
  const [playing, setPlaying] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [micDenied, setMicDenied] = useState(false);
  const [level, setLevel] = useState(0);

  // The microphone is only ever open while this step shows it.
  useEffect(() => {
    const off = mic.onLevel(setLevel);
    return () => {
      off();
      mic.stop();
    };
  }, [mic]);

  async function play() {
    if (playing) return;
    setPlaying(true);
    setUnavailable(false);
    try {
      const result = await voice.sample({ engine: "windows", voice: "", rate: 0 });
      if (result && result.kind === "audio") await playAudio(result.base64);
      else if (!result || result.kind === "error") setUnavailable(true);
    } catch {
      setUnavailable(true);
    } finally {
      setPlaying(false);
    }
  }

  async function startMic() {
    setMicDenied(false);
    try {
      await mic.start();
      setMicOn(true);
    } catch {
      mic.stop();
      setMicDenied(true);
    }
  }

  function stopMic() {
    mic.stop();
    setMicOn(false);
    setLevel(0);
  }

  return (
    <Body>
      <StepHeader title={t("onboarding.voice.title")} subtitle={t("onboarding.voice.subtitle")} />
      <Group>
        <Row label={t("onboarding.voice.hear")} description={t("onboarding.voice.hearDesc")}>
          <Button variant="outline" disabled={playing} onClick={() => void play()}>
            {playing ? t("onboarding.voice.playing") : t("onboarding.voice.play")}
          </Button>
        </Row>
        <Row label={t("onboarding.voice.mic")} description={t("onboarding.voice.micDesc")}>
          {micOn ? (
            <Button variant="outline" onClick={stopMic}>
              {t("onboarding.voice.micStop")}
            </Button>
          ) : (
            <Button variant="outline" onClick={() => void startMic()}>
              {t("onboarding.voice.micTest")}
            </Button>
          )}
        </Row>
        {micOn ? (
          <div className="flex items-center gap-4 px-4 py-3.5">
            <span role="status" className="flex shrink-0 items-center gap-2 text-[13px] font-medium">
              <span className="size-2.5 animate-pulse rounded-full bg-[color:var(--nyx-danger)] motion-reduce:animate-none" aria-hidden="true" />
              {t("onboarding.voice.micOn")}
            </span>
            <div
              role="meter"
              aria-label={t("onboarding.voice.micLevel")}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={meterPercent(level)}
              className="h-2 flex-1 overflow-hidden rounded-full bg-foreground/10"
            >
              <div className="h-full rounded-full bg-[color:var(--nyx-ok)] transition-[width] duration-75" style={{ width: meterPercent(level) + "%" }} />
            </div>
          </div>
        ) : null}
      </Group>
      <div aria-live="polite">
        {unavailable ? <p className="text-[13px] text-muted-foreground">{t("onboarding.voice.unavailable")}</p> : null}
        {micDenied ? <p className="text-[13px] text-[color:var(--nyx-danger)]">{t("onboarding.voice.micDenied")}</p> : null}
      </div>
    </Body>
  );
}
