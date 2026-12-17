# Chat parity checklist

The old chat (`src/minicpm-chat.html`, `src/minicpm-chat-renderer.js`, `src/preload-minicpm-chat.js`) is still in the tree behind the `nyxUiChat` switch. This list says what happened to each thing it could do. It is written for plan A1 Task 10 and kept honest by `nyx-ui/src/surfaces/chat/parity.test.ts`, which reads `parity.manifest.ts` (the same rows as data) and fails when:

- a `window.minicpm` member of the old preload, or an element id of the old page, belongs to no row;
- a row names a member or id the old chat does not have;
- a test a row cites does not exist;
- a `ported` or `changed` row cites no test, or a `moved`, `dropped` or `gap` row has no explanation.

**The old chat had no slash commands.** What looks like one (`switch to neko`, `use the base model`, `status`) is a phrase matched by a regular expression, with the model as a fallback classifier for fuzzy persona hints. The new chat keeps exactly that, in `lib/chat/commands.ts`.

## Statuses

| Status | Meaning |
|---|---|
| ported | The feature works the same way in the new chat |
| changed | The feature is there in a different form |
| moved | The feature lives in another team's surface; the note names the plan |
| dropped | Removed on purpose; the note names the decision |
| gap | No equivalent yet. The owner loses a capability; see Gaps |

Plan A1 Task 10 listed four statuses and planned to move the narration and the Settings notice to Task 12. Task 12 is cancelled (the old chat stays), narration is built (a toast), and the Settings notice has no equivalent, so there is a fifth status, `gap`, and no row waits on Task 12.

## Summary

50 rows covering 34 `window.minicpm` members and 55 element ids: 14 ported, 21 changed, 5 moved, 3 dropped, 7 gap.

## Thread

