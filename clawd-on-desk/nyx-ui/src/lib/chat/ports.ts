// Typed access to the host domains the chat uses (contracts C2, C7, C11, C14, C16).
// Domains that are not registered reject; callers treat that as a missing feature.
import type { NyxBridge } from "@/lib/bridge";
import type { I18nPayload } from "./commands";
import type { SnipAttachment, SnipResult } from "./snip";
import type { ChatParams, DocAction, Mood, StoreDoc, StoreOp, StorePort, Task } from "./types";

export type ChatMode = "compact" | "conversation" | "workspace";
export type Intent = {
  mode?: ChatMode;
  voice?: boolean;
  ask?: string;
  note?: string;
  /** What the host read from a screen snip it ran for the radial ring's Screen item. */
  snip?: SnipResult;
  document?: { name: string; text: string; action: DocAction; truncated: boolean };
};
export type Size = { width: number; height: number };
export type Result = { ok: boolean; error?: string };

/** One method per chat domain handler (plan A1 Task 4). */
export type ChatApi = {
  open(o?: { mode?: ChatMode }): Promise<unknown>;
  startVoice(): Promise<unknown>;
  startWithDocument(o: { paths: string[]; action: DocAction }): Promise<unknown>;
  ask(text: string, source?: string): Promise<unknown>;
  takeIntent(): Promise<Intent | null>;
  setMode(mode: ChatMode): Promise<Size | unknown>;
  hold(busy: boolean): Promise<unknown>;
  ensureSidecar(): Promise<Result | void>;
  getParams(): Promise<ChatParams>;
  /** The per-run gateway token; "" when the host cannot give one. Never rejects. */
  gatewayToken(): Promise<string>;
  getI18n(): Promise<I18nPayload>;
  voices(): Promise<string[]>;
  speak(o: { text: string; voice?: string; rate?: number }): Promise<boolean | unknown>;
  stopSpeech(): Promise<unknown>;
  neural(o: { text: string; voice: string; rate?: number }): Promise<string>;
  installVoice(): Promise<unknown>;
  readContext(kind: "file" | "snip"): Promise<string | null>;
  /** Drag a screen region (Windows only); the host reads its text and answers with the result. */
  snip(): Promise<SnipResult>;
  loadAdapter(path: string | null): Promise<{ ok: boolean; error?: string; persona?: string }>;
  /** Keeps a conversation's snip (encrypted, three days from capture) on this PC; `id` is the store's conversation id. */
  snipSave(id: string, snip: SnipAttachment): Promise<void>;
  /** The snip kept for a conversation; null when none, or when it has expired. */
  snipLoad(id: string): Promise<unknown>;
  snipRemove(id: string): Promise<void>;
  /** The saved chat used last and when: set after each save, cleared by New chat and by deleting the open chat. */
  setActive(id: string | null): Promise<void>;
  getActive(): Promise<{ id: string; at: number } | null>;
};

export function createChatApi(bridge: Pick<NyxBridge, "invoke">): ChatApi {
  const call = <T>(method: string, payload?: unknown) => bridge.invoke("chat", method, payload) as Promise<T>;
  return {
    open: (o = {}) => call("open", o),
    startVoice: () => call("startVoice"),
    startWithDocument: (o) => call("startWithDocument", o),
    ask: (text, source) => call("ask", source ? { text, source } : { text }),
    takeIntent: () => call("takeIntent"),
    setMode: (mode) => call("setMode", { mode }),
    hold: (busy) => call("hold", { busy }),
    ensureSidecar: () => call("ensureSidecar"),
    getParams: () => call("getParams"),
    gatewayToken: async () => {
      try {
        const token = await call<unknown>("getGatewayToken");
        return typeof token === "string" ? token : "";
      } catch {
        return "";
      }
    },
    getI18n: () => call("getI18n"),
    voices: () => call("voices"),
    speak: (o) => call("speak", o),
    stopSpeech: () => call("stopSpeech"),
    neural: (o) => call("neural", o),
    installVoice: () => call("installVoice"),
    readContext: (kind) => call("readContext", { kind }),
    snip: () => call("snip"),
    loadAdapter: (path) => call("loadAdapter", { path }),
    snipSave: (id, snip) => call<unknown>("snipSave", { id, snip }).then(() => undefined),
    snipLoad: (id) => call("snipLoad", { id }),
    snipRemove: (id) => call<unknown>("snipRemove", { id }).then(() => undefined),
    setActive: (id) => call<unknown>("setActive", { id }).then(() => undefined),
    getActive: () => call("getActive"),
  };
}

export type MoodPort = { set(mood: Mood): Promise<void>; level(level: number): Promise<void> };

/** Never throws or rejects: plan B's mood domain may be missing. */
export function createMoodPort(raw: (method: "set" | "level", payload: unknown) => Promise<unknown>): MoodPort {
  const safe = (method: "set" | "level", payload: unknown) => {
    try {
      return Promise.resolve(raw(method, payload)).then(() => undefined, () => undefined);
    } catch {
      return Promise.resolve();
    }
  };
  return { set: (mood) => safe("set", { mood }), level: (level) => safe("level", { level }) };
}

export type MemoryPort = {
  recallCandidates(): Promise<string[]>;
  add(o: { text: string; category?: string }): Promise<unknown>;
  observe(o: { turns: { role: "user" | "assistant"; content: string }[] }): Promise<unknown>;
};
export type TasksPort = {
  list(): Promise<Task[]>;
  add(o: { text: string; due?: number; source?: "manual" | "brief" }): Promise<Task>;
  toggle(id: string): Promise<Task>;
  remove(id: string): Promise<void>;
};
export type ChatPorts = {
  chat: ChatApi;
  store: StorePort;
  tasks: TasksPort;
  memory: MemoryPort;
  mood: MoodPort;
  personality: { getInstructions(): Promise<string> };
};

export function createChatPorts(bridge: Pick<NyxBridge, "invoke">): ChatPorts {
  const call = <T>(domain: string, method: string, payload?: unknown) => bridge.invoke(domain, method, payload) as Promise<T>;
  return {
    chat: createChatApi(bridge),
    store: { read: () => call<StoreDoc>("store", "read"), patch: (ops: StoreOp[]) => call<StoreDoc>("store", "patch", ops) },
    tasks: {
      list: () => call("tasks", "list"),
      add: (o) => call("tasks", "add", o),
      toggle: (id) => call("tasks", "toggle", id),
      remove: (id) => call("tasks", "remove", id),
    },
    memory: {
      recallCandidates: () => call("memory", "recallCandidates"),
      add: (o) => call("memory", "add", o),
      observe: (o) => call("memory", "observe", o),
    },
    mood: createMoodPort((method, payload) => call("mood", method, payload)),
    personality: { getInstructions: () => call("personality", "getInstructions") },
  };
}
