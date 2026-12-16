# Nyx Plan A1: Chat and Workspace Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the new chat surface (Compact, Conversation, Workspace), its voice interface and the tools/tasks sidebar in nyx-ui behind pref `nyxUiChat`. The old chat stays untouched until the owner confirms parity, then it is deleted.

**Architecture:** Renderer behaviour moves into typed, injectable modules in `nyx-ui/src/lib/chat`; React components in `surfaces/chat` and `surfaces/tools-panel` only render session state. A host `chat` domain (`src/nyx-ui-chat.js`) replaces the old closure-bound IPC. Conversations and settings use the P0 store; notes use the `memory` domain; tasks use C11.

**Tech Stack:** TypeScript, React, Vitest + Testing Library, react-markdown, remark-gfm, lowlight with highlight.js grammars, node:test with injected fakes, the capture harness.

**Spec:** docs/superpowers/specs/2026-12-17-nyx-1-0-program-design.md sections 5 (A4, A6, A7), 6 (B1, B3), 13 (D3, D4, D8, D9), 15; master-plan contracts C2, C4 to C8, C11, C14. Assumes Phase 0, plan A2's `personality.getInstructions()` and plan A3's `memory` (C16) and `tasks` (C11) domains; an unregistered domain rejects and callers treat that as a missing feature, never as a failed turn. Branch `feat/a1-chat` from `main`; commit steps use the P0 Task 0 helper and run only after the owner approves execution.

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
- Before Task 12 the only edit an A1 task makes to an old chat file is `toggle()` in `src/minicpm-chat.js` (Task 4); the additive R5 edits are the integrator's, after the owner approves R5. With `nyxUiChat` false the old chat behaves as today, including for C14 callers (Task 4).
- Model output is untrusted. Every mic stream is released on every exit path. No `<audio>`, workers or AudioWorklet (P0's CSP is `default-src 'none'`).
- UI tests: `cd clawd-on-desk/nyx-ui && npx vitest run <file>`. Host tests: `cd clawd-on-desk && node --test test/<file>`. No gateway code. English strings only (`surfaces/chat/strings.ts`).

## Review Focus

1. **Incognito leaks.** Save, pin, regenerate, "Remember that" and a mid-session toggle all write: `session.test.ts` "incognito: a full turn, regenerate, pin and remember make zero store.patch calls" (Task 5).
2. **Stop and regenerate races.** Late chunk after Stop, orphan user turn, partial reply stored as complete: "stop mid-stream keeps the partial reply flagged stopped, stores it once and ignores a late chunk" (Task 5).
3. **Mic and echo.** Listening while speaking; mic left open after Escape, suspend, hidden window, unplug or failed transcription; a late transcript: `voice-loop.test.ts` "releases the mic on every exit path", "never listens while speaking", "discards a transcript that arrives after end()" (Task 3).
4. **The 4k context.** Personality plus notes plus history silently overflows llama-server: `context.test.ts` "fits: Architect-length instructions, 12 notes and 40 turns inside 4096"; `notes.test.ts` "sends /api/recall at most 12 texts of 200 characters" (Task 1).
5. **Untrusted model output.** `Markdown.test.tsx` "raw HTML, javascript: links and remote images are inert" (Task 6).

## Plan notes (verified in the repo; deviations from the brief)

1. Speech and Kokoro spawners (`nyx-speech.js`, `nyx-neural.js`) stay host-side; the other renderer-side modules and the renderer are ported with their test values.
2. Old `nyx:*` handlers accept only the old bubble (`fromBubble`); speech, chat params, `locatePython` and adapter loading sit in the `initMinicpmChat` closure; `pickSide` and `computeBubbleBoundsForSide` (minicpm-chat.js:770, 795) are unexported. Hence R5 and Task 4's copy. Lines after P0 Task 2: `resizable: false` 1709, `toggle()` 1790, narrator dwell 2082; re-grep.
3. "Transparent windows are not resizable" (Electron), so the chat is frameless, opaque and resizable, with no bubble tail. P0's host places `anchor: "pet"` windows with its simplified `placeNextToPet` and has no busy hook against idle destroy (R3); `createChatWindow` overrides the placement with the old side and offset rules.
4. Voice prefs stay in `localStorage["nyx.voice"]`. Caps: 8,000 characters per message, 200 conversations; `/api/recall` takes 1 to 12 notes of at most 200 characters. Persist on completion, never per delta.
5. No `setPermissionRequestHandler` exists in `src`, so `getUserMedia` works; a P0 deny handler must allow `media` for `chat`. Moods add to the sidecar's own pet states (plan B owns precedence); `mood.set` may reject.
6. Not carried over: model switch and benchmark, typewriter pacing, bubble-position editor. Library sizes are not quoted; Task 6 measures. Spec D3 says `nyxUi.chat`; master C8 fixes `nyxUiChat`, used here.
7. Sibling-plan asks of A1 (A3: C14 `ask` and the `memory` domain; A2: `getVoice`, `ctxWindowTokens`, `EnginePopover`; B: image OCR, spreadsheet figures, `mood.level`; D: `createVoiceLoop(deps)`) are in Tasks 1 to 9; conflicts are R10 to R12.

## Requests to the integrator

- **R1** `nyx-ui/package.json`: add `react-markdown`, `remark-gfm`, `lowlight`, `highlight.js` and the lockfile (before Task 6).
- **R2** `src/nyx-ui-surfaces.js` and host: add `resizable`, `minWidth`, `minHeight` to surface definitions; entry `chat: { width: 440, height: 380, frame: false, transparent: false, alwaysOnTop: true, anchor: "pet", idleCloseMs: 600000, material: "none", resizable: true, minWidth: 360, minHeight: 240 }`.
- **R3** `src/nyx-ui-host.js`: `hold(id: string, reason: string): () => void`; while held, `closeIdle()` skips the surface and its idle timer is cleared; release restarts it (test "a held surface survives closeIdle").
- **R4** `src/nyx-ui-domains.js`: `require("./nyx-ui-chat").register(registry, deps)`; `main.js` adds `{ screen, powerMonitor, getPetBounds, getWorkAreaFor, chatHost: _minicpmChat.getNyxUiChatDeps() }` to the deps; the surface map (`surfaces/registry.ts` after plan D Request 1, `nyx-ui/src/main.tsx` until then) maps `chat` to `surfaces/chat/index.tsx` (default export `ChatSurface({ bridge })`).
- **R5** `src/minicpm-chat.js`, additive: (a) the returned object gains `getVoice(): { speech, neural }` and `getSidecarPid()` (A2 Request 5) and `getNyxUiChatDeps: () => ({ launch: { binary: sidecarBin, python: locatePython(sidecarDir), cwd: sidecarDir }, getChatParams, loadAdapter, getBubblePos, warmup, getVoice })` (`loadAdapter(path | null)` wraps `minicpm-settings:load-adapter`); (b) import the placement helpers from `./nyx-bubble-placement` and delete the local copies; (c) `if (ctx.nyxUiChat?.enabled()) return;` at the top of `onStateEvent` and before the two `ensureBubble()` calls that send `minicpm:cmd-reply`; (d) `legacy: { open, pushToTalk }` in `getNyxUiChatDeps()`. If the owner declines R5, the new chat stays dev-only (`NYX_UI_CHAT=1`) until Task 12 and the cutover is one switch.
- **R6** `src/main.js`: `nyxChat.enabled()` is pref `nyxUiChat` or (`NYX_DEV=1` and `NYX_UI_CHAT=1`); pass `ctx.nyxUiChat = { enabled, toggle }` to `initMinicpmChat`. When on: `openMinicpmChat()` (tray, menu, `--nyx-open=chat`) calls `nyxChat.open({ mode: "compact" })`, pushToTalk calls `startVoice()`, and `toggleThinking`, `reposition()` (main.js:1429), `setPetDragging()` (3414), `isOpen()`, `dismiss()` call the same names on `nyxChat`.
- **R7** `src/prefs.js` (by `soundMuted`, line 182) `nyxUiChat: { type: "boolean", default: false }`; `src/settings-actions.js` (line 214) `nyxUiChat: requireBoolean("nyxUiChat")`. Plan A2 has no toggle for it: add a switch "Try the new chat" under Settings, Advanced, writing `nyxUiChat` through the controller (the owner needs it on an installed build to confirm parity).
- **R8** Until plan B lands, the no-op `mood` stub forwards `listening`, `speaking`, `idle` to `voiceState` (main.js:1729).
- **R9** `scripts/nyx-dev.ps1:350` and `preview-mac.yml:297`: run `npm run build:ui` first; add a line for `test/nyx-voice-smoke-legacy.cjs` (deleted in Task 12).
- **R10** Contracts: C14 gains `ask({ text, source? })` (A3 requested it; A1 implements it); C7 needs `mood.level({ level })` (B R3); A3's `host.broadcast("tasks", "changed", list)` reaches A1 as `on("tasks", "changed")`.
- **R11** A2 Task 10's `lib/voicePrefs.ts` and `lib/mic.ts` duplicate `lib/chat/voice-prefs.ts` and `devices.ts` (same key and shape, so they interoperate); the later one re-exports.
- **R12** Plan D Task 10 deletes `test/nyx-voice-smoke.cjs` while Task 11 here rewrites it: D should delete only `nyx-voice-smoke-legacy.cjs`. A2's `systemPrefix` and ctx change for the old renderer need old-chat edits outside A1's scope.

---

### Task 1: Chat engine

**Files:** Create `nyx-ui/src/lib/chat/{types,stream,context,notes,health,commands,ports}.ts` with a `.test.ts` each (not `types`).

**Interfaces:**
- `types.ts`: `Msg = { role: "user" | "assistant" | "system"; content }`; `ChatMessage = { id; role: "user" | "assistant"; content; at: number; stopped?: boolean }` (`id` is ``${at}-${index}``, `stopped` is session-only; the store keeps `{ role, content, at }`); `DocAction` (the six C14 actions); `Mood` (C7 ids); `ChatParams` (the `getParams` result); `ConvSummary = { id; title; pinned; updatedAt; preview }`; `StorePort = { read(); patch(ops) }`; `Task`, `Conversation` from P0 Task 3.
- `streamReply(o: { url; messages: Msg[]; system; params: ChatParams; thinking: boolean; signal }): AsyncGenerator<{ kind: "think" | "delta"; text }>`; `estimateTokens`, `trimHistoryForContext(messages, { ctx = 4096 })` (verbatim port: safety 320, 40 turns); `buildSystem({ instructions, notes }): string`; `fitTurns(messages, system, maxNew, ctx = 4096): Msg[]`.
- `selectNotes(candidates: string[], query, rank: (q, texts) => Promise<number[] | null>, budget = 500): Promise<string[]>` (candidates are `memory.recallCandidates()`); `notesPrompt(texts): string`.
- `createHealth({ url, fetchImpl, ensure, setTimeoutFn }): { state(): HealthState; subscribe; start(); retry(); check(); dispose() }`, `HealthState = { kind: "checking" | "online" | "loading" | "error" | "offline"; detail?; persona? }`.
- `createCommands({ url, fetchImpl, payload, loadAdapter }).tryHandle(text, progress)` (port of `matchByRegex`, `classifyIntentWithLLM`, `pickAdapterByKeyword`; `payload` is `chat.getI18n()`); `createChatApi(bridge): ChatApi` (one typed method per Task 4 domain method), `createRecallRank(url, fetchImpl): rank`, `ChatPorts = { chat, store, tasks, memory: { recallCandidates, add, observe }, mood: { set, level }, personality }`, `createMoodPort(raw)` (never throws).

- [ ] **Step 1: Failing tests** (plus the 7 cases of `test/minicpm-chat-context.test.js`):
```ts
it("fits: Architect-length instructions, 12 notes and 40 turns inside 4096", () => {
  const system = buildSystem({ instructions: "I".repeat(900), notes: notesPrompt(Array(12).fill("n".repeat(200))) });
  const turns = Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: "w".repeat(600) }) as Msg);
  const kept = fitTurns(turns, system, 768);
  expect(estimateTokens(system) + kept.reduce((n, m) => n + estimateTokens(m.content), 0) + 768 + 320).toBeLessThanOrEqual(4096);
  expect(kept.at(-1)).toBe(turns.at(-1));
});
```
Test "sends /api/recall at most 12 texts of 200 characters" (`notes.test.ts`): 30 candidates of 400 characters; `rank` receives 12 texts, none over 200 characters; `estimateTokens(notesPrompt(out)) <= 500`. Also: `createRecallRank` POSTs `{ query, notes }` to `/api/recall` with the query cut to 512 characters, returns `indices` and returns `null` on 503; `fitTurns(…, 8192)` keeps more turns than 4096; `estimateTokens("你好世界")` is 8, `"abcdefgh"` 6; health maps a fetch error or 2500 ms hang to `offline`, `alive:false` to `loading`, `startup_error` to `error`, and only `start()` and `retry()` call `ensure`; SSE split mid-event parses, `event:error` throws; "switch to neko" calls `loadAdapter("a/neko.gguf")` (exact alias beats `nekomata`), "what is a cat" returns `null`.
- [ ] **Step 2: Run** `npx vitest run src/lib/chat`; expect FAIL.
- [ ] **Step 3: Implement.** `selectNotes`: first 12 candidates cut to 200 characters, ranked, falling back to candidate order when `rank` returns null or throws, stopping at the token budget.
- [ ] **Step 4: Run; expect PASS.**
- [ ] **Step 5: Commit** "Add the typed chat engine: streaming, context budget, notes recall, sidecar health and persona commands".

---

### Task 2: Voice I/O

**Files:** Create `lib/chat/{sentences,speaker,wav,recorder,transcribe,devices}.ts` with tests.

**Interfaces:** `sentenceStream(emit): (delta: string, final?: boolean) => void`; `createSpeaker({ chat, prefs, native, onState, onNotice }): { stream(force?): (delta, final?) => void; speak(text, force?): Promise<void>; stop(); drained(): Promise<boolean>; speaking: boolean; last: string; analyser: AnalyserNode | null }` (the analyser taps Kokoro playback; null for Windows speech); `encodeWav(samples, rate): ArrayBuffer`, `silenceDetector(): (s: Float32Array) => boolean`, `isPttCombo(e)`; `createRecorder({ deviceId?, onSilence?, onPreview?, onLost?, requireDetection? }): { start(); stop(): Promise<{ wav; durationMs } | null>; cancel(); analyser: AnalyserNode | null }`; `transcribe(url, wav, { language?, ready?, signal? }): Promise<string>`; `listMics(media)`; `createMicTest(o): { start(deviceId?); stop(); onLevel(cb) }`.

- [ ] **Step 1: Failing tests** (old values):
````ts
it("speech starts at a sentence boundary, skips code, flushes once", () => {
  const heard: string[] = []; const feed = sentenceStream(s => heard.push(s));
  feed("Pi is 3."); expect(heard).toEqual([]); feed("14. More"); feed(" details! ```js\nignored. "); feed("``` End", true);
  expect(heard).toEqual(["Pi is 3.14.", "More details!", "Code block.", "End"]);
});
````
Silence (quiet 1600-sample chunk `q`, loud 3200-sample 0.08 chunk `l`): 15 `q` false, `l` false, 7 `q` false, `l` false, 7 `q` false, then `q` true. Also: chunk sizes 1 to 10 over a sentence with emoji give `["Good morning, Giri!", "First three words.", "Local AI costs 0.25.", "नमस्ते!"]`; WAV is 52 bytes, int16 `[0, 32767, -32768, 32767]`; STT calls `[GET status, POST prepare, POST transcribe]`, `?language=hi`; stopping before the permission prompt resolves stops the track once; an ended track calls `onLost`; `stop()` drops queued sentences; a Kokoro failure falls back to Windows speech with "Kokoro unavailable. Using Windows speech.".
- [ ] **Step 2: Run** `npx vitest run src/lib/chat`; expect FAIL.
- [ ] **Step 3: Implement** as ports of `nyx-sentences.js`, the generation-counter speak queue in `nyx-companion.js` and `minicpm-ptt.js`; keep the ScriptProcessor path (no worklets on `file://`), tap the same source into an `AnalyserNode` (fftSize 256), decode Kokoro base64 with `decodeAudioData`.
- [ ] **Step 4: Run; expect PASS.**
- [ ] **Step 5: Commit** "Port speech, recording, silence detection and device helpers into typed chat modules".

---

### Task 3: Voice loop, moods, voice prefs

**Files:** Create `lib/chat/{voice-prefs,mood,voice-loop}.ts` with tests.

**Interfaces:** `VoicePrefs = { live; silence; aloud; auto: boolean; language; engine; voice; micId: string; rate: number }`; `createVoicePrefs(storage): { get(); set(patch) }` (key `nyx.voice`, unknown fields kept, live and aloud default true, `zh*` becomes `en`); `createMoodDriver(port, { setTimeoutFn, now }): { set(m: Mood); level(l: number); done(ok: boolean) }` (`level` clamps to 0..1, ignores NaN and sends at most once per 50 ms; drops repeats; `done(true)` is `success` then `idle` after 1500 ms, `done(false)` `error` then `idle` after 3000 ms); `createVoiceLoop({ makeRecorder, transcribe(wav, signal), submit(text, signal): Promise<void>, speaker, prefs, mood, setTimeoutFn, isHidden }): { state(): "idle" | "listening" | "transcribing" | "thinking" | "speaking"; subscribe; start({ handsFree }); stopListening(); interrupt(); end(); draft(): string; analyser(); dispose() }`.

- [ ] **Step 1: Failing tests** (fake recorder counting `started` and `released`, fake speaker, fake timers):
```ts
it("runs 10 hands-free turns in order with no echo overlap", async () => {
  for (let i = 1; i <= 10; i++) { await until(() => rec.listening); rec.finish(); await until(() => submits === i && rec.listening); expect(spoken.slice(-2)).toEqual(["One two.", "Three four!"]); }
  expect(spoken).toHaveLength(20); expect(overlap).toBe(false);
});
it.each(["end()", "pause event", "hidden window", "mic unplugged", "transcribe error", "dispose()"])("releases the mic on every exit path: %s", async x => { await exit(x); expect(rec.released).toBe(rec.started); });
```
Also: "never listens while speaking"; "discards a transcript that arrives after end()" (`submit` not called); push-to-talk stops at the 60 s cap while hands-free restarts; `interrupt()` during speech stops it and relistens only when hands-free; live preview sets `draft()` to "Draft · " plus the last 155 characters; moods run listening, thinking, speaking, success, idle and survive a rejecting port; 100 `level(0.5)` calls 10 ms apart send at most 20 times.
- [ ] **Step 2: Run** the three test files; expect FAIL.
- [ ] **Step 3: Implement** from `startPtt`, `stopPtt`, `cancelPtt`, `endConversation`, `completeReply`: relisten 320 ms after `drained()`, one `release()` for every exit, a turn counter voiding late results.
- [ ] **Step 4: Run; expect PASS.**
- [ ] **Step 5: Commit** "Add the voice loop, mood driver and shared voice prefs".

---

### Task 4: Host side: placement, window controller, chat domain, document reader

**Files:** Create `src/nyx-bubble-placement.js`, `nyx-ui-chat-window.js`, `nyx-ui-chat-docs.js`, `nyx-ui-chat.js` and tests `test/nyx-bubble-placement.test.js`, `nyx-ui-chat-window.test.js`, `nyx-ui-chat-docs.test.js`, `nyx-ui-chat.test.js`, `nyx-chat-toggle.test.js`. Modify `src/minicpm-chat.js` (`toggle()` only).

**Interfaces:**
- Verbatim copies: `pickSide(pet, workArea, w, h, preferred = "auto")`, `computeBubbleBoundsForSide(side, pet, workArea, w, h, opts?)`, `BUBBLE_GAP = 8`, `EDGE_MARGIN = 8`.
- `createChatWindow({ host, getPetBounds, getWorkAreaFor, getBubblePos, readSizes, writeSizes, setTimeoutFn, send }): { open(i: Intent); toggle(); setMode(m): Size; reposition(); setPetDragging(v); hold(busy); pause(); pushIntent(i); takeIntent(): Intent | null; isOpen(); dispose() }`; `Mode = "compact" | "conversation" | "workspace"` (440x380, 560x620, 960x680; minimums 360x240, 420x360, 720x480); `Intent = { mode?; voice?; ask?: string; document?: { name; text; action: DocAction; truncated } }`.
- `readDocumentFile(path, launch, io?): Promise<string>`: absolute path, extension pdf, docx, xlsx, txt, md, csv, or png, jpg, jpeg, bmp (read by `ocrImageFile(path, execute)`, which passes the path in `env.NYX_OCR_PATH`, never in the script text), at most 10 MB, 30 s, output cut at 50,000.
- `register(registry, deps: { host, enabled(): boolean, chatHost, screen, powerMonitor, getPetBounds, getWorkAreaFor })`, domain `chat`: C14 `open({ mode? })`, `startVoice()`, `startWithDocument({ paths, action })`, plus `ask({ text, source? })` (A3, note 7); surface-only `takeIntent`, `setMode`, `hold({ busy })`, `ensureSidecar`, `getParams`, `getI18n`, `voices`, `speak`, `stopSpeech`, `neural`, `installVoice`, `readContext({ kind: "file" | "snip" })`, `loadAdapter({ path })`; pushes `chat:pause` on `suspend` and `lock-screen`, `chat:intent` when open.

- [ ] **Step 1: Failing tests.** Placement (`wa = {0,0,1920,1040}`, window 410x372, vectors computed from the originals): `pickSide(pet{1000,300,200,200}, …, "left")` is `"left"`; pet `x:1700` with `"right"` gives `"left"`; `computeBubbleBoundsForSide("right", pet{100,100,200,200}, …)` is `{x:308,y:14,width:410,height:372}` (pet `y:900`: `y:660`); `"left"` with `{offsetDx:-45, offsetDy:45}`, pet `{1000,300,200,200}` is `x:627,y:259`; `"above"` pet `{800,500,…}` is `y:120`, `"below"` pet `{800,100,…}` is `y:308` (both `x:695`). Window:
```js
it("hold(true) takes one keep-alive and hold(false) releases it", () => { c.hold(true); c.hold(true); assert.strictEqual(host.holds, 1); c.hold(false); assert.strictEqual(host.holds, 0); });
```
Test "flag off leaves the old chat in charge": with `enabled()` false, `open` and `startVoice` call `legacy.open` and `legacy.pushToTalk` and never `host.open`, while `startWithDocument` and `ask` return `{ ok: false, error: "Turn on Try the new chat in Settings" }`. Also: `ask({ text: "Explain this" })` pushes `{ mode: "conversation", ask: "Explain this" }`; `ocrImageFile` gets the path through `env.NYX_OCR_PATH` and the `-Command` text does not contain it; `getParams().ctxWindowTokens` is 8192 with `MINICPM_CTX=8192` and 4096 when unset; an intent pushed before the renderer loads is returned by `takeIntent()` once, then `null`; a manual move or resize stops pet-follow until the next open; `readDocumentFile` rejects `relative.pdf`, `a.exe` and 10 MB + 1, and passes the path to `execFile` after `--read-document`; `startWithDocument` rejects action `"nope"` and for `notes.md` pushes `{ mode: "conversation", document: { name, text, action, truncated: false } }`; `suspend` sends `chat:pause` once; the toggle test reads `minicpm-chat.js` and asserts the Step 3 first line.
- [ ] **Step 2: Run** `node --test test/nyx-bubble-placement.test.js test/nyx-ui-chat-window.test.js test/nyx-ui-chat-docs.test.js test/nyx-ui-chat.test.js test/nyx-chat-toggle.test.js`; expect FAIL.
- [ ] **Step 3: Implement.** Window: `host.open("chat")`, then `setBounds` from the mode's saved size at the side `pickSide` returns; `moved` and `resized` set `userMoved` and save the size after 400 ms. Domain: speech and neural come from `deps.chatHost.getVoice()` (no second Kokoro process); `readContext` reuses `nyx-tools.readDocument` and `readSnip`; `getParams` adds `ctxWindowTokens`. `toggle()` in `minicpm-chat.js` gets the first line `if (ctx.nyxUiChat && ctx.nyxUiChat.enabled()) return ctx.nyxUiChat.toggle();`.
- [ ] **Step 4: Run the five files and `npm test`; expect PASS.** Manual after R2 to R7: `$env:NYX_UI_CHAT='1'; nyx-dev start -AppArgs '--nyx-open=chat'`.
- [ ] **Step 5: Commit** "Add the host side of the new chat: placement, window controller, chat domain and document reader".

---

### Task 5: Conversations, session, passages, document plans

**Files:** Create `lib/chat/{conversations,session,passages,documents}.ts` with tests.

**Interfaces:**
- `createConversations({ store: StorePort, now, newId }): { list(); load(id); save(c): Promise<boolean>; pin(id, pinned); remove(id); search(items, term) }`. `save` is the only persist path: it reads `settings.incognito` fresh, returns false with no `store.patch` when set, cuts messages at 8,000 characters, removes the oldest unpinned conversation at the 200 limit.
- `createSession({ ports: ChatPorts, url, conversations, speaker, mood, commands }): Session` (recall via `ports.memory.recallCandidates()`): `getState(): { messages: ChatMessage[]; phase: "idle" | "thinking" | "streaming"; conversationId; incognito; error; attached: number; thinking }`, `subscribe`, `send(text)`, `stop()`, `regenerate(assistantId)`, `attach(text, kind): number`, `detach()`, `runDocument({ name, text, action })`, `newConversation()`, `openConversation(id)`, `setThinking(v)`. A failing `personality.getInstructions()` means `""`.
- `buildPassages(text, kind): { answer(q): string; count }` (port of `nyx-index.js`); `planDocumentTurns(action: DocAction, text, kind: "text" | "sheet" = "text"): { mode: "attach" | "model"; turns: string[]; truncated: boolean }`; `sheetStats(text): string` (columns of CSV text or of the `A1: v | B1: v` lines `--read-document` prints for xlsx; numeric columns only).

- [ ] **Step 1: Failing tests:**
```ts
it("incognito: a full turn, regenerate, pin and remember make zero store.patch calls", async () => {
  store.doc.settings.incognito = true;
  await s.send("hi"); await s.regenerate(lastAssistantId()); await conv.pin("c1", true); await s.send("Remember that I like tea");
  expect(store.patch).not.toHaveBeenCalled(); expect(memory.add).not.toHaveBeenCalled(); expect(memory.observe).not.toHaveBeenCalled();
});
```
Test "stop mid-stream keeps the partial reply flagged stopped, stores it once and ignores a late chunk": send, deliver "Hel", `stop()`, deliver "lo"; the last message is `{ content: "Hel", stopped: true }` and `store.patch` ran once. Also: one `patch` per completed turn (an 8,100-character reply is stored as 8,000); a conversation begun under incognito is never stored after it is switched off; regenerate during streaming aborts first and leaves one assistant message; the 201st conversation drops the oldest unpinned; "Remember that I like tea" calls `memory.add({ text: "I like tea", category: "general" })` with mood `remembering` (incognito answers "Incognito is on, so I won't save that."; a rejecting `add` answers "I couldn't save that."); a rejecting `recallCandidates` or `observe` never fails the turn; `memory.observe({ turns })` runs once after each finished reply, never after a stopped one; with `recall` on, a new conversation is seeded with the last 12 messages of the latest other one; search is case-insensitive, pinned first; `buildPassages` keeps the `nyx-search.test.js` vectors (`/42 cents.*\nTravel · line 3/`); `planDocumentTurns("summarize", "x".repeat(20001))` gives 4 turns and `truncated` with every prompt inside the 4096 budget, `sheetStats("Item,Cost\nA,10\nB,32")` and its xlsx form `"A1: Item | B1: Cost\nA2: A | B2: 10\nA3: B | B3: 32"` both give `"Cost: count 2, sum 42, min 10, max 32, mean 21"`, and a `"sheet"` plan (chosen by `runDocument` when `name` ends in `.xlsx` or `.csv`) puts that line in the first turn; `"ask"` gives `attach`, `"rewrite"` and `"translate"` use only the first 5,000 characters.
- [ ] **Step 2: Run** `npx vitest run src/lib/chat`; expect FAIL.
- [ ] **Step 3: Implement.** One turn counter guards every await; the assistant message appears on the first delta and is saved once on completion; `stop()` aborts the fetch and the speaker. Plans use 5,000-character chunks, at most 4; summarize adds a merge turn; `runDocument` sets mood `reading`.
- [ ] **Step 4: Run; expect PASS.**
- [ ] **Step 5: Commit** "Add conversations, the chat session, local passage search and document plans".

---

### Task 6: Markdown, message list, per-message actions

**Files:** Create `surfaces/chat/{Markdown,CodeBlock,MessageList,MessageActions}.tsx`, `lib/chat/highlight.ts`, `nyx-ui/tools/check-chunks.mjs` with tests. Needs R1.

**Interfaces:** `Markdown({ text })`; `CodeBlock({ lang, code })` (plain first, highlighted after `import("@/lib/chat/highlight")`); `highlight(lang, code): HastRoot | null` (lowlight with 14 grammars: javascript, typescript, json, bash, powershell, python, sql, xml, css, yaml, markdown, diff, csharp, java; never `common`); `MessageList({ messages, phase, onRegenerate, onSpeak, speakingId })`.
**Bundle reasoning:** markdown and tables serve the first reply, so they ship in the chat chunk; grammars serve only replies with a fenced block, so they load on demand and idle memory stays flat (D8). Highlighted hast renders through `hast-util-to-jsx-runtime`, already a react-markdown dependency.

- [ ] **Step 1: Failing tests:**
```tsx
it("raw HTML, javascript: links and remote images are inert", () => {
  const { container } = render(<Markdown text={'<img src=x onerror=alert(1)> <script>x</script> [a](javascript:alert(1)) ![t](https://evil.test/x.png)'} />);
  expect(container.querySelector("img, script")).toBeNull();
  const a = container.querySelector("a"); expect(a?.getAttribute("href") ?? "").not.toMatch(/^javascript:/i);
  expect(fireEvent.click(a ?? container)).toBe(false);   // default prevented
});
```
Also: a GFM table renders `<table>` with header "Name" and two rows; a `ts` fence turns highlighted (`span.hljs-keyword`) after the chunk loads; Copy writes the raw markdown and shows "Copied" for 1800 ms, a failed write shows "Select text to copy"; Regenerate shows only on the last assistant message and not while streaming; a stopped message shows "Stopped"; the list is `role="log"`, follows the bottom within 32 px, else shows "↓ Latest". `check-chunks.mjs`: a `highlight-*.js` chunk exists, `host.html` does not reference it, gzip ceilings hold (highlight 80 KB, the rest 350 KB; reset to measured plus 15 percent after the first build and record them in the commit message).
- [ ] **Step 2: Run** `npx vitest run src/surfaces/chat tools`; expect FAIL.
- [ ] **Step 3: Implement** `react-markdown` with `remarkPlugins={[remarkGfm]}`, `skipHtml`, `components={{ a: InertLink, img: () => null, code: CodeBlock }}` (`InertLink` calls `preventDefault`); no `rehype-raw`.
- [ ] **Step 4: Run; expect PASS;** then `npm run build:ui` and `node nyx-ui/tools/check-chunks.mjs ui-dist` in `clawd-on-desk` (exit 0).
- [ ] **Step 5: Commit** "Render chat replies with GFM tables and lazily highlighted code".

---

### Task 7: Chat shell: modes, composer, history, offline state

**Files:** Create `surfaces/chat/{index,ChatSurface,Header,Composer,HistorySidebar,OfflineBanner,useChat,strings}` and `surfaces/chat/a11y-fixtures.ts` (plan D Request 3: a `Record<"domain.method", unknown>` with `app.getInfo`, `store.read`, `chat.takeIntent`, `chat.getParams`, `chat.getI18n`, `chat.ensureSidecar`, `memory.recallCandidates`, `tasks.list`, `personality.getInstructions`) with tests.

**Interfaces:** `ChatSurface({ bridge: NyxBridge })`; `useChat(bridge): { session; health; loop; prefs; mode; setMode(m): Promise<void> }`. On mount: `app.getInfo().sidecarUrl`, one `chat.takeIntent()`, a `chat:intent` listener; `chat.hold({ busy })` while streaming, speaking or listening.

- [ ] **Step 1: Failing tests** (fake bridge):
```tsx
it("offline shows a banner and a disabled composer, then recovers without remount", async () => {
  render(<ChatSurface bridge={bridge} />); await tick();
  expect(screen.getByText("Nyx's engine isn't running")).toBeVisible(); expect(screen.getByRole("textbox", { name: "Ask Nyx" })).toBeDisabled();
  sidecar.up(); await tick(3000); expect(screen.getByRole("textbox", { name: "Ask Nyx" })).toBeEnabled();
});
```
Also: Retry calls `chat.ensureSidecar`; an intent `{ mode: "workspace" }` opens Workspace and calls `chat.setMode`, `{ ask: "Explain this" }` sends that text once; the header renders its `engineSlot` (A2's `EnginePopover({ bridge })` once on `main`); Enter sends, Shift+Enter adds a line; Escape stops while generating or listening and otherwise calls `app.closeSurface`; `hold(true)` during a stream, `hold(false)` after; history lists pinned first, pin patches `pinned`, search filters, an incognito badge shows, "New chat" keeps the old one, the Incognito switch patches `setSetting incognito`; `chat:toggleThinking` warns when `health.persona !== "default"`.
- [ ] **Step 2: Run** `npx vitest run src/surfaces/chat`; expect FAIL.
- [ ] **Step 3: Implement** with shadcn components: Compact is composer plus last reply, Conversation adds thread and history, Workspace adds the Task 9 sidebar; mode buttons call `chat.setMode` (main resizes).
- [ ] **Step 4: Run; expect PASS.** Capture (after R2 to R7): `$env:NYX_UI_CHAT='1'; nyx-dev start -DebugPort 9333 -AppArgs '--nyx-open=chat'`, `node scripts/nyx-capture/capture.cjs --port 9333 --label chat-compact`, then the same for `chat-conversation` and `chat-workspace` after switching mode; nothing is clipped at minimum size.
- [ ] **Step 5: Commit** "Add the chat shell with three modes, history and an offline state".

---

### Task 8: Voice panel

**Files:** Create `surfaces/chat/voice/{VoicePanel,Waveform,MicPicker,DeviceTests,useVoice}.tsx` with tests.

**Interfaces:** `Waveform({ analyser: AnalyserNode | null, active: boolean })`; `MicPicker({ prefs, media })`; `VoicePanel({ loop, speaker, prefs })`; `useVoice` takes `globalThis.__NYX_CHAT_TEST__?.makeRecorder` when present (smoke seam).

- [ ] **Step 1: Failing tests:** an analyser returning 0.5 draws at least 24 bars (spy `fillRect`); no animation frame while `active` is false or `document.hidden`; under `prefers-reduced-motion` a `role="meter"` replaces the bars; two inputs and one output list two options, and an unplugged chosen device falls back to default with a notice on `devicechange`; "Test microphone" shows a level and stops its tracks after 5 s; "Test speaker" speaks "Hi, I’m Nyx. This is my voice."; a `role="status"` "Listening" with `data-recording="true"` exists exactly while `loop.state() === "listening"`; "Stop" sends what was said, "End" leaves hands-free; Ctrl+Shift+Space toggles; Speed writes `prefs.rate`; while listening or speaking `useVoice` calls `mood.level` every 50 ms with the recorder or speaker analyser RMS (0.35 for Windows speech), and makes no call while idle.
- [ ] **Step 2: Run** `npx vitest run src/surfaces/chat/voice`; expect FAIL.
- [ ] **Step 3: Implement** `VoicePanel` over `loop`, `speaker` and `prefs` with shadcn `Button`, `Select` and `Slider`; `Waveform` reads `getByteTimeDomainData` into a canvas from a `requestAnimationFrame` loop that runs only while active and visible; `useVoice` builds the loop from Tasks 2 and 3 and samples levels every 50 ms.
- [ ] **Step 4: Run; expect PASS.**
- [ ] **Step 5: Commit** "Add the voice panel with waveform, microphone picker and device tests".

---

### Task 9: Workspace sidebar: tasks and sources

**Files:** Create `surfaces/tools-panel/{WorkspaceSidebar,TasksPanel,SourcesPanel}.tsx` with tests.

**Interfaces:** `TasksPanel({ tasks: TasksPort })`, `TasksPort = { list(): Promise<Task[]>; add({ text, due? }): Promise<Task>; toggle(id): Promise<Task>; remove(id): Promise<void>; onChanged(cb): () => void }` (C11; built from A3's `createTasksApi(bridge)` plus `bridge.on("tasks", "changed")`; tests use a fake); `SourcesPanel({ chat, session })`.

- [ ] **Step 1: Failing tests:** open tasks sort by due time, undated last, with an "Overdue" chip, done tasks collapsed; "Take a break" with a future `datetime-local` calls `add({ text, due })` in epoch milliseconds; a past time shows "Pick a time in the future" and does not call `add`; text over 180 characters is refused; a rejecting `add` shows an inline error and keeps the draft; a change event refreshes the list; `source: "brief"` shows "From call brief". Sources: "Choose file" calls `chat.readContext({ kind: "file" })` into an editable preview (50,000 characters); "Attach to next question" calls `session.attach` and shows a removable "Remove source (N passages) ×" chip.
- [ ] **Step 2: Run** `npx vitest run src/surfaces/tools-panel`; expect FAIL.
- [ ] **Step 3: Implement** `TasksPanel` as a list over `TasksPort` (`datetime-local` converted to epoch milliseconds, errors inline) and `SourcesPanel` calling `chat.readContext` then `session.attach`.
- [ ] **Step 4: Run; expect PASS.**
- [ ] **Step 5: Commit** "Add the Workspace sidebar with tasks and document sources".

---

### Task 10: Parity checklist

**Files:** Create `docs/superpowers/specs/chat-parity-checklist.md`, `nyx-ui/src/surfaces/chat/parity.manifest.ts`, `parity.test.ts`.

**Interfaces:** `PARITY: { id; old: string[]; status: "ported" | "changed" | "moved" | "dropped"; test?: string; note? }[]` (`test` is `"<file>::<title>"`).

- [ ] **Step 1: Failing test:** each `ported` or `changed` row names a test title that exists in its file; `moved` and `dropped` rows carry a `note` naming the plan or decision; every `window.minicpm` method in `src/preload-minicpm-chat.js` and every element id in `src/minicpm-chat.html` appears in some row's `old`.
- [ ] **Step 2: Run** `npx vitest run src/surfaces/chat/parity.test.ts`; expect FAIL.
- [ ] **Step 3: Write the manifest and checklist.** Ported: stream and trim, thinking toggle, copy, replay, retry, find and ↓ Latest, push-to-talk, hands-free, silence, live and auto-send, speak aloud, pause on suspend, lock, hidden, "Remember that", documents and snips, adapter commands, sidecar start, warmup. Changed: markdown, new chat, expand, close, memory and recall, reminders (tasks), window controls, i18n. Moved: voice settings (A2), notes manager (A3), narration and Settings notice (Task 12). Dropped: model switch and benchmark, context menu, bubble-position editor.
- [ ] **Step 4: Run; expect PASS.**
- [ ] **Step 5: Commit** "Add the chat parity checklist with a test per old feature".

---

### Task 11: Voice smoke on the new DOM, plus captures

**Files:** Rename `test/nyx-voice-smoke.cjs` to `test/nyx-voice-smoke-legacy.cjs`; create `test/nyx-voice-smoke.cjs` and `test/nyx-chat-smoke-preload.cjs`.

- [ ] **Step 1: Write the smoke.** It exits 2 with "run npm run build:ui" when `ui-dist/host.html` is missing; serves a `node:http` stub (`/api/health` alive, `/api/chat` SSE deltas `["😁 One ", "two. Three", " four! 👋"]`, `/api/stt/status` ready, `/api/transcribe` `{ text: "Good morning" }`); loads `host.html?surface=chat` with a fake preload exposing `window.nyx` (stub URL, `win32`, in-memory store, `chat.speak` recording and resolving after 50 ms) and `__NYX_CHAT_TEST__.makeRecorder`. Kept: 10 turns each ending `["One two.", "Three four!"]`, `heard.length === 20`, `overlap === false`, a transcript released after "End voice conversation" is cancelled (count stays 10), 10 `[data-role="assistant"]`. New: `[data-recording="true"]` exists only while listening; recorder started equals released. Last line: `NYX-VOICE: 10 simulated turns, speech ordering, no echo overlap, late transcript cancelled`.
- [ ] **Step 2: Run** `node node_modules/electron/cli.js test/nyx-voice-smoke.cjs` in `clawd-on-desk` before any build; expect FAIL (exit 2, "run npm run build:ui"). Then `npm run build:ui` and `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 smoke` from the repo root; expect both voice smokes and the vault smokes PASS.
- [ ] **Step 3:** capture the three Task 7 labels as plan D baselines.
- [ ] **Step 4: Commit** "Rewrite the voice smoke for the new chat and keep the old one until cutover".

---

### Task 12: Cutover (gated on the owner)

**Files:** Delete and edit the files named in Steps 2 and 3; create `test/nyx-chat-cutover-gate.test.js`.

**Interfaces:** Consumes the Task 10 manifest and the R6 routing; produces `chat.narrate({ text: string, kind: string })` only if the owner keeps narration.

**Start only after** the owner has reviewed the checklist and said "parity confirmed", A2 owns the `nyxUiChat` toggle and A3's `tickBound()` interval is in `main.js`.

- [ ] **Step 1: Gate.** Write `Owner sign-off: YYYY-MM-DD` into the checklist; add `test/nyx-chat-cutover-gate.test.js`, which fails without that line or when a `dropped` row lacks a note; it fails (expected) until the sign-off line is written, then passes.
- [ ] **Step 2: Delete** `src/minicpm-chat.html`, `minicpm-chat-renderer.js`, `nyx-thread.js`, `nyx-thread.css`, `nyx-companion.js`, `nyx-index.js`, `nyx-desktop.js`, `nyx-runtime.js`, `nyx-sentences.js`, `minicpm-ptt.js`, `minicpm-chat-context.js`, `test/nyx-voice-smoke-legacy.cjs` (and its R9 line) and the tests `minicpm-chat-context`, `minicpm-ptt`, `nyx-search`; drop the two `sentenceStream` tests from `test/nyx-companion.test.js`. Keep `nyx-memory.js`, `nyx-vault.js`, `preload-minicpm-chat.js`, `nyx:memory` (`nyx-windows-smoke.cjs` loads them until A3 retires the v2 vault).
- [ ] **Step 3: In `src/minicpm-chat.js` remove** the bubble window code (`createBubble`, `ensureBubble`, `open`, `toggle`, `pushToTalk`, `dismiss`, `toggleThinking`, `chooseAndApplyBounds`, `reposition`, `setPetDragging`, `openContextMenu`), the `fromBubble` handlers, the bubble-position and edit-mode handlers and the reminder ticker. Keep `Sidecar`, locate helpers, model-dir code, `minicpm:start|status`, `minicpm-settings:*`, `warmup`. Drop the pref, A2's toggle, `NYX_UI_CHAT` and R5c; route R6 entries straight to `nyxChat`; run `node --test test/minicpm-locate.test.js` after each removal.
- [ ] **Step 4: Narration.** If the owner keeps it, `onStateEvent` calls `chat.narrate({ text, kind })`; the surface opens Compact without focus and shows a one-line toast for `clamp(2400 + 130 * length, 4000, 9000)` ms under `hold`, and the Settings adapter notice uses the same path (tests: "toast dwell follows the old formula", "a narration never steals focus or interrupts a reply"). Otherwise delete the narrator. Update the manifest rows.
- [ ] **Step 5: Verify:** `nyx-dev test`, `npm run test:ui`, `nyx-dev smoke`, push, `/nyx-ci`; `nyx-dev install` only when the owner asks.
- [ ] **Step 6: Commit** "Delete the old chat and route every entry point to the new one".