| Row | Old chat | Now | Status | Tests |
|---|---|---|---|---|
| `stream-reply` | A streamed reply, with the history trimmed to the model's context window (`minicpm.getChatParams`, `behaviour: streamed reply from /api/chat`) | lib/chat/session.ts, stream.ts and context.ts; generation limits and ctxWindowTokens come from chat.getParams | ported | lib/chat/session.test.ts::a completed turn streams, stores once and observes once<br>lib/chat/stream.test.ts::parses an SSE event split mid-event and sends the old request body<br>lib/chat/context.test.ts::drops oldest turns when the token budget is exceeded<br>surfaces/chat/ChatSurface.engine.test.tsx::the personality instructions and the generation limits from the host reach the sidecar request<br>test/nyx-ui-chat.test.js::getParams follows the engine profile: Performance applies an 8192 window, Balanced goes back to 4096<br>surfaces/chat/ChatSurface.test.tsx::Enter sends and the reply streams in |
| `persona-prompt` | The persona and the owner's notes shape the system prompt (`behaviour: system prompt from the persona and the notes`) | personality.getInstructions comes first and the recalled notes follow as background, for replies, regenerated replies and document runs | changed | lib/chat/session.test.ts::the personality instructions are in the system prompt of a reply, a regenerated reply and a document run<br>lib/chat/session.test.ts::the instructions come first and the notes follow as background<br>lib/chat/notes.test.ts::notesPrompt marks notes as background, not instructions |
| `send-message` | Enter sends, Shift+Enter adds a line, an empty draft is not sent (`#composer-tools`, `behaviour: the ask box`) | Composer.tsx: a growing textarea with Send, Attach and Voice buttons | changed | surfaces/chat/Composer.test.tsx::Enter sends<br>surfaces/chat/Composer.test.tsx::Shift+Enter adds a line instead<br>surfaces/chat/Composer.test.tsx::an empty draft cannot be sent |
| `markdown` | Message rendering (`behaviour: message rendering`) | Markdown.tsx: GFM tables, lists and highlighted code; raw HTML, javascript: links and remote images stay inert | changed | surfaces/chat/Markdown.test.tsx::raw HTML, javascript: links and remote images are inert<br>surfaces/chat/Markdown.test.tsx::renders a GFM table with a header and two rows<br>surfaces/chat/Markdown.test.tsx::keeps inline code inline and turns a fence into a code block |
| `copy-message` | Copy a message (`behaviour: Copy on each message`) | MessageActions.tsx | ported | surfaces/chat/MessageList.test.tsx::writes the raw markdown and shows Copied for 1800 ms<br>surfaces/chat/MessageList.test.tsx::a failed write shows Select text to copy |
| `replay-message` | Replay a reply aloud (`behaviour: Replay on each message`) | Read aloud on each assistant message (Stop reading while it plays) | ported | surfaces/chat/MessageList.test.tsx::Speak passes the message<br>lib/chat/speaker.test.ts::speaks sentences in order through Windows speech and reports state |
| `retry-message` | Retry the last answer (`behaviour: Retry on each message`) | Regenerate on the last assistant message only, and not while streaming | changed | surfaces/chat/MessageList.test.tsx::shows Regenerate only on the last assistant message and not while streaming<br>lib/chat/session.test.ts::regenerate during streaming aborts first and leaves one assistant message |
| `latest-button` | The thread follows the bottom and offers a way back down (`#thread`, `#latest`) | MessageList.tsx: a log that follows within 32 px and shows ↓ Latest otherwise | ported | surfaces/chat/MessageList.test.tsx::is a log<br>surfaces/chat/MessageList.test.tsx::follows the bottom within 32 px<br>surfaces/chat/MessageList.test.tsx::otherwise keeps the position and offers ↓ Latest |
| `thread-find` | Find text inside the open conversation (`#find`, `#thread-search`, `#no-match`) | Nothing. The history sidebar search matches conversation titles and previews, not the messages of the open one | gap | none |
| `intro` | The greeting on an empty chat (`#intro`) | EmptyState in ChatSurface.tsx: a greeting and three suggestions that fill the composer | changed | surfaces/chat/ChatSurface.parity.test.tsx::an empty chat greets and offers suggestions that fill the composer without sending |
| `stop-turn` | Stop a reply in progress (`#cancel-turn`) | Stop replaces Send while busy, and Escape stops; the partial reply is kept and marked Stopped | ported | surfaces/chat/Composer.test.tsx::shows Stop instead of Send while busy<br>surfaces/chat/ChatSurface.test.tsx::Escape stops while generating and otherwise closes the window<br>lib/chat/session.test.ts::stop mid-stream keeps the partial reply flagged stopped, stores it once and ignores a late chunk |
| `turn-status` | A status line: Ready, Speaking, Responding (`#mode`) | The header shows Ready, Waking up or Offline; the thread shows a thinking indicator; the voice panel shows Listening | changed | surfaces/chat/ChatSurface.parity.test.tsx::the header says Ready while the engine is up<br>surfaces/chat/MessageList.test.tsx::shows a thinking indicator while waiting for the first delta<br>surfaces/chat/voice/voice.test.tsx::shows a recording status exactly while listening |
| `thinking-mode` | Toggle thinking mode, with a warning when a persona is loaded (`minicpm.onToggleThinking`) | The host pushes chat toggleThinking; the surface flips it and shows a notice | ported | surfaces/chat/ChatSurface.test.tsx::toggleThinking warns when a persona is loaded<br>lib/chat/stream.test.ts::yields think only when thinking is on<br>test/nyx-ui-chat.test.js::toggle, dismiss, isOpen and toggleThinking drive the window |
| `new-chat` | Start a new chat (`#new-chat`) | A header button with no confirmation: the earlier conversation is already saved and stays in the Chats sidebar | changed | surfaces/chat/ChatSurface.parity.test.tsx::New chat empties the thread and keeps the earlier conversation in the store<br>surfaces/chat/HistorySidebar.test.tsx::opens a conversation and starts a new one<br>lib/chat/conversations.test.ts::adds a new conversation, then updates it by the store's id |

## Documents

| Row | Old chat | Now | Status | Tests |
|---|---|---|---|---|
| `composer-attach` | Attach a file to the next question (`#add-source`, `#nyx-file`, `#nyx-tools-status`, `#nyx-preview`, `#nyx-attach`, `minicpm.readContext`) | The Attach button reads a file and attaches it; the Workspace Sources tab previews and edits the text first | changed | surfaces/chat/ChatSurface.parity.test.tsx::Attach reads a file through chat.readContext and shows the source chip<br>surfaces/chat/ChatSurface.parity.test.tsx::a failing file read shows its message and attaches nothing<br>surfaces/tools-panel/tools-panel.test.tsx::Choose file reads into an editable preview and attaches it<br>surfaces/tools-panel/tools-panel.test.tsx::caps the preview at 50,000 characters<br>lib/chat/session.test.ts::answers from an attached text with quotes and no model call<br>lib/chat/passages.test.ts::finds cited evidence after a long introduction and rejects unsupported questions<br>test/nyx-ui-chat.test.js::readContext reads a file or a snip, holding the window during the dialog |
| `screen-snip` | Read a copied screen snip (`#nyx-snip`) | Screen snip in the Workspace Sources tab; the text is attached as a screenshot and answers quote its lines | changed | surfaces/chat/ChatSurface.parity.test.tsx::Screen snip in the Workspace reads a snip and attaches it as a screenshot<br>lib/chat/passages.test.ts::OCR answers quote the matching snip line and flag missing details<br>test/nyx-ui-chat.test.js::a snip is Windows only |

