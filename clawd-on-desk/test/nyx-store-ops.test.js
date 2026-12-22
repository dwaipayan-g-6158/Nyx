"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { emptyDoc, applyOps, pruneDoc, needsPrune } = require("../src/nyx-store-ops");

const ctx = { now: () => 1000, newId: () => "n1" };
const note = { text: "Prefers concise answers", category: "preferences", tags: ["style"] };

test("add creates a complete note", () => {
  const doc = applyOps(emptyDoc(), [{ op: "add", collection: "notes", value: note }], ctx);
  assert.deepEqual(doc.notes, [{ id: "n1", text: "Prefers concise answers", category: "preferences", tags: ["style"], pinned: false, createdAt: 1000 }]);
});

test("unknown collection throws", () => {
  assert.throws(() => applyOps(emptyDoc(), [{ op: "add", collection: "secrets", value: {} }], ctx), /unknown collection/);
});

test("note text over 400 characters throws", () => {
  assert.throws(() => applyOps(emptyDoc(), [{ op: "add", collection: "notes", value: { text: "x".repeat(401) } }], ctx), /too long/);
});

test("set merges fields and keeps the id", () => {
  const doc = applyOps(emptyDoc(), [{ op: "add", collection: "notes", value: note }], ctx);
  const next = applyOps(doc, [{ op: "set", collection: "notes", id: "n1", value: { id: "other", pinned: true, text: "Short" } }], ctx);
  assert.deepEqual(next.notes[0], { ...doc.notes[0], pinned: true, text: "Short" });
});

test("remove of a missing id is a no-op", () => {
  const doc = applyOps(emptyDoc(), [{ op: "add", collection: "notes", value: note }], ctx);
  assert.deepEqual(applyOps(doc, [{ op: "remove", collection: "notes", id: "missing" }], ctx), doc);
  assert.deepEqual(applyOps(doc, [{ op: "remove", collection: "notes", id: "n1" }], ctx).notes, []);
});

test("setSetting accepts only known settings", () => {
  let doc = applyOps(emptyDoc(), [
    { op: "setSetting", key: "recall", value: true },
    { op: "setSetting", key: "incognito", value: true },
    { op: "setSetting", key: "historyDays", value: 7 },
  ], ctx);
  assert.deepEqual(doc.settings, { recall: true, incognito: true, historyDays: 7 });
  assert.throws(() => applyOps(doc, [{ op: "setSetting", key: "theme", value: "x" }], ctx), /unknown setting/);
});

test("the input document is not mutated", () => {
  const doc = applyOps(emptyDoc(), [{ op: "add", collection: "notes", value: note }], ctx);
  const before = JSON.parse(JSON.stringify(doc));
  applyOps(doc, [
    { op: "set", collection: "notes", id: "n1", value: { tags: ["a"] } },
    { op: "add", collection: "tasks", value: { text: "Call mum" } },
    { op: "add", collection: "conversations", value: { title: "Hi", messages: [{ role: "user", content: "x", at: 1 }] } },
    { op: "setSetting", key: "recall", value: true },
    { op: "remove", collection: "notes", id: "n1" },
  ], ctx);
  assert.deepEqual(doc, before);
});

test("the 201st note throws", () => {
  let i = 0;
  const many = Array.from({ length: 200 }, () => ({ op: "add", collection: "notes", value: { text: "n" } }));
  const doc = applyOps(emptyDoc(), many, { now: () => 1, newId: () => "id" + i++ });
  assert.equal(doc.notes.length, 200);
  assert.throws(() => applyOps(doc, [{ op: "add", collection: "notes", value: { text: "n" } }], ctx), /limit/);
});

test("tasks and conversations get defaults and validation", () => {
  const doc = applyOps(emptyDoc(), [
    { op: "add", collection: "tasks", value: { text: "Call mum" } },
    { op: "add", collection: "conversations", value: { title: "Hi" } },
  ], ctx);
  assert.deepEqual(doc.tasks[0], { id: "n1", text: "Call mum", due: null, done: false, source: "manual", createdAt: 1000 });
  assert.deepEqual(doc.conversations[0], { id: "n1", title: "Hi", pinned: false, createdAt: 1000, updatedAt: 1000, messages: [] });
  assert.throws(() => applyOps(emptyDoc(), [{ op: "add", collection: "tasks", value: { text: "x".repeat(181) } }], ctx), /too long/);
  assert.throws(() => applyOps(emptyDoc(), [{ op: "add", collection: "notes", value: { text: "x", category: "work" } }], ctx), /category/);
  assert.throws(() => applyOps(emptyDoc(), [{ op: "add", collection: "conversations", value: { messages: [{ role: "system", content: "x", at: 1 }] } }], ctx), /role/);
});

