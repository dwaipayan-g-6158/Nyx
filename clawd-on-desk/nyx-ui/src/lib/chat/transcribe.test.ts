// @vitest-environment node
import { describe, expect, it } from "vitest";
import { transcribe } from "./transcribe";

function fakeFetch(routes: Record<string, [number, object]>, calls: string[][]) {
  return async (url: string, init?: RequestInit) => {
    const path = url.replace("http://x", "");
    calls.push([init?.method || "GET", path]);
    const [status, body] = routes[path];
    return new Response(JSON.stringify(body), { status });
  };
}

describe("transcribe", () => {
  it("prepares the speech engine on first use, then posts the WAV", async () => {
    const calls: string[][] = [];
    const f = fakeFetch({ "/api/stt/status": [200, { status: "idle" }], "/api/stt/prepare": [200, { status: "ready" }], "/api/transcribe": [200, { text: "  hello pet " }] }, calls);
    expect(await transcribe("http://x", new ArrayBuffer(44), { fetchImpl: f })).toBe("hello pet");
    expect(calls).toEqual([["GET", "/api/stt/status"], ["POST", "/api/stt/prepare"], ["POST", "/api/transcribe"]]);
  });
  it("surfaces the gateway error when speech-to-text is unavailable", async () => {
    const f = fakeFetch({ "/api/stt/status": [200, { status: "error" }], "/api/stt/prepare": [503, { error: "whisper-server not found" }] }, []);
    await expect(transcribe("http://x", new ArrayBuffer(44), { fetchImpl: f })).rejects.toThrow("whisper-server not found");
  });
  it("reuses warmup and sends the selected language", async () => {
    const urls: string[] = [];
    const text = await transcribe("http://x", new ArrayBuffer(44), {
      language: "hi", ready: Promise.resolve(),
      fetchImpl: async (url: string) => { urls.push(url); return new Response(JSON.stringify({ text: "नमस्ते" })); },
    });
    expect(text).toBe("नमस्ते");
    expect(urls).toEqual(["http://x/api/transcribe?language=hi"]);
  });
});
