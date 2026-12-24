"use strict";

// A simulated soak of Nyx pet life (PET-PRD-003 AC-1, AC-2, AC-6): the engine runs under a fake clock for many hours
// of window churn, busy spells, display changes, sleep and wake, drags and a wandering cursor. The invariants are
// checked every 250 ms of simulated time. NYX_PET_SOAK_HOURS changes the span (default 24) and NYX_PET_SOAK_SEED the run.

const test = require("node:test");
const assert = require("node:assert");
const { createPetLife } = require("../src/nyx-pet-life");
const { computeLedges, ledgeAt } = require("../src/nyx-pet-world");
const { createSceneDirector } = require("../src/nyx-pet-scenes");
const { fakeWorld, WA, mulberry32 } = require("./helpers/nyx-pet-life-world");

const HOURS = Number(process.env.NYX_PET_SOAK_HOURS) || 24;
const SEED = Number(process.env.NYX_PET_SOAK_SEED) || 20261223;
const STEP_MS = 250;
const PET = 200;
const CLOCK_START = new Date(2026, 11, 23, 8, 0, 0).getTime();

for (const scenes of [false, true]) test(`pet life survives ${HOURS} simulated hours of window churn, busy spells, display changes and sleep (seed ${SEED}${scenes ? ", with scenes and grounded homes" : ""})`, { timeout: 600000 }, async (t) => {
  const rnd = mulberry32(SEED);
  const range = (lo, hi) => lo + rnd() * (hi - lo);
  const logs = [];
  // What the renderer would be holding on the pet, from the effects the engine sends (src/nyx-pet-fx.js: windup and
  // topple are held until a landing or a reset, a fade stays until the next fade or a reset).
  const fxState = { held: false, faded: false, clipped: false, count: 0 };
  let clipOverlaps = 0; // clip payloads with two rectangles that overlap (the renderer's even-odd path would draw the pet there)
  let inputIgnored = false; // the input window ignores the mouse (the pet is hiding)
  let inputCalls = 0;
  const fxLog = [];
  const noteFx = (p) => {
    fxState.count++;
    fxLog.push(`${p.kind}${p.deg ? ":" + p.deg : ""}${p.to !== undefined ? ":" + p.to : ""}@${w.deps.now()}`);
    if (fxLog.length > 12) fxLog.shift();
    if (p.kind === "windup" || p.kind === "topple") fxState.held = true;
    else if (p.kind === "land") fxState.held = false;
    else if (p.kind === "reset") { fxState.held = false; fxState.faded = false; fxState.clipped = false; }
    else if (p.kind === "clip") {
      fxState.clipped = Array.isArray(p.rects) && p.rects.length > 0;
      const r = p.rects || [];
      for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) {
        if (r[i].x < r[j].x + r[j].w && r[j].x < r[i].x + r[i].w && r[i].y < r[j].y + r[j].h && r[j].y < r[i].y + r[i].h) clipOverlaps++;
      }
    }
    else if (p.kind === "fade") fxState.faded = p.to < 1;
  };
  let areas = WA;
  const right = () => areas[areas.length - 1].x + areas[areas.length - 1].width;
  const w = fakeWorld({
    random: mulberry32(SEED + 1),
    log: (m) => logs.push(m),
    getWorkAreas: () => areas,
    getCursor: () => w.world.cursor,
    playFx: noteFx,
    setInputIgnored: (on) => { inputIgnored = on === true; inputCalls++; },
    clock: () => new Date(CLOCK_START + w.deps.now()), // a day that starts at 08:00: it has an evening in it
    cursorLook: () => true,
    rideWindows: () => SEED % 2 === 1, // odd seeds ride dragged windows, even seeds step off
    playHide: () => SEED % 2 === 1, // and odd seeds let the pet start a round of hide and seek itself
    clampHome: (h) => ({ x: Math.min(Math.max(h.x, 0), right() - PET), y: Math.min(h.y, 840) }),
  });
  if (scenes) {
    const director = createSceneDirector({ random: mulberry32(SEED + 2), clock: () => new Date(CLOCK_START + w.deps.now()) });
    w.deps.direct = (ctx) => director.direct(ctx);
    w.deps.groundHome = () => true;
  }
  w.world.cursor = { x: 100, y: 100 };
  const moves = [];
  const realMove = w.deps.moveWindow;
  w.deps.moveWindow = (x, y, size) => { moves.push([x, y]); if (moves.length > 400) moves.shift(); realMove(x, y, size); };
  let lastFallAt = -Infinity;
  const note = w.deps.log;
  w.deps.log = (m) => { if (/: fall \(/.test(m)) lastFallAt = w.deps.now(); note(m); };
  const life = createPetLife(w.deps);
  life.setEnabled(true);

  let nextId = 100;
  const newWindow = () => ({ id: ++nextId, x: Math.round(range(0, right() - 400)), y: Math.round(range(150, 800)), width: Math.round(range(300, 900)), height: Math.round(range(250, 600)) });
  let dragging = null; // { win, until }
  function churn(now) {
    const list = w.world.windows;
    const op = rnd();
    if (op < 0.3 && list.length < 10) list.unshift(newWindow());
    else if (op < 0.5 && list.length) list.splice(Math.floor(rnd() * list.length), 1);
    else if (op < 0.7 && list.length) {
      const win = list[Math.floor(rnd() * list.length)];
      win.x = Math.round(Math.min(Math.max(win.x + range(-200, 200), 0), right() - 300));
      win.y = Math.round(Math.min(Math.max(win.y + range(-150, 150), 100), 900));
    } else if (op < 0.8 && list.length) {
      const win = list[Math.floor(rnd() * list.length)];
      win.width = Math.round(range(300, 900));
      win.height = Math.round(range(250, 600));
    } else if (op < 0.9 && list.length) {
      list.unshift(list.splice(Math.floor(rnd() * list.length), 1)[0]); // raised to the front
    } else if (list.length) {
      dragging = { win: list[Math.floor(rnd() * list.length)], until: now + range(1000, 4000) };
    }
  }

  const setActivity = (kind) => {
    w.world.level = kind;
    w.world.idleMs = kind === "busy" ? 400 : kind === "away" ? 6 * 60000 : 120000;
  };

  const total = HOURS * 3600000;
  const next = { window: 0, cursor: 0, gate: range(1, 3) * 3600000, focus: range(30, 90) * 60000, round: range(10, 30) * 60000, activity: range(60000, 600000), display: range(2, 5) * 3600000, suspend: range(2, 4) * 3600000, drag: range(40, 90) * 60000 };
  let lastEventAt = 0;
  let gateOpenAt = 0; // when a closed gate (Sleep, a fullscreen app) opens again
  let focusFreeAt = 0; // when a Nyx window, holding the focus, lets go
  let busyFor = 0;
  let leftOn = 0; // steps in a row an idle pet has had an effect left on it
  let clipLeft = 0; // steps in a row the pet has been clipped, or the input window ignored, with no round on
  let prevDist = 0;
  let prevHome = "";
  let still = 0; // steps the pet and the windows have not changed
  let stillKey = "";
  const dist = () => Math.hypot(w.world.bounds.x - w.world.home.x, w.world.bounds.y - w.world.home.y);
  const started = Date.now();
  const context = () => ` | fx: ${JSON.stringify(fxLog)} recent: ${JSON.stringify(logs.slice(-6))} moves(every 20th of last 400): ${JSON.stringify(moves.filter((_, i) => i % 20 === 0))} last: ${JSON.stringify(moves.slice(-3))} art: ${JSON.stringify(w.world.shown.slice(-4))} level: ${w.world.level} home: ${JSON.stringify(w.world.home)}`;

  for (let now = 0; now < total; now += STEP_MS) {
    if (now >= next.window) { churn(now); next.window = now + range(2000, 7000); }
    if (dragging) {
      if (now >= dragging.until) dragging = null;
      else dragging.win.x += Math.round(range(-12, 12));
    }
    if (now >= next.cursor) {
      const b = w.world.bounds;
      w.world.cursor = rnd() < 0.15 ? { x: b.x + 100 + range(-60, 60), y: b.y + 150 + range(-60, 60) } : { x: range(0, right()), y: range(0, 1040) };
      next.cursor = now + range(1000, 3000);
    }
    if (now >= next.activity) {
      const roll = rnd();
      if (w.world.level === "present") setActivity(roll < 0.7 ? "busy" : "away");
      else setActivity("present");
      next.activity = now + (w.world.level === "busy" ? range(20000, 300000) : range(60000, 1200000));
    }
    if (now >= next.round) {
      life.hideAndSeek(); // the owner chose Find me: refused when busy, away or with no window in reach
      next.round = now + range(10, 30) * 60000;
    }
    if (now >= next.gate) {
      w.world.gate = false;
      gateOpenAt = now + range(5000, 120000);
      next.gate = gateOpenAt + range(1, 3) * 3600000;
    }
    if (!w.world.gate && now >= gateOpenAt) w.world.gate = true;
    if (now >= next.focus) {
      w.world.canAnimate = false;
      focusFreeAt = now + range(3000, 60000);
      next.focus = focusFreeAt + range(30, 90) * 60000;
    }
    if (!w.world.canAnimate && now >= focusFreeAt) w.world.canAnimate = true;
    if (now >= next.display) {
      areas = areas.length === 2 ? [WA[0]] : WA;
      life.onDisplaysChanged();
      next.display = now + range(2, 5) * 3600000;
      lastEventAt = now;
    }
    if (now >= next.suspend) {
      life.onSuspend();
      life.onResume();
      next.suspend = now + range(2, 4) * 3600000;
      lastEventAt = now;
    }
    if (now >= next.drag) {
      life.onDragStart();
      const tops = w.world.windows.filter((win) => win.width >= 300);
      if (tops.length && rnd() < 0.5) {
        // dropped on a window top: its home then follows that window
        const win = tops[Math.floor(rnd() * tops.length)];
        // A drop is where the owner can see the pet: a window left on a screen that was unplugged is not one (the pointer is on a screen).
        w.world.bounds = { x: Math.min(Math.round(win.x + range(0, win.width - PET)), right() - PET), y: win.y - PET, width: PET, height: PET };
      } else {
        w.world.bounds = { x: Math.round(range(0, right() - PET)), y: Math.round(range(200, 840)), width: PET, height: PET };
      }
      life.onDragEnd();
      next.drag = now + range(40, 90) * 60000;
      lastEventAt = now;
    }

    await w.advance(STEP_MS);

    const b = w.world.bounds;
    assert.ok([b.x, b.y, b.width, b.height].every(Number.isFinite), `finite bounds at ${now} ms`);
    if (now - lastEventAt > 6000) {
      assert.ok(areas.some((a) => b.x < a.x + a.width && b.x + b.width > a.x && b.y < a.y + a.height && b.y + b.height > a.y), `on a screen at ${now} ms: ${b.x},${b.y}${context()}`);
    }
    // Nothing stays on a pet that is standing still: a squash, topple or fade held on an idle pet for a whole second is a
    // leak (the first squash of a trip is held for up to 250 ms while the art still reads idle).
    // The same goes for a squash or topple still held once the art no longer shows a jump or a fall (a walk home, a run).
    const airborne = /jump|fall/.test(w.world.shown[w.world.shown.length - 1] || "");
    leftOn = (fxState.held && !airborne) || (fxState.faded && w.world.state === "idle") ? leftOn + 1 : 0;
    assert.ok(leftOn < 4, `an effect is left on the pet at ${now} ms (held ${fxState.held}, faded ${fxState.faded}, art ${w.world.shown[w.world.shown.length - 1]})${context()}`);
    // Hide and seek leaves nothing behind: a clip on the pet, or the input window ignoring the mouse, for a whole second
    // after the round is over is a leak (the owner could not grab the pet, or the pet would stay half drawn).
    clipLeft = !life.isInRound() && (fxState.clipped || inputIgnored) ? clipLeft + 1 : 0;
    assert.ok(clipLeft < 4, `the pet is still clipped or its input window still ignores the mouse after a round, at ${now} ms (clip ${fxState.clipped}, input ignored ${inputIgnored})${context()}`);
    assert.strictEqual(clipOverlaps, 0, `a clip payload had overlapping rectangles at ${now} ms${context()}`);
    busyFor = w.world.level === "busy" ? busyFor + STEP_MS : 0;
    const d = dist();
    // A new home (the surface under it left) is a fall to it, not a walk away from home.
    const homeKey = JSON.stringify(w.world.home);
    if (homeKey !== prevHome) prevDist = d;
    prevHome = homeKey;
    // A pet that has rested for 3 s stands on something the owner can see, inside one screen.
    const key = JSON.stringify([b.x, b.y, w.world.windows, areas.length]);
    still = key === stillKey && w.world.state === "idle" && !dragging && !life.isInRound() ? still + 1 : 0;
    stillKey = key;
    if (still >= 12 && w.world.gate && w.world.canAnimate && now - lastEventAt > 6000 && !dragging) {
      assert.ok(areas.length < 2 || b.x + 200 <= 1920 || b.x >= 1920, `across a screen edge at ${now} ms: ${b.x},${b.y}${context()}`);
      const ledges = computeLedges({ workAreas: areas, windows: w.world.windows, petHeight: 150, minWidth: 100 });
      if (scenes) assert.ok(ledgeAt(ledges, b.x + 100, b.y + 200), `floating at ${now} ms: ${b.x},${b.y}${context()}`);
    }
    if (busyFor >= 2000 && now - lastEventAt > 6000 && now - lastFallAt > 2000) { // a fall leaves the old home behind
      assert.ok(d <= prevDist + 1, `busy for ${busyFor} ms and the pet moved away from home (${prevDist.toFixed(0)} -> ${d.toFixed(0)} px) at ${now} ms${context()}`);
    }
    prevDist = d;
  }

  // Quiet end: the owner works for two minutes and the pet is home.
  dragging = null;
  w.world.gate = true;
  w.world.canAnimate = true;
  setActivity("busy");
  await w.advance(120000);
  // within the engine's own tolerance: a trip cancelled a few pixels short of home is at home
  assert.ok(Math.abs(w.world.bounds.x - w.world.home.x) <= 6 && Math.abs(w.world.bounds.y - w.world.home.y) <= 6, `home at the end: ${JSON.stringify([w.world.bounds, w.world.home])}`);
  const stats = life.stats();
  assert.ok(!fxState.held && !fxState.faded, "no effect left on the resting pet at the end");
  assert.ok(!fxState.clipped && !inputIgnored, "no clip and a listening input window at the end");
  if (HOURS >= 2) assert.ok(stats.rounds > 0, "the soak played hide and seek at least once");
  if (HOURS >= 24) assert.ok(stats.zoomies > 0, "the soak had zoomies at least once");
  t.diagnostic(`${HOURS} simulated h in ${((Date.now() - started) / 1000).toFixed(1)} s; ${JSON.stringify(stats)}; effects ${fxState.count}; missteps ${logs.filter((m) => m.includes("misstep")).length}; ride and pet-started rounds ${SEED % 2 === 1 ? "on" : "off"}; input toggles ${inputCalls}`);
  assert.deepStrictEqual(stats.ladder, [0, 0, 0, 0], "the watchdog never had to step in");
  const failed = logs.filter((m) => m.includes(" failed: "));
  assert.deepStrictEqual(failed, [], "no dependency call threw");
  life.dispose();
});
