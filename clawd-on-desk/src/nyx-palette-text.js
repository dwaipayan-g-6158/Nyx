"use strict";

// Text helpers for the palette's native actions (plan A3 Task 9): a small parser for
// the due time in "Create reminder" input, and the prompt for "Explain screen selection".

const MINUTE = 60000;
const UNIT_MS = { minute: MINUTE, hour: 60 * MINUTE, day: 24 * 60 * MINUTE };
const SNIP_MAX_CHARS = 3000;

const LEADING = /^\s*remind\s+me\s+(?:to\s+)?/i;
const RELATIVE = /\bin\s+(\d{1,4})\s*(minutes?|mins?|hours?|hrs?|days?)\b/i;
const CLOCK = /\b(today|tomorrow)\s+at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i;

function unitOf(word) {
  const w = word.toLowerCase();
  if (w.startsWith("h")) return "hour";
  if (w.startsWith("d")) return "day";
  return "minute";
}

// "9pm" -> 21, "12am" -> 0, "14:30" -> 14; null when the hour or minute is out of range.
function clockTime(hourText, minuteText, meridiem) {
  const hour = Number(hourText);
  const minute = minuteText === undefined ? 0 : Number(minuteText);
  if (minute > 59) return null;
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    return { hour: (hour % 12) + (meridiem.toLowerCase() === "pm" ? 12 : 0), minute };
  }
  return hour > 23 ? null : { hour, minute };
}

const without = (text, match) => (text.slice(0, match.index) + " " + text.slice(match.index + match[0].length)).replace(/\s+/g, " ").trim();

// Reads a due time out of free text: "in N minutes|hours|days" or "today|tomorrow at H[:MM][am|pm]".
// The time phrase is cut out of the text (unless nothing else would be left); a leading
// "remind me to" is always dropped. A time that is not after now is not a due time: the
// phrase stays in the text and due is null.
function parseDue(input, now) {
  const typed = (typeof input === "string" ? input : "").replace(LEADING, "").trim();
  if (!typed) return { text: "", due: null };

  const relative = RELATIVE.exec(typed);
  if (relative) {
    const due = now + Number(relative[1]) * UNIT_MS[unitOf(relative[2])];
    if (due > now) return { text: without(typed, relative) || typed, due };
    return { text: typed, due: null };
  }

  const clock = CLOCK.exec(typed);
  if (clock) {
    const time = clockTime(clock[2], clock[3], clock[4]);
    if (time) {
      const day = new Date(now);
      if (clock[1].toLowerCase() === "tomorrow") day.setDate(day.getDate() + 1);
      day.setHours(time.hour, time.minute, 0, 0);
      const due = day.getTime();
      if (due > now) return { text: without(typed, clock) || typed, due };
    }
  }
  return { text: typed, due: null };
}

// The question sent to the chat for text read from a copied screen area. The model is small,
// so the text is cut at 3,000 characters and the cut is said out loud.
function buildSnipPrompt(ocr) {
  const text = typeof ocr === "string" ? ocr.trim() : "";
  const body = text.slice(0, SNIP_MAX_CHARS);
  return "Explain this text from my screen. Say what it means and what to do about it, in a few short sentences.\n\n"
    + body + (text.length > SNIP_MAX_CHARS ? "\n[truncated]" : "");
}

module.exports = { parseDue, buildSnipPrompt };
