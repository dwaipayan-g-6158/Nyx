"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createStore } = require("../src/nyx-store");
const { EventEmitter } = require("node:events");
const { create, createTasksService, createTaskScheduler, createDefaultNotify } = require("../src/nyx-ui-tasks");
const { resetNyxBrandIcon } = require("../src/nyx-brand-icon");
const tools = require("../src/nyx-tools");

const NOW = 1_800_000_000_000;
const MIN = 60000;
const fake = { isEncryptionAvailable: () => true, getSelectedStorageBackend: () => "dpapi", encryptString: s => Buffer.from("E:" + s), decryptString: b => b.toString().slice(2) };

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-tasks-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function setup(t, clock = { now: NOW }) {
  const dir = tempDir(t);
  const real = createStore({ dir, safeStorage: fake, windows: false, now: () => clock.now });
  const calls = { read: 0, update: 0 };
  const store = { read: () => { calls.read += 1; return real.read(); }, update: m => { calls.update += 1; return real.update(m); } };
  let n = 0;
  const events = [];
  const service = createTasksService({ store, now: () => clock.now, newId: () => "t" + (n += 1), emit: (event, payload) => events.push([event, payload]) });
  return { dir, real, store, calls, service, events, clock };
}
const seed = (real, tasks) => real.update(d => { d.tasks.push(...tasks); return d; });
const row = (id, extra = {}) => ({ id, text: "Task " + id, due: null, done: false, source: "manual", createdAt: NOW, ...extra });

// ---- service ----

test("add stores a trimmed task and emits the new list", t => {
  const { service, real, events } = setup(t);
  const added = service.add({ text: "  Call Ana  ", due: NOW + MIN });
  assert.deepEqual(added, { id: "t1", text: "Call Ana", due: NOW + MIN, done: false, source: "manual", createdAt: NOW });
  assert.deepEqual(real.read().tasks, [added]);
  assert.deepEqual(events, [["changed", [added]]]);
  assert.deepEqual(service.add({ text: "No date" }).due, null);
  assert.deepEqual(service.add({ text: "Null date", due: null }).due, null);
  assert.equal(service.add({ text: "From a brief", source: "brief" }).source, "brief");
});

test("add validates text, due and source", t => {
  const { service, real } = setup(t);
  for (const bad of [{}, { text: "" }, { text: "   " }, { text: 4 }, { text: "x".repeat(181) }]) assert.throws(() => service.add(bad), /text must be 1 to 180 characters/);
  assert.throws(() => service.add(null), /text/);
  assert.equal(service.add({ text: "x".repeat(180) }).text.length, 180);
  for (const due of [NOW - 1, NOW, "tomorrow", NaN, Infinity]) assert.throws(() => service.add({ text: "a", due }), /due must be in the future/, String(due));
  assert.throws(() => service.add({ text: "a", source: "robot" }), /source/);
  assert.equal(real.read().tasks.length, 1, "only the valid one was stored");
});

test("a full task list refuses another task", t => {
  const { service, real } = setup(t);
  seed(real, Array.from({ length: 200 }, (_, i) => row("k" + i)));
  assert.throws(() => service.add({ text: "one more" }), /full/);
});

test("list puts open tasks by due first, undated next and done last", t => {
  const { service, real } = setup(t);
  seed(real, [
    row("undated-1"),
    row("done-1", { done: true, due: NOW + 1 }),
    row("late", { due: NOW + 3 * MIN }),
    row("undated-2"),
    row("soon", { due: NOW + MIN }),
    row("done-2", { done: true }),
  ]);
  assert.deepEqual(service.list().map(x => x.id), ["soon", "late", "undated-1", "undated-2", "done-1", "done-2"]);
});

test("toggle flips done, remove deletes and forgets the notified mark; unknown ids", t => {
  const { service, real, events } = setup(t);
  seed(real, [row("a", { due: NOW + MIN }), row("b")]);
  real.update(d => { d.meta.notified = { a: NOW + MIN, ghost: 5 }; return d; });
  assert.equal(service.toggle("a").done, true);
  assert.equal(service.toggle("a").done, false);
  assert.throws(() => service.toggle("missing"), /not found/);
  events.length = 0;
  service.remove("missing");
  assert.deepEqual(events, [], "removing an unknown id is a no-op");
  service.remove("a");
  assert.deepEqual(real.read().tasks.map(x => x.id), ["b"]);
  assert.deepEqual(real.read().meta.notified, { ghost: 5 });
  assert.deepEqual(events.map(e => e[0]), ["changed"]);
});

