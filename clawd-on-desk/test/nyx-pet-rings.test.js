"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createRings } = require("../src/nyx-pet-rings");

const MIN = 60000;
const MEETING = { start: 5 * MIN, lead: 5 * MIN };
const FOCUS = { start: 25 * MIN, lead: 25 * MIN, plain: true };
const BREAK = { start: 5 * MIN, lead: 5 * MIN, plain: true };

function setup() {
  const r = { time: 0, sent: [], blocked: false };
  r.rings = createRings({ now: () => r.time, send: (info) => { r.sent.push(info); return !r.blocked; } });
  return r;
}

test("a calendar without a meeting does not remove a focus ring", () => {
  const r = setup();
  r.rings.set("focus", FOCUS);
  r.rings.set("calendar", null);
  r.rings.set("calendar", null);
  assert.deepEqual(r.sent, [FOCUS]);
});

test("a meeting ring covers focus, and focus returns when it goes", () => {
  const r = setup();
  r.rings.set("focus", FOCUS);
  r.rings.set("calendar", MEETING);
  r.rings.set("focus", FOCUS);
  r.rings.set("calendar", null);
  assert.deepEqual(r.sent, [FOCUS, MEETING, FOCUS]);
});

test("a break ring waits behind focus", () => {
  const r = setup();
  r.rings.set("care", BREAK);
  r.rings.set("focus", FOCUS);
  r.rings.set("care", BREAK);
  r.rings.set("focus", null);
  assert.deepEqual(r.sent, [BREAK, FOCUS, BREAK]);
});

test("the owner on show is sent again on each of its sets, and clearing the last one sends null", () => {
  const r = setup();
  const later = { ...MEETING, start: 6 * MIN };
  r.rings.set("calendar", MEETING);
  r.rings.set("calendar", MEETING);
  r.rings.set("calendar", later);
  r.rings.set("calendar", null);
  assert.deepEqual(r.sent, [MEETING, MEETING, later, null]);
});

test("a plain ring that ended under a meeting ring does not come back", () => {
  const r = setup();
  r.rings.set("care", BREAK);
  r.rings.set("calendar", MEETING);
  r.time = BREAK.start;
  r.rings.set("calendar", null);
  r.time = 0; // the PC clock was set back
  r.rings.set("calendar", null);
  assert.deepEqual(r.sent, [BREAK, MEETING, null]);
});

test("a meeting ring outlives its start", () => {
  const r = setup();
  r.rings.set("calendar", MEETING);
  r.time = MEETING.start + MIN;
  r.rings.set("calendar", MEETING);
  assert.deepEqual(r.sent, [MEETING, MEETING]);
});

test("a ring that could not be shown is tried again on the next set of any owner", () => {
  const r = setup();
  r.blocked = true;
  r.rings.set("focus", FOCUS);
  r.blocked = false;
  r.rings.set("calendar", null);
  r.rings.set("calendar", null);
  assert.deepEqual(r.sent, [FOCUS, FOCUS]);
});
