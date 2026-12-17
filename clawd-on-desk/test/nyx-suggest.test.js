"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { extractSuggestions, normalise } = require("../src/nyx-suggest");

const u = content => ({ role: "user", content });
const a = content => ({ role: "assistant", content });
const pairs = list => list.map(s => [s.text, s.category]);

test("rules turn the owner's turns into ranked suggestions", () => {
  const found = extractSuggestions([
    u("My name is Sam Rivera. I prefer concise answers."),
    u("Please remember that the Nyx demo is on Friday"),
    u("I'm working on the Nyx desktop assistant."),
  ]);
  assert.deepEqual(pairs(found), [["The Nyx demo is on Friday", "general"], ["Name: Sam Rivera", "personal"], ["Prefers concise answers", "preferences"]]);
  assert.deepEqual(found.map(s => [s.rule, s.score]), [["remember", 0.9], ["name", 0.8], ["preference", 0.7]]);
  assert.deepEqual(Object.keys(found[0]).sort(), ["category", "rule", "score", "text"]);
});

test("project and work rules", () => {
  assert.deepEqual(pairs(extractSuggestions([u("I'm working on the Nyx desktop assistant.")])), [["Working on the Nyx desktop assistant", "projects"]]);
  assert.deepEqual(pairs(extractSuggestions([u("I\u2019m working on a tax tool")])), [["Working on a tax tool", "projects"]]);
  assert.deepEqual(pairs(extractSuggestions([u("I am working on the roadmap.")])), [["Working on the roadmap", "projects"]]);
  const work = extractSuggestions([u("I work at Acme Corp. Not much else.")]);
  assert.deepEqual(pairs(work), [["Works at Acme Corp", "personal"]]);
  assert.equal(work[0].score, 0.5);
  assert.deepEqual(pairs(extractSuggestions([u("I work as a nurse")])), [["Works as a nurse", "personal"]]);
});

test("suggestions ignore assistant turns, secrets and dismissed text", () => {
  assert.deepEqual(extractSuggestions([a("Remember that you prefer tea.")]), []);
  assert.deepEqual(extractSuggestions([a("My name is Sam Rivera. I prefer tea.")]), []);
  assert.deepEqual(extractSuggestions([
    u("remember that my password is hunter2"),
    u("remember that card 4111111111111111"),
    u("remember that card 4111 1111 1111 1111"),
    u("remember my api key sk-abcdefghij123456"),
    u("remember my github token ghp_abcdefghijklmnop"),
    u("remember that the slack one is xoxb-12345678"),
    u("remember my one time otp 123456"),
    u("remember that my pin is 4321"),
    u("remember that the secret is out"),
    u("remember that my passwords are in the safe"),
    u("remember that the tokens live in vault 7"),
    u("remember that the secrets are in the drawer"),
    u("remember that the pins are 1234 and 5678"),
    u("remember my passcode"),
  ]), []);
  assert.deepEqual(extractSuggestions([u("I prefer tea.")], { dismissed: ["prefers tea"] }), []);
  assert.deepEqual(extractSuggestions([u("I prefer tea.")], { existing: ["Prefers tea"] }), []);
  assert.deepEqual(extractSuggestions([u("I prefer tea.")], { dismissed: [], existing: [] }).length, 1);
});

test("secret words match whole words only and short digit runs are fine", () => {
  assert.deepEqual(pairs(extractSuggestions([u("remember that my opinion of shopping carts is low")])), [["My opinion of shopping carts is low", "general"]]);
  assert.deepEqual(pairs(extractSuggestions([u("remember that the pinned note is the budget")])), [["The pinned note is the budget", "general"]]);
  assert.deepEqual(pairs(extractSuggestions([u("remember that the ticket id is 123456789012")])), [["The ticket id is 123456789012", "general"]]);
  assert.deepEqual(pairs(extractSuggestions([u("remember that version 1.2 ships tomorrow. More later.")])), [["Version 1.2 ships tomorrow", "general"]]);
});

test("reminders, questions and over-long statements are not memories", () => {
  assert.deepEqual(extractSuggestions([u("Remember to buy milk")]), []);
  assert.deepEqual(extractSuggestions([u("Do you remember my name?")]), []);
  assert.deepEqual(extractSuggestions([u("Remember how we fixed the build?")]), []);
  assert.deepEqual(extractSuggestions([u("Which do I prefer, tea or coffee?")]), []);
  assert.deepEqual(extractSuggestions([u("remember that " + "x".repeat(201))]), []);
  assert.equal(extractSuggestions([u("remember that " + "x".repeat(186))]).length, 1);
  assert.deepEqual(extractSuggestions([u("my name is sam")]), [], "lower-case names are left alone");
  assert.deepEqual(extractSuggestions([u("I prefer")]), []);
});

test("a remember turn yields one suggestion, not one per rule", () => {
  assert.deepEqual(pairs(extractSuggestions([u("Remember that I prefer tea and my name is Sam")])), [["I prefer tea and my name is Sam", "general"]]);
});

test("only the owner's last six turns count, each cut at 2,000 characters", () => {
  const turns = [u("remember that first"), u("remember that second")];
  for (let i = 0; i < 6; i += 1) turns.push(u("hello " + i), a("hi " + i));
  assert.deepEqual(extractSuggestions(turns), [], "the remember turns are older than six owner turns");
  assert.equal(extractSuggestions([...turns.slice(2), u("remember that latest")]).length, 1);
  assert.deepEqual(extractSuggestions([u("x".repeat(2000) + " remember that late")]), []);
  assert.equal(extractSuggestions([u("remember that early " + "y".repeat(5000))]).length, 0, "the 200-character cap applies after the cut");
});

test("at most three suggestions, best score first, newest first on ties, no repeats", () => {
  const turns = [u("remember that one"), u("remember that two"), u("remember that three"), u("remember that four"), u("remember that Four!")];
  assert.deepEqual(extractSuggestions(turns).map(s => s.text), ["Four", "Three", "Two"]);
  assert.deepEqual(extractSuggestions([u("I prefer tea."), u("I prefer Tea!")]).length, 1);
});

test("non-array input, odd turns and non-string content are ignored", () => {
  assert.deepEqual(extractSuggestions(undefined), []);
  assert.deepEqual(extractSuggestions([null, 5, {}, { role: "user" }, { role: "user", content: 7 }, { role: "system", content: "remember that x" }]), []);
});

test("normalise keeps lower-case letters and digits only", () => {
  assert.equal(normalise("  Prefers Tea! "), "preferstea");
  assert.equal(normalise("Caf\u00e9 #2"), "caf\u00e92");
});
