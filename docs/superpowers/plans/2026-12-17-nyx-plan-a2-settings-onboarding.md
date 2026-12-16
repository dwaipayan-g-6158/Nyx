# Nyx Plan A2: Settings, Onboarding v2, Runtime Profiles and Personality

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the new Settings surface (11 sections), onboarding v2, Lightweight/Balanced/Performance runtime profiles for the one resident MiniCPM5-1B, the AI-engine popover and personality profiles, and apply the shared tokens to the classic settings window.

**Architecture:** Pure main-side modules (`nyx-profile.js`, `nyx-personality.js`, `nyx-engine.js`, `nyx-runtime-apply.js`) behind thin domain files registered in `nyx-ui-domains.js`; React surfaces `settings` and `onboarding` call domains through typed wrappers in `nyx-ui/src/lib/bridge/`. Writes go through `settings.update` to settings-controller. `minicpm-onboarding.js` logic is reused, not rewritten.

**Tech Stack:** node:test with injected fakes, Vitest + Testing Library, PowerShell dev loop, capture harness. No gateway change. Assumes Phase 0 is done.

**Spec:** docs/superpowers/specs/2026-12-17-nyx-1-0-program-design.md (A4, A5, D2, D4, section 13); inputs in specs/inputs/. Contracts C1 to C15 are used, not redefined. Branch `feat/a2-settings`.

## Global Constraints

- The only chat model is the resident MiniCPM5-1B. No second or larger model, no model catalog, no reasoner download.
- No cloud inference, accounts, wake word, passive listening, or automatic update checking.
- Windows x64 is the shipped platform. macOS is CI-only; do not spend UI work on it.
- Recording starts only on an explicit click and a visible indicator stays on while recording.
- The encrypted memory vault must never be lost or corrupted by an upgrade.
- No resident process or window that is not needed while the owner is idle: surface windows are created on demand and destroyed after idle.
- Run dev Nyx only through `nyx-dev start` (isolated profile). Treat `%APPDATA%\nyx` as read-only; the only writer is `nyx-dev install` after its backup.
- Every settings write goes through `src/settings-controller.js`.
- PowerShell files are ASCII only. Put PowerShell in .ps1 files when called from Git Bash.
- Design palette (verbatim): Midnight Black #0B0D14, Deep Navy #141824, Electric Violet #8B5CF6, Lavender #C4B5FD, Cyber Cyan #22D3EE, Emerald #34D399, Soft White #F8FAFC; font Segoe UI Variable; line icons only.
- English strings are complete at 1.0; zh/ko/ja fall back to English for new strings.
- Commit messages are plain imperative sentences with no type prefix. No Co-Authored-By: Claude trailer. Commit with `git -c user.name=dwaipayan-g-6158 -c user.email="$NYX_GH_ID+dwaipayan-g-6158@users.noreply.github.com" commit` where `NYX_GH_ID=$(gh api user --jq .id)`. Commit steps run only once the owner has approved execution; never force-push.
- Gateway stays dependency-light: no torch or transformers.

Added by A2:

- Engine numbers are measured; unknown shows an em dash. Profiles never change the model.
- Shared files change only through the numbered Requests below; my own one-line edits (C4) are the `settings` and `onboarding` entries in `src/nyx-ui-surfaces.js` and `nyx-ui/src/main.tsx`.
- The controller returns `{ status: "error", message }` instead of rejecting: every UI write checks it and reverts the control.
- Host tests: `node --test <file>` in `clawd-on-desk`; UI tests: `npm --prefix nyx-ui test -- <path>`. Commits use the Phase 0 Task 0 helper once the owner approves execution.

## Review Focus

