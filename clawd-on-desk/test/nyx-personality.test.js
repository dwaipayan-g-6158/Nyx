"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { NYX_PERSONALITY_IDS, NYX_PERSONALITY_CUSTOM_MAX } = require("../src/prefs");
const {
  PERSONALITY_IDS,
  CUSTOM_MAX,
  ARCHITECT_SCAFFOLD,
  listPersonalities,
  getInstructions,
} = require("../src/nyx-personality");
const { create } = require("../src/nyx-ui-personality");

const HEADINGS = ["Executive summary", "Architecture considerations", "Options and trade-offs", "Risks and dependencies", "Recommendations", "Next steps"];

test("ids and the custom limit come from prefs.js", () => {
  assert.strictEqual(PERSONALITY_IDS, NYX_PERSONALITY_IDS);
  assert.strictEqual(CUSTOM_MAX, NYX_PERSONALITY_CUSTOM_MAX);
  assert.strictEqual(CUSTOM_MAX, 600);
  assert.deepStrictEqual([...PERSONALITY_IDS], ["companion", "professional", "architect", "creative", "minimalist", "custom"]);
});

test("listPersonalities describes every id once", () => {
  const list = listPersonalities();
  assert.deepStrictEqual(list.map((p) => p.id), [...PERSONALITY_IDS]);
  for (const p of list) {
    assert.ok(p.label && p.summary, p.id);
  }
});

test("architect lists the six headings in order and ends with the scaffold", () => {
  const s = getInstructions({ nyxPersonality: "architect" });
  let at = -1;
  for (const h of HEADINGS) {
    const i = s.indexOf("## " + h);
    assert.ok(i > at, h);
    at = i;
  }
  assert.ok(s.endsWith(ARCHITECT_SCAFFOLD));
  assert.match(ARCHITECT_SCAFFOLD, /exactly these Markdown headings, in this order, and no others/);
  assert.match(ARCHITECT_SCAFFOLD, /greeting or a one-line question, answer in one sentence without headings\.$/);
});

test("the scaffold stays last when the user's name is added", () => {
  const s = getInstructions({ nyxPersonality: "architect" }, { userName: "Giri" });
  assert.ok(s.endsWith(ARCHITECT_SCAFFOLD));
  assert.ok(s.includes("The user's name is Giri."));
});

test("only Architect has headings", () => {
  for (const id of PERSONALITY_IDS.filter((x) => x !== "architect")) {
    const s = getInstructions({ nyxPersonality: id, nyxPersonalityCustom: "Be brief" });
    assert.ok(!s.includes("## "), id);
  }
});

test("every personality stays under 1100 characters", () => {
  for (const id of PERSONALITY_IDS) {
    const s = getInstructions({ nyxPersonality: id, nyxPersonalityCustom: "z".repeat(900) }, { userName: "n".repeat(40) });
    assert.ok(s.length > 20 && s.length < 1100, id + " " + s.length);
  }
});

test("each personality reads differently", () => {
  const texts = PERSONALITY_IDS.filter((id) => id !== "custom").map((id) => getInstructions({ nyxPersonality: id }));
  assert.strictEqual(new Set(texts).size, texts.length);
});

test("an unknown id or blank custom text falls back to companion", () => {
  const companion = getInstructions({ nyxPersonality: "companion" });
  assert.strictEqual(getInstructions({ nyxPersonality: "pirate" }), companion);
  assert.strictEqual(getInstructions({}), companion);
  assert.strictEqual(getInstructions(undefined), companion);
  assert.strictEqual(getInstructions({ nyxPersonality: "custom", nyxPersonalityCustom: "   \n " }), companion);
  assert.strictEqual(getInstructions({ nyxPersonality: "custom" }), companion);
});

test("custom text is cut to 600 characters and control characters are removed", () => {
  const long = getInstructions({ nyxPersonality: "custom", nyxPersonalityCustom: "x".repeat(900) });
  assert.ok(long.includes("x".repeat(600)));
  assert.ok(!long.includes("x".repeat(601)));
  const dirty = getInstructions({ nyxPersonality: "custom", nyxPersonalityCustom: "Be\u0000 calm\u0007 and\nkind\ttoday\u007f" });
  assert.ok(dirty.includes("Be calm and kind today"));
  assert.ok(!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(dirty));
  assert.ok(!dirty.includes("\n"));
});

test("the user's name is added only when it is plain and at most 40 characters", () => {
  assert.ok(getInstructions({}, { userName: "Giri" }).includes("The user's name is Giri."));
  assert.ok(getInstructions({}, { userName: "  Giri  " }).includes("The user's name is Giri."));
  const base = getInstructions({});
  assert.strictEqual(getInstructions({}, { userName: "x".repeat(41) }), base);
  assert.ok(getInstructions({}, { userName: "x".repeat(40) }).includes("x".repeat(40)));
  assert.strictEqual(getInstructions({}, { userName: "Gi\u0000ri" }), base);
  assert.strictEqual(getInstructions({}, { userName: "Gi\nri" }), base);
  assert.strictEqual(getInstructions({}, { userName: "" }), base);
  assert.strictEqual(getInstructions({}, { userName: 42 }), base);
  assert.strictEqual(getInstructions({}, {}), base);
});

