"use strict";

// The consent record kept with every call, the offer policy, and the recording-policy notice.
// Ported from the spike (spikes/call-brief/capture/consent-log.js): a recording is legitimate only
// if the owner clicked Start first, the indicator was on, the policy notice had been acknowledged
// and, for "announced", the other side was told before it began. No device labels, no title.

const MODES = ["local-only", "announced", "redacted"];

const POLICY_NOTICE =
  "Recording client calls may need everyone's consent, and your employer's recording policy applies, " +
  "Zoho Meeting included. Nyx keeps the audio, transcript and brief on this PC and deletes the audio " +
  "once it has been transcribed. With Write briefs with Claude on, the transcript of an Announced call is " +
  "also sent to Anthropic.";

const iso = (ms) => new Date(ms).toISOString();

function buildConsentLog({ callId, clickAt, startedAt, stoppedAt, mode, confirmedAt, policyAckAt, indicator, echoCancellation, tracks, partial }) {
  if (!MODES.includes(mode)) throw new Error("mode must be local-only, announced or redacted");
  if (policyAckAt === undefined || policyAckAt === null) throw new Error("the recording policy notice must be acknowledged first");
  if (!(clickAt <= startedAt)) throw new Error("click must precede start");
  if (mode === "announced") {
    if (confirmedAt === undefined || confirmedAt === null) throw new Error("confirmation required for an announced call");
    if (confirmedAt > startedAt) throw new Error("confirmation must precede start");
  }
  if (indicator !== true) throw new Error("indicator must be on while recording");
  const log = {
    app: "nyx",
    mode,
    clickAt: iso(clickAt),
    startedAt: iso(startedAt),
    // 0 means acknowledged in an earlier session, when the time was not kept (the pref is a boolean).
    policyAckAt: policyAckAt > 0 ? iso(policyAckAt) : null,
    echoCancellation: Boolean(echoCancellation),
    indicator: true,
  };
  if (callId) log.callId = callId;
  if (mode === "announced") log.confirmedAt = iso(confirmedAt);
  if (stoppedAt !== undefined && stoppedAt !== null) {
    log.stoppedAt = iso(stoppedAt);
    log.durationMs = stoppedAt - startedAt;
  }
  if (Array.isArray(tracks)) log.tracks = tracks.map((t) => ({ file: t.file, samples: t.samples }));
  if (partial) log.partial = partial;
  return log;
}

// Once per meeting id; never while recording, with the pet hidden or in do-not-disturb.
function createOfferPolicy() {
  const seen = new Set();
  return {
    shouldOffer({ meetingId, recording, petHidden, dnd }) {
      if (recording || petHidden || dnd) return false;
      return !seen.has(String(meetingId));
    },
    offered(meetingId) {
      seen.add(String(meetingId));
    },
    dismissed(meetingId) {
      seen.add(String(meetingId));
    },
  };
}

module.exports = { MODES, POLICY_NOTICE, buildConsentLog, createOfferPolicy };
