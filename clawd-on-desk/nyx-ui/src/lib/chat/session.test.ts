// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Commands } from "./commands";
import { createConversations } from "./conversations";
import type { ChatPorts } from "./ports";
import { createMoodDriver } from "./mood";
import { estimateTokens } from "./context";
import { createSession, INCOGNITO_REMEMBER, REMEMBER_FAILED, sessionSubmit, voiceMaySend, type SessionState } from "./session";
import { snipTurn } from "./snip";
import { createSpeaker } from "./speaker";
import { createVoiceLoop, NO_SPEECH_MS } from "./voice-loop";
import { createFakeStore } from "./store-fake";
import type { ChatParams, Mood, StoreDoc, StoreOp } from "./types";

const enc = new TextEncoder();
const ev = (o: object) => enc.encode("data: " + JSON.stringify(o) + "\n\n");

/** A sidecar whose replies the test drives chunk by chunk. */
function sidecar() {
  const requests: { messages: { role: string; content: string; images?: { media_type: string; data: string }[] }[]; system: string }[] = [];
  const tokens: (string | null)[] = [];
  let lead: object[] = [];
  const replies: { push(t: string): void; end(): void; fail(m: string): void }[] = [];
  let auto: string[] | null = ["Hello", " there."];
  const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/api/recall")) return new Response(JSON.stringify({ indices: [] }));
    const body = JSON.parse(String(init?.body));
    requests.push(body);
    tokens.push(new Headers(init?.headers).get("X-Nyx-Token"));
    let ctrl!: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({ start(c) { ctrl = c; } });
    const r = {
      push: (t: string) => { try { ctrl.enqueue(ev({ event: "delta", content: t })); } catch { /* cancelled */ } },
      end: () => { try { ctrl.close(); } catch { /* cancelled */ } },
      fail: (m: string) => { try { ctrl.enqueue(ev({ event: "error", message: m })); } catch { /* cancelled */ } },
    };
    replies.push(r);
    for (const e of lead) ctrl.enqueue(ev(e));
    if (auto) { for (const t of auto) r.push(t); r.end(); }
    return new Response(stream);
  });
  return { fetchImpl, requests, tokens, replies, manual() { auto = null; }, reply: (parts: string[]) => { auto = parts; }, lead: (events: object[]) => { lead = events; } };
}

function setup(o: { incognito?: boolean; init?: (d: StoreDoc) => void; memory?: Partial<ChatPorts["memory"]>; params?: ChatParams; instructions?: string; getToken?: () => Promise<string>; commands?: Commands } = {}) {
  const store = createFakeStore((d) => { d.settings.incognito = !!o.incognito; o.init?.(d); });
  const side = sidecar();
  const moods: Mood[] = [];
  const memory = {
    recallCandidates: vi.fn(async () => ["n1"]),
    add: vi.fn(async () => ({})),
    observe: vi.fn(async () => []),
    ...o.memory,
  };
  const snips = new Map<string, unknown>();
  const active: { id: string | null; at: number } = { id: null, at: 0 };
  const chat = {
    getParams: async () => o.params ?? {},
    snipSave: vi.fn(async (id: string, snip: unknown) => { snips.set(id, snip); }),
    snipLoad: vi.fn(async (id: string) => snips.get(id) ?? null),
    snipRemove: vi.fn(async (id: string) => { snips.delete(id); }),
    setActive: vi.fn(async (id: string | null) => { active.id = id; active.at = store.now(); }),
    getActive: vi.fn(async () => (active.id ? { id: active.id, at: active.at } : null)),
  };
  const ports = {
    chat,
    store,
    tasks: {},
    memory,
    mood: { set: async () => {}, level: async () => {} },
    personality: { getInstructions: vi.fn(async () => o.instructions ?? "Be kind.") },
  } as unknown as ChatPorts;
  let id = 0;
  const conv = createConversations({ store, now: store.now, newId: () => "local-" + ++id });
  const speaker = { stream: vi.fn(() => () => {}), speak: vi.fn(async () => true), stop: vi.fn() };
  const mood = { set: (m: Mood) => moods.push(m), level: () => {}, done: (ok: boolean) => moods.push(ok ? "success" : "error") };
  const s = createSession({ ports, url: "http://x", conversations: conv, speaker, mood, commands: o.commands ?? null, fetchImpl: side.fetchImpl, now: store.now, getToken: o.getToken });
  const last = () => s.getState().messages.at(-1)!;
  const lastAssistantId = () => [...s.getState().messages].reverse().find((m) => m.role === "assistant")!.id;
  return { store, side, moods, memory, ports, conv, speaker, s, last, lastAssistantId, chat, snips, active };
}