// ── domain ──

function setup({ prefs = {}, notes = [], updateResult } = {}) {
  let snapshot = { nyxPersonality: "companion", nyxPersonalityCustom: "", ...prefs };
  const updates = [];
  const settingsController = {
    getSnapshot: () => snapshot,
    applyUpdate: async (key, value) => {
      updates.push([key, value]);
      const result = updateResult ? updateResult(key, value) : { status: "ok" };
      if (result.status === "ok") snapshot = { ...snapshot, [key]: value };
      return result;
    },
  };
  const store = { read: () => ({ notes }) };
  const instance = create({ settingsController, store });
  return { instance, handlers: instance.handlers, updates, snapshot: () => snapshot };
}

test("the personality domain exposes list, get, set and getInstructions", () => {
  const { handlers, instance } = setup();
  assert.deepStrictEqual(Object.keys(handlers).sort(), ["get", "getInstructions", "list", "set"]);
  assert.strictEqual(typeof instance.getInstructions, "function");
  assert.deepStrictEqual(handlers.list().map((p) => p.id), [...PERSONALITY_IDS]);
});

test("get returns the stored id, the custom text and the resolved instructions", () => {
  const { handlers } = setup({ prefs: { nyxPersonality: "custom", nyxPersonalityCustom: "Talk like a pirate" } });
  const got = handlers.get();
  assert.strictEqual(got.id, "custom");
  assert.strictEqual(got.custom, "Talk like a pirate");
  assert.ok(got.instructions.includes("Talk like a pirate"));
  assert.strictEqual(setup({ prefs: { nyxPersonality: "bogus" } }).handlers.get().id, "companion");
});

test("getInstructions adds the name from the personal note", () => {
  const notes = [
    { id: "1", category: "general", text: "Name: Not Me" },
    { id: "2", category: "personal", text: "Name: Giri" },
  ];
  assert.ok(setup({ notes }).handlers.getInstructions().includes("The user's name is Giri."));
  assert.ok(!setup({ notes: [] }).handlers.getInstructions().includes("name is"));
  const broken = create({ settingsController: { getSnapshot: () => ({}) }, store: { read: () => { throw new Error("vault locked"); } } });
  assert.ok(!broken.handlers.getInstructions().includes("name is"));
});

test("set writes the id for a built-in personality and keeps the saved custom text", async () => {
  const { handlers, updates } = setup({ prefs: { nyxPersonalityCustom: "keep me" } });
  assert.deepStrictEqual(await handlers.set({ id: "architect" }), { status: "ok" });
  assert.deepStrictEqual(updates, [["nyxPersonality", "architect"]]);
});

test("set custom writes the id then the text", async () => {
  const { handlers, updates } = setup();
  assert.deepStrictEqual(await handlers.set({ id: "custom", custom: "Be brief" }), { status: "ok" });
  assert.deepStrictEqual(updates, [["nyxPersonality", "custom"], ["nyxPersonalityCustom", "Be brief"]]);
});

test("set rejects an unknown id, empty custom text and controller errors", async () => {
  const unknown = setup();
  await assert.rejects(async () => unknown.handlers.set({ id: "pirate" }), /unknown personality/);
  await assert.rejects(async () => unknown.handlers.set(null), /unknown personality/);
  await assert.rejects(async () => unknown.handlers.set({ id: "custom", custom: "  \n" }), /describing/);
  await assert.rejects(async () => unknown.handlers.set({ id: "custom" }), /describing/);
  assert.deepStrictEqual(unknown.updates, []);

  const refused = setup({ updateResult: () => ({ status: "error", message: "locked" }) });
  await assert.rejects(async () => refused.handlers.set({ id: "architect" }), /locked/);
});

test("a failed custom text write puts the old personality back", async () => {
  const { handlers, updates, snapshot } = setup({
    prefs: { nyxPersonality: "professional" },
    updateResult: (key) => (key === "nyxPersonalityCustom" ? { status: "error", message: "too long" } : { status: "ok" }),
  });
  await assert.rejects(async () => handlers.set({ id: "custom", custom: "Be brief" }), /too long/);
  assert.deepStrictEqual(updates, [["nyxPersonality", "custom"], ["nyxPersonalityCustom", "Be brief"], ["nyxPersonality", "professional"]]);
  assert.strictEqual(snapshot().nyxPersonality, "professional");
});

test("create(deps) touches nothing in deps", () => {
  const trap = new Proxy({}, { get() { throw new Error("deps read during create"); } });
  assert.strictEqual(typeof create(trap).handlers.list, "function");
});
