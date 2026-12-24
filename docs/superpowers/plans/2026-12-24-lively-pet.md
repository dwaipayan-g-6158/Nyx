# Lively Pet Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Use every animation of every pet, keep the pet roaming while agents work, and make its motion smooth.

**Architecture:** A pure deck module lists and deals a theme's art; the scene director adds a dealt card to each scene; the engine runs it. state.js gains an art layer that draws over a working state without changing it.

**Tech Stack:** Electron, Node test runner. No new dependencies.

**Spec:** docs/superpowers/specs/2026-12-24-lively-pet-design.md

## Global Constraints
- Nyx behaviour in `src/nyx-*.js`; upstream files get the smallest edits. Settings writes go through the controller.
- Never touch `%APPDATA%\nyx`. Commits: plain imperative sentence, no Claude trailer.

## Review Focus
- An agent finishing mid-walk: the finished art shows at once, once, and the pet goes home.
- An agent going idle mid-walk: the walk goes on, no standing art gliding.
- Theme switched mid-deck: the old pet's files are never shown.
- A pet with no mini mode, no reactions or no idle extras still gets a deck.
- Pinned in mid-air: acts play, the position does not change.

### Task 1: Deck
Create `src/nyx-pet-deck.js`, test `test/nyx-pet-deck.test.js`.
Produces `artItems(theme) -> [{ files, kind, alert, steps: [{ file, ms }] }]` (kind: idle|work|happy|touch|stumble|wait|nap|peek) and `createArtDeck({ random }) -> { deal(items, allow), note(file) }`.
- [ ] RED: every distinct card file of all themes is covered; deal gives each once before repeating and never the same twice in a row; a refused item stays first in line.
- [ ] GREEN, commit.

### Task 2: Scenes and engine
Modify `nyx-pet-scenes.js`, `nyx-pet-life.js` (act and peek legs take `file`; pinned branch; deps `artItems`, `agentWorking`).
- [ ] RED: per bundled theme, all files on screen within 15 simulated minutes; pinned variant in place; working variant without alert art.
- [ ] GREEN, commit.

### Task 3: Roaming while agents work
`nyx-activity.js` classifyActivity signal `roamWhileWorking`; `state.js` showPetArt/endPetArt/isPetArtShown; setting `nyxPetRoamWhileWorking` in prefs, actions, General tab, i18n; `main.js` wiring.
- [ ] RED: working events do not replace the walk; attention, error and notification do; idle mid-walk continues; end returns the working art.
- [ ] GREEN, commit.

### Task 4: Smooth motion
`nyx-pet-life.js`, `nyx-pet-hop.js`, `mini.js` timers; walk easing; renderer cross-fade; free-roam shake off under pet life.
- [ ] RED: first and last steps of a walk are smaller than the middle; timers ask for 8 ms; renderer holds the old art under the new.
- [ ] GREEN, commit. Measure in real Electron.

### Task 5: Docs, version 2.8.0, full gates, review, CI build.
