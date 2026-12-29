"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const HIT_RENDERER = path.join(__dirname, "..", "src", "hit-renderer.js");
const SOURCE = fs.readFileSync(HIT_RENDERER, "utf8").replace(/\r\n/g, "\n");
const PET_INPUT_SOURCE = fs.readFileSync(path.join(__dirname, "..", "src", "nyx-pet-input.js"), "utf8");
const HIT_HTML = fs.readFileSync(path.join(__dirname, "..", "src", "hit.html"), "utf8");

class FakeArea {
  constructor() {
    this.style = {};
    this.classList = {
      _set: new Set(),
      add: (c) => this.classList._set.add(c),
      remove: (c) => this.classList._set.delete(c),
    };
    this.offsetWidth = 200;
    this.listeners = new Map();
  }
  addEventListener(event, cb) { this.listeners.set(event, cb); }
  setPointerCapture() {}
}

function createHarness({ isMac = false, sendState = {}, reactions = null } = {}) {
  const apiCalls = [];
  const apiHandlers = {};
  const area = new FakeArea();

  const fakeDocument = {
    getElementById(id) { return id === "hit-area" ? area : null; },
    addEventListener(event, cb) {
      if (!fakeDocument._listeners) fakeDocument._listeners = new Map();
      fakeDocument._listeners.set(event, cb);
    },
    _dispatch(event, payload) {
      const cb = fakeDocument._listeners && fakeDocument._listeners.get(event);
      if (cb) cb(payload);
    },
  };

  const timers = [];
  let timerId = 0;
  let clock = 0;
  const context = {
    Date: { now: () => clock },
    document: fakeDocument,
    window: {
      hitPlatform: { isMac, platform: isMac ? "darwin" : "win32" },
      hitThemeConfig: { reactions: reactions || {
        double: { file: "flail.svg", duration: 3500 },
        annoyed: { file: "annoyed.svg", duration: 3500 },
        clickLeft: { file: "left.svg", duration: 2500 },
        clickRight: { file: "right.svg", duration: 2500 },
      } },
      hitAPI: {
        onThemeConfig: (cb) => { apiHandlers.themeConfig = cb; },
        dragLock: (v) => apiCalls.push(["dragLock", v]),
        dragMove: () => apiCalls.push(["dragMove"]),
        dragEnd: () => apiCalls.push(["dragEnd"]),
        showContextMenu: () => apiCalls.push(["showContextMenu"]),
        focusTerminal: () => apiCalls.push(["focusTerminal"]),
        exitMiniMode: () => apiCalls.push(["exitMiniMode"]),
        showDashboard: () => apiCalls.push(["showDashboard"]),
        revealSessionHud: () => apiCalls.push(["revealSessionHud"]),
        startDragReaction: (direction) => apiCalls.push(["startDragReaction", direction]),
        endDragReaction: () => apiCalls.push(["endDragReaction"]),
        playClickReaction: (svg, d) => apiCalls.push(["playClickReaction", svg, d]),
        onStateSync: (cb) => { apiHandlers.stateSync = cb; },
        onCancelReaction: (cb) => { apiHandlers.cancelReaction = cb; },
        // Drop bridge (#459): fake files carry .path; "" mimics webUtils
        // returning nothing for non-filesystem Files.
        getPathForFile: (file) => (file && file.path) || "",
        dropPaths: (paths) => apiCalls.push(["dropPaths", paths]),
        onDropAccepted: (cb) => { apiHandlers.dropAccepted = cb; },
        // Nyx pet actions (plan B Task 4, R2)
        openChat: () => apiCalls.push(["openChat"]),
        startVoice: () => apiCalls.push(["startVoice"]),
        openRadial: (anchor) => apiCalls.push(["openRadial", anchor]),
        dropFiles: (paths) => apiCalls.push(["dropFiles", paths]),
      },
      addEventListener: () => {},
    },
    setTimeout: (cb, ms) => {
      const t = { id: ++timerId, cb, ms, due: clock + (ms || 0), cleared: false };
      timers.push(t);
      return t;
    },
    clearTimeout: (t) => { if (t) t.cleared = true; },
    requestAnimationFrame: (cb) => context.setTimeout(cb, 16),
    cancelAnimationFrame: (t) => context.clearTimeout(t),
    console: { warn() {} },
  };
  context.globalThis = context;

  vm.createContext(context);
  vm.runInContext(PET_INPUT_SOURCE, context);
  vm.runInContext(SOURCE, context);

  // Apply initial state if provided
  if (apiHandlers.stateSync && Object.keys(sendState).length) {
    apiHandlers.stateSync(sendState);
  } else if (apiHandlers.stateSync) {
    // Default: idle, non-mini, non-DND
    apiHandlers.stateSync({ currentState: "idle", miniMode: false, dndEnabled: false });
  }

  function pointerup({ button = 0, ctrlKey = false, metaKey = false, clientX = 100 } = {}) {
    fakeDocument._dispatch("pointerup", { button, ctrlKey, metaKey, clientX });
  }

  function pointerdown({ button = 0, pointerId = 1, clientX = 100, clientY = 100, screenX = 900, screenY = 700 } = {}) {
    const cb = area.listeners.get("pointerdown");
    if (cb) cb({ button, pointerId, clientX, clientY, screenX, screenY });
  }

  // A full click: press and release at the same spot.
  function click(opts = {}) {
    if (!opts.ctrlKey && !opts.metaKey) pointerdown(opts);
    pointerup(opts);
  }

  // Advance the fake clock, firing due timers in order.
  function advance(ms) {
    const target = clock + ms;
    for (;;) {
      const next = timers
        .filter((x) => !x.cleared && x.due <= target)
        .sort((a, b) => a.due - b.due || a.id - b.id)[0];
      if (!next) break;
      clock = next.due;
      next.cleared = true;
      next.cb();
    }
    clock = target;
  }

  function dispatchArea(event, payload = {}) {
    const cb = area.listeners.get(event);
    if (cb) cb(payload);
  }

  function pointermove({ clientX = 100, clientY = 100 } = {}) {
    fakeDocument._dispatch("pointermove", { clientX, clientY });
  }

  function fireTimer(predicate) {
    const t = timers.find((x) => !x.cleared && predicate(x));
    if (!t) return false;
    t.cleared = true;
    t.cb();
    return true;
  }

  function names() { return apiCalls.map((c) => c[0]); }

  return { apiCalls, apiHandlers, pointerdown, pointermove, pointerup, click, advance, dispatchArea, names, fireTimer, timers, area, context };
}

