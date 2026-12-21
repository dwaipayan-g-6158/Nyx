import { useEffect, useState } from "react";
import { LoaderCircle, Minus, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CallState, TrackName } from "@/lib/bridge/brief";

export function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? h + ":" + mm + ":" + ss : mm + ":" + ss;
}

// RMS of speech sits far below 1; a square-root curve keeps normal talk visible on the meter.
const meterWidth = (level: number) => Math.round(Math.min(1, Math.sqrt(Math.max(0, level) * 4)) * 100);

function Meter({ label, level }: { label: string; level: number }) {
  const pct = meterWidth(level);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <span className="w-9 shrink-0 text-xs text-muted-foreground">{label}</span>
      <div className="call-meter h-1.5 flex-1 overflow-hidden rounded-full" role="meter" aria-label={label + " level"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <div className="call-meter-fill h-full rounded-full" style={{ width: pct + "%" }} />
      </div>
    </div>
  );
}

type Props = {
  state: CallState;
  levels: Record<TrackName, number>;
  onStop: () => void;
  /** Hides the window to the tray; recording goes on and the tray's "Show call recording" brings it back. */
  onHide: () => void;
  stopping?: boolean;
};

export default function RecordingPill({ state, levels, onStop, onHide, stopping = false }: Props) {
  // Elapsed time counts on from the host's reading, so the pill and the record agree.
  const [base] = useState(() => ({ ms: state.elapsedMs ?? 0, at: Date.now() }));
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // While recording, Escape never closes the indicator (the shell checks defaultPrevented).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") event.preventDefault();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const armed = state.armed === true;
  return (
    // The whole pill drags the window (call.css); its buttons stay clickable.
    <section className="call-pill flex h-full flex-col justify-center gap-3 px-4 py-3" aria-label="Call recording">
      <div className="flex items-center gap-2.5">
        <span className="call-live-dot" aria-hidden="true" />
        <span className="text-sm font-semibold" role="status">
          {armed ? "Starting..." : "Recording"}
        </span>
        <span className="ml-auto text-sm text-muted-foreground tabular-nums" aria-label="Elapsed time">
          {armed ? "--:--" : formatElapsed(base.ms + (now - base.at))}
        </span>
        <Button variant="ghost" size="icon-sm" className="call-hide" aria-label="Hide to tray" title="Hide to tray (recording continues)" onClick={onHide}>
          <Minus aria-hidden="true" />
        </Button>
        <Button variant="outline" size="sm" className="call-stop" disabled={stopping || armed} onClick={onStop}>
          {stopping ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Square className="size-3 fill-current" aria-hidden="true" />}
          Stop
        </Button>
      </div>
      <div className="flex items-center gap-4">
        <Meter label="You" level={levels.you} />
        <Meter label="Them" level={levels.them} />
      </div>
    </section>
  );
}
