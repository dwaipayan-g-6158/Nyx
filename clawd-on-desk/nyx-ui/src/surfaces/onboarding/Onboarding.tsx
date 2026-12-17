import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckIcon } from "lucide-react";
import { cn } from "cn";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { LangProvider, createT, resolveLang, type Lang, type StringKey } from "@/i18n";
import { initA11y } from "@/lib/a11y";
import { playBase64Audio } from "@/lib/audio";
import type { NyxBridge } from "@/lib/bridge";
import { createEngineApi, type ProfileId } from "@/lib/bridge/engine";
import { createOnboardingApi, type OnboardingState } from "@/lib/bridge/onboarding";
import { createPersonalityApi, type PersonalityInfo } from "@/lib/bridge/personality";
import { createMicTest } from "@/lib/mic";
import { StepFooter } from "./parts";
import { EngineStep, ModelStep, VoiceStep, WelcomeStep, YouStep, type MicTest } from "./steps";
import { Tutorial } from "./Tutorial";
import { useModelSetup } from "./useModelSetup";

const STEPS = ["welcome", "you", "engine", "model", "voice", "tutorial"] as const;
type StepId = (typeof STEPS)[number];
const STEP_LABEL: Record<StepId, StringKey> = {
  welcome: "onboarding.step.welcome",
  you: "onboarding.step.you",
  engine: "onboarding.step.engine",
  model: "onboarding.step.model",
  voice: "onboarding.step.voice",
  tutorial: "onboarding.step.tutorial",
};

// "custom" needs a description the wizard does not collect; it stays a Settings choice.
const PRESET_IDS = ["companion", "professional", "architect", "creative", "minimalist"];
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

type Loaded = { state: OnboardingState; options: PersonalityInfo[] };
type Load = { status: "loading" } | { status: "error"; message: string } | ({ status: "ready" } & Loaded);

