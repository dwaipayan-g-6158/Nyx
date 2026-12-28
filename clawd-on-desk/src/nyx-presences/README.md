# Presences

A presence is a pet made of light or matter, drawn live by `src/nyx-presence.js`. No face, no limbs, no cartoon: it is a thing that watches.
One file here is one presence. `vigil.js` is the one to read first.

## The file

It puts a definition in `NyxPresences[id]` and exports it:

- `id`, `name`, `collection`, `description` (plain words, shown in Settings), `color` (hex, reaches the shaders as `uCol`).
- `layers`: drawn in order. `{ kind: "points", count, vertex, fragment? }`, `{ kind: "tiles", count, corners, vertex, fragment }` (instanced triangles, `gl_InstanceID` and `gl_VertexID`), `{ kind: "field", fragment }` (every pixel; `in vec2 u` in body units, `out vec4 o` premultiplied). Points and tiles add light; a field covers what is under it with its alpha.
- `channels`: its own numbers, `{ rest, hz, damping, flow }`. Each is a spring, so stages flow into each other. In the shaders: `x_<name>`. With `flow: true` it is a speed, and `t_<name>` is how far it has run.
- `stages`: one function per name in `STAGES` (nyx-presence.js), `(t, b) => ({ channel: value })`, plus `look(x, y, t, b)` for the eight look stages. `t` is seconds in the stage. `b` has `vx, vy, speed, going, facing, travelled, clock, impact`. A channel left out goes to its rest value.
- `still`: seconds into a stage its picture is taken (2.4 when left out). `feel`: `lean` in degrees, `squash`. `gain`, `bloom`, `exposure`, `pool` (the dark air that gathers where the light is, so that it reads on white: strength, reach, outer radius; `[0.84, 1.1, 1.7]`).

Shared channels are listed in `CHANNELS`: place, size, tilt (clockwise), gaze, light, form, and provoke, speak, think, alarm, near, voice (`uE uM uH uA uNr uV` in the shaders).

## Space

Body units: the middle is 0, 0 with y up, the body reaches about 1, the ground is at -1.2, and the picture ends at x = ±1.72, y = +1.96 and -1.48, fading out before that. `proj()` applies place, size and tilt to points and tiles; a field gets `u` with them already undone. `uP` is where it attends, -1 to 1. `uVel` is its speed on the screen in body units, softened, about 3 at most.

## Rules

- Never write `uT * something that changes`: the pattern lurches when it changes, and the longer Nyx runs the worse. Give the speed a `flow` channel.
- In mini mode the pet hangs over the right screen edge, and everything right of x = 0.22 is off the screen. The left edge is the same, mirrored. Mini stages keep to the left of that and attend to the left.
- One-shots end in rest: `poke-*` 1.5 s, `double` 1.9 s, `annoyed` 2.2 s, `wave` 2.2 s, `yawn` 3 s, `collapse` 1.5 s, `wake` 1.7 s, `jump` 0.84 s. The others go on for as long as the state lasts, so they loop without a seam.
- `jump`, `fall`, `drag` and the mini stages set `ground: 0`.
- A frame costs at most about 5 ms on Intel graphics (`--speed`).

## Building

```
env -u ELECTRON_RUN_AS_NODE node node_modules/electron/cli.js scripts/build-presence-pets.cjs --write            all pictures and theme.json files
... --pet vigil --sheet out.png            every stage side by side (half dark, half white behind)
... --pet vigil --strip out.png --stage double --seconds 2 --frames 12            one stage over time
... --pet vigil --flow out.png --from idle --to error            one stage becoming another
... --pet vigil --speed
```

The pictures carry a stamp of the source they were drawn from; `test/nyx-presence.test.js` fails when they are out of date.
