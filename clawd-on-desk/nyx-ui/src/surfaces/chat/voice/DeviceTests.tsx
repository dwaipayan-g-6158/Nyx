import { Mic, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { createMicTest } from "@/lib/chat/devices";

export const SAMPLE_LINE = "Hi, I’m Nyx. This is my voice.";
const TEST_MS = 5000;

export function DeviceTests({
  media,
  audio,
  speaker,
  micId,
}: {
  media?: MediaDevices;
  audio?: () => AudioContext;
  speaker: { speak(text: string, force?: boolean): Promise<boolean> };
  micId: string;
}) {
  const [level, setLevel] = useState<number | null>(null);
  const [error, setError] = useState("");
  const test = useRef<ReturnType<typeof createMicTest> | null>(null);

  useEffect(() => () => test.current?.stop(), []);

  const testMic = async () => {
    test.current?.stop();
    setError("");
    const t = createMicTest({ media, audio });
    test.current = t;
    t.onLevel((l) => setLevel(l));
    setLevel(0);
    const timer = setTimeout(() => { t.stop(); if (test.current === t) setLevel(null); }, TEST_MS);
    try {
      await t.start(micId || undefined);
    } catch {
      clearTimeout(timer);
      t.stop();
      setLevel(null);
      setError("Microphone unavailable");
    }
  };

  const pct = Math.round(Math.min(1, (level ?? 0) * 3) * 100);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" className="h-8 flex-1 text-xs" onClick={() => void testMic()} disabled={level !== null}>
          <Mic aria-hidden />
          Test microphone
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-8 flex-1 text-xs" onClick={() => void speaker.speak(SAMPLE_LINE, true)}>
          <Volume2 aria-hidden />
          Test speaker
        </Button>
      </div>
      {level !== null ? (
        <div role="meter" aria-label="Microphone level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
          <div className="h-full rounded-full bg-[var(--nyx-ok)] transition-[width] duration-75" style={{ width: pct + "%" }} />
        </div>
      ) : null}
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