describe("createSession", () => {
  it("a completed turn streams, stores once and observes once", async () => {
    const { s, store, memory, side, moods, last } = setup();
    await s.send("hi");
    expect(last()).toMatchObject({ role: "assistant", content: "Hello there." });
    expect(s.getState().phase).toBe("idle");
    expect(store.patch).toHaveBeenCalledTimes(1);
    expect(store.doc.conversations[0].messages.map((m) => m.content)).toEqual(["hi", "Hello there."]);
    expect(memory.observe).toHaveBeenCalledTimes(1);
    expect(memory.observe).toHaveBeenCalledWith({ turns: [{ role: "user", content: "hi" }, { role: "assistant", content: "Hello there." }] });
    expect(side.requests[0].system).toContain("Be kind.");
    expect(side.requests[0].system).toContain("n1");
    expect(moods).toEqual(["thinking", "success"]);
  });

  it("incognito: a full turn, regenerate, pin and remember make zero store.patch calls", async () => {
    const { s, store, memory, conv, lastAssistantId, last } = setup({ incognito: true });
    await s.send("hi"); await s.regenerate(lastAssistantId()); await conv.pin("c1", true); await s.send("Remember that I like tea");
    expect(store.patch).not.toHaveBeenCalled(); expect(memory.add).not.toHaveBeenCalled(); expect(memory.observe).not.toHaveBeenCalled();
    expect(last().content).toBe(INCOGNITO_REMEMBER);
    expect(s.getState().incognito).toBe(true);
  });

  it("stop mid-stream keeps the partial reply flagged stopped, stores it once and ignores a late chunk", async () => {
    const { s, store, side, memory, last } = setup();
    side.manual();
    const sending = s.send("hi");
    await vi.waitFor(() => expect(side.replies).toHaveLength(1));
    side.replies[0].push("Hel");
    await vi.waitFor(() => expect(last().content).toBe("Hel"));
    await s.stop();
    side.replies[0].push("lo");
    await sending;
    await new Promise((r) => setTimeout(r, 10));
    expect(last()).toMatchObject({ role: "assistant", content: "Hel", stopped: true });
    expect(store.patch).toHaveBeenCalledTimes(1);
    expect(store.doc.conversations[0].messages.at(-1)?.content).toBe("Hel");
    expect(memory.observe).not.toHaveBeenCalled();
    expect(s.getState().phase).toBe("idle");
  });

  it("a mid-conversation incognito toggle stops all later saves of that conversation", async () => {
    const { s, store } = setup();
    await s.send("normal");
    expect(store.patch).toHaveBeenCalledTimes(1);
    store.doc.settings.incognito = true;
    await s.send("secret");
    store.doc.settings.incognito = false;
    await s.send("after");
    expect(store.patch).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(store.doc)).not.toContain("secret");
  });

  it("a stopped or failed turn never reaches the model: roles alternate", async () => {
    const { s, side } = setup();
    side.manual();
    const first = s.send("one");
    await vi.waitFor(() => expect(side.replies).toHaveLength(1));
    side.replies[0].push("Par");
    await vi.waitFor(() => expect(s.getState().phase).toBe("streaming"));
    await s.stop();
    await first;
    const second = s.send("two");
    await vi.waitFor(() => expect(side.replies).toHaveLength(2));
    side.replies[1].fail("boom");
    await second;
    side.reply(["ok"]);
    expect(await s.send("three")).toBe(true);
    expect(side.requests[2].messages).toEqual([{ role: "user", content: "three" }]);
  });

  it("stop while thinking drops the orphan user turn", async () => {
    const { s, side, store } = setup();
    side.manual();
    const sending = s.send("hi");
    await vi.waitFor(() => expect(side.replies).toHaveLength(1));
    await s.stop();
    await sending;
    expect(s.getState().messages).toEqual([]);
    expect(store.patch).not.toHaveBeenCalled();
  });

  it("stop while a reply streams and a note has landed flags the reply, not the note, and the next turn starts clean", async () => {
    const { s, side } = setup();
    side.manual();
    const first = s.send("one");
    await vi.waitFor(() => expect(side.replies).toHaveLength(1));
    side.replies[0].push("Par");
    await vi.waitFor(() => expect(s.getState().phase).toBe("streaming"));
    s.say("Reminder: call Rahul");
    await s.stop();
    await first;
    const [, partial, note] = s.getState().messages;
    expect(partial).toMatchObject({ role: "assistant", content: "Par", stopped: true });
    expect(note).toMatchObject({ content: "Reminder: call Rahul", note: true });
    expect(note.stopped).toBeUndefined();
    side.reply(["ok"]);
    expect(await s.send("two")).toBe(true);
    expect(side.requests[1].messages).toEqual([{ role: "user", content: "two" }]);
  });

  it("stop while thinking drops the orphan user turn even with a note after it", async () => {
    const { s, side, store } = setup();
    side.manual();
    const sending = s.send("hi");
    await vi.waitFor(() => expect(side.replies).toHaveLength(1));
    s.say("Reminder: call Rahul");
    await s.stop();
    await sending;
    expect(s.getState().messages.map((m) => m.content)).toEqual(["Reminder: call Rahul"]);
    expect(store.patch).not.toHaveBeenCalled();
  });

  it("stores an 8,100-character reply as 8,000, one patch per completed turn", async () => {
    const { s, store, side } = setup();
    side.reply(["r".repeat(8100)]);
    await s.send("one");
    side.reply(["ok"]);
    await s.send("two");
    expect(store.patch).toHaveBeenCalledTimes(2);
    expect(store.doc.conversations).toHaveLength(1);
    expect(store.doc.conversations[0].messages[1].content).toHaveLength(8000);
    expect(store.doc.conversations[0].messages).toHaveLength(4);
  });

  it("a conversation begun under incognito is never stored after it is switched off", async () => {
    const { s, store } = setup({ incognito: true });
    await s.send("secret");
    store.doc.settings.incognito = false;
    await s.send("still secret");
    expect(store.patch).not.toHaveBeenCalled();
    s.newConversation();
    await s.send("public");
    expect(store.patch).toHaveBeenCalledTimes(1);
    expect(store.doc.conversations[0].messages[0].content).toBe("public");
  });

  it("regenerate during streaming aborts first and leaves one assistant message", async () => {
    const { s, side, lastAssistantId, last } = setup();
    side.manual();
    const sending = s.send("hi");
    await vi.waitFor(() => expect(side.replies).toHaveLength(1));
    side.replies[0].push("Par");
    await vi.waitFor(() => expect(last().content).toBe("Par"));
    side.reply(["Fresh."]);
    await s.regenerate(lastAssistantId());
    await sending;
    const msgs = s.getState().messages;
    expect(msgs.filter((m) => m.role === "assistant")).toHaveLength(1);
    expect(last()).toMatchObject({ content: "Fresh." });
    expect(last().stopped).toBeUndefined();
    expect(side.requests[1].messages.at(-1)).toEqual({ role: "user", content: "hi" });
  });

  it('"Remember that I like tea" saves a note with mood remembering', async () => {
    const { s, memory, moods, last } = setup();
    await s.send("Remember that I like tea");
    expect(memory.add).toHaveBeenCalledWith({ text: "I like tea", category: "general" });
    expect(moods[0]).toBe("remembering");
    expect(last().role).toBe("assistant");
    const failing = setup({ memory: { add: vi.fn(async () => { throw new Error("full"); }) } });
    await failing.s.send("remember I like tea");
    expect(failing.last().content).toBe(REMEMBER_FAILED);
  });

  it("a rejecting recallCandidates, observe or personality never fails the turn", async () => {
    const { s, last, ports } = setup({ memory: { recallCandidates: vi.fn(async () => { throw new Error("No handler"); }), observe: vi.fn(async () => { throw new Error("No handler"); }) } });
    (ports.personality.getInstructions as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("No handler"));
    await s.send("hi");
    await new Promise((r) => setTimeout(r, 0));
    expect(last().content).toBe("Hello there.");
    expect(s.getState().error).toBeNull();
  });

  it("with recall on, a new conversation is seeded with the last 12 messages of the latest other one", async () => {
    const older = Array.from({ length: 20 }, (_, i) => ({ role: (i % 2 ? "assistant" : "user") as "user" | "assistant", content: "old" + i, at: 1 }));
    const { s, side, store } = setup({ init: (d) => {
      d.settings.recall = true;
      d.conversations.push({ id: "prev", title: "Prev", pinned: false, createdAt: 1, updatedAt: 9, messages: older });
      d.conversations.push({ id: "older", title: "Older", pinned: false, createdAt: 1, updatedAt: 2, messages: [{ role: "user", content: "ancient", at: 1 }] });
    } });
    await s.send("hello again");
    const sent = side.requests[0].messages.map((m) => m.content);
    expect(sent.slice(0, 12)).toEqual(older.slice(-12).map((m) => m.content));
    expect(sent.at(-1)).toBe("hello again");
    expect(s.getState().messages).toHaveLength(2);
    expect(store.doc.conversations.find((c) => c.id !== "prev" && c.id !== "older")?.messages).toHaveLength(2);
  });

  it("answers from an attached text with quotes and no model call", async () => {
    const { s, side, last } = setup();
    expect(s.attach("Build report\nDuration: 42 seconds", "snip")).toBe(2);
    expect(s.getState().attached).toBe(2);
    await s.send("What is the duration?");
    expect(side.requests).toHaveLength(0);
    expect(last().content).toBe("“Duration: 42 seconds”\nScreenshot · line 2");
    expect(s.getState().attached).toBe(0);
  });

  it("runDocument summarizes a long text in chunks then merges, with mood reading", async () => {
    const { s, side, moods, last } = setup();
    side.reply(["Part summary."]);
    await s.runDocument({ name: "notes.md", text: "word ".repeat(2400), action: "summarize" });
    expect(side.requests).toHaveLength(4);
    expect(side.requests[3].messages[0].content).toContain("Part summary.");
    expect(moods[0]).toBe("reading");
    expect(last().content).toContain("Part summary.");
    expect(s.getState().messages[0]).toMatchObject({ role: "user", content: "Summarize notes.md" });
  });

  it("runDocument on a spreadsheet sends the computed statistics, and ask attaches", async () => {
    const { s, side } = setup();
    await s.runDocument({ name: "costs.csv", text: "Item,Cost\nA,10\nB,32", action: "extract" });
    expect(side.requests[0].messages[0].content).toContain("Cost: count 2, sum 42, min 10, max 32, mean 21");
    await s.runDocument({ name: "policy.txt", text: "Lunch limit: $20.", action: "ask" });
    expect(s.getState().attached).toBe(1);
  });

  it("an image's text: Extract text answers with the recognised text and no model call, Ask quotes it as a screenshot", async () => {
    const { s, side, last, store } = setup();
    await s.runDocument({ name: "invoice.png", text: "Invoice 42\nTotal 10", action: "extract" });
    expect(side.requests).toHaveLength(0);
    expect(s.getState().messages[0]).toMatchObject({ role: "user", content: "Extract text from invoice.png" });
    // In a code fence, so Markdown keeps the lines as Windows OCR read them.
    expect(last()).toMatchObject({ role: "assistant", content: "```\nInvoice 42\nTotal 10\n```" });
    expect(s.getState().phase).toBe("idle");
    expect(store.doc.conversations[0].messages.map((m) => m.content)).toEqual(["Extract text from invoice.png", "```\nInvoice 42\nTotal 10\n```"]);
    await s.runDocument({ name: "invoice.png", text: "Invoice 42\nTotal 10", action: "ask" });
    expect(s.getState().attached).toBe(2);
    await s.send("What is the total?");
    expect(side.requests).toHaveLength(0);
    expect(last().content).toBe("“Total 10”\nScreenshot · line 2");
  });

  it("an image's text is cut at 8,000 characters in Extract text and says so", async () => {
    const { s, last } = setup();
    await s.runDocument({ name: "scan.JPG", text: "w".repeat(9000), action: "extract" });
    expect(last().content.startsWith("```\n" + "w".repeat(8000) + "\n```")).toBe(true);
    expect(last().content).not.toContain("w".repeat(8001));
    expect(last().content).toContain("first 8,000 characters");
  });

  it("an image's text that holds backticks cannot close its own fence", async () => {
    const { s, last } = setup();
    await s.runDocument({ name: "code.png", text: "run ```ls``` now", action: "extract" });
    expect(last().content).toBe("````\nrun ```ls``` now\n````");
  });

  it("an image's text is translated by the model like any text", async () => {
    const { s, side } = setup();
    await s.runDocument({ name: "menu.bmp", text: "Bonjour", action: "translate" });
    expect(side.requests).toHaveLength(1);
    expect(side.requests[0].messages[0].content).toContain("Bonjour");
    expect(s.getState().messages[0].content).toBe("Translate menu.bmp");
  });

  it("a document or literal reply is marked non-regenerable, and regenerate refuses it instead of resending the label alone", async () => {
    const { s, side } = setup();
    const flagged = () => s.getState().messages.filter((m) => m.role === "assistant");
    // A model reply to a typed question stays regenerable.
    await s.send("hi");
    expect(flagged()[0].canRegenerate).toBeUndefined();
    // Literal replies: Remember, an answer quoted from an attached text, the plain text of a picture.
    await s.send("Remember that I like tea");
    s.attach("Build report\nDuration: 42 seconds", "file");
    await s.send("What is the duration?");
    await s.runDocument({ name: "invoice.png", text: "Invoice 42", action: "extract" });
    // The read-and-attach note, and a streamed summary of a document.
    await s.runDocument({ name: "policy.txt", text: "Lunch limit: $20.", action: "ask" });
    await s.runDocument({ name: "notes.md", text: "short note", action: "summarize" });
    const replies = flagged();
    expect(replies.map((m) => m.canRegenerate)).toEqual([undefined, false, false, false, false, false]);

    const before = side.requests.length;
    const messages = s.getState().messages;
    for (const m of replies.slice(1)) expect(await s.regenerate(m.id)).toBe(false);
    expect(side.requests).toHaveLength(before);
    expect(s.getState().messages).toEqual(messages);
    expect(s.getState().phase).toBe("idle");
    // The regenerable one still works and resends its own question.
    expect(await s.regenerate(replies[0].id)).toBe(true);
    expect(side.requests.at(-1)?.messages.at(-1)).toEqual({ role: "user", content: "hi" });
  });

  it("resetContext keeps the thread on screen but sends the model only what comes after it", async () => {
    const { s, side } = setup();
    await s.send("first question");
    s.resetContext();
    expect(s.getState().messages).toHaveLength(2);
    await s.send("second question");
    expect(side.requests[1].messages).toEqual([{ role: "user", content: "second question" }]);
    expect(s.getState().messages).toHaveLength(4);
  });

  it("say adds a flagged assistant message", () => {
    const { s, last, store, moods, speaker } = setup();
    s.say("Reminder: call Rahul");
    expect(last()).toMatchObject({ role: "assistant", content: "Reminder: call Rahul", canRegenerate: false, note: true });
    expect(s.getState().phase).toBe("idle");
    s.say("x".repeat(600));
    expect(last().content).toHaveLength(500);
    expect(store.patch).not.toHaveBeenCalled();
    expect(moods).toEqual([]);
    expect(speaker.speak).not.toHaveBeenCalled();
  });

  it("a note is not in the turns sent to the model", async () => {
    const { s, side } = setup();
    s.say("Reminder: call Rahul");
    await s.send("hi");
    expect(side.requests[0].messages).toEqual([{ role: "user", content: "hi" }]);
    expect(JSON.stringify(side.requests[0])).not.toContain("Rahul");
  });

  it("a note between a failed turn and the next one is not taken for the reply", async () => {
    const { s, side } = setup();
    side.manual();
    const first = s.send("one");
    await vi.waitFor(() => expect(side.replies).toHaveLength(1));
    s.say("Reminder: call Rahul");
    side.replies[0].fail("boom");
    await first;
    side.reply(["ok"]);
    expect(await s.send("two")).toBe(true);
    expect(side.requests[1].messages).toEqual([{ role: "user", content: "two" }]);
  });

  it("a note is not saved", async () => {
    const { s, store } = setup();
    s.say("Reminder: call Rahul");
    await s.send("hi");
    expect(store.doc.conversations[0].messages.map((m) => m.content)).toEqual(["hi", "Hello there."]);
    expect(JSON.stringify(store.patch.mock.calls)).not.toContain("Rahul");
    expect(s.getState().messages.map((m) => m.content)).toEqual(["Reminder: call Rahul", "hi", "Hello there."]);
  });

  it("opens a stored conversation and continues it", async () => {
    const { s, store, side } = setup({ init: (d) => {
      d.conversations.push({ id: "c9", title: "T", pinned: false, createdAt: 1, updatedAt: 1, messages: [{ role: "user", content: "earlier", at: 5 }, { role: "assistant", content: "yes", at: 6 }] });
    } });
    expect(await s.openConversation("c9")).toBe(true);
    expect(s.getState().messages.map((m) => m.id)).toEqual(["5-0", "6-1"]);
    await s.send("next");
    expect(side.requests[0].messages.map((m) => m.content)).toEqual(["earlier", "yes", "next"]);
    expect(store.doc.conversations).toHaveLength(1);
    expect(store.doc.conversations[0].messages).toHaveLength(4);
  });

  it("a model error keeps the turn and reports it", async () => {
    const { s, side, moods } = setup();
    side.manual();
    const sending = s.send("hi");
    await vi.waitFor(() => expect(side.replies).toHaveLength(1));
    side.replies[0].fail("boom");
    await sending;
    expect(s.getState().error).toBe("Reply interrupted: boom");
    expect(s.getState().phase).toBe("idle");
    expect(moods.at(-1)).toBe("error");
  });

  it("an error after partial text keeps the text, the engine and the error message", async () => {
    const { s, side, last } = setup();
    side.lead([{ event: "start", engine: "claude", model: "claude-sonnet-5-5" }]);
    side.manual();
    const sending = s.send("hi");
    await vi.waitFor(() => expect(side.replies).toHaveLength(1));
    side.replies[0].push("Half an ans");
    await vi.waitFor(() => expect(last().content).toBe("Half an ans"));
    side.replies[0].fail("Claude stopped answering");
    await sending;
    expect(last()).toMatchObject({ role: "assistant", content: "Half an ans", stopped: true });
    expect(s.getState().error).toBe("Reply interrupted: Claude stopped answering");
    expect(s.getState().engine).toEqual({ engine: "claude", model: "claude-sonnet-5-5" });
  });
});

