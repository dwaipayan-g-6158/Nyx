// Owns the chat runtime for the window: session, sidecar health, speaker, voice
// loop and the pet's mood. Everything is created inside one effect and disposed
// by its cleanup, so React StrictMode's double mount gets two clean runtimes.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { NyxBridge } from "@/lib/bridge";
import { initA11y } from "@/lib/a11y";
import { createCommands, type Commands, type I18nPayload } from "@/lib/chat/commands";
import { createConversations, type Conversations } from "@/lib/chat/conversations";
import { createHealth, type Health, type HealthState } from "@/lib/chat/health";
import { createMoodDriver, type MoodDriver } from "@/lib/chat/mood";
import { createChatPorts, type ChatMode, type ChatPorts, type Intent } from "@/lib/chat/ports";
import { createSession, type Session, type SessionState } from "@/lib/chat/session";
import type { Speaker } from "@/lib/chat/speaker";
import type { Task } from "@/lib/chat/types";
import type { VoiceLoop, VoiceState } from "@/lib/chat/voice-loop";
import { createVoicePrefs, type VoicePrefsStore } from "@/lib/chat/voice-prefs";
import type { TasksPanelPort } from "@/surfaces/tools-panel/TasksPanel";
import { createVoice } from "./voice/useVoice";

export const DEFAULT_SIDECAR_URL = "http://127.0.0.1:18765";
export const HOLD_RELEASE_MS = 800;
/** A chat window opened within this long of the last chat activity picks that conversation up again, with its snip. */
export const RESUME_WINDOW_MS = 30 * 60 * 1000;

export type ChatRuntime = {
  url: string;
  ports: ChatPorts;
  conversations: Conversations;
  prefs: VoicePrefsStore;
  mood: MoodDriver;
  speaker: Speaker;
  session: Session;
  loop: VoiceLoop;
  health: Health;
  tasks: TasksPanelPort;
  /** Re-reads the command phrases for the display language (chat.getI18n) after a language change. */
  refreshI18n(): Promise<void>;
  dispose(): void;
};

export type ChatHooks = {
  onNotice(text: string): void;
  onTranscript(text: string): void;
  canSend(): boolean;
  onIntent(intent: Intent, rt: ChatRuntime): void;
};

function storage() {
  try { return window.localStorage; } catch { return { getItem: () => null, setItem: () => {} }; }
}

export function createChatRuntime(bridge: NyxBridge, url: string, i18n: I18nPayload, hooks: Omit<ChatHooks, "onIntent">): ChatRuntime {
  const ports = createChatPorts(bridge);
  const conversations = createConversations({ store: ports.store });
  const prefs = createVoicePrefs(storage());
  const mood = createMoodDriver(ports.mood);
  // While a call is being recorded the host pushes chat:quiet; a window opened mid-call reads the state once.
  let quiet = false;
  const voice = createVoice({ url, chat: ports.chat, prefs, mood, onNotice: hooks.onNotice, quiet: () => quiet });
  const offQuiet = bridge.on("chat", "quiet", (data) => {
    quiet = !!(data as { on?: unknown } | null)?.on;
    if (quiet) voice.speaker.stop();
  });
  try {
    Promise.resolve(bridge.invoke("brief", "callState")).then(
      (s) => { if (!disposed && (s as { phase?: string } | null)?.phase === "recording") quiet = true; },
      () => {},
    );
  } catch { /* no brief domain */ }
  const loadAdapter = (p: string | null) => ports.chat.loadAdapter(p);
  // The session keeps this holder; a language change swaps what is behind it.
  let inner = createCommands({ url, payload: i18n, loadAdapter });
  const commands: Commands = { tryHandle: (text, progress) => inner.tryHandle(text, progress) };
  let disposed = false;
  const session = createSession({ ports, url, conversations, speaker: voice.speaker, mood, commands, getToken: () => ports.chat.gatewayToken() });
  const loop = voice.connect(session, { onTranscript: hooks.onTranscript, canSend: hooks.canSend });
  const health = createHealth({ url, ensure: () => ports.chat.ensureSidecar() });
  const tasks: TasksPanelPort = { ...ports.tasks, onChanged: (cb) => bridge.on("tasks", "changed", (l) => cb(l as Task[])) };
  return {
    url, ports, conversations, prefs, mood, speaker: voice.speaker, session, loop, health, tasks,
    async refreshI18n() {
      const payload = await ports.chat.getI18n().catch(() => null);
      if (payload && !disposed) inner = createCommands({ url, payload, loadAdapter });
    },
    dispose() {
      disposed = true;
      offQuiet();
      loop.dispose();
      health.dispose();
      voice.speaker.stop();
      void session.stop();
    },
  };
}

const EMPTY_SESSION: SessionState = { messages: [], phase: "idle", conversationId: "", incognito: false, error: null, attached: 0, attachedKept: false, snipThumb: null, thinking: null, think: "", progress: "", engine: null };
const CHECKING: HealthState = { kind: "checking" };
const noSub = () => () => {};

