# Nyx 1.0 / 2.0 program design

Date: 2026-12-17. Status: approved by the owner on 2026-12-17 ("do everything except a larger LLM"); next step is the implementation plan. Owner: dwaipayan. Nothing in this document has been built.

Source material from the owner is copied into the repo beside this file: inputs/owner-uiux-roadmap.md (UI/UX roadmap, per-surface requirements, palette, personality text, onboarding copy) and inputs/owner-feature-suggestions.md (feature ideas, consent modes). Builders read both. Where this document and the roadmap disagree, this document wins (the roadmap predates 0.19.2).

## 1. Intent

Nyx today is a local-first desktop pet with a capable but crowded chat bubble and a settings window inherited from the upstream pet app. The owner finds the settings window, the chat bubble and the tools/reminders panel dated and rough, likes the pet animations, and wants Nyx to become a pet that is also useful. Headline new capability: listen to the owner's prospect calls (MS Teams, Zoho Meeting) and hand over a brief afterward with insights.

Nyx is an internal, for-fun project (owner, 2026-12-17). "Production and GTM ready" therefore means internal-rollout quality: installs cleanly, upgrades without losing the vault, is stable, accessible and documented. It does not mean a commercial launch. Art and third-party licences are recorded in NOTICE but are not a gate.

Nyx must stay lightweight (owner, 2026-12-17): the only chat model is the resident MiniCPM5-1B (or a successor of the same size), no larger model is added, and every feature must fit that model and the resource budget in section 13, D8. Where a feature would need a bigger model, it is redesigned around the 1B model (grounded extraction, rules in code) or cut.

## 2. Goals, non-goals, anti-goals

Goals
- G1. A coherent Nyx design system and rebuilt chat, settings, tools/tasks, onboarding, voice, memory and command surfaces that feel current on Windows 11.
- G2. Pets that visibly express what the AI is doing (listening, thinking, speaking, reading, remembering, success, confused, error, sleeping, reminder), plus a way to add many more pets.
- G3. Post-call briefs for Teams and Zoho Meeting calls, fully local, using only the resident 1B-class model.
- G4. Internal-rollout readiness: performance budget, accessibility, upgrade safety, tests, docs, release flow.

