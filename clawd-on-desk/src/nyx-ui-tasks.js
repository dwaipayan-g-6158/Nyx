"use strict";

// Tasks domain (A3, contract C11) over the store's tasks collection, plus the due-time
// scheduler. The scheduler does not run its own timer: while the tasks are bound into
// nyx-tools (bindTasks), the existing 10 second reminder tick calls it.
// Module conventions: docs/superpowers/plans/SEAMS.md (create(deps) does no I/O).

const crypto = require("node:crypto");
const path = require("node:path");
const { LIMIT, TASK_REPEATS } = require("./nyx-store-ops");
const { parseDue } = require("./nyx-palette-text");
const tools = require("./nyx-tools");

const SURFACE = "reminders";
const TEXT_MAX = 180;
const PARSE_MAX = 400;
const FOCUS_MAX = 20;
const SKIP_LIMIT = 5000;
const REPEAT_DONE = "A repeating reminder can't be marked done: skip it, edit its repeat or delete it";
const FLOOD = 3;
const CARD = "due";
// While any of these holds, the pet cannot show a reminder, so it is held.
const HOLD = ["isQuiet", "isInMeeting", "isDnd", "isPetHidden", "isFullscreen"];

const taskId = () => "t-" + crypto.randomUUID();

// Open tasks by due time, open undated tasks next, done tasks last (each group keeps store order on ties).
function ordered(tasks) {
  const group = task => (task.done ? 2 : task.due == null ? 1 : 0);
  return tasks
    .map((task, index) => ({ task, index }))
    .sort((a, b) => (group(a.task) - group(b.task)) || (group(a.task) === 0 ? a.task.due - b.task.due : 0) || (a.index - b.index))
    .map(entry => entry.task);
}

// The first run of a repeating reminder after `after`, counted from `due` (local calendar days, so the wall-clock time
// survives a change of clocks). A run missed while the PC was off is not replayed: the answer is always after `after`.
// Monthly keeps repeatDay (the 31st stays the 31st after a short month).
function nextOccurrence(due, repeat, repeatDay, after) {
  const anchor = new Date(due);
  const year = anchor.getFullYear();
  const month = anchor.getMonth();
  const day = anchor.getDate();
  const hours = anchor.getHours();
  const minutes = anchor.getMinutes();
  for (let k = 1; k <= SKIP_LIMIT; k += 1) {
    let candidate;
    if (repeat === "daily") candidate = new Date(year, month, day + k, hours, minutes);
    else if (repeat === "weekly") candidate = new Date(year, month, day + 7 * k, hours, minutes);
    else if (repeat === "weekdays") {
      candidate = new Date(year, month, day + k, hours, minutes);
      if (candidate.getDay() === 0 || candidate.getDay() === 6) continue;
    } else if (repeat === "monthly") {
      candidate = new Date(year, month + k, 1, hours, minutes);
      candidate.setDate(Math.min(repeatDay || day, new Date(candidate.getFullYear(), candidate.getMonth() + 1, 0).getDate()));
    } else throw new Error("unknown repeat: " + String(repeat));
    if (candidate.getTime() > after) return candidate.getTime();
  }
  return after + 86400000;
}

function checkedText(value) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > TEXT_MAX) throw new Error("text must be 1 to " + TEXT_MAX + " characters");
  return text;
}

function checkedRepeat(value) {
  if (!TASK_REPEATS.includes(value)) throw new Error("repeat must be daily, weekdays, weekly or monthly");
  return value;
}

