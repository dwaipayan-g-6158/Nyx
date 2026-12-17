# Nyx 1.0 / 2.0 Program Plan (master)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement each plan task-by-task. Steps use checkbox (`- [ ]`) syntax. This file is the index and the contract; the work is in the linked plans.

**Goal:** Deliver Nyx 1.0 (UI revamp, pets and moods, rollout readiness) and de-risk Nyx 2.0 (post-call briefs) while keeping Nyx lightweight on the single resident MiniCPM5-1B model.

**Architecture:** A new Vite + React + Tailwind v4 + shadcn workspace (`clawd-on-desk/nyx-ui/`) builds one static bundle (`ui-dist/host.html`). The Electron host opens it as on-demand surface windows through a new `src/nyx-ui-host.js`. Surfaces call the main process through one generic IPC channel with per-domain handlers (`nyx.invoke(domain, method, payload)`), so each team adds features in its own files. Vanilla windows (pet, hit, permission, update, dashboard, HUD, classic settings) stay and get a shared token stylesheet.

**Tech Stack:** Electron ^41 (existing); node:test for host tests; Vite, React, TypeScript, Tailwind v4 (@tailwindcss/vite), shadcn/ui (Radix), lucide-react, cmdk; Vitest + Testing Library for UI tests; playwright-core over CDP for screenshots; PowerShell dev scripts; Python/pytest for the gateway.

**Spec:** docs/superpowers/specs/2026-12-17-nyx-1-0-program-design.md (owner inputs beside it in specs/inputs/)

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

## Review Focus

Inputs and conditions the spec implies but no feature test would exercise. Each has a pinning test in the task named.

1. A dev or QA run that touches the real profile or the Claude/Codex hooks. Expected: the isolation banner and exit code 3. Pinned by the Phase 0 gate checklist (T10), not by a unit test.
2. The old vault file is corrupt, absent, or encryption is unavailable when the store is first opened. Expected: an empty v3 document, the old file left untouched, no throw. Phase 0 T3.
3. A surface opened twice, closed while loading, or an IPC call from a window the host did not create. Expected: one window per surface, no crash, the call rejected. Phase 0 T5.
4. The UI bundle is missing, stale, or contains an inline script that the CSP blocks. Expected: a visible error page and a failing build check, never a blank window. Phase 0 T4 and T5.
5. The sidecar is not running or listens on a different port. Expected: surfaces get the configured URL and show an offline state instead of an endless spinner. Phase 0 T2 supplies the URL; plan A1 owns the offline state.

---

## Plan index

| Id | File | Owner team | Starts after |
|---|---|---|---|
| P0 | 2026-12-17-nyx-phase0-foundation.md | Integrator (Opus, high) | now |
| A1 | 2026-12-17-nyx-plan-a1-chat-workspace.md | Chat team | G0 |
| A2 | 2026-12-17-nyx-plan-a2-settings-onboarding.md | Settings team | G0 |
| A3 | 2026-12-17-nyx-plan-a3-memory-tasks-palette-radial.md | Memory and tools team | G0 |
| B | 2026-12-17-nyx-plan-b-pets-moods.md | Pets team | G0 |
| C | 2026-12-17-nyx-plan-c-call-brief-spike.md | Call-brief spike team | G0, runs beside 1.0 |
| D | 2026-12-17-nyx-plan-d-qa-rollout.md | QA team | G0, continuous |

## Refinements to the spec made while planning

- D1: the v3 store is a new file (`nyx-store.dat`). First open copies v2 data in; `nyx-memory.dat` is never modified, so the old chat keeps working unchanged while the flag is off and the v2 file is its own backup. There is no dual write; the `nyxUiChat` flag switches the whole UI.
- D6: only the sidecar URL plumbing is done (P0 T2). Running a dev instance beside the installed Nyx stays unsupported because both share `~/.clawd/runtime.json` and the owner's agent hooks would be pointed at the dev instance.
- A7: one shared bundle and one on-demand window per open surface, destroyed after the surface's idle timeout; P0 T9 measures the cost of one window before more surfaces are added.

## Contracts (all teams build against these; changes go through the integrator)

