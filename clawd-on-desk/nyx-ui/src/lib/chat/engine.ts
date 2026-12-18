// Which engine answered a reply, as the gateway's start and engine events say it.
export type EngineInfo = {
  engine: "claude" | "local";
  /** The Claude model id, for engine "claude". */
  model?: string;
  /** Why Claude did not answer, for engine "local" after a Claude failure. A reason code, never shown as text. */
  fallback?: string;
};

const MODEL_LABELS: Record<string, string> = {
  "claude-haiku-5-5": "Haiku 5.5",
  "claude-sonnet-5-5": "Sonnet 5.5",
  "claude-opus-5-5": "Opus 5.5",
  "claude-fable-5-2": "Fable 5.2",
};

/** The name the owner sees for a Claude model id; an id the chat does not know comes back as it is. */
export function modelLabel(id: string): string {
  return Object.hasOwn(MODEL_LABELS, id) ? MODEL_LABELS[id] : id;
}
