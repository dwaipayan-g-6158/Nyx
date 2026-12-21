"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createStore } = require("../src/nyx-store");
const { create, createMemoryService, startRetention, CATEGORIES } = require("../src/nyx-ui-memory");

const NOW = 1_800_000_000_000;
const DAY = 86400000;
const fake = { isEncryptionAvailable: () => true, getSelectedStorageBackend: () => "dpapi", encryptString: s => Buffer.from("E:" + s), decryptString: b => b.toString().slice(2) };

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-memory-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function setup(t, extra = {}) {
  const dir = tempDir(t);
  const clock = { now: NOW };
  const store = createStore({ dir, safeStorage: fake, windows: false, now: () => clock.now });
  const counts = {};
  const newId = kind => kind + (counts[kind] = (counts[kind] || 0) + 1);
  const events = [];
  const svc = createMemoryService({ store, now: () => clock.now, newId, emit: (event, payload) => events.push([event, payload]), ...extra });
  return { svc, store, events, clock, dir };
}

test("categories are the four memory groups", () => {
  assert.deepEqual(CATEGORIES, ["personal", "preferences", "projects", "general"]);
});

test("add trims the text, fills defaults and emits changed", t => {
  const { svc, store, events } = setup(t);
  assert.deepEqual(svc.add({ text: " Prefers concise answers " }), { id: "n1", text: "Prefers concise answers", category: "general", tags: [], pinned: false, createdAt: NOW });
  assert.deepEqual(store.read().notes.map(n => n.text), ["Prefers concise answers"]);
  assert.deepEqual(events, [["changed", undefined]]);
});

test("add rejects invalid notes and writes nothing", t => {
  const { svc, store, events } = setup(t);
  const bad = [
    {}, { text: "" }, { text: "   " }, { text: 5 }, { text: "x".repeat(201) }, { text: "a", category: "work" },
    { text: "a", tags: "style" }, { text: "a", tags: [1] }, { text: "a", tags: [""] }, { text: "a", tags: ["x".repeat(25)] },
    { text: "a", tags: ["a", "b", "c", "d", "e", "f"] },
  ];
  for (const input of bad) assert.throws(() => svc.add(input), /Invalid note/, JSON.stringify(input));
  for (const input of [undefined, null, "text", []]) assert.throws(() => svc.add(input), /Invalid note/);
  assert.deepEqual(store.read().notes, []);
  assert.deepEqual(events, []);
});

test("add lower-cases and de-duplicates tags and accepts 200 characters", t => {
  const { svc } = setup(t);
  const note = svc.add({ text: "y".repeat(200), category: "projects", tags: ["Style", " style ", "Work"] });
  assert.deepEqual(note.tags, ["style", "work"]);
  assert.equal(note.category, "projects");
  assert.equal(note.text.length, 200);
});

test("the 201st note is refused with a clear message", t => {
  const { svc, store } = setup(t);
  store.update(d => { for (let i = 0; i < 200; i += 1) d.notes.push({ id: "k" + i, text: "n" + i, category: "general", tags: [], pinned: false, createdAt: NOW }); return d; });
  assert.throws(() => svc.add({ text: "one more" }), /full/);
  assert.equal(store.read().notes.length, 200);
});

test("update changes only the supplied fields and validates only those", t => {
  const { svc, store } = setup(t);
  svc.add({ text: "Name: Giri", category: "personal", tags: ["id"] });
  assert.deepEqual(svc.update({ id: "n1", pinned: true }), { id: "n1", text: "Name: Giri", category: "personal", tags: ["id"], pinned: true, createdAt: NOW });
  assert.equal(svc.update({ id: "n1", text: " Name: Giri R " }).text, "Name: Giri R");
  assert.deepEqual(svc.update({ id: "n1", tags: ["a", "A"] }).tags, ["a"]);
  assert.equal(svc.update({ id: "n1", category: "general" }).category, "general");
  for (const bad of [{ text: "" }, { text: "x".repeat(201) }, { category: "work" }, { tags: "a" }, { pinned: "yes" }]) {
    assert.throws(() => svc.update({ id: "n1", ...bad }), /Invalid note/);
  }
  assert.throws(() => svc.update({ id: "missing", pinned: true }), /not found/);
  assert.throws(() => svc.update(null), /Invalid note/);
  // A note that came in through store.patch or the v2 import may exceed the editor's rules; pinning it still works.
  store.update(d => { d.notes.push({ id: "long", text: "z".repeat(300), category: "general", tags: ["a", "b", "c", "d", "e", "f", "g"], pinned: false, createdAt: NOW }); return d; });
  assert.equal(svc.update({ id: "long", pinned: true }).pinned, true);
});

