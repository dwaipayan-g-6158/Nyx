"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createCareRules, CARE } = require("../src/nyx-care-rules");

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const QUIET = ["meeting", "microphone", "recording", "dnd", "fullscreen", "hidden", "permission", "chat", "card"];
const TYPING = { inputIdleMs: 0, keyIdleMs: 0 };
const CALM = { inputIdleMs: 2 * SEC, keyIdleMs: MIN };

// Steps a day in ticks. Signals set with `set` or passed to `go` stay until changed.
function day(settings = {}, { start = Date.UTC(2026, 11, 29, 9), hour = 10, stepMs = 15 * SEC } = {}) {
  const rules = createCareRules();
  const sig = {
    now: start, hour, ...TYPING, locked: false, inMeeting: false, meetingHadMic: false, quiet: null, nextMeetingAt: null,
    settings: { on: true, breakMinutes: 50, water: false, late: false, lateHour: 22, humour: true, ...settings },
  };
  const d = {
    rules, sig, out: null, stepMs,
    set(change) { Object.assign(sig, change); return d; },
    settings(change) { sig.settings = { ...sig.settings, ...change }; return d; },
    tick(change) { d.set(change || {}); d.out = rules.tick({ ...sig }); return d.out; },
    // Runs for `ms` and returns the kinds of card that came up, each once per appearance.
    go(ms, change) {
      d.set(change || {});
      const kinds = [];
      let last = null;
      for (let passed = 0; passed < ms; passed += d.stepMs) {
        sig.now += d.stepMs;
        const { card } = d.tick();
        if (card && card.kind !== last) kinds.push(card.kind);
        last = card ? card.kind : null;
      }
      return kinds;
    },
    // Nobody at the PC: the idle times grow by themselves.
    away(ms, change) {
      d.set(change || {});
      for (let passed = 0; passed < ms; passed += d.stepMs) {
        sig.now += d.stepMs;
        sig.inputIdleMs += d.stepMs;
        sig.keyIdleMs += d.stepMs;
        d.tick();
        assert.equal(d.out.card, null, "no card to an empty chair");
      }
    },
    // The due card, put on screen and answered.
    reply(kind, button) {
      assert.equal(d.out.card && d.out.card.kind, kind);
      rules.shown(kind);
      rules.answer(button);
    },
  };
  d.tick();
  return d;
}

test("50 minutes of work: a break card, but only 20 s after the last key", () => {
  const d = day();
  assert.deepEqual(d.go(49 * MIN + 45 * SEC, CALM), []);
  assert.equal(d.rules.state().due, null);
  assert.deepEqual(d.go(15 * SEC, TYPING), []);
  assert.equal(d.rules.state().due, "break", "due, and waiting for a pause");
  assert.equal(d.tick({ inputIdleMs: 0, keyIdleMs: 19 * SEC }).card, null);
  assert.deepEqual(d.tick({ keyIdleMs: 20 * SEC }).card, { kind: "break", minutes: 50, water: false });
  assert.deepEqual(d.tick().card, { kind: "break", minutes: 50, water: false }, "stays due until it is shown");
  d.rules.shown("break");
  assert.equal(d.tick().card, null);

  const mac = day();
  mac.go(50 * MIN, { inputIdleMs: 19 * SEC, keyIdleMs: null });
  assert.equal(mac.out.card, null, "without a typing signal any input counts as typing");
  assert.equal(mac.tick({ inputIdleMs: 20 * SEC }).card.kind, "break");
});

test("after 15 minutes of waiting 5 s without a key is enough", () => {
  const d = day({}, { stepMs: 2 * SEC });
  const pause = { inputIdleMs: 0, keyIdleMs: 5 * SEC };
  d.go(50 * MIN, TYPING);
  assert.deepEqual(d.go(14 * MIN, pause), []);
  assert.deepEqual(d.go(MIN + 2 * SEC, { keyIdleMs: 4 * SEC }), []);
  assert.equal(d.tick(pause).card.kind, "break");
  d.reply("break", "no");
  d.go(30 * MIN + 2 * SEC, TYPING);
  assert.equal(d.tick(pause).card, null, "the next card waits afresh");
});