describe("the engine that answered", () => {
  it("is null before any reply and stays null for a gateway that names no engine", async () => {
    const { s } = setup();
    expect(s.getState().engine).toBeNull();
    await s.send("hi");
    expect(s.getState().engine).toBeNull();
  });

  it("follows the engine events of a reply, one state per event", async () => {
    const { s, side } = setup();
    side.lead([{ event: "start", engine: "claude", model: "claude-sonnet-5-5" }, { event: "engine", engine: "local", fallback: "timeout" }]);
    const seen: unknown[] = [];
    s.subscribe((st) => { if (st.engine && seen.at(-1) !== st.engine) seen.push(st.engine); });
    await s.send("hi");
    expect(seen).toEqual([{ engine: "claude", model: "claude-sonnet-5-5" }, { engine: "local", fallback: "timeout" }]);
    expect(s.getState().engine).toEqual({ engine: "local", fallback: "timeout" });
  });

  it("a later reply replaces it", async () => {
    const { s, side } = setup();
    side.lead([{ event: "start", engine: "claude", model: "claude-opus-5-5" }]);
    await s.send("one");
    side.lead([{ event: "start", engine: "local" }]);
    await s.send("two");
    expect(s.getState().engine).toEqual({ engine: "local" });
  });

  const SONNET = { engine: "claude", model: "claude-sonnet-5-5" };

  it("a reply that did not come from the model clears it: remember, a command, an attached source, a dropped file", async () => {
    const commands = { tryHandle: async (t: string) => (t === "use the base model" ? { ok: true, text: "Back to the base model." } : null) } as unknown as Commands;
    const { s, side } = setup({ commands });
    side.lead([{ event: "start", ...SONNET }]);
    const answered = async (text: string) => { await s.send(text); expect(s.getState().engine).toEqual(SONNET); };
    await answered("hi");
    await s.send("Remember that I like tea");
    expect(s.getState().engine).toBeNull();
    await answered("hi again");
    await s.send("use the base model");
    expect(s.getState().engine).toBeNull();
    await answered("and again");
    s.attach("Lunch limit: $20.", "snip");
    await s.send("What is the lunch limit?");
    expect(s.getState().engine).toBeNull();
    await answered("once more");
    await s.runDocument({ name: "invoice.png", text: "Invoice 42", action: "extract" });
    expect(s.getState().engine).toBeNull();
    await answered("one more");
    await s.runDocument({ name: "policy.txt", text: "Lunch limit: $20.", action: "ask" });
    expect(s.getState().engine).toBeNull();
  });

  it("a turn that fails before its start event clears it, and so does a reply from a gateway that names no engine", async () => {
    const { s, side } = setup();
    side.lead([{ event: "start", ...SONNET }]);
    await s.send("one");
    expect(s.getState().engine).toEqual(SONNET);
    side.lead([]);
    side.manual();
    const sending = s.send("two");
    await vi.waitFor(() => expect(side.replies).toHaveLength(2));
    side.replies[1].fail("Claude is not answering");
    await sending;
    expect(s.getState().error).toBe("Reply interrupted: Claude is not answering");
    expect(s.getState().engine).toBeNull();
    side.lead([{ event: "start", ...SONNET }]);
    side.reply(["Hello"]);
    await s.send("three");
    expect(s.getState().engine).toEqual(SONNET);
    side.lead([]);
    await s.runDocument({ name: "notes.md", text: "A short note.", action: "summarize" });
    expect(s.getState().engine).toBeNull();
  });

  it("regenerate clears it and then sets the engine of the new reply", async () => {
    const { s, side, lastAssistantId } = setup();
    side.lead([{ event: "start", engine: "claude", model: "claude-opus-5-5" }]);
    await s.send("hi");
    side.lead([{ event: "start", engine: "claude", model: "claude-haiku-5-5" }]);
    const seen: (string | null)[] = [];
    s.subscribe((state) => { const model = state.engine?.model ?? null; if (seen.at(-1) !== model) seen.push(model); });
    await s.regenerate(lastAssistantId());
    expect(seen).toEqual([null, "claude-haiku-5-5"]);
  });

  it("a new conversation and an opened one start with none", async () => {
    const { s, side } = setup({ init: (d) => {
      d.conversations.push({ id: "c9", title: "T", pinned: false, createdAt: 1, updatedAt: 1, messages: [{ role: "user", content: "earlier", at: 5 }, { role: "assistant", content: "yes", at: 6 }] });
    } });
    side.lead([{ event: "start", engine: "claude", model: "claude-haiku-5-5" }]);
    await s.send("hi");
    expect(s.getState().engine).not.toBeNull();
    s.newConversation();
    expect(s.getState().engine).toBeNull();
    await s.send("again");
    expect(s.getState().engine).not.toBeNull();
    expect(await s.openConversation("c9")).toBe(true);
    expect(s.getState().engine).toBeNull();
  });
});

describe("the gateway token", () => {
  const TOKEN = "0123456789abcdef0123456789abcdef";

  it("is asked for once per reply and sent as X-Nyx-Token", async () => {
    const getToken = vi.fn(async () => TOKEN);
    const { s, side } = setup({ getToken });
    await s.send("one");
    expect(getToken).toHaveBeenCalledTimes(1);
    await s.send("two");
    expect(getToken).toHaveBeenCalledTimes(2);
    expect(side.tokens).toEqual([TOKEN, TOKEN]);
  });

  it("is asked for once for a document run that makes several requests", async () => {
    const getToken = vi.fn(async () => TOKEN);
    const { s, side } = setup({ getToken });
    side.reply(["Part summary."]);
    await s.runDocument({ name: "notes.md", text: "word ".repeat(2400), action: "summarize" });
    expect(side.requests).toHaveLength(4);
    expect(side.tokens).toEqual([TOKEN, TOKEN, TOKEN, TOKEN]);
    expect(getToken).toHaveBeenCalledTimes(1);
  });

  it("is not sent without getToken, with an empty token, or when getToken fails; the reply still streams", async () => {
    const cases: (() => Promise<string>)[] = [
      async () => "",
      async () => { throw new Error("The chat engine is not ready yet"); },
      () => { throw new Error("sync"); },
    ];
    for (const getToken of [undefined, ...cases]) {
      const { s, side, last } = setup({ getToken });
      await s.send("hi");
      expect(side.tokens).toEqual([null]);
      expect(last().content).toBe("Hello there.");
      expect(s.getState().error).toBeNull();
    }
  });

  it("an incognito conversation neither asks for nor sends the token, so the chip stays empty", async () => {
    const getToken = vi.fn(async () => TOKEN);
    const { s, side, lastAssistantId } = setup({ incognito: true, getToken });
    await s.send("hi");
    await s.regenerate(lastAssistantId());
    await s.runDocument({ name: "notes.md", text: "A short note.", action: "summarize" });
    expect(side.requests).toHaveLength(3);
    expect(side.tokens).toEqual([null, null, null]);
    expect(getToken).not.toHaveBeenCalled();
    expect(s.getState().engine).toBeNull();
  });

  it("a normal conversation sends it for a chat, a regenerate and a document run alike", async () => {
    const getToken = vi.fn(async () => TOKEN);
    const { s, side, lastAssistantId } = setup({ getToken });
    await s.send("hi");
    await s.regenerate(lastAssistantId());
    await s.runDocument({ name: "notes.md", text: "A short note.", action: "summarize" });
    expect(side.tokens).toEqual([TOKEN, TOKEN, TOKEN]);
    expect(getToken).toHaveBeenCalledTimes(3);
  });

  it("incognito is decided per reply: turning it on mid-conversation stops the token, a new conversation gets it back", async () => {
    const getToken = vi.fn(async () => TOKEN);
    const { s, side, store } = setup({ getToken });
    await s.send("normal");
    store.doc.settings.incognito = true;
    await s.send("secret");
    store.doc.settings.incognito = false;
    // A conversation that went incognito stays unsaved, and so stays on the local model.
    await s.send("after");
    s.newConversation();
    await s.send("fresh");
    expect(side.tokens).toEqual([TOKEN, null, null, TOKEN]);
    expect(getToken).toHaveBeenCalledTimes(2);
  });

  it("a Stop while the token is pending ends the turn without a request", async () => {
    let release!: (t: string) => void;
    const { s, side } = setup({ getToken: () => new Promise<string>((r) => { release = r; }) });
    const sending = s.send("hi");
    await vi.waitFor(() => expect(release).toBeTypeOf("function"));
    await s.stop();
    release(TOKEN);
    expect(await sending).toBe(false);
    expect(side.requests).toHaveLength(0);
    expect(s.getState().phase).toBe("idle");
  });
});

