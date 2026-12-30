"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../src/nyx-ui-care");
const { create: createCalendar } = require("../src/nyx-ui-calendar");
const { createRings } = require("../src/nyx-pet-rings");
const { calendar, vevent } = require("./helpers/calendar-fixture");

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const START = new Date(2026, 11, 29, 9).getTime(); // local time, as the late hour is
const TRAVEL = 700;

const settle = () => new Promise((resolve) => { setImmediate(resolve); });

// The domain on a clock that only moves with go(), and an owner who is at the PC but not typing.
function rig({ flags = {}, prefs = {}, at = START, mic = false, start = true, change = () => {} } = {}) {
  const r = {
    now: at, flags, mic, micReads: 0, meetingWindow: "w1", idle: 0, keyIdle: 30 * SEC, lockState: "active", nextMeeting: null,
    prefs: { nyxCare: true, nyxCareBreakMinutes: 50, nyxCareWater: false, nyxCareLate: false, nyxCareLateHour: 22, nyxCareHumour: true, nyxCareIntroduced: true, ...prefs },
    open: new Set(), opens: [], closes: 0, onClosed: null, failOpen: false,
    visits: 0, returns: 0, waves: 0, glad: [], tired: [], still: [], rings: {}, ringCalls: [], picked: [], pushes: [], logs: [], updates: [], keys: {}, power: {},
  };
  const timers = new Map();
  let ids = 0;
  const flag = (name) => () => !!flags[name];
  const deps = {
    now: () => r.now,
    setTimeout: (fn, ms) => { timers.set(ids += 1, { fn, at: r.now + ms }); return ids; },
    clearTimeout: (id) => { timers.delete(id); },
    mic: { inUse: async () => { r.micReads += 1; if (r.micGate) await r.micGate; return r.mic; } },
    lines: { pick: (card, themeId, options) => { r.picked.push({ ...card, themeId, ...options }); return { text: "Line for " + card.kind, author: null }; } },
    themeId: () => "pip",
    inputIdleMs: () => r.idle,
    keyIdleMs: () => r.keyIdle,
    getPrefs: () => r.prefs,
    settingsController: {
      applyUpdate: (key, value) => { r.updates.push([key, value]); r.prefs = { ...r.prefs, [key]: value }; return { status: "ok" }; },
      subscribeKey: (key, fn) => { r.keys[key] = fn; return () => { delete r.keys[key]; }; },
    },
    powerMonitor: {
      getSystemIdleState: () => r.lockState,
      on: (event, fn) => { r.power[event] = fn; },
      off: (event, fn) => { if (r.power[event] === fn) delete r.power[event]; },
    },
    nextMeetingAt: () => r.nextMeeting,
    isPetHidden: flag("hidden"), isDnd: flag("dnd"), isFullscreen: flag("fullscreen"), isQuiet: flag("recording"),
    isPermissionWaiting: flag("permission"), isInMeeting: flag("meeting"), isMeetingNamed: flag("named"),
    meetingWindow: () => (flags.meeting ? r.meetingWindow : null),
    visitPet: (who) => { assert.equal(who, "care"); r.visits += 1; return flags.near ? 0 : TRAVEL; },
    returnPet: (who) => { assert.equal(who, "care"); r.returns += 1; },
    wavePet: () => { r.waves += 1; },
    gladPet: (cheer) => { r.glad.push(cheer); },
    setPetTired: (on) => { r.tired.push(on); },
    setPetStill: (on) => { r.still.push(on); },
    ring: (owner, info) => { r.rings[owner] = info; r.ringCalls.push([owner, info]); },
    broadcast: (domain, event, data) => { r.pushes.push([domain, event, data]); },
    log: (...args) => { r.logs.push(args.join(" ")); },
    host: {
      open: (id) => { if (r.failOpen) throw new Error("no window 42"); r.open.add(id); r.opens.push(id); },
      close: (id) => { if (r.open.delete(id)) { r.closes += 1; if (r.onClosed) r.onClosed(id, "closed"); } },
      isOpen: (id) => r.open.has(id),
      onSurfaceClosed: (fn) => { r.onClosed = fn; return () => { r.onClosed = null; }; },
    },
  };
  change(deps);
  r.domain = create(deps);
  r.timers = timers;
  r.call = (name, payload) => r.domain.handlers[name](payload);
  r.state = () => r.call("getState");
  r.kind = () => { const { card } = r.state(); return card && card.kind; };
  r.answer = (button) => r.call("answer", { button });
  // Runs the timers of the next ms in order.
  r.go = async (ms) => {
    const end = r.now + ms;
    for (;;) {
      const [id, next] = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0] || [];
      if (!next) break;
      timers.delete(id);
      r.now = Math.max(r.now, next.at);
      next.fn();
      await settle();
    }
    r.now = end;
  };
  r.away = async (ms) => {
    for (let passed = 0; passed < ms; passed += 15 * SEC) {
      r.idle += 15 * SEC;
      r.keyIdle += 15 * SEC;
      await r.go(15 * SEC);
    }
  };
  r.back = () => { r.idle = 0; r.keyIdle = 30 * SEC; };
  r.power1 = async (event) => { r.power[event](); await settle(); };
  if (start) r.domain.start();
  return r;
}

// Runs until a card is up.
async function carded(options, ms = 50 * MIN + 20 * SEC) {
  const r = rig(options);
  await r.go(ms);
  assert.ok(r.kind(), "a card is up");
  return r;
}

