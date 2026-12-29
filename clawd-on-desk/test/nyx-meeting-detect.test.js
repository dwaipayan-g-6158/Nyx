"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { matchMeeting, create } = require("../src/nyx-meeting-detect");
const FIXTURES = require("./fixtures/meeting-windows.json");

test("matchMeeting classifies every fixture", () => {
  assert.ok(FIXTURES.some((f) => f.expect === null), "needs negative fixtures");
  for (const f of FIXTURES) assert.deepEqual(matchMeeting({ exe: f.exe, title: f.title }), f.expect, f.note);
});

test("matchMeeting is case-insensitive on exe and tolerates junk", () => {
  assert.deepEqual(matchMeeting({ exe: "MS-TEAMS.EXE", title: "Q3 pricing review | Microsoft Teams" }), { app: "teams" });
  assert.equal(matchMeeting({ exe: "", title: "" }), null);
  assert.equal(matchMeeting({}), null);
  assert.equal(matchMeeting(null), null);
});

function harness() {
  let t = 0;
  const win = { fg: null, alive: new Map() };
  const events = [];
  const probe = {
    foreground: () => win.fg,
    inspect: (h) => ({ alive: win.alive.has(h.id), title: win.alive.get(h.id) || "" }),
  };
  const det = create({
    probe, now: () => t, endGraceMs: 20000,
    onMeeting: (m) => events.push(["meeting", m.app, m.id]),
    onEnded: (m) => events.push(["ended", m.id, m.reason]),
    setInterval: () => { throw new Error("create must not start a timer"); },
  });
  const show = (id, exe, title) => { const h = { id }; win.fg = { handle: h, id, exe, title }; win.alive.set(id, title); };
  return { det, win, events, show, advance: (ms) => { t += ms; } };
}

test("detector offers once per meeting window and reports its end", () => {
  const h = harness();
  h.show("1", "ms-teams.exe", "Chat | Priya | Microsoft Teams");
  h.det.tick();
  assert.deepEqual(h.events, []);
  h.show("2", "ms-teams.exe", "Q3 pricing review | Microsoft Teams");
  h.det.tick(); h.det.tick();
  assert.deepEqual(h.events, [["meeting", "teams", "2"]]);
  h.win.fg = { handle: { id: "9" }, id: "9", exe: "code.exe", title: "main.js" };
  h.det.tick();
  assert.equal(h.det.current().id, "2", "switching apps does not end the meeting");
  h.win.alive.delete("2");
  h.det.tick();
  assert.equal(h.events.length, 1, "grace period");
  h.advance(20001); h.det.tick();
  assert.deepEqual(h.events.at(-1), ["ended", "2", "closed"]);
  assert.equal(h.det.current(), null);
});

test("a window that comes back within the grace period keeps the meeting", () => {
  const h = harness();
  h.show("2", "ms-teams.exe", "Q3 pricing review | Microsoft Teams");
  h.det.tick();
  h.win.alive.delete("2");
  h.det.tick();
  h.advance(10000);
  h.win.alive.set("2", "Sharing | Microsoft Teams");
  h.det.tick();
  h.advance(15000); h.det.tick();
  assert.equal(h.det.current().id, "2");
  assert.equal(h.events.filter((e) => e[0] === "ended").length, 0);
});

test("a forgotten meeting is not offered again", () => {
  const h = harness();
  h.show("2", "ms-teams.exe", "Q3 pricing review | Microsoft Teams");
  h.det.tick(); h.det.forget("2"); h.det.tick();
  assert.equal(h.events.filter((e) => e[0] === "meeting").length, 1);
});

test("start runs one timer and stop clears it", () => {
  const timers = [];
  const det = create({
    probe: { foreground: () => null, inspect: () => ({ alive: false, title: "" }) },
    onMeeting() {}, onEnded() {},
    setInterval: (f, ms) => { timers.push({ f, ms }); return timers.length; },
    clearInterval: (id) => { timers[id - 1].cleared = true; },
  });
  det.start(); det.start();
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 3000);
  det.stop();
  assert.equal(timers[0].cleared, true);
});

test("a probe that throws does not break the tick", () => {
  const det = create({ probe: { foreground: () => { throw new Error("ffi"); }, inspect: () => ({ alive: false, title: "" }) }, onMeeting() {}, onEnded() {} });
  assert.doesNotThrow(() => det.tick());
});

test("a browser meeting tab that was left stops counting as a meeting; a Teams window keeps counting", () => {
  for (const [exe, title, after] of [["msedge.exe", "Zoho Meeting - Weekly sync", false], ["ms-teams.exe", "Q3 review | Microsoft Teams", true]]) {
    let t = 0;
    let shown = title;
    const det = create({ now: () => t, onMeeting: () => {}, onEnded: () => {}, probe: {
      foreground: () => ({ id: "1", handle: 1, exe, title: shown }),
      inspect: () => ({ alive: true, title: shown }),
    } });
    det.tick();
    assert.equal(det.inMeeting(), true);
    shown = "Inbox - Mail";
    t += 60000; det.tick();
    assert.equal(det.inMeeting(), true, "a short look elsewhere");
    t += 120000; det.tick();
    assert.equal(det.inMeeting(), after, exe);
    shown = title; t += 3000; det.tick();
    assert.equal(det.inMeeting(), true, "back on the meeting");
  }
});

test("named() drops a Teams meeting 2 minutes after its title stops saying so, while inMeeting() stays", () => {
  const h = harness();
  assert.equal(h.det.named(), false, "no meeting yet");
  h.show("2", "ms-teams.exe", "Q3 pricing review | Microsoft Teams");
  h.det.tick();
  assert.equal(h.det.named(), true);
  h.win.alive.set("2", "Chat | Microsoft Teams");
  h.advance(120000); h.det.tick();
  assert.equal(h.det.named(), true);
  h.advance(1); h.det.tick();
  assert.equal(h.det.named(), false);
  assert.equal(h.det.inMeeting(), true);
  h.win.alive.set("2", "Q3 pricing review | Microsoft Teams");
  h.det.tick();
  assert.equal(h.det.named(), true, "back on the meeting");
});

test("named() is false for a Teams title that begins with a view, which is still offered as a meeting", () => {
  for (const title of ["Activity | Priya | Microsoft Teams", "Calendar | Calendar | Microsoft Teams", "CALLS | Priya | Microsoft Teams"]) {
    const h = harness();
    h.show("2", "ms-teams.exe", title);
    h.det.tick();
    assert.deepEqual(h.events, [["meeting", "teams", "2"]], title);
    assert.deepEqual([h.det.inMeeting(), h.det.named()], [true, false], title);
    h.win.alive.set("2", "Calendar sync | Acme | Microsoft Teams");
    h.det.tick();
    assert.equal(h.det.named(), true, "a meeting whose name only begins like a view");
    h.win.alive.set("2", title);
    h.advance(120001); h.det.tick();
    assert.deepEqual([h.det.inMeeting(), h.det.named()], [true, false], title);
  }
});
