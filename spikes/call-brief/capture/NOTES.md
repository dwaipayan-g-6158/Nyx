# Call capture spike: notes (2026-12-17)

Standalone Electron page that records You (mic) and Them (system loopback) into two 16 kHz mono PCM16 WAVs.
Not product code; nothing under clawd-on-desk/ changed.

## What was verified

Sources: Context7 `/electron/electron` (docs served for v41.10.7 and main) plus the installed Electron **41.0.2**
(`clawd-on-desk/node_modules/electron`), checked by running it.

| Claim | Docs (Context7) | Installed 41.0.2 (measured) |
|---|---|---|
| `session.setDisplayMediaRequestHandler((request, callback) => ...)`, `request.userGesture` | yes | yes: `userGesture` was true for a real click that went page -> IPC -> `getDisplayMedia` |
| `callback({ video, audio: "loopback" })` captures system audio on Windows; `loopbackWithMute` mutes the speakers (unused) | yes | works: a marker played through the speakers came back in `them.wav` |
| `callback(null)` denies | only in the main-branch docs text (the v41.10.7 text does not mention it); the installed `electron.d.ts` types the callback as `(streams: Streams) => void` | works but is untyped: `getDisplayMedia` rejects with `AbortError: Invalid capture constraints`. `callback({})` throws "Video was requested, but no video stream was provided" |
| Video is required with loopback audio | implied | the page asks for video and stops that track at once; audio kept running |

Things the docs do not say, measured here:

1. **The loopback track defaults to AGC, echo cancellation and noise suppression all on.** A 0.1-amplitude marker came back at 0.33 peak.
   The page now asks `getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })`;
   the marker then came back at 0.102 (played 0.1) with every pip intact. The loopback is stereo, 48 kHz; the worklet down-mixes to mono.
2. **`getDisplayMedia` asks the permission handler for `media` with empty `mediaTypes`**; `getUserMedia` asks with `["audio"]`.
   Denying `media` outright breaks loopback, so loopback-only mode refuses only requests that list media types.
3. **`--use-fake-device-for-media-stream` also replaces the loopback stream** (both tracks came back as the fed file, same codes,
   loopback reported 44.1 kHz). A file-fed fake mic therefore proves the page, writers and consent log, not the loopback.
   Real loopback tests use `--loopback-only` (no microphone at all, `media` requests with types are refused, no You track).
4. Before Start, both `getDisplayMedia` and `getUserMedia` (even with a user gesture) are refused by the permission handler and no
   capture folder appears. After Stop the indicator is gone and a second Start is refused.

## Short runs (tools/cdp-drive.js, 13 s each, real mouse clicks over DevTools; about seven launches in all)

- Fake mic file, page plumbing: both tracks written, `seqGaps: []`, `rmsDb` about -18 on both, consent.json complete (mic echoCancellation true, device labels, settings).
- Loopback only, generated marker played with `System.Media.SoundPlayer` at 0.1 amplitude, two clean runs (AGC on, then off): `pips.count: 10, gaps: [], codeErrors: 0`,
  `seqGaps: []`, onsets exactly 1000 ms apart.
- Two later loopback-only runs were **not clean and not explained**. They contained an unidentified system sound (peak about 0.25, an identical burst
  pattern every 3.75 s) and the marker came back far quieter than before (about 0.005 to 0.02 against 0.10), so only a few pips decoded; the analyser
  reported gaps and code errors. The source is unknown: it could have been an alert or ring (Windows can duck other audio during one). Those files were
  never played back, only measured, and were deleted. Do not repeat loopback tests while the PC may play alerts or a call.
- The red "Recording" bar was read in screenshots (idle, recording at 3 s, stopped). The window title carried the `REC - ` prefix at three samples during a
  recording (read from the process's MainWindowTitle). The overlay icon is set in code but was not observed, and the title after Stop was not sampled.
- `run.ps1` was started once without clicking Start: the window opened with the plain title, `[capture] userData ...\.nyx-dev\spike-profile` was printed, the
  profile folder was created and no capture folder appeared. It returns at once (a GUI app): close the window to quit. It clears `ELECTRON_RUN_AS_NODE` itself.

## Not proven

- The real microphone was never recorded: echo of the speakers into the mic, speakers versus headphones, AEC on a real mic.
- The 30-minute continuity run (see below). Also not run: a real Teams or Zoho Meeting call.
- Chromium's own device-switch handling when headphones are plugged in or the default output changes during a call.

## 30-minute continuity run (owner)

```powershell
cd C:\LABS\ONGOING\Nyx
node spikes/call-brief/capture/make-marker-wav.js .nyx-dev/spike/marker-30m.wav 1800
powershell -NoProfile -ExecutionPolicy Bypass -File spikes\call-brief\capture\run.ps1
# click "Start recording", play marker-30m.wav in Windows Media Player at normal volume, click Stop after it ends
node spikes/call-brief/capture/analyze.js .nyx-dev/spike/capture/<folder> --marker
```

Quit Nyx and anything that makes sound first (Nyx speaks); silence notifications, calls and alarms. An alert or ring during the run attenuates the marker and fails it. Pass: `them.pips.count: 1800`, `gaps: []`, `codeErrors: 0`, both tracks `seqGaps: []`,
exit code 0. Repeat once with speakers and once with headphones and note `you.rmsDb` (mic echo of the marker). Delete the WAVs afterwards.

The analyser was checked on a generated 30-minute marker: clean file 1800 pips in 0.2 s; with a planted 400 ms cut, a lost pip and a repeated second
it reported both timing gaps (600 ms and 1930 ms) and two code errors, exit 1.

## Files

- `wav-writer.js`, `recorder-state.js`, `continuity.js`, `consent-log.js`: pure modules (`node --test`, 38 tests).
- `main.js`, `preload.js`, `index.html`, `style.css`, `renderer.js`, `recorder-worklet.js`: the page. Recorder state lives in main; the renderer sends the click's `type` and `isTrusted`.
  The worklet posts Float32 batches (`seq` = AudioContext frame of the batch's first frame); main converts with `floatToPcm16` and writes.
- `analyze.js`, `make-marker-wav.js`, `run.ps1`; `tools/cdp-drive.js` and `tools/play-wav.ps1` for the headless short run.
