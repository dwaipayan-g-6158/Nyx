import type { ReactNode } from "react";
import type { Metrics as MetricsData } from "./types";
import { stamp, talkShare } from "./model";

function Stat({ label, children, detail }: { label: string; children: ReactNode; detail?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-lg leading-6 font-semibold tabular-nums">
        {children}
        {detail ? <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{detail}</span> : null}
      </dd>
    </div>
  );
}

const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);

/** Talk ratio bar, questions, the longest monologue and long silences for one call. */
export default function Metrics({ metrics }: { metrics: MetricsData | undefined }) {
  const talk = talkShare(metrics);
  const longest = metrics?.longest_monologue;
  const silences = Array.isArray(metrics?.silences) ? metrics.silences.length : 0;
  return (
    <div className="rounded-xl border bg-card p-5">
      {talk ? (
        <div>
          <div className="mb-2.5 flex items-end justify-between gap-4 text-sm">
            <p className="flex items-center gap-2">
              <span aria-hidden="true" className="size-2.5 rounded-full bg-primary" />
              <span className="font-medium">You</span>
              <span className="font-semibold tabular-nums">{talk.you}%</span>
              <span className="text-[13px] text-muted-foreground tabular-nums">{stamp(talk.youMs)}</span>
            </p>
            <p className="flex items-center gap-2">
              <span className="text-[13px] text-muted-foreground tabular-nums">{stamp(talk.themMs)}</span>
              <span className="font-semibold tabular-nums">{talk.them}%</span>
              <span className="font-medium">Them</span>
              <span aria-hidden="true" className="size-2.5 rounded-full bg-[var(--nyx-ai)]" />
            </p>
          </div>
          <div
            role="img"
            aria-label={"Talk ratio: you " + talk.you + " percent, them " + talk.them + " percent"}
            className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full"
          >
            <div className="rounded-full bg-primary" style={{ width: talk.you + "%" }} />
            <div className="flex-1 rounded-full bg-[var(--nyx-ai)]" />
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No speech was measured on this call.</p>
      )}
      <dl className="mt-5 grid grid-cols-3 gap-6 border-t pt-4">
        <Stat label="Questions asked">
          <span className="text-[var(--nyx-primary-soft)]">{count(metrics?.questions?.You)}</span>
          <span className="mx-1.5 text-sm font-normal text-muted-foreground">you</span>
          <span className="text-[var(--nyx-ai)]">{count(metrics?.questions?.Them)}</span>
          <span className="ml-1.5 text-sm font-normal text-muted-foreground">them</span>
        </Stat>
        <Stat label="Longest monologue" detail={longest?.ms ? "from " + stamp(longest.start_ms) : undefined}>
          {longest?.ms ? (
            <>
              {longest.speaker ? <span className="mr-1.5 text-sm font-normal text-muted-foreground">{longest.speaker}</span> : null}
              {stamp(longest.ms)}
            </>
          ) : (
            <span className="text-muted-foreground">None</span>
          )}
        </Stat>
        <Stat label="Silences over 5 s">{silences || <span className="text-muted-foreground">None</span>}</Stat>
      </dl>
    </div>
  );
}