**C1 Layout.** `clawd-on-desk/nyx-ui/` (own package.json, never merged into the host's package.json), build output `clawd-on-desk/ui-dist/` (gitignored, packaged through `build.files`), host modules `src/nyx-ui-host.js`, `src/nyx-ui-surfaces.js`, `src/nyx-ui-ipc.js`, `src/nyx-ui-domains.js`, `src/preload-nyx-ui.js`, tokens `src/nyx-tokens.css`.

**C2 Bridge.** Preload exposes `window.nyx` = `{ surface: string, invoke(domain: string, method: string, payload?: unknown): Promise<unknown>, on(domain: string, event: string, cb: (data: unknown) => void): () => void }`. `invoke` resolves with the handler's value and rejects with an Error on failure. The main side is one `ipcMain.handle("nyx-ui:invoke", ...)` that rejects senders the host did not create; pushes use `webContents.send("nyx-ui:event", domain, event, data)`. The preload never changes after P0. Typed wrappers live in `nyx-ui/src/lib/bridge/<domain>.ts` (renderer) and `src/nyx-ui-<domain>.js` (main), registered by one line in `src/nyx-ui-domains.js` (integrator-owned).

**C3 Domains in P0.** `app` (`getInfo → { version, platform, sidecarUrl, surface }`, `closeSurface()`), `settings` (`getSnapshot`, `command`), `store` (`read`, `patch`). Teams add: `chat`, `mood`, `engine`, `palette`, `brief` and so on. Added since P0: `app.openSurface({ id, section? })` (an open window gets the push `app:section` `{ section }`, a new one `?section=`), `app.openExternal({ url })` (https://github.com/ only), `app.minimize()` (the calling window); `settings.update({ key, value })`, `settings.resetToDefaults()` (`RESET_PREF_KEYS` in `src/nyx-ui-settings.js`, then the pet size and the shortcuts; the UI confirms first), `settings.getShortcutFailures()`, `settings.enterShortcutRecording({ actionId })` / `settings.exitShortcutRecording()` (suspend and restore that action's global shortcut for the calling window).

**C4 Surfaces.** Ids: `hello`, `chat`, `settings`, `palette`, `radial`, `onboarding`, `brief`. One entry per id in `src/nyx-ui-surfaces.js`: `{ width, height, frame, transparent, alwaysOnTop, anchor: "pet"|"center"|"cursor", idleCloseMs, material }`. Each team edits only its own entry. Renderer entry is `host.html?surface=<id>`, code-split per surface with `React.lazy`.

**C5 Tokens.** `src/nyx-tokens.css` defines `--nyx-bg`, `--nyx-surface`, `--nyx-surface-2`, `--nyx-text`, `--nyx-muted`, `--nyx-border`, `--nyx-primary`, `--nyx-primary-soft`, `--nyx-ai`, `--nyx-ok`, `--nyx-danger`, `--nyx-radius-sm`, `--nyx-radius-md`, `--nyx-radius-lg`, `--nyx-font` for light and dark (`[data-theme]` plus `prefers-color-scheme`), a `forced-colors` block and a `prefers-reduced-motion` block. shadcn variables in `nyx-ui/src/styles/globals.css` map onto these (`--background: var(--nyx-bg)`).

**C6 Store (vault v3).** Main-side `src/nyx-store.js`: `createStore({ dir, safeStorage, windows, now }) → { read(): Doc, update(mutator): Doc, exportJson(): string, importJson(text): Doc }`. Renderer access only through the `store` domain: `read()` and `patch(ops)` where `Op = {op:"add",collection,value} | {op:"set",collection,id,value} | {op:"remove",collection,id} | {op:"setSetting",key,value}` and `collection ∈ "notes"|"tasks"|"conversations"`. Doc: `{ version: 3, notes: Note[], tasks: Task[], conversations: Conversation[], settings: { recall: boolean, incognito: boolean, historyDays: number }, meta: {} }` (types in P0 T3).

**C7 Mood.** Main-side `src/nyx-mood.js` (plan B) exports `MOODS` = `["idle","listening","thinking","speaking","reading","remembering","success","confused","error","sleeping","reminder"]` and `setMood(mood, opts?)`. Other teams call it through the `mood` domain: `nyx.invoke("mood","set",{ mood })` and `nyx.invoke("mood","level",{ level })` (a number 0..1, or the bare number; it drives the speaking/listening level). The pet render window receives `mood:change` and `mood:level`.

**C8 Prefs keys** (added by their owning team, through settings-controller): `nyxUiChat` boolean default false (A1), `nyxProfile` "lightweight"|"balanced"|"performance" default "balanced" (A2), `nyxLowResource` boolean default false (B), `nyxPersonality` string default "companion" (A2), `nyxHistoryDays` number default 30 (A3).

**C9 Dev flags.** `NYX_DEV=1` is set by `nyx-dev start`. `--nyx-open=<surface[,surface]>` opens surfaces at startup when `NYX_DEV=1`. `nyx-dev start -DebugPort <n>` adds `--remote-debugging-port=<n>`; `-AppArgs` forwards extra arguments.

**C11 Tasks domain** (backend A3, UI A1). Domain `tasks`: `list(): Task[]`, `add({ text: string, due?: number }): Task`, `toggle(id: string): Task`, `remove(id: string): void`; event `tasks:changed` pushed to all surfaces. Backed by the store's `tasks` collection; A3 migrates the old plaintext reminders file on first run and fires due-time notifications from the store.

**C12 Memory component** (A3 builds, A2 mounts in Settings, Memory). `nyx-ui/src/surfaces/memory/MemoryManager.tsx` default export `MemoryManager({ bridge }: { bridge: NyxBridge })`.

**C13 Pet input** (B builds, integrator wires). `src/nyx-pet-input.js` exports `createPetInput(handlers): { onSingleClick(), onDoubleClick(), onRapidClicks(count), onLongPress(anchor), onDrop(paths: string[]) }` where `handlers = { openChat(), startVoice(), openRadial(anchor), playReaction(kind), dropFiles(paths) }` and `anchor: { x: number, y: number } | null`. Spec D5 timings: rapid = three or more clicks within 600 ms keeps the annoyed/flail reaction; single versus double click is resolved without delaying chat opening by more than one double-click window.

**C14 Chat domain** (A1 implements; B and A3 call). `chat.open({ mode?: "compact"|"conversation"|"workspace" })`, `chat.startVoice()`, `chat.startWithDocument({ paths: string[], action: "summarize"|"extract"|"ask"|"risks"|"rewrite"|"translate" })`, `chat.ask({ text: string, source?: string })` (opens the conversation with the text asked; the palette and snip send `source: "palette"|"snip"`).

**C15 Palette actions** (A3 builds the registry). Actions are static data in `nyx-ui/src/surfaces/palette/actions/<team>.ts`, each exporting `PaletteAction[]` with `{ id, title, section, keywords: string[], invoke: { domain, method, payload? }, input?: { placeholder: string } }`; with `input` the palette collects one line and merges it into the payload as `text`. The palette collects the files with `import.meta.glob` so teams never edit a shared file.

**C16 Memory domain** (A3; `src/nyx-ui-memory.js`, renderer wrapper `nyx-ui/src/lib/bridge/memory.ts`). Notes over the v3 store: `list`, `add`, `update`, `remove`, `recallCandidates` (what A1 sends to `/api/recall`), `exportNotes`, `importNotes` (guarded), `getState`, `setIncognito`, `setHistoryDays` (writes `nyxHistoryDays` through the controller), `observe` (A1 calls it with each user message), `suggestions`, `acceptSuggestion`, `dismissSuggestion`. Every write pushes `memory:changed`. Retention starts in `start()`. Settings mounts `MemoryManager` (C12) at `?section=memory`.

**C10 Tests.** Host: `node:test` in `clawd-on-desk/test/*.test.js`, run by `npm test`. UI: Vitest in `nyx-ui/`, run by `npm run test:ui` from `clawd-on-desk/`. Gateway: `uv run pytest -q` in `minicpm-sidecar/`. Smokes: `nyx-dev smoke`. Screenshots: `node scripts/nyx-capture/capture.cjs`.

## Teams, ownership, models and effort

Agents run on Claude models (not the product). Keep fewer than ten agents running at once.

| Team | Owns (create/modify freely) | Never edits | Model, effort |
|---|---|---|---|
| Integrator | main.js, prefs.js, settings-i18n.js, preload-*.js, package.json, workflows, nyx-ui-domains.js, nyx-ui-surfaces.js (merging only) | team-owned files | Opus, high |
| Chat (A1) | minicpm-chat*.{js,html}, nyx-ui/src/surfaces/chat and tools-panel, nyx-ui/src/lib/chat | settings, pets | Sonnet, medium; design review Opus high |
| Settings (A2) | settings-*.js (classic), nyx-ui/src/surfaces/settings, onboarding files | chat, pets | Sonnet, medium; tab ports Sonnet low |
| Memory/tools (A3) | nyx-memory.js, nyx-vault.js, nyx-store*.js, nyx-tools.js (reminders to tasks backend), nyx-ui/src/surfaces/memory, palette, radial | chat renderer | Sonnet, medium |
| Pets (B) | theme-*.js, hit-*.js, renderer.js, themes/, nyx-mood*.js, codex-pet-*.js | settings, chat | Sonnet, medium; art review Opus |
| Call spike (C) | minicpm-sidecar/gateway new modules, spike branch | everything in 1.0 UI | Sonnet, medium; evaluation design Opus high |
| QA (D) | test/, nyx-ui tests, scripts/nyx-capture, docs | product code except tests | Sonnet medium; scans and screenshot triage Haiku |

Advisor call at every gate (G0 to G5).

## Gates

- G0 end of Phase 0: Hello surface renders from the CI-built installer; capture harness works; baselines and perf numbers recorded; owner approves the performance budgets (spec D8).
- G1 tag 0.20: chat shell with Compact and Conversation modes behind `nyxUiChat`, tokens applied to classic settings.
- G2 tag 0.21: new settings, command palette, radial menu.
- G3 tag 0.22: mood engine and pets, voice interface, memory manager.
- G4 tag 0.23: onboarding v2, hardening, upgrade test on the seeded fixture, optional real-profile install if the owner asks.
- G5 tag 1.0.0: parity reached, old chat deleted, docs and CHANGELOG, `/nyx-release 1.0.0`.
- G6 (spike, any time after G0): capture, transcription, extraction and latency thresholds from spec section 13 D7; go or no-go for 2.0.

## Merge protocol

One branch per team (`feat/p0-foundation`, `feat/a1-chat`, `feat/a2-settings`, `feat/a3-memory`, `feat/b-pets`, `feat/c-spike`, `feat/d-qa`), branched from `main`. A team adds behaviour in its own files and requests shared-file changes from the integrator as small commits on `main`. Every push runs CI (tests plus installer build). Fast-forward `main` only from a green branch. After a shared-file change lands, teams rebase. Only the integrator and QA run the app, one at a time, through `nyx-dev start`.


## Integrator decisions (2026-12-17, applied under "proceed with all recommended options")

Answers to the team plans' owner questions, so executors do not stop on them:

- Auto update check: default OFF for 1.0 (spec: local-first, no automatic update checking). Existing profiles migrate to off. D-R5, A2-R7.
- Runtime profiles: Balanced (CPU) is recommended. Performance may select Vulkan only on an explicit choice. A2 Q2.
- Upgraders keep the 0.19.2 onboarding sentinel and do not see onboarding v2; defaults apply silently and the AI Engine section shows the recommendation. A2 Q3, D Q3.
- Perf budgets: measured baseline 1843 MB total (model 1047 MB), 6.09% CPU. Idle RSS limit baseline x1.10, one open nyx-ui window at most +120 MB, closed window within +40 MB. Set in docs/superpowers/specs/perf-budget.json (the 900 MB figure was unreachable).
- Palette shortcut: CommandOrControl+Shift+Alt+Space (A3 Q1). Legacy reminders file is kept until the old chat is removed at cutover (A3 Q2). "Auto-approve all agent permissions" stays out of the radial More list (A3 Q3).
- Pets: the starter set is four v1 creature pets chosen by the team; folder drops keep opening a terminal; cybercat stays the default theme unless the Nyx pet atlas validates and all nine rows animate, in which case the Nyx pet becomes the default for new profiles only (B Q1-Q3, R5).
- Call brief: English only (Whisper pinned to en); Whisper base only, no 190 MB small-model download; the capture and extraction spike is evaluated with synthetic and Kokoro-synthesised calls, and real Teams/Zoho validation is left to the owner's own test (C Q1-Q3). The consent modes ship; a recording-policy notice appears in the first-use offer.
- One working tree and one branch for all teams: feat/nyx-1-0 off main after Phase 0 is green; agents never commit, the integrator commits by path; dev Nyx is started only by the integrator.

### Contract additions requested by the team plans

- C3 app domain: `app.openSurface({ id })`.
- C7 mood domain: `mood.level(n)` (0..1) and push channels `mood:change`, `mood:level`, `mood:behavior`, `mood:tilt`.
- C9 dev open ids: `--nyx-open=ui:<surface>` opens a nyx-ui surface; bare ids keep opening the old windows until cutover. ID_PATTERN becomes `/^(ui:)?[a-z][a-z0-9-]*$/` (D-R9).
- C11 tasks: `add({ text, due?, source?: "manual"|"brief" })`.
- C13 pet input: `openRadial(anchor: { x: number, y: number } | null)`.
- C14 chat: adds `chat.ask({ text, source? })` (recorded in C14 above).
- C15 palette actions: optional `input: { placeholder }` field (recorded in C15 above).
- C16 memory domain: A3 Request 6, recorded as C16 above.
- New surfaces: `dropcard`, `gallery`, `palette`, `radial`, `onboarding`, `settings`, `chat` (the integrator adds each id to src/nyx-ui-surfaces.js when its team's first UI task lands).
- New prefs (integrator adds to src/prefs.js with validators): nyxProfile, nyxPersonality, nyxPersonalityCustom, nyxTheme, nyxHighContrast, nyxReducedMotion, nyxLowResource, nyxIdleStretch, nyxSitOnTaskbar, nyxCursorFollow, nyxHistoryDays, nyxUiChat (all per the plans' Requests).


### Reconciliation of the team plans (supersedes anything below that conflicts)

1. **Dev-open ids.** `--nyx-open=ui:<surface>` opens a nyx-ui surface (settings, chat, palette, ...). Bare `chat`/`settings`/`dashboard` keep opening the old windows. A2 R4's route of the real Settings menu to the new surface is accepted (the classic window stays reachable as surface `classic-settings` and from Advanced); chat follows the `nyxUiChat` flag.
2. **Prefs migration.** One migration owned by the integrator: CURRENT_VERSION becomes 12; on load, a profile below 12 gets `theme: "cybercat"` when no theme is stored and `autoUpdateCheck: false`; new profiles default `autoUpdateCheck: false`. No team edits prefs.js.
3. **Chat flag.** `nyxUiChat` defaults to false while the new chat is built. It flips to true only when the parity manifest tests and the new voice smoke are green, and the Advanced switch "Use the classic chat" stays as the fallback. **No cutover in this run:** A1 Task 12 and D Tasks 10 and 11 (deleting the old chat, reminders file, legacy smoke) are NOT executed. The old chat, the legacy smoke and the plaintext reminders file stay in the tree.
4. **A1 questions.** Additive edits to src/minicpm-chat.js (R5) are allowed. Coding-agent narration stays as a Compact toast. The chat window is opaque, frameless and resizable (Electron: transparent windows are not resizable; verified in the Electron docs).
5. **Overlaps.** A1 owns `nyx-ui/src/lib/chat/voice-prefs.ts` and `devices.ts`; A2's `lib/voicePrefs.ts`/`lib/mic.ts` re-export them. A2 does not edit the old renderer; `systemPrefix`/context size go through A1's chat engine.
6. **Branching.** Everything, including plan C, works in one tree on branch feat/nyx-1-0. Plan C's "throwaway branch" is ignored; its code lives under spikes/call-brief/ and minicpm-sidecar/gateway/ and is merged as part of 2.0 only after G6 says go.
7. **Seams first.** Wave 0 (integrator) lands before any team task: prefs keys, surface definitions, a convention-based domain registry (a domain module `src/nyx-ui-<name>.js` exporting `create(deps)` is auto-registered), a convention-based surface registry (`nyx-ui/src/surfaces/<id>/index.tsx`), the shared dependency set and shadcn components, the `ui:` dev-open prefix, `hold()`, and a UI screenshot tool.
8. **Visual gate.** Every UI task captures its surface in light and dark with `node nyx-ui/tools/shot.mjs` and the agent views the PNGs and fixes visible defects before reporting. The integrator reviews the final PNGs against the design tokens before each gate commit.
9. **2.0 criteria.** G6 uses only the measurable D7 thresholds (recall, zero ungrounded items shown, latency). If any fails, 2.0 ships the spec's fallback scope (transcript, metrics, grounded action items). Capture is tested with files and a short loopback test, never with the owner's live mic or call audio; WAVs are deleted after transcription. What was never validated on a real Teams/Zoho call is stated in the final report.
