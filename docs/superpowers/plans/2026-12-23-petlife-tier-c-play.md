# Petlife tier C: play (implementation plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the pet three kinds of play that work on any pet: hide and seek (the owner starts a round from the pet's menu or the tray; a pet-started round is a setting, off by default), zoomies (a short floor circuit once a day), and cursor looking (the pet looks toward a near cursor).

**Architecture:** Pure helpers and constants live in a new `src/nyx-pet-play.js` (spot choice, route, cover and clip rectangles, found test, zoomies plan, look angle). The engine (`src/nyx-pet-life.js`) runs a round as a `trip` slot so cancel, busy, drag, display change, dispose and the watchdog treat it like any trip. The renderer hides the pet behind windows with a `clip` effect on the existing `pet:fx` channel (a clip-path over the hiding window and every window above it); the input window ignores the mouse while the pet is hidden. Every new dependency is optional so the existing fake world keeps working.

**Tech Stack:** Electron (main and renderer JS, CommonJS), CSS clip-path, Node built-in test runner (`node --test`).

**Spec:** docs/superpowers/specs/2026-12-23-petlife-design.md (tier C). Source requirements: docs/PET-PRD-003 — PETLIFE.md. Tiers A and B are merged (terrain, rescue, watchdog, effects channel, rides).

## Global Constraints
- The pet stays topmost and its window order is never changed (`topmost-runtime.js` untouched): "behind a window" is a renderer clip of the part of the sprite over the hiding window and every window above it.
- Hide and seek: tuck below a stable window's top edge (the visible part is above the edge); peek over it for 200 ms every 12-18 s; found when the cursor comes within 80 px of the visible part (read at 10 Hz, no global click sensor); a round ends by being found (hop and wave), by timing out after 20-60 s (comes out and stands, no score, no message), or at once on busy, a call, fullscreen, drag, display change, sleep, disable, or the hiding window moving, resizing, closing or minimizing (the pet comes out through the rescue path). While hidden the input window ignores the mouse. Owner-started rounds are not capped; a pet-started round is the setting `nyxPetPlayHide` (default off), at most one per 48 h, never for calm, never while busy.
- Zoomies: 6-10 s of runs on one ledge with lean-and-skid stops, ending where they began; after an away spell or in the evening (18:00-22:00), once a day, never for calm, never while busy; with reduced motion an in-place jump. Cursor looking extends the existing `nyxCursorFollow` setting: with it on, a theme with look art and no eye tracking, an idle pet at home looks toward a cursor within about 300 px; a theme without look art keeps today's tilt.
- Nothing resident is added: no timer beyond the engine's brain tick, glide loop and wait. A round's 10 Hz found-check runs through the engine's `wait`.
- The pet is an assistant, not a cat: no cat cues in art, names or copy. Busy keeps the pet still. Home is where the pet was last dropped: a round never changes home.
- New Nyx code goes in `src/nyx-*.js`. Commit messages are plain imperative sentences with no type prefix and no Claude trailer. Work in `C:\LABS\ONGOING\Nyx\clawd-on-desk`; run tests there with `node --test test/<file>`. Renderer files loaded by a `<script>` tag have no `require`.

## Review Focus
1. The hiding window moves, resizes, closes, minimizes or goes behind another window mid-round: one clean emerge or rescue, clip cleared, input restored, pet ends home, no NaN (Task 3).
2. Busy, a call, drag, display change, sleep, disable, dispose or reduced motion switched on mid-round: the clip is cleared and the input window listens again on every exit (Tasks 3, 4).
3. No window the pet can reach: the menu entry does nothing visible and changes nothing; no throw (Task 3).
4. A theme with no look, perch, wave or run art: every new move still shows something sensible (Tasks 3, 6, 7).
5. Settings off or deps missing (`playFx`, `setInputIgnored`, `clock`, `cursorLook`): behaviour identical to tier B and seeded plans keep their draws (Tasks 3, 5, 6, 7).
6. Zoomies on a narrow ledge, on a window top, or when the cursor sits on the ledge: shortened or skipped, never off the ledge (Task 6).

