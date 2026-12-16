# Nyx Plan B: Pets and Moods Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every pet shows what Nyx is doing (eleven moods, procedural overlays). Pet input is rebuilt around click, double-click, long press and document drops. More pets arrive through v2 atlas import, the Petdex gallery, a starter set, and the original Nyx pet as the new default.

**Architecture:** `src/nyx-mood.js` (main) holds the mood, its timeout and an overlay gate (hidden, DND, mini, fullscreen) and pushes `mood:*` events to the render window. `src/nyx-mood-map.js` (pure, dual export for Node and `globalThis`) decides mood-versus-agent precedence and the base file for both `renderer.js` and the tests, so `state.js` is untouched. `src/nyx-mood-overlay.js` drives a canvas and CSS classes. Pet input moves into `src/nyx-pet-input.js` (C13), and drops open a `dropcard` surface that calls `chat.startWithDocument` (C14). Bundled pets are Codex packages under `assets/source/`, generated into built-in `themes/` by `scripts/make-pet-atlas.cjs`, so the default loads without a userData sync.

**Tech Stack:** Electron ^41, node:test with injected fakes and `node:vm` script harnesses, React + shadcn surfaces in `nyx-ui` (Vitest + Testing Library), Node `zlib` for PNG work (no new dependency).

**Spec:** docs/superpowers/specs/2026-12-17-nyx-1-0-program-design.md sections 5 (A6, A7), 6, 8, 13 (D5, D8); contracts C2-C4, C7, C8, C13-C15 in the master plan. Phase 0 is assumed done.

## Global Constraints

Copied verbatim from the master plan:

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

Plan B additions:

- Besides its ownership row, B creates `nyx-pet-*.js`, `nyx-drop-router.js`, `nyx-ui-{mood,pets}.js`, the `dropcard`/`gallery` surfaces and the packer. It makes one named hook each in `roam.js`, `index.html`, `hit.html`, `styles.css`, `default-theme.js` and `NOTICE.md`, and never edits `state.js`, `tick.js` or `pet-interaction-ipc.js`.
- Overlay frames run only with an active frame overlay. Never while hidden, in DND or mini mode, during fullscreen, or under reduced motion. `nyxLowResource` means 15 fps instead of 30, and no particles. No timer runs while the owner is idle.
- The network is touched only on a gallery click, always through `codex-pet-importer` guards plus a total deadline.
- B does not run the app; capture steps (`nyx-dev start -DebugPort 9333`, `node scripts/nyx-capture/capture.cjs --port 9333 --label <l>`) belong to QA or the integrator.
- Paths are relative to `clawd-on-desk/`. The packer sits in `clawd-on-desk/scripts/` (not the brief's root `scripts/`) so it can require the adapter. Run host tests with `node --test test/<f>.test.js` and UI tests with `npm --prefix nyx-ui test -- <path>`. Commit with the P0 Task 0 helper.

## Review Focus

1. **A mood during an agent permission or error, or a mood ending mid-task.** Agent states with priority 5 or more and `mini-*` win, and decay restores the last agent visual. Pinned by `nyx-mood-map.test.js` (b) and (f) in Task 1.
2. **Overlay frames after hide, DND or a fullscreen game.** `overlay: "none"` is sent within one 2 s gate check and the frame is cancelled. Pinned by `nyx-mood.test.js` (f) in Task 1 and `nyx-mood-overlay.test.js` (c) in Task 3.
3. **A third click 450-599 ms after the first, or a 500 ms press that then drags.** This is rapid, with no voice start. A long press suppresses both click and drag. Pinned by `nyx-pet-input.test.js` (c) and (e) in Task 4.
4. **An 8x11 sheet, or an 8x9 sheet that claims v2.** Rows 9-10 are exempt and wrappers are 2288 high; a mismatch warns. Pinned by `codex-pet-adapter-v2.test.js` in Task 8.
5. **A hostile manifest entry, or one over 8 MiB or 20 s.** The entry is dropped or the call rejects, and nothing installs. Pinned by `nyx-pet-gallery.test.js` (b) and (e) in Task 9.

---

### Task 1: Mood engine, precedence map and the `mood` domain

**Files:** Create `clawd-on-desk/src/nyx-mood-map.js`, `src/nyx-mood.js` and `src/nyx-ui-mood.js`. Test: `test/nyx-mood-map.test.js`, `test/nyx-mood.test.js`.

**Interfaces:**
- Produces, `nyx-mood-map.js` (dual export, `globalThis.NyxMoodMap`, like `default-theme.js`):
  - `MOODS` (C7 order) and `type OverlayKind = "none"|"waveform"|"glow-tilt"|"bob"|"particles"|"bounce"|"tilt"|"concern"|"dim"|"wave"`.
  - `OVERLAY_BY_MOOD`: idle none, listening waveform, thinking glow-tilt, speaking bob, reading none, remembering particles, success bounce, confused tilt, error concern, sleeping dim, reminder wave.
  - `moodWins(agentState, mood): boolean`, `resolveMoodFile(moods, mood, stateFiles): string|null`, and `pickDisplay({ agentState, agentSvg, mood, moodFile }) → { file, source: "agent"|"mood" }`.
- Produces, `nyx-mood.js`:
  - `MOODS` and `MOOD_TTL_MS`.
  - `createMoodEngine({ now, setTimeoutFn, clearTimeoutFn, setIntervalFn, clearIntervalFn, send, probes: { isPetHidden, isDnd, isMiniMode, isForegroundFullscreen, isLowResource } }) → { setMood(mood, opts?: { ttlMs? }): boolean, setLevel(level): void, refreshGate(): void, getState(): { held, oneShot, display }, dispose() }`.
  - `installMoodEngine(engine)`, and the C7 module-level `setMood(mood, opts?)`.
  - `send("mood:change", MoodChange)` where `MoodChange = { mood, overlay: OverlayKind, base: boolean, lowResource: boolean }`, and `send("mood:level", number)`.
- Produces, `nyx-ui-mood.js`: `register(registry, { moodEngine })`, which adds domain `mood` with `set({ mood })` and `level({ level })`.

- [ ] **Step 1: Write the failing map tests.**
  - (b) `moodWins(s, "listening")` is false for error, notification, sweeping, attention and mini-idle, and true for working, thinking, juggling, carrying, idle, roam, sleeping and dozing.
  - (e) The state fallback table: thinking and reading to thinking, success to attention, error to error, reminder to notification, everything else to idle. `resolveMoodFile(null, "success", { attention: ["att.gif"], idle: ["i.gif"] })` is `"att.gif"`, or `"i.gif"` when attention has no files.
  - (f) `pickDisplay` with `mood: "idle"` returns `{ file: "w.gif", source: "agent" }` for `agentSvg: "w.gif"`. With `mood: "thinking", moodFile: "t.svg"` and agent working, it returns `{ file: "t.svg", source: "mood" }`.
- [ ] **Step 2: Write the failing engine tests** (fake clock, `send` recorder).
  - (b) `setMood("listening")` sends `{ mood: "listening", overlay: "waveform", base: true, lowResource: false }`.
  - (c) `MOOD_TTL_MS` deep-equals `{ listening: 60000, thinking: 60000, speaking: 120000, reading: 60000, remembering: 2500, success: 2500, confused: 3000, error: 4000, reminder: 6000 }`. After 2500 ms, success decays.
  - (d) One-shots (remembering, success, confused, error, reminder) sit over the held mood: `setMood("speaking"); setMood("remembering")` shows speaking again after 2500 ms.
  - (f) `refreshGate()` after `isPetHidden` turns true sends `overlay: "none", base: false`. A fullscreen probe turning true is caught by the 2000 ms poll, which exists only while the overlay is waveform, bob or particles (none while sleeping or idle).
  - (g) `setLevel(1.7)` sends 1, only while listening or speaking, at most once per 50 ms, and re-arms the held TTL (a 90 s dictation keeps listening).
  - (h) Low resource sends `lowResource: true` and replaces particles with none.
- [ ] **Step 3: Run** `node --test test/nyx-mood-map.test.js test/nyx-mood.test.js`. Expected: FAIL (module not found).
- [ ] **Step 4: Implement.** `moodWins` is false for idle, `mini-*` and `STATE_PRIORITY >= 5` (inlined for the browser, which has no `require`). The engine keeps `held` and `oneShot` slots, and polls fullscreen only while a frame overlay is active.
- [ ] **Step 5: Run** both files and `npm test`. Expected: PASS. **Step 6: Commit** "Add the Nyx mood engine, its precedence map and the mood domain".

### Task 2: The theme `moods` key and the Codex atlas mapping

**Files:**
- Modify `src/theme-schema.js`: `validateTheme`, `mergeDefaults` beside `theme.reactions`, and `collectRequiredAssetFiles`.
- Modify `src/theme-context.js`: `getRendererConfig` gains `moods`.
- Modify `src/codex-pet-adapter.js`: `buildThemeJson` gains `moods`, and `ADAPTER_VERSION` goes from 3 to 4.
- Test: `test/theme-moods.test.js`. Also update the version and theme.json expectations in `test/codex-pet-adapter.test.js`.

**Interfaces:** Produces theme.json `moods?: Partial<Record<Mood,string>>`, exported `normalizeMoodBindings(raw)`, and renderer config `moods: Record<Mood, string|null>`.

- [ ] **Step 1: Write the failing tests.**
  - (a) `validateTheme` errors match `/moods\.dancing/` for an unknown key and `/moods\.success must be a file name/` for `3`.
  - (b) `mergeDefaults` basenames `"../../evil/a.svg"` to `"a.svg"`.
  - (c) `collectRequiredAssetFiles` includes `"mood-only.svg"`.
  - (d) An external temp theme whose `moods.reading` file contains `<script>` has no `<script` in its cached copy after `loadTheme`.
  - (e) `buildThemeJson(info).moods` deep-equals `{ idle: "codex-pet-idle-loop.svg", reminder: "codex-pet-waving-loop.svg", success: "codex-pet-jumping-loop.svg", error: "codex-pet-failed-loop.svg", confused: "codex-pet-failed-loop.svg", listening: "codex-pet-waiting-loop.svg", thinking: "codex-pet-running-loop.svg", reading: "codex-pet-review-loop.svg", sleeping: "codex-pet-idle-loop.svg", remembering: "codex-pet-idle-loop.svg", speaking: "codex-pet-idle-loop.svg" }`, and `states.thinking` stays `["codex-pet-review-loop.svg"]`.
  - (f) Cybercat's renderer config has `moods.success === "cybercat-happy.gif"` and `moods.listening === "cybercat-idle.gif"`.
- [ ] **Step 2: Run** `node --test test/theme-moods.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** the key beside `reactions`. The version bump makes `isMaterializedThemeUnchanged` regenerate the existing Codex themes.
- [ ] **Step 4: Run** the new file plus `test/codex-pet-adapter.test.js`, `test/theme-loader.test.js` and `test/theme-schema.test.js`, then `npm test`. Expected: PASS. **Step 5: Commit** "Let themes map Nyx moods and give Codex pets the default atlas mapping".

### Task 3: Mood overlays in the pet render window

**Files:**
- Create `clawd-on-desk/src/nyx-mood-overlay.js` (dual export, `globalThis.NyxMoodOverlay`).
- Modify `src/index.html`:
  - Add `<canvas id="nyx-mood-overlay" width="96" height="40" aria-hidden="true">` inside `#pet-container`.
  - Load `nyx-mood-map.js` and `nyx-mood-overlay.js` before `renderer.js`.
- Modify `src/styles.css`: classes `.nyx-ov-{glow-tilt,tilt,bounce,concern,dim,wave,stretch}` using literal hexes (#22D3EE, #8B5CF6; the pet window does not load `nyx-tokens.css`), the CSS variable `--nyx-tilt`, and a reduced-motion block.
- Modify `src/renderer.js`: subscribe to the mood events. In `onVoiceState` (about line 968), keep only the `#nyx-activity` text.
- Test: `test/nyx-mood-overlay.test.js`.

**Interfaces:**
- Produces: `createOverlayController({ requestFrame, cancelFrame, now, reducedMotion: () => boolean, draw(kind, t, level, { particles }), setClass(cls|null) }) → { apply(change), setLevel(level), isRunning() }`, `FRAME_KINDS = ["waveform","bob","particles"]` and `frameIntervalMs(lowResource): 33|66`.

- [ ] **Step 1: Write the failing tests** (fake frames).
  - (a) A waveform calls `draw` at intervals of 33 ms or more.
  - (b) Low resource makes the gap 66 ms or more, and `particles` is never true.
  - (c) `overlay: "none"` calls `cancelFrame` once and leaves `isRunning()` false. Under reduced motion, `requestFrame` is never called and `setClass` still gets the static class.
  - (e) `setLevel(0.5)` reaches the next `draw`. With no level for 500 ms, waveform and bob use a synthetic level of 0.3 ± 0.2 (never flat while the old chat sends no levels).
  - (g) A `mood:behavior { kind: "prefs", idleStretch: true }` followed by `wake-from-doze` applies `nyx-ov-stretch` once, and never with `idleStretch: false` or under reduced motion.
  - (f) Source checks: `renderer.js` no longer contains `voiceMotion = pet.animate`, and `index.html` loads `nyx-mood-overlay.js` before `renderer.js`.
- [ ] **Step 2: Run** `node --test test/nyx-mood-overlay.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The frame loop re-arms only for `FRAME_KINDS`.
  - `renderer.js` guards with `typeof NyxMoodOverlay !== "undefined"`, so the vm harnesses still load it.
  - `onStateChange` records `lastAgentState`/`lastAgentSvg` and skips its swap while `pickDisplay` says mood. `onMoodChange` swaps through the existing `swapToFile`.
- [ ] **Step 4: Run** the new test with `test/renderer-low-power.test.js` and `test/state-display-svg.test.js`, then `npm test`. Expected: PASS.
- [ ] **Step 5 (QA/integrator, after R1):** in dev Nyx with `-DebugPort 9333`, run `nyx.invoke("mood","set",{mood})` for each of the 11 moods, with `capture.cjs --label mood-<mood>` after each. Expected: 11 PNGs with overlays; with DND on, listening shows none. Run `scripts/nyx-perf.ps1 -Label mood-idle` and `-Label mood-listening` against the D8 budget.
- [ ] **Step 6: Commit** "Draw mood overlays on the pet and gate them on visibility and low-resource mode".

### Task 4: Pet input module (C13) and the hit window

**Files:**
- Create `clawd-on-desk/src/nyx-pet-input.js` (dual export, `globalThis.NyxPetInput`).
- Modify `src/hit.html`: load it before `hit-renderer.js`.
- Modify `src/hit-renderer.js`: replace the click block at lines 150-223 (keep `playReaction(svg, duration)` at 225-231, which `onDropAccepted` uses), and send the drop listener at lines 280-291 to `petInput.onDrop`.
- Test: `test/nyx-pet-input.test.js`. Update `test/hit-renderer.test.js`: its vm context gains `NyxPetInput` and the R2 hitAPI methods.

**Interfaces:**
- Produces exactly C13: `createPetInput(handlers) → { onSingleClick, onDoubleClick, onRapidClicks(count), onLongPress(anchor), onDrop(paths) }`.
- Also produces:
  - `createGestureClassifier(petInput, { now, setTimeoutFn, clearTimeoutFn }) → { pointerDown(x, y, anchor), pointerMove(x, y), pointerUp(), cancel() }`.
  - Constants `CLICK_WINDOW_MS = 400`, `RAPID_WINDOW_MS = 600`, `LONG_PRESS_MS = 500`, `HOVER_DWELL_MS = 700`.
  - `playReaction` kinds `"annoyed"|"flail"`.

- [ ] **Step 1: Write the failing tests** (fake clock).
  - (a) One click opens chat exactly 400 ms after release.
  - (b) Two clicks 200 ms apart start voice once, no later than 600 ms after the first, and never open chat.
  - (c) Clicks at 0, 200 and 590 ms give `onRapidClicks(3)` and `playReaction("annoyed")` 400 ms after the last click. A third click at 610 ms gives a double and then a new single.
  - (d) Four or more clicks give `"flail"`. In the hit harness with a Codex-style theme (`clickLeft`, `clickRight`, `double`, no `annoyed`), `"annoyed"` plays the poke for the first-click side and `"flail"` plays `double`.
  - (e) A 500 ms hold with movement of 3 px or less calls `openRadial({x, y})` once and the release opens nothing. Moving more than 3 px earlier cancels the long press.
  - (f) `onDrop([])` is a no-op, and a path list goes to `dropFiles`.
  - (g) In the hit harness: Ctrl-click still calls `showDashboard`, a click in mini mode still calls `exitMiniMode`, `contextmenu` calls `openRadial`, and a 700 ms hover calls `revealSessionHud`. After a long press fires, a 20 px move calls neither `dragMove` nor `startDragReaction`.
- [ ] **Step 2: Run** `node --test test/nyx-pet-input.test.js test/hit-renderer.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** Resolve a single at 400 ms. Hold a double until 600 ms after the first click. Close a burst 400 ms after its last click. Drag, drag reactions, `canPlayReactionNow()` and `onDropAccepted` stay. The kinds map onto `annoyed`/`double` with today's fallback to the left/right poke.
- [ ] **Step 4: Run** both files and `npm test`. Expected: PASS. **Step 5: Commit** "Move pet clicks into a tested input module with double-click voice and long press".

### Task 5: Drop routing and the `pets` domain

**Files:** Create `clawd-on-desk/src/nyx-drop-router.js` and `src/nyx-ui-pets.js`. Test: `test/nyx-drop-router.test.js`.

**Interfaces:**
- Produces:
  - `type DropFile = { path, name, ext, kind: "document"|"spreadsheet"|"image"|"unsupported", sizeBytes, tooLarge }`.
  - `classifyDrop(paths, statFn) → Promise<{ kind: "terminal", dir } | { kind: "dropcard", files: DropFile[] } | null>`.
  - `MAX_DROP_BYTES = 10485760`, matching `documents.py`.
  - `createDropStore() → { put(files), take(): DropFile[] }`.
  - `register(registry, { dropStore, gallery })`, adding domain `pets` with `getDrop()`.

- [ ] **Step 1: Write the failing tests.**
  - (a) One folder gives `{ kind: "terminal", dir }` (today's #459).
  - (b) Kinds: `.pdf .docx .txt .md` are document, `.xlsx .csv` spreadsheet, `.png .jpg .jpeg .bmp` image, and `.exe .zip` unsupported.
  - (c) A file of 10,485,761 bytes is `tooLarge`.
  - (d) At most 5 files are kept, and folders mixed with files are skipped.
  - (e) A failed stat drops that path; if every stat fails the result is `null`.
- [ ] **Step 2: Run** `node --test test/nyx-drop-router.test.js`. Expected: FAIL. **Step 3: Implement** from a lowercase extension table. Main wiring is in R2. **Step 4: Run** again. Expected: PASS. **Step 5: Commit** "Route pet drops to a document card and keep folder drops opening a terminal".

### Task 6: The dropcard surface

**Files:**
- Create in `nyx-ui/src/surfaces/dropcard/`: `DropCard.tsx`, `actions.ts` and `DropCard.test.tsx`.
- Create `nyx-ui/src/lib/bridge/pets.ts` exporting `getDrop()`, `galleryList(q)`, `galleryPreview(slug)` and `galleryInstall(slug)`, each a `bridge.invoke("pets", ...)` call.
- Modify the `dropcard` entry in `src/nyx-ui-surfaces.js` (after R3).

**Interfaces:**
- Produces: `actionsFor(kind, ext): DocAction[]`, where `DocAction` is the C14 action union, and `DropCard({ bridge })`.

- [ ] **Step 1: Write the failing tests.**
  - (a) `.pdf` gives `["summarize","extract","ask","risks"]`; `.docx` gives the same plus `"rewrite"`; `.txt` and `.md` give `["summarize","extract","ask","rewrite","translate"]`.
  - (b) Spreadsheets give `["summarize","extract","ask"]`: they are analysed in code and only narrated by the model.
  - (c) Images give `["extract","ask","translate"]`: OCR text only, no image understanding.
  - (d) Multi-file rule: actions come from the first supported, not-too-large file, and apply to every file of the same kind. Other files are listed as "Skipped". Two PDFs and a PNG give four PDF buttons, and the call carries both PDF paths.
  - (e) For `Report.pdf` the card shows four buttons, and clicking "Identify risks" calls `bridge.invoke("chat", "startWithDocument", { paths: ["C:\\Report.pdf"], action: "risks" })` and then `closeSurface`.
  - (f) A `tooLarge` file shows "Nyx reads files under 10 MB" and no buttons.
- [ ] **Step 2: Run** `npm --prefix nyx-ui test -- src/surfaces/dropcard`. Expected: FAIL.
- [ ] **Step 3: Implement** with shadcn Card/Button and lucide icons. Entry: `{ width: 340, height: 280, frame: false, transparent: true, alwaysOnTop: true, anchor: "pet", idleCloseMs: 60000, material: "none" }`.
- [ ] **Step 4: Run** the tests. Expected: PASS. **Step 5 (QA/integrator):** drop a PDF on the dev pet and run `capture.cjs --label dropcard`. **Step 6: Commit** "Add the drop card that offers document actions by file type".

### Task 7: Idle stretch, sit-on-taskbar, cursor-follow and roaming rows

**Files:**
- Create `clawd-on-desk/src/nyx-pet-behaviors.js`.
- Modify `src/roam.js`:
  - Export `moveTo(x, y): boolean`. It goes through `animateTo`, returns false when roaming is not allowed or the target is under `ROAM_MIN_DIST`, and does not schedule another roam.
  - `animateTo` calls `ctx.applyState("roam", ctx.getRoamSvg ? ctx.getRoamSvg(dx) : undefined)`.
- Test: `test/nyx-pet-behaviors.test.js`, plus cases in `test/roam.test.js`.

**Interfaces:**
- Consumes `getVisibleContentMargins` (`pet-window-runtime.js`) and `roam.moveTo`.
- Produces:
  - `pickTaskbarTarget(bounds, wa, visibleBottomMargin, randomFn) → { x, y: wa.y + wa.height - bounds.height + visibleBottomMargin }`.
  - `cursorTiltDeg(petCenterX, cursorX)`: clamp `(cursorX - petCenterX) / 400 * 8` to -8..8 and round.
  - `roamSvgFor(dx, reactions) → reactions.drag.fileLeft|fileRight|undefined`.
  - `createPetBehaviors({ prefs, probes, send, roam, setIntervalFn, clearIntervalFn }) → { refresh(), onDragEnd(), dispose() }`, which sends `mood:behavior { kind: "prefs", idleStretch }` and `mood:tilt { deg }`.

- [ ] **Step 1: Write the failing tests.**
  - (a) `pickTaskbarTarget({width:200,height:220}, {x:0,y:0,width:1920,height:1032}, 18, () => 0.5)` gives `{ x: 860, y: 830 }`.
  - (b) `cursorTiltDeg(500, 1100)` is 8, `(500, 300)` is -4, and `(500, 520)` is 0.
  - (c) Sit is one move per trigger. With `nyxSitOnTaskbar` on, `refresh()` and `onDragEnd()` each call `roam.moveTo` once and arm no timer. With it off, they never call it.
  - (d) Cursor-follow polls every 100 ms only with the pref on, no eye tracking and an open gate. It sends only when the degree changes; pref off clears the interval and sends `{ deg: 0 }`.
  - (e) With all prefs off, zero intervals exist, and `refresh()` sends `{ kind: "prefs", idleStretch: false }`. The stretch itself rides the existing `wake-from-doze` signal in the renderer (Task 3 (g)), so it needs no poll.
  - (f) roam: `moveTo` 50 px away returns false. For a Codex theme, `roamSvgFor(-30, reactions)` is `"codex-pet-running-left-loop.svg"` and `animateTo` passes it to `applyState`.
- [ ] **Step 2: Run** `node --test test/nyx-pet-behaviors.test.js test/roam.test.js`. Expected: FAIL. **Step 3: Implement**; the main wiring is in R2. **Step 4: Run** both files and `npm test`. Expected: PASS. **Step 5: Commit** "Add idle stretch, sit-on-taskbar, cursor-follow tilt and directional roaming".

### Task 8: Import the 8x11 v2 atlas

**Files:** Modify `src/codex-pet-adapter.js`: the size check at line 148, `validatePngAtlasAlpha`, the `generateWrapperSvg` image height and `packageInfo`. Test: `test/codex-pet-adapter-v2.test.js` (copy the `makeVp8lWebp` helper from the existing adapter test).

**Interfaces:**
- `ATLAS_V2 = { width: 1536, height: 2288, columns: 8, rows: 11, frameWidth: 192, frameHeight: 208 }`.
- `detectAtlasLayout({ width, height }) → ATLAS|ATLAS_V2|null`.
- `generateWrapperSvg({ rowKey, mode, spritesheetHref, atlasHeight = 1872 })`.
- `packageInfo.atlasVersion: 1|2`.

- [ ] **Step 1: Inspect real v2 pets and record the extra rows.**
  - Planning found that 577 of 5,477 Petdex pets are v2. `sakiko-pixel-pet` is 1536x2288, which the validator rejects today. Its pet.json says "sixteen look directions"; the README says the two rows are "available to the consuming client".
  - Fetch the `zipUrl` of sakiko-pixel-pet, ovsyankin and inori-yuzuriha into a new scratch folder.
  - Screenshot rows 9-10 with `msedge --headless --screenshot=<out>.png --window-size=1536,416 crop.html`, where `crop.html` shows `background: url(spritesheet.webp) 0 -1872px`. Read the PNGs.
  - Expected: a comment above `ATLAS_V2` naming the pets checked and the frame order, or "rows 9-10 vary per pet; Nyx ignores them".
- [ ] **Step 2: Write the failing tests.**
  - (a) A 1536x2288 VP8L package validates with `atlasVersion` 2.
  - (b) A 1536x1872 package still validates, with `atlasVersion` 1.
  - (c) 1536x2000 fails with `/1536x1872 or 1536x2288/`.
  - (d) PNG pixels in row 10 column 7 pass; the same pixels in row 3 column 7 still fail with `/unused atlas cell row 3 column 7/`.
  - (e) `spriteVersionNumber: 2` on a 1536x1872 sheet warns `/declares v2/`.
  - (f) `atlasHeight: 2288` gives `height="2288"`, and v1 output is byte-identical to before.
- [ ] **Step 3: Run** `node --test test/codex-pet-adapter-v2.test.js`. Expected: FAIL.
- [ ] **Step 4: Implement.** Validate rows 0-8 only and thread `packageInfo.image.height` into the wrappers.
- [ ] **Step 5: Run** with `test/codex-pet-adapter.test.js` and `test/codex-pet-importer.test.js`. Expected: PASS. **Step 6: Commit** "Import Codex pets drawn on the 8x11 v2 atlas".

### Task 9: Petdex gallery backend

**Files:**
- Create `clawd-on-desk/src/nyx-pet-gallery.js` and `test/fixtures/petdex/manifest-sample.json`.
- Modify `src/codex-pet-main.js` (expose `importFromUrl`) and `src/nyx-ui-pets.js`.
- Test: `test/nyx-pet-gallery.test.js`, plus a case in `test/codex-pet-main.test.js`.

**Interfaces:**
- Consumes importer `downloadHttpsBuffer(url, { maxBytes, timeoutMs })`, `normalizeRemotePetUrl`, `importCodexPetFromUrl`, and codex-pet-main's internal `materializeAndActivateImportedPet`.
- Produces:
  - Constants `MANIFEST_URL = "https://petdex.dev/api/manifest"`, `ASSET_HOST = "assets.petdex.dev"`, `MAX_MANIFEST_BYTES = 8388608`, `DEADLINE_MS = 20000`, `CACHE_MS = 600000`.
  - `type GalleryPet = { slug, displayName, kind, submittedBy, zipUrl, spritesheetUrl, atlasVersion: 1|2 }`.
  - `parsePetdexManifest(json) → { generatedAt, total, pets }`.
  - `createPetGallery({ download, importFromUrl, now, setTimeoutFn }) → { list({ query?, offset?, limit?, refresh? }), preview(slug): Promise<{ dataUrl }>, install(slug): Promise<{ status: "ok"|"cancel"|"error", themeId?, message? }> }`.
  - Codex-pet-main `importFromUrl(url)` with the same result type.
  - Domain `pets` gains `galleryList`, `galleryPreview` and `galleryInstall`.

- [ ] **Step 1: Save and verify the fixture.**
  - Run `curl -sSL https://petdex.dev/api/manifest`. It returns a 307 redirect to `assets.petdex.dev/manifests/petdex-v1.json`, about 2 MB.
  - Keep `generatedAt`, `total` and four pets, one of them v2.
  - Field names seen while planning: `slug`, `displayName`, `kind`, `submittedBy`, `spritesheetUrl`, `petJsonUrl`, `zipUrl` and `spriteVersionNumber`. If they differ, fix the types first.
  - Install from `zipUrl`. The `petJsonUrl` route fails: pet.json names `spritesheet.webp`, but the hosted file is `sprite.webp`.
- [ ] **Step 2: Write the failing tests.**
  - (a) The fixture parses to 4 exact pets, one with `atlasVersion` 2.
  - (b) An entry is dropped if `zipUrl` is on another host, uses `http:`, does not end in `.zip`, or the slug is missing.
  - (c) `list({ query: "homel" })` finds Homelander. `limit` is capped at 60, and a second call within 600000 ms does not download again.
  - (d) Constructing the gallery downloads nothing.
  - (e) The download uses `maxBytes: 8388608`. A download still pending at 20000 ms rejects with `/timed out/`, and an oversize download rejects.
  - (f) `install("homelander")` passes the fixture `zipUrl` to `importFromUrl`. An unknown slug returns an `error` status matching `/unknown pet/`.
  - (g) `preview` uses `maxBytes: 16777216` and returns `data:image/webp;base64,`.
  - (h) Codex-pet-main `importFromUrl` materialises the pet and calls `applyCommand("setThemeSelection", ...)`.
- [ ] **Step 3: Run** `node --test test/nyx-pet-gallery.test.js test/codex-pet-main.test.js`. Expected: FAIL.
- [ ] **Step 4: Implement** the deadline as `Promise.race` against `setTimeoutFn`, because the importer timeout only covers an idle socket. Apply `normalizeRemotePetUrl` and the host check before every download.
- [ ] **Step 5: Run** again. Expected: PASS. **Step 6: Commit** "Add a user-initiated Petdex gallery backend that installs through the importer".

### Task 10: Pet gallery surface

**Files:**
- Create in `nyx-ui/src/surfaces/gallery/`: `Gallery.tsx` and `Gallery.test.tsx`.
- Create `nyx-ui/src/surfaces/palette/actions/pets.ts` (C15).
- Modify `nyx-ui/src/lib/bridge/pets.ts` and the `gallery` entry in `src/nyx-ui-surfaces.js`.

**Interfaces:**
- `Gallery({ bridge })`.
- Palette action `{ id: "pets.gallery", title: "Browse pets", section: "Pets", keywords: ["pet","gallery","petdex"], invoke: { domain: "app", method: "openSurface", payload: { id: "gallery" } } }`, which needs R3.

- [ ] **Step 1: Write the failing tests.**
  - (a) Mounting fetches nothing and shows "Browse pets from petdex.dev" with a "Load gallery" button.
  - (b) Clicking it lists 30 pets with a "v2" badge where it applies, and Next requests `offset: 30`.
  - (e) Install disables itself while pending, then shows "Installed and switched to <name>". An error shows its message and "Try again".
  - (f) A rejected list shows "Gallery unavailable offline".
- [ ] **Step 2: Run** `npm --prefix nyx-ui test -- src/surfaces/gallery`. Expected: FAIL.
- [ ] **Step 3: Implement** with shadcn Input, Card, Button and Badge. Entry: `{ width: 720, height: 560, frame: true, transparent: false, alwaysOnTop: false, anchor: "center", idleCloseMs: 180000, material: "mica" }`.
- [ ] **Step 4: Run** again. Expected: PASS. **Step 5 (QA/integrator):** open with `--nyx-open=gallery`, click Load, run `capture.cjs --label gallery`. **Step 6: Commit** "Add the in-app pet gallery".

### Task 11: Atlas packer and validator, starter set and the Nyx pet package

**Files:**
- Create `clawd-on-desk/scripts/make-pet-atlas.cjs`.
- Create `test/make-pet-atlas.test.js` and `test/bundled-pets.test.js`.
- Create `assets/source/nyx-pet/pet.json` and `assets/source/nyx-pet/ART-BRIEF.md`.
- Create `assets/source/pets/<slug>/` (the starter packages) and the generated `themes/<slug>/`.
- Modify `clawd-on-desk/NOTICE.md`: add a "Bundled pets" section.

**Interfaces:**
- CLI `node scripts/make-pet-atlas.cjs pack --frames <dir> --out <png>`, taking frames named `<rowKey>-<n>.png` at 192x208 RGBA.
- CLI `validate <packageDir>`: exit 0, or 1 with one error per line.
- CLI `theme <packageDir> --id <id> --out themes`.
- Exports `encodePngRgba(w, h, rgba)`, `decodePngRgba(buf) → { width, height, rgba }`, `packAtlas(frames: Map<string, Buffer[]>)` and `checkAnimates(rgba, width): string[]`.

- [ ] **Step 1: Write the failing tests.**
  - (b) Frames in the `ATLAS_ROWS` counts (6, 8, 8, 4, 5, 8, 6, 6, 6) pack into a 1536x1872 sheet that `validateCodexPetPackage` accepts.
  - (c) A missing `waving-3.png` fails with `/waving needs 4 frames/`.
  - (d) The acceptance check "all 9 rows animate": `checkAnimates` reports `/row jumping frame 2 is empty/` for a frame under 1% opaque, and `/row idle does not animate/` when the idle frames are identical.
  - (e) `theme` writes `source: { type: "codex-pet", id, bundled: true }` with no absolute path, the Task 2 moods, the sheet and all 12 `WRAPPER_SPECS` files. `themeLoader.loadTheme(id)` succeeds.
  - (f) `bundled-pets.test.js`: every folder in `assets/source/pets` has `themes/<slug>/theme.json`, passes `validate`, and has a `NOTICE.md` entry with its slug and Petdex URL. When `assets/source/nyx-pet/spritesheet.png` exists, the same holds for `themes/nyx`.
- [ ] **Step 2: Run** `node --test test/make-pet-atlas.test.js test/bundled-pets.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** with `zlib` only: write filter 0, and read filters 0-4 of non-interlaced 8-bit RGBA. Fetch the four starter pets (Q1) from their `zipUrl`, run `theme` on each, and add NOTICE entries (name, submitter, URL, date). `assets/source/` is not packaged; `themes/**/*` already is.
- [ ] **Step 4: Write the Nyx pet package and brief.**
  - `pet.json`: `{ "id": "nyx", "displayName": "Nyx", "description": "The original Nyx companion.", "spritesheetPath": "spritesheet.png" }`.
  - `ART-BRIEF.md` covers:
    - Character: from `assets/source/nyx-base.png`, with a Midnight #0B0D14 outline and Violet #8B5CF6 and Cyan #22D3EE accents.
    - Format: 192x208 cells, a shared baseline and a transparent background.
    - Rows and frame counts (`ATLAS_ROWS` order): idle 6 (breathing, blink, tail), running-right 8, running-left 8, waving 4 (greeting, reminder), jumping 5 (success), failed 8 (concerned, never alarming), waiting 6 (ears up), running 6 (thinking), review 6 (eyes scanning).
    - Acceptance: `validate` exits 0, `checkAnimates` returns nothing, and QA captures each row.
- [ ] **Step 5: Run** both test files and `npm test`. Expected: PASS; the Nyx checks skip until the art exists. **Step 6: Commit** "Add the pet atlas packer and validator, bundle the starter pets and brief the Nyx pet art".

### Task 12: Make the Nyx pet the default without changing existing users' themes

**Files:** Modify `src/default-theme.js` (`DEFAULT_THEME_ID` from "cybercat" to "nyx"). Test: `test/default-theme-nyx.test.js`.

- [ ] **Step 1: Gate (spec R1, B5).** Start only when `make-pet-atlas.cjs validate assets/source/nyx-pet` exits 0 and QA has captured all 9 rows. Until then cybercat stays the default.
- [ ] **Step 2: Write the failing tests.**
  - (a) `DEFAULT_THEME_ID === "nyx"`.
  - (b) `migrate({ version: 11 })` gives `theme: "cybercat", version: 12`.
  - (c) `migrate({ version: 11, theme: "hamster" })` keeps hamster.
  - (d) `validate({})` (a fresh install) gives `theme: "nyx"`.
  - (e) `loadTheme("nyx")` resolves all 11 moods.
- [ ] **Step 3: Run** `node --test test/default-theme-nyx.test.js`. Expected: FAIL. **Step 4: Implement** the constant, and ask the integrator for R5 and R6.
- [ ] **Step 5: Run** again with `npm test`; `test/prefs.test.js` must pass at version 12. Expected: PASS. **Step 6: Commit** "Make the original Nyx pet the default theme for new installs".

---

## Plan notes (reality versus the brief)

- **Folder drops:** `pet-interaction-ipc.js:145` opens a terminal at a dropped folder (#459). Folders keep that; files go to the dropcard (Q2).
- **Sanitizer:** `theme-sanitizer.js` only sanitizes SVG content, and `theme-assets-cache.js:182` already covers every external SVG. The `moods` work therefore lives in `theme-schema.js`.
- **Built-in themes** are calico, cloudling, cybercat, hamster and template (`theme-state-ui.md` names `themes/clawd/`). The default must load without a userData sync, so bundled Codex pets become built-in themes. Codex themes have `miniMode.supported: false` and no eye tracking, so the Nyx default loses mini mode (Q3).
- **Documents:** OCR is clipboard-only (`nyx-tools.js`, R7). `documents.py` reads pdf, docx, xlsx, txt, md and csv up to 10 MB.
- **Gallery installs** write to `~/.codex/pets` (the importer default), outside the dev profile. QA must not click Install in a dev run.
- `lowPowerIdleMode` is separate from `nyxLowResource`.

## Requests to the integrator

- **R1** `src/preload.js` `electronAPI`: add `onMoodChange`, `onMoodLevel`, `onMoodBehavior` and `onMoodTilt`, each `(cb) => ipcRenderer.on("mood:change"|"mood:level"|"mood:behavior"|"mood:tilt", (_, p) => cb(p))`.
- **R2** `src/preload-hit.js`: `openChat`, `startVoice`, `openRadial(anchor)` and `dropFiles(paths)` send `"nyx-pet:action"` with `{ action, anchor?, paths? }`. In `src/main.js`:
  - Create the mood engine (`send` to `win.webContents`; probes `petWindowRuntime.isPetHidden()`, `doNotDisturb`, `miniMode`, `_isForegroundFullscreen()`, `nyxLowResource`) and call `installMoodEngine`.
  - In the `voiceState` context (line 1697), also call `setMood(state)` when the state is in `MOODS`.
  - Call `moodEngine.refreshGate()` on hide, show, DND and mini changes.
  - Route `nyx-pet:action` to `chat.open({ mode: "compact" })`, `chat.startVoice()`, `nyxUiHost.open("radial")` (`showContextMenu` until A3 lands), or `classifyDrop`. A terminal result goes to the existing `openTerminalAt`; otherwise call `dropStore.put`, open `dropcard` and send `pet-drop-accepted` back to the hit window.
  - Create `createPetBehaviors` and call `onDragEnd()` from `drag-end`. Give `initRoam` `getRoamSvg: (dx) => roamSvgFor(dx, theme.reactions)`.
- **R3** Contracts:
  - C4: add surfaces `dropcard` and `gallery`.
  - C3: add domain `pets`, with `mood` and `pets` lines in `nyx-ui-domains.js`.
  - C7: add `mood.level({ level })` and the four `mood:*` push channels.
  - `app` domain: add `openSurface({ id })` for palette actions.
- **R4** C8 and `prefs.js`: `nyxLowResource` (false, already in C8), `nyxIdleStretch` (true), `nyxSitOnTaskbar` (false) and `nyxCursorFollow` (false). Ask A2 to show all four under Settings, Appearance, with a "Browse pets" button that opens `gallery`.
- **R5** `prefs.js`: set `CURRENT_VERSION = 12` and add `if (out.version < 12) { if (!("theme" in out)) out.theme = "cybercat"; out.version = 12; }`, following the v10 precedent.
- **R6** Ask A2 to put `"nyx"` first in `BUILTIN_THEME_PRIORITY` (`settings-tab-theme.js`) when Task 12 lands.
- **R7** Ask A1:
  - `chat.startWithDocument` must OCR image files (Windows.Media.Ocr from a path) and compute spreadsheet statistics in code.
  - Send `mood.level` at 20 Hz or less from the mic meter and TTS output.
  - Call `mood.set` for thinking, reading, remembering, success and error.

## Questions for the owner

1. Which four Petdex pets ship as the starter set? If you don't choose, the team picks four v1 creature pets.
2. Should dropping a folder on the pet keep opening a terminal (the upstream feature), or should folders do nothing?
3. The Nyx pet (like every Codex-format pet) has no mini mode: edge-snapping into the screen edge would be unavailable while it is the default. Is that acceptable, or should mini mode stay with cybercat until the Nyx art includes mini rows?
