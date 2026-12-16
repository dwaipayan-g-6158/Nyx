# Nyx Plan C: Call-Brief Spike (G6)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Decide G6 (go or no-go for Nyx 2.0 call briefs) with evidence: two-track capture on this PC, long-audio transcription with a You/Them timeline, grounded extraction with the resident MiniCPM5-1B, and the D7 thresholds measured by a repeatable harness.

**Architecture:** A throwaway Electron page (`spikes/call-brief/capture/`) records mic ("You") and system loopback ("Them") into two 16 kHz mono PCM16 WAVs through one 16 kHz `AudioContext` and an AudioWorklet. New gateway modules trim silence (stdlib), transcribe silence-aligned chunks on a job-only whisper-server at below-normal priority, cut the transcript into token-budgeted windows, extract schema-constrained items with the resident MiniCPM5-1B, keep only items whose verbatim quote sits in one transcript turn, and merge and measure in code. `/api/brief` runs one job at a time and yields to chat through an ASGI gate. `spikes/call-brief/eval/` scores the D7 thresholds.

**Tech Stack:** Electron ^41 (clawd-on-desk's copy), node:test; Python 3.11 via uv, FastAPI, httpx, pytest, stdlib `array`/`wave`/`ctypes`; llama-server b9371 and the bundled whisper-server.

**Spec:** docs/superpowers/specs/2026-12-17-nyx-1-0-program-design.md sections 7, 10 (R4, R7), 13 D1 and D7. Contracts: docs/superpowers/plans/2026-12-17-nyx-program-plan.md (G6, C3, C11). Branch: `feat/c-spike` (throwaway).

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

Plan C additions:

- No product UI and no change under `clawd-on-desk/`. The capture page has its own dependency-free `package.json` and runs `clawd-on-desk/node_modules/electron` with `ELECTRON_RUN_AS_NODE` cleared and `--user-data-dir=.nyx-dev/spike-profile`.
- No real client audio: synthetic transcripts and the owner's scripted Teams test call (D7). Outputs go to `.nyx-dev/spike/` (gitignored).
- Python uses the stdlib plus existing gateway dependencies.
- Brief LLM calls send `lora: []` and `chat_template_kwargs.enable_thinking: false`.
- **[owner]** steps need the owner; **[integrator]** steps run the gateway or Electron, one instance at a time, with the installed Nyx quit from the tray.
- Tests: `cd spikes/call-brief/capture && node --test`; `cd minicpm-sidecar && uv run pytest -q tests/test_<file>.py`; eval `cd minicpm-sidecar && uv run pytest -q ../spikes/call-brief/eval`.

## Review Focus

1. **Trimming shifts time.** Chunks concatenate trimmed regions, differently per track; segments must map back to original-track ms before the You/Them merge. `test_chunk_time_map_restores_original_offsets` (Task 4).
2. **Chat arrives mid-window.** The in-flight stream is cancelled within 0.5 s and the window retried; a chat client that disconnects mid-stream still releases the gate. `test_chat_preempts_inflight_window` (Task 6), `test_gate_releases_on_client_disconnect` (Task 8).
3. **Quotes that pass but mean nothing:** under 4 words, spanning a You and a Them turn, or a paraphrase. All dropped. `test_verify_quote_rejects_short_cross_turn_and_paraphrase` (Task 5).
4. **Dropouts the sequence check misses.** Worklet sequence numbers only prove `process()` ran; position-coded pips in the recorded loopback track must arrive 1000 ms apart (tolerance 30 ms) in order. `detects a missing 400 ms span` (Task 1).
5. **Window overflow:** a long turn with no break, or a smaller context under the Lightweight profile. Windows split inside a turn and never exceed `window_budget`. `test_windows_split_long_turn_and_respect_budget` (Task 5).

## Plan notes (verified 2026-12-17)

- `src/focus.js` has no koffi (it shells PowerShell `DllImport`); the koffi `GetForegroundWindow` is in `src/win-fullscreen-detect.js`.
- Bundled `whisper-server.exe --help`: `--no-timestamps`, `-nth`, `--vad` (needs a model; unused), `verbose_json`. `WhisperServer._argv` passes `--no-timestamps --language auto`; `transcribe()` returns text only. Upstream docs (Context7 `/ggml-org/whisper.cpp`): `verbose_json` segments carry `start`, `end`, `no_speech_prob`. Task 4 probes the bundled build.
- `MAX_CLIP_BYTES` (16 MiB) is enforced only in server.py's `/api/transcribe`; job chunks are at most 28 s.
- llama-server b9371 `--help`: `--json-schema`, `--grammar`, `--prio`, `-np` (auto) with `-kvu`; `_build_argv` sets `--ctx-size` (4096) and no `--parallel`. Upstream docs (Context7 `/ggml-org/llama.cpp`): `response_format` `json_schema`, `POST /tokenize`. Task 6 probes both.
- Priority (D7, C2): `--prio` is launch-only, so the job lowers llama-server's priority class through ctypes only while a window runs; the job whisper-server runs below-normal throughout.
- No in-flight tracking exists (only `LlamaServer._swap_lock`). llama callers: `/api/chat`, `/api/benchmark`, `/api/warmup` (fired on each bubble open, `minicpm-chat.js:1784`, not periodic).
- numpy is only a transitive lock entry (kokoro-onnx).
- Electron (Context7 `/electron/electron`): `request.userGesture`; `callback({ video, audio: "loopback" })` captures system audio on Windows; `loopbackWithMute` mutes speakers (unused). The page requests video too and stops that track.
- `docs/superpowers/specs/spikes/` may not exist yet; create it.

---

### Setup

- [ ] **Step 1:** `git switch main && git switch -c feat/c-spike`; set `NYX_GH_ID` and the commit helper as in Phase 0 Task 0; `git check-ignore .nyx-dev/spike/x` prints the path.

### Task 1: Capture pure modules (WAV writer, recorder state, continuity)

**Files:**
- Create: `spikes/call-brief/capture/package.json` (`{"private":true,"name":"nyx-call-capture-spike","main":"main.js"}`), `wav-writer.js`, `recorder-state.js`, `continuity.js`
- Test: `spikes/call-brief/capture/test/wav-writer.test.js`, `test/recorder-state.test.js`, `test/continuity.test.js`

**Interfaces (Produces):**
- `wavHeader(dataBytes: number, rate = 16000): Buffer` (44 bytes, PCM, mono, 16-bit); `floatToPcm16(f: Float32Array): Int16Array` (clamp to [-1, 1], scale 32767); `createWavFileWriter(fs, path): { append(pcm: Int16Array): void, close(): { bytes: number, samples: number } }` (writes a zero-size header first, patches RIFF and data sizes on close).
- `createRecorderState(): { state: "idle"|"recording"|"stopped", start(evt: { type: string, isTrusted: boolean }): boolean, stop(): boolean, indicatorVisible(): boolean }`; `createDisplayMediaHandler({ getSources, allow: () => boolean }): (request, callback) => void`.
- `markerWav(seconds: number, rate = 16000): Int16Array` (a 40 ms 1 kHz pip at each whole second plus the second number mod 256 coded as eight 20 ms bits, 2 kHz for 0 and 3 kHz for 1, after the pip); `detectPips(pcm: Int16Array, rate): { onsetsMs: number[], codes: number[] }` (Goertzel over 10 ms frames); `checkContinuity({ onsetsMs, codes }, { expectedMs = 1000, tolMs = 30 }): { count: number, gaps: { atMs: number, deltaMs: number }[], codeErrors: number }` (codes compared mod 256); `findSeqGaps(batches: { seq: number, frames: number }[]): number[]`.

- [ ] **Step 1: Write the failing tests.** `wav-writer.test.js`: `wavHeader(32000)` has size field `36 + 32000`, `fmt ` chunk `(16, 1, 1, 16000, 32000, 2, 16)` and data size 32000; `floatToPcm16(Float32Array.of(-2, -1, 0, 0.5, 1, 2))` equals `[-32767, -32767, 0, 16384, 32767, 32767]` (round half up); a writer appended twice with 160 samples closes to `{ bytes: 684, samples: 320 }`. `recorder-state.test.js`: `start({type:"click",isTrusted:true})` returns true and `indicatorVisible()` is true; a second `start` returns false; `start({type:"click",isTrusted:false})` and `start({type:"focus",isTrusted:true})` from idle return false (no recording without a real click); after `stop()` the indicator is false and `start` returns false (first click only); the display handler calls `callback(null)` when `request.userGesture` is false or `allow()` is false, and otherwise `callback({ video: sources[0], audio: "loopback" })`. `continuity.test.js`: `detectPips(markerWav(10))` gives 10 onsets within 10 ms of `0, 1000, ..., 9000` and codes `0..9`; **"detects a missing 400 ms span"**: remove samples 3.2 s to 3.6 s from `markerWav(10)` and `checkContinuity` reports one gap with `deltaMs` within 30 of 600; repeating second 5 yields `codeErrors: 1`; `findSeqGaps` over seqs 0, 32, 80 (32 frames each) is `[64]`.
- [ ] **Step 2:** `cd spikes/call-brief/capture && node --test`. Expected: FAIL (modules not found).
- [ ] **Step 3: Implement** the three CommonJS files (`"use strict"`, Node built-ins only).
- [ ] **Step 4:** `node --test`. Expected: PASS.
- [ ] **Step 5: Commit** "Add the call capture spike's WAV writer, recorder state and continuity checks".

### Task 2: Capture page, consent log and the 30-minute continuity run

**Files:**
- Create: `spikes/call-brief/capture/main.js`, `preload.js`, `index.html`, `renderer.js`, `recorder-worklet.js`, `consent-log.js`, `analyze.js`, `make-marker-wav.js`, `run.ps1` (ASCII), `NOTES.md`
- Test: `spikes/call-brief/capture/test/consent-log.test.js`

**Interfaces:**
- Consumes: Task 1 modules; Electron `session.setDisplayMediaRequestHandler`, `desktopCapturer.getSources({ types: ["screen"] })`.
- Produces: `buildConsentLog({ clickAt, startedAt, stoppedAt, mode: "local-only"|"announced", confirmedAt?: number, tracks: { file, samples, seqGaps }[], echoCancellation: boolean, indicator: true }): object` (`consent-log.js`); output folder `.nyx-dev/spike/capture/<yyyymmdd-hhmmss>/{you.wav, them.wav, consent.json}`; CLI `node analyze.js <folder> [--marker]` printing JSON `{ you: {seconds, seqGaps, rmsDb}, them: {seconds, seqGaps, rmsDb, pips?} }`, exit 1 on any gap.

- [ ] **Step 1: Failing test** (`consent-log.test.js`): `buildConsentLog` with `clickAt` after `startedAt` throws `/click must precede start/`; with `mode: "announced"` and no `confirmedAt` throws `/confirmation required/`; a valid local-only call returns `app === "nyx-call-capture-spike"` and no `confirmedAt` key. Run `node --test`; expected FAIL. Implement `consent-log.js`; expected PASS.
- [ ] **Step 2: Implement the page.** `main.js`: one small window (CSP `default-src 'self'`), `createDisplayMediaHandler` with `allow = () => state === "recording"`, IPC `pcm` batches `{ track, seq, data: Int16Array }` into two writers, `consent.json` on stop. `renderer.js`: the Start click calls `recorderState.start(event)`, then `getDisplayMedia({ video: true, audio: true })` (video track stopped) and `getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } })` into one `AudioContext({ sampleRate: 16000 })` with two `AudioWorkletNode("pcm-tap")`s. `recorder-worklet.js` posts 4096-frame PCM16 batches with `seq`. Indicator: red "Recording" bar, `REC` title prefix and overlay icon, visible exactly while `indicatorVisible()`.
- [ ] **Step 3: Verify the handler gate [integrator].** `run.ps1` clears `ELECTRON_RUN_AS_NODE` and starts clawd-on-desk's `electron.exe` on this folder with the spike profile. Without a click no folder appears under `.nyx-dev/spike/capture/`. Click Start, speak 10 s over playing audio, Stop. Expected: `node analyze.js <folder>` shows both tracks about 10 s, `seqGaps: []`, `rmsDb > -50` on both.
- [ ] **Step 4: 30-minute continuity [integrator].** `node make-marker-wav.js .nyx-dev/spike/marker-30m.wav 1800`; start recording, play the file in Windows Media Player at normal volume, stop after it ends. Expected: `node analyze.js <folder> --marker` prints `pips.count: 1800`, `gaps: []`, `codeErrors: 0`, and both tracks' `seqGaps: []`. Record it, the echo (mic `rmsDb` during the marker, speakers versus headphones) and the Context7 citation in `NOTES.md`.
- [ ] **Step 5: Commit** "Add the call capture spike page with consent log and continuity analysis".

### Task 3: Silence trimming (stdlib)

**Files:** Create `minicpm-sidecar/gateway/audio_trim.py`; Test `minicpm-sidecar/tests/test_audio_trim.py`.

**Interfaces (Produces):** `read_wav_pcm16(data: bytes) -> tuple[int, array.array]` (raises `ValueError("expected 16 kHz mono PCM16")` otherwise); `frame_db(samples: array.array, rate: int, frame_ms: int = 20) -> list[float]` (RMS dBFS, silence floor -96); `speech_regions(db: list[float], frame_ms: int = 20, min_speech_ms: int = 250, min_silence_ms: int = 600, pad_ms: int = 150) -> list[tuple[int, int]]` (original-track ms; threshold `max(-50.0, min(p10(db) + 12.0, -35.0))`, so a mostly-speech track keeps its speech).

- [ ] **Step 1: Failing tests** with synthetic signals built by a helper `tone(ms, amp)`/`silence(ms)`: 1 s silence + 2 s tone (amp 0.3) + 3 s silence + 1 s tone gives `[(850, 3150), (5850, 7000)]` (pad 150, clipped at track end); a 200 ms blip yields no region; two tones 400 ms apart merge into one region; a -40 dBFS noise bed with a -10 dBFS tone keeps only the tone; 10 s of -20 dBFS tone after 0.5 s of silence yields exactly one region; an 8-bit or stereo WAV raises `ValueError`.
- [ ] **Step 2:** `uv run pytest -q tests/test_audio_trim.py`. Expected: FAIL (ImportError).
- [ ] **Step 3: Implement** with `wave` and `array`; per-frame sum of squares in pure Python (30 minutes is 90,000 frames per track).
- [ ] **Step 4:** Re-run. Expected: PASS.
- [ ] **Step 5: Commit** "Add stdlib silence trimming for call audio".

### Task 4: Long-audio transcription and the You/Them timeline

**Files:** Create `minicpm-sidecar/gateway/transcribe_long.py`, `minicpm-sidecar/gateway/lowprio.py`; Test `minicpm-sidecar/tests/test_transcribe_long.py`.

**Interfaces:**
- Consumes: `read_wav_pcm16`, `frame_db`, `speech_regions` (Task 3); `WhisperServer` (`whisper_client.py`: `_argv`, `_start`, `host`, `port`, `model_path`, `_pid_file`, `prepare()`, `stop()`); `resolve_log_dir` (`log_setup.py`).
- Produces: `@dataclass Segment(speaker: Literal["You","Them"], start_ms: int, end_ms: int, text: str)`; `@dataclass Chunk(start_ms: int, end_ms: int, pieces: list[tuple[int, int]])` with `to_original(chunk_ms: int) -> int`; `plan_chunks(regions, max_chunk_ms: int = 28000, overlap_ms: int = 1500) -> list[Chunk]`; `segments_from_verbose(body: dict, chunk: Chunk, speaker) -> list[Segment]` (drops `no_speech_prob > 0.6`; without `start` fields the whole text spans the chunk); `dedupe_overlap(prev: Segment, nxt: Segment) -> Segment`; `merge_tracks(you: list[Segment], them: list[Segment], echo_ratio: float = 0.8) -> list[Segment]`; `wer(reference: str, hypothesis: str) -> float`; `async transcribe_track(pcm: array.array, rate: int, speaker, call: Callable[[bytes], Awaitable[dict]], on_progress: Callable[[float], None]) -> list[Segment]`; `class JobWhisperServer(WhisperServer)` (`__init__(*, model_root, threads=4, model_file: str | None = None)`, own pid file `whisper-job.pid`, argv without `--no-timestamps` and with `--language en`, `set_priority(pid, below=True)` after start); `make_whisper_call(ws: JobWhisperServer) -> Callable[[bytes], Awaitable[dict]]` (posts `response_format=verbose_json`, `no_timestamps=false`, `temperature=0.0`, `language=en`, timeout 300 s); `lowprio.set_priority(pid: int, below: bool) -> bool` (ctypes `OpenProcess` + `SetPriorityClass`, `0x4000` below-normal or `0x20` normal; False off Windows).

- [ ] **Step 1: Failing tests.** **`test_chunk_time_map_restores_original_offsets`**: regions `[(1000, 4000), (20000, 22000)]` make one chunk; `to_original(2999)` is 3999 and `to_original(3000)` is 20000. A 70 s region splits into three chunks with 1500 ms overlap and `end_ms - start_ms <= 28000`. `segments_from_verbose({"segments":[{"start":0.5,"end":2.0,"text":" Hi there","no_speech_prob":0.1},{"start":2.0,"end":3.0,"text":" Thanks for watching!","no_speech_prob":0.9}]}, chunk, "Them")` returns one Segment `("Them", 1500, 3000, "Hi there")`; a body without `start` returns one Segment spanning the chunk. `dedupe_overlap` removes the repeated words at a forced-cut boundary (`"we will send the"` + `"send the deck friday"` gives `"we will send the deck friday"`). `merge_tracks` orders by `start_ms` (ties: Them first) and drops a You segment whose words are at least 80 percent contained in a Them segment overlapping it in time (speaker echo, spec C3). `wer("the cat sat", "the cat sat")` is 0.0, `wer("the cat sat on the mat", "the cat sit on mat")` is `2/6`, case and punctuation ignored. `transcribe_track` with a fake `call` on 60 s of tone/silence calls it once per chunk and reports progress ending at 1.0. `JobWhisperServer(...)._argv(Path("w.exe"))` contains `--language en` and not `--no-timestamps`; `set_priority(1, True)` returns False when `platform.system()` is patched to `"Linux"`.
- [ ] **Step 2:** `uv run pytest -q tests/test_transcribe_long.py`. Expected: FAIL.
- [ ] **Step 3: Implement.** `plan_chunks` packs whole regions up to 28 s and splits only longer regions, with overlap; times map back through `pieces`. Add `python -m gateway.transcribe_long --probe <wav>` that starts a `JobWhisperServer`, sends one chunk and prints whether segments carry `start`.
- [ ] **Step 4:** Re-run. Expected: PASS.
- [ ] **Step 5: Probe the bundled binary [integrator].** `uv run python -m gateway.transcribe_long --probe ../.nyx-dev/spike/capture/<folder>/you.wav`. Expected: `timestamps: yes`. If `no`, record it in NOTES.md; the chunk-span fallback (chunks at most 28 s) keeps ordering within one chunk and the plan continues.
- [ ] **Step 6: Commit** "Add chunked long-audio transcription with a You/Them timeline".

### Task 5: Windows, quote check, merge and metrics (pure)

**Files:** Create `minicpm-sidecar/gateway/brief_core.py`; Test `minicpm-sidecar/tests/test_brief_core.py`.

**Interfaces:**
- Consumes: `Segment` (Task 4).
- Produces: `KINDS = ("commitment","objection","pain","budget","timeline","decision_maker","competitor")`; `@dataclass Item(kind: str, text: str, quote: str, owner: Literal["You","Them","unknown"] = "unknown", due: str = "", speaker: str = "", start_ms: int = 0, window: int = 0)`; `@dataclass Window(index: int, start_ms: int, end_ms: int, lines: list[Segment], text: str)`.
- `coalesce_turns(segments: list[Segment], gap_ms: int = 1500) -> list[Segment]` (joins consecutive same-speaker segments, since Whisper splits sentences); `format_line(seg: Segment) -> str` (`"[mm:ss] You: text"`); `window_budget(ctx_size: int, prompt_tokens: int, max_output: int, cap: int = 3000) -> int` (`min(cap, ctx_size - prompt_tokens - max_output - 64)`, raises `ValueError` below 512); `build_windows(segments: list[Segment], count_tokens: Callable[[str], int], budget: int, overlap_lines: int = 2) -> list[Window]`.
- `normalize(s: str) -> str` (NFKC, casefold, curly quotes and dashes to ASCII, drop punctuation except in-word apostrophes, collapse spaces); `verify_quote(quote: str, window: Window, min_words: int = 4) -> Segment | None` (returns the single line containing the normalised quote).
- `ground_items(raw: list[dict], window: Window) -> list[Item]` (drops unknown kinds and failed quotes; sets `speaker`, `start_ms`, `owner = speaker` when the model gave `unknown`, and clears `due` unless its normalised words occur in the quoted turn); `merge_items(per_window: list[list[Item]]) -> list[Item]`.
- `compute_metrics(segments: list[Segment], silence_ms: int = 5000, turn_gap_ms: int = 1500) -> dict` with keys `talk_ms` (`{"You","Them"}`), `talk_ratio_you` (0..1, 2 decimals), `questions` (`{"You","Them"}`, sentences ending in `?`), `longest_monologue` (`{speaker, ms, start_ms}`), `silences` (`[{start_ms, ms}]`).

- [ ] **Step 1: Failing tests.** `window_budget(4096, 400, 800)` is 2832; `window_budget(2048, 400, 800)` is 784; `window_budget(1024, 400, 800)` raises. `coalesce_turns` joins You `"I'll send the pricing"` (0 to 1.2 s) and You `"deck by Friday."` (1.5 to 2.4 s) into one segment 0 to 2400 ms, so the quote below verifies, but not across a Them segment. **`test_windows_split_long_turn_and_respect_budget`** (counter `len(s.split())`, budget 100): 30 lines of 10 words make windows of at most 100 counted tokens with the last 2 lines of window n repeated at the start of n+1; one 400-word turn is split into word-bounded pieces that each fit, keeping speaker and `start_ms`. **`test_verify_quote_rejects_short_cross_turn_and_paraphrase`**: with lines `You: "I'll send the pricing deck by Friday."` and `Them: "Great, budget is about forty thousand."`, `verify_quote("I’ll send the pricing deck", w)` returns the You line (curly apostrophe normalised); `"send it"` (2 words) returns None; `"by Friday great budget is"` (spans two turns) returns None; `"I will send the pricing deck"` (paraphrase) returns None. `ground_items` drops an item whose quote is absent and an item of kind `"mood"`, and turns `due: "next Tuesday"` into `""` when the quoted turn says "by Friday". `merge_items` keeps one of two commitments whose normalised quotes are equal or one contains the other, keeps the earlier `start_ms`, sorts by time. `compute_metrics` on You 0 to 60 s ("How big is the team?"), Them 61 to 181 s, silence to 190 s, You 190 to 200 s: `talk_ms` `{You: 70000, Them: 120000}`, `talk_ratio_you` 0.37, `questions.You` 1, `longest_monologue` `{speaker: "Them", ms: 120000, start_ms: 61000}`, `silences` `[{start_ms: 181000, ms: 9000}]`.
- [ ] **Step 2:** `uv run pytest -q tests/test_brief_core.py`. Expected: FAIL.
- [ ] **Step 3: Implement** (pure, no I/O).
- [ ] **Step 4:** Re-run. Expected: PASS.
- [ ] **Step 5: Commit** "Add brief windowing, quote grounding, merging and call metrics".

### Task 6: Chat gate and constrained extraction calls

**Files:** Create `minicpm-sidecar/gateway/chat_gate.py`, `minicpm-sidecar/gateway/brief_llm.py`; Test `minicpm-sidecar/tests/test_brief_llm.py`.

**Interfaces (Produces):**
- `class ChatGate`: `enter() -> None`, `exit() -> None`, `busy: bool`, `generation: int` (incremented on each `enter`), `async wait_idle(quiet_s: float = 2.0) -> None`, `async wait_busy() -> None`. `class ChatGateMiddleware` (pure ASGI: `__init__(app, gate: ChatGate, paths: frozenset[str])`; enters before calling the app, exits in `finally`, so streaming responses and client disconnects both release). `GATED_PATHS = frozenset({"/api/chat","/api/warmup","/api/benchmark","/api/transcribe","/api/stt/prepare"})`.
- `ITEM_SCHEMA: dict` (`{"items": [{kind (enum KINDS), text (maxLength 120), quote (minLength 12, maxLength 160), owner (enum You, Them, unknown), due (maxLength 24)}]}`, `maxItems` 6, all fields required, so a full reply fits `max_output` 800); `class Preempted(Exception)`; `class LlmClient` (`__init__(base_url: str, mode: Literal["json_schema","grammar"] = "json_schema", transport=None)`, `async tokens(text: str) -> int` via `POST /tokenize`, `async complete_json(messages: list[dict], schema: dict, max_tokens: int, gate: ChatGate) -> dict`, `async complete_text(messages: list[dict], max_tokens: int, gate: ChatGate) -> str`); `async probe_mode(base_url: str) -> Literal["json_schema","grammar"]`.

- [ ] **Step 1: Failing tests** with `httpx.MockTransport`: `complete_json` sends `stream: true`, `lora: []`, `chat_template_kwargs: {"enable_thinking": false}`, `temperature: 0` and `response_format == {"type":"json_schema","json_schema":{"name":"brief_items","schema":ITEM_SCHEMA}}`; in `grammar` mode it sends a non-empty `grammar` string and no `response_format`; streamed deltas join and parse into a dict; invalid JSON raises `ValueError`. **`test_chat_preempts_inflight_window`**: a transport that streams one delta every 0.1 s; after 0.2 s `gate.enter()` is called; `complete_json` raises `Preempted` within 0.5 s and the transport saw the stream closed. `wait_idle(quiet_s=0.2)` returns only 0.2 s after the last `exit()`. `tokens("a b")` returns `len(body["tokens"])`.
- [ ] **Step 2:** `uv run pytest -q tests/test_brief_llm.py`. Expected: FAIL.
- [ ] **Step 3: Implement.** `complete_json` races the stream against `gate.wait_busy()` and closes the stream on preemption (llama-server stops a streaming task when its client disconnects); the grammar is a fixed GBNF string for `ITEM_SCHEMA` kept in `brief_llm.py`.
- [ ] **Step 4:** Re-run. Expected: PASS.
- [ ] **Step 5: Probe the bundled llama-server [integrator].** Start (PowerShell) `$env:NYX_CALLS_DIR = (Resolve-Path ..\.nyx-dev\spike\capture); uv run python -m gateway --port 18790 --model <MiniCPM5-1B gguf> --threads 4 --gpu-layers 0`, read the llama-server port from the log, then run `probe_mode` against it and `curl -s http://127.0.0.1:<port>/props`. Then send one extraction with the real `ITEM_SCHEMA` and a 2,800-token window, close the stream after 1 s, and poll `/slots`: the slot is idle within 1 s. Record the mode, `n_ctx` per slot, slot count and the cancel result in NOTES.md; if per-slot context is below 4096, the job passes that value to `window_budget`; if closing does not free the slot, preemption waits for the window instead and the measured chat delay goes in the G6 note.
- [ ] **Step 6: Commit** "Add a chat gate and schema-constrained extraction calls".

### Task 7: The brief pipeline

**Files:** Create `minicpm-sidecar/gateway/brief.py`; Test `minicpm-sidecar/tests/test_brief.py`.

**Interfaces:**
- Consumes: Tasks 5 and 6.
- Produces: `EXTRACT_PROMPT: str`, `SUMMARY_SCHEMA` (`{"lines": 3 strings, maxLength 160}`); `@dataclass Brief(items: list[Item], metrics: dict, summary: list[str], email: str, transcript: list[Segment], dropped: int, failed_windows: int, timings: dict[str, float])`; `async build_brief(segments: list[Segment], llm: LlmClient, gate: ChatGate, ctx_size: int, set_low_priority: Callable[[bool], None] = lambda low: None, on_progress: Callable[[str, float], None] = lambda stage, p: None, max_output: int = 800) -> Brief`; `render_markdown(brief: Brief) -> str`.

- [ ] **Step 1: Failing tests** with a fake `LlmClient`: an item whose quote is invented is dropped and `dropped == 1`; every item in `brief.items` passes `verify_quote` against its window (assert for all); a fake that raises `Preempted` once for window 1 is called twice for it, the brief is complete and `timings["preemptions"] == 1`; a fake returning invalid JSON for window 2 gives `failed_windows == 1` and the job still completes; `set_low_priority` is called with True before each window and False after it and on preemption; the summary prompt contains only grounded items' `text` (an invented item's text is absent); `email` comes from `complete_text` called with commitments only and `max_tokens <= 220`; with no commitments the email call is skipped and `email == ""`; `render_markdown` contains `## Commitments`, each item's quote in a `>` line with `[mm:ss]`, and `Talk ratio (you): 37%` for the Task 5 metrics fixture.
- [ ] **Step 2:** `uv run pytest -q tests/test_brief.py`. Expected: FAIL.
- [ ] **Step 3: Implement** `build_brief`: budget from `window_budget(ctx_size, await llm.tokens(EXTRACT_PROMPT), max_output)`; segments go through `coalesce_turns` first; for each window `await gate.wait_idle()`, then `complete_json`, retry on `Preempted` (after 20 preemptions of one window wait for `wait_idle(quiet_s=60)`), and a `ValueError` counts a failed window with zero items; `ground_items`, `merge_items`, `compute_metrics`, summary and email; `timings` keys `extract_s`, `write_s`, `preemptions`.
- [ ] **Step 4:** Re-run. Expected: PASS.
- [ ] **Step 5: Commit** "Build grounded call briefs from transcript windows".

