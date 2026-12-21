"use strict";

// Memory domain (A3): notes over the v3 store with guarded import and export.
// Domain modules follow docs/superpowers/plans/SEAMS.md: create(deps) does no I/O
// and reads nothing from deps; the store is first touched inside handlers or start().

const crypto = require("node:crypto");
const { CATEGORIES, LIMIT, needsPrune } = require("./nyx-store-ops");
const { extractSuggestions, normalise } = require("./nyx-suggest");

const NOTE_MAX = 200;
const TAG_MAX = 24;
const TAGS_MAX = 5;
const RECALL_MAX = 12;
const IMPORT_MAX_CHARS = 200000;
const HISTORY_DEFAULT = 30;
const PENDING_MAX = 20;
const DISMISSED_MAX = 100;

const invalid = () => new Error("Invalid note");

function cleanText(value) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > NOTE_MAX) throw invalid();
  return text;
}

function cleanCategory(value) {
  if (!CATEGORIES.includes(value)) throw invalid();
  return value;
}

function cleanTags(value) {
  if (!Array.isArray(value)) throw invalid();
  const tags = [];
  for (const raw of value) {
    if (typeof raw !== "string") throw invalid();
    const tag = raw.trim().toLowerCase();
    if (!tag || tag.length > TAG_MAX) throw invalid();
    if (!tags.includes(tag)) tags.push(tag);
  }
  if (tags.length > TAGS_MAX) throw invalid();
  return tags;
}

// One validator for add and import; update validates only the fields it is given.
function cleanNote(input) {
  if (!input || typeof input !== "object") throw invalid();
  return {
    text: cleanText(input.text),
    category: cleanCategory(input.category === undefined ? "general" : input.category),
    tags: cleanTags(input.tags === undefined ? [] : input.tags),
  };
}

// Pinned first, then newest; notes created in the same millisecond keep later-first order.
function ordered(notes) {
  return notes
    .map((note, index) => ({ note, index }))
    .sort((a, b) => (Number(b.note.pinned) - Number(a.note.pinned)) || (b.note.createdAt - a.note.createdAt) || (b.index - a.index))
    .map(entry => entry.note);
}

const historyDaysOrDefault = value => (Number.isInteger(value) && value >= 1 && value <= 365 ? value : HISTORY_DEFAULT);

// The nyxHistoryDays preference is the authority; doc.settings.historyDays mirrors it
// (the store prunes with the mirror). Writes only when the mirror differs or something is
// older than the window, on start and whenever the preference changes. No timer.
function startRetention({ store, settingsController, now = Date.now, log = () => {} }) {
  function sync(days) {
    try {
      const doc = store.read();
      if (doc.meta.storeError) return;
      if (doc.settings.historyDays === days && !needsPrune(doc, now())) return;
      store.update(d => {
        d.settings.historyDays = days;
        return d;
      });
    } catch (err) {
      log("Nyx memory: retention sync failed:", err && err.message);
    }
  }
  sync(historyDaysOrDefault(settingsController.get("nyxHistoryDays")));
  return settingsController.subscribeKey("nyxHistoryDays", value => sync(historyDaysOrDefault(value)));
}

