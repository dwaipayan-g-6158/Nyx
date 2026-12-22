"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createPetHop, HOP_OUT_MS, HOP_BACK_MS, RING_RADIUS } = require("../src/nyx-pet-hop");

const workArea = { x: 0, y: 0, width: 1920, height: 1040 };
const RING = 380;

// The pet window and its visible hit rect: the hit rect sits 50 px right and 40 px below the window's corner.
function makeWorld(over = {}) {
  const world = {
    pet: { x: 900, y: 500, width: 200, height: 200 },
    blocked: false,
    now: 0,
    frames: [],
    syncs: 0,
    repositions: 0,
    timers: [],
    nextId: 1,
    workArea,
  };
  const hop = createPetHop({
    getBounds: () => (world.pet ? { ...world.pet } : null),
    applyPosition: (x, y) => { world.pet = { ...world.pet, x, y }; world.frames.push([x, y]); },
    syncHitWin: () => { world.syncs += 1; },
    repositionAnchoredSurfaces: () => { world.repositions += 1; },
    getHitRect: (b) => ({ x: b.x + 50, y: b.y + 40, width: 100, height: 120 }),
    getWorkArea: () => world.workArea,
    isBlocked: () => world.blocked,
    schedule: (fn, ms) => { const id = world.nextId++; world.timers.push({ id, fn, at: world.now + ms }); return id; },
    cancel: (id) => { world.timers = world.timers.filter((t) => t.id !== id); },
    now: () => world.now,
    ...over,
  });
  // Runs the scheduled frames in time order until the clock reaches `ms` from now (or nothing is left).
  world.run = (ms) => {
    const limit = world.now + ms;
    for (;;) {
      world.timers.sort((a, b) => a.at - b.at);
      const next = world.timers[0];
      if (!next || next.at > limit) break;
      world.timers.shift();
      world.now = next.at;
      next.fn();
    }
    world.now = limit;
  };
  world.hitOf = () => ({ x: world.pet.x + 50, y: world.pet.y + 40, width: 100, height: 120 });
  return { world, hop };
}

// A ring window of 380 px centred on the pet's hit rect, as the radial controller places it.
function ringOn(hit) {
  return { x: hit.x + hit.width / 2 - RING / 2, y: hit.y + hit.height / 2 - RING / 2, width: RING, height: RING };
}

// Distance from a point to the nearest point of a rect (0 inside it).
function gapBetween(point, rect) {
  const dx = Math.max(rect.x - point.x, 0, point.x - (rect.x + rect.width));
  const dy = Math.max(rect.y - point.y, 0, point.y - (rect.y + rect.height));
  return Math.hypot(dx, dy);
}

const centre = (ring) => ({ x: ring.x + ring.width / 2, y: ring.y + ring.height / 2 });

test("the pet hops to the ring's top right and ends clear of the ring's circle, inside the work area", () => {
  const { world, hop } = makeWorld();
  const ring = ringOn(world.hitOf());
  assert.equal(hop.hop(ring), true);
  world.run(HOP_OUT_MS + 50);
  const hit = world.hitOf();
  assert.ok(gapBetween(centre(ring), hit) >= RING_RADIUS, "no overlap with the circle");
  assert.ok(hit.x > centre(ring).x && hit.y + hit.height < centre(ring).y, "to the right and above the ring's centre");
  assert.ok(hit.x >= 0 && hit.y >= 0 && hit.x + hit.width <= workArea.width && hit.y + hit.height <= workArea.height);
  assert.equal(hop.isHopped(), true);
});

test("the hop is an ease-out arc of about 260 ms that rises above its straight line", () => {
  const { world, hop } = makeWorld();
  hop.hop(ringOn(world.hitOf()));
  assert.equal(world.timers.length, 1, "a frame is waiting");
  world.run(HOP_OUT_MS - 20);
  assert.ok(world.timers.length >= 1, "still hopping just before 260 ms");
  world.run(40);
  assert.equal(world.timers.length, 0, "done by 260 ms");
  const xs = world.frames.map((f) => f[0]);
  for (let i = 1; i < xs.length; i++) assert.ok(xs[i] >= xs[i - 1], "moves one way across");
  const end = world.frames.at(-1);
  assert.ok(Math.min(...world.frames.map((f) => f[1])) < end[1], "rises above where it lands");
  const first = world.frames[0][0];
  const half = world.frames[Math.floor(world.frames.length / 2)][0];
  assert.ok((half - first) / (end[0] - first) > 0.5, "ease-out: more than half the way by the middle frame");
  assert.ok(world.syncs >= world.frames.length && world.repositions >= world.frames.length, "the hit window and anchored surfaces follow every frame");
});

