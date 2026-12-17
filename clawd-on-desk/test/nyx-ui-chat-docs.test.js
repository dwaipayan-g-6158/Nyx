"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { readDocumentFile, ocrImageFile, MAX_BYTES, MAX_CHARS } = require("../src/nyx-ui-chat-docs");

const BINARY = path.resolve("sidecar", "minicpm-sidecar.exe");
const PYTHON = path.resolve("venv", "python.exe");
const CWD = path.resolve("minicpm-sidecar");
const doc = (name) => path.resolve("docs", name);

function makeIo({ size = 1000, isFile = true, stdout = "hello\n" } = {}) {
  const calls = [];
  return {
    calls,
    stat: async (file) => { calls.push(["stat", file]); return { size, isFile: () => isFile }; },
    execute: async (file, args, options) => { calls.push(["execute", file, args, options]); return { stdout }; },
  };
}

test("readDocumentFile passes the path to the sidecar binary after --read-document", async () => {
  const io = makeIo({ stdout: "  page text \n" });
  const file = doc("report.pdf");
  assert.equal(await readDocumentFile(file, { binary: BINARY, python: PYTHON, cwd: CWD }, io), "page text");
  const [, exe, args, options] = io.calls.find(c => c[0] === "execute");
  assert.equal(exe, BINARY);
  assert.deepEqual(args, ["--read-document", file]);
  assert.equal(options.timeout, 30000);
  assert.equal(options.windowsHide, true);
  assert.equal(options.cwd, path.dirname(BINARY));
});

test("readDocumentFile falls back to python -m gateway from the source tree", async () => {
  const io = makeIo();
  const file = doc("notes.md");
  await readDocumentFile(file, { binary: null, python: PYTHON, cwd: CWD }, io);
  const [, exe, args, options] = io.calls.find(c => c[0] === "execute");
  assert.equal(exe, PYTHON);
  assert.deepEqual(args, ["-m", "gateway", "--read-document", file]);
  assert.equal(options.cwd, CWD);
});

test("readDocumentFile accepts every document extension case-insensitively", async () => {
  for (const name of ["a.pdf", "a.DOCX", "a.xlsx", "a.txt", "a.md", "a.csv"]) {
    const io = makeIo();
    await readDocumentFile(doc(name), { binary: BINARY }, io);
    assert.ok(io.calls.some(c => c[0] === "execute"), name);
  }
});

test("readDocumentFile rejects a relative path, a program, a network path and a missing reader", async () => {
  const io = makeIo();
  await assert.rejects(readDocumentFile("relative.pdf", { binary: BINARY }, io), /absolute/i);
  await assert.rejects(readDocumentFile(doc("a.exe"), { binary: BINARY }, io), /unsupported/i);
  await assert.rejects(readDocumentFile("\\\\server\\share\\a.pdf", { binary: BINARY }, io), /local|absolute/i);
  await assert.rejects(readDocumentFile(42, { binary: BINARY }, io), /absolute/i);
  await assert.rejects(readDocumentFile(doc("a.pdf"), {}, io), /reader/i);
  await assert.rejects(readDocumentFile(doc("a.pdf"), null, io), /reader/i);
  assert.deepEqual(io.calls, []);
});

test("readDocumentFile rejects a file over 10 MB and anything that is not a file", async () => {
  assert.equal(MAX_BYTES, 10 * 1024 * 1024);
  const big = makeIo({ size: MAX_BYTES + 1 });
  await assert.rejects(readDocumentFile(doc("a.pdf"), { binary: BINARY }, big), /10 MB/);
  assert.equal(big.calls.some(c => c[0] === "execute"), false);
  const edge = makeIo({ size: MAX_BYTES });
  await readDocumentFile(doc("a.pdf"), { binary: BINARY }, edge);
  const dir = makeIo({ isFile: false });
  await assert.rejects(readDocumentFile(doc("a.pdf"), { binary: BINARY }, dir), /file/i);
});

test("readDocumentFile cuts the output at 50,000 characters", async () => {
  assert.equal(MAX_CHARS, 50000);
  const io = makeIo({ stdout: "x".repeat(60000) });
  const out = await readDocumentFile(doc("a.txt"), { binary: BINARY }, io);
  assert.equal(out.length, 50000);
});

test("readDocumentFile reads an image through OCR, not the gateway", async () => {
  const io = makeIo({ stdout: "Invoice 42\r\nTotal 10\r\n" });
  const file = doc("scan.PNG");
  const out = await readDocumentFile(file, { binary: BINARY }, io);
  assert.equal(out, "Invoice 42\r\nTotal 10");
  const [, exe, args, options] = io.calls.find(c => c[0] === "execute");
  assert.match(exe, /powershell\.exe$/i);
  assert.equal(options.env.NYX_OCR_PATH, file);
  assert.equal(args.join(" ").includes(file), false);
});

test("ocrImageFile hands the path over in NYX_OCR_PATH and never in the script text", async () => {
  const seen = [];
  const execute = async (exe, args, options) => { seen.push({ exe, args, options }); return { stdout: " line one\nline two \n" }; };
  const file = doc("shot one's.jpg");
  assert.equal(await ocrImageFile(file, execute), "line one\nline two");
  assert.equal(seen.length, 1);
  const { args, options } = seen[0];
  assert.deepEqual(args.slice(0, 3), ["-NoProfile", "-NonInteractive", "-STA"]);
  const commandAt = args.indexOf("-Command");
  assert.ok(commandAt > 0);
  const script = args[commandAt + 1];
  assert.equal(args.some(a => a.includes(file)), false);
  assert.match(script, /\$env:NYX_OCR_PATH/);
  assert.equal(options.env.NYX_OCR_PATH, file);
  assert.equal(options.windowsHide, true);
  assert.ok(options.timeout <= 30000);
});

test("ocrImageFile cuts the text at 50,000 characters", async () => {
  const out = await ocrImageFile(doc("a.png"), async () => ({ stdout: "y".repeat(70000) }));
  assert.equal(out.length, 50000);
});

test("the OCR script is plain ASCII", async () => {
  let script = "";
  await ocrImageFile(doc("a.png"), async (_exe, args) => { script = args[args.indexOf("-Command") + 1]; return { stdout: "" }; });
  assert.ok(script.length > 200);
  assert.equal(/[^\x09\x0a\x0d\x20-\x7e]/.test(script), false);
});
