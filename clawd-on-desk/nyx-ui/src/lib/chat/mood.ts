// Drives the pet's mood (contract C7) from the chat. Never throws: plan B's mood
// domain may be missing, and the port swallows rejections.
import type { MoodPort } from "./ports";
import type { Mood } from "./types";

export type MoodDriver = { set(mood: Mood): void; level(level: number): void; done(ok: boolean): void; unsure(): void };

const LEVEL_INTERVAL_MS = 50;
// Reading a file or saving a note can be over in a few milliseconds. The pose stays this long before a mood that only
// says what comes next replaces it. Listening, speaking and errors never wait.
const POSE_MIN_MS = 2000;
const POSES: ReadonlySet<Mood> = new Set<Mood>(["reading", "remembering"]);
const CAN_WAIT: ReadonlySet<Mood> = new Set<Mood>(["idle", "thinking", "success", "confused"]);

export function createMoodDriver(
  port: MoodPort,
  o: { setTimeoutFn?: (fn: () => void, ms: number) => unknown; clearTimeoutFn?: (id: unknown) => void; now?: () => number } = {},
): MoodDriver {
  const setT = o.setTimeoutFn ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearT = o.clearTimeoutFn ?? ((id: unknown) => clearTimeout(id as ReturnType<typeof setTimeout>));
  const now = o.now ?? (() => Date.now());
  let last: Mood | null = null;
  let timer: unknown = null;
  let waiting: unknown = null;
  let poseUntil = Number.NEGATIVE_INFINITY;
  let token = 0;
  let lastLevelAt = Number.NEGATIVE_INFINITY;
  const safe = (fn: () => Promise<unknown>) => { try { fn().catch(() => {}); } catch { /* missing domain */ } };

  function show(mood: Mood) {
    if (mood === last) return;
    last = mood;
    poseUntil = POSES.has(mood) ? now() + POSE_MIN_MS : Number.NEGATIVE_INFINITY;
    safe(() => port.set(mood));
  }
  /** Returns how long the mood has to wait for the pose on screen. */
  function set(mood: Mood): number {
    token++;
    if (timer !== null) { clearT(timer); timer = null; }
    if (waiting !== null) { clearT(waiting); waiting = null; }
    const wait = CAN_WAIT.has(mood) && mood !== last ? poseUntil - now() : 0;
    if (!(wait > 0)) { show(mood); return 0; }
    waiting = setT(() => { waiting = null; show(mood); }, wait);
    return wait;
  }
  /** A mood that ends by itself. */
  function settle(mood: Mood, ms: number) {
    const wait = set(mood);
    const mine = token;
    timer = setT(() => { if (mine !== token) return; timer = null; set("idle"); }, wait + ms);
  }
  return {
    set(mood) { set(mood); },
    level(level) {
      if (typeof level !== "number" || Number.isNaN(level)) return;
      const t = now();
      if (t - lastLevelAt < LEVEL_INTERVAL_MS) return;
      lastLevelAt = t;
      const v = Math.max(0, Math.min(1, level));
      safe(() => port.level(v));
    },
    done(ok) { settle(ok ? "success" : "error", ok ? 1500 : 3000); },
    /** Nothing was heard, or there is no answer to give. */
    unsure() { settle("confused", 3000); },
  };
}
