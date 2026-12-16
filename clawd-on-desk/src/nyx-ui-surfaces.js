"use strict";

// Surface definitions for the nyx-ui window host (contract C4). One entry per
// surface id; each team edits only its own entry.

const SURFACES = Object.freeze({
  hello: Object.freeze({
    width: 420,
    height: 300,
    frame: true,
    transparent: false,
    alwaysOnTop: false,
    anchor: "center",
    idleCloseMs: 180000,
    material: "none",
  }),
});

function getSurface(id) {
  return typeof id === "string" && Object.prototype.hasOwnProperty.call(SURFACES, id) ? SURFACES[id] : null;
}

module.exports = { SURFACES, getSurface };
