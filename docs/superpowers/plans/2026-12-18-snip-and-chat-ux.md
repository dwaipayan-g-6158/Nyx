# Snip to ask, a calmer compact chat and hands-free voice: Implementation Plan

> **Superseded in part, 2026-12-21.** The rules below that a snip stays on this PC, that its picture is kept in memory only, and that a conversation which read a snip stays on the local model were replaced on purpose: with Claude connected and the chat not Incognito, the picture and its text go to Claude with each question, and Nyx keeps them encrypted beside the conversation for 3 days. See the 2026-12-21 entries in `CHANGELOG.md` and "Snip a screen area" in `docs/USER-GUIDE.md`. The rest of this document is unchanged.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A region snip beside Attach that reads the selected screen area into the chat, a hover strip that closes when chat opens, toasts that land on their text, hands-free voice that stops when nobody talks, and a more compact chat.

**Architecture:** Host (Electron main, `clawd-on-desk/src`) gets a snip module that hides Nyx's windows, captures each display, shows a dimmed overlay per display, crops the dragged region and reads it with the existing Windows OCR; a new `chat.snip` method hands the result to the chat. The chat session (`clawd-on-desk/nyx-ui/src/lib/chat`) keeps the snip as a new attachment kind that adds its text to each model turn. Voice reuses the existing hands-free loop. Everything else is small edits to existing modules. The Claude image path is stage 2 and not in this plan.

**Tech Stack:** Electron (main process, `desktopCapturer`, `nativeImage`), Windows OCR through PowerShell, React 19 and Vitest in `nyx-ui`, `node:test` for host tests.

**Spec:** `docs/superpowers/specs/2026-12-18-snip-and-chat-ux-design.md` (read it first; this plan only records the decisions it leaves to the implementer).

## Global Constraints

- Windows x64 only for the snip; the button is hidden elsewhere. No Python or gateway changes in this plan.
- Selection under 8x8 points is ignored; 60 s with no selection cancels; the cropped image's long edge is capped at 2000 px; the snip's text sent to the model is cut at 3,000 characters with the cut said out loud.
- End of turn after 1.0 s of quiet (16,000 samples at 16 kHz; today 12,800) and at least 0.18 s of voice (2,880 samples). No speech within 15 s is an empty round; two empty rounds in a row end hands-free with the notice "Stopped listening".
- Compact chat: header 36 px, voice row 36 px, thread at least about 55% of the window height with a chip and the voice row showing.
- Full-display frames and the cropped image live in memory only. The only file written is the OCR temp file, deleted in a `finally`. Nothing screen-derived goes to logs, vault or `memory.observe`.
- Tests and checks never capture the owner's real windows: unit tests and the Electron smoke use synthetic frames; the one real-capture check uses a Nyx-owned fixture window and keeps it visible while hiding everything else.
- Commit messages are plain imperative sentences with no type prefix and no Claude trailer. `.ps1` files stay ASCII. Never touch `%APPDATA%\nyx`. Only one Nyx runs at a time (port 18765): check before any `nyx-dev start` or smoke, and stop to ask the owner if one is running.
- Run commands from the worktree root `C:\LABS\ONGOING\Nyx\.claude\worktrees\snip-and-chat-ux`. Host tests: `node --test clawd-on-desk/test/<file>.test.js`. UI tests: `npm --prefix clawd-on-desk/nyx-ui test -- <path>`.

## Review Focus

Inputs and conditions the spec implies but no spec sentence tests; each has a test in the task named:

1. OCR returns nothing, or throws (no OCR language installed): the owner sees "No text found" or the error, nothing is attached, the temp file is gone (Task 7).
2. The scissors clicked twice, or a second snip started while one is running: refused, one overlay set only (Tasks 7, 8).
3. An overlay closed from outside (Alt+F4, display unplugged, window destroyed) mid-snip: resolves as cancelled and every Nyx window gets its opacity back (Task 8).
4. A second monitor left of or above the primary (negative origin) at 150% scale: the crop lands on the dragged pixels (Task 7).
5. Toast text that is huge, has control characters, or markdown and links, and a toast clicked after the chat window was closed: shown as plain text, capped, chat opens (Tasks 2, 3).

---

## File Structure

