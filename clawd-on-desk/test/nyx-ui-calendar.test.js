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
  const r = { now: at, events, status: 200, opened: [], toasts: [], pushes: [], logs: [], fetches: 0, open: false, closed: null, flags };
  let link = saved;
  r.domain = create({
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
    setMood: () => {},
    shell: { openExternal: async (url) => r.opened.push(url) },
    host: {
      open: () => { r.open = true; },
      close: () => { r.open = false; if (r.closed) r.closed("meeting"); },
      isOpen: () => r.open,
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

test("a meeting raises one card and one notification five minutes before it starts", async () => {
  const r = await started();
  assert.equal(r.open, false);
  await r.to(START - 5 * MIN);
  await r.to(START - 4 * MIN);
  assert.equal(r.open, true);
  assert.equal(r.toasts.length, 1);
  assert.match(r.toasts[0].text, /Secret client a.*5 min/);
  assert.deepEqual(r.call("getState").card.map((m) => [m.start, m.joinable]), [[START, true]]);
  assert.ok(!JSON.stringify(r.pushes).includes(JOIN), "no link reaches a window");
});

test("Join opens the meeting's own link and closes the card", async () => {
  const r = await started({ at: START - MIN });
  const [card] = r.call("getState").card;
  assert.deepEqual(await r.call("join", { key: card.key }), { ok: true });
  assert.deepEqual(r.opened, [JOIN]);
  assert.equal(r.open, false);
  assert.equal((await r.call("join", { key: "nope" })).ok, false);
});

test("Remind me at start closes the card and raises it again at the start", async () => {
  const r = await started({ at: START - 4 * MIN });
  r.call("snooze");
  assert.equal(r.open, false);
  await r.to(START - MIN);
  assert.equal(r.toasts.length, 1);
  await r.to(START);
  assert.equal(r.open, true);
  assert.equal(r.toasts.length, 2);
  assert.match(r.toasts[1].text, /starting now/);
});

test("the card closes five minutes after the start, and a late discovery still reminds until then", async () => {
  const r = await started({ at: START + 2 * MIN });
  assert.equal(r.open, true);
  await r.to(START + 5 * MIN);
  assert.equal(r.open, false);
  const late = await started({ at: START + 6 * MIN });
  assert.equal(late.toasts.length, 0);
});

test("meetings due together share one card and one notification", async () => {
  const r = await started({ events: [meeting("a", START), meeting("b", START, [])], at: START - 5 * MIN });
  assert.equal(r.toasts.length, 1);
  assert.match(r.toasts[0].text, /2 meetings/);
  assert.deepEqual(r.call("getState").card.map((m) => m.joinable), [true, false]);
});

test("Do Not Disturb, a hidden pet and a recorded call keep the card away; clicking the notification opens it without joining", async () => {
  for (const flags of [{ dnd: true }, { hidden: true }, { quiet: true }]) {
    const r = await started({ at: START - 5 * MIN, flags });
    assert.equal(r.open, false);
    assert.equal(r.toasts[0].silent, !!flags.quiet);
    r.domain.openCard(r.toasts[0].ids);
    assert.equal(r.open, true);
    assert.deepEqual(r.opened, []);
  }
});

test("a moved meeting reminds again at its new time, and a cancelled one leaves the card", async () => {
  const r = await started({ at: START - 5 * MIN });
  r.events = [meeting("a", START + 60 * MIN)];
  await r.call("checkNow");
  assert.equal(r.open, false);
  await r.to(START + 55 * MIN);
  assert.equal(r.toasts.length, 2);
  r.events = [];
  await r.call("checkNow");
  assert.equal(r.open, false);
  assert.equal(r.call("getState").next, null);
});

test("the list is refreshed every fifteen minutes and kept when a check fails", async () => {
  const r = await started();
  await r.to(r.now + 14 * MIN);
  assert.equal(r.fetches, 1);
  r.status = "offline";
  await r.to(START - 5 * MIN);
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
