"use strict";

// The art deck: every animation a pet has, dealt like cards, so all of them get on screen and none comes twice in a row.
// artItems() lists the distinct files behind a theme's cards in classic settings (states, tiers, reactions, idle extras,
// mini mode); the scene director (nyx-pet-scenes.js) deals one into each scene. Pure: no timers, no Electron.

const { travelFiles } = require("./nyx-pet-motion");

const ALERT_STATES = ["error", "attention", "notification"]; // these report an agent: not dealt while one is working
const KIND_OF_STATE = Object.freeze({
  thinking: "work", working: "work", juggling: "work", sweeping: "work", carrying: "work",
  attention: "happy", error: "stumble", notification: "wait",
});
const MS_OF_KIND = Object.freeze({ idle: 4000, work: 4200, happy: 2800, sing: 4000, touch: 2500, stumble: 2600, wait: 4000, nap: 4500, peek: 2600 });
const MS_MIN = 700;
const MS_MAX = 14000;
// The poses of the chat a pet may also strike by itself, for a theme that has drawings of their own for them. Never
// "listening": it would say the microphone is on.
const KIND_OF_MOOD = Object.freeze({ reading: "idle", remembering: "idle", speaking: "sing", confused: "idle" });
const TALK_MOODS = ["speaking", "confused"]; // not dealt while the chat is open: there they would be an answer
const MINI_STATES = ["mini-peek", "mini-idle", "mini-happy", "mini-working", "mini-alert", "mini-enter", "mini-crabwalk", "mini-enter-sleep", "mini-sleep", "mini-sleep-peek"];

function first(list) {
  return Array.isArray(list) && typeof list[0] === "string" && list[0] ? list[0] : null;
}

function clampMs(ms, kind) {
  return Math.min(MS_MAX, Math.max(MS_MIN, Number.isFinite(ms) && ms > 0 ? ms : MS_OF_KIND[kind]));
}

// [{ files, states, kind, alert, glad, talk, steps: [{ file, ms }] }], one entry per distinct file; the sleep files are one entry,
// played in order. The resting art is left out (the pet shows it between trips), and so is mini art that is also used
// elsewhere: what is left was drawn to hang in from the right screen edge ("peek").
function artItems(theme) {
  if (!theme) return [];
  const states = theme.states || {};
  const timings = theme.timings || {};
  const alerts = new Set(ALERT_STATES.map((s) => first(states[s])).filter(Boolean));
  const resting = first(states.idle);
  const used = new Set([...(resting ? [resting] : []), ...travelFiles(theme)]); // every walk and run shows the travel art
  const items = [];
  const add = (file, kind, ms, state, alert) => {
    if (typeof file !== "string" || !file) return;
    if (used.has(file)) {
      const same = state && items.find((x) => x.files.includes(file));
      if (same) same.states.push(state);
      return;
    }
    used.add(file);
    items.push({ files: [file], states: state ? [state] : [], kind, alert: !!alert || alerts.has(file), steps: [{ file, ms: clampMs(ms, kind) }] });
  };

  const mark = (file, name) => { for (const item of items) if (item.files.includes(file)) item[name] = true; };

  for (const state of ALERT_STATES) add(first(states[state]), KIND_OF_STATE[state], null, state);
  for (const entry of theme.idleAnimations || []) add(entry && entry.file, "idle", entry && entry.duration);
  for (const state of ["thinking", "working", "juggling", "sweeping", "carrying"]) add(first(states[state]), KIND_OF_STATE[state], null, state);
  for (const tier of [...(theme.workingTiers || []), ...(theme.jugglingTiers || [])]) add(tier && tier.file, "work");

  const chain = [
    ["yawning", timings.yawnDuration], ["dozing", 4000], ["collapsing", timings.collapseDuration], ["sleeping", 6000], ["waking", timings.wakeDuration],
  ].map(([state, ms]) => ({ file: first(states[state]), ms: clampMs(ms, "nap") })).filter((s) => s.file && !used.has(s.file));
  if (chain.length) {
    for (const s of chain) used.add(s.file);
    items.push({ files: [...new Set(chain.map((s) => s.file))], states: [], kind: "nap", alert: false, steps: chain });
  }

  // The quick way to sleep, which else only Sleep (do not disturb) shows: down, asleep, awake again.
  const quick = timings.dndSleepTransitionSvg;
  if (typeof quick === "string" && quick && !used.has(quick)) {
    used.add(quick);
    const rest = chain.filter((s) => s.file === first(states.sleeping) || s.file === first(states.waking));
    items.push({ files: [quick], states: [], kind: "nap", alert: false, steps: [{ file: quick, ms: clampMs(timings.dndSleepTransitionDuration, "nap") }, ...rest] });
  }

  for (const reaction of Object.values(theme.reactions || {})) {
    if (!reaction || typeof reaction !== "object") continue;
    for (const file of [reaction.file, reaction.fileLeft, reaction.fileRight, ...(reaction.files || [])]) add(file, "touch", reaction.duration);
  }
  const movement = theme.movement || {};
  for (const slot of ["wave", "jump", "fall", "perch"]) add(movement[slot] && movement[slot].file, "touch", movement[slot] && movement[slot].duration);
  for (const slot of ["walk", "run"]) add(movement[slot] && movement[slot].file, "touch");
  if (theme.rendering && theme.rendering.presence) add(first(states.roam), "touch"); // its own art; elsewhere it is a walk, which looks wrong on the spot
  if (theme.miniMode && theme.miniMode.supported) {
    for (const state of MINI_STATES) add(first((theme.miniMode.states || {})[state]), "peek", null, null, state === "mini-alert" || state === "mini-happy");
    mark(first((theme.miniMode.states || {})["mini-happy"]), "glad");
  }
  for (const [mood, kind] of Object.entries(KIND_OF_MOOD)) add((theme.moods || {})[mood], kind, mood === "reading" ? 5000 : null, mood);
  for (const mood of TALK_MOODS) {
    const own = items.find((x) => x.states.length === 1 && x.states[0] === mood);
    if (own) own.talk = true;
  }
  mark(first(states.attention), "glad"); // may come right after a break or a focus timer, also while an agent works
  return items;
}