test("a pet too close to the top takes the next free quadrant", () => {
  const { world, hop } = makeWorld();
  world.pet = { x: 900, y: 40, width: 200, height: 200 };
  const ring = ringOn(world.hitOf());
  assert.equal(hop.hop(ring), true);
  world.run(HOP_OUT_MS + 50);
  const hit = world.hitOf();
  assert.ok(hit.y > centre(ring).y, "below the ring's centre, since both upper corners would leave the screen");
  assert.ok(gapBetween(centre(ring), hit) >= RING_RADIUS);
});

test("a pet near the right edge takes the top left", () => {
  const { world, hop } = makeWorld();
  world.pet = { x: 1700, y: 500, width: 200, height: 200 };
  const ring = ringOn(world.hitOf());
  assert.equal(hop.hop(ring), true);
  world.run(HOP_OUT_MS + 50);
  const hit = world.hitOf();
  assert.ok(hit.x + hit.width < centre(ring).x && hit.y + hit.height < centre(ring).y, "above and left of the centre");
});

test("it stays put when no corner fits the work area, or when the pet already clears the ring", () => {
  const tight = makeWorld();
  tight.world.workArea = { x: 800, y: 400, width: 420, height: 420 };
  assert.equal(tight.hop.hop(ringOn(tight.world.hitOf())), false);
  assert.equal(tight.world.frames.length, 0);
  assert.equal(tight.hop.isHopped(), false);

  const clear = makeWorld();
  const far = { x: 100, y: 100, width: 380, height: 380 };
  assert.equal(clear.hop.hop(far), false, "the ring is nowhere near the pet");
  assert.equal(clear.hop.isHopped(), false);
});

test("it does not hop while the pet is hidden, in mini mode, mid-transition or being dragged", () => {
  const { world, hop } = makeWorld();
  world.blocked = true;
  assert.equal(hop.hop(ringOn(world.hitOf())), false);
  assert.equal(world.frames.length, 0);
  assert.equal(hop.isHopped(), false);
});

test("it does not hop without a pet window", () => {
  const { world, hop } = makeWorld();
  const ring = ringOn(world.hitOf());
  world.pet = null;
  assert.equal(hop.hop(ring), false);
});

test("back returns the pet to exactly where it was, in about 220 ms", () => {
  const { world, hop } = makeWorld();
  const home = { ...world.pet };
  hop.hop(ringOn(world.hitOf()));
  world.run(HOP_OUT_MS + 50);
  world.frames.length = 0;
  hop.back();
  world.run(HOP_BACK_MS - 20);
  assert.ok(world.timers.length >= 1, "still on its way");
  world.run(60);
  assert.equal(world.timers.length, 0);
  assert.deepEqual({ x: world.pet.x, y: world.pet.y }, { x: home.x, y: home.y });
  assert.equal(hop.isHopped(), false);
  assert.equal(hop.homeBounds(), null);
});

test("while it is away the surfaces see the pet at home, and the live bounds come back after", () => {
  const { world, hop } = makeWorld();
  const home = { ...world.pet };
  const live = () => ({ ...world.pet });
  const forSurfaces = hop.boundsForSurfaces(live);
  assert.deepEqual(forSurfaces(), home, "not hopped: the live bounds");
  hop.hop(ringOn(world.hitOf()));
  world.run(100);
  assert.deepEqual(forSurfaces(), home, "mid-hop");
  world.run(HOP_OUT_MS);
  assert.notDeepEqual(live(), home);
  assert.deepEqual(forSurfaces(), home, "hopped");
  hop.back();
  assert.deepEqual(forSurfaces(), home, "on the way back");
  world.run(HOP_BACK_MS + 50);
  assert.deepEqual(forSurfaces(), home);
  assert.equal(hop.homeBounds(), null);
  world.pet = { ...world.pet, x: 5 };
  assert.equal(forSurfaces().x, 5, "back to live bounds");
});

test("a pet the owner moved while the ring was open stays where it was put", () => {
  const { world, hop } = makeWorld();
  hop.hop(ringOn(world.hitOf()));
  world.run(HOP_OUT_MS + 50);
  world.pet = { ...world.pet, x: 300, y: 300 };
  world.frames.length = 0;
  hop.back();
  world.run(500);
  assert.equal(world.frames.length, 0);
  assert.deepEqual({ x: world.pet.x, y: world.pet.y }, { x: 300, y: 300 });
  assert.equal(hop.isHopped(), false);
});