## Voice

| Row | Old chat | Now | Status | Tests |
|---|---|---|---|---|
| `voice-ptt` | Push-to-talk: the key, the button and the global shortcut (`minicpm.onPtt`, `behaviour: Ctrl+Shift+Space`) | The Voice button and Ctrl+Shift+Space start listening; the host's startVoice opens the chat with a voice intent | ported | surfaces/chat/voice/voice.test.tsx::Ctrl+Shift+Space toggles listening<br>lib/chat/wav.test.ts::matches Ctrl/Cmd+Shift+Space only<br>lib/chat/voice-loop.test.ts::push-to-talk stops at the 60 s cap and hands the transcript over<br>test/nyx-ui-chat.test.js::startVoice opens with the voice intent<br>surfaces/chat/ChatSurface.test.tsx::records only after the mic click, and chat:pause ends the loop |
| `voice-hands-free` | Voice chat: keep listening between replies (`#talk`) | Hands-free in the voice panel; the smoke drives ten turns on the real DOM | ported | surfaces/chat/voice/voice.test.tsx::Talk and Hands-free start the loop<br>lib/chat/voice-loop.test.ts::runs 10 hands-free turns in order with no echo overlap<br>lib/chat/voice-loop.test.ts::never listens while speaking<br>lib/chat/voice-loop.test.ts::hands-free restarts listening at the 60 s cap<br>lib/chat/session.test.ts::a failed reply ends hands-free instead of relistening<br>surfaces/chat/voice-smoke.test.tsx::ten hands-free turns, the recording indicator, a late transcript cancelled and every mic released<br>test/nyx-ui-chat-smoke.test.js::/api/transcribe answers Good morning, and holds the answer until released |
| `voice-draft-guard` | A dictated sentence is not sent over a draft or an attachment (`behaviour: send only when the ask box is empty and nothing is attached`) | canSend in ChatSurface.tsx; the sentence is appended to the draft instead | ported | lib/chat/voice-loop.test.ts::a draft or a source in the composer keeps the transcript out of the model, with auto send and hands-free alike<br>lib/chat/voice-loop.test.ts::push-to-talk with auto send submits once and goes idle |
| `voice-exit` | Voice ends on Escape, a hidden window, lock, suspend or a lost microphone, and releases the mic (`minicpm.onPause`, `behaviour: Escape ends voice`) | The host sends chat:pause on suspend and lock; the surface ends the loop on Escape and when hidden; late transcripts are dropped | ported | lib/chat/voice-loop.test.ts::releases the mic on every exit path: transcribe error<br>lib/chat/voice-loop.test.ts::discards a transcript that arrives after end()<br>surfaces/chat/ChatSurface.test.tsx::Escape and a hidden window end the loop; unmount releases the mic<br>test/nyx-ui-chat.test.js::start listens for suspend and lock-screen and sends chat:pause once each; dispose stops listening<br>lib/chat/recorder.test.ts::an ended track calls onLost |
| `voice-transcribe` | Local dictation with a live draft (`behaviour: transcribe through the sidecar and show a draft`) | lib/chat/transcribe.ts and the loop's live preview | ported | lib/chat/transcribe.test.ts::prepares the speech engine on first use, then posts the WAV<br>lib/chat/transcribe.test.ts::surfaces the gateway error when speech-to-text is unavailable<br>lib/chat/voice-loop.test.ts::live preview sets draft() to Draft · and the last 155 characters |
| `voice-settings` | Dictation language, live transcript, silence stop, read aloud and auto-send (`#nyx-language`, `#nyx-live`, `#nyx-silence`, `#nyx-aloud`, `#nyx-auto`) | Settings > Voice; the chat reads the same nyx.voice preferences *Moved to plan A2 (Settings > Voice: surfaces/settings/sections/Voice.tsx, tested in settings/sections/sections2.test.tsx). The behaviours stay in the chat engine and are tested here.* | moved | lib/chat/wav.test.ts::silence can end a turn only after speech and a sustained pause<br>lib/chat/speaker.test.ts::stays quiet when aloud is off unless forced<br>lib/chat/voice-prefs.test.ts::uses the old key and defaults: live and aloud on<br>lib/chat/transcribe.test.ts::reuses warmup and sends the selected language |
| `voice-voices` | Choose a voice, preview it, pick Kokoro, install it and set the speed (`#nyx-voice`, `#nyx-sample`, `#nyx-natural`, `#nyx-engine`, `#nyx-install`, `#nyx-feedback`, `#nyx-rate`) | Settings > Voice; the voice panel in the chat keeps a speed slider and a speaker test *Moved to plan A2 (Settings > Voice: surfaces/settings/sections/Voice.tsx, tested in settings/sections/sections2.test.tsx). The voice panel in the chat repeats the speed and the speaker test.* | moved | surfaces/chat/voice/voice.test.tsx::Speed writes prefs.rate<br>surfaces/chat/voice/voice.test.tsx::Test speaker speaks the sample line |
| `speech-output` | Speaking replies with Windows speech or Kokoro (`minicpm.speak`, `minicpm.stopSpeech`, `minicpm.voiceState`, `minicpm.neural`, `minicpm.windowsSpeech`, `minicpm.voices`, `minicpm.installVoice`) | lib/chat/speaker.ts over the chat domain's speak, stopSpeech, neural, voices and installVoice | ported | lib/chat/speaker.test.ts::a Kokoro failure falls back to Windows speech with a notice<br>lib/chat/speaker.test.ts::plays Kokoro audio through an analyser<br>lib/chat/sentences.test.ts::speech starts at a sentence boundary, skips code, flushes once<br>test/nyx-ui-chat.test.js::voice methods use the one speech and neural pair from getVoice()<br>test/nyx-ui-chat.test.js::stopSpeech and closing the window use the host's stopVoice, which also resets the pet's voice state<br>test/nyx-ui-chat.test.js::closing the chat window stops Windows speech |