async function tiredRig(options) {
  const r = await carded(options);
  r.answer("no");
  await r.go(30 * MIN + 20 * SEC);
  assert.equal(r.kind(), "break");
  r.answer("no");
  return r;
}

const noDigits = (r) => assert.deepEqual(r.logs.filter((line) => /\d/.test(line)), []);

test("the pet comes over, and the card opens once it has arrived", async () => {
  const r = rig();
  await r.go(50 * MIN - SEC);
  assert.deepEqual([r.visits, r.open.size], [0, 0]);
  await r.go(SEC);
  assert.deepEqual([r.visits, r.open.size, r.state().card], [1, 0, null], "on its way");
  await r.go(TRAVEL);
  assert.deepEqual(r.opens, ["care"]);
  assert.deepEqual(r.state(), { card: { kind: "break", text: "Line for break", author: null, intro: null }, focus: null });
  assert.deepEqual(r.picked, [{ kind: "break", minutes: 50, water: false, themeId: "pip", humour: true }]);
  assert.deepEqual(r.pushes.at(-1), ["care", "changed", r.state()]);
  assert.deepEqual(r.logs, ["[care] card shown: break"]);
  await r.go(MIN);
  assert.deepEqual([r.visits, r.opens.length, r.returns], [1, 1, 0]);
});

test("each button closes the card once and sends the pet home; a second answer does nothing", async () => {
  for (const [button, again] of [["break", 50], ["later", 10], ["no", 30]]) {
    const r = await carded();
    r.answer(button);
    assert.deepEqual([r.kind(), r.open.size, r.closes, r.returns], [null, 0, 1, 1], button);
    assert.equal(r.pushes.at(-1)[2].card, null);
    r.answer("no");
    r.answer("no");
    assert.deepEqual([r.closes, r.returns, r.tired], [1, 1, []], button);
    await r.go(again * MIN - 30 * SEC);
    assert.equal(r.kind(), null, button + ": not yet");
    await r.go(MIN);
    assert.equal(r.kind(), "break", button + ": again");
  }
});

test("only the buttons of the card on screen count", async () => {
  const r = await carded();
  for (const button of ["had", "night", "", null, undefined, {}, "toString"]) r.answer(button);
  r.call("answer");
  assert.equal(r.kind(), "break");
  const idle = rig();
  assert.equal(idle.answer("break").card, null);
  assert.equal(idle.rings.care, undefined, "no card, no break");
});

test("a card with no answer closes after its time and counts as Not now", async () => {
  const r = await carded({}, 50 * MIN + TRAVEL);
  await r.go(2 * MIN - SEC);
  assert.equal(r.kind(), "break");
  await r.go(SEC);
  assert.deepEqual([r.kind(), r.open.size, r.returns], [null, 0, 1]);
  await r.go(30 * MIN + 20 * SEC);
  assert.equal(r.kind(), "break");
  await r.go(2 * MIN);
  assert.deepEqual(r.tired, [true]);
});

test("closed from outside it counts as Not now; a crashed page does not, and is not tried again at once", async () => {
  const r = await carded();
  r.open.delete("care");
  r.onClosed("care", "closed");
  assert.deepEqual([r.kind(), r.returns], [null, 1]);
  await r.go(29 * MIN);
  assert.equal(r.kind(), null);
  await r.go(2 * MIN);
  assert.equal(r.kind(), "break");
  r.onClosed("care", "crashed");
  assert.deepEqual([r.kind(), r.open.size, r.returns, r.tired], [null, 0, 2, []]);
  await r.go(4 * MIN);
  assert.equal(r.kind(), null);
  await r.go(2 * MIN);
  assert.equal(r.kind(), "break", "cards still come");
  const other = await carded();
  other.onClosed("chat", "closed");
  assert.equal(other.kind(), "break");
});

test("a window that does not open sends the pet home and is tried again later", async () => {
  const r = rig();
  r.failOpen = true;
  await r.go(51 * MIN);
  assert.deepEqual([r.kind(), r.visits, r.returns, r.closes], [null, 1, 1, 0]);
  assert.deepEqual(r.logs, ["[care] the card did not open"]);
  r.failOpen = false;
  await r.go(5 * MIN);
  assert.equal(r.kind(), "break");
  noDigits(r);
});

test("a card that gives way to a meeting or reminder card is no answer and comes back", async () => {
  for (const id of ["meeting", "due"]) {
    const r = await carded();
    r.domain.yieldCard();
    r.open.add(id);
    assert.deepEqual([r.kind(), r.open.has("care"), r.returns], [null, false, 1]);
    r.answer("no");
    r.domain.yieldCard();
    await r.go(10 * MIN);
    assert.equal(r.kind(), null, "not over the other card");
    r.open.delete(id);
    await r.go(20 * SEC);
    assert.equal(r.kind(), "break");
    r.answer("no");
    assert.deepEqual(r.tired, [], "the first no");
    r.domain.yieldCard();
  }
});

test("giving way while the pet is on its way: it goes home and no card opens", async () => {
  const r = rig();
  await r.go(50 * MIN);
  assert.equal(r.visits, 1);
  r.domain.yieldCard();
  r.open.add("meeting");
  assert.equal(r.returns, 1);
  await r.go(MIN);
  assert.deepEqual([r.kind(), r.opens.length, r.visits], [null, 0, 1]);
  r.open.delete("meeting");
  await r.go(5 * MIN);
  assert.equal(r.kind(), "break");
});

