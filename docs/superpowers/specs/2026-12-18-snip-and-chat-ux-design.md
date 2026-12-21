# Snip to ask, a calmer chat and hands-free voice

> **Superseded in part, 2026-12-21.** The rules below that a snip stays on this PC, that its picture is kept in memory only, and that a conversation which read a snip stays on the local model were replaced on purpose: with Claude connected and the chat not Incognito, the picture and its text go to Claude with each question, and Nyx keeps them encrypted beside the conversation for 3 days. See the 2026-12-21 entries in `CHANGELOG.md` and "Snip a screen area" in `docs/USER-GUIDE.md`. The rest of this document is unchanged.

Date: 2026-12-18. Status: draft for the owner's approval. Branch: `feat/snip-and-chat-ux` (worktree `.claude/worktrees/snip-and-chat-ux`), cut from `main` at 02b8e54.

## Intent

The owner wants to ask Nyx about whatever is on screen without leaving their flow, and wants the chat and voice to feel finished. Five changes, one branch:

- **S, snip.** A button beside Attach: drag a rectangle on the screen, it attaches as a screenshot, the owner asks about it in text. Claude sees the real image when Claude is the engine; otherwise the local model gets the text read from the image.
- **H, hover strip.** Hovering the pet shows the coding-agent session strip (the session HUD). Opening chat must close it first so the two never overlap.
- **C, compact chat.** Less janky, more compact, with the screen space used well. The "Ready to listen" panel is the main offender.
- **V, hands-free voice.** The owner speaks, Nyx notices the pause, answers, and listens again with no mic click.
- **T, toasts.** Clicking a Nyx toast should land on what the toast said, not on an empty chat.

## Goals, non-goals, anti-goals

Goals: each change works end to end on Windows x64; the local path is complete and tested on its own; the Claude path has a ready seam.

Non-goals: Claude image understanding (stage 2, below); macOS and Linux; a global hotkey, palette or radial entry for the new snip (the existing "Screen" route that reads a Win+Shift+S clipboard image stays as it is); annotation tools; several images at once; a push-to-talk redesign; a wake word.

Anti-goals (a failure even if it works): keeping or sending anything outside the dragged region (the full-display frame used for the frozen overlay lives only in the main process's memory while the snip runs, is never written to disk or sent anywhere, and is dropped when the snip ends); Nyx's own windows appearing in a capture; the image or the raw OCR text written to disk beyond the OCR temp file's lifetime, or to the vault, logs or long-term memory; background or periodic capture; a resident process or extra memory while no snip is running; the mic staying open with nobody talking.

## Constraints

Local-first and a 1B text-only local model. The gateway stays dependency-light. Windows OCR is the only local reader of images. Windows x64 is the shipped platform. The chat renderer is hard-wired to port 18765, so only one Nyx runs at a time. `%APPDATA%\nyx` is never touched. Settings writes go through the settings controller. This branch must not depend on `feat/claude-cloud-engine`, which another terminal is still editing; that branch also edits `Header`, `session`, `useChat` and `ChatSurface`, so keep these edits small to ease the later merge.

## Approaches

Claude vision needs code that exists only on `feat/claude-cloud-engine` (its gateway converts messages to Anthropic with `content` as a plain string, so no image can reach Claude yet).

- **A. Stack on the cloud branch.** Can test Claude vision end to end, but collides with the other terminal's live edits and cannot ship before that branch merges.
- **B. Two stages (chosen by the owner).** Stage 1 on `main`: everything, with the image carried through the chat session as an optional attachment and the OCR text path complete. Stage 2, a small follow-up after the cloud engine merges: image blocks on the Claude path and the Privacy copy. Nothing is blocked; Claude vision stays unverified until stage 2.
- **C. Wait for the merge and do all of it.** Blocks the other four fixes.

## Design

### S. Region snip (Windows only; the button is hidden elsewhere)

Composer gets a snip button right after Attach (same size and disabled rules: off while busy or offline). Clicking it calls a new chat-window-only host method `chat.snip` (guarded like `readContext`). A new host module `src/nyx-snip.js` does the work in the main process:

1. Hide every visible Nyx window by setting its opacity to 0, wait about two frames, remember each window to restore in a `finally`.
2. Capture each display with `desktopCapturer` at physical pixel size, matched to the display by `display_id`. The capturer is an injected dependency so tests and the smoke use fake frames.
3. Show one frameless always-on-top overlay per display (own small page `nyx-snip.html`, preload `preload-nyx-snip.js`, no React, `sandbox`, `contextIsolation`, no node integration, navigation blocked). The overlay draws a dimmed frozen frame, a crosshair, the dragged rectangle and its size. Esc or right-click cancels; a selection under 8x8 points is ignored; 60 s with no selection cancels. Only IPC from an overlay's own webContents is accepted, and a second snip while one is running is refused.
4. Crop the chosen display's full-resolution capture to the rectangle (scaled by that display's factor), cap the long edge at 2000 px, encode PNG.
5. Write the PNG to a randomly named temp file, run the existing file-fed Windows OCR (`ocrImageFile` in `nyx-ui-chat-docs.js`), delete the file in a `finally`.
6. Restore the windows, close the overlays, return `{ ok: true, text, thumb, image }` (`thumb` is a small data URL, `image` is `{ mediaType, data, width, height }`) or `{ ok: false, reason: "cancelled" | "no-text" | "error", message? }`.

