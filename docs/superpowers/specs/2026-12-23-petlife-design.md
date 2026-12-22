# Petlife: PET-PRD-003 into Nyx pet life (design)

Date 2026-12-23. Source: docs/PET-PRD-003 — PETLIFE.md. Owner decision: build every tier that fits (A, B, C), in order, one branch each.
Size: a project; this is the full design. The per-tier task lists come from the plan that follows it.

## Intent
Nyx's pet life (src/nyx-pet-life.js) already takes trips across window tops and monitors and comes home. The owner wants
the PRD's guarantees and character in it: the pet never gets stuck, never gets in the way, looks motivated and alive,
and can play. The PRD assumes a body runtime (120 Hz Verlet physics, ragdoll, foot IK, ears and tail) and a Mind
(drives, trust, calendar) that Nyx does not have. We take its behaviour, rules and numbers, and leave its engine and
its team process behind.

## Goals
1. **Terrain truth (A):** the pet never walks on air or stays on a surface that left. A window that closes, minimises or
   moves under it, a display change, or a sleep and wake is handled within about 300 ms (PRD AC-4).
2. **Never stuck, never in the way (A):** a watchdog ladder ends any stuck or off-screen state in a walk home; no target
   or landing under the cursor (AC-1, AC-2, AC-5). While busy: no trip, play, misstep or new rescue (AC-6); the only motion
   is the quiet walk home the pet already makes.
3. **Alive (B):** wind-up, landing squash and lean on stops, four gaits, rare capped missteps with a shake-off, riding a
   dragged window (option), a seam walk between monitors, trips that read as a purpose.
4. **Play (C):** hide and seek, zoomies, cursor looking, all with the PRD's manners.
5. **Every behaviour degrades on any pet.** A 9-row petdex sheet has no hang, climb or ears. Each behaviour names its
   fallback through resolveMotionFile (src/nyx-pet-motion.js) or does not run.

## Non-goals
Verlet or ragdoll physics, foot IK, a Mind or trust model, calendar awareness, macOS or Wayland terrain, a telemetry or
flag service, percentage rollout, quality presets, the hallway tests, hang, shimmy, climb-haul, grooming, items on the
desktop as obstacles (PRD open question 4: ignore icons).

## Anti-goals (a failure even if it works)
The pet in the way of a click, a caret or a call. A new resident process, thread or per-frame EnumWindows. Cat cues in
copy or art (ears, tail, "mrrp"; the pet is a swappable mask). A change to the owner's choices: only typing counts as
busy, busy sends the pet home and quiet, home is where it was last dropped. Anything that moves the pet while busy, other
than the quiet walk home it already makes.

## Constraints
- Windows x64 only; the engine is one Electron window moved by setTimeout at 16 ms. Keep it. No sim thread.
- Window rects are the only terrain input: no titles, no process names (nyx-pet-world.js).
- New behaviour goes in new src/nyx-pet-*.js files; nyx-pet-life.js stays the orchestrator (legs, tokens, gate).
- Settings through the controller and the settings tab; tests in test/nyx-pet-life.test.js plus new files.
- EnumWindows measured 2026-12-23 in the Electron main process on this PC: 0.70 ms per call with 6 windows (computeLedges
  0.007 ms). 4 Hz is about 0.3 % of one core; a desktop with 40 windows costs several times that. Tier A logs the probe's
  own p95 and drops to 2 Hz when it passes 3 ms.

## Approaches considered
1. **Extend the engine in place (chosen).** Keep the leg planner and glide loop; add live terrain, a rescue path and a
   watchdog to it; put procedural motion and play in their own modules. Lowest risk to a feature the owner has installed
   and confirmed; every PRD rule maps to a leg, a guard or a plan filter.
2. **Rebuild as the PRD's services** (terrain, nav graph with A*, locomotion, physics events, play director). Matches the
   document, but the nav graph and physics need the missing body runtime, and A* over a handful of ledges buys nothing
   over the current planner. Rejected.
3. **Wrap the engine in a new state machine** (TRANSIT, HANG, PLAY, SURE_FOOTED). Duplicates state the engine already has
   in tokens. Rejected; the only new states are a play session and a sure-footed flag, held as fields.

## Design
### Tier A: never stuck, never in the way
- **Live terrain.** The window probe returns an opaque id beside each rect. During any leg, every 250 ms (rate set after
  measuring), re-read ledges and check the ledge the pet stands on. Today only the sit leg does this, and a walk, run or
  jump leg uses the snapshot from the trip's start.
- **Stable** means a window's rect (x, y, width, height) has not changed for 200 ms. An unstable window is not a target
  and not a perch. Each rect carries a window handle (a number) so changes are tracked per window.
- **A window moving under the pet.** Grace first: the pet holds still (perch art) for up to 1.2 s, which covers snap, resize
  and open animations. A window still unstable after that is a drag: with riding off (default) the pet steps off as in
  Rescue; with riding on (tier B) it follows while the window only translates (same size).
- **Reach** keeps the existing constants (JUMP_REACH_X 700 px, JUMP_REACH_Y 520 px); the PRD's body-length numbers are not
  adopted, because trips the owner has seen already jump that far.
- **Rescue** when the standing ledge is gone: hop to the nearest ledge within reach that is away from the cursor, else
  fall to the ledge below, else go home. If every candidate is near the cursor, the one farthest from it wins (safety
  over politeness). Then the rest of the trip is dropped and the pet walks home, since later legs were planned on the old ledges.