// The fields a repeating task carries (none for a one-off): monthly also remembers the day of the month.
const repeatFields = (repeat, due) => (repeat ? { repeat, ...(repeat === "monthly" ? { repeatDay: new Date(due).getDate() } : {}) } : {});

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
    const text = checkedText(input && input.text);
    const due = input.due === undefined ? null : input.due;
    if (due !== null && (!Number.isFinite(due) || due <= now())) throw new Error("due must be in the future");
    const source = input.source === undefined ? "manual" : input.source;
    if (source !== "manual" && source !== "brief") throw new Error("source must be manual or brief");
    const repeat = input.repeat === undefined || input.repeat === null ? undefined : checkedRepeat(input.repeat);
    if (repeat && due === null) throw new Error("A repeating reminder needs a due time");
    if (readDoc().tasks.length >= LIMIT) throw new Error("The task list is full (" + LIMIT + "). Remove one first.");
    const task = { id: newId(), text, due, done: false, source, createdAt: now(), ...repeatFields(repeat, due) };
    const saved = store.update(doc => {
      doc.tasks.push(task);
      return doc;
    });
    changed(saved.tasks);
    return task;
  }

  // A repeating reminder is never done: ticking it would stop the repeat for good without a word.
  function toggle(id) {
    const saved = store.update(doc => {
      const task = doc.tasks.find(entry => entry.id === id);
      if (!task) throw new Error("Task not found");
      if (task.repeat && !task.done) throw new Error(REPEAT_DONE);
      task.done = !task.done;
      delete task.snoozed;
      return doc;
    });
    changed(saved.tasks);
    return saved.tasks.find(entry => entry.id === id);
  }

  // { id, text?, due?, repeat? }: what is left out stays; due null clears the time (and the repeat), repeat null makes it a one-off.
  // A new time re-arms the reminder: the scheduler fires a task once per due value.
  function update(input) {
    const id = input && typeof input.id === "string" ? input.id : "";
    const text = input.text === undefined ? undefined : checkedText(input.text);
    const due = input.due;
    if (due !== undefined && due !== null && (!Number.isFinite(due) || due <= now())) throw new Error("due must be in the future");
    const repeat = input.repeat === undefined || input.repeat === null ? input.repeat : checkedRepeat(input.repeat);
    const saved = store.update(doc => {
      const task = doc.tasks.find(entry => entry.id === id);
      if (!task) throw new Error("Task not found");
      if (text !== undefined) task.text = text;
      if (due !== undefined) { task.due = due; delete task.snoozed; }
      if (repeat === null) task.repeat = undefined;
      else if (repeat !== undefined) task.repeat = repeat;
      if (task.due == null) {
        if (repeat) throw new Error("A repeating reminder needs a due time");
        task.repeat = undefined;
      }
      if (due !== undefined || repeat !== undefined) {
        // Only a new time or a new repeat recomputes the day: a monthly task on its way from the 31st keeps it.
        task.repeatDay = task.repeat === "monthly" ? new Date(task.due).getDate() : undefined;
      }
      if (task.repeat === undefined) delete task.repeat;
      if (task.repeatDay === undefined) delete task.repeatDay;
      return doc;
    });
    changed(saved.tasks);
    return saved.tasks.find(entry => entry.id === id);
  }

  // { id, until }: one extra alert at `until`. The due time and the repeat stay as they are, so a daily 9:00 does not drift.
  function snooze(input) {
    const id = input && typeof input.id === "string" ? input.id : "";
    const until = input && input.until;
    if (!Number.isFinite(until) || until <= now()) throw new Error("until must be in the future");
    const saved = store.update(doc => {
      const task = doc.tasks.find(entry => entry.id === id);
      if (!task) throw new Error("Task not found");
      if (task.done) throw new Error("A finished task can't be snoozed");
      task.snoozed = until;
      return doc;
    });
    changed(saved.tasks);
    return saved.tasks.find(entry => entry.id === id);
  }

  // Skips the next run of a repeating reminder.
  function skip(id) {
    const saved = store.update(doc => {
      const task = doc.tasks.find(entry => entry.id === id);
      if (!task) throw new Error("Task not found");
      if (!task.repeat || task.done) throw new Error("Only a repeating reminder can be skipped");
      task.due = nextOccurrence(task.due, task.repeat, task.repeatDay, Math.max(task.due, now()));
      delete task.snoozed;
      return doc;
    });
    changed(saved.tasks);
    return saved.tasks.find(entry => entry.id === id);
  }

  // Puts a deleted task back with its own id (the window's Undo). A task whose time has passed is marked as notified, so it
  // does not fire again.
  function restore(input) {
    const task = input && typeof input === "object" ? input : {};
    const id = typeof task.id === "string" ? task.id : "";
    if (!id || id.length > 100) throw new Error("restore needs a task with an id");
    const text = checkedText(task.text);
    const due = Number.isFinite(task.due) ? task.due : null;
    const source = task.source === "brief" ? "brief" : "manual";
    const repeat = due !== null && TASK_REPEATS.includes(task.repeat) ? task.repeat : undefined;
    const repeatDay = repeat === "monthly" && Number.isInteger(task.repeatDay) ? task.repeatDay : undefined;
    const snoozed = Number.isFinite(task.snoozed) ? task.snoozed : undefined;
    const createdAt = Number.isFinite(task.createdAt) ? task.createdAt : now();
    const saved = store.update(doc => {
      if (doc.tasks.some(entry => entry.id === id)) throw new Error("That task is already in the list");
      if (doc.tasks.length >= LIMIT) throw new Error("The task list is full (" + LIMIT + "). Remove one first.");
      doc.tasks.push({
        id, text, due, done: task.done === true, source, createdAt,
        ...(repeat ? { repeat } : {}), ...(repeatDay ? { repeatDay } : {}), ...(snoozed !== undefined ? { snoozed } : {}),
      });
      if (due !== null && due <= now()) doc.meta.notified = { ...(doc.meta.notified || {}), [id]: due };
      return doc;
    });
    changed(saved.tasks);
    return saved.tasks.find(entry => entry.id === id);
  }

  // The time and repeat in a line of text (the window's live preview of its quick add). Writes nothing.
  function parse(input) {
    const text = typeof input === "string" ? input : input && input.text;
    if (typeof text !== "string") throw new Error("parse needs text");
    return parseDue(text.slice(0, PARSE_MAX), now());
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

  return { list, add, toggle, update, snooze, skip, restore, parse, remove };
}

