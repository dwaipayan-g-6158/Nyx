# Petlife tier B: feels alive (implementation plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the pet life body language that works on any pet: squash before and after a jump, a lean when it stops from a run, four gaits, rare missteps, a walk to the seam between monitors, trips that have a purpose, and (setting, off by default) riding a dragged window.

**Architecture:** A one-way effects channel (`pet:fx`) from the engine to the render window: the engine sends a small payload, a renderer module (`src/nyx-pet-fx.js`) plays it with the Web Animations API on `#pet-container` through `scale`, `opacity` and a `--nyx-lean` property composed beside the existing `--nyx-tilt`. The engine (`src/nyx-pet-life.js`) gains gaits, purposes, the seam walk, missteps and the ride branch as plain code in the existing legs and brain; every new dependency is optional so the existing fake world keeps working.

**Tech Stack:** Electron (main and renderer JS, CommonJS), Web Animations API, Node built-in test runner (`node --test`).

**Spec:** docs/superpowers/specs/2026-12-23-petlife-design.md (tier B). Source requirements: docs/PET-PRD-003 — PETLIFE.md. Tier A is merged: terrain tracker, rescue, watchdog, soak.

## Global Constraints
- Every effect works on any pet: squash, lean and fade need no art. A move that needs art a pet lacks degrades to the art it has (`resolveMotionFile` falls back), never to nothing visible. No cat cues (no ears, tail, "mrrp").
- Busy (typing, a call, fullscreen, agent work) keeps the pet still: no trip, misstep, ride or effect except the quiet walk home. Reduced motion (`nyxReducedMotion`): no squash, lean, topple, misstep or fade, no waiting for an effect.
- Calm liveliness: no missteps. Missteps: 3 % chance on a window-edge walk, at most 1 per 10 min and 2 per hour, back on its feet within 1.4 s.
- Effects ride one IPC channel (`pet:fx`), one payload per effect, never per frame. Nothing resident is added: no new timer outside the engine's brain tick, glide loop and wait; the renderer module only animates on a payload.
- Riding a dragged window is a setting, default off (`nyxPetRideWindows`), written through the settings controller. While riding, windows are read forced at most every 33 ms; the pet steps off if the window resizes. No new native API.
- Planning stays free of new random draws for purposes and gaits (rotation and rules, not draws) so existing seeded tests keep their sequence; the engine's random is used only for the misstep roll and the walk/stroll choices it already makes.
- New Nyx code goes in `src/nyx-*.js`. Commit messages are plain imperative sentences with no type prefix and no Claude trailer. Work in `C:\LABS\ONGOING\Nyx\clawd-on-desk`; run tests there with `node --test test/<file>`. The renderer file is loaded by a `<script>` tag: no `require` in it.

## Review Focus
1. A theme with no look, perch or failed art: every new move still shows something sensible and never throws (Tasks 2, 5, 6).
2. Reduced motion or busy starting mid-effect: no effect left playing (a squash held at `windup`, a pet left toppled or faded), the pet ends upright at home (Tasks 1, 2, 6).
3. Misstep on a window with nothing below: no fall into nothing; the lean settles in place (Task 6).
4. A ridden window that resizes, closes, is minimized or snaps during the ride: one clean step-off or rescue, no NaN, the pet ends home (Task 7).
5. The setting off, or `rideWindows` missing from deps: behaviour identical to tier A (Task 7).
6. A seam walk when the two floors differ in height or the monitors do not touch: falls back to the old visit jump or nothing, never a walk across empty space (Task 5).

---

