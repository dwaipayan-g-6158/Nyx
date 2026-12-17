import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import type { StringKey } from "@/i18n";
import { playBase64Audio } from "@/lib/audio";
import { createVoiceSetupApi } from "@/lib/bridge/voiceSetup";
import { createMicTest, listMics, type Mic } from "@/lib/mic";
import { createVoicePrefs, type VoicePrefs } from "@/lib/voicePrefs";
import type { SectionProps } from "../sections";
import { ChoiceSelect, Group, RangeControl, Row, SectionHeader, SwitchRow, type Choice } from "../ui";

// Radix selects reject an empty item value, and "" is a real choice here (Windows voice,
// system voice, detect the language). A microphone id is never this string.
const NONE = "__none__";

function PrefSelect({ value, options, onChange, labelledBy }: { value: string; options: Choice<string>[]; onChange(next: string): void; labelledBy: string }) {
  const wire = (v: string) => (v === "" ? NONE : v);
  const shown = options.some((o) => o.value === value) ? value : "";
  return (
    <ChoiceSelect<string>
      value={wire(shown)}
      labelledBy={labelledBy}
      options={options.map((o) => ({ ...o, value: wire(o.value) }))}
      onChange={(next) => onChange(next === NONE ? "" : next)}
    />
  );
}

// Speech sits around 0.05-0.2 RMS, which would barely move a linear bar.
const meterPercent = (level: number) => Math.round(Math.min(1, Math.sqrt(Math.max(0, level))) * 100);

type Preview = "idle" | "playing" | "missing" | "failed" | "installing" | "installed" | "installFailed";

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

