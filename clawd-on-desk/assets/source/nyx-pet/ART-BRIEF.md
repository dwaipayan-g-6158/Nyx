# Nyx pet art brief

The Nyx pet is a Codex pet package in this folder: `pet.json` plus `spritesheet.png`.
`spritesheet.png` is not here yet. Until it exists, and until it validates with every row
animating, cybercat stays the default theme (plan B Task 12).

## Character

- Start from `assets/source/nyx-base.png`: the violet creature with a spiky crest and a curled tail.
  Leave out the "Desk Pet" label.
- Outline in Midnight #0B0D14. Accents in Electric Violet #8B5CF6 and Cyber Cyan #22D3EE.
  Use Lavender #C4B5FD for highlights.
- The pet needs a readable face and small paws or feet. The base image has neither limbs nor a
  visible bottom edge, so waving and running cannot be drawn from it as it stands.

## Format

- One 1536x1872 RGBA PNG: 8 columns by 9 rows of 192x208 cells, non-interlaced, 8 bits per
  channel.
- Every frame shares one baseline: the feet rest about 8 px above the bottom of the cell.
  Keep the body centred.
- Fully transparent background. Unused cells (right of each row's last frame) stay at alpha 0.
- The renderer shows the cell at about 1:1, so keep detail readable at 192x208.

## Rows (ATLAS_ROWS order, frame counts fixed)

| Row | Key | Frames | Shows | Nyx use |
|---|---|---|---|---|
| 0 | idle | 6 | breathing, one blink, a tail flick | idle, sleeping, speaking, remembering |
| 1 | running-right | 8 | a run cycle facing right | roaming and dragging to the right |
| 2 | running-left | 8 | the same, facing left | roaming and dragging to the left |
| 3 | waving | 4 | a paw wave as a greeting | reminder |
| 4 | jumping | 5 | squash, a hop up, a land | success |
| 5 | failed | 8 | concerned and drooping, never alarming | error, confused |
| 6 | waiting | 6 | ears up, attentive | listening, agent notification |
| 7 | running | 6 | busy, thinking: a quick bob, cyan dots | thinking, agent working |
| 8 | review | 6 | eyes scanning left and right | reading, agent thinking |

Frame timings come from `ATLAS_ROWS` in `src/codex-pet-adapter.js`. The last frame of each
row holds longest, so make it a resting pose.

## Delivery and acceptance

1. Export frames as `<rowKey>-<n>.png` (n from 0) at 192x208 RGBA into one folder.
2. `node scripts/make-pet-atlas.cjs pack --frames <folder> --out assets/source/nyx-pet/spritesheet.png`
3. `node scripts/make-pet-atlas.cjs validate assets/source/nyx-pet` exits 0. Its row check
   (`checkAnimates`) passes when no frame is under 1% opaque and no row repeats a single frame.
4. `node scripts/make-pet-atlas.cjs theme assets/source/nyx-pet --id nyx --out themes`, then
   `node --test test/bundled-pets.test.js`.
5. QA captures each row in dev Nyx. Only then can Task 12 make `nyx` the default for new profiles.

## Procedural stand-in

`node scripts/make-nyx-pet-frames.cjs --out <folder>` draws a first pass from
`nyx-base.png`: the still body squashed, stretched, tilted and bobbed per row, with cyan
thinking dots. It passes `validate`, but it is the same still image moving around, with no
wave, blink or run cycle. It is a reference for timing and placement, not the shipped art,
so it is not packed into this folder.
