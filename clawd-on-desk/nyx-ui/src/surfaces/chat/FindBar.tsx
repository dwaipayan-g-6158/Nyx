import { ChevronDown, ChevronUp, Search, X } from "lucide-react";
import { useEffect, useRef, type KeyboardEvent } from "react";
import { useChatStrings } from "./strings";

const btn =
  "inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4";

/** The strip under the chat header: a box, where the current match is, previous, next and close. */
export function FindBar({
  query,
  onQuery,
  index,
  count,
  onNext,
  onPrev,
  onClose,
  focusKey,
}: {
  query: string;
  onQuery: (q: string) => void;
  /** Zero-based position of the current match. */
  index: number;
  count: number;
  onNext: () => void;
  onPrev: () => void;
  onClose: () => void;
  /** Changes when the owner asks for find again: the box takes focus and selects its text. */
  focusKey: number;
}) {
  const S = useChatStrings();
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, [focusKey]);

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      if (e.shiftKey) onPrev();
      else onNext();
    } else if (e.key === "Escape") {
      // Handled here, so the window's own Escape (stop, then close) leaves it alone.
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  };

  const typed = query.trim().length > 0;
  return (
    <div role="search" className="flex shrink-0 items-center gap-1 border-b border-border bg-card px-3 py-1.5">
      <div className="relative min-w-0 flex-1">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={ref}
          type="text"
          aria-label={S.findLabel}
          placeholder={S.findLabel}
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          onKeyDown={onKey}
          className="h-8 w-full rounded-md border border-border bg-background pr-2 pl-8 text-[13px] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
        />
      </div>
      <span role="status" className={"w-[4.5rem] shrink-0 text-right text-xs tabular-nums " + (typed && !count ? "text-[var(--nyx-danger)]" : "text-muted-foreground")}>
        {typed ? (count ? S.findCount(index + 1, count) : S.findNone) : ""}
      </span>
      <button type="button" className={btn} onClick={onPrev} disabled={!count} aria-label={S.findPrevious} title={S.findPrevious + " (Shift+Enter)"}>
        <ChevronUp aria-hidden />
      </button>
      <button type="button" className={btn} onClick={onNext} disabled={!count} aria-label={S.findNext} title={S.findNext + " (Enter)"}>
        <ChevronDown aria-hidden />
      </button>
      <button type="button" className={btn} onClick={onClose} aria-label={S.findClose} title={S.findClose + " (Esc)"}>
        <X aria-hidden />
      </button>
    </div>
  );
}
