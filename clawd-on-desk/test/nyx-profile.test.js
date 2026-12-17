"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { DEFAULT_CTX_WINDOW_TOKENS } = require("../src/minicpm-chat-context");
const { NYX_PROFILE_IDS } = require("../src/prefs");
const {
  PROFILE_IDS,
  detectHardware,
  vulkanBinaryPath,
  profileToRuntime,
  recommendProfile,
  runtimeEnv,
} = require("../src/nyx-profile");

const hw = (o) => ({ ramGb: 32, cores: 14, hasVulkan: true, ...o });

test("the profile ids are the ones prefs.js validates", () => {
  assert.strictEqual(PROFILE_IDS, NYX_PROFILE_IDS);
  assert.deepStrictEqual([...PROFILE_IDS], ["lightweight", "balanced", "performance"]);
});

test("balanced equals the shipped defaults", () => {
  assert.deepStrictEqual(profileToRuntime("balanced", hw()), { threads: 0, ctx: 4096, device: "cpu", animationFps: 30, neuralVoice: true });
});

test("lightweight and performance runtimes", () => {
  assert.deepStrictEqual(profileToRuntime("lightweight", hw()), { threads: 3, ctx: 4096, device: "cpu", animationFps: 15, neuralVoice: false });
  assert.deepStrictEqual(profileToRuntime("performance", hw()), { threads: 14, ctx: 8192, device: "vulkan", animationFps: 60, neuralVoice: true });
});

test("performance stays on the CPU without a Vulkan binary", () => {
  const r = profileToRuntime("performance", hw({ hasVulkan: false }));
  assert.strictEqual(r.device, "cpu");
  assert.strictEqual(r.ctx, 8192);
});

test("only an explicit performance choice may select Vulkan", () => {
  assert.strictEqual(profileToRuntime("balanced", hw()).device, "cpu");
  assert.strictEqual(profileToRuntime("lightweight", hw()).device, "cpu");
});

test("ctx never below the chat trim window", () => {
  for (const id of PROFILE_IDS) {
    for (const h of [hw(), hw({ cores: 2 }), hw({ cores: 0 }), hw({ cores: NaN })]) {
      const r = profileToRuntime(id, h);
      assert.ok(r.ctx >= DEFAULT_CTX_WINDOW_TOKENS, id + " ctx");
      assert.ok(r.threads === 0 || (r.threads >= 1 && r.threads <= (h.cores > 0 ? h.cores : 4)), id + " threads " + r.threads);
    }
  }
});

test("an unknown profile id is rejected", () => {
  assert.throws(() => profileToRuntime("turbo", hw()), /unknown profile/);
  assert.throws(() => profileToRuntime(undefined, hw()), /unknown profile/);
});

test("recommendProfile is balanced, lightweight for small PCs, never performance", () => {
  assert.strictEqual(recommendProfile(hw()), "balanced");
  assert.strictEqual(recommendProfile(hw({ ramGb: 6 })), "lightweight");
  assert.strictEqual(recommendProfile(hw({ cores: 4 })), "lightweight");
  assert.strictEqual(recommendProfile(hw({ ramGb: 128, cores: 64 })), "balanced");
  assert.strictEqual(recommendProfile(hw({ ramGb: 8, cores: 8 })), "balanced");
});

test("runtimeEnv maps a runtime onto the sidecar's environment keys", () => {
  assert.deepStrictEqual(runtimeEnv(profileToRuntime("performance", hw())), {
    MINICPM_THREADS: "14", MINICPM_CTX: "8192", MINICPM_DEVICE: "vulkan", MINICPM_GPU_LAYERS: "-1",
  });
  assert.deepStrictEqual(runtimeEnv(profileToRuntime("balanced", hw())), {
    MINICPM_CTX: "4096", MINICPM_DEVICE: "cpu", MINICPM_GPU_LAYERS: "0",
  });
  assert.deepStrictEqual(runtimeEnv(profileToRuntime("lightweight", hw())), {
    MINICPM_THREADS: "3", MINICPM_CTX: "4096", MINICPM_DEVICE: "cpu", MINICPM_GPU_LAYERS: "0",
  });
  assert.strictEqual(runtimeEnv(profileToRuntime("performance", hw({ hasVulkan: false }))).MINICPM_GPU_LAYERS, "0");
});

test("detectHardware reads RAM, cores and the Vulkan binary through injected deps", () => {
  const seen = [];
  const deps = {
    os: { totalmem: () => 16 * 1024 ** 3, cpus: () => new Array(14).fill({}) },
    fs: { existsSync: (p) => { seen.push(p); return true; } },
    vulkanBinary: "C:/x/llama-server.exe",
  };
  assert.deepStrictEqual(detectHardware(deps), { ramGb: 16, cores: 14, hasVulkan: true });
  assert.deepStrictEqual(seen, ["C:/x/llama-server.exe"]);
  assert.strictEqual(detectHardware({ ...deps, vulkanBinary: null }).hasVulkan, false);
  assert.strictEqual(detectHardware({ ...deps, fs: { existsSync: () => false } }).hasVulkan, false);
  assert.strictEqual(detectHardware({ ...deps, fs: { existsSync: () => { throw new Error("denied"); } } }).hasVulkan, false);
});

test("detectHardware works with the real os module", () => {
  const h = detectHardware();
  assert.ok(h.ramGb > 0 && h.cores > 0 && h.hasVulkan === false);
});

test("vulkanBinaryPath follows the sidecar binary or the dev tree", () => {
  assert.strictEqual(
    vulkanBinaryPath({ sidecarBin: path.join("C:", "app", "resources", "sidecar-bin", "minicpm-sidecar.exe"), appRoot: "C:/repo/clawd-on-desk" }),
    path.join("C:", "app", "resources", "sidecar-bin", "backends", "vulkan", "llama-server.exe"),
  );
  assert.strictEqual(
    vulkanBinaryPath({ sidecarBin: null, appRoot: path.join("C:", "repo", "clawd-on-desk") }),
    path.join("C:", "repo", "minicpm-sidecar", "bin", "win-x64", "backends", "vulkan", "llama-server.exe"),
  );
});