test("remove deletes one note and ignores an unknown id", t => {
  const { svc, store, events } = setup(t);
  svc.add({ text: "one" });
  svc.add({ text: "two" });
  events.length = 0;
  svc.remove({ id: "missing" });
  assert.equal(store.read().notes.length, 2);
  svc.remove({ id: "n1" });
  assert.deepEqual(store.read().notes.map(n => n.text), ["two"]);
  assert.deepEqual(events, [["changed", undefined]]);
});

test("list puts pinned notes first, then newest; ties go to the later note", t => {
  const { svc, clock } = setup(t);
  svc.add({ text: "oldest" });
  clock.now += 1000;
  svc.add({ text: "middle" });
  svc.add({ text: "middle twin" });
  clock.now += 1000;
  svc.add({ text: "newest" });
  svc.update({ id: "n1", pinned: true });
  assert.deepEqual(svc.list().map(n => n.text), ["oldest", "newest", "middle twin", "middle"]);
});

test("recallCandidates returns at most 12 texts, pinned first", t => {
  const { svc } = setup(t);
  for (let i = 1; i <= 15; i += 1) svc.add({ text: "note " + i });
  svc.update({ id: "n1", pinned: true });
  const texts = svc.recallCandidates();
  assert.equal(texts.length, 12);
  assert.equal(texts[0], "note 1");
  assert.equal(texts[1], "note 15");
  assert.equal(svc.list()[0].id, "n1");
});

test("getState reports the settings and the note count", t => {
  const { svc } = setup(t);
  svc.add({ text: "one" });
  assert.deepEqual(svc.getState(), { incognito: false, recall: false, historyDays: 30, noteCount: 1 });
});

test("an unreadable store rejects list, getState and export but not recallCandidates", t => {
  const { svc, dir } = setup(t);
  fs.writeFileSync(path.join(dir, "nyx-store.dat"), "encrypted:v3:garbage");
  assert.throws(() => svc.list(), /Memory is unavailable/);
  assert.throws(() => svc.getState(), /Memory is unavailable/);
  assert.throws(() => svc.exportNotes(), /Memory is unavailable/);
  assert.throws(() => svc.add({ text: "x" }), /Memory is unavailable/);
  assert.deepEqual(svc.recallCandidates(), []);
});

test("memory import keeps tasks and conversations and rejects hostile files", t => {
  const { svc, store } = setup(t);
  const task = { id: "t1", text: "Call Ana", due: NOW + DAY, done: false, source: "manual", createdAt: NOW };
  const conversation = { id: "c1", title: "Hi", pinned: false, createdAt: NOW, updatedAt: NOW, messages: [{ role: "user", content: "hello", at: NOW }] };
  store.update(d => { d.tasks.push(task); d.conversations.push(conversation); return d; });
  const before = { tasks: store.read().tasks, conversations: store.read().conversations };

  const first = { version: 3, notes: [{ text: "A", category: "projects" }, { text: "a" }, { text: "b".repeat(201) }, { text: "C", category: "bogus" }] };
  assert.deepEqual(svc.importNotes(JSON.stringify(first)), { added: 1, skipped: 3 });
  assert.deepEqual(store.read().notes.map(n => [n.text, n.category]), [["A", "projects"]]);

  const many = { version: 3, notes: Array.from({ length: 300 }, (_, i) => ({ text: "distinct " + i })) };
  assert.deepEqual(svc.importNotes(JSON.stringify(many)), { added: 199, skipped: 101 });
  assert.equal(store.read().notes.length, 200);
  assert.deepEqual({ tasks: store.read().tasks, conversations: store.read().conversations }, before);

  assert.throws(() => svc.importNotes('{"version":2,"notes":[]}'), /version/);
  assert.throws(() => svc.importNotes("{"), /Invalid memory file/);
  assert.throws(() => svc.importNotes('{"version":3,"notes":5}'), /Invalid memory file/);
  assert.throws(() => svc.importNotes("[]"), /version/);
  assert.throws(() => svc.importNotes(42), /Invalid memory file/);
  assert.throws(() => svc.importNotes("x".repeat(200001)), /too large/);
});

