"use strict";

// Integrator-owned registry of nyx-ui domains (contract C2).
//
// Core domains (app, settings, store) register directly. Every name in
// CONVENTION_DOMAINS is loaded from src/nyx-ui-<kebab-name>.js when that file
// exists, so teams add a domain without editing this file:
//
//   module.exports = {
//     create(deps) {                 // called once, at registration
//       return {
//         handlers: { method(payload, { sender }) { ... } },  // nyx.invoke(name, method, payload)
//         start() { ... },           // optional, called once after app ready
//         dispose() { ... },         // optional, called on quit
//         ...api,                    // optional, for main.js (nyxUi.modules.<name>)
//       };
//     },
//     start(deps) { ... },           // optional module-level fallback
//     dispose(deps) { ... },         // optional module-level fallback
//   };
//
// A missing file is skipped silently. A module that throws while loading or
// creating, or returns no handlers object, is logged and skipped: a broken
// team module never crashes the app. Keep the deps object and read late
// values (minicpmChat, onboarding, getMenu()) inside handlers or start():
// registration runs before main.js has created them.

const defaultFs = require("fs");
const path = require("path");

const CONVENTION_DOMAINS = Object.freeze([
  "memory", "tasks", "palette", "radial", "engine", "personality", "voiceSetup",
  "advanced", "onboarding", "chat", "mood", "pets", "brief", "cloud", "calendar", "care",
]);

function moduleFileFor(name) {
  return "nyx-ui-" + name.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
}

function message(err) {
  return err && err.message ? err.message : String(err);
}

function registerAll(registry, deps, options = {}) {
  const exists = options.exists || ((file) => defaultFs.existsSync(path.join(__dirname, file + ".js")));
  const load = options.load || ((file) => require("./" + file));
  const log = options.log || ((...args) => console.warn(...args));
  const names = options.names || CONVENTION_DOMAINS;

  require("./nyx-ui-app").register(registry, deps);
  require("./nyx-ui-settings").register(registry, deps);
  require("./nyx-ui-store").register(registry, deps);

  const modules = {};
  const lifecycles = [];
  for (const name of names) {
    const file = moduleFileFor(name);
    if (!exists(file)) continue;
    try {
      const mod = load(file);
      if (!mod || typeof mod.create !== "function") throw new Error("does not export create(deps)");
      const instance = mod.create(deps);
      if (!instance || typeof instance.handlers !== "object" || instance.handlers === null) {
        throw new Error("create(deps) must return { handlers }");
      }
      registry.registerDomain(name, instance.handlers);
      modules[name] = instance;
      lifecycles.push({
        name,
        start: typeof instance.start === "function" ? () => instance.start()
          : typeof mod.start === "function" ? () => mod.start(deps) : null,
        dispose: typeof instance.dispose === "function" ? () => instance.dispose()
          : typeof mod.dispose === "function" ? () => mod.dispose(deps) : null,
      });
    } catch (err) {
      log(`Nyx UI: domain ${name} (${file}.js) skipped: ${message(err)}`);
    }
  }

  let started = false;
  function start() {
    if (started) return;
    started = true;
    for (const entry of lifecycles) {
      if (!entry.start) continue;
      try { entry.start(); } catch (err) { log(`Nyx UI: domain ${entry.name} start failed: ${message(err)}`); }
    }
  }

  function dispose() {
    for (const entry of lifecycles) {
      if (!entry.dispose) continue;
      try { entry.dispose(); } catch (err) { log(`Nyx UI: domain ${entry.name} dispose failed: ${message(err)}`); }
    }
  }

  return { modules, start, dispose };
}

module.exports = { registerAll, CONVENTION_DOMAINS, moduleFileFor };
