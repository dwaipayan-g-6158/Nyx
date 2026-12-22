"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createStore } = require("../src/nyx-store");
const { migrateReminders, reminders, bindTasks, tickBound } = require("../src/nyx-tools");
const { createTasksService, createTaskScheduler } = require("../src/nyx-ui-tasks");

const NOW = 1_800_000_000_000;
const fake = { isEncryptionAvailable: () => true, getSelectedStorageBackend: () => "dpapi", encryptString: s => Buffer.from("E:" + s), decryptString: b => b.toString().slice(2) };

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-tools-tasks-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function setup(t) {
  const dir = tempDir(t);
  const store = createStore({ dir, safeStorage: fake, windows: false, now: () => NOW });
  return { dir, store, file: path.join(dir, "nyx-reminders.json") };
}
const task = (id, extra = {}) => ({ id, text: "task " + id, due: NOW + 60000, done: false, source: "manual", createdAt: NOW, ...extra });

test("migration is idempotent and leaves the old file byte-identical", t => {
  const { dir, store, file } = setup(t);
  fs.writeFileSync(file, JSON.stringify([
    { id: "a", text: "call Ana", when: NOW + 60000 },
    { id: "b", text: "x".repeat(181), when: NOW + 60000 },
    { id: "c", text: "later", when: "soon" },
  ]));
  const bytesBefore = fs.readFileSync(file);
  assert.deepEqual(migrateReminders({ file, store, now: () => NOW }), { migrated: 1, skipped: null });
  assert.deepEqual(store.read().tasks, [{ id: "a", text: "call Ana", due: NOW + 60000, done: false, source: "manual", createdAt: NOW }]);
  assert.equal(store.read().meta.remindersMigrated, true);
  assert.deepEqual(migrateReminders({ file, store, now: () => NOW }), { migrated: 0, skipped: "done" });
  assert.equal(store.read().tasks.length, 1);
  assert.ok(fs.readFileSync(file).equals(bytesBefore));
  assert.deepEqual(fs.readdirSync(dir).sort(), ["nyx-reminders.json", "nyx-store.dat"], "no sibling or temp files appear");
});

test("a done flag means the file is not read again", t => {
  const { store, file } = setup(t);
  store.update(d => ({ ...d, meta: { remindersMigrated: true } }));
  fs.writeFileSync(file, "{ not json");
  assert.deepEqual(migrateReminders({ file, store, now: () => NOW }), { migrated: 0, skipped: "done" });
});

test("a missing, corrupt or non-array file writes nothing and does not throw", t => {
  const { dir, store, file } = setup(t);
  assert.deepEqual(migrateReminders({ file, store, now: () => NOW }), { migrated: 0, skipped: "missing" });
  for (const broken of ["{", "", "null", '{"a":1}', '"text"', "42"]) {
    fs.writeFileSync(file, broken);
    assert.deepEqual(migrateReminders({ file, store, now: () => NOW }), { migrated: 0, skipped: "corrupt" }, JSON.stringify(broken));
    assert.equal(fs.readFileSync(file, "utf8"), broken);
  }
  fs.rmSync(file);
  fs.mkdirSync(file);
  assert.deepEqual(migrateReminders({ file, store, now: () => NOW }), { migrated: 0, skipped: "corrupt" }, "a directory where the file should be");
  assert.equal(store.read().meta.remindersMigrated, undefined);
  assert.equal(fs.existsSync(path.join(dir, "nyx-store.dat")), false, "nothing was written");
});

test("only items the store accepts migrate, so one odd item cannot fail the rest", t => {
  const { store, file } = setup(t);
  fs.writeFileSync(file, JSON.stringify([
    null, 7, "text", [], {},
    { id: "ok1", text: "  padded  ", when: NOW + 1 },
    { id: "ok1", text: "same id again", when: NOW + 2 },
    { text: "no id", when: NOW + 3 },
    { id: 9, text: "numeric id", when: NOW + 4 },
    { id: "", text: "empty id", when: NOW + 5 },
    { id: "i".repeat(101), text: "long id", when: NOW + 6 },
    { id: "blank", text: "   ", when: NOW + 7 },
    { id: "nottext", text: 5, when: NOW + 8 },
    { id: "nowhen", text: "no when" },
    { id: "nan", text: "nan", when: null },
    { id: "past", text: "already due", when: NOW - 1000 },
  ]));
  assert.deepEqual(migrateReminders({ file, store, now: () => NOW }), { migrated: 2, skipped: null });
  assert.deepEqual(store.read().tasks.map(x => [x.id, x.text, x.due]), [["ok1", "padded", NOW + 1], ["past", "already due", NOW - 1000]]);
});

