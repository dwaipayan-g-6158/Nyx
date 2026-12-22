"use strict";

// Synthetic calendar text in the shape of a Zoho Calendar feed. Never put real feed text here.
const ZONE = [
  "BEGIN:VTIMEZONE", "TZID:Asia/Kolkata", "BEGIN:STANDARD", "DTSTART:19700101T000000",
  "TZOFFSETFROM:+0530", "TZOFFSETTO:+0530", "END:STANDARD", "END:VTIMEZONE",
];

// start and end are the part after the property name, e.g. ":20261223T050000Z" or "TZID=Asia/Kolkata:20261223T100000".
function vevent({ uid, start, end, summary = "Planning", extra = [] }) {
  const param = (name, value) => name + (value.startsWith(":") ? "" : ";") + value;
  return [
    "BEGIN:VEVENT", "UID:" + uid, param("DTSTART", start), ...(end ? [param("DTEND", end)] : []),
    "SUMMARY:" + summary, ...extra, "END:VEVENT",
  ].join("\r\n");
}

const calendar = (events) =>
  ["BEGIN:VCALENDAR", "PRODID:-//test//EN", "VERSION:2.0", ...ZONE, ...events, "END:VCALENDAR", ""].join("\r\n");

module.exports = { calendar, vevent };
