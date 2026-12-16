# Nyx Plan D: QA and Rollout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prove Nyx 1.0 fit for internal rollout: visual baselines, a surface smoke, accessibility checks, a fail-closed performance gate, an upgrade fixture, truthful docs, gate checklists, version 1.0.0 and a clean cutover.

**Architecture:** Each decision is a small pure function with its own tests (image compare, surface readiness, perf budget, axe summary, dangling references); thin CLIs and Electron smokes call them; the smoke and the capture harness share one readiness probe.

**Tech Stack:** node:test, Electron smokes, Vitest + Testing Library, axe-core 4.14, playwright-core (CDP), pngjs 7, pixelmatch 5.3.0 (CommonJS; 8.x is ESM-only), PowerShell 5.1 (ASCII).

**Spec:** docs/superpowers/specs/2026-12-17-nyx-1-0-program-design.md sections 8, 9, 13 (D1, D3, D8); master plan contracts C1 to C15; Phase 0 is assumed merged.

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

Plan D additions: branch `feat/d-qa`; commit helper from Phase 0 Task 0. Paths are from the repo root; `test/` means `clawd-on-desk/test/`. No product code is edited; shared files appear only under "Requests to the integrator". Every check fails closed. `nyx-dev install` on the real profile runs only when the owner asks. Baselines are committed only after the owner has seen them. Use `git grep` (`rg` is missing in Git Bash).

## Plan notes

- Phase 0 is still landing; its interfaces are cited from the Phase 0 plan: re-read them when executing. `scripts/nyx-perf.ps1` (`-Label`, `-Seconds`, `-IntervalSeconds`, `-Bundle`, `-BudgetPath`; exits 0, 1, 2) and `docs/superpowers/specs/perf-budget.json` (`status: proposed`, `baseline` nulls, `limits`, `absolute`) already exist: Task 5 extends them.
- `openDevSurface` in `main.js` sends `--nyx-open=chat` and `settings` to the old windows; only other ids reach `nyx-ui` (Request 9).
- `npm test` runs only top-level `test/*.test.js`; `.cjs` files, subfolders and `scripts/` are not run by CI, hence Request 4.
- `nyx-ui/src/main.tsx` keeps `SURFACES` private, uses `Suspense fallback={null}` and an unmarked error card; a missing `ui-dist` loads a `data:` page, so "window loaded" proves nothing (Request 1).
- Every surface has title `Nyx` and file stem `host`, so `shotName` collides; baselines key on `?surface=`.
- The version lives only in `clawd-on-desk/package.json` and two lockfile fields; `minicpm-sidecar/pyproject.toml` (0.1.0) is independent.
- `autoUpdateCheck` defaults to true (`src/prefs.js:356`, GitHub every 12 hours), against the no-automatic-update-check constraint (Request 5). Other calls: huggingface.co, modelscope.cn, www.cloudflare.com, ipapi.co, api.telegram.org; plan B adds petdex.dev.

## Review Focus

