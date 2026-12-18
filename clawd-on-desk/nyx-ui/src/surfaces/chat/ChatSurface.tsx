import { X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { NyxBridge } from "@/lib/bridge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LangProvider } from "@/i18n";
import { ATTACH_CHARS } from "@/lib/chat/documents";
import type { Intent } from "@/lib/chat/ports";
import { voiceMaySend, type SessionState } from "@/lib/chat/session";
import type { ChatMessage } from "@/lib/chat/types";
import { WorkspaceSidebar } from "@/surfaces/tools-panel/WorkspaceSidebar";
import { Composer } from "./Composer";
import { FindBar } from "./FindBar";
import { Header } from "./Header";
import { HistorySidebar } from "./HistorySidebar";
import { MessageList } from "./MessageList";
import { NyxMark } from "./NyxMark";
import { NarrationToast } from "./NarrationToast";
import { OfflineBanner } from "./OfflineBanner";
import { ChatStringsProvider, localizeNotice, useChatStrings } from "./strings";
import { useChat, type ChatRuntime } from "./useChat";
import { useChatLang } from "./useChatLang";
import { useNarration } from "./useNarration";
import { useThreadFind } from "./useThreadFind";
import { isTalkShortcut, VoicePanel } from "./voice/VoicePanel";
import { useVoiceLevel } from "./voice/useVoice";
import "./chat.css";

const NOTICE_MS = 6000;

// Escape belongs to an open popover, select or menu first (Radix also prevents default).
function inLayer(target: EventTarget | null) {
  return target instanceof Element && !!target.closest('[data-radix-popper-content-wrapper],[role="dialog"],[role="listbox"],[role="menu"]');
}

function EmptyState({ compact, onPick }: { compact: boolean; onPick: (t: string) => void }) {
  const S = useChatStrings();
  const picks = compact ? S.suggestions.slice(0, 2) : S.suggestions;
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-hidden px-6 pb-6 text-center [@media(max-height:330px)]:gap-1 [@media(max-height:330px)]:pb-2">
      <NyxMark size={compact ? 40 : 48} state="idle" className="nyx-mark-hero [@media(max-height:330px)]:hidden" />
      <div>
        <h1 className="text-[17px] font-semibold tracking-tight">{S.emptyTitle}</h1>
        <p className="mt-1 text-[13px] text-muted-foreground">{S.emptyBody}</p>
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

// The display language comes from Settings and follows a change while the window is open: the chat's
// strings, the shared i18n context (the engine popover in the header) and the command phrases.
export default function ChatSurface({ bridge, engineSlot }: { bridge: NyxBridge; engineSlot?: ReactNode }) {
  const lang = useChatLang(bridge);
  return (
    <LangProvider lang={lang}>
      <ChatStringsProvider lang={lang}>
        <ChatWindow bridge={bridge} engineSlot={engineSlot} />
      </ChatStringsProvider>
    </LangProvider>
  );
}

function ChatWindow({ bridge, engineSlot }: { bridge: NyxBridge; engineSlot?: ReactNode }) {
  const S = useChatStrings();
  const stringsRef = useRef(S);
  stringsRef.current = S;
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState("");
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [incognito, setIncognito] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  // A chat waiting for its confirmation: null id is the open conversation (the header's button).
  const [pendingDelete, setPendingDelete] = useState<string | null | undefined>(undefined);
  const [deleting, setDeleting] = useState(false);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const attachedRef = useRef<Pick<SessionState, "attached" | "attachedKept">>({ attached: 0, attachedKept: false });

  const onIntent = useCallback((i: Intent, rt: ChatRuntime) => {
    if (i.document) void rt.session.runDocument(i.document);
    else if (typeof i.ask === "string" && i.ask.trim()) void rt.session.send(i.ask);
    if (i.voice) {
      setVoiceOpen(true);
      rt.loop.start({ handsFree: false });
    }
  }, []);

  const { rt, mode, setMode, sessionState: s, healthState: health, voiceState, speaking } = useChat(bridge, {
    onNotice: (t) => setNotice(localizeNotice(t, stringsRef.current)),
    onTranscript: (t) => setDraft((d) => (d.trim() ? d.trimEnd() + " " + t : t)),
    canSend: () => voiceMaySend(draftRef.current, attachedRef.current),
    onIntent,
  });
  attachedRef.current = { attached: s.attached, attachedKept: s.attachedKept };
  const compact = mode === "compact";
  const mainRef = useRef<HTMLElement>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [findFocus, setFindFocus] = useState(0);
  const canFind = !compact && s.messages.length > 0;
  const find = useThreadFind(mainRef, findOpen && canFind, s.messages);
  const findRef = useRef({ open: false, can: false });
  findRef.current = { open: findOpen && canFind, can: canFind };
  const closeFind = useCallback(() => {
    setFindOpen(false);
    find.reset();
  }, [find.reset]); // eslint-disable-line react-hooks/exhaustive-deps
  const closeFindRef = useRef(closeFind);
  closeFindRef.current = closeFind;
  // Back in Compact the bar goes away with the Conversation view it belongs to.
  useEffect(() => { if (compact) closeFindRef.current(); }, [compact]);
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
        if (findRef.current.open) { closeFindRef.current(); return; }
        if (rt.loop.state() !== "idle") { rt.loop.end(); return; }
        if (rt.session.getState().phase !== "idle") { void rt.session.stop(); return; }
        if (rt.speaker.speaking) { rt.speaker.stop(); return; }
        close();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "f" && findRef.current.can) {
        e.preventDefault();
        setFindOpen(true);
        setFindFocus((n) => n + 1);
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
      const words = stringsRef.current;
      if (persona && persona !== "default") { setNotice(words.thinkingNeedsDefault); return; }
      const next = !(rt.session.getState().thinking ?? false);
      rt.session.setThinking(next);
      setNotice(next ? words.thinkingOn : words.thinkingOff);
    });
  }, [rt, bridge]);

  // A persona, adapter or personality swap made in Settings: tell the owner, start the model fresh
  // (the thread stays on screen) and refresh the persona the thinking toggle checks.
  useEffect(() => {
    if (!rt) return;
    return bridge.on("chat", "persona", (data) => {
      const info = (data && typeof data === "object" ? data : {}) as { source?: string; text?: string; resetHistory?: boolean };
      if (info.resetHistory !== false) rt.session.resetContext();
      setNotice(info.text || (info.source === "personality" ? stringsRef.current.personalityChanged : stringsRef.current.personaChanged));
      void rt.health.check();
    });
  }, [rt, bridge]);

  // "Delete all memory": the open thread was deleted with the rest, so start a new conversation
  // instead of saving it again with the next reply.
  useEffect(() => {
    if (!rt) return;
    return bridge.on("memory", "cleared", () => {
      rt.session.newConversation();
      setRefreshKey((k) => k + 1);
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
  const confirmDelete = async () => {
    if (pendingDelete === undefined || deleting) return;
    setDeleting(true);
    const open = rt.conversations.resolve(s.conversationId);
    const isOpen = pendingDelete === null || pendingDelete === open || pendingDelete === s.conversationId;
    const ok = isOpen ? await rt.session.deleteOpen() : await rt.conversations.remove(pendingDelete);
    setDeleting(false);
    setPendingDelete(undefined);
    setNotice(ok ? S.chatDeleted : S.deleteFailed);
    if (ok) setRefreshKey((k) => k + 1);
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
        canDelete={s.messages.length > 0}
        onDelete={() => setPendingDelete(null)}
        engineSlot={engineSlot}
        engine={s.engine}
        canFind={canFind}
        findOpen={findOpen}
        onFind={() => {
          if (findOpen) { closeFind(); return; }
          setFindOpen(true);
          setFindFocus((n) => n + 1);
        }}
      />
      {findOpen && canFind ? (
        <FindBar
          query={find.query}
          onQuery={find.setQuery}
          index={find.index}
          count={find.count}
          onNext={find.next}
          onPrev={find.prev}
          onClose={() => {
            closeFind();
            mainRef.current?.querySelector("textarea")?.focus();
          }}
          focusKey={findFocus}
        />
      ) : null}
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
            onDelete={(id) => setPendingDelete(id)}
            className="nyx-history absolute inset-y-0 left-0 z-20 w-64 border-r border-border shadow-xl @min-[1100px]:static @min-[1100px]:w-60 @min-[1100px]:shrink-0 @min-[1100px]:shadow-none"
          />
        ) : null}
        <main ref={mainRef} className="flex min-w-0 flex-1 flex-col">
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
                <button type="button" aria-label={S.dismiss} onClick={() => setNotice("")} className="inline-flex size-5 items-center justify-center rounded hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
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
      {/* Keep chat comes first so it takes the focus: Enter or Space on a dialog that just opened never deletes. */}
      <Dialog open={pendingDelete !== undefined} onOpenChange={(open) => { if (!open && !deleting) setPendingDelete(undefined); }}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{S.deleteTitle}</DialogTitle>
            <DialogDescription>{S.deleteBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={deleting} onClick={() => setPendingDelete(undefined)}>
              {S.deleteCancel}
            </Button>
            <Button variant="destructive" disabled={deleting} onClick={() => void confirmDelete()}>
              {S.deleteConfirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
