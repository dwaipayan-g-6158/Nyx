import { EyeOff, MessageSquare, Pin, Search, SquarePen, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Switch } from "@/components/ui/switch";
import type { Conversations } from "@/lib/chat/conversations";
import type { ConvSummary } from "@/lib/chat/types";
import { useChatStrings } from "./strings";

const DAY = 86_400_000;
function when(at: number, now = Date.now()): string {
  const d = new Date(at);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  if (at >= today.getTime()) return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (at >= today.getTime() - DAY) return "Yesterday";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function HistorySidebar({
  conversations,
  activeId,
  refreshKey,
  incognito,
  onIncognito,
  onOpen,
  onNew,
  onDelete,
  className = "",
}: {
  conversations: Conversations;
  activeId: string;
  refreshKey: number;
  incognito: boolean;
  onIncognito: (v: boolean) => void;
  onOpen: (id: string) => void;
  onNew: () => void;
  /** Asks to delete a stored chat; the parent confirms and does it. */
  onDelete?: (id: string, title: string) => void;
  className?: string;
  store?: unknown;
}) {
  const S = useChatStrings();
  const [items, setItems] = useState<ConvSummary[] | null>(null);
  const [term, setTerm] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    conversations.list().then((list) => { if (live) setItems(list); }, () => { if (live) setItems([]); });
    return () => { live = false; };
  }, [conversations, refreshKey, reload]);

  const shown = useMemo(() => (items ? conversations.search(items, term) : []), [items, term, conversations]);
  const activeStored = conversations.resolve(activeId);

  const togglePin = async (c: ConvSummary) => {
    if (await conversations.pin(c.id, !c.pinned)) setReload((n) => n + 1);
  };

  const firstUnpinned = shown.findIndex((c) => !c.pinned);
  return (
    <nav aria-label={S.history} className={"flex min-h-0 flex-col bg-card " + className}>
      <div className="flex items-center gap-2 px-3 pt-3 pb-2">
        <div className="relative min-w-0 flex-1">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            aria-label={S.searchChats}
            placeholder={S.searchChats}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            className="h-8 w-full rounded-md border border-border bg-background pr-2 pl-8 text-[13px] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
          />
        </div>
        <button
          type="button"
          aria-label={S.newChat}
          title={S.newChat}
          onClick={onNew}
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <SquarePen aria-hidden className="size-4" />
        </button>
      </div>
      <div className="nyx-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {items && !shown.length ? (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-xs text-muted-foreground">
            <MessageSquare aria-hidden className="size-5 opacity-60" />
            {term ? S.noMatches : S.noChats}
          </div>
        ) : null}
        <ul className="flex flex-col gap-px">
          {shown.map((c, i) => (
            <li key={c.id}>
              {i === 0 && c.pinned ? <p className="px-2 pt-1 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{S.pinned}</p> : null}
              {i === firstUnpinned ? <p className="px-2 pt-3 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{S.recent}</p> : null}
              <div className={"group/row relative flex items-center rounded-md " + (c.id === activeStored ? "bg-accent" : "hover:bg-accent/60")}>
                {c.id === activeStored ? <span aria-hidden className="absolute top-2 bottom-2 left-0 w-[3px] rounded-full bg-[var(--nyx-primary)]" /> : null}
                <button
                  type="button"
                  aria-label={S.open(c.title)}
                  aria-current={c.id === activeStored ? "true" : undefined}
                  onClick={() => onOpen(c.id)}
                  className="min-w-0 flex-1 rounded-md py-1.5 pr-1 pl-2.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                >
                  <span className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">{c.title}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">{when(c.updatedAt)}</span>
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">{c.preview}</span>
                </button>
                <button
                  type="button"
                  aria-label={c.pinned ? S.unpin(c.title) : S.pin(c.title)}
                  title={c.pinned ? "Unpin" : "Pin"}
                  onClick={() => void togglePin(c)}
                  className={"mr-1 inline-flex size-7 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-foreground focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-ring " + (c.pinned ? "" : "opacity-0 group-hover/row:opacity-100")}
                >
                  <Pin aria-hidden className={"size-3.5" + (c.pinned ? " fill-current" : "")} />
                </button>
                {onDelete ? (
                  <button
                    type="button"
                    aria-label={S.deleteChatNamed(c.title)}
                    title={S.deleteChat}
                    onClick={() => onDelete(c.id, c.title)}
                    className="mr-1 inline-flex size-7 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 group-hover/row:opacity-100 hover:bg-background hover:text-foreground focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <Trash2 aria-hidden className="size-3.5" />
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </div>
      <label className="flex shrink-0 items-center gap-2.5 border-t border-border px-3 py-2.5 text-[13px]">
        <EyeOff aria-hidden className="size-4 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{S.incognito}</span>
          <span className="block text-[11px] text-muted-foreground">{S.incognitoHint}</span>
        </span>
        <Switch aria-label={S.incognito} checked={incognito} onCheckedChange={(v) => onIncognito(v)} />
      </label>
    </nav>
  );
}
