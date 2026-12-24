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