test("back does nothing when the pet is hidden, in mini mode or being dragged, and forgets the hop", () => {
  const { world, hop } = makeWorld();
  hop.hop(ringOn(world.hitOf()));
  world.run(HOP_OUT_MS + 50);
  world.blocked = true;
  world.frames.length = 0;
  hop.back();
  world.run(500);
  assert.equal(world.frames.length, 0);
  assert.equal(hop.isHopped(), false);
  assert.equal(hop.homeBounds(), null);
});

test("a hop that gets blocked half way stops where it is", () => {
  const { world, hop } = makeWorld();
  hop.hop(ringOn(world.hitOf()));
  world.run(80);
  world.blocked = true;
  const count = world.frames.length;
  world.run(500);
  assert.equal(world.frames.length, count);
  assert.equal(hop.isHopped(), false);
});

test("restoreNow puts the pet home at once, from a hop, half way, and does nothing when it never hopped", () => {
  const { world, hop } = makeWorld();
  const home = { x: world.pet.x, y: world.pet.y };
  hop.restoreNow();
  assert.equal(world.frames.length, 0, "never hopped");
  hop.hop(ringOn(world.hitOf()));
  world.run(100);
  hop.restoreNow();
  assert.deepEqual({ x: world.pet.x, y: world.pet.y }, home);
  assert.equal(world.timers.length, 0, "no frame left to run");
  assert.equal(hop.isHopped(), false);
  hop.hop(ringOn(world.hitOf()));
  world.run(HOP_OUT_MS + 50);
  hop.restoreNow();
  assert.deepEqual({ x: world.pet.x, y: world.pet.y }, home);
  assert.equal(world.timers.length, 0);
});

test("restoreNow does not move a pet that was moved elsewhere, or that is blocked", () => {
  const moved = makeWorld();
  moved.hop.hop(ringOn(moved.world.hitOf()));
  moved.world.run(HOP_OUT_MS + 50);
  moved.world.pet = { ...moved.world.pet, x: 300, y: 300 };
  moved.hop.restoreNow();
  assert.deepEqual({ x: moved.world.pet.x, y: moved.world.pet.y }, { x: 300, y: 300 });

  const blocked = makeWorld();
  blocked.hop.hop(ringOn(blocked.world.hitOf()));
  blocked.world.run(HOP_OUT_MS + 50);
  blocked.world.blocked = true;
  const at = { x: blocked.world.pet.x, y: blocked.world.pet.y };
  blocked.hop.restoreNow();
  assert.deepEqual({ x: blocked.world.pet.x, y: blocked.world.pet.y }, at);
  assert.equal(blocked.hop.isHopped(), false);
});

test("a second hop while away is ignored and keeps the first home", () => {
  const { world, hop } = makeWorld();
  const home = { x: world.pet.x, y: world.pet.y };
  hop.hop(ringOn(world.hitOf()));
  world.run(HOP_OUT_MS + 50);
  const at = { ...world.pet };
  assert.equal(hop.hop(ringOn(world.hitOf())), false);
  assert.deepEqual(world.pet, at);
  hop.restoreNow();
  assert.deepEqual({ x: world.pet.x, y: world.pet.y }, home);
});

test("the ring reopening on the way back sends the pet out again from where it is, to the same home", () => {
  const { world, hop } = makeWorld();
  const home = { x: world.pet.x, y: world.pet.y };
  hop.hop(ringOn(world.hitOf()));
  world.run(HOP_OUT_MS + 50);
  hop.back();
  world.run(20); // just set off: the pet is still out at the corner, clear of the ring
  const homeBounds = hop.homeBounds();
  assert.deepEqual({ x: homeBounds.x, y: homeBounds.y }, home);
  // the ring comes back, centred on the home bounds as the surfaces see them
  const ring = ringOn({ x: home.x + 50, y: home.y + 40, width: 100, height: 120 });
  assert.equal(hop.hop(ring), true);
  world.run(HOP_OUT_MS + 50);
  assert.equal(hop.isHopped(), true);
  hop.restoreNow();
  assert.deepEqual({ x: world.pet.x, y: world.pet.y }, home);
});