test("no longer a good moment on arrival: typing, something quiet or the microphone sends the pet home", async () => {
  for (const spoil of [
    (r) => { r.keyIdle = 0; },
    (r) => { r.lockState = "locked"; },
    (r) => { r.flags.fullscreen = true; },
    (r) => { r.flags.permission = true; },
    (r) => { r.mic = true; },
  ]) {
    const r = rig();
    await r.go(50 * MIN);
    assert.equal(r.visits, 1);
    spoil(r);
    await r.go(TRAVEL);
    assert.deepEqual([r.kind(), r.opens.length, r.returns], [null, 0, 1]);
    r.mic = false;
    r.flags.fullscreen = false;
    r.flags.permission = false;
    r.lockState = "active";
    r.keyIdle = 30 * SEC;
    await r.go(5 * MIN - 10 * SEC);
    assert.equal(r.visits, 1, "no second visit yet");
    await r.go(30 * SEC);
    assert.equal(r.kind(), "break", "and the card still comes");
  }
});

test("a quiet moment that begins while the microphone is read keeps the pet at home", async () => {
  const r = rig();
  let answer;
  r.micGate = new Promise((resolve) => { answer = resolve; });
  await r.go(50 * MIN);
  r.flags.dnd = true;
  answer();
  await settle();
  assert.deepEqual([r.visits, r.opens.length], [0, 0]);
});

test("each quiet state holds the card, is logged by its word once, and gives the card back", async () => {
  for (const [name, word] of [
    ["hidden", "pet hidden"], ["dnd", "do not disturb"], ["fullscreen", "full screen"], ["permission", "permission"], ["recording", "recording"],
  ]) {
    const r = rig({ flags: { [name]: true } });
    await r.go(55 * MIN);
    assert.deepEqual([r.visits, r.kind(), r.micReads], [0, null, 0], name);
    assert.deepEqual(r.logs, ["[care] card held: " + word]);
    r.flags[name] = false;
    await r.go(20 * SEC);
    assert.equal(r.kind(), "break", name);
  }
  for (const [id, word] of [["chat", "chat"], ["due", "reminder"], ["meeting", "meeting card"]]) {
    const r = rig();
    r.open.add(id);
    await r.go(55 * MIN);
    assert.deepEqual([r.visits, r.logs], [0, ["[care] card held: " + word]], id);
    r.open.delete(id);
    await r.go(20 * SEC);
    assert.equal(r.kind(), "break", id);
  }
});

test("what must not be disturbed takes a card down without an answer, and it comes back after five minutes", async () => {
  for (const [begin, end, word] of [
    [(r) => { r.flags.fullscreen = true; }, (r) => { r.flags.fullscreen = false; }, "full screen"],
    [(r) => { r.flags.dnd = true; }, (r) => { r.flags.dnd = false; }, "do not disturb"],
    [(r) => { r.flags.hidden = true; }, (r) => { r.flags.hidden = false; }, "pet hidden"],
    [(r) => { r.flags.recording = true; }, (r) => { r.flags.recording = false; }, "recording"],
    [(r) => { r.mic = true; }, (r) => { r.mic = false; }, "microphone"],
    [(r) => { Object.assign(r.flags, { meeting: true, named: true }); }, (r) => { Object.assign(r.flags, { meeting: false, named: false }); }, "meeting"],
  ]) {
    const r = await carded();
    begin(r);
    await r.go(15 * SEC);
    assert.deepEqual([r.kind(), r.open.size, r.returns], [null, 0, 1], word);
    assert.equal(r.logs.at(-1), "[care] card held: " + word);
    end(r);
    await r.go(4 * MIN + 40 * SEC);
    assert.equal(r.visits, 1, word);
    await r.go(40 * SEC);
    assert.equal(r.kind(), "break", word);
    r.answer("no");
    assert.deepEqual(r.tired, [], "the first no");
  }
});

test("a permission bubble leaves a card that is up alone", async () => {
  const r = await carded();
  r.flags.permission = true;
  await r.go(MIN);
  assert.deepEqual([r.kind(), r.returns], ["break", 0]);
  r.answer("later");
  assert.equal(r.open.has("care"), false);
});

test("the chat takes a card down without an answer, also beside a permission bubble, and it comes back after five minutes", async () => {
  for (const permission of [false, true]) {
    const r = await carded();
    r.flags.permission = permission;
    r.open.add("chat");
    await r.go(2 * SEC);
    assert.deepEqual([r.kind(), r.open.has("care"), r.returns], [null, false, 1]);
    assert.equal(r.logs.at(-1), "[care] card held: chat");
    r.flags.permission = false;
    r.open.delete("chat");
    await r.go(4 * MIN + 40 * SEC);
    assert.equal(r.visits, 1);
    await r.go(40 * SEC);
    assert.equal(r.kind(), "break");
    r.answer("no");
    assert.deepEqual(r.tired, [], "the first no");
  }
});

test("permission bubbles that come and go for a quarter of an hour bring one card, and full screen at most three", async () => {
  const flicker = async (name, r) => {
    for (let passed = 0; passed < 15 * MIN; passed += 20 * SEC) {
      r.flags[name] = !r.flags[name];
      await r.go(20 * SEC);
    }
    return [r.visits, r.opens.length];
  };
  assert.deepEqual(await flicker("permission", await carded()), [1, 1]);
  // Every walk is spoiled by a bubble.
  const walking = rig({ change: (deps) => {
    const { visitPet } = deps;
    deps.visitPet = (who) => { walking.flags.permission = true; return visitPet(who); };
  } });
  await walking.go(50 * MIN);
  for (let passed = 0; passed < 15 * MIN; passed += SEC) {
    await walking.go(SEC);
    if (walking.returns === walking.visits) walking.flags.permission = false;
  }
  assert.ok(walking.visits >= 2 && walking.visits <= 4, walking.visits + " visits");
  assert.equal(walking.opens.length, 0);
  const [visits, cards] = await flicker("fullscreen", await carded());
  assert.ok(visits <= 3 && cards <= 3, visits + " visits, " + cards + " cards");
});