// Fires each open task once when its due time has passed. "Fired" is meta.notified[id] = due,
// recorded in the vault before the notification so a restart or a crash never repeats it, and
// written only when something fires (an idle tick reads the cache and writes nothing).
// onChange runs after a tick that changed what the task list shows (a repeat moved on or a snooze ended); a plain
// "notified" mark lives in the metadata and changes nothing a window displays.
function createTaskScheduler({ store, notify, now = Date.now, log = () => {}, onChange = () => {}, canFire = () => true }) {
  function tick(at = now()) {
    // Nothing is marked while held, so a restart loses no reminder.
    if (!canFire()) return 0;
    const doc = store.read();
    if (doc.meta.storeError) return 0;
    const marks = doc.meta.notified && typeof doc.meta.notified === "object" ? doc.meta.notified : {};
    // Due once per due value, or because a snooze has run out.
    const due = doc.tasks.filter(task => !task.done && ((task.due != null && task.due <= at && marks[task.id] !== task.due) || (task.snoozed != null && task.snoozed <= at)));
    if (!due.length) return 0;
    let listChanged = false;
    try {
      store.update(d => {
        const live = new Set(d.tasks.map(task => task.id));
        const next = {};
        for (const [id, value] of Object.entries(d.meta.notified || {})) if (live.has(id)) next[id] = value;
        for (const fired of due) {
          const task = d.tasks.find(entry => entry.id === fired.id);
          if (!task) continue;
          if (task.snoozed != null && task.snoozed <= at) {
            delete task.snoozed;
            listChanged = true;
          }
          if (task.due != null && task.due <= at && next[task.id] !== task.due) {
            // A repeating reminder moves to its next run in this same write; one missed while the PC was off fires once.
            if (task.repeat) {
              task.due = nextOccurrence(task.due, task.repeat, task.repeatDay, at);
              delete next[task.id];
              listChanged = true;
            } else next[task.id] = task.due;
          }
        }
        d.meta.notified = next;
        return d;
      });
    } catch (err) {
      log("Nyx tasks: could not record due tasks:", err && err.message);
      return 0;
    }
    if (listChanged) {
      try { onChange(); } catch (err) { log("Nyx tasks: could not announce the change:", err && err.message); }
    }
    // The ids go with each message so the card can show those tasks.
    const messages = due.length > FLOOD
      ? [{ message: due.length + " tasks are due", ids: due.map(task => task.id) }]
      : due.map(task => ({ message: task.text, ids: [task.id] }));
    for (const { message, ids } of messages) {
      try { notify(message, ids); } catch (err) { log("Nyx tasks: notification failed:", err && err.message); }
    }
    return due.length;
  }
  return { tick };
}

const idOf = payload => (payload && typeof payload === "object" ? payload.id : payload);

