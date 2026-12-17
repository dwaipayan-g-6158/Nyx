"use strict";

// Pure decisions of test/nyx-ui-smoke.cjs, in a file that loads without Electron so they are unit-tested.

// Surfaces whose Escape key must not close the window (App.tsx ESCAPE_KEEPS_OPEN).
const ESCAPE_EXEMPT = Object.freeze(["onboarding"]);

// Errors a surface may log in the smoke: the host registers only app, settings and store, so a call
// into a team domain is rejected ("unknown domain"); and a 404 from the fake sidecar for a path it does not serve.
const UNREGISTERED_DOMAIN = /nyx-ui: unknown (domain|method)/;
const FAILED_RESOURCE = /Failed to load resource/;

// The surfaces the smoke opens: every window of the host, minus external entries (the classic settings opener).
// Throws when a required surface is not one of them, so a deleted surface fails instead of being skipped.
function smokeSurfaceIds(surfaces, required = []) {
  const ids = Object.keys(surfaces).filter((id) => !surfaces[id].external);
  for (const id of required) {
    if (!ids.includes(id)) throw new Error("required surface " + id + " is not a nyx-ui window in src/nyx-ui-surfaces.js");
  }
  return ids;
}

// Electron 35 and later pass one event carrying { level: "error", message, sourceId }; older versions pass
// (event, level 0..3, message, line, sourceId). Returns { level, message, sourceId } either way.
function consoleDetails(args) {
  const first = args[0];
  if (first && typeof first === "object" && typeof first.level === "string") {
    return { level: first.level, message: String(first.message || ""), sourceId: String(first.sourceId || "") };
  }
  const [, level, message, , sourceId] = args;
  return { level: ["debug", "info", "warning", "error"][level] || "info", message: String(message || ""), sourceId: String(sourceId || "") };
}

// True for an error-level console message the smoke must fail on.
function isUnexpectedConsoleError(details, fakeUrl) {
  if (details.level !== "error") return false;
  if (UNREGISTERED_DOMAIN.test(details.message)) return false;
  if (FAILED_RESOURCE.test(details.message) && fakeUrl && details.sourceId.startsWith(fakeUrl)) return false;
  return true;
}

// Polls check() until it returns something truthy and resolves that value. check explains why it is not
// ready by throwing; on timeout the error is "<what>: timed out after <ms> ms (<last thrown message>)".
async function waitFor(check, what, { timeoutMs, intervalMs = 100, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const deadline = now() + timeoutMs;
  let last = "";
  for (;;) {
    try {
      const value = await check();
      if (value) return value;
      last = "";
    } catch (err) {
      last = err && err.message ? err.message : String(err);
    }
    if (now() >= deadline) throw new Error(what + ": timed out after " + timeoutMs + " ms" + (last ? " (" + last + ")" : ""));
    await sleep(intervalMs);
  }
}

module.exports = { ESCAPE_EXEMPT, smokeSurfaceIds, consoleDetails, isUnexpectedConsoleError, waitFor };
