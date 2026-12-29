"use strict";

// Who owns the ring around the pet (nyx-pet-countdown.js draws it). A meeting covers a focus timer, which covers a
// break; what is covered comes back when the one above it goes, unless it has ended meanwhile.
//
// Owners set their ring again on every check while it runs, since mini mode and a change of pet can hide it.
//
// send(info) gets the ring to show, or null for none. It returns false when the ring cannot be shown just now; the
// next set of any owner then sends it again.

const OWNERS = ["calendar", "focus", "care"]; // first wins

function createRings({ send, now = Date.now }) {
  const rings = new Map();
  let shown = null; // the owner last sent, null for no ring, undefined when it could not be shown

  // A plain ring ends at its start time and hides itself there, so it is forgotten for good.
  function dropEnded() {
    for (const [owner, info] of rings) if (info.plain && info.start <= now()) rings.delete(owner);
  }

  function set(owner, info) {
    if (info) rings.set(owner, info);
    else rings.delete(owner);
    dropEnded();
    const winner = OWNERS.find((name) => rings.has(name)) || null;
    if (winner === shown && winner !== owner) return;
    shown = send(winner ? rings.get(winner) : null) === false ? undefined : winner;
  }

  return { set };
}

module.exports = { createRings };