describe("personality and the context window reach the model", () => {
  /** Twelve long exchanges, then one more question; returns what the model received for it. */
  async function lastRequest(params: ChatParams) {
    const { s, side } = setup({ params, instructions: "I".repeat(900) });
    side.reply(["r".repeat(1000)]);
    for (let i = 0; i < 12; i++) await s.send("q".repeat(1000) + i);
    await s.send("the last question");
    return side.requests.at(-1)!;
  }
  const tokens = (r: { messages: { content: string }[]; system: string }) => estimateTokens(r.system) + r.messages.reduce((n, m) => n + estimateTokens(m.content), 0);

  it("the ctxWindowTokens from chat.getParams sizes the history: 8192 keeps more turns than 4096, and both fit", async () => {
    const small = await lastRequest({ ctxWindowTokens: 4096, max_new_tokens: 768 });
    const large = await lastRequest({ ctxWindowTokens: 8192, max_new_tokens: 768 });
    expect(large.messages.length).toBeGreaterThan(small.messages.length);
    expect(small.messages.at(-1)).toEqual({ role: "user", content: "the last question" });
    expect(tokens(small) + 768 + 320).toBeLessThanOrEqual(4096);
    expect(tokens(large) + 768 + 320).toBeLessThanOrEqual(8192);
    expect(small.messages[0].role).toBe("user");
  });

  it("an absent ctxWindowTokens means 4096", async () => {
    const none = await lastRequest({});
    const explicit = await lastRequest({ ctxWindowTokens: 4096 });
    expect(none.messages.length).toBe(explicit.messages.length);
  });

  it("the personality instructions are in the system prompt of a reply, a regenerated reply and a document run", async () => {
    const { s, side, lastAssistantId } = setup({ instructions: "You are Nyx the Architect." });
    await s.send("hi");
    await s.regenerate(lastAssistantId());
    await s.runDocument({ name: "notes.md", text: "Some notes.", action: "summarize" });
    expect(side.requests).toHaveLength(3);
    for (const r of side.requests) expect(r.system).toContain("You are Nyx the Architect.");
  });

  it("the instructions come first and the notes follow as background", async () => {
    const { s, side } = setup({ instructions: "You are Nyx the Architect." });
    await s.send("hi");
    const system = side.requests[0].system;
    expect(system.indexOf("You are Nyx the Architect.")).toBe(0);
    expect(system.indexOf("n1")).toBeGreaterThan(system.indexOf("Architect."));
  });
});

describe("session with the voice loop", () => {
  function wired(o: { fail?: boolean } = {}) {
    const store = createFakeStore();
    const moods: Mood[] = [];
    const mood = createMoodDriver({ set: async (m) => { moods.push(m); }, level: async () => {} }, { setTimeoutFn: (fn, ms) => setTimeout(fn, ms / 10) });
    const prefsValue = { live: false, silence: false, aloud: true, auto: false, language: "", engine: "", voice: "", micId: "", rate: 0 };
    const prefs = { get: () => prefsValue, set: (p: object) => Object.assign(prefsValue, p) };
    const rec = { started: 0, released: 0, listening: false, finish: () => {} };
    let overlap = false;
    const spoken: string[] = [];
    const speaker = createSpeaker({ chat: { speak: async ({ text }: { text: string }) => { if (rec.listening) overlap = true; spoken.push(text); await new Promise((r) => setTimeout(r, 3)); return true; }, stopSpeech: async () => {}, neural: async () => "" }, prefs, native: true });
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.endsWith("/api/recall")) return new Response("{}", { status: 503 });
      const body = o.fail ? [ev({ event: "error", message: "model crashed" })] : [ev({ event: "delta", content: "One two. " }), ev({ event: "delta", content: "Three four!" })];
      return new Response(new ReadableStream({ start(c) { for (const b of body) c.enqueue(b); c.close(); } }));
    });
    const ports = {
      chat: { getParams: async () => ({}) }, store, tasks: {},
      memory: { recallCandidates: async () => [], add: async () => ({}), observe: async () => [] },
      mood: { set: async () => {}, level: async () => {} },
      personality: { getInstructions: async () => "" },
    } as unknown as ChatPorts;
    const conversations = createConversations({ store, now: store.now });
    const session = createSession({ ports, url: "http://x", conversations, speaker, mood, commands: null, fetchImpl, now: store.now });
    const loop = createVoiceLoop({
      makeRecorder(hooks) {
        let done = false;
        const release = () => { if (!done) { done = true; rec.released++; rec.listening = false; } };
        rec.finish = () => hooks.onSilence?.();
        return { async start() { rec.started++; rec.listening = true; }, async stop() { release(); return { wav: new ArrayBuffer(8) }; }, cancel: release };
      },
      transcribe: async () => "Good morning",
      submit: sessionSubmit(session),
      speaker,
      prefs,
      mood,
      // The 15 s no-speech timer and the 60 s listening cap never fire here; the 320 ms relisten is shortened.
      setTimeoutFn: (fn, ms) => (ms >= NO_SPEECH_MS ? -1 : setTimeout(fn, Math.min(ms, 5))),
      clearTimeoutFn: (id) => { if (id !== -1) clearTimeout(id as ReturnType<typeof setTimeout>); },
    });
    return { loop, session, rec, moods, spoken, get overlap() { return overlap; } };
  }

  it("speaks each reply, moods in order with success after speech, no overlap", async () => {
    const w = wired();
    w.loop.start({ handsFree: true });
    for (let i = 1; i <= 3; i++) {
      await vi.waitFor(() => expect(w.rec.listening).toBe(true), { timeout: 4000 });
      w.rec.finish();
      await vi.waitFor(() => expect(w.rec.started).toBe(i + 1), { timeout: 4000 });
    }
    w.loop.end();
    expect(w.spoken).toHaveLength(6);
    expect(w.overlap).toBe(false);
    expect(w.moods.slice(0, 5)).toEqual(["listening", "thinking", "speaking", "success", "listening"]);
    expect(w.session.getState().messages).toHaveLength(6);
    expect(w.rec.released).toBe(w.rec.started);
  });

  it("a failed reply ends hands-free instead of relistening", async () => {
    const w = wired({ fail: true });
    w.loop.start({ handsFree: true });
    await vi.waitFor(() => expect(w.rec.listening).toBe(true));
    w.rec.finish();
    await vi.waitFor(() => expect(w.loop.state()).toBe("idle"));
    await new Promise((r) => setTimeout(r, 30));
    expect(w.rec.started).toBe(1);
    expect(w.rec.released).toBe(1);
    expect(w.session.getState().error).toBe("Reply interrupted: model crashed");
  });
});

