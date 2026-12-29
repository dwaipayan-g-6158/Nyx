"use strict";

// Decides when the pet suggests a break or water. Pure: the caller passes the time and the signals to `tick`, shows the
// card it returns and reports back. Nothing here is written or logged, and a restart begins at zero.

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;

const CARE = Object.freeze({
  REST_MS: 5 * MIN,
  LATER_MS: 10 * MIN,
  AGAIN_MS: 30 * MIN, // of work
  WATER_MS: 90 * MIN, // of work
  WATER_JOIN_MS: 20 * MIN,
  GAP_MS: 20 * MIN,
  CALM_MS: 20 * SEC,
  CALM_SHORT_MS: 5 * SEC,
  HERE_MS: 1 * MIN, // without any input for longer, the owner may have left: a card waits
  WAIT_MS: 15 * MIN, // a card kept waiting this long by typing takes the shorter pause
  WELCOME_CALM_MS: 3 * SEC,
  WELCOME_DROP_MS: 2 * MIN,
  WELCOME_MAX_AWAY_MS: 3 * HOUR,
  WELCOMES_A_DAY: 3,
  MEETING_LONG_MS: 25 * MIN,
  MEETING_FRESH_MS: 10 * MIN,
  BEFORE_MEETING_MS: 6 * MIN,
  MEETING_BEGAN_MS: 5 * MIN, // after its start: the owner is on the way into it
  LATE_MIN_WORK_MS: 30 * MIN,
  NIGHT_ENDS: 4,
});

const NOES_TO_TIRED = 2;

// Hours since 04:00, so that a night is one unbroken stretch of a day.
const nightHour = (hour) => (hour + 24 - CARE.NIGHT_ENDS) % 24;

