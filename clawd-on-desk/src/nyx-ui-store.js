"use strict";

const { applyOps } = require("./nyx-store-ops");

function register(registry, { store }) {
  registry.registerDomain("store", {
    read: () => store.read(),
    patch: (ops) => store.update((doc) => applyOps(doc, ops)),
  });
}

module.exports = { register };
