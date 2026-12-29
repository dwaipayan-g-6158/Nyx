// Typed wrappers over the care domain (src/nyx-ui-care.js): the card that suggests a break or water, and the focus timer.
import type { NyxBridge } from "@/lib/bridge";

export type CareButton = "break" | "later" | "no" | "had" | "night";

export type CareCard = {
  kind: "break" | "meeting" | "water" | "late" | "welcome";
  /** Lines of verse are separated by a line break. */
  text: string;
  /** Who said it, for a quote. */
  author: string | null;
  /** Where to change this; only on the first card ever shown. */
  intro: string | null;
};

export type CareState = {
  card: CareCard | null;
  focus: { endsAt: number; lead: number } | null;
};

export function createCareApi(bridge: NyxBridge) {
  return {
    state: () => bridge.invoke("care", "getState") as Promise<CareState | undefined>,
    answer: (button: CareButton) => bridge.invoke("care", "answer", { button }) as Promise<CareState>,
    onChanged: (cb: (state: CareState) => void) => bridge.on("care", "changed", (data) => cb(data as CareState)),
  };
}
