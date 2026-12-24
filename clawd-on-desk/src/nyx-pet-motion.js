"use strict";

// Which file a pet plays for each movement of Nyx pet life (src/nyx-pet-life.js).
// A theme's movement block (theme-schema normalizeMovementBindings) wins; then
// the reactions and states every theme already has, so a theme without
// movement art still walks with its drag or idle file.
//
//   resolveMotionFile(theme, "walk", { dx: -12 })   -> the left-facing walk file
//   resolveMotionFile(theme, "look", { angle: 90 })  -> the look file facing right, or null

const LOOK_ORDER = ["up", "upRight", "right", "downRight", "down", "downLeft", "left", "upLeft"];

function firstFile(list) {
  return Array.isArray(list) && typeof list[0] === "string" && list[0] ? list[0] : null;
}

function stateFile(theme, state) {
  return firstFile(theme && theme.states && theme.states[state]);
}

function directional(entry, dx) {
  if (!entry || typeof entry !== "object") return null;
  if (dx < 0 && entry.fileLeft) return entry.fileLeft;
  if (dx > 0 && entry.fileRight) return entry.fileRight;
  return entry.file || entry.fileRight || entry.fileLeft || null;
}

function reactionFile(theme, key) {
  const entry = theme && theme.reactions && theme.reactions[key];
  if (!entry || typeof entry !== "object") return null;
  return firstFile(entry.files) || (typeof entry.file === "string" && entry.file) || null;
}

// The look direction nearest an angle in degrees, clockwise from up.
function lookDirection(angle) {
  const a = ((Number(angle) % 360) + 360) % 360;
  return LOOK_ORDER[Math.round(a / 45) % 8];
}

// What to show instead of art that reports an agent, in order.
const INSTEAD = { jump: ["walk"], fall: ["jump", "walk"], wave: ["perch"], failed: ["perch"], walk: ["perch"], run: ["walk", "perch"] };

// options.working: an agent is at work, so its error, question and finished art would say something untrue.
function resolveMotionFile(theme, kind, options = {}) {
  const file = motionFile(theme, kind, options);
  if (!file || !options.working) return file;
  const reports = ["error", "attention", "notification"].map((state) => stateFile(theme, state));
  if (!reports.includes(file)) return file;
  return (INSTEAD[kind] || []).map((k) => motionFile(theme, k, options)).find((f) => f && !reports.includes(f)) || stateFile(theme, "idle");
}

// Art of the pet going left or right. It is for a pet that travels: standing still it looks like running on the spot.
function travelFiles(theme) {
  const movement = (theme && theme.movement) || {};
  const drag = theme && theme.reactions && theme.reactions.drag;
  const files = [movement.walk, movement.run, drag].flatMap((e) => (e ? [e.fileLeft, e.fileRight] : []));
  const resting = stateFile(theme, "idle");
  return new Set(files.filter((f) => f && f !== resting));
}

function motionFile(theme, kind, options) {
  if (!theme) return null;
  const movement = theme.movement || {};
  const dx = Number(options.dx) || 0;
  switch (kind) {
    case "walk":
      return directional(movement.walk, dx)
        || directional(theme.reactions && theme.reactions.drag, dx)
        || stateFile(theme, "roam")
        || stateFile(theme, "idle");
    case "run":
      return directional(movement.run, dx) || motionFile(theme, "walk", options);
    case "jump":
      return (movement.jump && movement.jump.file) || reactionFile(theme, "clickLeft") || stateFile(theme, "attention") || stateFile(theme, "idle");
    case "fall":
      return (movement.fall && movement.fall.file) || motionFile(theme, "jump", options);
    case "wave":
      return (movement.wave && movement.wave.file) || reactionFile(theme, "double") || stateFile(theme, "idle");
    // An activity: the theme's own art for one of its states (sleeping, sweeping, juggling...), else its idle art.
    case "state": {
      const file = stateFile(theme, options.name);
      return file && !travelFiles(theme).has(file) ? file : stateFile(theme, "idle");
    }
    case "failed":
      return reactionFile(theme, "annoyed") || stateFile(theme, "error");
    case "perch":
      return (movement.perch && movement.perch.file) || stateFile(theme, "idle");
    case "look": {
      const look = movement.look;
      if (!look) return null;
      return look[lookDirection(options.angle)] || null;
    }
    default:
      return null;
  }
}

// How long a one-shot movement plays, in ms (jump, wave), or null.
function motionDuration(theme, kind) {
  const entry = theme && theme.movement && theme.movement[kind];
  if (entry && Number.isFinite(entry.duration)) return entry.duration;
  const reaction = kind === "jump" ? "clickLeft" : kind === "wave" ? "double" : kind === "failed" ? "annoyed" : null;
  const r = reaction && theme && theme.reactions && theme.reactions[reaction];
  return r && Number.isFinite(r.duration) ? r.duration : null;
}

module.exports = { resolveMotionFile, motionDuration, travelFiles, lookDirection, LOOK_ORDER };
