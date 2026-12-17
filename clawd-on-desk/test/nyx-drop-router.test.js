"use strict";

const test = require("node:test");
const assert = require("node:assert");

const router = require("../src/nyx-drop-router");

function fakeStat(table) {
  return async (p) => {
    const entry = table[p];
    if (!entry) throw new Error("ENOENT " + p);
    return { isDirectory: () => entry === "dir", size: entry === "dir" ? 0 : entry };
  };
}

test("(a) one folder opens a terminal there", async () => {
  const result = await router.classifyDrop(["C:\\work"], fakeStat({ "C:\\work": "dir" }));
  assert.deepStrictEqual(result, { kind: "terminal", dir: "C:\\work" });
});

test("(b) kinds come from a lowercase extension table", async () => {
  const names = ["a.pdf", "b.DOCX", "c.txt", "d.md", "e.xlsx", "f.csv", "g.png", "h.JPG", "i.jpeg", "j.bmp", "k.exe", "l.zip"];
  const table = {};
  for (const n of names) table["C:\\in\\" + n] = 100;
  const kinds = {};
  for (const n of names) {
    const r = await router.classifyDrop(["C:\\in\\" + n], fakeStat(table));
    kinds[n] = r.files[0].kind;
  }
  assert.deepStrictEqual(kinds, {
    "a.pdf": "document", "b.DOCX": "document", "c.txt": "document", "d.md": "document",
    "e.xlsx": "spreadsheet", "f.csv": "spreadsheet",
    "g.png": "image", "h.JPG": "image", "i.jpeg": "image", "j.bmp": "image",
    "k.exe": "unsupported", "l.zip": "unsupported",
  });
});

test("(c) a file over 10 MB is tooLarge and DropFile has every field", async () => {
  assert.strictEqual(router.MAX_DROP_BYTES, 10485760);
  const r = await router.classifyDrop(["C:\\big.pdf", "C:\\ok.pdf"], fakeStat({ "C:\\big.pdf": 10485761, "C:\\ok.pdf": 10485760 }));
  assert.deepStrictEqual(r.files[0], {
    path: "C:\\big.pdf", name: "big.pdf", ext: ".pdf", kind: "document", sizeBytes: 10485761, tooLarge: true,
  });
  assert.strictEqual(r.files[1].tooLarge, false);
});

test("(d) at most five files are kept and folders mixed with files are skipped", async () => {
  const table = { "C:\\dir": "dir" };
  const paths = ["C:\\dir"];
  for (let i = 0; i < 7; i++) { table["C:\\f" + i + ".txt"] = 10; paths.push("C:\\f" + i + ".txt"); }
  const r = await router.classifyDrop(paths, fakeStat(table));
  assert.strictEqual(r.kind, "dropcard");
  assert.deepStrictEqual(r.files.map((f) => f.name), ["f0.txt", "f1.txt", "f2.txt", "f3.txt", "f4.txt"]);
});

test("(e) failed stats drop their path; all failed gives null", async () => {
  const r = await router.classifyDrop(["C:\\gone.pdf", "C:\\here.md"], fakeStat({ "C:\\here.md": 5 }));
  assert.deepStrictEqual(r.files.map((f) => f.name), ["here.md"]);
  assert.strictEqual(await router.classifyDrop(["C:\\gone.pdf"], fakeStat({})), null);
  assert.strictEqual(await router.classifyDrop([], fakeStat({})), null);
  assert.strictEqual(await router.classifyDrop(null, fakeStat({})), null);
  assert.strictEqual(await router.classifyDrop([42, ""], fakeStat({})), null);
});

test("createDropStore hands the last drop over once", () => {
  const store = router.createDropStore();
  assert.deepStrictEqual(store.take(), []);
  store.put([{ path: "a" }]);
  assert.deepStrictEqual(store.take(), [{ path: "a" }]);
  assert.deepStrictEqual(store.take(), []);
});