test("typing in bursts, begun again whenever the pet sets off, brings it at most once in five minutes", async () => {
  const at = [];
  const r = rig({ change: (deps) => {
    const { visitPet } = deps;
    deps.visitPet = (who) => { at.push(r.now); r.keyIdle = 0; return visitPet(who); };
  } });
  r.keyIdle = 0;
  await r.go(50 * MIN);
  const end = r.now + 30 * MIN;
  while (r.now < end) {
    r.keyIdle = 0;
    await r.go(10 * SEC);
    const { visits } = r;
    for (let paused = 0; paused < 25 * SEC && r.visits === visits; paused += SEC) {
      r.keyIdle += SEC;
      await r.go(SEC);
    }
  }
  assert.ok(at.length >= 3 && at.length <= 6, at.length + " visits");
  for (let i = 1; i < at.length; i += 1) assert.ok(at[i] - at[i - 1] >= 5 * MIN);
  assert.deepEqual([r.opens.length, r.returns], [0, r.visits]);
});

test("a card that is up goes within two seconds, and the microphone is still read every 15 seconds at most", async () => {
  for (const begin of [
    (r) => { r.flags.fullscreen = true; },
    (r) => { r.flags.dnd = true; },
    (r) => { Object.assign(r.flags, { meeting: true, named: true }); },
  ]) {
    const r = await carded();
    begin(r);
    await r.go(2 * SEC);
    assert.equal(r.kind(), null);
  }
  const r = await carded();
  const reads = r.micReads;
  await r.go(MIN);
  assert.equal(r.kind(), "break");
  assert.ok(r.micReads - reads >= 3 && r.micReads - reads <= 4, "read " + (r.micReads - reads) + " times in a minute");
  r.mic = true;
  await r.go(17 * SEC);
  assert.equal(r.kind(), null);
});

test("a welcome that was taken down is dropped", async () => {
  const r = rig();
  await r.go(MIN);
  await r.away(6 * MIN);
  r.back();
  await r.go(15 * SEC);
  assert.equal(r.kind(), "welcome");
  r.domain.yieldCard();
  await r.go(10 * MIN);
  assert.equal(r.opens.length, 1);
});

test("words that cannot be picked send the pet home, and care goes on", async () => {
  let fail = true;
  const r = rig({ change: (deps) => {
    const { pick } = deps.lines;
    deps.lines = { pick: (...args) => { if (fail) throw new Error("no line 7"); return pick(...args); } };
  } });
  await r.go(51 * MIN);
  assert.deepEqual([r.kind(), r.visits, r.returns, r.opens.length], [null, 1, 1, 0]);
  assert.deepEqual(r.logs, ["[care] the card did not open"]);
  fail = false;
  await r.go(5 * MIN);
  assert.equal(r.kind(), "break");
});

test("the introduction is shown once in a run also when it could not be saved", async () => {
  for (const applyUpdate of [() => ({ status: "error", message: "locked 1" }), async () => ({ status: "error" }), () => { throw new Error("disk 2"); }]) {
    const r = await carded({ prefs: { nyxCareIntroduced: false }, change: (deps) => { deps.settingsController.applyUpdate = applyUpdate; } });
    assert.ok(r.state().card.intro);
    assert.equal(r.logs.at(-1), "[care] the introduction was not saved");
    r.answer("later");
    await r.go(11 * MIN);
    assert.equal(r.kind(), "break");
    assert.equal(r.state().card.intro, null);
  }
});

test("no card in the six minutes before a meeting", async () => {
  const r = rig();
  r.nextMeeting = START + 55 * MIN;
  await r.go(54 * MIN);
  assert.equal(r.visits, 0);
  r.nextMeeting = null;
  await r.go(20 * SEC);
  assert.equal(r.kind(), "break");
});

test("the microphone in use holds the card and logs only that, reading it at most every 15 seconds", async () => {
  const r = rig({ mic: true });
  await r.go(50 * MIN);
  const reads = r.micReads;
  await r.go(5 * MIN);
  assert.deepEqual([r.visits, r.kind()], [0, null]);
  assert.ok(r.micReads - reads <= 20, "read " + (r.micReads - reads) + " times in 5 minutes");
  assert.deepEqual(r.logs, ["[care] card held: microphone"]);
  r.mic = false;
  await r.go(20 * SEC);
  assert.equal(r.kind(), "break");
});

test("a microphone that cannot be read holds nothing, and it is not read before a card is near", async () => {
  const r = rig({ mic: null });
  await r.go(50 * MIN - SEC);
  assert.equal(r.micReads, 0);
  await r.go(20 * SEC);
  assert.equal(r.kind(), "break");
  const failing = rig({ change: (deps) => { deps.mic = { inUse: () => Promise.reject(new Error("reg 1")) }; } });
  await failing.go(51 * MIN);
  assert.equal(failing.kind(), "break");
});

test("without a visit the card opens at once", async () => {
  const r = await carded({ flags: { near: true } }, 50 * MIN);
  assert.deepEqual([r.kind(), r.visits], ["break", 1]);
});