In the chat, a snip is a new kind of attachment, not the document kind. Today a document attachment makes the next question return quoted lines with no model call and then drops the attachment (`index.answer`, `finishLiteral`); that stays for files. For a snip, each question goes to the local model with the OCR text added to that turn's context (cut at 3,000 characters with the cut said out loud, like the palette's `buildSnipPrompt`), so "what does this error mean?" gets an explanation. The context block is added when the turn is built; it is not stored in the visible message. The snip stays attached for follow-up questions until the owner removes it, starts a new conversation or snips again. `thumb` and `image` are kept in memory only. The chip shows the thumbnail and "Screenshot · read as text (local)" with a remove button. A turn that used a snip does not go to long-term memory learning (`memory.observe`); its reply is saved in the encrypted thread like any reply, unless the chat is Incognito. The composer takes focus so the owner can type, or speak (V), the question. With no readable text, stage 1 shows "No text found in that area. Nothing attached." and attaches nothing. The attached image is not used by anything in stage 1; it is the seam for stage 2.

### H. Hover strip closes when chat opens

The chat window controller gets an `onOpen` hook called at the start of `open()` and `adopt()`, so every way of opening chat (pet click, toast click, hotkey, radial) is covered. `main.js` wires it to `_sessionHud.clearReveal()` followed by the HUD sync, which hides the strip before chat shows. While chat is open the `revealSessionHud` handler ignores hover reveals, so the strip does not reappear over chat. A pinned HUD (the always-show setting) is the owner's choice and is left alone.

### T. Toasts land on their content

Both toasts get a click that opens chat in compact mode with a new intent `note: { text }`; the chat adds that text to the open conversation as a display-only Nyx message: shown in the thread, never sent to the model and never saved (a flag on the message that `contextMessages` and `persist` skip), so untrusted text never reaches the model or the vault and the model never sees an assistant turn with no user turn before it. The narration toast already has a click that opens an empty chat; the due-task reminder toast (`nyx-ui-tasks.js`) has no click at all. Reminder text is shown as "Reminder: <task>". Notification objects must stay referenced until clicked or closed (Electron drops them otherwise; the narration toast already does this). Toast text is untrusted model output or user text: render it as plain text and cap its length like `cleanNarration`.

### V. Hands-free voice

The mic icon, the pet double-click (`intent.voice`) and Ctrl+Shift+Space all start the existing hands-free loop (`loop.start({ handsFree: true })`), which already does listen, pause, transcribe, answer, speak, listen again. Changes:

- The voice panel exists only while a voice session is active and is a single row of about 36 px: state dot and label, the live draft (one line), Interrupt while thinking or speaking, End, and the settings gear. A short level meter sits in the same row while listening or speaking. The idle "Ready to listen" panel with Talk and Hands-free buttons goes away. Ctrl+Shift+Space while listening still means "I'm done speaking".
- A transcript auto-sends unless the composer already holds a draft; an attachment no longer blocks auto-send, so "snip, then ask by voice" works. A non-empty draft still receives the transcript as dictation. Check the reason for the old attachment rule in git history and the parity manifest before changing it.
- End of turn after 1.0 s of quiet (today 0.8 s), still only after at least 0.18 s of voice; a named constant, easy to tune.
- Hands-free ends by itself, with the notice "Stopped listening", after two empty rounds in a row. A round is empty when no voice starts within 15 s of the mic opening, or when voice was heard but the transcript is empty. A non-empty transcript, whether sent or routed to the draft, resets the count. So with nobody talking the mic closes after about 30 s. This needs one new recorder hook, `onVoice`, fired once when sustained voice is first heard: the loop arms a 15 s no-speech timer when listening starts, `onVoice` cancels it and arms the existing 60 s cap. The mic is never open while Nyx speaks (already true), and closing or hiding chat ends the session (already true).

