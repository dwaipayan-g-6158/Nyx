// The chat session: messages, streaming, stop and regenerate, notes recall,
// "Remember that", persona commands, attachments and document runs. React only
// renders getState(). One turn counter guards every await, so a late chunk or a
// late result from a stopped turn never lands; the reply is stored once, on
// completion (or on Stop, flagged stopped in the session only).
import type { Commands } from "./commands";
import { buildSystem, DEFAULT_CTX_WINDOW_TOKENS, fitTurns } from "./context";
import type { Conversations } from "./conversations";
import { MAX_MESSAGE_CHARS } from "./conversations";
import { ATTACH_CHARS, LITERAL_CHARS, planDocumentTurns, type DocumentPlan } from "./documents";
import type { EngineInfo } from "./engine";
import type { MoodDriver } from "./mood";
import { createRecallRank, notesPrompt, selectNotes, type RankFn } from "./notes";
import { buildPassages, groundedQuestion, isOverview, type PassageKind } from "./passages";
import type { ChatPorts } from "./ports";
import { readSavedSnip, snipTurn, withSnipPicture, type SnipAttachment, type SnipImage } from "./snip";
import { streamReply } from "./stream";
import type { ChatMessage, ChatParams, DocAction, Msg, StoreDoc } from "./types";

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
export type SessionSpeaker = {
  stream(force?: boolean): (delta: string, final?: boolean) => void;
  speak(text: string, force?: boolean): Promise<boolean>;
  stop(): void;
  /** When present, the success mood waits until the reply has been spoken. */
  drained?(): Promise<boolean>;
};
export type SessionState = {
  messages: ChatMessage[];
  phase: "idle" | "thinking" | "streaming";
  conversationId: string;
  incognito: boolean;
  error: string | null;
  /** Passages in the attached text, 0 when nothing is attached. */
  attached: number;
  /** The thumbnail of the attached screen snip, null when none. */
  snipThumb: string | null;
  /** True while the attachment stays for the whole chat (a file); a copied snip or a picture's text is used up by one question. */
  attachedKept: boolean;
  /** Session override of the thinking mode; null follows chat.getParams().thinking. */
  thinking: boolean | null;
  /** The model's reasoning for the current turn (thinking mode). */
  think: string;
  /** Progress text of a persona command or document run. */
  progress: string;
  /** The engine the gateway named for the latest reply; null before one, for an old gateway and after a new conversation. */
  engine: EngineInfo | null;
};

export const INCOGNITO_REMEMBER = "Incognito is on, so I won't save that.";
export const REMEMBER_SAVED = "Saved on this device. Manage notes in Memory.";
export const REMEMBER_FAILED = "I couldn't save that.";
export const MODEL_UNREACHABLE = "I couldn’t reach the model, so I searched the file instead.";
const SEED_MESSAGES = 12;
const NOTE_CHARS = 500;
const MERGE_PART_CHARS = 1200;
const ACTION_LABEL: Record<DocAction, string> = {
  summarize: "Summarize", extract: "Extract key points from", ask: "Ask about", risks: "Find risks in", rewrite: "Rewrite", translate: "Translate",
};

class Voided extends Error {}

// Streamed text reaches the screen once per animation frame: a fast stream would otherwise
// re-render the thread for every token. Any other change emits at once and takes the pending text along.
function requestFrame(cb: () => void): unknown {
  return typeof requestAnimationFrame === "function" ? requestAnimationFrame(cb) : setTimeout(cb, 16);
}
function cancelFrame(id: unknown) {
  if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(id as number);
  else clearTimeout(id as ReturnType<typeof setTimeout>);
}

