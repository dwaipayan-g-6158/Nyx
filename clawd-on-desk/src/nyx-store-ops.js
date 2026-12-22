"use strict";

// Pure operations on the v3 store document. Nothing here touches disk.

const LIMIT = 200;
const DAY = 86400000;
const CATEGORIES = ["personal", "preferences", "projects", "general"];
const SETTINGS = ["recall", "incognito", "historyDays"];
const TASK_REPEATS = ["daily", "weekdays", "weekly", "monthly"];

function emptyDoc() {
  return {
    version: 3,
    notes: [],
    tasks: [],
    conversations: [],
    settings: { recall: false, incognito: false, historyDays: 30 },
    meta: {},
  };
}

function check(ok, message) {
  if (!ok) throw new Error(message);
}
function text(value, max, field) {
  check(typeof value === "string", `${field} must be a string`);
  check(value.length <= max, `${field} too long`);
  return value;
}
function time(value, field) {
  check(Number.isFinite(value), `${field} must be a number`);
  return value;
}
function id(value) {
  check(typeof value === "string" && value.length > 0 && value.length <= 100, "invalid id");
  return value;
}

function message(m) {
  check(m && typeof m === "object", "invalid message");
  check(m.role === "user" || m.role === "assistant", "invalid message role");
  return { role: m.role, content: text(m.content, 8000, "message content"), at: time(m.at, "message at") };
}

const ITEMS = {
  notes: n => {
    check(n.category === undefined || CATEGORIES.includes(n.category), "invalid note category");
    const tags = n.tags ?? [];
    check(Array.isArray(tags) && tags.every(tag => typeof tag === "string"), "note tags must be strings");
    check(text(n.text, 400, "note text").length > 0, "note text required");
    return { id: id(n.id), text: n.text, category: n.category ?? "general", tags: [...tags], pinned: n.pinned === true, createdAt: time(n.createdAt, "createdAt") };
  },
  tasks: t => {
    check(text(t.text, 180, "task text").length > 0, "task text required");
    check(t.due == null || Number.isFinite(t.due), "task due must be a number or null");
    check(t.source === undefined || t.source === "manual" || t.source === "brief", "invalid task source");
    // The optional repeat, repeatDay and snoozed fields are written only when set, so an older vault reads unchanged. A value
    // this version does not know (a later Nyx wrote it) is dropped instead of refused: one odd field must never make the vault unreadable.
    const repeat = TASK_REPEATS.includes(t.repeat) && t.due != null ? t.repeat : undefined;
    const repeatDay = repeat === "monthly" && Number.isInteger(t.repeatDay) && t.repeatDay >= 1 && t.repeatDay <= 31 ? t.repeatDay : undefined;
    const snoozed = Number.isFinite(t.snoozed) ? t.snoozed : undefined;
    return {
      id: id(t.id), text: t.text, due: t.due ?? null, done: t.done === true, source: t.source ?? "manual", createdAt: time(t.createdAt, "createdAt"),
      ...(repeat ? { repeat } : {}),
      ...(repeatDay ? { repeatDay } : {}),
      ...(snoozed !== undefined ? { snoozed } : {}),
    };
  },
  conversations: c => {
    const messages = c.messages ?? [];
    check(Array.isArray(messages), "conversation messages must be an array");
    return {
      id: id(c.id),
      title: text(c.title ?? "", 200, "conversation title"),
      pinned: c.pinned === true,
      createdAt: time(c.createdAt, "createdAt"),
      updatedAt: time(c.updatedAt ?? c.createdAt, "updatedAt"),
      messages: messages.map(message),
      // Older Nyx versions set this once a turn of the chat read a screen snip: the chat stays on the local model. Absent otherwise.
      ...(c.localOnly === true ? { localOnly: true } : {}),
      // Set once a turn of the chat read a screen snip: the chat stays out of long-term memory. Absent otherwise.
      ...(c.snipped === true ? { snipped: true } : {}),
    };
  },
};