### C. Compact chat

I have not seen the jank and the owner has not named it, so this part is measured, not assumed. Step one is a baseline with the headless `nyx-ui/tools/shot.mjs` and `shot-chat.mjs` (the window's own pixels, never a screen grab) at the compact size 440x380: heights of header, message area, voice row, composer, and layout shift when the chip, voice row, notice and narration toast appear. Likely causes to check, fix only what the measurement confirms:

- Rows that push the thread when they appear (voice panel, notice banner, offline banner, narration toast, attachment chip): make the banner, notice and narration overlay the top of the thread, and keep the chip and voice row to one slim row each.
- Vertical budget: header 44 px, composer minimum 44 px plus an icon row, voice panel about 140 px. Target: header 36 px in compact, a one-row composer in compact (input and icons on one line until the text wraps), voice row 36 px.
- Window: mode and size changes call `setMinimumSize` then `setBounds` separately, which can flicker; apply them together.
- Streaming: if profiling shows a full Markdown re-render per token, batch deltas to one render per animation frame.

Success: in compact with the voice row and a chip showing, the thread area is at least about 55% of the window height; nothing shifts when a row appears; a 300-token streamed reply commits no more than once per frame.

### Stage 2 (not in this branch): Claude sees the image

After the cloud engine merges: a user message can carry the image; the gateway's request model accepts it and `to_anthropic` emits an image block; the same request carries the OCR text, so if Claude is unavailable the gateway answers locally from the text; Incognito chats stay local; the chip says "Claude will see it" or "text only (local)"; the Privacy section lists screenshots among what is sent. Image size and format follow Anthropic's current rules, checked then. It needs the owner's key to verify for real.

## Calls made after the design review (check these)

- A snip question goes to the local model with the OCR text as context and the snip stays for follow-ups; it does not use the quote-only document path. This follows the owner's "fall back to the local LLM".
- Replies about a snip are saved in the encrypted thread like any reply; they are not fed to long-term memory learning. Incognito stays unsaved.
- The frozen overlay needs a full-display frame in memory for the length of the snip. It is never saved or sent. Even the fixture check below grabs the whole display in memory for a moment; only the cropped fixture region is written, to the OCR temp file, and deleted.
- Toast notes are display-only: not sent to the model, not saved.
- Hands-free ends after about 30 s of silence, as defined in V.

## Verification

Tier 1 tests for every module (snip geometry and crop math with fake displays; the overlay's IPC guard; the OCR temp file is deleted on success, failure and timeout; the session keeps and drops the image; chip states; the `onOpen` hook and HUD guard; toast clicks keep a reference and carry text; voice entry points, auto-send with an attachment, the 1.0 s pause and the two-empty-rounds stop; compact layout). Tier 3: an Electron smoke that opens the overlay on each display and cancels with Esc, checking every Nyx window's opacity is restored. A real capture is verified only against a known fixture: a Nyx-owned always-on-top window with known text, a region fully inside it, output deleted afterwards. Nothing in a test or check captures the owner's real windows.

## Process notes

The worktree has no `node_modules` or `.nyx-dev`; run `nyx-dev setup -Installer <the installer under the main checkout's .nyx-dev/artifacts>` and `npm ci`. Check for a running Nyx before any `nyx-dev start` or smoke (port 18765), using a `.ps1` file, because bash eats `$_`. Commits are plain imperative sentences with no Claude trailer.

## Never validated by the end of this branch

Claude image understanding (stage 2, needs the key). The feel of the compact chat and the voice pause length on the owner's own mic and voice. Multi-monitor and mixed-DPI capture on real hardware beyond what the fake displays prove.

## Left to the builder

Icons, exact wording and every language the chat strings already carry, the exact constants, how the Composer learns it is on Windows, whether the toast intent reuses the narration plumbing, and the file split.
