# Nyx 2.0 program ledger

Updated by the integrator at every step. Newest last.

- 2026-12-17 Design and master plan approved by the owner; six team plans written.
- 2026-12-17 Phase 0 (G0) done: dev flags and capture harness, store v3, nyx-ui workspace (shadcn), window host and guarded IPC, tokens, CI builds ui-dist and checks it in the installer, perf sampler. CI green (unit tests and Windows installer). main fast-forwarded to 3675021. Smokes (voice loop, vault migrate/restart/clear) pass. Isolation check passed.
- Baseline (dev profile, idle): 1843 MB total (llama-server 1047, Electron 732, gateway 65); 6.09 percent of one core. Budgets in docs/superpowers/specs/perf-budget.json.
- Branch for the rest: feat/nyx-1-0 (off main). Agents never commit; the integrator commits by path.