1. Runtime values that silently hurt chat (ctx under the 4096 trim window, threads above cores, Balanced unlike today's defaults): T1 "ctx never below the chat trim window", "balanced equals the shipped defaults".
2. A profile applied twice, mid-restart, or with a failing restart: T3 "apply is single-flight and rolls back env and pref when restart fails".
3. Onboarding destroyed by the idle timer or closed mid-download; the completion record: T6 "onboarding surface never idle-closes", "complete() writes a sentinel that shouldShow() reads as complete"; T12 "Escape does not close onboarding".
4. A missing Architect scaffold or personality text that eats the 4k context: T4 "architect lists the six headings in order and ends with the scaffold", "every personality stays under 1100 characters".
5. An invented or stale engine number: T2 "tokensPerSec is null until a user benchmark and after a runtime change". A write the controller refuses must not look applied: T9 "a failed write reverts the control and shows the message".

## Plan notes (reality checked against the code)

- Phase 0 is landing: `nyx-ui/`, `src/nyx-tokens.css` (no `data-contrast`) and the `SURFACES` map exist; `src/nyx-ui-*.js` do not yet, so T2 to T6 assume P0 Task 5's `registry.registerDomain(name, handlers)` and `host.open(id): BrowserWindow`. `bridge.ts` has `settings.getSnapshot` and `command` only.
- `src/nyx-runtime.js` is a DOM script, not a detector. RAM and cores come from the `nyx:runtime` inspect handler; `hasVulkan` is the presence of `backends/vulkan/llama-server.exe` (gateway `detect_backend`).
- Applying a profile needs a gateway restart: `/api/set-device` only sets `MINICPM_DEVICE` in the gateway; `MINICPM_THREADS`, `_CTX`, `_GPU_LAYERS` are read once by `gateway/__main__.py` and the host spawns it with `{ ...process.env }`. So set env, then `restartSidecar()` (reloads the model, ends a running generation).
- `MINICPM_DEVICE` is also set by the chat tab's device picker and onboarding's device step (env only, lost at restart). An explicit Apply overwrites it with the profile's device; at boot `applyEnvAtBoot` fills only unset keys, so a launcher override wins. Balanced's explicit "cpu" equals the shipped "auto" on Windows.
- `minicpm-chat-context.js` hard-codes a 4096 window and the renderer never passes `ctxWindowTokens`: ctx stays at or above 4096, and Performance's 8192 does nothing until A1 passes it (Request 5).
- Profile numbers are my proposals. Performance is never auto-recommended (Vulkan is experimental). `animationFps` and `neuralVoice` have no consumer yet; Lightweight also sets plan B's `nyxLowResource` best-effort.
- Voice prefs are `localStorage["nyx.voice"]` of the old chat page, and `nyx:neural`, `nyx:voices`, `nyx:speak` accept only the chat bubble, so Settings uses a new `voiceSetup` domain and the same key (shared file:// storage unverified: T10 checks). No permission handler exists, so the microphone is granted by default (T12 checks).
- zh is coerced to en by `prefs.validate`; nyx-ui reads `snapshot.lang` and `navigator.language`. Dashboard, Session HUD and update bubble allow inline styles only, so a token link is blocked there (T8 asserts it). Classic settings follows the OS theme.
- Architect is scaffold-only (no grammar passthrough in `llama_client.py`). `--nyx-open=settings` and `openSettingsWindow` still open the classic window (Request 4). `autoUpdateCheck` defaults to true against the spec (owner question 1).

## Shared types

`Hardware = { ramGb: number; cores: number; hasVulkan: boolean }`; `Runtime = { threads: number; ctx: number; device: "cpu" | "vulkan"; animationFps: number; neuralVoice: boolean }` (threads 0 = llama.cpp auto); `Result = { status: "ok" | "error"; message?: string }`; `EngineStatus = { state: "offline" | "starting" | "ready" | "error"; device: string | null; rssMb: number | null; tokensPerSec: number | null; modelName: string | null }`; `Benchmark = { rate: number; tokens: number; ms: number; model: string; device: string }`; `ProfileInfo = { profile: string; runtime: Runtime; hardware: Hardware; recommended: string }`; `ApplyResult = { profile: string; runtime: Runtime; restarted: boolean; fellBackToCpu: boolean }`.

## Tasks

### Task 1: Runtime profiles (pure)

**Files:** Create `clawd-on-desk/src/nyx-profile.js`, `test/nyx-profile.test.js`.
**Interfaces:** Consumes `DEFAULT_CTX_WINDOW_TOKENS` (`src/minicpm-chat-context.js`). Produces `PROFILE_IDS`; `detectHardware(deps?: { os?; fs?; vulkanBinary?: string | null }): Hardware`; `vulkanBinaryPath(o: { sidecarBin: string | null; appRoot: string }): string`; `profileToRuntime(profile: string, hw: Hardware): Runtime`; `recommendProfile(hw: Hardware): "lightweight" | "balanced"`; `runtimeEnv(rt: Runtime): Record<string, string>`.

- [ ] **Step 1: Failing tests** (`hw = o => ({ ramGb: 32, cores: 14, hasVulkan: true, ...o })`):

```js
it("balanced equals the shipped defaults", () => assert.deepStrictEqual(profileToRuntime("balanced", hw()), { threads: 0, ctx: 4096, device: "cpu", animationFps: 30, neuralVoice: true }));
it("ctx never below the chat trim window", () => { for (const id of PROFILE_IDS) for (const h of [hw(), hw({ cores: 2 }), hw({ cores: 0 }), hw({ cores: NaN })]) {
  const r = profileToRuntime(id, h); assert.ok(r.ctx >= DEFAULT_CTX_WINDOW_TOKENS); assert.ok(r.threads === 0 || (r.threads >= 1 && r.threads <= (h.cores > 0 ? h.cores : 4))); } });
```

Also: Lightweight `{ threads: 3, ctx: 4096, device: "cpu", animationFps: 15, neuralVoice: false }`; Performance `{ threads: 14, ctx: 8192, device: "vulkan", animationFps: 60, neuralVoice: true }`, "cpu" without `hasVulkan`; `recommendProfile` is "balanced" for `hw()`, "lightweight" for 6 GB or 4 cores, never "performance"; `runtimeEnv` for Performance is `{ MINICPM_THREADS: "14", MINICPM_CTX: "8192", MINICPM_DEVICE: "vulkan", MINICPM_GPU_LAYERS: "-1" }` (Balanced: no threads key, layers "0"); `detectHardware` (16 GiB, 14 cpus, existing `vulkanBinary`) is `{ ramGb: 16, cores: 14, hasVulkan: true }`; `vulkanBinaryPath` is `<dirname(sidecarBin)>/backends/vulkan/llama-server.exe`, or with a null `sidecarBin` `<appRoot>/../minicpm-sidecar/bin/win-x64/backends/vulkan/llama-server.exe` (`appRoot` is the `clawd-on-desk` directory).

- [ ] **Step 2:** `node --test test/nyx-profile.test.js` → FAIL (module missing).
- [ ] **Step 3: Implement.** Invalid cores count as 4; threads 0, `max(1, floor(cores/4))`, `cores` for Balanced, Lightweight, Performance; ctx `Math.max(chat window, 4096 | 8192)`; Vulkan only for Performance with `hasVulkan`.
- [ ] **Step 4:** Re-run → PASS.
- [ ] **Step 5: Commit** "Add runtime profiles for the resident model".

### Task 2: Engine status and measured benchmark

**Files:** Create `src/nyx-engine.js`, `src/nyx-ui-engine.js`, `test/nyx-engine.test.js`.
**Interfaces:** `createEngine(deps: { getSidecarUrl(): string; getSidecarPid(): number | null; fetchJson(method: "GET" | "POST", url: string, body?: unknown, timeoutMs?: number): Promise<{ status: number; json: any }>; listProcesses(): Promise<{ pid: number; ppid: number; rss: number; cmd: string }[]> }): { status(): Promise<EngineStatus>; benchmark(): Promise<Benchmark>; noteRuntimeChanged(): void }` (rss in KB); exports `collectProcessTree`, `parseProcessJson`, `defaultListProcesses(execFile)`. Domain `engine` (`register(registry, deps)` calls `registry.registerDomain("engine", { status, benchmark })`).

- [ ] **Step 1: Failing test:**

```js
it("tokensPerSec is null until a user benchmark and after a runtime change", async () => { await e.status(); assert.strictEqual(posts(), 0);
  await e.benchmark(); assert.strictEqual((await e.status()).tokensPerSec, 24.5); e.noteRuntimeChanged(); assert.strictEqual((await e.status()).tokensPerSec, null); });
```

Also: pid 10 plus a child (512 MB each) and unrelated pid 99 gives `{ state: "ready", device: "cpu", rssMb: 1024, tokensPerSec: null, modelName: "m.gguf" }`; a rejected health fetch gives "offline" with all else null; `startup_error` is "error", not alive "starting"; benchmark replies 409, 502 or 200 without `tokens` reject with the gateway text; concurrent `benchmark()` calls make one POST; state "starting" rejects with no POST; a health device unlike the benchmark's gives null; `collectProcessTree` survives a ppid cycle.

- [ ] **Step 2:** `node --test test/nyx-engine.test.js` → FAIL.
- [ ] **Step 3: Implement.** `GET /api/health` gives state (ready = `alive` or `llama_server.status === "ok"`); RSS is the tree sum in MB; the `POST /api/benchmark` result is cached with device and model. `defaultListProcesses` copies the `Get-CimInstance Win32_Process` call from `minicpm-chat.js` (closure-private there).
- [ ] **Step 4:** Re-run → PASS.
- [ ] **Step 5: Commit** "Add the AI engine status and benchmark domain".

### Task 3: Apply a profile (env, restart, rollback)

**Files:** Create `src/nyx-runtime-apply.js`, `test/nyx-runtime-apply.test.js`; modify `src/nyx-ui-engine.js`.
**Interfaces:** `createRuntimeApplier(deps: { env: NodeJS.ProcessEnv; settingsController: { getSnapshot(): any; applyUpdate(key: string, value: unknown): Result | Promise<Result> }; restartSidecar(): Promise<unknown>; isSidecarRunning(): Promise<boolean>; getHardware(): Hardware; engine: { noteRuntimeChanged(): void } }): { getProfile(): ProfileInfo; applyProfile(req: { profile: string; restart?: boolean }): Promise<ApplyResult> }`; `applyEnvAtBoot(env, profile: string, hw: Hardware): void` (sets only `MINICPM_*` keys missing from `env`). Domain `engine` gains `getProfile()`, `applyProfile({ profile, restart? })`.

- [ ] **Step 1: Failing test:**

```js
it("lightweight sets env and pref and restarts once", async () => { await a.applyProfile({ profile: "lightweight" });
  assert.deepStrictEqual([env.MINICPM_THREADS, env.MINICPM_CTX, env.MINICPM_DEVICE, env.MINICPM_GPU_LAYERS], ["3", "4096", "cpu", "0"]);
  assert.deepStrictEqual(calls.updates[0], ["nyxProfile", "lightweight"]); assert.strictEqual(calls.restarts, 1); });
```

"apply is single-flight and rolls back env and pref when restart fails": the same profile twice restarts once, another profile in flight rejects /in progress/, a rejected restart restores the four env keys and calls `applyUpdate("nyxProfile", old)` then rejects with the restart message. Also: an unknown profile rejects and changes nothing; Performance with a failing Vulkan restart retries on cpu (`fellBackToCpu: true`); a `{ status: "error" }` result aborts before env or restart; `restart: false` never restarts, an omitted flag restarts only if the sidecar runs; Lightweight also writes `nyxLowResource` and ignores "unknown settings key"; `applyEnvAtBoot` keeps a launcher-set `MINICPM_CTX`; with a fake registry `register(registry, deps)` calls `registry.registerDomain("engine", …)` with `status`, `benchmark`, `getProfile`, `applyProfile`, and `applyProfile` reaches the applier.

- [ ] **Step 2:** `node --test test/nyx-runtime-apply.test.js` → FAIL.
- [ ] **Step 3: Implement.** One in-flight promise blocks re-entry; snapshot the four env keys and the old pref; write pref, env, then restart; restore on failure. The header records the documented method (Plan notes). In `nyx-ui-engine.js` `register` wires `restartSidecar` from `deps.minicpmChat`, `isSidecarRunning` as `(await engine.status()).state !== "offline"`, `getHardware` as `detectHardware({ vulkanBinary: vulkanBinaryPath({ sidecarBin: deps.minicpmChat.getSidecarBinary(), appRoot: path.join(__dirname, "..") }) })`, `getSidecarPid` from Request 5, `fetchJson` from global `fetch` with an abort timeout, and `listProcesses` from `defaultListProcesses(execFile)`.
- [ ] **Step 4:** Re-run both engine files → PASS.
- [ ] **Step 5: Commit** "Apply runtime profiles by restarting the sidecar with a rollback".

### Task 4: Personality profiles

**Files:** Create `src/nyx-personality.js`, `src/nyx-ui-personality.js`, `test/nyx-personality.test.js`, `test/nyx-a2-prefs-contract.test.js`.
**Interfaces:** `PERSONALITY_IDS` (companion, professional, architect, creative, minimalist, custom); `CUSTOM_MAX = 600`; `ARCHITECT_SCAFFOLD: string`; `listPersonalities(): { id: string; label: string; summary: string }[]`; `getInstructions(prefs: { nyxPersonality?: string; nyxPersonalityCustom?: string }, opts?: { userName?: string }): string`. Domain `personality` (`register(registry, { settingsController, store })`): `list()`, `get(): { id: string; custom: string; instructions: string }`, `set({ id, custom? }): Result`, `getInstructions(): string` (adds the name from the store's personal note "Name: X").

- [ ] **Step 1: Failing tests:**

```js
it("architect lists the six headings in order and ends with the scaffold", () => { const s = getInstructions({ nyxPersonality: "architect" }); let at = -1;
  for (const h of ["Executive summary", "Architecture considerations", "Options and trade-offs", "Risks and dependencies", "Recommendations", "Next steps"]) { const i = s.indexOf("## " + h); assert.ok(i > at, h); at = i; }
  assert.ok(s.endsWith(ARCHITECT_SCAFFOLD)); });
```

Also "every personality stays under 1100 characters" (900-character custom text); only Architect has headings; unknown id or blank custom falls back to companion; custom is cut to 600 characters, control characters removed; "Giri" adds "The user's name is Giri.", 41 characters or a control character adds nothing; `set({ id: "custom", custom: "Be brief" })` calls `applyUpdate` for `nyxPersonality` then `nyxPersonalityCustom`, and a controller error or empty custom text rejects. Contract file (passes once Request 1 lands): the Request 1 defaults, `prefs.validate({ nyxProfile: "x" }).nyxProfile === "balanced"`, and `updateRegistry` rejects "turbo" and a 601-character custom text.

- [ ] **Step 2:** `node --test test/nyx-personality.test.js` → FAIL.
- [ ] **Step 3: Implement.** One sentence per id; Architect appends the fixed `ARCHITECT_SCAFFOLD`: "Answer every substantive request with exactly these Markdown headings, in this order, and no others:", the six `## ` lines, "Under each heading write two to four short bullets. For a greeting or a one-line question, answer in one sentence without headings." Chat prepends it to `system` (Request 5).
- [ ] **Step 4:** Re-run → PASS.
- [ ] **Step 5: Commit** "Add personality profiles with an enforced Architect scaffold".

### Task 5: Voice setup and Advanced domains

**Files:** Create `src/nyx-ui-voice-setup.js`, `src/nyx-ui-advanced.js`, `test/nyx-ui-voice-setup.test.js`, `test/nyx-ui-advanced.test.js`.
**Interfaces:** Domain `voiceSetup` (deps `{ speech: { voices(): Promise<string[]>; speak(a: { text: string; voice: string; rate: number }): Promise<boolean>; stop(): void }; neural: { request(d: object): Promise<string> } }` from `minicpmChat.getVoice()`, Request 5): `listVoices(): { windows: string[]; kokoro: { id: "af_heart" | "am_michael" | "bf_emma"; label: string }[] }`; `sample(req: { engine: "kokoro" | "windows"; voice?: string; rate?: number }): Promise<{ kind: "audio"; base64: string } | { kind: "played" } | { kind: "error"; code: "unavailable" }>`; `installKokoro(): Promise<{ ok: boolean }>`; `stop(): void`. Domain `advanced` (deps `{ app, shell, settingsWindowRuntime, minicpmChat }`; metadata from `./product-metadata`): `openClassic(): void`; `getDiagnostics(): { appVersion: string; electron: string; os: string; sidecarUrl: string; logsDir: string | null }`; `openLogsFolder(): Promise<{ ok: boolean; error?: string }>`; `getAbout(): { version: string; appName: string; repoUrl: string; license: string; copyright: string }`.

- [ ] **Step 1: Failing tests:** a Kokoro sample sends `{ text: "Hi, I'm Nyx. This is my voice.", voice: "af_heart", rate: 0 }` and returns the base64; an unknown voice rejects /unknown voice/ without calling neural; rate 99 clamps to 5; a neural failure gives `{ kind: "error", code: "unavailable" }`; a Windows sample returns "played"; `installKokoro` sends `{ install: true }` and maps failure to `{ ok: false }`; `openClassic` calls `settingsWindowRuntime.open` once; `openLogsFolder` with a null dir is `{ ok: false }`; `getAbout` matches `settings:get-about-info`.
- [ ] **Step 2:** `node --test test/nyx-ui-voice-setup.test.js test/nyx-ui-advanced.test.js` → FAIL.
- [ ] **Step 3: Implement** thin handlers over the injected deps.
- [ ] **Step 4:** Re-run → PASS.
- [ ] **Step 5: Commit** "Add voice setup and advanced domains for the settings surface".

### Task 6: Onboarding main side

**Files:** Modify `src/minicpm-onboarding.js`, `src/nyx-ui-surfaces.js` (`settings`: 920x640, `idleCloseMs: 180000`; `onboarding`: 840x620, `idleCloseMs: 21600000`; both framed, centered, `material: "mica"`). Create `src/nyx-ui-onboarding.js`, `test/minicpm-onboarding-surface.test.js`, `test/nyx-ui-onboarding.test.js`.
**Interfaces:** `initOnboarding(ctx)` accepts `ctx.nyxUi?: { open(id): BrowserWindow; close(id): void; broadcast(domain, event, data): void }` and returns `invoke(channel: string, payload?: unknown): Promise<unknown>` besides its current members. With `ctx.nyxUi` and `ui-dist/host.html` present, `open()` opens surface "onboarding", progress goes to `broadcast("onboarding", "progress", { event, phase, bytes_done?, bytes_total?, message? })`, and `onboarding:complete` merges `payload.extra` into the sentinel; `CURRENT_VERSION` stays 1. Domain `onboarding`: `getState(): { ...existing state; hardware: Hardware; recommended: string; profile: string; personality: string; name: string; diskOk: boolean; chip: string | null }`, `startModelDownload()`, `pickLocalModel()`, `warmup()`, `restartSidecar()`, `complete(req: { name: string; personality: string }): Promise<{ ok: true; nameSaved: boolean }>`.

- [ ] **Step 1: Failing tests** (stub `electron` as in `test/minicpm-locate.test.js`):

```js
it("onboarding surface never idle-closes", () => assert.ok(SURFACES.onboarding.idleCloseMs >= 3600000));
it("complete() writes a sentinel that shouldShow() reads as complete", async () => {
  await ob.invoke("onboarding:complete", { extra: { onboardingVersion: 2, profile: "balanced" } });
  const s = JSON.parse(fs.readFileSync(sentinelPath, "utf8"));
  assert.deepStrictEqual([s.complete, s.version, s.device, s.onboardingVersion], [true, 1, "auto", 2]);
  fs.writeFileSync(sentinelPath, JSON.stringify({ complete: true, version: 1, device: "auto" })); // a 0.19.2 sentinel
  assert.strictEqual(initOnboarding(ctx).shouldShow(), false); });
```

Also: with `nyxUi` and a present bundle `open()` calls `nyxUi.open("onboarding")`, otherwise it builds the vanilla window; a user close without completing calls `onCancel` once, while `invoke("onboarding:complete")` closes through `nyxUi.close`, calls `onComplete` once and never `onCancel`; the domain `complete` rejects a 41-character or control-character name and personality "custom", then writes `nyxPersonality`, adds `{ text: "Name: Giri", category: "personal", tags: [], pinned: true }` (an existing note is updated; an empty name writes none; a store failure gives `nameSaved: false`) and writes the sentinel last.
- [ ] **Step 2:** run both files → FAIL.
- [ ] **Step 3: Implement** (approach: `invoke` wraps the existing `handlers` map; the surface branch reuses `internalClose`).
- [ ] **Step 4:** → PASS.
- [ ] **Step 5: Commit** "Let the onboarding wizard run as a nyx-ui surface".

### Task 7: UI foundations (strings, accessibility, settings helper, wrappers)

**Files:** Create under `nyx-ui/src/`: `i18n/en.ts`, `i18n/index.ts`, `i18n/index.test.ts`, `lib/a11y.ts`, `lib/a11y.test.ts`, `lib/settings.ts`, `lib/settings.test.tsx`, `lib/bridge/{engine,personality,voiceSetup,advanced,onboarding}.ts`.
**Interfaces:** `resolveLang(stored: string | undefined, osLocale: string): "en" | "ko" | "ja"` (mirrors `locale-resolver.js`); `createT(lang): (key: StringKey, params?: Record<string, string | number>) => string` (`StringKey = keyof typeof en`); `LangProvider`, `useT()`; `applyA11y(root: HTMLElement, s: { nyxTheme?: string; nyxHighContrast?: boolean; nyxReducedMotion?: boolean }): void`; `initA11y(bridge: NyxBridge): Promise<void>`; `updateSetting(bridge, key: string, value: unknown): Promise<Result>` (invokes `settings.update`); `useSettings(bridge): { snapshot: Record<string, unknown> | null; error: string | null; update(key: string, value: unknown): Promise<boolean> }`; `petSizeToPref(ui: number): string`, `prefToPetSize(pref: string): number`; wrappers `createEngineApi(b: NyxBridge): { status(): Promise<EngineStatus>; benchmark(): Promise<Benchmark>; getProfile(): Promise<ProfileInfo>; applyProfile(profile: string, restart?: boolean): Promise<ApplyResult> }` (`EngineApi = ReturnType<typeof createEngineApi>`), `createPersonalityApi`, `createVoiceSetupApi`, `createAdvancedApi`, `createOnboardingApi`.

- [ ] **Step 1: Failing tests:** `createT("ko")("settings.title")` equals the English text; an unknown key returns the key; `{name}` params substitute; `resolveLang("system", "zh-CN")` is "en", `("system", "ko-KR")` "ko"; "i18n keys used by settings and onboarding all exist" (scan both surfaces for `t("…")`); `applyA11y` sets `data-theme="dark"`, `data-contrast="high"`, `data-motion="reduce"` and removes all three for system, false, false; `update` invokes `("settings","update",{ key, value })` and refetches, an error result keeps the snapshot, sets `error` and returns false; `petSizeToPref(30) === "P:9"`, `prefToPetSize("P:9") === 30`, `petSizeToPref(100) === "P:30"`; `createEngineApi(b).applyProfile("lightweight")` invokes `("engine", "applyProfile", { profile: "lightweight", restart: undefined })`.
- [ ] **Step 2:** `npm --prefix nyx-ui test -- src/i18n src/lib` → FAIL.
- [ ] **Step 3: Implement** (`en.ts` holds every string, keys like `settings.title`; ko, ja, zh use English).
- [ ] **Step 4:** → PASS; `npm run typecheck:ui`.
- [ ] **Step 5: Commit** "Add nyx-ui strings, accessibility attributes and settings helpers".

### Task 8: Tokens on the classic windows

**Files:** Create `src/nyx-a11y.css`, `test/nyx-a11y-css.test.js`, `test/nyx-classic-tokens.test.js`. Modify `src/settings.css`, `settings.html`, `settings-window.js`, `test/settings-window.test.js`, `bubble.css`, `bubble.html`, `minicpm-onboarding.css`, `minicpm-onboarding.html`.
**Interfaces:** `nyx-a11y.css` defines `[data-contrast="high"]` (`--nyx-bg: #000000; --nyx-text: #FFFFFF`, border and primary at 7:1 or better) and `[data-motion="reduce"]` (animation and transition 0.01ms !important).

- [ ] **Step 1: Failing tests:** contrast of the high-contrast text on background is at least 7 and `--nyx-primary-soft` at least 4.5 (helper as in `test/nyx-tokens.test.js`); `settings.html`, `bubble.html`, `minicpm-onboarding.html` link `nyx-tokens.css` before their stylesheet; `settings.css` maps `--bg` to `var(--nyx-bg)`, `--panel-bg` to `var(--nyx-surface)`, `--text-primary` to `var(--nyx-text)`, `--accent` to `var(--nyx-primary)`, keeps `--accent-rgb: 139, 92, 246`, contains no `#373ED8`, and its dark media block no longer redefines `--bg`; `bubble.css` `--accent` is `var(--nyx-primary)`; `settings-window.js` `backgroundColor` is `#0B0D14` (dark) or `#F8FAFC` and the existing test line expecting `#1c1c1f` follows; "dashboard.html, session-hud.html and update-bubble.html do not link tokens" (CSP).
- [ ] **Step 2:** run both files → FAIL.
- [ ] **Step 3: Implement** the mappings (keep the CJK fallbacks after `var(--nyx-font)`).
- [ ] **Step 4:** → PASS; `npm test`. 
- [ ] **Step 5: Capture:** `nyx-dev start -DebugPort 9333 -AppArgs '--nyx-open=classic-settings'` (Request 4), `node scripts/nyx-capture/capture.cjs --port 9333 --label a2-classic`, view the PNG; expect the violet accent and dark surface, then quit and confirm "Isolation check passed".
- [ ] **Step 6: Commit** "Apply the shared tokens to the classic settings window".

### Task 9: Settings shell with Appearance, General, Privacy and Reminders

**Files:** Create under `nyx-ui/src/surfaces/settings/`: `Settings.tsx`, `sections.ts`, `sections/{Appearance,General,Privacy,Reminders}.tsx`, `Settings.test.tsx`, `sections/sections.test.tsx`. Modify `nyx-ui/src/main.tsx` (`settings: () => import("./surfaces/settings/Settings")`). Add shadcn `switch`, `slider`, `toggle-group`, `select`, `popover`, `separator`, `input`, `textarea`.
**Interfaces:** `SectionId` = appearance, general, personality, voice, memory, ai-engine, privacy, shortcuts, reminders, advanced, about; `SECTIONS: { id: SectionId; labelKey: StringKey; load: () => Promise<{ default: ComponentType<SectionProps> }> }[]`; `SectionProps = { bridge: NyxBridge; settings: ReturnType<typeof useSettings>; t: ReturnType<typeof createT> }`; `Settings({ bridge }: { bridge: NyxBridge })`, deep link `?surface=settings&section=<id>`.

- [ ] **Step 1: Failing tests:** nav lists the 11 sections in that order; `?section=privacy` opens Privacy; ArrowDown moves nav focus; Escape calls `bridge.app.closeSurface`; Appearance "Dark" writes `nyxTheme` and sets `documentElement.dataset.theme`, High contrast writes `nyxHighContrast` and sets `data-contrast="high"`, Reduced motion writes `nyxReducedMotion` and sets `data-motion="reduce"`; pet size 30 invokes `settings.command("resizePet", "P:9")`; General writes `openAtLogin` and `lang` (System, English, 한국어, 日本語) and notes that untranslated screens stay English; Privacy writes `autoUpdateCheck` and shows "Stored locally on this computer"; Reminders writes `soundMuted`, `soundVolume`, `notificationBubbleAutoCloseSeconds` and lists `bridge.invoke("tasks", "list")` (C11), or "Tasks unavailable" when the domain rejects.

```tsx
it("a failed write reverts the control and shows the message", async () => {
  const bridge = fakeBridge({ "settings.update": async () => ({ status: "error", message: "locked" }) });
  render(<Settings bridge={bridge} />); await user.click(screen.getByRole("switch", { name: /high contrast/i }));
  expect(await screen.findByText("locked")).toBeInTheDocument();
  expect(screen.getByRole("switch", { name: /high contrast/i })).not.toBeChecked(); });
```

- [ ] **Step 2:** `npm --prefix nyx-ui test -- src/surfaces/settings` → FAIL.
- [ ] **Step 3: Implement** with `React.lazy` per `SECTIONS` entry.
- [ ] **Step 4:** → PASS; `npm run typecheck:ui`.
- [ ] **Step 5: Commit** "Add the settings surface with Appearance, General, Privacy and Reminders".

### Task 10: Personality, Voice, Memory, Shortcuts, Advanced and About

**Files:** Create `sections/{Personality,Voice,Memory,Shortcuts,Advanced,About}.tsx`, `sections/sections2.test.tsx`, `nyx-ui/src/lib/{mic,shortcuts,voicePrefs}.ts` with tests. Needs A3's `surfaces/memory/MemoryManager.tsx` (C12) on `main`.
**Interfaces:** `createMicTest(deps: { mediaDevices: Pick<MediaDevices, "getUserMedia" | "enumerateDevices">; AudioContextCtor: typeof AudioContext }): { listMics(): Promise<{ id: string; label: string }[]>; start(deviceId: string | undefined, onLevel: (level: number) => void): Promise<() => void> }`; `eventToAccelerator(e: { key: string; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }): string | null`; `readVoicePrefs(s: Storage)`, `writeVoicePrefs(s: Storage, patch)` on key `nyx.voice` (unknown fields kept).

- [ ] **Step 1: Failing tests:** Personality shows six cards; Architect calls `personality.set({ id: "architect" })` and lists the six headings; Custom has a `maxLength=600` textarea and Save is disabled while empty; Voice writes `engine` ("" Windows, `af_heart`, `am_michael`, `bf_emma`) keeping other `nyx.voice` fields, Preview plays a `voiceSetup.sample` audio result, an error offers "Install local voices" (`installKokoro`); the mic meter's `aria-valuenow` follows levels and stop calls `track.stop`; Memory renders the mocked `MemoryManager` with `bridge`; `eventToAccelerator({ key: "K", ctrlKey: true, shiftKey: true, altKey: false })` is "CommandOrControl+Shift+K", a bare key null; Shortcuts lists `togglePet`, `toggleChat`, `toggleThinking`, `pushToTalk` (ids checked against `src/shortcut-actions.js`), Change invokes `settings.command("registerShortcut", { actionId, accelerator })` and shows "conflict" on an error; Advanced "Classic settings" invokes `advanced.openClassic`, shows the `getDiagnostics` fields and "Open logs" calls `openLogsFolder`; About shows `getAbout` version and licence.
- [ ] **Step 2:** `npm --prefix nyx-ui test -- src/surfaces/settings src/lib` → FAIL.
- [ ] **Step 3: Implement.** One lazy section per file calling the typed wrappers; `createMicTest` measures RMS from an `AnalyserNode` and returns a stop function that stops every track; `voicePrefs` read-merge-writes `nyx.voice`.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5: Capture:** `nyx-dev start -DebugPort 9333 -AppArgs '--nyx-open=settings'` (needs Request 4), `node scripts/nyx-capture/capture.cjs --label a2-settings`; confirm Voice shows the engine chosen in the old chat, Memory mounts, Escape closes.
- [ ] **Step 6: Commit** "Add Personality, Voice, Memory, Shortcuts, Advanced and About settings sections".

### Task 11: AI Engine section and status popover

**Files:** Create `surfaces/settings/engine/{EnginePopover.tsx,useEngineStatus.ts}`, `sections/AiEngine.tsx`, `engine/engine.test.tsx`.
**Interfaces:** `useEngineStatus(api: EngineApi, open: boolean, pollMs = 5000): { status: EngineStatus | null; refresh(): Promise<void> }` (no timer and no request while closed); `EnginePopover({ bridge, onAdvanced }: { bridge: NyxBridge; onAdvanced?: () => void })`, mounted by A1 in the chat header; `AiEngine` section.

- [ ] **Step 1: Failing tests:** a closed popover makes no `status` call after 60 s of fake time; open shows Status, Processing "Local", Acceleration "CPU", Memory "1.0 GB" and, when `tokensPerSec` is null, "Not measured yet" with a Measure button; Measure makes one `benchmark` call (button disabled meanwhile) and shows "24.5 tokens/sec (includes prompt processing)"; offline shows "Engine offline" and "—"; AiEngine shows three profile cards, a hardware line and "Recommended for this PC" on `recommended`; Apply calls `applyProfile` once, shows "Restarting the local engine…", then "Fell back to CPU" when `fellBackToCpu`; a rejection shows the message and keeps the old card selected; `?section=ai-engine` opens it.
- [ ] **Step 2:** `npm --prefix nyx-ui test -- src/surfaces/settings/engine` → FAIL.
- [ ] **Step 3: Implement.** `useEngineStatus` sets an interval only while `open` and clears it on close; the popover shows `rate` only from a Measure click; the Apply button disables while pending.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5: Measure on this PC** (one dev instance): apply each profile, click Measure, record tokens/sec and memory in the PR description; if Performance is slower than Balanced, lower its thread share in `profileToRuntime` (tests assert relations, not the measurement).
- [ ] **Step 6: Commit** "Add the AI Engine section and status popover".

### Task 12: Onboarding v2 surface

**Files:** Create `nyx-ui/src/surfaces/onboarding/{Onboarding.tsx,Tutorial.tsx}`, `Onboarding.test.tsx`; modify `nyx-ui/src/main.tsx` (`onboarding` line).
**Interfaces:** `Onboarding({ bridge })` with steps welcome, you, engine, model, voice, tutorial; `Tutorial({ onDone }: { onDone(): void })`. The engine step applies the profile before the model step's warm-up starts the sidecar; `complete({ name, personality })` saves the rest.

- [ ] **Step 1: Failing tests:** the "you" step accepts an empty name and offers five presets (not Custom); the engine step preselects `recommended` and Next calls `applyProfile("lightweight")` once after choosing it, a failure keeps the step with the message; the model step skips download when `modelPresent`, else Download calls `startModelDownload`, the bar's `aria-valuenow` follows `bytes_done / bytes_total`, an error offers Retry, then `warmup` runs; the voice step plays a sample and runs the mic test; Tutorial enables Done after click, double-click, context-menu and Escape on the sample pet (Skip always works) and calls `onDone` once; Finish calls `complete` once even when double-clicked; "Escape does not close onboarding":

```tsx
it("Escape does not close onboarding", async () => { const bridge = fakeBridge(); render(<Onboarding bridge={bridge} />);
  await user.keyboard("{Escape}"); expect(bridge.app.closeSurface).not.toHaveBeenCalled(); });
```

- [ ] **Step 2:** `npm --prefix nyx-ui test -- src/surfaces/onboarding` → FAIL.
- [ ] **Step 3: Implement** Tutorial as a DOM practice card (the pet window does not exist until completion).
- [ ] **Step 4:** → PASS; `npm run typecheck:ui`, `npm run build:ui`.
- [ ] **Step 5: Capture:** `nyx-dev start -Onboarding -DebugPort 9333`, `node scripts/nyx-capture/capture.cjs --port 9333 --label a2-onboarding` at each step; confirm the mic test works without a prompt, finish, and see "Isolation check passed".
- [ ] **Step 6: Commit** "Add the onboarding v2 surface".

## Requests to the integrator

1. **`src/prefs.js` SCHEMA** (import `PROFILE_IDS` from `./nyx-profile`, `PERSONALITY_IDS` from `./nyx-personality`), plus matching `updateRegistry` validators in `src/settings-actions.js` (`requireEnum`, `requireBoolean`, a length check for custom text). No `CURRENT_VERSION` bump.
   - `nyxProfile`: string, default "balanced", enum `PROFILE_IDS`
   - `nyxPersonality`: string, default "companion", enum `PERSONALITY_IDS`
   - `nyxPersonalityCustom`: string, default "", validate length at most 600
   - `nyxTheme`: string, default "system", enum system, light, dark
   - `nyxHighContrast`, `nyxReducedMotion`: boolean, default false
   - (`nyxLowResource` belongs to plan B.) Then run `test/nyx-a2-prefs-contract.test.js`.
2. **`settings.update({ key, value })`** in `src/nyx-ui-settings.js` and `nyx-ui/src/lib/bridge.ts`: call `settingsController.applyUpdate(key, value)`, reject `tgMigration` and `autoApproveAllPermissions` as `settings:update` does, return the controller result unchanged.
3. **`src/nyx-ui-domains.js`**: one line each registering `engine`, `personality`, `voiceSetup`, `advanced`, `onboarding`; extend deps with `minicpmChat`, `onboarding` (`_minicpmOnboarding`), `settingsWindowRuntime`, `shell`, `settingsController`, `store`, `app`.
4. **`src/main.js`**:
   - Before the first `warmup()` (startup path and `onComplete`) call `applyEnvAtBoot(process.env, settingsController.getSnapshot().nyxProfile, detectHardware({ vulkanBinary: vulkanBinaryPath({ sidecarBin: _minicpmChat.getSidecarBinary(), appRoot: path.join(__dirname, "..") }) }))`.
   - Pass `nyxUi: nyxUiHost` in the `initOnboarding` ctx.
   - Route `openSettingsWindow`, `settingsWindowRuntime.openWhenReady()` and the argv open to `nyxUiHost.open("settings")` when `ui-dist/host.html` exists, else the classic window.
   - `--nyx-open=settings` opens the surface; add id `classic-settings` for the vanilla window.
5. **`src/minicpm-chat.js`** (A1 owns it): return `getSidecarPid()` and `getVoice()` (`{ speech, neural }`) from the API object; compose `system` with `personality.getInstructions` (old chat: a `systemPrefix` field in the `get-chat-params` result, prepended in the renderer; new chat: the domain per send); pass `ctxWindowTokens` from the active profile's ctx to `trimHistoryForContext`.
6. **`nyx-ui/src/main.tsx`** calls `initA11y(bridge)` for every surface; **`nyx-ui/src/styles/globals.css`** adds `@import "../../../src/nyx-a11y.css"` after the tokens import.
7. **`src/prefs.js`** `autoUpdateCheck` default to false (only if the owner answers yes to question 1).


## Questions for the owner

1. `autoUpdateCheck` defaults to on (a quiet GitHub check every 12 hours), against the spec's "no automatic update checking". Switch the default to off for 1.0 (Request 7)?
2. May Performance select the experimental Vulkan backend (the integrated GPU on this PC)? The plan allows it only on an explicit choice; Balanced (CPU) is the recommended profile.
3. Should owners who already finished onboarding see the personalisation steps once after upgrading? The plan says no: defaults apply silently and the AI Engine section shows the recommendation.