test("a due card is looked at every 2 seconds, so a short pause in typing is not missed", async () => {
  const r = rig();
  r.keyIdle = 0;
  await r.go(51 * MIN);
  assert.equal(r.visits, 0);
  r.keyIdle = 20 * SEC;
  await r.go(2 * SEC + TRAVEL);
  assert.equal(r.kind(), "break");
});

test("the second no makes the pet tired, and rest ends it", async () => {
  const r = await tiredRig();
  assert.deepEqual(r.tired, [true]);
  await r.go(HOUR);
  assert.deepEqual([r.tired, r.kind()], [[true], null], "said once, and no more cards");
  await r.away(5 * MIN);
  assert.deepEqual(r.tired, [true, false]);
});

test("Taking a break starts a five minute ring, sent on each tick, and it goes at the end", async () => {
  const r = await carded();
  const { now } = r;
  r.answer("break");
  const info = { start: now + 5 * MIN, lead: 5 * MIN, plain: true };
  assert.deepEqual(r.rings.care, info);
  const calls = r.ringCalls.length;
  await r.go(4 * MIN);
  assert.ok(r.ringCalls.length - calls >= 15, "a ring hidden by mini mode comes back");
  assert.deepEqual(r.rings.care, info, "always the same ring");
  await r.go(MIN + 15 * SEC);
  assert.equal(r.rings.care, null);
  const ended = r.ringCalls.length;
  await r.go(MIN);
  assert.equal(r.ringCalls.length, ended);
});

test("a clock set back does not stretch the break ring", async () => {
  const r = await carded();
  r.answer("break");
  r.now -= HOUR;
  for (const timer of r.timers.values()) timer.at -= HOUR;
  await r.go(MIN);
  assert.ok(r.rings.care.start - r.now <= 5 * MIN);
  await r.go(5 * MIN);
  assert.equal(r.rings.care, null);
});

test("the first card ever says where to change this, once", async () => {
  const r = await carded({ prefs: { nyxCareIntroduced: false } });
  assert.equal(r.state().card.intro, "You can change this in Settings > Reminders.");
  assert.deepEqual(r.updates, [["nyxCareIntroduced", true]]);
  r.answer("later");
  await r.go(11 * MIN);
  assert.equal(r.kind(), "break");
  assert.equal(r.state().card.intro, null);
  assert.equal(r.updates.length, 1);

  const failed = rig({ prefs: { nyxCareIntroduced: false } });
  failed.failOpen = true;
  await failed.go(51 * MIN);
  assert.deepEqual(failed.updates, [], "a card nobody saw introduces nothing");
});

test("a focus timer shows its ring and keeps the pet put, refuses other lengths, and ends in a break card", async () => {
  const r = rig();
  const refused = { ok: false, error: "The focus timer runs for 25 or 50 minutes." }; // the palette shows the error
  for (const minutes of [40, "25", null, undefined, NaN]) assert.deepEqual(r.call("startFocus", { minutes }), refused);
  assert.deepEqual(r.call("startFocus"), refused);
  assert.equal(r.domain.focus(), null);
  assert.deepEqual(r.call("startFocus", { minutes: 25 }), { ok: true });
  const focus = { endsAt: START + 25 * MIN, lead: 25 * MIN };
  assert.deepEqual([r.state().focus, r.domain.focus()], [focus, focus]);
  assert.deepEqual(r.pushes.at(-1)[2].focus, focus);
  assert.deepEqual(r.rings.focus, { start: focus.endsAt, lead: focus.lead, plain: true });
  const calls = r.ringCalls.length;
  await r.go(24 * MIN);
  assert.ok(r.ringCalls.length - calls >= 90, "sent on each tick");
  assert.deepEqual(r.rings.focus, { start: focus.endsAt, lead: focus.lead, plain: true });
  assert.deepEqual(r.still, [true]);
  await r.go(MIN + 20 * SEC);
  assert.deepEqual([r.rings.focus, r.still, r.state().focus], [null, [true, false], null]);
  assert.equal(r.kind(), "break");
  assert.equal(r.picked[0].kind, "focus", "in the words for the end of a focus timer");
  r.answer("later");
  await r.go(11 * MIN);
  assert.equal(r.kind(), "break");
  assert.equal(r.picked[1].kind, "break", "the timer is old news by now");
});

test("the pet is glad when a focus timer ends and when the owner is back from a rest, and cheers for the timer only", async () => {
  const r = rig();
  r.call("startFocus", { minutes: 25 });
  await r.go(24 * MIN);
  assert.deepEqual(r.glad, []);
  await r.go(MIN + 20 * SEC);
  assert.deepEqual(r.glad, [true]);
  const back = rig({ prefs: { nyxCareBreakMinutes: 90 } });
  await back.go(60 * MIN);
  await back.away(5 * MIN);
  back.back();
  await back.go(15 * SEC);
  assert.deepEqual([back.kind(), back.glad], ["welcome", [false]]);
});

test("stopping the focus timer early says nothing", async () => {
  const r = rig();
  r.call("startFocus", { minutes: 50 });
  await r.go(10 * MIN);
  assert.equal(r.call("stopFocus").focus, null);
  assert.deepEqual([r.rings.focus, r.still], [null, [true, false]]);
  assert.equal(r.pushes.at(-1)[2].focus, null);
  await r.go(30 * MIN);
  assert.equal(r.visits, 0);
});

