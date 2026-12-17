"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { gpuLayersForDevice, setDeviceEnv, restoreDeviceEnv } = require("../src/nyx-device-env");

test("gpuLayersForDevice follows the profile rule on Windows", () => {
  assert.equal(gpuLayersForDevice("vulkan", "win32"), "-1");
  assert.equal(gpuLayersForDevice("cpu", "win32"), "0");
  assert.equal(gpuLayersForDevice("auto", "win32"), "-1");
  assert.equal(gpuLayersForDevice("", "win32"), "-1");
});

test("gpuLayersForDevice leaves the key alone off Windows", () => {
  assert.equal(gpuLayersForDevice("cpu", "darwin"), null);
  assert.equal(gpuLayersForDevice("vulkan", "linux"), null);
});

test("switching a CPU profile to Vulkan turns GPU offload on", () => {
  const env = { MINICPM_DEVICE: "cpu", MINICPM_GPU_LAYERS: "0" };
  const previous = setDeviceEnv(env, "vulkan", "win32");
  assert.deepEqual(env, { MINICPM_DEVICE: "vulkan", MINICPM_GPU_LAYERS: "-1" });
  assert.deepEqual(previous, { device: "cpu", gpuLayers: "0" });
  setDeviceEnv(env, "cpu", "win32");
  assert.deepEqual(env, { MINICPM_DEVICE: "cpu", MINICPM_GPU_LAYERS: "0" });
});

test("setDeviceEnv off Windows sets only the device", () => {
  const env = {};
  setDeviceEnv(env, "cpu", "darwin");
  assert.deepEqual(env, { MINICPM_DEVICE: "cpu" });
});

test("restoreDeviceEnv deletes keys that were unset", () => {
  const env = {};
  const previous = setDeviceEnv(env, "vulkan", "win32");
  restoreDeviceEnv(env, previous);
  assert.deepEqual(env, {});
  assert.equal("MINICPM_GPU_LAYERS" in env, false);
});
