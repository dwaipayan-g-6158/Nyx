"use strict";

// The old device picker (minicpm-settings:set-device*) moves MINICPM_GPU_LAYERS
// with MINICPM_DEVICE, by the same rule the runtime profiles use
// (nyx-profile runtimeEnv): "0" for the CPU, "-1" (offload all) otherwise.
// Without it a Vulkan switch after a CPU profile keeps "0" and the gateway
// never passes --gpu-layers. Off Windows the key is left alone, as
// nyx-runtime-apply does, so the gateway keeps deciding (Metal).

function gpuLayersForDevice(device, platform = process.platform) {
  if (platform !== "win32") return null;
  return device === "cpu" ? "0" : "-1";
}

// Sets MINICPM_DEVICE and MINICPM_GPU_LAYERS; returns the old values for restoreDeviceEnv.
function setDeviceEnv(env, device, platform = process.platform) {
  const previous = { device: env.MINICPM_DEVICE, gpuLayers: env.MINICPM_GPU_LAYERS };
  env.MINICPM_DEVICE = device;
  const layers = gpuLayersForDevice(device, platform);
  if (layers !== null) env.MINICPM_GPU_LAYERS = layers;
  return previous;
}

// undefined means unset: the key is deleted, never assigned "undefined".
function restoreDeviceEnv(env, previous) {
  if (previous.device === undefined) delete env.MINICPM_DEVICE; else env.MINICPM_DEVICE = previous.device;
  if (previous.gpuLayers === undefined) delete env.MINICPM_GPU_LAYERS; else env.MINICPM_GPU_LAYERS = previous.gpuLayers;
}

module.exports = { gpuLayersForDevice, setDeviceEnv, restoreDeviceEnv };