test("import ignores foreign ids, de-duplicates inside the file and skips junk entries without writing", t => {
  const { svc, store, events } = setup(t);
  const file = { version: 3, notes: [{ id: "evil", text: "Keep", pinned: true, createdAt: NOW - 5 }, { text: "keep" }, null, 7, "text", { text: 3 }, { text: "Future", createdAt: NOW * 2 }] };
  assert.deepEqual(svc.importNotes(JSON.stringify(file)), { added: 2, skipped: 5 });
  const notes = store.read().notes;
  assert.deepEqual(notes.map(n => [n.id, n.text, n.pinned, n.createdAt]), [["n1", "Keep", true, NOW - 5], ["n2", "Future", false, NOW]]);
  events.length = 0;
  assert.deepEqual(svc.importNotes(JSON.stringify(file)), { added: 0, skipped: 7 });
  assert.deepEqual(events, [], "nothing added: no write and no event");
});

test("export holds only the version and the notes", t => {
  const { svc, store } = setup(t);
  svc.add({ text: "one", tags: ["a"] });
  store.update(d => { d.conversations.push({ id: "c1", title: "Secret chat", pinned: false, createdAt: NOW, updatedAt: NOW, messages: [] }); return d; });
  const json = svc.exportNotes();
  assert.deepEqual(Object.keys(JSON.parse(json)), ["version", "notes"]);
  assert.equal(JSON.parse(json).version, 3);
  assert.doesNotMatch(json, /Secret chat/);
  // The export imports cleanly into a fresh store.
  const other = setup(t);
  assert.deepEqual(other.svc.importNotes(json), { added: 1, skipped: 0 });
  assert.deepEqual(other.svc.list().map(n => [n.text, n.tags]), [["one", ["a"]]]);
});

test("create returns handlers for the memory domain and touches no deps", () => {
  const touched = [];
  const deps = new Proxy({}, { get: (_t, key) => { touched.push(String(key)); return undefined; } });
  const mod = create(deps);
  assert.deepEqual(touched, [], "create reads nothing from deps");
  for (const name of ["list", "add", "update", "remove", "recallCandidates", "exportNotes", "importNotes", "getState"]) {
    assert.equal(typeof mod.handlers[name], "function", name);
  }
});

test("handlers call the service and changes are broadcast as memory:changed", async t => {
  const dir = tempDir(t);
  const store = createStore({ dir, safeStorage: fake, windows: false, now: () => NOW });
  const sent = [];
  const mod = create({ store, broadcast: (...args) => sent.push(args) });
  const note = await mod.handlers.add({ text: "Prefers tea" }, {});
  assert.equal(note.text, "Prefers tea");
  assert.deepEqual((await mod.handlers.list(undefined, {})).map(n => n.text), ["Prefers tea"]);
  assert.deepEqual(sent, [["memory", "changed", undefined]]);
  await assert.rejects(async () => mod.handlers.add({ text: "" }, {}), /Invalid note/);
});

// ---- recall switch and delete all memory ----

test("setRecall flips the stored flag, emits changed and rejects non-booleans", t => {
  const { svc, store, events } = setup(t);
  assert.equal(svc.getState().recall, false);
  svc.setRecall({ on: true });
  assert.equal(store.read().settings.recall, true);
  assert.equal(svc.getState().recall, true);
  assert.deepEqual(events, [["changed", undefined]]);
  svc.setRecall({ on: false });
  assert.equal(store.read().settings.recall, false);
  for (const bad of [{}, { on: "yes" }, { on: 1 }, null, undefined]) assert.throws(() => svc.setRecall(bad), /on must be a boolean/);
});

