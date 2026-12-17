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

test("sentence-initial common words are not hashed as names (the viewer team's garbled email)", () => {
  const email = "Subject: Follow-up and next steps\n\nFrom us:\n- Let me share the recording";
  assert.equal(redactText(email, key), email);
  const template = "Subject: Follow-up and next steps\n\nHi,\n\nThanks for your time on the call. To recap what we agreed:\n\n" +
    "From us:\n- Send over the deck by Friday.\n- Share the recording.\n- Follow up on the contract.\n\nFrom you:\n- Confirm the budget.\n- Book a demo.\n\nThanks";
  assert.equal(redactText(template, key), template, "the gateway's fixed template survives");
  const hashed = redactText("Subject: Follow-up with Priya\n\nFrom us:\n- Let me share the 3 decks", key);
  assert.match(hashed, /^Subject: Follow-up with \[#[0-9a-f]{6}\]\n\nFrom us:\n- Let me share the \[#[0-9a-f]{6}\] decks$/);
});

test("every action verb the gateway's rules open a commitment with survives", () => {
  // brief_rules.py _ACTIONS, minus "chase", which is also a name and stays hashed.
  const verbs = `send share email forward get set schedule book check confirm put draft prepare review follow loop introduce
call ring arrange organise organize run update fix look circle come provide sort extend sign pilot talk speak raise
invite pull write create deliver ship test reach ping ask escalate approve finalise finalize turn walk demo
connect cover find dig map document build configure install enable add include move push submit file log bring give
hand double-check verify investigate clarify summarise summarize record compile gather collect assemble return respond
reply revert validate sync meet present propose quote invoice release patch migrate train onboard keep let make mail
post upload attach contact notify tell inform coordinate work start kick e-mail`.split(/\s+/);
  for (const verb of verbs) {
    const line = verb[0].toUpperCase() + verb.slice(1) + " the deck over.";
    assert.equal(redactText(line, key), line, verb);
  }
});

test("names that open a sentence or look like words people are named for are still hashed", () => {
  for (const s of ["Priya will send it.", "Acme agreed.", "Will can send it.", "Mark said yes.", "Chase the invoice with Grant."]) {
    const out = redactText(s, key);
    assert.match(out, /^\[#[0-9a-f]{6}\]/, s);
  }
  assert.match(redactText("Chase the invoice with Grant.", key), /with \[#[0-9a-f]{6}\]\.$/);
});
