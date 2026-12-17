// Typed wrappers over the radial domain (src/nyx-ui-radial.js): the "More" entries come from the
// tray menu's own builders, so the labels follow the owner's language and the current pet state.
import type { NyxBridge } from "@/lib/bridge";

export type MoreEntry = {
  id: string;
  label: string;
  enabled: boolean;
  /** Present on entries that are switches (Start on Login). */
  checked?: boolean;
  /** Present on a group (Send to Display); the group itself cannot be run. */
  children?: MoreEntry[];
};

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function readEntry(value: unknown): MoreEntry | null {
  if (!isObject(value) || typeof value.id !== "string" || typeof value.label !== "string") return null;
  const children = Array.isArray(value.children) ? value.children.map(readEntry).filter((entry): entry is MoreEntry => entry !== null) : undefined;
  return {
    id: value.id,
    label: value.label,
    enabled: value.enabled !== false,
    ...(typeof value.checked === "boolean" ? { checked: value.checked } : {}),
    ...(children ? { children } : {}),
  };
}

export function createRadialApi(bridge: NyxBridge) {
  return {
    getMore: async (): Promise<MoreEntry[]> => {
      const list = await bridge.invoke("radial", "getMore", undefined);
      return Array.isArray(list) ? list.map(readEntry).filter((entry): entry is MoreEntry => entry !== null) : [];
    },
    run: (id: string) => bridge.invoke("radial", "run", { id }) as Promise<void>,
  };
}
export type RadialApi = ReturnType<typeof createRadialApi>;