test("starting a focus timer takes a card down, also one on its way", async () => {
  const up = await carded();
  up.call("startFocus", { minutes: 25 });
  assert.deepEqual([up.kind(), up.returns], [null, 1]);
  const coming = rig();
  await coming.go(50 * MIN);
  coming.call("startFocus", { minutes: 25 });
  await coming.go(MIN);
  assert.deepEqual([coming.kind(), coming.opens.length, coming.returns], [null, 0, 1]);
});

test("the focus timer works with care switched off", async () => {
  const r = rig({ prefs: { nyxCare: false } });
  await r.go(HOUR);
  assert.equal(r.visits, 0);
  r.call("startFocus", { minutes: 25 });
  await r.go(25 * MIN + 20 * SEC);
  assert.equal(r.kind(), "break");
  r.prefs = { ...r.prefs };
  r.keys.nyxCare(false);
  assert.equal(r.kind(), "break", "this card was asked for");
  r.answer("break");
  assert.ok(r.rings.care);
});

test("switching care off closes the card, ends tired and removes the break ring", async () => {
  const off = (r) => { r.prefs = { ...r.prefs, nyxCare: false }; r.keys.nyxCare(false); };
  const up = await carded();
  off(up);
  assert.deepEqual([up.kind(), up.open.size, up.returns], [null, 0, 1]);
  await up.go(HOUR);
  assert.equal(up.opens.length, 1);
  const coming = rig();
  await coming.go(50 * MIN);
  off(coming);
  await coming.go(MIN);
  assert.deepEqual([coming.opens.length, coming.returns], [0, 1]);
  const tired = await tiredRig();
  off(tired);
  assert.deepEqual(tired.tired, [true, false]);
  const resting = await carded();
  resting.answer("break");
  off(resting);
  assert.equal(resting.rings.care, null);
});

test("water comes with a visit, late and welcome beside the pet where it is, and welcome waves", async () => {
  const w = rig({ prefs: { nyxCareWater: true, nyxCareBreakMinutes: 90 } });
  await w.go(60 * MIN);
  await w.away(5 * MIN);
  w.back();
  await w.go(15 * SEC);
  assert.equal(w.kind(), "welcome");
  assert.deepEqual([w.visits, w.waves], [0, 1]);
  await w.go(10 * SEC);
  assert.equal(w.kind(), null, "ten seconds");
  for (let passed = 0; passed < 40 * MIN && !w.kind(); passed += SEC) await w.go(SEC);
  assert.equal(w.kind(), "water");
  assert.deepEqual([w.visits, w.waves], [1, 1]);
  await w.go(MIN);
  assert.equal(w.kind(), null, "one minute");

  const late = await carded({ at: new Date(2026, 11, 29, 22).getTime(), prefs: { nyxCareLate: true } }, 30 * MIN);
  assert.deepEqual([late.kind(), late.visits], ["late", 0]);
  late.answer("night");
  await late.go(3 * HOUR);
  assert.equal(late.opens.length, 1, "silent until morning");
});

test("a long meeting with the microphone in use ends in its card, a minute after it is gone", async () => {
  const r = rig({ prefs: { nyxCareBreakMinutes: 90 } });
  Object.assign(r.flags, { meeting: true, named: true });
  r.mic = true;
  await r.go(10 * MIN);
  r.mic = false;
  await r.go(10 * MIN);
  Object.assign(r.flags, { meeting: false, named: false });
  await r.go(30 * SEC);
  Object.assign(r.flags, { meeting: true, named: true });
  await r.go(10 * MIN);
  assert.equal(r.visits, 0);
  Object.assign(r.flags, { meeting: false, named: false });
  await r.go(45 * SEC);
  assert.equal(r.visits, 0);
  await r.go(35 * SEC);
  assert.equal(r.kind(), "meeting", "one meeting of half an hour, however it flickered");
  assert.equal(r.visits, 1);
});

test("a meeting without the microphone, or a window whose title says nothing, gets no meeting card", async () => {
  const silent = rig({ prefs: { nyxCareBreakMinutes: 90 }, flags: { meeting: true, named: true } });
  await silent.go(30 * MIN);
  silent.flags.meeting = false;
  await silent.go(5 * MIN);
  assert.equal(silent.visits, 0);
  // Teams left open after its meeting: not a meeting, so the ordinary break card comes.
  const stale = rig({ flags: { meeting: true } });
  await stale.go(51 * MIN);
  assert.equal(stale.kind(), "break");
});

test("in an unnamed call the microphone, read once a minute, says that it is a meeting", async () => {
  const r = rig({ flags: { meeting: true }, mic: true });
  await r.go(HOUR);
  assert.equal(r.visits, 0);
  assert.ok(r.micReads >= 58 && r.micReads <= 62, "read " + r.micReads + " times in an hour");
  assert.deepEqual(r.logs, ["[care] card held: meeting"]);
});

test("a title without the microphone is a meeting for an hour at most, and then cards and rest are as usual", async () => {
  const r = rig({ flags: { meeting: true, named: true } });
  await r.go(HOUR - 15 * SEC);
  assert.equal(r.visits, 0);
  await r.go(MIN);
  assert.equal(r.kind(), "break");
  r.answer("break");
  await r.go(20 * MIN);
  await r.away(20 * MIN);
  r.back();
  await r.go(15 * SEC);
  assert.equal(r.kind(), "welcome", "20 minutes away were a rest");
  const cards = r.opens.length;
  while (r.now < START + 9 * HOUR) {
    await r.go(MIN);
    if (r.kind()) r.answer("break");
  }
  assert.ok(r.opens.length - cards >= 7, r.opens.length - cards + " cards in the rest of nine hours");

  // The same absence while the title still counts is no rest.
  const early = rig({ flags: { meeting: true, named: true } });
  await early.go(20 * MIN);
  await early.away(20 * MIN);
  early.back();
  await early.go(MIN);
  assert.equal(early.opens.length, 0);
});

