// Typed wrapper over the host "voiceSetup" domain (src/nyx-ui-voice-setup.js).
import type { NyxBridge } from "@/lib/bridge";

export type VoiceList = { windows: string[]; kokoro: { id: string; label: string }[] };
export type SampleRequest = { engine: "kokoro" | "windows"; voice?: string; rate?: number };
/** audio: WAV bytes as base64 to play in the page; played: the host already spoke it; error: not available. */
export type SampleResult = { kind: "audio"; base64: string } | { kind: "played" } | { kind: "error"; code: string };

export function createVoiceSetupApi(b: NyxBridge) {
  return {
    listVoices: () => b.invoke("voiceSetup", "listVoices") as Promise<VoiceList>,
    sample: (req: SampleRequest) => b.invoke("voiceSetup", "sample", req) as Promise<SampleResult>,
    installKokoro: () => b.invoke("voiceSetup", "installKokoro") as Promise<{ ok: boolean }>,
    stop: () => b.invoke("voiceSetup", "stop") as Promise<void>,
  };
}
export type VoiceSetupApi = ReturnType<typeof createVoiceSetupApi>;
