// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { streamReply } from "./stream";

function sse(chunks: string[]) {
  const enc = new TextEncoder();
  return new Response(new ReadableStream({
    start(c) { for (const ch of chunks) c.enqueue(enc.encode(ch)); c.close(); },
  }), { status: 200 });
}
const ev = (o: object) => "data: " + JSON.stringify(o) + "\n\n";
const base = { url: "http://x", messages: [{ role: "user" as const, content: "hi" }], system: "S", params: {}, thinking: false, signal: new AbortController().signal };

async function collect(it: AsyncIterable<{ kind: string; text: string }>) {
  const out: string[] = [];
  for await (const e of it) out.push(e.kind + ":" + e.text);
  return out;
}

describe("streamReply", () => {
  it("parses an SSE event split mid-event and sends the old request body", async () => {
    const whole = ev({ event: "delta", content: "Hel" }) + ev({ event: "delta", content: "lo" });
    const fetchImpl = vi.fn(async () => sse([whole.slice(0, 10), whole.slice(10, 31), whole.slice(31)]));
    expect(await collect(streamReply({ ...base, fetchImpl }))).toEqual(["delta:Hel", "delta:lo"]);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://x/api/chat");
    expect(JSON.parse(String(init.body))).toEqual({
      messages: base.messages, system: "S", stream: true, max_new_tokens: 768,
      temperature: 0.6, top_p: 0.95, top_k: 0, repetition_penalty: 1.05, thinking: false,
    });
  });
  it("yields think only when thinking is on", async () => {
    const body = ev({ event: "think", content: "hmm" }) + ev({ event: "delta", content: "ok" });
    expect(await collect(streamReply({ ...base, fetchImpl: async () => sse([body]) }))).toEqual(["delta:ok"]);
    expect(await collect(streamReply({ ...base, thinking: true, fetchImpl: async () => sse([body]) }))).toEqual(["think:hmm", "delta:ok"]);
  });
  it("throws on an error event and on HTTP errors", async () => {
    await expect(collect(streamReply({ ...base, fetchImpl: async () => sse([ev({ event: "error", message: "boom" })]) }))).rejects.toThrow("boom");
    await expect(collect(streamReply({ ...base, fetchImpl: async () => new Response("", { status: 500 }) }))).rejects.toThrow("HTTP 500");
  });
  it("uses the given params", async () => {
    const fetchImpl = vi.fn(async () => sse([]));
    await collect(streamReply({ ...base, params: { max_new_tokens: 100, temperature: 0.2, top_p: 0.5, top_k: 4, repetition_penalty: 1 }, fetchImpl }));
    const body = JSON.parse(String((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect([body.max_new_tokens, body.temperature, body.top_p, body.top_k, body.repetition_penalty]).toEqual([100, 0.2, 0.5, 4, 1]);
  });
});
