"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createSnipStore, liveConversationIds, SNIP_TTL_MS, MAX_IMAGE_BASE64_CHARS } = require("../src/nyx-snip-store");

const fake = { isEncryptionAvailable: () => true, getSelectedStorageBackend: () => "dpapi", encryptString: s => Buffer.from("E:" + s), decryptString: b => b.toString().slice(2) };
const DAY = 86400000;
const START = 1_000 * DAY;

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-snips-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, "nyx-snips");
}
function clock(start = START) {
  const c = { at: start, now: () => c.at };
  return c;
}
function open(t, opts = {}) {
  const dir = tempDir(t);
  const c = opts.clock || clock();
  const store = createSnipStore({ dir, safeStorage: fake, windows: false, now: c.now, ...opts });
  return { store, dir, c };
}
const SNIP = {
  text: "Quarterly Sales Review\nRevenue grew 12 percent",
  thumb: "data:image/png;base64,AAAA",
  image: { mediaType: "image/png", data: "iVBORw0KGgo=", width: 40, height: 20 },
};
const files = dir => (fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []);

test("a snip round-trips and the file holds no readable text or image", t => {
  const { store, dir } = open(t);
  store.save("c-1", SNIP);
  assert.deepEqual(files(dir), ["c-1.dat"]);
  const raw = fs.readFileSync(path.join(dir, "c-1.dat"), "utf8");
  assert.match(raw, /^encrypted:snip:v1:/);
  assert.ok(!raw.includes("Quarterly Sales Review"), "the text is not stored in the clear");
  assert.ok(!raw.includes(SNIP.image.data), "the picture is not stored in the clear");
  const loaded = store.load("c-1");
  assert.equal(loaded.text, SNIP.text);
  assert.equal(loaded.thumb, SNIP.thumb);
  assert.deepEqual(loaded.image, SNIP.image);
});

test("load answers null for an unknown conversation", t => {
  const { store } = open(t);
  assert.equal(store.load("c-nothing"), null);
});

test("capturedAt is kept from the caller and defaults to now", t => {
  const { store, c } = open(t);
  store.save("c-1", SNIP);
  assert.equal(store.load("c-1").capturedAt, c.at);
  store.save("c-2", { ...SNIP, capturedAt: c.at - 1000 });
  assert.equal(store.load("c-2").capturedAt, c.at - 1000);
  store.save("c-3", { ...SNIP, capturedAt: c.at + 5 * DAY });
  assert.equal(store.load("c-3").capturedAt, c.at, "a time from the future is not trusted");
});

test("a snip is gone three days after it was captured, and its file is deleted", t => {
  const { store, dir, c } = open(t);
  assert.equal(SNIP_TTL_MS, 3 * DAY);
  store.save("c-1", SNIP);
  c.at += SNIP_TTL_MS - 1;
  assert.ok(store.load("c-1"));
  c.at += 1;
  assert.equal(store.load("c-1"), null);
  assert.deepEqual(files(dir), []);
});

test("saving again keeps the original capture time", t => {
  const { store, c } = open(t);
  const first = c.at;
  store.save("c-1", { ...SNIP, capturedAt: first });
  c.at += 2 * DAY;
  store.save("c-1", { ...SNIP, capturedAt: first });
  c.at += DAY;
  assert.equal(store.load("c-1"), null);
});

test("remove deletes the file and is quiet when there is none", t => {
  const { store, dir } = open(t);
  store.save("c-1", SNIP);
  store.remove("c-1");
  assert.deepEqual(files(dir), []);
  assert.doesNotThrow(() => store.remove("c-1"));
});

test("sweep deletes expired snips by file age without opening them, and keeps fresh ones", t => {
  const { store, dir, c } = open(t);
  store.save("c-old", SNIP);
  store.save("c-new", SNIP);
  const old = new Date(c.at - SNIP_TTL_MS - 1000);
  fs.utimesSync(path.join(dir, "c-old.dat"), old, old);
  const fresh = new Date(c.at);
  fs.utimesSync(path.join(dir, "c-new.dat"), fresh, fresh);
  const removed = store.sweep();
  assert.deepEqual(removed, ["c-old"]);
  assert.deepEqual(files(dir), ["c-new.dat"]);
});

test("sweep with the live conversation ids also deletes the snips of conversations that are gone", t => {
  const { store, dir, c } = open(t);
  store.save("c-kept", SNIP);
  store.save("c-deleted", SNIP);
  const fresh = new Date(c.at);
  for (const name of files(dir)) fs.utimesSync(path.join(dir, name), fresh, fresh);
  const removed = store.sweep(new Set(["c-kept"]));
  assert.deepEqual(removed, ["c-deleted"]);
  assert.deepEqual(files(dir), ["c-kept.dat"]);
});

