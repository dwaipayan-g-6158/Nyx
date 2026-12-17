"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { buildConsentLog, createOfferPolicy, MODES } = require("../src/nyx-call-consent");

const base = { callId: "c1", app: "teams", clickAt: 1000, startedAt: 1200, mode: "local-only", policyAckAt: 500, indicator: true };

test("consent log checks order, confirmation, indicator and the policy notice", () => {
  assert.deepEqual(MODES, ["local-only", "announced", "redacted"]);
  assert.throws(() => buildConsentLog({ ...base, clickAt: 1300 }), /click must precede start/);
  assert.throws(() => buildConsentLog({ ...base, mode: "announced" }), /confirmation required/);
  assert.throws(() => buildConsentLog({ ...base, mode: "announced", confirmedAt: 1500 }), /confirmation must precede start/);
  assert.throws(() => buildConsentLog({ ...base, indicator: false }), /indicator must be on/);
  assert.throws(() => buildConsentLog({ ...base, policyAckAt: undefined }), /policy notice/);
  assert.throws(() => buildConsentLog({ ...base, mode: "secret" }), /mode must be/);
  const log = buildConsentLog({ ...base, mode: "redacted" });
  assert.equal(log.app, "nyx");
  assert.equal(log.mode, "redacted");
  assert.equal("confirmedAt" in log, false);
  assert.equal("title" in log || "devices" in log, false);
});

test("the offer is made once per meeting and never while recording, hidden or in DND", () => {
  const p = createOfferPolicy();
  const ok = { meetingId: "m1", recording: false, petHidden: false, dnd: false };
  assert.equal(p.shouldOffer(ok), true);
  p.offered("m1");
  assert.equal(p.shouldOffer(ok), false);
  assert.equal(p.shouldOffer({ ...ok, meetingId: "m2", recording: true }), false);
  assert.equal(p.shouldOffer({ ...ok, meetingId: "m2", petHidden: true }), false);
  assert.equal(p.shouldOffer({ ...ok, meetingId: "m2", dnd: true }), false);
});
