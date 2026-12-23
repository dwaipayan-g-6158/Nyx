"use strict";

// Text helpers for the palette's native actions (plan A3 Task 9): a small parser for
// the due time in "Create reminder" input, and the prompt for "Explain screen selection".

const MINUTE = 60000;
const UNIT_MS = { minute: MINUTE, hour: 60 * MINUTE, day: 24 * 60 * MINUTE };
const SNIP_MAX_CHARS = 3000;
const DEFAULT_TIME = Object.freeze({ hour: 9, minute: 0 });
const EVENING_TIME = Object.freeze({ hour: 20, minute: 0 });

const DAY_NAMES = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const DAY_WORD = DAY_NAMES.join("|");
const AT = "at\\s+(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)?\\b";

const LEADING = /^\s*remind\s+me\s+(?:to\s+)?/i;
// The amounts people write out. Anything else is typed in digits.
const WORDS = Object.freeze({
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  fifteen: 15, twenty: 20, thirty: 30, "forty-five": 45,
});
const RELATIVE = new RegExp("\\bin\\s+(half\\s+an?(?=\\s+hour)|\\d{1,4}|(?:" + Object.keys(WORDS).join("|") + ")(?=\\s))\\s*(minutes?|mins?|hours?|hrs?|days?)\\b", "i");
// "every day|weekday|week|month|<weekday>" counts anywhere, with an optional "at <time>".
const EVERY = new RegExp("\\bevery\\s+(day|weekday|week|month|" + DAY_WORD + ")\\b(?:\\s+" + AT + ")?", "i");
// "daily|weekly|monthly at <time>" repeats too ("water the plants daily at 8am"); a bare "daily" in the middle of a sentence does not.
const PERIODIC_AT = new RegExp("\\b(daily|weekly|monthly)\\s+" + AT, "i");
// "today|tomorrow|tonight|<weekday> at <time>": the day word anchors a bare hour ("tomorrow at 9").
const DAY_AT = new RegExp("(?:\\bon\\s+)?\\b(today|tomorrow|tonight|" + DAY_WORD + ")\\s+" + AT, "i");
const ON_DAY = new RegExp("\\bon\\s+(" + DAY_WORD + ")\\b", "i");
// A bare day word counts only as the last words of the text ("call Sam tomorrow"), never in the middle ("tomorrow's demo").
const TRAILING = new RegExp("(?:\\b(?:on|by|for|before|until)\\s+)?(?:\\bthis\\s+)?\\b(tomorrow|tonight|" + DAY_WORD + "|daily|weekly|monthly)\\b[\\s.!?,;]*$", "i");
// A bare "at N" needs am/pm or minutes: "at 5pm" and "at 17:30" count, "look at 5 invoices" does not.
const BARE_AT = /\bat\s+(\d{1,2})(?::(\d{2})\s*(am|pm)?|\s*(am|pm))\b/i;
const AFTER_NEXT = /\bnext\s*$/i;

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

// "tonight at 9" is 21:00; every other bare hour is the 24 hour clock.
function timeFrom(hourText, minuteText, meridiem, evening) {
  const time = clockTime(hourText, minuteText, meridiem);
  if (time && evening && !meridiem && time.hour >= 1 && time.hour <= 11) time.hour += 12;
  return time;
}

const without = (text, match) => (text.slice(0, match.index) + " " + text.slice(match.index + match[0].length)).replace(/\s+/g, " ").replace(/^[\s,;]+|[\s,;]+$/g, "");

// The wall-clock time on the day `ahead` days from now (local time, so a change of clocks does not move it).
function atTime(now, ahead, time) {
  const day = new Date(now);
  day.setDate(day.getDate() + ahead);
  day.setHours(time.hour, time.minute, 0, 0);
  return day;
}

function nextWeekday(now, dayIndex, time) {
  const day = atTime(now, 0, time);
  day.setDate(day.getDate() + ((dayIndex - day.getDay() + 7) % 7));
  if (day.getTime() <= now) day.setDate(day.getDate() + 7);
  return day.getTime();
}

// The same day of the next month; the 31st becomes the last day of a shorter month.
function nextMonth(day) {
  const next = new Date(day.getFullYear(), day.getMonth() + 1, 1, day.getHours(), day.getMinutes());
  next.setDate(Math.min(day.getDate(), new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()));
  return next;
}

// The first run of "every <unit>" at `time`: today when it is still ahead, else the next one.
function firstRun(now, unit, time) {
  const day = atTime(now, 0, time);
  if (unit === "weekday") {
    while (day.getTime() <= now || day.getDay() === 0 || day.getDay() === 6) day.setDate(day.getDate() + 1);
  } else if (day.getTime() <= now) {
    if (unit === "week") day.setDate(day.getDate() + 7);
    else if (unit === "month") return nextMonth(day).getTime();
    else day.setDate(day.getDate() + 1);
  }
  return day.getTime();
}

