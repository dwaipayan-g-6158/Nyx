import { X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { NyxBridge } from "@/lib/bridge";
import { ATTACH_CHARS } from "@/lib/chat/documents";
import type { Intent } from "@/lib/chat/ports";
import type { ChatMessage } from "@/lib/chat/types";
import { WorkspaceSidebar } from "@/surfaces/tools-panel/WorkspaceSidebar";
import { Composer } from "./Composer";
import { Header } from "./Header";
import { HistorySidebar } from "./HistorySidebar";
import { MessageList } from "./MessageList";
import { NyxMark } from "./NyxMark";
import { NarrationToast } from "./NarrationToast";
import { OfflineBanner } from "./OfflineBanner";
import { STRINGS } from "./strings";
import { useChat, type ChatRuntime } from "./useChat";
import { useNarration } from "./useNarration";
import { isTalkShortcut, VoicePanel } from "./voice/VoicePanel";
import { useVoiceLevel } from "./voice/useVoice";
import "./chat.css";

const NOTICE_MS = 6000;

// Escape belongs to an open popover, select or menu first (Radix also prevents default).
function inLayer(target: EventTarget | null) {
  return target instanceof Element && !!target.closest('[data-radix-popper-content-wrapper],[role="dialog"],[role="listbox"],[role="menu"]');
}

function EmptyState({ compact, onPick }: { compact: boolean; onPick: (t: string) => void }) {
  const picks = compact ? STRINGS.suggestions.slice(0, 2) : STRINGS.suggestions;
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-hidden px-6 pb-6 text-center [@media(max-height:330px)]:gap-1 [@media(max-height:330px)]:pb-2">
      <NyxMark size={compact ? 40 : 48} className="nyx-mark-hero [@media(max-height:330px)]:hidden" />
      <div>
        <h1 className="text-[17px] font-semibold tracking-tight">{STRINGS.emptyTitle}</h1>
        <p className="mt-1 text-[13px] text-muted-foreground">{STRINGS.emptyBody}</p>
      </div>
      <div className="flex max-w-[420px] flex-wrap justify-center gap-2 [@media(max-height:430px)]:hidden">
        {picks.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => onPick(s)}
            className="rounded-full border border-border bg-card px-3 py-1.5 text-xs text-foreground transition-colors hover:border-[var(--nyx-primary)] hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function ChatSurface({ bridge, engineSlot }: { bridge: NyxBridge; engineSlot?: ReactNode }) {
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState("");
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [incognito, setIncognito] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const attachedRef = useRef(0);

  const onIntent = useCallback((i: Intent, rt: ChatRuntime) => {
    if (i.document) void rt.session.runDocument(i.document);
    else if (typeof i.ask === "string" && i.ask.trim()) void rt.session.send(i.ask);
    if (i.voice) {
      setVoiceOpen(true);
      rt.loop.start({ handsFree: false });
    }
  }, []);

  const { rt, mode, setMode, sessionState: s, healthState: health, voiceState, speaking } = useChat(bridge, {
    onNotice: setNotice,
    onTranscript: (t) => setDraft((d) => (d.trim() ? d.trimEnd() + " " + t : t)),
    canSend: () => !draftRef.current.trim() && attachedRef.current === 0,
    onIntent,
  });
  attachedRef.current = s.attached;
  // Coding-agent narration: Compact only, and never over a reply, the mic or speech.
  const narration = useNarration(bridge, !!rt && mode === "compact" && s.phase === "idle" && voiceState === "idle" && !speaking);
  useVoiceLevel(rt?.loop ?? null, rt?.speaker ?? null, rt?.mood ?? null, voiceState);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), NOTICE_MS);
    return () => clearTimeout(t);
  }, [notice]);

  // Incognito comes from the store; the history refreshes after each finished turn.
  useEffect(() => {
    if (!rt) return;
    rt.ports.store.read().then((d) => setIncognito(!!d?.settings?.incognito), () => {});
  }, [rt]);
  useEffect(() => {
    if (s.phase === "idle") setRefreshKey((k) => k + 1);
  }, [s.phase, s.conversationId]);

  const close = useCallback(() => { void bridge.app.closeSurface().catch(() => {}); }, [bridge]);

  useEffect(() => {
    if (!rt) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (e.defaultPrevented || inLayer(e.target)) return;
        e.preventDefault();
        if (rt.loop.state() !== "idle") { rt.loop.end(); return; }
        if (rt.session.getState().phase !== "idle") { void rt.session.stop(); return; }
        if (rt.speaker.speaking) { rt.speaker.stop(); return; }
        close();
        return;
      }
      // With the voice panel closed, the talk shortcut opens it and starts listening.
      if (!voiceOpen && isTalkShortcut(e)) {
        e.preventDefault();
        setVoiceOpen(true);
        rt.loop.start({ handsFree: false });
      }
    };
    // On document (bubble): after Radix's capture-phase Escape, before the shell's window listener.
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [rt, close, voiceOpen]);

  useEffect(() => {
    if (!rt) return;
    return bridge.on("chat", "toggleThinking", () => {
      const persona = rt.health.state().persona;
      if (persona && persona !== "default") { setNotice(STRINGS.thinkingNeedsDefault); return; }
      const next = !(rt.session.getState().thinking ?? false);
      rt.session.setThinking(next);
      setNotice(next ? STRINGS.thinkingOn : STRINGS.thinkingOff);
    });
  }, [rt, bridge]);

  if (!rt) {
    return <div className="flex h-screen items-center justify-center bg-background" role="status" aria-label="Loading" />;
  }

  const offline = health.kind === "offline" || health.kind === "error" || health.kind === "loading";
  const generating = s.phase !== "idle";
  const send = (text: string) => {
    setDraft("");
    void rt.session.send(text);
  };
  const attach = async () => {
    try {
      const text = await rt.ports.chat.readContext("file");
      if (typeof text === "string" && text.trim()) rt.session.attach(text.slice(0, ATTACH_CHARS), "file");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    }
  };
  const onSpeak = (m: ChatMessage) => {
    if (speakingId === m.id) { rt.speaker.stop(); setSpeakingId(null); return; }
    setSpeakingId(m.id);
    void rt.speaker.speak(m.content, true).finally(() => setSpeakingId((id) => (id === m.id ? null : id)));
  };
  const toggleVoice = () => {
    if (voiceOpen) { rt.loop.end(); setVoiceOpen(false); return; }
    setVoiceOpen(true);
    rt.loop.start({ handsFree: false });
  };
  const setIncognitoPref = (v: boolean) => {
    setIncognito(v);
    rt.ports.store.patch([{ op: "setSetting", key: "incognito", value: v }]).catch(() => setIncognito(!v));
  };

  const compact = mode === "compact";
  let shown = s.messages;
  if (compact) {
    let lastUser = s.messages.length - 1;
    while (lastUser >= 0 && s.messages[lastUser].role !== "user") lastUser--;
    shown = lastUser > 0 ? s.messages.slice(lastUser) : s.messages;
  }
  const empty = !s.messages.length && !generating;
  const banner = s.error || notice;

  return (
    <div className="nyx-chat flex h-screen flex-col overflow-hidden bg-background text-foreground" data-mode={mode}>
      <Header
        mode={mode}
        onMode={(m) => void setMode(m)}
        health={health}
        incognito={incognito || s.incognito}
        historyOpen={historyOpen && !compact}
        onToggleHistory={() => setHistoryOpen((v) => !v)}
        onNew={() => rt.session.newConversation()}
        onClose={close}
        engineSlot={engineSlot}
      />
      <div className="relative flex min-h-0 flex-1 @container">
        {historyOpen && !compact ? (
          <div aria-hidden onClick={() => setHistoryOpen(false)} className="absolute inset-0 z-10 bg-black/35 @min-[1100px]:hidden" />
        ) : null}
        {historyOpen && !compact ? (
          <HistorySidebar
            conversations={rt.conversations}
            activeId={s.conversationId}
            refreshKey={refreshKey}
            incognito={incognito}
            onIncognito={setIncognitoPref}
            onOpen={(id) => { void rt.session.openConversation(id); }}
            onNew={() => rt.session.newConversation()}
            className="nyx-history absolute inset-y-0 left-0 z-20 w-64 border-r border-border shadow-xl @min-[1100px]:static @min-[1100px]:w-60 @min-[1100px]:shrink-0 @min-[1100px]:shadow-none"
          />
        ) : null}
        <main className="flex min-w-0 flex-1 flex-col">
          <OfflineBanner health={health} onRetry={() => void rt.health.retry()} />
          <NarrationToast text={narration} />
          {empty ? (
            <EmptyState compact={compact} onPick={setDraft} />
          ) : (
            <MessageList
              className="flex-1"
              messages={shown}
              phase={s.phase}
              progress={s.progress}
              onRegenerate={(id) => void rt.session.regenerate(id)}
              onSpeak={onSpeak}
              speakingId={speakingId}
            />
          )}
          {banner ? (
            <div role={s.error ? "alert" : "status"} className="mx-3 mb-2 flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted-foreground shadow-sm">
              <span className="min-w-0 flex-1">{banner}</span>
              {notice ? (
                <button type="button" aria-label={STRINGS.dismiss} onClick={() => setNotice("")} className="inline-flex size-5 items-center justify-center rounded hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
                  <X aria-hidden className="size-3" />
                </button>
              ) : null}
            </div>
          ) : null}
          {voiceOpen ? (
            <VoicePanel loop={rt.loop} speaker={rt.speaker} prefs={rt.prefs} onClose={() => { rt.loop.end(); setVoiceOpen(false); }} />
          ) : null}
          <Composer
            value={draft}
            onChange={setDraft}
            onSend={send}
            onStop={() => void rt.session.stop()}
            onAttach={() => void attach()}
            onMic={toggleVoice}
            micActive={voiceOpen}
            busy={generating}
            disabled={offline}
            attached={s.attached}
            onDetach={() => rt.session.detach()}
            hint={!compact}
          />
        </main>
        {mode === "workspace" ? (
          <WorkspaceSidebar tasks={rt.tasks} chat={rt.ports.chat} session={rt.session} className="w-[300px] shrink-0 border-l border-border" />
        ) : null}
      </div>
    </div>
  );
}