function createArtDeck({ random = Math.random } = {}) {
  let queue = []; // item keys still to come, in order
  let signature = null;
  let last = null; // the file played last
  const out = new Map(); // key -> the files of a dealt card not seen on screen yet
  const rest = new Map(); // key -> the same, for a card that came back half played

  const keyOf = (item) => item.files[0];

  function shuffled(list) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1)) % (i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  // The next item allow() accepts. One it refuses keeps its place, so it comes as soon as it may.
  function deal(items, allow = () => true) {
    const list = items || [];
    const sign = list.map(keyOf).join("|");
    if (sign !== signature) {
      signature = sign;
      queue = [];
      last = null;
      out.clear();
      rest.clear();
    }
    const byKey = new Map(list.map((item) => [keyOf(item), item]));
    const playable = (key) => key !== last && allow(byKey.get(key));
    let key = queue.find(playable);
    if (!key) {
      queue.push(...shuffled([...byKey.keys()].filter((k) => !queue.includes(k))));
      key = queue.find(playable);
    }
    if (!key) return null;
    const item = byKey.get(key);
    const unseen = rest.get(key);
    note(item);
    if (!unseen) return item;
    out.set(key, unseen);
    return { ...item, steps: item.steps.slice(item.steps.findIndex((s) => unseen.has(s.file))) };
  }

  // An item played for another reason counts as dealt.
  function note(item) {
    if (!item) return;
    queue = queue.filter((k) => k !== keyOf(item));
    last = keyOf(item);
    rest.delete(last);
    out.set(last, new Set(item.files));
  }

  // This file has been on screen.
  function shown(file) {
    for (const [key, unseen] of out) if (unseen.delete(file) && !unseen.size) out.delete(key);
  }

  // Cards dealt for a trip that ended before they were seen go back in, behind what is still to come, a half played one
  // with the part that is missing. Called before the next trip is planned.
  function takeBack() {
    for (const [key, unseen] of out) {
      if (!queue.includes(key)) queue.push(key);
      rest.set(key, unseen);
    }
    out.clear();
  }

  return { deal, note, shown, takeBack, get last() { return last; } };
}

module.exports = { artItems, createArtDeck };