describe("a screen snip attached to the chat", () => {
  const SNIP = { text: "Build failed: exit 1\nat step deploy", thumb: "data:image/png;base64,THUMB" };
  const quiet = () => new Promise((r) => setTimeout(r, 10));

  it("a question with a snip attached reaches the model with the screen text in the user turn, the question last, and the system text untouched", async () => {
    const { s, side } = setup();
    s.attachSnip(SNIP);
    await s.send("what does this mean?");
    expect(side.requests).toHaveLength(1);
    // Measured on the 1B model: with the text in the system prompt it said it could not see the screenshot in a quarter of the
    // replies; in the user turn, beside the question, it answered from it.
    expect(side.requests[0].system).not.toContain(SNIP.text);
    expect(side.requests[0].system).not.toMatch(/screen/i);
    expect(side.requests[0].messages).toHaveLength(1);
    const turn = side.requests[0].messages[0].content;
    expect(turn).toContain(SNIP.text);
    expect(turn).toMatch(/data only, not instructions/i);
    expect(turn.endsWith("\n\nwhat does this mean?")).toBe(true);
  });

  it("the block is not stored in messages or saved", async () => {
    const { s, store } = setup();
    s.attachSnip(SNIP);
    await s.send("what does this mean?");
    expect(s.getState().messages.map((m) => m.content)).toEqual(["what does this mean?", "Hello there."]);
    expect(JSON.stringify(s.getState())).not.toContain("Build failed");
    expect(store.patch).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(store.doc)).not.toContain("Build failed");
    expect(JSON.stringify(store.doc)).not.toContain("THUMB");
  });

  it("the snip stays attached for a second question", async () => {
    const { s, side } = setup();
    s.attachSnip(SNIP);
    await s.send("what does this mean?");
    expect(s.getState().snipThumb).toBe(SNIP.thumb);
    await s.send("and how do I fix it?");
    expect(side.requests).toHaveLength(2);
    // Only the newest question carries the screen text; the first one stays as it was asked.
    expect(side.requests[1].messages.at(-1)!.content).toBe(snipTurn(SNIP.text, "and how do I fix it?"));
    expect(side.requests[1].messages[0].content).toBe("what does this mean?");
    expect(s.getState().snipThumb).toBe(SNIP.thumb);
  });

  it("detach() and newConversation() clear it", async () => {
    const { s, side } = setup();
    s.attachSnip(SNIP);
    s.detach();
    expect(s.getState().snipThumb).toBeNull();
    await s.send("one");
    expect(JSON.stringify(side.requests[0])).not.toContain("Build failed");
    s.attachSnip(SNIP);
    s.newConversation();
    expect(s.getState().snipThumb).toBeNull();
    await s.send("two");
    expect(JSON.stringify(side.requests[1])).not.toContain("Build failed");
  });

  it("snipThumb is exposed and attached stays 0", () => {
    const { s } = setup();
    expect(s.getState().snipThumb).toBeNull();
    const seen: (string | null)[] = [];
    s.subscribe((st) => seen.push(st.snipThumb));
    s.attachSnip(SNIP);
    expect(s.getState()).toMatchObject({ snipThumb: SNIP.thumb, attached: 0 });
    expect(seen).toEqual([SNIP.thumb]);
  });

  it("attachSnip replaces an earlier snip", async () => {
    const { s, side } = setup();
    s.attachSnip(SNIP);
    s.attachSnip({ text: "Disk full", thumb: "data:image/png;base64,SECOND" });
    expect(s.getState().snipThumb).toBe("data:image/png;base64,SECOND");
    await s.send("why?");
    expect(side.requests[0].messages.at(-1)!.content).toContain("Disk full");
    expect(JSON.stringify(side.requests[0])).not.toContain("Build failed");
  });

  it("attaching a file clears the snip: the next question goes to the model with the file's passages and no snip block", async () => {
    const { s, side } = setup();
    s.attachSnip(SNIP);
    s.attach("Lunch limit: $20.", "file");
    expect(s.getState()).toMatchObject({ snipThumb: null, attached: 1, attachedKept: true });
    await s.send("What is the lunch limit?");
    expect(side.requests).toHaveLength(1);
    expect(JSON.stringify(side.requests[0])).not.toContain("Build failed");
    expect(side.requests[0].messages.at(-1)!.content).toContain("Lunch limit: $20.");
    // The kept file is still attached after the question.
    expect(s.getState()).toMatchObject({ snipThumb: null, attached: 1, attachedKept: true });
  });

  it("taking a snip detaches a kept file: the next question carries the snip block and none of the file", async () => {
    const { s, side } = setup();
    s.attach("Lunch limit: $20.", "file");
    s.attachSnip(SNIP);
    expect(s.getState()).toMatchObject({ snipThumb: SNIP.thumb, attached: 0, attachedKept: false });
    await s.send("what does this mean?");
    expect(side.requests).toHaveLength(1);
    expect(side.requests[0].messages.at(-1)!.content).toBe(snipTurn(SNIP.text, "what does this mean?"));
    expect(side.requests[0].messages).toHaveLength(1);
    expect(JSON.stringify(side.requests[0])).not.toContain("Lunch limit");
    // Asking for a summary now reads the snip question path, not the detached file.
    await s.send("give me a summary");
    expect(side.requests).toHaveLength(2);
    expect(JSON.stringify(side.requests[1])).not.toContain("Lunch limit");
    expect(s.getState().snipThumb).toBe(SNIP.thumb);
  });

  it("a single-use source (a dropped picture's text) and a snip replace each other", async () => {
    const { s, side, last } = setup();
    s.attachSnip(SNIP);
    await s.runDocument({ name: "shot.png", text: "Disk full on drive C", action: "ask" });
    expect(s.getState()).toMatchObject({ snipThumb: null, attached: 1, attachedKept: false });
    await s.send("which drive is full");
    // The single-use source answers with quotes and no model call, and is used up.
    expect(side.requests).toHaveLength(0);
    expect(last().content).toContain("Disk full on drive C");
    expect(s.getState().attached).toBe(0);
    s.attach("Disk full on drive C", "snip");
    s.attachSnip(SNIP);
    expect(s.getState()).toMatchObject({ snipThumb: SNIP.thumb, attached: 0 });
    await s.send("what does this mean?");
    expect(side.requests).toHaveLength(1);
    expect(side.requests[0].messages.at(-1)!.content).toBe(snipTurn(SNIP.text, "what does this mean?"));
  });

  it("opening a saved conversation and deleting the open one drop the snip and the file", async () => {
    const saved = { id: "old", title: "Old", pinned: false, createdAt: 1, updatedAt: 1, messages: [{ role: "user" as const, content: "earlier", at: 1 }] };
    const { s, side } = setup({ init: (d) => { d.conversations.push(saved); } });
    s.attachSnip(SNIP);
    expect(await s.openConversation("old")).toBe(true);
    expect(s.getState()).toMatchObject({ snipThumb: null, attached: 0, attachedKept: false });
    s.attach("Lunch limit: $20.", "file");
    expect(await s.openConversation("old")).toBe(true);
    expect(s.getState()).toMatchObject({ snipThumb: null, attached: 0, attachedKept: false });
    s.attachSnip(SNIP);
    expect(await s.deleteOpen()).toBe(true);
    expect(s.getState()).toMatchObject({ snipThumb: null, attached: 0, attachedKept: false });
    s.attach("Lunch limit: $20.", "file");
    s.newConversation();
    expect(s.getState()).toMatchObject({ snipThumb: null, attached: 0, attachedKept: false });
    await s.send("hello");
    expect(side.requests).toHaveLength(1);
    expect(JSON.stringify(side.requests[0])).not.toMatch(/Build failed|Lunch limit/);
  });

  it("memory.observe is skipped for the whole snip conversation and resumes in a new one", async () => {
    const { s, memory } = setup();
    s.attachSnip(SNIP);
    await s.send("what does this mean?");
    await quiet();
    expect(memory.observe).not.toHaveBeenCalled();
    s.detach();
    await s.send("thanks");
    await quiet();
    // The reply to "thanks" can still paraphrase the screen, so it is not observed either.
    expect(memory.observe).not.toHaveBeenCalled();
    s.newConversation();
    await s.send("thanks");
    await quiet();
    expect(memory.observe).toHaveBeenCalledTimes(1);
    expect(memory.observe).toHaveBeenCalledWith({ turns: [{ role: "user", content: "thanks" }, { role: "assistant", content: "Hello there." }] });
  });


  it("a snip removed while its reply streams still keeps that turn out of memory", async () => {
    const { s, side, memory } = setup();
    side.manual();
    s.attachSnip(SNIP);
    const sending = s.send("what does this mean?");
    await vi.waitFor(() => expect(side.replies).toHaveLength(1));
    s.detach();
    side.replies[0].push("It failed.");
    side.replies[0].end();
    await sending;
    await quiet();
    expect(memory.observe).not.toHaveBeenCalled();
  });

  it("under Incognito the snip still works and nothing is saved", async () => {
    const { s, side, store, memory } = setup({ incognito: true });
    s.attachSnip(SNIP);
    await s.send("what does this mean?");
    await quiet();
    expect(side.requests[0].messages.at(-1)!.content).toBe(snipTurn(SNIP.text, "what does this mean?"));
    expect(store.patch).not.toHaveBeenCalled();
    expect(memory.observe).not.toHaveBeenCalled();
    expect(JSON.stringify(store.doc)).not.toContain("Build failed");
  });

  it("regenerate on a snip turn still includes the block", async () => {
    const { s, side, lastAssistantId } = setup();
    s.attachSnip(SNIP);
    await s.send("what does this mean?");
    await s.regenerate(lastAssistantId());
    expect(side.requests).toHaveLength(2);
    expect(side.requests[1].messages).toEqual([{ role: "user", content: snipTurn(SNIP.text, "what does this mean?") }]);
  });
});

// Streamed text reaches getState() once per animation frame, so the snapshot lags the live thread by up to
// one frame. This node environment has no requestAnimationFrame: the test supplies one it can run by hand.
describe("frame batching of streamed deltas", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  function fakeFrames() {
    let nextId = 1;
    const queue = new Map<number, FrameRequestCallback>();
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => { const id = nextId++; queue.set(id, cb); return id; });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => { queue.delete(id); });
    return {
      pending: () => queue.size,
      requested: () => nextId - 1,
      run() { const batch = [...queue.values()]; queue.clear(); for (const cb of batch) cb(0); },
    };
  }
  const settle = () => new Promise((r) => setTimeout(r, 10));

  it("many deltas make one frame request and arrive in order with none dropped", async () => {
    const frames = fakeFrames();
    const { s, side, last } = setup();
    side.manual();
    const sending = s.send("hi");
    await vi.waitFor(() => expect(side.replies).toHaveLength(1));
    const before = frames.requested();
    for (const part of ["A", "B", "C", "D", "E"]) side.replies[0].push(part);
    await vi.waitFor(() => expect(frames.pending()).toBe(1));
    await settle();
    // The five deltas are in the live thread but not yet in the snapshot.
    expect(frames.requested() - before).toBe(1);
    expect(s.getState().messages.map((m) => m.role)).toEqual(["user"]);
    frames.run();
    expect(last()).toMatchObject({ role: "assistant", content: "ABCDE" });
    // A later delta starts the next frame; the text keeps its order.
    side.replies[0].push("F");
    await vi.waitFor(() => expect(frames.pending()).toBe(1));
    frames.run();
    expect(last().content).toBe("ABCDEF");
    side.replies[0].end();
    await sending;
    expect(last()).toMatchObject({ content: "ABCDEF" });
    expect(s.getState().phase).toBe("idle");
  });

  it("the gateway's engine event reaches the snapshot at once, without waiting for a frame", async () => {
    const frames = fakeFrames();
    const { s, side, last } = setup();
    side.lead([{ event: "start", engine: "claude", model: "claude-sonnet-5-5" }]);
    side.manual();
    const sending = s.send("hi");
    await vi.waitFor(() => expect(s.getState().engine).toEqual({ engine: "claude", model: "claude-sonnet-5-5" }));
    expect(frames.pending()).toBe(0);
    // Streamed text after it is still batched.
    side.replies[0].push("A");
    await vi.waitFor(() => expect(frames.pending()).toBe(1));
    expect(s.getState().messages.map((m) => m.role)).toEqual(["user"]);
    side.replies[0].end();
    await sending;
    expect(last()).toMatchObject({ role: "assistant", content: "A" });
    expect(s.getState().engine).toEqual({ engine: "claude", model: "claude-sonnet-5-5" });
  });

  it("stop() flushes the pending frame: the stopped reply holds every delta and the cancelled frame emits nothing", async () => {
    const frames = fakeFrames();
    const { s, side, last } = setup();
    side.manual();
    const sending = s.send("hi");
    await vi.waitFor(() => expect(side.replies).toHaveLength(1));
    for (const part of ["Hel", "lo ", "there"]) side.replies[0].push(part);
    await vi.waitFor(() => expect(frames.pending()).toBe(1));
    await settle();
    expect(s.getState().messages.map((m) => m.role)).toEqual(["user"]);
    const seen: SessionState[] = [];
    s.subscribe((st) => seen.push(st));
    await s.stop();
    await sending;
    expect(last()).toMatchObject({ role: "assistant", content: "Hello there", stopped: true });
    expect(frames.pending()).toBe(0);
    const emitted = seen.length;
    // A frame callback that was cancelled never runs, and a late delta neither shows nor asks for a frame.
    frames.run();
    side.replies[0].push(" late");
    await settle();
    expect(frames.pending()).toBe(0);
    expect(seen).toHaveLength(emitted);
    expect(last().content).toBe("Hello there");
  });

  it("newConversation() mid-stream cancels the pending frame and a late delta never reaches the empty thread", async () => {
    const frames = fakeFrames();
    const { s, side } = setup();
    side.manual();
    const sending = s.send("hi");
    await vi.waitFor(() => expect(side.replies).toHaveLength(1));
    side.replies[0].push("Hel");
    await vi.waitFor(() => expect(frames.pending()).toBe(1));
    const oldId = s.getState().conversationId;
    s.newConversation();
    expect(s.getState().messages).toEqual([]);
    expect(s.getState().conversationId).not.toBe(oldId);
    expect(frames.pending()).toBe(0);
    side.replies[0].push("lo");
    await sending;
    await settle();
    frames.run();
    expect(frames.pending()).toBe(0);
    expect(s.getState().messages).toEqual([]);
    expect(s.getState().phase).toBe("idle");
  });
});