function createCareRules() {
  // Time passed as seen by the ticks. Every moment below is on it, so a changed PC clock moves none of them.
  let t = 0;
  let lastNow = null;

  let work = 0; // since the last rest
  let water = 0; // work since the last water
  let waterWaits = false; // refused: only the next break card names it
  let noes = 0;
  let tired = false;
  let againAt = null; // on the work clock, after a no
  let later = null; // { at, focusMinutes }

  let focus = null; // { end, minutes }
  let focusMinutes = 0; // of a focus that ended and still has its break card to come

  let lastMeetingAt = null;
  let meetingMs = 0;
  let meetingHadMic = false;
  let meetingEndedAt = null; // of a long one, while its card is to come

  let seen = false; // the owner was at the PC in this run
  let wasLocked = false;
  let lockedMs = 0;
  let lastInputAt = null; // as the last tick saw it
  let awaySince = null;
  let backAt = null; // while a welcome is to come

  let dayStart = null;
  let welcomes = 0;
  let lateShown = false;
  let goodNight = false;

  let due = null; // the kind that is due, held back or not
  let offered = null; // the last card returned
  let up = null; // the card on screen
  let lastCardAt = null;
  let waitedMs = 0;

  function rest() {
    work = 0;
    noes = 0;
    tired = false;
    againAt = null;
    later = null;
    focusMinutes = 0;
    meetingMs = 0;
    meetingEndedAt = null;
    if (up) up.rested = true;
  }

  // Days turn at 04:00. The estimate of when this one began moves by an hour or so within a day.
  function trackDay(hour) {
    const start = t - nightHour(hour) * HOUR;
    if (dayStart !== null && start - dayStart < 12 * HOUR) return;
    dayStart = start;
    welcomes = 0;
    lateShown = false;
    goodNight = false;
  }

  function trackMeeting(s, dt, gap) {
    if (s.inMeeting) {
      if (!gap) meetingMs += dt;
      meetingHadMic = meetingHadMic || !!s.meetingHadMic;
      lastMeetingAt = t;
    } else {
      if (meetingMs >= CARE.MEETING_LONG_MS && (meetingHadMic || s.meetingHadMic)) meetingEndedAt = t;
      meetingMs = 0;
      meetingHadMic = false;
    }
  }

  // Follows the owner leaving and coming back. Returns whether this moment is rest.
  function trackPresence(s, dt, gap) {
    lockedMs = s.locked ? lockedMs + dt : 0;
    // Idle time that ran up during a meeting is not rest.
    const idle = lastMeetingAt === null ? s.inputIdleMs : Math.min(s.inputIdleMs, t - lastMeetingAt);
    let since = null;
    if (idle >= CARE.REST_MS) since = t - idle;
    else if (lockedMs >= CARE.REST_MS) since = t - lockedMs;
    // A gap alone may be a changed clock: it is rest, but only a locked PC shows that the owner was away.
    else if (gap && wasLocked) since = t - dt;
    else if (!gap && awaySince === null && lastInputAt !== null) {
      // The owner left and came back between two ticks, or slept the PC shortly after leaving.
      const left = lastMeetingAt === null ? lastInputAt : Math.max(lastInputAt, lastMeetingAt);
      if (t - s.inputIdleMs - left >= CARE.REST_MS) since = left;
    }
    lastInputAt = t - s.inputIdleMs;
    if (since !== null && seen && awaySince === null) awaySince = since;
    wasLocked = s.locked;

    if (!s.locked && s.inputIdleMs < CARE.REST_MS) {
      seen = true;
      if (awaySince !== null) {
        const away = t - s.inputIdleMs - awaySince;
        if (away >= CARE.REST_MS && away <= CARE.WELCOME_MAX_AWAY_MS) backAt = t;
        awaySince = null;
      }
    }
    return gap || since !== null;
  }

  function trackFocus(resting) {
    if (!focus || t < focus.end) return;
    if (!resting) focusMinutes = focus.minutes;
    focus = null;
  }

  // Work left until the ordinary break card; for one put off, the time left.
  function untilBreak(settings) {
    if (later) return later.at - t;
    return (againAt === null ? settings.breakMinutes * MIN : againAt) - work;
  }

  function dueKind(s) {
    const { settings } = s;
    if (up || focus) return null;
    // The card after a focus timer was asked for, so it comes also when no other does.
    if (tired || goodNight) return focusMinutes || (later && later.focusMinutes && t >= later.at) ? "break" : null;
    if (settings.on && backAt !== null && welcomes < CARE.WELCOMES_A_DAY) return "welcome";
    const gapOver = lastCardAt === null || t - lastCardAt >= CARE.GAP_MS;
    if (!gapOver) return later && t >= later.at ? "break" : null;
    if (settings.on && meetingEndedAt !== null && work >= (againAt || 0)) return "meeting";
    if (focusMinutes || (later && t >= later.at)) return "break";
    if (!settings.on) return null;
    const left = untilBreak(settings);
    if (left <= 0) return "break";
    if (settings.late && !lateShown && work >= CARE.LATE_MIN_WORK_MS
      && nightHour(s.hour) >= nightHour(settings.lateHour)) return "late";
    if (settings.water && !waterWaits && water >= CARE.WATER_MS && left > CARE.WATER_JOIN_MS) return "water";
    return null;
  }

  const isHere = (s) => !s.locked && s.inputIdleMs < CARE.HERE_MS;

  function isCalm(s) {
    if (!isHere(s)) return false;
    const keyIdle = s.keyIdleMs === null ? s.inputIdleMs : s.keyIdleMs;
    if (due === "welcome") return keyIdle >= CARE.WELCOME_CALM_MS;
    return keyIdle >= (waitedMs >= CARE.WAIT_MS ? CARE.CALM_SHORT_MS : CARE.CALM_MS);
  }

  function makeCard(settings) {
    const planned = due === "break" ? Math.max(focusMinutes, later ? later.focusMinutes : 0) : 0;
    const namesWater = due === "water"
      || ((due === "break" || due === "meeting") && settings.on && settings.water && water >= CARE.WATER_MS);
    const card = { kind: due, minutes: Math.max(Math.floor(work / MIN), planned), water: namesWater };
    // Its words say that the timer has ended; asked again after "In 10 min", that is old news.
    if (due === "break" && focusMinutes) card.focus = true;
    return card;
  }

  function tick(s) {
    const { settings } = s;
    const dt = lastNow === null ? 0 : Math.max(0, s.now - lastNow);
    const gap = dt > CARE.REST_MS;
    lastNow = s.now;
    t += dt;

    trackDay(s.hour);
    trackMeeting(s, dt, gap);
    const resting = trackPresence(s, dt, gap);
    if (resting) rest();
    else if (!s.locked && (s.inMeeting || s.inputIdleMs < CARE.REST_MS)) {
      work += dt;
      water += dt;
    }
    trackFocus(resting);

    if (meetingEndedAt !== null && t - meetingEndedAt > CARE.MEETING_FRESH_MS) meetingEndedAt = null;
    if (backAt !== null && t - backAt >= CARE.WELCOME_DROP_MS) backAt = null;
    if (!settings.on) {
      noes = 0;
      tired = false;
      againAt = null;
      if (later && !later.focusMinutes) later = null;
    }

    due = dueKind(s);
    const quiet = s.quiet || (s.inMeeting ? "meeting" : null);
    const untilMeeting = s.nextMeetingAt === null ? 0 : s.nextMeetingAt - s.now;
    const nearMeeting = s.nextMeetingAt !== null && untilMeeting <= CARE.BEFORE_MEETING_MS && untilMeeting > -CARE.MEETING_BEGAN_MS;
    const free = !!due && !quiet && !nearMeeting;
    if (!due) waitedMs = 0;
    else if (free && due !== "welcome") waitedMs += dt;

    const card = free && isCalm(s) ? makeCard(settings) : null;
    if (card) offered = card;
    return {
      card,
      tired,
      focus: focus && { endsAt: s.now + focus.end - t, lead: focus.minutes * MIN },
      held: due ? quiet : null,
      awaitsPause: free && !card && isHere(s), // only typing keeps the card back, so the caller can look more often
    };
  }

  // The card is up. What it uses up is settled only when it closes, since one that gives way counts as not shown.
  function shown(kind) {
    if (!offered || offered.kind !== kind) return;
    up = { ...offered, at: t, rested: false, focusMinutes: Math.max(focusMinutes, later ? later.focusMinutes : 0) };
    offered = null;
  }

  function answer(button) {
    if (!up) return;
    const card = up;
    up = null;
    lastCardAt = card.kind === "welcome" ? lastCardAt : card.at;
    if (card.kind === "welcome") {
      backAt = null;
      welcomes += 1;
      return;
    }
    if (card.kind === "late") {
      lateShown = true;
      if (button === "night") goodNight = true;
      return;
    }
    if (card.water) {
      if (button === "had" || button === "break") {
        water = 0;
        waterWaits = false;
      } else if (button === "no") waterWaits = true;
    }
    if (card.kind === "water") return;

    focusMinutes = 0;
    meetingEndedAt = null;
    later = null;
    if (button === "break") {
      rest();
    } else if (button === "later") {
      later = { at: t + CARE.LATER_MS, focusMinutes: card.focusMinutes };
    } else if (button === "no" && !card.rested) {
      againAt = work + CARE.AGAIN_MS;
      if (!goodNight) noes += 1;
      tired = noes >= NOES_TO_TIRED;
    }
  }

  function closed(reason) {
    if (reason !== "yielded") {
      answer("no");
      return;
    }
    if (up && up.kind === "welcome") backAt = null; // later it would be no welcome any more
    up = null;
  }

  function startFocus(minutes, now) {
    if (lastNow === null) lastNow = now;
    focus = { end: t + Math.max(0, now - lastNow) + minutes * MIN, minutes };
    focusMinutes = 0;
  }

  function stopFocus() {
    focus = null;
  }

  // `due` is the kind of card that is due, held back or not.
  return { tick, answer, shown, closed, startFocus, stopFocus, state: () => ({ work, water, due }) };
}

module.exports = { createCareRules, CARE };
