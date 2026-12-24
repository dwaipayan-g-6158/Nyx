# Pet magic: a grounded, screen-aware pet (design)

Date 2026-12-24. Owner's goal: the pet is screen aware, does something new each time, and feels elegant and magical to
someone who installs Nyx. Builds on 2026-12-23-petlife-design.md.

## Seen on the installed 2.6.x
- The pet floats about 95 px above the taskbar and window tops, and its click box sits about 45 px left of the art:
  Cyber Cat declares no box for where its art is, and its hit boxes are in image pixels while its viewBox is 500.
- Walking plays the dragging art. A mid-air home makes each trip a straight drop and a long leap back.
- With snapped or maximised windows there are only floors, and all 500 simulated plans opened with a fall.

## Approaches
- A: fix the body only. Looks right, no more aware.
- **B (owner's pick):** A, plus reactions to the screen: front app's category and windows opening, closing, moving and
  maximising, combined into scenes that do not repeat.
- C: B plus Claude looking at screenshots. Rejected: client work on screen, cost per look.

## Design
1. **Ground.** A theme may name `standBox` (viewBox units): where its standing art is. It feeds the existing visible
   margins without switching the renderer to the normalised layout. Cyber Cat gets one and corrected hit boxes.
2. **Home on a surface.** A drop in mid-air falls to the surface below, and that becomes home. A saved mid-air home
   settles the same way.
3. **Movement without new art.** A waddle while walking, on the existing effects channel. Cyber Cat walks with its
   standing art and jumps with its happy art.
4. **Particles.** A canvas in the pet window: dust, sparkles, hearts, notes, stars, bubbles, fireflies, confetti. No
   library. Nothing under Reduce motion, nothing runs between bursts.
5. **Senses** (`nyx-pet-senses.js`). Window rects, and the front app's category from its executable name. The name is
   mapped in memory and dropped: never logged, stored or sent. No titles, no pixels. Setting "Notice what I'm doing",
   on by default; off means no category and no reactions.
6. **Scenes** (`nyx-pet-scenes.js`, pure). A scene is a place (corner, beside or under a window, on its top, here), an
   activity (the theme's own state art), a particle effect and a body motion. Events and app categories choose among
   them; the last 20 are never repeated. Never the error, notification, thinking or working art: those report agents. Sweeping, juggling and carrying are used
   too: they also stand for subagents, compaction and worktrees, but scenes only run while no agent is working.
   About 30 % of ordinary trips are still planned by `planTrip` (monitor visits, peeks, slips, several stops).

## Calls
- Busy rules are unchanged, agent work included.
- A window top is reachable at any height, by a longer sparkling leap.
- Out of scope: Claude vision, new drawn art, hide-and-seek changes, macOS.

## Success
Feet within 6 px of the surface on screen; no repeated scene within 20; a reaction within a few seconds of opening a
window while quiet; tests and CI green.

## Added 2026-12-24 (2.7.2): the resting rule

A resting pet stands on a visible surface, entirely inside one screen, unless pinned (the screen part still holds),
dragged, in mini mode or stepped aside. This replaces two earlier choices: falling no longer waits for the owner to stop
typing or for agents to finish (it waits only while a bubble or the chat is attached), and a covered perch is left
like a closed one. A lost surface means a straight fall, not a hop to another window.
