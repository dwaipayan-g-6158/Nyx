// Typed wrappers over the palette and radial domains (src/nyx-ui-palette.js, src/nyx-ui-radial.js).
import type { NyxBridge } from "@/lib/bridge";

export type PaletteStats = {
  opens: { ms: number; cold: boolean }[];
  p50ColdMs: number | null;
  overBudget: boolean;
};

export function createPaletteApi(bridge: NyxBridge) {
  const call = (method: string) => bridge.invoke("palette", method, undefined);
  return {
    hide: () => call("hide") as Promise<void>,
    /** Tells the host the page is usable; it records the time since the shortcut. */
    ready: () => call("ready") as Promise<unknown>,
    stats: () => call("stats") as Promise<PaletteStats>,
    /** Fires when a kept-alive palette is shown again; returns the unsubscribe. */
    onShown: (cb: () => void) => bridge.on("palette", "shown", () => cb()),
  };
}
export type PaletteApi = ReturnType<typeof createPaletteApi>;