describe("hit-renderer input layer", () => {
  it("plain single click reveals HUD, does NOT call focusTerminal", () => {
    const h = createHarness();
    h.pointerup({});
    const names = h.apiCalls.map((c) => c[0]);
    assert.ok(names.includes("revealSessionHud"), "should call revealSessionHud");
    assert.ok(!names.includes("focusTerminal"), "must not call focusTerminal");
  });

  it("Ctrl+click on non-mac opens Dashboard, does NOT call reveal", () => {
    const h = createHarness({ isMac: false });
    h.pointerup({ ctrlKey: true });
    const names = h.apiCalls.map((c) => c[0]);
    assert.ok(names.includes("showDashboard"), "should open Dashboard");
    assert.ok(!names.includes("revealSessionHud"), "must not reveal HUD on Ctrl+click");
  });

  it("Cmd+click on mac opens Dashboard", () => {
    const h = createHarness({ isMac: true });
    h.pointerup({ metaKey: true });
    const names = h.apiCalls.map((c) => c[0]);
    assert.ok(names.includes("showDashboard"));
    assert.ok(!names.includes("revealSessionHud"));
  });

  it("Ctrl+click on mac does NOT open Dashboard and does NOT reveal (system right-click)", () => {
    const h = createHarness({ isMac: true });
    h.pointerup({ ctrlKey: true });
    const names = h.apiCalls.map((c) => c[0]);
    assert.ok(!names.includes("showDashboard"), "mac Ctrl+click must not trigger Dashboard");
    assert.ok(!names.includes("revealSessionHud"), "mac Ctrl+click must not reveal HUD");
  });

  it("miniMode + plain click calls exitMiniMode (not reveal)", () => {
    const h = createHarness();
    h.apiHandlers.stateSync({ miniMode: true });
    h.pointerup({});
    const names = h.apiCalls.map((c) => c[0]);
    assert.ok(names.includes("exitMiniMode"), "miniMode plain click should exit mini");
    assert.ok(!names.includes("revealSessionHud"), "miniMode plain click should not reveal HUD");
  });

  it("miniMode + Ctrl+click goes to Dashboard, does NOT exit mini (preserves pre-v5 behavior)", () => {
    const h = createHarness({ isMac: false });
    h.apiHandlers.stateSync({ miniMode: true });
    h.pointerup({ ctrlKey: true });
    const names = h.apiCalls.map((c) => c[0]);
    assert.ok(names.includes("showDashboard"), "Ctrl+click in mini should still open Dashboard");
    assert.ok(!names.includes("exitMiniMode"), "Ctrl+click in mini must NOT exit mini");
  });

  it("does not trigger reveal in working state but still reveals HUD on click (gating is for reactions only)", () => {
    const h = createHarness();
    h.apiHandlers.stateSync({ currentState: "working" });
    h.pointerup({});
    const names = h.apiCalls.map((c) => c[0]);
    // v5 change: reveal HUD even in non-idle states (so user can peek progress)
    assert.ok(names.includes("revealSessionHud"));
    assert.ok(!names.includes("focusTerminal"));
  });

  it("DND + rapid clicks do NOT play a reaction (canPlayReactionNow fresh-read)", () => {
    const h = createHarness();
    h.apiHandlers.stateSync({ dndEnabled: true });
    h.click();
    h.advance(100);
    h.click();
    h.advance(100);
    h.click();
    h.advance(1000);
    assert.ok(!h.names().includes("playClickReaction"), "DND must gate reaction playback");
  });

  it("Ctrl+click resets click accumulator (no stale double-click)", () => {
    const h = createHarness({ isMac: false });
    h.click();                    // plain click 1 — accumulates
    h.advance(50);
    h.click({ ctrlKey: true });   // Ctrl+click should reset
    h.advance(50);
    h.click();                    // plain click 2 — must be a fresh first click
    h.advance(1000);
    // "1 + reset + 1" is one single click: chat once, no voice
    assert.strictEqual(h.names().filter((n) => n === "openChat").length, 1);
    assert.ok(!h.names().includes("startVoice"),
      "Ctrl+click between plain clicks should not produce a double click");
  });

  it("cancel-reaction drops a pending rapid-click reaction", () => {
    const h = createHarness();
    h.click();
    h.advance(100);
    h.click();
    h.advance(100);
    h.click();  // rapid burst pending
    h.apiHandlers.cancelReaction();
    h.advance(1000);
    assert.ok(!h.names().includes("playClickReaction"),
      "after cancelReaction, no rapid reaction should fire");
  });

  it("updates the drag reaction when horizontal direction changes", () => {
    const h = createHarness();
    h.pointerdown({ clientX: 100, clientY: 100 });
    h.pointermove({ clientX: 90, clientY: 100 });
    h.pointermove({ clientX: 80, clientY: 100 });
    h.pointermove({ clientX: 95, clientY: 100 });

    assert.deepStrictEqual(
      h.apiCalls.filter((call) => call[0] === "startDragReaction"),
      [
        ["startDragReaction", "left"],
        ["startDragReaction", "right"],
      ]
    );
  });
});

