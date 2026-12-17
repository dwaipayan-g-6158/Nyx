// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createConversations } from "./conversations";
import { createFakeStore } from "./store-fake";

let n = 0;
const make = (store: ReturnType<typeof createFakeStore>) => createConversations({ store, now: store.now, newId: () => "local-" + ++n });
const msg = (role: "user" | "assistant", content: string, at = 1) => ({ role, content, at });

describe("createConversations", () => {
  it("adds a new conversation, then updates it by the store's id", async () => {
    const store = createFakeStore();
    const conv = make(store);
    expect(await conv.save({ id: "local-a", createdAt: 1, messages: [msg("user", "Plan my week please"), msg("assistant", "Sure")] })).toBe(true);
    expect(store.doc.conversations).toHaveLength(1);
    const storeId = store.doc.conversations[0].id;
    expect(conv.resolve("local-a")).toBe(storeId);
    expect(store.doc.conversations[0].title).toBe("Plan my week please");
    expect(await conv.save({ id: "local-a", createdAt: 1, messages: [msg("user", "Plan my week please"), msg("assistant", "Sure"), msg("user", "More")] })).toBe(true);
    expect(store.doc.conversations).toHaveLength(1);
    expect(store.doc.conversations[0].messages).toHaveLength(3);
    expect((await conv.load("local-a"))?.messages).toHaveLength(3);
    expect(store.patch).toHaveBeenCalledTimes(2);
  });
  it("returns false with no patch while incognito, and pin respects it too", async () => {
    const store = createFakeStore((d) => { d.settings.incognito = true; });
    const conv = make(store);
    expect(await conv.save({ id: "x", createdAt: 1, messages: [msg("user", "hi")] })).toBe(false);
    expect(await conv.pin("x", true)).toBe(false);
    expect(store.patch).not.toHaveBeenCalled();
  });
  it("cuts messages at 8,000 characters", async () => {
    const store = createFakeStore();
    await make(store).save({ id: "a", createdAt: 1, messages: [msg("user", "q"), msg("assistant", "r".repeat(8100))] });
    expect(store.doc.conversations[0].messages[1].content).toHaveLength(8000);
  });
  it("the 201st conversation drops the oldest unpinned in the same patch", async () => {
    const store = createFakeStore((d) => {
      for (let i = 0; i < 200; i++) d.conversations.push({ id: "c" + i, title: "t" + i, pinned: i === 0, createdAt: i + 1, updatedAt: i + 1, messages: [] });
    });
    const conv = make(store);
    expect(await conv.save({ id: "new", createdAt: 1, messages: [msg("user", "hello")] })).toBe(true);
    expect(store.patch).toHaveBeenCalledTimes(1);
    const ids = store.doc.conversations.map((c) => c.id);
    expect(ids).toHaveLength(200);
    expect(ids).toContain("c0");
    expect(ids).not.toContain("c1");
  });
  it("lists and searches case-insensitively with pinned first", async () => {
    const store = createFakeStore((d) => {
      d.conversations.push({ id: "a", title: "Tea notes", pinned: false, createdAt: 1, updatedAt: 5, messages: [msg("user", "green TEA")] });
      d.conversations.push({ id: "b", title: "Budget", pinned: true, createdAt: 1, updatedAt: 2, messages: [msg("user", "tea money")] });
      d.conversations.push({ id: "c", title: "Code", pinned: false, createdAt: 1, updatedAt: 9, messages: [msg("user", "rust")] });
    });
    const conv = make(store);
    const items = await conv.list();
    expect(items.map((c) => c.id)).toEqual(["b", "c", "a"]);
    expect(items[0].preview).toBe("tea money");
    expect(conv.search(items, "TEA").map((c) => c.id)).toEqual(["b", "a"]);
    expect(await conv.pin("a", true)).toBe(true);
    expect(store.doc.conversations.find((c) => c.id === "a")?.pinned).toBe(true);
    await conv.remove("c");
    expect(store.doc.conversations.map((c) => c.id)).toEqual(["a", "b"]);
  });
});