test("clearAll removes every note and saved chat, pinned ones too, and keeps tasks and settings", t => {
  const { svc, store, events } = setup(t);
  svc.add({ text: "Name: Giri", category: "personal" });
  svc.update({ id: "n1", pinned: true });
  svc.add({ text: "Prefers tea" });
  svc.setRecall({ on: true });
  store.update(d => {
    d.conversations.push(conversation("c1", NOW), conversation("c2", NOW, { pinned: true }));
    d.tasks.push({ id: "t1", text: "Call Sam", due: null, done: false, source: "manual", createdAt: NOW });
    d.settings.historyDays = 90;
    d.meta.suggestions = [{ id: "s1", text: "Likes jazz", category: "preferences" }];
    d.meta.dismissed = ["likes rock"];
    d.meta.keep = { me: true };
    return d;
  });
  events.length = 0;

  assert.deepEqual(svc.clearAll(), { notes: 2, conversations: 2 });

  const doc = store.read();
  assert.deepEqual(doc.notes, []);
  assert.deepEqual(doc.conversations, []);
  assert.deepEqual(doc.tasks.map(task => task.id), ["t1"]);
  assert.deepEqual(doc.settings, { recall: true, incognito: false, historyDays: 90 });
  assert.deepEqual(doc.meta, { keep: { me: true } });
  assert.deepEqual(events, [["changed", undefined], ["cleared", undefined]]);
  assert.deepEqual(svc.getState(), { incognito: false, recall: true, historyDays: 90, noteCount: 0 });
});

test("clearAll also deletes the saved screenshots, and a failing delete does not undo it", t => {
  let cleared = 0;
  const { store } = setup(t);
  const svc = createMemoryService({ store, now: () => NOW, onCleared: () => { cleared += 1; } });
  store.update(d => { d.conversations.push(conversation("c1", NOW)); return d; });
  svc.clearAll();
  assert.equal(cleared, 1);
  store.update(d => { d.conversations.push(conversation("c2", NOW)); return d; });
  const failing = createMemoryService({ store, now: () => NOW, onCleared: () => { throw new Error("disk"); } });
  assert.doesNotThrow(() => failing.clearAll());
  assert.deepEqual(store.read().conversations, []);
});

test("clearAll still works while incognito, and an empty memory is not rewritten", t => {
  const { svc, store, events } = setup(t);
  svc.add({ text: "Prefers tea" });
  store.update(d => { d.conversations.push(conversation("c1", NOW)); return d; });
  svc.setIncognito({ on: true });
  events.length = 0;
  assert.deepEqual(svc.clearAll(), { notes: 1, conversations: 1 });
  assert.equal(store.read().settings.incognito, true);
  const counted = counting(store);
  const again = createMemoryService({ store: counted, now: () => NOW, emit: (event, payload) => events.push([event, payload]) });
  events.length = 0;
  assert.deepEqual(again.clearAll(), { notes: 0, conversations: 0 });
  assert.equal(counted.calls.update, 0);
  assert.deepEqual(events, []);
});

test("clearAll on an unreadable store rejects and leaves the file alone", t => {
  const { svc, dir } = setup(t);
  const file = path.join(dir, "nyx-store.dat");
  fs.writeFileSync(file, "encrypted:v3:garbage");
  assert.throws(() => svc.clearAll(), /Memory is unavailable/);
  assert.equal(fs.readFileSync(file, "utf8"), "encrypted:v3:garbage");
});

test("clearAll never touches the old nyx-memory.dat", t => {
  const dir = tempDir(t);
  const legacy = path.join(dir, "nyx-memory.dat");
  fs.writeFileSync(legacy, "legacy bytes");
  const before = fs.statSync(legacy);
  const store = createStore({ dir, safeStorage: fake, windows: false, now: () => NOW });
  const svc = createMemoryService({ store, now: () => NOW });
  svc.add({ text: "Prefers tea" });
  svc.clearAll();
  assert.equal(fs.readFileSync(legacy, "utf8"), "legacy bytes");
  assert.equal(fs.statSync(legacy).mtimeMs, before.mtimeMs);
});

test("setRecall and clearAll are handlers, and clearAll broadcasts memory:cleared", async t => {
  const dir = tempDir(t);
  const store = createStore({ dir, safeStorage: fake, windows: false, now: () => NOW });
  const sent = [];
  const mod = create({ store, broadcast: (...args) => sent.push(args) });
  await mod.handlers.add({ text: "Prefers tea" }, {});
  sent.length = 0;
  await mod.handlers.setRecall({ on: true }, {});
  assert.deepEqual(await mod.handlers.getState(undefined, {}), { incognito: false, recall: true, historyDays: 30, noteCount: 1 });
  assert.deepEqual(await mod.handlers.clearAll(undefined, {}), { notes: 1, conversations: 0 });
  assert.deepEqual(sent, [["memory", "changed", undefined], ["memory", "changed", undefined], ["memory", "cleared", undefined]]);
  assert.doesNotThrow(() => structuredClone([sent]));
});

