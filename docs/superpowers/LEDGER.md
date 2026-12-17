# Nyx 2.0 program ledger

Updated by the integrator at every step. Newest last.

- 2026-12-17 Design and master plan approved by the owner; six team plans written.
- 2026-12-17 Phase 0 (G0) done: dev flags and capture harness, store v3, nyx-ui workspace (shadcn), window host and guarded IPC, tokens, CI builds ui-dist and checks it in the installer, perf sampler. CI green (unit tests and Windows installer). main fast-forwarded to 3675021. Smokes (voice loop, vault migrate/restart/clear) pass. Isolation check passed.
- Baseline (dev profile, idle): 1843 MB total (llama-server 1047, Electron 732, gateway 65); 6.09 percent of one core. Budgets in docs/superpowers/specs/perf-budget.json.
- Branch for the rest: feat/nyx-1-0 (off main). Agents never commit; the integrator commits by path.
- 2026-12-17 Nyx 2.0.0 candidate on feat/nyx-1-0 (all waves merged, CI green on 0ef10e8, then two real-app fixes). Checked in the real app on the isolated dev profile (nyx-dev, isolation check passed after every run):
  - Gates: host 5260 and nyx-ui 791 tests pass, gateway 187 pass (5 skip), typecheck and build clean, nyx-dev smoke all green (new and classic voice smoke, vault, 0.19.2 upgrade fixture, all 11 surface smokes, missing-bundle page), perf gate PASS (idle 1875 MB vs 1843 baseline, window open +88 MB, startup 7.7 s, host bundle 108 KB gzip).
  - New chat is now the default (nyxUiChat true); a chat round trip on the real 1B model answered in 4 s. Palette was 410 ms cold, so it is kept warm (7 ms warm opens).
  - A synthetic call (Windows text-to-speech fed to the call window as fake capture streams, 55 s, two tracks) ran through capture, WAV files, Whisper base, the host job, the encrypted store and the viewer: 4 of 4 commitments, a follow-up email, audio deleted afterwards, delete-all works. It found two bugs, both fixed: Whisper cut sentences and the interleaved tracks truncated 2 of 4 commitments (sentences are now re-joined per speaker before merging), and the call window never shrank to the pill because Windows ignores setSize on a non-resizable window (now unlocked for the resize).
  - Never run on a real Teams or Zoho Meeting call, with real voices or accents, or for 30 minutes; window titles for call detection are assumed. The Nyx pet art is a stand-in and not shipped (Cyber Cat is the default).
