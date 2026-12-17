"use strict";

// Runtime profiles for the one resident MiniCPM5-1B (plan A2 Task 1). A profile
// only changes how the model runs (threads, context, device) and how much the
// pet animates; it never changes the model. Pure: hardware comes from
// detectHardware, which takes injected os/fs for tests.

const nodeFs = require("fs");
const nodeOs = require("os");
const path = require("path");
const { DEFAULT_CTX_WINDOW_TOKENS } = require("./minicpm-chat-context");
const { NYX_PROFILE_IDS } = require("./prefs");

const PROFILE_IDS = NYX_PROFILE_IDS;
const FALLBACK_CORES = 4;
const LIGHTWEIGHT_MAX_RAM_GB = 8;
const LIGHTWEIGHT_MAX_CORES = 4;

function usableCores(hw) {
  const cores = hw && Number(hw.cores);
  return Number.isFinite(cores) && cores >= 1 ? Math.floor(cores) : FALLBACK_CORES;
}

function detectHardware({ os = nodeOs, fs = nodeFs, vulkanBinary = null } = {}) {
  let hasVulkan = false;
  if (vulkanBinary) {
    try { hasVulkan = !!fs.existsSync(vulkanBinary); } catch { hasVulkan = false; }
  }
  return {
    ramGb: Math.round(os.totalmem() / 1024 ** 3),
    cores: os.cpus().length,
    hasVulkan,
  };
}

// The Vulkan llama-server sits next to the packaged sidecar, or in the dev
// tree under minicpm-sidecar/bin/win-x64 (gateway _candidate_binary_paths).
// appRoot is the clawd-on-desk directory.
function vulkanBinaryPath({ sidecarBin, appRoot }) {
  if (sidecarBin) return path.join(path.dirname(sidecarBin), "backends", "vulkan", "llama-server.exe");
  return path.join(appRoot, "..", "minicpm-sidecar", "bin", "win-x64", "backends", "vulkan", "llama-server.exe");
}

function profileToRuntime(profile, hw) {
  const cores = usableCores(hw);
  const chat = DEFAULT_CTX_WINDOW_TOKENS;
  switch (profile) {
    case "lightweight":
      return { threads: Math.max(1, Math.floor(cores / 4)), ctx: Math.max(chat, 4096), device: "cpu", animationFps: 15, neuralVoice: false };
    case "balanced":
      // The shipped defaults: llama.cpp picks the threads, 4096 context, CPU.
      return { threads: 0, ctx: Math.max(chat, 4096), device: "cpu", animationFps: 30, neuralVoice: true };
    case "performance":
      return {
        threads: cores,
        ctx: Math.max(chat, 8192),
        device: hw && hw.hasVulkan ? "vulkan" : "cpu",
        animationFps: 60,
        neuralVoice: true,
      };
    default:
      throw new Error("unknown profile: " + String(profile));
  }
}

// Performance is never recommended: the Vulkan backend is experimental.
function recommendProfile(hw) {
  const ram = hw && Number(hw.ramGb);
  if ((Number.isFinite(ram) && ram < LIGHTWEIGHT_MAX_RAM_GB) || usableCores(hw) <= LIGHTWEIGHT_MAX_CORES) return "lightweight";
  return "balanced";
}

// MINICPM_* keys read by the gateway. Threads 0 means llama.cpp auto, so the
// key is left out and the caller deletes it from the environment.
function runtimeEnv(rt) {
  const env = {};
  if (rt.threads > 0) env.MINICPM_THREADS = String(rt.threads);
  env.MINICPM_CTX = String(rt.ctx);
  env.MINICPM_DEVICE = rt.device;
  env.MINICPM_GPU_LAYERS = rt.device === "cpu" ? "0" : "-1";
  return env;
}

module.exports = { PROFILE_IDS, detectHardware, vulkanBinaryPath, profileToRuntime, recommendProfile, runtimeEnv };