## Memory

| Row | Old chat | Now | Status | Tests |
|---|---|---|---|---|
| `remember-that` | "Remember that ..." saves a note (`behaviour: Remember that`) | session.ts saves the note through the memory domain with the remembering mood | ported | lib/chat/session.test.ts::"Remember that I like tea" saves a note with mood remembering |
| `memory-store` | Durable, encrypted memory behind the chat (`minicpm.durableMemory`, `minicpm.memoryCodec`) | The v3 store domain (store.read and store.patch) holds notes and conversations; the host encrypts it; incognito writes nothing | changed | lib/chat/conversations.test.ts::returns false with no patch while incognito, and pin respects it too<br>lib/chat/session.test.ts::incognito: a full turn, regenerate, pin and remember make zero store.patch calls<br>lib/chat/notes.test.ts::orders by rank and falls back to candidate order when rank fails |
| `notes-manager` | Add, list and remove notes (`#nyx-note`, `#nyx-add`, `#nyx-count`, `#nyx-notes`) | The Memory manager window *Moved to plan A3 (the Memory manager: surfaces/memory/MemoryManager.tsx, tested in MemoryManager.test.tsx).* | moved | none |
| `recent-chats` | Recent chats, and a new chat that remembers the last one (`#nyx-recent`) | The Chats sidebar lists every saved conversation; with recall on a new conversation is seeded with the last 12 messages of the previous one | changed | surfaces/chat/HistorySidebar.test.tsx::lists pinned first, then newest<br>lib/chat/session.test.ts::with recall on, a new conversation is seeded with the last 12 messages of the latest other one |
| `recall-switch` | A switch for "Recall last 6 chats" (`#nyx-recall`) | The chat honours settings.recall, but no surface sets it | gap | none |
| `delete-all-memory` | Delete all memory in one action (`#nyx-clear`) | Notes can be deleted one at a time; the history length expires old chats | gap | none |

## Reminders

