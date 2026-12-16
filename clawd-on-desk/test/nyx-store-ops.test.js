"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { emptyDoc, applyOps } = require("../src/nyx-store-ops");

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
