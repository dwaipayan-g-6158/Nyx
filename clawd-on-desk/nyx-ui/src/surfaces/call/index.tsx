import { useCallback, useEffect, useRef, useState } from "react";
import { PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { NyxBridge } from "@/lib/bridge";
import { createBriefApi, type CallState, type TrackName } from "@/lib/bridge/brief";
import OfferCard, { type StartRequest } from "./OfferCard";
import RecordingPill from "./RecordingPill";
import { startCapture, type Capture } from "./capture";
import "./call.css";

/** The window's size per view: the offer card opens at the surface's size (src/nyx-ui-surfaces.js). */
export const CARD_SIZE = { width: 360, height: 320 } as const;
export const PILL_SIZE = { width: 360, height: 88 } as const;

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function Notice({ title, text, onClose, onOffer }: { title: string; text: string; onClose: () => void; onOffer?: () => void }) {
  return (
    <section className="flex h-full flex-col p-4">
      <div className="flex items-start gap-3">
        <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
          <PhoneOff className="size-[18px]" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="text-sm leading-5 font-semibold">{title}</h1>
          <p className="text-xs leading-4 text-muted-foreground">{text}</p>
        </div>
      </div>
      <div className="mt-auto flex justify-end gap-2 pt-3">
        <Button variant={onOffer ? "ghost" : "outline"} size="sm" onClick={onClose}>
          Close
        </Button>
        {onOffer ? (
          <Button size="sm" onClick={onOffer}>
            Take notes now
          </Button>
        ) : null}
      </div>
    </section>
  );
}

export default function CallSurface({ bridge }: { bridge: NyxBridge }) {
  const api = useRef(createBriefApi(bridge)).current;
  const [state, setState] = useState<CallState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [levels, setLevels] = useState<Record<TrackName, number>>({ you: 0, them: 0 });
  const capture = useRef<Capture | null>(null);
  // The window opens at the card size; it becomes the pill while a call is recorded.
  const shownAs = useRef<"card" | "pill">("card");
  const wanted = state && (state.phase === "recording" || state.phase === "saving") ? "pill" : "card";

  useEffect(() => {
    if (!state || shownAs.current === wanted) return;
    shownAs.current = wanted;
    void bridge.app.setSize(wanted === "pill" ? PILL_SIZE : CARD_SIZE).catch(() => {});
  }, [bridge, state, wanted]);

  const refresh = useCallback(async () => {
    try {
      const next = await api.callState();
      if (!next || typeof next !== "object") throw new Error("The call recorder sent no state.");
      setState(next);
      setLoadError(null);
    } catch (err) {
      setLoadError(messageOf(err));
    }
  }, [api]);

  useEffect(() => {
    void refresh();
    return api.onCallState((next) => setState(next));
  }, [api, refresh]);

  // A window that closes mid-call takes its streams with it.
  useEffect(() => () => void capture.current?.stop(), []);

  // Capture starts only here, in the Start click's handler, after the host has armed the call.
  const start = async (request: StartRequest) => {
    setBusy(true);
    setError(null);
    try {
      const begun = await api.begin(request);
      if (!begun.ok) {
        setError(begun.error);
        return;
      }
      try {
        capture.current = await startCapture(bridge, (track, level) => setLevels((l) => ({ ...l, [track]: level })));
      } catch (err) {
        await api.abort("capture-failed").catch(() => {});
        setError("Nyx could not start capturing: " + messageOf(err));
      }
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
      void refresh();
    }
  };

  const stop = async () => {
    setStopping(true);
    try {
      await capture.current?.stop();
      capture.current = null;
      await api.stop();
    } finally {
      setStopping(false);
    }
  };

  const close = () => void bridge.app.closeSurface().catch(() => {});
  const offerNow = async () => {
    try {
      setState(await api.offer());
    } catch (err) {
      setLoadError(messageOf(err));
    }
  };

  if (loadError) return <Notice title="Nyx is not answering" text="The call recorder could not be reached." onClose={close} />;
  if (!state) return null;
  if (state.phase === "recording" || state.phase === "saving") {
    return <RecordingPill state={state} levels={capture.current ? levels : (state.levels ?? levels)} onStop={() => void stop()} onHide={() => void bridge.app.hide().catch(() => {})} stopping={stopping || state.phase === "saving"} />;
  }
  if (state.phase === "offer") {
    return <OfferCard state={state} bridge={bridge} onStart={(r) => void start(r)} busy={busy} error={error} />;
  }
  return <Notice title="No call right now" text="Nyx offers to take notes when a Teams or Zoho meeting is in front." onClose={close} onOffer={() => void offerNow()} />;
}
