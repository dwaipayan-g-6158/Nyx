"use strict";

// Domain "engine" (plan A2 Tasks 2 and 3): status, benchmark, getProfile and
// applyProfile. The engine and the applier are built on the first call, because
// create() runs before main.js has created the chat (deps.minicpmChat).

const path = require("path");
const { execFile } = require("child_process");
const { sidecarUrl } = require("./nyx-sidecar-url");
const { createEngine, defaultListProcesses } = require("./nyx-engine");
const { createRuntimeApplier } = require("./nyx-runtime-apply");
const { detectHardware, vulkanBinaryPath } = require("./nyx-profile");

const APP_ROOT = path.join(__dirname, "..");

async function defaultFetchJson(method, url, body, timeoutMs = 4000) {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  let json = null;
  try { json = await res.json(); } catch { json = null; }
  return { status: res.status, json };
}

// Hardware as the profiles see it. Also used by the onboarding domain.
function hardwareFor(deps) {
  const chat = deps.minicpmChat || null;
  const sidecarBin = chat && typeof chat.getSidecarBinary === "function" ? chat.getSidecarBinary() : null;
  return detectHardware({ vulkanBinary: vulkanBinaryPath({ sidecarBin, appRoot: APP_ROOT }) });
}

// overrides is for tests: env, platform, getHardware, fetchJson, listProcesses.
function createWith(deps, overrides = {}) {
  let parts = null;

  function chat() {
    return deps.minicpmChat || null;
  }

  function build() {
    if (parts) return parts;
    const engine = createEngine({
      getSidecarUrl: () => {
        const c = chat();
        return (c && typeof c.getSidecarUrl === "function" && c.getSidecarUrl()) || sidecarUrl();
      },
      // minicpmChat.getSidecarPid() is null while the sidecar is not running.
      getSidecarPid: () => {
        const c = chat();
        return c && typeof c.getSidecarPid === "function" ? c.getSidecarPid() : null;
      },
      fetchJson: overrides.fetchJson || defaultFetchJson,
      listProcesses: overrides.listProcesses || defaultListProcesses(execFile),
    });
    const applier = createRuntimeApplier({
      env: overrides.env || process.env,
      platform: overrides.platform,
      settingsController: deps.settingsController,
      // The chat's restartSidecar rejects when the gateway never answers or
      // llama-server fails to load (startup_error), which is what triggers the
      // Vulkan-to-CPU retry and the rollback. A resolved { ok: false } is
      // treated the same way.
      restartSidecar: async () => {
        const c = chat();
        if (!c || typeof c.restartSidecar !== "function") throw new Error("The local engine is not available yet");
        const result = await c.restartSidecar();
        if (result && result.ok === false) throw new Error(result.error || "The local engine did not restart");
        return result;
      },
      isSidecarRunning: () => engine.isOnline(),
      getHardware: overrides.getHardware || (() => hardwareFor(deps)),
      engine,
    });
    parts = { engine, applier };
    return parts;
  }

  return {
    handlers: {
      status: () => build().engine.status(),
      benchmark: () => build().engine.benchmark(),
      getProfile: () => build().applier.getProfile(),
      applyProfile: (payload) => build().applier.applyProfile(payload),
    },
    // For main.js and the chat (nyxUi.modules.engine.getProfile().runtime.ctx).
    getProfile: () => build().applier.getProfile(),
  };
}

function create(deps) {
  return createWith(deps);
}

module.exports = { create, createWith, hardwareFor };
