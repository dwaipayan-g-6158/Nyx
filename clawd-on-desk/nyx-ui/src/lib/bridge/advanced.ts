// Typed wrapper over the host "advanced" domain (src/nyx-ui-advanced.js).
import type { NyxBridge } from "@/lib/bridge";

export type Diagnostics = { appVersion: string; electron: string; os: string; sidecarUrl: string; logsDir: string | null };
export type About = { version: string; appName: string; repoUrl: string; license: string; copyright: string };

export function createAdvancedApi(b: NyxBridge) {
  return {
    openClassic: () => b.invoke("advanced", "openClassic") as Promise<void>,
    getDiagnostics: () => b.invoke("advanced", "getDiagnostics") as Promise<Diagnostics>,
    openLogsFolder: () => b.invoke("advanced", "openLogsFolder") as Promise<{ ok: boolean; error?: string }>,
    getAbout: () => b.invoke("advanced", "getAbout") as Promise<About>,
  };
}
export type AdvancedApi = ReturnType<typeof createAdvancedApi>;
