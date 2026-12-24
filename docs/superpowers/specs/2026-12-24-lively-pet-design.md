# A lively pet: every animation used, roaming while agents work, smooth motion (design)

Date 2026-12-24. Approved by the owner in conversation (option A). Builds on 2026-12-24-pet-magic-design.md.

## Why
The owner sees a pet that looks stuck on one action. Measured on the installed 2.7.5:
- "Stay here" was on, and a pinned pet takes no trips at all.
- Any working agent state counts as busy, so the pet stands still while Claude works.
- In two simulated quiet hours pet life showed 5-8 of a pet's 12-27 animation files.
- Moves were set about 32 times a second: `setTimeout(16)` fires every ~31 ms here (median), `setTimeout(8)` every 16.4 ms.
- Any art pet life shows, sitting included, also got the 3 px free-roam shake; art changes were hard cuts.

## Approaches
- **A (owner's pick):** keep roaming while an agent works, at half the pace; alerts interrupt at once; a switch turns it off.
- B: stay home while an agent works but vary the poses. Still looks stuck for most of the day.
- C: new variety only while no agent works. Same problem.

## Design
1. **Art deck** (`nyx-pet-deck.js`, pure). From the active theme, the distinct files behind the override cards. Each is
   dealt once, shuffled, before any repeats, and never twice in a row. Overridden files count: the active theme has them.
2. **Moments.** A scene plays its activity and then the next card of the deck. Sleep files play as one nap in order.
   Failed art comes after a drop from a window when the pet is on one. Mini art is only shown peeking from an outer right
   screen edge, the way it is drawn.
3. **Alerts keep their meaning.** Error, notification and finished art are never played while an agent works.
4. **Roaming while agents work.** Setting `nyxPetRoamWhileWorking`, on by default. Thinking, working, juggling, sweeping
   and carrying no longer hold the pet; trips and reactions come half as often. The state machine keeps the true agent
   state: pet life draws over it and the working pose returns after each trip. Notification, error, attention and every
   other state draw at once and end the trip. Typing, calls and fullscreen still send it home.
5. **Pinned.** The pet plays deck cards where it stands. No travel, no peeks, no falls.
6. **Smooth motion.** Frames paced for 60 Hz (8 ms timer). Walks and runs speed up and slow down instead of starting at
   full speed. Changes between pet life's art cross-fade over 120 ms with the old frame held underneath. No free-roam
   shake while pet life moves the pet.

## Limits
- A sprite sheet has 4-8 drawn frames per action, so the drawing itself still steps at 7-9 frames a second. Only new art
  changes that.
- 35 cards on a petdex pet are 12 files from 9 drawn rows.

## Success
Every pet, hyper, quiet: each distinct card file on screen within 15 minutes, never the same act twice in a row; the same
with an agent working, alert art excepted, within 30. Frame gap median under 18 ms in real Electron.
