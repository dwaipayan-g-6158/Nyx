// Shapes the `brief` domain answers with (plan C2 Tasks 3 and 6; src/nyx-ui-brief.js).
// The viewer reads them defensively: the host stores what the gateway returned and a call may be
// mid-flight, partial or redacted, so most fields are optional.

export type CallApp = "teams" | "zoho" | "manual";
export type CallMode = "local-only" | "announced" | "redacted";
export type CallStatus = "recording" | "queued" | "processing" | "done" | "failed" | "discarded";
export type PartialReason = "interrupted" | "device-lost" | "disk-full" | "stalled" | "window-closed";
export type BriefScope = "actions" | "full";

/** One row of brief.list (newest first). */
export type CallSummary = {
  id: string;
  status: CallStatus;
  app: CallApp;
  title: string;
  mode: CallMode;
  startedAt: number;
  durationMs: number;
  commitments?: number;
  partial?: PartialReason;
};

/** commitment | objection | pain | budget | timeline | decision_maker | competitor */
export type BriefItem = {
  kind: string;
  text: string;
  quote: string;
  owner?: "You" | "Them" | "unknown";
  due?: string;
  speaker?: string;
  start_ms?: number;
};

export type TranscriptLine = { speaker: string; start_ms: number; end_ms?: number; text: string };

export type Metrics = {
  talk_ms?: { You?: number; Them?: number };
  talk_ratio_you?: number;
  questions?: { You?: number; Them?: number };
  longest_monologue?: { speaker?: string; ms?: number; start_ms?: number };
  silences?: { start_ms: number; ms: number }[];
};

export type Brief = {
  items: BriefItem[];
  metrics?: Metrics;
  summary: string[];
  email: string;
  transcript: TranscriptLine[];
  /** True when the transcript was too long to keep with the call. */
  transcriptDropped?: boolean;
  /** Who wrote it: "claude" for an Announced call with Claude briefs on, otherwise the local model. */
  engine?: "claude" | "local";
};

/** Progress of a running job: a bare fraction or the push payload's { status, progress }. */
export type JobProgress = number | { status?: string; progress?: number };

/** brief.get: a call without consent internals, the job id or the markdown. */
export type CallDetail = CallSummary & {
  /** The scope the brief was made with; objections and signals exist only for "full". */
  scope?: BriefScope;
  progress?: JobProgress;
  error?: string;
  brief?: Brief;
  taskIds?: Record<string, string>;
};

/** The push `brief:progress` ({ callId, status, progress }) kept for the call it names. */
export type Live = { status?: string; progress?: number };
