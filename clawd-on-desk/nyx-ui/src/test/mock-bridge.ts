// A NyxBridge over a fake window.nyx for the accessibility checks (never imported by app code).
// The default backend is offline: every call rejects "unmocked backend", except the two
// calls every surface may make before its own domain is asked (app.getInfo, store.read).
import { createBridge, type NyxBridge, type RawNyx } from "@/lib/bridge";

export type InvokeFn = (domain: string, method: string, payload?: unknown) => unknown;

export const EMPTY_STORE = {
  version: 3,
  notes: [],
  tasks: [],
  conversations: [],
  settings: { recall: false, incognito: false, historyDays: 30 },
  meta: {},
};

function offlineInvoke(surface: string): InvokeFn {
  return (domain, method) => {
    const key = domain + "." + method;
    if (key === "app.getInfo") return { version: "1.0.0", platform: "win32", sidecarUrl: "http://127.0.0.1:9", surface };
    if (key === "store.read") return EMPTY_STORE;
    throw new Error("unmocked backend: " + key);
  };
}

/** Answers keyed "domain.method" like tools/fixtures/*.json; a function value receives the payload; absent keys resolve undefined (as in tools/shot.mjs). */
export function fixtureInvoke(fixtures: Record<string, unknown>): InvokeFn {
  return (domain, method, payload) => {
    const key = domain + "." + method;
    if (!Object.hasOwn(fixtures, key)) return undefined;
    const answer = fixtures[key];
    return typeof answer === "function" ? (answer as (p: unknown) => unknown)(payload) : answer;
  };
}

export function createMockRaw(opts: { surface?: string; invoke?: InvokeFn } = {}): RawNyx {
  const surface = opts.surface ?? "test";
  const invoke = opts.invoke ?? offlineInvoke(surface);
  return {
    surface,
    invoke: async (domain, method, payload) => invoke(domain, method, payload),
    on: () => () => {},
  };
}

export function createMockBridge(opts: { surface?: string; invoke?: InvokeFn } = {}): NyxBridge {
  return createBridge(createMockRaw(opts));
}