### Task 1: The effects channel (renderer side) and its wiring
**Files:** Create `src/nyx-pet-fx.js`, `test/nyx-pet-fx.test.js`. Modify `src/index.html` (script tag before `renderer.js`), `src/preload.js`, `src/renderer.js`, `src/styles.css`, `src/main.js`.
**Interfaces:**
- Produces: `createFxController({ container, reducedMotion })` in `src/nyx-pet-fx.js` (publishes `globalThis.NyxPetFx` and `module.exports`, no `require`), returning `{ play(payload), reset() }`. `container` needs `animate(keyframes, options)` returning an object with `cancel()`, `finished`. `reducedMotion` is `() => boolean`. Payloads: `{ kind: "windup", ms }` (scale 1,1 → 1.08,0.82 anchored at the feet, held until the next effect), `{ kind: "land", ms }` (scale 1.14,0.80 → 1,1), `{ kind: "lean", deg, ms }` (rotation through `--nyx-lean`: 0 → deg → 0), `{ kind: "topple", deg, ms }` (to deg and held), `{ kind: "fade", to, ms }` (opacity), `{ kind: "reset" }` (cancel everything now). Unknown kinds, non-finite numbers and any payload under reduced motion are ignored, except `reset`.
- Produces: preload `onPetFx(cb)` on channel `pet:fx`; `createPetLife` dep `playFx(payload)` wired in main.js as `send("pet:fx", payload)` to the render window (through the same guarded send as `mood:tilt`).
- [ ] **Step 1:** Write `test/nyx-pet-fx.test.js` with a fake container that records each `animate` call (keyframes and options) and returns a cancellable animation: windup holds (`fill: "forwards"`) and a following land cancels the hold; lean and land finish on their own; fade ends at its `to`; `reset` cancels all; unknown kind, NaN `ms`, `deg` outside ±45 and every payload under reduced motion record nothing. Run `node --test test/nyx-pet-fx.test.js`. Expected: FAIL (cannot find module).
- [ ] **Step 2:** Implement `createFxController` to satisfy it (clamp ms to 60–1500, deg to ±45, `to` to 0–1). In `styles.css` register `@property --nyx-lean` (angle, initial 0deg), compose `rotate: calc(var(--nyx-tilt, 0deg) + var(--nyx-lean, 0deg))` on `#pet-container`, and keep `transform-origin: 50% 100%`. In `renderer.js` create the controller on `container` with the reduced-motion preference the renderer already reads (look for it near the mood overlay) and route `electronAPI.onPetFx` to `play`. In `preload.js` expose `onPetFx`. In `main.js` add `playFx` to the `createPetLife` deps.
- [ ] **Step 3:** Run `node --test test/nyx-pet-fx.test.js` then `npm test`. Expected: PASS, no other test broken (a preload/renderer contract test, if one lists the API, is updated).
- [ ] **Step 4:** Commit "Add a one-way effects channel so the pet can squash, lean and fade on any art".

### Task 2: Wind-up, landing squash, lean on stopping, fade on placement
**Files:** Modify `src/nyx-pet-life.js`, `test/helpers/nyx-pet-life-world.js` (record `world.fx` from `playFx`), `test/nyx-pet-life.test.js`.
**Interfaces:**
- Consumes: dep `playFx(payload)` (optional; absent means no effects).
- Produces: constants `WINDUP_MS_MIN 120`, `WINDUP_MS_MAX 250`, `LAND_MS 160`, `STOP_LEAN_MS 260`, `FADE_MS 125`. A helper `fx(payload)` in the engine that calls `playFx` only when pet life may animate (`calmGuard()`) and reduced motion is off; `fxReset()` sends `{kind:"reset"}`.
- [ ] **Step 1:** Tests (fake world with `playFx`): before a jump the first effect is `windup` with ms between 120 and 250 and the glide starts after it (the pet has not moved while the wind-up plays); after a landing on a ledge `land` is sent; after a run leg ends a `lean` with deg of the run's direction sign is sent; under reduced motion or busy no effect is sent and the jump starts at once; a rung-4 placement sends `fade` to 0, places the pet, then `fade` to 1; a cancelled trip (busy) sends `reset`; a world without `playFx` behaves exactly as before (existing tests pass untouched). Run; Expected: the new ones FAIL.
- [ ] **Step 2:** Implement in the jump leg (wind-up wait then glide), the landing path (`landed`), the end of a run leg, escalate rung 4, and `cancel`/`finishMotion` (reset). Wind-up ms from the jump distance without a random draw: `clamp(120 + dist * 0.1, 120, 250)`.
- [ ] **Step 3:** Run `node --test test/nyx-pet-life.test.js test/nyx-pet-rescue.test.js test/nyx-pet-life-soak.test.js`. Expected: PASS.
- [ ] **Step 4:** Commit "Squash the pet before and after a jump, lean it when it stops from a run and fade it when the watchdog places it".

