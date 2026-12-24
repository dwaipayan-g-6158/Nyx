"use strict";

const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const { createScreenSense, categoryOf } = require("../src/nyx-pet-senses");
const { createSceneDirector, ACTIVITIES, MEMORY } = require("../src/nyx-pet-scenes");
const { createParticles, KINDS, MAX_PARTICLES } = require("../src/nyx-pet-particles");
const { computeStableVisibleContentMargins, getThemeMarginBox } = require("../src/visible-margins");
const themeLoader = require("../src/theme-loader");
const { mulberry32 } = require("./helpers/nyx-pet-life-world");

const WA = [{ x: 0, y: 0, width: 1920, height: 1040 }];
const FLOOR = { left: 0, right: 1920, y: 1040, kind: "floor", displayIndex: 0 };

test("Cyber Cat stands on its feet: the margin under the art is taken off, at any size", () => {
  themeLoader.init(path.join(__dirname, "..", "src"), path.join(__dirname, "tmp-magic"));
  const theme = themeLoader.loadTheme("cybercat");
  const margins = computeStableVisibleContentMargins(theme, { x: 0, y: 0, width: 414, height: 414 }, { box: getThemeMarginBox(theme) });
  // the standing GIFs have their feet at 225 of 320 px, drawn 248 px wide with its bottom 5 % up
  assert.ok(Math.abs(margins.bottom - 95) <= 2, "bottom margin " + margins.bottom);
  assert.strictEqual(theme.layout, null, "the renderer keeps drawing the art where it did");
});

test("categoryOf maps an executable name, and anything else is other", () => {
  assert.strictEqual(categoryOf("Code.exe"), "code");
  assert.strictEqual(categoryOf("msedge.exe"), "browser");
  assert.strictEqual(categoryOf("something.exe"), "other");
  assert.strictEqual(categoryOf(undefined), "other");
});

test("the screen sense reports one thing at a time: opened, moved once it stops, maximised, closed, another app", () => {
  let windows = [{ id: 1, x: 100, y: 300, width: 400, height: 300 }];
  let exe = "code.exe";
  const sense = createScreenSense({ listWindows: () => windows, foreground: () => ({ exe }), workAreas: () => WA });
  assert.strictEqual(sense.poll(), null, "the first look only remembers");
  windows = [...windows, { id: 2, x: 600, y: 400, width: 300, height: 300 }];
  assert.deepStrictEqual([sense.poll().type, sense.poll()], ["opened", null]);
  windows = [windows[0], { ...windows[1], x: 700 }];
  assert.strictEqual(sense.poll(), null, "still moving");
  assert.strictEqual(sense.poll().type, "moved");
  windows = [windows[0], { id: 2, x: 0, y: 0, width: 1920, height: 1040 }];
  assert.strictEqual(sense.poll(), null);
  assert.strictEqual(sense.poll().type, "maximised");
  windows = [windows[0]];
  assert.strictEqual(sense.poll().type, "closed");
  exe = "chrome.exe";
  assert.deepStrictEqual(sense.poll(), { type: "app", category: "browser" });
  windows = [1, 3, 4, 5].map((id) => ({ id, x: id * 50, y: 300, width: 300, height: 300 }));
  assert.strictEqual(sense.poll(), null, "many at once is a desktop switch, not an event");
});

function director(seed = 1, options = {}) {
  return createSceneDirector({ random: mulberry32(seed), clock: () => new Date(2026, 0, 1, 14), classicShare: 0, ...options });
}
const CTX = { feet: { x: 900, y: 1040 }, halfWidth: 60, height: 130, ledges: [FLOOR], cursor: null, reducedMotion: false };