test("an unreadable store makes list and add fail loudly", t => {
  const { service, dir } = setup(t);
  fs.writeFileSync(path.join(dir, "nyx-store.dat"), "encrypted:v3:garbage");
  assert.throws(() => service.list(), /Tasks are unavailable/);
  assert.throws(() => service.add({ text: "x" }), /Tasks are unavailable/);
});

// ---- scheduler ----

function scheduler(store, clock, calls, extra = {}) {
  return createTaskScheduler({ store, notify: text => calls.push(text), now: () => clock.now, ...extra });
}

test("a past-due task fires once and a restart does not refire it", t => {
  const { real, store } = setup(t);
  seed(real, [row("a", { text: "Call Ana", due: NOW - 1000 })]);
  const calls = [];
  assert.equal(createTaskScheduler({ store, notify: x => calls.push(x), now: () => NOW }).tick(), 1);
  assert.equal(createTaskScheduler({ store, notify: x => calls.push(x), now: () => NOW + MIN }).tick(), 0);
  assert.deepEqual(calls, ["Call Ana"]);
  assert.deepEqual(real.read().meta.notified, { a: NOW - 1000 });
});

test("done, undated and future tasks do not fire; an explicit time argument is honoured", t => {
  const clock = { now: NOW };
  const { real, store } = setup(t, clock);
  seed(real, [row("done", { done: true, due: NOW - 1 }), row("undated"), row("future", { text: "Later", due: NOW + MIN })]);
  const calls = [];
  const s = scheduler(store, clock, calls);
  assert.equal(s.tick(), 0);
  assert.equal(s.tick(NOW + MIN - 1), 0);
  assert.equal(s.tick(NOW + MIN), 1);
  assert.deepEqual(calls, ["Later"]);
});

test("up to three due tasks notify one by one, more than three notify once", t => {
  const clock = { now: NOW };
  const { real, store } = setup(t, clock);
  seed(real, [1, 2, 3].map(i => row("a" + i, { text: "Task " + i, due: NOW - i })));
  const calls = [];
  assert.equal(scheduler(store, clock, calls).tick(), 3);
  assert.deepEqual(calls, ["Task 1", "Task 2", "Task 3"]);

  const flood = setup(t, clock);
  seed(flood.real, [1, 2, 3, 4, 5].map(i => row("b" + i, { due: NOW - i })));
  const floodCalls = [];
  assert.equal(scheduler(flood.store, clock, floodCalls).tick(), 5);
  assert.deepEqual(floodCalls, ["5 tasks are due"]);
  assert.equal(scheduler(flood.store, clock, floodCalls).tick(), 0);
  assert.equal(floodCalls.length, 1);
});

test("idle ticks do not write the vault", t => {
  const clock = { now: NOW };
  const { real, store, calls } = setup(t, clock);
  seed(real, [row("future", { due: NOW + 60 * MIN }), row("undated")]);
  const updatesAfterSeed = calls.update;
  const s = scheduler(store, clock, []);
  for (let i = 0; i < 100; i += 1) { clock.now += 10000; s.tick(); }
  assert.equal(calls.update, updatesAfterSeed);
  seed(real, [row("fired", { due: NOW - 1 })]);
  const before = calls.update;
  assert.equal(s.tick(), 1);
  assert.equal(calls.update, before + 1, "one write records the notification");
  for (let i = 0; i < 20; i += 1) s.tick();
  assert.equal(calls.update, before + 1, "and none after");
});

test("firing prunes notified marks of tasks that no longer exist", t => {
  const clock = { now: NOW };
  const { real, store } = setup(t, clock);
  seed(real, [row("a", { due: NOW - 5 }), row("kept", { due: NOW - 9 })]);
  real.update(d => { d.meta.notified = { ghost: 1, kept: NOW - 9 }; return d; });
  assert.equal(scheduler(store, clock, []).tick(), 1);
  assert.deepEqual(real.read().meta.notified, { kept: NOW - 9, a: NOW - 5 });
});

test("a failed write notifies nobody and a failing notifier cannot break the tick", t => {
  const clock = { now: NOW };
  const { real, store } = setup(t, clock);
  seed(real, [row("a", { due: NOW - 5 })]);
  const refusing = { read: () => store.read(), update: () => { throw new Error("disk full"); } };
  const calls = [];
  assert.equal(scheduler(refusing, clock, calls).tick(), 0);
  assert.deepEqual(calls, []);
  assert.equal(real.read().meta.notified, undefined);

  const logs = [];
  const loud = createTaskScheduler({ store, notify: () => { throw new Error("no notification support"); }, now: () => clock.now, log: (...a) => logs.push(a.join(" ")) });
  assert.equal(loud.tick(), 1);
  assert.match(logs.join("\n"), /no notification support/);
  assert.equal(loud.tick(), 0);
});