function create(deps) {
  const log = (...args) => deps.log && deps.log(...args);
  // Late reads: the store wrapper and the app exist at registration, but nothing is read until start().
  const store = { read: () => deps.store.read(), update: mutator => deps.store.update(mutator) };
  const broadcast = (event, payload) => {
    const send = deps.broadcast || (deps.host && deps.host.broadcast);
    if (send) send("tasks", event, payload);
  };
  const service = createTasksService({ store, emit: (event, payload) => { broadcast(event, payload); settle(); } });

  // The reminder card: ids on it, or waiting for the pet. Kept in memory; a fired task stays open in the list.
  const due = new Set();
  let opening = false;
  const host = () => (deps.host && typeof deps.host.isOpen === "function" ? deps.host : null);
  // A missing or failing hook into the pet never stops a reminder.
  const pet = (name, ...args) => {
    try { return typeof deps[name] === "function" ? deps[name](...args) : undefined; } catch (err) { log("Nyx tasks:", name, "failed", err && err.message); return undefined; }
  };
  const setMood = mood => {
    try { (deps.setMood || require("./nyx-mood").setMood)(mood); } catch { /* the pet keeps its mood */ }
  };
  // Not over a meeting card: they open in the same place.
  const canShow = () => !HOLD.some(name => pet(name) === true) && !(host() && host().isOpen("meeting"));
  const cardTasks = () => (due.size ? service.list().filter(task => due.has(task.id) && !task.done) : []);
  function push() {
    const send = deps.broadcast || (deps.host && deps.host.broadcast);
    if (send && host() && host().isOpen(CARD)) send("tasks", "due", cardTasks());
  }

  // Empties the card once nothing on it is open any more.
  function settle() {
    if (!due.size) return;
    if (cardTasks().length) push();
    else clearCard();
  }

  function clearCard() {
    due.clear();
    if (host() && host().isOpen(CARD)) host().close(CARD);
    pet("returnPet", "tasks");
    setMood("idle");
  }

  function raise() {
    if (!host() || opening || host().isOpen(CARD) || !cardTasks().length || !canShow()) return;
    const open = () => {
      opening = false;
      if (!cardTasks().length || !canShow()) return;
      pet("yieldCare"); // after visitPet, so that the pet stays for this card
      try {
        host().open(CARD);
        // An unseen card must not close itself and take the reminder with it.
        if (typeof host().hold === "function") host().hold(CARD, "reminder");
        setMood("reminder");
      } catch (err) { log("Nyx tasks: the reminder card did not open:", err && err.message); }
    };
    const travel = Number(pet("visitPet", "tasks")) || 0;
    if (travel > 0) {
      opening = true;
      (deps.setTimeout || setTimeout)(open, travel);
    } else open();
  }

  function handled(id, change) {
    change();
    due.delete(id);
    if (!due.size) clearCard();
    else settle();
    return cardTasks();
  }
  const scheduler = createTaskScheduler({
    store,
    canFire: canShow,
    notify: (text, ids) => {
      if (deps.notify) deps.notify(text, { ids });
      for (const id of ids) due.add(id);
      push();
    },
    log,
    // The tick moves a repeating reminder on in the store; an open Reminders window is told so it does not keep the old run.
    onChange: () => broadcast("changed", service.list()),
  });
  // The 10 second tick also raises a card that a meeting card had pushed aside.
  const fire = scheduler.tick;
  scheduler.tick = at => {
    const fired = fire(at);
    raise();
    return fired;
  };

  // Opens the Reminders window, on the given tasks: a new window gets ?focus=<id,id>, an open one a push.
  function openWindow(focus) {
    const host = deps.host;
    if (!host || typeof host.open !== "function") throw new Error("The window host is not ready");
    const ids = (Array.isArray(focus) ? focus : []).filter(id => typeof id === "string" && id && id.length <= 100).slice(0, FOCUS_MAX);
    if (host.isOpen(SURFACE)) {
      host.open(SURFACE);
      if (ids.length) host.send(SURFACE, "tasks", "focus", { ids });
    } else {
      host.open(SURFACE, ids.length ? { query: { focus: ids.join(",") } } : undefined);
    }
  }

  return {
    // C11: toggle and remove take the task id (an { id } object is accepted too).
    handlers: {
      list: () => service.list(),
      add: payload => service.add(payload),
      toggle: payload => service.toggle(idOf(payload)),
      update: payload => service.update(payload),
      snooze: payload => service.snooze(payload),
      skip: payload => service.skip(idOf(payload)),
      restore: payload => service.restore(payload),
      parse: payload => service.parse(payload),
      remove: payload => service.remove(idOf(payload)),
      dueState: () => cardTasks(),
      dueDone: payload => handled(idOf(payload), () => service.toggle(idOf(payload))),
      dueSnooze: payload => handled(idOf(payload), () => service.snooze(payload)),
      dueDismiss: () => { clearCard(); return []; },
      openWindow: payload => {
        openWindow(payload && payload.focus);
        return { ok: true };
      },
    },
    service,
    scheduler,
    openWindow,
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
      if (deps.host && typeof deps.host.onSurfaceClosed === "function") {
        deps.host.onSurfaceClosed(id => {
          // A meeting card closes this one to take its place; anything else that closes it is the owner.
          if (id === CARD && due.size && !deps.host.isOpen("meeting")) clearCard();
        });
      }
    },
  };
}

module.exports = { create, createTasksService, createTaskScheduler, nextOccurrence };
