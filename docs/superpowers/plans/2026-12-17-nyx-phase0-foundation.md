# Nyx Phase 0: Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the shared foundation (screenshot harness, UI workspace, window host, IPC bridge, tokens, store v3, CI and packaging checks, perf baseline) so the six teams can work in parallel.

**Architecture:** A separate Vite workspace `clawd-on-desk/nyx-ui/` builds a static bundle into `ui-dist/`. `src/nyx-ui-host.js` opens it as on-demand surface windows; `src/nyx-ui-ipc.js` exposes one guarded IPC channel with per-domain handlers; `src/nyx-store.js` is the new encrypted document store. Everything is TDD with injected fakes, following the repo's dependency-injection pattern (`createSettingsWindowRuntime({ app, BrowserWindow, ... })`).

**Tech Stack:** Electron ^41, node:test, Vite, React, TypeScript, Tailwind v4, shadcn/ui, Vitest, Testing Library, playwright-core, PowerShell 5.1 (ASCII files).

**Spec:** docs/superpowers/specs/2026-12-17-nyx-1-0-program-design.md. Contracts: docs/superpowers/plans/2026-12-17-nyx-program-plan.md (C1 to C10). Read both first.

## Global Constraints

Copied from the master plan; each task inherits them.

- Only chat model: resident MiniCPM5-1B. No cloud, accounts, wake word, passive listening, auto update checks.
- Run dev Nyx only through `nyx-dev start`. `%APPDATA%\nyx` is read-only. Quit instances from the tray or kill the dev electron process.
- Every settings write goes through `src/settings-controller.js`. PowerShell files are ASCII.
- Windows only; commit messages are plain imperative sentences; no Claude trailer; commit as `dwaipayan-g-6158` noreply identity (see Task 0). Commit steps run after the owner approves execution.
- Palette hexes: #0B0D14, #141824, #8B5CF6, #C4B5FD, #22D3EE, #34D399, #F8FAFC; font Segoe UI Variable.

## Review Focus

1. Corrupt, absent or undecryptable v2 vault at first store open: empty v3 doc, v2 file byte-identical, no throw (Task 3).
2. A surface opened twice, closed during load, or invoked from a foreign sender (Task 5).
3. Missing or stale UI bundle, and inline script blocked by CSP (Tasks 4 and 5).
4. A dev run that changes the real profile or hooks: isolation banner, exit 3 (Task 10 checklist).
5. `MINICPM_PORT` set to garbage: fall back to 18765, never inject text into a URL or CSP (Task 2).

---

### Task 0: Branch and identity

- [ ] **Step 1:** From a clean `main`: `git switch -c feat/p0-foundation`. Expected: `git status --short` prints nothing before you start.
- [ ] **Step 2:** In your shell set `NYX_GH_ID` once: `NYX_GH_ID=$(gh api user --jq .id)` and define the commit helper used in every Commit step below: `git -c user.name=dwaipayan-g-6158 -c user.email="$NYX_GH_ID+dwaipayan-g-6158@users.noreply.github.com" commit -m "<message>"`.
- [ ] **Step 3:** Baseline: run `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 test` from the repo root. Expected: `JS (npm test) : PASS` and `PY (uv run pytest): PASS`. Record any pre-existing failure in the task notes; do not fix it here.

### Task 1: Dev open flags and the screenshot harness

**Files:**
- Create: `clawd-on-desk/src/nyx-dev-open.js`, `clawd-on-desk/test/nyx-dev-open.test.js`
- Create: `scripts/nyx-capture/package.json`, `scripts/nyx-capture/shot-name.cjs`, `scripts/nyx-capture/shot-name.test.cjs`, `scripts/nyx-capture/capture.cjs`
- Modify: `clawd-on-desk/src/main.js` (one block next to `shouldOpenSettingsWindowFromArgv(process.argv)`, about line 3770), `scripts/nyx-dev.ps1` (param block lines 21-29, `Invoke-Start` line 304, help text)

**Interfaces:**
- Produces: `parseOpenArgs(argv: string[]): string[]` (ids from `--nyx-open=a,b`; ids match `/^[a-z][a-z0-9-]*$/`; unique; order kept); `shotName(index: number, title: string, url: string): string`; CLI `node scripts/nyx-capture/capture.cjs --port 9333 --label before [--out .nyx-dev/shots]` (exit 1 when it captured zero pages); `nyx-dev start [-DebugPort <int>] [-AppArgs <string[]>]`.

- [ ] **Step 1: Write the failing tests** in `test/nyx-dev-open.test.js`:

```js
const { describe, it } = require("node:test");
const assert = require("node:assert");
const { parseOpenArgs } = require("../src/nyx-dev-open");

describe("parseOpenArgs", () => {
  it("returns ids from --nyx-open in order", () => {
    assert.deepStrictEqual(parseOpenArgs(["x", "--nyx-open=chat,settings"]), ["chat", "settings"]);
  });
  it("merges repeated flags and drops duplicates", () => {
    assert.deepStrictEqual(parseOpenArgs(["--nyx-open=chat", "--nyx-open=chat,hello"]), ["chat", "hello"]);
  });
  it("drops ids with invalid characters or uppercase", () => {
    assert.deepStrictEqual(parseOpenArgs(["--nyx-open=Bad Id,ok,,UP"]), ["ok"]);
  });
  it("returns an empty list when the flag is absent or empty", () => {
    assert.deepStrictEqual(parseOpenArgs(["--other"]), []);
    assert.deepStrictEqual(parseOpenArgs(["--nyx-open="]), []);
  });
});
```

and `scripts/nyx-capture/shot-name.test.cjs` (node:test):

```js
const { it } = require("node:test");
const assert = require("node:assert");
const { shotName } = require("./shot-name.cjs");

it("builds index-page-title names", () => {
  assert.strictEqual(shotName(0, "Nyx Settings", "file:///C:/app/src/settings.html"), "00-settings-nyx-settings.png");
});
it("slugifies, collapses dashes and caps each part at 40 characters", () => {
  assert.strictEqual(shotName(12, "  A/B  test!! ", "file:///x/minicpm-chat.html?x=1"), "12-minicpm-chat-a-b-test.png");
  assert.ok(shotName(1, "t".repeat(90), "file:///x/a.html").length <= 3 + 40 + 1 + 40 + 4);
});
```

