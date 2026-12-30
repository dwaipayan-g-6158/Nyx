"use strict";

// Domain "care": the pet notices a long working day, comes over and suggests a break or water, and runs the focus timer.
// Composes nyx-care-rules (when), nyx-care-lines (the words) and nyx-mic-use (calls Nyx does not know). This file
// gathers the signals and does what the rules say: the visit, the card, the rings and the tired pet.
// Nothing about the day is written or sent. Logs carry the kind of card and why one was held, never a time or a count.

const { createCareRules } = require("./nyx-care-rules");
const { createLines } = require("./nyx-care-lines");
const { createMicUse } = require("./nyx-mic-use");

const SURFACE = "care";
const SEC = 1000;
const MIN = 60 * SEC;
const TICK_MS = 15 * SEC;
const QUICK_TICK_MS = 2 * SEC; // while only typing keeps a card back, or one is up and may have to go
const BREAK_MS = 5 * MIN;
const MEETING_ENDS_MS = 1 * MIN; // a meeting is over once it was gone for this long
const TITLE_ALONE_MS = 60 * MIN; // a title may be mistaken: it counts for so long after the microphone was last in use
const MIC_KEEP_MS = 15 * SEC; // how old an answer may be for a card
const MIC_FOLLOW_MS = 1 * MIN; // and for following a meeting or a call
const MIC_OLD_MS = 90 * SEC; // an older answer says nothing about the meeting any more
const PAUSE_MS = 5 * MIN; // after a card or a visit that was called off, so that the pet does not go back and forth
const FOCUS_MINUTES = [25, 50];
const VISITS = new Set(["break", "meeting", "water"]);
const STAYS_MS = { break: 2 * MIN, meeting: 2 * MIN, water: MIN, late: MIN, welcome: 10 * SEC };
const BUTTONS = {
  break: ["break", "later", "no"],
  meeting: ["break", "later", "no"],
  water: ["had", "no"],
  late: ["night"],
  welcome: [],
};
const INTRO = "You can change this in Settings > Reminders.";