- **At home.** When home was set on a window ledge (a drop onto a window top), a 1 Hz check runs only for such a home. If
  that window closes, minimises or moves away, the pet rescues itself as above and the new spot becomes home. While the
  owner is busy it waits, because busy keeps the pet still; the rescue runs when busy ends. A home on a floor or in mid-air
  is the owner's placement and is never checked.
- **Refusal.** Checked against live ledges when a jump leg starts: a target that is gone, unstable, off-screen or near the
  cursor becomes a look toward it for at most 3 s (look art, else the perch art), then home. Never a failed jump.
- **Watchdog** (500 ms brain tick): a trip past its time cap, a non-finite or off-screen position, or a walk home that
  makes no progress for 5 s climbs a ladder: replan (cancel the leg, walk home), a short hop in place, a quiet glide home,
  a direct placement at home. A 250 ms fade replaces the last rung when tier B's transform channel exists.
- **Cursor.** The pet's visible box plus a margin around the cursor is forbidden as a destination the pet chooses: a trip
  leg, a sit spot, a hop, a hide spot, a zoomies path. A trip yields when the cursor comes close to the pet: it ends and the
  pet walks home. The walk home itself is never refused: home is the owner's choice, and the pet never waits for the cursor, so
  the watchdog's no-progress rule only ever sees movement.
- **Display change, suspend and resume** (powerMonitor) end a trip in progress with the walk home.
- **Soak test.** The engine runs under fake now, setTimeout and random for a simulated 24 h of window churn (open, close,
  move, resize, display changes, busy spells). Invariants: finite and on a work area, home reached, no motion while
  busy, watchdog rescues under 1 per 100 simulated hours. Counters (rescues, rungs, refusals) are logged, never sent.

### Tier B: feels alive
- **Transform channel.** A new route beside mood:tilt (preload.js, renderer.js) carrying scale (anchored at the feet), lean,
  opacity and a clip, composed in CSS with the existing --nyx-tilt rather than sharing it. nyxCursorFollow keeps owning
  --nyx-tilt. Squash and lean need no art, so they work on every pet.
- **Wind-up and landing.** 120-250 ms squash before a jump, a squash on landing, a lean and ease-out on stopping from a run.
- **Gaits.** Walk, trot, scamper and run are the same rows at four speeds; trot and scamper are chosen by trip purpose
  and liveliness.
- **Missteps.** On a window-edge traverse: 3 % chance (calm never), a lean, a topple, a gravity fall to the ledge below,
  a landing squash, the "failed" row as a shake-off, back on its feet in 1.4 s or less. At most 1 per 10 min and 2 an hour,
  none while busy, none with reduced motion (a quiet settle instead).
- **Ride a dragged window** (setting, off by default): a pet on a window that only translates rides it, reading that
  window's rect by its handle every frame (a direct call, not EnumWindows); if it resizes or snaps, the pet steps off.
- **Seam walk.** Between monitors: walk to the seam, look over for 600 ms, hop. Replaces the long visit jump.
- **Purpose.** A trip picks a named activity (explore the perimeter, watch from an edge, rest in a corner, visit the
  last-used window's top) so the legs read as intent. This is a weighted pick in code, not a scorer.

### Tier C: play
- **Hide and seek.** Started from the pet's menu and the tray ("Find me"); the radial ring tile only if its code takes
  one cheaply. The pet stays topmost. It tucks below a window's top edge (any window; the visible part is above the edge, so
  it never covers that window's own content), and the renderer clips out the hiding window and every window above it, so it
  looks behind them. It peeks over the edge for 200 ms every 12-18 s and waits 20-60 s. While hidden the pet's hit window
  ignores the mouse, so it cannot swallow a click. Found means the cursor comes within about 80 px of the visible part, read
  at 10 Hz from the cursor position: no global click sensor is added. Found ends the round with a hop and a wave. On timeout
  it comes out and stands; no score, no message. Busy, a call, fullscreen, or the hiding window moving or closing ends a
  round at once (the pet comes out through the rescue path). A pet-started round is a setting, off by default, at most
  once per 48 h; the owner's own rounds are not capped.
- **Zoomies.** 6-10 s floor circuit of runs with lean-and-skid stops, back at its start. After an away spell or in the
  evening (18:00-22:00), once a day, never in calm, quiet when busy. With reduced motion, an in-place jump.
- **Cursor looking** (last item; cut if costly). It extends the existing nyxCursorFollow setting rather than adding one: with
  it on and a theme that has look art and no eye tracking, an idle pet at home looks toward a cursor within about 300 px,
  and themes without look art keep today's tilt. It never pounces or lands across the cursor (tier A's rule).

## Decisions and my calls
- The tier order and every item above is the owner's choice (A+B+C). The following are my calls:
- Hide and seek clips the pet in the renderer instead of changing its window order; topmost-runtime.js stays untouched.
- Riding and pet-started rounds default off (PRD open question 1 recommends it).
- Falls arrive in tier B only, capped; tier A has none.
- Tray and pet-menu entry for "Find me"; the ring tile is optional.
- Window id comes from the window handle (a number), never a title.
- A pet resting at home mid-air or on a floor is never moved by terrain events; only a home on a window ledge follows its window.
- "Found" uses cursor proximity, not clicks; no new global input code.
- Reach keeps the constants the pet already uses.
- The PRD file is committed with this design, since the design cites it.

## Left to the builder
Exact numbers inside the PRD's ranges (gait speeds, squash depth, margins), the poll rate inside the 2-4 Hz bound, the clip shape in
the renderer, where the settings rows sit, the copy of the new settings, and the test layout.

## Risks
EnumWindows cost may force a lower poll rate. A scaled sprite can clip at its window edge (use the visible margins). Nothing here is seen on
screen until the owner runs it; the final report lists which behaviours were only tested in code.