test("a call that holds the microphone is a meeting for as long as it lasts, and for an hour after its last use", async () => {
  const r = rig({ flags: { meeting: true, named: true }, mic: true });
  await r.go(3 * HOUR);
  assert.equal(r.opens.length, 0);
  r.mic = false;
  await r.go(HOUR - MIN);
  assert.equal(r.opens.length, 0, "still listening");
  await r.go(3 * MIN);
  assert.equal(r.opens.length, 1);
});

test("push-to-talk beside a mistaken title holds the cards back for an hour, not for the day", async () => {
  const r = rig({ flags: { meeting: true, named: true } });
  await r.go(30 * MIN);
  r.mic = true;
  await r.go(MIN);
  r.mic = false;
  await r.go(HOUR - 2 * MIN);
  assert.equal(r.opens.length, 0);
  await r.go(5 * MIN);
  assert.equal(r.opens.length, 1);
  r.answer("break");
  await r.go(51 * MIN);
  assert.equal(r.opens.length, 2, "and they keep coming");
});

test("where the microphone cannot be read the title alone stands", async () => {
  const r = rig({ flags: { meeting: true, named: true }, mic: null });
  await r.go(4 * HOUR);
  assert.equal(r.opens.length, 0);
});

test("after its hour a title counts again once the microphone is used or the window is another", async () => {
  const spent = async () => {
    const r = await carded({ flags: { meeting: true, named: true } }, HOUR + 30 * SEC);
    r.answer("break");
    return r;
  };
  const used = await spent();
  used.mic = true;
  await used.go(2 * MIN);
  used.mic = false;
  await used.go(HOUR - MIN);
  assert.equal(used.opens.length, 1, "an hour from its last use");
  await used.go(3 * MIN);
  assert.equal(used.opens.length, 2);

  const other = await spent();
  other.meetingWindow = "w2";
  await other.go(HOUR - MIN);
  assert.equal(other.opens.length, 1, "an hour of its own");
  await other.go(2 * MIN);
  assert.equal(other.opens.length, 2);

  // The microphone of one call says nothing about the next window.
  const next = rig({ flags: { meeting: true, named: true }, mic: true });
  await next.go(30 * MIN);
  next.mic = false;
  next.meetingWindow = "w2";
  await next.go(HOUR + 2 * MIN);
  assert.equal(next.opens.length, 1);

  // Neither a window that was away for a moment nor a changed title starts the hour afresh.
  const same = await spent();
  same.flags.meeting = false;
  await same.go(3 * MIN);
  same.flags.meeting = true;
  await same.go(48 * MIN);
  assert.equal(same.opens.length, 2);
});

test("the clock ticks every 2 seconds only while a card waits for a pause in typing or is up", async () => {
  // The longest wait for the next tick within a minute, a visit left aside.
  const wait = async (r) => {
    let longest = 0;
    for (let passed = 0; passed < MIN; passed += SEC) {
      longest = Math.max(longest, ...[...r.timers.values()].map((timer) => timer.at - r.now).filter((ms) => ms <= 15 * SEC));
      await r.go(SEC);
    }
    return longest;
  };
  const typing = rig();
  typing.keyIdle = 0;
  assert.equal(await wait(typing), 15 * SEC, "nothing is due");
  await typing.go(50 * MIN);
  assert.equal(await wait(typing), 2 * SEC);
  typing.flags.dnd = true;
  await typing.go(2 * SEC);
  assert.ok(await wait(typing) > 13 * SEC, "held by a quiet word");
  typing.flags.dnd = false;
  await typing.go(15 * SEC);
  typing.nextMeeting = typing.now + 3 * MIN;
  await typing.go(2 * SEC);
  assert.ok(await wait(typing) > 13 * SEC, "a meeting is near");

  const up = await carded();
  assert.ok(await wait(up) <= 2 * SEC);

  const call = rig({ mic: true });
  await call.go(51 * MIN);
  assert.ok(await wait(call) > 13 * SEC, "held by the microphone");
  call.keyIdle = 0;
  const reads = call.micReads;
  await call.go(15 * SEC);
  assert.ok(await wait(call) > 13 * SEC, "also while the owner types");
  assert.ok(call.micReads - reads <= 2);
  call.mic = false;
  await call.go(MIN + 15 * SEC);
  assert.equal(await wait(call), 2 * SEC, "the call is over");
});

// Care and the calendar on one clock and one host, joined as main.js joins them.
async function withCalendar(meetingAt) {
  let agenda = null;
  const r = rig({ start: false, change: (deps) => {
    deps.nextMeetingAt = () => agenda.nextStart();
    const stamp = ":" + new Date(meetingAt).toISOString().replace(/[-:]|\.\d{3}/g, "");
    const feed = calendar([vevent({ uid: "a", start: stamp, extra: ["CONFERENCE;VALUE=URI:https://meeting.zoho.in/meeting/abc"] })]);
    agenda = createCalendar({
      ...deps,
      link: { get: () => "https://calendar.zoho.in/ical/x", describe: () => ({ host: "calendar.zoho.in", tail: "x" }) },
      fetch: async () => ({ ok: true, status: 200, body: [Buffer.from(feed)] }),
      setInterval: (fn, ms) => { const again = () => { deps.setTimeout(again, ms); fn(); }; return deps.setTimeout(again, ms); },
      clearInterval: () => {},
      visitPet: () => { r.domain.yieldCard(); return 0; },
      returnPet: () => {},
      yieldCare: () => r.domain.yieldCard(),
      setMood: () => {},
      shell: { openExternal: async () => {} },
    });
  } });
  await agenda.start();
  r.domain.start();
  r.agenda = agenda;
  return r;
}

