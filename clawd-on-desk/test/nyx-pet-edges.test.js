"use strict";

const test = require("node:test");
const assert = require("node:assert");
const { ownWindowIds } = require("../src/nyx-pet-world");
const { createPetLife } = require("../src/nyx-pet-life");
const { fakeWorld } = require("./helpers/nyx-pet-life-world");

const FEET = 200; // the fake pet's feet are at the bottom of its 200 px window, and it is 150 px tall
const WINDOW = { id: 7, x: 400, y: 400, width: 600, height: 300 };

async function dropAt(feetY, windows = [WINDOW], over = {}) {
  const { world, deps, advance } = fakeWorld({ groundHome: () => true, liveliness: () => "calm", ...over });
  world.windows = windows;
  const life = createPetLife(deps);
  life.setEnabled(true);
  life.onDragStart();
  world.bounds.x = 600;
  world.bounds.y = feetY - FEET;
  life.onDragEnd();
  await advance(4000);
  life.dispose();
  return world.bounds.y + FEET;
}

test("a pet let go above a window lands on its top edge", async () => {
  assert.strictEqual(await dropAt(300), 400);
});

test("a pet let go with its feet a little below a window's top edge steps up onto it", async () => {
  assert.strictEqual(await dropAt(425), 400);
  assert.strictEqual(await dropAt(470), 400);
});

test("a pet let go well inside a window still comes down to the surface below", async () => {
  assert.strictEqual(await dropAt(520), 1040);
});

test("the nearest edge above the feet is the one it grabs, and a pinned pet stays where it is put", async () => {
  assert.strictEqual(await dropAt(445, [{ ...WINDOW, id: 8, y: 430, height: 100 }, WINDOW]), 430);
  assert.strictEqual(await dropAt(425, [WINDOW], { pinned: () => true }), 425);
});

// Seen in pet-life.log: the pet hung in mid-air ("on nothing") for some seconds before it fell.
test("a pet moved into mid-air without a drop being reported comes down at once, a pinned one stays", async () => {
  for (const pinned of [false, true]) {
    const { world, deps, advance } = fakeWorld({ groundHome: () => true, liveliness: () => "calm", pinned: () => pinned });
    world.windows = [WINDOW];
    const life = createPetLife(deps);
    life.setEnabled(true);
    await advance(3000);
    world.bounds.x = 600;
    world.bounds.y = 100;
    await advance(700);
    assert.strictEqual(world.bounds.y > 100, !pinned, "on its way within a tick");
    await advance(3000);
    assert.strictEqual(world.bounds.y + FEET, pinned ? 300 : 400);
    life.dispose();
  }
});

test("of Nyx's own windows, one that is always on top, hidden or closed is no surface", () => {
  const handle = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
  const win = (id, o = {}) => ({ isDestroyed: () => !!o.destroyed, isVisible: () => !o.hidden, isAlwaysOnTop: () => !!o.top, getNativeWindowHandle: () => handle(id) });
  const ids = ownWindowIds([null, win(2), win(3, { top: true }), win(4, { hidden: true }), win(5, { destroyed: true })]);
  assert.deepStrictEqual([...ids], [2]);
});