test("5 minutes without input is the break and clears the clock", () => {
  const d = day();
  assert.deepEqual(d.go(49 * MIN, CALM), []);
  d.away(5 * MIN);
  assert.equal(d.rules.state().work, 0);
  // Due while nobody has touched the PC for a minute: it waits until somebody does.
  const reading = day();
  reading.go(50 * MIN, { inputIdleMs: MIN, keyIdleMs: MIN });
  assert.equal(reading.out.card, null);
  assert.equal(reading.tick(CALM).card.kind, "break");
  // The welcome back is not what this test is about.
  assert.deepEqual(d.go(49 * MIN, CALM).filter((kind) => kind !== "welcome"), []);
});

test("a meeting without input is work, not rest", () => {
  const d = day();
  d.set({ inMeeting: true, quiet: "meeting" });
  d.away(50 * MIN);
  assert.equal(d.rules.state().work, 50 * MIN);
  // The idle time ran on through the meeting: it is no rest until 5 minutes after it.
  d.away(4 * MIN, { inMeeting: false, quiet: null });
  assert.equal(d.rules.state().work, 50 * MIN);
  assert.equal(d.tick(CALM).card.kind, "break");
});

test("water joins a break due within 20 minutes, else has its own card at 90", () => {
  const both = day({ water: true, breakMinutes: 90 });
  assert.deepEqual(both.go(90 * MIN, CALM), ["break"]);
  assert.deepEqual(both.out.card, { kind: "break", minutes: 90, water: true });

  const soon = day({ water: true });
  soon.go(50 * MIN, CALM);
  assert.equal(soon.out.card.water, false, "water is not due yet");
  soon.reply("break", "break");
  assert.deepEqual(soon.go(49 * MIN, CALM), [], "due at 90, but the break is 10 minutes off");
  soon.go(MIN);
  assert.deepEqual(soon.out.card, { kind: "break", minutes: 50, water: true });

  const own = day({ water: true });
  own.go(30 * MIN, CALM);
  own.away(5 * MIN);
  own.go(30 * MIN, CALM);
  own.away(5 * MIN);
  const before = own.rules.state().water;
  own.go(90 * MIN - before - 15 * SEC, TYPING);
  assert.equal(own.tick(CALM).card, null);
  own.go(15 * SEC);
  assert.deepEqual(own.out.card, { kind: "water", minutes: Math.floor(own.rules.state().work / MIN), water: true });
});

test("had, or taking a break on a card that names water, clears water", () => {
  const had = day({ water: true });
  had.go(45 * MIN, CALM);
  had.away(5 * MIN);
  had.go(20 * MIN, CALM);
  had.away(5 * MIN);
  had.go(25 * MIN, TYPING);
  had.set(CALM);
  had.go(MIN);
  had.reply("water", "had");
  assert.equal(had.rules.state().water, 0);
  assert.ok(had.rules.state().work > 0, "water is not a break");

  const taken = day({ water: true });
  taken.go(50 * MIN, CALM);
  taken.reply("break", "break");
  assert.equal(taken.rules.state().water, 50 * MIN, "that card did not name water");
  taken.go(50 * MIN);
  assert.equal(taken.out.card.water, true);
  taken.reply("break", "break");
  assert.equal(taken.rules.state().water, 0);
});

test("later asks again after 10 minutes and is not a no", () => {
  const d = day();
  d.go(50 * MIN, CALM);
  d.reply("break", "later");
  assert.deepEqual(d.go(10 * MIN - 15 * SEC), []);
  assert.deepEqual(d.go(15 * SEC), ["break"], "asked for, so not held to 20 minutes between cards");
  d.reply("break", "later");
  d.go(10 * MIN);
  d.reply("break", "no");
  assert.equal(d.tick().tired, false);
});

