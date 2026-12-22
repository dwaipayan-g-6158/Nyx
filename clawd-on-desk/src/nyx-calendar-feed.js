"use strict";

// Reads a calendar feed into the meetings of a time range. Pure: no I/O, no timers.
// A long-used calendar is several megabytes of past events, so the text is cut down to the events
// that can matter (repeating, moved, or starting near the range) before ical.js parses it.
// Everything in the feed is written by whoever sent the invitation: links are opened only when
// isJoinUrl accepts them.

const ICAL = require("ical.js");

const PAD = 2 * 86400000; // wider than any time-zone offset
const TITLE_MAX = 120;
const EXPAND_MAX = 20000;
const URL_IN_TEXT = /https:\/\/[^\s"'<>\\]+/g;

const ZOHO = /^(meeting|meet)\.(zoho\.(com|in|eu|jp|sa|com\.au|com\.cn)|zohocloud\.ca|zohocorp\.com)$/;
const JOIN_RULES = [
  [(h) => ZOHO.test(h), (p) => p.length > 1 && !/^\/(login|signin|accounts|help|support|static|meeting\/(login|dialin))\b/i.test(p)],
  [(h) => h === "teams.microsoft.com" || h === "teams.live.com", (p) => /^\/(l\/meetup-join|meet)\//.test(p)],
  [(h) => h === "zoom.us" || h.endsWith(".zoom.us"), (p) => /^\/(j|my|w|s)\//.test(p)],
  [(h) => h === "meet.google.com", (p) => /^\/([a-z]{3}-[a-z]{4}-[a-z]{3}$|lookup\/)/.test(p)],
  [(h) => h.endsWith(".webex.com"), (p) => /(\/meet\/|\/join\/|j\.php)/.test(p)],
];

function isJoinUrl(value) {
  let url;
  try { url = new URL(value); } catch { return false; }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  return JOIN_RULES.some(([host, page]) => host(url.hostname) && page(url.pathname));
}

// The dedicated field first, free text last.
function pickJoinUrl({ conference, url, location, description } = {}) {
  for (const field of [conference, url, location, description]) {
    for (const found of String(field || "").match(URL_IN_TEXT) || []) {
      const link = found.replace(/&amp;/g, "&").replace(/[.,;:)\]}]+$/, "");
      if (isJoinUrl(link)) return link;
    }
  }
  return null;
}

function blocks(text, name) {
  const out = [];
  const open = "\nBEGIN:" + name;
  const close = "\nEND:" + name;
  for (let at = text.indexOf(open); at !== -1; at = text.indexOf(open, at + 1)) {
    const end = text.indexOf(close, at);
    if (end === -1) break;
    out.push(text.slice(at + 1, end + close.length));
    at = end;
  }
  return out;
}

const stamp = (ms) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, "");

function worthParsing(block, first, last) {
  if (/\n(RRULE|RDATE|RECURRENCE-ID)[;:]/.test(block)) return true;
  const start = /\nDTSTART[^:\n]*:(\d{8})/.exec(block);
  return !!start && start[1] >= first && start[1] <= last;
}

function meetingOf(event, start, end) {
  const text = (name) => String(event.getFirstPropertyValue(name) || "");
  const title = text("summary").replace(/\s+/g, " ").trim().slice(0, TITLE_MAX) || "Meeting";
  const joinUrl = pickJoinUrl({ conference: text("conference"), url: text("url"), location: text("location"), description: text("description") });
  return { key: text("uid") + "@" + start, title, start, end, joinUrl };
}

const cancelled = (event) => String(event.getFirstPropertyValue("status") || "").toUpperCase() === "CANCELLED";

function durationOf(event) {
  const start = event.getFirstPropertyValue("dtstart");
  const end = event.getFirstPropertyValue("dtend");
  return start && end ? Math.max(0, end.toJSDate() - start.toJSDate()) : 0;
}

// Meetings starting in [from, to], by start time. All-day and cancelled events are left out.
function parseFeed(source, { from, to, onSkipped } = {}) {
  if (typeof source !== "string" || !/^\uFEFF?BEGIN:VCALENDAR/.test(source)) throw new Error("That is not a calendar");
  const text = source.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "");
  const first = stamp(from - PAD);
  const last = stamp(to + PAD);
  const kept = blocks(text, "VEVENT").filter((block) => worthParsing(block, first, last));
  // Each event is read on its own, so one that ical.js cannot read costs only itself.
  let skipped = 0;
  const read = (parts) => {
    try {
      const text = ["BEGIN:VCALENDAR", "VERSION:2.0", ...parts, "END:VCALENDAR"].join("\n").replace(/\n/g, "\r\n");
      return new ICAL.Component(ICAL.parse(text));
    } catch {
      skipped += 1;
      return null;
    }
  };
  const zones = blocks(text, "VTIMEZONE").filter((zone) => read([zone]));
  const events = [];
  for (const block of kept) {
    const component = read([...zones, block]);
    if (component) events.push(component.getFirstSubcomponent("vevent"));
  }
  const found = new Map();
  const add = (event, start, end) => {
    if (start < from || start > to || cancelled(event)) return;
    const meeting = meetingOf(event, start, end);
    if (!found.has(meeting.key)) found.set(meeting.key, meeting);
  };
  // The occurrences that have an event of their own (moved, changed or cancelled), per series.
  const overridden = new Set();
  for (const event of events) {
    try {
      const id = event.getFirstPropertyValue("recurrence-id");
      if (id) overridden.add(event.getFirstPropertyValue("uid") + "@" + id.toJSDate().getTime());
    } catch {
      // Counted below, when the event itself fails to read.
    }
  }

  for (const event of events) {
    try {
      const dtstart = event.getFirstPropertyValue("dtstart");
      if (!dtstart || dtstart.isDate) continue;
      const length = durationOf(event);
      const repeats = !event.hasProperty("recurrence-id") && (event.hasProperty("rrule") || event.hasProperty("rdate"));
      if (!repeats) {
        const start = dtstart.toJSDate().getTime();
        add(event, start, start + length);
        continue;
      }
      const uid = event.getFirstPropertyValue("uid");
      const expansion = new ICAL.RecurExpansion({ component: event, dtstart });
      for (let i = 0; i < EXPAND_MAX; i += 1) {
        const next = expansion.next();
        if (!next) break;
        const start = next.toJSDate().getTime();
        if (start > to) break;
        if (!overridden.has(uid + "@" + start)) add(event, start, start + length);
      }
    } catch {
      skipped += 1;
    }
  }
  if (skipped && typeof onSkipped === "function") onSkipped(skipped);
  return [...found.values()].sort((a, b) => a.start - b.start);
}

module.exports = { parseFeed, pickJoinUrl, isJoinUrl };