### Task 8: Brief jobs and the /api/brief endpoint

**Files:** Create `minicpm-sidecar/gateway/brief_jobs.py`; Modify `minicpm-sidecar/gateway/server.py` (spike branch only: two registration lines in `build_app` after `whisper = WhisperServer(...)`); Test `minicpm-sidecar/tests/test_brief_jobs.py`.

**Interfaces:**
- Produces: `class BriefJobs` (`__init__(*, llm_factory, whisper_factory, gate, ctx_size, calls_dir: Path)`, `submit_audio(you: Path, them: Path, whisper_model: str | None = None) -> str`, `submit_transcript(segments: list[Segment]) -> str`, `get(job_id) -> dict`, `cancel(job_id) -> bool`); `register_brief(app, *, server: LlamaServer, gate: ChatGate, model_root: Path | None) -> BriefJobs`. Routes: `POST /api/brief` `{you, them, whisper_model?: "ggml-base-q5_1.bin"|"ggml-small-q5_1.bin"}` (paths must resolve inside `calls_dir` = `$NYX_CALLS_DIR` or `~/.minicpm/calls`; else 403) and `POST /api/brief/transcript` `{segments: [{speaker,start_ms,end_ms,text}]}`, both returning `202 {job_id}`; `GET /api/brief/{id}` `{status: "queued"|"transcribing"|"waiting_for_chat"|"extracting"|"writing"|"done"|"error"|"cancelled", progress: 0..1, result?: {items, metrics, summary, email, transcript, dropped, timings, markdown}, error?}`; `DELETE /api/brief/{id}`.
- server.py lines: `gate = ChatGate(); app.add_middleware(ChatGateMiddleware, gate=gate, paths=GATED_PATHS)` and `register_brief(app, server=server, gate=gate, model_root=whisper_root)`.

