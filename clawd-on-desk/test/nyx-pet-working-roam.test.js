"use strict";

// Roaming while an agent works: pet life's art over a working state (state.js), and what counts as busy (nyx-activity.js).

const { describe, it, beforeEach, afterEach, mock } = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const themeLoader = require("../src/theme-loader");
const { classifyActivity } = require("../src/nyx-activity");
const { createPetLife } = require("../src/nyx-pet-life");
const { fakeWorld } = require("./helpers/nyx-pet-life-world");

themeLoader.init(path.join(__dirname, "..", "src"));
const theme = themeLoader.loadTheme("cloudling");
const WALK = "cloudling-carrying.svg";

describe("pet life art over a working agent", () => {
  let api;
  let sent;
  let roams;
  let ctx;
  const drawn = () => sent.filter((m) => m[0] === "state-change").map((m) => m.slice(1));

  beforeEach(() => {
    mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
    sent = [];
    roams = true;
    ctx = {
      lang: "en", theme, doNotDisturb: false, miniTransitioning: false, miniMode: false, mouseOverPet: false,
      idlePaused: false, forceEyeResend: false, eyePauseUntil: 0, mouseStillSince: Date.now(), miniSleepPeeked: false,
      playSound: () => {}, sendToRenderer: (...a) => sent.push(a), syncHitWin: () => {}, sendToHitWin: () => {},
      miniPeekIn: () => {}, miniPeekOut: () => {}, buildContextMenu: () => {}, buildTrayMenu: () => {},
      pendingPermissions: [], resolvePermissionEntry: () => {}, dismissPermissionsForDnd: () => {}, focusTerminalWindow: () => {},
      processKill: () => { const e = new Error("ESRCH"); e.code = "ESRCH"; throw e; },
      getCursorScreenPoint: () => ({ x: 0, y: 0 }), t: (k) => k,
      petRoamsWhileWorking: () => roams,
    };
    api = require("../src/state")(ctx);
  });

  afterEach(() => {
    api.cleanup();
    mock.timers.reset();
  });

  it("is refused unless an agent is working", () => {
    api.applyState("idle");
    assert.strictEqual(api.showPetArt(WALK), false);
    api.applyState("attention");
    assert.strictEqual(api.showPetArt(WALK), false);
  });

  it("stays up while the agent goes from tool to tool, and the working art comes back at the end", () => {
    api.applyState("working");
    assert.strictEqual(api.showPetArt(WALK), true);
    assert.deepStrictEqual(drawn().at(-1), ["roam", WALK]);
    assert.strictEqual(api.getCurrentState(), "roam");
    assert.strictEqual(api.getCurrentSvg(), WALK);
    assert.strictEqual(api.getAgentState(), "working");
    const n = drawn().length;
    api.applyState("thinking");
    api.applyState("working");
    assert.strictEqual(drawn().length, n, "nothing is drawn over the walk");
    assert.strictEqual(api.endPetArt(), true);
    assert.deepStrictEqual(drawn().at(-1), ["working", theme.states.working[0]]);
    assert.strictEqual(api.getCurrentState(), "working");
    assert.strictEqual(api.endPetArt(), false);
  });

  it("a pet already walking keeps walking when an agent starts, unless the setting is off", () => {
    api.applyState("roam", WALK);
    const n = drawn().length;
    api.applyState("working");
    assert.strictEqual(drawn().length, n);
    assert.strictEqual(api.getAgentState(), "working");
    api.endPetArt();
    api.applyState("roam", WALK);
    roams = false;
    api.applyState("working");
    assert.strictEqual(drawn().at(-1)[0], "working");
  });

  for (const state of ["notification", "error", "attention", "sleeping"]) {
    it(state + " is drawn at once and ends it", () => {
      api.applyState("working");
      api.showPetArt(WALK);
      api.applyState(state);
      assert.strictEqual(drawn().at(-1)[0], state);
      assert.strictEqual(api.getCurrentState(), state);
      assert.strictEqual(api.endPetArt(), false);
    });
  }

  it("an agent that goes quiet mid-walk leaves the walk on screen", () => {
    api.applyState("working");
    api.showPetArt(WALK);
    api.applyState("idle");
    assert.deepStrictEqual(drawn().at(-1), ["roam", WALK]);
    assert.strictEqual(api.getCurrentState(), "roam");
    assert.strictEqual(api.getAgentState(), "roam");
  });

  it("a theme change or a reloaded pet window draws the agent's art again", () => {
    api.applyState("working");
    api.showPetArt(WALK);
    api.refreshTheme();
    assert.strictEqual(api.getCurrentState(), "working");
    api.applyState("roam", WALK);
    api.applyState("working", undefined, { redraw: true });
    assert.strictEqual(drawn().at(-1)[0], "working");
  });

  it("a trip's next pose never draws over an alert or sleep, and does draw over work and rest", () => {
    for (const state of ["error", "attention", "notification", "sleeping"]) {
      api.applyState("working");
      api.showMotionArt(WALK);
      assert.strictEqual(api.getAgentState(), "working");
      api.applyState(state);
      const n = drawn().length;
      api.showMotionArt(WALK);
      assert.strictEqual(drawn().length, n, state);
      assert.strictEqual(api.getAgentState(), state);
    }
    api.applyState("idle");
    api.showMotionArt(WALK);
    assert.strictEqual(api.getCurrentState(), "roam");
  });

  it("an alert does not wait out the minimum time of working art that is not on screen", () => {
    api.applyState("sweeping");
    api.showPetArt(WALK);
    api.setState("error");
    assert.strictEqual(api.getCurrentState(), "error");
  });

  it("a theme refresh takes the art down, on screen too", () => {
    api.applyState("working");
    api.showPetArt(WALK);
    api.refreshTheme();
    assert.strictEqual(drawn().at(-1)[0], "working");
  });

  it("is dropped without drawing when mini mode takes the pet", () => {
    api.applyState("working");
    api.showPetArt(WALK);
    ctx.miniTransitioning = true;
    const n = drawn().length;
    api.endPetArt();
    assert.strictEqual(drawn().length, n);
    ctx.miniTransitioning = false;
  });
});

