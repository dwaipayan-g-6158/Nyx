# Nyx performance baseline and proposed budgets (2026-12-17)

Status: template. The runtime rows are filled once someone has run dev Nyx on the owner PC (Phase 0 task 9 steps 2 and 3); the bundle rows are measured. The owner approves the numbers once, at the end of Phase 0 (spec D8). Machine-readable copy: `perf-budget.json` beside this file.

## How to measure

Dev Nyx only, through `nyx-dev` (isolated profile). `nyx-perf.ps1` never starts Nyx; with none running it exits 2 and says so.

1. `nyx-dev start` (no extra surfaces). Wait 60 s, then `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Label baseline-idle`. Writes `.nyx-dev/perf/baseline-idle.json`.
2. Restart with `-AppArgs '--nyx-open=hello'`, wait 60 s, run `-Label hello-open`. Close the window, wait 4 minutes, run `-Label hello-closed` (idle destruction should bring RAM back near baseline).
3. Startup: seconds from `nyx-dev start` to a 200 from `http://127.0.0.1:18765/api/health`.
4. Bundle: `npm --prefix clawd-on-desk run build:ui`, then `scripts/nyx-perf.ps1 -Bundle` (needs no running Nyx; exit 1 when over budget).

`rssMb` is the summed working set of the pet's Electron processes, the gateway, llama-server and whisper-server. It counts pages shared between Electron processes once per process, so it reads higher than Task Manager's private working set. `cpuPct` is a percentage of one core. `electronRssMb` and `electronCpuPct` cover the pet's Electron processes only.

## Baseline (owner PC)

| Label | Median RSS total (MB) | Median CPU total (%) | Electron RSS (MB) | Electron CPU (%) | Startup (s) |
|---|---|---|---|---|---|
| baseline-idle | TBD | TBD | TBD | TBD | TBD |
| hello-open | TBD | TBD | TBD | TBD | n/a |
| hello-closed | TBD | TBD | TBD | TBD | n/a |

RAM cost of one open window = hello-open minus baseline-idle (reported as measured, no limit proposed yet). Check that hello-closed is within a few tens of MB of baseline-idle.

## UI bundle (measured 2026-12-17, gzip KB, 1 KB = 1024 bytes)

| File | Role | Raw KB | Gzip KB |
|---|---|---|---|
| host-*.js | host | 243.1 | 77.8 |
| host-*.css | host | 21.7 | 4.4 |
| Hello-*.js | surface chunk | 6.6 | 2.8 |

Host total 82.2 KB gzip against the 300 KB budget; the largest surface chunk is 2.8 KB against 120 KB.

## Proposed budgets

| Budget | Limit | Checked by |
|---|---|---|
| Idle CPU | at most 20 percent above baseline-idle (spec D8) | `nyx-perf.ps1` median `cpuPct` |
| Startup | at most 1 second slower than baseline | `/api/health` timing |
| Idle RAM, all Nyx processes | 900 MB | `nyx-perf.ps1` median `rssMb` |
| Pet idle CPU | under 3 percent of one core | `nyx-perf.ps1` median `electronCpuPct` |
| First chat paint | under 600 ms | chat tests (plan A1) |
| Command palette cold open | under 300 ms | palette gate (plan A3 task 8) |
| UI bundle, host entry | under 300 KB gzip | `nyx-perf.ps1 -Bundle` |
| UI bundle, any surface chunk | under 120 KB gzip | `nyx-perf.ps1 -Bundle` |
| Surface windows | created on demand, destroyed after the idle timeout | hello-closed vs baseline-idle |

The 900 MB, 3 percent, 600 ms, 300 ms, 300 KB and 120 KB figures are proposals, not measurements. The resident model file (MiniCPM5-1B-Q8_0.gguf) is 1.07 GiB, so the 900 MB total may be below the real baseline if its pages stay in the working set; compare it with baseline-idle before the owner signs off.
