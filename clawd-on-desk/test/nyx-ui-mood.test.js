"use strict";

const test = require("node:test");
const assert = require("node:assert");

const domain = require("../src/nyx-ui-mood");
const mood = require("../src/nyx-mood");

function trapDeps() {
  return new Proxy({}, { get(_t, key) { throw new Error("create touched deps." + String(key)); } });
}

test("create(deps) does not touch deps and returns set and level handlers", () => {
  const instance = domain.create(trapDeps());
  assert.strictEqual(typeof instance.handlers.set, "function");
  assert.strictEqual(typeof instance.handlers.level, "function");
});

test("handlers forward to the installed engine and are no-ops without one", () => {
  const instance = domain.create({});
  mood.installMoodEngine(null);
  assert.strictEqual(instance.handlers.set({ mood: "thinking" }), false);
  const calls = [];
  mood.installMoodEngine({
    setMood: (m, o) => { calls.push(["set", m, o]); return true; },
    setLevel: (l) => { calls.push(["level", l]); },
  });
  assert.strictEqual(instance.handlers.set({ mood: "thinking" }), true);
  instance.handlers.set({ mood: "speaking", ttlMs: 5000 });
  instance.handlers.level({ level: 0.4 });
  instance.handlers.level(0.7); // master plan form: level(n)
  assert.deepStrictEqual(calls, [
    ["set", "thinking", undefined],
    ["set", "speaking", { ttlMs: 5000 }],
    ["level", 0.4],
    ["level", 0.7],
  ]);
  mood.installMoodEngine(null);
});

test("set rejects a payload without a mood string", () => {
  const instance = domain.create({});
  assert.throws(() => instance.handlers.set({}), /mood/);
});