test("at most 40 reminders migrate, within the room the tasks collection has left, and ids already present are skipped", t => {
  const { store, file } = setup(t);
  const many = Array.from({ length: 50 }, (_, i) => ({ id: "r" + i, text: "reminder " + i, when: NOW + i + 1 }));
  fs.writeFileSync(file, JSON.stringify(many));
  assert.deepEqual(migrateReminders({ file, store, now: () => NOW }), { migrated: 40, skipped: null });
  assert.equal(store.read().tasks.length, 40);

  const crowded = setup(t);
  crowded.store.update(d => { for (let i = 0; i < 190; i += 1) d.tasks.push(task("t" + i)); d.tasks.push(task("r0")); return d; });
  fs.writeFileSync(crowded.file, JSON.stringify(many));
  assert.deepEqual(migrateReminders({ file: crowded.file, store: crowded.store, now: () => NOW }), { migrated: 9, skipped: null });
  assert.equal(crowded.store.read().tasks.length, 200);
  assert.equal(crowded.store.read().tasks.filter(x => x.id === "r0").length, 1, "the existing r0 is not duplicated");
  assert.equal(crowded.store.read().meta.remindersMigrated, true);
});

test("an empty file still sets the flag; an unreadable store reports store and never throws", t => {
  const { store, file } = setup(t);
  fs.writeFileSync(file, "[]");
  assert.deepEqual(migrateReminders({ file, store, now: () => NOW }), { migrated: 0, skipped: null });
  assert.equal(store.read().meta.remindersMigrated, true);

  const broken = setup(t);
  fs.writeFileSync(broken.file, JSON.stringify([{ id: "a", text: "x", when: NOW + 1 }]));
  fs.writeFileSync(path.join(broken.dir, "nyx-store.dat"), "encrypted:v3:garbage");
  assert.deepEqual(migrateReminders({ file: broken.file, store: broken.store, now: () => NOW }), { migrated: 0, skipped: "store" });
  assert.equal(fs.readFileSync(path.join(broken.dir, "nyx-store.dat"), "utf8"), "encrypted:v3:garbage");

  const failing = { read: () => store.read(), update: () => { throw new Error("disk full"); } };
  const again = setup(t);
  fs.writeFileSync(again.file, JSON.stringify([{ id: "a", text: "x", when: NOW + 1 }]));
  assert.deepEqual(migrateReminders({ file: again.file, store: { read: () => again.store.read(), update: failing.update }, now: () => NOW }), { migrated: 0, skipped: "store" });
});

// ---- bound adapter: reminders() on top of the tasks ----

function bound(t) {
  const { dir, store, file } = setup(t);
  const base = Date.now();
  let n = 0;
  const notified = [];
  const service = createTasksService({ store, now: () => base, newId: () => "t" + (n += 1) });
  const scheduler = createTaskScheduler({ store, notify: text => notified.push(text), now: () => base });
  bindTasks({ service, scheduler });
  t.after(() => bindTasks(null));
  return { dir, store, file, service, scheduler, notified, base };
}

test("a bound reminders() stores tasks, fires them through the scheduler and never creates the legacy file", t => {
  const { store, file, notified, base } = bound(t);
  const legacy = [];
  const adapter = reminders(file, text => legacy.push(text));
  const when = base + 60000;
  const [added] = adapter.update({ text: "keep", when });
  assert.deepEqual(added, { id: "t1", text: "keep", when });
  assert.deepEqual(store.read().tasks.map(x => [x.id, x.text, x.due, x.source]), [["t1", "keep", when, "manual"]]);
  adapter.tick(when - 1);
  assert.deepEqual(notified, []);
  adapter.tick(when);
  adapter.tick(when + 1);
  assert.deepEqual(notified, ["keep"]);
  assert.deepEqual(legacy, []);
  assert.equal(fs.existsSync(file), false, "the legacy file is never created");
  assert.deepEqual(adapter.update(), [{ id: "t1", text: "keep", when }], "still upcoming by the real clock");
});

test("a bound reminders() lists only upcoming reminders: a fired one is gone, as in the legacy file, and stops counting towards the 40 limit", t => {
  const { store, file, service } = bound(t);
  const adapter = reminders(file, () => {});
  const past = Date.now() - 5000;
  store.update(d => {
    for (let i = 0; i < 45; i += 1) d.tasks.push({ id: "fired" + i, text: "fired " + i, due: past - i, done: false, source: "manual", createdAt: past });
    return d;
  });
  assert.deepEqual(adapter.update(), []);
  for (let i = 1; i <= 40; i += 1) adapter.update({ text: "r" + i, when: Date.now() + i * 60000 });
  assert.equal(adapter.update().length, 40);
  assert.throws(() => adapter.update({ text: "one too many", when: Date.now() + 99 * 60000 }), /Invalid reminder/);
  assert.equal(service.list().filter(x => x.id.startsWith("fired")).length, 45, "fired tasks stay in the tasks collection");
});