test("an unreadable store fires nothing", t => {
  const clock = { now: NOW };
  const { store, dir } = setup(t, clock);
  fs.writeFileSync(path.join(dir, "nyx-store.dat"), "encrypted:v3:garbage");
  assert.equal(scheduler(store, clock, []).tick(), 0);
});

// ---- domain module ----

function moduleSetup(t, { legacy, deps: extra = {} } = {}) {
  const dir = tempDir(t);
  t.after(() => tools.bindTasks(null));
  const real = createStore({ dir, safeStorage: fake, windows: false, now: () => Date.now() });
  const calls = { read: 0, update: 0 };
  const store = { read: () => { calls.read += 1; return real.read(); }, update: m => { calls.update += 1; return real.update(m); } };
  const notified = [];
  const sent = [];
  const deps = { store, app: { getPath: () => dir }, notify: text => notified.push(text), broadcast: (...args) => sent.push(args), log: () => {}, ...extra };
  if (legacy) fs.writeFileSync(path.join(dir, "nyx-reminders.json"), JSON.stringify(legacy));
  return { dir, real, store, calls, deps, notified, sent, mod: create(deps) };
}

test("create touches neither the store nor the tools until start", t => {
  const { calls, mod, deps } = moduleSetup(t);
  assert.deepEqual(calls, { read: 0, update: 0 });
  for (const name of ["list", "add", "toggle", "remove"]) assert.equal(typeof mod.handlers[name], "function", name);
  assert.equal(tools.tickBound(), 0, "nothing is bound before start");
  const touched = [];
  create(new Proxy({}, { get: (_t, key) => { touched.push(String(key)); return undefined; } }));
  assert.deepEqual(touched, []);
  assert.equal(typeof deps.broadcast, "function");
});

test("handlers add, list, toggle and remove tasks and broadcast tasks:changed", async t => {
  const { mod, sent } = moduleSetup(t);
  const due = Date.now() + 5 * MIN;
  const added = await mod.handlers.add({ text: "Water plants", due }, {});
  assert.equal(added.text, "Water plants");
  assert.deepEqual((await mod.handlers.list(undefined, {})).map(x => x.text), ["Water plants"]);
  assert.equal((await mod.handlers.toggle(added.id, {})).done, true);
  assert.equal((await mod.handlers.toggle({ id: added.id }, {})).done, false, "an { id } payload works too");
  await mod.handlers.remove(added.id, {});
  assert.deepEqual(await mod.handlers.list(undefined, {}), []);
  assert.deepEqual(sent.map(args => args.slice(0, 2)), [["tasks", "changed"], ["tasks", "changed"], ["tasks", "changed"], ["tasks", "changed"]]);
  assert.equal(sent[0][2].length, 1);
  await assert.rejects(async () => mod.handlers.add({ text: "" }, {}), /text/);
});

test("start migrates the legacy file, binds the adapter and fires due tasks through the scheduler", t => {
  const when = Date.now() + 5 * MIN;
  const { dir, real, mod, notified } = moduleSetup(t, { legacy: [{ id: "a", text: "call Ana", when }] });
  const file = path.join(dir, "nyx-reminders.json");
  const bytes = fs.readFileSync(file);
  mod.start();
  assert.deepEqual(real.read().tasks.map(x => [x.id, x.text, x.due]), [["a", "call Ana", when]]);
  assert.ok(fs.readFileSync(file).equals(bytes), "the legacy file is untouched");
  const legacyCalls = [];
  const adapter = tools.reminders(file, text => legacyCalls.push(text));
  assert.deepEqual(adapter.update(), [{ id: "a", text: "call Ana", when }]);
  adapter.tick(when);
  assert.deepEqual(notified, ["call Ana"]);
  assert.deepEqual(legacyCalls, [], "a bound tick uses the scheduler's notifier");
  adapter.tick(when + MIN);
  assert.deepEqual(notified, ["call Ana"], "fires once");
  assert.ok(fs.readFileSync(file).equals(bytes));
});

