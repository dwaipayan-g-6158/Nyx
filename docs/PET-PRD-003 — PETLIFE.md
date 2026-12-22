# PET-PRD-003 — PETLIFE
## Terrain Intelligence, Locomotion, Physics Events & Play
**Feature PRD · Production-Ready Specification · Draft for engineering review**

| | |
|---|---|
| **Doc ID** | PET-PRD-003 |
| **Status** | Draft for review — implementation-ready |
| **Owner** | Product / Gameplay Engineering |
| **Depends on** | PET-PRD-001 (body, physics budgets, animation inventory, state machine), PET-PRD-002 (Mind engine: drives, trust, memory) |
| **Delivers to** | PRD-001 milestones M1 (grey-box body), M4 (interaction joy), M5 (it respects you) |
| **Target** | Windows 11 + macOS 15 (Wayland/Linux = stretch, see R-4) |
| **Scope in one line** | The desktop becomes a *habitat*: the pet reads it as terrain, walks, runs, jumps, climbs, hangs, falls, hides, plays, and recovers — all within a hard physics and nuisance budget. |

---

## 00. What This Document Is

PRD-001 proved the body and defined the physics budgets. PRD-002 proved the mind and defined what the pet *wants*. Neither document specifies, at production depth, **how the pet actually lives on the desktop** — the terrain model, the navigation solver, the jump and fall pipelines, and the play systems (hide and seek, zoomies, cursor games). That is this PRD.

