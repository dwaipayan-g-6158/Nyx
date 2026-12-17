// Typed wrapper over the host "personality" domain (src/nyx-ui-personality.js).
import type { NyxBridge } from "@/lib/bridge";

export type PersonalityId = "companion" | "professional" | "architect" | "creative" | "minimalist" | "custom";
export type PersonalityInfo = { id: PersonalityId; label: string; summary: string };
export type PersonalityState = { id: PersonalityId; custom: string; instructions: string };

export function createPersonalityApi(b: NyxBridge) {
  return {
    list: () => b.invoke("personality", "list") as Promise<PersonalityInfo[]>,
    get: () => b.invoke("personality", "get") as Promise<PersonalityState>,
    /** Rejects with the host's message (unknown id, empty custom text, a refused write). */
    set: (req: { id: string; custom?: string }) => b.invoke("personality", "set", req) as Promise<{ status: "ok" }>,
    getInstructions: () => b.invoke("personality", "getInstructions") as Promise<string>,
  };
}
export type PersonalityApi = ReturnType<typeof createPersonalityApi>;