test("start with an unreadable store leaves the tasks unbound and the legacy tick still works", t => {
  const when = Date.now() + 5 * MIN;
  const { dir, mod, notified } = moduleSetup(t, { legacy: [{ id: "a", text: "call Ana", when }] });
  fs.writeFileSync(path.join(dir, "nyx-store.dat"), "encrypted:v3:garbage");
  mod.start();
  const file = path.join(dir, "nyx-reminders.json");
  const legacyCalls = [];
  const adapter = tools.reminders(file, text => legacyCalls.push(text));
  adapter.tick(when);
  assert.deepEqual(legacyCalls, ["call Ana"]);
  assert.deepEqual(notified, []);
  assert.equal(tools.tickBound(), 0);
});

test("start does not bind when the migration cannot write; a successful start keeps the tasks bound for good", t => {
  const when = Date.now() + 5 * MIN;
  const failing = moduleSetup(t, { legacy: [{ id: "a", text: "call Ana", when }] });
  const realUpdate = failing.deps.store.update;
  failing.deps.store.update = () => { throw new Error("disk full"); };
  failing.mod.start();
  const legacyCalls = [];
  tools.reminders(path.join(failing.dir, "nyx-reminders.json"), text => legacyCalls.push(text)).tick(when);
  assert.deepEqual(legacyCalls, ["call Ana"]);
  failing.deps.store.update = realUpdate;

  const ok = moduleSetup(t);
  ok.mod.start();
  const adapter = tools.reminders(path.join(ok.dir, "nyx-reminders.json"), () => {});
  adapter.update({ text: "keep", when });
  assert.equal(ok.real.read().tasks.length, 1);
  assert.equal(ok.mod.dispose, undefined, "no dispose: a late tick during quit must not fall back to the legacy file");
  assert.equal(fs.existsSync(path.join(ok.dir, "nyx-reminders.json")), false, "the legacy file is not written");
});

test("without an injected notifier the Electron one is used lazily and a failure is logged, not thrown", t => {
  const logs = [];
  const { real, mod } = moduleSetup(t, { deps: { notify: undefined, log: (...a) => logs.push(a.join(" ")) } });
  seed(real, [row("a", { due: Date.now() - 1000 })]);
  assert.equal(mod.scheduler.tick(), 1);
  assert.equal(logs.length, 1, "Notification is not available under node:test");
  assert.match(logs[0], /notification failed/);
});

test("reminders fire silently while a call is recorded (deps.isQuiet)", t => {
  let quiet = true;
  const got = [];
  const { real, mod } = moduleSetup(t, { deps: { notify: (text, opts) => got.push([text, opts]), isQuiet: () => quiet } });
  const due = Date.now() - 1000;
  real.update(doc => { doc.tasks.push({ id: "q1", text: "call Ana", due, done: false, source: "manual", createdAt: 1 }); return doc; });
  mod.scheduler.tick();
  quiet = false;
  real.update(doc => { doc.tasks.push({ id: "q2", text: "call Bo", due, done: false, source: "manual", createdAt: 2 }); return doc; });
  mod.scheduler.tick();
  assert.deepEqual(got, [["call Ana", { silent: true }], ["call Bo", { silent: false }]]);
});

// ---- the default reminder toast ----

// A stand-in for Electron's Notification: an EventEmitter with show().
function fakeNotifications() {
  const shown = [];
  class FakeNotification extends EventEmitter {
    constructor(options) {
      super();
      this.options = options;
      this.shows = 0;
      shown.push(this);
    }
    show() { this.shows += 1; }
  }
  return { Notification: FakeNotification, shown };
}

test("the reminder toast shows the task text", () => {
  const { Notification, shown } = fakeNotifications();
  const icon = { image: true };
  const notify = createDefaultNotify({ Notification, icon });
  notify("Call Ana");
  assert.equal(shown.length, 1);
  assert.deepEqual(shown[0].options, { title: "Nyx reminder", body: "Call Ana", silent: false, icon });
  assert.equal(shown[0].shows, 1);
});

test("clicking it calls onClick with the text", () => {
  const { Notification, shown } = fakeNotifications();
  const clicks = [];
  const notify = createDefaultNotify({ Notification, onClick: text => clicks.push(text) });
  notify("Call Ana");
  notify("Pay rent");
  shown[1].emit("click");
  assert.deepEqual(clicks, ["Pay rent"]);
  shown[0].emit("click");
  assert.deepEqual(clicks, ["Pay rent", "Call Ana"]);
});

