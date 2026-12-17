# Palette open latency (plan A3 Task 8 gate)

Measured in the real app (dev profile, `node scripts/nyx-palette-latency.cjs --port 9333 --runs 10`, Core Ultra 5 235, Electron 41).

| Mode | Open time |
|---|---|
| Transient window (destroyed on close) | 406 to 429 ms every time, median 410 ms. Budget is 300 ms. |
| Kept alive (hidden on close) | first open 406 ms, then 5 to 8 ms |

Decision: `PALETTE_KEEP_ALIVE = true` in `src/nyx-ui-palette.js`, and the palette's `idleCloseMs` is 1800000 (30 minutes) in `src/nyx-ui-surfaces.js`.
After 30 idle minutes the host destroys the hidden window, so the next open is cold once (about 0.4 s) and warm again after that.
Cost: one hidden renderer stays resident while Nyx is in use. The perf gate (`scripts/nyx-perf.ps1 -Compare`) covers it through the idle RSS budget.
