// Typed wrapper over the host "onboarding" domain (src/nyx-ui-onboarding.js).
import type { NyxBridge } from "@/lib/bridge";
import type { Hardware, ProfileId } from "@/lib/bridge/engine";

export type OnboardingState = {
  sidecarUrl: string;
  sidecarReachable: boolean;
  modelDir: string | null;
  defaultModelDir: string | null;
  modelPresent: boolean;
  device: string | null;
  platform: string;
  appVersion: string;
  hardware: Hardware;
  recommended: ProfileId;
  profile: ProfileId;
  personality: string;
  name: string;
  diskOk: boolean;
  chip: string | null;
};
/** startModelDownload, pickLocalModel, warmup and restartSidecar resolve { ok: false, error } instead of rejecting. */
export type StepResult = { ok: boolean; error?: string; canceled?: boolean; [key: string]: unknown };
/** Pushed on onboarding:progress while a download or warm-up runs. */
export type OnboardingProgress = {
  event: "start" | "download" | "done" | "error";
  phase?: string;
  bytes_done?: number;
  bytes_total?: number;
  message?: string;
};

export function createOnboardingApi(b: NyxBridge) {
  return {
    getState: () => b.invoke("onboarding", "getState") as Promise<OnboardingState>,
    startModelDownload: () => b.invoke("onboarding", "startModelDownload") as Promise<StepResult>,
    pickLocalModel: () => b.invoke("onboarding", "pickLocalModel") as Promise<StepResult>,
    warmup: () => b.invoke("onboarding", "warmup") as Promise<StepResult>,
    restartSidecar: () => b.invoke("onboarding", "restartSidecar") as Promise<StepResult>,
    /** The host closes this window before the reply returns: fire it and do not wait for the result. */
    complete: (req: { name: string; personality: string }) => b.invoke("onboarding", "complete", req) as Promise<{ ok: boolean; nameSaved: boolean }>,
    onProgress: (cb: (p: OnboardingProgress) => void) => b.on("onboarding", "progress", (data) => cb(data as OnboardingProgress)),
  };
}
export type OnboardingApi = ReturnType<typeof createOnboardingApi>;