// ---- Task 2: incognito and retention ----

function fakeController(days = 30) {
  const ctl = {
    values: { nyxHistoryDays: days },
    updates: [],
    listeners: [],
    // What applyUpdate returns; the value is applied (and listeners told) unless refuse is set.
    result: () => ({ status: "ok" }),
    refuse: false,
    get: key => ctl.values[key],
    applyUpdate: (key, value) => {
      ctl.updates.push([key, value]);
      if (!ctl.refuse) {
        ctl.values[key] = value;
        for (const fn of [...ctl.listeners]) fn(value, { ...ctl.values });
      }
      return ctl.result();
    },
    subscribeKey: (key, fn) => {
      assert.equal(key, "nyxHistoryDays");
      ctl.listeners.push(fn);
      return () => { ctl.listeners.splice(ctl.listeners.indexOf(fn), 1); };
    },
  };
  return ctl;
}

function counting(store) {
  const calls = { read: 0, update: 0 };
  return { calls, read: () => { calls.read += 1; return store.read(); }, update: m => { calls.update += 1; return store.update(m); } };
}

const conversation = (id, at, extra = {}) => ({ id, title: id, pinned: false, createdAt: at, updatedAt: at, messages: [{ role: "user", content: "hi", at }], ...extra });

test("setIncognito flips the stored flag, emits changed and rejects non-booleans", t => {
  const { svc, store, events } = setup(t);
  svc.setIncognito({ on: true });
  assert.equal(store.read().settings.incognito, true);
  assert.equal(svc.getState().incognito, true);
  assert.deepEqual(events, [["changed", undefined]]);
  svc.setIncognito({ on: false });
  assert.equal(store.read().settings.incognito, false);
  for (const bad of [{}, { on: "yes" }, { on: 1 }, null, undefined]) assert.throws(() => svc.setIncognito(bad), /on must be a boolean/);
});

test("setHistoryDays accepts whole days from 1 to 365 and writes through applyUpdate", t => {
  const ctl = fakeController();
  const { svc, events } = setup(t, { settingsController: ctl });
  for (const bad of [0, 366, 1.5, "30", NaN, null, undefined]) assert.throws(() => svc.setHistoryDays({ days: bad }), /days must be an integer from 1 to 365/);
  assert.throws(() => svc.setHistoryDays(null), /days/);
  assert.deepEqual(ctl.updates, []);
  svc.setHistoryDays({ days: 90 });
  assert.deepEqual(ctl.updates, [["nyxHistoryDays", 90]]);
  svc.setHistoryDays({ days: 1 });
  svc.setHistoryDays({ days: 365 });
  assert.deepEqual(ctl.updates.map(u => u[1]), [90, 1, 365]);
  assert.equal(events.length, 3);
});

test("setHistoryDays surfaces the controller's refusal and waits for an async result", async t => {
  const ctl = fakeController();
  const { svc, events } = setup(t, { settingsController: ctl });
  ctl.refuse = true;
  ctl.result = () => ({ status: "error", message: "nyxHistoryDays: out of range" });
  assert.throws(() => svc.setHistoryDays({ days: 10 }), /out of range/);
  ctl.result = () => ({ status: "error" });
  assert.throws(() => svc.setHistoryDays({ days: 10 }), /could not be saved/);
  assert.deepEqual(events, []);
  ctl.refuse = false;
  ctl.result = () => Promise.resolve({ status: "ok" });
  const pending = svc.setHistoryDays({ days: 10 });
  assert.ok(pending instanceof Promise);
  await pending;
  assert.deepEqual(events, [["changed", undefined]]);
  ctl.refuse = true;
  ctl.result = () => Promise.resolve({ status: "error", message: "late failure" });
  await assert.rejects(async () => svc.setHistoryDays({ days: 12 }), /late failure/);
});

test("getState reports the preference as the history setting", t => {
  const ctl = fakeController(90);
  const { svc } = setup(t, { settingsController: ctl });
  assert.equal(svc.getState().historyDays, 90);
  ctl.values.nyxHistoryDays = undefined;
  assert.equal(svc.getState().historyDays, 30);
});