/** The text in a code fence that no backtick run inside it can close, so its lines stay as they are. */
function fenced(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}\n${text}\n${fence}`;
}

export function createSession(o: {
  ports: ChatPorts;
  url: string;
  conversations: Conversations;
  speaker?: SessionSpeaker | null;
  mood?: MoodDriver | null;
  commands?: Commands | null;
  fetchImpl?: FetchLike;
  rank?: RankFn;
  now?: () => number;
  /** The gateway token for X-Nyx-Token, asked once per reply. A failure or an empty token sends no header. */
  getToken?: () => Promise<string>;
}) {
  const now = o.now ?? (() => Date.now());
  const fetchImpl = o.fetchImpl ?? ((u: string, i?: RequestInit) => fetch(u, i));
  const rank = o.rank ?? createRecallRank(o.url, fetchImpl);
  const subs = new Set<(s: SessionState) => void>();
  const mood = (m: Parameters<MoodDriver["set"]>[0]) => { try { o.mood?.set(m); } catch { /* optional */ } };
  const moodDone = (ok: boolean) => { try { o.mood?.done(ok); } catch { /* optional */ } };

  let messages: ChatMessage[] = [];
  let phase: SessionState["phase"] = "idle";
  let conversationId = o.conversations.newId();
  let createdAt = now();
  let incognito = false;
  let error: string | null = null;
  let thinking: boolean | null = null;
  let think = "";
  let progress = "";
  let engine: EngineInfo | null = null;
  let tokenPromise: Promise<string> | null = null;
  let index: ReturnType<typeof buildPassages> | null = null;
  /** A screen snip: its text, and with Claude its picture, go with every question until the chip is removed. The host keeps it with the conversation. */
  let snip: SnipAttachment | null = null;
  /** A turn of this conversation read a snip: its replies paraphrase screen text, so the chat stays out of long-term memory. */
  let snipUsed = false;
  /** A chat an older Nyx marked local-only (a snip once kept the chat off Claude): it keeps that promise and stays on the local model. */
  let inheritedLocalOnly = false;
  /** The snip the host holds for the open conversation: saved once, and removed when the chip goes. */
  let savedSnip: SnipAttachment | null = null;
  /** The attached text, kept beside its index: a file is asked about again and again, and a summary reads all of it. */
  let source: { text: string; kind: string } | null = null;
  let contextStart = 0;
  let seed: Msg[] = [];
  let seeded = false;
  /** Decided at a conversation's first turn: a conversation begun in incognito is never stored. */
  let convIncognito: boolean | null = null;
  let turnId = 0;
  let current: AbortController | null = null;
  let feed: ((delta: string, final?: boolean) => void) | null = null;
  let pendingUser = false;
  let snapshot = build();
  let frame: unknown = null;

  function build(): SessionState {
    return { messages, phase, conversationId, incognito, error, attached: index?.count ?? 0, attachedKept: !!index && source?.kind === "file", snipThumb: snip?.thumb ?? null, thinking, think, progress, engine };
  }
  function emit() {
    if (frame !== null) { cancelFrame(frame); frame = null; }
    snapshot = build();
    for (const cb of subs) cb(snapshot);
  }
  function emitSoon() {
    if (frame === null) frame = requestFrame(() => { frame = null; emit(); });
  }
  function msg(role: ChatMessage["role"], content: string): ChatMessage {
    const at = now();
    return { id: `${at}-${messages.length}`, role, content, at };
  }
  function push(m: ChatMessage) { messages = [...messages, m]; }
  function update(id: string, fn: (m: ChatMessage) => ChatMessage) { messages = messages.map((m) => (m.id === id ? fn(m) : m)); }

  async function readDoc(): Promise<StoreDoc | null> {
    try { return await o.ports.store.read(); } catch { return null; }
  }

  /** Reads incognito fresh; at a conversation's first turn also fixes its incognito and its recall seed. */
  async function beginTurn(): Promise<boolean> {
    const doc = await readDoc();
    incognito = doc ? !!doc.settings?.incognito : true;
    // Latched: once any turn runs under incognito, the conversation is never stored.
    convIncognito = convIncognito === true || incognito;
    if (!seeded) {
      seeded = true;
      if (doc?.settings?.recall && !incognito) {
        const mine = o.conversations.resolve(conversationId);
        const latest = doc.conversations.filter((c) => c.id !== mine && c.messages.length).sort((a, b) => b.updatedAt - a.updatedAt)[0];
        if (latest) seed = latest.messages.slice(-SEED_MESSAGES).map(({ role, content }) => ({ role, content }));
        // A seed from a chat that read a screen snip carries that screen's text: this chat stays out of long-term memory too,
        // and a chat an older Nyx kept off Claude keeps this one off it as well.
        if (latest?.localOnly) inheritedLocalOnly = true;
        if (latest?.localOnly || latest?.snipped) snipUsed = true;
      }
    }
    return incognito || convIncognito;
  }

  /** The latest save, so deleting the open chat can wait for it instead of racing it. */
  let saving: Promise<unknown> = Promise.resolve();

  async function persist(): Promise<boolean> {
    if (convIncognito !== false) return false;
    // Everything the follow-up needs is read now: a New chat may reset the session before the save lands.
    const cid = conversationId;
    const run = o.conversations
      .save({ id: cid, createdAt, messages: messages.filter((m) => !m.note).map(({ role, content, at }) => ({ role, content, at })), localOnly: inheritedLocalOnly, snipped: snipUsed })
      .then(async (ok) => {
        if (ok) await afterSave(cid);
        return ok;
      });
    saving = run.catch(() => {});
    return run;
  }

  /** Once the thread is saved: remember it as the chat to resume, and keep its snip beside it. Never throws. */
  async function afterSave(cid: string) {
    const id = o.conversations.resolve(cid);
    const open = cid === conversationId;
    if (open) { try { void Promise.resolve(o.ports.chat.setActive(id)).catch(() => {}); } catch { /* optional */ } }
    const s = open ? snip : null;
    if (!s || s === savedSnip) return;
    try {
      await o.ports.chat.snipSave(id, s);
    } catch {
      return; // the next save tries again
    }
    savedSnip = s;
    if (!snip) removeSaved(id); // the chip went while it saved
  }

  /** A host call the chat does not depend on: a missing or failing method gives the fallback. */
  async function hostCall<T>(fn: () => Promise<T> | T, fallback: T): Promise<T> {
    try { return await fn(); } catch { return fallback; }
  }

  /** Drops the host's copy of the open conversation's snip. Never throws. */
  function removeSaved(id = o.conversations.resolve(conversationId)) {
    if (!savedSnip) return;
    savedSnip = null;
    try { void Promise.resolve(o.ports.chat.snipRemove(id)).catch(() => {}); } catch { /* optional */ }
  }

  /** Tells the host which saved chat a window opened soon after should resume; null for none. Never throws. */
  function setActive(id: string | null) {
    try { void Promise.resolve(o.ports.chat.setActive(id)).catch(() => {}); } catch { /* optional */ }
  }

  /** Completed exchanges plus the current user turn: a stopped or failed turn never reaches the model. */
  function contextMessages(): Msg[] {
    const list = messages.slice(contextStart).filter((m) => !m.note);
    const out: Msg[] = [];
    list.forEach((m, i) => {
      if (m.role === "assistant") {
        if (m.content && !m.stopped) out.push({ role: m.role, content: m.content });
        return;
      }
      const next = list[i + 1];
      const current = i === list.length - 1;
      if (current || (next?.role === "assistant" && next.content && !next.stopped)) out.push({ role: m.role, content: m.content });
    });
    return out;
  }

  function doneAfterSpeech(id: number) {
    const spoken = o.speaker?.drained?.();
    if (!spoken) { moodDone(true); return; }
    void spoken.then((ok) => { if (ok && id === turnId) moodDone(true); }, () => {});
  }

  async function prepare(query: string, withNotes = true) {
    const params: ChatParams = await o.ports.chat.getParams().then((p) => p || {}, () => ({}));
    const [instructions, candidates] = await Promise.all([
      o.ports.personality.getInstructions().then((s) => (typeof s === "string" ? s : ""), () => ""),
      withNotes ? o.ports.memory.recallCandidates().then((a) => (Array.isArray(a) ? a : []), () => [] as string[]) : Promise.resolve([] as string[]),
    ]);
    const notes = withNotes ? await selectNotes(candidates, query, rank) : [];
    return {
      params,
      system: buildSystem({ instructions, notes: notesPrompt(notes) }),
      thinking: thinking ?? !!params.thinking,
      maxNew: params.max_new_tokens || 768,
      window: params.ctxWindowTokens || DEFAULT_CTX_WINDOW_TOKENS,
    };
  }

  /** The token for the reply under way; "" when there is none. Never rejects. */
  function askToken(): Promise<string> {
    try {
      return Promise.resolve(o.getToken?.()).then((t) => (typeof t === "string" ? t : ""), () => "");
    } catch {
      return Promise.resolve("");
    }
  }

  async function generate(id: number, ctrl: AbortController, turns: Msg[], system: string, params: ChatParams, withThinking: boolean, onDelta: (t: string) => void, picture?: SnipImage): Promise<string> {
    let text = "";
    tokenPromise ??= askToken();
    const token = await tokenPromise;
    if (id !== turnId) throw new Voided();
    // The picture rides only on a request that carries the token: the gateway hands it to Claude and never to the local model.
    const sent = picture && token ? withSnipPicture(turns, picture) : turns;
    for await (const ev of streamReply({ url: o.url, messages: sent, system, params, thinking: withThinking, signal: ctrl.signal, token, fetchImpl })) {
      if (id !== turnId) throw new Voided();
      if (ev.kind === "engine") { const { kind: _kind, ...info } = ev; engine = info; emit(); continue; }
      if (ev.kind === "think") { think += ev.text; emitSoon(); continue; }
      text += ev.text;
      onDelta(ev.text);
    }
    if (id !== turnId) throw new Voided();
    return text;
  }

  /** Streams into one assistant message created on the first delta. */
  function streamTarget(regenerable = true) {
    let mid: string | null = null;
    return {
      get id() { return mid; },
      delta(t: string) {
        if (!mid) {
          const m = regenerable ? msg("assistant", "") : { ...msg("assistant", ""), canRegenerate: false };
          mid = m.id;
          push(m);
          phase = "streaming";
          pendingUser = false;
          progress = "";
          feed = o.speaker?.stream() ?? null;
        }
        update(mid, (m) => ({ ...m, content: m.content + t }));
        feed?.(t);
        emitSoon();
      },
    };
  }

  function fail(id: number, err: unknown, mid: string | null) {
    if (err instanceof Voided || id !== turnId) return;
    current = null;
    feed = null;
    o.speaker?.stop();
    if (mid) update(mid, (m) => ({ ...m, stopped: true }));
    pendingUser = false;
    error = "Reply interrupted: " + (err instanceof Error ? err.message : String(err));
    phase = "idle";
    progress = "";
    emit();
    moodDone(false);
  }

  async function finishLiteral(id: number, text: string, ok = true, speak = true): Promise<boolean> {
    if (id !== turnId) return false;
    push({ ...msg("assistant", text), canRegenerate: false });
    pendingUser = false;
    phase = "idle";
    progress = "";
    emit();
    if (speak) void o.speaker?.speak(text);
    await persist();
    if (ok) doneAfterSpeech(id);
    else moodDone(false);
    return true;
  }

  /**
   * A reply from the model. With `grounded` (an attached file) the request's last turn carries the passages that best
   * match the question; the thread and the store keep the plain question. Such a reply is not regenerable, feeds neither
   * the recalled notes nor the long-term memory, and when the model cannot be reached the quoted lines answer instead.
   */
  async function modelTurn(id: number, userText: string, quiet: boolean, grounded: ReturnType<typeof buildPassages> | null = null): Promise<boolean> {
    const ctrl = new AbortController();
    current = ctrl;
    think = "";
    // This turn's snip, kept even if the owner removes it while the reply streams.
    const used = snip;
    if (used) snipUsed = true;
    // An incognito conversation stays on the local model: no token is asked for or sent. Decided per reply.
    // So does a chat an older Nyx marked local-only. Any other chat, a snip chat included, uses Claude when it is connected.
    tokenPromise = quiet || inheritedLocalOnly ? Promise.resolve("") : null;
    mood("thinking");
    const target = streamTarget(!grounded);
    try {
      const c = await prepare(userText, !grounded);
      if (id !== turnId) return false;
      const system = c.system;
      const history = [...seed, ...contextMessages()];
      // The screen text goes in front of this question only; the thread and the store keep the plain question.
      if (used && history.at(-1)?.role === "user") history[history.length - 1] = { role: "user", content: snipTurn(used.text, history[history.length - 1].content) };
      if (grounded && history.at(-1)?.role === "user") history[history.length - 1] = { role: "user", content: groundedQuestion(grounded.pick(userText), userText) };
      const turns = fitTurns(history, system, c.maxNew, c.window);
      const reply = await generate(id, ctrl, turns, system, c.params, c.thinking, (t) => target.delta(t), used?.image);
      feed?.("", true);
      feed = null;
      if (!reply.trim()) throw new Error("No reply received");
      current = null;
      phase = "idle";
      emit();
      await persist();
      if (!quiet && !grounded && !snipUsed) {
        const turns2 = [{ role: "user" as const, content: userText }, { role: "assistant" as const, content: reply.slice(0, MAX_MESSAGE_CHARS) }];
        Promise.resolve().then(() => o.ports.memory.observe({ turns: turns2 })).catch(() => {});
      }
      doneAfterSpeech(id);
      return true;
    } catch (err) {
      // Nothing has streamed yet: the lines the file itself holds still answer the question.
      if (grounded && !target.id && !(err instanceof Voided) && id === turnId) {
        current = null;
        feed = null;
        engine = null;
        think = "";
        return finishLiteral(id, MODEL_UNREACHABLE + "\n\n" + grounded.answer(userText));
      }
      fail(id, err, target.id);
      return false;
    }
  }

  async function stop(): Promise<void> {
    if (phase === "idle") return;
    turnId++;
    current?.abort();
    current = null;
    o.speaker?.stop();
    feed = null;
    progress = "";
    const last = [...messages].reverse().find((m) => !m.note);
    if (phase === "streaming" && last?.role === "assistant") {
      update(last.id, (m) => ({ ...m, stopped: true }));
      pendingUser = false;
      phase = "idle";
      emit();
      mood("idle");
      await persist();
      return;
    }
    if (pendingUser && last?.role === "user") messages = messages.filter((m) => m !== last);
    pendingUser = false;
    phase = "idle";
    emit();
    mood("idle");
  }

  /** Resolves true when the turn got a reply, false when it was stopped, voided or failed. */
  async function send(raw: string): Promise<boolean> {
    const text = raw.trim().slice(0, MAX_MESSAGE_CHARS);
    if (!text) return false;
    if (phase !== "idle") await stop();
    const id = ++turnId;
    error = null;
    // The chip describes the reply in front of the owner: clear it before any routing.
    engine = null;
    push(msg("user", text));
    pendingUser = true;
    phase = "thinking";
    emit();
    const quiet = await beginTurn();
    if (id !== turnId) return false;
    emit();

    // A copied snip or a picture's text is answered once with quotes and no model call. A file stays attached and goes to the model below.
    if (index && source?.kind !== "file") {
      const answer = index.answer(text);
      index = null;
      source = null;
      return finishLiteral(id, answer);
    }

    const remember = text.match(/^remember (?:that )?(.+)$/i);
    if (remember) {
      mood("remembering");
      if (quiet) return finishLiteral(id, INCOGNITO_REMEMBER);
      try {
        await o.ports.memory.add({ text: remember[1].trim(), category: "general" });
        return finishLiteral(id, REMEMBER_SAVED);
      } catch {
        return finishLiteral(id, REMEMBER_FAILED, false);
      }
    }

    if (o.commands) {
      try {
        const r = await o.commands.tryHandle(text, (p) => { if (id === turnId) { progress = p; emit(); } });
        if (id !== turnId) return false;
        if (r) {
          if (r.persona && r.persona !== "default" && thinking !== false) thinking = false;
          const done = await finishLiteral(id, r.text, r.ok);
          if (r.resetHistory) { contextStart = messages.length; seed = []; }
          return done;
        }
      } catch {
        // Commands are optional; fall through to chat.
      }
      if (id !== turnId) return false;
    }
    if (index && source) {
      if (isOverview(text)) {
        mood("reading");
        return streamPlan(id, quiet, planDocumentTurns("summarize", source.text), "the attached file", "summarize");
      }
      return modelTurn(id, text, quiet, index);
    }
    return modelTurn(id, text, quiet);
  }

  async function regenerate(assistantId: string): Promise<boolean> {
    if (phase !== "idle") await stop();
    const at = messages.findIndex((m) => m.id === assistantId && m.role === "assistant");
    if (at < 0 || messages[at].canRegenerate === false) return false;
    let u = at - 1;
    while (u >= 0 && messages[u].role !== "user") u--;
    if (u < 0) return false;
    const userText = messages[u].content;
    messages = messages.slice(0, at);
    const id = ++turnId;
    error = null;
    engine = null;
    pendingUser = false;
    phase = "thinking";
    emit();
    const quiet = await beginTurn();
    if (id !== turnId) return false;
    return modelTurn(id, userText, quiet);
  }

  function attach(text: string, kind: PassageKind | string): number {
    source = { text: text.slice(0, ATTACH_CHARS), kind };
    index = buildPassages(source.text, kind);
    snip = null;
    removeSaved();
    emit();
    return index.count;
  }

  /** A snip and an attached text never stay together: the composer shows one chip, and one turn reads one source. The latest wins. */
  function attachSnip(s: SnipAttachment) {
    snip = { ...s, capturedAt: s.capturedAt ?? now() };
    index = null;
    source = null;
    emit();
  }

  /** Streams the model's answer to a document plan into one assistant message (a summary, key points, a rewrite). True when it replied. */
  async function streamPlan(id: number, quiet: boolean, plan: DocumentPlan, label: string, action: DocAction): Promise<boolean> {
    const ctrl = new AbortController();
    current = ctrl;
    think = "";
    tokenPromise = quiet || inheritedLocalOnly ? Promise.resolve("") : null;
    const target = streamTarget(false);
    try {
      const c = await prepare(label, false);
      if (id !== turnId) return false;
      const ask = (prompt: string, onDelta: (t: string) => void) => generate(id, ctrl, [{ role: "user", content: prompt }], c.system, c.params, false, onDelta);
      if (plan.merge && plan.turns.length > 1) {
        const parts: string[] = [];
        for (const [i, prompt] of plan.turns.entries()) {
          progress = `Reading part ${i + 1} of ${plan.turns.length}…`;
          emit();
          parts.push((await ask(prompt, () => {})).trim());
        }
        const merged = plan.merge.replace("{{parts}}", parts.map((p, i) => `Part ${i + 1}:\n${p.slice(0, MERGE_PART_CHARS)}`).join("\n\n"));
        await ask(merged, (t) => target.delta(t));
      } else {
        for (const [i, prompt] of plan.turns.entries()) {
          if (i > 0) target.delta("\n\n");
          await ask(prompt, (t) => target.delta(t));
        }
      }
      if (!target.id) throw new Error("No reply received");
      if (plan.truncated) {
        const limit = action === "rewrite" || action === "translate" ? "5,000" : "20,000";
        update(target.id, (m) => ({ ...m, content: m.content + `\n\n(I read the first ${limit} characters.)` }));
      }
      feed?.("", true);
      feed = null;
      current = null;
      phase = "idle";
      progress = "";
      emit();
      await persist();
      doneAfterSpeech(id);
      return true;
    } catch (err) {
      fail(id, err, target.id);
      return false;
    }
  }

  async function runDocument(d: { name: string; text: string; action: DocAction }): Promise<boolean> {
    if (phase !== "idle") await stop();
    engine = null;
    mood("reading");
    // A dropped picture arrives as the text Windows OCR read from it.
    const image = d.name.split(", ").every((n) => /\.(png|jpe?g|bmp)$/i.test(n));
    const sheet = !image && /\.(xlsx|csv)$/i.test(d.name);
    const plan = planDocumentTurns(d.action, d.text, image ? "image" : sheet ? "sheet" : "text");
    if (plan.mode === "attach") {
      const count = attach(d.text, image ? "snip" : "file");
      const next = image ? "Ask me about it and I'll quote the matching lines." : "Ask me about it, or for a summary.";
      push({ ...msg("assistant", `I read ${d.name} (${count} passages${plan.truncated ? ", first 50,000 characters" : ""}). ${next}`), canRegenerate: false });
      emit();
      mood("idle");
      return true;
    }
    const id = ++turnId;
    error = null;
    push(msg("user", plan.mode === "literal" ? `Extract text from ${d.name}` : `${ACTION_LABEL[d.action]} ${d.name}`));
    pendingUser = true;
    phase = "thinking";
    emit();
    const quiet = await beginTurn();
    if (id !== turnId) return false;
    if (plan.mode === "literal") return finishLiteral(id, fenced(d.text.slice(0, LITERAL_CHARS)) + (plan.truncated ? `\n\n(Showing the first ${LITERAL_CHARS.toLocaleString("en-US")} characters.)` : ""), true, false);
    return streamPlan(id, quiet, plan, d.name, d.action);
  }

  function reset() {
    messages = [];
    conversationId = o.conversations.newId();
    createdAt = now();
    contextStart = 0;
    seed = [];
    seeded = false;
    convIncognito = null;
    index = null;
    snip = null;
    snipUsed = false;
    inheritedLocalOnly = false;
    savedSnip = null;
    source = null;
    error = null;
    think = "";
    engine = null;
  }

  /** Nothing has been typed, attached or sent in this window yet. */
  function untouched() {
    return phase === "idle" && !messages.length && !snip && !index && !source && !pendingUser;
  }

  /**
   * Opens a saved conversation with the snip the host kept for it. With `ifUntouched` (a window resuming the last chat) it gives up,
   * changing nothing, when the owner typed, sent or attached something while the chat and its snip were being fetched.
   */
  async function openSaved(id: string, ifUntouched: boolean): Promise<boolean> {
    if (phase !== "idle" && !ifUntouched) await stop();
    const c = await o.conversations.load(id);
    if (!c) return false;
    const kept = readSavedSnip(await hostCall(() => o.ports.chat.snipLoad(c.id), null));
    if (ifUntouched && !untouched()) return false;
    reset();
    // The markers the store kept: an older Nyx kept this chat on the local model; a snip was read in it, so it stays out of long-term memory.
    inheritedLocalOnly = c.localOnly === true;
    snipUsed = c.localOnly === true || c.snipped === true;
    // The snip the host kept for it, unless it has expired or was deleted. It is already saved: it is not saved again.
    snip = kept;
    savedSnip = kept;
    messages = c.messages.map((m, i) => ({ id: `${m.at}-${i}`, role: m.role, content: m.content, at: m.at }));
    conversationId = c.id;
    createdAt = c.createdAt;
    seeded = true;
    convIncognito = false;
    setActive(c.id);
    emit();
    return true;
  }

  return {
    getState: () => snapshot,
    subscribe(cb: (s: SessionState) => void) { subs.add(cb); return () => { subs.delete(cb); }; },
    send,
    stop,
    regenerate,
    attach,
    attachSnip,
    detach() { index = null; source = null; snip = null; removeSaved(); emit(); },
    /** A display-only note (a toast's text): shown in the thread, never sent to the model and never saved. */
    say(text: string) {
      const note = text.trim().slice(0, NOTE_CHARS);
      if (!note) return;
      push({ ...msg("assistant", note), canRegenerate: false, note: true });
      emit();
    },
    runDocument,
    newConversation() {
      if (phase !== "idle") void stop();
      reset();
      setActive(null);
      emit();
    },
    openConversation: (id: string) => openSaved(id, false),
    /**
     * A freshly opened chat window picks up where the owner left off: the saved chat used last, with its snip, when it was used
     * within `windowMs`. False (and nothing changes) when the window was already used, none was used lately, or it was deleted.
     */
    async resumeRecent(windowMs: number): Promise<boolean> {
      if (!untouched()) return false;
      const active = await hostCall(() => o.ports.chat.getActive(), null);
      if (!active || typeof active.id !== "string" || !Number.isFinite(active.at) || now() - active.at > windowMs) return false;
      return openSaved(active.id, true);
    },
    /** A persona or personality swap: the thread stays on screen, the model starts from what comes next. */
    resetContext() { contextStart = messages.length; seed = []; emit(); },
    /**
     * Deletes the open conversation from the store and starts a new one. A reply still streaming is stopped first: stop()
     * saves the partial thread, and that save must land before the removal, not after it. False when the store kept the chat.
     */
    async deleteOpen(): Promise<boolean> {
      if (phase !== "idle") await stop();
      await saving;
      const stored = await o.conversations.load(conversationId);
      const storeId = o.conversations.resolve(conversationId);
      if (stored && !(await o.conversations.remove(conversationId))) return false;
      removeSaved(storeId);
      reset();
      setActive(null);
      emit();
      return true;
    },
    setThinking(v: boolean | null) { thinking = v; emit(); },
  };
}
export type Session = ReturnType<typeof createSession>;

/**
 * The voice loop's submit for a session: an aborted signal (interrupt, end) stops
 * the turn, and a failed or stopped turn rejects so a hands-free loop ends
 * instead of relistening after an error.
 */
export function sessionSubmit(session: Pick<Session, "send" | "stop" | "getState">) {
  return async (text: string, signal: AbortSignal): Promise<void> => {
    if (signal.aborted) return;
    const onAbort = () => { void session.stop(); };
    signal.addEventListener("abort", onAbort, { once: true });
    try {
      const ok = await session.send(text);
      if (!ok && !signal.aborted) throw new Error(session.getState().error || "No reply");
    } finally {
      signal.removeEventListener("abort", onAbort);
    }
  };
}

/**
 * Whether a transcript may be sent on its own: not while a draft waits in the composer, and not while a single-use
 * source (a copied snip or a picture's text) is attached, which a misheard question would use up. A file stays attached,
 * so it never blocks, and neither does a screen snip from the snip button (attachSnip), which is not counted in attached.
 */
export function voiceMaySend(draft: string, state: Pick<SessionState, "attached" | "attachedKept">): boolean {
  return !draft.trim() && (state.attached === 0 || state.attachedKept);
}
