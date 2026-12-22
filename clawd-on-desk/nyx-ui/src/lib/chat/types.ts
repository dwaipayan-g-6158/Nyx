// Shared chat types. The store shapes mirror src/nyx-store-ops.js (vault v3, contract C6).

export type Role = "user" | "assistant" | "system";
/** A picture for Claude on a user turn, as /api/chat takes it. The local model never gets it. */
export type MsgImage = { media_type: "image/png" | "image/jpeg"; data: string };
export type Msg = { role: Role; content: string; images?: MsgImage[] };

/**
 * A message in the session. `id` is `${at}-${index}`; `stopped` and `canRegenerate` are session-only.
 * `canRegenerate: false` marks a reply that was not the model's answer to the user message before it
 * (a literal or quoted reply, a command reply, a document run), so resending that message would not recreate it.
 * `note` marks a display-only message (a toast's text): shown in the thread, never sent to the model and never saved.
 */
export type ChatMessage = { id: string; role: "user" | "assistant"; content: string; at: number; stopped?: boolean; canRegenerate?: boolean; note?: boolean };
/** A message as the store keeps it. */
export type StoredMessage = { role: "user" | "assistant"; content: string; at: number };

export const DOC_ACTIONS = ["summarize", "extract", "ask", "risks", "rewrite", "translate"] as const;
export type DocAction = (typeof DOC_ACTIONS)[number];

export const MOODS = ["idle", "listening", "thinking", "speaking", "reading", "remembering", "success", "confused", "error", "sleeping", "reminder"] as const;
export type Mood = (typeof MOODS)[number];

/** The chat.getParams result: the old get-chat-params values plus the context window. */
export type ChatParams = {
  max_new_tokens?: number;
  temperature?: number;
  top_p?: number;
  top_k?: number;
  repetition_penalty?: number;
  thinking?: boolean;
  ctxWindowTokens?: number;
};

export type Note = { id: string; text: string; category: string; tags: string[]; pinned: boolean; createdAt: number };
export type Task = {
  id: string;
  text: string;
  due: number | null;
  done: boolean;
  source: "manual" | "brief";
  createdAt: number;
  /** A repeating reminder; its due time is the next run. */
  repeat?: "daily" | "weekdays" | "weekly" | "monthly";
  repeatDay?: number;
  snoozed?: number;
};
/**
 * `localOnly`: set by an older Nyx once a turn read a snip; such a chat stays on the local model for good. `snipped`: a turn of this
 * chat read a screen snip, so it stays out of long-term memory; it can still use Claude.
 */
export type Conversation = { id: string; title: string; pinned: boolean; createdAt: number; updatedAt: number; messages: StoredMessage[]; localOnly?: boolean; snipped?: boolean };
export type ConvSummary = { id: string; title: string; pinned: boolean; updatedAt: number; preview: string };

export type StoreDoc = {
  version: 3;
  notes: Note[];
  tasks: Task[];
  conversations: Conversation[];
  settings: { recall: boolean; incognito: boolean; historyDays: number };
  meta: Record<string, unknown>;
};
export type StoreCollection = "notes" | "tasks" | "conversations";
export type StoreOp =
  | { op: "add"; collection: StoreCollection; value: Record<string, unknown> }
  | { op: "set"; collection: StoreCollection; id: string; value: Record<string, unknown> }
  | { op: "remove"; collection: StoreCollection; id: string }
  | { op: "setSetting"; key: "recall" | "incognito" | "historyDays"; value: boolean | number };
/** store.patch resolves the updated document. */
export type StorePort = { read(): Promise<StoreDoc>; patch(ops: StoreOp[]): Promise<StoreDoc> };

export type Unsubscribe = () => void;

/** Voice settings kept in localStorage["nyx.voice"] (shared with the old chat). */
export type VoicePrefs = {
  live: boolean;
  silence: boolean;
  aloud: boolean;
  auto: boolean;
  language: string;
  engine: string;
  voice: string;
  micId: string;
  rate: number;
};
