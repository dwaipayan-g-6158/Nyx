"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createRuntimeApplier, applyEnvAtBoot, ENV_KEYS } = require("../src/nyx-runtime-apply");

const hw = (o) => ({ ramGb: 32, cores: 14, hasVulkan: true, ...o });
const has = (env, key) => Object.prototype.hasOwnProperty.call(env, key);

function setup(over = {}) {
  const env = over.env || {};
  const calls = { updates: [], restarts: 0, noted: 0 };
  let snapshot = { nyxProfile: "balanced", nyxLowResource: false, ...over.snapshot };
  const settingsController = {
    getSnapshot: () => snapshot,
    applyUpdate: async (key, value) => {
      calls.updates.push([key, value]);
      const result = over.updateResult ? over.updateResult(key, value) : { status: "ok" };
      if (result.status === "ok") snapshot = { ...snapshot, [key]: value };
      return result;
    },
  };
  const restartSidecar = over.restartSidecar || (async () => { calls.restarts += 1; });
  const applier = createRuntimeApplier({
    env,
    platform: over.platform || "win32",
    settingsController,
    restartSidecar: async () => { const r = await restartSidecar(); return r; },
    isSidecarRunning: over.isSidecarRunning || (async () => true),
    getHardware: () => hw(over.hw),
    engine: { noteRuntimeChanged: () => { calls.noted += 1; } },
  });
  return { applier, env, calls, snapshot: () => snapshot };
}

const four = (env) => ENV_KEYS.map((k) => env[k]);

test("lightweight sets env and pref and restarts once", async () => {
  const { applier, env, calls } = setup();
  const result = await applier.applyProfile({ profile: "lightweight" });
  assert.deepStrictEqual(four(env), ["3", "4096", "cpu", "0"]);
  assert.deepStrictEqual(calls.updates[0], ["nyxProfile", "lightweight"]);
  assert.strictEqual(calls.restarts, 1);
  assert.strictEqual(calls.noted, 1);
  assert.deepStrictEqual(result, {
    profile: "lightweight",
    runtime: { threads: 3, ctx: 4096, device: "cpu", animationFps: 15, neuralVoice: false },
    restarted: true,
    fellBackToCpu: false,
  });
});

test("lightweight also turns low-resource mode on and leaving it turns it off", async () => {
  const { applier, calls } = setup();
  await applier.applyProfile({ profile: "lightweight" });
  assert.deepStrictEqual(calls.updates, [["nyxProfile", "lightweight"], ["nyxLowResource", true]]);
  calls.updates.length = 0;
  await applier.applyProfile({ profile: "balanced" });
  assert.deepStrictEqual(calls.updates, [["nyxProfile", "balanced"], ["nyxLowResource", false]]);
  calls.updates.length = 0;
  await applier.applyProfile({ profile: "performance" });
  assert.deepStrictEqual(calls.updates, [["nyxProfile", "performance"]]);
});

test("a refused nyxLowResource write is ignored", async () => {
  const { applier, calls } = setup({
    updateResult: (key) => (key === "nyxLowResource" ? { status: "error", message: "unknown settings key: nyxLowResource" } : { status: "ok" }),
  });
  const result = await applier.applyProfile({ profile: "lightweight" });
  assert.strictEqual(result.profile, "lightweight");
  assert.strictEqual(calls.restarts, 1);
});

test("balanced deletes a threads key an earlier profile set", async () => {
  const { applier, env } = setup({ env: { MINICPM_THREADS: "3" } });
  await applier.applyProfile({ profile: "balanced" });
  assert.strictEqual(has(env, "MINICPM_THREADS"), false);
  assert.deepStrictEqual([env.MINICPM_CTX, env.MINICPM_DEVICE, env.MINICPM_GPU_LAYERS], ["4096", "cpu", "0"]);
});