test("startRetention prunes a 40-day-old conversation with one write and a second start writes nothing", t => {
  const dir = tempDir(t);
  const clock = { now: NOW - 40 * DAY };
  const real = createStore({ dir, safeStorage: fake, windows: false, now: () => clock.now });
  real.update(d => { d.conversations.push(conversation("old", clock.now)); d.conversations.push(conversation("pin", clock.now, { pinned: true })); return d; });
  clock.now = NOW;
  const store = counting(real);
  const ctl = fakeController(30);
  const stop = startRetention({ store, settingsController: ctl, now: () => NOW });
  assert.equal(store.calls.update, 1);
  assert.deepEqual(real.read().conversations.map(c => c.id), ["pin"]);
  stop();
  const again = startRetention({ store, settingsController: ctl, now: () => NOW });
  assert.equal(store.calls.update, 1, "nothing left to prune: no second write");
  again();
});

test("startRetention mirrors the preference into the store and re-syncs when it changes", t => {
  const dir = tempDir(t);
  const clock = { now: NOW - 10 * DAY };
  const real = createStore({ dir, safeStorage: fake, windows: false, now: () => clock.now });
  real.update(d => { d.conversations.push(conversation("ten", clock.now)); return d; });
  clock.now = NOW;
  const store = counting(real);
  const ctl = fakeController(90);
  const stop = startRetention({ store, settingsController: ctl, now: () => NOW });
  assert.equal(store.calls.update, 1);
  assert.equal(real.read().settings.historyDays, 90);
  assert.deepEqual(real.read().conversations.map(c => c.id), ["ten"]);
  ctl.applyUpdate("nyxHistoryDays", 7);
  assert.equal(store.calls.update, 2);
  assert.equal(real.read().settings.historyDays, 7);
  assert.deepEqual(real.read().conversations, [], "ten-day-old conversation pruned by the shorter window");
  ctl.applyUpdate("nyxHistoryDays", 7);
  assert.equal(store.calls.update, 2, "same value again: no write");
  stop();
  assert.equal(ctl.listeners.length, 0, "the returned function unsubscribes");
  ctl.applyUpdate("nyxHistoryDays", 30);
  assert.equal(store.calls.update, 2);
});

test("startRetention on a fresh profile or an unreadable store writes nothing and does not throw", t => {
  const fresh = setup(t);
  const store = counting(fresh.store);
  startRetention({ store, settingsController: fakeController(), now: () => NOW })();
  assert.equal(store.calls.update, 0);
  assert.equal(fs.existsSync(path.join(fresh.dir, "nyx-store.dat")), false);

  const broken = setup(t);
  fs.writeFileSync(path.join(broken.dir, "nyx-store.dat"), "encrypted:v3:garbage");
  const bstore = counting(broken.store);
  const logs = [];
  startRetention({ store: bstore, settingsController: fakeController(7), now: () => NOW, log: (...a) => logs.push(a) })();
  assert.equal(bstore.calls.update, 0);
  assert.equal(fs.readFileSync(path.join(broken.dir, "nyx-store.dat"), "utf8"), "encrypted:v3:garbage");
});

test("startRetention treats a missing or invalid preference as 30 days and logs a failed write", t => {
  const dir = tempDir(t);
  const clock = { now: NOW - 40 * DAY };
  const real = createStore({ dir, safeStorage: fake, windows: false, now: () => clock.now });
  real.update(d => { d.conversations.push(conversation("old", clock.now)); return d; });
  clock.now = NOW;
  const logs = [];
  const failing = { read: () => real.read(), update: () => { throw new Error("disk full"); } };
  const ctl = fakeController(30);
  ctl.values.nyxHistoryDays = "soon";
  assert.doesNotThrow(() => startRetention({ store: failing, settingsController: ctl, now: () => NOW, log: (...a) => logs.push(a.join(" ")) })());
  assert.match(logs.join("\n"), /disk full/);
  startRetention({ store: real, settingsController: ctl, now: () => NOW })();
  assert.deepEqual(real.read().conversations, []);
});

test("memory.start runs retention once and dispose stops it", t => {
  const dir = tempDir(t);
  const store = createStore({ dir, safeStorage: fake, windows: false, now: () => NOW });
  const ctl = fakeController(30);
  const mod = create({ store, settingsController: ctl, broadcast: () => {} });
  assert.equal(ctl.listeners.length, 0, "nothing subscribes at registration");
  mod.start();
  assert.equal(ctl.listeners.length, 1);
  mod.start();
  assert.equal(ctl.listeners.length, 1, "start is idempotent");
  mod.dispose();
  assert.equal(ctl.listeners.length, 0);
  assert.equal(typeof mod.handlers.setIncognito, "function");
  assert.equal(typeof mod.handlers.setHistoryDays, "function");
});

