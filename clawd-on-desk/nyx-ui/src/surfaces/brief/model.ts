import type { BriefItem, CallApp, CallMode, JobProgress, Live, Metrics, PartialReason, TranscriptLine } from "./types";

export const APP_LABEL: Record<CallApp, string> = { teams: "Microsoft Teams", zoho: "Zoho Meeting", manual: "Call" };
export const MODE_LABEL: Record<CallMode, string> = { "local-only": "Local only", announced: "Announced", redacted: "Redacted" };

/** Signals are the items that are neither commitments nor objections. */
export const SIGNAL_LABEL: Record<string, string> = {
  pain: "Pain",
  budget: "Budget",
  timeline: "Timeline",
  decision_maker: "Decision maker",
  competitor: "Competitor",
};

export const PARTIAL_TEXT: Record<PartialReason, string> = {
  interrupted: "Nyx was closed during the call, so the brief covers only what was captured.",
  "device-lost": "An audio device disconnected during the call, so the brief covers only what was captured.",
  "disk-full": "The disk filled up during the call, so the brief covers only what was captured.",
  stalled: "Audio stopped arriving during the call, so the brief covers only what was captured.",
  "window-closed": "The meeting window closed before the call was stopped, so the brief covers only what was captured.",
};

const STAGE_TEXT: Record<string, string> = {
  queued: "Waiting for Nyx's engine to start",
  // The host's push while the gateway cannot be reached; it retries on its own.
  waiting_for_engine: "Waiting for Nyx's engine to start",
  transcribing: "Transcribing the audio",
  waiting_for_chat: "Waiting for your chat to finish",
  extracting: "Finding commitments",
  writing: "Writing the follow-up",
};

const asFinite = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

/** mm:ss, like the gateway's own markdown; minutes keep counting past 59 for a long call. */
export function stamp(ms: unknown): string {
  const total = Math.max(0, Math.floor((asFinite(ms) ?? 0) / 1000));
  return String(Math.floor(total / 60)).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0");
}

/** "45 s", "28 min", "1 h 12 min"; empty when unknown. */
export function formatDuration(ms: unknown): string {
  const value = asFinite(ms);
  if (value === null || value <= 0) return "";
  if (value < 60_000) return Math.max(1, Math.round(value / 1000)) + " s";
  const minutes = Math.round(value / 60_000);
  if (minutes < 60) return minutes + " min";
  const hours = Math.floor(minutes / 60);
  return hours + " h" + (minutes % 60 ? " " + (minutes % 60) + " min" : "");
}

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** "Today, 2:30 PM", "Yesterday, 9:05 AM" or "Dec 14, 4:00 PM" (the year only when it is not this one). */
export function formatStarted(startedAt: unknown, now: number = Date.now()): string {
  const value = asFinite(startedAt);
  if (value === null) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(date);
  const days = Math.round((startOfDay(new Date(now)) - startOfDay(date)) / 86_400_000);
  if (days === 0) return "Today, " + time;
  if (days === 1) return "Yesterday, " + time;
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  const day = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) }).format(date);
  return day + ", " + time;
}

export type SplitItems = {
  commitments: { item: BriefItem; index: number }[];
  objections: { item: BriefItem; index: number }[];
  signals: { item: BriefItem; index: number }[];
};

/** Items by kind, each with its position in brief.items. Unknown kinds are dropped. */
export function splitItems(items: unknown): SplitItems {
  const out: SplitItems = { commitments: [], objections: [], signals: [] };
  if (!Array.isArray(items)) return out;
  items.forEach((raw, index) => {
    if (!raw || typeof raw !== "object") return;
    const item = raw as BriefItem;
    if (typeof item.quote !== "string") return;
    if (item.kind === "commitment") out.commitments.push({ item, index });
    else if (item.kind === "objection") out.objections.push({ item, index });
    else if (Object.hasOwn(SIGNAL_LABEL, item.kind)) out.signals.push({ item, index });
  });
  return out;
}

/** You and Them as whole percentages that add up to 100, or null when nobody was heard. */
export function talkShare(metrics: Metrics | undefined): { you: number; them: number; youMs: number; themMs: number } | null {
  const youMs = Math.max(0, asFinite(metrics?.talk_ms?.You) ?? 0);
  const themMs = Math.max(0, asFinite(metrics?.talk_ms?.Them) ?? 0);
  const total = youMs + themMs;
  const ratio = asFinite(metrics?.talk_ratio_you);
  if (total === 0 && ratio === null) return null;
  const share = total > 0 ? youMs / total : (ratio as number);
  const you = Math.min(100, Math.max(0, Math.round(share * 100)));
  return { you, them: 100 - you, youMs, themMs };
}

export function progressOf(progress: JobProgress | undefined, live: Live | undefined): { status?: string; fraction: number | null } {
  const stored = typeof progress === "number" ? { progress } : progress && typeof progress === "object" ? progress : {};
  const fraction = asFinite(live?.progress) ?? asFinite(stored.progress);
  return { status: live?.status ?? stored.status, fraction: fraction === null ? null : Math.min(1, Math.max(0, fraction)) };
}

export function stageLabel(status: string | undefined): string {
  return (status && STAGE_TEXT[status]) || "Making the brief";
}

export type Part = { text: string; hit: boolean };

/** The text cut at every case-insensitive occurrence of the query. */
export function splitHighlight(text: string, query: string): Part[] {
  const needle = query.trim();
  if (!needle) return [{ text, hit: false }];
  const lower = text.toLowerCase();
  const find = needle.toLowerCase();
  const parts: Part[] = [];
  let from = 0;
  for (let at = lower.indexOf(find); at !== -1; at = lower.indexOf(find, from)) {
    if (at > from) parts.push({ text: text.slice(from, at), hit: false });
    parts.push({ text: text.slice(at, at + find.length), hit: true });
    from = at + find.length;
  }
  if (from < text.length) parts.push({ text: text.slice(from), hit: false });
  return parts.length ? parts : [{ text, hit: false }];
}

export function filterTranscript(lines: readonly TranscriptLine[], query: string): TranscriptLine[] {
  const needle = query.trim().toLowerCase();
  return needle ? lines.filter((line) => line.text.toLowerCase().includes(needle)) : [...lines];
}
