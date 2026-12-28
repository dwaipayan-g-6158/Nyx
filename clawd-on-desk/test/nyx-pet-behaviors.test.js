"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");

const {
  pickTaskbarTarget,
  cursorTiltDeg,
  roamSvgFor,
  createPetBehaviors,
  CURSOR_POLL_MS,
} = require("../src/nyx-pet-behaviors");

const CODEX_REACTIONS = {
  drag: {
    file: "codex-pet-running-loop.svg",
    fileLeft: "codex-pet-running-left-loop.svg",
    fileRight: "codex-pet-running-right-loop.svg",
  },
};

function setup(prefs = {}, probeOverrides = {}) {
  const sent = [];
  const moves = [];
  const intervals = [];
  let cursor = { x: 960, y: 500 };
  const state = { prefs: { nyxIdleStretch: false, nyxSitOnTaskbar: false, nyxCursorFollow: false, ...prefs } };
  const b = createPetBehaviors({
    prefs: () => state.prefs,
    probes: {
      getPetBounds: () => ({ x: 860, y: 300, width: 200, height: 220 }),
      getWorkArea: () => ({ x: 0, y: 0, width: 1920, height: 1032 }),
      getVisibleBottomMargin: () => 18,
      getCursor: () => cursor,
      hasEyeTracking: () => false,
      isGateOpen: () => true,
      ...probeOverrides,
    },
    send: (channel, payload) => sent.push([channel, payload]),
    roam: { moveTo: (x, y) => { moves.push([x, y]); return true; } },
    setIntervalFn: (cb, ms) => { const t = { cb, ms, cleared: false }; intervals.push(t); return t; },
    clearIntervalFn: (t) => { if (t) t.cleared = true; },
  });
  return {
    b, sent, moves, intervals, state,
    live: () => intervals.filter((t) => !t.cleared),
    setCursor: (c) => { cursor = c; },
    tick: () => intervals.filter((t) => !t.cleared).forEach((t) => t.cb()),
  };
}

describe("pure helpers", () => {
  it("(a) pickTaskbarTarget sits the visible feet on the work-area bottom", () => {
    assert.deepStrictEqual(
      pickTaskbarTarget({ width: 200, height: 220 }, { x: 0, y: 0, width: 1920, height: 1032 }, 18, () => 0.5),
      { x: 860, y: 830 }
    );
    assert.deepStrictEqual(
      pickTaskbarTarget({ width: 200, height: 220 }, { x: 1920, y: 0, width: 1280, height: 984 }, 0, () => 2),
      { x: 3000, y: 764 }
    );
  });

  it("(b) cursorTiltDeg clamps to 8 degrees and rounds", () => {
    assert.strictEqual(cursorTiltDeg(500, 1100), 8);
    assert.strictEqual(cursorTiltDeg(500, 300), -4);
    assert.strictEqual(cursorTiltDeg(500, 520), 0);
    assert.ok(Object.is(cursorTiltDeg(500, 490), 0), "never -0");
    assert.strictEqual(cursorTiltDeg(500, -2000), -8);
  });

  it("(f) roamSvgFor picks the directional drag file", () => {
    assert.strictEqual(roamSvgFor(-30, CODEX_REACTIONS), "codex-pet-running-left-loop.svg");
    assert.strictEqual(roamSvgFor(30, CODEX_REACTIONS), "codex-pet-running-right-loop.svg");
    assert.strictEqual(roamSvgFor(0, CODEX_REACTIONS), undefined);
    assert.strictEqual(roamSvgFor(-30, { drag: { file: "drag.svg" } }), undefined);
    assert.strictEqual(roamSvgFor(-30, null), undefined);
  });
});