describe("hit-renderer OS file drop (#459)", () => {
  function makeDragEvent({ types = ["Files"], files = [] } = {}) {
    return {
      prevented: false,
      preventDefault() { this.prevented = true; },
      dataTransfer: { types, files, dropEffect: "" },
    };
  }

  it("macOS registers no drop machinery at all: no listeners, no affordance, no accept handler", () => {
    const h = createHarness({ isMac: true });
    assert.strictEqual(h.area.listeners.get("dragover"), undefined);
    assert.strictEqual(h.area.listeners.get("drop"), undefined);
    assert.strictEqual(h.apiHandlers.dropAccepted, undefined);
  });

  it("dragover with files shows the copy affordance outside mini mode", () => {
    const h = createHarness();
    const evt = makeDragEvent();
    h.area.listeners.get("dragover")(evt);
    assert.strictEqual(evt.prevented, true);
    assert.strictEqual(evt.dataTransfer.dropEffect, "copy");
  });

  it("dragover gives no affordance in mini mode or for non-file drags", () => {
    const mini = createHarness({ sendState: { currentState: "idle", miniMode: true, dndEnabled: false } });
    const miniEvt = makeDragEvent();
    mini.area.listeners.get("dragover")(miniEvt);
    assert.strictEqual(miniEvt.prevented, false);
    assert.strictEqual(miniEvt.dataTransfer.dropEffect, "");

    const h = createHarness();
    const textEvt = makeDragEvent({ types: ["text/plain"] });
    h.area.listeners.get("dragover")(textEvt);
    assert.strictEqual(textEvt.prevented, false);
  });

  it("drop resolves paths through the preload bridge, filtering non-filesystem Files", () => {
    const h = createHarness();
    const evt = makeDragEvent({ files: [{ path: "" }, { path: "/proj/dir" }, { path: "/other" }] });
    h.area.listeners.get("drop")(evt);
    assert.strictEqual(evt.prevented, true);
    // Array.from: the paths array is born in the vm realm — copy it into the
    // host realm so deepStrictEqual's prototype check passes.
    const dropCalls = h.apiCalls
      .filter((c) => c[0] === "dropFiles")
      .map((c) => [c[0], Array.from(c[1])]);
    assert.deepStrictEqual(dropCalls, [["dropFiles", ["/proj/dir", "/other"]]]);
  });

  it("drop sends nothing when every File lacks a filesystem path", () => {
    const h = createHarness();
    const evt = makeDragEvent({ files: [{ path: "" }] });
    h.area.listeners.get("drop")(evt);
    assert.deepStrictEqual(h.apiCalls.filter((c) => c[0] === "dropFiles" || c[0] === "dropPaths"), []);
  });

  it("drop is inert in mini mode even if the event slips through", () => {
    const h = createHarness({ sendState: { currentState: "idle", miniMode: true, dndEnabled: false } });
    const evt = makeDragEvent({ files: [{ path: "/proj" }] });
    h.area.listeners.get("drop")(evt);
    assert.deepStrictEqual(h.apiCalls.filter((c) => c[0] === "dropFiles" || c[0] === "dropPaths"), []);
  });

  it("accepted drop plays the double reaction through the local isReacting gate", () => {
    const h = createHarness();
    h.apiHandlers.dropAccepted();
    assert.deepStrictEqual(
      h.apiCalls.filter((c) => c[0] === "playClickReaction"),
      [["playClickReaction", "flail.svg", 3500]]
    );
    // While reacting, a second accept must not stack another animation.
    h.apiHandlers.dropAccepted();
    assert.strictEqual(h.apiCalls.filter((c) => c[0] === "playClickReaction").length, 1);
  });

  it("accepted drop falls back to the click poke for double-less themes (Calico)", () => {
    const h = createHarness();
    h.apiHandlers.themeConfig({ reactions: {
      clickLeft: { file: "left.svg", duration: 2500 },
      clickRight: { file: "right.svg", duration: 2500 },
      drag: { file: "drag.svg" },
    } });
    h.apiHandlers.dropAccepted();
    const plays = h.apiCalls.filter((c) => c[0] === "playClickReaction");
    assert.strictEqual(plays.length, 1);
    assert.ok(["left.svg", "right.svg"].includes(plays[0][1]), plays[0][1]);
    assert.strictEqual(plays[0][2], 2500);
  });

  it("accepted drop stays silent for drag-only themes (Cloudling) or a busy pet", () => {
    const noReact = createHarness();
    noReact.apiHandlers.themeConfig({ reactions: { drag: { file: "drag.svg" } } });
    noReact.apiHandlers.dropAccepted();
    assert.deepStrictEqual(noReact.apiCalls.filter((c) => c[0] === "playClickReaction"), []);

    const busy = createHarness({ sendState: { currentState: "working", miniMode: false, dndEnabled: false } });
    busy.apiHandlers.dropAccepted();
    assert.deepStrictEqual(busy.apiCalls.filter((c) => c[0] === "playClickReaction"), []);
  });
});