function createMemoryService({ store, settingsController, now = Date.now, newId = kind => kind + "-" + crypto.randomUUID(), emit = () => {}, onCleared = () => {} }) {
  // Reads the document; an unreadable store is an error the manager can show.
  function readDoc() {
    const doc = store.read();
    if (doc.meta.storeError) throw new Error("Memory is unavailable: " + doc.meta.storeError);
    return doc;
  }

  const pendingOf = doc => (Array.isArray(doc.meta.suggestions) ? doc.meta.suggestions : []);
  const dismissedOf = doc => (Array.isArray(doc.meta.dismissed) ? doc.meta.dismissed : []);

  function assertRoom(doc) {
    if (doc.notes.length >= LIMIT) throw new Error("Memory is full (" + LIMIT + " notes). Delete one first.");
  }

  function appendNotes(notes) {
    store.update(doc => {
      doc.notes.push(...notes);
      return doc;
    });
  }

  function list() {
    return ordered(readDoc().notes);
  }

  function add(input) {
    const fields = cleanNote(input);
    assertRoom(readDoc());
    const note = { id: newId("n"), ...fields, pinned: false, createdAt: now() };
    appendNotes([note]);
    emit("changed");
    return note;
  }

  function update(input) {
    if (!input || typeof input !== "object") throw invalid();
    const { id, text, category, tags, pinned } = input;
    if (pinned !== undefined && typeof pinned !== "boolean") throw invalid();
    const changes = {};
    if (text !== undefined) changes.text = cleanText(text);
    if (category !== undefined) changes.category = cleanCategory(category);
    if (tags !== undefined) changes.tags = cleanTags(tags);
    if (pinned !== undefined) changes.pinned = pinned;
    const saved = store.update(doc => {
      const note = doc.notes.find(entry => entry.id === id);
      if (!note) throw new Error("Note not found");
      Object.assign(note, changes);
      return doc;
    });
    emit("changed");
    return saved.notes.find(entry => entry.id === id);
  }

  function remove(input) {
    const id = input && input.id;
    if (!readDoc().notes.some(note => note.id === id)) return;
    store.update(doc => {
      doc.notes = doc.notes.filter(note => note.id !== id);
      return doc;
    });
    emit("changed");
  }

  // A store that cannot be read must not stop the chat: recall just has nothing to offer.
  function recallCandidates() {
    const doc = store.read();
    if (doc.meta.storeError) return [];
    return ordered(doc.notes).slice(0, RECALL_MAX).map(note => note.text);
  }

  function exportNotes() {
    return JSON.stringify({ version: 3, notes: readDoc().notes }, null, 2);
  }

  // Adds only valid notes whose text is new (compared lower-cased), up to the store limit.
  // The file never touches tasks, conversations or settings.
  function importNotes(text) {
    if (typeof text !== "string") throw new Error("Invalid memory file");
    if (text.length > IMPORT_MAX_CHARS) throw new Error("Memory file is too large");
    let data;
    try { data = JSON.parse(text); } catch { throw new Error("Invalid memory file"); }
    if (!data || typeof data !== "object" || data.version !== 3) throw new Error("Unsupported memory file version");
    if (!Array.isArray(data.notes)) throw new Error("Invalid memory file");

    const doc = readDoc();
    const seen = new Set(doc.notes.map(note => note.text.toLowerCase()));
    const at = now();
    const fresh = [];
    let skipped = 0;
    for (const entry of data.notes) {
      let fields;
      try { fields = cleanNote(entry); } catch { skipped += 1; continue; }
      const key = fields.text.toLowerCase();
      if (seen.has(key) || doc.notes.length + fresh.length >= LIMIT) { skipped += 1; continue; }
      seen.add(key);
      const createdAt = Number.isFinite(entry.createdAt) && entry.createdAt >= 0 && entry.createdAt <= at ? entry.createdAt : at;
      fresh.push({ id: newId("n"), ...fields, pinned: entry.pinned === true, createdAt });
    }
    if (fresh.length) {
      appendNotes(fresh);
      emit("changed");
    }
    return { added: fresh.length, skipped };
  }

  function setRecall(input) {
    if (!input || typeof input.on !== "boolean") throw new Error("on must be a boolean");
    store.update(doc => {
      doc.settings.recall = input.on;
      return doc;
    });
    emit("changed");
  }

  function setIncognito(input) {
    if (!input || typeof input.on !== "boolean") throw new Error("on must be a boolean");
    store.update(doc => {
      doc.settings.incognito = input.on;
      return doc;
    });
    emit("changed");
  }

  // "Delete all memory": every note and every saved chat, pinned ones included, and the
  // pending and dismissed suggestions. Tasks and the settings stay. Incognito does not stop it
  // (only writes of chats are dropped there). Only the v3 store is touched; the old
  // nyx-memory.dat is never opened for writing. Emits "cleared" after "changed" so an open
  // chat can start a fresh conversation instead of saving its thread again.
  function clearAll() {
    const doc = readDoc();
    const counts = { notes: doc.notes.length, conversations: doc.conversations.length };
    if (!counts.notes && !counts.conversations && !pendingOf(doc).length && !dismissedOf(doc).length) return counts;
    store.update(d => {
      d.notes = [];
      d.conversations = [];
      delete d.meta.suggestions;
      delete d.meta.dismissed;
      return d;
    });
    // The screenshots kept with those chats go too; a failure here must not undo the clear.
    try { onCleared(); } catch { /* the sweep removes what is left, as its chats are gone */ }
    emit("changed");
    emit("cleared");
    return counts;
  }

  // The preference is the source of truth: it goes through the settings controller, and
  // startRetention (below) mirrors it into the store. The controller may answer later.
  function setHistoryDays(input) {
    const days = input && input.days;
    if (!Number.isInteger(days) || days < 1 || days > 365) throw new Error("days must be an integer from 1 to 365");
    const done = result => {
      if (!result || result.status !== "ok") throw new Error((result && result.message) || "History setting could not be saved");
      emit("changed");
    };
    const result = settingsController.applyUpdate("nyxHistoryDays", days);
    return result && typeof result.then === "function" ? result.then(done) : done(result);
  }

  // Called by the chat after each finished reply. Returns the suggestions this call added; an
  // unreadable store or incognito yields none, and a call that finds nothing new writes nothing.
  function observe(input) {
    const turns = input && input.turns;
    if (!Array.isArray(turns)) throw new Error("turns must be an array");
    const doc = store.read();
    if (doc.meta.storeError || doc.settings.incognito) return [];
    const pending = pendingOf(doc);
    const found = extractSuggestions(turns, {
      existing: [...doc.notes.map(note => note.text), ...pending.map(entry => entry.text)],
      dismissed: dismissedOf(doc),
    });
    if (!found.length) return [];
    const fresh = found.map(entry => ({ id: newId("s"), ...entry }));
    store.update(d => {
      d.meta.suggestions = [...pendingOf(d), ...fresh].slice(-PENDING_MAX);
      return d;
    });
    emit("changed");
    return fresh;
  }

  function suggestions() {
    return pendingOf(readDoc());
  }

  // The owner's click: saves the note (optionally with edited text) and clears the suggestion.
  function acceptSuggestion(input) {
    const id = input && input.id;
    const doc = readDoc();
    const suggestion = pendingOf(doc).find(entry => entry.id === id);
    if (!suggestion) throw new Error("Suggestion not found");
    const fields = cleanNote({ text: input.text === undefined ? suggestion.text : input.text, category: suggestion.category });
    assertRoom(doc);
    const note = { id: newId("n"), ...fields, pinned: false, createdAt: now() };
    // An edited acceptance must not bring the original wording back on the next reply.
    const original = normalise(suggestion.text);
    const edited = normalise(fields.text) !== original;
    store.update(d => {
      d.notes.push(note);
      d.meta.suggestions = pendingOf(d).filter(entry => entry.id !== id);
      if (edited) d.meta.dismissed = [...dismissedOf(d).filter(entry => entry !== original), original].slice(-DISMISSED_MAX);
      return d;
    });
    emit("changed");
    return note;
  }

  function dismissSuggestion(input) {
    const id = input && input.id;
    const suggestion = pendingOf(readDoc()).find(entry => entry.id === id);
    if (!suggestion) return;
    const key = normalise(suggestion.text);
    store.update(d => {
      d.meta.suggestions = pendingOf(d).filter(entry => entry.id !== id);
      d.meta.dismissed = [...dismissedOf(d).filter(entry => entry !== key), key].slice(-DISMISSED_MAX);
      return d;
    });
    emit("changed");
  }

  function getState() {
    const doc = readDoc();
    const pref = settingsController && settingsController.get ? settingsController.get("nyxHistoryDays") : undefined;
    return {
      incognito: doc.settings.incognito,
      recall: doc.settings.recall,
      historyDays: Number.isInteger(pref) ? pref : doc.settings.historyDays,
      noteCount: doc.notes.length,
    };
  }

  return { list, add, update, remove, recallCandidates, exportNotes, importNotes, getState, setIncognito, setRecall, setHistoryDays, clearAll, observe, suggestions, acceptSuggestion, dismissSuggestion };
}