test("the live ids of the chat store are read on save, so a deleted chat's snip does not linger", t => {
  let live = new Set(["c-a", "c-b"]);
  const { store, dir } = open(t, { liveIds: () => live });
  store.save("c-a", SNIP);
  store.save("c-b", SNIP);
  live = new Set(["c-a", "c-c"]);
  store.save("c-c", SNIP);
  assert.deepEqual(files(dir), ["c-a.dat", "c-c.dat"]);
});

test("a failing liveIds never blocks a save", t => {
  const { store, dir } = open(t, { liveIds: () => { throw new Error("store unreadable"); } });
  assert.doesNotThrow(() => store.save("c-1", SNIP));
  assert.deepEqual(files(dir), ["c-1.dat"]);
});

test("liveConversationIds lists the saved chats and refuses an unreadable store, so a read failure never sweeps every snip", () => {
  const good = { read: () => ({ conversations: [{ id: "c-1" }, { id: "c-2" }], meta: {} }) };
  assert.deepEqual([...liveConversationIds(good)()].sort(), ["c-1", "c-2"]);
  const broken = { read: () => ({ conversations: [], meta: { storeError: "encryption unavailable" } }) };
  assert.throws(() => liveConversationIds(broken)(), /unreadable/);
});

test("an unreadable chat store leaves every snip in place", t => {
  const broken = { read: () => ({ conversations: [], meta: { storeError: "x" } }) };
  const { store, dir } = open(t, { liveIds: liveConversationIds(broken) });
  store.save("c-1", SNIP);
  store.save("c-2", SNIP);
  store.sweep();
  assert.deepEqual(files(dir), ["c-1.dat", "c-2.dat"]);
});

test("clear deletes every snip and leaves other files alone", t => {
  const { store, dir } = open(t);
  store.save("c-1", SNIP);
  store.save("c-2", SNIP);
  fs.writeFileSync(path.join(dir, "notes.txt"), "keep");
  store.clear();
  assert.deepEqual(files(dir), ["notes.txt"]);
});

test("ids that could leave the folder are refused", t => {
  const { store, dir } = open(t);
  for (const id of ["../evil", "a/b", "a\\b", "", "c-1.dat", "x".repeat(101), 7, null, "con:"]) {
    assert.throws(() => store.save(id, SNIP), /invalid/i, String(id));
    assert.throws(() => store.load(id), /invalid/i, String(id));
    assert.throws(() => store.remove(id), /invalid/i, String(id));
  }
  assert.deepEqual(files(dir), []);
  assert.deepEqual(files(path.dirname(dir)), []);
});

test("text longer than the store's cap is cut, not refused: a full screen of code must still be kept", t => {
  const { store } = open(t);
  store.save("c-1", { ...SNIP, text: "line of code\n".repeat(5000) });
  const loaded = store.load("c-1");
  assert.equal(loaded.text.length, 20000);
  assert.ok(loaded.text.startsWith("line of code\nline of code"));
  assert.deepEqual(loaded.image, SNIP.image);
  // A cut that would split a surrogate pair drops the half pair.
  const emoji = String.fromCodePoint(0x1f600);
  store.save("c-2", { ...SNIP, text: "a".repeat(19999) + emoji + "tail" });
  const cut = store.load("c-2").text;
  assert.equal(cut, "a".repeat(19999));
});

test("a malformed snip is refused", t => {
  const { store } = open(t);
  const bad = [
    null, "text", { ...SNIP, text: 5 }, { ...SNIP, thumb: 5 },     { ...SNIP, image: { ...SNIP.image, mediaType: "image/gif" } },
    { ...SNIP, image: { ...SNIP.image, data: "not base64!" } },
    { ...SNIP, image: { ...SNIP.image, data: "A".repeat(MAX_IMAGE_BASE64_CHARS + 4) } },
    { ...SNIP, image: { ...SNIP.image, width: 0 } },
  ];
  for (const snip of bad) assert.throws(() => store.save("c-1", snip), /invalid/i);
});

test("a snip without an image is kept for its text", t => {
  const { store } = open(t);
  const { image, ...textOnly } = SNIP;
  store.save("c-1", textOnly);
  assert.equal(store.load("c-1").image, undefined);
  assert.equal(store.load("c-1").text, SNIP.text);
});

test("a corrupt or foreign file loads as nothing and is removed", t => {
  const { store, dir } = open(t);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "c-1.dat"), "plain text, not encrypted");
  assert.equal(store.load("c-1"), null);
  assert.deepEqual(files(dir), []);
});

test("nothing is created until the first save", t => {
  const { store, dir } = open(t);
  store.load("c-1");
  store.sweep();
  store.clear();
  assert.equal(fs.existsSync(dir), false);
});
