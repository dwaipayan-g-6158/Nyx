// Port of src/minicpm-chat-context.js: a sliding window and token budget so the
// prompt fits llama-server's KV window before it is sent.
import type { Msg } from "./types";

export const DEFAULT_CTX_WINDOW_TOKENS = 4096;
export const CTX_SAFETY_TOKENS = 320;
export const MAX_HISTORY_TURNS = 40;
const PER_MESSAGE_OVERHEAD_TOKENS = 4;

/** CJK/Hangul code points count ~1 token, other text ~4 characters per token; errs high. */
export function estimateTokens(text: unknown): number {
  if (typeof text !== "string" || text.length === 0) return 0;
  let cjk = 0;
  let other = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    const isCjk = (cp >= 0x3000 && cp <= 0x9fff) || (cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xff00 && cp <= 0xffef);
    if (isCjk) cjk++;
    else other++;
  }
  return cjk + Math.ceil(other / 4) + PER_MESSAGE_OVERHEAD_TOKENS;
}

export type TrimOptions = { ctxWindowTokens?: number; maxNewTokens?: number; maxTurns?: number };

/** A trimmed copy: drops the oldest turns first, keeps the latest, never starts on an assistant turn. */
export function trimHistoryForContext<M extends Msg>(messages: M[] | null | undefined, options: TrimOptions = {}): M[] {
  if (!Array.isArray(messages) || messages.length === 0) return [];
  const ctxWindow = Number.isFinite(options.ctxWindowTokens) ? (options.ctxWindowTokens as number) : DEFAULT_CTX_WINDOW_TOKENS;
  const maxNewTokens = Number.isFinite(options.maxNewTokens) ? (options.maxNewTokens as number) : 0;
  const maxTurns = Number.isFinite(options.maxTurns) ? (options.maxTurns as number) : MAX_HISTORY_TURNS;
  const trimmed = messages.length > maxTurns ? messages.slice(-maxTurns) : messages.slice();
  const budget = Math.max(0, ctxWindow - maxNewTokens - CTX_SAFETY_TOKENS);
  const cost = trimmed.map((m) => estimateTokens(m && m.content));
  let total = cost.reduce((a, b) => a + b, 0);
  while (trimmed.length > 1 && total > budget) {
    total -= cost.shift() ?? 0;
    trimmed.shift();
  }
  while (trimmed.length > 1 && trimmed[0] && trimmed[0].role === "assistant") trimmed.shift();
  return trimmed;
}

/** The system prompt: personality instructions, then the notes block. */
export function buildSystem({ instructions, notes }: { instructions: string; notes: string }): string {
  return [instructions, notes].map((s) => (s || "").trim()).filter(Boolean).join("\n\n");
}

/** The turns that fit beside `system` and `maxNew` generated tokens in a `ctx` window. */
export function fitTurns<M extends Msg>(messages: M[], system: string, maxNew: number, ctx = DEFAULT_CTX_WINDOW_TOKENS): M[] {
  return trimHistoryForContext(messages, { ctxWindowTokens: ctx, maxNewTokens: maxNew + estimateTokens(system) });
}
