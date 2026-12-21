// @vitest-environment node
// The page's session against the host's real snip store (src/nyx-snip-store.js) and real store operations: the object the
// session saves is the object the store accepts, and what it loads is what the session restores. Nothing is faked between them.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createConversations } from "./conversations";
import type { ChatPorts } from "./ports";
import { createSession } from "./session";
import { createFakeStore } from "./store-fake";

const require = createRequire(import.meta.url);
const { createSnipStore, liveConversationIds, SNIP_TTL_MS } = require("../../../../src/nyx-snip-store.js") as {
  createSnipStore(o: Record<string, unknown>): { save(id: string, s: unknown): boolean; load(id: string): unknown; remove(id: string): boolean };
  liveConversationIds(s: { read(): unknown }): () => Set<string>;
  SNIP_TTL_MS: number;
};

const safeStorage = { isEncryptionAvailable: () => true, getSelectedStorageBackend: () => "dpapi", encryptString: (s: string) => Buffer.from("E:" + s), decryptString: (b: Buffer) => b.toString().slice(2) };
const enc = new TextEncoder();
const TOKEN = "0123456789abcdef0123456789abcdef";
// What the host's nyx-snip.js hands the page: a data-URL thumbnail and a PNG with its size.
const SNIP = {
  text: "Quarterly Sales Review\nRevenue grew 12 percent",
  thumb: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==",
  image: { mediaType: "image/png" as const, data: "iVBORw0KGgo=", width: 40, height: 20 },
};

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });

function rig() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-roundtrip-"));
  dirs.push(dir);
  const clock = { at: Date.now() };
  const store = createFakeStore();
  const snips = createSnipStore({ dir: path.join(dir, "nyx-snips"), safeStorage, windows: false, now: () => clock.at, liveIds: liveConversationIds({ read: () => store.doc }) });
  const bodies: { messages: { role: string; content: string; images?: unknown }[] }[] = [];
  const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    return new Response(new ReadableStream<Uint8Array>({ start(c) { c.enqueue(enc.encode('data: {"event":"delta","content":"ok"}\n\n')); c.close(); } }));
  });
  let active: { id: string; at: number } | null = null;
  const chat = {
    getParams: async () => ({}),
    // The host's IPC hands the handler a payload and returns JSON: the same round trip, without Electron.
    snipSave: async (id: string, snip: unknown) => { snips.save(id, JSON.parse(JSON.stringify(snip))); },
    snipLoad: async (id: string) => JSON.parse(JSON.stringify(snips.load(id))),
    snipRemove: async (id: string) => { snips.remove(id); },
    setActive: async (id: string | null) => { active = id ? { id, at: clock.at } : null; },
    getActive: async () => active,
  };
  const ports = { chat, store, tasks: {}, memory: { recallCandidates: async () => [], add: async () => ({}), observe: async () => [] }, mood: { set: async () => {}, level: async () => {} }, personality: { getInstructions: async () => "" } } as unknown as ChatPorts;
  const conversations = createConversations({ store, now: () => clock.at });
  const session = () => createSession({ ports, url: "http://x", conversations, fetchImpl, now: () => clock.at, getToken: async () => TOKEN });
  const files = () => (fs.existsSync(path.join(dir, "nyx-snips")) ? fs.readdirSync(path.join(dir, "nyx-snips")) : []);
  return { clock, store, snips, bodies, session, files, dir };
}

describe("a snip through the real snip store", () => {
  it("is saved when the first reply is, and a later window restores the chip and sends the picture again", async () => {
    const r = rig();
    const first = r.session();
    first.attachSnip(SNIP);
    await first.send("what does this mean?");
    const id = r.store.doc.conversations[0].id;
    expect(r.files()).toEqual([id + ".dat"]);
    expect(fs.readFileSync(path.join(r.dir, "nyx-snips", id + ".dat"), "utf8")).not.toContain("Quarterly Sales Review");

    const later = r.session();
    expect(await later.resumeRecent(30 * 60_000)).toBe(true);
    expect(later.getState().snipThumb).toBe(SNIP.thumb);
    await later.send("and the second quarter?");
    const asked = r.bodies.at(-1)!.messages.at(-1)!;
    expect(asked.content).toContain("Quarterly Sales Review");
    expect(asked.images).toEqual([{ media_type: "image/png", data: SNIP.image.data }]);
  });

  it("a second conversation's snip does not sweep the first one's: the page and the sweep agree on the id", async () => {
    const r = rig();
    const a = r.session();
    a.attachSnip(SNIP);
    await a.send("first chat");
    const b = r.session();
    b.attachSnip({ ...SNIP, text: "Another screen" });
    await b.send("second chat");
    const ids = r.store.doc.conversations.map((c) => c.id).sort();
    expect(ids).toHaveLength(2);
    expect(r.files()).toEqual(ids.map((i) => i + ".dat"));
    expect(await a.openConversation(r.store.doc.conversations.find((c) => c.title === "first chat")!.id)).toBe(true);
    expect(a.getState().snipThumb).toBe(SNIP.thumb);
  });

  it("is gone three days after it was taken, and the conversation opens without it", async () => {
    const r = rig();
    const s = r.session();
    s.attachSnip(SNIP);
    await s.send("what does this mean?");
    const id = r.store.doc.conversations[0].id;
    r.clock.at += SNIP_TTL_MS + 1000;
    const later = r.session();
    expect(await later.openConversation(id)).toBe(true);
    expect(later.getState().snipThumb).toBeNull();
    expect(r.files()).toEqual([]);
  });

  it("removing the chip and deleting the chat remove the file", async () => {
    const r = rig();
    const s = r.session();
    s.attachSnip(SNIP);
    await s.send("what does this mean?");
    expect(r.files()).toHaveLength(1);
    s.detach();
    await vi.waitFor(() => expect(r.files()).toEqual([]));
    s.attachSnip(SNIP);
    await s.send("again");
    expect(r.files()).toHaveLength(1);
    expect(await s.deleteOpen()).toBe(true);
    await vi.waitFor(() => expect(r.files()).toEqual([]));
  });

  it("a screen of text far longer than the store's cap is still kept, cut", async () => {
    const r = rig();
    const s = r.session();
    s.attachSnip({ ...SNIP, text: "const answer = 42;\n".repeat(3000) });
    await s.send("explain");
    const later = r.session();
    expect(await later.resumeRecent(30 * 60_000)).toBe(true);
    expect(later.getState().snipThumb).toBe(SNIP.thumb);
  });
});