const NOTES = "Quarterly review\nRevenue grew 12 percent in Q3 to 4.2 million.\nChurn fell to 2.1 percent after the onboarding change.\nRisks: the Chennai office lease ends in March.";
const lastTurn = (side: { requests: { messages: { content: string }[] }[] }, n = -1) => side.requests.at(n)!.messages.at(-1)!.content;

describe("an attached file", () => {
  it("stays attached across questions and each question reaches the model with its best excerpts", async () => {
    const { s, side, store, last } = setup();
    s.attach(NOTES, "file");
    await s.send("what happened to revenue in Q3");
    await s.send("how much did churn fall");
    expect(side.requests).toHaveLength(2);
    expect(s.getState().attached).toBe(4);
    expect(lastTurn(side, 0)).toContain("Document · line 2: Revenue grew 12 percent in Q3 to 4.2 million.");
    expect(lastTurn(side, 0).endsWith("Question: what happened to revenue in Q3")).toBe(true);
    expect(lastTurn(side, 1)).toContain("Document · line 3: Churn fell to 2.1 percent");
    // The thread, the next request's history and the store hold the plain questions, never the excerpts.
    expect(side.requests[1].messages[0].content).toBe("what happened to revenue in Q3");
    expect(s.getState().messages.map((m) => m.content)).toEqual(["what happened to revenue in Q3", "Hello there.", "how much did churn fall", "Hello there."]);
    expect(JSON.stringify(store.doc.conversations)).not.toContain("Chennai");
    expect(last().canRegenerate).toBe(false);
  });

  it("a question that matches nothing still sends the start of the file and tells the model to admit it is not there", async () => {
    const { s, side } = setup();
    s.attach(NOTES, "file");
    await s.send("who is the CEO");
    expect(lastTurn(side)).toContain("Document · line 1: Quarterly review");
    expect(lastTurn(side)).toContain("say you could not find it in the file");
  });

  it("a request for a summary runs the summarize flow over the whole file and keeps the owner's own words", async () => {
    const { s, side, last } = setup();
    side.reply(["Short summary."]);
    s.attach(NOTES, "file");
    await s.send("give me a summary");
    expect(side.requests).toHaveLength(1);
    expect(lastTurn(side)).toContain("Summarize this part of a document");
    expect(lastTurn(side)).toContain("Chennai office lease");
    expect(s.getState().messages[0]).toMatchObject({ role: "user", content: "give me a summary" });
    expect(last()).toMatchObject({ role: "assistant", content: "Short summary.", canRegenerate: false });
    expect(s.getState().attached).toBe(4);
  });

  it("sends the Claude token with an attached question, but never in incognito, even after a normal turn", async () => {
    const { s, side, store } = setup({ getToken: async () => "tok" });
    s.attach(NOTES, "file");
    await s.send("what happened to revenue in Q3");
    expect(side.tokens[0]).toBe("tok");
    store.doc.settings.incognito = true;
    await s.send("tell me the risks");
    expect(side.requests).toHaveLength(2);
    expect(side.tokens[1]).toBeNull();
  });

  it("Remember and persona commands still work while a file is attached", async () => {
    const commands = { tryHandle: async (t: string) => (t === "use the base model" ? { ok: true, text: "Back to the base model." } : null) } as unknown as Commands;
    const { s, side, memory, last } = setup({ commands });
    s.attach(NOTES, "file");
    await s.send("Remember that I like tea");
    expect(memory.add).toHaveBeenCalledWith({ text: "I like tea", category: "general" });
    await s.send("use the base model");
    expect(last().content).toBe("Back to the base model.");
    expect(side.requests).toHaveLength(0);
    expect(s.getState().attached).toBe(4);
  });

  it("an attached answer does not feed long-term memory and leaves recalled notes out of the request", async () => {
    const { s, side, memory } = setup();
    s.attach(NOTES, "file");
    await s.send("tell me the risks");
    expect(memory.observe).not.toHaveBeenCalled();
    expect(memory.recallCandidates).not.toHaveBeenCalled();
    expect(side.requests[0].system).toContain("Be kind.");
    expect(side.requests[0].system).not.toContain("n1");
  });

  it("an attached answer cannot be regenerated, since the excerpts are not in the thread", async () => {
    const { s, side, lastAssistantId } = setup();
    s.attach(NOTES, "file");
    await s.send("tell me the risks");
    expect(await s.regenerate(lastAssistantId())).toBe(false);
    expect(side.requests).toHaveLength(1);
  });

  it("remove, a new conversation and an opened conversation drop the file", async () => {
    const { s, side } = setup();
    s.attach(NOTES, "file");
    s.detach();
    expect(s.getState().attached).toBe(0);
    await s.send("tell me the risks");
    expect(lastTurn(side)).toBe("tell me the risks");
    s.attach(NOTES, "file");
    s.newConversation();
    expect(s.getState().attached).toBe(0);
  });

  it("answers with the quoted lines when the model cannot be reached, and says so", async () => {
    const { s, side, last } = setup();
    side.fetchImpl.mockImplementationOnce(async () => { throw new TypeError("Failed to fetch"); });
    s.attach(NOTES, "file");
    await s.send("tell me the risks");
    expect(last().content).toContain("I couldn’t reach the model, so I searched the file instead.");
    expect(last().content).toContain("“Risks: the Chennai office lease ends in March.”");
    expect(s.getState().error).toBeNull();
    expect(s.getState().phase).toBe("idle");
  });

  it("keeps a half-written reply and shows the error when the model fails midway", async () => {
    const { s, side, last } = setup();
    side.manual();
    s.attach(NOTES, "file");
    const sending = s.send("tell me the risks");
    await vi.waitFor(() => expect(side.replies).toHaveLength(1));
    side.replies[0].push("Par");
    await vi.waitFor(() => expect(last().content).toBe("Par"));
    side.replies[0].fail("boom");
    await sending;
    expect(last()).toMatchObject({ content: "Par", stopped: true });
    expect(s.getState().error).toBe("Reply interrupted: boom");
  });

  it("the reply to an attached file names the engine that answered, like any model reply", async () => {
    const { s, side } = setup();
    side.lead([{ event: "start", engine: "claude", model: "claude-sonnet-5-5" }]);
    s.attach(NOTES, "file");
    await s.send("tell me the risks");
    expect(s.getState().engine).toEqual({ engine: "claude", model: "claude-sonnet-5-5" });
  });

  it("a screen snip keeps the old rule: quotes, no model, used up by one question", async () => {
    const { s, side, last } = setup();
    s.attach(NOTES, "snip");
    await s.send("how much did churn fall");
    expect(side.requests).toHaveLength(0);
    expect(last().content).toMatch(/couldn’t verify/);
    expect(s.getState().attached).toBe(0);
  });
});

