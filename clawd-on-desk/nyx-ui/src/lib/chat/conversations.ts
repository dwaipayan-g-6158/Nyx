// Saved conversations in the v3 store (contract C6). save() is the only persist
// path: it reads settings.incognito fresh and writes nothing while it is on.
// The store assigns ids on "add", so a session's local id maps to the store's id.
import type { ConvSummary, Conversation, StoredMessage, StorePort, StoreOp } from "./types";

export const MAX_MESSAGE_CHARS = 8000;
export const MAX_CONVERSATIONS = 200;

export type ConversationDraft = { id: string; title?: string; createdAt: number; messages: StoredMessage[]; localOnly?: boolean; snipped?: boolean };

function titleFor(messages: StoredMessage[]): string {
  const first = messages.find((m) => m.role === "user")?.content ?? messages[0]?.content ?? "";
  const line = first.replace(/\s+/g, " ").trim();
  return line.length > 60 ? line.slice(0, 59).trimEnd() + "…" : line || "Conversation";
}
function summary(c: Conversation): ConvSummary {
  const lastMsg = c.messages.at(-1)?.content ?? "";
  return { id: c.id, title: c.title || titleFor(c.messages), pinned: c.pinned, updatedAt: c.updatedAt, preview: lastMsg.replace(/\s+/g, " ").trim().slice(0, 80) };
}
const byPinnedThenNewest = (a: ConvSummary, b: ConvSummary) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt;

export function createConversations(o: { store: StorePort; now?: () => number; newId?: () => string }) {
  const now = o.now ?? (() => Date.now());
  const ids = new Map<string, string>();
  const resolve = (id: string) => ids.get(id) ?? id;

  async function read() {
    try { return await o.store.read(); } catch { return null; }
  }

  return {
    /** A new local id for a conversation that is not stored yet. */
    newId: () => (o.newId ? o.newId() : "local-" + now().toString(36) + "-" + Math.random().toString(36).slice(2, 8)),
    resolve,
    async list(): Promise<ConvSummary[]> {
      const doc = await read();
      return (doc?.conversations ?? []).map(summary).sort(byPinnedThenNewest);
    },
    async load(id: string): Promise<Conversation | null> {
      const doc = await read();
      return doc?.conversations.find((c) => c.id === resolve(id)) ?? null;
    },
    async save(c: ConversationDraft): Promise<boolean> {
      const doc = await read();
      if (!doc || doc.settings?.incognito) return false;
      const messages = c.messages
        .filter((m) => typeof m.content === "string" && m.content.length > 0)
        .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_MESSAGE_CHARS), at: m.at }));
      if (!messages.length) return false;
      const existing = doc.conversations.find((x) => x.id === resolve(c.id));
      const title = (c.title || existing?.title || titleFor(messages)).slice(0, 200);
      try {
        if (existing) {
          await o.store.patch([{ op: "set", collection: "conversations", id: existing.id, value: { title, messages, updatedAt: now(), ...(c.localOnly ? { localOnly: true } : {}), ...(c.snipped ? { snipped: true } : {}) } }]);
          return true;
        }
        const ops: StoreOp[] = [];
        if (doc.conversations.length >= MAX_CONVERSATIONS) {
          const victim = doc.conversations.filter((x) => !x.pinned).sort((a, b) => a.updatedAt - b.updatedAt)[0];
          if (!victim) return false;
          ops.push({ op: "remove", collection: "conversations", id: victim.id });
        }
        ops.push({ op: "add", collection: "conversations", value: { title, pinned: false, messages, ...(c.localOnly ? { localOnly: true } : {}), ...(c.snipped ? { snipped: true } : {}) } });
        const before = new Set(doc.conversations.map((x) => x.id));
        const next = await o.store.patch(ops);
        const added = next?.conversations?.find((x) => !before.has(x.id));
        if (added) ids.set(c.id, added.id);
        return true;
      } catch {
        return false;
      }
    },
    async pin(id: string, pinned: boolean): Promise<boolean> {
      const doc = await read();
      if (!doc || doc.settings?.incognito) return false;
      const target = doc.conversations.find((x) => x.id === resolve(id));
      if (!target) return false;
      try {
        await o.store.patch([{ op: "set", collection: "conversations", id: target.id, value: { pinned } }]);
        return true;
      } catch {
        return false;
      }
    },
    async remove(id: string): Promise<boolean> {
      try {
        await o.store.patch([{ op: "remove", collection: "conversations", id: resolve(id) }]);
        ids.delete(id);
        return true;
      } catch {
        return false;
      }
    },
    search(items: ConvSummary[], term: string): ConvSummary[] {
      const t = term.trim().toLowerCase();
      const hits = t ? items.filter((c) => c.title.toLowerCase().includes(t) || c.preview.toLowerCase().includes(t)) : items.slice();
      return hits.sort((a, b) => Number(b.pinned) - Number(a.pinned));
    },
  };
}
export type Conversations = ReturnType<typeof createConversations>;