test("no scene repeats within the last " + MEMORY + " and no activity twice in a row", () => {
  const d = director();
  const labels = [];
  for (let i = 0; i < 200; i++) labels.push(d.direct(CTX).label);
  labels.forEach((label, i) => {
    assert.ok(!labels.slice(Math.max(0, i - MEMORY), i).includes(label), "repeat at " + i);
    if (i) assert.notStrictEqual(label.split("@")[0], labels[i - 1].split("@")[0], "same activity at " + i);
  });
  assert.ok(new Set(labels).size >= 35, "variety on a bare floor: " + new Set(labels).size);
});

test("every scene ends at home, stays on a ledge and never uses an art that reports an agent", () => {
  const top = { left: 300, right: 800, y: 500, kind: "window", displayIndex: 0, windowId: 7 };
  const event = { type: "opened", window: { id: 7, x: 300, y: 500, width: 500, height: 540 }, category: "code" };
  const d = director(3);
  const places = new Set();
  for (let i = 0; i < 120; i++) {
    const scene = d.direct({ ...CTX, ledges: [FLOOR, top], event: i % 2 ? event : undefined });
    assert.strictEqual(scene.legs[scene.legs.length - 1].type, "home");
    places.add(scene.label.split("@")[1]);
    for (const leg of scene.legs) {
      if (leg.to) assert.ok([FLOOR, top].some((l) => leg.to.x >= l.left && leg.to.x <= l.right && leg.to.y === l.y), JSON.stringify(leg.to));
    }
  }
  assert.ok(places.has("top") && places.has("beside") && places.has("cornerLeft"), [...places].join());
  for (const a of Object.values(ACTIVITIES)) assert.ok(![ "error", "notification", "thinking", "working" ].includes(a.art), a.art);
});

test("reduced motion keeps the scenes on the ledge the pet is on", () => {
  const d = director(5);
  const top = { left: 300, right: 800, y: 500, kind: "window", displayIndex: 0, windowId: 7 };
  for (let i = 0; i < 60; i++) {
    const scene = d.direct({ ...CTX, ledges: [FLOOR, top], reducedMotion: true });
    assert.ok(scene.legs.every((l) => l.type !== "jump"), scene.label);
  }
});

test("some ordinary trips are left to the trip planner, and a corner between two monitors is not leant on", () => {
  const d = createSceneDirector({ random: mulberry32(9) });
  let classic = 0;
  for (let i = 0; i < 200; i++) if (!d.direct(CTX)) classic++;
  assert.ok(classic > 30 && classic < 100, "classic trips " + classic);
  const two = [...WA, { x: 1920, y: 0, width: 1920, height: 1040 }];
  const all = director(4);
  for (let i = 0; i < 200; i++) {
    const scene = all.direct({ ...CTX, workAreas: two });
    if (scene.label.endsWith("@cornerRight")) assert.ok(scene.legs.every((l) => !l.lean), scene.label);
  }
});

test("particles run only while a burst lasts, stay under the cap and clear at once", () => {
  let t = 0;
  let next = null;
  const calls = [];
  const ctx = new Proxy({}, { get: (_, k) => (...a) => calls.push(k), set: () => true });
  const canvas = { getContext: () => ctx, clientWidth: 400, clientHeight: 400, width: 0, height: 0 };
  const p = createParticles({ canvas, requestAnimationFrame: (fn) => { next = fn; return 1; }, cancelAnimationFrame: () => { next = null; }, now: () => t, random: mulberry32(2) });
  p.burst({ name: "nothing", ms: 500 });
  assert.strictEqual(p.running, false);
  p.burst({ name: "confetti", ms: 3000 });
  let most = 0;
  while (next && t < 10000) { t += 16; const fn = next; next = null; fn(); most = Math.max(most, p.count); }
  assert.ok(most > 10 && most <= MAX_PARTICLES, "most at once " + most);
  assert.strictEqual(p.running, false, "it stops by itself");
  p.burst({ name: "hearts", ms: 1000 });
  p.clear();
  assert.strictEqual(p.running, false);
  assert.ok(Object.keys(KINDS).length >= 8);
});