Non-goals
- No cloud inference, no accounts, no registration, no wake word, no passive listening, no automatic update checking (the owner's roadmap lists these as things to avoid).
- No macOS/Linux UI work in this program. The shipped platform is Windows x64; Mac stays CI-only.
- No live (during-call) insights, no meeting bot joining calls.
- Not in this program: calendar triage, replies in the user's voice, clipboard intelligence, ambient "gifts", wellbeing mirroring. They stay in the feature-suggestions backlog (section 14).

Anti-goals (failure even if it technically works)
- A heavier app: idle CPU/RAM must not grow noticeably; animations must have a low-resource mode.
- Any recording that is not started by an explicit user click, or any recording without a visible indicator.
- Losing or corrupting the encrypted memory vault on upgrade.
- Breaking the working voice and memory implementations without need.
- Adding a second, larger LLM, or any resident process or window that is not needed while the owner is idle.
- Features whose quality depends on a model bigger than MiniCPM5-1B and that ship anyway; they are cut or reworked instead.

## 3. Starting point (verified)

Stack: Electron ^41 host, plain script-tag renderers (no bundler, no React, no Tailwind), strict CSP (script-src 'self'), settings = 12 tabs, about 25k lines of vanilla JS plus 3.9k lines of CSS, 4-language i18n (settings-i18n.js, 2044 lines). Python FastAPI gateway in front of llama-server; default model MiniCPM5-1B Q8 (4k context); Whisper base-q5_1, batch only, 16 MiB clip cap (about 8 min); MiniLM semantic recall; Kokoro voice. Owner PC: Core Ultra 5 235, 31.5 GB RAM, integrated GPU only (CPU inference).

Roadmap status per code audit (Haiku recon, grep-level; Phase 0 re-verifies each row):
- Present: stop generation, interrupt while speaking, silence detection, live transcript, reduced-motion CSS, memory encryption (nyx-vault, DPAPI), pet accepts file drops, global shortcuts for chat and dictation, reminders, clipboard OCR.
- Partial: markdown (hand-rolled, no tables or highlighting), copy/regenerate/read-aloud, design tokens (light/dark by OS only), pet states (speaking, thinking only), drag reactions, perf data (benchmark endpoint, process RSS, no live UI).
- Absent: chat modes and resizable window, pinned conversations, radial menu, command palette, waveform, mic picker and tests, memory manager and incognito, personality profiles, onboarding name/personality/model recommendation/voice step, high-contrast, Mica/acrylic, loopback audio, diarization, meeting summarisation.

Windows today: pet render + hit windows, chat bubble (minicpm-chat.html, hosts #nyx-panel tools/memory/reminders), settings, Sessions Dashboard, Session HUD, onboarding wizard, permission bubble, update bubble. There is no separate tasks window; "tasks" are the reminders list inside #nyx-panel.

Constraints from the repo: one Nyx at a time (chat renderer hardcodes 127.0.0.1:18765); no compiler on the owner PC (binaries come from CI); a frozen sidecar exe shadows source; every settings write goes through settings-controller; hooks use only Node built-ins; commit messages are plain imperative sentences; Nyx behaviour goes in nyx-*/minicpm-* files so upstream-derived files stay close to upstream.

## 4. Releases

- 1.0.0 = Project A (UI/UX), Project B (pets and moods), Project D (rollout readiness).
- 2.0.0 = Project C (call briefs) plus its follow-ons (commitment tracker, ask-about-screen).
- Intermediate tags 0.20 to 0.23 map to phases below. The owner's old roadmap numbering (0.13 to 1.0) predates 0.19.2 and is retired.

## 5. Project A: UI/UX revamp (1.0)

Approaches considered
1. Re-skin the vanilla windows with a token stylesheet. Cheapest, but not what the owner asked for (shadcn) and keeps the 98-era component feel.
2. Rewrite every window in React + shadcn. Consistent, but needlessly rewrites pet, hit, permission and update windows that already work.
3. Hybrid (recommended, owner asked for shadcn): new React + shadcn windows for the surfaces the owner dislikes plus the new ones; vanilla windows that must stay (pet, hit, permission bubble, update bubble, Sessions Dashboard, Session HUD) get the shared token stylesheet only.

Decisions
- A1. New workspace clawd-on-desk/nyx-ui/: Vite + React + TypeScript + Tailwind v4 (@tailwindcss/vite) + shadcn/ui (Radix) + lucide icons + cmdk (shadcn Command). Multi-page build into clawd-on-desk/ui-dist/, loaded by BrowserWindow.loadFile, packaged by electron-builder. Built bundles are static files, so the existing CSP (script-src 'self') holds. components.json is created with Tailwind config blank (v4), cssVariables true, aliases "@/...". This is required before the shadcn MCP can be used.
- A2. Main process stays the source of truth. Preload bridges are kept or extended, never replaced. settings-controller remains the only settings writer; the React settings window talks to the same IPC.
- A3. Design tokens (from the owner's roadmap): Midnight #0B0D14, Deep Navy #141824, Electric Violet #8B5CF6, Lavender #C4B5FD, Cyber Cyan #22D3EE, Emerald #34D399, Soft White #F8FAFC; Segoe UI Variable; line icons only (no emoji icons); light, dark, system plus reduced-motion and high-contrast. Tokens are exported twice, as Tailwind theme variables for nyx-ui and as a plain CSS file for the vanilla windows. Windows 11 Mica/acrylic is used where Electron supports it, with CSS blur as fallback (Phase 0 spike confirms the API).
- A4. Surfaces, in build order: shell and tokens; chat (Compact, Conversation, Workspace modes; resizable; scrollable history; markdown with tables and highlighted code; copy, regenerate, read-aloud per message; pin conversations; stop; no auto-hide while a reply is being read); settings (Appearance, General, Personality, Voice, Memory, AI Engine, Privacy, Shortcuts, Reminders, Advanced, About; the legacy developer tabs (agents, Telegram approval, Remote SSH, animation overrides and map, mobile, doctor, hardware buddy, theme importer) stay in the existing vanilla settings window, reachable from Advanced as "Classic settings", see section 13 D2); command palette (global shortcut, Raycast-style); radial quick-action menu with a keyboard list alternative; voice interface (waveform, mic picker, mic/speaker test, live transcript, interrupt); memory manager (categories, tags, search, pin, edit, delete, import/export, suggestions needing confirmation, incognito); tools and tasks panel (reminders, tasks, tools; lives in Workspace mode, not a separate legacy panel); onboarding v2 (name, personality, hardware-based runtime profile Lightweight/Balanced/Performance, which sets threads, context size, GPU offload or CPU, animation rate and neural voice on/off for the same 1B model and does not change models; voice step; interactive tutorial); AI-engine status popover (measured tokens/sec, device, RAM); personality profiles (Companion, Professional, Architect, Creative, Minimalist, Custom; they change instructions only).
- A5. Language: en is complete at 1.0; zh/ko/ja fall back to English for new strings. Translating them is a follow-up (my call).
- A6. Interaction model: single click opens chat; double click starts a voice conversation; right click or long press opens the radial menu; Escape closes the active surface; Ctrl+Shift+M and Ctrl+Shift+Space keep their current meaning.
- A7. Lightweight UI rules. One on-demand React host window serves chat, settings and the other surfaces (created on first use, closed after a few idle minutes) instead of one resident window per surface; the radial menu is a transient window created on demand; no animation runs while the pet is hidden, in Do-not-disturb or during a fullscreen app. Phase 0 measures the cost and open latency of one React window before more are added; if opening the palette takes more than about 300 ms, the palette alone gets a kept-alive hidden window.

## 6. Project B: pets and moods (1.0)

- B1. Mood engine (new nyx-mood.js plus a small renderer overlay). Input: Nyx AI states (listening, thinking, speaking, reading, remembering, success, confused, error, sleeping, reminder) and the existing agent states. Output: a base animation chosen from the pet's rows plus a procedural overlay drawn in the pet window (cyan waveform driven by mic level for listening, violet glow and head-tilt for thinking, amplitude bob for speaking, particles for remembering, soft concern not red alerts for error). Because overlays are procedural, every pet, including imported ones, gets the full mood set without per-pet art.
- B2. Mapping onto the Codex pet atlas (9 rows: idle, running-right, running-left, waving, jumping, failed, waiting, running, review): idle=idle, waving=greeting/reminder, jumping=success, failed=error/confused, waiting=listening, running=thinking/working, review=reading, running-left/right=roaming. Sleeping and remembering use idle plus overlay. Moods a theme maps natively (theme.json) override the default mapping.
- B3. Interactions: click/double-click/long-press as in A6, drag-and-drop a document onto the pet opens a contextual action card (summarise, extract, ask, risks, rewrite, translate by file type; limited to what the 1B model does well: text extraction, chunked summaries and Q&A over passages, and OCR for images and screenshots; spreadsheets are analysed in code and only narrated by the model; no image understanding beyond OCR), drag and drop reactions, idle stretch, sit-on-taskbar via the existing roam code, cursor-follow where the theme supports it. All behaviours individually toggleable, with a single low-resource mode.
- B4. Adding pets: extend codex-pet-importer to accept the 8x11 v2 atlas as well as 8x9; add an in-app Pet Gallery that reads the public Petdex manifest (petdex.dev/api/manifest) and installs via the existing importer; bundle a small curated starter set; add one original Nyx pet from assets/source/nyx-base.png with all mood rows drawn natively. Art production is the long pole of this project and may slip independently of code (risk R1). Provenance goes in NOTICE; licences are not a gate.
- B5. Default pet becomes the original Nyx pet when it is ready; Cybercat stays selectable.

## 7. Project C: call briefs (2.0)

Flow
1. Detect: when a Teams or Zoho Meeting window is foreground (process or window-title match, reusing the Windows foreground-window code via koffi), the pet offers once: take notes? Nothing records before the click. No background audio capture exists.
2. Capture (explicit start): two tracks, mic as "You" and system audio loopback as "Them". Electron supports loopback in setDisplayMediaRequestHandler (audio: 'loopback') on Windows; no new native dependency. A visible indicator stays on for the whole recording. Loopback includes all system audio; Nyx records only between click-start and stop.
3. Consent modes per meeting: Local-only (default), Announced (owner confirms participants were told; the confirmation is logged), Redacted (names and numbers hashed, only actions kept).
4. After the call (meeting window closes, silence timeout, or manual stop): batch transcribe each track in the background with Whisper (the existing base model by default; the small model only if the spike shows base is not accurate enough, and then loaded only for the job), at below-normal priority, in overlapping chunks under the 8-minute cap, with segment timestamps (verify the bundled whisper-server build supports them), merge by time into a You/Them transcript.
5. Brief, built for the resident 1B model: the transcript is cut into windows of about 3,000 tokens; MiniCPM5-1B extracts structured items from each window under a JSON grammar (commitments with owner and due date, objections, and signals: pains, budget, timeline, decision makers, competitors). Every item must quote a verbatim span of the transcript and code checks the quote, so an invented or unsupported item is dropped and never shown. Code, not the model, merges and de-duplicates windows and computes the metrics (talk ratio, questions asked per side, longest monologue, silences). The model writes only short pieces: a three-line summary of the merged items and a draft follow-up email from the commitments. The brief is delivered once, as a single notification from the pet, and opens in Workspace mode. Expect a plainer brief than a large model would write: no "mood of the room" and no nuanced strategy advice.
6. Storage: transcript and brief go into the encrypted vault; audio is deleted after transcription by default (setting).

Decisions and constraints
- C1. Several prospects on one call all appear as "Them" in 2.0. Diarization (ONNX models via the existing ONNX Runtime, no torch) is a later option.
- C2. No larger model is added (owner decision). Brief quality is protected by grounding (every shown item cites transcript text), by moving counting and merging into code, and by the evaluation in C6. Jobs run in chunks at below-normal priority on the existing llama-server so chat stays responsive; a job that takes more than 10 minutes finishes while the PC is idle.
- C3. Echo: if the owner uses speakers, the prospect leaks into the mic track. Use Chromium echo cancellation and test; headphones are the documented recommendation.
- C4. Whisper can hallucinate on silence; drop low-energy segments before transcription.
- C5. Zoho Meeting is the owner's employer's product. The owner should confirm employer policy on recording client calls; Nyx shows a one-time first-run reminder.
- C6. 2.0 spike gates (thresholds and test data in section 13, D7), in order, each go/no-go: (1) loopback plus mic capture on this PC during a real Teams test call; (2) Whisper small accuracy on accented English; (3) extraction-pipeline evaluation on three transcripts with the resident 1B model; (4) end-to-end latency. Only after the gates pass is the UI built.

## 8. Project D: internal-rollout readiness (1.0)

- Performance budget: measure idle CPU, RAM and startup time on the owner PC at the start of Phase 0; no regression beyond an agreed margin at 1.0.
- Accessibility: keyboard reachability for every control (radial menu has a list alternative), reduced motion, high contrast, minimum contrast ratios in both themes.
- Upgrade safety: install-over-existing test with a populated vault (nyx-dev install, which backs up first); settings and memory migrate without loss.
- Tests: unit tests for every new main-process module; component tests for nyx-ui; the Electron smokes extended for the new windows; a visual-baseline harness (Playwright over a debugging port) that screenshots every window.
- Docs: README, a short user guide, a CHANGELOG, NOTICE provenance for pets.
- Release: /nyx-release 1.0.0 pre-release with SHA256SUMS, as today.

## 9. Execution model (agent teams)

Phase 0 (one owner, high effort): visual baseline harness (needs a switch on nyx-dev start that forwards --remote-debugging-port to launch.js; today it forwards nothing); audit re-verification of section 3; nyx-ui scaffold, components.json, tokens, window shell, IPC conventions; Vite build wired into ci.yml and preview-mac.yml; make the chat renderer's sidecar port configurable so two instances can run (touches minicpm-chat-renderer.js:55). Gate: a "hello" window renders from the packaged installer built by CI.

Phase 1 fan-out, one branch per team, merged to main only when CI is green:
- Chat team: chat surface and voice UI. Owns minicpm-chat*.{js,html}, nyx-ui/src/chat.
- Settings team: settings port, onboarding v2, personality profiles. Owns settings-*.js, nyx-ui/src/settings, onboarding files.
- Pets team: mood engine, importer, gallery, interactions, original pet. Owns theme-*.js, hit-*.js, renderer.js, themes/, new nyx-mood files.
- Memory and tools team: memory manager, incognito, tools/tasks panel, command palette, radial menu. Owns nyx-memory.js, nyx-vault.js, nyx-tools.js, nyx-ui/src/palette.
- QA team: tests, visual baselines, smokes, accessibility checks. Owns test/.
- Call-brief spike team (gateway only, no UI until gates pass). Owns new minicpm-sidecar/gateway modules and a spike branch.
Shared files (main.js, prefs.js, settings-i18n.js, preload-*.js, package.json) are changed by one integrator via small commits; teams add behaviour in new files with a single registration line. Only one team runs the app at a time (QA or the integrator); other teams rely on unit tests and the harness.

Models and effort (guideline, tuned per task): architecture, cross-team review, security and consent design on Opus with high effort; implementation on Sonnet at medium; mechanical ports (tab-by-tab settings port, i18n keys) on Sonnet at low to medium; read-only audits and screenshot triage on Haiku; the advisor is called at each phase gate. Keep concurrent agents under about ten to limit cost.

Phase order and tags: Phase 0 then 0.20 (shell, tokens, chat modes); 0.21 (settings, palette, radial); 0.22 (moods, pets, voice UI, memory manager); 0.23 (onboarding v2, hardening); 1.0.0; then C spike, 2.0.0.

## 10. Risks

- R1. Original pet art is the long pole; mitigation: ship 1.0 with the mood engine over imported pets and the original pet as a late add.
- R2. Porting the settings UI is large; mitigation: port only the daily-use sections for 1.0 (about half of the tab code), park the rest in Classic settings (section 13, D2), port them after 1.0.
- R3. Parallel teams collide on shared files and CI minutes; mitigation: file ownership, integrator role, small commits.
- R4. A 1B model extracts less reliably than a large one; mitigation: quote-grounding, rules and metrics in code, and the C6 evaluation. If the brief is not useful, the 2.0 scope shrinks to transcript plus metrics plus grounded action items.
- R5. Haiku audit is grep-level; mitigation: Phase 0 re-verification.
- R6. Mica/acrylic API support is unconfirmed; mitigation: CSS blur fallback.
- R7. Recording laws and employer policy; mitigation: consent modes, first-run reminder, local-only default.

## 11. Open items left to the builder

(Section 13 records the questions a fresh reader raised and how each was settled.)

Exact loopback echo handling, Whisper chunk overlap, extraction prompt and grammar design, Petdex manifest field names, which theme.json mood keys to add, and component-level design of each surface (a visual companion or Figma pass can precede Phase 1 if the owner wants to approve looks first).

## 12. Owner decisions recorded

Calls on Teams and Zoho Meeting; brief after the call; internal fun project, licences not a gate; shadcn requested; four projects in the order UI, pets, calls, rollout; Nyx stays lightweight with no larger LLM (2026-12-17); proposed defaults in section 15 accepted.

## 13. Calls made by the designer (owner to check)

These answer the questions a fresh reader raised. Each is the designer's call, not something the owner agreed to.

- D1. Vault v3 comes first. Before chat, memory or tasks work starts, Phase 0 adds a versioned vault schema (v3) with a one-way migration. The migration writes a copy of the old vault inside the profile before changing it; downgrade is unsupported except by restoring that copy. Contents: notes with category, tags and pin; conversations; tasks. Transcripts and briefs (2.0) do not go in the main vault (it caps at 128,000 characters); each call gets its own DPAPI-encrypted file under <userData>/nyx-calls/ using the same codec. This migration defines the upgrade-test fixture.
- D2. Settings scope. 1.0 ports the daily-use sections only: Appearance, General, Personality, Voice, Memory, AI Engine, Privacy, Shortcuts, Reminders, About. The existing vanilla settings window stays as "Classic settings" under Advanced, with the shared token stylesheet applied, and keeps the legacy developer tabs until they are ported after 1.0. The upstream-closeness rule is relaxed for settings and chat files (there is no upstream remote); Nyx behaviour still goes in nyx-*/minicpm-* files, and shared files still go through the integrator.
- D3. Chat. The new chat is a new window behind a setting (nyxUi.chat) while the old chat stays until voice and memory parity. The renderer logic (nyx-speech, nyx-neural, nyx-thread, nyx-memory) is moved into typed modules in nyx-ui/src/lib with unit tests, not wrapped as script tags. The voice smoke is rewritten against the new DOM when parity is reached; the old chat is deleted in the last 1.0 commit. Chat and tools/tasks panel are one surface (the panel becomes the Workspace-mode sidebar), owned by one team.
- D4. No second chat model (owner decision: keep Nyx lightweight). The Lightweight/Balanced/Performance choice in onboarding and AI Engine settings selects a runtime profile for MiniCPM5-1B: thread count, context size, GPU offload or CPU, animation frame rate and neural voice on/off. The neko LoRA persona stays. Personality profiles change instructions only; for the 1B model the Architect profile enforces its section headings with a fixed response scaffold (and a grammar where needed) instead of relying on the model to remember them.
- D5. Pet interactions. Single click opens the chat in Compact mode; double click starts voice; right click or long press opens the radial menu. The existing reactions are kept: three or more rapid clicks play the annoyed/flail reaction, and the Session HUD reveal moves to hover-dwell and the radial menu. The current native context-menu entries (mini mode, sleep/DND, hide pet, send to display, start on login, dashboard, quit) move into the radial menu's "More" list and stay in the tray, so Quit, Hide and Settings are always reachable.
- D6. Port isolation. The goal is a dev or QA instance beside the owner's installed Nyx and parallel QA instances. Phase 0 derives every port (gateway, llama-server, host 23333 range, CSP connect-src, onboarding) from one NYX_PORT_BASE variable and isolates runtime.json per profile. It is dev/QA-only; shipped defaults are unchanged. Cut line: if invasive, QA serialises and this is dropped.
- D7. Call-brief spike. It runs in parallel with the 1.0 phases on a throwaway branch (capture is Electron-side, so a minimal test page plus gateway modules, no product UI); product UI starts only after 1.0. Test data: a scripted test call the owner holds on Teams with a second device, plus synthetic transcripts with planted commitments and objections for faithfulness scoring; no real client audio is needed. Proposed pass thresholds: capture, both tracks audible with no dropout over 30 minutes; transcription, word error rate at most about 15 percent on the test call; extraction, at least 70 percent of planted commitments recovered, no shown item that fails the quote check, and the owner reads three briefs and judges them useful; latency, Whisper on both tracks plus extraction within 10 minutes for a 30-minute call on the owner PC at below-normal priority, otherwise process while idle.
- D8. Verification. The upgrade test runs on a fixture profile with a seeded vault (copied from the migration fixture), at every phase tag. nyx-dev install on the owner's real profile (backup first) runs only when the owner asks, planned for 0.23 and 1.0. Phase 0 measures idle CPU, RAM and startup time on the owner PC and proposes budgets (starting point: idle CPU no more than 20 percent above baseline, startup no more than 1 second slower, each new React window created lazily and closed when idle); the owner approves the numbers once at the end of Phase 0.
- D9. Tasks. A task is a reminder with an optional due date, an open/done state and a source (manual, or later a call brief). Tasks live in the encrypted vault; existing plaintext reminders are migrated on first run. Recurrence is deferred.

## 14. Backlog (not in this program)

Calendar triage and prep packs; replies in the owner's voice (local adapter); clipboard intelligence and secret redaction; ambient "gifts" and proactive suggestions; work-rhythm mirroring and wellbeing; semantic recall over work history and a timeline view; window and workspace control; diarization for multi-prospect calls; translating zh/ko/ja strings.

## 15. Resolved with the owner

1. Conversation history: the proposed default is accepted. Keep full history on this PC regardless of the "remember" toggle, encrypted in the vault, for 30 days; Incognito stores nothing.
2. Click model: D5 accepted as written.
3. Second chat model: none. Nyx keeps the single MiniCPM5-1B model (section 1, D4).
