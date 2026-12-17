"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { buildConsentLog } = require("../consent-log");

const T0 = Date.UTC(2026, 11, 17, 9, 0, 0);
const tracks = [
  { file: "you.wav", samples: 160000, seqGaps: [] },
  { file: "them.wav", samples: 160000, seqGaps: [] },
];
const valid = { clickAt: T0, startedAt: T0 + 400, stoppedAt: T0 + 10400, mode: "local-only", tracks, echoCancellation: true, indicator: true };

test("a click that follows the start is rejected", () => {
  assert.throws(() => buildConsentLog({ ...valid, clickAt: valid.startedAt + 1 }), /click must precede start/);
});

test("an announced call needs a confirmation made before the start", () => {
  assert.throws(() => buildConsentLog({ ...valid, mode: "announced" }), /confirmation required/);
  assert.throws(() => buildConsentLog({ ...valid, mode: "announced", confirmedAt: valid.startedAt + 1 }), /confirmation must precede start/);
  const log = buildConsentLog({ ...valid, mode: "announced", confirmedAt: T0 - 5000 });
  assert.equal(log.mode, "announced");
  assert.equal(log.confirmedAt, "2026-12-17T08:59:55.000Z");
});

test("a local-only call has no confirmedAt key", () => {
  const log = buildConsentLog(valid);
  assert.equal(log.app, "nyx-call-capture-spike");
  assert.equal(log.mode, "local-only");
  assert.equal("confirmedAt" in log, false);
  assert.equal(log.clickAt, "2026-12-17T09:00:00.000Z");
  assert.equal(log.durationMs, 10000);
  assert.equal(log.echoCancellation, true);
  assert.equal(log.indicator, true);
  assert.deepEqual(log.tracks, tracks);
});

test("an unknown mode or a recording without the indicator is rejected", () => {
  assert.throws(() => buildConsentLog({ ...valid, mode: "secret" }), /mode must be/);
  assert.throws(() => buildConsentLog({ ...valid, indicator: false }), /indicator must be on/);
});

test("the log keeps extra track details such as the start frame", () => {
  const log = buildConsentLog({ ...valid, tracks: [{ file: "you.wav", samples: 1, seqGaps: [], startFrame: 512 }] });
  assert.equal(log.tracks[0].startFrame, 512);
});
