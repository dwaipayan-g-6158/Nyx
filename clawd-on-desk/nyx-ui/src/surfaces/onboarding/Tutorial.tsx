import { useEffect, useRef, useState } from "react";
import { CheckIcon } from "lucide-react";
import { cn } from "cn";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useT, type StringKey } from "@/i18n";
import { PetMark, StepFooter, StepHeader } from "./parts";

type Gesture = "click" | "double" | "menu" | "escape";
const GESTURES: { id: Gesture; label: StringKey; reaction: StringKey }[] = [
  { id: "click", label: "onboarding.tutorial.click", reaction: "onboarding.tutorial.reactClick" },
  { id: "double", label: "onboarding.tutorial.double", reaction: "onboarding.tutorial.reactDouble" },
  { id: "menu", label: "onboarding.tutorial.menu", reaction: "onboarding.tutorial.reactMenu" },
  { id: "escape", label: "onboarding.tutorial.escape", reaction: "onboarding.tutorial.reactEscape" },
];

/**
 * The last step: try the pet's gestures on a drawing of it. Finish unlocks after all four; Skip always works.
 * onDone is called at most once per attempt: the parent reports a failed attempt by clearing `busy`.
 */
export function Tutorial({
  onDone,
  onBack,
  busy = false,
  error = null,
}: {
  onDone(): void;
  onBack?(): void;
  busy?: boolean;
  error?: string | null;
}) {
  const t = useT();
  const [done, setDone] = useState<Record<Gesture, boolean>>({ click: false, double: false, menu: false, escape: false });
  const [last, setLast] = useState<Gesture | null>(null);
  const fired = useRef(false);

  useEffect(() => {
    if (!busy) fired.current = false;
  }, [busy]);

  function mark(gesture: Gesture) {
    setDone((prev) => (prev[gesture] ? prev : { ...prev, [gesture]: true }));
    setLast(gesture);
  }

  // Escape counts wherever the focus is, as it does on the real pet.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") mark("escape");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function finish() {
    if (fired.current) return;
    fired.current = true;
    onDone();
  }

  const complete = GESTURES.every((g) => done[g.id]);
  const reaction = GESTURES.find((g) => g.id === last)?.reaction;

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-10 pt-8 pb-4">
        <StepHeader title={t("onboarding.tutorial.title")} subtitle={t("onboarding.tutorial.subtitle")} />
        <div className="flex items-stretch gap-6">
          <div className="flex w-56 shrink-0 flex-col items-center justify-end rounded-lg border border-border/70 bg-card px-4 pt-4 pb-5 shadow-xs">
            <p aria-live="polite" className="mb-3 flex min-h-[44px] items-center text-center text-[13px] leading-[18px] text-muted-foreground">
              {reaction ? t(reaction) : ""}
            </p>
            <button
              type="button"
              aria-label={t("onboarding.tutorial.pet")}
              onClick={() => mark("click")}
              onDoubleClick={() => mark("double")}
              onContextMenu={(event) => {
                event.preventDefault();
                mark("menu");
              }}
              className={cn(
                "rounded-3xl p-2 transition-transform outline-none select-none hover:scale-[1.03] active:scale-95",
                "focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none",
              )}
            >
              <PetMark className="size-28" />
            </button>
          </div>
          <ul className="flex flex-1 flex-col justify-center gap-3">
            {GESTURES.map((g) => (
              <li key={g.id} className="flex items-center gap-3 text-sm">
                <span
                  className={cn(
                    "flex size-5 shrink-0 items-center justify-center rounded-full border",
                    done[g.id] ? "border-transparent bg-[color:var(--nyx-ok)] text-white" : "border-muted-foreground/50",
                  )}
                  aria-hidden="true"
                >
                  {done[g.id] ? <CheckIcon className="size-3.5" /> : null}
                </span>
                <span className={done[g.id] ? "text-foreground" : "text-muted-foreground"}>{t(g.label)}</span>
                {done[g.id] ? <span className="sr-only">{t("onboarding.tutorial.done")}</span> : null}
              </li>
            ))}
          </ul>
        </div>
        {error ? (
          <Alert variant="destructive" className="mt-5">
            <AlertTitle>{t("onboarding.finishFailed")}</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </div>
      <StepFooter
        back={
          onBack ? (
            <Button variant="ghost" disabled={busy} onClick={onBack}>
              {t("common.back")}
            </Button>
          ) : undefined
        }
      >
        <Button variant="ghost" disabled={busy} onClick={finish}>
          {t("onboarding.tutorial.skip")}
        </Button>
        <Button disabled={busy || !complete} onClick={finish}>
          {busy ? t("onboarding.finishing") : t("onboarding.finish")}
        </Button>
      </StepFooter>
    </>
  );
}
