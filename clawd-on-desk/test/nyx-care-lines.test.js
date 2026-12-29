"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { mannerOf, createLines, LINES, WATER_TAIL, JOKES, QUOTES } = require("../src/nyx-care-lines");

const MOMENTS = ["break", "water", "meeting", "late", "welcome", "focus"];
const MANNERS = ["calm", "warm", "dry"];
const BANNED = /\b(?:should have|lazy|streak|goal|litre|liter|glasses|calorie|posture|weight)\b|\bagain\?/i;
const LOUD = /[!\p{Extended_Pictographic}]/u;
const fill = (text) => text.replaceAll("{minutes}", "120");

// A repeatable stand-in for Math.random.
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

const lines = MOMENTS.flatMap((moment) => MANNERS.flatMap((manner) => LINES[moment][manner].map((text) => ({ moment, manner, text }))));

test("each pet speaks in its own manner", () => {
  for (const id of ["vigil", "quorum", "choir", "null", "tide", "refrain", "medusa", "rime", "relief"]) assert.equal(mannerOf(id), "calm", id);
  for (const id of ["shroud", "ichor", "thorn", "maw", "tempest"]) assert.equal(mannerOf(id), "dry", id);
  for (const id of ["cybercat", "prompt-penguin", "pip", "helio", "my-own-pet", "constructor", undefined, null]) assert.equal(mannerOf(id), "warm", String(id));
});

test("there are enough words for every moment and manner", () => {
  assert.deepEqual(Object.keys(LINES).sort(), [...MOMENTS].sort());
  for (const moment of MOMENTS) {
    assert.deepEqual(Object.keys(LINES[moment]).sort(), [...MANNERS].sort());
    for (const manner of MANNERS) assert.ok(LINES[moment][manner].length >= 10, moment + " " + manner);
  }
  assert.equal(JOKES.warm.length, 40);
  assert.equal(JOKES.dry.length, 40);
  assert.equal(QUOTES.length, 40);
});

test("every text fits its card", () => {
  for (const text of [...lines.map((l) => l.text), ...JOKES.warm, ...JOKES.dry]) assert.ok(fill(text).length <= 120, text);
  for (const { text, author } of QUOTES) assert.ok((text + " " + author).length <= 160, text);
  for (const { moment, manner, text } of lines) {
    if (!["break", "meeting", "focus"].includes(moment)) continue;
    const whole = fill(text) + " " + WATER_TAIL[manner];
    assert.ok(whole.length <= 120, whole.length + ": " + whole);
  }
});

test("nothing is said twice", () => {
  const all = [...lines.map((l) => l.text), ...JOKES.warm, ...JOKES.dry, ...QUOTES.map((q) => q.text)].map((t) => t.toLowerCase());
  assert.deepEqual(all.filter((t, i) => all.indexOf(t) !== i), []);
});

test("every quote names its author and where it was checked", () => {
  for (const q of QUOTES) {
    assert.ok(q.author && q.source, q.text);
    assert.ok(Number.isInteger(q.died) && q.died < 1950, q.author);
  }
});

test("no scolding and no counting", () => {
  for (const text of [...lines.map((l) => l.text), ...Object.values(WATER_TAIL), ...JOKES.warm, ...JOKES.dry, ...QUOTES.map((q) => q.text)]) {
    assert.doesNotMatch(text, BANNED);
  }
});

test("calm and dry pets never raise their voice", () => {
  const quiet = lines.filter((l) => l.manner !== "warm").map((l) => l.text);
  for (const text of [...quiet, WATER_TAIL.calm, WATER_TAIL.dry, ...JOKES.dry]) assert.doesNotMatch(text, LOUD);
});

test("only break lines ask for the minutes", () => {
  for (const { moment, text } of lines) if (moment !== "break") assert.doesNotMatch(text, /[{}]/);
});

test("the minutes are filled in", () => {
  const { pick } = createLines({ random: seeded(1) });
  const said = LINES.break.warm.map(() => pick({ kind: "break", minutes: 55, water: false }, "pip", { humour: true }));
  assert.ok(said.some(({ text }) => text.includes("55 minutes")));
  for (const { text, author } of said) {
    assert.doesNotMatch(text, /[{}]/);
    assert.equal(author, null);
  }
});

