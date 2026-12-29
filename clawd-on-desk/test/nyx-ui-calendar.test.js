"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../src/nyx-ui-calendar");
const { calendar, vevent } = require("./helpers/calendar-fixture");

const URL_OK = "https://calendar.zoho.in/ical/0123456789abcdef0123456789abcdef";
const JOIN = "https://meeting.zoho.in/meeting/abc?x=1";
const MIN = 60000;
const START = Date.parse("2026-12-23T10:00:00Z");

const stamp = (ms) => ":" + new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, "");
const meeting = (uid, start, extra = ["CONFERENCE;VALUE=URI:" + JOIN]) => vevent({ uid, start: stamp(start), summary: "Secret client " + uid, extra });

function rig({ events = [meeting("a", START)], at = START - 20 * MIN, saved = URL_OK, flags = {} } = {}) {
  const r = { now: at, events, status: 200, opened: [], toasts: [], visits: 0, returns: 0, spoken: [], ring: null, pushes: [], logs: [], fetches: 0, open: false, closed: null, flags };
  let link = saved;
  r.domain = create(r.deps = {
    link: {
      get: () => link,
      set: (value) => { link = value; },
      clear: () => { link = null; },
      describe: () => (link ? { host: "calendar.zoho.in", tail: link.slice(-4) } : null),
    },
    fetch: async (url, options) => {
      r.fetches += 1;
      assert.equal(options.redirect, "error");
      if (r.status === "offline") throw new Error("getaddrinfo failed for " + url);
      return new Response(typeof r.body === "string" ? r.body : calendar(r.events), { status: r.status });
    },
    now: () => r.now,
    setInterval: (fn) => { r.tick = fn; return 1; },
    clearInterval: () => {},
    notify: (text, opts) => r.toasts.push({ text, ...opts }),
    countdown: (value) => { r.ring = value; },
    visitPet: () => { r.visits += 1; return r.flags.travel || 0; },
    returnPet: () => { r.returns += 1; },
    isInMeeting: () => !!flags.meeting,
    isFullscreen: () => !!flags.fullscreen,
    getPrefs: () => ({ nyxMeetingVoice: !!flags.voice }),
    speech: { speak: async ({ text }) => r.spoken.push(text), stop: () => {} },
    setTimeout: (fn) => { r.arrive = fn; },
    setMood: () => {},
    shell: { openExternal: async (url) => r.opened.push(url) },
    host: {
      open: () => { r.open = true; },
      close: (id) => { if (id !== "meeting") return; r.open = false; if (r.closed) r.closed("meeting"); },
      isOpen: (id) => id === "meeting" && r.open,
      onSurfaceClosed: (fn) => { r.closed = fn; return () => {}; },
    },
    broadcast: (domain, event, data) => r.pushes.push(data),
    isDnd: () => !!flags.dnd,
    isPetHidden: () => !!flags.hidden,
    isQuiet: () => !!flags.quiet,
    log: (...args) => r.logs.push(args.join(" ")),
  });
  r.call = (name, payload) => r.domain.handlers[name](payload);
  r.to = async (ms) => { r.now = ms; await r.tick(); };
  return r;
}

async function started(options) {
  const r = rig(options);
  await r.domain.start();
  return r;
}

test("five minutes before, only the ring starts; one minute before the pet comes over with the card", async () => {
  const r = await started();
  assert.equal(r.ring, null);
  await r.to(START - 5 * MIN);
  assert.deepEqual(r.ring, { start: START, lead: 5 * MIN });
  assert.equal(r.open, false);
  assert.equal(r.visits, 0);
  await r.to(START - MIN);
  await r.to(START - MIN + 15000);
  assert.equal(r.open, true);
  assert.equal(r.visits, 1);
  assert.deepEqual(r.toasts, [], "no Windows notification while the pet can reach the owner");
  assert.deepEqual(r.call("getState").card.map((m) => [m.start, m.joinable]), [[START, true]]);
  assert.ok(!JSON.stringify(r.pushes).includes(JOIN), "no link reaches a window");
  assert.ok(!JSON.stringify(r.ring).includes("Secret"), "the ring carries no name");
});