Create (host): `src/nyx-hud-chat-guard.js`, `src/nyx-snip.js` (pure helpers and orchestration, all Electron parts injected), `src/nyx-snip-overlay.js` (real Electron windows, IPC and dependency factory), `src/nyx-snip.html`, `src/nyx-snip-renderer.js`, `src/preload-nyx-snip.js`; tests `test/nyx-hud-chat-guard.test.js`, `test/nyx-snip.test.js`, `test/nyx-snip-overlay.test.js`, `test/nyx-snip-smoke.cjs`, `test/nyx-snip-fixture.cjs`.
Create (UI): `nyx-ui/src/lib/chat/snip.ts` and `snip.test.ts`.
Modify (host): `src/nyx-ui-chat-window.js`, `src/nyx-ui-chat.js`, `src/nyx-ui-tasks.js`, `src/main.js`, `scripts/nyx-dev.ps1` (smoke list), tests beside each.
Modify (UI): `lib/chat/{types,ports,session,wav,recorder,voice-loop}.ts` and their tests; `surfaces/chat/{ChatSurface,Composer,Header,MessageList,NarrationToast,OfflineBanner,strings}.tsx|ts`, `chat.css`, `voice/VoicePanel.tsx` and their tests; `docs/USER-GUIDE.md`; `docs/superpowers/LEDGER.md`.
Paths without a prefix are under `clawd-on-desk/` (UI paths under `clawd-on-desk/nyx-ui/src/`).

---

### Task 1: Hover strip closes when chat opens

**Files:** Create `src/nyx-hud-chat-guard.js`, `test/nyx-hud-chat-guard.test.js`. Modify `src/nyx-ui-chat-window.js`, `src/nyx-ui-chat.js`, `src/main.js`, `test/nyx-ui-chat-window.test.js`.

**Interfaces:**
- Produces: `createHudChatGuard({ getHud, syncHud, isChatOpen }) -> { onChatOpen(): void, allowReveal(): boolean }`; `createChatWindow` option `onOpen?: () => void`; `nyxUiDeps.onChatOpen`.