- [ ] **Step 2: Run both; expect FAIL** (module not found): `cd clawd-on-desk && node --test test/nyx-dev-open.test.js` and `node --test scripts/nyx-capture/shot-name.test.cjs` from the repo root.
- [ ] **Step 3: Implement** `parseOpenArgs` (`clawd-on-desk/src/nyx-dev-open.js`, CommonJS, `"use strict"`) and `shotName` (`shot-name.cjs`; page name is the url's last path segment without extension and query; slug = lowercase, non-alphanumerics to `-`, trimmed).
- [ ] **Step 4: Re-run; expect PASS** for both files.
- [ ] **Step 5: Wire `main.js`.** After the existing `shouldOpenSettingsWindowFromArgv` block add: when `process.env.NYX_DEV === "1"`, for each id from `parseOpenArgs(process.argv)` call `openDevSurface(id)`, a local function mapping `chat` to `openMinicpmChat()`, `settings` to `settingsWindowRuntime.open()`, `dashboard` to whatever `src/menu.js`'s Dashboard item calls, and any other id to `nyxUiHost.open(id)` once Task 5 defines it (until then `console.warn` the unknown id).
- [ ] **Step 6: Edit `nyx-dev.ps1`.** Add `[int]$DebugPort = 0` and `[string[]]$AppArgs = @()` to the param block; in `Invoke-Start` set `$env:NYX_DEV = '1'` and replace line 304 with: build `$launchArgs = @('launch.js', "--user-data-dir=$DevProfile")`, append `"--remote-debugging-port=$DebugPort"` when `$DebugPort -gt 0`, append `$AppArgs`, then `Invoke-Native $App 'node' $launchArgs`. Document both switches in the help text. Keep ASCII.
- [ ] **Step 7: Verify help:** `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 help`. Expected: output mentions `-DebugPort` and `-AppArgs`.
- [ ] **Step 8: Write `capture.cjs`.** Dependencies: `playwright-core` in `scripts/nyx-capture/package.json` (`npm --prefix scripts/nyx-capture install`). It connects with `chromium.connectOverCDP("http://127.0.0.1:" + port)`, screenshots every page except `devtools://` and `about:blank` to `<out>/<label>/<shotName(i, title, url)>`, prints one line per file, exits 1 when none.
- [ ] **Step 9: Manual verification (baseline).** In a background shell: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 start -DebugPort 9333 -AppArgs '--nyx-open=chat,settings'`. Poll `curl -s http://127.0.0.1:9333/json/version` until it returns JSON with `webSocketDebuggerUrl` (up to 60 s). Run `node scripts/nyx-capture/capture.cjs --port 9333 --label before`. Expected: at least 3 PNG paths printed (pet, chat, settings) under `.nyx-dev/shots/before/`. Quit the dev instance; expected final line `Isolation check passed`. If a red ISOLATION BREACH banner appears, stop and show the owner.
- [ ] **Step 10: Commit** `scripts/nyx-dev.ps1 scripts/nyx-capture clawd-on-desk/src/nyx-dev-open.js clawd-on-desk/test/nyx-dev-open.test.js clawd-on-desk/src/main.js` with "Add dev open flags, a debug port switch and a screenshot capture harness".

### Task 2: Sidecar URL plumbing (optional; cut line of spec D6)

**Files:**
- Create: `clawd-on-desk/src/nyx-sidecar-url.js`, `clawd-on-desk/test/nyx-sidecar-url.test.js`
- Modify: `src/minicpm-chat-renderer.js` (line 55), `src/minicpm-chat.html` (CSP line 6), `src/preload-minicpm-chat.js`, `src/minicpm-chat.js`

**Interfaces:**
- Produces: `sidecarUrl(env?: NodeJS.ProcessEnv): string` returning `http://127.0.0.1:<port>` with port from `MINICPM_PORT` when it is an integer in 1024..65535, else 18765. IPC `nyx:sidecar-url` (sync, `event.returnValue`) and `window.minicpm.sidecarUrl` in the old chat preload.

- [ ] **Step 1: Write the failing test:**

```js
const { describe, it } = require("node:test");
const assert = require("node:assert");
const { sidecarUrl } = require("../src/nyx-sidecar-url");

describe("sidecarUrl", () => {
  it("defaults to 18765", () => assert.strictEqual(sidecarUrl({}), "http://127.0.0.1:18765"));
  it("uses MINICPM_PORT when valid", () => assert.strictEqual(sidecarUrl({ MINICPM_PORT: "18790" }), "http://127.0.0.1:18790"));
  it("falls back for garbage, ranges and injection", () => {
    for (const bad of ["abc", "0", "80", "70000", "18765; x", "1e3", " 18790", ""]) {
      assert.strictEqual(sidecarUrl({ MINICPM_PORT: bad }), "http://127.0.0.1:18765", bad);
    }
  });
});
```

- [ ] **Step 2: Run `node --test test/nyx-sidecar-url.test.js` from `clawd-on-desk`; expect FAIL.** **Step 3:** implement `sidecarUrl`. **Step 4:** re-run; expect PASS.
- [ ] **Step 5: Wire it.** In `minicpm-chat.js` register `ipcMain.on("nyx:sidecar-url", e => { e.returnValue = sidecarUrl(process.env); })`; in `preload-minicpm-chat.js` expose `sidecarUrl: ipcRenderer.sendSync("nyx:sidecar-url")`; in the renderer replace the constant with `window.minicpm.sidecarUrl || "http://127.0.0.1:18765"`; change the CSP `connect-src` to `http://127.0.0.1:* http://localhost:*`. Search `test/` for assertions on the old CSP string (`rg 18765 test`) and update them.
- [ ] **Step 6: Run `npm test` in `clawd-on-desk`. Expected: all pass.** **Step 7: Commit** "Let the chat renderer follow MINICPM_PORT".

### Task 3: Store v3 and the migration from the v2 vault

**Files:**
- Modify: `clawd-on-desk/src/nyx-vault.js` (`createVault` gains an optional fourth argument)
- Create: `clawd-on-desk/src/nyx-store-ops.js`, `clawd-on-desk/src/nyx-store.js`, `clawd-on-desk/test/nyx-store-ops.test.js`, `clawd-on-desk/test/nyx-store.test.js`

**Interfaces:**
- Consumes: `createVault(dir, safeStorage, windows)` returning `(action, value)` with `"load" | "commit" | "seal" | "open"` (existing; default file `nyx-memory.dat`, prefix `encrypted:v2:`, cap 128000 characters).
- Produces: `createVault(dir, safeStorage, windows, opts = { file, prefix, limit })` (defaults keep the current behaviour byte-identical); `emptyDoc(): Doc`; `applyOps(doc, ops, { now, newId }): Doc` (pure, no mutation); `createStore({ dir, safeStorage, windows, now }): { read, update, exportJson, importJson }` writing `<dir>/nyx-store.dat` with prefix `encrypted:v3:` and a 1,000,000-character cap. Types: `Note { id, text (<=400), category: "personal"|"preferences"|"projects"|"general", tags: string[], pinned: boolean, createdAt }` max 200; `Task { id, text (<=180), due: number|null, done: boolean, source: "manual"|"brief", createdAt }` max 200; `Conversation { id, title, pinned, createdAt, updatedAt, messages: { role: "user"|"assistant", content (<=8000), at }[] }` max 200.

- [ ] **Step 1: Write the failing ops tests** in `nyx-store-ops.test.js`: (a) `add` to `notes` with `now: () => 1000, newId: () => "n1"` yields exactly `{ id: "n1", text: "Prefers concise answers", category: "preferences", tags: ["style"], pinned: false, createdAt: 1000 }`; (b) unknown collection throws `/unknown collection/`; (c) note text of 401 characters throws `/too long/`; (d) `set` merges fields and keeps the id; (e) `remove` of a missing id is a no-op; (f) `setSetting` accepts only `recall`, `incognito`, `historyDays` and throws `/unknown setting/` otherwise; (g) the input document is not mutated (deep-equal to a pre-call copy); (h) the 201st note throws `/limit/`.
- [ ] **Step 2: Write the failing store tests** in `nyx-store.test.js` using a temp dir and this fake: `{ isEncryptionAvailable: () => true, getSelectedStorageBackend: () => "dpapi", encryptString: s => Buffer.from("E:" + s), decryptString: b => b.toString().slice(2) }` with `windows: false` (check `test/nyx-vault*.test.js` for the fake the existing tests use and match it): (a) first `read()` with no files returns `emptyDoc()` with `version: 3`; (b) with a v2 file built through the real `createVault` holding `{notes:["Blue Mango"],recent:[{role:"user",content:"Fruit?"},{role:"assistant",content:"Mango"}],recall:true}`, `read()` returns one note with text `Blue Mango` and category `general`, one conversation titled `Imported` with 2 messages, `settings.recall === true`, and `nyx-memory.dat` is byte-identical before and after; (c) a corrupt v2 file yields `emptyDoc()` with `meta.migrationError` set, no throw, v2 file untouched; (d) `isEncryptionAvailable: () => false` yields `emptyDoc()`, `meta.migrationError` set, and no `nyx-store.dat` is written (assert the file does not exist after an `update` that throws `/encryption unavailable/`); (e) after `update`, the file starts with `encrypted:v3:` and no `.tmp` file remains; (f) conversation messages older than `settings.historyDays` (30) are pruned on `update` while a pinned conversation keeps its messages; (g) a document over 1,000,000 characters is rejected with `/too large/`; (h) `importJson(exportJson())` round-trips and `importJson('{"version":2}')` throws `/version/`.
- [ ] **Step 3: Run `node --test test/nyx-store-ops.test.js test/nyx-store.test.js`; expect FAIL.**
- [ ] **Step 4: Implement** `nyx-store-ops.js` (validation and limits above; ids from `crypto.randomUUID()` by default), the `createVault` options (existing tests must stay green: run `node --test test/nyx-vault*.test.js` first and last), and `nyx-store.js` (read: open `nyx-store.dat` if present, else migrate from v2 through `createVault(dir, safeStorage, windows)`, never write to `nyx-memory.dat`; update: apply mutator, prune, cap-check, seal, atomic write via `.tmp` and rename with mode 0o600; every failure on the v2 side is caught and recorded in `meta.migrationError`).
- [ ] **Step 5: Run the two new files plus `test/nyx-vault*.test.js`; expect PASS.** **Step 6: Run `npm test`; expect PASS.**
- [ ] **Step 7: Commit** "Add the encrypted v3 store with a copy-based migration from the v2 vault".

### Task 4: The nyx-ui workspace, shadcn and the Hello surface

**Files:**
- Create: `clawd-on-desk/nyx-ui/package.json`, `vite.config.ts`, `tsconfig.json`, `components.json`, `host.html`, `src/main.tsx`, `src/styles/globals.css`, `src/lib/utils.ts`, `src/lib/bridge.ts`, `src/lib/bridge.test.ts`, `src/surfaces/hello/Hello.tsx`, `src/surfaces/hello/Hello.test.tsx`, `tools/check-dist.mjs`, `tools/check-dist.test.ts`, `src/test-setup.ts`
- Modify: `clawd-on-desk/package.json` (scripts `build:ui`, `test:ui`, `typecheck:ui`; `build.files` gains `"ui-dist/**/*"`; the seven `prebuild*` scripts gain `npm run build:ui &&` at the front), `clawd-on-desk/.gitignore` (add `ui-dist/`)

**Interfaces:**
- Produces (TypeScript): `type RawNyx = { surface: string; invoke(domain: string, method: string, payload?: unknown): Promise<unknown>; on(domain: string, event: string, cb: (data: unknown) => void): () => void }`; `type AppInfo = { version: string; platform: string; sidecarUrl: string; surface: string }`; `createBridge(raw: RawNyx): NyxBridge` where `NyxBridge = RawNyx & { app: { getInfo(): Promise<AppInfo>; closeSurface(): Promise<void> }, settings: { getSnapshot(): Promise<unknown>; command(action: string, payload?: unknown): Promise<unknown> }, store: { read(): Promise<unknown>; patch(ops: unknown[]): Promise<unknown> } }`; `getRawBridge(w: { nyx?: RawNyx }): RawNyx` (throws `window.nyx is not available`); `findInlineScripts(html: string): number` in `tools/check-dist.mjs`; `Hello({ bridge }: { bridge: NyxBridge })`.

- [ ] **Step 1: Write the failing tests.** `bridge.test.ts`: `createBridge(raw).app.getInfo()` resolves the mocked value and `raw.invoke` was called with `("app", "getInfo", undefined)`; a rejecting `raw.invoke` rejects `app.getInfo()` with the same message; `getRawBridge({})` throws `/window.nyx is not available/`. `Hello.test.tsx`: with a mock bridge whose `app.getInfo` resolves `{ version: "0.19.2", platform: "win32", sidecarUrl: "http://127.0.0.1:18765", surface: "hello" }`, `render(<Hello bridge={bridge} />)` then `await screen.findByText("Nyx 0.19.2")`; clicking the button named `Close` calls `bridge.app.closeSurface` once. `check-dist.test.ts`: `findInlineScripts('<script src="a.js"></script>')` is 0; `findInlineScripts('<script>alert(1)</script>')` is 1; `findInlineScripts('<script type="module" src="a.js"></script><script>x</script>')` is 1.
- [ ] **Step 2: Scaffold without running any interactive generator.** Create `package.json` (`"private": true, "type": "module"`; scripts `dev: vite`, `build: tsc --noEmit && vite build && node tools/check-dist.mjs ../ui-dist/host.html`, `test: vitest run`, `typecheck: tsc --noEmit`). Install: `npm --prefix nyx-ui install react react-dom lucide-react clsx tailwind-merge class-variance-authority tw-animate-css cmdk` and `npm --prefix nyx-ui install -D vite @vitejs/plugin-react typescript @types/react @types/react-dom @types/node tailwindcss @tailwindcss/vite vitest jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event`. Commit the lockfile.
- [ ] **Step 3: Configure.** `vite.config.ts`: plugins `react()` and `tailwindcss()` (from `@tailwindcss/vite`), alias `"@"` to `./src`, `base: "./"` (the bundle loads from `file://`), `build: { outDir: "../ui-dist", emptyOutDir: true, rollupOptions: { input: "host.html" } }`, and a Vitest block (`environment: "jsdom"`, `setupFiles: ["./src/test-setup.ts"]`, `globals: true`). `tsconfig.json`: strict, `jsx: "react-jsx"`, `baseUrl: "."`, `paths: { "@/*": ["./src/*"] }`, include `src` and `tools`. `components.json`: `$schema https://ui.shadcn.com/schema.json`, `style: "new-york"`, `rsc: false`, `tsx: true`, `tailwind: { config: "", css: "src/styles/globals.css", baseColor: "neutral", cssVariables: true, prefix: "" }`, `aliases: { components: "@/components", utils: "@/lib/utils", ui: "@/components/ui", lib: "@/lib", hooks: "@/hooks" }`, `iconLibrary: "lucide"`. `host.html` carries `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src http://127.0.0.1:* http://localhost:*">` and a single `<script type="module" src="/src/main.tsx">`.
- [ ] **Step 4: Add shadcn components.** From `clawd-on-desk/nyx-ui`: `npx shadcn@latest add button card`. Expected: `src/components/ui/button.tsx` and `card.tsx` exist. If the CLI rejects a `components.json` field, run `npx shadcn@latest init --help`, change only that field, and note it. Then confirm the MCP sees the project: call `mcp__shadcn__get_project_registries`; expected: it lists the default registry instead of an error.
- [ ] **Step 5: Implement** `bridge.ts`, `Hello.tsx` (shadcn `Card` with the text `Nyx <version>`, platform line and a `Close` `Button`), `main.tsx` (reads `?surface=`, lazy-loads the surface with `React.lazy`, renders an error card for unknown surfaces), `globals.css` (`@import "tailwindcss";`, then `@import "../../../src/nyx-tokens.css";` once Task 6 exists; for now only the shadcn variable block), `tools/check-dist.mjs` (exports `findInlineScripts`; when run as a script it reads the html path from argv, exits 1 and prints the count when inline scripts exist, exits 1 when the file is missing).
- [ ] **Step 6: Run `npm --prefix nyx-ui test`; expect all PASS.** Then `npm --prefix nyx-ui run build`. Expected: `clawd-on-desk/ui-dist/host.html` exists and the check prints nothing and exits 0.
- [ ] **Step 7: Edit the host `package.json` and `.gitignore` as listed.** Verify: `cd clawd-on-desk && npm run build:ui` ends with exit 0, and `git status --short` does not list `ui-dist`.
- [ ] **Step 8: Commit** "Add the nyx-ui workspace with shadcn, a typed bridge and a Hello surface".

### Task 5: Window host, guarded IPC, preload and wiring

**Files:**
- Create: `src/nyx-ui-surfaces.js`, `src/nyx-ui-host.js`, `src/nyx-ui-ipc.js`, `src/nyx-ui-domains.js`, `src/nyx-ui-app.js`, `src/nyx-ui-settings.js`, `src/nyx-ui-store.js`, `src/preload-nyx-ui.js`, `test/nyx-ui-host.test.js`, `test/nyx-ui-ipc.test.js`, `test/nyx-ui-domains.test.js`, `test/nyx-ui-preload.test.js` (all under `clawd-on-desk/`)
- Modify: `src/main.js` (construct host and IPC, register domains, open surfaces from `openDevSurface`)

**Interfaces:**
- Produces: `getSurface(id): SurfaceDef | null` and `SURFACES` (frozen) with `hello: { width: 420, height: 300, frame: true, transparent: false, alwaysOnTop: false, anchor: "center", idleCloseMs: 180000, material: "none" }`; `createNyxUiHost({ app, BrowserWindow, screen, nativeTheme, getPetBounds, distDir, preloadPath, fs, setTimeoutFn, clearTimeoutFn, osRelease }): { open(id, opts?: { query?: Record<string,string> }): BrowserWindow, close(id): void, isOpen(id): boolean, closeForSender(webContents): boolean, ownsWebContents(webContents): boolean, broadcast(domain, event, data): void, closeIdle(): number, dispose(): void }`; `registerNyxUiIpc({ ipcMain, host }): { registerDomain(name: string, handlers: Record<string, (payload: unknown, ctx: { sender: unknown }) => unknown | Promise<unknown>>): void, dispose(): void }` handling channel `nyx-ui:invoke` with arguments `(event, domain, method, payload)`; `registerAll(registry, deps)` in `nyx-ui-domains.js` (one `require("./nyx-ui-<domain>").register(registry, deps)` line per domain); preload `window.nyx` per contract C2.

- [ ] **Step 1: Write the failing host tests** with a `FakeBrowserWindow` (records constructor options, `loadFile(path, opts)`, `loadURL(url)`, `focus()`, `isDestroyed()`, `destroy()`, event handlers via `on`, and a `webContents` object with `send`) and fake timers: (a) `open("hello")` constructs one window with `webPreferences.preload === preloadPath`, `contextIsolation: true`, `nodeIntegration: false`, and `loadFile` called with `<distDir>/host.html` and `{ query: { surface: "hello" } }`; (b) a second `open("hello")` returns the same window and calls `focus()` once; (c) `open("nope")` throws `/unknown surface/`; (d) when `fs.existsSync(host.html)` is false the window loads a `data:text/html` page containing `npm run build:ui` and the host logs the problem; (e) after `closeIdle` conditions (timer of `idleCloseMs` elapsed with the window hidden or blurred) the window is destroyed and `isOpen` is false; (f) `ownsWebContents` is true for an open window's `webContents`, false for another object and false after close; (g) `broadcast("settings","changed",{a:1})` calls `webContents.send("nyx-ui:event","settings","changed",{a:1})` on every open window and skips destroyed ones; (h) a `closed` event during load removes the window so a later `open` creates a new one; (i) `pickMaterial` (exported): `pickMaterial("mica", "10.0.22621")` is `"mica"`, `pickMaterial("mica", "10.0.19045")` is `"none"`, `pickMaterial("none", "10.0.26200")` is `"none"`, and with a non-Windows platform it returns `undefined`.
- [ ] **Step 2: Write the failing IPC tests:** a foreign sender rejects with `/sender not allowed/`; a registered handler's value is returned; an unknown domain rejects `/unknown domain/` and an unknown method `/unknown method/`; `registerDomain` twice with the same name throws `/already registered/`; a handler that throws rejects with the same message; `dispose` removes the channel (`ipcMain.removeHandler` called with `"nyx-ui:invoke"`). **Domains tests:** `app.getInfo` returns `{ version, platform, sidecarUrl, surface }` where `surface` comes from the calling window (`host` exposes the surface id through `getSurfaceForSender(webContents)`; add it to the host interface and its tests); `app.closeSurface` calls `host.closeForSender(sender)`; `settings.getSnapshot` returns the controller snapshot; `settings.command` runs the same code path as the `settings:command` handler in `src/settings-ipc.js` (extract that handler body into an exported `runSettingsCommand(controller, action, payload)` there if it is inline, with the existing settings-ipc tests staying green); `store.read` returns `store.read()` and `store.patch` applies `applyOps` through `store.update` (Task 3). **Preload test:** read `src/preload-nyx-ui.js` as text and assert it calls `contextBridge.exposeInMainWorld("nyx"`, contains `nyx-ui:invoke` and `nyx-ui:event`, and never exposes `ipcRenderer` as a property.
- [ ] **Step 3: Run the four new files; expect FAIL.**
- [ ] **Step 4: Implement** the modules. Host: window options derive from the surface definition (`frame`, `transparent`, `alwaysOnTop`, `backgroundMaterial: pickMaterial(def.material, osRelease)` when defined, `show: false` then show on `ready-to-show`, `skipTaskbar` false); position by `anchor` (`center` uses `screen.getPrimaryDisplay().workArea`; `pet` uses `getPetBounds()` via the same side-picking helpers the chat uses; `cursor` uses `screen.getCursorScreenPoint()`); idle timer restarts on `blur`/`hide` and clears on `focus`. Preload: `contextBridge.exposeInMainWorld("nyx", { surface, invoke, on })` with `surface` read from `new URLSearchParams(location.search).get("surface")`; `invoke` calls `ipcRenderer.invoke("nyx-ui:invoke", domain, method, payload)`; `on` subscribes to `nyx-ui:event` filtered by domain and event and returns an unsubscribe function.
- [ ] **Step 5: Run the four files plus `npm test`; expect PASS.**
- [ ] **Step 6: Wire `main.js`.** After the settings runtime is created: build the host (`distDir: path.join(__dirname, "..", "ui-dist")`, `preloadPath: path.join(__dirname, "preload-nyx-ui.js")`), call `registerNyxUiIpc` then `registerAll(registry, { host, settingsController, store, app })` where `store` is `createStore({ dir: app.getPath("userData"), safeStorage: require("electron").safeStorage })` created lazily on first use, dispose both on quit, and let `openDevSurface(id)` fall through to `nyxUiHost.open(id)` for surfaces `getSurface` knows.
- [ ] **Step 7: Manual verification.** `nyx-dev start -DebugPort 9333 -AppArgs '--nyx-open=hello'`; expected: a Hello window titled Nyx showing `Nyx 0.19.2`; `node scripts/nyx-capture/capture.cjs --port 9333 --label hello` saves it. Then delete `ui-dist`, restart with the same flag; expected: the window shows the build-missing message, not a blank page. Rebuild with `npm run build:ui`.
- [ ] **Step 8: Commit** "Add the nyx-ui window host, guarded IPC bridge and core domains".

### Task 6: Shared design tokens

**Files:**
- Create: `clawd-on-desk/src/nyx-tokens.css`, `clawd-on-desk/test/nyx-tokens.test.js`
- Modify: `clawd-on-desk/nyx-ui/src/styles/globals.css` (import the tokens and map the shadcn variables)

**Interfaces:**
- Produces: the variables listed in contract C5; helper `contrast(hexA, hexB): number` inside the test file.

- [ ] **Step 1: Write the failing test:** read the css text; assert each of the 15 variables in C5 appears in the light `:root` block and in a `[data-theme="dark"]` block; assert a `@media (forced-colors: active)` block and a `@media (prefers-reduced-motion: reduce)` block exist; extract the dark values of `--nyx-bg` (`#0B0D14`), `--nyx-surface` (`#141824`), `--nyx-primary` (`#8B5CF6`), `--nyx-primary-soft` (`#C4B5FD`), `--nyx-ai` (`#22D3EE`), `--nyx-ok` (`#34D399`), `--nyx-text` (`#F8FAFC`) and assert them exactly; assert `contrast(--nyx-text, --nyx-bg) >= 4.5` and `contrast(--nyx-muted, --nyx-bg) >= 4.5` in both themes.
- [ ] **Step 2: Run; expect FAIL.** **Step 3: Implement** the file: dark is the default palette from the spec; light uses `#F8FAFC` background, `#0B0D14` text and a violet darkened enough for 4.5:1 against white (pick and note the hex); font `--nyx-font: "Segoe UI Variable", "Segoe UI", system-ui, sans-serif`; `@media (prefers-color-scheme: light)` applies the light set unless `[data-theme="dark"]` is set, and the reverse for `[data-theme="light"]`. **Step 4: Re-run; expect PASS.**
- [ ] **Step 5:** import the tokens in `globals.css` and map `--background`, `--foreground`, `--primary`, `--card`, `--border`, `--ring` to the `--nyx-*` variables; `npm --prefix nyx-ui test` and `npm run build:ui` still pass. **Step 6: Commit** "Add the shared Nyx design tokens".

### Task 7: Window material spike

**Files:**
- Create: `docs/superpowers/specs/spikes/2026-12-17-window-material.md`
- (code already in Task 5: `pickMaterial`)

- [ ] **Step 1:** Set `hello`'s `material` to `"mica"` in `nyx-ui-surfaces.js`, build, start with `--nyx-open=hello`. Look at the window (or crop a screenshot to its bounds; `capturePage` does not include the DWM backdrop). Repeat with `"acrylic"` and with the transparent chat-bubble style (`frame: false, transparent: true`).
- [ ] **Step 2:** Record in the spike note: Windows build number (`[Environment]::OSVersion`), whether each material renders for framed and for frameless transparent windows, the CPU/RAM difference seen in Task Manager, and the rule adopted. Default rule unless the spike shows otherwise: `mica` for framed surfaces (settings, brief, onboarding), none for the transparent chat bubble and radial menu (CSS blur there). Expected: the note ends with a one-line decision per surface.
- [ ] **Step 3:** Set `hello` back to `"none"`; run `node --test test/nyx-ui-host.test.js`; expect PASS. **Step 4: Commit** "Record the window material decision".

### Task 8: CI and packaging checks

**Files:** Modify `.github/workflows/ci.yml`, `.github/workflows/preview-mac.yml`.

- [ ] **Step 1: ci.yml (`js` job).** After `npm ci --no-audit --no-fund` add steps: `npm --prefix nyx-ui ci --no-audit --no-fund`, `npm run typecheck:ui`, `npm run test:ui`, `npm run build:ui`, before `npm test`.
- [ ] **Step 2: preview-mac.yml, Windows job.** After the `npm install` step and before `electron-builder (nsis, x64)` add `npm run build:ui` (working directory `clawd-on-desk`). After `Check installer` add a step `Check packaged UI` running `npx @electron/asar list dist/win-unpacked/resources/app.asar | tr '\\' '/' | grep -F '/ui-dist/host.html'` (fails the job when absent). Add `npm run build:ui` to the Mac job before its `electron-builder` step too.
- [ ] **Step 3: Verify.** There is no local workflow runner (`actionlint` is not installed); push `feat/p0-foundation` and run `/nyx-ci`. Expected: the `CI` and `Preview build` runs finish green and `Check packaged UI` passes. **Step 4: Commit** "Build and test the UI workspace in CI and check it is packaged".

### Task 9: Performance baseline

**Files:** Create `scripts/nyx-perf.ps1` (ASCII), `docs/superpowers/specs/perf-baseline-2026-12-17.md`.

**Interfaces:** Produces `scripts/nyx-perf.ps1 -Label <string> [-Seconds 60] [-IntervalSeconds 5]` writing `.nyx-dev/perf/<label>.json` with `{ label, seconds, samples: [{ t, rssMb, cpuPct }], median: { rssMb, cpuPct } }`, summing every `electron.exe` whose command line contains the dev profile path plus the dev gateway `python.exe`, `llama-server.exe` and `whisper-server.exe` of this checkout (same matching idea as `Stop-DevOrphans` in `nyx-dev.ps1`); CPU percent is the delta of total processor seconds divided by elapsed seconds, as a percentage of one core.

- [ ] **Step 1:** Write the script. **Step 2:** start dev Nyx with no extra surfaces, wait 60 s, run `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Label baseline-idle`. Expected: JSON with `median.rssMb > 0`. **Step 3:** restart with `-AppArgs '--nyx-open=hello'` and run `-Label hello-open`; close the window, wait 4 minutes, run `-Label hello-closed` (idle destruction should bring RAM back near baseline). Time startup separately: record the seconds from `nyx-dev start` to a 200 response from `/api/health`.
- [ ] **Step 4:** Write the numbers into the baseline note with the proposed budgets (starting point from spec D8: idle CPU at most 20 percent above baseline, startup at most 1 second slower, RAM cost of one open window reported as measured). **Step 5: Commit** "Add a performance sampling script and record the baseline".

### Task 10: Audit re-verification and the G0 gate

**Files:** Create `docs/superpowers/specs/audit-2026-12-17.md`.

- [ ] **Step 1:** Dispatch three read-only agents (Haiku, one per roadmap group: items 1 to 4, 5 to 8, 9 to 12 of `specs/inputs/owner-uiux-roadmap.md`) with the instruction: for each item decide PRESENT, PARTIAL or ABSENT by reading the code and the screenshots in `.nyx-dev/shots/before/`, quote file:line, and flag any disagreement with spec section 3. Merge their tables into the audit note. Expected: every row of the spec's section 3 list is confirmed or corrected.
- [ ] **Step 2: Gate checklist (all must be true):** `npm test`, `npm run test:ui` and `uv run pytest -q` pass; the CI installer contains `ui-dist/host.html`; the capture harness produced baseline PNGs for pet, chat and settings; `hello` renders from a dev run and shows the missing-bundle page when `ui-dist` is deleted; the last `nyx-dev start` printed `Isolation check passed` (Review Focus 4); the baseline and budgets note exists.
- [ ] **Step 3:** Call the advisor with the branch state. Fix what it finds. **Step 4:** Present the budgets and the audit to the owner and wait for approval of the numbers (spec D8). **Step 5:** After approval, fast-forward `main` (`git switch main && git merge --ff-only feat/p0-foundation`) and tag `0.20.0-pre` is not created yet; tag 0.20 belongs to gate G1.
