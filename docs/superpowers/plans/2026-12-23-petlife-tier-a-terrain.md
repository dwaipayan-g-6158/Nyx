# Petlife tier A: never stuck, never in the way (implementation plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Nyx pet life read the windows live during every leg, rescue the pet when its surface leaves, refuse impossible jumps, keep clear of the cursor, recover from stuck states, and prove it with a 24 h simulated soak.

**Architecture:** Keep the engine (`src/nyx-pet-life.js`: legs, tokens, glide loop, brain tick). Add a terrain tracker to `src/nyx-pet-world.js`, pure rescue and cursor helpers in a new `src/nyx-pet-rescue.js`, and a throttled live terrain read, a rescue path, a home follower and a watchdog inside the engine. All new engine behaviour is reached through the existing `deps` object, so the fake world in the tests drives it.

**Tech Stack:** Electron main process JS (CommonJS), koffi (Win32 window rects), Node built-in test runner (`node --test`).

**Spec:** docs/superpowers/specs/2026-12-23-petlife-design.md (tier A). Source requirements: docs/PET-PRD-003 — PETLIFE.md.

## Global Constraints
- Window rects are the only terrain input: no titles, no process names. A window handle is read as a number.
- Windows x64 only; one Electron window moved by setTimeout at 16 ms; no new thread, process or timer outside the engine's brain tick and glide loop.
- Busy (typing, a call, fullscreen, agent work) keeps the pet still: no trip, rescue-by-choice, misstep or play; the only motion is the quiet walk home it already makes.
- Existing reach constants stay: JUMP_REACH_X 700 px, JUMP_REACH_Y 520 px. Stable = rect unchanged for 200 ms. Grace for a moving window 1.2 s. Terrain poll 250 ms (4 Hz); at-home check 1 s; look-at-refused-target at most 3 s.
- Watchdog: 5 s without progress; ladder is replan, hop in place, quiet glide home, placement at home.
- Home stays where the owner last dropped it, except a home on a window ledge follows that window's rescue.
- New Nyx code goes in `src/nyx-*.js`; settings go through the controller (none needed in tier A). Commit messages are plain imperative sentences with no type prefix and no Claude trailer. Work in `C:\LABS\ONGOING\Nyx\clawd-on-desk`; run tests there with `node --test test/<file>`.

## Review Focus
1. No window ids or no windows at all (probe off, koffi missing): behaves as today, floors only. Test in Task 4.
2. Work-area list shrinks to one or empty mid-trip (monitor unplugged): no throw, trip ends, pet walks home. Task 8.
3. Probe returns a non-finite, zero or negative rect: ignored, never a ledge. Task 1.
4. Cursor sits on home: the walk home still happens, and trips yield without looping. Task 5.
5. A window that flaps every 100 ms under the pet, or busy starting mid-rescue: one rescue in flight, no NaN, pet ends home. Tasks 4 and 9.
6. `getCursor` throws or returns null: no avoidance, no crash. Task 5.

---

### Task 1: Terrain model (ids, stability, bad rects)
**Files:** Modify `src/nyx-pet-world.js`; Test `test/nyx-pet-life.test.js`.
**Interfaces:**
- Produces: probe `list()` returns `{ x, y, width, height, id }[]` (`id`: `Number(koffi.address(hwnd))`, or `null` when unreadable). `createTerrainTracker({ stableMs = 200 }) -> { observe(windows, nowMs) -> windows[] }` where each returned window gains `stable: boolean`. `computeLedges` window ledges gain `windowId` (`win.id ?? null`) and `stable` (`win.stable !== false`).
- [ ] **Step 1: Failing tests** in `test/nyx-pet-life.test.js`: "createTerrainTracker marks a rect stable only after it was unchanged for 200 ms" (observe at t=0 → `stable` false for a new id; same rect at t=199 → false; at t=200 → true; a changed rect at t=300 → false again; an entry with `id: null` is always stable); "computeLedges carries windowId and stable onto window ledges" (floor ledges have neither true window id nor `stable: false`); "computeLedges ignores a window whose rect is not finite or has no area".
- [ ] **Step 2:** Run `node --test test/nyx-pet-life.test.js`; expect the three new tests to fail.
- [ ] **Step 3:** Implement the tracker (Map of id → `{ sig, changedAt }`, drop ids not seen) and the two ledge fields; filter non-finite and non-positive-size windows in `computeLedges`. In `createWindowRectProbe.list()` add `id` beside the rect (try/catch around `koffi.address`, `null` on failure); keep the DIP conversion applied to the rect only.
- [ ] **Step 4:** Run the file; expect all pass. Then run the probe in Electron: copy the idea of `bench-main.js` (a scratch script under the session scratchpad that calls `createWindowRectProbe().list()` in `app.whenReady`, with a temp userData path and `ELECTRON_RUN_AS_NODE` unset) and confirm every entry prints a finite numeric `id`; this is the only check of the koffi path.
- [ ] **Step 5:** Commit "Give each window rect an id and a stable flag so pet life can tell a moving window from a settled one".