| Row | Old chat | Now | Status | Tests |
|---|---|---|---|---|
| `reminders` | Add and complete reminders with a due time (`minicpm.reminders`, `#nyx-tasks`, `#nyx-task`, `#nyx-due`, `#nyx-schedule`, `#nyx-reminder-error`, `#nyx-reminders`) | The Tasks tab of the Workspace sidebar over the tasks domain | changed | surfaces/tools-panel/tools-panel.test.tsx::adds a task with a future due time in epoch milliseconds<br>surfaces/tools-panel/tools-panel.test.tsx::refuses a past time<br>surfaces/tools-panel/tools-panel.test.tsx::refuses text over 180 characters<br>surfaces/tools-panel/tools-panel.test.tsx::a rejecting add shows an inline error and keeps the draft<br>surfaces/tools-panel/tools-panel.test.tsx::sorts open tasks by due time, undated last, flags overdue and collapses done tasks<br>surfaces/tools-panel/tools-panel.test.tsx::toggling a task calls toggle |

## Engine

| Row | Old chat | Now | Status | Tests |
|---|---|---|---|---|
| `controls-panel` | The Nyx controls panel inside the bubble, and Back to chat (`#nyx-panel`, `#nyx-back`) | Settings is its own window and the Workspace sidebar holds Tasks and Sources, so the chat has no panel | changed | surfaces/chat/ChatSurface.test.tsx::an intent { mode: workspace } opens Workspace and calls chat.setMode<br>surfaces/tools-panel/tools-panel.test.tsx::is a complementary region with Tasks and Sources tabs |
| `engine-status` | What this PC runs the models on (`#nyx-local`, `#nyx-machine`) | The engine popover in the chat header *Moved to plan A2 (the engine popover: surfaces/settings/engine/EnginePopover.tsx, tested in engine.test.tsx); the chat only offers the header slot.* | moved | surfaces/chat/ChatSurface.test.tsx::renders the header engine slot |
| `model-benchmark` | Benchmark the loaded model (`#nyx-bench`, `#nyx-results`, `minicpm.runtime`) | Measure in the engine popover *Moved to plan A2 (Measure in surfaces/settings/engine/EnginePopover.tsx, tested in engine.test.tsx).* | moved | none |
| `model-switch` | Pick any local model file and switch to it (`#nyx-model`, `#nyx-switch`) | Engine profiles (Lightweight, Balanced, Performance) replace choosing a model file *Dropped by plan A1 Task 10: the owner picks an engine profile in the popover or in Settings; the chat no longer lists model files.* | dropped | none |

## Commands

| Row | Old chat | Now | Status | Tests |
|---|---|---|---|---|
| `persona-commands` | Switch persona and adapter by typing ("switch to neko", "use the base model", status) (`minicpm.loadAdapter`, `behaviour: natural-language commands and the classifier`) | lib/chat/commands.ts: the same patterns from chat.getI18n, an exact alias first, the model as the fallback classifier. The old chat had no slash commands; this is the whole command set | ported | lib/chat/commands.test.ts::"switch to neko" loads a/neko.gguf (exact alias beats nekomata)<br>lib/chat/commands.test.ts::"what is a cat" returns null without calling the model<br>lib/chat/commands.test.ts::disable keywords unload the adapter without listing<br>lib/chat/commands.test.ts::uses the classifier for fuzzy hints<br>lib/chat/commands.test.ts::answers status and works without a payload<br>test/nyx-ui-chat.test.js::loadAdapter always answers with an object, even when the engine did not |
| `i18n-patterns` | Command phrases follow the display language (`minicpm.getI18n`) | chat.getI18n is read once when the chat opens | changed | lib/chat/commands.test.ts::deserializes patterns and drops broken ones<br>test/nyx-ui-chat.test.js::ensureSidecar, getI18n, loadAdapter and warmup go to the chat host |
| `lang-live` | A language change in Settings reaches the open chat (`minicpm.onLangChange`) | Nothing: the phrases are read once at mount | gap | none |
| `ui-translations` | Prompts and notices in Chinese, Korean and Japanese (`behaviour: the chat* strings of minicpm-i18n.js (placeholder, push-to-talk hints and errors, thinking toasts, start-up messages)`) | English only (surfaces/chat/strings.ts: zh, ko and ja fall back to English at 1.0); the adapter-command replies still arrive localized through chat.getI18n | gap | none |
| `settings-persona-swap` | A persona swapped in Settings is announced in the chat and clears its history (`minicpm.onCmdReply`) | Nothing reaches the chat: with nyxUiChat on, minicpm-chat.js skips the bubble notice and the host pushes no persona event to the chat surface | gap | none |