function collection(name) {
  check(Object.prototype.hasOwnProperty.call(ITEMS, name), `unknown collection: ${name}`);
  return ITEMS[name];
}
function item(name, value) {
  check(value && typeof value === "object" && !Array.isArray(value), "invalid item");
  return collection(name)(value);
}

function setting(key, value) {
  check(SETTINGS.includes(key), `unknown setting: ${key}`);
  if (key === "historyDays") check(Number.isInteger(value) && value >= 1 && value <= 3650, "historyDays must be 1-3650");
  else check(typeof value === "boolean", `${key} must be a boolean`);
  return value;
}

// Full validation of a stored or imported document; returns a normalized copy.
function validateDoc(doc) {
  check(doc && typeof doc === "object", "invalid document");
  check(doc.version === 3, "unsupported store version");
  const out = emptyDoc();
  for (const name of Object.keys(ITEMS)) {
    check(Array.isArray(doc[name]), `${name} must be an array`);
    check(doc[name].length <= LIMIT, `${name} over the limit of ${LIMIT}`);
    out[name] = doc[name].map(value => item(name, value));
  }
  check(doc.settings && typeof doc.settings === "object", "invalid settings");
  for (const key of SETTINGS) out.settings[key] = setting(key, doc.settings[key]);
  check(doc.meta && typeof doc.meta === "object" && !Array.isArray(doc.meta), "invalid meta");
  out.meta = JSON.parse(JSON.stringify(doc.meta));
  return out;
}

function applyOps(doc, ops, { now = Date.now, newId = () => require("node:crypto").randomUUID() } = {}) {
  check(Array.isArray(ops), "ops must be an array");
  const out = JSON.parse(JSON.stringify(doc));
  for (const op of ops) {
    check(op && typeof op === "object", "invalid op");
    if (op.op === "setSetting") {
      out.settings[op.key] = setting(op.key, op.value);
      continue;
    }
    collection(op.collection);
    // Incognito: conversation writes are dropped (checked against the running document).
    if (op.collection === "conversations" && out.settings.incognito && (op.op === "add" || op.op === "set")) continue;
    const list = out[op.collection];
    if (op.op === "add") {
      check(list.length < LIMIT, `${op.collection} over the limit of ${LIMIT}`);
      const at = now();
      check(op.value && typeof op.value === "object", "invalid item");
      list.push(item(op.collection, { ...op.value, id: newId(), createdAt: at, updatedAt: at }));
    } else if (op.op === "set") {
      const index = list.findIndex(entry => entry.id === op.id);
      check(index >= 0, `not found: ${op.id}`);
      check(op.value && typeof op.value === "object", "invalid item");
      const current = list[index];
      list[index] = item(op.collection, { ...current, ...op.value, id: current.id, createdAt: current.createdAt });
    } else if (op.op === "remove") {
      out[op.collection] = list.filter(entry => entry.id !== op.id);
    } else {
      throw new Error(`unknown op: ${op.op}`);
    }
  }
  return out;
}

// The later of the conversation's updatedAt and its newest message: a conversation with
// a message inside the window is never dropped, whatever updatedAt says.
function lastActivity(conversation) {
  let at = conversation.updatedAt;
  for (const message of conversation.messages) if (message.at > at) at = message.at;
  return at;
}

// Retention. Unpinned conversations whose last activity is strictly older than
// settings.historyDays go; pinned ones and new empty ones stay. Messages inside a
// surviving conversation are pruned by the store itself.
function pruneDoc(doc, now) {
  const cutoff = now - doc.settings.historyDays * DAY;
  return { ...doc, conversations: doc.conversations.filter(c => c.pinned || lastActivity(c) >= cutoff) };
}

// True when an update would change the document through retention (a conversation or a message to drop).
function needsPrune(doc, now) {
  const cutoff = now - doc.settings.historyDays * DAY;
  return doc.conversations.some(c => !c.pinned && (lastActivity(c) < cutoff || c.messages.some(m => m.at < cutoff)));
}

module.exports = { emptyDoc, applyOps, validateDoc, pruneDoc, needsPrune, LIMIT, CATEGORIES, TASK_REPEATS };