test("one no asks again after 30 minutes of work; the second makes the pet tired", () => {
  const d = day();
  d.go(50 * MIN, CALM);
  d.reply("break", "no");
  assert.deepEqual(d.go(30 * MIN - 15 * SEC), []);
  assert.equal(d.out.tired, false);
  assert.deepEqual(d.go(15 * SEC), ["break"]);
  assert.equal(d.out.card.minutes, 80);
  d.reply("break", "no");
  assert.equal(d.tick().tired, true);

  const taken = day();
  taken.go(50 * MIN, CALM);
  taken.reply("break", "no");
  taken.go(30 * MIN);
  taken.reply("break", "break");
  taken.go(50 * MIN);
  taken.reply("break", "no");
  assert.equal(taken.tick().tired, false, "a break taken in between starts the count again");
});

function tiredDay(settings) {
  const d = day(settings);
  d.go(50 * MIN, CALM);
  d.reply("break", "no");
  d.go(30 * MIN);
  d.reply("break", "no");
  assert.equal(d.tick().tired, true);
  return d;
}

test("tired: no card of any kind until rest, then a fresh start", () => {
  const d = tiredDay({ water: true, late: true });
  assert.deepEqual(d.go(2 * HOUR, { hour: 22 }), []);
  assert.deepEqual(d.go(30 * MIN, { inMeeting: true, meetingHadMic: true, quiet: "meeting" }), []);
  assert.deepEqual(d.go(5 * MIN, { inMeeting: false, meetingHadMic: false, quiet: null }), []);
  d.away(5 * MIN, { hour: 10 });
  assert.equal(d.out.tired, false);
  d.settings({ water: false });
  d.go(50 * MIN, CALM);
  d.reply("break", "no");
  assert.equal(d.tick().tired, false, "the count starts again too");
});

test("an unanswered break card is a no; one that gave way is nothing", () => {
  for (const reason of ["timeout", "dismissed"]) {
    const d = day();
    d.go(50 * MIN, CALM);
    d.rules.shown("break");
    d.rules.closed(reason);
    assert.deepEqual(d.go(30 * MIN - 15 * SEC), []);
    d.go(15 * SEC);
    d.rules.shown("break");
    d.rules.closed(reason);
    assert.equal(d.tick().tired, true, reason);
  }
  const d = day();
  d.go(50 * MIN, CALM);
  for (let i = 0; i < 3; i++) {
    d.rules.shown("break");
    d.rules.closed("yielded");
    d.rules.answer("no");
    assert.deepEqual(d.go(15 * SEC), ["break"], "due again at once");
    assert.equal(d.out.tired, false);
  }
  d.rules.shown("break");
  d.rules.answer("no");
  d.rules.answer("no");
  d.rules.closed("timeout");
  assert.equal(d.tick().tired, false, "one answer to a card");
});

test("a card still open when the owner has rested is not a no in the new stretch", () => {
  const d = day();
  d.go(50 * MIN, CALM);
  d.rules.shown("break");
  d.go(6 * MIN, { locked: true });
  d.rules.closed("timeout");
  d.go(50 * MIN, { ...CALM, locked: false });
  d.reply("break", "no");
  assert.equal(d.tick().tired, false);
});

test("a 25 minute meeting with the microphone in use offers a break for 10 minutes after it", () => {
  const meet = (minutes, meetingHadMic) => {
    const d = day();
    d.go(minutes * MIN, { ...CALM, inMeeting: true, meetingHadMic, quiet: "meeting" });
    d.set({ inMeeting: false, meetingHadMic: false, quiet: null });
    return d;
  };
  assert.deepEqual(meet(24, true).go(10 * MIN), []);
  assert.deepEqual(meet(25, false).go(10 * MIN), []);
  const d = meet(25, true);
  assert.deepEqual(d.go(15 * SEC), ["meeting"]);
  assert.deepEqual(d.out.card, { kind: "meeting", minutes: 25, water: false });
  d.reply("meeting", "later");
  assert.deepEqual(d.go(10 * MIN), ["break"], "asked for again, now as a break");

  const typing = meet(25, true);
  assert.deepEqual(typing.go(10 * MIN, TYPING), []);
  assert.equal(typing.tick(CALM).card.kind, "meeting");
  assert.deepEqual(typing.go(30 * SEC, TYPING), []);
  assert.equal(typing.tick(CALM).card, null, "10 minutes are over");
});