const REPEAT_OF = { day: "daily", daily: "daily", weekday: "weekdays", week: "weekly", weekly: "weekly", month: "monthly", monthly: "monthly" };
const UNIT_OF = { daily: "day", weekly: "week", monthly: "month" };

// Reads a due time, and how often it repeats, out of free text:
//   "in N minutes|hours|days"; "today|tomorrow|tonight|<weekday> at H[:MM][am|pm]"; "on <weekday>";
//   "every day|weekday|week|month|<weekday> [at H[:MM][am|pm]]", "daily|weekly|monthly at H[:MM][am|pm]"; the last words "tomorrow", "tonight", "<weekday>",
//   "daily", "weekly", "monthly"; "at 5pm" and "at 17:30" (the next one, today or tomorrow).
// A day word without a time is 09:00 (tonight 20:00). The time phrase is cut out of the text (unless nothing else would be
// left); a leading "remind me to" is always dropped. A time that is not after now is not a due time: the phrase stays in
// the text and due is null. "next <weekday>" is not understood and stays in the text. The result has { text, due } and, for
// a repeating reminder, repeat ("daily", "weekdays", "weekly" or "monthly").
function parseDue(input, now) {
  const typed = (typeof input === "string" ? input : "").replace(LEADING, "").trim();
  if (!typed) return { text: "", due: null };
  const none = { text: typed, due: null };
  const found = (match, due, repeat) => (due > now
    ? { text: (LEADING.test(String(input)) ? without(typed, match).replace(/^to\s+/i, "") : without(typed, match)) || typed, due, ...(repeat ? { repeat } : {}) }
    : none);
  const nextBefore = (match) => AFTER_NEXT.test(typed.slice(0, match.index));

  const relative = RELATIVE.exec(typed);
  if (relative) {
    const said = relative[1].toLowerCase();
    const amount = said.startsWith("half") ? 0.5 : WORDS[said] ?? Number(said);
    const due = now + amount * UNIT_MS[unitOf(relative[2])];
    return found(relative, due);
  }

  const every = EVERY.exec(typed);
  if (every) {
    const unit = every[1].toLowerCase();
    const time = every[2] === undefined ? DEFAULT_TIME : timeFrom(every[2], every[3], every[4], false);
    if (!time) return none;
    const dayIndex = DAY_NAMES.indexOf(unit);
    if (dayIndex >= 0) return found(every, nextWeekday(now, dayIndex, time), "weekly");
    return found(every, firstRun(now, unit, time), REPEAT_OF[unit]);
  }

  const periodic = PERIODIC_AT.exec(typed);
  if (periodic) {
    const time = timeFrom(periodic[2], periodic[3], periodic[4], false);
    if (!time) return none;
    const word = periodic[1].toLowerCase();
    return found(periodic, firstRun(now, UNIT_OF[word], time), REPEAT_OF[word]);
  }

  const dayAt = DAY_AT.exec(typed);
  if (dayAt) {
    const word = dayAt[1].toLowerCase();
    const dayIndex = DAY_NAMES.indexOf(word);
    if (dayIndex >= 0 && nextBefore(dayAt)) return none;
    const time = timeFrom(dayAt[2], dayAt[3], dayAt[4], word === "tonight");
    if (!time) return none;
    if (dayIndex >= 0) return found(dayAt, nextWeekday(now, dayIndex, time));
    return found(dayAt, atTime(now, word === "tomorrow" ? 1 : 0, time).getTime());
  }

  const onDay = ON_DAY.exec(typed);
  if (onDay) return found(onDay, nextWeekday(now, DAY_NAMES.indexOf(onDay[1].toLowerCase()), DEFAULT_TIME));

  const trailing = TRAILING.exec(typed);
  if (trailing) {
    const word = trailing[1].toLowerCase();
    const dayIndex = DAY_NAMES.indexOf(word);
    if (dayIndex >= 0) return nextBefore(trailing) ? none : found(trailing, nextWeekday(now, dayIndex, DEFAULT_TIME));
    if (word === "tomorrow") return found(trailing, atTime(now, 1, DEFAULT_TIME).getTime());
    if (word === "tonight") return found(trailing, atTime(now, 0, EVENING_TIME).getTime());
    return found(trailing, firstRun(now, UNIT_OF[word], DEFAULT_TIME), REPEAT_OF[word]);
  }

  const bare = BARE_AT.exec(typed);
  if (bare) {
    const time = clockTime(bare[1], bare[2], bare[3] || bare[4]);
    if (!time) return none;
    const day = atTime(now, 0, time);
    if (day.getTime() <= now) day.setDate(day.getDate() + 1);
    return found(bare, day.getTime());
  }
  return none;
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
