"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { taskInput, itemKey, addCommitmentTask, liveTaskIds } = require("../src/nyx-call-tasks");

test("taskInput keeps the due phrase in the text and never invents a date", () => {
  assert.deepEqual(taskInput({ text: "Send the pricing deck", due: "by Friday", owner: "You" }), { text: "Send the pricing deck (by Friday)", source: "brief" });
  const long = taskInput({ text: "word ".repeat(60).trim(), due: "", owner: "Them" });
  assert.ok(long.text.length <= 180 && long.text.endsWith("\u2026"));
  assert.equal("due" in long, false);
});

test("taskInput cuts at a word boundary", () => {
  const long = taskInput({ text: "alpha ".repeat(60).trim(), due: "", owner: "You" });
  assert.match(long.text, /^(alpha )+alpha\u2026$/);
  const oneWord = taskInput({ text: "x".repeat(400), due: "", owner: "You" });
  assert.equal(oneWord.text.length, 180);
  assert.ok(oneWord.text.endsWith("\u2026"));
});

test("itemKey is stable for one item and differs between items", () => {
  const a = { kind: "commitment", start_ms: 1000, quote: "I'll send the deck", text: "Send the deck" };
  assert.match(itemKey(a), /^[0-9a-f]{12}$/);
  assert.equal(itemKey(a), itemKey({ ...a, text: "edited" }));
  assert.notEqual(itemKey(a), itemKey({ ...a, start_ms: 1001 }));
});

test("adding the same commitment twice makes one task", () => {
  const rec = { id: "c-1", status: "done", taskIds: {}, brief: { items: [
    { kind: "commitment", text: "Send the deck", due: "", quote: "I'll send the deck", start_ms: 1000, owner: "You" },
    { kind: "objection", text: "price", due: "", quote: "too expensive for us", start_ms: 2000, owner: "Them" },
  ] } };
  const calls = { get: () => rec, update: (_, f) => Object.assign(rec, f({ ...rec, taskIds: { ...rec.taskIds } })) };
  const list = [];
  const tasks = { add: (i) => { const t = { id: "t" + list.length, ...i }; list.push(t); return t; }, list: () => list };
  assert.equal(addCommitmentTask({ calls, tasks, callId: "c-1", index: 0 }).created, true);
  assert.equal(addCommitmentTask({ calls, tasks, callId: "c-1", index: 0 }).created, false);
  assert.equal(list.length, 1);
  assert.equal(list[0].source, "brief");
  list.length = 0;
  assert.equal(addCommitmentTask({ calls, tasks, callId: "c-1", index: 0 }).created, true, "re-created after removal");
  assert.throws(() => addCommitmentTask({ calls, tasks, callId: "c-1", index: 1 }), /only commitments/);
});

test("liveTaskIds drops the tasks that are no longer on the list", () => {
  const record = { taskIds: { aaa: "t1", bbb: "t2" } };
  assert.deepEqual(liveTaskIds(record, { list: () => [{ id: "t2" }] }), { bbb: "t2" });
  assert.deepEqual(liveTaskIds({}, { list: () => [] }), {});
});

test("an unknown call, a call without a brief or an index out of range is refused", () => {
  const calls = (rec) => ({ get: () => rec, update() { throw new Error("must not write"); } });
  const tasks = { add() { throw new Error("must not add"); }, list: () => [] };
  assert.throws(() => addCommitmentTask({ calls: calls(null), tasks, callId: "c-1", index: 0 }), /Call not found/);
  assert.throws(() => addCommitmentTask({ calls: calls({ id: "c-1", status: "queued", taskIds: {} }), tasks, callId: "c-1", index: 0 }), /no brief/);
  assert.throws(() => addCommitmentTask({ calls: calls({ id: "c-1", taskIds: {}, brief: { items: [] } }), tasks, callId: "c-1", index: 3 }), /Item not found/);
});

test("a rejection from the tasks list is passed on and records nothing", () => {
  const rec = { id: "c-1", taskIds: {}, brief: { items: [{ kind: "commitment", text: "Send it", due: "", quote: "q", start_ms: 0, owner: "You" }] } };
  const calls = { get: () => rec, update: () => { throw new Error("must not write"); } };
  const tasks = { add() { throw new Error("The task list is full (200). Remove one first."); }, list: () => [] };
  assert.throws(() => addCommitmentTask({ calls, tasks, callId: "c-1", index: 0 }), /task list is full/);
});
