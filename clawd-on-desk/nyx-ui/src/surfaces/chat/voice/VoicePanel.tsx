import { Settings2 } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { VoiceLoop, VoiceState } from "@/lib/chat/voice-loop";
import type { VoicePrefsStore } from "@/lib/chat/voice-prefs";
import { DraftLine } from "../DraftLine";
import { useChatStrings, type ChatStrings } from "../strings";
import { DeviceTests } from "./DeviceTests";
import { MicPicker } from "./MicPicker";
import { Waveform } from "./Waveform";

const labelOf = (S: ChatStrings): Record<Exclude<VoiceState, "idle">, string> => ({
  listening: S.voiceListening,
  transcribing: S.voiceTranscribing,
  thinking: S.voiceThinking,
  speaking: S.voiceSpeaking,
});

export function isTalkShortcut(e: KeyboardEvent) {
  return e.ctrlKey && e.shiftKey && !e.altKey && (e.code === "Space" || e.key === " ");
}

// One row while a voice session runs, nothing before or after: state, the live draft, Interrupt while
// Nyx thinks or speaks, End and the settings gear, which opens its area below the row.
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
      if (s === "idle") loop.start({ handsFree: true });
      else if (s === "listening") void loop.stopListening();
      else loop.end();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [loop]);

  // The shortcut above stays armed; with no session there is nothing to show.
  if (state === "idle") return null;

  const listening = state === "listening";
  const active = listening || state === "speaking";
  const analyser = listening ? loop.analyser() : state === "speaking" ? loop.analyser() ?? speaker.analyser : null;

  return (
    <section aria-label="Voice" className="nyx-voice mx-3 mb-2 shrink-0 rounded-xl border border-border bg-card shadow-sm">
      <div className="flex h-[34px] items-center gap-2 px-2.5">
        <div role="status" data-recording={listening ? "true" : undefined} className="flex shrink-0 items-center gap-2 text-xs font-medium">
          <span aria-hidden className={"size-2 shrink-0 rounded-full " + (listening ? "nyx-rec bg-[var(--nyx-danger)]" : state === "speaking" ? "bg-[var(--nyx-ai)]" : "bg-[var(--nyx-primary)]")} />
          <span>{labelOf(S)[state]}</span>
        </div>
        {active ? (
          <div className="w-16 shrink-0 [@media(max-height:330px)]:hidden">
            <Waveform analyser={analyser} active={active} className="h-5 w-full" />
          </div>
        ) : null}
        <DraftLine className="min-w-0 flex-1 text-xs text-muted-foreground italic">{draft}</DraftLine>
        {state === "thinking" || state === "speaking" ? (
          <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={() => loop.interrupt()}>
            {S.voiceInterrupt}
          </Button>
        ) : null}
        <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={() => { loop.end(); onClose?.(); }}>
          {S.voiceEnd}
        </Button>
        <button
          type="button"
          aria-label={S.voiceSettings}
          aria-expanded={settings}
          title={S.voiceSettings}
          onClick={() => setSettings((v) => !v)}
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-expanded:bg-accent aria-expanded:text-foreground"
        >
          <Settings2 aria-hidden className="size-4" />
        </button>
      </div>
      {settings ? (
        <div className="nyx-scroll grid max-h-[42vh] gap-3 overflow-y-auto border-t border-border p-3">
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
