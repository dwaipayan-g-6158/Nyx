import { useCallback, useEffect, useRef, useState } from "react";
import type { NyxBridge } from "@/lib/bridge";

export type Result = { status: "ok" | "error"; message?: string };
export type Snapshot = Record<string, unknown>;

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// settings.update resolves the controller result: { status: "error", message } is a
// refusal, not an exception. A rejection (the host did not answer) is folded into the same shape.
export async function updateSetting(bridge: NyxBridge, key: string, value: unknown): Promise<Result> {
  try {
    const result = await bridge.settings.update(key, value);
    if (result && typeof result === "object" && (result as Result).status === "error") {
      const message = (result as Result).message;
      return { status: "error", message: message || "The setting could not be saved" };
    }
    return { status: "ok" };
  } catch (err) {
    return { status: "error", message: messageOf(err) };
  }
}

export type SettingsState = {
  snapshot: Snapshot | null;
  error: string | null;
  /** Writes one pref through the controller, then re-reads. Resolves false (and sets error) on a refusal. */
  update(key: string, value: unknown): Promise<boolean>;
  /** Runs a settings command (such as resizePet), then re-reads. Resolves false (and sets error) on a refusal. */
  command(action: string, payload?: unknown): Promise<boolean>;
  setError(message: string | null): void;
  /** Reads the snapshot again (after a write made outside update and command, such as resetToDefaults). */
  reload(): Promise<boolean>;
};

// settings.command resolves { status, message? } like settings.update.
export async function commandSetting(bridge: NyxBridge, action: string, payload?: unknown): Promise<Result> {
  try {
    const result = await bridge.settings.command(action, payload);
    if (result && typeof result === "object" && (result as Result).status === "error") {
      return { status: "error", message: (result as Result).message || "The change could not be made" };
    }
    return { status: "ok" };
  } catch (err) {
    return { status: "error", message: messageOf(err) };
  }
}

// The controls are driven by the snapshot only: a refused write never moves them.
export function useSettings(bridge: NyxBridge): SettingsState {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);

  const load = useCallback(async () => {
    try {
      const next = await bridge.settings.getSnapshot();
      if (alive.current) setSnapshot(next && typeof next === "object" ? (next as Snapshot) : {});
      return true;
    } catch (err) {
      if (alive.current) setError(messageOf(err));
      return false;
    }
  }, [bridge]);

  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
    };
  }, [load]);

  const update = useCallback(
    async (key: string, value: unknown) => {
      const result = await updateSetting(bridge, key, value);
      if (!alive.current) return result.status === "ok";
      if (result.status === "error") {
        setError(result.message ?? "The setting could not be saved");
        return false;
      }
      setError(null);
      await load();
      return true;
    },
    [bridge, load],
  );

  const command = useCallback(
    async (action: string, payload?: unknown) => {
      const result = await commandSetting(bridge, action, payload);
      if (!alive.current) return result.status === "ok";
      if (result.status === "error") {
        setError(result.message ?? "The change could not be made");
        return false;
      }
      setError(null);
      await load();
      return true;
    },
    [bridge, load],
  );

  return { snapshot, error, update, command, setError, reload: load };
}

// The size slider runs 1..100 and the pref is P:<n> with n up to 30, as in settings-size-slider.js.
const PREF_MAX = 30;
const UI_MAX = 100;
const UI_DEFAULT = 30;

export function petSizeToPref(ui: number): string {
  const clamped = Math.max(1, Math.min(UI_MAX, Math.round(ui)));
  return "P:" + Math.round(((clamped * PREF_MAX) / UI_MAX) * 10) / 10;
}

// Legacy S, M and L (and anything unreadable) show as the default size.
export function prefToPetSize(pref: string | undefined): number {
  const match = typeof pref === "string" ? /^P:(\d+(?:\.\d+)?)$/.exec(pref) : null;
  if (!match) return UI_DEFAULT;
  return Math.max(1, Math.min(UI_MAX, Math.round((Number(match[1]) * UI_MAX) / PREF_MAX)));
}
