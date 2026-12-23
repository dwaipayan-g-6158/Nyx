"use strict";

// Domain "calendar": meeting reminders from the private iCal link of a Zoho calendar, with Join.
// Composes nyx-calendar-link (the encrypted link) and nyx-calendar-feed (parsing). Meetings and
// what has been reminded stay in memory: the feed is read again after a restart.
// The link never reaches a window or a log, and neither do join links; a window names a meeting
// by its key and the link is looked up here. Logs carry counts and fixed words only.

const { createCalendarLink, normalizeFeedUrl } = require("./nyx-calendar-link");
const { parseFeed } = require("./nyx-calendar-feed");

const SURFACE = "meeting";
const MIN = 60000;
const LEAD_MS = 5 * MIN; // how long before the start the ring around the pet begins
const NEAR_MS = MIN; // how long before the start the pet comes over with the card
const GRACE_MS = 5 * MIN; // how long after the start it still does, and its card stays
const CLICKED_MS = 2 * MIN; // a card opened from an old notification stays at least this long
const REFRESH_MS = 15 * MIN;
const RETRY_MS = 2 * MIN;
const TICK_MS = 15000;
const BEHIND_MS = 30 * MIN;
const AHEAD_MS = 48 * 60 * MIN;
const TIMEOUT_MS = 45000;
const MAX_BYTES = 40 * 1024 * 1024;
// Spoken at the start when the setting is on. It names no meeting: others may hear it.
const SPOKEN = "Your next meeting is starting.";

const MSG = Object.freeze({
  badLink: "That is not a Zoho Calendar private iCal link.",
  refused: "Zoho did not accept this link. Copy the private iCal link again.",
  offline: "Nyx could not reach Zoho Calendar. It will try again.",
  notCalendar: "That address did not return a calendar.",
  tooLarge: "The calendar is too large for Nyx to read.",
  notSaved: "Nyx could not save the link on this PC.",
});

class CheckError extends Error {}