---

### Task 1: Pure helpers
**Files:** Create `src/nyx-pet-play.js`, `test/nyx-pet-play.test.js`.
**Interfaces:**
- Produces (all pure, exported): constants `HIDE_MIN_MS 20000`, `HIDE_MAX_MS 60000`, `PEEK_MIN_MS 12000`, `PEEK_MAX_MS 18000`, `PEEK_HOLD_MS 200`, `FOUND_RADIUS_PX 80`, `FOUND_POLL_MS 100`, `TUCK_FRACTION 0.6`, `PEEK_FRACTION 0.12`, `LOOK_RADIUS_PX 300`.
- `hideFeet(ledge, x, height, fraction)` → `{x, y: ledge.y + round(height * fraction)}` (feet below the edge by that share of the pet's visible height).
- `coverRects(windowsTopFirst, hidingId)` → rects `{x,y,width,height}` of every window from the topmost down to and including `hidingId` (empty when the id is absent).
- `clipRects(covers, bounds)` → the covers that intersect the pet window, as `{x,y,w,h}` relative to `bounds`, clamped to it.
- `foundBy(cursor, visible, radius = FOUND_RADIUS_PX)` → true when the cursor is within `radius` of the rectangle `visible` (`{left,right,top,bottom}`).
- `routeTo({from, ledges, target, halfWidth, reach})` → a list of `{to:{x,y}, ledge}` jumps from the pet's current ledge to `target` (up to 3 hops, climbing with the planner's reach rule `JUMP_REACH_X 700`, `JUMP_REACH_Y 520` and dropping to the ledge below), `[]` when already on the target, `null` when unreachable.
- `pickHidingSpot({ledges, from, halfWidth, height, cursor, random})` → `{ledge, x, route}` for a stable window ledge wider than `2*halfWidth + 40`, reachable by `routeTo`, not within 120 px of the cursor; `null` when none.
- `planZoomies({ledge, at, halfWidth, random, maxMs})` → `{legs:[{type:"run",gait:"run",to}], ms}` : 3-5 sprints between points at least 200 px apart on the ledge, ending at `at`, total running time 6000-10000 ms at 260 px/s, or `null` when the ledge has under 300 px of run.
- `lookAngle(from, cursor)` → degrees clockwise from up (0..360), the quantity `resolveFile("look", {angle})` takes.
- [ ] **Step 1:** Write `test/nyx-pet-play.test.js` with one test per function above (spots reachable and unreachable, cover order, clip clamp and omission, found at 79 and 81 px, route of 0, 1 and 3 hops and unreachable, zoomies total 6-10 s and ending at the start and null on a narrow ledge, look angle at the four compass points). Run `node --test test/nyx-pet-play.test.js`. Expected: FAIL (cannot find module).
- [ ] **Step 2:** Implement them to pass; no `Math.random` (take `random` as a parameter).
- [ ] **Step 3:** Run the test. Expected: PASS.
- [ ] **Step 4:** Commit "Add the pure helpers for hide and seek, zoomies and cursor looking".

### Task 2: The clip effect in the renderer
**Files:** Modify `src/nyx-pet-fx.js`, `test/nyx-pet-fx.test.js`.
**Interfaces:**
- Produces: payload `{kind:"clip", rects:[{x,y,w,h}...]}` on `pet:fx`: the pet is drawn everywhere except inside those rectangles (window-relative px); an empty list removes the clip; `reset` removes it too. It is not motion, so it applies under reduced motion. The controller takes an optional `setClip(pathOrNone)` through the container's `style` (a `clipPath` string) and the container size (`clientWidth`/`clientHeight`).
- [ ] **Step 1:** Tests with a fake container that has `style` and a size: a clip of two rects sets `clipPath` to an even-odd path covering the whole container minus both; an empty list clears it; `reset` clears it; bad rects (NaN, negative size) are ignored; under reduced motion the clip still applies. Expected: FAIL.
- [ ] **Step 2:** Implement in `createFxController.play` before the reduced-motion check.
- [ ] **Step 3:** Run `node --test test/nyx-pet-fx.test.js`. Expected: PASS.
- [ ] **Step 4:** Commit "Let the pet window clip the pet behind other windows".