export function useChat(bridge: NyxBridge, hooks: ChatHooks) {
  const [rt, setRt] = useState<ChatRuntime | null>(null);
  const [mode, setModeState] = useState<ChatMode>("compact");
  // From the same app info that gives the sidecar URL; null until it has loaded or when it cannot be read.
  const [platform, setPlatform] = useState<string | null>(null);
  const hooksRef = useRef(hooks);
  hooksRef.current = hooks;

  useEffect(() => {
    let cancelled = false;
    let runtime: ChatRuntime | null = null;
    void initA11y(bridge);
    (async () => {
      const chat = createChatPorts(bridge).chat;
      const [info, i18n] = await Promise.all([
        bridge.app.getInfo().catch(() => null),
        chat.getI18n().catch(() => null),
      ]);
      if (cancelled) return;
      const url = (info?.sidecarUrl || DEFAULT_SIDECAR_URL).replace(/\/+$/, "");
      runtime = createChatRuntime(bridge, url, i18n, {
        onNotice: (t) => hooksRef.current.onNotice(t),
        onTranscript: (t) => hooksRef.current.onTranscript(t),
        canSend: () => hooksRef.current.canSend(),
      });
      setPlatform(info?.platform ?? null);
      setRt(runtime);
      void runtime.health.start();
    })();
    return () => {
      cancelled = true;
      runtime?.dispose();
    };
  }, [bridge]);

  const setMode = useCallback(async (m: ChatMode) => {
    setModeState(m);
    try { await bridge.invoke("chat", "setMode", { mode: m }); } catch { /* the window keeps its size */ }
  }, [bridge]);

  // Intents: the one queued before this page loaded, then pushes while open. A fresh window first picks up the chat used a
  // moment ago, so the intent (a ring snip, a voice press) lands in it; a question or a document asked from outside starts a chat of its own.
  useEffect(() => {
    if (!rt) return;
    let live = true;
    const apply = (intent: unknown) => {
      if (!live || !intent || typeof intent !== "object") return;
      const i = intent as Intent;
      if (i.mode === "compact" || i.mode === "conversation" || i.mode === "workspace") void setMode(i.mode);
      hooksRef.current.onIntent(i, rt);
    };
    const first = async () => {
      const queued = await rt.ports.chat.takeIntent().then((i) => i, () => null);
      const startsNew = !!queued && (!!queued.document || (typeof queued.ask === "string" && queued.ask.trim() !== ""));
      if (!startsNew) await rt.session.resumeRecent(RESUME_WINDOW_MS).catch(() => false);
      apply(queued);
    };
    const ready = first();
    // A push that lands while the last chat is still being fetched waits for it, so it joins that chat instead of being wiped by it.
    const off = bridge.on("chat", "intent", (i) => { void ready.then(() => apply(i)); });
    return () => { live = false; off(); };
  }, [rt, bridge, setMode]);

  // A language change in Settings: the command phrases follow it (the host pushes chat:lang).
  useEffect(() => {
    if (!rt) return;
    return bridge.on("chat", "lang", () => { void rt.refreshI18n(); });
  }, [rt, bridge]);

  // The mic closes on suspend, lock and a hidden window.
  useEffect(() => {
    if (!rt) return;
    const offPause = bridge.on("chat", "pause", () => rt.loop.end());
    const onVisible = () => { if (document.hidden) rt.loop.end(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { offPause(); document.removeEventListener("visibilitychange", onVisible); };
  }, [rt, bridge]);

  const sessionSub = useCallback((cb: () => void) => (rt ? rt.session.subscribe(cb) : noSub()), [rt]);
  const sessionGet = useCallback(() => (rt ? rt.session.getState() : EMPTY_SESSION), [rt]);
  const sessionState = useSyncExternalStore(sessionSub, sessionGet);

  const healthSub = useCallback((cb: () => void) => (rt ? rt.health.subscribe(cb) : noSub()), [rt]);
  const healthGet = useCallback(() => (rt ? rt.health.state() : CHECKING), [rt]);
  const healthState = useSyncExternalStore(healthSub, healthGet);

  const voiceSub = useCallback((cb: () => void) => (rt ? rt.loop.subscribe(cb) : noSub()), [rt]);
  const voiceGet = useCallback((): VoiceState => (rt ? rt.loop.state() : "idle"), [rt]);
  const voiceState = useSyncExternalStore(voiceSub, voiceGet);

  const speakSub = useCallback((cb: () => void) => (rt ? rt.speaker.subscribe(cb) : noSub()), [rt]);
  const speakGet = useCallback(() => (rt ? rt.speaker.speaking : false), [rt]);
  const speaking = useSyncExternalStore(speakSub, speakGet);

  // Keep the window alive (no idle close) while streaming, listening or speaking.
  // The speaker goes quiet between sentences, so the release waits a moment.
  const busy = sessionState.phase !== "idle" || voiceState !== "idle" || speaking;
  const held = useRef(false);
  useEffect(() => {
    if (!rt) return;
    if (busy) {
      if (!held.current) { held.current = true; rt.ports.chat.hold(true).catch(() => {}); }
      return;
    }
    if (!held.current) return;
    const t = setTimeout(() => { held.current = false; rt.ports.chat.hold(false).catch(() => {}); }, HOLD_RELEASE_MS);
    return () => clearTimeout(t);
  }, [rt, busy]);

  return { rt, mode, setMode, sessionState, healthState, voiceState, speaking, platform };
}