export default function Onboarding({
  bridge,
  mic: micProp,
  playAudio = playBase64Audio,
}: {
  bridge: NyxBridge;
  mic?: MicTest;
  playAudio?: (base64: string) => Promise<void>;
}) {
  const [lang, setLang] = useState<Lang>(() => resolveLang("system", navigator.language));
  const t = useMemo(() => createT(lang), [lang]);
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const attempt = useRef(0);

  const fetchState = useCallback(() => {
    const mine = ++attempt.current;
    setLoad({ status: "loading" });
    const onboarding = createOnboardingApi(bridge);
    const personalities = createPersonalityApi(bridge);
    Promise.all([
      onboarding.getState(),
      personalities.list().catch(() => [] as PersonalityInfo[]),
      bridge.settings.getSnapshot().catch(() => null),
    ]).then(
      ([state, list, snapshot]) => {
        if (mine !== attempt.current) return;
        if (!state) {
          setLoad({ status: "error", message: "" });
          return;
        }
        const stored = snapshot && typeof snapshot === "object" ? (snapshot as { lang?: unknown }).lang : undefined;
        setLang(resolveLang(typeof stored === "string" ? stored : "system", navigator.language));
        const options = PRESET_IDS.map((id) => {
          const found = Array.isArray(list) ? list.find((p) => p.id === id) : undefined;
          return found ?? { id: id as PersonalityInfo["id"], label: id[0].toUpperCase() + id.slice(1), summary: "" };
        });
        setLoad({ status: "ready", state, options });
      },
      (err: unknown) => {
        if (mine === attempt.current) setLoad({ status: "error", message: message(err) });
      },
    );
  }, [bridge, t]);

  // Theme, contrast and motion first, so the window never flashes the wrong look.
  useEffect(() => {
    void initA11y(bridge);
    fetchState();
    return () => {
      attempt.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge]);

  return (
    <LangProvider lang={lang}>
      <div className="flex h-screen w-screen overflow-hidden bg-background text-foreground">
        {load.status === "ready" ? (
          <Wizard bridge={bridge} loaded={load} mic={micProp} playAudio={playAudio} t={t} />
        ) : (
          <main className="flex flex-1 items-center justify-center p-10">
            {load.status === "loading" ? (
              <p role="status" className="text-sm text-muted-foreground">
                {t("onboarding.loading")}
              </p>
            ) : (
              <div className="w-full max-w-sm space-y-4">
                <Alert variant="destructive">
                  <AlertTitle>{t("onboarding.loadFailed")}</AlertTitle>
                  {load.message ? <AlertDescription>{load.message}</AlertDescription> : null}
                </Alert>
                <Button variant="outline" onClick={fetchState}>
                  {t("common.retry")}
                </Button>
              </div>
            )}
          </main>
        )}
      </div>
    </LangProvider>
  );
}

function Wizard({
  bridge,
  loaded,
  mic: micProp,
  playAudio,
  t,
}: {
  bridge: NyxBridge;
  loaded: Loaded;
  mic?: MicTest;
  playAudio(base64: string): Promise<void>;
  t: ReturnType<typeof createT>;
}) {
  const { state, options } = loaded;
  const onboarding = useMemo(() => createOnboardingApi(bridge), [bridge]);
  const engine = useMemo(() => createEngineApi(bridge), [bridge]);
  const mic = useMemo<MicTest>(() => micProp ?? createMicTest(), [micProp]);
  const model = useModelSetup(onboarding, state.modelPresent);

  const [index, setIndex] = useState(0);
  const step = STEPS[index];
  const [name, setName] = useState(state.name ?? "");
  const [personality, setPersonality] = useState(PRESET_IDS.includes(state.personality) ? state.personality : "companion");
  const [profile, setProfile] = useState<ProfileId>(state.recommended);
  const [applied, setApplied] = useState<ProfileId>(state.profile);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const applyingRef = useRef(false);
  const [finish, setFinish] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const finishing = useRef(false);

  // Move focus to the new step's heading so a screen reader starts reading there.
  const mounted = useRef(false);
  useEffect(() => {
    if (mounted.current) document.querySelector<HTMLElement>("main h1")?.focus();
    mounted.current = true;
  }, [index]);

  async function next() {
    if (step === "engine") {
      if (applyingRef.current) return;
      if (profile !== applied) {
        applyingRef.current = true;
        setApplying(true);
        setEngineError(null);
        try {
          // Without a model there is nothing to restart: the model step's warm-up starts the engine with the new profile.
          await engine.applyProfile(profile, state.modelPresent ? undefined : false);
          setApplied(profile);
        } catch (err) {
          setEngineError(message(err));
          return;
        } finally {
          applyingRef.current = false;
          setApplying(false);
        }
      }
    }
    setIndex((i) => Math.min(STEPS.length - 1, i + 1));
  }

  // The host closes this window before complete() replies, so the reply is only watched for a failure.
  function complete() {
    if (finishing.current) return;
    finishing.current = true;
    setFinish({ busy: true, error: null });
    const fail = (reason: string) => {
      finishing.current = false;
      setFinish({ busy: false, error: reason || t("onboarding.finishFailed") });
    };
    onboarding.complete({ name: name.trim(), personality }).then(
      (result) => {
        if (result && result.ok === false) fail("");
      },
      (err: unknown) => fail(message(err)),
    );
  }

  const modelBusy = model.phase === "downloading" || model.phase === "warming";
  const nextEnabled = step === "model" ? model.phase === "ready" || model.phase === "warmFailed" : step === "engine" ? !applying : true;
  const backDisabled = applying || (step === "model" && modelBusy);

  return (
    <>
      <nav className="flex w-56 shrink-0 flex-col bg-card/60 px-4 pt-8 pb-6">
        <p className="mb-6 px-2 text-lg font-semibold tracking-tight">{t("onboarding.title")}</p>
        <ol role="list" aria-label={t("onboarding.steps")} className="flex flex-col gap-1">
          {STEPS.map((id, i) => {
            const current = i === index;
            const complete = i < index;
            return (
              <li
                key={id}
                aria-current={current ? "step" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-md px-2 py-2 text-sm",
                  current ? "bg-foreground/[0.07] font-medium text-foreground" : complete ? "text-foreground" : "text-muted-foreground",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium",
                    current && "border-primary bg-primary text-primary-foreground",
                    complete && "border-transparent bg-[color:var(--nyx-ok)] text-white",
                    !current && !complete && "border-muted-foreground/40",
                  )}
                >
                  {complete ? <CheckIcon className="size-3.5" /> : i + 1}
                </span>
                {t(STEP_LABEL[id])}
              </li>
            );
          })}
        </ol>
        <p className="mt-auto px-2 text-xs text-muted-foreground">{t("onboarding.stepOf", { n: index + 1, total: STEPS.length })}</p>
      </nav>
      <main className="flex min-w-0 flex-1 flex-col">
        {step === "welcome" ? <WelcomeStep t={t} /> : null}
        {step === "you" ? (
          <YouStep t={t} name={name} onName={setName} personality={personality} onPersonality={setPersonality} options={options} />
        ) : null}
        {step === "engine" ? (
          <EngineStep
            t={t}
            hardware={state.hardware}
            recommended={state.recommended}
            value={profile}
            onChange={setProfile}
            applying={applying}
            error={engineError}
          />
        ) : null}
        {step === "model" ? <ModelStep t={t} model={model} modelPresent={state.modelPresent} diskOk={state.diskOk} /> : null}
        {step === "voice" ? <VoiceStep t={t} bridge={bridge} mic={mic} playAudio={playAudio} /> : null}
        {step === "tutorial" ? (
          <Tutorial onDone={complete} onBack={() => setIndex(index - 1)} busy={finish.busy} error={finish.error} />
        ) : (
          <StepFooter
            back={
              index > 0 ? (
                <Button variant="ghost" disabled={backDisabled} onClick={() => setIndex(index - 1)}>
                  {t("common.back")}
                </Button>
              ) : undefined
            }
          >
            <Button disabled={!nextEnabled} onClick={() => void next()}>
              {step === "welcome" ? t("onboarding.welcome.start") : t("common.next")}
            </Button>
          </StepFooter>
        )}
      </main>
    </>
  );
}