describe("createPetBehaviors", () => {
  it("(c) sit-on-taskbar moves once per trigger and arms no timer", () => {
    const s = setup({ nyxSitOnTaskbar: true });
    s.b.refresh();
    assert.strictEqual(s.moves.length, 1);
    s.b.onDragEnd();
    assert.strictEqual(s.moves.length, 2);
    assert.strictEqual(s.intervals.length, 0);
    // keeps the pet's horizontal position, feet on the work-area bottom
    assert.deepStrictEqual(s.moves[0], [860, 830]);
  });

  it("(c) sit-on-taskbar off never moves", () => {
    const s = setup({ nyxSitOnTaskbar: false });
    s.b.refresh();
    s.b.onDragEnd();
    assert.strictEqual(s.moves.length, 0);
  });

  it("(d) cursor-follow polls every 100 ms and sends only on change", () => {
    const s = setup({ nyxCursorFollow: true });
    s.b.refresh();
    assert.strictEqual(s.live().length, 1);
    assert.strictEqual(s.live()[0].ms, CURSOR_POLL_MS);
    assert.strictEqual(CURSOR_POLL_MS, 100);
    s.setCursor({ x: 1560, y: 0 }); // center 960 -> +600 px -> 8 deg (clamped from 12)
    s.tick();
    s.tick();
    s.setCursor({ x: 760, y: 0 }); // -200 px -> -4 deg
    s.tick();
    const tilts = s.sent.filter((m) => m[0] === "mood:tilt").map((m) => m[1]);
    assert.deepStrictEqual(tilts, [{ deg: 8 }, { deg: -4 }]);
  });

  it("(d) turning the pref off clears the interval and sends deg 0", () => {
    const s = setup({ nyxCursorFollow: true });
    s.b.refresh();
    s.setCursor({ x: 1560, y: 0 });
    s.tick();
    s.state.prefs = { ...s.state.prefs, nyxCursorFollow: false };
    s.b.refresh();
    assert.strictEqual(s.live().length, 0);
    assert.deepStrictEqual(s.sent.filter((m) => m[0] === "mood:tilt").at(-1)[1], { deg: 0 });
  });

  it("(d) no poll with eye tracking or a closed gate", () => {
    const eyes = setup({ nyxCursorFollow: true }, { hasEyeTracking: () => true });
    eyes.b.refresh();
    assert.strictEqual(eyes.intervals.length, 0);
    const gated = setup({ nyxCursorFollow: true }, { isGateOpen: () => false });
    gated.b.refresh();
    assert.strictEqual(gated.intervals.length, 0);
  });

  it("(d) a gate that closes mid-poll stops the poll and levels the pet", () => {
    let open = true;
    const s = setup({ nyxCursorFollow: true }, { isGateOpen: () => open });
    s.b.refresh();
    s.setCursor({ x: 1560, y: 0 });
    s.tick();
    open = false;
    s.tick();
    assert.strictEqual(s.live().length, 0);
    assert.deepStrictEqual(s.sent.filter((m) => m[0] === "mood:tilt").at(-1)[1], { deg: 0 });
  });

  it("(e) with all prefs off no interval exists and refresh sends the prefs behaviour", () => {
    const s = setup();
    s.b.refresh();
    assert.strictEqual(s.intervals.length, 0);
    assert.deepStrictEqual(s.sent, [["mood:behavior", { kind: "prefs", idleStretch: false, petLife: true, lessMotion: false }]]);
    const on = setup({ nyxIdleStretch: true });
    on.b.refresh();
    assert.deepStrictEqual(on.sent, [["mood:behavior", { kind: "prefs", idleStretch: true, petLife: true, lessMotion: false }]]);
  });

  it("dispose clears the poll", () => {
    const s = setup({ nyxCursorFollow: true });
    s.b.refresh();
    s.b.dispose();
    assert.strictEqual(s.live().length, 0);
  });
});

describe("cursor tilt steps aside for a theme with look art (petlife tier C)", () => {
  it("(f) no tilt poll while the theme has look art, the poll comes back when it has not", () => {
    let lookArt = true;
    const s = setup({ nyxCursorFollow: true }, { hasLookArt: () => lookArt });
    s.b.refresh();
    assert.strictEqual(s.intervals.length, 0, "the pet looks at the cursor itself");
    lookArt = false;
    s.b.refresh();
    assert.strictEqual(s.live().length, 1, "a theme without look art keeps the tilt");
    lookArt = true;
    s.b.refresh();
    assert.strictEqual(s.live().length, 0);
    assert.deepStrictEqual(s.sent.filter((m) => m[0] === "mood:tilt").at(-1)[1], { deg: 0 }, "and levels the pet");
  });

  it("(f) without the probe the tilt is as before", () => {
    const s = setup({ nyxCursorFollow: true });
    s.b.refresh();
    assert.strictEqual(s.live().length, 1);
  });
});
