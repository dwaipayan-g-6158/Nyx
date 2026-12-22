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
const LEAD_MS = 5 * MIN; // how long before the start a meeting reminds
const GRACE_MS = 5 * MIN; // how long after the start it still does, and its card stays
const CLICKED_MS = 2 * MIN; // a card opened from an old notification stays at least this long
const REFRESH_MS = 15 * MIN;
const RETRY_MS = 2 * MIN;
const TICK_MS = 15000;
const BEHIND_MS = 30 * MIN;
const AHEAD_MS = 48 * 60 * MIN;
const TIMEOUT_MS = 45000;
const MAX_BYTES = 40 * 1024 * 1024;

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
  const reminded = new Set();
  const atStart = new Set();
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

  // Closes the card window once nothing is left on it, and tells the open windows.
  function sync() {
    for (const key of card.keys()) if (!find(key)) card.delete(key);
    if (!card.size && deps.host.isOpen(SURFACE)) {
      deps.host.close(SURFACE);
      setMood("idle");
    }
    push();
  }

  function openCard(keys) {
    let added = false;
    for (const key of Array.isArray(keys) ? keys : []) {
      const meeting = find(key);
      if (!meeting) continue;
      card.set(key, Math.max(meeting.start + GRACE_MS, now() + CLICKED_MS));
      added = true;
    }
    if (!added) return;
    if (!deps.host.isOpen(SURFACE)) {
      try { deps.host.open(SURFACE); } catch (err) { log("the meeting card did not open", err && err.message); }
      setMood("reminder");
    }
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

  function remind(due) {
    const keys = due.map((m) => m.key);
    const wait = Math.round((due[0].start - now()) / MIN);
    const when = wait > 0 ? "in " + wait + " min" : "starting now";
    notify(due.length > 1 ? due.length + " meetings " + when : due[0].title + " - " + when, keys);
    // isQuiet: a call is being recorded, and the card would open over the recording indicator.
    if (!flag("isDnd") && !flag("isPetHidden") && !flag("isQuiet")) openCard(keys);
  }

  function remindDue() {
    const t = now();
    for (const [key, until] of card) if (t >= until) card.delete(key);
    const due = meetings.filter((m) => {
      if (t >= m.start + GRACE_MS) return false;
      if (atStart.has(m.key)) return t >= m.start;
      return !reminded.has(m.key) && t >= m.start - LEAD_MS;
    });
    for (const m of due) {
      atStart.delete(m.key);
      reminded.add(m.key);
    }
    if (due.length) remind(due);
    sync();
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
    for (const set of [reminded, atStart]) for (const key of set) if (!keys.has(key)) set.delete(key);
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
    reminded.clear();
    atStart.clear();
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
          card.clear();
          setMood("idle");
          push();
        });
      }
      timer = (deps.setInterval || setInterval)(tick, TICK_MS);
      if (timer && typeof timer.unref === "function") timer.unref();
      return refresh();
    },
    dispose() {
      if (timer !== null) (deps.clearInterval || clearInterval)(timer);
      timer = null;
      if (typeof unsubscribe === "function") unsubscribe();
      unsubscribe = null;
    },
  };
}

module.exports = { create };
