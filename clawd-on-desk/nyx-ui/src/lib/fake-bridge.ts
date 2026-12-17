// Test helper (never imported by app code): a NyxBridge over a fake window.nyx.
// Answers are keyed "domain.method" like the shot-tool fixtures; a function
// value receives the payload. Absent keys resolve undefined, as in shot.mjs.
// settings.getSnapshot / update / command have working defaults so a surface can
// write a pref and read it back.
import { vi } from "vitest";
import { createBridge, type NyxBridge, type RawNyx } from "@/lib/bridge";

export type Answer = unknown | ((payload: unknown) => unknown);

export type FakeBridge = NyxBridge & {
  raw: RawNyx;
  calls: { domain: string; method: string; payload: unknown }[];
  /** Payloads of every call to domain.method, oldest first. */
  payloads(domain: string, method: string): unknown[];
  emit(domain: string, event: string, data: unknown): void;
  snapshot: Record<string, unknown>;
};

export const DEFAULT_SNAPSHOT: Record<string, unknown> = {
  lang: "system",
  size: "P:9",
  openAtLogin: false,
  nyxTheme: "system",
  nyxHighContrast: false,
  nyxReducedMotion: false,
  nyxProfile: "balanced",
  nyxPersonality: "companion",
  nyxPersonalityCustom: "",
  autoUpdateCheck: false,
  soundMuted: false,
  soundVolume: 1,
  notificationBubbleAutoCloseSeconds: 6,
};

export function fakeBridge(answers: Record<string, Answer> = {}, initial: Record<string, unknown> = {}): FakeBridge {
  const snapshot: Record<string, unknown> = { ...DEFAULT_SNAPSHOT, ...initial };
  const calls: FakeBridge["calls"] = [];
  const listeners = new Map<string, Set<(data: unknown) => void>>();
  const raw: RawNyx = {
    surface: "test",
    invoke: async (domain, method, payload) => {
      calls.push({ domain, method, payload });
      const key = domain + "." + method;
      if (Object.hasOwn(answers, key)) {
        const answer = answers[key];
        return typeof answer === "function" ? (answer as (p: unknown) => unknown)(payload) : answer;
      }
      if (key === "settings.getSnapshot") return { ...snapshot };
      if (key === "settings.update") {
        const { key: pref, value } = payload as { key: string; value: unknown };
        snapshot[pref] = value;
        return { status: "ok" };
      }
      if (key === "settings.command") {
        const { action, payload: arg } = payload as { action: string; payload: unknown };
        if (action === "resizePet") snapshot.size = arg;
        return { status: "ok" };
      }
      return undefined;
    },
    on: (domain, event, cb) => {
      const id = domain + ":" + event;
      if (!listeners.has(id)) listeners.set(id, new Set());
      listeners.get(id)!.add(cb);
      return () => { listeners.get(id)?.delete(cb); };
    },
  };
  const bridge = createBridge(raw);
  bridge.app.closeSurface = vi.fn(() => raw.invoke("app", "closeSurface") as Promise<void>);
  return Object.assign(bridge, {
    raw,
    calls,
    payloads: (domain: string, method: string) =>
      calls.filter((c) => c.domain === domain && c.method === method).map((c) => c.payload),
    emit: (domain: string, event: string, data: unknown) => {
      for (const cb of listeners.get(domain + ":" + event) ?? []) cb(data);
    },
    snapshot,
  });
}
