"use strict";

// Tasks domain (A3, contract C11) over the store's tasks collection, plus the due-time
// scheduler. The scheduler does not run its own timer: while the tasks are bound into
// nyx-tools (bindTasks), the existing 10 second reminder tick calls it.
// Module conventions: docs/superpowers/plans/SEAMS.md (create(deps) does no I/O).

const crypto = require("node:crypto");
const path = require("node:path");
const { LIMIT } = require("./nyx-store-ops");
const tools = require("./nyx-tools");

const TEXT_MAX = 180;
const FLOOD = 3;

const taskId = () => "t-" + crypto.randomUUID();

// Open tasks by due time, open undated tasks next, done tasks last (each group keeps store order on ties).
function ordered(tasks) {
  const group = task => (task.done ? 2 : task.due == null ? 1 : 0);
  return tasks
    .map((task, index) => ({ task, index }))
    .sort((a, b) => (group(a.task) - group(b.task)) || (group(a.task) === 0 ? a.task.due - b.task.due : 0) || (a.index - b.index))
    .map(entry => entry.task);
}

function createTasksService({ store, now = Date.now, newId = taskId, emit = () => {} }) {
  function readDoc() {
    const doc = store.read();
    if (doc.meta.storeError) throw new Error("Tasks are unavailable: " + doc.meta.storeError);
    return doc;
  }
  const list = () => ordered(readDoc().tasks);

  function changed(tasks) {
    emit("changed", ordered(tasks));
  }

  function add(input) {
    const text = input && typeof input.text === "string" ? input.text.trim() : "";
    if (!text || text.length > TEXT_MAX) throw new Error("text must be 1 to " + TEXT_MAX + " characters");
    const due = input.due === undefined ? null : input.due;
    if (due !== null && (!Number.isFinite(due) || due <= now())) throw new Error("due must be in the future");
    const source = input.source === undefined ? "manual" : input.source;
    if (source !== "manual" && source !== "brief") throw new Error("source must be manual or brief");
    if (readDoc().tasks.length >= LIMIT) throw new Error("The task list is full (" + LIMIT + "). Remove one first.");
    const task = { id: newId(), text, due, done: false, source, createdAt: now() };
    const saved = store.update(doc => {
      doc.tasks.push(task);
      return doc;
    });
    changed(saved.tasks);
    return task;
  }

  function toggle(id) {
    const saved = store.update(doc => {
      const task = doc.tasks.find(entry => entry.id === id);
      if (!task) throw new Error("Task not found");
      task.done = !task.done;
      return doc;
    });
    changed(saved.tasks);
    return saved.tasks.find(entry => entry.id === id);
  }

  function remove(id) {
    if (!readDoc().tasks.some(entry => entry.id === id)) return;
    const saved = store.update(doc => {
      doc.tasks = doc.tasks.filter(entry => entry.id !== id);
      if (doc.meta.notified) delete doc.meta.notified[id];
      return doc;
    });
    changed(saved.tasks);
  }

  return { list, add, toggle, remove };
}

// Fires each open task once when its due time has passed. "Fired" is meta.notified[id] = due,
// recorded in the vault before the notification so a restart or a crash never repeats it, and
// written only when something fires (an idle tick reads the cache and writes nothing).
function createTaskScheduler({ store, notify, now = Date.now, log = () => {} }) {
  function tick(at = now()) {
    const doc = store.read();
    if (doc.meta.storeError) return 0;
    const marks = doc.meta.notified && typeof doc.meta.notified === "object" ? doc.meta.notified : {};
    const due = doc.tasks.filter(task => !task.done && task.due != null && task.due <= at && marks[task.id] !== task.due);
    if (!due.length) return 0;
    try {
      store.update(d => {
        const live = new Set(d.tasks.map(task => task.id));
        const next = {};
        for (const [id, value] of Object.entries(d.meta.notified || {})) if (live.has(id)) next[id] = value;
        for (const task of due) next[task.id] = task.due;
        d.meta.notified = next;
        return d;
      });
    } catch (err) {
      log("Nyx tasks: could not record due tasks:", err && err.message);
      return 0;
    }
    const messages = due.length > FLOOD ? [due.length + " tasks are due"] : due.map(task => task.text);
    for (const message of messages) {
      try { notify(message); } catch (err) { log("Nyx tasks: notification failed:", err && err.message); }
    }
    return due.length;
  }
  return { tick };
}

// silent while a call is recorded: the loopback track would record the chime.
function defaultNotify(text, opts) {
  const { Notification } = require("electron");
  new Notification({ title: "Nyx reminder", body: text, silent: !!(opts && opts.silent), icon: require("./nyx-brand-icon").nyxBrandIcon() }).show();
}

const idOf = payload => (payload && typeof payload === "object" ? payload.id : payload);

function create(deps) {
  const log = (...args) => deps.log && deps.log(...args);
  // Late reads: the store wrapper and the app exist at registration, but nothing is read until start().
  const store = { read: () => deps.store.read(), update: mutator => deps.store.update(mutator) };
  const service = createTasksService({
    store,
    emit: (event, payload) => {
      const send = deps.broadcast || (deps.host && deps.host.broadcast);
      if (send) send("tasks", event, payload);
    },
  });
  const scheduler = createTaskScheduler({ store, notify: text => (deps.notify || defaultNotify)(text, { silent: typeof deps.isQuiet === "function" && deps.isQuiet() === true }), log });
  return {
    // C11: toggle and remove take the task id (an { id } object is accepted too).
    handlers: {
      list: () => service.list(),
      add: payload => service.add(payload),
      toggle: payload => service.toggle(idOf(payload)),
      remove: payload => service.remove(idOf(payload)),
    },
    service,
    scheduler,
    // Once, after app ready: copy the legacy reminders in, then take over the reminder tick.
    // There is deliberately no dispose: unbinding on quit would send a late tick back to the
    // frozen legacy file, which still holds the migrated reminders.
    start() {
      if (store.read().meta.storeError) {
        log("Nyx tasks: the store is unreadable; reminders stay on the legacy file");
        return;
      }
      const file = path.join(deps.app.getPath("userData"), "nyx-reminders.json");
      const result = tools.migrateReminders({ file, store });
      if (result.skipped === "store") {
        log("Nyx tasks: could not migrate the reminders; they stay on the legacy file");
        return;
      }
      tools.bindTasks({ service, scheduler });
    },
  };
}

module.exports = { create, createTasksService, createTaskScheduler };
