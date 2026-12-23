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

// ---- repeats, day words, weekdays and a bare clock time (the window's quick add) ----

// NOW is Thursday 17 December 2026, 10:00.
const at = (y, m, d, h = 9, min = 0) => new Date(y, m, d, h, min).getTime();

test("every day, weekday, week and month repeat from the next run", () => {
  assert.deepEqual(parseDue("water plants every day", NOW), { text: "water plants", due: at(2026, 11, 18), repeat: "daily" });
  assert.deepEqual(parseDue("water plants every day at 11am", NOW), { text: "water plants", due: at(2026, 11, 17, 11), repeat: "daily" });
  assert.deepEqual(parseDue("stretch every weekday at 10", NOW), { text: "stretch", due: at(2026, 11, 18, 10), repeat: "weekdays" });
  assert.deepEqual(parseDue("review every week", NOW), { text: "review", due: at(2026, 11, 24), repeat: "weekly" });
  assert.deepEqual(parseDue("remind me to pay rent every month", NOW), { text: "pay rent", due: at(2027, 0, 17), repeat: "monthly" });
});

test("every weekday skips the weekend and every month clamps to a shorter month", () => {
  const friday = new Date(2026, 11, 18, 18, 0).getTime();
  assert.deepEqual(parseDue("stretch every weekday", friday), { text: "stretch", due: at(2026, 11, 21), repeat: "weekdays" });
  const jan31 = new Date(2027, 0, 31, 10, 0).getTime();
  assert.deepEqual(parseDue("pay rent every month", jan31), { text: "pay rent", due: at(2027, 1, 28), repeat: "monthly" });
});

test("every <weekday> repeats weekly from the next such day", () => {
  assert.deepEqual(parseDue("report every monday at 8:30am", NOW), { text: "report", due: at(2026, 11, 21, 8, 30), repeat: "weekly" });
  assert.deepEqual(parseDue("sync every thursday", NOW), { text: "sync", due: at(2026, 11, 24), repeat: "weekly" });
  assert.deepEqual(parseDue("sync every thursday at 3pm", NOW), { text: "sync", due: at(2026, 11, 17, 15), repeat: "weekly" });
});

test("daily, weekly and monthly count as the last word only", () => {
  assert.deepEqual(parseDue("water plants daily", NOW), { text: "water plants", due: at(2026, 11, 18), repeat: "daily" });
  assert.deepEqual(parseDue("send the report weekly.", NOW), { text: "send the report", due: at(2026, 11, 24), repeat: "weekly" });
  assert.deepEqual(parseDue("pay rent monthly", NOW), { text: "pay rent", due: at(2027, 0, 17), repeat: "monthly" });
  assert.deepEqual(parseDue("check the daily report", NOW), { text: "check the daily report", due: null });
});

test("daily, weekly and monthly followed by a time repeat, wherever they stand", () => {
  assert.deepEqual(parseDue("water plants daily at 8am", NOW), { text: "water plants", due: at(2026, 11, 18, 8), repeat: "daily" });
  assert.deepEqual(parseDue("daily at 17:30 stand-up notes", NOW), { text: "stand-up notes", due: at(2026, 11, 17, 17, 30), repeat: "daily" });
  assert.deepEqual(parseDue("send the report weekly at 9", NOW), { text: "send the report", due: at(2026, 11, 24, 9), repeat: "weekly" });
  assert.deepEqual(parseDue("pay rent monthly at 8am", NOW), { text: "pay rent", due: at(2027, 0, 17, 8), repeat: "monthly" });
  // A period word that is not directly followed by a time stays text, and so does an impossible time.
  assert.deepEqual(parseDue("weekly sync at 10", NOW), { text: "weekly sync at 10", due: null });
  assert.deepEqual(parseDue("check the daily report at 25", NOW), { text: "check the daily report at 25", due: null });
  assert.deepEqual(parseDue("water plants daily at 25", NOW), { text: "water plants daily at 25", due: null });
});

test("tonight, a bare tomorrow and weekdays", () => {
  assert.deepEqual(parseDue("gym tonight", NOW), { text: "gym", due: at(2026, 11, 17, 20) });
  assert.deepEqual(parseDue("gym tonight at 9", NOW), { text: "gym", due: at(2026, 11, 17, 21) });
  assert.deepEqual(parseDue("call Sam tomorrow", NOW), { text: "call Sam", due: at(2026, 11, 18) });
  assert.deepEqual(parseDue("prepare notes for tomorrow.", NOW), { text: "prepare notes", due: at(2026, 11, 18) });
  assert.deepEqual(parseDue("call Ana on friday about rent", NOW), { text: "call Ana about rent", due: at(2026, 11, 18) });
  assert.deepEqual(parseDue("send invoice by monday", NOW), { text: "send invoice", due: at(2026, 11, 21) });
  assert.deepEqual(parseDue("team lunch friday at 12:30pm", NOW), { text: "team lunch", due: at(2026, 11, 18, 12, 30) });
  assert.deepEqual(parseDue("dentist thursday at 3pm", NOW), { text: "dentist", due: at(2026, 11, 17, 15) });
  assert.deepEqual(parseDue("dentist thursday at 9am", NOW), { text: "dentist", due: at(2026, 11, 24, 9) }, "a time that has passed today means next week");
});

test("a bare clock time is the next one, today or tomorrow", () => {
  assert.deepEqual(parseDue("standup at 5pm", NOW), { text: "standup", due: at(2026, 11, 17, 17) });
  assert.deepEqual(parseDue("standup at 17:30", NOW), { text: "standup", due: at(2026, 11, 17, 17, 30) });
  assert.deepEqual(parseDue("stretch at 9:15am", NOW), { text: "stretch", due: at(2026, 11, 18, 9, 15) });
});

test("ordinary text is never read as a time", () => {
  for (const text of [
    "tell Sam about tomorrow's demo",
    "look at 5 invoices",
    "friday drinks list",
    "on call rota",
    "plan next monday",
    "buy a monthly pass for the gym on the way",
    "meet at 5 sharp",
  ]) assert.deepEqual(parseDue(text, NOW), { text, due: null }, text);
});

test("a repeat or day word with an impossible time, or a time that is gone, leaves the text whole", () => {
  assert.deepEqual(parseDue("water plants every day at 25", NOW), { text: "water plants every day at 25", due: null });
  assert.deepEqual(parseDue("gym tonight at 13pm", NOW), { text: "gym tonight at 13pm", due: null });
  const late = new Date(2026, 11, 17, 21, 0).getTime();
  assert.deepEqual(parseDue("gym tonight", late), { text: "gym tonight", due: null });
});

test("a plain result has no repeat key", () => {
  assert.equal("repeat" in parseDue("call Ana in 10 minutes", NOW), false);
  assert.equal("repeat" in parseDue("send deck tomorrow at 9am", NOW), false);
  assert.equal("repeat" in parseDue("call Sam tomorrow", NOW), false);
});

test("a time said before the task leaves no stray 'to'", () => {
  assert.equal(parseDue("remind me in 5 minutes to call Ana", 0).text, "call Ana");
});

test("a relative time written in words is read", () => {
  const min = 60000;
  for (const [said, after] of [
    ["Remind me in two minutes to test.", 2 * min], ["remind me in a minute to test", min], ["remind me in an hour to test", 60 * min],
    ["remind me in half an hour to test", 30 * min], ["remind me in fifteen mins to test", 15 * min], ["remind me in forty-five minutes to test", 45 * min],
  ]) {
    const got = parseDue(said, 1000);
    assert.equal(got.due, 1000 + after, said);
    assert.match(got.text, /^test\.?$/, said);
  }
});