function create(deps) {
  const rules = createCareRules();
  let lines = null;
  let mic = null;

  let timer = null;
  let lastLook = null;
  let card = null; // on screen: { kind, text, author, intro, focus }
  let cardTimer = null;
  let coming = null; // a card on its way: the microphone is being read or the pet walks
  let pauseMs = 0; // no new card for so long
  let introduced = false; // in this run, saved or not
  let breakMs = 0; // left of the break the owner is taking
  let breakRing = false;
  let focus = null; // { endsAt, lead }
  let tired = false;
  let heldWord = null; // why a card was last held, so that it is logged once

  let inMeeting = false;
  let meetingGoneMs = 0;
  let meetingHadMic = false;
  let meetingWindow = null; // the last one seen
  let titleAloneMs = 0; // since the microphone was last in use there, or since its title was first seen
  let awaitsPause = false; // only typing keeps a card back
  let micInUse = null;
  let micAt = null;
  let micReading = null;

  let suspended = false;
  let lockedByEvent = false;
  const cleanups = [];

  const now = () => (typeof deps.now === "function" ? deps.now() : Date.now());
  const log = (...args) => { if (typeof deps.log === "function") deps.log("[care]", ...args); };
  const later = (fn, ms) => (deps.setTimeout || setTimeout)(fn, ms);
  const cancel = (handle) => { if (handle !== null) (deps.clearTimeout || clearTimeout)(handle); };

  // A hook into the app: a missing or failing one stops nothing. Its message is not logged, since it can hold numbers.
  function hook(name, ...args) {
    try { return typeof deps[name] === "function" ? deps[name](...args) : undefined; } catch { log(name, "failed"); return undefined; }
  }
  const flag = (name) => hook(name) === true;
  const number = (value, otherwise) => (Number.isFinite(value) ? value : otherwise);
  const prefs = () => hook("getPrefs") || {};
  const isOpen = (id) => !!deps.host && deps.host.isOpen(id);

  function state() {
    return {
      card: card && { kind: card.kind, text: card.text, author: card.author, intro: card.intro },
      focus: focus && { ...focus },
    };
  }

  function push() {
    if (typeof deps.broadcast === "function") deps.broadcast("care", "changed", state());
  }

  // ── Signals ──

  // "permission" comes last: it leaves a card that is up alone, and must not hide a word that does not.
  function quietWord() {
    if (flag("isPetHidden")) return "pet hidden";
    if (flag("isDnd")) return "do not disturb";
    if (flag("isFullscreen")) return "full screen";
    if (flag("isQuiet")) return "recording";
    if (isOpen("chat")) return "chat";
    if (isOpen("due")) return "reminder";
    if (isOpen("meeting")) return "meeting card";
    if (flag("isPermissionWaiting")) return "permission";
    return null;
  }

  // Asleep counts as locked: that is how the rules know that the owner was away.
  function isLocked() {
    if (suspended) return true;
    try {
      const idle = deps.powerMonitor.getSystemIdleState(60);
      if (idle !== "unknown") return idle === "locked";
    } catch { /* the events stand in */ }
    return lockedByEvent;
  }

  // Whether an app is using the microphone, or null. An answer is kept for a while: each one starts a process.
  function readMic(keepMs = MIC_KEEP_MS) {
    const age = micAt === null ? Infinity : now() - micAt;
    if (age >= 0 && age < keepMs) return Promise.resolve(micInUse);
    if (!micReading) {
      if (!mic) mic = deps.mic || createMicUse();
      micReading = Promise.resolve(mic.inUse()).catch(() => null).then((inUse) => {
        micReading = null;
        micInUse = inUse;
        micAt = now();
        return inUse;
      });
    }
    return micReading;
  }

  // Another window is another meeting: what the microphone did in the last one says nothing about it.
  function trackWindow() {
    const id = hook("meetingWindow") || null;
    if (id === null || id === meetingWindow) return;
    meetingWindow = id;
    titleAloneMs = 0;
    meetingHadMic = false;
    micInUse = null;
    micAt = null;
  }

  // A meeting window alone proves little (nyx-meeting-detect.js): its title must still say so, or the microphone be in
  // use. A title is believed for an hour from the last use of the microphone, and longer when that cannot be read.
  // A short gap does not end the meeting, and meetingHadMic outlives it, for the card that follows.
  function trackMeeting(dt) {
    trackWindow();
    const detected = flag("isInMeeting");
    if (detected) void readMic(MIC_FOLLOW_MS); // for the next tick
    const age = micAt === null ? Infinity : now() - micAt;
    const usesMic = detected && micInUse === true && age >= 0 && age <= MIC_OLD_MS;
    const named = detected && flag("isMeetingNamed");
    if (!inMeeting) meetingHadMic = false;
    if (usesMic) meetingHadMic = true;
    if (usesMic) titleAloneMs = 0;
    else if (named || titleAloneMs > 0) titleAloneMs += dt;
    const mistaken = named && !usesMic && micInUse === false && titleAloneMs >= TITLE_ALONE_MS;
    const live = usesMic || (named && !mistaken);
    meetingGoneMs = live ? 0 : meetingGoneMs + dt;
    inMeeting = live || (inMeeting && !mistaken && meetingGoneMs < MEETING_ENDS_MS);
  }

  // Tells the rules what is going on and does what they say, all but the card: that one is returned.
  function look() {
    const t = now();
    const dt = lastLook === null ? 0 : Math.max(0, t - lastLook);
    lastLook = t;
    pauseMs = Math.max(0, pauseMs - dt);
    breakMs = Math.max(0, breakMs - dt);
    trackMeeting(dt);
    const p = prefs();
    const out = rules.tick({
      now: t,
      hour: new Date(t).getHours(),
      inputIdleMs: number(hook("inputIdleMs"), 0),
      keyIdleMs: number(hook("keyIdleMs"), null),
      locked: isLocked(),
      inMeeting,
      meetingHadMic,
      quiet: quietWord(),
      nextMeetingAt: number(hook("nextMeetingAt"), null),
      settings: {
        on: p.nyxCare !== false,
        breakMinutes: number(p.nyxCareBreakMinutes, 50),
        water: p.nyxCareWater !== false,
        late: p.nyxCareLate !== false,
        lateHour: number(p.nyxCareLateHour, 22),
      },
    });
    if (out.held) noteHeld(out.held);
    else if (!rules.state().due) heldWord = null;
    awaitsPause = out.awaitsPause;
    if (awaitsPause && micInUse === true) void readMic(MIC_FOLLOW_MS); // is that call over?
    setTired(out.tired);
    setFocus(out.focus);
    sendRings();
    return out.card;
  }

  function noteHeld(word) {
    if (word !== heldWord) log("card held:", word);
    heldWord = word;
  }

  // ── The pet ──

  function setTired(on) {
    if (on === tired) return;
    tired = on;
    hook("setPetTired", on);
  }

  function setFocus(next) {
    const was = focus;
    focus = next;
    if (!!was !== !!next) hook("setPetStill", !!next);
    if (was && !next) hook("ring", "focus", null);
    if ((was && was.endsAt) !== (next && next.endsAt)) push();
  }

  // Sent on every tick: mini mode and a change of pet can hide a ring.
  function sendRings() {
    if (focus) hook("ring", "focus", { start: focus.endsAt, lead: focus.lead, plain: true });
    if (breakMs > 0) hook("ring", "care", { start: lastLook + breakMs, lead: BREAK_MS, plain: true });
    else if (breakRing) hook("ring", "care", null);
    breakRing = breakMs > 0;
  }

  // ── The card ──

  // Brings the card the rules asked for. The pet's walk and the microphone take time, so the rules are asked again
  // before the pet leaves and before the card opens; whoever takes the card down meanwhile clears "coming".
  async function bring() {
    const mine = { timer: null };
    coming = mine;
    const inUse = async (keepMs) => {
      const used = (await readMic(keepMs)) === true;
      if (used && coming === mine) noteHeld("microphone");
      return used;
    };
    let next = (await inUse()) || coming !== mine ? null : look();
    if (coming !== mine) return;
    if (next && VISITS.has(next.kind)) {
      const travel = number(hook("visitPet", "care"), 0);
      if (travel > 0) {
        await new Promise((resolve) => { mine.timer = later(resolve, travel); });
        next = (await inUse(0)) || coming !== mine ? null : look();
        if (coming !== mine) return;
        if (!next) {
          hook("returnPet", "care");
          pauseMs = PAUSE_MS;
        }
      }
    }
    coming = null;
    if (next) open(next);
    schedule();
  }

  function open(next) {
    const p = prefs();
    const introduce = p.nyxCareIntroduced !== true && !introduced;
    try {
      if (!lines) lines = deps.lines || createLines();
      const words = lines.pick({ kind: next.focus ? "focus" : next.kind, minutes: next.minutes, water: next.water },
        hook("themeId"), { humour: p.nyxCareHumour !== false });
      rules.shown(next.kind);
      card = { kind: next.kind, text: words.text, author: words.author, intro: introduce ? INTRO : null, focus: next.focus === true };
      deps.host.open(SURFACE);
    } catch {
      log("the card did not open");
      pauseMs = PAUSE_MS;
      if (card) withdraw();
      else hook("returnPet", "care");
      return;
    }
    log("card shown:", next.kind);
    cardTimer = later(() => { finish(() => rules.closed("timeout")); }, STAYS_MS[next.kind]);
    if (next.kind === "welcome") hook("wavePet");
    if (next.kind === "welcome" || next.focus) hook("gladPet", !!next.focus);
    if (introduce) saveIntroduced();
    push();
  }

  async function saveIntroduced() {
    introduced = true;
    let result = null;
    try { result = await deps.settingsController.applyUpdate("nyxCareIntroduced", true); } catch { /* not saved */ }
    if (!result || result.status !== "ok") log("the introduction was not saved");
  }

  // Every way a card closes comes through here, once per card. The card is forgotten first: closing its window reports
  // back to onClosed, which must not take that for an answer.
  function takeDown(report) {
    card = null;
    cancel(cardTimer);
    cardTimer = null;
    report();
    if (isOpen(SURFACE)) deps.host.close(SURFACE);
    hook("returnPet", "care");
    push();
  }

  // The owner answered, or did not.
  function finish(report) {
    takeDown(report);
    look();
    schedule();
  }

  // The card gives way, on screen or still on its way. It counts as not shown.
  function withdraw() {
    if (coming) {
      cancel(coming.timer);
      coming = null;
      hook("returnPet", "care");
    }
    if (card) takeDown(() => rules.closed("yielded"));
  }

  // The same for something that must not be disturbed: the next visit waits a while.
  function giveWay() {
    if (card || coming) pauseMs = PAUSE_MS;
    withdraw();
  }

  function onClosed(id, reason) {
    if (id !== SURFACE || !card) return;
    if (reason === "crashed") pauseMs = PAUSE_MS;
    finish(() => rules.closed(reason === "crashed" ? "yielded" : "timeout"));
  }

  // ── The clock ──

  function tick() {
    const next = look();
    if (card) void checkCard();
    else if (next && !coming && pauseMs === 0) void bring();
    schedule();
  }

  // A card that is up goes when a call, a full-screen app or the like begins, or the chat covers it.
  async function checkCard() {
    const mine = card;
    const word = quietWord();
    let reason = inMeeting ? "meeting" : word !== "permission" ? word : null;
    if (!reason && (await readMic()) === true) reason = "microphone";
    if (!reason || card !== mine) return;
    noteHeld(reason);
    giveWay();
  }

  function schedule() {
    cancel(timer);
    const quick = card || (awaitsPause && pauseMs === 0 && micInUse !== true);
    timer = later(tick, quick ? QUICK_TICK_MS : TICK_MS);
    if (timer && typeof timer.unref === "function") timer.unref();
  }

  // The rules must see at once that the owner left or came back: a sleeping PC has no ticks.
  function followPower() {
    const monitor = deps.powerMonitor;
    if (!monitor || typeof monitor.on !== "function") return;
    const listeners = {
      suspend: () => { suspended = true; },
      resume: () => { suspended = false; },
      "lock-screen": () => { lockedByEvent = true; },
      "unlock-screen": () => { lockedByEvent = false; suspended = false; },
    };
    for (const [event, note] of Object.entries(listeners)) {
      const listener = () => { note(); tick(); };
      monitor.on(event, listener);
      cleanups.push(() => monitor.off(event, listener));
    }
  }

  function followSwitch() {
    const settings = deps.settingsController;
    if (!settings || typeof settings.subscribeKey !== "function") return;
    cleanups.push(settings.subscribeKey("nyxCare", (on) => {
      if (on === false) {
        if (!card || !card.focus) withdraw(); // the card after a focus timer was asked for
        breakMs = 0;
      }
      tick();
    }));
  }

  const handlers = {
    getState: () => state(),
    answer: (payload) => {
      const button = payload && payload.button;
      if (!card || !BUTTONS[card.kind].includes(button)) return state();
      finish(() => rules.answer(button));
      if (button === "break") {
        breakMs = BREAK_MS;
        sendRings();
      }
      return state();
    },
    startFocus: (payload) => {
      const minutes = payload && payload.minutes;
      if (!FOCUS_MINUTES.includes(minutes)) return { ok: false, error: "The focus timer runs for 25 or 50 minutes." };
      withdraw();
      rules.startFocus(minutes, now());
      look();
      schedule();
      return { ok: true };
    },
    stopFocus: () => {
      rules.stopFocus();
      look();
      schedule();
      return state();
    },
  };

  return {
    handlers,
    // A meeting or reminder card is about to open in the same place.
    yieldCard: giveWay,
    focus: () => state().focus,
    start() {
      if (deps.host && typeof deps.host.onSurfaceClosed === "function") cleanups.push(deps.host.onSurfaceClosed(onClosed));
      followPower();
      followSwitch();
      tick();
    },
    dispose() {
      cancel(timer);
      timer = null;
      for (const off of cleanups.splice(0)) { try { off(); } catch { /* already gone */ } }
      withdraw();
      setTired(false);
      setFocus(null);
      breakMs = 0;
      sendRings();
    },
  };
}

module.exports = { create };
