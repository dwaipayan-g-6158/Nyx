"use strict";

// Notices a Teams or Zoho Meeting window in front, so the pet can offer (once) to take notes.
// Detection only offers: nothing here records. Titles are matched and dropped; none is logged
// or kept. The rules start from unverified title forms (see test/fixtures/meeting-windows.json)
// and lean inclusive, since a false positive costs one dismissable offer.

const TEAMS_EXES = new Set(["ms-teams.exe", "teams.exe"]);
const TEAMS_SUFFIX = "| microsoft teams";
const TEAMS_VIEWS = new Set([
  "chat", "activity", "calendar", "teams", "calls", "files", "apps", "communities", "onedrive", "settings", "microsoft teams",
]);
const BROWSERS = new Set(["chrome.exe", "msedge.exe", "firefox.exe", "brave.exe"]);
// A browser window stays when its meeting tab is left, so its title has to keep saying it.
const LEFT_MS = 120000;
const ZOHO_EXCLUDE = ["sign in", "schedule", "recordings", "google search"];

function matchMeeting(win) {
  const exe = String((win && win.exe) || "").toLowerCase();
  const title = String((win && win.title) || "").trim();
  const lower = title.toLowerCase();
  if (!exe || !title) return null;
  if (TEAMS_EXES.has(exe)) {
    if (!lower.endsWith(TEAMS_SUFFIX)) return null;
    const head = lower.slice(0, -TEAMS_SUFFIX.length).trim();
    if (!head || TEAMS_VIEWS.has(head) || head.startsWith("chat |")) return null;
    return { app: "teams" };
  }
  if (/zoho.*meeting/.test(exe)) return { app: "zoho" };
  if (BROWSERS.has(exe) && lower.includes("zoho meeting") && !ZOHO_EXCLUDE.some((w) => lower.includes(w))) {
    return { app: "zoho" };
  }
  return null;
}

// Stricter than matchMeeting, for care: "Activity | Priya" and the like are Teams' own views, not a meeting.
function isNamed(win) {
  if (!matchMeeting(win)) return false;
  return !TEAMS_EXES.has(win.exe.toLowerCase()) || !TEAMS_VIEWS.has(win.title.split("|")[0].trim().toLowerCase());
}

function create(deps) {
  const intervalMs = deps.intervalMs || 3000;
  const endGraceMs = deps.endGraceMs != null ? deps.endGraceMs : 20000;
  const now = deps.now || Date.now;
  const setIntervalFn = deps.setInterval || setInterval;
  const clearIntervalFn = deps.clearInterval || clearInterval;
  let timer = null;
  let current = null; // { app, id, handle, goneSince }
  const forgotten = new Set();

  function tick() {
    try {
      if (current) {
        const seen = deps.probe.inspect(current.handle);
        if (seen && seen.alive) {
          current.goneSince = null;
          const win = { exe: current.exe, title: seen.title };
          if (matchMeeting(win)) current.matchedAt = now();
          if (isNamed(win)) current.namedAt = now();
        }
        else if (current.goneSince == null) current.goneSince = now();
        if (current.goneSince != null && now() - current.goneSince > endGraceMs) {
          const ended = { app: current.app, id: current.id, reason: "closed" };
          forgotten.add(current.id);
          current = null;
          deps.onEnded(ended);
        }
        return;
      }
      const fg = deps.probe.foreground();
      if (!fg || forgotten.has(fg.id)) return;
      const m = matchMeeting(fg);
      if (!m) return;
      current = { app: m.app, id: fg.id, handle: fg.handle, goneSince: null, exe: fg.exe, matchedAt: now(), namedAt: isNamed(fg) ? now() : null };
      deps.onMeeting({ app: m.app, id: fg.id, handle: fg.handle });
    } catch {
      // A probe hiccup skips this tick.
    }
  }

  return {
    tick,
    start() {
      if (timer !== null) return;
      timer = setIntervalFn(tick, intervalMs);
      if (timer && typeof timer.unref === "function") timer.unref();
    },
    stop() {
      if (timer !== null) clearIntervalFn(timer);
      timer = null;
    },
    current: () => (current ? { app: current.app, id: current.id } : null),
    // Whether the owner still seems to be in it (reminders are held while so).
    inMeeting: () => !!current && (!BROWSERS.has(String(current.exe).toLowerCase()) || now() - current.matchedAt <= LEFT_MS),
    // Stricter: the title still says so, for Teams too, whose window can outlive its meeting.
    named: () => !!current && current.namedAt !== null && now() - current.namedAt <= LEFT_MS,
    forget(id) {
      forgotten.add(String(id));
    },
  };
}

module.exports = { matchMeeting, create };
