// Streams /api/chat. Port of the SSE loop in minicpm-chat-renderer.js submit().
import type { EngineInfo } from "./engine";
import type { ChatParams, Msg } from "./types";

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
export type StreamEvent = { kind: "think" | "delta"; text: string } | ({ kind: "engine" } & EngineInfo);

export async function* streamReply(o: {
  url: string;
  messages: Msg[];
  system: string;
  params: ChatParams;
  thinking: boolean;
  signal: AbortSignal;
  /** The gateway token; Claude answers only a request that carries it. */
  token?: string;
  fetchImpl?: FetchLike;
}): AsyncGenerator<StreamEvent> {
  const p = o.params;
  const fetchImpl = o.fetchImpl ?? ((u: string, i?: RequestInit) => fetch(u, i));
  const resp = await fetchImpl(o.url + "/api/chat", {
    method: "POST",
    headers: o.token ? { "Content-Type": "application/json", "X-Nyx-Token": o.token } : { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: o.messages,
      system: o.system,
      stream: true,
      max_new_tokens: p.max_new_tokens || 768,
      temperature: typeof p.temperature === "number" ? p.temperature : 0.6,
      top_p: typeof p.top_p === "number" ? p.top_p : 0.95,
      top_k: typeof p.top_k === "number" ? p.top_k : 0,
      repetition_penalty: typeof p.repetition_penalty === "number" ? p.repetition_penalty : 1.05,
      thinking: o.thinking,
    }),
    signal: o.signal,
  });
  if (!resp.ok) throw new Error("HTTP " + resp.status);
  if (!resp.body) return;
  const reader = resp.body.getReader();
  // Stop reading at once on abort so a late chunk never arrives.
  const cancel = () => { reader.cancel().catch(() => {}); };
  o.signal.addEventListener("abort", cancel, { once: true });
  const dec = new TextDecoder();
  let buf = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf("\n\n")) >= 0) {
        const block = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        if (!block.startsWith("data:")) continue;
        const payload = block.slice(5).trim();
        if (!payload) continue;
        let obj: { event?: string; content?: string; message?: string; engine?: unknown; model?: unknown; fallback?: unknown };
        try { obj = JSON.parse(payload); } catch { continue; }
        if ((obj.event === "start" || obj.event === "engine") && (obj.engine === "claude" || obj.engine === "local")) {
          yield {
            kind: "engine",
            engine: obj.engine,
            ...(typeof obj.model === "string" ? { model: obj.model } : {}),
            ...(typeof obj.fallback === "string" ? { fallback: obj.fallback } : {}),
          };
        } else if (obj.event === "think" && o.thinking) yield { kind: "think", text: String(obj.content ?? "") };
        else if (obj.event === "delta") yield { kind: "delta", text: String(obj.content ?? "") };
        else if (obj.event === "error") throw new Error(obj.message || "model error");
      }
    }
  } finally {
    o.signal.removeEventListener("abort", cancel);
    try { reader.releaseLock(); } catch { /* already released */ }
  }
}