// ---- Task 3: suggestions that need confirmation ----

const user = content => ({ role: "user", content });

test("observe stores rule suggestions, returns the new ones and does nothing twice", t => {
  const { svc, store, events } = setup(t);
  const turns = [user("My name is Sam Rivera. I prefer concise answers."), { role: "assistant", content: "Noted, Sam." }];
  const found = svc.observe({ turns });
  assert.deepEqual(found, [
    { id: "s1", text: "Name: Sam Rivera", category: "personal", rule: "name", score: 0.8 },
    { id: "s2", text: "Prefers concise answers", category: "preferences", rule: "preference", score: 0.7 },
  ]);
  assert.deepEqual(store.read().meta.suggestions, found);
  assert.deepEqual(store.read().notes, [], "nothing is saved without a click");
  assert.deepEqual(svc.suggestions(), found);
  assert.deepEqual(events, [["changed", undefined]]);
  const counted = counting(store);
  const again = createMemoryService({ store: counted, now: () => NOW, newId: () => "never", emit: () => {} });
  assert.deepEqual(again.observe({ turns }), [], "already pending");
  assert.equal(counted.calls.update, 0, "no new suggestion: no write");
});

test("observe while incognito or on an unreadable store returns nothing and never writes", t => {
  const { svc, store, dir } = setup(t);
  svc.setIncognito({ on: true });
  const counted = counting(store);
  const quiet = createMemoryService({ store: counted, now: () => NOW, newId: () => "x", emit: () => {} });
  assert.deepEqual(quiet.observe({ turns: [user("remember that the demo is on Friday")] }), []);
  assert.equal(counted.calls.update, 0);
  assert.equal(store.read().meta.suggestions, undefined);
  const broken = setup(t);
  fs.writeFileSync(path.join(broken.dir, "nyx-store.dat"), "encrypted:v3:garbage");
  assert.deepEqual(broken.svc.observe({ turns: [user("remember that the demo is on Friday")] }), []);
  for (const bad of [undefined, {}, { turns: "hi" }, null]) assert.throws(() => svc.observe(bad), /turns must be an array/);
});

test("observe leaves out text that is already a note or already pending", t => {
  const { svc } = setup(t);
  svc.add({ text: "Prefers tea" });
  assert.deepEqual(svc.observe({ turns: [user("I prefer tea.")] }), []);
  assert.equal(svc.observe({ turns: [user("remember that the demo is on Friday")] }).length, 1);
  assert.deepEqual(svc.observe({ turns: [user("Remember that the demo is on friday!")] }), []);
});

test("accepting a suggestion adds the note and clears it; an edited text is validated", t => {
  const { svc, store, events } = setup(t);
  svc.observe({ turns: [user("I prefer tea."), user("remember that the demo is on Friday")] });
  assert.deepEqual(svc.suggestions().map(s => s.id), ["s1", "s2"]);
  events.length = 0;
  const note = svc.acceptSuggestion({ id: "s1" });
  assert.deepEqual(note, { id: "n1", text: "The demo is on Friday", category: "general", tags: [], pinned: false, createdAt: NOW });
  assert.deepEqual(store.read().notes, [note]);
  assert.deepEqual(svc.suggestions().map(s => s.id), ["s2"]);
  assert.deepEqual(events, [["changed", undefined]]);
  assert.throws(() => svc.acceptSuggestion({ id: "s2", text: "" }), /Invalid note/);
  assert.throws(() => svc.acceptSuggestion({ id: "s2", text: "z".repeat(201) }), /Invalid note/);
  assert.deepEqual(svc.suggestions().map(s => s.id), ["s2"], "a refused edit keeps the suggestion");
  const edited = svc.acceptSuggestion({ id: "s2", text: "Prefers green tea" });
  assert.deepEqual([edited.text, edited.category], ["Prefers green tea", "preferences"]);
  assert.deepEqual(svc.suggestions(), []);
  assert.throws(() => svc.acceptSuggestion({ id: "s2" }), /not found/);
  assert.throws(() => svc.acceptSuggestion(null), /not found/);
});