test("a task keeps its optional repeat, repeatDay and snoozed, and drops what it does not know", () => {
  const add = (value) => applyOps(emptyDoc(), [{ op: "add", collection: "tasks", value }], ctx).tasks[0];
  assert.deepEqual(add({ text: "Pay rent", due: 5000, repeat: "monthly", repeatDay: 31, snoozed: 6000 }), { id: "n1", text: "Pay rent", due: 5000, done: false, source: "manual", createdAt: 1000, repeat: "monthly", repeatDay: 31, snoozed: 6000 });
  assert.deepEqual(add({ text: "Stretch", due: 5000, repeat: "weekdays", repeatDay: 3 }), { id: "n1", text: "Stretch", due: 5000, done: false, source: "manual", createdAt: 1000, repeat: "weekdays" }, "repeatDay is for monthly only");
  assert.equal("repeat" in add({ text: "Later", due: 5000, repeat: "yearly" }), false, "an unknown repeat is dropped, not refused");
  assert.equal("repeat" in add({ text: "No time", repeat: "daily" }), false, "a repeat needs a due time");
  assert.equal("repeatDay" in add({ text: "Pay", due: 5000, repeat: "monthly", repeatDay: 40 }), false);
  assert.equal("snoozed" in add({ text: "Odd", snoozed: "soon" }), false);
});

const DAY = 86400000;
const NOW = 100 * DAY;
const conv = (id, ageDays, extra = {}) => ({ id, title: id, pinned: false, createdAt: NOW - ageDays * DAY, updatedAt: NOW - ageDays * DAY, messages: [], ...extra });
const docWith = (conversations, settings = {}) => ({ ...emptyDoc(), conversations, settings: { ...emptyDoc().settings, ...settings } });

test("pruneDoc keeps exactly 30 days and pinned", () => {
  const doc = docWith([conv("old", 31), conv("edge", 30), conv("new", 29), conv("pin", 400, { pinned: true }), conv("fresh", 0)]);
  assert.deepEqual(pruneDoc(doc, NOW).conversations.map(c => c.id), ["edge", "new", "pin", "fresh"]);
  assert.deepEqual(pruneDoc(docWith([conv("a", 8), conv("b", 6)], { historyDays: 7 }), NOW).conversations.map(c => c.id), ["b"]);
});

test("pruneDoc keeps a conversation that has a recent message even when updatedAt is stale", () => {
  const recent = { role: "user", content: "hi", at: NOW - DAY };
  const stale = conv("stale", 90, { messages: [{ role: "user", content: "old", at: NOW - 90 * DAY }, recent] });
  const doc = docWith([stale, conv("gone", 90, { messages: [{ role: "user", content: "old", at: NOW - 90 * DAY }] })]);
  assert.deepEqual(pruneDoc(doc, NOW).conversations.map(c => c.id), ["stale"]);
});

test("pruneDoc does not mutate its input and leaves the other collections alone", () => {
  const doc = docWith([conv("old", 40)]);
  doc.notes.push({ id: "n", text: "kept", category: "general", tags: [], pinned: false, createdAt: 1 });
  const before = JSON.parse(JSON.stringify(doc));
  const out = pruneDoc(doc, NOW);
  assert.deepEqual(doc, before);
  assert.deepEqual(out.notes, doc.notes);
  assert.deepEqual(out.conversations, []);
});

test("needsPrune is true only for an old unpinned conversation or an old unpinned message", () => {
  const msg = ageDays => ({ role: "user", content: "x", at: NOW - ageDays * DAY });
  assert.equal(needsPrune(emptyDoc(), NOW), false);
  assert.equal(needsPrune(docWith([conv("a", 29), conv("b", 30), conv("p", 400, { pinned: true, messages: [msg(400)] })]), NOW), false);
  assert.equal(needsPrune(docWith([conv("a", 31)]), NOW), true);
  assert.equal(needsPrune(docWith([conv("a", 1, { messages: [msg(31), msg(1)] })]), NOW), true);
  assert.equal(needsPrune(docWith([conv("a", 1, { messages: [msg(30)] })]), NOW), false);
  assert.equal(needsPrune(docWith([conv("a", 10)], { historyDays: 7 }), NOW), true);
});