### Task 2: Rescue and cursor helpers (pure)
**Files:** Create `src/nyx-pet-rescue.js`, `test/nyx-pet-rescue.test.js`.
**Interfaces:**
- Produces: `CURSOR_PLAN_MARGIN_PX = 120`, `CURSOR_YIELD_MARGIN_PX = 90`; `nearCursor(feet, halfWidth, height, cursor, margin) -> boolean` (visible box `x±halfWidth, y-height..y` within `margin` of the point; `false` when `cursor` is null or non-finite); `pickRescue({ feet, ledges, halfWidth, height, cursor, reachX = 700, reachY = 520 }) -> { kind: "hop" | "fall", to: {x, y}, ledge } | null`.
- [ ] **Step 1: Failing tests:** "nearCursor is false without a cursor and true inside the margin"; "pickRescue prefers the nearest stable ledge within reach"; "pickRescue never picks an unstable or out-of-reach ledge"; "pickRescue falls straight down when the ledge below spans the feet" (`kind: "fall"`, same x); "pickRescue skips ledges near the cursor but uses the farthest one when all are near"; "pickRescue returns null when nothing is in reach"; landing `x` is clamped to `[left + halfWidth, right - halfWidth]`.
- [ ] **Step 2:** Run `node --test test/nyx-pet-rescue.test.js`; expect fail (module missing).
- [ ] **Step 3:** Implement per the signatures. Candidates: `ledge.stable !== false`, `|ledge.y - feet.y| <= reachY` going up and any drop that is on screen, horizontal gap to its span `<= reachX`. Rank by distance from `feet` to the landing point.
- [ ] **Step 4:** Run; expect pass. **Step 5:** Commit "Add the pure rescue picker and cursor test for pet life".

### Task 3: Shared fake world for the engine tests
**Files:** Create `test/helpers/nyx-pet-life-world.js`; Modify `test/nyx-pet-life.test.js`.
**Interfaces:** Produces `module.exports = { fakeWorld, seq, WA, CODEX_THEME }` — the existing helpers moved unchanged, plus: `fakeWorld` prunes dead timers on every `advance` iteration, and `world.windows` (array, default `[]`) backs the default `listWindows`.
- [ ] **Step 1:** Move `fakeWorld`, `seq`, `WA` and `CODEX_THEME` out of the test file; import them back.
- [ ] **Step 2:** Run `node --test test/nyx-pet-life.test.js`; expect the same pass count as before (record it). **Step 3:** Commit "Move the pet life fake world to a shared test helper and prune its dead timers".