test("an edited acceptance does not bring the original suggestion back", t => {
  const { svc } = setup(t);
  const turns = [user("I prefer tea.")];
  svc.observe({ turns });
  svc.acceptSuggestion({ id: "s1", text: "Prefers green tea" });
  assert.deepEqual(svc.observe({ turns }), [], "the original wording is remembered as dealt with");
});

test("accepting into a full memory is refused and keeps the suggestion", t => {
  const { svc, store } = setup(t);
  svc.observe({ turns: [user("I prefer tea.")] });
  store.update(d => { for (let i = 0; i < 200; i += 1) d.notes.push({ id: "k" + i, text: "n" + i, category: "general", tags: [], pinned: false, createdAt: NOW }); return d; });
  assert.throws(() => svc.acceptSuggestion({ id: "s1" }), /full/);
  assert.equal(svc.suggestions().length, 1);
});

test("a dismissed text is not suggested again, even by a new service on the same store", t => {
  const { svc, store, events } = setup(t);
  svc.observe({ turns: [user("I prefer tea.")] });
  events.length = 0;
  svc.dismissSuggestion({ id: "s1" });
  assert.deepEqual(svc.suggestions(), []);
  assert.deepEqual(store.read().meta.dismissed, ["preferstea"]);
  assert.deepEqual(events, [["changed", undefined]]);
  svc.dismissSuggestion({ id: "s1" });
  svc.dismissSuggestion(null);
  assert.equal(events.length, 1, "an unknown id is a no-op");
  const fresh = createMemoryService({ store, now: () => NOW, newId: () => "z", emit: () => {} });
  assert.deepEqual(fresh.observe({ turns: [user("I prefer tea!")] }), []);
});

test("the 21st pending suggestion evicts the oldest and only 100 dismissed keys are kept", t => {
  const { svc, store } = setup(t);
  for (let i = 1; i <= 21; i += 1) svc.observe({ turns: [user("remember that fact number " + i)] });
  const pending = svc.suggestions();
  assert.equal(pending.length, 20);
  assert.equal(pending[0].id, "s2");
  assert.equal(pending[19].id, "s21");
  for (let i = 1; i <= 101; i += 1) {
    svc.observe({ turns: [user("remember that dismissed number " + i)] });
    const last = svc.suggestions().at(-1);
    svc.dismissSuggestion({ id: last.id });
  }
  const dismissed = store.read().meta.dismissed;
  assert.equal(dismissed.length, 100);
  assert.equal(dismissed[0], "dismissednumber2");
  assert.equal(dismissed[99], "dismissednumber101");
});

test("suggestion handlers are exposed on the domain", async t => {
  const dir = tempDir(t);
  const store = createStore({ dir, safeStorage: fake, windows: false, now: () => NOW });
  const mod = create({ store, broadcast: () => {} });
  for (const name of ["observe", "suggestions", "acceptSuggestion", "dismissSuggestion"]) assert.equal(typeof mod.handlers[name], "function", name);
  const found = await mod.handlers.observe({ turns: [user("I prefer tea.")] }, {});
  assert.equal(found.length, 1);
  assert.equal((await mod.handlers.acceptSuggestion({ id: found[0].id }, {})).text, "Prefers tea");
});

test("with the real settings controller, setHistoryDays updates the preference and the store mirror prunes", t => {
  const { createSettingsController } = require("../src/settings-controller");
  const dir = tempDir(t);
  const controller = createSettingsController({ prefsPath: path.join(dir, "clawd-prefs.json") });
  const clock = { now: NOW - 10 * DAY };
  const store = createStore({ dir, safeStorage: fake, windows: false, now: () => clock.now });
  store.update(d => { d.conversations.push(conversation("ten", clock.now)); d.conversations.push(conversation("pin", clock.now, { pinned: true })); return d; });
  clock.now = NOW;
  const svc = createMemoryService({ store, settingsController: controller, now: () => NOW, newId: () => "n1", emit: () => {} });
  const stop = startRetention({ store, settingsController: controller, now: () => NOW });
  assert.equal(controller.get("nyxHistoryDays"), 30);
  assert.deepEqual(store.read().conversations.map(c => c.id), ["ten", "pin"]);
  svc.setHistoryDays({ days: 7 });
  assert.equal(controller.get("nyxHistoryDays"), 7);
  assert.equal(svc.getState().historyDays, 7);
  assert.equal(store.read().settings.historyDays, 7);
  assert.deepEqual(store.read().conversations.map(c => c.id), ["pin"]);
  stop();
});
