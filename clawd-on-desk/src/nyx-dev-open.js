"use strict";

// Dev-only: surface ids passed as --nyx-open=a,b (repeatable) to open at startup.
// main.js honours them only when NYX_DEV=1, which scripts/nyx-dev.ps1 start sets.

const FLAG = "--nyx-open=";
const ID_PATTERN = /^[a-z][a-z0-9-]*$/;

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

module.exports = { parseOpenArgs };
