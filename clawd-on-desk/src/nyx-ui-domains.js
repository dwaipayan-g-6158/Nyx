"use strict";

// Integrator-owned: one line per nyx-ui domain (contract C2).

function registerAll(registry, deps) {
  require("./nyx-ui-app").register(registry, deps);
  require("./nyx-ui-settings").register(registry, deps);
  require("./nyx-ui-store").register(registry, deps);
}

module.exports = { registerAll };