test("late: once a night after 22:00 with 30 minutes of work; good night silences all until 04:00", () => {
  const d = day({ late: true, breakMinutes: 90 }, { hour: 21 });
  assert.deepEqual(d.go(30 * MIN, CALM), []);
  assert.deepEqual(d.go(15 * SEC, { hour: 22 }), ["late"]);
  d.rules.shown("late");
  d.rules.closed("timeout");
  assert.equal(d.out.tired, false);
  assert.deepEqual(d.go(45 * MIN), [], "once a night");
  assert.deepEqual(d.go(HOUR, { hour: 23 }), ["break"], "the others still come");

  const early = day({ late: true }, { hour: 22 });
  assert.deepEqual(early.go(30 * MIN - 15 * SEC, CALM), [], "less than 30 minutes of work");
  assert.deepEqual(early.go(15 * SEC), ["late"]);
  early.reply("late", "night");
  early.settings({ water: true });
  for (const hour of [23, 0, 1, 2, 3]) assert.deepEqual(early.go(HOUR, { hour }), []);
  assert.deepEqual(early.go(15 * SEC, { hour: 4 }), ["break"]);

  // Nyx asleep from one evening to the next sees no hour in between.
  const next = day({ late: true, breakMinutes: 90 }, { hour: 22 });
  next.go(30 * MIN, CALM);
  next.reply("late", "night");
  next.set({ now: next.sig.now + 23 * HOUR });
  next.tick();
  assert.deepEqual(next.go(30 * MIN), ["late"], "a new night");
});

test("late hour 0 and 1 count as the night that began the evening before", () => {
  for (const lateHour of [0, 1]) {
    const d = day({ late: true, lateHour, breakMinutes: 90 }, { hour: 23 });
    assert.deepEqual(d.go(30 * MIN, CALM), []);
    if (lateHour === 1) assert.deepEqual(d.go(15 * MIN, { hour: 0 }), []);
    assert.deepEqual(d.go(15 * SEC, { hour: lateHour }), ["late"]);
    d.reply("late", "night");
    assert.deepEqual(d.go(HOUR, { hour: 2 }), []);
  }
  const evening = day({ late: true }, { hour: 23 });
  evening.go(30 * MIN, CALM);
  evening.rules.shown("late");
  evening.rules.closed("timeout");
  assert.deepEqual(evening.go(15 * MIN, { hour: 0 }), [], "midnight does not begin another night");
  const morning = day({ late: true, lateHour: 0 }, { hour: 4 });
  assert.deepEqual(morning.go(40 * MIN, CALM), [], "a night ends at 04:00");
});

test("welcome back: after 5 min to 3 h, dropped after 2 min of typing, 3 a day", () => {
  const d = day({}, { hour: 9 });
  const back = (awayMs, change = { inputIdleMs: 0, keyIdleMs: 3 * SEC }) => { d.go(MIN, TYPING); d.away(awayMs); return d.go(15 * SEC, change); };
  assert.deepEqual(back(4 * MIN), []);
  assert.deepEqual(back(3 * HOUR + MIN), []);
  assert.deepEqual(back(5 * MIN, { inputIdleMs: 0, keyIdleMs: 2 * SEC }), [], "3 s without a key first");
  assert.equal(d.tick({ keyIdleMs: 3 * SEC }).card.kind, "welcome");
  d.go(2 * MIN, TYPING);
  assert.deepEqual(back(5 * MIN, TYPING), []);
  assert.deepEqual(d.go(2 * MIN), []);
  assert.equal(d.tick(CALM).card, null, "dropped");
  for (const awayMs of [5 * MIN, 10 * MIN, 3 * HOUR - MIN]) {
    assert.deepEqual(back(awayMs), ["welcome"]);
    d.rules.shown("welcome");
    d.rules.closed("timeout");
  }
  assert.deepEqual(back(HOUR), [], "3 a day");
  d.set({ hour: 8 });
  d.set({ now: d.sig.now + 13 * HOUR });
  d.tick();
  assert.deepEqual(back(HOUR), ["welcome"], "a new day");
});

