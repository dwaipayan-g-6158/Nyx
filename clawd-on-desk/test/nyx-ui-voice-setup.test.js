"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../src/nyx-ui-voice-setup");

function setup({ neural, speech, noVoice = false, noChat = false } = {}) {
  const neuralCalls = [];
  const speechCalls = [];
  const voice = {
    neural: neural || { request: async (data) => { neuralCalls.push(data); return "QUJD"; } },
    speech: speech || {
      voices: async () => ["Microsoft David", "Microsoft Zira"],
      speak: async (a) => { speechCalls.push(a); return true; },
      stop: () => { speechCalls.push("stop"); },
    },
  };
  const deps = noChat ? { minicpmChat: null } : { minicpmChat: { getVoice: noVoice ? undefined : () => voice } };
  return { handlers: create(deps).handlers, neuralCalls, speechCalls };
}

test("the voiceSetup domain exposes listVoices, sample, installKokoro and stop", () => {
  assert.deepStrictEqual(Object.keys(setup().handlers).sort(), ["installKokoro", "listVoices", "sample", "stop"]);
});

test("listVoices returns the installed Windows voices and the three Kokoro voices", async () => {
  const { handlers } = setup();
  assert.deepStrictEqual(await handlers.listVoices(), {
    windows: ["Microsoft David", "Microsoft Zira"],
    kokoro: [
      { id: "af_heart", label: "Heart" },
      { id: "am_michael", label: "Michael" },
      { id: "bf_emma", label: "Emma" },
    ],
  });
});

test("listVoices still lists Kokoro when Windows speech fails or the chat is not ready", async () => {
  const failing = setup({ speech: { voices: async () => { throw new Error("Windows speech unavailable"); }, speak: async () => true, stop() {} } });
  assert.deepStrictEqual((await failing.handlers.listVoices()).windows, []);
  assert.strictEqual((await failing.handlers.listVoices()).kokoro.length, 3);
  for (const s of [setup({ noVoice: true }), setup({ noChat: true })]) {
    const r = await s.handlers.listVoices();
    assert.deepStrictEqual(r.windows, []);
    assert.strictEqual(r.kokoro.length, 3);
  }
});

test("a Kokoro sample sends the sample sentence and returns the base64 audio", async () => {
  const { handlers, neuralCalls } = setup();
  assert.deepStrictEqual(await handlers.sample({ engine: "kokoro", voice: "af_heart" }), { kind: "audio", base64: "QUJD" });
  assert.deepStrictEqual(neuralCalls, [{ text: "Hi, I'm Nyx. This is my voice.", voice: "af_heart", rate: 0 }]);
});

test("a Kokoro sample without a voice uses Heart", async () => {
  const { handlers, neuralCalls } = setup();
  await handlers.sample({ engine: "kokoro" });
  assert.strictEqual(neuralCalls[0].voice, "af_heart");
});

test("an unknown voice or engine rejects without calling neural", async () => {
  const { handlers, neuralCalls, speechCalls } = setup();
  await assert.rejects(async () => handlers.sample({ engine: "kokoro", voice: "zz_nope" }), /unknown voice/);
  await assert.rejects(async () => handlers.sample({ engine: "kokoro", voice: { toString: () => "af_heart" } }), /unknown voice/);
  await assert.rejects(async () => handlers.sample({ engine: "cloud" }), /unknown engine/);
  await assert.rejects(async () => handlers.sample(null), /unknown engine/);
  assert.deepStrictEqual(neuralCalls, []);
  assert.deepStrictEqual(speechCalls, []);
});

test("the rate is clamped to -5..5 and rounded", async () => {
  const { handlers, neuralCalls, speechCalls } = setup();
  await handlers.sample({ engine: "kokoro", voice: "am_michael", rate: 99 });
  await handlers.sample({ engine: "kokoro", voice: "am_michael", rate: -99 });
  await handlers.sample({ engine: "kokoro", voice: "am_michael", rate: 2.6 });
  await handlers.sample({ engine: "kokoro", voice: "am_michael", rate: "fast" });
  assert.deepStrictEqual(neuralCalls.map((c) => c.rate), [5, -5, 3, 0]);
  await handlers.sample({ engine: "windows", rate: 99 });
  assert.strictEqual(speechCalls[0].rate, 5);
});

test("a neural failure, a busy worker or a missing voice engine is unavailable", async () => {
  const rejecting = setup({ neural: { request: async () => { throw new Error("Local voice unavailable"); } } });
  assert.deepStrictEqual(await rejecting.handlers.sample({ engine: "kokoro", voice: "af_heart" }), { kind: "error", code: "unavailable" });
  const busy = setup({ neural: { request: () => { throw new Error("Voice busy"); } } });
  assert.deepStrictEqual(await busy.handlers.sample({ engine: "kokoro", voice: "af_heart" }), { kind: "error", code: "unavailable" });
  for (const s of [setup({ noVoice: true }), setup({ noChat: true })]) {
    assert.deepStrictEqual(await s.handlers.sample({ engine: "kokoro", voice: "af_heart" }), { kind: "error", code: "unavailable" });
    assert.deepStrictEqual(await s.handlers.sample({ engine: "windows" }), { kind: "error", code: "unavailable" });
  }
});

test("a Windows sample speaks the sentence and returns played", async () => {
  const { handlers, speechCalls } = setup();
  assert.deepStrictEqual(await handlers.sample({ engine: "windows", voice: "Microsoft Zira", rate: 1 }), { kind: "played" });
  assert.deepStrictEqual(speechCalls, [{ text: "Hi, I'm Nyx. This is my voice.", voice: "Microsoft Zira", rate: 1 }]);
  await assert.rejects(async () => handlers.sample({ engine: "windows", voice: "x".repeat(201) }), /unknown voice/);
  await assert.rejects(async () => handlers.sample({ engine: "windows", voice: 5 }), /unknown voice/);
  const failing = setup({ speech: { voices: async () => [], speak: async () => { throw new Error("Windows speech unavailable"); }, stop() {} } });
  assert.deepStrictEqual(await failing.handlers.sample({ engine: "windows" }), { kind: "error", code: "unavailable" });
});

test("installKokoro sends the install request and maps failure to ok false", async () => {
  const good = setup();
  assert.deepStrictEqual(await good.handlers.installKokoro(), { ok: true });
  assert.deepStrictEqual(good.neuralCalls, [{ install: true }]);
  const bad = setup({ neural: { request: async () => { throw new Error("Local voice unavailable"); } } });
  assert.deepStrictEqual(await bad.handlers.installKokoro(), { ok: false });
  assert.deepStrictEqual(await setup({ noVoice: true }).handlers.installKokoro(), { ok: false });
  assert.deepStrictEqual(await setup({ noChat: true }).handlers.installKokoro(), { ok: false });
});

test("stop stops Windows speech and is harmless without a voice engine", () => {
  const { handlers, speechCalls } = setup();
  assert.strictEqual(handlers.stop(), undefined);
  assert.deepStrictEqual(speechCalls, ["stop"]);
  assert.strictEqual(setup({ noVoice: true }).handlers.stop(), undefined);
});

test("create(deps) touches nothing in deps", () => {
  const trap = new Proxy({}, { get() { throw new Error("deps read during create"); } });
  assert.strictEqual(typeof create(trap).handlers.sample, "function");
});