> **Thesis:** the desktop-as-terrain idea (inherited from Shimeji's behaviour grammar, per PRD-001 §3) is not a gimmick — it is the difference between a pet that *lives somewhere* and a sprite that plays GIFs. But it only works if three things are true at production quality: the pet **never gets stuck**, **never misbehaves over user work**, and **every movement reads as motivated**. Petlife is the spec that makes those three guarantees contractual.

Every hard number inherited from PRD-001 is marked *(PRD-001)*. Everything else is new in this document.

---

## 01. Problem Statement

Three failure modes kill desktop pets in the wild:

1. **Stuck-pet syndrome** — the sprite wedges behind a window, falls off the world, or freezes on a window that closed under it. One incident and the illusion of aliveness is dead forever.
2. **Nuisance incidents** — the pet lands on a document, blocks a click mid-meeting, or does zoomies during a screen share. Users uninstall *enemies*, not toys.
3. **Random-walk tedium** — movement without motive reads as a screensaver with extra steps. PRD-001 Law 2 ("random fidgeting is noise") is the rule; Petlife is the enforcement.

Petlife converts "desktop as terrain" from a demo into a **guaranteed, budgeted, testable subsystem** with watchdogs, recovery ladders, rate limits, and scripted acceptance tests.

---

## 02. Goals & Non-Goals

### Goals
1. **Terrain truth.** The pet's world model of the desktop stays in sync with reality (windows, taskbar, edges, monitors) within 300 ms of any change, at ≤0.2 ms/frame cost.
2. **Believable movement.** Walk, trot, scamper, run, jump, climb, hang, fall — each with anticipation, weight, and follow-through per PRD-001 §8.1.
3. **Guaranteed recovery.** Zero unrecoverable states in a 24-hour soak. Any physics incident resolves to a walking pet in ≤1.4 s *(PRD-001 recovery clip duration)*.
4. **Play with manners.** Hide and seek, zoomies, and cursor games that obey anti-nuisance rules absolutely (PRD-001 §10.2 kept verbatim).
5. **Motivated motion.** Every movement traceable to a Mind drive or a stimulus (PRD-002 §06 utility scorer). In a 10-minute blind observation, ≥70% of viewers must describe the pet as "doing something for a reason."
6. **Budget lock.** All of the above inside the PRD-001 physics envelope (≤1.5 ms CPU total) and frame budgets (§11).

### Non-Goals
- No true 3D depth simulation — occlusion stays z-ordering against an overlay layer *(PRD-001 §7.1)*.
- No destructible or interactive desktop environment (the pet reacts to windows; it cannot move them).
- No multiplayer/pets-on-LAN. No mobile. *(PRD-001 non-goals kept.)*
- No user-authored terrain scripting in this phase (manifest-based behaviours from OpenPets are PRD-001's Phase-2 toolkit, not ours).

---

## 03. Personas & User Stories

Primary persona unchanged: the knowledge worker, 6+ hrs/day, calls and docs *(PRD-001 §4)*. The 95/4/1 runtime ratio governs everything.

| # | Story | Acceptance criteria |
|---|---|---|
| US-1 | "As a user, I see the pet walk along my taskbar and settle near the window I'm using — without it ever covering my cursor." | Pathing biases away from the active focus point *(PRD-001 §10.2 rule 5)*; cursor occlusion incidents = 0 in testing |
| US-2 | "As a user, I watch it jump from my browser to my editor window and it looks like a real animal judging the gap." | Anticipation wind-up 120–250 ms *(PRD-001)*; landing squash 4 frames; refusal + look instead when the gap is beyond reach |
| US-3 | "As a user, I close a window it's sitting on and it doesn't fall through the world — it hops off with a little startle." | Terrain-collapse event handled within 100 ms; flinch + safe relocate; no ragdoll unless Boldness/risk context warrants it |
| US-4 | "As a user, I once saw it fall off a window edge, tumble, and shake itself off. I laughed and screenshotted it." | Fall pipeline ≤1.4 s to walking; rate-limited (§07); recover fully before next action |
| US-5 | "As a user, I can start a game of hide and seek and find it peeking from behind a window." | Session rules (§08); found/emote ≤1 frame latency on discovery; round ends politely on timeout |
| US-6 | "As a user, during a screen share the pet is simply gone, and when I stop sharing it's asleep on the taskbar." | HIDDEN state on fullscreen/share/presentation *(PRD-001 §7.1)*; GPU 0% while hidden *(PRD-001 §14.3)* |
| US-7 | "As a user with Reduce Motion on, the pet teleports gently and never tumbles." | Accessibility contract (§11.4) |
| US-8 | "As a user on two monitors, it walked to the edge, looked over, and hopped across." | Monitor hop only to allowed monitors; per-monitor DPI keeps physical size constant *(PRD-001 §7.3)* |

---

## 04. System Context & Architecture

```
┌──────────────────────────────────────────────────────────────┐
│ MIND (PRD-002) — drives, mood, trust, memory, utility scorer │
│        │ selects intent: "travel to X" / "play" / "rest"     │
├────────┼─────────────────────────────────────────────────────┤
│ PETLIFE ORCHESTRATOR (this PRD)                              │
│  ├─ Terrain Service ──► Living Desktop Map (2.5D)            │
│  ├─ Navigation Service ─► NavGraph + A* + steering           │
│  ├─ Locomotion Controller ─► gaits, foot IK targets          │
│  ├─ Jump & Climb Solver ──► ballistic arcs, hang states      │
│  ├─ Physics Event Manager ─► falls, ragdoll, recovery ladder │
│  ├─ Play Director ────────► hide & seek, zoomies, cursor play│
│  └─ Safety Governor ──────► rate limits, nuisance gates      │
├──────────────────────────────────────────────────────────────┤
│ RUNTIME (PRD-001) — animation blending, Verlet physics, IK,  │
│ rendering, transparent click-through window                  │
└──────────────────────────────────────────────────────────────┘
```

**Threading model (production):** Terrain polling on a background thread (coalesced, lock-free handoff); Navigation amortised on the main thread at ≤5 Hz; Physics on the fixed-step 120 Hz sim thread *(PRD-001 §9.5)*; Play Director on the Mind tick (10 Hz, PRD-002). Render thread consumes interpolated transforms only.

**Data flow:** OS events → Terrain Service (dirty regions) → NavGraph invalidation → Navigation request from Mind intent → Locomotion controller → Animation/physics runtime → posture state back to Mind (for mood feedback).

---

## 05. FR-1 — Terrain Awareness (The Living Desktop Map)

### 5.1 Terrain classes
| Class | Derived from | Walkable | Notes |
|---|---|---|---|
| `TASKBAR_STRIP` | Shell window rect (auto-hide aware) | Yes | Primary home *(PRD-001 §7.1)* |
| `DESKTOP_FLOOR` | Work-area rect minus window rects | Yes | Roam zone |
| `WINDOW_TOP_EDGE` / `TITLEBAR` | Window rects (polling) | Yes | Climb/perch/shimmy targets |
| `WINDOW_FRAME` | Window rects + border width | Yes (graph edges) | Climb routes |
| `BEHIND_WINDOW` | Z-order vs. overlay layer | Occlusion zones | Hide & seek targets, depth sells |
| `SCREEN_EDGE` | Monitor bounds | Boundary | Edge-walk, hop trigger |
| `MONITOR_BRIDGE` | Adjacency of monitor rects | Conditional | Only to allowed monitors |
| `FORBIDDEN` | Active text cursor, last-clicked UI, drag source, presentation surface | No | Cost = ∞ *(PRD-001 §10.2 rule 5)* |

### 5.2 Update pipeline
1. **Event-driven invalidation** (window move/resize/create/destroy/minimize/restore, taskbar reveal, DPI change, monitor change) — the authoritative signal. Windows: `SetWinEventHook` for `EVENT_OBJECT_*`; macOS: `NSWorkspace`/`CGWindowList` notifications.
2. **Polling fallback at 4 Hz** for hostile environments (Wayland, DRM-protected surfaces) with diff-based dirty regions. Budget: **≤0.2 ms/frame**, coalesced to ≤1 rebuild per frame; when pet is HIDDEN, drops to 0.2 Hz *(GPU 0% while hidden is PRD-001 law; CPU follows)*.
3. **Thermal/Degradation:** if terrain rebuild exceeds 0.4 ms p95 for 30 s, drop polling to 2 Hz and freeze cosmetic perches (pet keeps walking; richness reduces).

### 5.3 Cost field & biasing
Every walkable region carries: `base_cost` (surface preference: taskbar < window edge < floor), `safety_cost` (distance from active focus point and text cursor), `mood_bias` (from Mind: e.g., Uneasy → cost of open-floor ×3, den-adjacency ×0.5), `crowd_cost` (avoiding stacking on top of current window contents).

### 5.4 Edge cases (production checklist)
Auto-hide taskbar reveal/conceal · window snap/unsnap (ride or hop — FR-5) · maximize under pet · minimize animation (ride-down disabled; hop-off mandatory) · fullscreen transitions · browser "kiosk" F11 · macOS notch & Stage Manager tiles · Spaces switching (pet follows the current Space or fades at boundary) · UWP/SDL override windows · elevated windows (read-only, still terrain) · virtual desktop boundaries · 100/125/150/200% DPI · window animating open (delay walkability until 200 ms after rect stabilises).

---

## 06. FR-2 — Locomotion & Navigation

### 6.1 Gait system
| Gait | Speed (body lengths/s) | Trigger | Notes |
|---|---|---|---|
| Walk | 0.5–0.8 | Default travel | Head-bob coupled to gait phase |
| Trot | 1.2–1.5 | Medium distances, Content/Curious | Prerequisite: no Uneasy mood |
| Scamper | 2.0–2.4 | Playful drive high, short bursts | Ears back, tail high *(Tail Alphabet, PRD-001 v2 §6.2)* |
| Run (zoomies) | 3.0–3.6 | Play Director only (§08) | Brake-skid entries/exits mandatory |
| Back-up | 0.3 | Space-constrained, retreat | Rare; used in "averted head" retreats |
| Turn-in-place | — | Redirects ≥ 60° | Steps per turn, never heel-pivot on screen edge |
| Brake-skid | — | All stops from ≥1.5 bl/s | 4-frame skid + dust-free (no particles on user's desktop) |

**Steering:** arrival behaviour with speed-curvature coupling (speed drops to ≤60% in turns sharper than 45°); separation from `FORBIDDEN` regions; gait transitions blend 150–250 ms *(PRD-001 blending: clean interrupt, 80–150 ms crossfade for priorities)*.

### 6.2 Pathfinding
- **NavGraph** derived from Terrain Map: nodes = region centroids + junctions (window corners, taskbar ends); edges = walk/climb/hop transitions with cost + traversal type.
- **Solver:** A* with string-pulling smoothing; request budget **≤0.15 ms amortised**, evaluated at ≤5 Hz, on-demand from Mind intents. Replan triggers: terrain invalidation along path, obstacle in 1.2 bl lookahead, path age > 4 s.
- **Failure policy:** no path → pet does *nothing physical*: orient + look toward goal (the "wanting" pose). This is a feature — an animal that pauses at an unreachable spot reads as alive; a pet that stutters against an invisible wall reads as broken. Maximum look-time 3 s, then Mind picks a new intent.

### 6.3 Jump system
| Type | Reach | Air time | Rules |
|---|---|---|---|
| Step-up | ≤0.25 bl vertical | — | Procedural, no clip |
| Hop | ≤1.0 bl vertical / 1.5 bl horizontal | 0.35–0.6 s | Common (taskbar ↔ floor) |
| Leap | ≤2.2 bl horizontal | 0.6–1.1 s *(PRD-001 §8.3)* | Window↔window; **wind-up 120–250 ms mandatory** |
| Controlled drop | Any height ≤1.5 bl | 0.3–0.7 s | Squash landing, "thud" pose from 4-frame squash *(PRD-001 §9.1 rule 2)* |

**Solver:** ballistic arc with apex clearance ≥1.15× obstacle height; horizontal aim = target centroid clamped to a walkable sub-rect; wind/drag from the Verlet system's global airflow (PRD-001 §9) applied for free.
**Refusal rules:** target `FORBIDDEN`, off-screen, unstable (rect changed in last 200 ms), or beyond reach → *look instead*, optionally head-cock. Never a failed jump attempt at an impossible target.
**Landing:** foot IK raycast plants on the target surface *(PRD-001 §9 foot IK, ≤0.2 ms)*; miss case (target slid away mid-air) → **miss & slide** clip *(PRD-001 §8.3)* + recovery pipeline (§07).

### 6.4 Climbing, hanging, shimmy
- Climb-up onto title bars and frame tops via a 2-segment reach (paw plant → haul), 0.7–1.2 s.
- **One-paw hang** *(PRD-001 §7.1)*: max 8 s, then resolve upward (climb up) or downward (controlled drop). Hang entry gets anticipation + shoulder squash.
- **Shimmy** along title bars at 0.3 bl/s; disallowed on windows flagged unstable (mid-drag, animating).
- Hanging pets are click-through-safe: the silhouette alpha test *(PRD-001 §7.2)* handles the irregular shape; any accidental click-through → dodge is disabled while hanging (physically impossible) → instead, a glance + slight sway. Honesty over convention.

### 6.5 Zone transitions (priority order)
1. `TASKBAR_STRIP ↔ DESKTOP_FLOOR` — hop down / step up.
2. `WINDOW ↔ WINDOW` — leap (reach-checked).
3. `WINDOW_TOP ↔ BEHIND_WINDOW` — the occlusion slip *(PRD-001 §7.1: "sells depth enormously")* — 350 ms slide behind the overlay layer z-band.
4. `MONITOR_BRIDGE` — boundary walk → look-over (600 ms, held) → hop. Only user-allowed monitors *(PRD-001 §7.3)*.

---

## 07. FR-3 — Physics Events: Falls, Recovery & Safety Guarantees

### 7.1 Fall triggers
| Trigger | Probability / condition | Notes |
|---|---|---|
| Edge misstep | Rare (base 3% per edge-traverse, personality-modulated: Boldness axis from PRD-002 raises to 8%, Solitude lowers) | The screenshot moment of US-4 |
| Slip during zoomies / brake-skid | On sharp turns ≥ 2.8 bl/s | Character, not bug |
| Terrain collapse (window closed/minimized/moved under pet) | Deterministic hop-off preferred; fall only if no valid hop target within 1.2 bl | The PRD-001 dodge-on-click principle extended to geometry |
| External force (drag release, clamped throw) | Deterministic per PRD-001 §9 momentum & drag rules | Ragdoll allowed |

### 7.2 Fall pipeline (contractual timings)
```
TRIP (0.15s, anticipation-capable) → TOPPLE (0.2s)
→ RAGDOLL (12-body, ≤2 ms spike, PRD-001 §9)
→ IMPACT (squash + "whump" audio scaled by drop height, PRD-001 §12)
→ SELF-RIGHT (animated get-up, 0.6–1.4s, never a snap — PRD-001 §9)
→ SHAKE-OFF (0.8s emote) → prior state resume
```
**Hard guarantees:**
- Total incident ≤ **1.4 s to walking** *(PRD-001 recovery clip duration)*.
- Pet always lands on a walkable surface within the visible work area. If ballistic solution exits the safe area, clamp to nearest safe surface and shorten the fall visually (fail toward charm).
- Falls **never** land on `FORBIDDEN` regions — the impact centroid is re-planned mid-fall if needed (cheap: 2-sample lookahead).
- Ragdoll must self-right via animation, never teleport *(PRD-001 §9)*.

### 7.3 Rate limits (Safety Governor)
- Ambient falls: ≤1 per 10 min; absolute cap 2/hour.
- **Zero falls** during meetings, fullscreen, screen-share, presentations, or typing >60 WPM *(anti-nuisance, PRD-001 §10.2)*. During those windows, edge traversal switches to "sure-footed" mode (misstep probability = 0).
- Reduce Motion OS setting → falls replaced with "settles gently" cross-fade (§11.4).

### 7.4 Stuck watchdog & recovery ladder
No net displacement toward current goal for >5 s, or solver returns NaN/bounds violation → escalate:
1. **Retry** with replan (immediate).
2. **Short hop** in place (0.4 s) — re-raycast ground.
3. **Shimmy to nearest region centroid** (max 2 bl).
4. **Den re-spawn**: cross-fade 250 ms to the den *(the accessibility-friendly teleport already spec'd in PRD-001 §13)*, with a "shake-off" emote so it reads as character.
- Re-spawn target metric: **< 1 event per 100 pet-hours**. Watchdog events are telemetry'd (§14) and are a release-blocking metric.

---

## 08. FR-4 — Play & Self-Directed Activity

Play obeys PRD-001 anti-nuisance rules absolutely and PRD-002 trust gates. All play is interruptible within 1 frame to any higher-priority state *(PRD-001 §8.4 priority queue: Startle > user-grab > active behaviour > ambient)*.

### 8.1 Hide and Seek (flagship play system)
| Element | Spec |
|---|---|
| **Initiation** | User: pet card quick-toggle or radial menu ("Find me!"). Pet: only when Playful drive high **and** trust ≥ Trusted (PRD-002 §08.3), ≤1 round per 48 h. |
| **Hide phase** | Pet pathfinds to a valid hide target: `BEHIND_WINDOW` occlusion zone, den, taskbar-end nook. Search ≤3 s. **Legibility rule (Law 6):** a minimum of one ear or tail tip remains visible ≥200 ms every 12–18 s — the pet is *findable*, never invisible. |
| **Wait phase** | 20–60 s (random). Occasional peek (head edge) + muffled "mrrp" ≤200 ms. No other sound (PRD-001 §10.2 rule 1). |
| **Discovery** | User clicks/near-cursor the pet → FOUND: happy bounce emote + optional gift object (PRD-002 gift channel) + chirr. Latency ≤1 frame. |
| **Timeout** | Pet emerges on its own, slow-blinks (700 ms), returns to prior intent. **No penalty, no score, no nagging** (Law 9: never punish). |
| **Abort conditions** | Meeting detected, fullscreen/share, typing >60 WPM, user drag activity, or user clicks anywhere 3× rapidly → round ends instantly via the recovery-friendly exit (peek + emerge). |
| **Caps** | Max 1 round / 4 h; never during Focus hours if the user has set them; never overlapping a scheduled meeting (PRD-002 calendar awareness). |

### 8.2 Zoomies ("weasel war dance", PRD-001 v2 ethogram)
- Trigger: crepuscular rhythm windows *(PRD-001 v2)* or post-nap surplus energy. ≤1 per dusk, 6–10 s.
- Path: terrain-edge circuits with brake-skids, one optional window-frame climb, guaranteed return to start region.
- Interrupt: any user input toward the pet, meeting onset, or `FORBIDDEN` proximity → clean stop + sit.
- Under Reduce Motion: replaced with excited in-place shuffle + tail flick.

### 8.3 Cursor play
Carried verbatim from PRD-001 §10.1: hover ≤120 px = ears + head only; fast cursor = flinch/dodge/tail puff; click = "hm?"; double-click = signature emote; drag = grab-limp-dangle pipeline; release = fall + self-right. **New:** chase-arc and pounce now route through the Navigation solver so they respect `FORBIDDEN` regions — the pet will *not* pounce across your text cursor.

### 8.4 Self-directed activity catalogue (PRD-002 drives → execution)
| Activity | Drive source | Locomotion needs |
|---|---|---|
| Den-tidying, caching/gift transport | Social / Comfort | Path to den + back, object carry pin |
| Grooming, stretch, sploot, loaf | Comfort / Energy | None (posture clips, PRD-001 §8.3) |
| Edge-watch ("the Watcher") | Curiosity | Path to `SCREEN_EDGE` or window top |
| Explore circuit (walk the perimeter, sniff corners) | Curiosity / Stimulation | Full nav loop |
| Sit near your focus (trust-gated) | Social | Nav + `FORBIDDEN` avoidance |

Every activity is selected by the PRD-002 utility scorer; Petlife only executes. **If an activity has no valid path, the pet looks instead** (§6.2 failure policy) — the "wanting" beat.

---

## 09. FR-5 — Environmental Reactivity

| Event | Pet response | Latency |
|---|---|---|
| Window closes under pet | Instant safe-hop to nearest walkable edge + flinch (no ragdoll unless already falling) | ≤100 ms detection, ≤200 ms to safety |
| Window minimizes under pet | Hop-off first (sure-footed); never ride into the taskbar | ≤200 ms |
| Window drags over/under pet | If on the moving window's title bar: **ride it** (Shimeji inheritance) with stability check; else step aside + flinch | ≤150 ms |
| Window snaps / resizes | Re-walkability check; pet pauses (freeze pose) until rect stable 200 ms | — |
| Auto-hide taskbar reveals | Pet follows the new edge (it is walking on it) | ≤300 ms |
| Fullscreen / screen share / presentation / DND | HIDDEN *(PRD-001 §7.1)*; GPU 0%; perception (PRD-002) throttled | Auto-hide trigger ≤300 ms *(PRD-001 §15)* |
| Monitor connect/disconnect | Rebuild terrain; if its monitor vanished → cross-fade re-spawn to primary monitor's den | ≤1 s |
| System sleep/wake | Full state restore; pet "wakes" with stretch + yawn (character) | — |
| Battery saver / thermal throttle | Sure-footed mode on, zoomies disabled, polling 2 Hz | — |

---

## 10. Orchestration & Priority

PRD-001's top-level state machine is **kept unchanged** (`HIDDEN / IDLE / AWARE / APPROACH / INTERACT / SETTLE / NAP / DEEP_SLEEP / FLINCH / GRABBED / DROPPED / TUMBLE / RECOVER`). Petlife adds three execution states and one guard:

- **`TRANSIT`** — locomotion between zones (owns gaits, jumps, climbs). Exits cleanly at any frame.
- **`HANG`** — the one-paw hang state (time-bounded, §6.4).
- **`PLAY`** — sub-machine: `SEEK_TARGET → HIDE → WAIT → FOUND / EXPIRE` (§8.1).
- **`SURE_FOOTED`** (modifier flag) — zeroes misstep probability and forbids risky leaps during protected windows (§7.3).

Interrupt hierarchy unchanged: **Startle > user-grab > active behaviour > ambient** *(PRD-001 §8.4)*, with 80–150 ms crossfades. `PLAY` is classed as *active behaviour*: any startle or user-grab aborts it cleanly.

---

## 11. Non-Functional Requirements

### 11.1 Performance budgets (all within PRD-001 envelopes)
| Subsystem | Budget | Hard/Soft |
|---|---|---|
| Terrain rebuild | ≤0.2 ms/frame (coalesced) | Hard |
| Navigation (amortised) | ≤0.15 ms/frame | Hard |
| Locomotion controller + procedural gait | ≤0.5 ms/frame | Hard |
| Foot IK *(PRD-001 §9)* | ≤0.2 ms | Hard |
| Fall ragdoll spike *(PRD-001 §9)* | ≤2 ms, ≤1 per 10 min | Hard |
| **Total physics + petlife CPU** | **≤1.5 ms on M-series/i5** *(PRD-001 §9)* | Hard |
| Idle (pet asleep) | ≤1.5% of one core *(PRD-001 §14.3)* | Hard |
| P95 frame time | ≤16.6 ms on reference hardware *(PRD-001 §15)* | Hard |
| Determinism | Fixed-step 120 Hz sim + render interpolation; zero visible pops 30–144 fps *(PRD-001 §9.1 rule 5)* | Hard |

### 11.2 Quality-preset scaling (extends PRD-001 §11 presets)
| Preset | Nav rate | Ragdoll bodies | Hang/climb | Play systems |
|---|---|---|---|---|
| Low | 3 Hz | 8-body simplified | Climb only (no hang) | Cursor play + zoomies (no hide & seek) |
| Medium | 5 Hz | 12-body *(PRD-001)* | Full | Full |
| High/Ultra | 5 Hz + per-frame lookahead | 12-body + richer self-right | Full + shimmy flourishes | Full |

**Behaviour parity principle:** presets change *fidelity*, never *personality*. A Low-preset pet makes the same decisions; it just executes them with fewer samples.

### 11.3 Memory
NavGraph + terrain cache ≤ 12 MB; animation clip working set per PRD-001 M2 LOD plan; total idle RAM ≤ 220 MB *(PRD-001 §14.3)*.

### 11.4 Accessibility contract (extends PRD-001 §13)
- **Reduce Motion:** leaps/tumbles/zoomies/hops replaced with cross-fade travel or in-place swaps; falls → "settles gently"; physics runs low-amplitude *(PRD-001 §13)*.
- **High Contrast:** outline pass on all poses so hang/jump silhouettes stay legible.
- **Screen reader:** zone + activity exposed as text ("Pet is on the window edge, looking at the cursor") — no information by animation alone *(PRD-001 §13)*.
- **Photosensitivity:** no luminance spikes on any landing/fall effect; fall does not shake the screen *(PRD-001 §13)*.

---

## 12. Acceptance Criteria

**Quantitative (release-blocking)**
| ID | Criterion | Target |
|---|---|---|
| AC-1 | 24-h soak with synthetic window churn: unrecoverable states | 0 |
| AC-2 | Stuck-watchdog re-spawns | < 1 per 100 pet-hours |
| AC-3 | Fall incident → walking | ≤ 1.4 s p95 |
| AC-4 | Terrain sync after window change | ≤ 300 ms p95 |
| AC-5 | Cursor occlusion during play/locomotion | 0 incidents in the 30-min review |
| AC-6 | Falls/zoomies during protected windows (meeting, share, >60 WPM typing) | 0 |
| AC-7 | Click-through accuracy *(PRD-001 §15)* | ≥ 99.5% |
| AC-8 | Frame-time P95 / pop review | PRD-001 §15 targets (≤16.6 ms / zero pops) |

**Qualitative ("feel" tests, hallway N=20 — extends PRD-001 §15)**
| ID | Test | Target |
|---|---|---|
| Q-1 | Watch 10 min unscripted, then describe what it was doing | ≥70% use motivated language ("exploring", "watching", "playing", "looking for something") vs. "random" |
| Q-2 | See one fall incident clip | ≥80% describe as "clumsy/alive/funny", 0% as "bug" |
| Q-3 | Play hide & seek with no instructions | ≥90% understand the game and complete a round |
| Q-4 | See the window-close-under-pet event | ≥85% say "it handled that" (trust), ≤10% say "it glitched" |
| Q-5 | Believability Index *(PRD-001 v2 §15)* gate | ≥ 70 before ship |

---

## 13. QA & Test Plan

1. **Headless soak harness (CI, nightly):** 24-h simulated desktop churn (windows open/close/move every 2–7 s; taskbar auto-hide cycles; monitor hot-plug events; DPI switches). Assert: zero stuck states, zero NaN, zero out-of-bounds, watchdog metrics within limits. Runs at 100× real-time on a compute node.
2. **Determinism/replay tests:** recorded terrain event logs replayed through the sim; golden-frame hashes at fixed steps; fails on any pop beyond tolerance *(PRD-001 §9.1 rule 5)*.
3. **Performance harness:** per-subsystem timers on the reference matrix (integrated / MX-class / RTX 3050 / M1–M3 per PRD-001 presets); budget gates run as CI checks — a regression over budget fails the build.
4. **OS/DPI matrix (manual + automated UI):** Win11 at 100/125/150/200% DPI, auto-hide taskbar on/off, Snap layouts; macOS 15 notch, Stage Manager, Spaces, auto-hide Dock; 2-monitor mixed-DPI for hop tests.
5. **The 30-min pop review** *(PRD-001 risk mitigation, budgeted as a full week):* frame-by-frame human review of a recorded session per preset.
6. **The 2-week daily-use novelty test** *(PRD-001 risk table: "pet becomes annoying within a week"):* 20 internal users, live builds, diary + telemetry. This PRD adds specific incident questions: falls per day, hide & seek discovery rate, moments of "get in the way" (target ≤ 15% report any, PRD-001 §15).
7. **Accessibility pass:** Reduce Motion, High Contrast, screen reader flows tested as release gates.

---

## 14. Telemetry & Observability

Privacy rule (PRD-002 §09): **counters and timings only — never content, never window titles, never screenshots.**

| Signal | Purpose |
|---|---|
| `path_requests / path_failures / replans` | Nav health |
| `falls_total, fall_recovery_ms_p50/p95` | AC-3 |
| `watchdog_ladder_steps, respawn_total` | AC-2 |
| `terrain_rebuild_ms_p95, poll_hz` | Budget enforcement |
| `zoomie_count, hide_seek_rounds, discovered/timeout ratio` | Play tuning |
| `forbidden_zone_near_misses` | Anti-nuisance verification |
| `frame_ms_p95, physics_ms_p95` by preset | Perf dashboards |
| Crash/anomaly: solver exceptions, non-finite transforms | Auto-report with full state snapshot (no content) |

Remote kill: the flag service can disable falls, zoomies, or the entire Play Director within one session-refresh window (§15).

---

## 15. Feature Flags, Rollout & Kill Switches

| Flag | Default at ship | Purpose |
|---|---|---|
| `petlife.terrain_v2` | On | Living Desktop Map |
| `petlife.jumps` | On (Low preset: hop-only) | Leap/hop pipeline |
| `petlife.falls` | On (rate-limited) | Fall pipeline |
| `petlife.play.hide_seek` | On after Day 3 of install (trust-gated anyway) | Hide & seek |
| `petlife.play.zoomies` | On | Zoomies |
| `petlife.multi_monitor_hop` | On, per-monitor opt-in | Monitor bridging |
| `petlife.calm_mode` | **Global kill switch** | Disables falls/zoomies/jumps instantly; pet walks + cross-fades only. The "nuclear" response to a bad telemetry week |

Rollout: internal (2 weeks daily-use test) → 5% public → 25% → 100%, with automatic rollback triggers on: watchdog re-spawns > 5 per 100 h, frame-time P95 regression > 10%, or crash-free sessions < 99.5%.

---

## 16. Risk Register

| # | Risk | Impact | Mitigation |
|---|---|---|---|
| R-1 | Transparent compositing fragility across DPI scaling / macOS Spaces *(PRD-001 top risk)* | High | Owned by PRD-001 M0 spike; Petlife cannot start zone transitions until M0 passes its gate |
| R-2 | Window-rect polling needs macOS accessibility permissions *(PRD-001 risk)* | Medium | Taskbar-only fallback mode on macOS v1 *(PRD-001 mitigation kept)*; hide & seek degrades to den-only hiding |
| R-3 | Physics popping at variable framerates *(PRD-001 risk)* | High | Fixed-step 120 Hz + interpolation *(kept)*; 30-min pop review is release-blocking |
| R-4 | Wayland lacks reliable global window geometry | Medium | Polling fallback with reduced terrain (floor + edges only); flag `petlife.terrain_v2` stays off; Linux ships "Lite" later *(PRD-001 §14.1 Godot path)* |
| R-5 | Falls/zoomies during a client moment (bad screenshot for us) | High | §7.3 protected-window zero-incident guarantee + `calm_mode` kill switch + meeting detection from PRD-001 §10.2 |
| R-6 | Hide & seek reads as "the pet disappeared" (bug, not game) | Medium | Legibility rule (§8.1: ear/tail visible on a timer) + pet card line ("Hiding. Behind the browser.") per PRD-002 expression rules |
| R-7 | Novelty decay *(PRD-001 risk, kept)* | High | Play systems are *content*, but the real retention driver is PRD-002 memory — Petlife must never out-shout the relationship layer |
| R-8 | Nav thrash under heavy window churn (designers with 40 windows) | Medium | Dirty-region coalescing, 5 Hz nav cap, freeze-until-stable rule (§9) |

---

## 17. Milestones & Team

Petlife is delivered *inside* PRD-001's plan, not beside it:

| Petlife track | Maps to PRD-001 milestone | Scope | Duration |
|---|---|---|---|
| L1 — Terrain + Nav | **M1 (grey-box body)** | Living Desktop Map, NavGraph, walk/trot on taskbar + floor, watchdog skeleton | 4 wks *(shared with M1)* |
| L2 — Jumps & Climbs | M1→M3 | Hop/leap/refusal solver, climb/hang/shimmy, zone transitions | 3 wks |
| L3 — Falls & Recovery | **M4 (interaction joy)** | Fall pipeline, ragdoll self-right, rate limits, sure-footed mode | 2 wks |
| L4 — Play Director | **M4** | Hide & seek, zoomies, cursor-play routing through nav | 3 wks |
| L5 — Hardening | **M5 (it respects you) + M6** | Soak harness, determinism/replay, perf gates, accessibility contract, calm_mode, rollout | 3 wks |

Team: 1 gameplay engineer (nav + play), 1 physics/graphics engineer (falls + IK), 0.5 tech artist (clips per PRD-001 §8.3 volume target: the ~15 procedural systems and ~60 clips inventory is unchanged — Petlife consumes it), 0.5 QA automation. Total elapsed time is *absorbed* into PRD-001's 24–29 week plan; this PRD adds ~2 weeks of hardening that I recommend taking out of PRD-001's polish buffer rather than extending the schedule.

---

## 18. Open Questions

1. **Ride-the-dragging-window (§9):** delightful Shimeji inheritance, or one more way to end up somewhere weird mid-meeting? My recommendation: ship it behind `petlife.jumps` flag, default off for the first release, on after the 2-week daily-use test clears it.
2. **Fall probability personality modulation (§7.1):** a clumsy pet is endearing (screenshot bait, US-4) but risks reading as buggy on day one. Do we clamp misstep ≤3% until Day 3 of install, then let personality variance open up?
3. **Hide & seek scoring:** I spec'd deliberately *no score, no win counter* (Law 9). The board may want a playful meta-layer. If so, it lives in PRD-002's memory as *relationship flavour*, never as a game UI.
4. **How far does "terrain" go in v1?** Items on the desktop (files, icons) as tiny obstacles — cute, but they churn constantly and add nav cost. My recommendation: ignore icons entirely in v1; treat only windows/taskbar/edges as terrain.

---

### Appendix A — Core Data Structures

```
TerrainRegion { id, class, rect|polygon, z_layer, base_cost, friction,
                walkable, forbidden_reason?, last_stable_at }
NavEdge      { from, to, traversal: WALK|HOP|LEAP|CLIMB|SLIP|BRIDGE,
                cost, reach_required, requires_sure_footed: bool }
NavRequest   { goal_region, urgency: AMBIENT|ACTIVE|SAFETY, timeout }
JumpPlan     { type, apex, air_time, windup_ms, target_subrect, fallback: LOOK }
FallIncident { trigger, ragdoll_profile, impact_target, rate_limit_bucket }
PlaySession  { kind: HIDE_SEEK|ZOOMIES|CURSOR_PLAY, started_at,
                abort_conditions[], legibility_timer_ms }
WatchdogState{ last_progress_at, ladder_step, respawn_count_24h }
```

### Appendix B — Tuning Table (initial values, all play-tested at L5)

| Parameter | Value | Notes |
|---|---|---|
| Edge misstep base rate | 3% per traverse | Boldness ±, Day-3 clamp (open question 2) |
| Fall rate limit | 1/10 min ambient, 0 in protected windows | §7.3 |
| Fall → walking p95 | ≤1.4 s | AC-3 |
| Jump wind-up | 120–250 ms | PRD-001 §8.1 anticipation |
| Leap reach | ≤2.2 bl horizontal | §6.3 |
| Hang max duration | 8 s | §6.4 |
| Hide & seek wait | 20–60 s | §8.1 |
| Hide legibility peek | 200 ms visible / 12–18 s interval | Law 6 |
| Hide & seek frequency | 1 round / 4 h user-initiated; 1 / 48 h pet-initiated | Anti-nuisance |
| Zoomies | 6–10 s, ≤1 per dusk | PRD-001 v2 ethogram |
| Stuck watchdog timeout | 5 s | §7.4 |
| Re-spawn cross-fade | 250 ms | Accessibility-safe |
| Nav replan lookahead | 1.2 bl | §6.2 |
| Terrain poll (fallback) | 4 Hz → 2 Hz degraded → 0.2 Hz hidden | §5.2 |

---

One closing note for engineering: this PRD deliberately contains **no new animation, physics, or rendering inventions**. Every clip it consumes is already in PRD-001 §8.3's inventory; every physics system it touches is already budgeted in PRD-001 §9; every state it adds is a thin wrapper over PRD-001 §8.2's machine. Petlife's job is narrower and harder than invention: **making the desktop a place where a creature can live for a year without a single incident that breaks the spell.** That is what "production ready" means here.