1. A check that passes on a broken screen (the `data:` error page, a blank baseline, an empty axe container). Pinned by Task 1 `isSurfaceRendered rejects the data: error page` and `update refuses a blank image`, Task 2 `missing-bundle`, Task 3 `runAxe rejects an empty container`.
2. An upgrade that passes on the fake codec but not real DPAPI, or on half-written state. Task 6 `real DPAPI round trip`, `unreadable store refuses updates`, `v2 file is byte-identical`.
3. A `box-shadow` focus ring (shadcn's default) vanishes in forced colors. Task 4 `box-shadow does not count in forced colors`.
4. A local-only promise the code contradicts (`autoUpdateCheck`, region lookups, new hosts). Task 7 `network table matches source`, `autoUpdateCheck defaults to false`.
5. A perf gate that fails open or flakes at near-zero CPU. Task 5 `fails closed`, `absolute CPU floor`.

---

### Task 1: Visual compare mode

**Files:** Create `scripts/nyx-capture/compare.cjs`, `compare.test.cjs`, `ready.cjs`; `test/nyx-surface-ready.test.js`; `test/visual-baselines/manifest.json`. Modify `scripts/nyx-capture/capture.cjs`, `package.json`.

**Interfaces:**
- Consumes: pngjs 7, pixelmatch 5.3.0, playwright-core (Phase 0).
- Produces: `compareImages(actual: Buffer, baseline: Buffer, opts?: { threshold?: number; maxDiffRatio?: number }): { status: "match" | "diff" | "size-mismatch" | "unreadable"; width: number; height: number; diffPixels: number; diffRatio: number; diffPng: Buffer | null }` (defaults 0.1, 0.002); `isBlank(png: Buffer): boolean`; `surfaceKey(url: string): string`; `refusalReason(png: Buffer, probe: Probe, expected: string): string | null` (null when a baseline may be written); `planCompare(required: string[], shots: string[], baselines: string[]): { missingShot: string[]; missingBaseline: string[]; extraShots: string[] }`.
- Produces (`ready.cjs`): `PROBE_EXPRESSION: string`; `Probe = { url: string; bridgeSurface: string | null; markerSurface: string | null; markerChildren: number; text: string }` (marker = first `[data-nyx-surface]`, Request 1); `isSurfaceRendered(probe: Probe, expected: string): { ok: boolean; reason: string }`.
- Manifest and CLI: `{ "version": 1, "surfaces": { "surface-hello": { "threshold": 0.1, "maxDiffRatio": 0.002 } } }` (never the animated pet or hit windows); `capture.cjs ... --compare <dir> [--update-baselines] [--theme dark|light]`.

- [ ] **Step 1: Write the failing tests** (first `npm --prefix scripts/nyx-capture install --save-exact pngjs@7.0.0 pixelmatch@5.3.0 axe-core@4.14.1`, `test` script `node --test *.test.cjs`). `compare.test.cjs` (pngjs images): identical gives `match`; 3 of 100 pixels changed gives `diff`, `diffRatio 0.03` and a `diffPng`; a one-step channel change gives `match`; 10x10 against 12x10 gives `size-mismatch`; random bytes give `unreadable`; `isBlank` is true for a uniform image, false with one odd pixel; **`update refuses a blank image`**: `refusalReason` is `/blank/` for a uniform PNG with a good probe, `/bundle/` for a real PNG with the `data:` probe, `null` for both good; `surfaceKey("file:///C:/n/ui-dist/host.html?surface=chat")` is `"surface-chat"`, `.../src/settings.html` is `"settings"`; `planCompare(["a","b"], ["a","c"], ["a"])` is `{ missingShot: ["b"], missingBaseline: ["b"], extraShots: ["c"] }`. `nyx-surface-ready.test.js`, good probe `file:///C:/Nyx/resources/app.asar/ui-dist/host.html?surface=hello` with bridge and marker `hello` and 2 children: `ok`; **`isSurfaceRendered rejects the data: error page`** (`data:text/html,x`, text `npm run build:ui`, reason `/bundle/`); null marker gives `/did not mount/`; 0 children `/empty/`; null bridge `/preload/`; marker `chat` for `hello` is not ok.
- [ ] **Step 2: Run `node --test scripts/nyx-capture/compare.test.cjs` and `cd clawd-on-desk && node --test test/nyx-surface-ready.test.js`; expect FAIL** (module not found). **Step 3: Implement.** `compareImages`: `PNG.sync.read` in try/catch, size check before pixelmatch, `diff` above `maxDiffRatio`. `surfaceKey`: `surface-<id>` for `host.html?surface=<id>`, else the file stem. `isSurfaceRendered`: url must match `/^file:\/\/\/.+\/ui-dist\/host\.html(\?|$)/` ("not the packaged bundle"), then the checks above in that order. **Step 4: re-run both; expect PASS.**
- [ ] **Step 5: Wire `capture.cjs`.** Per page: `emulateMedia({ colorScheme, reducedMotion: "reduce" })`, `screenshot({ scale: "css" })` (display scaling must not change image size), probe, restore emulation. Compare each manifest key (diffs to `<out>/<label>/diff/<key>.png`), print `visual: <n> match, <d> diff, <m> missing`, exit 1 unless `d + m === 0`. `--update-baselines` writes a key only when `refusalReason` is null, else `refused <key>: <reason>` and exit 1.
- [ ] **Step 6: Capture (one Nyx).** `nyx-dev start -DebugPort 9333 -AppArgs '--nyx-open=hello'`, then `node scripts/nyx-capture/capture.cjs --port 9333 --label t1 --compare clawd-on-desk/test/visual-baselines --update-baselines`; the owner views the PNG, and a re-run without the flag prints `visual: 1 match, 0 diff, 0 missing`.
- [ ] **Step 7: Commit** with "Add a visual compare mode with approved baselines to the capture harness".

### Task 2: Surface smoke through the host

**Files:** Create `test/nyx-ui-smoke.cjs`, `test/nyx-fake-sidecar.js`, `test/nyx-fake-sidecar.test.js`, `test/nyx-ui-surfaces.expected.json`, `test/nyx-ui-surfaces-expected.test.js`. Modify `scripts/nyx-dev.ps1` (`Invoke-Smoke` only: one build guard, two rows).

**Interfaces:**
- Consumes: `createNyxUiHost({ distDir, ... })`, `registerNyxUiIpc`, `SURFACES`, `sidecarUrl` (Phase 0, verified exports), `isSurfaceRendered`, `PROBE_EXPRESSION`.
- Produces: `startFakeSidecar(): Promise<{ port: number; url: string; close(): Promise<void> }>` (`GET /api/health` with the key set of `gateway/server.py:397`: `ok, alive, backend, accel, device, dtype, model_dir, model_name, adapter, persona, llama_server, port, startup_error`; 404 JSON elsewhere). `test/nyx-ui-surfaces.expected.json` = `{ "required": ["hello"] }`, committed and raised by QA at each gate (read by the smoke and `a11y.cjs`, so a missing surface fails CI instead of being skipped). Smoke modes `test/nyx-ui-smoke.cjs` and `... missing-bundle`.

- [ ] **Step 1: Write the failing tests.** `nyx-fake-sidecar.test.js`: health has exactly those keys and `ok === true`; `/nope` is 404; `sidecarUrl({ MINICPM_PORT: String(port) })` equals `url`; `close()` frees the port. `nyx-ui-surfaces-expected.test.js`: every `required` id matches `/^[a-z][a-z0-9-]*$/`, is a key of `SURFACES`, and has a `surface-<id>` key in `test/visual-baselines/manifest.json`.
- [ ] **Step 2: Run `cd clawd-on-desk && node --test test/nyx-fake-sidecar.test.js test/nyx-ui-surfaces-expected.test.js`; expect FAIL.** **Step 3:** implement the helper (listen on port 0) and the JSON. **Step 4: re-run; expect PASS.**
- [ ] **Step 5: Write the smoke** like `nyx-windows-smoke.cjs` (`RUNNER_TEMP`, temp userData, 120 s watchdog): fake sidecar via `MINICPM_PORT`, the real host, domains `app`, `settings` (fake controller), `store` (real `createStore`). For each id in `SURFACES`: `open(id)` twice returns one window; within 10 s `isSurfaceRendered(await executeJavaScript(PROBE_EXPRESSION), id).ok`; `invoke("app","getInfo")` has `surface === id` and `sidecarUrl === fake.url`; `invoke("store","read")` has `version === 3`; a `BrowserWindow` the host did not create is rejected with `/sender not allowed/`; no error-level `console-message` (except `/unknown (domain|method)/` from unregistered team domains), `render-process-gone`, `did-fail-load` or `preload-error`; last, an Escape key event (`sendInputEvent`) closes it, `isOpen(id)` false within 2 s (A6; exceptions only in `ESCAPE_EXEMPT = ["onboarding"]`). Mode `missing-bundle` uses an empty `distDir` and passes only when `isSurfaceRendered(...).ok === false` with reason `/bundle/`.
- [ ] **Step 6: Wire `Invoke-Smoke`:** run `npm.cmd run build:ui` in `$App` when `ui-dist\host.html` is absent; add rows `@('nyx ui surfaces', @('node_modules/electron/cli.js','test/nyx-ui-smoke.cjs'))` and the `missing-bundle` variant; extend the `smoke` help line.
- [ ] **Step 7: Run `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 smoke`; expect `smoke: nyx ui surfaces`, `smoke: nyx ui missing bundle`, `All smokes passed.`**
- [ ] **Step 8: Commit** with "Add a smoke that opens every nyx-ui surface through the host with a fake sidecar".

### Task 3: Accessibility checks in Vitest

**Files:** Create `nyx-ui/src/test/mock-bridge.ts`, `src/test/a11y.ts`, `src/test/a11y.test.tsx`, `src/a11y/surfaces.a11y.test.tsx`, `src/a11y/keyboard.a11y.test.tsx` (all under `clawd-on-desk/nyx-ui/`).

**Interfaces:**
- Consumes `SURFACE_REGISTRY: Record<string, () => Promise<{ default: ComponentType<{ bridge: NyxBridge }> }>>` from `@/surfaces/registry` (Request 1); optional `src/surfaces/<id>/a11y-fixtures.ts` default-exporting `Record<string, unknown>` keyed `"domain.method"` (Request 3).
- Produces: `createMockBridge(opts?: { surface?: string; invoke?: (domain: string, method: string, payload?: unknown) => unknown }): NyxBridge` (default `invoke` rejects `unmocked backend`); `runAxe(container: HTMLElement): Promise<{ id: string; impact: string; nodes: number }[]>` (`color-contrast` and `region` off: jsdom has no layout; Task 4 runs both); `tabStops(root: HTMLElement): HTMLElement[]`; `walkTab(user: UserEvent, root: HTMLElement, max?: number): Promise<HTMLElement[]>`.

- [ ] **Step 1: Write the failing tests.** `a11y.test.tsx`: `runAxe` on `<button></button>` returns `button-name` with impact `critical`; on `<button>Save</button>` returns `[]`; **`runAxe rejects an empty container`** (`/empty container/`); `walkTab` over a link, a button and a labelled input returns them in order; `tabStops` skips `disabled`, `hidden` and `tabindex="-1"`. `surfaces.a11y.test.tsx`: per registry id, with the offline mock, then with fixtures if present (`NYX_A11Y_STRICT=1` makes missing fixtures a failure): no `serious` or `critical` result. `keyboard.a11y.test.tsx` per id: `walkTab` visits exactly `tabStops(document.body)` once each, in DOM order; no positive `tabindex`.
- [ ] **Step 2: Run `cd clawd-on-desk && npm --prefix nyx-ui test -- src/test/a11y.test.tsx`; expect FAIL** (module not found).
- [ ] **Step 3: Implement** `a11y.ts` (`axe-core`, Request 2; those two rules off; throw on a container without descendants) and `mock-bridge.ts` (`createBridge` over a fake `RawNyx`; `app.getInfo` and `store.read` resolve defaults). **Step 4: Run `npm --prefix nyx-ui test -- src/test/a11y.test.tsx src/a11y`; expect PASS** for every registered surface.
- [ ] **Step 5: Commit** with "Add axe and keyboard tab-order checks for every nyx-ui surface".

### Task 4: Real-window accessibility: contrast, forced colors, reduced motion

**Files:** Create `scripts/nyx-capture/a11y-checks.cjs`, `a11y-checks.test.cjs`, `a11y.cjs`.

**Interfaces:** Consumes `isSurfaceRendered`, `PROBE_EXPRESSION`. Produces: `blockingViolations(results: { violations: { id: string; impact: string | null; nodes: unknown[] }[] }): { id: string; impact: string; count: number }[]` (serious and critical only); `focusIndicatorVisible(style: { outlineStyle: string; outlineWidth: string; boxShadow: string }, opts: { forcedColors: boolean }): boolean`; `findLoopingAnimations(list: { name: string; playState: string; iterations: number }[]): string[]`; CLI `a11y.cjs --port <n> --label <s> [--out <dir>]`; reuses `planCompare` and `test/nyx-ui-surfaces.expected.json`.

- [ ] **Step 1: Write the failing tests:** `blockingViolations` drops `minor` and `moderate` and returns `{ id: "color-contrast", impact: "serious", count: 2 }` for a serious entry with 2 nodes; `focusIndicatorVisible({ outlineStyle: "solid", outlineWidth: "2px", boxShadow: "none" }, { forcedColors: true })` is true; **`box-shadow does not count in forced colors`**: `({ outlineStyle: "none", outlineWidth: "0px", boxShadow: "rgb(139, 92, 246) 0px 0px 0px 3px" }, { forcedColors: true })` is false, and true with `forcedColors: false`; `findLoopingAnimations` returns names of running animations with `iterations === Infinity` only.
- [ ] **Step 2: Run `node --test scripts/nyx-capture/a11y-checks.test.cjs`; expect FAIL.** **Step 3:** implement the three functions. **Step 4: re-run; expect PASS.**
- [ ] **Step 5: Write `a11y.cjs`.** Fail (`no page for <id>`) when `planCompare(required, pageKeys, required).missingShot` is not empty. For each `host.html` page passing `isSurfaceRendered`: in dark then light, inject axe with `page.evaluate(<axe.min.js text>)` (CDP evaluation ignores the page CSP; assert `typeof axe === "object"`), tags `wcag2a, wcag2aa, wcag21aa`, all rules on, fail on `blockingViolations`; with `forcedColors: "active"` screenshot to `<out>/<label>/forced-colors/<key>.png`, press Tab once and require `focusIndicatorVisible` on the active element; with `reducedMotion: "reduce"` require an empty `findLoopingAnimations(document.getAnimations())`. Print `a11y: <n> surfaces, <b> blocking`; exit 1 when `b > 0`.
- [ ] **Step 6: Run in the real app.** `nyx-dev start -DebugPort 9333 -AppArgs '--nyx-open=hello,ui:chat,ui:settings,ui:palette,ui:radial'` (the ids required at G2; Request 9), then `node scripts/nyx-capture/a11y.cjs --port 9333 --label g2`: `a11y: <n> surfaces, 0 blocking`; the owner checks that the forced-colors PNGs show text, borders and focus ring (shadcn rings need an `outline` fallback in `@media (forced-colors: active)`).
- [ ] **Step 7: Commit** with "Check contrast, forced colors and reduced motion in real Nyx windows".

### Task 5: Performance gate

**Files:** Create `scripts/nyx-perf-compare.cjs`, `clawd-on-desk/test/nyx-perf-compare.test.js`. Modify `scripts/nyx-perf.ps1`, `docs/superpowers/specs/perf-budget.json` (fill the nulls; keep `absolute`).

**Interfaces:**
- Consumes `.nyx-dev/perf/<label>.json`, `Measure = { label: string; seconds: number; samples: { t: number; rssMb: number; cpuPct: number; electronRssMb: number; electronCpuPct: number }[]; median: { rssMb: number; cpuPct: number; electronRssMb: number; electronCpuPct: number }; startupSeconds?: number }` (the script's output plus `startupSeconds`, required on the idle measure only).
- Produces `comparePerf(measure: Measure, budget: Budget, extra?: { open?: Measure; closed?: Measure }): { ok: boolean; failures: string[] }` (throws `Error("unusable measurement: ...")`); `Budget = { version: 1; baseline: { idleCpuPct: number; idleRssMb: number; startupSeconds: number }; limits: { minSamples: number; idleCpuRelative: number; idleCpuFloorPct: number; idleRssRelative: number; startupDeltaSeconds: number; windowOpenRssMb: number; windowClosedDeltaMb: number }; absolute: { idleRssTotalMb: number; petIdleCpuPct: number } }` (the file's other `absolute` keys belong to `-Bundle` and tests elsewhere). Rules: CPU at most `max(base * idleCpuRelative, base + idleCpuFloorPct)`; RSS at most `base * idleRssRelative`; startup at most `base + startupDeltaSeconds`; an open window adds at most `windowOpenRssMb`; a closed one is within `windowClosedDeltaMb` of idle; `median.rssMb` at most `absolute.idleRssTotalMb` and `median.electronCpuPct` at most `absolute.petIdleCpuPct`; any `null` in a used baseline or limit throws `unusable budget`. Exit 0 pass, 1 exceeded, 2 unusable. `nyx-perf.ps1` gains `-Compare`, `-PerfDir` (the existing `$PerfDir` becomes a parameter), `-OpenLabel`, `-ClosedLabel` and `-MeasureStartup`; `-BudgetPath` exists (main process under 30 s old else exit 2; polls `/api/health` for 200; stores `startupSeconds`).

- [ ] **Step 1: Write the failing tests** with budget `baseline { idleCpuPct: 2, idleRssMb: 400, startupSeconds: 6 }`, `limits { minSamples: 8, idleCpuRelative: 1.2, idleCpuFloorPct: 1, idleRssRelative: 1.15, startupDeltaSeconds: 1, windowOpenRssMb: 120, windowClosedDeltaMb: 40 }`, `absolute { idleRssTotalMb: 900, petIdleCpuPct: 3 }` and `median.electronCpuPct` 1: CPU 2.3, RSS 440, startup 6.8 passes; CPU 3.1 fails `/idle cpu/`; **absolute CPU floor**: baseline 0.05 with measured 0.9 passes; startup 7.2 fails; **fails closed**: empty `samples`, 7 samples, `median.rssMb 0`, missing `startupSeconds`, missing `median` and a non-object each throw `/unusable measurement/`; a budget with `baseline.idleRssMb: null` throws `/unusable budget/`; RSS 950 fails `/absolute/`; closed window 60 MB above idle fails `/closed window/`. Win32-only: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Compare -Label x -PerfDir <tmp> -BudgetPath <tmp>/b.json` exits 0, 1 and 2 for a passing, exceeded and empty fixture.
- [ ] **Step 2: Run `cd clawd-on-desk && node --test test/nyx-perf-compare.test.js`; expect FAIL.** **Step 3:** implement `comparePerf`, the CLI (prints `perf: PASS` or one `perf: FAIL <reason>` per failure) and the ps1 switches. **Step 4: re-run; expect PASS.**
- [ ] **Step 5:** `perf-baseline-2026-12-17.md` (template, all `TBD`) times startup from `nyx-dev start` to a 200 from `/api/health`; `-MeasureStartup` times from process creation, so re-measure with it on the current `main`, fill that table, then `baseline` and the null limits in `perf-budget.json` (spec D8: 1.2, +1 s; the rest per owner decision 2) and set `status` to `approved`. **Step 6: Gate run** (labels as in `perf-baseline-2026-12-17.md`): `nyx-dev start` in a background shell, at once `nyx-perf.ps1 -Label g<n>-idle -MeasureStartup`; with `hello` open `-Label g<n>-open`; closed and 4 minutes idle `-Label g<n>-closed`; then `nyx-perf.ps1 -Compare -Label g<n>-idle -OpenLabel g<n>-open -ClosedLabel g<n>-closed`: `perf: PASS`; also `nyx-perf.ps1 -Bundle` exits 0.
- [ ] **Step 7: Commit** with "Add a fail-closed performance budget check".

### Task 6: Upgrade fixture and tests

**Files:** Create `scripts/make-fixture-profile.cjs`, `test/fixtures/profile-0.19.2/{vault-v2.json,clawd-prefs.json,minicpm-onboarding.json}`, `test/nyx-upgrade.test.js`, `test/nyx-upgrade-smoke.cjs`. Modify `scripts/nyx-dev.ps1` (one `Invoke-Smoke` row).

**Interfaces:**
- Consumes: `createVault`, `createStore`, `prefs.load`, `prefs.save`.
- Produces: `type SafeStorageLike = { isEncryptionAvailable(): boolean; getSelectedStorageBackend?(): string; encryptString(s: string): Buffer; decryptString(b: Buffer): string }`; `buildFixtureProfile({ dir: string; windows?: boolean; safeStorage?: SafeStorageLike }): { dir: string; expected: { notes: string[]; messages: { role: "user" | "assistant"; content: string }[]; recall: boolean; prefs: Record<string, unknown> } }`. It seals `vault-v2.json` with the real `createVault` (`seal`, then `commit` of `"encrypted:v2:" + sealed`), so DPAPI output exists only at test time and is never committed. CLI `node scripts/make-fixture-profile.cjs --out .nyx-dev/fixtures/profile-0.19.2 [--fake-codec]`.

- [ ] **Step 1: Capture the 0.19.2 inputs.** `vault-v2.json`: 12 notes (the v2 cap; one of 200 characters, one non-ASCII), `recall: true`, 6 `recent` messages. `clawd-prefs.json` from real 0.19.2 code (`git archive nyx-preview-0.19.2 clawd-on-desk/src | tar -x -C <scratch>`): its `prefs.save()` of `getDefaults()` plus `{ lang: "ko", soundMuted: true, showTray: false, openAtLogin: true, positionSaved: true, x: 120, y: 240, hideBubbles: true }` (version 11). `minicpm-onboarding.json`: `{ "complete": true, "version": 1, "completedAt": "2026-12-01T00:00:00.000Z" }`.
- [ ] **Step 2: Write the failing tests** (fresh temp profile each; Phase 0 T3's fake safeStorage off Windows): **real DPAPI round trip** (win32: file starts `encrypted:v2:win:`, no plaintext); the store reads `expected.notes` in order, an `Imported` conversation equal to `expected.messages`, `settings.recall` true; **v2 file is byte-identical** (sha256) after `read`, an `update` and a reopen; update plus a second `createStore` gives 13 notes, no duplicates; **unreadable store refuses updates** (`nyx-store.dat` set to `encrypted:v3:garbage`: `meta.storeError`, `update` throws `/unreadable/`, both files keep their bytes); prefs `locked === false` with every override equal after `load` and after `save` then `load`, `autoUpdateCheck === false` (the one intended change), each master C8 key present in `prefs.SCHEMA` at its default; the sentinel is `complete` with `version` at least `CURRENT_VERSION` parsed from `src/minicpm-onboarding.js` (plan default for owner decision 3: upgraders skip onboarding v2, so it must not bump the sentinel without a migration); no `.dat` under `test/fixtures`.
- [ ] **Step 3: Run `cd clawd-on-desk && node --test test/nyx-upgrade.test.js`; expect FAIL.** **Step 4:** implement builder and CLI. **Step 5: re-run; expect PASS** except `autoUpdateCheck === false`, red until Request 5 lands (plan default for owner decision 1: off).
- [ ] **Step 6: Electron smoke** `nyx-upgrade-smoke.cjs` (`RUNNER_TEMP`, userData = fixture dir): real `safeStorage` reads the 12 notes; `initOnboarding(ctx).shouldShow() === false` with `getChat: () => ({ isModelPresent: () => true })` (needs Electron's `app`, so not node:test); prefs not locked. Add its `Invoke-Smoke` row; `nyx-dev smoke` prints `smoke: upgrade fixture`.
- [ ] **Step 7: Commit** with "Add a 0.19.2 upgrade fixture and tests that nothing is lost". The owner-only real-profile procedure is in Task 8.

### Task 7: Docs for 1.0

**Files:** Create `docs/USER-GUIDE.md`, `CHANGELOG.md`, `docs/accessibility-checklist.md`, `test/nyx-docs.test.js`. Modify `README.md`, `NOTICE.md`.

**Interfaces:** Produces test-local `brokenLinks(markdown: string, baseDir: string): string[]` and `egressHosts(root: string): string[]` (hosts of `https?://` literals and of `hostname: "..."` literals in `clawd-on-desk/src`, `nyx-ui/src` and `minicpm-sidecar/gateway`, minus `www.w3.org`, `t.me`, `localhost`, `127.0.0.1`; `github.com` counts because `updater.js:493` requests it).

- [ ] **Step 1: Write the failing tests.** README has Features, Shortcuts and Privacy and network use sections; **network table matches source** (every `egressHosts` host is in the table and every table host is in source; `huggingface.co` and `github.com` rows are required for the `huggingface_hub` and `electron-updater` dependencies); every persistent accelerator in `src/shortcut-actions.js` (`CommandOrControl` shown as `Ctrl`) is in the Shortcuts table; **`autoUpdateCheck` defaults to false** (`require("../src/prefs").SCHEMA.autoUpdateCheck.default`; red until Request 5); README has no `0.19`; CHANGELOG headings match `/^## \[(Unreleased|\d+\.\d+\.\d+)\]( - \d{4}-\d{2}-\d{2})?$/` with `Unreleased` first; USER-GUIDE has a heading per surface plus Privacy and Troubleshooting; `brokenLinks` is empty for all five docs; every `clawd-on-desk/themes/*` folder is named in `NOTICE.md`; the checklist has Keyboard, Screen reader, High contrast, Reduced motion, Display scaling.
- [ ] **Step 2: Run `cd clawd-on-desk && node --test test/nyx-docs.test.js`; expect FAIL.**
- [ ] **Step 3: Write the docs.** README: features as built, Windows install, shortcut table, and **Privacy and network use** (chat, memory and voice run on this PC) with a table of each outbound call and when it happens: model download (Hugging Face or ModelScope, first run), the region lookup for it (Cloudflare, ipapi.co), Petdex (gallery open), Telegram (if enabled), update check (on click, once Request 5 lands). USER-GUIDE: one section per surface. NOTICE: `## Pets` (source, author, licence per theme and bundled pet). Checklist: high-contrast, Narrator, 125/150/200 percent scaling and reduced-motion steps.
- [ ] **Step 4: Re-run; expect PASS** except the `autoUpdateCheck` assertion until Request 5.
- [ ] **Step 5: Commit** with "Write the 1.0 README, user guide, changelog, pet notices and accessibility checklist".

### Task 8: Gate checklists

**Files:** Create `docs/superpowers/plans/gates.md`, `test/nyx-gates-doc.test.js`.

**Interfaces:** Produces one `## G<n> (version <x.y.z>)` section per gate G1 to G5 (`0.20.0`, `0.21.0`, `0.22.0`, `0.23.0`, `1.0.0`, master plan), each with a fenced `cmd` block and an `Expected:` list of backticked literals.

- [ ] **Step 1: Write the failing test:** all five gates present; every `scripts/...` or `test/...` path in a `cmd` block exists; every Expected literal occurs in its script (`JS  (npm test)     : PASS`, `PY  (uv run pytest): PASS`, `All smokes passed.`, `Isolation check passed` in `scripts/nyx-dev.ps1`; `visual: `, `a11y: `, `perf: PASS` under `scripts/`).
- [ ] **Step 2: Run `cd clawd-on-desk && node --test test/nyx-gates-doc.test.js`; expect FAIL.**
- [ ] **Step 3: Write `gates.md`.** A gate's git tag is `nyx-preview-<x.y.z>` (the repo's form); the integrator bumps the version (`npm version <x.y.z> --no-git-tag-version`); publishing needs the owner's OK. Every gate runs: `nyx-dev.ps1 test` (both PASS lines); `npm run test:ui` in `clawd-on-desk`; `nyx-dev.ps1 smoke`; the Task 1 `--compare` run; Task 4 `a11y.cjs`; the Task 5 gate run (`-Bundle` exit 0 included); `node --test test/nyx-upgrade.test.js`; `Isolation check passed` from the last `nyx-dev start`; `/nyx-ci` green with `Check packaged UI`. QA raises `required` in `nyx-ui-surfaces.expected.json` and refreshes baselines: G1 `hello, chat`; G2 adds `settings, palette, radial`; G4 adds `onboarding`. **Real-profile install, only when the owner asks (planned G4, G5):** the owner quits Nyx from the tray; `/nyx-ci` gives a green run id; `nyx-dev.ps1 install -Run <id>` backs up `%APPDATA%\nyx` first; the owner starts Nyx and checks version, notes and that onboarding stays closed; rollback is the three lines the script prints.
- [ ] **Step 4: Re-run; expect PASS.**
- [ ] **Step 5: Commit** with "Write the gate checklists with exact commands and expected output".

### Task 9: Version 1.0.0 and the release dry run

This reorders the `/nyx-release` skill (it tags before its dry run); the skill file stays as is.

**Files:** Create `test/nyx-release-consistency.test.js`. Modify `gates.md` (G5 dry run), `CHANGELOG.md` (`[1.0.0]`). Integrator (Request 6): `clawd-on-desk/package.json`, `package-lock.json`.

**Interfaces:** Produces test-local `cmpVersion(a: string, b: string): -1 | 0 | 1`; env `NYX_RELEASE_VERSION` enables the release checks.

- [ ] **Step 1: Write the failing test.** Always: both lockfile version fields equal `package.json`'s; the newest dated CHANGELOG version is not above it. With `NYX_RELEASE_VERSION=1.0.0`: `package.json` is `1.0.0`; CHANGELOG has a dated `## [1.0.0]`; `pyproject.toml` keeps its own version; README has no `0.19`.
- [ ] **Step 2: Run `node --test test/nyx-release-consistency.test.js` (passes), then with `$env:NYX_RELEASE_VERSION='1.0.0'`; expect FAIL** (still 0.19.2). **Step 3:** the integrator applies Request 6. **Step 4:** write the `[1.0.0]` entry (vault v3, old chat removed, update check off); re-run with the variable; expect PASS.
- [ ] **Step 5: G5 dry-run procedure in `gates.md`**, before tagging because tags are never moved. After `/nyx-ci` gives the build run id and head SHA, write `.nyx-dev/release-inputs-1.0.0.json` (string values, `"publish": "false"`), run `gh workflow run nyx-release.yml --ref main --json < .nyx-dev/release-inputs-1.0.0.json`, then `gh run watch <id> --exit-status` and `gh run view <id>`. Expect `### Nyx 1.0.0`, `- tag nyx-preview-1.0.0: nyx-preview-1.0.0 does not exist yet` (a warning) and `- publish: false`. After the owner approves the notes: tag `nyx-preview-1.0.0` at the SHA, push, dry-run again (`- tag nyx-preview-1.0.0: ok`), then `"publish": "true"`; `gh release view nyx-preview-1.0.0 --json isPrerelease,assets` shows `isPrerelease: true`, `Nyx-Setup-1.0.0-x64.exe` and `SHA256SUMS.txt`.
- [ ] **Step 6: Commit** with "Add release consistency checks and the 1.0.0 dry-run procedure".

### Task 10: Port the smokes off the old chat

**Files:** Modify `test/nyx-windows-smoke.cjs`, `scripts/nyx-dev.ps1`, `.github/workflows/preview-mac.yml` (Request 7). Create `nyx-ui/src/lib/chat/voice-loop.parity.test.ts`. Delete `test/nyx-voice-smoke.cjs` after Step 3.

**Interfaces:** Consumes `createVoiceLoop(deps)` (Request 8); produces no API. The vault smoke keeps phases `migrate`, `restart`, `cleared`.

- [ ] **Step 1: Write the failing vault smoke** (host side, real `safeStorage` and DPAPI). `migrate`: seal a v2 vault with `createVault`, `createStore` reads it, `update` adds a note, the file starts `encrypted:v3:win:`; `restart`: a new `createStore` sees both notes, `nyx-memory.dat` unchanged; `cleared`: `update` to an empty doc, `read()` is empty. Run `node node_modules/electron/cli.js test/nyx-windows-smoke.cjs migrate`; expect FAIL on the old DOM-based file, PASS after the rewrite.
- [ ] **Step 2: Port the voice invariants** to `voice-loop.parity.test.ts` with fakes for the Request 8 deps: 10 turns speak 20 sentences; `state` is never `listening` while `speaking`; `stop()` during transcription sends no further `ask`; chunks `["😁 One ", "two. Three", " four! 👋"]` are spoken as `"One two."` then `"Three four!"`. Run `npm --prefix nyx-ui test -- src/lib/chat`; expect FAIL, then PASS with A1's module.
- [ ] **Step 3:** once Step 2 passes, delete the old voice smoke, its `Invoke-Smoke` row and workflow step; `nyx-dev.ps1 smoke` prints `All smokes passed.`
- [ ] **Step 4: Commit** with "Port the vault and voice smokes to the new chat".

### Task 11: Cutover audit

**Files:** Create `scripts/audit-cutover.cjs`, `test/nyx-audit-cutover.test.js`.

**Interfaces:** Produces `findDanglingRefs(deleted: string[], grepLines: string[]): { file: string; line: number; ref: string }[]` (`grepLines`: `git grep -n -F` output) and `findUntestedModules(added: string[], testSources: Record<string, string>): string[]` (spec 8: a unit test for every new main-process module; a test counts when its source requires the module). CLI `node scripts/audit-cutover.cjs --since nyx-preview-0.19.2` takes deleted and added `clawd-on-desk/src/*.js` files (not `preload-*`) from `git diff --name-only --diff-filter=D|A`, greps each deleted basename outside `docs/superpowers/` and `CHANGELOG.md`, prints `dangling: <file>:<line> <ref>` and `untested: <path>`, exit 1 if any.

- [ ] **Step 1: Write the failing tests:** `findDanglingRefs(["clawd-on-desk/src/minicpm-chat.html"], ["clawd-on-desk/CLAUDE.md:7:the minicpm-chat.html page"])` returns one entry with `ref "minicpm-chat.html"`; a line naming only `minicpm-chat-renderer.js` does not match; empty input gives `[]`; hits under `docs/superpowers/` or `CHANGELOG.md` are ignored. `findUntestedModules(["clawd-on-desk/src/nyx-store.js","clawd-on-desk/src/nyx-x.js"], { "nyx-store.test.js": "require('../src/nyx-store')" })` is `["clawd-on-desk/src/nyx-x.js"]`.
- [ ] **Step 2: Run `cd clawd-on-desk && node --test test/nyx-audit-cutover.test.js`; expect FAIL.** **Step 3:** implement. **Step 4: re-run; expect PASS.**
- [ ] **Step 5: Audit (G5, after the old chat is deleted).** `node scripts/audit-cutover.cjs --since nyx-preview-0.19.2` prints no `dangling:` or `untested:` line.
- [ ] **Step 6: Final checks:** every command of `gates.md` G5 passes; `gh run view <build run> --json jobs --jq '.jobs[].steps[] | select(.name=="Check packaged UI") | .conclusion'` prints `success`; `gh run download <id> -n Nyx-preview-windows-x64 -D .nyx-dev/artifacts/cutover` yields `Nyx-Setup-1.0.0-x64.exe`. Report to the owner.
- [ ] **Step 7: Commit** with "Add the cutover audit for dangling references and untested modules".

## Requests to the integrator

1. `nyx-ui/src/main.tsx`: export `SURFACE_REGISTRY` from `src/surfaces/registry.ts` (teams still add one line); render the loaded surface inside `<div data-nyx-surface={id}>`; give `ErrorCard` `role="alert"`; replace `Suspense fallback={null}` with a visible loading element; add a window-level Escape handler calling `bridge.app.closeSurface()` unless `event.defaultPrevented` or the surface is `onboarding` (A6; `Hello` has only a Close button).
2. `nyx-ui/package.json`: devDependency `axe-core@4.14.1`.
3. Ask each surface team for `nyx-ui/src/surfaces/<id>/a11y-fixtures.ts` (default export `Record<"domain.method", unknown>`).
4. `.github/workflows/ci.yml` (js job): `npm --prefix ../scripts/nyx-capture ci` then `node --test ../scripts/nyx-capture/*.test.cjs`.
5. `src/prefs.js`: `autoUpdateCheck` default `false` and a migration (next schema version) setting it `false` for existing profiles; merge with any other schema bump.
6. In `clawd-on-desk`: `npm version 1.0.0 --no-git-tag-version`; `git diff --stat` lists only `package.json` and `package-lock.json`.
7. `.github/workflows/preview-mac.yml` (Windows job, after `build:ui`): add `node node_modules/electron/cli.js test/nyx-ui-smoke.cjs`, the same with `missing-bundle`, and `test/nyx-upgrade-smoke.cjs` (`timeout-minutes: 2` each); remove the old voice step in Task 10.
8. Plan A1 exports `nyx-ui/src/lib/chat/voice-loop.ts`: `createVoiceLoop(deps: { recorder: { start(): Promise<void>; stop(): Promise<Blob>; cancel(): void }; transcribe(audio: Blob): Promise<string>; ask(text: string, signal: AbortSignal): AsyncIterable<string>; speak(sentence: string): Promise<void> }): { start(): void; finishUtterance(): void; stop(): void; readonly state: "idle" | "listening" | "transcribing" | "thinking" | "speaking" }` (A1 may rename; Task 10 then adapts).
9. Proposal to the master-plan owner (extends C9): `src/nyx-dev-open.js` `ID_PATTERN` becomes `/^(ui:)?[a-z][a-z0-9-]*$/` (it drops `ui:chat` today) with a test line in its test file; `src/main.js` `openDevSurface` adds `if (id.startsWith("ui:")) return nyxUiHost.open(id.slice(3));` before the existing branches (plain `chat` and `settings` keep opening the old windows until cutover).

Order: Request 1 gates Task 1 Step 6, Task 2 Step 7 and Task 4 Step 6; Request 2 gates Task 3 Step 4; Request 9 gates Task 4 Step 6; Request 5 only turns two named assertions (Tasks 6 and 7) green.

## Owner decisions needed

1. Keep GitHub update checking (12-hourly, on today) or turn it off for 1.0 (Request 5)?
2. RAM margin for the gate (spec D8 gives none): idle RSS at most 15 percent over baseline, one open window at most 120 MB, closed window within 40 MB of idle? The proposed 900 MB total ceiling may sit below the real baseline (the model file alone is 1.07 GiB).
3. Should upgraders see onboarding v2, or keep the 0.19.2 sentinel so it never reopens?