test("a bound update lists open dated tasks soonest first, cancels by id and keeps the legacy checks", t => {
  const { store, file, service, base } = bound(t);
  const adapter = reminders(file, () => {});
  service.add({ text: "undated" });
  service.add({ text: "done one", due: base + 1000 });
  store.update(d => { d.tasks.find(x => x.text === "done one").done = true; return d; });
  adapter.update({ text: "second", when: base + 120000 });
  adapter.update({ text: "first", when: base + 60000 });
  assert.deepEqual(adapter.update().map(x => x.text), ["first", "second"]);
  const [first] = adapter.update();
  assert.deepEqual(adapter.update({ cancel: first.id }).map(x => x.text), ["second"]);
  assert.equal(store.read().tasks.some(x => x.text === "first"), false);
  for (const bad of [{ text: "", when: base + 1000 }, { text: "x".repeat(181), when: base + 1000 }, { text: "past", when: base - 1 }, { text: "nan", when: NaN }, { text: "str", when: "soon" }]) {
    assert.throws(() => adapter.update(bad), /Invalid reminder/, JSON.stringify(bad));
  }
  assert.equal(store.read().tasks.some(x => ["past", "nan", "str"].includes(x.text)), false);
});

test("a bound reminders() lists a repeating reminder under its next run, and cancelling removes it", t => {
  const { store, file, service, scheduler, notified, base } = bound(t);
  const adapter = reminders(file, () => {});
  const added = service.add({ text: "stand-up", due: base + 60000, repeat: "daily" });
  assert.deepEqual(adapter.update().map(x => [x.text, x.when]), [["stand-up", base + 60000]]);
  assert.equal(scheduler.tick(base + 120000), 1);
  assert.deepEqual(notified, ["stand-up"]);
  const [next] = adapter.update();
  assert.equal(next.text, "stand-up");
  assert.ok(next.when > base + 120000, "the run that fired is gone and the next one is listed");
  assert.deepEqual(adapter.update({ cancel: added.id }), []);
  assert.equal(store.read().tasks.length, 0);
});

test("a bound update enforces the 40 reminder limit", t => {
  const { file, base } = bound(t);
  const adapter = reminders(file, () => {});
  // An hour ahead: the limit counts reminders still to come on the real clock, so on a slow runner
  // reminders due a few seconds out would drop out of the count before the 41st is tried.
  const ahead = base + 3_600_000;
  for (let i = 1; i <= 40; i += 1) adapter.update({ text: "r" + i, when: ahead + i * 1000 });
  assert.throws(() => adapter.update({ text: "one too many", when: ahead + 99000 }), /Invalid reminder/);
  assert.equal(adapter.update().length, 40);
});

test("binding after reminders() was built and unbinding again both take effect at call time", t => {
  const { file, store } = setup(t);
  const base = Date.now();
  const legacy = [];
  const adapter = reminders(file, text => legacy.push(text));
  let n = 0;
  const service = createTasksService({ store, now: () => base, newId: () => "t" + (n += 1) });
  const notified = [];
  bindTasks({ service, scheduler: createTaskScheduler({ store, notify: x => notified.push(x), now: () => base }) });
  t.after(() => bindTasks(null));
  adapter.update({ text: "bound", when: base + 1000 });
  adapter.tick(base + 1000);
  assert.deepEqual(notified, ["bound"]);
  bindTasks(null);
  adapter.update({ text: "legacy", when: base + 5000 });
  assert.equal(fs.existsSync(file), true, "unbound: back to the plaintext file");
  adapter.tick(base + 5000);
  assert.deepEqual(legacy, ["legacy"]);
});

test("tickBound returns 0 when nothing is bound and never throws", t => {
  assert.equal(tickBound(), 0);
  bindTasks({ service: {}, scheduler: { tick: () => { throw new Error("store exploded"); } } });
  t.after(() => bindTasks(null));
  assert.equal(tickBound(), 0);
  const { file } = setup(t);
  assert.doesNotThrow(() => reminders(file, () => {}).tick());
  bindTasks({ service: {}, scheduler: { tick: at => at } });
  assert.equal(tickBound(123), 123);
});
