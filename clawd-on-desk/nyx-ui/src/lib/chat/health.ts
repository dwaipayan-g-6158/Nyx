// Sidecar health for the chat surface: offline banner, loading and recovery.
type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export type HealthState = { kind: "checking" | "online" | "loading" | "error" | "offline"; detail?: string; persona?: string };
export type EnsureResult = { ok: boolean; error?: string } | void;

const TIMEOUT_MS = 2500;
const POLL_DOWN_MS = 3000;
const POLL_UP_MS = 30000;

export function createHealth(o: {
  url: string;
  fetchImpl?: FetchLike;
  ensure: () => Promise<EnsureResult>;
  setTimeoutFn?: (fn: () => void, ms: number) => unknown;
  clearTimeoutFn?: (id: unknown) => void;
}) {
  const fetchImpl = o.fetchImpl ?? ((u: string, i?: RequestInit) => fetch(u, i));
  const setT = o.setTimeoutFn ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearT = o.clearTimeoutFn ?? ((id: unknown) => clearTimeout(id as ReturnType<typeof setTimeout>));
  let current: HealthState = { kind: "checking" };
  let timer: unknown = null;
  let disposed = false;
  let polling = false;
  let seq = 0;
  const subs = new Set<(s: HealthState) => void>();

  function set(next: HealthState) {
    const same = next.kind === current.kind && next.detail === current.detail && next.persona === current.persona;
    current = next;
    if (!same) for (const cb of subs) cb(current);
  }
  function schedule() {
    if (timer !== null) clearT(timer);
    timer = null;
    if (disposed || !polling) return;
    timer = setT(() => { timer = null; void check(); }, current.kind === "online" ? POLL_UP_MS : POLL_DOWN_MS);
  }

  async function probe(): Promise<HealthState> {
    const ctrl = new AbortController();
    let hang: unknown = null;
    const timeout = new Promise<never>((_, reject) => {
      hang = setT(() => { ctrl.abort(); reject(new Error("timeout")); }, TIMEOUT_MS);
    });
    try {
      const resp = await Promise.race([fetchImpl(o.url + "/api/health", { signal: ctrl.signal }), timeout]);
      if (!resp.ok) return { kind: "offline" };
      const body = (await Promise.race([resp.json(), timeout])) as { alive?: boolean; startup_error?: string | null; persona?: string };
      if (body.startup_error) return { kind: "error", detail: String(body.startup_error) };
      if (body.alive === false) return { kind: "loading" };
      return { kind: "online", persona: body.persona || "default" };
    } catch {
      return { kind: "offline" };
    } finally {
      if (hang !== null) clearT(hang);
    }
  }

  async function check(): Promise<HealthState> {
    const id = ++seq;
    const next = await probe();
    if (disposed || id !== seq) return current;
    set(next);
    schedule();
    return current;
  }

  async function ensureThenCheck(): Promise<HealthState> {
    polling = true;
    let failure: string | undefined;
    try {
      const r = await o.ensure();
      if (r && r.ok === false) failure = r.error || "Nyx's engine could not start";
    } catch (err) {
      failure = err instanceof Error ? err.message : String(err);
    }
    const state = await check();
    if (failure && !disposed && state.kind !== "online") {
      set({ kind: "error", detail: failure });
      schedule();
    }
    return current;
  }

  return {
    state: () => current,
    subscribe(cb: (s: HealthState) => void) { subs.add(cb); return () => { subs.delete(cb); }; },
    start: ensureThenCheck,
    retry: () => { set({ kind: "checking" }); return ensureThenCheck(); },
    check,
    dispose() { disposed = true; if (timer !== null) clearT(timer); timer = null; subs.clear(); },
  };
}
export type Health = ReturnType<typeof createHealth>;