test("incognito drops conversation writes and nothing else", () => {
  const incognito = docWith([], { incognito: true });
  const c = { title: "Hi", messages: [{ role: "user", content: "hello", at: 1 }] };
  assert.deepEqual(applyOps(incognito, [{ op: "add", collection: "conversations", value: c }], ctx).conversations, []);
  const withConv = { ...incognito, conversations: [conv("c1", 0)] };
  assert.deepEqual(applyOps(withConv, [{ op: "set", collection: "conversations", id: "c1", value: { title: "Renamed" } }], ctx), withConv);
  const mixed = applyOps(incognito, [
    { op: "add", collection: "notes", value: { text: "kept" } },
    { op: "add", collection: "tasks", value: { text: "kept too" } },
    { op: "add", collection: "conversations", value: c },
  ], ctx);
  assert.deepEqual([mixed.notes.length, mixed.tasks.length, mixed.conversations.length], [1, 1, 0]);
  assert.deepEqual(applyOps(withConv, [{ op: "remove", collection: "conversations", id: "c1" }], ctx).conversations, []);
  assert.throws(() => applyOps(incognito, [{ op: "add", collection: "secrets", value: {} }], ctx), /unknown collection/);
});

test("incognito is checked against the running document inside one batch", () => {
  const off = docWith([]);
  const c = { title: "Hi", messages: [] };
  const batch = [
    { op: "add", collection: "conversations", value: c },
    { op: "setSetting", key: "incognito", value: true },
    { op: "add", collection: "conversations", value: { ...c, title: "Dropped" } },
    { op: "setSetting", key: "incognito", value: false },
    { op: "add", collection: "conversations", value: { ...c, title: "Back" } },
  ];
  assert.deepEqual(applyOps(off, batch, ctx).conversations.map(x => x.title), ["Hi", "Back"]);
});

test("a conversation keeps a localOnly marker through add, set and validation, and only a true one", () => {
  const { validateDoc } = require("../src/nyx-store-ops");
  const msg = { role: "user", content: "x", at: 1 };
  const added = applyOps(emptyDoc(), [{ op: "add", collection: "conversations", value: { title: "Snip", messages: [msg], localOnly: true } }], ctx);
  assert.equal(added.conversations[0].localOnly, true);
  // A later save that does not name the marker keeps it.
  const renamed = applyOps(added, [{ op: "set", collection: "conversations", id: "n1", value: { title: "Renamed", messages: [msg, msg] } }], ctx);
  assert.equal(renamed.conversations[0].localOnly, true);
  assert.equal(validateDoc(JSON.parse(JSON.stringify(renamed))).conversations[0].localOnly, true);
  // Anything but true is not stored, so an unmarked conversation keeps its old shape.
  for (const localOnly of [false, "yes", 1, undefined]) {
    const doc = applyOps(emptyDoc(), [{ op: "add", collection: "conversations", value: { title: "Plain", localOnly } }], ctx);
    assert.equal(Object.prototype.hasOwnProperty.call(doc.conversations[0], "localOnly"), false);
  }
});

test("a conversation keeps a snipped marker through add, set and validation, and only a true one", () => {
  const { validateDoc } = require("../src/nyx-store-ops");
  const msg = { role: "user", content: "what does this mean?", at: 1 };
  const added = applyOps(emptyDoc(), [{ op: "add", collection: "conversations", value: { title: "Snip", messages: [msg], snipped: true } }], ctx);
  assert.equal(added.conversations[0].snipped, true);
  assert.equal(Object.prototype.hasOwnProperty.call(added.conversations[0], "localOnly"), false);
  const renamed = applyOps(added, [{ op: "set", collection: "conversations", id: "n1", value: { title: "Renamed", messages: [msg, msg] } }], ctx);
  assert.equal(renamed.conversations[0].snipped, true);
  assert.equal(validateDoc(JSON.parse(JSON.stringify(renamed))).conversations[0].snipped, true);
  for (const snipped of [false, "yes", 1, undefined]) {
    const doc = applyOps(emptyDoc(), [{ op: "add", collection: "conversations", value: { title: "Plain", snipped } }], ctx);
    assert.equal(Object.prototype.hasOwnProperty.call(doc.conversations[0], "snipped"), false);
  }
});
