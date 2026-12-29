"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createCountdown } = require("../src/nyx-pet-countdown");

test("the ring sits snugly around the pet and stays inside its window", () => {
  const style = {};
  const element = { hidden: true, style, querySelector: (s) => (s === "span" ? {} : { style: {} }) };
  const ring = createCountdown({ element, now: () => 0, viewport: () => ({ width: 173, height: 173 }), setInterval: () => 1, clearInterval: () => {} });
  ring.show({ start: 1000, lead: 1000, pet: { x: 60, y: 80, width: 50, height: 60 } });
  assert.deepEqual([style.left, style.top, style.width], ["41.5px", "66.5px", "87px"]);
  ring.show({ start: 1000, lead: 1000, pet: { x: 60, y: 140, width: 50, height: 60 } });
  assert.equal(style.top, "78px");
});

test("the ring fills toward the start, reads now after it, and leaves nothing running when removed", () => {
  const arc = { style: {} };
  const label = {};
  const element = { hidden: true, querySelector: (s) => (s === "span" ? label : arc) };
  let time = 0;
  let tick = null;
  const ring = createCountdown({ element, now: () => time, setInterval: (fn) => { tick = fn; return 1; }, clearInterval: () => { tick = null; } });
  ring.show({ start: 300000, lead: 300000 });
  assert.equal(element.hidden, false);
  assert.equal(label.textContent, "5 min");
  assert.equal(Number(arc.style.strokeDashoffset), Number(arc.style.strokeDasharray));
  time = 150000;
  tick();
  assert.equal(label.textContent, "3 min");
  assert.ok(Math.abs(arc.style.strokeDashoffset - arc.style.strokeDasharray / 2) < 0.001);
  time = 310000;
  tick();
  assert.equal(label.textContent, "now");
  assert.equal(Number(arc.style.strokeDashoffset), 0);
  ring.show(null);
  assert.deepEqual([element.hidden, tick], [true, null]);
});

test("a plain ring shows the minutes left, then hides and stops its timer", () => {
  const label = {};
  const element = { hidden: true, querySelector: (s) => (s === "span" ? label : { style: {} }) };
  let time = 0;
  let tick = null;
  const ring = createCountdown({ element, now: () => time, setInterval: (fn) => { tick = fn; return 1; }, clearInterval: () => { tick = null; } });
  const info = { start: 300000, lead: 300000, plain: true };
  ring.show(info);
  time = 299000;
  tick();
  assert.deepEqual([element.hidden, label.textContent], [false, "1 min"]);
  time = 300000;
  tick();
  assert.deepEqual([element.hidden, tick, label.textContent], [true, null, "1 min"]);
  ring.show(info);
  assert.deepEqual([element.hidden, tick], [true, null]);
});