test("reduced motion: the pet moves in one step, there and back", () => {
  const { world, hop } = makeWorld({ reducedMotion: () => true });
  const home = { x: world.pet.x, y: world.pet.y };
  hop.hop(ringOn(world.hitOf()));
  assert.equal(world.frames.length, 1);
  assert.equal(world.timers.length, 0);
  assert.equal(hop.isHopped(), true);
  hop.back();
  assert.equal(world.frames.length, 2);
  assert.deepEqual({ x: world.pet.x, y: world.pet.y }, home);
  assert.equal(hop.isHopped(), false);
});

test("a throwing dependency never leaves the pet hopped for good", () => {
  const { world, hop } = makeWorld({ syncHitWin: () => { throw new Error("hit window gone"); } });
  assert.doesNotThrow(() => hop.hop(ringOn(world.hitOf())));
  assert.doesNotThrow(() => hop.restoreNow());
  assert.equal(hop.isHopped(), false);
});

test("dispose stops a running animation without moving the pet again", () => {
  const { world, hop } = makeWorld();
  hop.hop(ringOn(world.hitOf()));
  world.run(80);
  hop.dispose();
  const count = world.frames.length;
  world.run(500);
  assert.equal(world.frames.length, count);
  assert.equal(world.timers.length, 0);
});

// petWindowRuntime.getHitRectScreen answers { left, top, right, bottom }, not { x, y, width, height }. Every other
// test here uses the second shape, which hid that the real one made the hop a silent no-op.
test("the pet's visible rect as the host really reports it (edges) hops the same as one given as x, y, width, height", () => {
  const edges = (b) => ({ left: b.x + 50, top: b.y + 40, right: b.x + 150, bottom: b.y + 160 });
  const { world, hop } = makeWorld({ getHitRect: edges });
  const ring = ringOn(world.hitOf());
  assert.equal(hop.hop(ring), true);
  world.run(HOP_OUT_MS + 50);
  assert.ok(gapBetween(centre(ring), world.hitOf()) >= RING_RADIUS, "clear of the ring's circle");
  assert.equal(hop.isHopped(), true);
});

test("a hit rect that is neither shape does not hop and does not throw", () => {
  const { world, hop } = makeWorld({ getHitRect: () => ({ left: 1, top: "x" }) });
  assert.equal(hop.hop(ringOn(world.hitOf())), false);
  assert.equal(hop.isHopped(), false);
});

// The host reads a window's size back rounded outward on a fractionally scaled display, so a position-only move that
// re-applies { ...getBounds(), x, y } grows the pet a pixel or two per frame (seen on a 150 % display: 162 px -> 180 px
// across one hop). The hop sets the size on every frame, as a drag does.
for (const reduced of [false, true]) {
  test(`every frame of the hop out and back sets the pet's size, so the read-back cannot grow it (reduced motion: ${reduced})`, () => {
    const sizes = [];
    const { world, hop } = makeWorld({
      reducedMotion: () => reduced,
      applyPosition: (x, y, size) => {
        sizes.push(size);
        world.frames.push([x, y]);
        world.pet = {
          ...world.pet,
          x,
          y,
          width: size ? size.width : world.pet.width + 1,
          height: size ? size.height : world.pet.height + 1,
        };
      },
    });
    assert.equal(hop.hop(ringOn(world.hitOf())), true);
    world.run(HOP_OUT_MS + 50);
    hop.back();
    world.run(HOP_BACK_MS + 50);
    assert.ok(sizes.length >= 2, "the pet moved out and back");
    assert.deepEqual(sizes.filter((s) => !s || s.width !== 200 || s.height !== 200), []);
    assert.deepEqual({ w: world.pet.width, h: world.pet.height }, { w: 200, h: 200 });
    assert.equal(hop.isHopped(), false);
  });
}

test("the hop uses the size the host gives the pet, not a size read back from the window", () => {
  const sizes = [];
  const { world, hop } = makeWorld({
    getPetSize: () => ({ width: 180, height: 180 }),
    applyPosition: (x, y, size) => {
      sizes.push(size);
      world.pet = { ...world.pet, x, y, width: size ? size.width : world.pet.width + 1, height: size ? size.height : world.pet.height + 1 };
    },
  });
  world.pet = { ...world.pet, width: 201, height: 201 }; // already grown by an earlier read-back
  assert.equal(hop.hop(ringOn(world.hitOf())), true);
  world.run(HOP_OUT_MS + 50);
  hop.back();
  world.run(HOP_BACK_MS + 50);
  assert.deepEqual(sizes.filter((s) => !s || s.width !== 180 || s.height !== 180), []);
  assert.deepEqual({ w: world.pet.width, h: world.pet.height }, { w: 180, h: 180 });
});
