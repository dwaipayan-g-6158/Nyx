"use strict";

// Scenes: what the pet does on a trip. A scene is a place and an activity: the theme's own art for it, a particle
// effect and a body motion, so every pet can play every one. What happened on screen and the app in front choose among
// them; the last MEMORY scenes are not repeated. Pure: nyx-pet-life.js runs the legs this returns.

const { nearCursor, CURSOR_PLAN_MARGIN_PX } = require("./nyx-pet-rescue");
const { isOuterEdge } = require("./nyx-pet-world");

const MEMORY = 20;
const CLASSIC_SHARE = 0.3; // of ordinary trips: left to planTrip (monitor visits, peeks, slips, several stops)
const WALK_MAX_PX = 420; // further than this along a ledge, the pet runs
const LEVEL_PX = 6;

// art: a theme state (never error, notification, thinking or working: those report agents); null is the resting art.
const ACTIVITIES = Object.freeze({
  nap:       { art: "sleeping", ms: 7000 },
  sweep:     { art: "sweeping", ms: 4200, spark: "dust", at: "feet" },
  juggle:    { art: "juggling", ms: 4500, spark: "sparkle", at: "head" },
  parcel:    { art: "carrying", ms: 3600 },
  cheer:     { art: "attention", ms: 2400, spark: "confetti", at: "head" },
  love:      { art: "attention", ms: 2800, spark: "hearts", at: "head" },
  hum:       { art: null, ms: 5000, spark: "notes", at: "head", sway: 6 },
  bubbles:   { art: null, ms: 5000, spark: "bubbles", sway: 3 },
  stargaze:  { art: null, ms: 6000, spark: "stars", at: "head" },
  fireflies: { art: null, ms: 6000, spark: "fireflies", sway: 2 },
  twinkle:   { art: null, ms: 3200, spark: "sparkle" },
  dance:     { art: "juggling", ms: 4000, spark: "notes", at: "head", sway: 9 },
});
const PLACES = Object.freeze(["here", "stroll", "cornerLeft", "cornerRight", "beside", "under", "top"]);

const BY_EVENT = Object.freeze({
  opened:    { places: ["top", "beside", "under"], acts: ["cheer", "twinkle", "love", "juggle"] },
  closed:    { places: ["under", "here", "stroll"], acts: ["sweep", "bubbles", "parcel", "twinkle"] },
  moved:     { places: ["beside", "top", "under"], acts: ["dance", "twinkle", "cheer", "parcel"] },
  maximised: { places: ["cornerLeft", "cornerRight"], acts: ["nap", "stargaze", "hum", "bubbles"] },
});
const BY_CATEGORY = Object.freeze({
  code: ["juggle", "hum", "stargaze", "twinkle"],
  terminal: ["sweep", "parcel", "juggle"],
  browser: ["bubbles", "love", "twinkle", "parcel"],
  chat: ["love", "cheer", "hum"],
  writing: ["hum", "stargaze", "bubbles", "parcel"],
  numbers: ["juggle", "parcel", "sweep"],
  slides: ["cheer", "juggle", "dance"],
  mail: ["parcel", "love", "sweep"],
  media: ["dance", "hum", "cheer"],
  files: ["parcel", "sweep", "twinkle"],
  design: ["twinkle", "juggle", "bubbles"],
});

function timeOfDay(hour) {
  if (hour >= 22 || hour < 6) return "night";
  if (hour >= 18) return "evening";
  return hour < 11 ? "morning" : "day";
}
const BY_TIME = Object.freeze({
  night: ["nap", "fireflies", "stargaze"],
  evening: ["fireflies", "stargaze", "hum"],
  morning: ["cheer", "sweep", "dance"],
  day: [],
});