test("two care cards are at least 20 minutes apart", () => {
  const d = day({ water: true, late: true, breakMinutes: 90 }, { hour: 21 });
  d.go(85 * MIN, CALM);
  d.set({ hour: 22 });
  assert.deepEqual(d.go(15 * SEC), ["late"]);
  d.rules.shown("late");
  d.rules.closed("timeout");
  assert.deepEqual(d.go(20 * MIN - 15 * SEC), []);
  assert.deepEqual(d.go(15 * SEC), ["break"]);
});

test("every quiet word holds the card, reports it in held, and leaves one card afterwards, not several", () => {
  for (const quiet of QUIET) {
    const d = day({ water: true, late: true }, { hour: 22 });
    assert.deepEqual(d.go(20 * MIN, { ...CALM, quiet }), []);
    assert.equal(d.out.held, null, "nothing is due yet");
    assert.deepEqual(d.go(100 * MIN), []);
    assert.equal(d.out.held, quiet);
    assert.deepEqual(d.go(15 * SEC, { quiet: null }), ["break"]);
    assert.equal(d.out.held, null);
    d.reply("break", "break");
    assert.deepEqual(d.go(19 * MIN), [], quiet);
  }
  const d = day();
  d.go(50 * MIN, { ...CALM, inMeeting: true });
  assert.equal(d.out.card, null);
  assert.equal(d.out.held, "meeting", "a meeting is quiet even when the caller did not say so");
});

test("nothing from 6 minutes before a meeting until 5 minutes after its start", () => {
  const d = day();
  const nextMeetingAt = d.sig.now + 56 * MIN;
  assert.deepEqual(d.go(61 * MIN - 15 * SEC, { ...CALM, nextMeetingAt }), []);
  const early = day();
  assert.deepEqual(early.go(50 * MIN, { ...CALM, nextMeetingAt: early.sig.now + 56 * MIN + SEC }), ["break"]);
  assert.deepEqual(d.go(15 * SEC), ["break"], "one that began without a detected call holds nothing more");
});

test("only a card that waits for a pause in typing is reported as such", () => {
  const d = day();
  assert.equal(d.tick(TYPING).awaitsPause, false, "nothing is due");
  d.go(50 * MIN);
  assert.equal(d.out.awaitsPause, true);
  assert.equal(d.tick({ quiet: "chat" }).awaitsPause, false);
  assert.equal(d.tick({ quiet: null, inMeeting: true }).awaitsPause, false);
  assert.equal(d.tick({ inMeeting: false, nextMeetingAt: d.sig.now + MIN }).awaitsPause, false);
  assert.equal(d.tick({ nextMeetingAt: null, locked: true }).awaitsPause, false);
  assert.equal(d.tick({ locked: false, inputIdleMs: 2 * MIN, keyIdleMs: 2 * MIN }).awaitsPause, false, "nobody types");
  assert.equal(d.tick(TYPING).awaitsPause, true);
  assert.ok(d.tick(CALM).card);
  assert.equal(d.out.awaitsPause, false);
});

test("the card after a focus timer comes also when tired, and a no to it changes nothing", () => {
  const d = tiredDay({ water: true, late: true });
  d.rules.startFocus(25, d.sig.now);
  assert.deepEqual(d.go(25 * MIN), ["break"]);
  assert.equal(d.out.card.focus, true);
  d.reply("break", "later");
  assert.deepEqual(d.go(10 * MIN), ["break"], "asked for again");
  d.reply("break", "no");
  assert.equal(d.tick().tired, true);
  assert.deepEqual(d.go(2 * HOUR), [], "and no other card");
  assert.equal(d.out.tired, true);
  d.rules.startFocus(25, d.sig.now);
  d.go(25 * MIN);
  d.reply("break", "break");
  assert.equal(d.tick().tired, false, "a break taken is a rest, as ever");
});

