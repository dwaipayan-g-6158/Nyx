import { useId, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { filterTranscript, splitHighlight, stamp } from "./model";
import type { CallMode, TranscriptLine } from "./types";

const PAGE = 400;

function Empty({ children }: { children: string }) {
  return <p className="rounded-xl border bg-card px-5 py-4 text-sm text-muted-foreground">{children}</p>;
}

/** The speaker-by-speaker transcript with a search box. Long calls show 400 lines at a time. */
export default function Transcript({ lines, mode, dropped }: { lines: readonly TranscriptLine[]; mode: CallMode; dropped?: boolean }) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const statusId = useId();
  const found = useMemo(() => filterTranscript(lines, query), [lines, query]);

  if (mode === "redacted") return <Empty>Transcript not kept. Redacted calls store only the action items.</Empty>;
  if (dropped) return <Empty>Transcript too long to keep. The commitments and metrics above are still saved.</Empty>;
  if (lines.length === 0) return <Empty>No speech was transcribed for this call.</Empty>;

  const shown = found.slice(0, limit);
  const searching = query.trim() !== "";
  return (
    <div className="rounded-xl border bg-card">
      <div className="flex items-center gap-3 border-b px-4 py-3">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            aria-label="Search transcript"
            aria-describedby={statusId}
            placeholder="Search the transcript"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(PAGE);
            }}
            className="h-9 pl-9"
          />
        </div>
        <p id={statusId} role="status" className="text-[13px] text-muted-foreground tabular-nums">
          {searching ? (found.length === 0 ? "No lines match" : found.length + " of " + lines.length + " lines") : lines.length + " lines"}
        </p>
      </div>
      {found.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-muted-foreground">Nothing in this call matches that search.</p>
      ) : (
        <ul className="px-4 py-2">
          {shown.map((line, index) => (
            <li
              key={index}
              data-testid="transcript-line"
              className="grid grid-cols-[3rem_3rem_minmax(0,1fr)] gap-x-3 border-b border-border/50 py-2 text-sm leading-6 last:border-b-0"
            >
              <span className="pt-px text-xs leading-6 text-muted-foreground tabular-nums">{stamp(line.start_ms)}</span>
              <span className={cn("pt-px text-xs leading-6 font-semibold", line.speaker === "You" ? "text-[var(--nyx-primary-soft)]" : "text-[var(--nyx-ai)]")}>{line.speaker}</span>
              <span className="break-words">
                {splitHighlight(line.text, query).map((part, at) =>
                  part.hit ? (
                    <mark key={at} className="rounded-sm bg-primary/25 px-0.5 text-foreground">
                      {part.text}
                    </mark>
                  ) : (
                    part.text
                  ),
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {found.length > shown.length ? (
        <div className="border-t px-4 py-3">
          <Button type="button" variant="outline" size="sm" onClick={() => setLimit((n) => n + PAGE)}>
            Show more ({found.length - shown.length} left)
          </Button>
        </div>
      ) : null}
    </div>
  );
}
