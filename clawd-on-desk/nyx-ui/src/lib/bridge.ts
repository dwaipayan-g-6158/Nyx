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

export type ShortcutResult = { status: "ok" | "error"; message?: string; key?: string; action?: string };

export type NyxBridge = RawNyx & {
  app: {
    getInfo(): Promise<AppInfo>;
    closeSurface(): Promise<void>;
    /** Opens (or focuses) a surface. An open window receives the section as the push "app:section" ({ section }); a new one as ?section=. */
    openSurface(id: string, options?: { section?: string }): Promise<void>;
    /** Opens an https://github.com/ link in the default browser; the host refuses anything else. */
    openExternal(url: string): Promise<void>;
    /** Minimizes the calling surface's window. */
    minimize(): Promise<void>;
    /** Hides the calling surface's window; the host shows it again when the surface is opened. */
    hide(): Promise<void>;
    /** Resizes the calling surface's window (the call pill grows and shrinks); each side is rounded and clamped to 200..1200. */
    setSize(size: { width: number; height: number }): Promise<void>;
  };
  settings: {
    getSnapshot(): Promise<unknown>;
    command(action: string, payload?: unknown): Promise<unknown>;
    /** One pref through settings-controller; resolves the controller result ({ status, message? }). */
    update(key: string, value: unknown): Promise<unknown>;
    /** Resets the user-facing prefs, the pet size and the shortcuts (src/nyx-ui-settings.js RESET_PREF_KEYS); the caller confirms first. */
    resetToDefaults(): Promise<ShortcutResult>;
    /** Accelerators the OS refused, by action id. */
    getShortcutFailures(): Promise<Record<string, string>>;
    /** Suspends the action's global shortcut while this window records keys; exit (or closing the window) restores it. */
    enterShortcutRecording(actionId: string): Promise<ShortcutResult>;
    exitShortcutRecording(): Promise<ShortcutResult>;
    /** Resizes the pet live while the size slider drags ("P:<n>"); endSizePreview(size) commits it. */
    previewSize(size: string): Promise<ShortcutResult>;
    endSizePreview(size: string | null): Promise<ShortcutResult>;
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
      openSurface: (id, options) =>
        call("app", "openSurface", options?.section ? { id, section: options.section } : { id }) as Promise<void>,
      openExternal: (url) => call("app", "openExternal", { url }) as Promise<void>,
      minimize: () => call("app", "minimize") as Promise<void>,
      hide: () => call("app", "hide") as Promise<void>,
      setSize: (size) => call("app", "setSize", { width: size.width, height: size.height }) as Promise<void>,
    },
    settings: {
      getSnapshot: () => call("settings", "getSnapshot"),
      command: (action, payload) => call("settings", "command", { action, payload }),
      update: (key, value) => call("settings", "update", { key, value }),
      resetToDefaults: () => call("settings", "resetToDefaults") as Promise<ShortcutResult>,
      getShortcutFailures: () => call("settings", "getShortcutFailures") as Promise<Record<string, string>>,
      enterShortcutRecording: (actionId) => call("settings", "enterShortcutRecording", { actionId }) as Promise<ShortcutResult>,
      exitShortcutRecording: () => call("settings", "exitShortcutRecording") as Promise<ShortcutResult>,
      previewSize: (size) => call("settings", "previewSize", { size }) as Promise<ShortcutResult>,
      endSizePreview: (size) => call("settings", "endSizePreview", { size }) as Promise<ShortcutResult>,
    },
    store: {
      read: () => call("store", "read"),
      patch: (ops) => call("store", "patch", ops),
    },
  };
}