### Task 3: Gaits
**Files:** Modify `src/nyx-pet-life.js`, `test/nyx-pet-life.test.js`.
**Interfaces:**
- Produces: `GAIT_PX_PER_S = { walk: 90, trot: 150, scamper: 210, run: 260 }`; walk and run legs carry `gait`. `planTrip` takes `purpose` (Task 4) and sets: dash legs `run`; strolls `scamper` when liveliness is hyper, `trot` when purpose is `window`, else `walk`. Art: `walk` and `trot` show the walk row, `scamper` and `run` the run row.
- [ ] **Step 1:** Pure tests of `planTrip` gait assignment (hyper stroll → scamper, window purpose → trot, calm stroll → walk, dash → run) and an engine test that a trot leg of 300 px takes about 2000 ms and shows the walk art, a scamper leg of 420 px about 2000 ms and shows the run art. Expected: FAIL.
- [ ] **Step 2:** Implement; `runLeg` derives speed and art from `leg.gait || leg.type`.
- [ ] **Step 3:** Run the three pet-life test files. Expected: PASS.
- [ ] **Step 4:** Commit "Give the pet four gaits at four speeds from the walk and run art it already has".

### Task 4: Trips with a purpose
**Files:** Modify `src/nyx-pet-life.js`, `test/nyx-pet-life.test.js`.
**Interfaces:**
- Produces: `PURPOSES` per liveliness (rotation, no random draws): calm `["rest","watch"]`, playful `["explore","watch","rest","window"]`, hyper `["explore","window","explore","watch"]`; the engine advances an index per trip. `planTrip({ purpose })`: `explore` is today's unbiased plan; `watch` weights climb and corner-on-a-window-top (extra options, and the first leg climbs when reachable); `rest` weights corner on the floor and ends with a longer sit; `window` aims the first leg at the topmost window's ledge when reachable (ledges arrive topmost first). The trip log line becomes `pet life: trip of N legs (purpose)`.
- [ ] **Step 1:** Pure tests over a seeded generator and 200 plans per purpose: `watch` plans start with a climb more often than `explore`; `rest` plans contain a corner sit on a floor; `window` plans climb the topmost window's ledge whenever it is reachable; `explore` with a given random sequence returns exactly the legs it returns today (a recorded plan). Engine test: the log names the purpose and it rotates per trip. Expected: FAIL.
- [ ] **Step 2:** Implement without adding any `random()` call to the `explore` path.
- [ ] **Step 3:** Run the three pet-life test files. Expected: PASS (all existing scripted-draw tests unchanged).
- [ ] **Step 4:** Commit "Give each trip a purpose so its legs read as intent".

### Task 5: Walk to the seam between monitors
**Files:** Modify `src/nyx-pet-life.js`, `test/nyx-pet-life.test.js`.
**Interfaces:**
- Produces: a pure `seamBetween(from, to)` (work areas `from`, `to`): the x of the shared vertical edge and its side (`"left"`/`"right"`) when the areas touch within 2 px and overlap vertically by at least 100 px, else `null`. `planTrip`'s visit becomes legs: walk to the seam (`seam.x ∓ halfWidth`), a `sit` of 600 ms with `look` toward the seam, then a normal jump onto the neighbour's floor at the seam (`ledge` the neighbour floor, `long` unset); a visit whose areas do not touch keeps today's long jump.
- [ ] **Step 1:** Tests: `seamBetween` for touching, gapped, stacked and barely overlapping areas; a two-monitor plan whose floors differ by 200 px produces walk, 600 ms sit, jump (no long jump); non-touching monitors still produce the long jump; the engine runs the three legs and ends on the other floor. Expected: FAIL.
- [ ] **Step 2:** Implement in `planTrip`'s visit branch.
- [ ] **Step 3:** Run the three pet-life test files. Expected: PASS.
- [ ] **Step 4:** Commit "Walk the pet to the seam between monitors, look over, then hop instead of a long jump".