function createSceneDirector(options = {}) {
  const random = options.random || Math.random;
  const clock = options.clock || (() => new Date());
  const enabled = options.enabled || (() => true);
  const category = options.category || (() => "other");
  const recent = [];
  const classicShare = options.classicShare != null ? options.classicShare : CLASSIC_SHARE;

  function spotFor(place, ctx, here) {
    const { feet, halfWidth, ledges, event } = ctx;
    const floors = ledges.filter((l) => l.kind === "floor" && l.right - l.left > halfWidth * 2);
    const floor = (x) => floors.find((l) => x >= l.left && x <= l.right) || null;
    const own = floor(feet.x) || floors[0];
    if (!own) return null;
    const on = (ledge, x) => ({ ledge, x: Math.min(ledge.right - halfWidth, Math.max(ledge.left + halfWidth, x)), y: ledge.y });
    const subject = event && event.window;
    const tops = ledges.filter((l) => l.kind === "window" && l.right - l.left > halfWidth * 2);
    if (place === "here") return here ? { ledge: here, x: feet.x, y: here.y } : null;
    if (place === "stroll") {
      const ledge = here || own;
      return on(ledge, ledge.left + random() * (ledge.right - ledge.left));
    }
    if (place === "cornerLeft" || place === "cornerRight") {
      const side = place === "cornerLeft" ? "left" : "right";
      const areas = ctx.workAreas || [];
      const wall = areas[own.displayIndex] && isOuterEdge(areas[own.displayIndex], side, areas);
      // Only an outer screen edge is something to lean on; next to another monitor the pet just sits there.
      return { ...on(own, own[side]), lean: wall ? (side === "left" ? -9 : 9) : 0 };
    }
    if (place === "top") {
      const mine = subject && tops.find((l) => l.windowId === subject.id);
      const ledge = mine || (tops.length ? tops[Math.floor(random() * tops.length) % tops.length] : null);
      return ledge ? on(ledge, random() < 0.5 ? ledge.left : ledge.right) : null;
    }
    if (!subject) return null;
    const under = floor(subject.x + subject.width / 2);
    if (!under) return null;
    // under: only in a real gap below the window, so the pet never stands on its content
    if (place === "under") return subject.y + subject.height <= under.y - ctx.height ? on(under, subject.x + subject.width / 2) : null;
    // beside: lean against the window's side, where it reaches down near the floor
    if (subject.y + subject.height < under.y - ctx.height) return null;
    const sides = [{ x: subject.x - halfWidth, lean: 9 }, { x: subject.x + subject.width + halfWidth, lean: -9 }]
      .filter((s) => s.x - halfWidth >= under.left && s.x + halfWidth <= under.right);
    if (!sides.length) return null;
    const side = sides[Math.floor(random() * sides.length) % sides.length];
    return { ...on(under, side.x), lean: side.lean };
  }

  function travel(ctx, spot, here) {
    const dx = Math.abs(spot.x - ctx.feet.x);
    const to = { x: spot.x, y: spot.y };
    if (here && here.kind === spot.ledge.kind && Math.abs(here.y - spot.y) <= LEVEL_PX
      && spot.x >= here.left && spot.x <= here.right) {
      if (dx < 2) return [];
      return [{ type: dx > WALK_MAX_PX ? "run" : "walk", to, noLook: true }];
    }
    if (ctx.reducedMotion) return null; // no leaps under reduced motion
    return [{ type: "jump", to, ledge: spot.ledge, trail: ctx.feet.y - spot.y > 300 || dx > 900 }];
  }

  function order(ctx) {
    const hour = clock().getHours();
    const byEvent = ctx.event && BY_EVENT[ctx.event.type];
    const fitting = [
      ...(byEvent ? byEvent.acts : []),
      ...(BY_CATEGORY[(ctx.event && ctx.event.category) || category()] || []),
      ...BY_TIME[timeOfDay(hour)],
    ];
    // What fits is listed once for each reason it fits, on top of one place for everything: fitting is likelier, and
    // nothing is ever shut out.
    const acts = [...fitting, ...Object.keys(ACTIVITIES)];
    const places = byEvent ? byEvent.places : PLACES;
    return { acts, places };
  }

  function direct(ctx) {
    if (!enabled()) return null;
    if (!ctx.event && random() < classicShare) return null;
    const here = ctx.ledges.find((l) => ctx.feet.x >= l.left && ctx.feet.x <= l.right && Math.abs(l.y - ctx.feet.y) <= LEVEL_PX) || null;
    const { acts, places } = order(ctx);
    const pick = (list) => list[Math.floor(random() * list.length) % list.length];
    // Draw until a scene that is new and possible turns up; the fallback places cover an event with no room near it.
    for (let attempt = 0; attempt < 60; attempt++) {
      const name = pick(acts);
      const place = pick(attempt < 30 ? places : PLACES);
      const key = name + "@" + place;
      if (recent.includes(key) || (recent.length && recent[recent.length - 1].startsWith(name + "@"))) continue;
      const spot = spotFor(place, ctx, here);
      if (!spot || nearCursor(spot, ctx.halfWidth, ctx.height, ctx.cursor, CURSOR_PLAN_MARGIN_PX)) continue;
      const moves = travel(ctx, spot, here);
      if (!moves) continue;
      recent.push(key);
      if (recent.length > MEMORY) recent.shift();
      const a = ACTIVITIES[name];
      const act = { type: "act", art: a.art, ms: a.ms, spark: a.spark, at: a.at, sway: a.sway, ledge: spot.ledge };
      // In a corner or against a window the pet leans on it, unless the activity already moves the body.
      if (spot.lean && !a.sway && name !== "nap") act.lean = spot.lean;
      return { legs: [...moves, act, { type: "home" }], label: key };
    }
    return null;
  }

  return { direct, get recent() { return [...recent]; } };
}

module.exports = { createSceneDirector, ACTIVITIES, PLACES, MEMORY, timeOfDay };