### Task 4: Live terrain, rescue, grace and refusal in the engine
**Files:** Modify `src/nyx-pet-life.js`; Test `test/nyx-pet-life.test.js`.
**Interfaces:**
- Consumes: Tasks 1–3. New optional deps: `getCursor() -> {x, y} | null` (used from Task 5), `hrNow() -> number` (default `performance.now`).
- Produces: `createPetLife(...).stats() -> { rescues, refusals, ladder: [n1, n2, n3, n4], polls, pollMsP95 }`; internal `readTerrain(f, force) -> ledges` (throttled to 250 ms, runs `listWindows` through one `createTerrainTracker` and `computeLedges`); `token.onWindow`, `token.terrain` (`"lost" | "unstable"`); `handleTerrainLoss(token, f)`.
- [ ] **Step 1: Failing tests** (use `fakeWorld`, `world.windows`): "a window closed under a walking pet makes it hop or fall to a ledge and walk home" (assert the bounds end at home, `stats().rescues === 1`, and no `moveWindow` toward the old ledge's `y` after the loss); "a window that moves under a walking pet is held for the grace period and, still moving, the pet steps off"; "a window that settles inside the grace period ends the trip without a rescue"; "a jump to a ledge whose window vanished before take-off becomes a look and the trip ends at home" (`stats().refusals === 1`, no jump art shown); "a trip planned with no window ids behaves as before" (Review Focus 1: `listWindows: () => []`); "a window flapping every 100 ms causes one rescue, not several" (Review Focus 5).
- [ ] **Step 2:** Run; expect the new tests fail.
- [ ] **Step 3:** Implement. (a) `readTerrain` caches for 250 ms; `ledges(f)` and the sit check use it. (b) A `groundOk(token, f)` guard joins `tripGuard` in walk, run and sit legs while `token.onWindow` (set from `ledgeAt` at leg start, and from `leg.ledge.kind` after a jump or fall lands); it sets `token.terrain`. (c) Replace the sit-only `token.fallTo` flow: when `runLeg` fails with `token.terrain`, `startTrip` calls `handleTerrainLoss` (hold up to 1.2 s while `"unstable"`; then recheck; supported and stable → end trip; else `pickRescue` → show `jump` or `fall`, glide with an arc or gravity, `stats.rescues++`) and then breaks out of the leg loop so `goHome` runs (later legs were planned on old ledges). (d) Before a jump leg's glide, re-read terrain (force) and check the target ledge still exists and is stable (match `windowId`, else the span at `leg.to.x`); if not, `lookToward` + `wait(token, 1500)`, `stats.refusals++`, end trip. (e) After a jump or fall glide, verify support at the landing; if absent, `handleTerrainLoss`. (f) One rescue at a time: a `rescuing` flag on the token.
- [ ] **Step 4:** Run the whole file; fix any older test that assumed the trip continued after a fall (it must now expect the walk home). Expect all pass. **Step 5:** Commit "Read the windows live during every leg, hop or fall to safety when the surface leaves and look instead of jumping at a vanished window".

### Task 5: Keep clear of the cursor
**Files:** Modify `src/nyx-pet-life.js`, `src/main.js` (the `createPetLife` deps block); Test `test/nyx-pet-life.test.js`.
**Interfaces:** Consumes `nearCursor`, `getCursor`. Produces `planTrip({ ..., cursor = null })`; `calmGuard()` (enabled, canAnimate, not busy) separate from `tripGuard()` (calmGuard plus not `nearCursor` at `CURSOR_YIELD_MARGIN_PX`).
- [ ] **Step 1: Failing tests:** "planTrip never plans a leg whose landing is within the margin of the cursor" (cursor on the only stroll target → legs are just `home`); "a trip ends and the pet walks home when the cursor comes near it, with walking art"; "a cursor on home does not stop the walk home and does not restart a trip loop" (Review Focus 4: after arrival no new trip for `tripMinMs`); "getCursor that throws or returns null means no avoidance" (Review Focus 6).
- [ ] **Step 2:** Run; expect fail. **Step 3:** Implement: `blocked(at)` in `planTrip` skips a leg whose landing is near the cursor; `goHome` uses `calmGuard` for its `animate` flag; `call("getCursor")` wrapped by the existing `call`. In `main.js` add `getCursor: () => screen.getCursorScreenPoint()` to the life deps.
- [ ] **Step 4:** Run the file; expect pass. **Step 5:** Commit "Keep the pet's trips and hops away from the cursor and send it home when the cursor closes in".

### Task 6: A home on a window follows its window
**Files:** Modify `src/nyx-pet-life.js`; Test `test/nyx-pet-life.test.js`.
**Interfaces:** Produces internal `homeWindow` (`null | { windowId, rect }`), re-evaluated after `onDragEnd`, `syncHome` and a rescue.
- [ ] **Step 1: Failing tests:** "a pet resting on a window it was dropped on drops to the ledge below when that window closes, and that spot becomes home"; "while busy it does not move, and rescues itself when busy ends"; "a home on the floor or in mid-air is never checked" (assert `listWindows` call count stays 0 while at home); "the check runs at most once a second".
- [ ] **Step 2:** Run; expect fail. **Step 3:** In `brain()`, when `atHome()`, no trip or homing and the gate is open, every 1000 ms: if `homeWindow` is `undefined` (pending) compute it from `ledgeAt`; if set and no stable ledge at the feet and level is not busy → `handleTerrainLoss`-style rescue as a one-leg token, then `setHome(windowForFeet(...))` and re-evaluate. An unstable ledge waits up to the 1.2 s grace first.
- [ ] **Step 4:** Run; expect pass. **Step 5:** Commit "Let a pet resting on a window follow that window's rescue and keep its new spot as home".

### Task 7: Watchdog ladder, counters and probe-cost degrade
**Files:** Modify `src/nyx-pet-life.js`; Test `test/nyx-pet-life.test.js`.
**Interfaces:** Produces `escalate(reason)` stepping `ladderStep` 1..4, reset when home is reached; `stats().ladder`; poll interval `pollMs` 250 → 500 when the probe's p95 (last 64 reads by `hrNow`) passes 3 ms, back at 1.5 ms.
- [ ] **Step 1: Failing tests:** "no progress toward the goal for 5 s climbs the ladder one rung per 5 s and ends at home" (a `moveWindow` that ignores every move except the 4th rung); "a non-finite or off-screen position goes straight to a rung and the pet ends home"; "the ladder resets after reaching home"; "a probe slower than 3 ms p95 halves the poll rate, a fast one restores it" (inject `hrNow`); "every rung logs a line with the reason".
- [ ] **Step 2:** Run; expect fail. **Step 3:** In `moveWindow` record `{x,y,at}`; the brain compares `getBounds()` to the glide goal while `moving` (progress = distance not shrinking by 8 px) and checks finite, on-screen bounds. Rung 1 cancel and walk home with art; 2 a 30 px, 400 ms hop in place then walk home; 3 quiet glide home; 4 `moveWindow` straight to home with the pet size. Count in `stats()`; log each step.
- [ ] **Step 4:** Run; expect pass. **Step 5:** Commit "Add a watchdog that walks a stuck pet home and a poll rate that backs off when reading windows is slow".

### Task 8: Display change, sleep and wake end the trip
**Files:** Modify `src/nyx-pet-life.js`, `src/main.js`; Test `test/nyx-pet-life.test.js`.
**Interfaces:** Produces `onDisplaysChanged()` (now also ends a trip), `onSuspend()`, `onResume()`.
- [ ] **Step 1: Failing tests:** "a display change mid-trip ends the trip and the pet is home afterwards"; "a monitor removed mid-trip (work areas shrink to one) does not throw and the pet ends home" (Review Focus 2); "suspend then resume cancels a trip and delays the next one by quietMs".
- [ ] **Step 2:** Run; expect fail. **Step 3:** Implement (cancel the trip token, clear the terrain cache and `homeWindow`, `nextTripAt = now + quietMs`). In `main.js`, inside the existing `app.whenReady` block, wire `powerMonitor.on("suspend", ...)` and `("resume", ...)` to the life object in `try/catch`.
- [ ] **Step 4:** Run; expect pass. **Step 5:** Commit "End a pet trip on a display change, sleep or wake so it comes home on the new screens".

### Task 9: The 24 h soak
**Files:** Create `test/nyx-pet-life-soak.test.js`.
- [ ] **Step 1:** Write "pet life survives 24 simulated hours of window churn" with `fakeWorld`, a seeded PRNG (mulberry32) and `liveliness: hyper`. Every 2–7 s a random window opens, closes, moves or resizes; random busy spells (typing 20 s–5 min); display count 1↔2 changes; suspend/resume every few hours; a cursor that wanders. Advance in 250 ms steps. Assertions each step: bounds finite; bounds inside the union of work areas plus one pet size; while busy for more than 2 s the pet's distance to home never grows. At the end after 60 s of calm it is at home, and `stats().ladder[3] === 0`. Also assert the run finishes (no step stalls).
- [ ] **Step 2:** Run `node --test test/nyx-pet-life-soak.test.js`; time it. If it takes over 30 s, lower the span to the largest whole number of hours under 30 s and say that number in the changelog entry and the final report; do not claim 24 h.
- [ ] **Step 3:** Fix whatever the soak finds in the engine (a real finding, not a loosened assertion). **Step 4:** Commit "Add a simulated 24 hour soak of pet life with window churn, busy spells and display changes".

### Task 10: Changelog, the full loop, and the real app
**Files:** Modify `CHANGELOG.md` (under `## [Unreleased]`, an Added and a Fixed entry in the file's plain voice).
- [ ] **Step 1:** Write the entries: a pet no longer walks on air after a window closes or moves; it hops or falls to safety; it looks instead of jumping at a vanished window; it keeps clear of the cursor; a stuck pet walks home. State what was and was not run.
- [ ] **Step 2:** Run `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 test` from the repo root; expect every gate green. Record exact failures if any.
- [ ] **Step 3:** `nyx-dev smoke`; expect both smokes pass.
- [ ] **Step 4:** `nyx-dev start -DebugPort 9333` (if it refuses because the installed Nyx runs, skip and report that). From a scratchpad Electron script open a plain coloured window (own windows only), let the pet perch on it, close it, and read the dev log for `pet life: rescue`. Stop only the processes this session started, by id. If the tripwire banner appears, stop and show the owner its list.
- [ ] **Step 5:** Commit the changelog; run `nyx-dev ci`; on green, fast-forward `main` from the branch (never force-push). If red, fix and rerun.
