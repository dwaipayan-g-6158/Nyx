import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AudioLines,
  Check,
  CircleAlert,
  Clock,
  Copy,
  EyeOff,
  Info,
  Lock,
  LoaderCircle,
  Megaphone,
  Sparkles,
  Video,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import type { NyxBridge } from "@/lib/bridge";
import { cn } from "@/lib/utils";
import AddToTasks from "./AddToTasks";
import { createBriefApi, errorText, type BriefApi } from "./api";
import Metrics from "./Metrics";
import Transcript from "./Transcript";
import { APP_LABEL, MODE_LABEL, PARTIAL_TEXT, SIGNAL_LABEL, formatDuration, formatStarted, progressOf, splitItems, stageLabel, stamp } from "./model";
import type { BriefItem, CallDetail, CallMode, Live } from "./types";


const MODE_ICON: Record<CallMode, LucideIcon> = { "local-only": Lock, announced: Megaphone, redacted: EyeOff };

function Section({ title, count, hint, action, children }: { title: string; count?: number; hint?: string; action?: ReactNode; children: ReactNode }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="mb-9">
      <div className="mb-3 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <h2 id={headingId} className="text-base font-semibold">
              {title}
            </h2>
            {count !== undefined ? <span className="text-[13px] text-muted-foreground tabular-nums">{count}</span> : null}
          </div>
          {hint ? <p className="mt-0.5 text-[13px] text-muted-foreground">{hint}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Note({ icon: Icon = Info, children }: { icon?: LucideIcon; children: ReactNode }) {
  return (
    <p className="mb-6 flex items-start gap-2.5 rounded-lg border bg-muted/50 px-3.5 py-2.5 text-[13px] leading-5 text-muted-foreground">
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

function Quote({ item }: { item: BriefItem }) {
  return (
    <blockquote className="mt-3 border-l-2 border-primary/60 pl-3.5">
      <p className="text-[13px] leading-5 break-words text-foreground/90">{item.quote}</p>
      <footer className="mt-1 text-xs text-muted-foreground tabular-nums">
        [{stamp(item.start_ms)}]{item.speaker ? <> <cite className="not-italic">{item.speaker}</cite></> : null}
      </footer>
    </blockquote>
  );
}

function OwnerChip({ owner }: { owner: BriefItem["owner"] }) {
  const tone =
    owner === "You"
      ? "bg-primary/15 text-[var(--nyx-primary-soft)]"
      : owner === "Them"
        ? "bg-[var(--nyx-ai)]/15 text-[var(--nyx-ai)]"
        : "bg-muted text-muted-foreground";
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium", tone)}>
      <span className="sr-only">Who: </span>
      {owner === "You" || owner === "Them" ? owner : "Unclear"}
    </span>
  );
}

function Commitments({ items, callId, taskIds, bridge }: { items: { item: BriefItem; index: number }[]; callId: string; taskIds?: Record<string, string>; bridge: Pick<NyxBridge, "invoke"> }) {
  if (items.length === 0) return <p className="rounded-xl border bg-card px-5 py-4 text-sm text-muted-foreground">No commitments were found in this call.</p>;
  return (
    <ul className="space-y-3">
      {items.map(({ item, index }) => (
        <li key={index} className="rounded-xl border bg-card px-5 py-4">
          <p className="text-[15px] leading-snug font-medium break-words">{item.text}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-muted-foreground">
            <OwnerChip owner={item.owner} />
            <span className="inline-flex items-center gap-1.5">
              <Clock className="size-3.5" aria-hidden="true" />
              {item.due ? item.due : "No date said"}
            </span>
            <span className="ml-auto">
              <AddToTasks bridge={bridge} callId={callId} index={index} item={item} taskIds={taskIds} />
            </span>
          </div>
          <Quote item={item} />
        </li>
      ))}
    </ul>
  );
}

function Possible({ items, label }: { items: { item: BriefItem; index: number }[]; label: (item: BriefItem) => string }) {
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {items.map(({ item, index }) => (
        <li key={index} className="px-5 py-4">
          <Badge variant="outline" className="border-border/80 text-muted-foreground">
            {label(item)}
          </Badge>
          <Quote item={item} />
        </li>
      ))}
    </ul>
  );
}

function EmailSection({ email, api }: { email: string; api: BriefApi }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    clearTimeout(timer.current);
    try {
      await api.copy(email);
      setState("copied");
    } catch {
      setState("failed");
    }
    timer.current = setTimeout(() => setState("idle"), 2500);
  }

  return (
    <Section
      title="Follow-up email"
      action={
        email ? (
          <Button type="button" variant="outline" size="sm" onClick={() => void copy()}>
            {state === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            {state === "copied" ? "Copied" : "Copy"}
          </Button>
        ) : undefined
      }
    >
      {email ? (
        <>
          <Textarea
            readOnly
            aria-label="Follow-up email draft"
            value={email}
            rows={Math.min(18, email.split("\n").length + 1)}
            className="resize-none bg-card px-5 py-4 text-sm leading-6"
          />
          <p role="status" className={cn(state === "failed" ? "mt-2 text-[13px] text-destructive" : "sr-only")}>
            {state === "copied" ? "Copied to the clipboard." : state === "failed" ? "Nyx could not copy the email." : ""}
          </p>
        </>
      ) : (
        <p className="rounded-xl border bg-card px-5 py-4 text-sm text-muted-foreground">There is no follow-up email because Nyx found nothing to list.</p>
      )}
    </Section>
  );
}

function StatusPanel({ call, live, api }: { call: CallDetail; live?: Live; api: BriefApi }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { status, fraction } = progressOf(call.progress, live);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  let icon: ReactNode = <LoaderCircle className="size-6 animate-spin motion-reduce:animate-none" aria-hidden="true" />;
  let title = "";
  let body = "";
  let action: ReactNode = null;
  if (call.status === "recording") {
    icon = <AudioLines className="size-6 text-destructive" aria-hidden="true" />;
    title = "Recording in progress";
    body = "Nyx is taking notes. The brief appears here after you stop the recording.";
  } else if (call.status === "queued") {
    title = stageLabel("queued");
    body = "The brief is made on this PC, in the background, as soon as the engine is ready.";
  } else if (call.status === "processing" && status === "waiting_for_engine") {
    title = stageLabel(status);
    body = "Nyx sends the call again as soon as its engine is running. You can close this window.";
  } else if (call.status === "processing") {
    title = stageLabel(status);
    body = "Nyx works at low priority and steps aside while you chat. You can close this window.";
  } else if (call.status === "failed") {
    icon = <CircleAlert className="size-6 text-destructive" aria-hidden="true" />;
    title = "The brief could not be made";
    body = call.error || "Something went wrong while Nyx was making this brief.";
    action = (
      <Button type="button" size="sm" disabled={busy} onClick={() => void run(() => api.retry(call.id))}>
        Try again
      </Button>
    );
  } else {
    icon = <Info className="size-6 text-muted-foreground" aria-hidden="true" />;
    title = "This call was discarded";
    body = "No audio or notes are kept for it.";
  }
  if (call.status === "queued" || call.status === "processing") {
    action = (
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void run(() => api.cancel(call.id))}>
        Cancel
      </Button>
    );
  }

  return (
    <div className="flex flex-col items-center rounded-xl border bg-card px-8 py-12 text-center">
      <div className="mb-4 grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">{icon}</div>
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{body}</p>
      {call.status === "processing" && status !== "waiting_for_engine" && fraction !== null ? (
        <div className="mt-5 w-full max-w-xs">
          <Progress value={Math.round(fraction * 100)} aria-label="Brief progress" />
          <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">{Math.round(fraction * 100)}%</p>
        </div>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
      {error ? (
        <p role="alert" className="mt-3 text-[13px] text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** One call on the right of the viewer: its header, then the brief or what the call is doing. */
export default function BriefView({ call, bridge, live }: { call: CallDetail; bridge: Pick<NyxBridge, "invoke" | "on">; live?: Live }) {
  const api = useMemo(() => createBriefApi(bridge), [bridge]);
  const brief = call.status === "done" ? call.brief : undefined;
  const parts = useMemo(() => splitItems(brief?.items), [brief?.items]);
  const showPossible = call.scope === "full";
  const redacted = call.mode === "redacted";
  const summary = Array.isArray(brief?.summary) ? brief.summary : [];
  const duration = formatDuration(call.durationMs);
  const ModeIcon = MODE_ICON[call.mode] ?? Lock;

  return (
    <div>
      <header className="mb-6">
        <h1 className="text-2xl leading-8 font-semibold tracking-tight break-words">{call.title || "Untitled call"}</h1>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Video className="size-4" aria-hidden="true" />
            {APP_LABEL[call.app] ?? APP_LABEL.manual}
          </span>
          <span aria-hidden="true">&middot;</span>
          <span>{formatStarted(call.startedAt)}</span>
          {duration ? (
            <>
              <span aria-hidden="true">&middot;</span>
              <span>{duration}</span>
            </>
          ) : null}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="gap-1.5 border-border/80 text-muted-foreground">
            <ModeIcon aria-hidden="true" />
            {MODE_LABEL[call.mode] ?? call.mode}
          </Badge>
          {call.partial ? (
            <Badge variant="outline" className="border-border/80 text-muted-foreground">
              Partial
            </Badge>
          ) : null}
        </div>
      </header>

      {call.partial ? <Note>{PARTIAL_TEXT[call.partial] ?? "This call was cut short, so the brief covers only what was captured."}</Note> : null}
      {call.status === "done" && call.brief?.engine === "claude" ? (
        <Note icon={Sparkles}>Written by Claude from the transcript. Every quote shown was checked word for word against the transcript; the summary and the email are Claude's own words.</Note>
      ) : null}
      {redacted && call.status === "done" ? <Note icon={EyeOff}>Only action items are kept. Names and numbers are replaced by [#code] hashes, and no summary or transcript is stored.</Note> : null}

      {call.status !== "done" ? (
        <StatusPanel call={call} live={live} api={api} />
      ) : (
        <>
          {summary.length > 0 && !redacted ? (
            <Section title="Summary">
              <ul className="space-y-2.5 rounded-xl border bg-card px-5 py-4 text-sm leading-6">
                {summary.map((line, index) => (
                  <li key={index} className="flex gap-3">
                    <span aria-hidden="true" className="mt-2.5 size-1.5 shrink-0 rounded-full bg-primary" />
                    <span className="min-w-0 break-words">{line}</span>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          <Section title="Commitments" count={parts.commitments.length}>
            <Commitments items={parts.commitments} callId={call.id} taskIds={call.taskIds} bridge={bridge} />
          </Section>

          {showPossible && parts.objections.length > 0 ? (
            <Section title="Possible objections" count={parts.objections.length} hint="Possible: check the quote. These are less reliable than commitments.">
              <Possible items={parts.objections} label={(item) => item.text || "Objection"} />
            </Section>
          ) : null}

          {showPossible && parts.signals.length > 0 ? (
            <Section title="Possible signals" count={parts.signals.length} hint="Possible: check the quote. Buying signals are guessed from keywords.">
              <Possible items={parts.signals} label={(item) => SIGNAL_LABEL[item.kind] ?? item.kind} />
            </Section>
          ) : null}

          <Section title="Metrics">
            <Metrics metrics={brief?.metrics} />
          </Section>

          <EmailSection email={brief?.email ?? ""} api={api} />

          <Section title="Transcript">
            <Transcript lines={brief?.transcript ?? []} mode={call.mode} dropped={brief?.transcriptDropped} />
          </Section>
        </>
      )}
    </div>
  );
}
