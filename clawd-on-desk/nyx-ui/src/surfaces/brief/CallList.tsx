import { useState } from "react";
import { Headphones, LoaderCircle, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { errorText } from "./api";
import { APP_LABEL, formatDuration, formatStarted } from "./model";
import type { CallStatus, CallSummary } from "./types";

const STATUS_BADGE: Partial<Record<CallStatus, { label: string; busy?: boolean; tone: string }>> = {
  recording: { label: "Recording", tone: "border-destructive/50 text-destructive" },
  queued: { label: "Waiting", busy: true, tone: "border-border/80 text-muted-foreground" },
  processing: { label: "Making brief", busy: true, tone: "border-border/80 text-muted-foreground" },
  failed: { label: "Failed", tone: "border-destructive/50 text-destructive" },
  discarded: { label: "Discarded", tone: "border-border/80 text-muted-foreground" },
};

const plural = (n: number, word: string) => n + " " + word + (n === 1 ? "" : "s");

function Row({ call, selected, onSelect, onAskDelete }: { call: CallSummary; selected: boolean; onSelect: () => void; onAskDelete: () => void }) {
  const badge = STATUS_BADGE[call.status];
  const duration = formatDuration(call.durationMs);
  const title = call.title || "Untitled call";
  const details = [duration, call.status === "done" && typeof call.commitments === "number" ? plural(call.commitments, "commitment") : ""].filter(Boolean);
  return (
    <li className="group relative">
      <button
        type="button"
        aria-current={selected ? "true" : undefined}
        onClick={onSelect}
        className={cn(
          "relative flex w-full flex-col gap-0.5 rounded-lg px-3.5 py-2.5 pr-11 text-left outline-none transition-colors",
          "hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring/60",
          selected && "bg-foreground/[0.07] before:absolute before:top-3 before:left-0 before:h-5 before:w-[3px] before:rounded-full before:bg-primary",
        )}
      >
        <span className="truncate text-sm leading-5 font-medium">{title}</span>
        <span className="truncate text-xs leading-5 text-muted-foreground">
          {APP_LABEL[call.app] ?? APP_LABEL.manual} &middot; {formatStarted(call.startedAt)}
        </span>
        {details.length > 0 || badge || call.partial ? (
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            {details.length > 0 ? <span className="tabular-nums">{details.join(" \u00b7 ")}</span> : null}
            {badge ? (
              <Badge variant="outline" className={cn("px-1.5 py-0", badge.tone)}>
                {badge.busy ? <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
                {badge.label}
              </Badge>
            ) : null}
            {call.partial ? (
              <Badge variant="outline" className="border-border/80 px-1.5 py-0 text-muted-foreground">
                Partial
              </Badge>
            ) : null}
          </span>
        ) : null}
      </button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={"Delete " + title}
        onClick={onAskDelete}
        className="absolute top-2.5 right-2.5 text-muted-foreground opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:text-destructive focus-visible:opacity-100"
      >
        <Trash2 aria-hidden="true" />
      </Button>
    </li>
  );
}

/** The calls, newest first, with a confirm dialog before anything is deleted. */
export default function CallList({
  calls,
  activeId,
  onSelect,
  onDelete,
}: {
  calls: readonly CallSummary[];
  activeId: string | null;
  onSelect: (id: string) => void;
  /** Rejects with the reason when the call cannot be deleted; the dialog shows it and stays open. */
  onDelete: (id: string) => Promise<void>;
}) {
  const [asking, setAsking] = useState<CallSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (!asking) return;
    setBusy(true);
    setError(null);
    try {
      await onDelete(asking.id);
      setAsking(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="flex items-center gap-2.5 px-5 pt-5 pb-3">
        <Headphones className="size-[18px] text-[var(--nyx-primary-soft)]" aria-hidden="true" />
        <h2 className="text-base font-semibold tracking-tight">Call briefs</h2>
        <span className="text-[13px] text-muted-foreground tabular-nums">{calls.length}</span>
      </div>
      <ul aria-label="Calls" className="min-h-0 flex-1 space-y-px overflow-y-auto px-2.5 pb-3 [scrollbar-width:thin]">
        {calls.map((call) => (
          <Row
            key={call.id}
            call={call}
            selected={call.id === activeId}
            onSelect={() => onSelect(call.id)}
            onAskDelete={() => {
              setError(null);
              setAsking(call);
            }}
          />
        ))}
      </ul>
      <Dialog open={asking !== null} onOpenChange={(open) => !open && !busy && setAsking(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete this call?</DialogTitle>
            <DialogDescription>
              The brief and transcript for &ldquo;{asking?.title || "Untitled call"}&rdquo; will be deleted from this PC. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {error ? (
            <p role="alert" className="text-[13px] text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setAsking(null)}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" disabled={busy} onClick={() => void confirm()}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