test("with the real calendar, Join or Dismiss does not let a break card in before five minutes after the start", async () => {
  for (const act of [
    (r) => r.agenda.handlers.join({ key: r.agenda.handlers.getState().card[0].key }),
    (r) => r.agenda.handlers.dismiss(),
  ]) {
    const start = START + 54 * MIN;
    const r = await withCalendar(start);
    await r.go(53 * MIN + 15 * SEC);
    assert.deepEqual(r.opens, ["meeting"]);
    await act(r);
    assert.equal(r.open.size, 0);
    await r.go(start + 5 * MIN - r.now - SEC);
    assert.deepEqual(r.opens, ["meeting"]);
    await r.go(20 * SEC);
    assert.deepEqual(r.opens, ["meeting", "care"]);
    assert.equal(r.kind(), "break");
  }
});

test("back from a locked or sleeping PC: a welcome at once", async () => {
  const locked = rig();
  await locked.go(20 * MIN);
  locked.lockState = "locked";
  await locked.power1("lock-screen");
  await locked.go(10 * MIN);
  locked.lockState = "active";
  await locked.power1("unlock-screen");
  assert.equal(locked.kind(), "welcome");

  const asleep = rig();
  await asleep.go(20 * MIN);
  await asleep.power1("suspend");
  asleep.now += HOUR;
  await asleep.power1("resume");
  assert.equal(asleep.kind(), "welcome");

  // Waking to the lock screen.
  const both = rig();
  await both.go(20 * MIN);
  await both.power1("suspend");
  both.now += HOUR;
  both.lockState = "locked";
  await both.power1("resume");
  assert.equal(both.kind(), null);
  both.lockState = "active";
  await both.power1("unlock-screen");
  assert.equal(both.kind(), "welcome");
});

test("where the lock state cannot be read the lock events stand in", async () => {
  const r = rig();
  r.lockState = "unknown";
  await r.go(20 * MIN);
  await r.power1("lock-screen");
  await r.go(10 * MIN);
  assert.equal(r.kind(), null);
  await r.power1("unlock-screen");
  assert.equal(r.kind(), "welcome");
});

test("a new run starts at zero, and its first input is no welcome", async () => {
  const r = rig({ start: false });
  r.idle = 20 * MIN;
  r.domain.start();
  await r.go(MIN);
  r.back();
  await r.go(49 * MIN);
  assert.deepEqual([r.opens.length, r.waves], [0, 0]);
});

test("dispose ends the timers, the listeners, the rings, the tired pet and the card", async () => {
  const r = await tiredRig();
  r.call("startFocus", { minutes: 25 });
  r.domain.dispose();
  assert.equal(r.timers.size, 0);
  assert.deepEqual([r.tired, r.still, r.rings.focus], [[true, false], [true, false], null]);
  assert.deepEqual([r.power, r.keys, r.onClosed], [{}, {}, null]);

  const up = await carded();
  up.domain.dispose();
  assert.deepEqual([up.timers.size, up.open.size, up.returns], [0, 0, 1]);
  const resting = await carded();
  resting.answer("break");
  resting.domain.dispose();
  assert.equal(resting.rings.care, null);
  const coming = rig();
  await coming.go(50 * MIN);
  coming.domain.dispose();
  await coming.go(MIN);
  assert.deepEqual([coming.opens.length, coming.returns, coming.timers.size], [0, 1, 0]);
  rig({ start: false }).domain.dispose();
});

test("the log names kinds and quiet words only, never a number", async () => {
  const r = await tiredRig({ prefs: { nyxCareWater: true, nyxCareLate: true } });
  r.flags.fullscreen = true;
  await r.away(10 * MIN);
  r.back();
  await r.go(MIN);
  r.flags.fullscreen = false;
  await r.go(MIN);
  assert.ok(r.logs.length >= 4);
  for (const line of r.logs) assert.match(line, /^\[care\] (card shown: (break|welcome)|card held: full screen)$/);
  noDigits(r);
});

test("a hook that is missing or fails stops nothing, and its message is not logged", async () => {
  const r = await carded({ change: (deps) => {
    for (const name of ["powerMonitor", "settingsController", "nextMeetingAt", "themeId", "ring", "setPetStill", "broadcast"]) delete deps[name];
    deps.visitPet = () => { throw new Error("gone at 10:42"); };
  } });
  assert.deepEqual(r.logs, ["[care] visitPet failed", "[care] card shown: break"]);
  r.call("startFocus", { minutes: 25 });
  r.domain.dispose();
});

test("with the real rings a meeting covers the focus ring, which comes back after it", async () => {
  const sent = [];
  const r = rig();
  const rings = createRings({ send: (info) => { sent.push(info); }, now: () => r.now });
  r.call("startFocus", { minutes: 25 });
  rings.set("focus", r.rings.focus);
  rings.set("calendar", { start: r.now + 5 * MIN, lead: 5 * MIN });
  await r.go(MIN);
  rings.set("focus", r.rings.focus);
  rings.set("calendar", null);
  assert.deepEqual(sent.at(-1), { start: START + 25 * MIN, lead: 25 * MIN, plain: true });
});