test("apply is single-flight and rolls back env and pref when restart fails", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let restarts = 0;
  const { applier, calls } = setup({ restartSidecar: async () => { restarts += 1; await gate; } });
  const first = applier.applyProfile({ profile: "lightweight" });
  const same = applier.applyProfile({ profile: "lightweight" });
  await assert.rejects(() => applier.applyProfile({ profile: "balanced" }), /in progress/);
  await new Promise((resolve) => setImmediate(resolve));
  release();
  const [a, b] = await Promise.all([first, same]);
  assert.deepStrictEqual(a, b);
  assert.strictEqual(restarts, 1);
  assert.strictEqual(calls.noted, 1);
  await applier.applyProfile({ profile: "balanced" });
});

test("a failed restart restores env, deleting keys that were unset, and the old pref", async () => {
  const before = { MINICPM_CTX: "4096", MINICPM_DEVICE: "auto" };
  const { applier, env, calls, snapshot } = setup({
    env: { ...before },
    snapshot: { nyxProfile: "balanced" },
    restartSidecar: async () => { throw new Error("llama-server did not start"); },
  });
  await assert.rejects(() => applier.applyProfile({ profile: "lightweight" }), /llama-server did not start/);
  assert.deepStrictEqual({ ...env }, before);
  assert.strictEqual(has(env, "MINICPM_THREADS"), false);
  assert.strictEqual(has(env, "MINICPM_GPU_LAYERS"), false);
  assert.deepStrictEqual(calls.updates.filter(([k]) => k === "nyxProfile"), [["nyxProfile", "lightweight"], ["nyxProfile", "balanced"]]);
  assert.strictEqual(snapshot().nyxProfile, "balanced");
  assert.strictEqual(snapshot().nyxLowResource, false);
  assert.strictEqual(calls.noted >= 1, true);
  // The lock is released: a later apply works.
  const again = setup();
  await again.applier.applyProfile({ profile: "balanced" });
});

test("an unknown profile rejects and changes nothing", async () => {
  const { applier, env, calls } = setup();
  for (const profile of ["turbo", "", undefined, null, 3]) {
    await assert.rejects(() => applier.applyProfile({ profile }), /unknown profile/);
  }
  await assert.rejects(() => applier.applyProfile(null), /unknown profile/);
  assert.deepStrictEqual({ ...env }, {});
  assert.deepStrictEqual(calls.updates, []);
  assert.strictEqual(calls.restarts, 0);
});

test("a refused profile write aborts before env or restart", async () => {
  const { applier, env, calls } = setup({ updateResult: () => ({ status: "error", message: "settings locked" }) });
  await assert.rejects(() => applier.applyProfile({ profile: "lightweight" }), /settings locked/);
  assert.deepStrictEqual({ ...env }, {});
  assert.strictEqual(calls.restarts, 0);
  assert.strictEqual(calls.noted, 0);
});

test("performance retries on the CPU when the Vulkan restart fails", async () => {
  let restarts = 0;
  const seenDevices = [];
  const env = {};
  const { applier, calls, snapshot } = setup({
    env,
    restartSidecar: async () => {
      restarts += 1;
      seenDevices.push(env.MINICPM_DEVICE);
      if (env.MINICPM_DEVICE === "vulkan") throw new Error("vulkan init failed");
    },
  });
  const result = await applier.applyProfile({ profile: "performance" });
  assert.strictEqual(restarts, 2);
  assert.deepStrictEqual(seenDevices, ["vulkan", "cpu"]);
  assert.strictEqual(result.fellBackToCpu, true);
  assert.strictEqual(result.restarted, true);
  assert.strictEqual(result.runtime.device, "cpu");
  assert.strictEqual(result.runtime.ctx, 8192);
  assert.deepStrictEqual([env.MINICPM_DEVICE, env.MINICPM_GPU_LAYERS], ["cpu", "0"]);
  assert.strictEqual(snapshot().nyxProfile, "performance");
  assert.strictEqual(calls.noted >= 1, true);
});

test("performance rolls back when the CPU retry fails too", async () => {
  const env = { MINICPM_CTX: "4096" };
  const { applier, snapshot } = setup({ env, restartSidecar: async () => { throw new Error("out of memory"); } });
  await assert.rejects(() => applier.applyProfile({ profile: "performance" }), /out of memory/);
  assert.deepStrictEqual({ ...env }, { MINICPM_CTX: "4096" });
  assert.strictEqual(snapshot().nyxProfile, "balanced");
});