export default function Voice({ bridge, t }: SectionProps) {
  const api = useMemo(() => createVoiceSetupApi(bridge), [bridge]);
  const [prefs, setPrefs] = useState<VoicePrefs>(() => createVoicePrefs(window.localStorage).get());
  // Read the stored value again for every write: the chat may have changed other fields since this section opened.
  const save = useCallback((patch: Partial<VoicePrefs>) => setPrefs(createVoicePrefs(window.localStorage).set(patch)), []);

  const [windowsVoices, setWindowsVoices] = useState<string[]>([]);
  const [mics, setMics] = useState<Mic[]>([]);
  const [rateDraft, setRateDraft] = useState<number | null>(null);
  const [preview, setPreview] = useState<Preview>("idle");

  const mic = useMemo(() => createMicTest(), []);
  const [micOn, setMicOn] = useState(false);
  const [micDenied, setMicDenied] = useState(false);
  const [level, setLevel] = useState(0);

  useEffect(() => {
    let alive = true;
    api.listVoices().then(
      (list) => {
        if (alive && list && Array.isArray(list.windows)) setWindowsVoices(list.windows.filter((n) => typeof n === "string"));
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [api]);

  // Device labels are empty until the microphone has been opened once, so the list is read again after a test.
  const refreshMics = useCallback(async () => {
    try {
      if (!navigator.mediaDevices) return;
      setMics((await listMics()).filter((m) => m.deviceId !== ""));
    } catch {
      setMics([]);
    }
  }, []);
  useEffect(() => {
    void refreshMics();
  }, [refreshMics]);

  // The microphone is only ever open while this section shows it.
  useEffect(() => {
    const off = mic.onLevel(setLevel);
    return () => {
      off();
      mic.stop();
    };
  }, [mic]);

  async function startMic() {
    setMicDenied(false);
    try {
      await mic.start(prefs.micId || undefined);
      setMicOn(true);
      void refreshMics();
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

  async function play() {
    if (preview === "playing") return;
    setPreview("playing");
    const kokoro = prefs.engine !== "";
    try {
      const result = await api.sample(kokoro ? { engine: "kokoro", voice: prefs.engine, rate: prefs.rate } : { engine: "windows", voice: prefs.voice, rate: prefs.rate });
      if (result && result.kind === "audio") await playBase64Audio(result.base64);
      setPreview(!result || result.kind === "error" ? (kokoro ? "missing" : "failed") : "idle");
    } catch {
      setPreview("failed");
    }
  }

  async function install() {
    setPreview("installing");
    try {
      const result = await api.installKokoro();
      setPreview(result && result.ok ? "installed" : "installFailed");
    } catch {
      setPreview("installFailed");
    }
  }

  const engineOptions: Choice<string>[] = [
    { value: "", label: t("settings.voice.engineWindows") },
    { value: "af_heart", label: t("settings.voice.kokoro", { name: t("settings.voice.nameHeart") }) },
    { value: "am_michael", label: t("settings.voice.kokoro", { name: t("settings.voice.nameMichael") }) },
    { value: "bf_emma", label: t("settings.voice.kokoro", { name: t("settings.voice.nameEmma") }) },
  ];
  const languageOptions: Choice<string>[] = [
    { value: "", label: t("settings.voice.langDetect") },
    { value: "en", label: t("settings.voice.langEn") },
    { value: "hi", label: t("settings.voice.langHi") },
    { value: "bn", label: t("settings.voice.langBn") },
    { value: "ja", label: t("settings.voice.langJa") },
    { value: "ko", label: t("settings.voice.langKo") },
    { value: "es", label: t("settings.voice.langEs") },
    { value: "fr", label: t("settings.voice.langFr") },
    { value: "de", label: t("settings.voice.langDe") },
  ];
  const voiceOptions: Choice<string>[] = [{ value: "", label: t("settings.voice.systemVoice") }, ...windowsVoices.map((name) => ({ value: name, label: name }))];
  const micOptions: Choice<string>[] = [{ value: "", label: t("settings.voice.micDefault") }, ...mics.map((m) => ({ value: m.deviceId, label: m.label }))];

  const rate = rateDraft ?? prefs.rate;
  const rateText = rate === 0 ? t("settings.voice.speedNormal") : (rate > 0 ? "+" : "\u2212") + Math.abs(rate);
  const previewNote: StringKey | null =
    preview === "missing" ? "settings.voice.localMissing"
    : preview === "failed" ? "settings.voice.previewFailed"
    : preview === "installing" ? "settings.voice.installing"
    : preview === "installed" ? "settings.voice.installed"
    : preview === "installFailed" ? "settings.voice.installFailed"
    : null;
  const canInstall = preview === "missing" || preview === "installFailed";

  return (
    <>
      <SectionHeader title={t("settings.voice.title")} description={t("settings.voice.subtitle")} />

      <Group title={t("settings.voice.speaking")}>
        <SwitchRow
          label={t("settings.voice.aloud")}
          description={t("settings.voice.aloudDesc")}
          checked={prefs.aloud}
          onChange={(next) => save({ aloud: next })}
        />
        <Row label={t("settings.voice.engine")} description={t("settings.voice.engineDesc")}>
          {({ labelId }) => (
            <PrefSelect
              value={prefs.engine}
              labelledBy={labelId}
              options={engineOptions}
              onChange={(next) => {
                save({ engine: next });
                setPreview("idle");
              }}
            />
          )}
        </Row>
        {prefs.engine === "" ? (
          <Row label={t("settings.voice.windowsVoice")} description={t("settings.voice.windowsVoiceDesc")}>
            {({ labelId }) => <PrefSelect value={prefs.voice} labelledBy={labelId} options={voiceOptions} onChange={(next) => save({ voice: next })} />}
          </Row>
        ) : null}
        <Row label={t("settings.voice.speed")} description={t("settings.voice.speedDesc")}>
          {({ labelId }) => (
            <>
              <RangeControl
                value={rate}
                min={-5}
                max={5}
                step={1}
                labelledBy={labelId}
                onChange={setRateDraft}
                onCommit={(v) => {
                  save({ rate: v });
                  setRateDraft(null);
                }}
                className="w-32"
              />
              <span className="w-14 text-right text-sm tabular-nums text-muted-foreground">{rateText}</span>
            </>
          )}
        </Row>
        <Row label={t("settings.voice.preview")} description={t("settings.voice.previewDesc")}>
          <Button variant="outline" disabled={preview === "playing" || preview === "installing"} onClick={() => void play()}>
            {preview === "playing" ? t("settings.voice.previewPlaying") : t("settings.voice.previewPlay")}
          </Button>
        </Row>
        {previewNote ? (
          <div className="flex items-center gap-4 px-4 py-3">
            <p role="status" className="min-w-0 flex-1 text-[13px] leading-[18px] text-muted-foreground">
              {t(previewNote)}
            </p>
            {canInstall ? (
              <Button variant="outline" onClick={() => void install()}>
                {t("settings.voice.install")}
              </Button>
            ) : null}
          </div>
        ) : null}
      </Group>

      <Group title={t("settings.voice.listening")}>
        <Row label={t("settings.voice.mic")} description={t("settings.voice.micDesc")}>
          {({ labelId }) => (
            <PrefSelect
              value={prefs.micId}
              labelledBy={labelId}
              options={micOptions}
              onChange={(next) => {
                if (micOn) stopMic();
                save({ micId: next });
              }}
            />
          )}
        </Row>
        <Row label={t("settings.voice.micTest")} description={t("settings.voice.micTestDesc")}>
          {micOn ? (
            <Button variant="outline" onClick={stopMic}>
              {t("settings.voice.micTestStop")}
            </Button>
          ) : (
            <Button variant="outline" onClick={() => void startMic()}>
              {t("settings.voice.micTestStart")}
            </Button>
          )}
        </Row>
        {micOn ? (
          <div className="flex items-center gap-4 px-4 py-3.5">
            <span role="status" className="flex shrink-0 items-center gap-2 text-[13px] font-medium">
              <span className="size-2.5 animate-pulse rounded-full bg-[color:var(--nyx-danger)] motion-reduce:animate-none" aria-hidden="true" />
              {t("settings.voice.micOn")}
            </span>
            <div
              role="meter"
              aria-label={t("settings.voice.micLevel")}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={meterPercent(level)}
              className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-foreground/10"
            >
              <div className="h-full rounded-full bg-[color:var(--nyx-ok)] transition-[width] duration-75" style={{ width: meterPercent(level) + "%" }} />
            </div>
          </div>
        ) : null}
        {micDenied ? (
          <p role="status" className="px-4 py-3 text-[13px] leading-[18px] text-[color:var(--nyx-danger)]">
            {t("settings.voice.micDenied")}
          </p>
        ) : null}
        <Row label={t("settings.voice.language")} description={t("settings.voice.languageDesc")}>
          {({ labelId }) => <PrefSelect value={prefs.language} labelledBy={labelId} options={languageOptions} onChange={(next) => save({ language: next })} />}
        </Row>
        <SwitchRow label={t("settings.voice.live")} description={t("settings.voice.liveDesc")} checked={prefs.live} onChange={(next) => save({ live: next })} />
        <SwitchRow label={t("settings.voice.silence")} description={t("settings.voice.silenceDesc")} checked={prefs.silence} onChange={(next) => save({ silence: next })} />
        <SwitchRow label={t("settings.voice.auto")} description={t("settings.voice.autoDesc")} checked={prefs.auto} onChange={(next) => save({ auto: next })} />
      </Group>
    </>
  );
}
