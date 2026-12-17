// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { streamReply, type StreamEvent } from "./stream";

function sse(chunks: string[]) {
  const enc = new TextEncoder();
  return new Response(new ReadableStream({
    start(c) { for (const ch of chunks) c.enqueue(enc.encode(ch)); c.close(); },
  }), { status: 200 });
}
const ev = (o: object) => "data: " + JSON.stringify(o) + "\n\n";
const base = { url: "http://x", messages: [{ role: "user" as const, content: "hi" }], system: "S", params: {}, thinking: false, signal: new AbortController().signal };

async function collect(it: AsyncIterable<StreamEvent>) {
  const out: string[] = [];
  for await (const e of it) out.push(e.kind === "engine" ? "engine:" + e.engine : e.kind + ":" + e.text);
  return out;
}
async function events(it: AsyncIterable<StreamEvent>) {
  const out: StreamEvent[] = [];
  for await (const e of it) out.push(e);
  return out;
}
const headersOf = (fetchImpl: { mock: { calls: unknown[][] } }) => (fetchImpl.mock.calls[0][1] as RequestInit).headers;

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
  it("sends X-Nyx-Token when a token is given and no header otherwise", async () => {
    const given = vi.fn(async () => sse([]));
    await collect(streamReply({ ...base, token: "0123456789abcdef", fetchImpl: given }));
    expect(headersOf(given)).toEqual({ "Content-Type": "application/json", "X-Nyx-Token": "0123456789abcdef" });
    for (const token of [undefined, ""]) {
      const none = vi.fn(async () => sse([]));
      await collect(streamReply({ ...base, token, fetchImpl: none }));
      expect(headersOf(none)).toEqual({ "Content-Type": "application/json" });
    }
  });
  it("yields an engine event for the start event, ahead of the first delta", async () => {
    const body = ev({ event: "start", engine: "claude", model: "claude-sonnet-5-5" }) + ev({ event: "delta", content: "Hi" });
    expect(await events(streamReply({ ...base, fetchImpl: async () => sse([body]) }))).toEqual([
      { kind: "engine", engine: "claude", model: "claude-sonnet-5-5" },
      { kind: "delta", text: "Hi" },
    ]);
  });
  it("yields a second engine event when the gateway falls back after the start", async () => {
    const body = ev({ event: "start", engine: "claude", model: "claude-sonnet-5-5" })
      + ev({ event: "engine", engine: "local", fallback: "timeout" })
      + ev({ event: "delta", content: "Hi" });
    expect(await events(streamReply({ ...base, fetchImpl: async () => sse([body]) }))).toEqual([
      { kind: "engine", engine: "claude", model: "claude-sonnet-5-5" },
      { kind: "engine", engine: "local", fallback: "timeout" },
      { kind: "delta", text: "Hi" },
    ]);
  });
  it("yields no engine event for an old gateway or a start without a known engine", async () => {
    const body = ev({ event: "start" }) + ev({ event: "start", engine: "gpt" }) + ev({ event: "engine", engine: 7 }) + ev({ event: "delta", content: "Hi" });
    expect(await collect(streamReply({ ...base, fetchImpl: async () => sse([body]) }))).toEqual(["delta:Hi"]);
    expect(await collect(streamReply({ ...base, fetchImpl: async () => sse([ev({ event: "delta", content: "Hi" })]) }))).toEqual(["delta:Hi"]);
  });
  it("keeps the events before an error event and then throws its message", async () => {
    const body = ev({ event: "start", engine: "claude", model: "claude-sonnet-5-5" }) + ev({ event: "delta", content: "Par" }) + ev({ event: "error", message: "Claude stopped" });
    const seen: string[] = [];
    await expect((async () => { for await (const e of streamReply({ ...base, fetchImpl: async () => sse([body]) })) seen.push(e.kind); })()).rejects.toThrow("Claude stopped");
    expect(seen).toEqual(["engine", "delta"]);
  });
  it("uses the given params", async () => {
    const fetchImpl = vi.fn(async () => sse([]));
    await collect(streamReply({ ...base, params: { max_new_tokens: 100, temperature: 0.2, top_p: 0.5, top_k: 4, repetition_penalty: 1 }, fetchImpl }));
    const body = JSON.parse(String((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect([body.max_new_tokens, body.temperature, body.top_p, body.top_k, body.repetition_penalty]).toEqual([100, 0.2, 0.5, 4, 1]);
  });
});
