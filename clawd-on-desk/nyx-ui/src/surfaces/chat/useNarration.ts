// Coding-agent narration: the host broadcasts chat / "narration" { text } when a coding
// agent finishes or fails (main.js narrate option). The chat shows it as a one-line toast
// in Compact mode only, and only while nothing else is going on: no reply streaming, no
// listening, no speech. Same dwell as the old bubble. The text is untrusted model output.
import { useEffect, useRef, useState } from "react";
import type { NyxBridge } from "@/lib/bridge";

export const NARRATION_MAX_CHARS = 120;
const DWELL_BASE_MS = 2400;
const DWELL_PER_CHAR_MS = 130;
const DWELL_MIN_MS = 4000;
const DWELL_MAX_MS = 9000;

/** The old bubble's dwell: 2400 ms plus 130 ms a character, between 4 and 9 seconds. */
export function narrationDwellMs(text: string): number {
  return Math.max(DWELL_MIN_MS, Math.min(DWELL_MAX_MS, DWELL_BASE_MS + text.length * DWELL_PER_CHAR_MS));
}

/** The line to show for a broadcast payload, or null when there is nothing to show. */
export function cleanNarration(data: unknown): string | null {
  const raw = data && typeof data === "object" ? (data as { text?: unknown }).text : null;
  if (typeof raw !== "string") return null;
  const text = raw.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (!text) return null;
  return text.length > NARRATION_MAX_CHARS ? text.slice(0, NARRATION_MAX_CHARS - 1).trimEnd() + "…" : text;
}

/** The narration to show now, or null. `allowed` is false while the toast must stay out of the way. */
export function useNarration(bridge: NyxBridge, allowed: boolean): string | null {
  const [shown, setShown] = useState<{ text: string; n: number } | null>(null);
  const allowedRef = useRef(allowed);
  allowedRef.current = allowed;

  useEffect(() => {
    let n = 0;
    return bridge.on("chat", "narration", (data) => {
      const text = cleanNarration(data);
      if (text && allowedRef.current) setShown({ text, n: ++n });
    });
  }, [bridge]);

  // `n` restarts the clock when a new line arrives with the same text.
  useEffect(() => {
    if (!shown) return;
    const id = setTimeout(() => setShown(null), narrationDwellMs(shown.text));
    return () => clearTimeout(id);
  }, [shown]);

  useEffect(() => {
    if (!allowed) setShown(null);
  }, [allowed]);

  return shown ? shown.text : null;
}