describe("what counts as busy", () => {
  const quiet = { inputIdleMs: 60000, typingIdleMs: 60000 };
  it("a working agent holds the pet only when roaming while agents work is off", () => {
    for (const agentState of ["thinking", "working", "juggling", "sweeping", "carrying"]) {
      assert.strictEqual(classifyActivity({ ...quiet, agentState }), "busy");
      assert.strictEqual(classifyActivity({ ...quiet, agentState, roamWhileWorking: true }), "present");
    }
  });
  it("alerts, typing, calls and fullscreen still hold it", () => {
    const on = { ...quiet, roamWhileWorking: true };
    for (const agentState of ["notification", "attention", "error"]) assert.strictEqual(classifyActivity({ ...on, agentState }), "busy");
    assert.strictEqual(classifyActivity({ ...on, agentState: "working", typingIdleMs: 100 }), "busy");
    assert.strictEqual(classifyActivity({ ...on, agentState: "working", inCall: true }), "busy");
    assert.strictEqual(classifyActivity({ ...on, agentState: "working", fullscreen: true }), "busy");
  });
});

describe("the pace while an agent works", () => {
  async function trips(working) {
    const w = fakeWorld();
    let n = 0;
    const life = createPetLife({ ...w.deps, liveliness: () => "playful", agentWorking: () => working,
      direct: () => { n++; return { label: "t", legs: [{ type: "act", art: null, ms: 1000 }, { type: "home" }] }; } });
    life.setEnabled(true);
    await w.advance(2 * 3600000);
    life.dispose();
    return n;
  }
  it("is about half", async () => {
    const [free, busy] = [await trips(false), await trips(true)];
    assert.ok(busy / free > 0.45 && busy / free < 0.6, busy + " of " + free);
  });
});

describe("an alert during a trip", () => {
  const legs = {
    act: { type: "act", art: null, ms: 20000 },
    sit: { type: "sit", ms: 20000 },
    walk: { type: "walk", gait: "walk", to: { x: 1500, y: 1040 }, noLook: true },
    jump: { type: "jump", to: { x: 1100, y: 1040 }, long: true },
  };
  for (const [name, leg] of Object.entries(legs)) {
    it("stops a " + name + " where it is, on the ground, and the pet goes home afterwards", async () => {
      const w = fakeWorld();
      let alert = false;
      const shown = [];
      const life = createPetLife({ ...w.deps, alerting: () => alert, canAnimate: () => !alert,
        showMotion: (f) => { shown.push(f); w.deps.showMotion(f); },
        direct: () => ({ label: "t", legs: [{ type: "walk", gait: "run", to: { x: 900, y: 1040 }, noLook: true }, leg, { type: "act", art: null, ms: 9000 }, { type: "home" }] }) });
      life.setEnabled(true);
      while (w.world.bounds.x < 795) await w.advance(20);
      await w.advance(name === "jump" ? 1100 : 700);
      if (name === "jump") assert.ok(w.world.bounds.y < 830, "in the air");
      alert = true;
      const n = shown.length;
      const at = { ...w.world.bounds };
      await w.advance(1200);
      assert.ok(Math.abs(w.world.bounds.x - at.x) <= 4, "it does not slide away: " + at.x + " to " + w.world.bounds.x);
      assert.strictEqual(w.world.bounds.y, 840, "it stands on the floor");
      await w.advance(20000);
      assert.ok(Math.abs(w.world.bounds.x - at.x) <= 4, "it waits while the alert lasts");
      assert.strictEqual(shown.length, n, "nothing is drawn over the alert");
      alert = false;
      let home = false;
      for (let t = 0; t < 20000 && !home; t += 50) { await w.advance(50); home = w.world.bounds.x === 500 && w.world.bounds.y === 840; }
      assert.ok(home, "home again");
      life.dispose();
    });
  }
});

describe("movement art while an agent works", () => {
  const { resolveMotionFile } = require("../src/nyx-pet-motion");
  const { artItems } = require("../src/nyx-pet-deck");
  for (const id of require("node:fs").readdirSync(path.join(__dirname, "..", "themes")).filter((d) => d !== "template")) {
    it(id + " never shows art that reports an agent", () => {
      const th = themeLoader.loadTheme(id);
      const alerts = ["error", "attention", "notification"].map((s) => (th.states[s] || [])[0]).filter(Boolean);
      for (const kind of ["walk", "run", "jump", "fall", "wave", "failed", "perch"]) {
        const file = resolveMotionFile(th, kind, { dx: 5, working: true });
        assert.ok(file, kind);
        assert.ok(!alerts.includes(file), kind + " " + file);
      }
      const mini = (th.miniMode && th.miniMode.states) || {};
      const said = ["mini-alert", "mini-happy"].map((s) => (mini[s] || [])[0]).filter(Boolean);
      for (const item of artItems(th)) if (said.includes(item.files[0])) assert.strictEqual(item.alert, true, item.files[0]);
    });
  }
});