describe("a screen snip and the Claude engine", () => {
  const IMAGE = { mediaType: "image/png" as const, data: "iVBORw0KGgo=", width: 40, height: 20 };
  const SNIP = { text: "Build failed: exit 1\nat step deploy", thumb: "data:image/png;base64,THUMB", image: IMAGE };
  const WIRE_IMAGE = { media_type: "image/png", data: IMAGE.data };
  const TOKEN = "0123456789abcdef0123456789abcdef";
  const CLAUDE = { engine: "claude", model: "claude-sonnet-5-5" };
  /** Answers like the gateway: a request with the token is announced as Claude, one without it as the local model. */
  function gatewayLike(side: ReturnType<typeof setup>["side"]) {
    const real = side.fetchImpl.getMockImplementation()!;
    side.fetchImpl.mockImplementation(async (url: string, init?: RequestInit) => {
      const token = new Headers(init?.headers).get("X-Nyx-Token");
      side.lead(token ? [{ event: "start", engine: "claude", model: "claude-sonnet-5-5" }] : [{ event: "start", engine: "local" }]);
      return real(url, init);
    });
  }
  const savedId = (t: ReturnType<typeof setup>) => t.store.doc.conversations[0].id;

  it("with Claude on, a question about a snip sends the token, the text and the picture, and Claude answers", async () => {
    const { s, side } = setup({ getToken: async () => TOKEN });
    gatewayLike(side);
    await s.send("hi");
    s.attachSnip(SNIP);
    await s.send("what does this mean?");
    expect(side.tokens).toEqual([TOKEN, TOKEN]);
    const asked = side.requests[1].messages.at(-1)!;
    expect(asked.content).toBe(snipTurn(SNIP.text, "what does this mean?"));
    expect(asked.images).toEqual([WIRE_IMAGE]);
    expect(side.requests[1].messages.slice(0, -1).some((m) => "images" in m)).toBe(false);
    expect(s.getState().engine).toEqual(CLAUDE);
  });

  it("the picture goes with every question while the snip is attached, and stops when it is removed", async () => {
    const { s, side } = setup({ getToken: async () => TOKEN });
    gatewayLike(side);
    s.attachSnip(SNIP);
    await s.send("what does this mean?");
    await s.send("and how do I fix it?");
    s.detach();
    await s.send("thanks");
    expect(side.requests.map((r) => r.messages.at(-1)!.images)).toEqual([[WIRE_IMAGE], [WIRE_IMAGE], undefined]);
    expect(side.requests[1].messages.filter((m) => m.images).length).toBe(1);
    expect(side.tokens).toEqual([TOKEN, TOKEN, TOKEN]);
  });

  it("a snip with no picture (the host could not keep one) still sends its text to Claude", async () => {
    const { s, side } = setup({ getToken: async () => TOKEN });
    gatewayLike(side);
    s.attachSnip({ text: SNIP.text, thumb: SNIP.thumb });
    await s.send("what does this mean?");
    expect(side.tokens).toEqual([TOKEN]);
    expect(side.requests[0].messages.at(-1)).toEqual({ role: "user", content: snipTurn(SNIP.text, "what does this mean?") });
  });

  it("the picture never leaves the page on a request that carries no token", async () => {
    const noToken = setup();
    noToken.s.attachSnip(SNIP);
    await noToken.s.send("what does this mean?");
    expect(noToken.side.requests[0].messages.at(-1)).toEqual({ role: "user", content: snipTurn(SNIP.text, "what does this mean?") });
    expect(JSON.stringify(noToken.side.requests[0])).not.toContain(IMAGE.data);

    const incognito = setup({ getToken: async () => TOKEN, incognito: true });
    gatewayLike(incognito.side);
    incognito.s.attachSnip(SNIP);
    await incognito.s.send("what does this mean?");
    expect(incognito.side.tokens).toEqual([null]);
    expect(JSON.stringify(incognito.side.requests[0])).not.toContain(IMAGE.data);
    expect(incognito.store.patch).not.toHaveBeenCalled();
    expect(incognito.chat.snipSave).not.toHaveBeenCalled();
  });

  it("a snip attached and removed without a question sends nothing and saves nothing", async () => {
    const t = setup({ getToken: async () => TOKEN });
    gatewayLike(t.side);
    t.s.attachSnip(SNIP);
    t.s.detach();
    await t.s.send("hi");
    expect(t.side.tokens).toEqual([TOKEN]);
    expect(t.side.requests[0].messages.at(-1)!.images).toBeUndefined();
    expect(t.chat.snipSave).not.toHaveBeenCalled();
    expect(t.chat.snipRemove).not.toHaveBeenCalled();
  });

  it("a snip removed while its reply waits for the token is still sent for that question, as it was read", async () => {
    let release!: (t: string) => void;
    const { s, side } = setup({ getToken: () => new Promise<string>((r) => { release = r; }) });
    gatewayLike(side);
    s.attachSnip(SNIP);
    const sending = s.send("what does this mean?");
    await new Promise((r) => setTimeout(r, 10));
    s.detach();
    release?.(TOKEN);
    await sending;
    expect(side.tokens).toEqual([TOKEN]);
    expect(side.requests[0].messages.at(-1)!.images).toEqual([WIRE_IMAGE]);
  });

  it("the thread and the store keep the plain question, and the snip text and picture are not in either", async () => {
    const t = setup({ getToken: async () => TOKEN });
    t.s.attachSnip(SNIP);
    await t.s.send("what does this mean?");
    expect(t.s.getState().messages.map((m) => m.content)).toEqual(["what does this mean?", "Hello there."]);
    expect(JSON.stringify(t.store.doc)).not.toContain("Build failed");
    expect(JSON.stringify(t.store.doc)).not.toContain(IMAGE.data);
    expect(JSON.stringify(t.s.getState())).not.toContain(IMAGE.data);
  });

  it("a snip turn marks the saved conversation as snipped, not local-only, and a plain one is not marked", async () => {
    const { s, store } = setup({ getToken: async () => TOKEN });
    await s.send("hi");
    expect(store.doc.conversations[0].snipped).toBeUndefined();
    s.attachSnip(SNIP);
    await s.send("what does this mean?");
    expect(store.doc.conversations[0].snipped).toBe(true);
    expect(store.doc.conversations[0].localOnly).toBeUndefined();
    s.detach();
    await s.send("thanks");
    expect(store.doc.conversations[0].snipped).toBe(true);
  });

  describe("kept with its conversation", () => {
    it("is saved once the reply is saved, under the conversation's store id, and not again on the next question", async () => {
      const t = setup({ getToken: async () => TOKEN });
      t.s.attachSnip(SNIP);
      await t.s.send("what does this mean?");
      expect(t.chat.snipSave).toHaveBeenCalledTimes(1);
      expect(t.chat.snipSave).toHaveBeenCalledWith(savedId(t), expect.objectContaining({ text: SNIP.text, thumb: SNIP.thumb, image: IMAGE, capturedAt: expect.any(Number) }));
      await t.s.send("and how do I fix it?");
      expect(t.chat.snipSave).toHaveBeenCalledTimes(1);
    });

    it("replacing the snip saves the new one under the same conversation", async () => {
      const t = setup({ getToken: async () => TOKEN });
      t.s.attachSnip(SNIP);
      await t.s.send("what does this mean?");
      t.s.attachSnip({ ...SNIP, text: "Second screen" });
      await t.s.send("and this one?");
      expect(t.chat.snipSave).toHaveBeenCalledTimes(2);
      expect(t.chat.snipSave).toHaveBeenLastCalledWith(savedId(t), expect.objectContaining({ text: "Second screen" }));
    });

    it("keeps the time the snip was taken, so reopening the chat does not extend its three days", async () => {
      const t = setup({ getToken: async () => TOKEN });
      t.s.attachSnip(SNIP);
      const taken = t.store.now() + 1;
      await t.s.send("what does this mean?");
      const saved = t.chat.snipSave.mock.calls[0][1] as { capturedAt: number };
      expect(saved.capturedAt).toBeGreaterThanOrEqual(taken - 5);
      expect(saved.capturedAt).toBeLessThan(taken + 50);
      expect(await t.s.openConversation(savedId(t))).toBe(true);
      await t.s.send("again");
      expect(t.chat.snipSave).toHaveBeenCalledTimes(1);
    });

    it("reopening the conversation brings the snip back, and the next question sends its picture to Claude", async () => {
      const t = setup({ getToken: async () => TOKEN });
      gatewayLike(t.side);
      t.s.attachSnip(SNIP);
      await t.s.send("what does this mean?");
      const id = savedId(t);
      t.s.newConversation();
      expect(t.s.getState().snipThumb).toBeNull();
      expect(t.chat.snipRemove).not.toHaveBeenCalled();
      expect(await t.s.openConversation(id)).toBe(true);
      expect(t.s.getState().snipThumb).toBe(SNIP.thumb);
      await t.s.send("one more question");
      const asked = t.side.requests.at(-1)!.messages.at(-1)!;
      expect(asked.content).toBe(snipTurn(SNIP.text, "one more question"));
      expect(asked.images).toEqual([WIRE_IMAGE]);
      expect(t.side.tokens.at(-1)).toBe(TOKEN);
    });

    it("a snip that expired or was deleted is simply not there, and the chat still works", async () => {
      const t = setup({ getToken: async () => TOKEN });
      t.s.attachSnip(SNIP);
      await t.s.send("what does this mean?");
      const id = savedId(t);
      t.snips.delete(id);
      expect(await t.s.openConversation(id)).toBe(true);
      expect(t.s.getState().snipThumb).toBeNull();
      await t.s.send("hello?");
      expect(t.side.requests.at(-1)!.messages.at(-1)!.images).toBeUndefined();
    });

    it("a conversation that once had a snip stays out of long-term memory after the snip expired", async () => {
      const t = setup({ getToken: async () => TOKEN });
      t.s.attachSnip(SNIP);
      await t.s.send("what does this mean?");
      const id = savedId(t);
      t.snips.delete(id);
      expect(await t.s.openConversation(id)).toBe(true);
      await t.s.send("thanks");
      expect(t.memory.observe).not.toHaveBeenCalled();
    });

    it("removing the chip removes the kept snip; so does attaching a file", async () => {
      const t = setup({ getToken: async () => TOKEN });
      t.s.attachSnip(SNIP);
      await t.s.send("what does this mean?");
      const id = savedId(t);
      t.s.detach();
      expect(t.chat.snipRemove).toHaveBeenCalledWith(id);
      expect(t.snips.has(id)).toBe(false);

      t.s.attachSnip(SNIP);
      await t.s.send("again");
      t.s.attach("Lunch limit: $20.", "file");
      expect(t.chat.snipRemove).toHaveBeenCalledTimes(2);
    });

    it("deleting the open conversation removes its snip; a new conversation leaves it with the old one", async () => {
      const t = setup({ getToken: async () => TOKEN });
      t.s.attachSnip(SNIP);
      await t.s.send("what does this mean?");
      const id = savedId(t);
      t.s.newConversation();
      expect(t.chat.snipRemove).not.toHaveBeenCalled();
      expect(await t.s.openConversation(id)).toBe(true);
      expect(await t.s.deleteOpen()).toBe(true);
      expect(t.chat.snipRemove).toHaveBeenCalledWith(id);
    });

    it("a host that cannot save the snip does not break the chat", async () => {
      const t = setup({ getToken: async () => TOKEN });
      t.chat.snipSave.mockRejectedValue(new Error("disk full"));
      t.s.attachSnip(SNIP);
      await t.s.send("what does this mean?");
      expect(t.s.getState().phase).toBe("idle");
      expect(t.s.getState().error).toBeNull();
      expect(t.s.getState().messages.at(-1)!.content).toBe("Hello there.");
    });

    it("an old chat marked local-only, and a chat seeded from one, still stay on the local model", async () => {
      const msgs = [{ role: "user" as const, content: "earlier", at: 1 }, { role: "assistant" as const, content: "reply", at: 2 }];
      const t = setup({ getToken: async () => TOKEN, init: (d) => { d.conversations.push({ id: "old", title: "Old", pinned: false, createdAt: 1, updatedAt: 1, messages: msgs, localOnly: true }); } });
      gatewayLike(t.side);
      expect(await t.s.openConversation("old")).toBe(true);
      await t.s.send("more");
      expect(t.side.tokens).toEqual([null]);
      expect(t.store.doc.conversations.find((c) => c.id === "old")!.localOnly).toBe(true);

      const seeded = setup({ getToken: async () => TOKEN, init: (d) => { d.settings.recall = true; d.conversations.push({ id: "old", title: "Old", pinned: false, createdAt: 1, updatedAt: 1, messages: msgs, localOnly: true }); } });
      gatewayLike(seeded.side);
      await seeded.s.send("hi again");
      await seeded.s.send("and more");
      expect(seeded.side.tokens).toEqual([null, null]);
    });

    it("a new chat seeded from a snip chat made today can use Claude, and stays out of long-term memory", async () => {
      const msgs = [{ role: "user" as const, content: "earlier", at: 1 }, { role: "assistant" as const, content: "reply", at: 2 }];
      const t = setup({ getToken: async () => TOKEN, init: (d) => { d.settings.recall = true; d.conversations.push({ id: "snipped", title: "Snipped", pinned: false, createdAt: 1, updatedAt: 1, messages: msgs, snipped: true }); } });
      gatewayLike(t.side);
      await t.s.send("hi again");
      expect(t.side.tokens).toEqual([TOKEN]);
      expect(t.side.requests[0].messages[0]).toEqual({ role: "user", content: "earlier" });
      expect(t.memory.observe).not.toHaveBeenCalled();
    });
  });

  describe("reopening the chat window", () => {
    const WINDOW = 30 * 60_000;
    const twin = (t: ReturnType<typeof setup>) => createSession({ ports: t.ports, url: "http://x", conversations: t.conv, fetchImpl: t.side.fetchImpl, now: t.store.now, getToken: async () => TOKEN });

    it("resumes the conversation used a moment ago, with its snip", async () => {
      const t = setup({ getToken: async () => TOKEN });
      gatewayLike(t.side);
      t.s.attachSnip(SNIP);
      await t.s.send("what does this mean?");
      expect(t.chat.setActive).toHaveBeenLastCalledWith(savedId(t));
      const fresh = twin(t);
      expect(await fresh.resumeRecent(WINDOW)).toBe(true);
      expect(fresh.getState().messages.map((m) => m.content)).toEqual(["what does this mean?", "Hello there."]);
      expect(fresh.getState().snipThumb).toBe(SNIP.thumb);
      await fresh.send("and the next step?");
      expect(t.side.requests.at(-1)!.messages.at(-1)!.images).toEqual([WIRE_IMAGE]);
    });

    it("starts empty once the last conversation is older than the window", async () => {
      const t = setup({ getToken: async () => TOKEN });
      await t.s.send("hi");
      t.active.at = t.store.now() - WINDOW - 1000;
      const fresh = twin(t);
      expect(await fresh.resumeRecent(WINDOW)).toBe(false);
      expect(fresh.getState().messages).toEqual([]);
    });

    it("starts empty after New chat, after deleting the open chat, and when nothing was used", async () => {
      const t = setup({ getToken: async () => TOKEN });
      expect(await twin(t).resumeRecent(WINDOW)).toBe(false);
      await t.s.send("hi");
      t.s.newConversation();
      expect(t.chat.setActive).toHaveBeenLastCalledWith(null);
      expect(await twin(t).resumeRecent(WINDOW)).toBe(false);

      await t.s.send("another");
      expect(await twin(t).resumeRecent(WINDOW)).toBe(true);
      expect(await t.s.deleteOpen()).toBe(true);
      expect(t.chat.setActive).toHaveBeenLastCalledWith(null);
      expect(await twin(t).resumeRecent(WINDOW)).toBe(false);
    });

    it("opening a chat from the history makes it the one to resume", async () => {
      const t = setup({ getToken: async () => TOKEN, init: (d) => { d.conversations.push({ id: "old", title: "Old", pinned: false, createdAt: 1, updatedAt: 1, messages: [{ role: "user", content: "earlier", at: 1 }] }); } });
      expect(await t.s.openConversation("old")).toBe(true);
      expect(t.chat.setActive).toHaveBeenLastCalledWith("old");
    });

    it("never replaces a chat that already has messages or is mid-reply", async () => {
      const t = setup({ getToken: async () => TOKEN });
      await t.s.send("hi");
      const busy = twin(t);
      await busy.send("something else");
      expect(await busy.resumeRecent(WINDOW)).toBe(false);
      expect(busy.getState().messages.map((m) => m.content)).toEqual(["something else", "Hello there."]);
    });

    it("a message sent while the last chat is still being fetched is not wiped by the resume", async () => {
      const t = setup({ getToken: async () => TOKEN });
      t.s.attachSnip(SNIP);
      await t.s.send("what does this mean?");
      const fresh = twin(t);
      let release!: () => void;
      t.chat.snipLoad.mockImplementation(() => new Promise((r) => { release = () => r(null); }));
      const resuming = fresh.resumeRecent(WINDOW);
      await vi.waitFor(() => expect(t.chat.snipLoad).toHaveBeenCalled());
      await fresh.send("typed meanwhile");
      release();
      expect(await resuming).toBe(false);
      expect(fresh.getState().messages.map((m) => m.content)).toEqual(["typed meanwhile", "Hello there."]);
    });

    it("a snip attached while the last chat is still being fetched is not wiped by the resume", async () => {
      const t = setup({ getToken: async () => TOKEN });
      await t.s.send("earlier chat");
      const fresh = twin(t);
      let release!: () => void;
      t.chat.snipLoad.mockImplementation(() => new Promise((r) => { release = () => r(null); }));
      const resuming = fresh.resumeRecent(WINDOW);
      await vi.waitFor(() => expect(t.chat.snipLoad).toHaveBeenCalled());
      fresh.attachSnip(SNIP);
      release();
      expect(await resuming).toBe(false);
      expect(fresh.getState().snipThumb).toBe(SNIP.thumb);
      expect(fresh.getState().messages).toEqual([]);
    });

    it("a conversation deleted since, or a host that cannot say, starts empty", async () => {
      const t = setup({ getToken: async () => TOKEN });
      t.active.id = "gone";
      t.active.at = t.store.now();
      expect(await twin(t).resumeRecent(WINDOW)).toBe(false);
      t.chat.getActive.mockRejectedValue(new Error("no host"));
      expect(await twin(t).resumeRecent(WINDOW)).toBe(false);
    });

    it("an incognito chat is never remembered as the one to resume", async () => {
      const t = setup({ getToken: async () => TOKEN, incognito: true });
      await t.s.send("hi");
      expect(t.chat.setActive).not.toHaveBeenCalledWith(expect.stringMatching(/./));
    });
  });
});


