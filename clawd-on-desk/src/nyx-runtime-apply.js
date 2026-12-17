"use strict";

// Applying a runtime profile (plan A2 Task 3).
//
// Documented method: the gateway reads MINICPM_THREADS, MINICPM_CTX and
// MINICPM_GPU_LAYERS once at start (gateway/__main__.py) and the host spawns it
// with { ...process.env }. /api/set-device only records MINICPM_DEVICE in the
// gateway's own environment. So a profile is applied by writing the pref,
// setting the four env keys in the host process and restarting the sidecar,
// which reloads the model and ends a running generation. A failure restores
// the env and the pref.
//
// MINICPM_DEVICE is also set by the chat tab's device picker and by the old
// onboarding device step (env only, lost at restart). An explicit Apply
// overwrites it; applyEnvAtBoot fills only unset keys, so a launcher override
// wins at boot.

const { PROFILE_IDS, profileToRuntime, recommendProfile, runtimeEnv } = require("./nyx-profile");

const ENV_KEYS = Object.freeze(["MINICPM_THREADS", "MINICPM_CTX", "MINICPM_DEVICE", "MINICPM_GPU_LAYERS"]);

function errorMessage(err, fallback) {
  const text = err && typeof err === "object" ? err.message : err;
  return typeof text === "string" && text ? text : fallback;
}

// The profile's env, minus the keys the gateway should keep deciding itself
// off Windows (Metal on Apple Silicon; the profile's "cpu" would disable it).
function envFor(runtime, platform) {
  const env = runtimeEnv(runtime);
  if (platform !== "win32") {
    delete env.MINICPM_DEVICE;
    delete env.MINICPM_GPU_LAYERS;
  }
  return env;
}

function readEnv(env) {
  const out = {};
  for (const key of ENV_KEYS) out[key] = env[key];
  return out;
}

// undefined means unset: the key is deleted, never assigned the string "undefined".
function writeEnv(env, values) {
  for (const key of ENV_KEYS) {
    if (values[key] === undefined) delete env[key];
    else env[key] = values[key];
  }
}

function createRuntimeApplier(deps) {
  const platform = deps.platform || process.platform;
  let inflight = null;

  function storedProfile() {
    const snapshot = deps.settingsController.getSnapshot() || {};
    return PROFILE_IDS.includes(snapshot.nyxProfile) ? snapshot.nyxProfile : "balanced";
  }

  function getProfile() {
    const hardware = deps.getHardware();
    const profile = storedProfile();
    return { profile, runtime: profileToRuntime(profile, hardware), hardware, recommended: recommendProfile(hardware) };
  }

  async function write(key, value) {
    const result = await deps.settingsController.applyUpdate(key, value);
    return result && result.status === "ok" ? null : errorMessage(result, "The setting could not be saved");
  }

  async function run(profile, restart) {
    const snapshot = deps.settingsController.getSnapshot() || {};
    const oldProfile = storedProfile();
    const oldLowResource = snapshot.nyxLowResource === true;
    const oldEnv = readEnv(deps.env);
    const runtime = profileToRuntime(profile, deps.getHardware());
    // Asked before anything is written, so a failing probe changes nothing.
    const shouldRestart = restart === true || (restart === undefined && (await deps.isSidecarRunning()));

    const failure = await write("nyxProfile", profile);
    if (failure) throw new Error(failure);

    // Lightweight also asks the pet for its low-resource mode; leaving it turns
    // that off again. Best effort: the pref belongs to the pets plan.
    const lowResource = profile === "lightweight" ? true : (oldProfile === "lightweight" ? false : null);
    let wroteLowResource = false;
    if (lowResource !== null) wroteLowResource = (await write("nyxLowResource", lowResource)) === null;

    async function rollback() {
      writeEnv(deps.env, oldEnv);
      deps.engine.noteRuntimeChanged();
      try {
        await write("nyxProfile", oldProfile);
        if (wroteLowResource) await write("nyxLowResource", oldLowResource);
      } catch {
        // The restart error is the one worth reporting.
      }
    }

    let applied = runtime;
    let restarted = false;
    let fellBackToCpu = false;
    const wanted = envFor(runtime, platform);
    // Threads always follow the profile: no key (llama.cpp auto) deletes an old one.
    writeEnv(deps.env, { ...oldEnv, ...wanted, MINICPM_THREADS: wanted.MINICPM_THREADS });
    deps.engine.noteRuntimeChanged();
    if (shouldRestart) {
      try {
        await deps.restartSidecar();
        restarted = true;
      } catch (err) {
        if (runtime.device !== "vulkan") {
          await rollback();
          throw err;
        }
        // The experimental Vulkan backend did not start: retry on the CPU.
        applied = { ...runtime, device: "cpu" };
        writeEnv(deps.env, { ...readEnv(deps.env), ...envFor(applied, platform) });
        deps.engine.noteRuntimeChanged();
        try {
          await deps.restartSidecar();
          restarted = true;
          fellBackToCpu = true;
        } catch (retryErr) {
          await rollback();
          throw retryErr;
        }
      }
    }
    return { profile, runtime: applied, restarted, fellBackToCpu };
  }

  // Not async: the in-flight slot is claimed before the first await.
  function applyProfile(req) {
    const profile = req && req.profile;
    if (!PROFILE_IDS.includes(profile)) return Promise.reject(new Error("unknown profile: " + String(profile)));
    const restart = req.restart;
    if (restart !== undefined && typeof restart !== "boolean") return Promise.reject(new Error("restart must be true or false"));
    if (inflight) {
      if (inflight.profile === profile) return inflight.promise;
      return Promise.reject(new Error("Another profile change is in progress"));
    }
    const promise = run(profile, restart).finally(() => {
      if (inflight && inflight.promise === promise) inflight = null;
    });
    inflight = { profile, promise };
    return promise;
  }

  return { getProfile, applyProfile };
}

// At boot, before the first sidecar start: set only the MINICPM_* keys the
// launcher did not set.
function applyEnvAtBoot(env, profile, hw, platform = process.platform) {
  const id = PROFILE_IDS.includes(profile) ? profile : "balanced";
  const wanted = envFor(profileToRuntime(id, hw), platform);
  for (const [key, value] of Object.entries(wanted)) {
    if (!env[key]) env[key] = value;
  }
}

module.exports = { createRuntimeApplier, applyEnvAtBoot, ENV_KEYS };
