# Nyx 2.0 program ledger

Updated by the integrator at every step. Newest last.

- 2026-12-17 Design and master plan approved by the owner; six team plans written.
- 2026-12-17 Phase 0 (G0) done: dev flags and capture harness, store v3, nyx-ui workspace (shadcn), window host and guarded IPC, tokens, CI builds ui-dist and checks it in the installer, perf sampler. CI green (unit tests and Windows installer). main fast-forwarded to 3675021. Smokes (voice loop, vault migrate/restart/clear) pass. Isolation check passed.
- Baseline (dev profile, idle): 1843 MB total (llama-server 1047, Electron 732, gateway 65); 6.09 percent of one core. Budgets in docs/superpowers/specs/perf-budget.json.
- Branch for the rest: feat/nyx-1-0 (off main). Agents never commit; the integrator commits by path.

- 2026-12-17 (usage limit reached; work stopped mid-wave) STATE FOR RESUMING:
  - Committed on feat/nyx-1-0 (not pushed, main is still at the Phase 0 commit 3675021): shared seams; new chat, settings, onboarding, palette, radial, memory manager, drop card and gallery surfaces; host side (profiles, personality, mood engine, tasks and memory domains, pet input, drop routing, Petdex backend, new chat host, main.js wiring); QA infrastructure; call-brief capture spike, gateway pipeline, evaluation harness and the G6 decision note. At the last full run: host 5106 pass / 0 fail, nyx-ui 614 pass, typecheck and build clean.
  - UNCOMMITTED in the working tree (finished by agents, tests passed when each reported): integrator batch 3 (settings shortcut recording, reset, openExternal, minimize, openSurface section), batch 4 (call prefs, call and brief surfaces, partition, NYX_CALLS_DIR), D tasks 2 to 4 (surface smoke, axe tests, real-window a11y).
  - UNFINISHED agents that may have left partial files: A1 parity and voice smoke rewrite; C2 call-brief product (host modules, viewer surface, settings section). Run npm test, npm --prefix nyx-ui test and typecheck before committing anything.
  - NOT DONE: real-app verification of the new surfaces in Electron (nyx-dev smoke with the new smokes, palette latency, perf gate, startup baseline), flipping nyxUiChat to default on, docs (README, USER-GUIDE, CHANGELOG, gates), version bump to 2.0.0, push, CI, /nyx-release 2.0.0. No installer has been built from this branch. The old chat is still the default.
  - Owner-only checks still open: 30-minute capture continuity run, a real Teams or Zoho test call, reading the four sample briefs.