### Task 3: The hide and seek round in the engine
**Files:** Modify `src/nyx-pet-life.js`, `test/helpers/nyx-pet-life-world.js` (fake `setInputIgnored` recording), `test/nyx-pet-life.test.js`.
**Interfaces:**
- Consumes: Task 1 helpers; optional deps `playFx` (required for a round), `setInputIgnored(on)`, `getWindowRect`.
- Produces: `life.hideAndSeek()` → true when a round started; false (nothing changed) when disabled, busy, `playFx` missing, or no window is reachable. A round runs in the `trip` slot: route to the spot (jump legs through `runLeg`), send `clip`, set the input ignored, glide down to `hideFeet(.., TUCK_FRACTION)`, then every 100 ms (through `wait`): found (cursor), peek due, timeout, guard (busy/calm), the hiding window unchanged. Every move of the pet window refreshes the clip relative to its new bounds (`moveWindow`). Found: clip off, jump out onto the ledge top with a landing squash, wave. Timeout: clip off, rise to the ledge top, stand 1.5 s. Abort: clip off, then the rescue path when the window is gone or moved. `fxSettle()` also clears the clip and gives the input back, so every exit (cancel, finishMotion, setEnabled(false)) restores both. Home is never changed.
- [ ] **Step 1:** Tests: refused with no windows / busy / no `playFx` / disabled; a round from the floor reaches a window top by jumps, sends a clip whose rects are window-relative and cover the hiding window, ignores the input; the clip follows the pet window while it glides down; a peek raises it for 200 ms at 12-18 s; the cursor within 80 px ends it with a hop and a wave and the pet walks home; no cursor and 20-60 s ends it standing; busy mid-round clears clip and input; hiding window moved, resized, closed each end it cleanly (clip cleared, input restored, one rescue when needed, pet finite and on a screen); `setEnabled(false)` mid-round restores both; a theme with no wave or perch art still completes; home unchanged. Expected: FAIL.
- [ ] **Step 2:** Implement (`startRound`, `hiddenLoop`, `refreshClip` inside `moveWindow`, `releaseInput` inside `fxSettle`).
- [ ] **Step 3:** Run the three pet-life test files. Expected: PASS.
- [ ] **Step 4:** Commit "Let the pet hide behind a window and be found by the cursor".

### Task 4: Wiring: input window, menus, Find me
**Files:** Modify `src/pet-window-runtime.js`, `src/main.js`, `src/menu.js`, `src/i18n.js`, their tests.
**Interfaces:**
- Produces: `petWindowRuntime.setHitInputIgnored(on)` (on: `hitWin.setIgnoreMouseEvents(true)`; off: `setIgnoreMouseEvents(false)`, `setAlwaysOnTop(true, topmostLevel)`, the same topmost reassert and HWND recovery the settings-preview protection uses; Windows only, no-op elsewhere); main.js dep `setInputIgnored`; menu ctx `findMe()` and `canFindMe()`; i18n key `findMe` (en "Find me", ko, ja) shown in the pet's context menu after Sleep and in the tray menu, enabled only while pet life is on and not busy.
- [ ] **Step 1:** Tests: runtime toggles the fake hit window as above and never throws without one; menu builders include the item and call `ctx.findMe`, disabled when `canFindMe()` is false; i18n has the key in every language the file defines. Expected: FAIL.
- [ ] **Step 2:** Implement; `findMe` in main.js calls `nyxPetLife.hideAndSeek()`.
- [ ] **Step 3:** Run the touched test files and `npm test`. Expected: PASS.
- [ ] **Step 4:** Commit "Add Find me to the pet menu and the tray".

