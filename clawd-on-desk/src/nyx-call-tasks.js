"use strict";

// Hands a brief's commitments to the tasks list (plan C2, Task 7). Pure: the call store and the
// tasks service are injected, so this file makes no second scheduler and touches no disk.

const crypto = require("node:crypto");

const TEXT_MAX = 180; // the tasks service's limit
const ELLIPSIS = "\u2026";

// The brief's due is a phrase ("by Friday"), never a date, so it goes into the text and no due
// number is sent: a guessed date would fire a reminder at a time nobody said.
function taskInput(item) {
  let text = String(item.text || "").trim();
  if (item.due) text += " (" + String(item.due).trim() + ")";
  if (text.length > TEXT_MAX) {
    const room = text.slice(0, TEXT_MAX - 1);
    const cut = room.lastIndexOf(" ");
    text = (cut > 0 ? room.slice(0, cut) : room).trimEnd() + ELLIPSIS;
  }
  return { text, source: "brief" };
}

function itemKey(item) {
  return crypto.createHash("sha1").update([item.kind, item.start_ms, item.quote].join("|")).digest("hex").slice(0, 12);
}

// Idempotent: the call record remembers which task an item became. A task the owner has since
// removed from the list is created again, because the record then points at nothing.
function addCommitmentTask({ calls, tasks, callId, index }) {
  const record = calls.get(callId);
  if (!record) throw new Error("Call not found");
  if (!record.brief) throw new Error("This call has no brief yet");
  const item = Number.isInteger(index) ? record.brief.items[index] : undefined;
  if (!item) throw new Error("Item not found");
  if (item.kind !== "commitment") throw new Error("Nyx hands over only commitments, not objections or signals");
  const key = itemKey(item);
  const known = (record.taskIds || {})[key];
  if (known) {
    const existing = tasks.list().find((task) => task.id === known);
    if (existing) return { task: existing, created: false };
  }
  const task = tasks.add(taskInput(item));
  calls.update(callId, (r) => ({ ...r, taskIds: { ...r.taskIds, [key]: task.id } }));
  return { task, created: true };
}

// The call's taskIds without the tasks the owner has since removed, for the viewer's button state:
// a removed task must offer "Add to tasks" again, because addCommitmentTask would create it again.
function liveTaskIds(record, tasks) {
  const present = new Set(tasks.list().map((task) => task.id));
  return Object.fromEntries(Object.entries((record && record.taskIds) || {}).filter(([, id]) => present.has(id)));
}

module.exports = { taskInput, itemKey, addCommitmentTask, liveTaskIds };
