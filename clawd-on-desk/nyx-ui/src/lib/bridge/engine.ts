// Typed wrapper over the host "engine" domain (src/nyx-ui-engine.js).
import type { NyxBridge } from "@/lib/bridge";

export type ProfileId = "lightweight" | "balanced" | "performance";
export type Hardware = { ramGb: number; cores: number; hasVulkan: boolean };
export type Runtime = { threads: number; ctx: number; device: "cpu" | "vulkan"; animationFps: number; neuralVoice: boolean };
export type EngineState = "offline" | "starting" | "ready" | "error";
export type EngineStatus = { state: EngineState; device: string | null; rssMb: number | null; tokensPerSec: number | null; modelName: string | null };
export type Benchmark = { rate: number; tokens: number; ms: number; model: string; device: string };
export type ProfileInfo = { profile: ProfileId; runtime: Runtime; hardware: Hardware; recommended: ProfileId };
export type ApplyResult = { profile: ProfileId; runtime: Runtime; restarted: boolean; fellBackToCpu: boolean };

export function createEngineApi(b: NyxBridge) {
  return {
    status: () => b.invoke("engine", "status") as Promise<EngineStatus>,
    benchmark: () => b.invoke("engine", "benchmark") as Promise<Benchmark>,
    getProfile: () => b.invoke("engine", "getProfile") as Promise<ProfileInfo>,
    applyProfile: (profile: string, restart?: boolean) =>
      b.invoke("engine", "applyProfile", { profile, restart }) as Promise<ApplyResult>,
  };
}
export type EngineApi = ReturnType<typeof createEngineApi>;