test("the card opens only once the pet has arrived", async () => {
  const r = await started({ at: START - MIN, flags: { travel: 700 } });
  assert.equal(r.open, false);
  assert.equal(r.call("getState").card.length, 1);
  r.arrive();
  assert.equal(r.open, true);
});

test("the start is spoken once, with no name, only when the setting is on and it was not joined", async () => {
  const off = await started({ at: START - MIN });
  await off.to(START);
  assert.deepEqual(off.spoken, []);
  const on = await started({ at: START - MIN, flags: { voice: true } });
  await on.to(START);
  await on.to(START + 15000);
  assert.deepEqual(on.spoken, ["Your next meeting is starting."]);
  const joined = await started({ at: START - MIN, flags: { voice: true } });
  await joined.call("join", { key: joined.call("getState").card[0].key });
  await joined.to(START);
  assert.deepEqual(joined.spoken, []);
});

test("Join opens the meeting's own link, closes the card, ends the ring and sends the pet home", async () => {
  const r = await started({ at: START - MIN });
  const [card] = r.call("getState").card;
  const returns = r.returns;
  assert.deepEqual(await r.call("join", { key: card.key }), { ok: true });
  assert.deepEqual(r.opened, [JOIN]);
  assert.equal(r.open, false);
  assert.equal(r.ring, null);
  assert.ok(r.returns > returns);
  assert.equal((await r.call("join", { key: "nope" })).ok, false);
});

test("dismissing, or closing the card window, ends the reminder", async () => {
  for (const end of [(r) => r.call("dismiss"), (r) => { r.open = false; r.closed("meeting"); }]) {
    const r = await started({ at: START - MIN, flags: { voice: true } });
    end(r);
    await r.to(START);
    assert.equal(r.open, false);
    assert.equal(r.ring, null);
    assert.deepEqual(r.spoken, []);
  }
});

test("Remind me at start closes the card and raises it again at the start", async () => {
  const r = await started({ at: START - MIN });
  r.call("snooze");
  assert.equal(r.open, false);
  assert.ok(r.ring, "the ring stays");
  await r.to(START - 30000);
  assert.equal(r.open, false);
  await r.to(START);
  assert.equal(r.open, true);
  assert.equal(r.visits, 2);
});

test("the card and ring end five minutes after the start, and a late discovery still reminds until then", async () => {
  const r = await started({ at: START + 2 * MIN });
  assert.equal(r.open, true);
  await r.to(START + 5 * MIN);
  assert.equal(r.open, false);
  assert.equal(r.ring, null);
  const late = await started({ at: START + 6 * MIN });
  assert.equal(late.open, false);
});

test("meetings due together share one card", async () => {
  const r = await started({ events: [meeting("a", START), meeting("b", START, [])], at: START - MIN });
  assert.equal(r.visits, 1);
  assert.deepEqual(r.call("getState").card.map((m) => m.joinable), [true, false]);
});

test("in a call, while recording or on Do Not Disturb only the ring shows, and the card follows when that ends", async () => {
  for (const name of ["meeting", "quiet", "dnd"]) {
    const flags = { [name]: true, voice: true };
    const r = await started({ at: START - MIN, flags });
    await r.to(START);
    assert.ok(r.ring);
    assert.deepEqual([r.open, r.visits, r.toasts.length, r.spoken.length], [false, 0, 0, 0], name);
    flags[name] = false;
    await r.to(START + MIN);
    assert.equal(r.open, true);
  }
});

test("a hidden pet or a full-screen app holds the card and shows it when the pet is back, unless the meeting is over", async () => {
  for (const name of ["hidden", "fullscreen"]) {
    const long = vevent({ uid: "a", start: stamp(START), end: stamp(START + 30 * MIN), summary: "Secret client a" });
    const flags = { [name]: true };
    const r = await started({ at: START - MIN, flags, events: [long] });
    await r.to(START + 10 * MIN);
    assert.deepEqual([r.open, r.visits, r.toasts.length], [false, 0, 0], name);
    flags[name] = false;
    await r.to(START + 20 * MIN);
    assert.equal(r.open, true, name);

    const late = { [name]: true };
    const over = await started({ at: START - MIN, flags: late, events: [long] });
    late[name] = false;
    await over.to(START + 31 * MIN);
    assert.equal(over.open, false, name + " after the end");
  }
});

