"use strict";

// Mood display precedence inside the real renderer.js (plan B Task 3),
// loaded in a vm with the same fake DOM approach as renderer-low-power.test.js.

const { describe, it } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SRC = path.join(__dirname, "..", "src");
const read = (f) => fs.readFileSync(path.join(SRC, f), "utf8").replace(/\r\n/g, "\n");

class FakeElement {
  constructor(tagName) {
    this.tagName = tagName.toUpperCase();
    const props = {};
    this.style = { setProperty: (k, v) => { props[k] = v; }, _props: props };
    this.attributes = new Map();
    this.children = [];
    this.parentNode = null;
    this.isConnected = false;
    this.className = "";
    this.id = "";
    this.data = "";
    this.src = "";
    this.contentDocument = null;
    this.contentWindow = {};
    this.listeners = new Map();
    const set = new Set();
    this.classList = {
      add: (c) => set.add(c),
      remove: (c) => set.delete(c),
      toggle: (c, on) => { if (on) set.add(c); else set.delete(c); },
      contains: (c) => set.has(c),
      _set: set,
    };
  }
  get offsetHeight() { return 1; }
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
    if (name === "data") this.data = String(value);
    if (name === "src") this.src = String(value);
  }
  getAttribute(name) {
    if (name === "data") return this.data || this.attributes.get(name) || "";
    if (name === "src") return this.src || this.attributes.get(name) || "";
    return this.attributes.get(name) || "";
  }
  appendChild(child) {
    child.parentNode = this;
    child.isConnected = true;
    this.children.push(child);
    return child;
  }
  remove() {
    this.isConnected = false;
    if (this.parentNode) {
      this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
      this.parentNode = null;
    }
  }
  addEventListener(event, cb) { this.listeners.set(event, cb); }
  querySelectorAll() {
    return this.children.filter((c) => c.tagName === "OBJECT"
      || (c.tagName === "IMG" && String(c.className).split(/\s+/).includes("clawd-img")));
  }
}

function createHarness() {
  const handlers = {};
  const container = new FakeElement("div");
  container.id = "pet-container";
  container.isConnected = true;
  const clawd = new FakeElement("object");
  clawd.id = "clawd";
  clawd.data = "../assets/svg/idle.svg";
  container.appendChild(clawd);
  const document = {
    getElementById(id) {
      if (id === "pet-container") return container;
      if (id === "clawd") return clawd;
      return null;
    },
    createElement: (tag) => new FakeElement(tag),
  };
  const electronAPI = new Proxy({}, {
    get(_t, prop) {
      const name = String(prop);
      if (name.startsWith("on")) return (cb) => { handlers[name] = cb; };
      return () => {};
    },
  });
  const context = {
    document,
    window: {
      themeConfig: {
        assetsPath: "../assets/svg",
        eyeTracking: { states: ["idle"] },
        moods: { thinking: "think.svg", listening: "idle.svg", success: "yay.svg" },
      },
      electronAPI,
      getComputedStyle: (el) => ({ opacity: el.style.opacity || "1" }),
      matchMedia: () => ({ matches: false }),
    },
    console: { warn() {} },
    setTimeout: () => ({}),
    clearTimeout: () => {},
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(read("nyx-mood-map.js"), context);
  vm.runInContext(read("nyx-mood-overlay.js"), context);
  vm.runInContext(`${read("renderer.js")}
globalThis.__moodTest = {
  get shown() { return pendingSvgFile || currentDisplayedSvg; },
  get currentState() { return currentState; },
  shouldPauseForLowPower: () => shouldPauseForLowPower(),
};`, context);
  return { handlers, container, t: context.__moodTest };
}

describe("renderer mood display", () => {
  it("subscribes to the four mood channels", () => {
    const h = createHarness();
    for (const n of ["onMoodChange", "onMoodLevel", "onMoodBehavior", "onMoodTilt"]) {
      assert.strictEqual(typeof h.handlers[n], "function", n);
    }
  });

  it("a mood beats low-priority agent states and yields to high-priority ones", () => {
    const h = createHarness();
    h.handlers.onStateChange("idle", "idle.svg");
    assert.strictEqual(h.t.shown, "idle.svg");

    h.handlers.onMoodChange({ mood: "thinking", overlay: "glow-tilt", base: true, lowResource: false });
    assert.strictEqual(h.t.shown, "think.svg");
    assert.ok(h.container.classList.contains("nyx-ov-glow-tilt"));

    h.handlers.onStateChange("error", "error.svg");
    assert.strictEqual(h.t.shown, "error.svg", "agent error (8) wins");
    assert.strictEqual(h.t.currentState, "error");

    h.handlers.onStateChange("working", "work.svg");
    assert.strictEqual(h.t.shown, "think.svg", "mood beats working (3)");
    assert.strictEqual(h.t.currentState, "working", "the agent state is still tracked");
  });

  it("decay back to idle restores the last agent visual", () => {
    const h = createHarness();
    h.handlers.onStateChange("working", "work.svg");
    h.handlers.onMoodChange({ mood: "success", overlay: "bounce", base: true, lowResource: false });
    assert.strictEqual(h.t.shown, "yay.svg");
    h.handlers.onMoodChange({ mood: "idle", overlay: "none", base: true, lowResource: false });
    assert.strictEqual(h.t.shown, "work.svg");
    assert.ok(!h.container.classList.contains("nyx-ov-bounce"));
  });

  it("a gated mood (base false) keeps the agent file and shows no overlay", () => {
    const h = createHarness();
    h.handlers.onStateChange("working", "work.svg");
    h.handlers.onMoodChange({ mood: "thinking", overlay: "none", base: false, lowResource: false });
    assert.strictEqual(h.t.shown, "work.svg");
    assert.strictEqual([...h.container.classList._set].filter((c) => c.startsWith("nyx-ov-")).length, 0);
  });

  it("mini states always win", () => {
    const h = createHarness();
    h.handlers.onMoodChange({ mood: "thinking", overlay: "glow-tilt", base: true, lowResource: false });
    h.handlers.onStateChange("mini-idle", "mini.svg");
    assert.strictEqual(h.t.shown, "mini.svg");
  });

  it("low-power idle does not pause a mood sprite shown over an idle agent", () => {
    const h = createHarness();
    h.handlers.onLowPowerIdleModeChange(true);
    h.handlers.onStateChange("idle", "idle.svg");
    assert.strictEqual(h.t.shouldPauseForLowPower(), true);
    h.handlers.onMoodChange({ mood: "thinking", overlay: "glow-tilt", base: true, lowResource: false });
    assert.strictEqual(h.t.shouldPauseForLowPower(), false);
    h.handlers.onMoodChange({ mood: "idle", overlay: "none", base: true, lowResource: false });
    assert.strictEqual(h.t.shouldPauseForLowPower(), true);
  });

  it("mood:tilt sets the --nyx-tilt variable", () => {
    const h = createHarness();
    h.handlers.onMoodTilt({ deg: -4 });
    assert.strictEqual(h.container.style._props["--nyx-tilt"], "-4deg");
    h.handlers.onMoodTilt({});
    assert.strictEqual(h.container.style._props["--nyx-tilt"], "0deg");
  });
});
