"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { parseFeed, pickJoinUrl, isJoinUrl } = require("../src/nyx-calendar-feed");
const { calendar, vevent } = require("./helpers/calendar-fixture");

const at = (iso) => Date.parse(iso);
const day = { from: at("2026-12-23T00:00:00+05:30"), to: at("2026-12-25T00:00:00+05:30") };
const parse = (events, range = day) => parseFeed(calendar(events), range);
const starts = (list) => list.map((m) => new Date(m.start).toISOString());

test("a one-off meeting is read with its time zone, title, end and join link", () => {
  const [meeting, ...rest] = parse([vevent({
    uid: "a", start: "TZID=Asia/Kolkata:20261223T100000", end: "TZID=Asia/Kolkata:20261223T103000",
    summary: "Weekly\\, sync", extra: ["CONFERENCE;VALUE=URI:https://meeting.zoho.in/meeting/abc?x=1&y=2"],
  })]);
  assert.equal(rest.length, 0);
  assert.equal(meeting.start, at("2026-12-23T10:00:00+05:30"));
  assert.equal(meeting.end, at("2026-12-23T10:30:00+05:30"));
  assert.equal(meeting.title, "Weekly, sync");
  assert.equal(meeting.joinUrl, "https://meeting.zoho.in/meeting/abc?x=1&y=2");
  assert.equal(meeting.key, "a@" + meeting.start);
});

test("UTC times are read, and meetings outside the range, all-day events and cancelled ones are left out", () => {
  const list = parse([
    vevent({ uid: "utc", start: ":20261223T050000Z" }),
    vevent({ uid: "old", start: ":20260101T050000Z" }),
    vevent({ uid: "later", start: ":20270301T050000Z" }),
    vevent({ uid: "allday", start: "VALUE=DATE:20261223" }),
    vevent({ uid: "gone", start: ":20261223T060000Z", extra: ["STATUS:CANCELLED"] }),
  ]);
  assert.deepEqual(starts(list), ["2026-12-23T05:00:00.000Z"]);
});

test("a long-running weekly series is expanded inside the range, without its excluded day", () => {
  const list = parse([vevent({
    uid: "w", start: "TZID=Asia/Kolkata:20180409T100000", end: "TZID=Asia/Kolkata:20180409T101500",
    extra: ["RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,TU,WE,TH,FR", "EXDATE;TZID=Asia/Kolkata:20261224T100000"],
  })]);
  assert.deepEqual(starts(list), ["2026-12-23T04:30:00.000Z"]);
  assert.equal(list[0].end - list[0].start, 15 * 60 * 1000);
});

test("a monthly third-Tuesday series lands on the third Tuesday", () => {
  const list = parse(
    [vevent({ uid: "m", start: "TZID=Asia/Kolkata:20251216T150000", extra: ["RRULE:FREQ=MONTHLY;INTERVAL=1;BYDAY=TU;BYSETPOS=3"] })],
    { from: at("2027-01-01T00:00:00+05:30"), to: at("2027-02-01T00:00:00+05:30") },
  );
  assert.deepEqual(starts(list), ["2027-01-19T09:30:00.000Z"]);
});

const series = vevent({ uid: "s", start: "TZID=Asia/Kolkata:20261201T100000", extra: ["RRULE:FREQ=DAILY;INTERVAL=1"] });

test("a moved occurrence replaces the original, also when it moves out of or into the range", () => {
  const moved = (rid, to) => vevent({ uid: "s", start: "TZID=Asia/Kolkata:" + to, extra: ["RECURRENCE-ID;TZID=Asia/Kolkata:" + rid] });
  assert.deepEqual(starts(parse([series, moved("20261223T100000", "20261223T140000")])), [
    "2026-12-23T08:30:00.000Z", "2026-12-24T04:30:00.000Z",
  ]);
  assert.deepEqual(starts(parse([series, moved("20261223T100000", "20270110T100000")])), ["2026-12-24T04:30:00.000Z"]);
  assert.deepEqual(starts(parse([series, moved("20270110T100000", "20261223T160000")])), [
    "2026-12-23T04:30:00.000Z", "2026-12-23T10:30:00.000Z", "2026-12-24T04:30:00.000Z",
  ]);
});