describe("hit-renderer Nyx pet input (plan B Task 4)", () => {
  const CODEX_REACTIONS = {
    drag: { file: "codex-pet-running-loop.svg" },
    clickLeft: { file: "codex-pet-jumping-once.svg", duration: 840 },
    clickRight: { file: "codex-pet-jumping-once.svg", duration: 840 },
    double: { files: ["codex-pet-waving-once.svg"], duration: 700 },
  };

  function plays(h) {
    return h.apiCalls.filter((c) => c[0] === "playClickReaction").map((c) => [c[1], c[2]]);
  }

  it("hit.html loads nyx-pet-input.js before hit-renderer.js", () => {
    const a = HIT_HTML.indexOf("nyx-pet-input.js");
    const b = HIT_HTML.indexOf("hit-renderer.js");
    assert.ok(a !== -1 && a < b);
  });

  it("a single click opens chat after 400 ms and still reveals the HUD", () => {
    const h = createHarness();
    h.click();
    assert.ok(h.names().includes("revealSessionHud"));
    h.advance(399);
    assert.ok(!h.names().includes("openChat"));
    h.advance(1);
    assert.deepStrictEqual(h.names().filter((n) => n === "openChat"), ["openChat"]);
  });

  it("a double click starts voice once and never opens chat", () => {
    const h = createHarness();
    h.click();
    h.advance(200);
    h.click();
    h.advance(2000);
    assert.deepStrictEqual(h.names().filter((n) => n === "startVoice" || n === "openChat"), ["startVoice"]);
    assert.deepStrictEqual(plays(h), []);
  });

  it("(d) Codex-style theme: annoyed plays the poke for the first-click side, flail plays double", () => {
    const h = createHarness({ reactions: CODEX_REACTIONS });
    h.click({ clientX: 20 });
    h.advance(100);
    h.click({ clientX: 180 });
    h.advance(100);
    h.click({ clientX: 180 });
    h.advance(1000);
    assert.deepStrictEqual(plays(h), [["codex-pet-jumping-once.svg", 840]]);
    assert.ok(!h.names().includes("startVoice"));
    assert.ok(!h.names().includes("openChat"));

    const f = createHarness({ reactions: CODEX_REACTIONS });
    for (let i = 0; i < 4; i++) { f.click(); f.advance(100); }
    f.advance(1000);
    assert.deepStrictEqual(plays(f), [["codex-pet-waving-once.svg", 700]]);
  });

  it("a poke plays over a tired pet's pose, and not over a trip or once the pose is down", () => {
    const poke = (state) => {
      const h = createHarness({ sendState: { currentState: "roam", miniMode: false, dndEnabled: false } });
      if (state) h.apiHandlers.stateSync(state);
      for (let i = 0; i < 4; i++) { h.click(); h.advance(100); }
      h.advance(1000);
      return plays(h);
    };
    assert.deepStrictEqual(poke({ tiredPose: true }), [["flail.svg", 3500]]);
    assert.deepStrictEqual(poke(null), [], "a trip");
    assert.deepStrictEqual(poke({ tiredPose: false }), []);
    assert.deepStrictEqual(poke({ tiredPose: true, currentState: "error" }), [], "an alert");
    assert.deepStrictEqual(poke({ tiredPose: true, dndEnabled: true }), []);
  });

  it("(d) four clicks on the default theme flail", () => {
    const h = createHarness();
    for (let i = 0; i < 4; i++) { h.click(); h.advance(100); }
    h.advance(1000);
    assert.deepStrictEqual(plays(h), [["flail.svg", 3500]]);
  });

  it("(g) contextmenu opens the radial at the cursor", () => {
    const h = createHarness();
    let prevented = false;
    h.context.document._dispatch("contextmenu", { preventDefault() { prevented = true; }, screenX: 640, screenY: 480 });
    assert.ok(prevented);
    const calls = h.apiCalls.filter((c) => c[0] === "openRadial");
    assert.strictEqual(calls.length, 1);
    assert.deepStrictEqual({ ...calls[0][1] }, { x: 640, y: 480 });
    assert.ok(!h.names().includes("showContextMenu"));
  });

  it("(g) a 700 ms hover reveals the session HUD; leaving earlier does not", () => {
    const h = createHarness();
    h.dispatchArea("pointerenter");
    h.advance(699);
    assert.ok(!h.names().includes("revealSessionHud"));
    h.advance(1);
    assert.deepStrictEqual(h.names(), ["revealSessionHud"]);

    const early = createHarness();
    early.dispatchArea("pointerenter");
    early.advance(300);
    early.dispatchArea("pointerleave");
    early.advance(2000);
    assert.ok(!early.names().includes("revealSessionHud"));
  });

  it("(e/g) a long press opens the radial, releases the drag lock, then ignores movement and the release", () => {
    const h = createHarness();
    h.pointerdown({ clientX: 100, clientY: 100, screenX: 900, screenY: 700 });
    h.advance(500);
    const radial = h.apiCalls.filter((c) => c[0] === "openRadial");
    assert.strictEqual(radial.length, 1);
    assert.deepStrictEqual({ ...radial[0][1] }, { x: 900, y: 700 });
    assert.deepStrictEqual(h.apiCalls.filter((c) => c[0] === "dragLock").map((c) => c[1]), [true, false]);
    h.pointermove({ clientX: 120, clientY: 100 });
    h.advance(50);
    h.pointerup({});
    h.advance(2000);
    const n = h.names();
    assert.ok(!n.includes("dragMove"), "no drag after a long press");
    assert.ok(!n.includes("startDragReaction"), "no drag reaction after a long press");
    assert.ok(!n.includes("dragEnd"));
    assert.ok(!n.includes("openChat"), "the release opens nothing");
  });

  it("dragging cancels the click: no chat after a drag", () => {
    const h = createHarness();
    h.pointerdown({ clientX: 100, clientY: 100 });
    h.pointermove({ clientX: 130, clientY: 100 });
    h.advance(20);
    h.pointerup({ clientX: 130 });
    h.advance(2000);
    assert.ok(h.names().includes("dragEnd"));
    assert.ok(!h.names().includes("openChat"));
    assert.ok(!h.names().includes("openRadial"));
  });

  it("a cancelled press opens nothing later and does not arm a stray double click", () => {
    const h = createHarness();
    h.click();
    h.advance(100);
    h.pointerdown({ clientX: 100, clientY: 100 });
    h.dispatchArea("pointercancel");
    h.advance(5000);
    assert.ok(!h.names().includes("openRadial"));
    assert.ok(!h.names().includes("openChat"));
    h.click();
    h.advance(5000);
    assert.ok(!h.names().includes("startVoice"));
    assert.deepStrictEqual(h.names().filter((n) => n === "openChat"), ["openChat"]);
  });

  it("a click in mini mode exits mini and opens nothing", () => {
    const h = createHarness({ sendState: { currentState: "idle", miniMode: true, dndEnabled: false } });
    h.click();
    h.advance(2000);
    assert.ok(h.names().includes("exitMiniMode"));
    assert.ok(!h.names().includes("openChat"));
    assert.ok(!h.names().includes("openRadial"));
  });
});