test("the card after a focus timer comes also after Good night, and a no to it never tires the pet", () => {
  const d = day({ late: true, water: true }, { hour: 22 });
  d.go(30 * MIN, CALM);
  d.reply("late", "night");
  for (let i = 0; i < 3; i += 1) {
    d.rules.startFocus(25, d.sig.now);
    assert.deepEqual(d.go(25 * MIN), ["break"]);
    d.reply("break", "no");
    assert.equal(d.tick().tired, false);
  }
  assert.deepEqual(d.go(2 * HOUR, { hour: 1 }), [], "still silent");
});

test("focus: no cards while it runs, a break card at the next calm moment after it, nothing when stopped early", () => {
  const d = day({ water: true });
  d.go(40 * MIN, CALM);
  d.rules.startFocus(25, d.sig.now);
  assert.deepEqual(d.tick().focus, { endsAt: d.sig.now + 25 * MIN, lead: 25 * MIN });
  const { endsAt } = d.out.focus;
  assert.deepEqual(d.go(25 * MIN - 15 * SEC), []);
  assert.equal(d.out.focus.endsAt, endsAt);
  assert.deepEqual(d.go(15 * SEC, TYPING), []);
  assert.equal(d.out.focus, null);
  assert.equal(d.tick(CALM).card.kind, "break");

  const fresh = day();
  fresh.rules.startFocus(25, fresh.sig.now);
  fresh.go(25 * MIN, CALM);
  assert.deepEqual(fresh.out.card, { kind: "break", minutes: 25, water: false, focus: true }, "before the 50 minutes are up");
  fresh.reply("break", "break");
  assert.deepEqual(fresh.go(49 * MIN), []);

  const stopped = day();
  stopped.rules.startFocus(25, stopped.sig.now);
  stopped.go(20 * MIN, CALM);
  stopped.rules.stopFocus();
  assert.equal(stopped.tick().focus, null);
  assert.deepEqual(stopped.go(20 * MIN), []);

  const left = day();
  left.rules.startFocus(25, left.sig.now);
  left.go(15 * MIN, CALM);
  left.away(12 * MIN);
  assert.deepEqual(left.go(20 * MIN, CALM).filter((kind) => kind !== "welcome"), [], "already resting when it ended");
});

test("focus runs with settings.on false, and then shows its break card but no other", () => {
  const d = day({ on: false, water: true, late: true }, { hour: 22 });
  d.go(2 * HOUR, CALM);
  d.rules.startFocus(25, d.sig.now);
  assert.deepEqual(d.go(25 * MIN), ["break"]);
  d.reply("break", "later");
  assert.deepEqual(d.go(10 * MIN), ["break"], "asked for again");
  d.reply("break", "no");
  assert.deepEqual(d.go(3 * HOUR), []);
  d.rules.startFocus(25, d.sig.now);
  d.go(25 * MIN);
  d.reply("break", "no");
  assert.equal(d.tick().tired, false);
});

test("settings.on false or water, late off: those cards never come, and tired ends", () => {
  const off = day({ on: false, water: true, late: true }, { hour: 22 });
  assert.deepEqual(off.go(3 * HOUR, CALM), []);
  off.away(10 * MIN);
  assert.deepEqual(off.go(3 * HOUR, CALM), []);
  const some = day({ water: false, late: false, breakMinutes: 90 }, { hour: 22 });
  assert.deepEqual(some.go(90 * MIN - 15 * SEC, CALM), []);
  some.go(15 * SEC);
  assert.deepEqual(some.out.card, { kind: "break", minutes: 90, water: false });
  const d = tiredDay();
  d.settings({ on: false });
  assert.equal(d.tick().tired, false);
  d.settings({ on: true });
  assert.equal(d.tick().tired, false, "it does not come back with the switch");
});

test("a restart starts at zero and the first input is no welcome", () => {
  const d = day();
  assert.equal(d.rules.state().work, 0);
  const away = createCareRules();
  const sig = { ...d.sig, inputIdleMs: 20 * MIN, keyIdleMs: 20 * MIN };
  away.tick(sig);
  away.tick({ ...sig, now: sig.now + 15 * SEC, inputIdleMs: 20 * MIN + 15 * SEC });
  assert.equal(away.tick({ ...sig, ...CALM, now: sig.now + 30 * SEC }).card, null);
  assert.deepEqual(d.go(49 * MIN, CALM), []);
});