### Task 5: Pet-started rounds, a setting off by default
**Files:** Modify `src/prefs.js`, `src/settings-actions.js`, `src/settings-tab-general.js`, `src/settings-i18n.js`, `src/main.js`, `src/nyx-pet-life.js`, tests.
**Interfaces:**
- Produces: pref `nyxPetPlayHide` (boolean, default false) through the controller and validator, a General-tab switch under the ride switch (en/ko/ja), dep `playHide()`; the brain, where it would start a trip, starts a round instead with probability 0.2 when `playHide() === true`, liveliness is not calm, the owner is present and quiet, and 48 h have passed since the last pet-started round (in memory); no random draw is made while the setting is off.
- [ ] **Step 1:** Tests: default false and validated; the switch row; with the setting off no round is ever started and a seeded run's draws are unchanged; with it on and random forced low a round starts from the brain, a second does not start within 48 h of simulated time, one does after; calm never; busy never. Expected: FAIL.
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** Run the touched files. Expected: PASS.
- [ ] **Step 4:** Commit "Let the pet start a round of hide and seek, as a setting that is off by default".

### Task 6: Zoomies
**Files:** Modify `src/nyx-pet-life.js`, `src/main.js`, `test/helpers/nyx-pet-life-world.js`, `test/nyx-pet-life.test.js`.
**Interfaces:**
- Consumes: `planZoomies`; optional dep `clock()` → `Date` (main: `() => new Date()`).
- Produces: the brain starts zoomies instead of a trip when owed (the owner returned from away) or in the evening, not yet today (in memory, by calendar day), liveliness is not calm, present and quiet, motion allowed; the legs run through `runLeg` (run gait, lean-and-skid at each stop) and the pet ends where it began; with reduced motion an in-place hop; no round of zoomies while a cursor is on the ledge or the ledge is too narrow (then nothing, and the day is not used).
- [ ] **Step 1:** Tests: owed after away; evening window at 17:59 no and 18:00 yes and 22:00 no; once per day; never calm; busy never; 6-10 s total; ends at the start; reduced motion hops in place; a narrow ledge skips without using the day; without `clock` nothing changes. Expected: FAIL.
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** Run the pet-life test files. Expected: PASS.
- [ ] **Step 4:** Commit "Give the pet a short burst of zoomies once a day".

### Task 7: Cursor looking
**Files:** Modify `src/nyx-pet-life.js`, `src/nyx-pet-behaviors.js`, `src/main.js`, tests.
**Interfaces:**
- Produces: dep `cursorLook()` (main: `nyxCursorFollow` on and the theme has no eye tracking); the engine, on a brain tick with the pet idle at home, present and quiet, looks (`show("look", {angle})`, no new timer) while the cursor is within 300 px and stops looking (`finishMotion`) beyond 360 px or when anything else starts; only when the theme has look art; the tilt behaviour in `nyx-pet-behaviors.js` stays off when the theme has look art (probe `hasLookArt`).
- [ ] **Step 1:** Tests: looks at 299 px with the right angle, not at 301, hysteresis at 330, stops on a trip or busy, never without look art or without `cursorLook`; tilt behaviour does not poll when `hasLookArt` is true and does when false. Expected: FAIL.
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** Run the pet-life and behaviors tests. Expected: PASS.
- [ ] **Step 4:** Commit "Let the pet look at a nearby cursor".

### Task 8: Soak, changelog, version 2.4.0, the loop and the real app
**Files:** Modify `test/nyx-pet-life-soak.test.js`, `CHANGELOG.md`, `clawd-on-desk/package.json`, `clawd-on-desk/package-lock.json` (top two version lines only).
- [ ] **Step 1:** Extend the soak: owner rounds started every 10-30 simulated minutes, the clip and input state tracked (never left on once the pet is not hidden for a second), zoomies and cursor looking on, `rideWindows` and `playHide` on for odd seeds; 9 seeds; ladder `[0,0,0,0]`.
- [ ] **Step 2:** Changelog `## [2.4.0]` in the file's plain voice, saying what was and was not run; version 2.4.0.
- [ ] **Step 3:** `nyx-dev test`, `nyx-dev smoke`, then a real-Electron check that the real renderer clips (computed `clip-path` set and cleared) on a stand-in window; skip what the running installed Nyx forbids and say so.
- [ ] **Step 4:** Commit; whole-branch review; fix pass; `nyx-dev ci`; on green fast-forward `main`.
