import { Hand, Mic, Settings2, Square, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { VoiceLoop, VoiceState } from "@/lib/chat/voice-loop";
import type { VoicePrefsStore } from "@/lib/chat/voice-prefs";
import { useChatStrings, type ChatStrings } from "../strings";
import { DeviceTests } from "./DeviceTests";
import { MicPicker } from "./MicPicker";
import { Waveform } from "./Waveform";

const labelOf = (S: ChatStrings): Record<VoiceState, string> => ({
  idle: S.voiceIdle,
  listening: S.voiceListening,
  transcribing: S.voiceTranscribing,
  thinking: S.voiceThinking,
  speaking: S.voiceSpeaking,
});

export function isTalkShortcut(e: KeyboardEvent) {
  return e.ctrlKey && e.shiftKey && !e.altKey && (e.code === "Space" || e.key === " ");
}

export function VoicePanel({
  loop,
  speaker,
  prefs,
  media,
  onClose,
}: {
  loop: VoiceLoop;
  speaker: { speak(text: string, force?: boolean): Promise<boolean>; readonly analyser: AnalyserNode | null };
  prefs: VoicePrefsStore;
  media?: MediaDevices;
  onClose?: () => void;
}) {
  const S = useChatStrings();
  const state = useSyncExternalStore(loop.subscribe, loop.state);
  const [settings, setSettings] = useState(false);
  const [rate, setRate] = useState(prefs.get().rate || 0);
  const [aloud, setAloud] = useState(prefs.get().aloud);
  const [draft, setDraft] = useState("");

  // The loop notifies on draft changes too; read it on every notification.
  useEffect(() => loop.subscribe(() => setDraft(loop.draft())), [loop]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isTalkShortcut(e)) return;
      e.preventDefault();
      const s = loop.state();
      if (s === "idle") loop.start({ handsFree: false });
      else if (s === "listening") void loop.stopListening();
      else loop.end();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [loop]);

  const listening = state === "listening";
  const active = listening || state === "speaking";
  const analyser = listening ? loop.analyser() : state === "speaking" ? loop.analyser() ?? speaker.analyser : null;

  return (
    <section aria-label="Voice" className="nyx-voice mx-3 mb-2 shrink-0 rounded-xl border border-border bg-card p-3 shadow-sm [@media(max-height:330px)]:py-2">
      <div className="flex items-center gap-2">
        <div role="status" data-recording={listening ? "true" : undefined} className="flex min-w-0 items-center gap-2 text-[13px] font-medium">
          <span aria-hidden className={"size-2 shrink-0 rounded-full " + (listening ? "nyx-rec bg-[var(--nyx-danger)]" : state === "speaking" ? "bg-[var(--nyx-ai)]" : state === "idle" ? "bg-[var(--nyx-muted)]" : "bg-[var(--nyx-primary)]")} />
          <span className="truncate">{labelOf(S)[state]}</span>
        </div>
        <div className="flex-1" />
        <button
          type="button"
          aria-label="Voice settings"
          aria-expanded={settings}
          title="Voice settings"
          onClick={() => setSettings((v) => !v)}
          className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-expanded:bg-accent aria-expanded:text-foreground"
        >
          <Settings2 aria-hidden className="size-4" />
        </button>
        {onClose ? (
          <button
            type="button"
            aria-label="Close voice"
            title="Close voice"
            onClick={onClose}
            className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            <X aria-hidden className="size-4" />
          </button>
        ) : null}
      </div>
      <div className="mt-2 [@media(max-height:330px)]:hidden">
        <Waveform analyser={analyser} active={active} />
      </div>
      {draft ? <p className="mt-1 line-clamp-2 text-xs text-muted-foreground italic">{draft}</p> : null}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {state === "idle" ? (
          <>
            <Button type="button" size="sm" className="h-8" onClick={() => loop.start({ handsFree: false })}>
              <Mic aria-hidden />
              Talk
            </Button>
            <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => loop.start({ handsFree: true })}>
              <Hand aria-hidden />
              Hands-free
            </Button>
          </>
        ) : null}
        {listening ? (
          <Button type="button" size="sm" className="h-8" onClick={() => void loop.stopListening()}>
            <Square aria-hidden className="fill-current" />
            Stop
          </Button>
        ) : null}
        {state === "thinking" || state === "speaking" ? (
          <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => loop.interrupt()}>
            Interrupt
          </Button>
        ) : null}
        {state !== "idle" ? (
          <Button type="button" size="sm" variant="ghost" className="h-8" onClick={() => loop.end()}>
            End
          </Button>
        ) : null}
        <span className="ml-auto text-[11px] text-muted-foreground">Ctrl+Shift+Space</span>
      </div>
      {settings ? (
        <div className="nyx-scroll mt-3 grid max-h-[42vh] gap-3 overflow-y-auto border-t border-border pt-3 pr-1">
          <MicPicker prefs={prefs} media={media} />
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="nyx-rate" className="font-medium text-muted-foreground">Speed</label>
              <span className="text-muted-foreground tabular-nums">{(1 + rate / 10).toFixed(1)}×</span>
            </div>
            <input
              id="nyx-rate"
              type="range"
              aria-label="Speed"
              min={-5}
              max={5}
              step={1}
              value={rate}
              onChange={(e) => { const v = Number(e.target.value); setRate(v); prefs.set({ rate: v }); }}
              className="nyx-range w-full"
            />
          </div>
          <label className="flex items-center justify-between gap-2 text-[13px]">
            <span>Read replies aloud</span>
            <Switch aria-label="Read replies aloud" checked={aloud} onCheckedChange={(v) => { setAloud(v); prefs.set({ aloud: v }); }} />
          </label>
          <DeviceTests media={media} speaker={speaker} micId={prefs.get().micId} />
        </div>
      ) : null}
    </section>
  );
}
