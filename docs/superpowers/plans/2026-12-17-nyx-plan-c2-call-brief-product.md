# Nyx Plan C2: Call-Brief Product (2.0)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the G6 spike into the shipped 2.0 feature: Nyx notices a Teams or Zoho Meeting window, the pet offers once to take notes, the owner clicks Start, two tracks are recorded with a visible indicator, the gateway turns them into a grounded brief in the background, and the brief is kept encrypted per call, shown in a viewer surface and can feed the tasks list.

**Architecture:** One host domain module, `src/nyx-ui-brief.js` (already in `CONVENTION_DOMAINS`), composes five helper modules, each a `create(deps)` factory that does no I/O at creation: `nyx-meeting-detect.js` (foreground-window matcher over a koffi probe added to `win-fullscreen-detect.js`), `nyx-call-consent.js` (offer policy and consent log), `nyx-call-store.js` (one DPAPI file per call under `<userData>/nyx-calls/`), `nyx-call-recorder.js` with `nyx-call-wav.js` (capture state, WAV tracks, the display-media and permission handlers of a dedicated session partition) and `nyx-call-jobs.js` (client of the gateway's `/api/brief`). Two nyx-ui surfaces: `call` (the pet's offer card, which becomes the recording indicator; the Start click and `getDisplayMedia` happen in this window) and `brief` (the viewer). Extraction, Whisper, below-normal priority and the chat gate stay in the gateway modules the spike wrote; the host only submits, polls, cancels and stores.

**Tech Stack:** Electron ^41 (`session.fromPartition`, `setDisplayMediaRequestHandler` with `audio: "loopback"`, `desktopCapturer`, `safeStorage`), koffi ^2.15 (already a dependency), node:test; React + shadcn + Vitest in `nyx-ui/`; AudioWorklet; Python 3.11 + FastAPI + pytest for two small gateway changes.

**Spec:** docs/superpowers/specs/2026-12-17-nyx-1-0-program-design.md section 7 (flow, C1 to C6) and 13 (D1, D7, D9). Master plan contracts C2 to C4, C6, C10, C11, C15 and reconciliation items 6, 8, 9. Spike plan: 2026-12-17-nyx-plan-c-call-brief-spike.md (Outline: 2.0 product work, Requests 1 to 4). Measurements and scope: docs/superpowers/specs/2026-12-17-g6-call-brief-decision.md. Module conventions: docs/superpowers/plans/SEAMS.md.

**Starts after:** G5 (tag 1.0.0) and the owner's go on the G6 note. Branch `feat/c2-call-brief` off `main`. The spike's gateway modules and the two `server.py` registration lines (spike Request 1, uncommitted in the tree today) land first as the integrator's commit "Add the call-brief gateway modules from the G6 spike".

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

Added for C2:

- **Never auto-record.** Detection only offers. Capture starts only from a trusted click on Start inside the `call` surface, and the display-media handler also requires `request.userGesture`. Auto-stop (meeting window gone, long silence) is allowed; auto-start is not.
- **The indicator is the recording.** The `call` surface is held open (`host.hold`) and always on top while recording; closing it, Escape-to-close or a renderer crash stops the recording. There is no hidden capture window.
- **Nothing sensitive in logs.** Host and gateway logs carry call ids, statuses, durations, byte and sample counts only: never audio, transcript text, quotes, item text, meeting window titles, device labels or participant names. Task 10 audits this.
- **Plaintext lives only as WAVs, and only until transcription.** Everything else (record, consent log, transcript, brief, title) is in the per-call DPAPI file. WAVs sit in `<userData>/nyx-calls/audio/<callId>/` and are deleted when the brief is stored or the call is discarded.
- **English only, Whisper base only** (integrator decision; `ALLOWED_WHISPER_MODELS` stays base).
- **Brief scope flag.** One pref, `nyxCallBriefScope` (`"actions"` or `"full"`), is sent with each job. `"actions"` is the spec's fallback scope (transcript, metrics, grounded commitments, follow-up email); `"full"` adds objections and signals, shown as "Possible". The default is `"actions"` until the G6 note's owner review sets it (Owner question 1).
- **Testing capture:** files, the fake media device and short loopback runs only, never the owner's live mic or call audio (reconciliation 9). Steps on a real Teams or Zoho Meeting call are marked **[owner]**; steps that run Nyx are **[integrator]**.
- Brief LLM calls keep `lora: []` and `enable_thinking: false` (unchanged gateway code).

## Review Focus

Inputs and conditions the spec implies but no feature test would exercise. Each has a pinning test in the task named.

1. **A start without a real click.** A synthetic click (`isTrusted: false`), a focus event, a display request without `userGesture`, a request from a window other than the `call` surface, or a second Start on the same call. Expected: no file, no stream. `recorder refuses every start that is not a trusted click in the call surface` (Task 4).
2. **The recording outlives its indicator, or the indicator outlives the recording.** The surface is closed, crashes or stops sending PCM; a capture device is unplugged. Expected: the recording finishes as partial within 5 s and the indicator state is off. `a PCM stall or a lost track finishes the call as partial` (Task 9).
3. **A crash or quit mid-call leaves WAVs with zero-size headers** that the gateway's `read_wav_pcm16` rejects. Expected: headers repaired from the file size on next start and the call briefed as partial. `repairWavHeader restores sizes after an abrupt stop` (Task 4), `start recovers a call left in recording` (Task 9).
4. **The per-call vault limit.** `memoryCodec` checks `limit` against the plaintext on seal and against the base64 ciphertext on open, so a limit sized only for the plaintext seals files it then refuses to open. `a call at MAX_CALL_BYTES seals, commits, loads and opens` (Task 3).
5. **Teams chat is not a meeting.** The chat, calendar and activity views share the `ms-teams.exe` process with meeting windows. `matchMeeting classifies every fixture` with negative fixtures (Task 1).
6. **The scope flag leaks.** With `"actions"` the gateway summary still names objections and the markdown carries them. `actions scope builds no objections, signals or objection summary line` (Task 5, gateway), and the host never stores `markdown` (Task 3).
7. **Redacted mode keeps something it should not.** `redactResult keeps only commitments and hashes names and numbers` (Task 3).

## Plan notes (verified 2026-12-17)

- G6 note status: GO on recall (88.5 percent on the held-out set D, one 30-minute call at 50 percent), zero ungrounded items, latency (about 105 s projected for 30 minutes). The owner review table is blank, and the 30-minute capture run and a real Teams/Zoho call are "Not validated". The note recommends shipping transcript, metrics, grounded commitments and the template email, with objections and signals as "possible" items or later (objection precision 50 to 78 percent). Hence the scope flag.
- The gateway as it is: `build_brief` is rules-based (`brief_rules.py`), `classify=False` by default; the model writes only the email subject, which code verifies. `BriefJobs` runs one job at a time on a worker created with the first job, keeps results in memory only, deletes the input WAVs only when a job is done (error and cancel keep them), and maps `extracting`/`writing` to `waiting_for_chat` while `ChatGate.busy`. Below-normal priority (`lowprio.set_priority`) and the chat yield are already in the gateway; the host adds neither.
- `POST /api/brief` resolves both paths inside `calls_dir` = `$NYX_CALLS_DIR` or `~/.minicpm/calls`. The host must set `NYX_CALLS_DIR` in the sidecar spawn env (`src/minicpm-chat.js` env block near line 541), or dev runs would point at the real home folder (Request 3).
- `GET /api/brief/{id}` returns 404 for an unknown id, which after a sidecar restart means "resubmit". `DELETE` on a finished job returns `{cancelled: false}` and keeps the result (with the transcript) in gateway memory; Task 5 makes it forget finished jobs.
- `createVault(dir, safeStorage, windows, { file, prefix, limit })` (`src/nyx-vault.js`): `vault("seal", text)`, `vault("commit", prefix + sealed)` (atomic tmp+rename, re-opens before writing), `vault("load")` (string or `false`), `vault("open", stored.slice(prefix.length))`. On Windows it uses DPAPI through koffi directly. `nyx-store.js` uses `limit: 4100000`.
- `win-fullscreen-detect.js` declares koffi structs `ClawdRECT` and `ClawdMONITORINFO`. koffi type names are global: the new probe declares no struct (it needs only handles, ints and a UTF-16 buffer).
- No module sets a permission or display-media handler today; `src/minicpm-ptt.js` calls `getUserMedia` on the default session and relies on Electron's default grant. A deny-unless-recording handler on the default session would break voice, so capture uses its own partition, `nyx-call` (not persisted), set on the `call` surface (Request 2).
- nyx-ui `host.html` CSP is `default-src 'none'; script-src 'self'; ... connect-src http://127.0.0.1:*`. An AudioWorklet module served from `'self'` should pass `script-src`; Task 4 Step 6 probes it. The spike proved `userGesture: true` only for a click in the capturing page, which is why Start lives in the capturing window.
- The tasks domain exports `createTasksService({ store, emit })`; `add({ text, due?, source })` caps text at 180 characters, needs `due` as a future epoch number, and throws at `LIMIT` 200 tasks. The brief's `due` is a phrase ("by Friday"), never a date.
- `nyx-mood.js` exports `setMood(mood, opts)` (singleton) and `sidecarUrl()` is in `src/nyx-sidecar-url.js`. `deps` (SEAMS) has no `session`, `safeStorage`, `desktopCapturer`, `clipboard` or `Notification`: the brief module requires `electron` lazily inside `start()`, and tests inject `deps.electron`.
- `shot.mjs` fixtures resolve `invoke` only; `on()` never fires. Both surfaces render from `invoke` results and use events only to refresh.
- Real Teams and Zoho Meeting window titles and the Zoho desktop process name are **not verified**. The matcher's rules and fixtures start from the forms below and Task 1 Step 6 replaces them with titles the owner captures (anonymised by hand).

## Decisions

- **Offer and indicator are one window.** The `call` surface opens beside the pet in "offer" state; Start turns it into the recording pill (red dot, elapsed time, level meters, Stop). It is frameless, always on top, not resizable, and while recording it is held open and ignores Escape.
- **Redacted mode** (spec C1 to C3 "names and numbers hashed, only actions kept"): the host stores commitments and metrics only; in item text, quote, due and email every digit run, every number word and every capitalised word is replaced by, except words on a fixed keep list (pronouns and their contractions such as `I`, `I'll`, `We`, `We'll`, `You`, `They`, `Our`; sentence openers such as `The`, `A`, `And`, `But`, `So`, `Yes`, `No`, `Okay`, `Thanks`, `Hi`; day and month names), so a name that opens a sentence is still hashed, `[#xxxxxx]` (HMAC-SHA256 of the lower-cased word with a random per-call key that is never stored). The transcript and summary are not stored. Owner question 2 asks whether that is what Redacted should keep.
- **Commitments to tasks** keep the brief's due phrase in the text ("Send the pricing deck (by Friday)") and send no `due` number. No date is guessed.
- **Audio is always deleted** after a brief is stored or the call is discarded. The spec's "(setting)" is not built: there is no keep-audio option in 2.0.
- **Mapping to the requested work items:** (1) Task 1, (2) Task 2, (3) Task 4, (4) Task 3 (the store comes first because capture writes its record at Start), (5) Task 5, (6) Task 6, (7) Task 7, (8) Task 8, (9) Task 9, (10) Task 10.

---

### Setup

- [ ] **Step 1:** `git switch main && git switch -c feat/c2-call-brief`; set `NYX_GH_ID` as in the Global Constraints. Confirm the integrator's gateway commit is on `main`: `cd minicpm-sidecar && uv run pytest -q tests/test_brief_jobs.py tests/test_brief.py tests/test_brief_rules.py` passes.
- [ ] **Step 2:** Confirm Requests 1 to 3 have landed (prefs keys, surface entries with `partition`, `NYX_CALLS_DIR`). Tasks 1 to 3 do not need them; Task 4 onwards does.

---

### Task 1: Meeting detection by foreground window

**Files:**
- Modify: `clawd-on-desk/src/win-fullscreen-detect.js` (add `createForegroundWindowProbe`; the fullscreen probe is untouched)
- Create: `clawd-on-desk/src/nyx-meeting-detect.js`, `clawd-on-desk/test/fixtures/meeting-windows.json`, `clawd-on-desk/scripts/nyx-foreground-probe.cjs` (dev tool, prints to the console only)
- Test: `clawd-on-desk/test/nyx-meeting-detect.test.js`, extend `clawd-on-desk/test/win-fullscreen-detect.test.js`

