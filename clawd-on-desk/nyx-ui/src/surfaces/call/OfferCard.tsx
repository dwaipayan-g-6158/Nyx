import { useId, useState, type MouseEvent } from "react";
import { AudioLines, LoaderCircle, ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { NyxBridge } from "@/lib/bridge";
import { APP_LABEL, createBriefApi, type CallMode, type CallState } from "@/lib/bridge/brief";

export type StartRequest = { type: string; isTrusted: boolean; mode: CallMode; confirmedAt?: number };

const MODES: { id: CallMode; label: string; hint: string }[] = [
  { id: "local-only", label: "Local-only", hint: "Everything stays on this PC." },
  { id: "announced", label: "Announced", hint: "Logs your confirmation that everyone was told." },
  { id: "redacted", label: "Redacted", hint: "Action items only, names and numbers hashed." },
];

type Props = {
  state: Pick<CallState, "app" | "defaultMode" | "policyAck" | "policyNotice">;
  bridge: NyxBridge;
  /** Wired by the surface: begins the call and starts capture. Absent, Start does nothing. */
  onStart?: (request: StartRequest) => void;
  busy?: boolean;
  error?: string | null;
};

export default function OfferCard({ state, bridge, onStart, busy = false, error = null }: Props) {
  const api = createBriefApi(bridge);
  const [acked, setAcked] = useState(state.policyAck);
  const [mode, setMode] = useState<CallMode>(state.defaultMode);
  const [confirmedAt, setConfirmedAt] = useState<number | null>(null);
  const ids = useId();
  const showNotice = !acked && !state.policyAck;
  const needsConfirm = mode === "announced" && confirmedAt === null;

  const dismiss = () => void api.dismissOffer().catch(() => {});
  const ack = async () => {
    setAcked(true);
    await api.ackPolicy().catch(() => setAcked(false));
  };
  const start = (event: MouseEvent<HTMLButtonElement>) => {
    if (busy || needsConfirm) return;
    onStart?.({
      type: event.type,
      isTrusted: event.nativeEvent.isTrusted,
      mode,
      ...(mode === "announced" && confirmedAt !== null ? { confirmedAt } : {}),
    });
  };

  return (
    <section className="call-card flex h-full flex-col" aria-labelledby={ids + "title"}>
      <header className="flex items-start gap-3 px-4 pt-4 pb-3">
        <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/15 text-[var(--nyx-primary-soft)]">
          <AudioLines className="size-[18px]" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <h1 id={ids + "title"} className="text-sm leading-5 font-semibold">
            Take notes on this call?
          </h1>
          <p className="truncate text-xs leading-4 text-muted-foreground">{APP_LABEL[state.app ?? "manual"]}</p>
        </div>
        <Button variant="ghost" size="icon-xs" className="-mt-0.5 -mr-1.5" aria-label="Not now" onClick={dismiss}>
          <X />
        </Button>
      </header>

      {showNotice ? (
        <div className="flex flex-1 flex-col px-4 pb-4">
          <div className="call-notice flex gap-2.5 rounded-lg p-3">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[var(--nyx-primary-soft)]" aria-hidden="true" />
            <p className="text-xs leading-[1.125rem]">{state.policyNotice}</p>
          </div>
          <div className="mt-auto flex justify-end gap-2 pt-3">
            <Button variant="ghost" size="sm" onClick={dismiss}>
              Not now
            </Button>
            <Button size="sm" onClick={() => void ack()}>
              I understand
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col px-4 pb-4">
          <RadioGroup
            value={mode}
            onValueChange={(v) => setMode(v as CallMode)}
            aria-label="How this call is recorded"
            className="gap-0.5"
          >
            {MODES.map((m) => (
              <div key={m.id} className="call-mode flex items-start gap-2.5 rounded-md px-2 py-1.5" data-selected={mode === m.id}>
                <RadioGroupItem value={m.id} id={ids + m.id} aria-describedby={ids + m.id + "hint"} className="mt-0.5" />
                <div className="min-w-0">
                  <Label htmlFor={ids + m.id} className="text-[13px] leading-4 font-medium">
                    {m.label}
                  </Label>
                  <p id={ids + m.id + "hint"} className="text-xs leading-4 text-muted-foreground">
                    {m.hint}
                  </p>
                </div>
              </div>
            ))}
          </RadioGroup>
          {mode === "announced" ? (
            <div className="mt-1.5 flex items-center gap-2 px-2">
              <Checkbox
                id={ids + "confirm"}
                checked={confirmedAt !== null}
                onCheckedChange={(v) => setConfirmedAt(v === true ? Date.now() : null)}
              />
              <Label htmlFor={ids + "confirm"} className="text-xs leading-4 font-normal">
                I told everyone this call is recorded
              </Label>
            </div>
          ) : null}
          {error ? (
            <p role="alert" className="mt-1.5 line-clamp-2 px-2 text-xs leading-4 text-destructive" title={error}>
              {error}
            </p>
          ) : null}
          <div className="mt-auto flex justify-end gap-2 pt-3">
            <Button variant="ghost" size="sm" onClick={dismiss}>
              Not now
            </Button>
            <Button size="sm" disabled={busy || needsConfirm} onClick={start}>
              {busy ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <span className="call-rec-dot" aria-hidden="true" />}
              Start recording
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