test("a moved meeting reminds again at its new time, and a cancelled one leaves the card", async () => {
  const r = await started({ at: START - MIN });
  r.events = [meeting("a", START + 60 * MIN)];
  await r.call("checkNow");
  assert.equal(r.open, false);
  await r.to(START + 59 * MIN);
  assert.equal(r.open, true);
  r.events = [];
  await r.call("checkNow");
  assert.equal(r.open, false);
  assert.equal(r.call("getState").next, null);
});

test("the list is refreshed every five minutes and kept when a check fails", async () => {
  const r = await started();
  await r.to(r.now + 4 * MIN);
  assert.equal(r.fetches, 1);
  r.status = "offline";
  await r.to(START - MIN);
  assert.equal(r.fetches, 2);
  assert.equal(r.open, true, "the meeting found earlier still reminds");
  assert.match(r.call("getState").error, /reach Zoho/);
  for (const [status, words] of [[404, /did not accept/], [500, /reach Zoho/]]) {
    r.status = status;
    assert.match((await r.call("checkNow")).error, words);
  }
  r.status = 200;
  r.body = "<html>";
  assert.match((await r.call("checkNow")).error, /not return a calendar/);
  assert.ok(!r.logs.join("\n").includes("0123456789"), "the link is never logged");
  assert.ok(!r.logs.join("\n").includes("Secret client"), "titles are never logged");
});

test("connecting saves only a link that works; removing forgets everything", async () => {
  const r = await started({ saved: null });
  assert.equal(r.fetches, 0);
  assert.equal(r.call("getState").connected, false);
  assert.equal((await r.call("connect", { url: "https://example.com/x" })).ok, false);
  assert.equal(r.fetches, 0);
  r.status = 404;
  assert.equal((await r.call("connect", { url: URL_OK })).ok, false);
  assert.equal(r.call("getState").connected, false);
  r.status = 200;
  assert.deepEqual(await r.call("connect", { url: URL_OK }), { ok: true });
  const state = r.call("getState");
  assert.equal(state.connected, true);
  assert.equal(state.tail, "cdef");
  assert.equal(state.next.start, START);
  assert.ok(!JSON.stringify(state).includes("0123456789abcdef0123"));
  r.call("disconnect");
  assert.deepEqual(
    { ...r.call("getState") },
    { connected: false, host: null, tail: null, checkedAt: null, error: null, next: null, card: [] },
  );
});

test("nextStart is the next start, joined, dismissed or not, until five minutes after it", async () => {
  for (const end of [(r) => r.call("join", { key: r.call("getState").card[0].key }), (r) => r.call("dismiss"), () => {}]) {
    const r = await started({ events: [meeting("b", START + 60 * MIN), meeting("a", START)] });
    assert.equal(r.domain.nextStart(), START);
    await r.to(START - MIN);
    await end(r);
    assert.equal(r.domain.nextStart(), START);
    r.now = START + 5 * MIN - 1;
    assert.equal(r.domain.nextStart(), START);
    r.now = START + 5 * MIN;
    assert.equal(r.domain.nextStart(), START + 60 * MIN);
  }
  const allDay = vevent({ uid: "d", start: "VALUE=DATE:20261223", summary: "Holiday" });
  const cancelled = meeting("c", START, ["STATUS:CANCELLED"]);
  const r = await started({ events: [allDay, cancelled, meeting("b", START + 60 * MIN)] });
  assert.equal(r.domain.nextStart(), START + 60 * MIN, "not an all-day or a cancelled one");
  r.events = [];
  await r.call("checkNow");
  assert.equal(r.domain.nextStart(), null);
});

test("a care card gives way before the meeting card opens, after the pet was called", async () => {
  const order = [];
  const r = rig({ at: START - MIN, flags: { travel: 700 } });
  r.deps.yieldCare = () => { order.push(["yield", r.open, r.visits]); };
  await r.domain.start();
  assert.deepEqual(order, [], "the pet is still on its way");
  r.arrive();
  assert.deepEqual(order, [["yield", false, 1]]);
  assert.equal(r.open, true);
  await r.to(r.now + 15000);
  assert.equal(order.length, 1);
});