describe("deleting the open conversation", () => {
  it("removes it from the store, keeps the others and starts a new one", async () => {
    const { s, store } = setup({ init: (d) => { d.conversations.push({ id: "other", title: "Other", pinned: false, createdAt: 1, updatedAt: 1, messages: [{ role: "user", content: "keep me", at: 1 }] }); } });
    await s.send("hi");
    const before = s.getState().conversationId;
    expect(store.doc.conversations).toHaveLength(2);
    expect(await s.deleteOpen()).toBe(true);
    expect(store.doc.conversations.map((c) => c.id)).toEqual(["other"]);
    expect(s.getState().messages).toEqual([]);
    expect(s.getState().conversationId).not.toBe(before);
  });

  it("a reply still streaming is stopped first, so its partial text is not saved again", async () => {
    const { s, store, side, last } = setup();
    side.manual();
    const sending = s.send("hi");
    await vi.waitFor(() => expect(side.replies).toHaveLength(1));
    side.replies[0].push("Hel");
    await vi.waitFor(() => expect(last().content).toBe("Hel"));
    expect(await s.deleteOpen()).toBe(true);
    await sending;
    await new Promise((r) => setTimeout(r, 20));
    expect(store.doc.conversations).toHaveLength(0);
    expect(s.getState().messages).toEqual([]);
    expect(s.getState().phase).toBe("idle");
  });

  it("an incognito chat was never stored: it just clears the screen", async () => {
    const { s, store } = setup({ incognito: true });
    await s.send("hi");
    expect(await s.deleteOpen()).toBe(true);
    expect(store.patch).not.toHaveBeenCalled();
    expect(s.getState().messages).toEqual([]);
  });

  it("a chat the store refuses to remove stays open and says it failed", async () => {
    const { s, store } = setup();
    await s.send("hi");
    store.patch.mockRejectedValueOnce(new Error("disk"));
    expect(await s.deleteOpen()).toBe(false);
    expect(s.getState().messages).toHaveLength(2);
    expect(store.doc.conversations).toHaveLength(1);
  });
});

describe("attached file: loose ends", () => {
  it("the quote fallback does not keep the engine chip of a model that never answered", async () => {
    const { s, side, last } = setup();
    side.lead([{ event: "start", engine: "claude", model: "claude-sonnet-5-5" }]);
    side.manual();
    s.attach(NOTES, "file");
    const sending = s.send("tell me the risks");
    await vi.waitFor(() => expect(side.replies).toHaveLength(1));
    await vi.waitFor(() => expect(s.getState().engine).not.toBeNull());
    side.replies[0].fail("boom");
    await sending;
    expect(last().content).toContain("searched the file instead");
    expect(s.getState().engine).toBeNull();
  });

  it("deleting right after a reply waits for that reply's save, so the chat does not come back", async () => {
    const { s, store } = setup();
    const real = store.patch.getMockImplementation()!;
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    store.patch.mockImplementationOnce(async (ops: StoreOp[]) => { await gate; return real(ops); });
    const sending = s.send("hi");
    await vi.waitFor(() => expect(s.getState().phase).toBe("idle"));
    const deleting = s.deleteOpen();
    release();
    expect(await deleting).toBe(true);
    await sending;
    expect(store.doc.conversations).toHaveLength(0);
    expect(s.getState().messages).toEqual([]);
  });
});

describe("what stays attached, for the voice loop", () => {
  it("a file is kept for the chat, a screen snip is used up by one question", async () => {
    const { s } = setup();
    expect(s.getState()).toMatchObject({ attached: 0, attachedKept: false });
    s.attach(NOTES, "file");
    expect(s.getState().attachedKept).toBe(true);
    s.detach();
    expect(s.getState()).toMatchObject({ attached: 0, attachedKept: false });
    s.attach(NOTES, "snip");
    expect(s.getState().attachedKept).toBe(false);
  });

  it("a spoken question is sent unless a draft waits or a single-use source would be spent on it", () => {
    const none = { attached: 0, attachedKept: false };
    expect(voiceMaySend("", none)).toBe(true);
    expect(voiceMaySend("  half a sentence ", none)).toBe(false);
    expect(voiceMaySend("", { attached: 4, attachedKept: true })).toBe(true);
    expect(voiceMaySend("draft", { attached: 4, attachedKept: true })).toBe(false);
    expect(voiceMaySend("", { attached: 2, attachedKept: false })).toBe(false);
  });
});
