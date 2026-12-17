// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHealth } from "./health";

const json = (o: object) => new Response(JSON.stringify(o), { status: 200 });

describe("createHealth", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("maps a fetch error to offline", async () => {
    const h = createHealth({ url: "http://x", fetchImpl: async () => { throw new Error("refused"); }, ensure: async () => ({ ok: true }) });
    await h.check();
    expect(h.state().kind).toBe("offline");
    h.dispose();
  });
  it("maps a 2500 ms hang to offline", async () => {
    const h = createHealth({ url: "http://x", fetchImpl: (_u, init) => new Promise((_r, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted")))), ensure: async () => ({ ok: true }) });
    const p = h.check();
    await vi.advanceTimersByTimeAsync(2500);
    await p;
    expect(h.state().kind).toBe("offline");
    h.dispose();
  });
  it("maps alive:false to loading, startup_error to error, else online with persona", async () => {
    let body: object = { ok: true, alive: false };
    const h = createHealth({ url: "http://x", fetchImpl: async () => json(body), ensure: async () => ({ ok: true }) });
    await h.check();
    expect(h.state().kind).toBe("loading");
    body = { ok: true, alive: false, startup_error: "no model" };
    await h.check();
    expect(h.state()).toEqual({ kind: "error", detail: "no model" });
    body = { ok: true, alive: true, persona: "neko" };
    await h.check();
    expect(h.state()).toEqual({ kind: "online", persona: "neko" });
    h.dispose();
  });
  it("only start() and retry() call ensure, and subscribers hear changes", async () => {
    const ensure = vi.fn(async () => ({ ok: true }));
    const h = createHealth({ url: "http://x", fetchImpl: async () => json({ alive: true }), ensure });
    const seen: string[] = [];
    h.subscribe((s) => seen.push(s.kind));
    await h.check();
    expect(ensure).not.toHaveBeenCalled();
    await h.start();
    await h.retry();
    expect(ensure).toHaveBeenCalledTimes(2);
    expect(seen[0]).toBe("online");
    h.dispose();
  });
  it("polls every 3 s while not online and recovers", async () => {
    let up = false;
    const h = createHealth({ url: "http://x", fetchImpl: async () => { if (!up) throw new Error("down"); return json({ alive: true }); }, ensure: async () => ({ ok: true }) });
    await h.start();
    expect(h.state().kind).toBe("offline");
    up = true;
    await vi.advanceTimersByTimeAsync(3000);
    expect(h.state().kind).toBe("online");
    h.dispose();
  });
  it("reports an ensure failure as an error", async () => {
    const h = createHealth({ url: "http://x", fetchImpl: async () => { throw new Error("down"); }, ensure: async () => ({ ok: false, error: "Python missing" }) });
    await h.start();
    expect(h.state()).toEqual({ kind: "error", detail: "Python missing" });
    h.dispose();
  });
});
