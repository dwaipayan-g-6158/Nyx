import { useCallback, useEffect, useRef, useState } from "react";
import type { EngineApi, EngineStatus } from "@/lib/bridge/engine";

const OFFLINE: EngineStatus = { state: "offline", device: null, rssMb: null, tokensPerSec: null, modelName: null };

// Polls engine.status only while `open`: no timer and no request while closed. Each status
// call lists processes on the host, so a call never starts while the previous one is running.
export function useEngineStatus(api: EngineApi, open: boolean, pollMs = 5000) {
  const [status, setStatus] = useState<EngineStatus | null>(null);
  const busy = useRef(false);
  const alive = useRef(true);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const next = await api.status();
      if (alive.current) setStatus(next ?? OFFLINE);
    } catch {
      // The host did not answer: show the engine as offline rather than a spinner.
      if (alive.current) setStatus(OFFLINE);
    } finally {
      busy.current = false;
    }
  }, [api]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    void refresh();
    const timer = setInterval(() => void refresh(), pollMs);
    return () => clearInterval(timer);
  }, [open, pollMs, refresh]);

  return { status, refresh };
}
