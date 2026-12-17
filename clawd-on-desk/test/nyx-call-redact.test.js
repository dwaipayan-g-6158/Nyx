"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { redactText, redactResult } = require("../src/nyx-call-redact");
const key = Buffer.alloc(32, 7);

test("redactResult keeps only commitments and hashes names and numbers", () => {
  const out = redactResult({
    items: [
      { kind: "commitment", text: "Priya will send 40 seats pricing", quote: "Priya will send the 40 seats pricing by Friday", due: "by Friday", owner: "Them" },
      { kind: "objection", text: "price", quote: "That is too expensive for Acme", due: "", owner: "Them" },
    ],
    metrics: { talk_ratio_you: 0.4 }, summary: ["Next step for them: send pricing."],
    email: "Hi Priya, we will send forty seats.", transcript: [{ speaker: "Them", text: "Priya here" }], dropped: 0,
  }, key);
  assert.deepEqual(out.items.map((i) => i.kind), ["commitment"]);
  const c = out.items[0];
  assert.doesNotMatch(c.quote + c.text + out.email, /Priya|40|forty/);
  assert.match(c.quote, /by Friday/, "days and months are not names");
  assert.match(c.quote, /^\[#[0-9a-f]{6}\] will send/, "a name that opens a sentence is hashed");
  assert.equal(redactText("We will send the deck on Monday.", key), "We will send the deck on Monday.", "keep list: pronouns, days");
  assert.match(redactText("I'll call Sanjay at 3.", key), /^I'll call \[#[0-9a-f]{6}\] at \[#[0-9a-f]{6}\]\.$/);
  assert.deepEqual(out.transcript, []);
  assert.deepEqual(out.summary, []);
  assert.deepEqual(out.metrics, { talk_ratio_you: 0.4 });
  // Deviation from the plan: a lower-case word is not capitalised, so the rule leaves it; the hash
  // itself is taken over the lower-cased word, so case variants of a name share one hash.
  assert.equal(redactText("Priya", key), redactText("PRIYA", key), "same word, same hash within a call");
  assert.notEqual(redactText("Priya", key), redactText("Priya", Buffer.alloc(32, 8)), "a new key per call");
});