test("a clock that jumps an hour back or forward gives no card and no negative work", () => {
  const back = day();
  back.go(40 * MIN, CALM);
  back.rules.startFocus(25, back.sig.now);
  back.set({ now: back.sig.now - HOUR });
  assert.equal(back.tick().card, null);
  assert.equal(back.rules.state().work, 40 * MIN);
  assert.equal(back.out.focus.endsAt, back.sig.now + 25 * MIN, "the ring follows the clock");
  back.rules.stopFocus();
  assert.deepEqual(back.go(10 * MIN - 15 * SEC), []);
  assert.deepEqual(back.go(15 * SEC), ["break"]);
  back.reply("break", "later");
  back.set({ now: back.sig.now - HOUR });
  back.tick();
  assert.deepEqual(back.go(10 * MIN), ["break"], "later is still 10 minutes");

  const forward = day({ water: true, late: true }, { hour: 21 });
  forward.go(40 * MIN, CALM);
  forward.rules.startFocus(25, forward.sig.now);
  forward.set({ now: forward.sig.now + HOUR, hour: 22 });
  assert.equal(forward.tick().card, null);
  assert.equal(forward.rules.state().work, 0);
  assert.deepEqual(forward.go(29 * MIN), []);
});

test("asleep or locked for 5 minutes is rest", () => {
  const asleep = day();
  asleep.go(49 * MIN, CALM);
  asleep.set({ now: asleep.sig.now + 5 * MIN + SEC });
  asleep.tick();
  assert.equal(asleep.rules.state().work, 0);

  const locked = day();
  locked.go(49 * MIN, CALM);
  locked.go(4 * MIN, { locked: true });
  assert.equal(locked.rules.state().work, 49 * MIN, "neither work nor rest yet");
  assert.deepEqual(locked.go(MIN), []);
  assert.equal(locked.rules.state().work, 0);
  assert.deepEqual(locked.go(15 * SEC, { locked: false }), ["welcome"]);

  const call = day();
  call.go(40 * MIN, { ...CALM, inMeeting: true, meetingHadMic: true, quiet: "meeting" });
  call.go(5 * MIN, { locked: true });
  call.go(MIN, { locked: false });
  assert.deepEqual(call.go(10 * MIN, { inMeeting: false, meetingHadMic: false, quiet: null }).filter((kind) => kind !== "welcome"), [],
    "rested during the call");

  const wake = day();
  wake.go(49 * MIN, CALM);
  wake.set({ now: wake.sig.now + HOUR, locked: true });
  wake.tick();
  assert.deepEqual(wake.go(15 * SEC, { locked: false }), ["welcome"], "locked on waking: away since before the sleep");
});

test("an absence that ends between two ticks is rest and brings a welcome", () => {
  const between = day({ water: true });
  between.go(40 * MIN, CALM);
  between.set({ inputIdleMs: 10 * SEC, keyIdleMs: 10 * SEC });
  between.away(4 * MIN + 45 * SEC);
  const { water } = between.rules.state();
  assert.deepEqual(between.go(15 * SEC, { inputIdleMs: 0, keyIdleMs: 5 * SEC }), ["welcome"], "5 min 10 s away");
  assert.equal(between.rules.state().work, 0);
  assert.equal(between.rules.state().water, water, "the absence is no work for water either");

  const asleep = day();
  asleep.go(40 * MIN, TYPING);
  asleep.away(4 * MIN);
  asleep.set({ now: asleep.sig.now + 4 * MIN });
  assert.equal(asleep.tick({ inputIdleMs: 0, keyIdleMs: 5 * SEC }).card.kind, "welcome", "4 min idle, then 4 min asleep");
  assert.equal(asleep.rules.state().work, 0);

  const short = day();
  short.go(40 * MIN, TYPING);
  short.away(4 * MIN + 30 * SEC);
  assert.deepEqual(short.go(15 * SEC, TYPING), []);
  assert.equal(short.rules.state().work, 44 * MIN + 45 * SEC, "4 min 45 s is no rest");

  const call = day();
  call.go(40 * MIN, TYPING);
  call.away(8 * MIN, { inMeeting: true, quiet: "meeting" });
  call.away(4 * MIN + 30 * SEC, { inMeeting: false, quiet: null });
  call.go(15 * SEC, TYPING);
  assert.ok(call.rules.state().work >= 48 * MIN, "idle time in a meeting does not count towards rest");
});

