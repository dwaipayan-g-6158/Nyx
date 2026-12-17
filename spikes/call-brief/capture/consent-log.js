"use strict";

const MODES = ["local-only", "announced"];
const iso = (ms) => new Date(ms).toISOString();

// The record kept next to every recording. A recording is legitimate only if the owner clicked Start
// first, the indicator was on, and (for "announced") the other side was told before it began.
function buildConsentLog({ clickAt, startedAt, stoppedAt, mode, confirmedAt, tracks, echoCancellation, indicator, devices }) {
  if (!MODES.includes(mode)) throw new Error("mode must be local-only or announced");
  if (clickAt > startedAt) throw new Error("click must precede start");
  if (mode === "announced") {
    if (confirmedAt === undefined || confirmedAt === null) throw new Error("confirmation required for an announced call");
    if (confirmedAt > startedAt) throw new Error("confirmation must precede start");
  }
  if (indicator !== true) throw new Error("indicator must be on while recording");
  const log = {
    app: "nyx-call-capture-spike",
    mode,
    clickAt: iso(clickAt),
    startedAt: iso(startedAt),
    stoppedAt: iso(stoppedAt),
    durationMs: stoppedAt - startedAt,
    echoCancellation: Boolean(echoCancellation),
    indicator: true,
    tracks: tracks.map((t) => ({ ...t })),
  };
  if (mode === "announced") log.confirmedAt = iso(confirmedAt);
  if (devices) log.devices = { ...devices };
  return log;
}

module.exports = { buildConsentLog };