## Window

| Row | Old chat | Now | Status | Tests |
|---|---|---|---|---|
| `expand-modes` | Expand and shrink the chat (`#expand`) | Three modes in the header (Compact, Conversation, Workspace); the host resizes the window and remembers each size | changed | surfaces/chat/ChatSurface.test.tsx::the mode buttons call chat.setMode<br>surfaces/chat/ChatSurface.test.tsx::an intent { mode: workspace } opens Workspace and calls chat.setMode<br>test/nyx-ui-chat-window.test.js::setMode resizes, raises the minimum first and returns the size |
| `close` | Close the chat and dismiss it from the pet (`#close-chat`, `minicpm.hideWindow`, `minicpm.onDismiss`) | A header Close button and Escape; the host's toggle and dismiss close the window and stop speech | changed | surfaces/chat/ChatSurface.parity.test.tsx::Close asks the host to close the chat window<br>surfaces/chat/ChatSurface.test.tsx::Escape stops while generating and otherwise closes the window<br>test/nyx-ui-chat-window.test.js::closing the window runs onClose and clears the follow, size and ready state<br>test/nyx-ui-chat.test.js::toggle, dismiss, isOpen and toggleThinking drive the window |
| `window-open` | Open next to the pet, on the side that fits, and take focus (`#bubble`, `#topbar`, `#content`, `minicpm.onOpen`, `minicpm.showWindow`, `minicpm.focusWindow`) | nyx-ui-chat-window.js places an opaque, resizable window by the old bubble side rules | changed | test/nyx-ui-chat-window.test.js::open places the window next to the pet by the old bubble side rules<br>test/nyx-ui-chat-window.test.js::open uses the saved size of the mode and clamps it to the minimum and the work area<br>test/nyx-ui-chat.test.js::open shows the window and queues the mode as the renderer's first intent<br>test/nyx-bubble-placement.test.js::pickSide falls back to the opposite side when the preferred one does not fit<br>test/nyx-chat-toggle.test.js::toggle() hands over to the new chat first when nyxUiChat is enabled |
| `window-follow` | Resize, stay anchored to the pet and get out of the way of a drag (`minicpm.resize`, `minicpm.setChatAnchor`) | The window follows the pet until the owner moves or resizes it; sizes are saved per mode | changed | test/nyx-ui-chat-window.test.js::reposition follows the pet and re-picks the side<br>test/nyx-ui-chat-window.test.js::a manual move stops pet-follow, through later opens too, until the window is reopened<br>test/nyx-ui-chat-window.test.js::a resize saves the new size of the current mode after 400 ms<br>test/nyx-ui-chat-window.test.js::setPetDragging hides the window for the drag and puts it back on the new side<br>test/nyx-bubble-placement.test.js::computeBubbleBoundsForSide can keep the bottom edge fixed |
| `sidecar-start` | Start the engine, wait for it and recover when it is down (`minicpm.start`, `minicpm.status`) | lib/chat/health.ts and chat.ensureSidecar; an offline banner with Retry, and a composer that waits | changed | lib/chat/health.test.ts::only start() and retry() call ensure, and subscribers hear changes<br>lib/chat/health.test.ts::polls every 3 s while not online and recovers<br>lib/chat/health.test.ts::reports an ensure failure as an error<br>surfaces/chat/ChatSurface.test.tsx::offline shows a banner and a disabled composer, then recovers without remount<br>surfaces/chat/ChatSurface.test.tsx::Retry calls chat.ensureSidecar<br>test/nyx-ui-chat.test.js::ensureSidecar falls back to warmup when the host has no ensureSidecar |
| `sidecar-url` | Know where the engine listens (`minicpm.sidecarUrl`) | app.getInfo returns sidecarUrl; the old renderer hard-coded port 18765 | changed | surfaces/chat/ChatSurface.parity.test.tsx::requests go to the sidecar URL the host reports in app.getInfo |
| `narration` | A coding agent's progress is narrated (`minicpm.onNarrate`) | A one-line toast in Compact mode only, never over a reply, the microphone or speech | changed | surfaces/chat/Narration.test.tsx::shows one line in Compact mode and goes away after the dwell time<br>surfaces/chat/Narration.test.tsx::shows nothing in Conversation or Workspace mode, and hides when the mode changes away from Compact<br>surfaces/chat/Narration.test.tsx::does not interrupt a reply: dropped while generating, and the reply still completes<br>surfaces/chat/Narration.test.tsx::animates in unless motion is reduced |
| `narration-when-closed` | Narration opens the bubble by itself when it is closed (`behaviour: narration opens the bubble`) | main.js broadcasts chat narration to open windows only, so a closed chat says nothing | gap | none |
| `context-menu` | A context menu on the bubble with New chat (`minicpm.openContextMenu`, `minicpm.onReset`) | New chat is a header button; the tray and the palette open the chat *Dropped by plan A1 Task 10: the bubble's context menu is gone with the bubble.* | dropped | none |
| `bubble-edit` | Drag the bubble to a new spot in a position editor (`minicpm.onEditMode`) | The chat is an ordinary window: drag or resize it and it stops following the pet *Dropped by plan A1 Task 10: there is no bubble to place, the window keeps wherever the owner puts it.* | dropped | test/nyx-ui-chat-window.test.js::a manual move stops pet-follow, through later opens too, until the window is reopened |