- [ ] **Step 1: Failing tests** (TestClient with the `stubbed` pattern from `tests/test_transcribe.py`, fake llm and whisper factories): transcript submit returns 202 and polling reaches `done` with `result.items` non-empty; jobs run one at a time (second job stays `queued` while the first runs); a path outside `calls_dir` returns 403; while `gate.busy` the job status is `waiting_for_chat`; `DELETE` turns a queued job `cancelled`; the audio job stops its `JobWhisperServer` after transcription (fake's `stop` awaited once) and `timings` has `transcribe_s`, `extract_s`, `write_s`, `total_s`; `whisper_model: "ggml-small-q5_1.bin"` reaches the whisper factory. **`test_gate_releases_on_client_disconnect`**: drive `ChatGateMiddleware` with a raw ASGI app that streams and a `receive` that returns `http.disconnect`; after the call `gate.busy` is False; a 500 from the app also leaves it False.
- [ ] **Step 2:** `uv run pytest -q tests/test_brief_jobs.py`. Expected: FAIL.
- [ ] **Step 3: Implement** a single asyncio worker; `set_low_priority` toggles llama-server's pid through `lowprio.set_priority`; results kept in memory only (2.0 storage is in the outline).
- [ ] **Step 4:** `uv run pytest -q`. Expected: PASS (existing suite included).
- [ ] **Step 5: Commit** "Add the brief job endpoint and yield extraction to chat".

### Task 9: Synthetic calls and the scorer

**Files:** Create `spikes/call-brief/eval/synth.py`, `spikes/call-brief/eval/score.py`; Test `spikes/call-brief/eval/test_synth_score.py`.

**Interfaces:** Consumes `Segment` (Task 4), `normalize`, `coalesce_turns`, `build_windows`, `verify_quote` (Task 5). Produces `@dataclass Planted(kind: Literal["commitment","objection"], owner: str, due: str, quote: str)`; `generate_call(seed: int, minutes: int = 30, asr_noise: float = 0.0, split_quotes: bool = False) -> tuple[list[Segment], list[Planted]]` (filler from fixed templates, 8 commitments and 6 objections, plus 4 distractors such as negated or hypothetical promises; `asr_noise` replaces that fraction of filler words with a seeded confusion list, never inside planted quotes; `split_quotes` cuts each planted sentence across two same-speaker segments 300 ms apart, as Whisper does); CLI `python synth.py --script <seed> --out <dir>` writing `script.md` (the owner's reading script) and `script.json` (`{segments, planted}`); `@dataclass Score(recall_commitments: float, recall_objections: float, ungrounded_shown: int, distractors_shown: int, precision_commitments: float)`; `score_brief(result: dict, planted: list[Planted], segments: list[Segment]) -> Score` (a planted item is recovered when a shown item of the same kind has a quote whose normalised words overlap the planted quote by at least 60 percent; `ungrounded_shown` re-runs `verify_quote` on every shown item against windows of the coalesced transcript; it is a regression guard, while `distractors_shown` measures wrong-but-quoted items).

- [ ] **Step 1: Failing tests:** `generate_call(1)` equals `generate_call(1)` and differs from `generate_call(2)`; 30 minutes yields last `end_ms` between 1,740,000 and 1,860,000; every planted quote is a substring of exactly one segment, and with `split_quotes=True` of exactly one coalesced turn; `asr_noise=0.1` leaves planted quotes intact; scoring a perfect fake result gives recall 1.0 and `ungrounded_shown` 0; a result with one invented quote gives `ungrounded_shown` 1; a shown distractor counts in `distractors_shown`.
- [ ] **Step 2:** `cd minicpm-sidecar && uv run pytest -q ../spikes/call-brief/eval`. Expected: FAIL.
- [ ] **Step 3: Implement** with `random.Random(seed)` only.
- [ ] **Step 4:** Re-run. Expected: PASS.
- [ ] **Step 5: Commit** "Add deterministic synthetic calls and a brief scorer".

### Task 10: Evaluation runner, WER and latency against D7

**Files:** Create `spikes/call-brief/eval/run_eval.py`, `thresholds.py`; Test `spikes/call-brief/eval/test_thresholds.py`.

**Interfaces (Produces):** `RECALL_MIN = 0.70`, `UNGROUNDED_MAX = 0`, `WER_MAX = 0.15`, `LATENCY_MAX_S = 600`; `verdict(report: dict) -> dict[str, bool]` over `report = {capture: {gaps: int, teams_call_ok: bool}, wer: {you: float, them: float}, seeds: [{seed, recall_commitments, ungrounded_shown, distractors_shown}], latency: {total_s: float}}`, returning keys `capture`, `transcription`, `extraction`, `latency` (a missing measurement is False; `run_eval.py` merges into the existing `report.json`). CLI `run_eval.py synth --gateway URL --seeds 1 2 3 --noisy-seed 3 --out .nyx-dev/spike/eval` (the noisy seed uses `asr_noise=0.1, split_quotes=True`) and `run_eval.py audio --gateway URL --folder <capture folder> --script <script.json> [--whisper-model ggml-small-q5_1.bin]` (posts `/api/brief` with `whisper_model`, computes `wer` per track from the job transcript against `script.json`); both exit 1 when `verdict` has a False.

- [ ] **Step 1: Failing tests:** `verdict` with recall 0.70, ungrounded 0, WER 0.15, total 600 s and capture pass is all True; recall 0.69, ungrounded 1, WER 0.16 or total 601 each flip exactly one key; a report without `latency` gives `latency: False`.
- [ ] **Step 2:** `uv run pytest -q ../spikes/call-brief/eval`. Expected: FAIL. **Step 3:** Implement. **Step 4:** Expected: PASS.
- [ ] **Step 5: Synthetic run [integrator].** Gateway on port 18790 as in Task 6 Step 5 (installed Nyx quit from the tray). `uv run python ../spikes/call-brief/eval/run_eval.py synth --gateway http://127.0.0.1:18790 --seeds 1 2 3 --noisy-seed 3 --out ../.nyx-dev/spike/eval`. Expected: per-seed recall, ungrounded 0, extract seconds. While seed 2 runs, send one `/api/chat` request and record its first-token latency against an idle baseline (chat stays responsive).
- [ ] **Step 6: Test call [owner + integrator].** Generate the script with `synth.py --script 7`; the owner holds the Teams call from a second device, reading You lines locally and Them lines on the other device, recorded with the Task 2 page (headphones). Run `run_eval.py audio` with base, then with `--whisper-model ggml-small-q5_1.bin` (job-only download, spec section 7 step 4). Expected: WER per track, `total_s` for the 30-minute call; record both models' numbers.
- [ ] **Step 7: Commit** "Add the spike evaluation runner with the D7 thresholds".

### Task 11: Three sample briefs for the owner

**Files:** Create `spikes/call-brief/eval/sample_briefs.py`; Test `spikes/call-brief/eval/test_thresholds.py` (extend).

**Interfaces:** Consumes `generate_call`, `render_markdown`, the brief routes. Produces `sample_paths(out: Path) -> list[Path]`; CLI `sample_briefs.py --gateway URL --folder <capture folder> --out .nyx-dev/spike/briefs` writing seeds 1 and 3 (noisy, split quotes) and the test call.

- [ ] **Step 1:** Failing test: `[p.name for p in sample_paths(Path("o"))] == ["brief-1.md", "brief-2.md", "brief-3.md"]`. Run `uv run pytest -q ../spikes/call-brief/eval`: FAIL. Implement. Re-run: PASS.
- [ ] **Step 2 [integrator]:** run the CLI against the gateway. Expected: each file has summary, commitments with owner and due, objections, signals, metrics and email, and every item a `>` quote line.
- [ ] **Step 3 [owner]:** mark each brief useful or not, with one line why, in the G6 note.
- [ ] **Step 4: Commit** "Add the sample brief writer for the owner review".

### Task 12: G6 decision note

**Files:** Create `docs/superpowers/specs/spikes/2026-12-17-call-brief-g6.md`.

- [ ] **Step 1:** Write the template: a *Gates* table (D7 threshold, measured, pass) for capture (both tracks audible, no gaps over 30 minutes, Teams call recorded), transcription (WER at most 15 percent, base and small), extraction (recall at least 70 percent per seed, zero ungrounded items shown, `distractors_shown` reported, failed windows, three briefs judged useful) and latency (at most 600 s for a 30-minute call, else idle-time processing measured); *Chat impact* (first-token latency idle versus during a job, preemptions); *Echo* (speakers versus headphones); *Whisper model*; *Decision*: **Go** when all gates pass; **Go with fallback scope** when capture, transcription and latency pass but recall is under 70 percent or fewer than two briefs are useful: 2.0 ships transcript, metrics and grounded commitments only (spec R4); **No-go** when capture or transcription fails; *Open risks* (C5 employer policy, C1 one "Them").
- [ ] **Step 2:** Fill it from `report.json` and the owner's review; call the advisor with the branch state; present to the owner.
- [ ] **Step 3: Commit** "Record the G6 call-brief decision".

---

## Outline: 2.0 product work if G6 is go (expanded after G6)

- **Detection:** `src/nyx-meeting-detect.js` on the koffi pattern of `src/win-fullscreen-detect.js` (`GetForegroundWindow`, `GetWindowThreadProcessId`, `QueryFullProcessImageNameW`), polling only while the pet is visible; Teams and Zoho Meeting by process or title.
- **Offer:** the pet offers "Take notes?" once per meeting; nothing records before the click; first-run employer-policy reminder (C5).
- **Consent modes:** Local-only (default), Announced (confirmation logged), Redacted (names and numbers hashed, only actions kept); consent log per call.
- **Storage:** per-call DPAPI files `<userData>/nyx-calls/<id>.dat` via `createVault(dir, safeStorage, windows, { file, prefix: "encrypted:call:v1:", limit })`; audio deleted after transcription by default (setting).
- **Brief viewer:** surface `brief` (C4) in Workspace mode; one pet notification when ready.
- **Commitments to tasks:** "Add to tasks" through the `tasks` domain with `source: "brief"`.

## Requests to the integrator

1. **server.py (at the 2.0 merge; the spike branch carries it):** in `build_app` after `whisper = WhisperServer(...)`, add `gate = ChatGate()`, `app.add_middleware(ChatGateMiddleware, gate=gate, paths=GATED_PATHS)` and `register_brief(app, server=server, gate=gate, model_root=whisper_root)`. No handler changes.
2. **C11 `tasks.add` source.** Extend to `add({ text, due?, source?: "manual"|"brief" })`; C6 `Task.source` already allows `"brief"`. Needed for 2.0 only.
3. **Per-call vault cap.** At 2.0, per-call files use P0's `createVault` `opts.limit` (suggest 2,000,000 characters); the default 128,000 is too small for a 30-minute transcript plus brief.
4. **build/gateway.spec at 2.0:** add the new `gateway.brief*`, `chat_gate`, `transcribe_long`, `audio_trim`, `lowprio` modules to `hidden` if imported lazily.