### Task 6: Missteps
**Files:** Modify `src/nyx-pet-life.js`, `src/nyx-pet-motion.js`, `test/nyx-pet-life.test.js`.
**Interfaces:**
- Produces: `resolveMotionFile(theme, "failed")` → `reactions.annoyed.file` else the `error` state file else `null`; `motionDuration(theme, "failed")` from that reaction. A limiter inside the engine: `mayMisstep()` is false for calm liveliness, busy, reduced motion, within 10 min of the last, or after 2 in the last hour (rolling). `planTrip` marks a window-ledge walk or run leg whose target is within 80 px of the ledge end with `edge: true`. When such a leg runs and `mayMisstep()` and `random() < 0.03`, the leg becomes: walk to within 40 px of the edge, `lean` 14° toward the edge (250 ms), `topple` 40° (200 ms), a gravity fall to `ledgeBelow`, `land`, `failed` art for `min(motionDuration || 1000, 1400)` ms, `reset`, and the trip ends (walk home). With nothing below the ledge the pet only leans and settles.
- [ ] **Step 1:** Tests: limiter (calm never; second within 10 min refused; third within the hour refused; busy and reduced refused), sequence order and timing (back on its feet within 1400 ms of the fall landing, effects in order, trip ends home, `stats` unchanged), no ledge below → lean and settle only, a theme without failed art still completes (uses the perch art), a pet that is not busy-safe is cancelled cleanly mid-topple (reset sent, upright). Expected: FAIL.
- [ ] **Step 2:** Implement `failed` in `nyx-pet-motion.js` and the misstep leg and limiter in the engine; the roll uses the engine's `random` once per eligible leg.
- [ ] **Step 3:** Run the three pet-life test files and `npm test`. Expected: PASS.
- [ ] **Step 4:** Commit "Let the pet rarely misstep on a window edge and shake it off".

### Task 7: Ride a dragged window (setting, off by default)
**Files:** Modify `src/prefs.js`, `src/settings-actions.js`, `src/settings-tab-general.js`, `src/settings-i18n.js` (en, ko, ja), `src/main.js` (dep `rideWindows: () => settings.get("nyxPetRideWindows") === true`), `src/nyx-pet-life.js`, tests for each.
**Interfaces:**
- Produces: setting `nyxPetRideWindows` (boolean, default false) through the controller; the General tab shows a checkbox under the Movement liveliness control. Engine: when ride is on and a window under the pet is unstable but keeps its size, the pet follows its translation: forced window reads at most every 33 ms, the pet is moved by the same dx and dy, and once the window has been stable 400 ms the ride ends and the trip ends in place (the pet then walks home; a home on that window moves with it and is saved at the end). A window that changes size, or one that is gone, ends the ride into the normal rescue.
- [ ] **Step 1:** Tests: prefs default false and schema type; the validator accepts booleans only; the General tab renders the control and writes through `settingsAPI.update`; engine with ride on: window dragged 400 px right over 1 s carries the pet (feet stay on the top), home on that window follows and is saved at the end; resize mid-drag steps off to a rescue; ride off (or dep missing): behaviour of tier A (grace then step off). Expected: FAIL.
- [ ] **Step 2:** Implement the setting wiring and the ride branch in `handleTerrainLoss` and `rescueAtHome`; record `token.windowId` in `groundOk`.
- [ ] **Step 3:** Run the three pet-life test files, the settings tests and `npm test`. Expected: PASS.
- [ ] **Step 4:** Commit "Let the pet ride a window being dragged, as a setting that is off by default".

### Task 8: Soak, changelog, version 2.3.0, the loop and the real app
**Files:** Modify `test/nyx-pet-life-soak.test.js`, `CHANGELOG.md`, `clawd-on-desk/package.json`, `clawd-on-desk/package-lock.json` (top two version lines only).
- [ ] **Step 1:** Extend the soak: the world gets `playFx` (assert after every step that the last effect is not a held `windup` or `topple` unless a trip or rescue is in progress) and `rideWindows` on for odd seeds; run 9 seeds. Expected: PASS, ladder `[0,0,0,0]`.
- [ ] **Step 2:** Changelog entries under a new `## [2.3.0]` heading in the file's plain voice, saying what was and was not run; set the version to 2.3.0 in package.json and the top two lines of package-lock.json.
- [ ] **Step 3:** `nyx-dev test` (every gate green), `nyx-dev smoke`, then the real-Electron harness of tier A extended to play the effects on a stand-in pet window and read back the computed style mid-effect (own windows only, throwaway profile; skip if `nyx-dev start` is refused by a running installed Nyx and say so).
- [ ] **Step 4:** Commit; whole-branch review; fix pass; `nyx-dev ci`; on green fast-forward `main`.
