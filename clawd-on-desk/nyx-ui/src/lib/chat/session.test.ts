// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { createConversations } from "./conversations";
import type { ChatPorts } from "./ports";
import { createMoodDriver } from "./mood";
import { estimateTokens } from "./context";
import { createSession, INCOGNITO_REMEMBER, REMEMBER_FAILED, sessionSubmit, type SessionState } from "./session";
import { snipSystemBlock } from "./snip";
import { createSpeaker } from "./speaker";
import { createVoiceLoop, NO_SPEECH_MS } from "./voice-loop";
import { createFakeStore } from "./store-fake";
import type { ChatParams, Mood, StoreDoc } from "./types";

const enc = new TextEncoder();
const ev = (o: object) => enc.encode("data: " + JSON.stringify(o) + "\n\n");

/** A sidecar whose replies the test drives chunk by chunk. */
function sidecar() {
  const requests: { messages: { role: string; content: string }[]; system: string }[] = [];
  const replies: { push(t: string): void; end(): void; fail(m: string): void }[] = [];
  let auto: string[] | null = ["Hello", " there."];
  const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/api/recall")) return new Response(JSON.stringify({ indices: [] }));
    const body = JSON.parse(String(init?.body));
    requests.push(body);
    let ctrl!: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({ start(c) { ctrl = c; } });
    const r = {
      push: (t: string) => { try { ctrl.enqueue(ev({ event: "delta", content: t })); } catch { /* cancelled */ } },
      end: () => { try { ctrl.close(); } catch { /* cancelled */ } },
      fail: (m: string) => { try { ctrl.enqueue(ev({ event: "error", message: m })); } catch { /* cancelled */ } },
    };
    replies.push(r);
    if (auto) { for (const t of auto) r.push(t); r.end(); }
    return new Response(stream);
  });
  return { fetchImpl, requests, replies, manual() { auto = null; }, reply: (parts: string[]) => { auto = parts; } };
}

function setup(o: { incognito?: boolean; init?: (d: StoreDoc) => void; memory?: Partial<ChatPorts["memory"]>; params?: ChatParams; instructions?: string } = {}) {
  const store = createFakeStore((d) => { d.settings.incognito = !!o.incognito; o.init?.(d); });
  const side = sidecar();
  const moods: Mood[] = [];
  const memory = {
    recallCandidates: vi.fn(async () => ["n1"]),
    add: vi.fn(async () => ({})),
    observe: vi.fn(async () => []),
    ...o.memory,
  };
  const ports = {
    chat: { getParams: async () => o.params ?? {} },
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
  const s = createSession({ ports, url: "http://x", conversations: conv, speaker, mood, commands: null, fetchImpl: side.fetchImpl, now: store.now });
  const last = () => s.getState().messages.at(-1)!;
  const lastAssistantId = () => [...s.getState().messages].reverse().find((m) => m.role === "assistant")!.id;
  return { store, side, moods, memory, ports, conv, speaker, s, last, lastAssistantId };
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

  it("a question with a snip attached reaches the model with the block in the system text and the user message unchanged", async () => {
    const { s, side } = setup();
    s.attachSnip(SNIP);
    await s.send("what does this mean?");
    expect(side.requests).toHaveLength(1);
    expect(side.requests[0].system.startsWith("Be kind.")).toBe(true);
    expect(side.requests[0].system).toContain(snipSystemBlock(SNIP.text));
    expect(side.requests[0].messages).toEqual([{ role: "user", content: "what does this mean?" }]);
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
    expect(side.requests[1].system).toContain(snipSystemBlock(SNIP.text));
    expect(s.getState().snipThumb).toBe(SNIP.thumb);
  });

  it("detach() and newConversation() clear it", async () => {
    const { s, side } = setup();
    s.attachSnip(SNIP);
    s.detach();
    expect(s.getState().snipThumb).toBeNull();
    await s.send("one");
    expect(side.requests[0].system).not.toContain("Build failed");
    s.attachSnip(SNIP);
    s.newConversation();
    expect(s.getState().snipThumb).toBeNull();
    await s.send("two");
    expect(side.requests[1].system).not.toContain("Build failed");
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
    expect(side.requests[0].system).toContain("Disk full");
    expect(side.requests[0].system).not.toContain("Build failed");
  });

  it("attaching a file clears the snip and attaching a snip clears a file", async () => {
    const { s, side, last } = setup();
    s.attachSnip(SNIP);
    s.attach("Lunch limit: $20.", "file");
    expect(s.getState()).toMatchObject({ snipThumb: null, attached: 1 });
    await s.send("What is the lunch limit?");
    // the file path still answers with quotes and no model call
    expect(side.requests).toHaveLength(0);
    expect(last().content).toContain("Lunch limit");
    s.attach("Lunch limit: $20.", "file");
    s.attachSnip(SNIP);
    expect(s.getState()).toMatchObject({ snipThumb: SNIP.thumb, attached: 0 });
    // the quote-only path must not capture a snip question
    await s.send("what does this mean?");
    expect(side.requests).toHaveLength(1);
    expect(side.requests[0].system).toContain(snipSystemBlock(SNIP.text));
  });

  it("memory.observe is not called for a turn that used a snip and is called for one that did not", async () => {
    const { s, memory } = setup();
    s.attachSnip(SNIP);
    await s.send("what does this mean?");
    await quiet();
    expect(memory.observe).not.toHaveBeenCalled();
    s.detach();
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
    expect(side.requests[0].system).toContain(snipSystemBlock(SNIP.text));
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
    expect(side.requests[1].system).toContain(snipSystemBlock(SNIP.text));
    expect(side.requests[1].messages).toEqual([{ role: "user", content: "what does this mean?" }]);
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
