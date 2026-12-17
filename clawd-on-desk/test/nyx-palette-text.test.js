"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { parseDue, buildSnipPrompt } = require("../src/nyx-palette-text");

const NOW = new Date(2026, 11, 17, 10, 0).getTime();
const MIN = 60000;

test("relative times: in N minutes, hours or days", () => {
  assert.deepEqual(parseDue("remind me to call Ana in 10 minutes", NOW), { text: "call Ana", due: NOW + 10 * MIN });
  assert.deepEqual(parseDue("Stretch in 1 hour", NOW), { text: "Stretch", due: NOW + 60 * MIN });
  assert.deepEqual(parseDue("review notes in 2 hours please", NOW), { text: "review notes please", due: NOW + 120 * MIN });
  assert.deepEqual(parseDue("dentist in 3 days", NOW), { text: "dentist", due: NOW + 3 * 24 * 60 * MIN });
  assert.deepEqual(parseDue("tea in 5 mins", NOW), { text: "tea", due: NOW + 5 * MIN });
});

test("tomorrow and today with a clock time", () => {
  assert.deepEqual(parseDue("send deck tomorrow at 9am", NOW), { text: "send deck", due: new Date(2026, 11, 18, 9, 0).getTime() });
  assert.deepEqual(parseDue("send deck tomorrow at 9:30 PM", NOW), { text: "send deck", due: new Date(2026, 11, 18, 21, 30).getTime() });
  assert.deepEqual(parseDue("lunch today at 12pm", NOW), { text: "lunch", due: new Date(2026, 11, 17, 12, 0).getTime() });
  assert.deepEqual(parseDue("midnight job tomorrow at 12am", NOW), { text: "midnight job", due: new Date(2026, 11, 18, 0, 0).getTime() });
  assert.deepEqual(parseDue("standup today at 14:30", NOW), { text: "standup", due: new Date(2026, 11, 17, 14, 30).getTime() });
});

test("a time that is not after now leaves the text whole with no due date", () => {
  assert.deepEqual(parseDue("stand up today at 9am", NOW), { text: "stand up today at 9am", due: null });
  assert.deepEqual(parseDue("now today at 10am", NOW), { text: "now today at 10am", due: null });
});

test("the leading remind-me phrase is removed even without a time", () => {
  assert.deepEqual(parseDue("Remind me to buy milk", NOW), { text: "buy milk", due: null });
  assert.deepEqual(parseDue("remind me to stand up today at 9am", NOW), { text: "stand up today at 9am", due: null });
  assert.deepEqual(parseDue("remind me buy milk", NOW), { text: "buy milk", due: null });
});

test("text without a recognised time is kept as typed (trimmed)", () => {
  assert.deepEqual(parseDue("  buy milk  ", NOW), { text: "buy milk", due: null });
  assert.deepEqual(parseDue("plan for the next 3 weeks", NOW), { text: "plan for the next 3 weeks", due: null });
  assert.deepEqual(parseDue("meeting tomorrow at 25:00", NOW), { text: "meeting tomorrow at 25:00", due: null });
  assert.deepEqual(parseDue("meeting tomorrow at 13pm", NOW), { text: "meeting tomorrow at 13pm", due: null });
  assert.deepEqual(parseDue("", NOW), { text: "", due: null });
  assert.deepEqual(parseDue(null, NOW), { text: "", due: null });
});

test("a time phrase alone keeps the typed text so the reminder is not empty", () => {
  assert.deepEqual(parseDue("in 10 minutes", NOW), { text: "in 10 minutes", due: NOW + 10 * MIN });
  assert.deepEqual(parseDue("remind me to tomorrow at 9am", NOW), { text: "tomorrow at 9am", due: new Date(2026, 11, 18, 9, 0).getTime() });
});

test("buildSnipPrompt frames the text and cuts it at 3000 characters", () => {
  const short = buildSnipPrompt("Error: disk full\nCode 28");
  assert.match(short, /^Explain this text from my screen/);
  assert.ok(short.endsWith("Error: disk full\nCode 28"));
  assert.doesNotMatch(short, /\[truncated\]/);

  const long = buildSnipPrompt("q".repeat(50000));
  assert.ok(long.length <= 3200, "length " + long.length);
  assert.ok(long.endsWith("[truncated]"));
  assert.equal((long.match(/q/g) || []).length, 3000);

  assert.ok(!buildSnipPrompt("y".repeat(3000)).endsWith("[truncated]"), "exactly 3000 is not cut");
});
