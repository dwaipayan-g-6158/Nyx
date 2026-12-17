// Typed calls to the `brief` domain (src/nyx-ui-brief.js, plan C2) for the viewer and the Call briefs
// settings section. It uses only bridge.invoke and bridge.on, so a bare { invoke, on } works in tests.
import type { NyxBridge } from "@/lib/bridge";
import type { CallDetail, CallSummary } from "./types";

export type ProgressPush = { callId?: string; status?: string; progress?: number };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const FALLBACK = "Nyx could not do that.";

/**
 * The words to show for a failed brief call. A handler that throws reaches the page wrapped by Electron
 * ("Error invoking remote method 'nyx-ui:invoke': Error: <message>"); only the message is for the owner.
 */
export function errorText(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const text = raw.replace(/^Error invoking remote method '[^']*':\s*/, "").replace(/^Error:\s*/, "").trim();
  return text || FALLBACK;
}

export function createBriefApi(bridge: Pick<NyxBridge, "invoke" | "on">) {
  const call = (method: string, payload?: unknown) => bridge.invoke("brief", method, payload);
  // The host refuses an action either by throwing or by answering { ok: false, error }; both are failures here.
  const act = async (method: string, payload?: unknown): Promise<void> => {
    const answer = await call(method, payload);
    if (isObject(answer) && answer.ok === false) throw new Error(typeof answer.error === "string" && answer.error ? answer.error : FALLBACK);
  };
  return {
    /** Newest first. A host that answers nothing counts as no calls. */
    list: async (): Promise<CallSummary[]> => {
      const value = await call("list");
      return Array.isArray(value) ? (value as CallSummary[]) : [];
    },
    /** null when the call no longer exists. */
    get: async (id: string): Promise<CallDetail | null> => {
      const value = await call("get", { id });
      return isObject(value) && typeof value.id === "string" ? (value as unknown as CallDetail) : null;
    },
    remove: (id: string) => act("remove", { id }),
    removeAll: () => act("removeAll"),
    /** The host's clipboard: the renderer has no clipboard permission. */
    copy: (text: string) => act("copy", { text }),
    cancel: (id: string) => act("cancel", { id }),
    retry: (id: string) => act("retry", { id }),
    /** Opens the offer card for a call that Nyx did not detect; recording still needs the Start click there. */
    offer: () => act("offer"),
    /** Fires after any change to the stored calls; returns the unsubscribe. */
    onChanged: (cb: () => void) => bridge.on("brief", "calls-changed", () => cb()),
    /** Fires while a brief is being made; returns the unsubscribe. */
    onProgress: (cb: (push: ProgressPush) => void) => bridge.on("brief", "progress", (data) => cb(isObject(data) ? (data as ProgressPush) : {})),
  };
}
export type BriefApi = ReturnType<typeof createBriefApi>;