test("performance without a Vulkan binary runs on the CPU without a fallback", async () => {
  const { applier, env } = setup({ hw: { hasVulkan: false } });
  const result = await applier.applyProfile({ profile: "performance" });
  assert.strictEqual(result.fellBackToCpu, false);
  assert.strictEqual(env.MINICPM_DEVICE, "cpu");
});

test("restart false never restarts; omitted restarts only a running sidecar; true always restarts", async () => {
  const off = setup();
  assert.strictEqual((await off.applier.applyProfile({ profile: "lightweight", restart: false })).restarted, false);
  assert.strictEqual(off.calls.restarts, 0);
  assert.deepStrictEqual(four(off.env), ["3", "4096", "cpu", "0"]);

  const idle = setup({ isSidecarRunning: async () => false });
  assert.strictEqual((await idle.applier.applyProfile({ profile: "lightweight" })).restarted, false);
  assert.strictEqual(idle.calls.restarts, 0);

  const forced = setup({ isSidecarRunning: async () => false });
  assert.strictEqual((await forced.applier.applyProfile({ profile: "lightweight", restart: true })).restarted, true);
  assert.strictEqual(forced.calls.restarts, 1);
});

test("a throwing isSidecarRunning changes nothing", async () => {
  const { applier, env, calls } = setup({ isSidecarRunning: async () => { throw new Error("probe failed"); } });
  await assert.rejects(() => applier.applyProfile({ profile: "lightweight" }), /probe failed/);
  assert.deepStrictEqual({ ...env }, {});
  assert.deepStrictEqual(calls.updates, []);
});

test("getProfile reports the stored profile, its runtime, the hardware and the recommendation", () => {
  const { applier } = setup({ snapshot: { nyxProfile: "lightweight" } });
  assert.deepStrictEqual(applier.getProfile(), {
    profile: "lightweight",
    runtime: { threads: 3, ctx: 4096, device: "cpu", animationFps: 15, neuralVoice: false },
    hardware: hw(),
    recommended: "balanced",
  });
  assert.strictEqual(setup({ snapshot: { nyxProfile: "bogus" } }).applier.getProfile().profile, "balanced");
});

test("off Windows the device and GPU-layer keys are left to the gateway", async () => {
  const { applier, env } = setup({ platform: "darwin" });
  await applier.applyProfile({ profile: "lightweight" });
  assert.deepStrictEqual([env.MINICPM_THREADS, env.MINICPM_CTX], ["3", "4096"]);
  assert.strictEqual(has(env, "MINICPM_DEVICE"), false);
  assert.strictEqual(has(env, "MINICPM_GPU_LAYERS"), false);
});

test("applyEnvAtBoot fills only keys that are not set", () => {
  const env = { MINICPM_CTX: "2048", MINICPM_DEVICE: "" };
  applyEnvAtBoot(env, "lightweight", hw(), "win32");
  assert.deepStrictEqual({ ...env }, { MINICPM_CTX: "2048", MINICPM_DEVICE: "cpu", MINICPM_THREADS: "3", MINICPM_GPU_LAYERS: "0" });
  const balanced = {};
  applyEnvAtBoot(balanced, "balanced", hw(), "win32");
  assert.deepStrictEqual({ ...balanced }, { MINICPM_CTX: "4096", MINICPM_DEVICE: "cpu", MINICPM_GPU_LAYERS: "0" });
  const unknown = {};
  applyEnvAtBoot(unknown, "bogus", hw(), "win32");
  assert.strictEqual(unknown.MINICPM_CTX, "4096");
});

// ── engine domain wiring (src/nyx-ui-engine.js) ──

const { create, createWith } = require("../src/nyx-ui-engine");