test("a break card that names water says so, a water card does not repeat it", () => {
  const { pick } = createLines({ random: seeded(2) });
  for (const kind of ["break", "meeting", "focus"]) {
    assert.ok(pick({ kind, minutes: 50, water: true }, "vigil", { humour: true }).text.endsWith(" " + WATER_TAIL.calm), kind);
    assert.ok(!pick({ kind, minutes: 50, water: false }, "vigil", { humour: true }).text.endsWith(WATER_TAIL.calm), kind);
  }
  assert.ok(LINES.water.calm.includes(pick({ kind: "water", minutes: 50, water: true }, "vigil", { humour: true }).text));
});

test("a set is used up before a line comes back", () => {
  const { pick } = createLines({ random: seeded(3) });
  const set = LINES.late.dry;
  for (let round = 0; round < 3; round += 1) {
    const said = set.map(() => pick({ kind: "late", minutes: 40, water: false }, "maw", { humour: true }).text);
    assert.deepEqual([...said].sort(), [...set].sort());
  }
});

test("a new round never opens with the line that closed the last one", () => {
  const { pick } = createLines({ random: seeded(7) });
  let before = null;
  for (let i = 0; i < 2000; i += 1) {
    const { text } = pick({ kind: "late", minutes: 40, water: false }, "maw", { humour: true });
    assert.notEqual(text, before);
    before = text;
  }
});

test("a verse is stored with line breaks, not slashes", () => {
  assert.ok(QUOTES.some((q) => q.text.includes("\n")));
  for (const { text } of QUOTES) assert.doesNotMatch(text, / \/ /);
});

test("jokes and quotes are used up before one comes back", () => {
  const { pick } = createLines({ random: seeded(4) });
  const jokes = [];
  const quotes = [];
  while (jokes.length < 40 || quotes.length < 40) {
    const { text, author } = pick({ kind: "welcome", minutes: 0, water: false }, "pip", { humour: true });
    if (author) quotes.push(text);
    else if (JOKES.warm.includes(text)) jokes.push(text);
  }
  assert.equal(new Set(jokes.slice(0, 40)).size, 40);
  assert.equal(new Set(quotes.slice(0, 40)).size, 40);
});

test("a welcome is humour about half the time, a joke as often as a quote", () => {
  for (const [id, jokes] of [["pip", JOKES.warm], ["thorn", JOKES.dry], ["vigil", JOKES.dry]]) {
    const { pick } = createLines({ random: seeded(5) });
    const count = { line: 0, joke: 0, quote: 0 };
    for (let i = 0; i < 2000; i += 1) {
      const { text, author } = pick({ kind: "welcome", minutes: 0, water: false }, id, { humour: true });
      if (author) {
        assert.ok(QUOTES.some((q) => q.text === text && q.author === author));
        count.quote += 1;
      } else if (jokes.includes(text)) count.joke += 1;
      else {
        assert.ok(LINES.welcome[mannerOf(id)].includes(text), text);
        count.line += 1;
      }
    }
    assert.ok(Math.abs(count.line - 1000) < 120, JSON.stringify(count));
    assert.ok(Math.abs(count.joke - 500) < 120, JSON.stringify(count));
    assert.ok(Math.abs(count.quote - 500) < 120, JSON.stringify(count));
  }
});

test("without humour, and at every other moment, there is no joke or quote", () => {
  const { pick } = createLines({ random: seeded(6) });
  for (let i = 0; i < 200; i += 1) {
    const { text, author } = pick({ kind: "welcome", minutes: 0, water: false }, "pip", { humour: false });
    assert.equal(author, null);
    assert.ok(LINES.welcome.warm.includes(text), text);
    const other = pick({ kind: "late", minutes: 40, water: false }, "pip", { humour: true });
    assert.ok(LINES.late.warm.includes(other.text), other.text);
  }
});