test("a cancelled occurrence is dropped, and an override without its series still shows", () => {
  const cancelled = vevent({ uid: "s", start: "TZID=Asia/Kolkata:20261223T100000", extra: ["RECURRENCE-ID;TZID=Asia/Kolkata:20261223T100000", "STATUS:CANCELLED"] });
  assert.deepEqual(starts(parse([series, cancelled])), ["2026-12-24T04:30:00.000Z"]);
  const orphan = vevent({ uid: "o", start: ":20261223T050000Z", extra: ["RECURRENCE-ID:20261223T050000Z"] });
  assert.equal(parse([orphan]).length, 1);
});

test("folded lines, repeated UIDs and alarms do not break or double anything", () => {
  const folded = vevent({ uid: "f", start: ":20261223T050000Z", extra: ["DESCRIPTION:Join at https://meeting.zoho.com/meeting/ab\r\n c?k=1 today", "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-PT15M", "END:VALARM"] });
  const list = parse([folded, folded]);
  assert.equal(list.length, 1);
  assert.equal(list[0].joinUrl, "https://meeting.zoho.com/meeting/abc?k=1");
});

test("the dedicated field wins over text further down, and bad links are skipped", () => {
  assert.equal(pickJoinUrl({
    conference: "", url: "https://example.com/x", location: "Room 4",
    description: "Sign in https://meeting.zoho.com/login/join.jsp or https://teams.microsoft.com/l/meetup-join/19%3a/0?context=x.",
  }), "https://teams.microsoft.com/l/meetup-join/19%3a/0?context=x");
  assert.equal(pickJoinUrl({ conference: "https://meet.zoho.com/abc", description: "https://meeting.zoho.com/meeting/other" }), "https://meet.zoho.com/abc");
  assert.equal(pickJoinUrl({ description: "no link here" }), null);
});

test("only https meeting pages on known hosts may be opened", () => {
  for (const good of [
    "https://meeting.zohocorp.com/meeting/a?x=1", "https://meeting.zoho.eu/abc?x=1", "https://meet.zoho.in/abc",
    "https://us02web.zoom.us/j/123456", "https://meet.google.com/abc-defg-hij", "https://acme.webex.com/meet/someone",
    "https://teams.live.com/meet/123",
  ]) assert.equal(isJoinUrl(good), true, good);
  for (const bad of [
    "http://meet.zoho.com/abc", "https://meeting.zoho.com.evil.example/abc", "https://evil.example/meeting.zoho.com",
    "https://user@meet.zoho.com/abc", "https://meet.zoho.com:8443/abc", "https://meeting.zoho.com/login/x", "https://meeting.zoho.com/",
    "https://teams.microsoft.com/meetingOptions/?a=1", "https://www.webex.com/msteams?x=1", "file:///c:/x", "javascript:alert(1)", "",
  ]) assert.equal(isJoinUrl(bad), false, bad);
});

test("one unreadable event or time zone does not hide the rest", () => {
  const good = vevent({ uid: "g", start: "TZID=Asia/Kolkata:20261223T100000" });
  const bad = [
    vevent({ uid: "b1", start: ":20261223T050000Z", extra: ["this line has no colon"] }),
    vevent({ uid: "b2", start: ":20261223T050000Z", extra: ["RECURRENCE-ID:nonsense"] }),
    vevent({ uid: "b3", start: ":20261223T050000Z", extra: ["RRULE:FREQ=SOMETIMES"] }),
    "BEGIN:VTIMEZONE\r\nbroken\r\nEND:VTIMEZONE",
  ];
  let skipped = 0;
  const list = parseFeed(calendar([...bad, good]), { ...day, onSkipped: (n) => { skipped = n; } });
  assert.ok(list.some((m) => m.start === at("2026-12-23T10:00:00+05:30")), "the good meeting keeps its zone");
  assert.ok(skipped >= 2, "skipped " + skipped);
});

test("text that is not a calendar is refused", () => {
  assert.throws(() => parseFeed("<html>sign in</html>", day), /not a calendar/);
  assert.deepEqual(parseFeed(calendar([]), day), []);
});

test("a feed the size of a long-used calendar is read quickly", () => {
  const filler = "DESCRIPTION:" + "lorem ipsum ".repeat(100);
  const events = Array.from({ length: 4700 }, (_, i) => vevent({ uid: "n" + i, start: ":20230101T050000Z", extra: [filler] }));
  events.push(series);
  const text = calendar(events);
  assert.ok(text.length > 6_000_000);
  const began = performance.now();
  assert.equal(parseFeed(text, day).length, 2);
  const took = performance.now() - began;
  assert.ok(took < 500, "took " + Math.round(took) + " ms");
});