function domainSetup(over = {}) {
  const env = {};
  const restarts = [];
  const updates = [];
  let snapshot = { nyxProfile: "balanced" };
  const minicpmChat = {
    getSidecarUrl: () => "http://127.0.0.1:18790",
    getSidecarBinary: () => null,
    getSidecarPid: () => 10,
    restartSidecar: over.restartSidecar || (async () => { restarts.push(1); return { status: "ok" }; }),
  };
  const deps = {
    minicpmChat,
    settingsController: {
      getSnapshot: () => snapshot,
      applyUpdate: async (key, value) => { updates.push([key, value]); snapshot = { ...snapshot, [key]: value }; return { status: "ok" }; },
    },
  };
  const fetched = [];
  const instance = createWith(deps, {
    env,
    platform: "win32",
    getHardware: () => hw(),
    fetchJson: async (method, url) => {
      fetched.push(method + " " + url);
      if (over.offline) throw new Error("ECONNREFUSED");
      return { status: 200, json: { ok: true, alive: true, device: "cpu", model_name: "m.gguf" } };
    },
    listProcesses: async () => [{ pid: 10, ppid: 1, rss: 1024 * 1024, cmd: "sidecar" }],
  });
  return { instance, env, restarts, updates, fetched };
}

test("the engine domain exposes status, benchmark, getProfile and applyProfile", async () => {
  const { instance, fetched } = domainSetup();
  assert.deepStrictEqual(Object.keys(instance.handlers).sort(), ["applyProfile", "benchmark", "getProfile", "status"]);
  assert.deepStrictEqual(await instance.handlers.status(), { state: "ready", device: "cpu", rssMb: 1024, tokensPerSec: null, modelName: "m.gguf" });
  assert.deepStrictEqual(fetched, ["GET http://127.0.0.1:18790/api/health"]);
  assert.strictEqual((await instance.handlers.getProfile()).profile, "balanced");
  assert.deepStrictEqual(instance.getProfile(), await instance.handlers.getProfile());
});

test("applyProfile reaches the applier and restarts the sidecar the chat owns", async () => {
  const { instance, env, restarts, updates } = domainSetup();
  const result = await instance.handlers.applyProfile({ profile: "lightweight" });
  assert.strictEqual(result.restarted, true);
  assert.strictEqual(restarts.length, 1);
  assert.deepStrictEqual(updates[0], ["nyxProfile", "lightweight"]);
  assert.strictEqual(env.MINICPM_THREADS, "3");
  await assert.rejects(async () => instance.handlers.applyProfile(null), /profile/);
  await assert.rejects(async () => instance.handlers.applyProfile({ profile: "lightweight", restart: "yes" }), /restart/);
});

test("an offline engine is not restarted unless asked, and applyProfile still saves the profile", async () => {
  const { instance, restarts, updates } = domainSetup({ offline: true });
  const result = await instance.handlers.applyProfile({ profile: "lightweight" });
  assert.strictEqual(result.restarted, false);
  assert.strictEqual(restarts.length, 0);
  assert.strictEqual(updates.length >= 1, true);
});

test("a restart that resolves with ok:false counts as a failure and rolls back", async () => {
  const { instance, env, updates } = domainSetup({ restartSidecar: async () => ({ ok: false, error: "sidecar exited" }) });
  await assert.rejects(() => instance.handlers.applyProfile({ profile: "lightweight" }), /sidecar exited/);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(env, "MINICPM_THREADS"), false);
  assert.deepStrictEqual(updates.filter(([k]) => k === "nyxProfile").pop(), ["nyxProfile", "balanced"]);
});

test("create(deps) touches nothing in deps until a handler runs", async () => {
  const trap = new Proxy({}, { get() { throw new Error("deps read during create"); } });
  const instance = create(trap);
  assert.strictEqual(typeof instance.handlers.status, "function");
  assert.strictEqual(typeof instance.handlers.applyProfile, "function");
});

test("a missing chat instance leaves the engine offline instead of throwing", async () => {
  const instance = createWith(
    { minicpmChat: null, settingsController: { getSnapshot: () => ({}), applyUpdate: async () => ({ status: "ok" }) } },
    { env: {}, getHardware: () => hw(), fetchJson: async () => { throw new Error("down"); }, listProcesses: async () => [] },
  );
  assert.strictEqual((await instance.handlers.status()).state, "offline");
  await assert.rejects(() => instance.handlers.applyProfile({ profile: "lightweight", restart: true }), /not available/);
});
