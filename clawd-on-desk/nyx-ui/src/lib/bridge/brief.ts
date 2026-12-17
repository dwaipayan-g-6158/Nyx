// Typed wrappers over the brief domain (src/nyx-ui-brief.js, C2 plan): the call offer, consent
// modes and the capture handshake of the call surface.
import type { NyxBridge } from "@/lib/bridge";

export type CallMode = "local-only" | "announced" | "redacted";
export type CallApp = "teams" | "zoho" | "manual";
export type TrackName = "you" | "them";

export type CallState = {
  phase: "idle" | "offer" | "recording" | "saving";
  app: CallApp | null;
  defaultMode: CallMode;
  policyAck: boolean;
  policyNotice: string;
  /** Recording only: true until the media streams have started. */
  armed?: boolean;
  startedAt?: number;
  /** Recording only: elapsed time when the state was read (the host's clock). */
  elapsedMs?: number;
  levels?: Record<TrackName, number>;
};

export type BeginResult = { ok: true; callId: string } | { ok: false; error: string };
export type PcmBatch = { track: TrackName; seq: number; data: Float32Array };

export function createBriefApi(bridge: NyxBridge) {
  const call = <T,>(method: string, payload?: unknown) => bridge.invoke("brief", method, payload) as Promise<T>;
  return {
    callState: () => call<CallState>("callState"),
    offer: () => call<CallState>("offer"),
    dismissOffer: () => call<CallState>("dismissOffer"),
    ackPolicy: () => call<unknown>("ackPolicy", undefined),
    begin: (input: { type: string; isTrusted: boolean; mode: CallMode; confirmedAt?: number }) => call<BeginResult>("begin", input),
    started: (input: { echoCancellation: boolean }) => call<{ ok: boolean }>("started", input),
    pcm: (batch: PcmBatch) => call<void>("pcm", batch),
    trackEnded: (track: TrackName) => call<void>("trackEnded", { track }),
    stop: () => call<{ ok: boolean; callId?: string }>("stop"),
    abort: (reason: string) => call<{ ok: boolean }>("abort", { reason }),
    /** Fires with the new state after every change; returns the unsubscribe. */
    onCallState: (cb: (state: CallState) => void) => bridge.on("brief", "call-state", (data) => cb(data as CallState)),
  };
}
export type BriefApi = ReturnType<typeof createBriefApi>;

export const APP_LABEL: Record<CallApp, string> = {
  teams: "Microsoft Teams meeting",
  zoho: "Zoho Meeting",
  manual: "Manual recording",
};
