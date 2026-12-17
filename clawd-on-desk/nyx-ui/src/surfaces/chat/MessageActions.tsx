import { Check, Copy, RefreshCw, Square, Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { ChatMessage } from "@/lib/chat/types";
import { useChatStrings } from "./strings";

type Phase = "idle" | "thinking" | "streaming";

function ActionButton({ label, onClick, children, pressed }: { label: string; onClick: () => void; children: React.ReactNode; pressed?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring [&_svg]:size-3.5"
    >
      {children}
    </button>
  );
}

export function MessageActions({
  message,
  isLast,
  phase,
  speaking,
  onRegenerate,
  onSpeak,
}: {
  message: ChatMessage;
  isLast: boolean;
  phase: Phase;
  speaking: boolean;
  onRegenerate: (id: string) => void;
  onSpeak: (m: ChatMessage) => void;
}) {
  const S = useChatStrings();
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 1800);
    return () => clearTimeout(t);
  }, [feedback]);

  const copy = async () => {
    try {
      if (!navigator.clipboard) throw new Error("no clipboard");
      await navigator.clipboard.writeText(message.content);
      setFeedback(S.copied);
    } catch {
      setFeedback(S.copyFailed);
    }
  };

  const busy = isLast && phase !== "idle";
  return (
    <div className="flex h-7 items-center gap-0.5" data-nyx-actions>
      {message.stopped ? (
        <span className="mr-1.5 rounded-full border border-border px-2 py-px text-[11px] font-medium text-muted-foreground">{S.stopped}</span>
      ) : null}
      {busy ? null : (
        <>
          <ActionButton label={S.copy} onClick={() => void copy()}>
            {feedback === S.copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          </ActionButton>
          <ActionButton label={speaking ? S.stopReading : S.readAloud} pressed={speaking} onClick={() => onSpeak(message)}>
            {speaking ? <Square aria-hidden /> : <Volume2 aria-hidden />}
          </ActionButton>
          {isLast && message.canRegenerate !== false ? (
            <ActionButton label={S.regenerate} onClick={() => onRegenerate(message.id)}>
              <RefreshCw aria-hidden />
            </ActionButton>
          ) : null}
        </>
      )}
      {feedback ? (
        <span role="status" className="ml-1 text-xs text-muted-foreground">
          {feedback}
        </span>
      ) : null}
    </div>
  );
}