test("a no to water waits for the next break card and never tires the pet", () => {
  for (const no of [(d) => d.reply("water", "no"), (d) => { d.rules.shown("water"); d.rules.closed("timeout"); }]) {
    const d = day({ water: true, breakMinutes: 90 });
    d.go(60 * MIN, CALM);
    d.away(5 * MIN);
    assert.deepEqual(d.go(40 * MIN, CALM).filter((kind) => kind !== "welcome"), ["water"]);
    no(d);
    assert.equal(d.tick().tired, false);
    assert.deepEqual(d.go(49 * MIN), []);
    d.go(2 * MIN);
    assert.equal(d.out.card.kind, "break");
    assert.equal(d.out.card.water, true);
  }
});

test("the module keeps its published numbers", () => {
  assert.deepEqual(CARE, {
    REST_MS: 5 * MIN, LATER_MS: 10 * MIN, AGAIN_MS: 30 * MIN, WATER_MS: 90 * MIN, WATER_JOIN_MS: 20 * MIN, GAP_MS: 20 * MIN,
    CALM_MS: 20 * SEC, CALM_SHORT_MS: 5 * SEC, HERE_MS: MIN, WAIT_MS: 15 * MIN, WELCOME_CALM_MS: 3 * SEC, WELCOME_DROP_MS: 2 * MIN,
    WELCOME_MAX_AWAY_MS: 3 * HOUR, WELCOMES_A_DAY: 3, MEETING_LONG_MS: 25 * MIN, MEETING_FRESH_MS: 10 * MIN,
    BEFORE_MEETING_MS: 6 * MIN, MEETING_BEGAN_MS: 5 * MIN, LATE_MIN_WORK_MS: 30 * MIN, NIGHT_ENDS: 4,
  });
});

test("the break card right after a focus timer says so; one put off, or an ordinary one, does not", () => {
  const d = day();
  d.rules.startFocus(25, d.sig.now);
  assert.deepEqual(d.go(26 * MIN, CALM), ["break"]);
  assert.equal(d.out.card.focus, true);
  d.reply("break", "later");
  assert.deepEqual(d.go(10 * MIN), ["break"]);
  assert.equal("focus" in d.out.card, false);
  const plain = day();
  plain.go(50 * MIN, CALM);
  assert.equal("focus" in plain.out.card, false);
});

test("a welcome that gave way is dropped", () => {
  const d = day();
  d.go(MIN, CALM);
  d.away(6 * MIN);
  assert.deepEqual(d.go(15 * SEC, CALM), ["welcome"]);
  d.rules.shown("welcome");
  d.rules.closed("yielded");
  assert.deepEqual(d.go(5 * MIN), []);
});

test("a welcome or a late card that gave way does not use up the day's or the night's", () => {
  const d = day({}, { hour: 9 });
  const back = () => { d.go(MIN, TYPING); d.away(6 * MIN); return d.go(15 * SEC, { inputIdleMs: 0, keyIdleMs: 3 * SEC }); };
  for (const reason of ["yielded", "timeout", "yielded", "timeout", "timeout"]) {
    assert.deepEqual(back(), ["welcome"], reason);
    d.rules.shown("welcome");
    d.rules.closed(reason);
  }
  assert.deepEqual(back(), [], "three were seen");

  const night = day({ late: true, breakMinutes: 90 }, { hour: 22 });
  assert.deepEqual(night.go(30 * MIN, CALM), ["late"]);
  night.rules.shown("late");
  night.rules.closed("yielded");
  assert.deepEqual(night.go(15 * SEC), ["late"], "still to come");
  night.rules.shown("late");
  night.rules.closed("timeout");
  assert.deepEqual(night.go(45 * MIN), [], "once a night");
});
