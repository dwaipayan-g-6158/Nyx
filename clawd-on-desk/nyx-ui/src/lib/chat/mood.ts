// Drives the pet's mood (contract C7) from the chat. Never throws: plan B's mood
// domain may be missing, and the port swallows rejections.
import type { MoodPort } from "./ports";
import type { Mood } from "./types";

export type MoodDriver = { set(mood: Mood): void; level(level: number): void; done(ok: boolean): void };

const LEVEL_INTERVAL_MS = 50;

export function createMoodDriver(
  port: MoodPort,
  o: { setTimeoutFn?: (fn: () => void, ms: number) => unknown; clearTimeoutFn?: (id: unknown) => void; now?: () => number } = {},
): MoodDriver {
  const setT = o.setTimeoutFn ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearT = o.clearTimeoutFn ?? ((id: unknown) => clearTimeout(id as ReturnType<typeof setTimeout>));
  const now = o.now ?? (() => Date.now());
  let last: Mood | null = null;
  let timer: unknown = null;
  let token = 0;
  let lastLevelAt = Number.NEGATIVE_INFINITY;
  const safe = (fn: () => Promise<unknown>) => { try { fn().catch(() => {}); } catch { /* missing domain */ } };

  function set(mood: Mood) {
    token++;
    if (timer !== null) { clearT(timer); timer = null; }
    if (mood === last) return;
    last = mood;
    safe(() => port.set(mood));
  }
  return {
    set,
    level(level) {
      if (typeof level !== "number" || Number.isNaN(level)) return;
      const t = now();
      if (t - lastLevelAt < LEVEL_INTERVAL_MS) return;
      lastLevelAt = t;
      const v = Math.max(0, Math.min(1, level));
      safe(() => port.level(v));
    },
    done(ok) {
      set(ok ? "success" : "error");
      const mine = token;
      timer = setT(() => { if (mine !== token) return; timer = null; set("idle"); }, ok ? 1500 : 3000);
    },
  };
}