const METHODS = ["list", "add", "update", "remove", "recallCandidates", "exportNotes", "importNotes", "getState", "setIncognito", "setRecall", "setHistoryDays", "clearAll", "observe", "suggestions", "acceptSuggestion", "dismissSuggestion"];

function create(deps) {
  // Late reads: main.js builds the store wrapper and settings controller around registration.
  const store = { read: () => deps.store.read(), update: mutator => deps.store.update(mutator) };
  const settingsController = {
    get: key => deps.settingsController && deps.settingsController.get(key),
    applyUpdate: (key, value) => deps.settingsController.applyUpdate(key, value),
    subscribeKey: (key, fn) => deps.settingsController.subscribeKey(key, fn),
  };
  const service = createMemoryService({
    store,
    settingsController,
    emit: (event, payload) => {
      const send = deps.broadcast || (deps.host && deps.host.broadcast);
      if (send) send("memory", event, payload);
    },
    onCleared: () => { if (deps.snips) deps.snips.clear(); },
  });
  const handlers = {};
  for (const name of METHODS) handlers[name] = payload => service[name](payload);
  let stopRetention = null;
  return {
    handlers,
    service,
    // Once, after app ready: the store is not touched at registration.
    start() {
      if (stopRetention) return;
      stopRetention = startRetention({ store, settingsController, log: (...args) => deps.log && deps.log(...args) });
    },
    dispose() {
      if (stopRetention) stopRetention();
      stopRetention = null;
    },
  };
}

module.exports = { create, createMemoryService, startRetention, CATEGORIES };
