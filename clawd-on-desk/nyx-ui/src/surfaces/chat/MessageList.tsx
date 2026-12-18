import { ArrowDown } from "lucide-react";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { ChatMessage } from "@/lib/chat/types";
import { Markdown } from "./Markdown";
import { MessageActions } from "./MessageActions";
import { NyxMark } from "./NyxMark";
import { useChatStrings } from "./strings";

type Phase = "idle" | "thinking" | "streaming";
const FOLLOW_PX = 32;

export function MessageList({
  messages,
  phase,
  onRegenerate,
  onSpeak,
  speakingId,
  progress = "",
  className = "",
}: {
  messages: ChatMessage[];
  phase: Phase;
  onRegenerate: (id: string) => void;
  onSpeak: (m: ChatMessage) => void;
  speakingId: string | null;
  progress?: string;
  className?: string;
}) {
  const S = useChatStrings();
  const ref = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const [showLatest, setShowLatest] = useState(false);

  const onScroll = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight <= FOLLOW_PX;
    if (atBottom.current) setShowLatest(false);
  }, []);

  // Before paint, so streamed text never shows a frame above the fold.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (atBottom.current) el.scrollTop = el.scrollHeight;
    else setShowLatest(true);
  }, [messages, phase, progress]);

  // The list shrinks when the voice panel or a notice opens: stay pinned to the bottom.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => { if (atBottom.current) el.scrollTop = el.scrollHeight; });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const jump = () => {
    const el = ref.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    atBottom.current = true;
    setShowLatest(false);
  };

  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant" && !m.note);
  const waiting = phase === "thinking" || (phase !== "idle" && messages.at(-1)?.role === "user");

  return (
    <div className={"relative min-h-0 " + className}>
      <div ref={ref} role="log" aria-label={S.log} onScroll={onScroll} className="nyx-scroll h-full overflow-y-auto">
        <div className="mx-auto flex max-w-[760px] flex-col gap-4 px-4 pt-4 pb-4">
          {messages.map((m) =>
            m.role === "user" ? (
              <div key={m.id} data-role="user" className="nyx-msg-in flex justify-end">
                <div data-find className="nyx-bubble-user max-w-[85%] rounded-2xl rounded-br-md px-3.5 py-2 text-[14px] leading-relaxed whitespace-pre-wrap break-words">
                  {m.content}
                </div>
              </div>
            ) : (
              <div key={m.id} data-role="assistant" className="nyx-msg-in group/msg flex gap-3">
                <NyxMark className="mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div data-find className={m === lastAssistant && phase === "streaming" ? "nyx-streaming" : undefined}>
                    {m.note ? <div className="nyx-md whitespace-pre-wrap">{m.content}</div> : <Markdown text={m.content} />}
                  </div>
                  <div className={m === lastAssistant ? "mt-1" : "-mb-3 mt-0.5 opacity-0 transition-opacity group-hover/msg:opacity-100 group-focus-within/msg:opacity-100"}>
                    <MessageActions
                      message={m}
                      isLast={m === lastAssistant}
                      phase={phase}
                      speaking={speakingId === m.id}
                      onRegenerate={onRegenerate}
                      onSpeak={onSpeak}
                    />
                  </div>
                </div>
              </div>
            ),
          )}
          {waiting ? (
            <div className="flex items-center gap-3">
              <NyxMark state="thinking" />
              <div role="status" aria-label={S.thinking} className="flex items-center gap-2 text-sm text-muted-foreground">
                <span className="nyx-dots" aria-hidden>
                  <i />
                  <i />
                  <i />
                </span>
                {progress ? <span>{progress}</span> : null}
              </div>
            </div>
          ) : null}
        </div>
      </div>
      {showLatest ? (
        <button
          type="button"
          onClick={jump}
          aria-label={S.latest}
          className="absolute bottom-3 left-1/2 inline-flex h-7 -translate-x-1/2 items-center gap-1 rounded-full border border-border bg-popover px-3 text-xs font-medium text-foreground shadow-md hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
        >
          <ArrowDown aria-hidden className="size-3.5" />
          Latest
        </button>
      ) : null}
    </div>
  );
}
