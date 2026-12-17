"use strict";

// Dev-only: surface ids passed as --nyx-open=a,b (repeatable) to open at startup.
// main.js honours them only when NYX_DEV=1, which scripts/nyx-dev.ps1 start sets.

const FLAG = "--nyx-open=";
// "ui:<id>" opens a nyx-ui surface; a bare id keeps opening the old window.
const ID_PATTERN = /^(ui:)?[a-z][a-z0-9-]*$/;

function parseOpenArgs(argv) {
  const ids = [];
  for (const arg of Array.isArray(argv) ? argv : []) {
    if (typeof arg !== "string" || !arg.startsWith(FLAG)) continue;
    for (const id of arg.slice(FLAG.length).split(",")) {
      if (ID_PATTERN.test(id) && !ids.includes(id)) ids.push(id);
    }
  }
  return ids;
}

// "ui:<id>" goes to handlers.ui(id); a bare id to handlers.legacy[id]() when
// that old window has an opener, else to handlers.fallback(id).
function routeDevOpen(id, { ui, legacy = {}, fallback }) {
  if (id.startsWith("ui:")) return ui(id.slice(3));
  if (Object.prototype.hasOwnProperty.call(legacy, id)) return legacy[id]();
  return fallback(id);
}

module.exports = { parseOpenArgs, routeDevOpen };