**Interfaces:**
- Produces (`win-fullscreen-detect.js`): `createForegroundWindowProbe(options?: { isWin?: boolean, koffi?: object, onError?: (err) => void }): { foreground(): { handle: unknown, id: string, title: string, exe: string } | null, inspect(handle): { alive: boolean, title: string } }`. koffi calls: `GetForegroundWindow`, `GetWindowTextW`, `GetWindowThreadProcessId`, `IsWindow` (user32); `OpenProcess(0x1000)`, `QueryFullProcessImageNameW`, `CloseHandle` (kernel32). `id` is `String(koffi.address(handle))`; `exe` is the lower-cased base name. Off Windows or when the FFI fails, `foreground()` returns `null` and `inspect()` returns `{ alive: false, title: "" }`; it never throws.
- Produces (`nyx-meeting-detect.js`): `matchMeeting({ exe: string, title: string }): { app: "teams" | "zoho" } | null`; `create(deps: { probe, onMeeting(m: { app, id, handle }), onEnded(m: { app, id, reason: "closed" }), intervalMs?: 3000, endGraceMs?: 20000, now?, setInterval?, clearInterval? }): { start(), stop(), tick(), current(): { app, id } | null, forget(id) }`.
- Rules (initial, replaced by Step 6 data): Teams when `exe` is `ms-teams.exe` or `teams.exe` and the title ends in `| Microsoft Teams` and the part before it is not a navigation view (`Chat`, `Activity`, `Calendar`, `Teams`, `Calls`, `Files`, `Apps`, `Communities`, `OneDrive`, `Settings`, `Microsoft Teams`) and does not start with `Chat |`; Zoho when `exe` matches `/zoho.*meeting/`, or `exe` is a browser (`chrome.exe`, `msedge.exe`, `firefox.exe`, `brave.exe`) and the title contains `Zoho Meeting` but not `Sign in`, `Schedule` or `Recordings`. A false positive costs one dismissable offer, so the rules lean inclusive.
- Behaviour of `tick()`: when the foreground window matches and its `id` is not the current or a forgotten meeting, it becomes `current` and `onMeeting` fires once. While a meeting is current, each tick calls `probe.inspect(handle)`; when the window has not been alive for `endGraceMs`, `onEnded` fires once with reason `closed` and `current` clears. A title change never ends a meeting (screen sharing and call transfers rename the window), and switching the foreground to another app does not end it either. `create` starts no timer; `start()` does.

- [ ] **Step 1: Write the failing tests.**

```js
// test/nyx-meeting-detect.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { matchMeeting, create } = require("../src/nyx-meeting-detect");
const FIXTURES = require("./fixtures/meeting-windows.json");

test("matchMeeting classifies every fixture", () => {
  assert.ok(FIXTURES.some((f) => f.expect === null), "needs negative fixtures");
  for (const f of FIXTURES) assert.deepEqual(matchMeeting({ exe: f.exe, title: f.title }), f.expect, f.note);
});

test("matchMeeting is case-insensitive on exe and tolerates junk", () => {
  assert.deepEqual(matchMeeting({ exe: "MS-TEAMS.EXE", title: "Q3 pricing review | Microsoft Teams" }), { app: "teams" });
  assert.equal(matchMeeting({ exe: "", title: "" }), null);
  assert.equal(matchMeeting({}), null);
});

function harness() {
  let t = 0;
  const win = { fg: null, alive: new Map() };
  const events = [];
  const probe = {
    foreground: () => win.fg,
    inspect: (h) => ({ alive: win.alive.has(h.id), title: win.alive.get(h.id) || "" }),
  };
  const det = create({
    probe, now: () => t, endGraceMs: 20000,
    onMeeting: (m) => events.push(["meeting", m.app, m.id]),
    onEnded: (m) => events.push(["ended", m.id, m.reason]),
    setInterval: () => { throw new Error("create must not start a timer"); },
  });
  const show = (id, exe, title) => { const h = { id }; win.fg = { handle: h, id, exe, title }; win.alive.set(id, title); };
  return { det, win, events, show, advance: (ms) => { t += ms; } };
}

test("detector offers once per meeting window and reports its end", () => {
  const h = harness();
  h.show("1", "ms-teams.exe", "Chat | Priya | Microsoft Teams");
  h.det.tick();
  assert.deepEqual(h.events, []);
  h.show("2", "ms-teams.exe", "Q3 pricing review | Microsoft Teams");
  h.det.tick(); h.det.tick();
  assert.deepEqual(h.events, [["meeting", "teams", "2"]]);
  h.win.fg = { handle: { id: "9" }, id: "9", exe: "code.exe", title: "main.js" };
  h.det.tick();
  assert.equal(h.det.current().id, "2", "switching apps does not end the meeting");
  h.win.alive.delete("2");
  h.det.tick();
  assert.equal(h.events.length, 1, "grace period");
  h.advance(20001); h.det.tick();
  assert.deepEqual(h.events.at(-1), ["ended", "2", "closed"]);
  assert.equal(h.det.current(), null);
});

test("a forgotten meeting is not offered again", () => {
  const h = harness();
  h.show("2", "ms-teams.exe", "Q3 pricing review | Microsoft Teams");
  h.det.tick(); h.det.forget("2"); h.det.tick();
  assert.equal(h.events.filter((e) => e[0] === "meeting").length, 1);
});
```

```js
// test/win-fullscreen-detect.test.js (append)
test("createForegroundWindowProbe degrades off Windows and on FFI failure", () => {
  const { createForegroundWindowProbe } = require("../src/win-fullscreen-detect");
  const off = createForegroundWindowProbe({ isWin: false });
  assert.equal(off.foreground(), null);
  assert.deepEqual(off.inspect({}), { alive: false, title: "" });
  let seen = null;
  const broken = createForegroundWindowProbe({ isWin: true, koffi: { load() { throw new Error("no ffi"); } }, onError: (e) => { seen = e; } });
  assert.equal(broken.foreground(), null);
  assert.match(seen.message, /no ffi/);
});
```

Fixture file (starting set; every entry has `exe`, `title`, `expect`, `note`): Teams meeting `"Q3 pricing review | Microsoft Teams"` and `"Meeting with Acme | Microsoft Teams"` (teams); `"Chat | Priya | Microsoft Teams"`, `"Calendar | Microsoft Teams"`, `"Activity | Microsoft Teams"`, `"Microsoft Teams"` (null); `msedge.exe` `"Zoho Meeting - Weekly sync"` (zoho); `msedge.exe` `"Zoho Meeting - Sign in"` and `chrome.exe` `"Zoho Meeting pricing - Google Search"` (null; add `Google Search` to the browser exclusions); `zohomeeting.exe` `"Zoho Meeting"` (zoho, unverified name); `notepad.exe` `"Microsoft Teams notes.txt"` (null).

