// Typed wrappers over the raw `window.nyx` bridge exposed by src/preload-nyx-ui.js (contract C2).
// One wrapper per core domain (contract C3); teams add their own in src/lib/bridge/<domain>.ts.

export type RawNyx = {
  surface: string;
  invoke(domain: string, method: string, payload?: unknown): Promise<unknown>;
  on(domain: string, event: string, cb: (data: unknown) => void): () => void;
};

export type AppInfo = {
  version: string;
  platform: string;
  sidecarUrl: string;
  surface: string;
};

export type NyxBridge = RawNyx & {
  app: {
    getInfo(): Promise<AppInfo>;
    closeSurface(): Promise<void>;
    openSurface(id: string): Promise<void>;
  };
  settings: {
    getSnapshot(): Promise<unknown>;
    command(action: string, payload?: unknown): Promise<unknown>;
    /** One pref through settings-controller; resolves the controller result ({ status, message? }). */
    update(key: string, value: unknown): Promise<unknown>;
  };
  store: {
    read(): Promise<unknown>;
    patch(ops: unknown[]): Promise<unknown>;
  };
};

declare global {
  interface Window {
    nyx?: RawNyx;
  }
}

export function getRawBridge(w: { nyx?: RawNyx }): RawNyx {
  if (!w.nyx) throw new Error("window.nyx is not available");
  return w.nyx;
}

export function createBridge(raw: RawNyx): NyxBridge {
  const call = (domain: string, method: string, payload?: unknown) => raw.invoke(domain, method, payload);
  return {
    surface: raw.surface,
    invoke: call,
    on: (domain, event, cb) => raw.on(domain, event, cb),
    app: {
      getInfo: () => call("app", "getInfo") as Promise<AppInfo>,
      closeSurface: () => call("app", "closeSurface") as Promise<void>,
      openSurface: (id) => call("app", "openSurface", { id }) as Promise<void>,
    },
    settings: {
      getSnapshot: () => call("settings", "getSnapshot"),
      command: (action, payload) => call("settings", "command", { action, payload }),
      update: (key, value) => call("settings", "update", { key, value }),
    },
    store: {
      read: () => call("store", "read"),
      patch: (ops) => call("store", "patch", ops),
    },
  };
}