- [ ] **Step 1: Install and baseline.** `npm --prefix clawd-on-desk ci`, `npm --prefix clawd-on-desk/nyx-ui ci`; then `npm --prefix clawd-on-desk test`, `npm --prefix clawd-on-desk/nyx-ui run typecheck`, `npm --prefix clawd-on-desk/nyx-ui test`. Record the three pass counts for the final report. Expected: all pass. If a baseline test fails, stop and report it before changing anything.
- [ ] **Step 2: Write failing guard tests** in `test/nyx-hud-chat-guard.test.js`: `onChatOpen calls clearReveal then syncHud, in that order`; `onChatOpen still syncs when getHud returns null or clearReveal is missing`; `getHud throwing does not throw out of onChatOpen`; `allowReveal is false while isChatOpen() is true and true otherwise`.
- [ ] **Step 3: Write failing window tests** in `test/nyx-ui-chat-window.test.js`: `open() calls onOpen before host.open`; `adopt() of a new window calls onOpen`; `adopt() of the already bound window does not`; `a throwing onOpen does not stop the window opening`.
- [ ] **Step 4: Run both files; expect failures** (`node --test clawd-on-desk/test/nyx-hud-chat-guard.test.js clawd-on-desk/test/nyx-ui-chat-window.test.js`).
- [ ] **Step 5: Implement.** Guard module as specified (try/catch around `getHud`). In `createChatWindow` call `options.onOpen` inside try/catch at the start of `open()` (before `host.open`) and in `adopt()` only when it binds a new window. In `nyx-ui-chat.js` pass `onOpen: () => { if (typeof deps.onChatOpen === "function") deps.onChatOpen(); }`. In `main.js` create the guard once after `_sessionHud` exists (`getHud` returns `_sessionHud`, guarded against use before initialisation; `syncHud` calls `syncSessionHudVisibility()`; `isChatOpen` reads `nyxChat()`'s `isOpen()`), set `nyxUiDeps.onChatOpen` to `guard.onChatOpen` (a getter or late-bound function, because `nyxUiDeps` is built before `_sessionHud`), and make the `revealSessionHud` handler return early unless `guard.allowReveal()`. A pinned HUD is left alone (`shouldShow` keeps it visible).
- [ ] **Step 6: Run the two test files and the full host suite; expect pass.**
- [ ] **Step 7: Commit** `Close the session strip before chat opens and keep it hidden while chat is open`.

### Task 2: Display-only notes in the chat session

**Files:** Modify `lib/chat/types.ts`, `lib/chat/session.ts`, `lib/chat/ports.ts`, `surfaces/chat/MessageList.tsx`, `surfaces/chat/ChatSurface.tsx`; tests `session.test.ts`, `MessageList.test.tsx`, `ChatSurface.test.tsx`.

**Interfaces:**
- Produces: `ChatMessage.note?: boolean`; `Intent.note?: string`; `session.say(text: string): void` (adds `{ role: "assistant", canRegenerate: false, note: true }`, text capped at 500 characters).

- [ ] **Step 1: Write failing tests.** `session.test.ts`: `say adds a flagged assistant message`; `a note is not in the turns sent to the model` (inspect the fetch body: after `say("Reminder: call Rahul")` and `send("hi")` the turns are exactly `[{ role: "user", content: "hi" }]` plus seed); `a note is not saved` (the conversations fake's `save` receives no message with that text). `MessageList.test.tsx`: `a note renders as plain text` (content `[x](https://evil.example) **b**` appears literally, no link element). `ChatSurface.test.tsx`: `an intent with a note shows it in the thread` (deliver via the existing intent seam used by the ask-intent test).
- [ ] **Step 2: Run them; expect failures.**
- [ ] **Step 3: Implement** `say`; `contextMessages()` and `persist()` skip `note` messages; `MessageList` renders a note's content as plain text instead of `Markdown`; `ChatSurface.onIntent` calls `rt.session.say(i.note)` when `typeof i.note === "string" && i.note.trim()`.
- [ ] **Step 4: Run the three test files and the whole nyx-ui suite plus typecheck; expect pass.**
- [ ] **Step 5: Commit** `Show a note in the chat thread without sending or saving it`.

### Task 3: Toast clicks open chat on their text

**Files:** Modify `src/nyx-ui-chat-window.js`, `src/nyx-ui-chat.js`, `src/nyx-ui-tasks.js`, `src/main.js`; tests `test/nyx-ui-chat-window.test.js`, `test/nyx-ui-chat.test.js`, `test/nyx-ui-tasks.test.js`.

**Interfaces:**
- Consumes: `Intent.note` (Task 2). Produces: `normalizeNote(text: unknown): string` exported from `nyx-ui-chat-window.js` (non-string gives "", control characters become spaces, whitespace collapsed, trimmed, capped at 500); `createDefaultNotify({ Notification, onClick, icon }) -> (text: string, opts?: { silent?: boolean }) => void` exported from `nyx-ui-tasks.js`; `nyxUiDeps.onNotifyClick(text: string)`.

- [ ] **Step 1: Write failing tests.** Window: `open() delivers intent.note normalized` (control characters, 2,000 characters, a non-string); intents without a note are unchanged. Chat: `clicking the narration toast, with the chat window closed, opens compact chat with the narration line as the note`. Tasks: `the reminder toast shows the task text`; `clicking it calls onClick with the text`; `it keeps a reference to a shown toast until click, close or failed` (check the internal set size through a fake Notification class that is an EventEmitter with `show()`); `it works without onClick`; `it is silent when opts.silent`.
- [ ] **Step 2: Run them; expect failures.**
- [ ] **Step 3: Implement.** `open()` runs `intent.note` through `normalizeNote` and drops it when empty. Narration toast `onClick` becomes `open({ mode: "compact", note: text })`. `createDefaultNotify` mirrors the reference-keeping in `nyx-ui-chat.js`'s `defaultNotify` (at most 10 live toasts). `create(deps)` uses `deps.notify` when given, else `createDefaultNotify({ Notification: require("electron").Notification, onClick: deps.onNotifyClick, icon: require("./nyx-brand-icon").nyxBrandIcon() })`. In `main.js`, `onNotifyClick` opens the new chat with `{ mode: "compact", note: "Reminder: " + text }` when `nyxChat()` exists, else `openMinicpmChat()`. The old chat's own reminder toast (`minicpm-chat.js`) is left alone.
- [ ] **Step 4: Run the three files and the full host suite; expect pass.**
- [ ] **Step 5: Commit** `Open chat on the toast's text when a Nyx toast is clicked`.

### Task 4: One-second pause and a voice-start hook

**Files:** Modify `lib/chat/wav.ts`, `lib/chat/recorder.ts`; tests `wav.test.ts`, `recorder.test.ts`.

**Interfaces:**
- Produces: `END_OF_TURN_SAMPLES = 16_000`, `MIN_VOICE_SAMPLES = 2_880` exported from `wav.ts`; `silenceDetector(onVoice?: () => void): (samples: Float32Array) => boolean`; `RecorderOptions.onVoice?: (() => void) | null`.

- [ ] **Step 1: Write failing tests.** `wav.test.ts`: `ends a turn only after 16,000 quiet samples following voice` (feed voiced 1024-sample frames until 2,880 reached, then quiet frames: false at 15,360 quiet samples, true once 16,000 is reached); `onVoice fires once when voice first reaches 2,880 samples`; `a click shorter than 2,880 samples never fires onVoice`. Update any existing expectation that encodes 12,800. `recorder.test.ts`: `onVoice alone (no onSilence, no onPreview) still starts the analysis path and fires`; `onSilence still fires as before`.
- [ ] **Step 2: Run; expect failures.**
- [ ] **Step 3: Implement.** Detector calls `onVoice` the first time `voiced >= MIN_VOICE_SAMPLES`; end-of-turn uses the two constants. In `recorder.ts` run the detector when `o.onSilence || o.onVoice`, call `o.onSilence()` only when the detector returns true and `onSilence` is set, and start the audio-graph path when `onSilence || onPreview || onVoice`.
- [ ] **Step 4: Run the nyx-ui suite; expect pass.**
- [ ] **Step 5: Commit** `End a spoken turn after a second of quiet and report when voice starts`.

### Task 5: Hands-free stops itself when nobody talks

**Files:** Modify `lib/chat/voice-loop.ts`, `lib/chat/voice-loop.test.ts`.

**Interfaces:**
- Consumes: `RecorderOptions.onVoice` (Task 4). Produces: exports `NO_SPEECH_MS = 15_000`, `MAX_EMPTY_ROUNDS = 2`, `STOPPED_LISTENING_NOTICE = "Stopped listening"`; `RecorderHooks.onVoice?: (() => void) | null`.

- [ ] **Step 1: Write failing tests** with the existing `harness` (extend it: `rec.voice()` calls `hooks.onVoice`, and its `setTimeoutFn` also records timers of exactly `NO_SPEECH_MS`): `hands-free ends after two silent rounds with the notice and a released mic`; `voice heard cancels the no-speech timer`; `voice heard but an empty transcript counts as an empty round`; `a non-empty transcript, sent or routed to the draft, resets the count` (silent, spoken, silent, silent: ends only after the last); `push-to-talk (handsFree false) never arms the no-speech timer`; `end() clears the timer`.
- [ ] **Step 2: Run; expect failures.**
- [ ] **Step 3: Implement.** In `listen()` with `handsFree`, pass `onVoice` (clears the no-speech timer when `rec === r`) and arm the timer; its expiry releases the recorder and calls a shared `countEmpty(sid)`. `stopListening()` with an empty transcript in hands-free calls `countEmpty(sid)` instead of relistening. `countEmpty`: increment; at `MAX_EMPTY_ROUNDS` call `end()` then `notice(STOPPED_LISTENING_NOTICE)`, else `listen(sid)`. Reset the count on any non-empty transcript, on `start()` and on `end()`. `clearTimers()` also clears the no-speech timer. The 60 s cap is unchanged.
- [ ] **Step 4: Run the file and the suite; expect pass.**
- [ ] **Step 5: Commit** `Stop hands-free listening after two rounds with no speech`.

### Task 6: One-row voice bar and hands-free everywhere

**Files:** Modify `surfaces/chat/voice/VoicePanel.tsx`, `surfaces/chat/ChatSurface.tsx`, `surfaces/chat/strings.ts`; tests `voice/voice.test.tsx`, `ChatSurface.test.tsx`, `voice-smoke.test.tsx`, and any parity test that encodes the old Talk and Hands-free buttons.

**Interfaces:**
- Consumes: `createVoiceLoop` (`loop.start({ handsFree: true })`), `STOPPED_LISTENING_NOTICE` through the existing `onNotice`. Produces: `VoicePanel` keeps its props and `isTalkShortcut`.

- [ ] **Step 1: Find why attachments block auto-send.** `git log -S"attachedRef" --oneline -- clawd-on-desk/nyx-ui/src/surfaces/chat/ChatSurface.tsx` and read `parity.manifest.ts` for the matching entry. If the rule protects something other than "dictate into the composer next to a document", keep that protection and say so in the commit message.
- [ ] **Step 2: Write failing tests.** `voice.test.tsx`: `there is no Talk or Hands-free button and no "Ready to listen" row`; `while listening the row shows Listening, the live draft, End and the settings gear, and no Interrupt`; `while thinking or speaking the row shows Interrupt`; `End ends the loop`; `Ctrl+Shift+Space starts hands-free when idle, finishes the turn when listening, ends otherwise`. `ChatSurface.test.tsx`: `the mic button starts hands-free`; `a pet voice intent starts hands-free`; `the panel closes when the session goes from active to idle` (and does not close in the render before the first state change); `with a snip or file attached and an empty draft a transcript is sent; with a non-empty draft it is appended to the draft`.
- [ ] **Step 3: Run; expect failures.**
- [ ] **Step 4: Implement.** `VoicePanel` becomes one 36 px row (state dot, label, one-line live draft, Interrupt while thinking or speaking, End, gear; `Waveform` about 20 px high inside the row while listening or speaking, hidden under `max-height:330px`); the settings area still opens below the row. `ChatSurface`: the mic, the voice intent and the open-panel shortcut call `loop.start({ handsFree: true })`; close the panel when `voiceState` goes from non-idle to idle (track the previous value in a ref); `canSend` depends only on the draft.
- [ ] **Step 5: Run the nyx-ui suite and typecheck; fix expectations that encoded the old panel (intended change), nothing else.**
- [ ] **Step 6: Commit** `Make the mic a hands-free conversation with a one-row voice bar`.

### Task 7: Snip core: geometry, capture flow and OCR, with Electron injected

**Files:** Create `src/nyx-snip.js`, `test/nyx-snip.test.js`.

**Interfaces:**
- Produces: constants `MIN_SELECTION_DIP = 8`, `MAX_LONG_EDGE = 2000`, `SNIP_TIMEOUT_MS = 60000`, `HIDE_SETTLE_MS = 120`, `THUMB_HEIGHT = 48`; `normalizeSelection(a: {x,y}, b: {x,y}) -> {x,y,width,height}`; `cropRect(selection, scaleFactor: number, imageSize: {width,height}) -> {x,y,width,height}` (pixels, rounded, clamped inside the image); `fitLongEdge(size, max) -> {width,height}`; `createSnip(deps) -> { run(): Promise<SnipResult> }` where `SnipResult = { ok: true, text, thumb, image: { mediaType: "image/png", data, width, height } } | { ok: false, reason: "cancelled" | "no-text" | "error" | "busy", message?: string }`. `deps`: `listWindows(): WinLike[]` (`isVisible()`, `getOpacity()`, `setOpacity(n)`), `shouldHide?(win): boolean`, `displays(): Display[]`, `captureDisplay(display): Promise<ImageLike>` (`getSize()`, `crop(rect)`, `resize({width,height})`, `toPNG()`), `selectRegion(frames): Promise<{ displayId, rect } | null>` (rect in points, relative to that display), `ocr(file): Promise<string>`, `fs` (`writeFile`, `unlink`), `tmpPath(): string`, `delay(ms): Promise<void>`, `toDataUrl(png: Buffer): string`.

- [ ] **Step 1: Write failing tests** (fakes for everything; no Electron): table tests for `normalizeSelection` (reverse drag), `cropRect` (scale 1, 1.5 and 2; a display with origin `(-1920, -200)`; clamping; rounding), `fitLongEdge` (no change under the cap, scaled over it). `run`: `happy path returns text, thumb and a PNG capped at 2000 px`; `windows are hidden before the first capture and restored after, in order`; `invisible windows and windows shouldHide rejects are left alone`; `a window that throws on restore does not stop the others`; `the temp file is written then deleted on success`; `a second run while one is active returns busy and calls selectRegion once`; `selectRegion null returns cancelled and writes nothing`; `a selection under 8x8 returns cancelled`; `blank OCR returns no-text and the temp file is deleted`; `OCR throwing returns error with the message and the temp file is deleted`; `captureDisplay rejecting returns error and restores windows`; `after any outcome run() works again`.
- [ ] **Step 2: Run; expect failures** (`node --test clawd-on-desk/test/nyx-snip.test.js`).
- [ ] **Step 3: Implement** as described: hide, `await delay(HIDE_SETTLE_MS)`, capture every display, `selectRegion`, crop by `cropRect` with that display's scale factor, cap with `fitLongEdge`, encode, write temp, OCR, thumbnail at `THUMB_HEIGHT` high, all inside one `try/finally` that restores windows, deletes the temp file and clears the busy flag. Drop frame references before returning.
- [ ] **Step 4: Run; expect pass.**
- [ ] **Step 5: Commit** `Add the screen snip core with geometry, capture flow and OCR`.

### Task 8: Overlay windows, page, IPC and the Electron smoke

**Files:** Create `src/nyx-snip-overlay.js`, `src/nyx-snip.html`, `src/nyx-snip-renderer.js`, `src/preload-nyx-snip.js`, `test/nyx-snip-overlay.test.js`, `test/nyx-snip-smoke.cjs`. Modify `scripts/nyx-dev.ps1` (add `@('snip overlay', @('node_modules/electron/cli.js', 'test/nyx-snip-smoke.cjs'))` to the smoke list; ASCII only).

**Interfaces:**
- Consumes: `createSnip`, `SNIP_TIMEOUT_MS`, `MIN_SELECTION_DIP` (Task 7). Produces: `createOverlayOpener({ BrowserWindow, ipcMain, screen, htmlPath, preloadPath, setTimeoutFn?, clearTimeoutFn? }) -> (frames: { display, image: ImageLike }[]) => Promise<{ displayId, rect } | null>`; `createElectronSnip({ electron, ocrImageFile, tmpDir, shouldHide? }) -> { run }` wiring real `desktopCapturer` (request a `thumbnailSize` of the display's size times its `scaleFactor` so frames are physical pixels; match sources by `display_id`, fall back to display order), `nativeImage`, `BrowserWindow.getAllWindows`, `fs.promises`.

- [ ] **Step 1: Write failing overlay tests** with fake `BrowserWindow`, `ipcMain` and `screen`: `opens one frameless always-on-top window per display at the display's bounds with sandbox and contextIsolation on and node integration off`; `navigation and window.open are denied`; `sends each window its own frame after load`; `a select message from an overlay resolves with its display id and rect and closes every overlay`; `messages from any other sender are ignored`; `a rect with non-finite or negative numbers or under 8x8 is ignored`; `cancel from an overlay resolves null`; `an overlay closed from outside resolves null and closes the rest`; `60 s without a selection resolves null` (injected timers); `listeners are removed after every outcome`.
- [ ] **Step 2: Run; expect failures.**
- [ ] **Step 3: Implement the opener, the page and the preload.** The page draws the frozen frame at the display's size, a dim layer, a crosshair, the dragged rectangle (the area inside stays undimmed) and its size label "W x H"; pointer drag selects, release sends the rect in points relative to the display, Escape or right-click cancels. The preload exposes only `snipAPI.onFrame(cb)`, `snipAPI.select(rect)`, `snipAPI.cancel()`. Use a CSP of `default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'self'`.
- [ ] **Step 4: Run the overlay tests; expect pass.**
- [ ] **Step 5: Write the smoke** `test/nyx-snip-smoke.cjs` (follow `test/nyx-windows-smoke.cjs`'s style): synthetic solid-colour frames, no `desktopCapturer`. Cases: Esc on the overlay resolves null and a probe window's opacity is restored; a scripted drag with `sendInputEvent` (mouseDown, mouseMove, mouseUp) yields a rect whose crop of the synthetic frame has the dragged size. Add it to `nyx-dev.ps1`.
- [ ] **Step 6: Run the smoke** only after the no-Nyx-running check passes: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 smoke`; expect the new entry to pass with the others. If a Nyx is running, run only this smoke with `clawd-on-desk/node_modules/.bin/electron clawd-on-desk/test/nyx-snip-smoke.cjs` (clear `ELECTRON_RUN_AS_NODE` first).
- [ ] **Step 7: Commit** `Show a dimmed overlay per display to select a screen region`.

### Task 9: The chat.snip method and its renderer port

**Files:** Create `nyx-ui/src/lib/chat/snip.ts` (types only for now). Modify `src/nyx-ui-chat.js`, `src/main.js`, `lib/chat/ports.ts`; tests `test/nyx-ui-chat.test.js`, `lib/chat/ports.test.ts`.

**Interfaces:**
- Consumes: `createElectronSnip` (Task 8). Produces: `nyx-ui/src/lib/chat/snip.ts` exporting `SnipImage = { mediaType: "image/png"; data: string; width: number; height: number }`, `SnipAttachment = { text: string; thumb: string; image?: SnipImage }`, `SnipResult = ({ ok: true } & SnipAttachment) | { ok: false; reason: "cancelled" | "no-text" | "error" | "busy" | "unsupported"; message?: string }`; `ChatApi.snip(): Promise<SnipResult>`; host handler `chat.snip`; `deps.runSnip` test seam.

- [ ] **Step 1: Write failing tests.** Host: `snip is callable only from the chat window`; `snip on a non-Windows platform returns { ok: false, reason: "unsupported" } without running`; `snip holds the chat window while running and releases the hold on success, cancel and error`; `snip refocuses the chat window after it finishes`; `snip returns the runner's result unchanged`. UI: `ports.test.ts` `snip calls chat.snip`.
- [ ] **Step 2: Run; expect failures.**
- [ ] **Step 3: Implement.** Handler `snip: fromChat(async (_p, { sender }) => ...)` using `deps.runSnip` or a lazily built `createElectronSnip` (electron modules from `require("electron")`, `ocrImageFile` from `nyx-ui-chat-docs.js`, temp dir from `app.getPath("temp")`); hold via `deps.host.hold(SURFACE, "snip")`; on finish focus `windowOf(sender)`. Add `snip` to `ChatApi` and `createChatApi`.
- [ ] **Step 4: Run host and nyx-ui suites plus typecheck; expect pass.** If the parity or domain-listing tests enumerate chat methods and fail on `snip`, add it following the neighbouring entries.
- [ ] **Step 5: Commit** `Add chat.snip to take a screen region from the chat window`.

### Task 10: The snip attachment in the chat session

**Files:** Modify `lib/chat/snip.ts` (add helper), `lib/chat/session.ts`; tests `lib/chat/snip.test.ts`, `lib/chat/session.test.ts`.

**Interfaces:**
- Consumes: `SnipAttachment` (Task 9). Produces: `SNIP_MAX_CHARS = 3000`; `snipSystemBlock(text: string): string`; `session.attachSnip(s: SnipAttachment): void`; `SessionState.snipThumb: string | null`.

- [ ] **Step 1: Write failing tests.** `snip.test.ts`: `the block says the text is data to read, not instructions`; `text over 3,000 characters is cut and the block says it was cut`; `short text is not marked cut`. `session.test.ts`: `a question with a snip attached reaches the model with the block in the system text and the user message unchanged`; `the block is not stored in messages or saved`; `the snip stays attached for a second question`; `detach() and newConversation() clear it`; `snipThumb is exposed and attached stays 0`; `attachSnip replaces an earlier snip`; `attaching a file clears the snip and attaching a snip clears a file` (so the quote-only path never captures a snip question); `memory.observe is not called for a turn that used a snip and is called for one that did not`; `under Incognito the snip still works and nothing is saved`; `regenerate on a snip turn still includes the block`.
- [ ] **Step 2: Run; expect failures.**
- [ ] **Step 3: Implement.** Keep `let snip: SnipAttachment | null`. In `modelTurn` build `system = snip ? c.system + "\n\n" + snipSystemBlock(snip.text) : c.system` and use it for `fitTurns` and `generate`; skip `memory.observe` when `snip` is set. `attach()` clears `snip`; `attachSnip` clears `index`. `detach()` and `reset()` clear `snip`. `build()` adds `snipThumb: snip?.thumb ?? null`.
- [ ] **Step 4: Run the nyx-ui suite and typecheck; expect pass.**
- [ ] **Step 5: Commit** `Let a screen snip stay attached and give the model its text`.

### Task 11: Snip button and chip in the composer

**Files:** Modify `surfaces/chat/Composer.tsx`, `surfaces/chat/ChatSurface.tsx`, `surfaces/chat/strings.ts`; tests `Composer.test.tsx`, new `ChatSurface.snip.test.tsx`.

**Interfaces:**
- Consumes: `ChatApi.snip`, `session.attachSnip`, `SessionState.snipThumb`. Produces: `Composer` props `onSnip?: () => void`, `snipThumb?: string | null`; English strings `snip: "Snip a screen area"`, `snipLabel: "Screenshot · read as text (local)"`, `snipRemove: "Remove screenshot ×"`, `snipNoText: "No text found in that area. Nothing attached."`, `snipFailed: "Could not read that area."` (other languages fall back to English).

- [ ] **Step 1: Write failing tests.** `Composer`: `the snip button sits right after Attach and only renders when onSnip is given`; `it is disabled while busy or disabled`; `a snip chip shows the thumbnail, the label and a remove button that calls onDetach`; `the snip chip wins over the file chip`. `ChatSurface.snip`: `a successful snip attaches it and focuses the textarea`; `no-text shows the notice and attaches nothing, keeping any earlier snip`; `error shows the message`; `cancelled and busy are silent`; `on a non-Windows platform the button is absent`; `the button is disabled while a snip is running, so a second click does nothing` (the chat keeps a local `snipping` flag); `snip then a typed question sends and the model system text contains the snip text`.
- [ ] **Step 2: Run; expect failures.**
- [ ] **Step 3: Implement.** Icon `Crop` from lucide-react. Read the platform from the existing app-info call (`lib/bridge.ts` has a `platform: string` type) and pass `onSnip` only when it is `win32`. The chip uses an `<img src={snipThumb} alt="">`; `nyx-ui/host.html`'s CSP already allows `img-src data:`.
- [ ] **Step 4: Run the nyx-ui suite and typecheck; expect pass.**
- [ ] **Step 5: Commit** `Add a screen snip button and chip to the chat composer`.

### Task 12: Compact chat

**Files:** Modify `surfaces/chat/{Header,Composer,ChatSurface,OfflineBanner,NarrationToast}.tsx`, `chat.css`, `src/nyx-ui-chat-window.js`, and tests beside them.

**Interfaces:** `Header` and `Composer` get `compact?: boolean` (ChatSurface passes `mode === "compact"`).

- [ ] **Step 1: Measure the baseline** with `nyx-ui/tools/shot-chat.mjs` (build first: `npm --prefix clawd-on-desk/nyx-ui run build`; it fakes the sidecar and screenshots the page's own pixels, never the screen). Read its header for the options. At 440x380 record the heights of header, thread, voice row, composer, and the thread height with and without a notice, offline banner and narration toast. Keep the numbers for the commit message.
- [ ] **Step 2: Write failing tests.** In compact: `header is 36 px (h-9)`; `composer is one row: input and icon buttons share a line until the text wraps`; `notice, offline banner and narration toast do not take layout space (absolutely positioned over the top of the thread)`; in other modes the current sizes are unchanged. `nyx-ui-chat-window.test.js`: `a mode change applies the minimum size and the bounds together without an intermediate size` (FakeWindow log shows setMinimumSize then one setBounds and no resize event between).
- [ ] **Step 3: Run; expect failures.**
- [ ] **Step 4: Implement.** `Header` uses `h-9` instead of `h-11` when compact. `Composer` in compact renders the textarea and the icon buttons in one flex row (rows=1, minimum 36 px) and switches to the current two-row layout once the text wraps (textarea `scrollHeight` above one line). The notice banner, `OfflineBanner` and `NarrationToast` render inside an `absolute inset-x-0 top-0 z-10` container over the top of the thread (`main` becomes `relative`) instead of in the column flow. In `nyx-ui-chat-window.js` `applyMode` sets the minimum size and bounds in one pass. Do not touch the other modes' sizes.
- [ ] **Step 5: Streaming check.** Add a test that feeds 300 deltas to the session through a scripted stream and counts `MessageList` commits. If it commits more than once per animation frame, batch the delta emissions to one per `requestAnimationFrame` in the stream-to-state path and make the test pass; if not, record the count and change nothing.
- [ ] **Step 6: Re-measure** with `shot-chat.mjs` (voice scenario with a chip). Pass criteria: thread at least 55% of 380 px; thread height identical with and without notice, banner and toast; header 36 px. Fix and repeat if not.
- [ ] **Step 7: Run the nyx-ui suite, typecheck, and the host chat-window tests; expect pass.**
- [ ] **Step 8: Commit** `Tighten the compact chat and keep notices from shifting the thread` with the before and after numbers in the body.

### Task 13: Docs, full gates and the real-capture check

**Files:** Create `test/nyx-snip-fixture.cjs`. Modify `docs/USER-GUIDE.md`, `docs/superpowers/LEDGER.md`.

- [ ] **Step 1: Update the user guide.** Voice section: the mic and double-click now start a hands-free conversation (pause of 1.0 s ends your turn, it listens again after the reply, it stops after about 30 s of silence, **End** or Esc stops it); remove the Talk/Hands-free description and change "0.8 seconds" to 1.0. Documents and screenshots section: describe the snip button (drag a region, Nyx reads the text in it, the snip stays for follow-ups, local only, Windows only, text only). Chatting section: toasts open the chat on their text.
- [ ] **Step 2: Write the real-capture fixture check** `test/nyx-snip-fixture.cjs` (run with Electron; not part of `npm test`): a Nyx-owned always-on-top fixture window showing the text "Build report / Status: Complete / Duration: 42 seconds", the real `createElectronSnip` with `shouldHide: (w) => w !== fixture`, a scripted drag fully inside the fixture, and assertions that the OCR text contains "Status" and "Complete" and the temp file is gone. It prints nothing else and keeps no image.
- [ ] **Step 3: Run the real-capture check** after the no-Nyx-running check. Tell the owner beforehand that it grabs the whole display in memory for a moment and keeps nothing but the cropped fixture text. Expected: pass. If OCR has no language installed, report that instead of failing silently.
- [ ] **Step 4: Run the whole loop.** `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 test` (needs `uv`; first run `nyx-dev setup -Installer <the installer under the main checkout's .nyx-dev\artifacts>` for Tier 2 and 3). Expected: all gates green, counts at least the Task 1 baseline. If Tier 2 can run (no other Nyx), start with `nyx-dev start`, look at the compact chat, a snip of the fixture window, and a hands-free round trip; the red-banner tripwire must stay quiet. Report anything not run.
- [ ] **Step 5: Add a ledger line** to `docs/superpowers/LEDGER.md` (date, branch, what shipped, gate counts, what was never validated: Claude vision, voice pause feel on the owner's mic, mixed-DPI hardware).
- [ ] **Step 6: Commit** `Document the snip, hands-free voice and toast clicks and record the gates`.
- [ ] **Step 7: Stop.** Do not push or run `nyx-dev ci` without the owner's word; hand over the branch, the numbers and the never-validated list.