test("it keeps a reference to a shown toast until click, close or failed", () => {
  const { Notification, shown } = fakeNotifications();
  const notify = createDefaultNotify({ Notification, onClick: () => {} });
  assert.equal(notify.live, 0);
  notify("a");
  notify("b");
  notify("c");
  notify("d");
  assert.equal(notify.live, 4);
  shown[0].emit("click");
  assert.equal(notify.live, 3);
  shown[1].emit("close");
  assert.equal(notify.live, 2);
  shown[2].emit("failed");
  assert.equal(notify.live, 1);
  shown[0].emit("close");
  assert.equal(notify.live, 1, "a second event for the same toast releases nothing else");
  assert.throws(() => { notify.live = 9; }, TypeError, "live is read-only");
});

test("it keeps at most ten live toasts, dropping the oldest", () => {
  const { Notification, shown } = fakeNotifications();
  const clicks = [];
  const notify = createDefaultNotify({ Notification, onClick: text => clicks.push(text) });
  for (let i = 0; i < 12; i += 1) notify("t" + i);
  assert.equal(notify.live, 10);
  shown[11].emit("click");
  assert.equal(notify.live, 9);
  assert.deepEqual(clicks, ["t11"]);
});

test("a toast that fails while it is being shown is released", () => {
  const { Notification, shown } = fakeNotifications();
  Notification.prototype.show = function show() { this.emit("failed", {}, "no toast support"); };
  const notify = createDefaultNotify({ Notification });
  notify("a");
  assert.equal(shown.length, 1);
  assert.equal(notify.live, 0);
});

test("a toast whose show() throws is released before the error goes on", () => {
  const { Notification, shown } = fakeNotifications();
  const notify = createDefaultNotify({ Notification });
  notify("kept");
  assert.equal(notify.live, 1);
  Notification.prototype.show = function show() { throw new Error("no toast support"); };
  assert.throws(() => notify("broken"), /no toast support/);
  assert.equal(shown.length, 2);
  assert.equal(notify.live, 1, "only the toast that could not be shown is dropped");
});

test("it works without onClick", () => {
  const { Notification, shown } = fakeNotifications();
  const notify = createDefaultNotify({ Notification });
  notify("Call Ana");
  assert.doesNotThrow(() => shown[0].emit("click"));
  assert.equal(notify.live, 0);
});

test("a throwing onClick does not escape the click event", () => {
  const { Notification, shown } = fakeNotifications();
  const notify = createDefaultNotify({ Notification, onClick: () => { throw new Error("no window"); } });
  notify("Call Ana");
  assert.doesNotThrow(() => shown[0].emit("click"));
  assert.equal(notify.live, 0);
});

test("it is silent when opts.silent", () => {
  const { Notification, shown } = fakeNotifications();
  const notify = createDefaultNotify({ Notification });
  notify("loud");
  notify("quiet", { silent: true });
  notify("loud again", { silent: false });
  assert.deepEqual(shown.map(toast => toast.options.silent), [false, true, false]);
});

test("without an injected notifier a due task shows the Electron toast and a click goes to deps.onNotifyClick", t => {
  const key = require.resolve("electron");
  const had = require.cache[key];
  const { Notification, shown } = fakeNotifications();
  let reads = 0;
  const exports = { get Notification() { reads += 1; return Notification; }, nativeImage: { createFromPath: () => ({ isEmpty: () => false }) } };
  require.cache[key] = { id: key, filename: key, loaded: true, exports };
  resetNyxBrandIcon();
  t.after(() => {
    if (had) require.cache[key] = had;
    else delete require.cache[key];
    resetNyxBrandIcon();
  });
  const clicks = [];
  const { real, mod } = moduleSetup(t, { deps: { notify: undefined, onNotifyClick: text => clicks.push(text) } });
  const due = Date.now() - 1000;
  real.update(doc => { doc.tasks.push({ id: "w1", text: "call Ana", due, done: false, source: "manual", createdAt: 1 }); return doc; });
  mod.scheduler.tick();
  real.update(doc => { doc.tasks.push({ id: "w2", text: "pay rent", due, done: false, source: "manual", createdAt: 2 }); return doc; });
  mod.scheduler.tick();
  assert.deepEqual(shown.map(toast => [toast.options.title, toast.options.body]), [["Nyx reminder", "call Ana"], ["Nyx reminder", "pay rent"]]);
  assert.equal(reads, 1, "one notifier is built and reused, so its toast references outlive a single tick");
  shown[1].emit("click");
  shown[0].emit("click");
  assert.deepEqual(clicks, ["pay rent", "call Ana"]);
});