- [ ] **Step 2: Run** `cd clawd-on-desk && node --test test/nyx-meeting-detect.test.js test/win-fullscreen-detect.test.js`. Expected: FAIL (module not found; `createForegroundWindowProbe` undefined).
- [ ] **Step 3: Implement.** Signatures as above. In the probe, `GetWindowTextW(hwnd, buf, 512)` into a `Buffer.alloc(1024)` decoded as UTF-16LE up to the returned length; the image name through `QueryFullProcessImageNameW(h, 0, buf, lenRef)` with `CloseHandle` in `finally`. Every call is inside `try`; any throw returns `null`. No logging of titles anywhere in either file.
- [ ] **Step 4: Run** the Step 2 command. Expected: PASS. Then `npm test` in `clawd-on-desk`: PASS.
- [ ] **Step 5:** `scripts/nyx-foreground-probe.cjs` requires the probe and `matchMeeting` and prints `exe | title | match` every 2 s for 60 s to stdout (never to a file). Run it under plain Node: `node clawd-on-desk/scripts/nyx-foreground-probe.cjs` with this terminal foreground. Expected: lines with `windowsterminal.exe` (or the shell's host) and `match: null`.
- [ ] **Step 6 [owner]:** Run the probe while a Teams meeting, a Teams chat, a Zoho Meeting in the browser and (if installed) the Zoho Meeting app are in front. Copy the printed titles into `meeting-windows.json` with names replaced by placeholders, adjust the rule lists until Step 4 passes, and note the real Zoho process name in the fixture `note`.
- [ ] **Step 7: Commit** `git add clawd-on-desk/src/win-fullscreen-detect.js clawd-on-desk/src/nyx-meeting-detect.js clawd-on-desk/scripts/nyx-foreground-probe.cjs clawd-on-desk/test/nyx-meeting-detect.test.js clawd-on-desk/test/win-fullscreen-detect.test.js clawd-on-desk/test/fixtures/meeting-windows.json`, then the commit helper with "Detect Teams and Zoho Meeting windows from the foreground window".

---

### Task 2: The one-time offer, consent modes and the recording-policy notice

**Files:**
- Create: `clawd-on-desk/src/nyx-call-consent.js`, `clawd-on-desk/src/nyx-ui-brief.js` (first version: detection, offer and call state), `clawd-on-desk/nyx-ui/src/lib/bridge/brief.ts`, `clawd-on-desk/nyx-ui/src/surfaces/call/index.tsx`, `call/OfferCard.tsx`, `call/call.css`, `clawd-on-desk/nyx-ui/tools/fixtures/call-offer.json`, `call-offer-first-use.json`
- Test: `clawd-on-desk/test/nyx-call-consent.test.js`, `clawd-on-desk/test/nyx-ui-brief.test.js`, `clawd-on-desk/nyx-ui/src/surfaces/call/OfferCard.test.tsx`

**Interfaces:**
- Consumes: Task 1 `create` and `matchMeeting`; prefs (Request 1) `nyxCallDetect`, `nyxCallConsentDefault`, `nyxCallPolicyAck`; `deps.host.open("call")`, `deps.broadcast`, `deps.settingsController`, `deps.getPrefs()`; `require("./nyx-mood").setMood`.
- Produces (`nyx-call-consent.js`): `MODES = ["local-only", "announced", "redacted"]`; `POLICY_NOTICE` (English text: recording client calls may need consent and your employer's policy applies, Zoho Meeting included; Nyx keeps audio, transcript and brief on this PC and deletes the audio after transcription); `buildConsentLog({ callId, app, clickAt, startedAt, stoppedAt?, mode, confirmedAt?, policyAckAt, indicator, echoCancellation?, tracks?, partial? }): ConsentLog` (ported from the spike: throws `/click must precede start/`, `/confirmation required/` for announced without `confirmedAt`, `/confirmation must precede start/`, `/indicator must be on/`, `/policy notice/` without `policyAckAt`; `app: "nyx"`; no device labels, no title); `createOfferPolicy(): { shouldOffer({ meetingId, recording, petHidden, dnd }): boolean, offered(meetingId), dismissed(meetingId) }` (once per meeting id; never while recording, with the pet hidden or in DND).
- Produces (domain `brief`, this task): `callState(): { phase: "idle" | "offer" | "recording" | "saving", app: "teams" | "zoho" | "manual" | null, defaultMode, policyAck: boolean, policyNotice: string, startedAt?: number }`; `offer()` (manual offer from the palette, `app: "manual"`); `dismissOffer()`; `ackPolicy()` (writes `nyxCallPolicyAck: true` through `deps.settingsController`). Event `brief:call-state` carries the same object as `callState()`. `start()` builds the probe and starts the detector only when `process.platform === "win32"` and `nyxCallDetect` is true; on a match it sets mood `reminder` and opens `call`.
- Produces (UI): `OfferCard({ state, bridge })`: title "Take notes on this call?" with the app name; a radio group of the three modes with one-line explanations (Local-only: stays on this PC; Announced: you confirm everyone was told, and the confirmation is logged; Redacted: only action items are kept, names and numbers hashed); for Announced a checkbox "I told everyone this call is recorded" that enables Start; on first use the policy notice with "I understand" before the mode picker; buttons "Start recording" (primary) and "Not now". It records nothing: Start is wired in Task 4.

- [ ] **Step 1: Write the failing tests.**

```js
// test/nyx-call-consent.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { buildConsentLog, createOfferPolicy, MODES } = require("../src/nyx-call-consent");

const base = { callId: "c1", app: "teams", clickAt: 1000, startedAt: 1200, mode: "local-only", policyAckAt: 500, indicator: true };

test("consent log checks order, confirmation, indicator and the policy notice", () => {
  assert.deepEqual(MODES, ["local-only", "announced", "redacted"]);
  assert.throws(() => buildConsentLog({ ...base, clickAt: 1300 }), /click must precede start/);
  assert.throws(() => buildConsentLog({ ...base, mode: "announced" }), /confirmation required/);
  assert.throws(() => buildConsentLog({ ...base, mode: "announced", confirmedAt: 1500 }), /confirmation must precede start/);
  assert.throws(() => buildConsentLog({ ...base, indicator: false }), /indicator must be on/);
  assert.throws(() => buildConsentLog({ ...base, policyAckAt: undefined }), /policy notice/);
  assert.throws(() => buildConsentLog({ ...base, mode: "secret" }), /mode must be/);
  const log = buildConsentLog({ ...base, mode: "redacted" });
  assert.equal(log.app, "nyx");
  assert.equal(log.mode, "redacted");
  assert.equal("confirmedAt" in log, false);
  assert.equal("title" in log || "devices" in log, false);
});

test("the offer is made once per meeting and never while recording, hidden or in DND", () => {
  const p = createOfferPolicy();
  const ok = { meetingId: "m1", recording: false, petHidden: false, dnd: false };
  assert.equal(p.shouldOffer(ok), true);
  p.offered("m1");
  assert.equal(p.shouldOffer(ok), false);
  assert.equal(p.shouldOffer({ ...ok, meetingId: "m2", recording: true }), false);
  assert.equal(p.shouldOffer({ ...ok, meetingId: "m2", petHidden: true }), false);
  assert.equal(p.shouldOffer({ ...ok, meetingId: "m2", dnd: true }), false);
});
```

```js
// test/nyx-ui-brief.test.js (first tests; later tasks append)
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../src/nyx-ui-brief");

// Shared by every host test that calls start(): under node, require("electron") is not the API.
function fakeElectron() {
  const handlers = {};
  return {
    handlers,
    session: { fromPartition: (p) => ({ setDisplayMediaRequestHandler: (f) => { handlers[p + ":display"] = f; }, setPermissionRequestHandler: (f) => { handlers[p + ":permission"] = f; } }) },
    desktopCapturer: { getSources: async () => [{ id: "screen:0" }] },
    clipboard: { writeText: (t) => { handlers.copied = t; } },
    Notification: class { constructor(o) { handlers.notified = o; } show() {} },
    safeStorage: { isEncryptionAvailable: () => true, getSelectedStorageBackend: () => "dpapi", encryptString: (t) => Buffer.from(t), decryptString: (b) => Buffer.from(b).toString() },
    webContents: { fromFrame: (f) => f },
  };
}

function fakeDeps(prefs = {}) {
  const opened = [], pushed = [], writes = [];
  const deps = {
    host: { open: (id) => opened.push(id), isOpen: () => false, hold: () => () => {}, close() {} },
    broadcast: (d, e, p) => pushed.push([d, e, p]),
    settingsController: { applyUpdate: (k, v) => { writes.push([k, v]); return { status: "ok" }; } },
    getPrefs: () => ({ nyxCallDetect: true, nyxCallConsentDefault: "local-only", nyxCallPolicyAck: false, ...prefs }),
    log: () => {},
    app: { getPath: () => "C:/tmp/nyx-test-profile" },
    electron: fakeElectron(),
  };
  return { deps, opened, pushed, writes };
}

test("create does no I/O and starts nothing", () => {
  const { deps, opened } = fakeDeps();
  const mod = create(deps);
  assert.equal(typeof mod.handlers.callState, "function");
  assert.deepEqual(opened, []);
});

test("a detected meeting opens one offer; dismissing it keeps it closed for that meeting", () => {
  const { deps, opened, pushed } = fakeDeps();
  const mod = create(deps);
  mod._meeting({ app: "teams", id: "w1" });
  mod._meeting({ app: "teams", id: "w1" });
  assert.deepEqual(opened, ["call"]);
  assert.equal(mod.handlers.callState().phase, "offer");
  mod.handlers.dismissOffer();
  assert.equal(mod.handlers.callState().phase, "idle");
  assert.equal(pushed.at(-1)[1], "call-state");
});

test("ackPolicy writes through the settings controller", () => {
  const { deps, writes } = fakeDeps();
  create(deps).handlers.ackPolicy();
  assert.deepEqual(writes, [["nyxCallPolicyAck", true]]);
});
```

```tsx
// nyx-ui/src/surfaces/call/OfferCard.test.tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import OfferCard from "./OfferCard";

const state = { phase: "offer", app: "teams", defaultMode: "local-only", policyAck: true, policyNotice: "Check your employer's policy." } as const;

describe("OfferCard", () => {
  it("shows the policy notice before the modes on first use", async () => {
    const invoke = vi.fn().mockResolvedValue(undefined);
    render(<OfferCard state={{ ...state, policyAck: false }} bridge={{ invoke } as any} />);
    expect(screen.getByText(/employer's policy/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /start recording/i })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /i understand/i }));
    expect(invoke).toHaveBeenCalledWith("brief", "ackPolicy", undefined);
  });
  it("needs the confirmation checkbox before an announced start", async () => {
    render(<OfferCard state={state} bridge={{ invoke: vi.fn() } as any} />);
    await userEvent.click(screen.getByRole("radio", { name: /announced/i }));
    const start = screen.getByRole("button", { name: /start recording/i });
    expect((start as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(screen.getByRole("checkbox", { name: /told everyone/i }));
    expect((start as HTMLButtonElement).disabled).toBe(false);
  });
});
```

- [ ] **Step 2: Run** `cd clawd-on-desk && node --test test/nyx-call-consent.test.js test/nyx-ui-brief.test.js && npm run test:ui -- call`. Expected: FAIL (modules not found).
- [ ] **Step 3: Implement.** `nyx-ui-brief.js` follows SEAMS: `create(deps)` returns `{ handlers, start, dispose, _meeting }` (`_meeting` is the detector callback, exposed for tests); deps are read inside handlers. Pet hidden and DND come from `deps.getPrefs()` snapshot keys the integrator names in Request 1 (or are treated as false until then). The surface's `index.tsx` invokes `brief.callState` on mount, subscribes to `call-state` for refreshes, and renders `OfferCard` for `offer` (the `RecordingPill` comes in Task 4). Escape closes only in `offer` and `idle`.
- [ ] **Step 4: Run** the Step 2 command. Expected: PASS.
- [ ] **Step 5: Screenshot gate.** `npm --prefix clawd-on-desk/nyx-ui run build`, then for each fixture and theme `node clawd-on-desk/nyx-ui/tools/shot.mjs --surface call --theme light --size 360x320 --fixture clawd-on-desk/nyx-ui/tools/fixtures/call-offer.json` (and `dark`, and `call-offer-first-use.json`). Open the PNGs; fix clipping, contrast and token use before reporting. Fixtures key `"brief.callState"`.
- [ ] **Step 6: Commit** the files above with "Offer to take notes once per meeting with consent modes and the recording-policy notice".

---

### Task 3: The per-call encrypted store

**Files:**
- Create: `clawd-on-desk/src/nyx-call-store.js`, `clawd-on-desk/src/nyx-call-redact.js`
- Test: `clawd-on-desk/test/nyx-call-store.test.js`, `clawd-on-desk/test/nyx-call-redact.test.js`

**Interfaces:**
- Consumes: `createVault` (`src/nyx-vault.js`).
- Produces (`nyx-call-store.js`): `PREFIX = "encrypted:call:v1:"`; `MAX_CALL_BYTES = 4_000_000` (UTF-8 bytes of the record JSON); `CALL_VAULT_LIMIT = 6_000_000` (passed as `limit`, so the base64 of a sealed `MAX_CALL_BYTES` record still opens); `create({ dir, safeStorage, windows, fs?, now?, newId? })` returning `{ begin(meta: { app, title, consent, mode }): CallRecord, update(id, mutator: (r) => CallRecord): CallRecord, get(id): CallRecord | null, list(): CallSummary[], saveBrief(id, result, { mode, key? }): CallRecord, remove(id), removeAll(), purge(days: number): string[], audioDir(id): string, removeAudio(id), inState(...statuses): CallRecord[] }`. Nothing touches disk in `create`.
- `CallRecord = { id, v: 1, status: "recording" | "queued" | "processing" | "done" | "failed" | "discarded", app, title, mode, startedAt, stoppedAt?, durationMs?, consent: ConsentLog, partial?: "interrupted" | "device-lost" | "disk-full" | "stalled" | "window-closed", jobId?: string, error?: string, brief?: { items, metrics, summary, email, transcript, dropped, timings }, taskIds: Record<string, string> }`. `CallSummary = { id, status, app, title, mode, startedAt, durationMs, commitments: number, partial? }`.
- Layout: `<dir>/<id>.dat` per call (one vault each, `file: id + ".dat"`), `<dir>/index.dat` (an encrypted `CallSummary[]`, since titles are sensitive), `<dir>/audio/<id>/` for WAVs. Ids are `/^c-[0-9a-f-]{36}$/`; any other id is refused before a path is built.
- `saveBrief` never stores `markdown` or `failed_windows`; in `redacted` mode it stores `redactResult(result, key)`. A record over `MAX_CALL_BYTES` drops `transcript` and sets `brief.transcriptDropped: true` instead of failing.
- Produces (`nyx-call-redact.js`): `KEEP_WORDS` (the keep list in Decisions); `redactText(text: string, key: Buffer): string`; `redactResult(result, key: Buffer): { items, metrics, summary: [], email, transcript: [], dropped }` (commitments only, hashed fields as in Decisions).

- [ ] **Step 1: Write the failing tests.**

```js
// test/nyx-call-store.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { create, MAX_CALL_BYTES } = require("../src/nyx-call-store");

// Identity "encryption" keeps sizes honest: base64 of N bytes is ceil(N/3)*4 characters.
const safeStorage = {
  isEncryptionAvailable: () => true,
  getSelectedStorageBackend: () => "dpapi",
  encryptString: (s) => Buffer.from(s, "utf8"),
  decryptString: (b) => Buffer.from(b).toString("utf8"),
};
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "nyx-calls-"));
const consent = { app: "nyx", mode: "local-only" };
let n = 0;
const mk = (dir, extra = {}) => create({ dir, safeStorage, windows: false, now: () => 1000, newId: () => "c-00000000-0000-0000-0000-00000000000" + (n++ % 10), ...extra });

test("begin writes an encrypted record and an encrypted index", () => {
  const dir = tmp(); const store = mk(dir);
  const r = store.begin({ app: "teams", title: "Acme pricing", consent, mode: "local-only" });
  assert.equal(r.status, "recording");
  for (const f of [r.id + ".dat", "index.dat"]) {
    const raw = fs.readFileSync(path.join(dir, f), "utf8");
    assert.ok(raw.startsWith("encrypted:call:v1:"));
    assert.equal(raw.includes("Acme"), false, f + " leaks the title");
  }
  assert.equal(mk(dir).list()[0].title, "Acme pricing");
});

test("a call at MAX_CALL_BYTES seals, commits, loads and opens", () => {
  const dir = tmp(); const store = mk(dir);
  const r = store.begin({ app: "teams", title: "t", consent, mode: "local-only" });
  const skeleton = JSON.stringify({ ...store.get(r.id), pad: "" });
  const pad = "\u00e9".repeat(Math.floor((MAX_CALL_BYTES - Buffer.byteLength(skeleton)) / 2));
  store.update(r.id, (rec) => ({ ...rec, pad }));
  assert.equal(mk(dir).get(r.id).pad.length, pad.length);
});

test("saveBrief drops markdown, and a transcript that does not fit", () => {
  const dir = tmp(); const store = mk(dir);
  const r = store.begin({ app: "teams", title: "t", consent, mode: "local-only" });
  const big = Array.from({ length: 60000 }, (_, i) => ({ speaker: "Them", start_ms: i, end_ms: i, text: "x".repeat(80) }));
  const saved = store.saveBrief(r.id, { items: [], metrics: {}, summary: [], email: "", transcript: big, dropped: 0, markdown: "# x", failed_windows: 0 }, { mode: "local-only" });
  assert.equal("markdown" in saved.brief, false);
  assert.equal(saved.brief.transcriptDropped, true);
  assert.equal(saved.status, "done");
});

test("purge removes calls older than the retention and their audio; removeAll empties the folder", () => {
  const dir = tmp(); let t = 0;
  const store = mk(dir, { now: () => t });
  const old = store.begin({ app: "teams", title: "old", consent, mode: "local-only" });
  fs.mkdirSync(store.audioDir(old.id), { recursive: true });
  t = 31 * 86400000;
  const fresh = store.begin({ app: "zoho", title: "new", consent, mode: "local-only" });
  assert.deepEqual(store.purge(30), [old.id]);
  assert.equal(fs.existsSync(store.audioDir(old.id)), false);
  assert.deepEqual(store.list().map((c) => c.id), [fresh.id]);
  store.removeAll();
  assert.deepEqual(fs.readdirSync(dir), []);
});

test("ids that are not call ids are refused", () => {
  const store = mk(tmp());
  assert.throws(() => store.get("..\\..\\nyx-store"), /invalid call id/);
});
```

```js
// test/nyx-call-redact.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { redactText, redactResult } = require("../src/nyx-call-redact");
const key = Buffer.alloc(32, 7);

test("redactResult keeps only commitments and hashes names and numbers", () => {
  const out = redactResult({
    items: [
      { kind: "commitment", text: "Priya will send 40 seats pricing", quote: "Priya will send the 40 seats pricing by Friday", due: "by Friday", owner: "Them" },
      { kind: "objection", text: "price", quote: "That is too expensive for Acme", due: "", owner: "Them" },
    ],
    metrics: { talk_ratio_you: 0.4 }, summary: ["Next step for them: send pricing."],
    email: "Hi Priya, we will send forty seats.", transcript: [{ speaker: "Them", text: "Priya here" }], dropped: 0,
  }, key);
  assert.deepEqual(out.items.map((i) => i.kind), ["commitment"]);
  const c = out.items[0];
  assert.doesNotMatch(c.quote + c.text + out.email, /Priya|40|forty/);
  assert.match(c.quote, /by Friday/, "days and months are not names");
  assert.match(c.quote, /^\[#[0-9a-f]{6}\] will send/, "a name that opens a sentence is hashed");
  assert.equal(redactText("We will send the deck on Monday.", key), "We will send the deck on Monday.", "keep list: pronouns, days");
  assert.match(redactText("I'll call Sanjay at 3.", key), /^I'll call \[#[0-9a-f]{6}\] at \[#[0-9a-f]{6}\]\.$/);
  assert.deepEqual(out.transcript, []);
  assert.deepEqual(out.summary, []);
  assert.deepEqual(out.metrics, { talk_ratio_you: 0.4 });
  assert.equal(redactText("Priya", key), redactText("priya", key), "same word, same hash within a call");
});
```

- [ ] **Step 2: Run** `cd clawd-on-desk && node --test test/nyx-call-store.test.js test/nyx-call-redact.test.js`. Expected: FAIL (modules not found).
- [ ] **Step 3: Implement** `create(...)` with one cached vault per id, JSON serialisation, a byte check before `seal`, and index rewrites on every `begin`, `update`, `saveBrief`, `remove`, `purge`. `removeAll` deletes every `.dat` and the `audio` folder inside `dir` only. `redactText` uses `crypto.createHmac("sha256", key)`; the per-call key comes from `crypto.randomBytes(32)` in the caller and is never written.
- [ ] **Step 4: Run** the Step 2 command. Expected: PASS.
- [ ] **Step 5: Commit** the four files with "Store each call in its own encrypted file and redact briefs on request".

---

### Task 4: Capture inside the Nyx host

**Files:**
- Create: `clawd-on-desk/src/nyx-call-wav.js` (port of the spike's `wav-writer.js` plus header repair), `clawd-on-desk/src/nyx-call-recorder.js` (port of `recorder-state.js` and the main-side parts of the spike's `main.js`), `clawd-on-desk/nyx-ui/src/surfaces/call/RecordingPill.tsx`, `call/capture.ts`, `call/pcm-tap.worklet.js`, `clawd-on-desk/nyx-ui/tools/fixtures/call-recording.json`
- Modify: `clawd-on-desk/src/nyx-ui-brief.js` (handlers `begin`, `started`, `pcm`, `trackEnded`, `stop`, `abort`; partition handlers in `start()`), `call/index.tsx`, `call/OfferCard.tsx` (Start wiring)
- Test: `clawd-on-desk/test/nyx-call-wav.test.js`, `clawd-on-desk/test/nyx-call-recorder.test.js`, `clawd-on-desk/nyx-ui/src/surfaces/call/capture.test.ts`

**Interfaces:**
- Consumes: Task 2 `buildConsentLog`, Task 3 store (`begin`, `update`, `audioDir`), Electron `session.fromPartition("nyx-call")`, `desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 0, height: 0 } })`, `deps.host.hold("call", "recording")`, `deps.host.getSurfaceForSender(sender)`.
- Produces (`nyx-call-wav.js`): `wavHeader(dataBytes, rate = 16000): Buffer`, `floatToPcm16(f: Float32Array): Int16Array`, `createWavFileWriter(fs, path, rate = 16000): { append(pcm), close(): { bytes, samples } }` (unchanged from the spike, 16 kHz mono PCM16), `repairWavHeader(fs, path): { samples: number }` (truncates to whole samples and rewrites both size fields from the file size).
- Produces (`nyx-call-recorder.js`): `create(deps: { store, consent: { buildConsentLog }, fs, now, getSources, isCallSender(webContents): boolean, policyAckAt(): number | null, hold(): () => void, onState(state), onFinished(record), freeBytes(dir): number, minFreeBytes?: 500 * 1024 * 1024, stallMs?: 5000, silenceStopMs?: 600000 })` returning `{ state: "idle" | "arming" | "recording" | "saving", begin({ type, isTrusted, sender, mode, confirmedAt, app, title }): { ok: true, callId } | { ok: false, error }, started({ echoCancellation }), pcm({ track: "you" | "them", seq, data: Float32Array }), trackEnded(track), finish(reason?): CallRecord | null, abort(reason), tick(), displayMediaHandler(request, callback), permissionHandler(webContents, permission, callback, details), indicatorVisible(): boolean, levels(): { you: number, them: number } }`. One recorder serves many calls; each `begin` creates a fresh per-call state (the spike's "one per launch" is gone). `begin` writes the record (status `recording`, consent with `startedAt = clickAt` until `started`) before any media is granted. `finish` closes both writers, completes the consent log and sets status `queued`; it is synchronous so `dispose()` can call it at quit.
- Renderer (`capture.ts`): `startCapture(bridge, onLevel): Promise<{ stop(): Promise<void> }>` with the spike's constraints: `getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })` (video track stopped at once), `getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } })`, one `AudioContext({ sampleRate: 16000 })`, two `AudioWorkletNode("pcm-tap")` without outputs, batches sent with `bridge.invoke("brief", "pcm", { track, seq, data })`, and each media track's `ended` event reported through `brief.trackEnded`. The worklet file is the spike's `recorder-worklet.js`, loaded with `new URL("./pcm-tap.worklet.js", import.meta.url)`.
- `RecordingPill`: red dot, "Recording", elapsed mm:ss, two level meters (You, Them), "Stop". It renders exactly while `callState().phase === "recording"`; it calls `preventDefault()` on Escape. The host also sets the pet mood `listening` for the whole recording. **Nyx stays silent while recording:** the loopback track records every system sound, so the domain exposes `isRecording()` (as `nyxUi.modules.brief.isRecording()`), the voice reply and notification paths skip speech and sounds while it is true (Request 9), and the brief's own notifications use `silent: true`.

- [ ] **Step 1: Write the failing tests.**

```js
// test/nyx-call-wav.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { wavHeader, floatToPcm16, createWavFileWriter, repairWavHeader } = require("../src/nyx-call-wav");

test("ported writer keeps the spike's header and conversion", () => {
  const h = wavHeader(32000);
  assert.equal(h.readUInt32LE(4), 36 + 32000);
  assert.equal(h.readUInt32LE(24), 16000);
  assert.deepEqual(Array.from(floatToPcm16(Float32Array.of(-2, -1, 0, 0.5, 1, 2))), [-32767, -32767, 0, 16384, 32767, 32767]);
});

test("repairWavHeader restores sizes after an abrupt stop", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "wav-")), "them.wav");
  const w = createWavFileWriter(fs, file);
  w.append(new Int16Array(160)); w.append(new Int16Array(160));
  fs.appendFileSync(file, Buffer.from([1]));            // a torn half sample
  assert.equal(fs.readFileSync(file).readUInt32LE(40), 0, "header still zero: never closed");
  assert.deepEqual(repairWavHeader(fs, file), { samples: 320 });
  const buf = fs.readFileSync(file);
  assert.equal(buf.length, 44 + 640);
  assert.equal(buf.readUInt32LE(40), 640);
  assert.equal(buf.readUInt32LE(4), 36 + 640);
});
```

```js
// test/nyx-call-recorder.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { create } = require("../src/nyx-call-recorder");
const { buildConsentLog } = require("../src/nyx-call-consent");

function rig(over = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rec-"));
  const records = new Map();
  const store = {
    begin: (m) => { const r = { id: "c-1", status: "recording", taskIds: {}, ...m }; records.set(r.id, r); return r; },
    update: (id, f) => { const r = f(records.get(id)); records.set(id, r); return r; },
    get: (id) => records.get(id),
    audioDir: (id) => path.join(dir, id),
  };
  let t = 1000; const finished = [];
  const call = { id: 1 }, other = { id: 2 };
  const rec = create({
    store, consent: { buildConsentLog }, fs, now: () => t, getSources: async () => [{ id: "screen:0" }],
    isCallSender: (wc) => wc === call, policyAckAt: () => 1, hold: () => () => {}, onState: () => {},
    onFinished: (r) => finished.push(r), freeBytes: () => 10e9, ...over,
  });
  return { rec, store, records, call, other, finished, dir, advance: (ms) => { t += ms; } };
}
const click = (r, extra = {}) => r.rec.begin({ type: "click", isTrusted: true, sender: r.call, mode: "local-only", app: "teams", title: "t", ...extra });
const ask = (r, request) => new Promise((resolve) => r.rec.displayMediaHandler(request, resolve));

test("recorder refuses every start that is not a trusted click in the call surface", async () => {
  const r = rig();
  assert.equal((await ask(r, { userGesture: true, frame: r.call })), null, "nothing before a click");
  assert.equal(r.rec.begin({ type: "click", isTrusted: false, sender: r.call, mode: "local-only" }).ok, false);
  assert.equal(r.rec.begin({ type: "focus", isTrusted: true, sender: r.call, mode: "local-only" }).ok, false);
  assert.equal(r.rec.begin({ type: "click", isTrusted: true, sender: r.other, mode: "local-only" }).ok, false);
  assert.equal(r.rec.begin({ type: "click", isTrusted: true, sender: r.call, mode: "announced" }).ok, false, "announced needs confirmedAt");
  assert.equal(r.records.size, 0);
  assert.equal(click(r).ok, true);
  assert.equal(click(r).ok, false, "one start per call");
  assert.equal(await ask(r, { userGesture: false, frame: r.call }), null);
  assert.equal(await ask(r, { userGesture: true, frame: r.other }), null);
  assert.deepEqual(await ask(r, { userGesture: true, frame: r.call }), { video: { id: "screen:0" }, audio: "loopback" });
});

test("the partition grants media only while arming or recording", () => {
  const r = rig();
  const grant = (perm, details = {}) => { let g; r.rec.permissionHandler(r.call, perm, (v) => { g = v; }, details); return g; };
  assert.equal(grant("media", { mediaTypes: ["audio"] }), false);
  assert.equal(grant("display-capture"), false);
  click(r);
  assert.equal(grant("media", { mediaTypes: ["audio"] }), true);
  assert.equal(grant("media", { mediaTypes: [] }), true, "getDisplayMedia asks for media with empty mediaTypes (spike NOTES 2)");
  assert.equal(grant("display-capture"), true);
  assert.equal(grant("media", { mediaTypes: ["video"] }), false, "no camera");
  assert.equal(grant("notifications"), false);
});

test("a recording writes two tracks, finishes with a consent log and hides the indicator", () => {
  const r = rig();
  const { callId } = click(r);
  r.rec.started({ echoCancellation: true });
  assert.equal(r.rec.indicatorVisible(), true);
  r.rec.pcm({ track: "you", seq: 0, data: new Float32Array(4096) });
  r.rec.pcm({ track: "them", seq: 0, data: new Float32Array(4096).fill(0.1) });
  r.advance(60000);
  const done = r.rec.finish();
  assert.equal(r.rec.indicatorVisible(), false);
  assert.equal(done.status, "queued");
  assert.equal(done.consent.mode, "local-only");
  assert.equal(done.durationMs, 60000);
  for (const f of ["you.wav", "them.wav"]) assert.equal(fs.statSync(path.join(r.dir, callId, f)).size, 44 + 8192);
  assert.equal(r.finished.length, 1);
});

test("too little free disk refuses to start", () => {
  const r = rig({ freeBytes: () => 100 * 1024 * 1024 });
  assert.match(click(r).error, /disk/i);
});
```

```ts
// nyx-ui/src/surfaces/call/capture.test.ts
import { describe, expect, it, vi } from "vitest";
import { startCapture } from "./capture";

describe("startCapture", () => {
  it("stops the video track, reports a lost device and stops both streams on stop()", async () => {
    const listeners: Record<string, () => void> = {};
    const track = (kind: string) => ({ kind, stop: vi.fn(), getSettings: () => ({ echoCancellation: true }), addEventListener: (e: string, f: () => void) => { listeners[kind + e] = f; } });
    const video = track("video"), loop = track("loopback"), mic = track("mic");
    const md = {
      getDisplayMedia: vi.fn().mockResolvedValue({ getVideoTracks: () => [video], getAudioTracks: () => [loop], getTracks: () => [video, loop] }),
      getUserMedia: vi.fn().mockResolvedValue({ getAudioTracks: () => [mic], getTracks: () => [mic] }),
    };
    const invoke = vi.fn().mockResolvedValue({ ok: true });
    const audio = { makeContext: vi.fn().mockResolvedValue({ tap: vi.fn(), flush: vi.fn().mockResolvedValue(undefined), close: vi.fn() }) };
    const cap = await startCapture({ invoke } as any, () => {}, { mediaDevices: md as any, audio });
    expect(video.stop).toHaveBeenCalled();
    listeners["micended"]();
    expect(invoke).toHaveBeenCalledWith("brief", "trackEnded", { track: "you" });
    await cap.stop();
    expect(loop.stop).toHaveBeenCalled();
    expect(mic.stop).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run** `cd clawd-on-desk && node --test test/nyx-call-wav.test.js test/nyx-call-recorder.test.js && npm run test:ui -- capture`. Expected: FAIL.
- [ ] **Step 3: Implement.** Copy the spike modules into `nyx-call-wav.js` and `nyx-call-recorder.js` (keep their comments on measured behaviour: loopback AGC is on by default; `getDisplayMedia` asks for `media` with empty `mediaTypes`; `callback(null)` denies). In `nyx-ui-brief.js` `start()`: `const ses = electron.session.fromPartition("nyx-call")`, then `ses.setDisplayMediaRequestHandler(recorder.displayMediaHandler)` and `ses.setPermissionRequestHandler(recorder.permissionHandler)`; `isCallSender(x)` takes the IPC sender's web contents or, for a display request, `request.frame`; the domain maps a frame with `electron.webContents.fromFrame(frame)` and then checks `deps.host.getSurfaceForSender(wc) === "call"` (the unit tests pass a fake identity check). The `begin` handler passes `{ sender }` from the IPC context and `policyAckAt` from prefs; it takes `release = deps.host.hold("call", "recording")` and releases it in `finish`/`abort`. `freeBytes` uses `fs.statfsSync(dir).bavail * bsize`. A 1 s `setInterval` calls `recorder.tick()` only while a call is recording (stall and silence checks, Task 9); it is cleared at `finish`. `dispose()` calls `recorder.finish("interrupted")` when recording. No log line carries more than the call id, track name, sample counts and the finish reason.
- [ ] **Step 4: Run** the Step 2 command. Expected: PASS. Then `npm test`: PASS.
- [ ] **Step 5: Screenshot gate** for `call` with `call-recording.json` (phase `recording`) in light and dark at 360x120. The red dot and "Recording" must read clearly in both themes.
- [ ] **Step 6: Probe in the app [integrator].** Quit the installed Nyx from the tray. `node spikes/call-brief/capture/make-marker-wav.js .nyx-dev/spike/marker-20s.wav 20`, then `nyx-dev start -AppArgs '--nyx-open=ui:call --use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<abs path to marker-20s.wav>'` (the fake device also replaces the loopback, spike NOTES finding 3, so this proves the plumbing, not loopback). Click Start, wait 15 s, click Stop. Expected: the dev log shows `userGesture` granted once and no CSP error for the worklet; `.nyx-dev/profile/nyx-calls/audio/<id>/` holds two WAVs of about 15 s; `node spikes/call-brief/capture/analyze.js <that folder> --marker` reports `seqGaps: []` on both tracks; the pill showed for the whole run and the pet was in `listening`. If the worklet is blocked by the CSP, record it and ask the integrator for `worker-src 'self'` in `host.html` (Request 2).
- [ ] **Step 7: Commit** the files above with "Record calls from the call surface with a dedicated session and a visible indicator".

---

### Task 5: The brief job runner client

**Files:**
- Create: `clawd-on-desk/src/nyx-call-jobs.js`
- Modify: `clawd-on-desk/src/nyx-ui-brief.js` (wire `recorder.onFinished` to `jobs.submit`; handlers `cancel`, `retry`; event `progress`); `minicpm-sidecar/gateway/brief.py` (`scope` argument), `minicpm-sidecar/gateway/brief_jobs.py` (`scope` in the request; `DELETE` forgets finished jobs)
- Test: `clawd-on-desk/test/nyx-call-jobs.test.js`, `minicpm-sidecar/tests/test_brief.py` and `tests/test_brief_jobs.py` (extend; their helpers `transcript()`, `FakeLlm`, the `env` fixture, `SEGMENTS` and `wait_status` exist today, and no existing route test asserts objections, so the new `"actions"` default breaks none)

**Interfaces:**
- Gateway: `build_brief(..., scope: Literal["actions", "full"] = "full")` skips `objection_candidates` and `signal_candidates` and the objection summary line when `"actions"`; `BriefAudioRequest.scope` and `BriefTranscriptRequest.scope` default `"actions"` and reach `build_brief`; `BriefJobs.forget(job_id) -> bool` removes a `done`/`error`/`cancelled` job; `DELETE /api/brief/{id}` returns `{cancelled: bool, forgotten: bool}`.
- Host (`nyx-call-jobs.js`): `create(deps: { fetch, baseUrl(): string, store, scope(): "actions" | "full", onProgress(p: { callId, status, progress }), onDone(record), onFailed(record), log, setTimeout, clearTimeout, pollMs?: 2000 })` returning `{ submit(callId): Promise<void>, cancel(callId): Promise<void>, resume(): Promise<void>, active(): string | null }`. `submit` posts `{ you, them, scope }` (absolute paths from `store.audioDir`), stores `jobId` with status `processing`, then polls with a `setTimeout` chain (no interval while nothing runs). On `done`: `store.saveBrief(callId, result, { mode, key })`, `DELETE` the job (forget), `store.removeAudio(callId)`, `onDone`. On `error`: status `failed` with the gateway's error, audio kept for `retry`. `cancel`: `DELETE`, status `discarded`, audio removed, consent kept. Statuses from the gateway (`queued`, `transcribing`, `waiting_for_chat`, `extracting`, `writing`) pass through `onProgress` unchanged; the surface shows "Waiting for your chat to finish" for `waiting_for_chat`.
- Domain: on done, one notification "Your call brief is ready" (click opens `brief` on that call) and mood `success`; nothing is spoken.

- [ ] **Step 1: Write the failing tests.**

```py
# tests/test_brief.py (append)
@pytest.mark.asyncio
async def test_actions_scope_builds_no_objections_signals_or_objection_summary_line():
    full = await build_brief(transcript(), FakeLlm(), ChatGate(), 4096)
    assert any(i.kind == "objection" for i in full.items), "fixture must carry PRICE as an objection"
    brief = await build_brief(transcript(), FakeLlm(), ChatGate(), 4096, scope="actions")
    assert {i.kind for i in brief.items} == {"commitment"}
    assert not any("bjection" in line for line in brief.summary)
    assert "Objections" not in render_markdown(brief)
```

```py
# tests/test_brief_jobs.py (append)
def test_scope_reaches_build_brief_and_delete_forgets_finished_jobs(env, monkeypatch):
    seen = []
    real = brief_jobs_mod.build_brief

    async def spy(*a, **kw):
        seen.append(kw.get("scope"))
        return await real(*a, **kw)

    monkeypatch.setattr(brief_jobs_mod, "build_brief", spy)
    with TestClient(env["app"]) as client:
        job = client.post("/api/brief/transcript", json={"segments": SEGMENTS}).json()["job_id"]
        wait_status(client, job, {"done"})
        full = client.post("/api/brief/transcript", json={"segments": SEGMENTS, "scope": "full"}).json()["job_id"]
        wait_status(client, full, {"done"})
        assert client.delete(f"/api/brief/{job}").json() == {"cancelled": False, "forgotten": True}
        assert client.get(f"/api/brief/{job}").status_code == 404
        assert client.post("/api/brief/transcript", json={"segments": SEGMENTS, "scope": "everything"}).status_code == 422
    assert seen == ["actions", "full"]
```

```js
// test/nyx-call-jobs.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../src/nyx-call-jobs");

function gateway(script) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push([init.method || "GET", url.replace("http://gw", ""), init.body ? JSON.parse(init.body) : undefined]);
    const r = script(calls.at(-1));
    return { ok: r.status < 400, status: r.status, json: async () => r.body };
  };
  return { fetch, calls };
}
function rig(script) {
  const gw = gateway(script);
  const rec = { id: "c-1", status: "queued", mode: "local-only", taskIds: {} };
  const events = [];
  const store = {
    get: () => rec, update: (_, f) => Object.assign(rec, f({ ...rec })),
    audioDir: () => "C:/p/nyx-calls/audio/c-1",
    saveBrief: (_, result, opts) => Object.assign(rec, { status: "done", brief: result, savedWith: opts }),
    removeAudio: () => events.push("audio-removed"),
  };
  const timers = [];
  const jobs = create({
    fetch: gw.fetch, baseUrl: () => "http://gw", store, scope: () => "actions", log: () => {},
    onProgress: (p) => events.push(p.status), onDone: () => events.push("done"), onFailed: () => events.push("failed"),
    setTimeout: (f) => { timers.push(f); return timers.length; }, clearTimeout: () => {},
  });
  const pump = async () => { while (timers.length) await timers.shift()(); };
  return { jobs, gw, rec, events, pump };
}
const RESULT = { items: [], metrics: {}, summary: [], email: "", transcript: [], dropped: 0, markdown: "#" };

test("submit polls to done, stores the brief, forgets the job and deletes the audio", async () => {
  const states = ["transcribing", "waiting_for_chat", "done"];
  const r = rig(([m, u]) => m === "POST" ? { status: 202, body: { job_id: "j1" } }
    : m === "DELETE" ? { status: 200, body: { cancelled: false, forgotten: true } }
    : { status: 200, body: states[0] === "done" ? { status: states.shift(), progress: 1, result: RESULT } : { status: states.shift(), progress: 0.5 } });
  await r.jobs.submit("c-1"); await r.pump();
  assert.deepEqual(r.gw.calls[0], ["POST", "/api/brief", { you: "C:/p/nyx-calls/audio/c-1/you.wav", them: "C:/p/nyx-calls/audio/c-1/them.wav", scope: "actions" }]);
  assert.deepEqual(r.events, ["transcribing", "waiting_for_chat", "audio-removed", "done"]);
  assert.equal(r.rec.status, "done");
  assert.ok(r.gw.calls.some(([m, u]) => m === "DELETE" && u === "/api/brief/j1"));
  assert.equal(r.jobs.active(), null);
});

test("a gateway error keeps the audio for retry", async () => {
  const r = rig(([m]) => m === "POST" ? { status: 202, body: { job_id: "j1" } } : { status: 200, body: { status: "error", progress: 0.3, error: "whisper-server did not start" } });
  await r.jobs.submit("c-1"); await r.pump();
  assert.equal(r.rec.status, "failed");
  assert.equal(r.events.includes("audio-removed"), false);
});

test("cancel discards the call and its audio", async () => {
  const r = rig(([m]) => m === "POST" ? { status: 202, body: { job_id: "j1" } } : m === "DELETE" ? { status: 200, body: { cancelled: true, forgotten: false } } : { status: 200, body: { status: "transcribing", progress: 0.1 } });
  await r.jobs.submit("c-1");
  await r.jobs.cancel("c-1");
  assert.equal(r.rec.status, "discarded");
  assert.ok(r.events.includes("audio-removed"));
});
```

- [ ] **Step 2: Run** `cd minicpm-sidecar && uv run pytest -q tests/test_brief.py tests/test_brief_jobs.py` and `cd clawd-on-desk && node --test test/nyx-call-jobs.test.js`. Expected: FAIL (`scope` unexpected keyword; module not found).
- [ ] **Step 3: Implement** the gateway changes (no new imports, no logging of segment text) and `nyx-call-jobs.js`. `baseUrl` is `sidecarUrl()`. The per-call redaction key is created in the domain at `begin` and held in memory only; after a restart a redacted call gets a fresh key (hashes stay consistent within one brief).
- [ ] **Step 4: Run** the Step 2 commands, then `uv run pytest -q` (whole gateway suite) and `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** with "Run call briefs through the gateway from the host and delete the audio once stored".

---

### Task 6: The brief viewer surface

**Files:**
- Create: `clawd-on-desk/nyx-ui/src/surfaces/brief/index.tsx`, `brief/BriefView.tsx`, `brief/CallList.tsx`, `brief/Metrics.tsx`, `brief/Transcript.tsx`, `brief/brief.css`, `clawd-on-desk/nyx-ui/tools/fixtures/brief.json` (from `docs/superpowers/specs/call-brief-samples/brief-1.md`'s call, a synthetic call), `brief-redacted.json`, `brief-empty.json`
- Modify: `clawd-on-desk/src/nyx-ui-brief.js` (handlers `list`, `get`, `remove`, `copy`), `nyx-ui/src/lib/bridge/brief.ts`
- Test: `clawd-on-desk/nyx-ui/src/surfaces/brief/BriefView.test.tsx`, `clawd-on-desk/test/nyx-ui-brief.test.js` (extend)

**Interfaces:**
- Domain: `list(): CallSummary[]` (newest first); `get({ id }): { id, status, app, title, mode, startedAt, durationMs, partial?, progress?, scope, brief?: { items, metrics, summary, email, transcript, transcriptDropped? }, taskIds }` (no consent internals beyond `mode`); `remove({ id })`; `copy({ text })` (Electron `clipboard.writeText`; the renderer has no clipboard permission). Event `calls-changed`.
- UI: two panes. Left, `CallList` (title, app, date, duration, status badge, "partial" badge, delete with a confirm dialog). Right, `BriefView` with tabs or anchored sections in this order: **Summary** (the stored lines; hidden in redacted mode); **Commitments** (each: who ("You" or "Them"), when (the due phrase or "no date said"), the verbatim quote in a block quote with its `[mm:ss]` stamp, an "Add to tasks" button from Task 7); **Possible objections** and **Possible signals** (only when present, labelled "Possible: check the quote"); **Metrics** (talk ratio bar You/Them, questions per side, longest monologue with speaker and time, silences over 5 s); **Follow-up email** (read-only textarea and "Copy"); **Transcript** (search input filtering lines case-insensitively with matches highlighted, speaker and stamp per line; "Transcript not kept" for redacted calls and "Transcript too long to keep" when dropped). A call in `queued`/`processing` shows status and progress with "Cancel"; `failed` shows the error and "Try again". It renders from `invoke` alone; `calls-changed` and `progress` only trigger a refetch.

- [ ] **Step 1: Write the failing tests.**

```tsx
// nyx-ui/src/surfaces/brief/BriefView.test.tsx
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import BriefView from "./BriefView";
import fixture from "../../../tools/fixtures/brief.json";

const call = fixture["brief.get"];
const bridge = (over = {}) => ({ invoke: vi.fn().mockResolvedValue(undefined), on: () => () => {}, ...over }) as any;

describe("BriefView", () => {
  it("shows every commitment with its verbatim quote, who and when", () => {
    render(<BriefView call={call} bridge={bridge()} />);
    const section = screen.getByRole("region", { name: /commitments/i });
    for (const item of call.brief.items.filter((i: any) => i.kind === "commitment")) {
      expect(within(section).getByText(item.quote, { exact: false })).toBeTruthy();
    }
    expect(within(section).getAllByText(/^(You|Them)$/).length).toBeGreaterThan(0);
  });
  it("labels objections as possible and hides them when absent", () => {
    const { rerender } = render(<BriefView call={call} bridge={bridge()} />);
    expect(screen.getByRole("region", { name: /possible objections/i })).toBeTruthy();
    const actionsOnly = { ...call, brief: { ...call.brief, items: call.brief.items.filter((i: any) => i.kind === "commitment") } };
    rerender(<BriefView call={actionsOnly} bridge={bridge()} />);
    expect(screen.queryByRole("region", { name: /objections/i })).toBeNull();
  });
  it("copies the email through the host and filters the transcript", async () => {
    const b = bridge();
    render(<BriefView call={call} bridge={b} />);
    await userEvent.click(screen.getByRole("button", { name: /copy/i }));
    expect(b.invoke).toHaveBeenCalledWith("brief", "copy", { text: call.brief.email });
    await userEvent.type(screen.getByRole("searchbox", { name: /search transcript/i }), "pricing");
    const lines = screen.getAllByTestId("transcript-line");
    expect(lines.length).toBeGreaterThan(0);
    lines.forEach((l) => expect(l.textContent!.toLowerCase()).toContain("pricing"));
  });
  it("shows no transcript or summary for a redacted call", () => {
    render(<BriefView call={{ ...call, mode: "redacted", brief: { ...call.brief, summary: [], transcript: [] } }} bridge={bridge()} />);
    expect(screen.getByText(/transcript not kept/i)).toBeTruthy();
    expect(screen.queryByRole("region", { name: /summary/i })).toBeNull();
  });
});
```

```js
// test/nyx-ui-brief.test.js (append)
function withStore(records) {
  const { deps } = fakeDeps();
  deps._test = {
    store: {
      get: (id) => { if (!/^c-[0-9a-f-]{36}$/.test(id)) throw new Error("invalid call id"); return records[id] || null; },
      list: () => Object.values(records), inState: () => [], purge: () => [],
    },
    jobs: { submit: async () => {}, resume: async () => {}, active: () => null },
  };
  return deps;
}
const ID = "c-00000000-0000-0000-0000-000000000001";

test("get hides consent internals, the job id and markdown; copy uses the host clipboard", async () => {
  const deps = withStore({ [ID]: { id: ID, status: "done", app: "teams", title: "t", mode: "local-only", startedAt: 1, durationMs: 2,
    consent: { clickAt: "x" }, jobId: "j1", taskIds: {}, brief: { items: [], metrics: {}, summary: [], email: "Hi", transcript: [], markdown: "#" } } });
  const mod = create(deps);
  const got = mod.handlers.get({ id: ID });
  assert.equal("consent" in got || "jobId" in got || "markdown" in got.brief, false);
  mod.handlers.copy({ text: "Hi" });
  assert.equal(deps.electron.handlers.copied, "Hi");
  assert.throws(() => mod.handlers.get({ id: "../x" }), /invalid call id/);
});
```

- [ ] **Step 2: Run** `cd clawd-on-desk && npm run test:ui -- brief && node --test test/nyx-ui-brief.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** shadcn `Tabs`, `ScrollArea`, `Badge`, `Button`, `Input`, `Textarea`, `Dialog`, `Progress`; lucide line icons only; every section is a `<section aria-label=...>` so the tests and screen readers find it. Times are shown as `mm:ss` from `start_ms`. The transcript renders at most 400 lines at a time with "Show more", so a two-hour call stays responsive.
- [ ] **Step 4: Run** the Step 2 command. Expected: PASS.
- [ ] **Step 5: Screenshot gate.** Build, then `node clawd-on-desk/nyx-ui/tools/shot.mjs --surface brief --theme light --size 960x680 --fixture clawd-on-desk/nyx-ui/tools/fixtures/brief.json`, the same in dark, and both themes for `brief-redacted.json` and `brief-empty.json`. Open all six PNGs; fix overflow of long quotes, contrast of the metrics bar and empty-state wording before reporting.
- [ ] **Step 6: Commit** with "Add the call brief viewer".

---

### Task 7: Commitments to the tasks domain

**Files:**
- Create: `clawd-on-desk/src/nyx-call-tasks.js`
- Modify: `clawd-on-desk/src/nyx-ui-brief.js` (handler `addTask`), `nyx-ui/src/surfaces/brief/BriefView.tsx` (button state)
- Test: `clawd-on-desk/test/nyx-call-tasks.test.js`

**Interfaces:**
- Consumes: `createTasksService({ store, emit })` from `src/nyx-ui-tasks.js` over `deps.store`, with `emit` broadcasting `tasks:changed` exactly as the tasks domain does (no second scheduler is created).
- Produces: `taskInput(item: { text, due, owner }): { text: string, source: "brief" }` (text is `item.text` plus ` (${due})` when a due phrase exists, cut at a word boundary to 180 characters with an ellipsis; no `due` number); `itemKey(item): string` (sha1 of `kind|start_ms|quote`, 12 hex); `addCommitmentTask({ calls, tasks, callId, index }): { task, created: boolean }` (idempotent through `record.taskIds[itemKey]`; a task removed from the list since is re-created; refuses non-commitment items). Domain `addTask({ id, index })` returns `{ taskId, created }` or rejects with the tasks service's message ("The task list is full (200). Remove one first.").

- [ ] **Step 1: Write the failing tests.**

```js
// test/nyx-call-tasks.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { taskInput, addCommitmentTask } = require("../src/nyx-call-tasks");

test("taskInput keeps the due phrase in the text and never invents a date", () => {
  assert.deepEqual(taskInput({ text: "Send the pricing deck", due: "by Friday", owner: "You" }), { text: "Send the pricing deck (by Friday)", source: "brief" });
  const long = taskInput({ text: "word ".repeat(60).trim(), due: "", owner: "Them" });
  assert.ok(long.text.length <= 180 && long.text.endsWith("\u2026"));
  assert.equal("due" in long, false);
});

test("adding the same commitment twice makes one task", () => {
  const rec = { id: "c-1", status: "done", taskIds: {}, brief: { items: [
    { kind: "commitment", text: "Send the deck", due: "", quote: "I'll send the deck", start_ms: 1000, owner: "You" },
    { kind: "objection", text: "price", due: "", quote: "too expensive for us", start_ms: 2000, owner: "Them" },
  ] } };
  const calls = { get: () => rec, update: (_, f) => Object.assign(rec, f({ ...rec, taskIds: { ...rec.taskIds } })) };
  const list = [];
  const tasks = { add: (i) => { const t = { id: "t" + list.length, ...i }; list.push(t); return t; }, list: () => list };
  assert.equal(addCommitmentTask({ calls, tasks, callId: "c-1", index: 0 }).created, true);
  assert.equal(addCommitmentTask({ calls, tasks, callId: "c-1", index: 0 }).created, false);
  assert.equal(list.length, 1);
  assert.equal(list[0].source, "brief");
  list.length = 0;
  assert.equal(addCommitmentTask({ calls, tasks, callId: "c-1", index: 0 }).created, true, "re-created after removal");
  assert.throws(() => addCommitmentTask({ calls, tasks, callId: "c-1", index: 1 }), /only commitments/);
});
```

- [ ] **Step 2: Run** `cd clawd-on-desk && node --test test/nyx-call-tasks.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** In `BriefView`, the button reads "Add to tasks", then "In tasks" (disabled) once `taskIds` holds the item's key; a rejection shows a sonner toast with the message.
- [ ] **Step 4: Run** the Step 2 command and `npm run test:ui -- brief`. Expected: PASS.
- [ ] **Step 5: Commit** with "Hand call commitments to the tasks list".

---

### Task 8: Settings section, palette and radial entries

**Files:**
- Create: `clawd-on-desk/nyx-ui/src/surfaces/settings/sections/CallBriefs.tsx`, `clawd-on-desk/nyx-ui/src/surfaces/palette/actions/calls.ts`
- Modify: `clawd-on-desk/src/nyx-ui-brief.js` (handlers `removeAll`, `openBriefs`; retention purge in `start()` and after each save; detector restarts when `nyxCallDetect` changes)
- Requested (A2- and A3-owned files, Requests 5 and 6): one line in `nyx-ui/src/surfaces/settings/sections.ts`, one entry in `nyx-ui/src/surfaces/radial/items.ts`
- Test: `clawd-on-desk/nyx-ui/src/surfaces/settings/sections/CallBriefs.test.tsx`, `clawd-on-desk/test/nyx-ui-brief.test.js` (extend)

**Interfaces:**
- Settings section "Call briefs" (`sections/CallBriefs.tsx`, default export `CallBriefs({ bridge, settings, t }: SectionProps)`, values from `settings.snapshot`, writes with `settings.update(key, value)`, strings in `nyx-ui/src/i18n/en.ts` under `settings.calls.*`): switch "Offer to take notes when a meeting starts" (`nyxCallDetect`); select "Default consent mode" (`nyxCallConsentDefault`); number "Keep calls for (days)" 1 to 365 (`nyxCallRetentionDays`); switch "Show possible objections and signals" (`nyxCallBriefScope` `full`/`actions`, with the line "These are less reliable than commitments"); the recording-policy notice text; "Delete all calls" (destructive button, confirm dialog naming the count, then `brief.removeAll`). Writes go through `settings.update` (the settings controller underneath).
- Palette (`actions/calls.ts`): `{ id: "calls.notes", title: "Take notes on this call", section: "Actions", keywords: ["call", "meeting", "record", "notes", "teams", "zoho", "brief"], invoke: { domain: "brief", method: "offer" } }` (opens the offer card; recording still needs the Start click there) and `{ id: "calls.open", title: "Open call briefs", ..., invoke: { domain: "brief", method: "openBriefs" } }`.
- Radial (requested): `{ id: "calls", label: "Calls", hint: "Open your call briefs", icon: Headphones, invoke: { domain: "brief", method: "openBriefs" } }`.
- Domain `removeAll()` refuses while a call is recording or a job runs (message "Stop the recording first" / "Wait for the brief or cancel it"), else cancels nothing, calls `store.removeAll()` and broadcasts `calls-changed`.

- [ ] **Step 1: Write the failing tests.**

```tsx
// nyx-ui/src/surfaces/settings/sections/CallBriefs.test.tsx (same harness as sections.test.tsx)
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { fakeBridge } from "@/lib/fake-bridge";
import "@/lib/test-dom";
import Settings from "../Settings";

const initial = { nyxCallDetect: true, nyxCallConsentDefault: "local-only", nyxCallRetentionDays: 30, nyxCallBriefScope: "actions" };

async function show(answers = {}) {
  window.history.replaceState(null, "", "/host.html?surface=settings&section=call-briefs");
  const user = userEvent.setup();
  const bridge = fakeBridge(answers, initial);
  render(<Settings bridge={bridge} />);
  await screen.findByRole("heading", { level: 1, name: "Call briefs" });
  return { user, bridge };
}

describe("Call briefs", () => {
  it("writes each pref through settings.update", async () => {
    const { user, bridge } = await show();
    await user.click(screen.getByRole("switch", { name: /possible objections/i }));
    await user.click(screen.getByRole("switch", { name: /offer to take notes/i }));
    expect(bridge.payloads("settings", "update")).toEqual([
      { key: "nyxCallBriefScope", value: "full" },
      { key: "nyxCallDetect", value: false },
    ]);
  });
  it("deletes all calls only after confirming", async () => {
    const { user, bridge } = await show({ "brief.list": [{ id: "c-1" }, { id: "c-2" }] });
    await user.click(screen.getByRole("button", { name: /delete all calls/i }));
    expect(bridge.payloads("brief", "removeAll")).toEqual([]);
    expect(await screen.findByText(/2 calls/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /^delete$/i }));
    expect(bridge.payloads("brief", "removeAll")).toHaveLength(1);
  });
});
```

```js
// test/nyx-ui-brief.test.js (append)
test("start purges by the retention pref and starts no detector when detection is off", async () => {
  const deps = withStore({});
  const purged = [];
  deps._test.store.purge = (days) => { purged.push(days); return []; };
  deps.getPrefs = () => ({ nyxCallDetect: false, nyxCallRetentionDays: 7 });
  let timers = 0;
  deps._test.setInterval = () => { timers += 1; return 1; };
  await create(deps).start();
  assert.deepEqual(purged, [7]);
  assert.equal(timers, 0);
});

test("removeAll refuses while a call is recording", async () => {
  const deps = withStore({});
  deps._test.store.removeAll = () => { throw new Error("must not run"); };
  const mod = create(deps);
  mod._test_setRecording(true);
  assert.throws(() => mod.handlers.removeAll(), /stop the recording/i);
});
```

- [ ] **Step 2: Run** `cd clawd-on-desk && npm run test:ui -- CallBriefs && node --test test/nyx-ui-brief.test.js`. Expected: FAIL (the section id does not exist until Request 5 lands; until then the UI test fails on the missing heading, which is the expected failure).
- [ ] **Step 3: Implement.** Match the existing section components in `sections/` (`ui.tsx` rows: `SectionHeader`, `Group`, `Row`, `SwitchRow`). In the domain, `deps._test` (tests only) may supply `store`, `jobs` and `setInterval`, and `_test_setRecording(on)` flips the recording flag without media. The palette file is picked up by `import.meta.glob`; no shared file changes here.
- [ ] **Step 4: Run** the Step 2 command and `npm run test:ui`. Expected: PASS (the palette registry test sees the new actions).
- [ ] **Step 5: Screenshot gate** for `settings` opened on the Call briefs section (`settings-full.json` plus the four keys) in both themes, after Request 5 lands.
- [ ] **Step 6: Commit** with "Add call brief settings and palette entries".

---

### Task 9: Failure modes

**Files:**
- Modify: `clawd-on-desk/src/nyx-call-recorder.js`, `clawd-on-desk/src/nyx-call-jobs.js`, `clawd-on-desk/src/nyx-ui-brief.js` (recovery in `start()`, user-visible messages)
- Test: `clawd-on-desk/test/nyx-call-failures.test.js`

**Interfaces and behaviour:**
- **Capture device lost:** `trackEnded(track)` or no PCM from either track for `stallMs` (5 s; renderer crash, surface closed) finishes the call with `partial: "device-lost"` or `"stalled"` and keeps what was written. The pet notifies "Recording stopped: the microphone or system audio went away. Nyx kept what it had." The brief still runs.
- **Disk full:** `append` throwing `ENOSPC` finishes with `partial: "disk-full"` (the header is patched to what was written). The 500 MB preflight (Task 4) refuses a start with "Not enough free disk space to record (needs 500 MB)." The record write failing in `begin` refuses the start with the store's message, before any media is granted.
- **Encryption unavailable:** the store throws on first use; `callState()` reports `phase: "idle"` and the detector offers nothing; `offer()` rejects with "Call briefs need Windows encryption, which is unavailable."
- **Sidecar offline:** `submit` that cannot reach the gateway (fetch rejects or `/api/health` is not ok) leaves the call `queued` and retries after 30 s, doubling to 5 minutes, only while a queued call exists. The viewer shows "Waiting for Nyx's engine to start".
- **Gateway restarted mid-job:** a poll that gets 404 resubmits once when the WAVs exist, else marks `failed` ("The engine restarted and the audio is gone").
- **User quits mid-call:** `dispose()` calls `finish("interrupted")` synchronously; the call is `queued` and `start()` submits it when the sidecar is up. A crash leaves status `recording`: `start()` runs `repairWavHeader` on both tracks, sets `partial: "interrupted"`, completes the consent log with `stoppedAt` = the newest WAV's mtime, and queues it. Calls in `processing` are resubmitted (job ids do not survive a restart). An audio folder with no record is deleted.
- **Silence:** both tracks under -55 dBFS for `silenceStopMs` (10 minutes) finishes the call normally (no partial flag); the meeting window closing (Task 1 `onEnded`) also finishes it. Neither ever starts one.

- [ ] **Step 1: Write the failing tests.**

```js
// test/nyx-call-failures.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const recorderMod = require("../src/nyx-call-recorder");
const jobsMod = require("../src/nyx-call-jobs");
const { create: createBrief } = require("../src/nyx-ui-brief");
const { buildConsentLog } = require("../src/nyx-call-consent");
const { createWavFileWriter } = require("../src/nyx-call-wav");

function recorderRig(over = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fail-"));
  const records = new Map(); let t = 0; const finished = [];
  const store = {
    begin: (m) => { const r = { id: "c-1", status: "recording", taskIds: {}, ...m }; records.set(r.id, r); return r; },
    update: (id, f) => { const r = f(records.get(id)); records.set(id, r); return r; },
    audioDir: (id) => path.join(dir, id),
  };
  const call = {};
  const rec = recorderMod.create({ store, consent: { buildConsentLog }, fs, now: () => t, getSources: async () => [{}],
    isCallSender: (wc) => wc === call, policyAckAt: () => 1, hold: () => () => {}, onState: () => {},
    onFinished: (r) => finished.push(r), freeBytes: () => 10e9, ...over });
  rec.begin({ type: "click", isTrusted: true, sender: call, mode: "local-only", app: "teams", title: "t" });
  rec.started({ echoCancellation: true });
  return { rec, finished, dir, advance: (ms) => { t += ms; } };
}
const loud = () => new Float32Array(4096).fill(0.2);

test("a PCM stall or a lost track finishes the call as partial", () => {
  const a = recorderRig();
  a.rec.pcm({ track: "them", seq: 0, data: loud() });
  a.advance(5001); a.rec.tick();
  assert.equal(a.finished[0].partial, "stalled");
  assert.equal(a.rec.indicatorVisible(), false);
  const b = recorderRig();
  b.rec.trackEnded("you");
  assert.equal(b.finished[0].partial, "device-lost");
});

test("ENOSPC while writing keeps what was written", () => {
  let writes = 0;
  // Appends (position null) fail after the two headers and one batch; the positioned header patch in close() still works.
  const fsFull = { ...fs, writeSync: (fd, buf, off, len, pos) => { if (pos === null && ++writes > 3) { const e = new Error("full"); e.code = "ENOSPC"; throw e; } return fs.writeSync(fd, buf, off, len, pos); } };
  const r = recorderRig({ fs: fsFull });
  for (let i = 0; i < 4; i += 1) r.rec.pcm({ track: "you", seq: i * 4096, data: loud() });
  assert.equal(r.finished[0].partial, "disk-full");
  assert.equal(fs.readFileSync(path.join(r.dir, "c-1", "you.wav")).readUInt32LE(40), 8192, "header patched to what was written");
});

test("long silence stops; it never starts", () => {
  const r = recorderRig();
  for (let s = 0; s <= 600; s += 1) { r.rec.pcm({ track: "you", seq: s, data: new Float32Array(4096) }); r.rec.pcm({ track: "them", seq: s, data: new Float32Array(4096) }); r.advance(1000); r.rec.tick(); }
  assert.equal(r.finished.length, 1);
  assert.equal(r.finished[0].partial, undefined);
});

test("an offline sidecar leaves the call queued and backs off", async () => {
  const rec = { id: "c-1", status: "queued", mode: "local-only", taskIds: {} };
  const delays = [];
  const jobs = jobsMod.create({ fetch: async () => { throw new Error("ECONNREFUSED"); }, baseUrl: () => "http://gw",
    store: { get: () => rec, update: (_, f) => Object.assign(rec, f({ ...rec })), audioDir: () => "x" }, scope: () => "actions",
    log: () => {}, onProgress() {}, onDone() {}, onFailed() {}, setTimeout: (f, ms) => { delays.push(ms); return 1; }, clearTimeout() {} });
  await jobs.submit("c-1");
  assert.equal(rec.status, "queued");
  assert.equal(delays[0], 30000);
});

test("start recovers a call left in recording", async () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "ud-"));
  const audio = path.join(userData, "nyx-calls", "audio", "c-00000000-0000-0000-0000-000000000001");
  fs.mkdirSync(audio, { recursive: true });
  for (const f of ["you.wav", "them.wav"]) { const w = createWavFileWriter(fs, path.join(audio, f)); w.append(new Int16Array(1600)); }
  const submitted = [];
  const fakeStore = {
    inState: (...s) => s.includes("recording") ? [{ id: "c-00000000-0000-0000-0000-000000000001", status: "recording", consent: { app: "nyx", mode: "local-only", clickAt: "1970-01-01T00:00:00.000Z" } }] : [],
    update: (id, f) => f({ id, status: "recording", consent: {} }), audioDir: () => audio, purge: () => [], list: () => [],
  };
  const electron = { session: { fromPartition: () => ({ setDisplayMediaRequestHandler() {}, setPermissionRequestHandler() {} }) }, webContents: { fromFrame: (f) => f } };
  const mod = createBrief({ app: { getPath: () => userData }, getPrefs: () => ({ nyxCallDetect: false, nyxCallRetentionDays: 30 }), log: () => {},
    host: { open() {}, hold: () => () => {} }, broadcast() {}, settingsController: {}, electron,
    _test: { store: fakeStore, jobs: { submit: async (id) => submitted.push(id), resume: async () => {} } } });
  await mod.start();
  assert.equal(fs.readFileSync(path.join(audio, "you.wav")).readUInt32LE(40), 3200);
  assert.deepEqual(submitted, ["c-00000000-0000-0000-0000-000000000001"]);
});
```

(`deps._test` is the injection point for the store and jobs in `nyx-ui-brief.js`; production code never sets it.)

- [ ] **Step 2: Run** `cd clawd-on-desk && node --test test/nyx-call-failures.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** the behaviour above. Every user-facing message is a constant in `nyx-ui-brief.js` (English). Recovery logs only counts ("recovered 1 call, removed 0 orphan folders").
- [ ] **Step 4: Run** the Step 2 command and `npm test`. Expected: PASS.
- [ ] **Step 5: Kill test [integrator].** In a dev run with the fake device (Task 4 Step 6 command), click Start, wait 10 s, then stop Nyx with `nyx-dev`'s stop or by killing the dev Electron process (allowed for a dev profile). Restart with `nyx-dev start`. Expected: the call appears as partial ("interrupted") and is briefed, and its audio folder is gone afterwards. Then stop the sidecar process alone during a job and confirm the call resumes when the sidecar returns.
- [ ] **Step 6: Commit** with "Recover calls from lost devices, full disks, an offline engine and interrupted recordings".

---

### Task 10: QA: fixture call, idle budget and privacy audit

**Files:**
- Create: `clawd-on-desk/test/fixtures/calls/call-c5.json` (segments from `uv run python ../spikes/call-brief/eval/synth.py --script 5 --minutes 15 --phrasing c --out <tmp>`; synthetic, no real voices), `clawd-on-desk/test/nyx-call-privacy.test.js`, `minicpm-sidecar/tests/test_brief_jobs.py` (extend)
- Modify: `clawd-on-desk/src/nyx-ui-brief.js` (dev-only handler `importTranscript({ path })`, registered only when `process.env.NYX_DEV === "1"`; it creates a `manual` call record with a `local-only` consent log marked `fixture: true` and posts the segments to `/api/brief/transcript`)

**Interfaces:** `SENTINEL = "Zanzibar-Quokka-7731"`, a phrase placed in one You line, one Them line, a commitment quote and the meeting title of the privacy fixtures; no log line may contain it.

- [ ] **Step 1: Write the failing tests.**

```js
// test/nyx-call-privacy.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SENTINEL = "Zanzibar-Quokka-7731";
const FILES = ["nyx-ui-brief.js", "nyx-call-store.js", "nyx-call-recorder.js", "nyx-call-jobs.js", "nyx-call-tasks.js", "nyx-call-consent.js", "nyx-call-redact.js", "nyx-call-wav.js", "nyx-meeting-detect.js"];

test("no log call in the call modules names transcript, quote, title, text or audio data", () => {
  const bad = /\b(?:log|console\.\w+|warn|error)\s*\([^;]*\b(?:transcript|quote|title|text|segments|items|email|summary|data|pcm|label|devices)\b/;
  for (const f of FILES) {
    const src = fs.readFileSync(path.join(__dirname, "..", "src", f), "utf8");
    src.split("\n").forEach((line, i) => assert.doesNotMatch(line, bad, f + ":" + (i + 1)));
  }
});

test("a whole fixture call through the domain logs no sentinel", async () => {
  const lines = [];
  const { runFixtureCall } = require("./helpers/call-fixture");      // drives begin/pcm/finish/job done/saveBrief/addTask/get with fakes
  await runFixtureCall({ sentinel: SENTINEL, log: (...a) => lines.push(a.map(String).join(" ")) });
  assert.ok(lines.length > 0, "the run logs something");
  for (const l of lines) assert.equal(l.includes(SENTINEL), false, l);
});
```

```py
# tests/test_brief_jobs.py (append; reuses the env fixture and wait_status)
import logging

SENTINEL = "Zanzibar-Quokka-7731"


def test_brief_job_logs_no_transcript_text(env, caplog):
    caplog.set_level(logging.DEBUG)
    caplog.handler.setLevel(logging.DEBUG)
    get_logger().addHandler(caplog.handler)  # in case the gateway logger does not propagate; import get_logger from gateway.log_setup
    segs = [{"speaker": "You", "start_ms": 0, "end_ms": 3000, "text": f"I'll send the {SENTINEL} deck by Friday."},
            {"speaker": "Them", "start_ms": 4000, "end_ms": 8000, "text": f"Our budget for {SENTINEL} is tight."}]
    env["llm"].complete_json = AsyncMock(side_effect=ValueError(f"bad json near {SENTINEL}"))
    with TestClient(env["app"]) as client:
        job = client.post("/api/brief/transcript", json={"segments": segs}).json()["job_id"]
        wait_status(client, job, {"done", "error"})
    assert SENTINEL not in caplog.text
```

Create `test/helpers/call-fixture.js` with `runFixtureCall({ sentinel, log })` using the same fakes as Tasks 4, 5 and 7, the sentinel in the title, both tracks' gateway transcript and one commitment.

- [ ] **Step 2: Run** `cd clawd-on-desk && node --test test/nyx-call-privacy.test.js` and `cd minicpm-sidecar && uv run pytest -q tests/test_brief_jobs.py -k logs_no_transcript`. Expected: the static test FAILS until any offending line is fixed (or passes at once if Tasks 1 to 9 kept to the rule); the runtime tests FAIL until the helper exists. Fix code, not the regex.
- [ ] **Step 3: Implement** the helper and `importTranscript`; fix any log line the tests catch. Re-run: PASS. Then `npm test`, `npm run test:ui` and `uv run pytest -q`: PASS.
- [ ] **Step 4: Fixture call end to end [integrator].** Quit the installed Nyx from the tray; `nyx-dev start -DebugPort 9333`. From DevTools on any nyx-ui surface run `await nyx.invoke("brief", "importTranscript", { path: "<abs>/clawd-on-desk/test/fixtures/calls/call-c5.json" })`. Expected: progress events, one notification, the `brief` surface lists the call with commitments matching `docs/superpowers/specs/call-brief-samples/brief-1.md` (commitments only in `actions` scope), "Add to tasks" adds one task with `source: "brief"`, and `.nyx-dev/profile/nyx-calls/` holds only `.dat` files. Flip "Show possible objections" and import again: objections appear labelled "Possible". Send one chat message while a job runs and note that the status shows "Waiting for your chat to finish" and chat answers normally.
- [ ] **Step 5: Idle budget [integrator].** With `nyxCallDetect` on, no meeting, all surfaces closed, run `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\nyx-perf.ps1 -Label calls-idle` then `-Compare -Label calls-idle` against `docs/superpowers/specs/perf-budget.json`. Expected: within `idleRssRelative` 1.10 and the CPU budget; `Get-Process whisper-server -ErrorAction SilentlyContinue` returns nothing; no `call` or `brief` window exists 10 minutes after the last brief closed. Record the numbers in the final report.
- [ ] **Step 6: Privacy sweep [integrator].** After Steps 4 and 5 (the fixture carries no sentinel, so import the privacy fixture too: `importTranscript` with a copy of `call-c5.json` whose first line contains the sentinel), run `rg -n -F "Zanzibar-Quokka-7731" .nyx-dev/profile` and `rg -n -i "you\.wav|them\.wav" .nyx-dev/profile --glob "*.log"`. Expected: no match for the sentinel anywhere outside `.dat` files (which are encrypted, so none at all), and WAV names only beside call ids and sample counts.
- [ ] **Step 7 [owner]: real calls, not run by agents.** (a) The 30-minute capture continuity run from `spikes/call-brief/capture/NOTES.md`, now with the product: start from the offer card during a test Teams meeting held with a second device, speakers once and headphones once. (b) One Zoho Meeting test call. (c) Mark the four sample briefs and one product brief useful or not in the G6 note. Record what was and was not validated in the final report (reconciliation 9).
- [ ] **Step 8: Commit** with "Add the call-brief fixture, idle budget check and privacy audit".

---

## Requests to the integrator

1. **Prefs** (`src/prefs.js` `SCHEMA`, validators in `updateRegistry` of `src/settings-actions.js`, tests in `test/prefs.test.js` and `test/settings-actions.test.js`; no migration, all new keys): `nyxCallDetect` boolean, default true; `nyxCallConsentDefault` `"local-only" | "announced" | "redacted"`, default `"local-only"`; `nyxCallPolicyAck` boolean, default false; `nyxCallRetentionDays` integer 1 to 365, default 30 (pending Owner question 3); `nyxCallBriefScope` `"actions" | "full"`, default `"actions"` (pending Owner question 1). Please also expose pet-hidden and DND in the `getPrefs()` snapshot or `deps` (Task 2 reads them).
2. **Surfaces** (`src/nyx-ui-surfaces.js`) and the host: `call` `{ width: 360, height: 320, frame: false, transparent: false, alwaysOnTop: true, anchor: "pet", idleCloseMs: 120000, material: "none", resizable: false, partition: "nyx-call" }` and `brief` `{ width: 960, height: 680, frame: true, transparent: false, alwaysOnTop: false, anchor: "center", idleCloseMs: 600000, material: "mica", resizable: true, minWidth: 760, minHeight: 520 }`. `nyx-ui-host.js` passes a new optional `partition` field into `webPreferences.partition` (the preload is unchanged). Add `worker-src 'self'` to `host.html`'s CSP only if Task 4 Step 6 shows the worklet blocked. The pill shrinks itself with `setBounds` through a `brief` method, or the host gives surfaces a resize call; integrator's choice.
3. **Sidecar env** (`src/minicpm-chat.js` spawn env, A1/integrator file): `NYX_CALLS_DIR: path.join(app.getPath("userData"), "nyx-calls", "audio")`, so the gateway accepts only WAVs inside the profile.
4. **Gateway at the 2.0 merge** (spike Requests 1 and 4): commit the `server.py` registration lines already in the tree; add `gateway.brief`, `gateway.brief_core`, `gateway.brief_jobs`, `gateway.brief_llm`, `gateway.brief_rules`, `gateway.chat_gate`, `gateway.transcribe_long`, `gateway.audio_trim`, `gateway.lowprio` to `hidden` in `build/gateway.spec` if any is imported lazily, and extend the CI packaged smoke with one `POST /api/brief/transcript` round trip, since unit tests cannot see a missing PyInstaller entry.
5. **Settings section registration** (A2's `nyx-ui/src/surfaces/settings/sections.ts`): add `"call-briefs"` to `SECTION_IDS` after `privacy` and `{ id: "call-briefs", labelKey: "settings.nav.callBriefs", icon: HeadphonesIcon, file: "CallBriefs" }` to `SECTION_DEFS`; add the `settings.nav.callBriefs` and `settings.calls.*` strings to `nyx-ui/src/i18n/en.ts` if that file is shared.
6. **Radial entry** (A3's `nyx-ui/src/surfaces/radial/items.ts`): the `calls` item from Task 8, or a "More" entry if the six-item ring stays full.
7. **Build files:** confirm `build.files` packages the new `src/nyx-call-*.js` and `src/nyx-meeting-detect.js` (they match `src/**` if that is the pattern) and that `scripts/nyx-foreground-probe.cjs` is excluded from the installer.
8. **Ownership:** `src/win-fullscreen-detect.js` is an upstream file; Task 1 adds an independent function and touches nothing the fullscreen probe uses. Approve the edit or ask for the probe in a new `src/nyx-foreground-window.js` instead.
9. **Silence while recording** (A1's voice reply path and the reminder notifications, `src/nyx-ui-tasks.js` `defaultNotify`): skip TTS playback and use `silent: true` notifications while `nyxUi.modules.brief?.isRecording()` is true, because the loopback track records every system sound. Expose `nyxUi.modules` to those callers or pass a `isQuiet()` getter in `deps`.

## Owner questions

1. **Objections and signals.** The G6 note measured objection precision at 50 to 78 percent. Should 2.0 default to commitments, metrics, transcript and email only (`nyxCallBriefScope: "actions"`, with a settings switch to show "possible" objections and signals), or show them by default?
2. **Redacted mode.** As planned it keeps only commitments and metrics, with names and numbers replaced by hashes, and keeps no transcript or summary. Is that what you want Redacted to mean, or should it keep a hashed transcript too?
3. **Retention.** Calls (transcript and brief) are kept 30 days by default and audio is always deleted after transcription, with no option to keep it. Are 30 days and no audio option right?
