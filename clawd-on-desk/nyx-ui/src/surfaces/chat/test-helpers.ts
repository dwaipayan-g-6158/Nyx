// Test helpers for the chat surface: a fake sidecar behind fetch and a bridge over a fake store.
import { act } from "@testing-library/react";
import { vi } from "vitest";
import { fakeBridge, type Answer } from "@/lib/fake-bridge";
import { createFakeStore } from "@/lib/chat/store-fake";
import type { StoreDoc, StoreOp } from "@/lib/chat/types";

const enc = new TextEncoder();
const ev = (o: object) => enc.encode("data: " + JSON.stringify(o) + "\n\n");

export function fakeSidecar(o: { up?: boolean; persona?: string } = {}) {
  let up = o.up ?? true;
  let persona = o.persona ?? "default";
  let auto: string[] | null = ["Hello", " there."];
  const chats: { messages: { role: string; content: string }[]; system?: string }[] = [];
  /** The X-Nyx-Token header of each streamed chat request, null when it had none. */
  const chatTokens: (string | null)[] = [];
  let lead: object[] = [];
  const streams: { push(t: string): void; end(): void }[] = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (!up) throw new TypeError("Failed to fetch");
    if (url.endsWith("/api/health")) return new Response(JSON.stringify({ alive: true, persona }));
    if (url.endsWith("/api/recall")) return new Response("{}", { status: 503 });
    if (url.endsWith("/api/chat")) {
      const body = JSON.parse(String(init?.body));
      if (!body.stream) return new Response(JSON.stringify({ content: "NONE" }));
      chats.push(body);
      chatTokens.push(new Headers(init?.headers).get("X-Nyx-Token"));
      let ctrl!: ReadableStreamDefaultController<Uint8Array>;
      const stream = new ReadableStream<Uint8Array>({ start(c) { ctrl = c; } });
      const s = {
        push: (t: string) => { try { ctrl.enqueue(ev({ event: "delta", content: t })); } catch { /* cancelled */ } },
        end: () => { try { ctrl.close(); } catch { /* cancelled */ } },
      };
      streams.push(s);
      for (const e of lead) ctrl.enqueue(ev(e));
      if (auto) { for (const t of auto) s.push(t); s.end(); }
      return new Response(stream);
    }
    return new Response("{}", { status: 404 });
  });
  return {
    fetch: fetchMock,
    chats,
    chatTokens,
    streams,
    /** Events the next streamed replies open with (the gateway's start and engine events). */
    lead(events: object[]) { lead = events; },
    up() { up = true; },
    down() { up = false; },
    setPersona(p: string) { persona = p; },
    manual() { auto = null; },
  };
}

export function chatBridge(o: { answers?: Record<string, Answer>; init?: (d: StoreDoc) => void } = {}) {
  const store = createFakeStore(o.init);
  const bridge = fakeBridge({
    "app.getInfo": { version: "1.0.0", platform: "win32", sidecarUrl: "http://sidecar.test", surface: "chat" },
    "store.read": () => store.read(),
    "store.patch": (ops: unknown) => store.patch(ops as StoreOp[]),
    "chat.takeIntent": null,
    "chat.getParams": {},
    "chat.getI18n": null,
    "chat.ensureSidecar": { ok: true },
    "chat.setMode": { width: 560, height: 620 },
    "chat.hold": undefined,
    "personality.getInstructions": "",
    "memory.recallCandidates": [],
    "memory.observe": [],
    "tasks.list": [],
    ...o.answers,
  });
  return { bridge, store };
}

/** Lets promises settle and, with fake timers, advances the clock. */
export async function tick(ms = 0) {
  await act(async () => {
    if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(ms);
    else await new Promise((r) => setTimeout(r, ms));
  });
  await act(async () => { await Promise.resolve(); });
}
