// Runs one palette or radial action through the bridge and follows the host's follow-up.
//
// Host methods that open native dialogs cannot call another domain themselves, so they
// answer { next: { domain, method, payload } } and the page makes that one call. They answer
// { message } when there is nothing to do and the owner should be told why. The chat answers
// { ok: false, error } (instead of throwing) while the new chat is switched off.
import type { NyxBridge } from "@/lib/bridge";

export type Invoke = { domain: string; method: string; payload?: unknown };
export type RunResult = { message?: string };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function nextOf(result: unknown): Invoke | null {
  if (!isObject(result) || !isObject(result.next)) return null;
  const { domain, method, payload } = result.next;
  return typeof domain === "string" && typeof method === "string" ? { domain, method, payload } : null;
}

function messageOf(result: unknown): string | undefined {
  if (!isObject(result)) return undefined;
  if (typeof result.message === "string" && result.message) return result.message;
  if (result.ok === false && typeof result.error === "string" && result.error) return result.error;
  return undefined;
}

/** `text` (typed into the palette) is merged into an object payload, or becomes { text }. A rejection propagates. */
export async function invokeWithNext(bridge: NyxBridge, invoke: Invoke, text?: string): Promise<RunResult> {
  const payload = text === undefined ? invoke.payload : { ...(isObject(invoke.payload) ? invoke.payload : {}), text };
  const first = await bridge.invoke(invoke.domain, invoke.method, payload);
  const message = messageOf(first);
  if (message) return { message };
  const next = nextOf(first);
  if (!next) return {};
  const second = await bridge.invoke(next.domain, next.method, next.payload);
  const after = messageOf(second);
  return after ? { message: after } : {};
}
