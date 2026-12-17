import { useCallback, useEffect, useRef, useState } from "react";
import type { OnboardingApi, StepResult } from "@/lib/bridge/onboarding";

export type ModelPhase = "idle" | "downloading" | "warming" | "ready" | "downloadFailed" | "warmFailed";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

// The host resolves { ok: false, error } for these steps; a rejection or an empty reply is treated the same way.
async function settle(run: () => Promise<StepResult>): Promise<StepResult> {
  try {
    return (await run()) ?? { ok: false };
  } catch (err) {
    return { ok: false, error: message(err) };
  }
}

/** Download, pick-a-file and warm-up as one small state machine. It lives above the steps, so going back and forward never restarts it. */
export function useModelSetup(api: OnboardingApi, modelPresent: boolean) {
  const [phase, setPhase] = useState<ModelPhase>("idle");
  const [error, setError] = useState("");
  const [transfer, setTransfer] = useState<{ done: number; total: number } | null>(null);
  const busy = useRef(false);
  const begun = useRef(false);

  useEffect(
    () =>
      api.onProgress((p) => {
        if (p.event === "download" && typeof p.bytes_total === "number" && p.bytes_total > 0) {
          setTransfer({ done: p.bytes_done ?? 0, total: p.bytes_total });
        }
      }),
    [api],
  );

  const warm = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setPhase("warming");
    setError("");
    const result = await settle(api.warmup);
    busy.current = false;
    if (result.ok) setPhase("ready");
    else {
      setPhase("warmFailed");
      setError(result.error ?? "");
    }
  }, [api]);

  const download = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setPhase("downloading");
    setError("");
    setTransfer(null);
    const result = await settle(api.startModelDownload);
    busy.current = false;
    if (!result.ok) {
      setPhase("downloadFailed");
      setError(result.error ?? "");
      return;
    }
    await warm();
  }, [api, warm]);

  const pick = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    const result = await settle(api.pickLocalModel);
    busy.current = false;
    if (result.ok) await warm();
    else if (!result.canceled) {
      setPhase("downloadFailed");
      setError(result.error ?? "");
    }
  }, [api, warm]);

  /** Called when the model step opens: a model that is already on disk goes straight to the warm-up. */
  const begin = useCallback(() => {
    if (begun.current) return;
    begun.current = true;
    if (modelPresent) void warm();
  }, [modelPresent, warm]);

  return { phase, error, transfer, download, pick, retryWarm: warm, begin };
}
export type ModelSetup = ReturnType<typeof useModelSetup>;