## Gaps

These are capabilities the owner had in the old chat and does not have in the new one. Each is reported to the lead; none is a bug in code that exists; the new chat never had them.

### `thread-find`

Find text inside the open conversation. Old chat: `#find`, `#thread-search`, `#no-match`.

No in-thread search exists in the new chat. The Chats sidebar search (HistorySidebar, 'search filters') only filters the saved conversations by title and preview. Proposed: a find bar in MessageList that highlights and steps through matches, hidden in Compact mode.

### `recall-switch`

A switch for "Recall last 6 chats". Old chat: `#nyx-recall`.

The v3 store keeps settings.recall (off by default) and the chat reads it, but the Memory manager only has Incognito and the history length, and the Chats sidebar only Incognito. Proposed: a Recall switch in the Memory manager (plan A3) calling store.patch setSetting recall.

### `delete-all-memory`

Delete all memory in one action. Old chat: `#nyx-clear`.

No surface clears every note and every saved conversation at once. Proposed: a confirmed Delete all in the Memory manager (plan A3), one store.patch that removes both collections.

### `lang-live`

A language change in Settings reaches the open chat. Old chat: `minicpm.onLangChange`.

An open chat keeps the command phrases of the language it opened with until it is reopened. Proposed: the host pushes chat language on a language change and the surface rebuilds createCommands.

### `ui-translations`

Prompts and notices in Chinese, Korean and Japanese. Old chat: `behaviour: the chat* strings of minicpm-i18n.js (placeholder, push-to-talk hints and errors, thinking toasts, start-up messages)`.

The old chat's ask-box placeholder, push-to-talk hints and errors, thinking toasts and start-up messages were chat* keys of minicpm-i18n.js in en, zh, ko and ja; its page labels (Find, New chat, the panel) were English. The new chat's equivalents are English, a recorded 1.0 decision in strings.ts. Settings offers Korean and Japanese, so the chat is a screen that stays English.

### `settings-persona-swap`

A persona swapped in Settings is announced in the chat and clears its history. Old chat: `minicpm.onCmdReply`.

After a persona swap in Settings the old bubble printed a notice and emptied its history (minicpm:cmd-reply with resetHistory). With nyxUiChat on, minicpm-chat.js skips that notice and nothing is pushed to the chat surface, so the open chat keeps the old persona's turns and the persona the thinking toggle checks refreshes only at the next health poll (30 s). Proposed: the host pushes chat persona on a swap; the surface shows the notice and starts a new conversation.

### `narration-when-closed`

Narration opens the bubble by itself when it is closed. Old chat: `behaviour: narration opens the bubble`.

The old bubble opened itself to narrate; host.broadcast reaches open surface windows only. Proposed: a narrate() in nyx-ui-chat.js that opens the window in Compact without focus and queues the text for the first render (main.js would call it instead of broadcast).

## Checking it

```
cd clawd-on-desk/nyx-ui
npx vitest run src/surfaces/chat/parity.test.ts
```

The voice smoke on the new DOM is `test/nyx-voice-smoke.cjs` (run by `nyx-dev smoke`); the old chat's smoke is kept as `test/nyx-voice-smoke-legacy.cjs`. `src/surfaces/chat/voice-smoke.test.tsx` runs the same conversation against `ChatSurface` in jsdom.