async function readText(response) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body || []) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) throw new CheckError(MSG.tooLarge);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function create(deps) {
  const log = (...args) => { if (typeof deps.log === "function") deps.log("[calendar]", ...args); };
  const now = () => (typeof deps.now === "function" ? deps.now() : Date.now());
  let link = deps.link || null;
  let notifier = deps.notify || null;
  let meetings = [];
  let checkedAt = null;
  let attemptedAt = null;
  let error = null;
  let inflight = null;
  let generation = 0; // bumped when the link changes, so a late answer for the old one is dropped
  let timer = null;
  let unsubscribe = null;
  const carded = new Set(); // the card has been raised
  const toasted = new Set();
  const spoken = new Set();
  const done = new Set(); // joined or dismissed: no ring and nothing more
  const atStart = new Set();
  const logged = new Set(); // why a card was held back, once per meeting
  let speech = null;
  const card = new Map(); // key -> when it leaves the card

  function links() {
    if (!link) link = createCalendarLink({ dir: deps.app.getPath("userData"), safeStorage: require("electron").safeStorage });
    return link;
  }

  const find = (key) => meetings.find((m) => m.key === key);
  const flag = (name) => typeof deps[name] === "function" && deps[name]() === true;

  function setMood(mood) {
    try { (deps.setMood || require("./nyx-mood").setMood)(mood); } catch { /* the pet keeps its mood */ }
  }

  function state() {
    const saved = links().describe();
    const next = meetings.find((m) => m.start > now());
    return {
      connected: !!saved,
      host: saved ? saved.host : null,
      tail: saved ? saved.tail : null,
      checkedAt,
      error,
      next: next ? { title: next.title, start: next.start, joinable: !!next.joinUrl } : null,
      card: [...card.keys()].map(find).filter(Boolean)
        .sort((a, b) => a.start - b.start)
        .map((m) => ({ key: m.key, title: m.title, start: m.start, joinable: !!m.joinUrl })),
    };
  }

  function push() {
    if (typeof deps.broadcast === "function") deps.broadcast("calendar", "changed", state());
  }

  // A hook into the pet: a missing or failing one never stops a reminder.
  function pet(name, ...args) {
    try { return typeof deps[name] === "function" ? deps[name](...args) : undefined; } catch (err) { log(name, "failed", err && err.message); return undefined; }
  }

  // The ring around the pet counts down to the earliest meeting that is close and not yet joined or dismissed.
  // It carries times only, never a name.
  function ring() {
    const t = now();
    const next = meetings.filter((m) => !done.has(m.key) && t >= m.start - LEAD_MS && t < m.start + GRACE_MS)
      .sort((a, b) => a.start - b.start)[0];
    pet("countdown", next ? { start: next.start, lead: LEAD_MS } : null);
  }

  // Closes the card window once nothing is left on it, sends the pet home and tells the open windows.
  function sync() {
    for (const key of card.keys()) if (!find(key)) card.delete(key);
    if (!card.size) {
      pet("returnPet");
      if (deps.host.isOpen(SURFACE)) {
        deps.host.close(SURFACE);
        setMood("idle");
      }
    }
    ring();
    push();
  }

  function showWindow() {
    if (!card.size || deps.host.isOpen(SURFACE)) return;
    try { deps.host.open(SURFACE); } catch (err) { log("the meeting card did not open", err && err.message); }
    setMood("reminder");
  }

  // wait: how long the pet needs to arrive; the window is placed beside the pet as it opens.
  function openCard(keys, wait = 0) {
    let added = false;
    for (const key of Array.isArray(keys) ? keys : []) {
      const meeting = find(key);
      if (!meeting) continue;
      card.set(key, Math.max(meeting.start + GRACE_MS, now() + CLICKED_MS));
      added = true;
    }
    if (!added) return;
    if (wait > 0) (deps.setTimeout || setTimeout)(() => { showWindow(); push(); }, wait);
    else showWindow();
    push();
  }

  function notify(text, keys) {
    if (!notifier) {
      const { createDefaultNotify } = require("./nyx-ui-tasks");
      notifier = createDefaultNotify({
        Notification: require("electron").Notification,
        onClick: (_text, ids) => openCard(ids),
        icon: require("./nyx-brand-icon").nyxBrandIcon(),
      });
    }
    try { notifier(text, { silent: flag("isQuiet"), ids: keys }); } catch (err) { log("notification failed", err && err.message); }
  }

  function toast(due) {
    const keys = due.map((m) => m.key);
    const wait = Math.round((due[0].start - now()) / MIN);
    const when = wait > 0 ? "in " + wait + " min" : "starting now";
    notify(due.length > 1 ? due.length + " meetings " + when : due[0].title + " - " + when, keys);
  }

  // Three stages, each done once. In a meeting, while recording or on Do Not Disturb only the ring shows. Otherwise,
  // with the pet hidden or an app full screen the pet cannot reach the owner, so a Windows notification goes instead.
  function remindDue() {
    const t = now();
    for (const [key, until] of card) if (t >= until) card.delete(key);
    const live = meetings.filter((m) => !done.has(m.key) && t >= m.start - LEAD_MS && t < m.start + GRACE_MS);
    const recording = flag("isQuiet");
    const busy = recording || flag("isInMeeting") || flag("isDnd");
    const unreachable = flag("isPetHidden") || flag("isFullscreen");
    // Busy comes first: during a meeting nothing with a name may appear, a notification included.
    if (busy) {
      const held = live.filter((m) => t >= m.start - NEAR_MS && !carded.has(m.key) && !logged.has(m.key));
      for (const m of held) logged.add(m.key);
      if (held.length) log("ring only:", recording ? "a call is recorded" : flag("isDnd") ? "Do Not Disturb" : "a meeting window is up");
    } else if (unreachable) {
      const due = live.filter((m) => !toasted.has(m.key));
      for (const m of due) toasted.add(m.key);
      if (due.length) {
        toast(due);
        log("notification instead of the pet:", flag("isPetHidden") ? "it is hidden" : "an app is full screen or the PC is locked");
      }
    } else {
      const due = live.filter((m) => (atStart.has(m.key) ? t >= m.start : !carded.has(m.key) && t >= m.start - NEAR_MS));
      for (const m of due) {
        atStart.delete(m.key);
        carded.add(m.key);
      }
      if (due.length) {
        const travel = Number(pet("visitPet")) || 0;
        openCard(due.map((m) => m.key), travel);
        log(travel ? "card shown, the pet is coming to the pointer" : "card shown beside the pet");
      }
      const starting = live.filter((m) => t >= m.start && !spoken.has(m.key));
      for (const m of starting) spoken.add(m.key);
      if (starting.length) say();
    }
    sync();
  }

  function say() {
    const prefs = pet("getPrefs");
    if (!prefs || prefs.nyxMeetingVoice !== true || prefs.soundMuted === true) return;
    try {
      if (!speech) speech = deps.speech || require("./nyx-speech").createSpeech();
      Promise.resolve(speech.speak({ text: SPOKEN, voice: "", rate: 0 })).catch((err) => log("speech failed", err && err.message));
    } catch (err) {
      log("speech failed", err && err.message);
    }
  }

  async function download(url) {
    let response;
    try {
      const fetch = deps.fetch || require("electron").net.fetch;
      response = await fetch(url, { redirect: "error", cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!response.ok) throw new CheckError(response.status >= 400 && response.status < 500 ? MSG.refused : MSG.offline);
      return await readText(response);
    } catch (err) {
      // A network error can quote the address, so only the fixed words leave here.
      throw err instanceof CheckError ? err : new CheckError(MSG.offline);
    }
  }

  async function load(url) {
    const text = await download(url);
    try {
      const onSkipped = (count) => log("entries that could not be read:", count);
      return parseFeed(text, { from: now() - BEHIND_MS, to: now() + AHEAD_MS, onSkipped });
    } catch {
      throw new CheckError(MSG.notCalendar);
    }
  }

  function take(list) {
    meetings = list;
    checkedAt = now();
    error = null;
    const keys = new Set(list.map((m) => m.key));
    for (const set of [carded, toasted, spoken, done, atStart, logged]) for (const key of set) if (!keys.has(key)) set.delete(key);
    log("checked, meetings ahead:", list.length);
  }

  function refresh() {
    if (inflight) return inflight;
    const url = links().get();
    if (!url) return Promise.resolve();
    const mine = generation;
    attemptedAt = now();
    inflight = load(url)
      .then((list) => { if (mine === generation) take(list); })
      .catch((err) => {
        if (mine !== generation) return;
        error = err instanceof CheckError ? err.message : MSG.offline;
        log("check failed:", error);
      })
      .finally(() => {
        inflight = null;
        remindDue();
      });
    return inflight;
  }

  // One timer does both: it also catches up after the PC has slept.
  function tick() {
    const wait = error ? RETRY_MS : REFRESH_MS;
    if (attemptedAt === null || now() - attemptedAt >= wait) return refresh();
    remindDue();
    return Promise.resolve();
  }

  function forget() {
    generation += 1;
    inflight = null;
    meetings = [];
    checkedAt = null;
    attemptedAt = null;
    error = null;
    for (const set of [carded, toasted, spoken, done, atStart, logged]) set.clear();
    card.clear();
  }

  const handlers = {
    getState: () => state(),
    connect: async (payload) => {
      const url = normalizeFeedUrl(payload && payload.url);
      if (!url) return { ok: false, error: MSG.badLink };
      let list;
      try { list = await load(url); } catch (err) { return { ok: false, error: err.message }; }
      try { links().set(url); } catch { return { ok: false, error: MSG.notSaved }; }
      forget();
      attemptedAt = now();
      take(list);
      remindDue();
      return { ok: true };
    },
    disconnect: () => {
      links().clear();
      forget();
      sync();
      return state();
    },
    checkNow: async () => {
      await refresh();
      return state();
    },
    join: async (payload) => {
      const meeting = find(payload && payload.key);
      if (!meeting || !meeting.joinUrl) return { ok: false };
      try { await deps.shell.openExternal(meeting.joinUrl); } catch { return { ok: false }; }
      atStart.delete(meeting.key);
      done.add(meeting.key);
      card.delete(meeting.key);
      sync();
      return { ok: true };
    },
    // "Remind me at start": the meetings not yet started leave the card until then.
    snooze: () => {
      for (const key of card.keys()) {
        const meeting = find(key);
        if (meeting && meeting.start > now()) {
          atStart.add(key);
          card.delete(key);
        }
      }
      sync();
      return state();
    },
    dismiss: () => {
      for (const key of card.keys()) done.add(key);
      card.clear();
      sync();
      return state();
    },
  };

  return {
    handlers,
    openCard,
    // Returns the first check (tests await it); it never rejects.
    start() {
      if (deps.host && typeof deps.host.onSurfaceClosed === "function") {
        unsubscribe = deps.host.onSurfaceClosed((id) => {
          if (id !== SURFACE || !card.size) return;
          for (const key of card.keys()) done.add(key);
          card.clear();
          setMood("idle");
          sync();
        });
      }
      timer = (deps.setInterval || setInterval)(tick, TICK_MS);
      if (timer && typeof timer.unref === "function") timer.unref();
      return refresh();
    },
    dispose() {
      if (timer !== null) (deps.clearInterval || clearInterval)(timer);
      timer = null;
      if (speech && typeof speech.stop === "function") speech.stop();
      pet("countdown", null);
      pet("returnPet");
      if (typeof unsubscribe === "function") unsubscribe();
      unsubscribe = null;
    },
  };
}

module.exports = { create };
