"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createEngine,
  collectProcessTree,
  parseProcessJson,
  defaultListProcesses,
} = require("../src/nyx-engine");

const READY = { ok: true, alive: true, device: "cpu", model_name: "m.gguf", llama_server: { status: "ok" }, startup_error: null };
const BENCH = { model: "m.gguf", ms: 1306, tokens: 32, rate: 24.5, device: "cpu" };
const MB = 1024; // process rss is in KB

function setup({ health = READY, bench = { status: 200, json: BENCH }, pid = 10, procs, listProcesses } = {}) {
  const calls = [];
  const state = { health, bench };
  const processes = procs || [
    { pid: 10, ppid: 1, rss: 512 * MB, cmd: "minicpm-sidecar.exe" },
    { pid: 11, ppid: 10, rss: 512 * MB, cmd: "llama-server.exe" },
    { pid: 99, ppid: 1, rss: 900 * MB, cmd: "chrome.exe" },
  ];
  const deps = {
    getSidecarUrl: () => "http://127.0.0.1:18765",
    getSidecarPid: () => pid,
    fetchJson: async (method, url, body, timeoutMs) => {
      calls.push({ method, url, body, timeoutMs });
      if (url.endsWith("/api/health")) {
        if (state.health instanceof Error) throw state.health;
        return { status: 200, json: state.health };
      }
      if (url.endsWith("/api/benchmark")) {
        if (typeof state.bench === "function") return state.bench();
        return state.bench;
      }
      throw new Error("unexpected " + url);
    },
    listProcesses: listProcesses || (async () => processes),
  };
  const engine = createEngine(deps);
  return { engine, state, calls, posts: () => calls.filter((c) => c.method === "POST").length };
}

test("a ready engine reports device, model and the process tree's memory", async () => {
  const { engine } = setup();
  assert.deepStrictEqual(await engine.status(), { state: "ready", device: "cpu", rssMb: 1024, tokensPerSec: null, modelName: "m.gguf" });
});

test("a failed health fetch is offline with everything else null", async () => {
  const { engine } = setup({ health: new Error("ECONNREFUSED") });
  assert.deepStrictEqual(await engine.status(), { state: "offline", device: null, rssMb: null, tokensPerSec: null, modelName: null });
});

test("a non-200 or empty health answer is offline", async () => {
  const { engine, state } = setup();
  state.health = null;
  assert.strictEqual((await engine.status()).state, "offline");
});

test("startup_error is error, a live gateway without a loaded model is starting", async () => {
  const err = setup({ health: { ...READY, alive: false, llama_server: null, startup_error: "no model" } });
  assert.strictEqual((await err.engine.status()).state, "error");
  const starting = setup({ health: { ...READY, alive: false, llama_server: { status: "loading model" } } });
  assert.strictEqual((await starting.engine.status()).state, "starting");
  const viaSub = setup({ health: { ...READY, alive: false, llama_server: { status: "ok" } } });
  assert.strictEqual((await viaSub.engine.status()).state, "ready");
});

test("status never posts and a missing pid skips the process listing", async () => {
  let listed = 0;
  const { engine, posts } = setup({ pid: null, listProcesses: async () => { listed += 1; return []; } });
  const s = await engine.status();
  assert.strictEqual(posts(), 0);
  assert.strictEqual(listed, 0);
  assert.strictEqual(s.rssMb, null);
  assert.strictEqual(s.state, "ready");
});

test("concurrent status calls share one process listing", async () => {
  let listed = 0;
  const { engine } = setup({ listProcesses: async () => { listed += 1; await new Promise((resolve) => setImmediate(resolve)); return [{ pid: 10, ppid: 1, rss: 1024, cmd: "s" }]; } });
  const [a, b] = await Promise.all([engine.status(), engine.status()]);
  assert.strictEqual(listed, 1);
  assert.strictEqual(a.rssMb, 1);
  assert.deepStrictEqual(a, b);
  await engine.status();
  assert.strictEqual(listed, 2);
});

test("a failing process listing leaves memory unknown but keeps the status", async () => {
  const { engine } = setup({ listProcesses: async () => { throw new Error("powershell missing"); } });
  const s = await engine.status();
  assert.strictEqual(s.rssMb, null);
  assert.strictEqual(s.state, "ready");
});

test("tokensPerSec is null until a user benchmark and after a runtime change", async () => {
  const { engine, posts } = setup();
  await engine.status();
  assert.strictEqual(posts(), 0);
  assert.deepStrictEqual(await engine.benchmark(), BENCH);
  assert.strictEqual((await engine.status()).tokensPerSec, 24.5);
  engine.noteRuntimeChanged();
  assert.strictEqual((await engine.status()).tokensPerSec, null);
});

test("a benchmark finished after a runtime change is not cached", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const { engine, state } = setup();
  state.bench = async () => { await gate; return { status: 200, json: BENCH }; };
  const pending = engine.benchmark();
  await new Promise((resolve) => setImmediate(resolve));
  engine.noteRuntimeChanged();
  release();
  assert.strictEqual((await pending).rate, 24.5);
  assert.strictEqual((await engine.status()).tokensPerSec, null);
});

test("a rate measured on another device or model is not shown", async () => {
  const { engine, state } = setup();
  await engine.benchmark();
  state.health = { ...READY, device: "vulkan" };
  assert.strictEqual((await engine.status()).tokensPerSec, null);
  state.health = { ...READY, model_name: "other.gguf" };
  assert.strictEqual((await engine.status()).tokensPerSec, null);
  state.health = READY;
  assert.strictEqual((await engine.status()).tokensPerSec, 24.5);
});

test("benchmark failures reject with the gateway's text", async () => {
  const cases = [
    [{ status: 409, json: { error: "Load a model first" } }, /Load a model first/],
    [{ status: 502, json: { error: "No generated tokens" } }, /No generated tokens/],
    [{ status: 200, json: { model: "m.gguf", ms: 5, rate: 0, device: "cpu" } }, /benchmark/i],
    [{ status: 500, json: null }, /HTTP 500/],
  ];
  for (const [bench, pattern] of cases) {
    const { engine } = setup({ bench });
    await assert.rejects(() => engine.benchmark(), pattern);
    assert.strictEqual((await engine.status()).tokensPerSec, null);
  }
});

test("concurrent benchmark calls make one POST", async () => {
  const { engine, posts } = setup();
  const [a, b] = await Promise.all([engine.benchmark(), engine.benchmark()]);
  assert.deepStrictEqual(a, b);
  assert.strictEqual(posts(), 1);
  await engine.benchmark();
  assert.strictEqual(posts(), 2);
});

test("benchmark needs a ready engine and does not post otherwise", async () => {
  for (const health of [{ ...READY, alive: false, llama_server: { status: "loading" } }, new Error("down"), { ...READY, startup_error: "x" }]) {
    const { engine, posts } = setup({ health });
    await assert.rejects(() => engine.benchmark(), /not ready/);
    assert.strictEqual(posts(), 0);
  }
});

test("the benchmark POST gets a long timeout", async () => {
  const { engine, calls } = setup();
  await engine.benchmark();
  const post = calls.find((c) => c.method === "POST");
  assert.ok(post.timeoutMs >= 30000);
  assert.ok(calls.find((c) => c.method === "GET").timeoutMs <= 5000);
});

test("isOnline is a health-only probe", async () => {
  let listed = 0;
  const up = setup({ listProcesses: async () => { listed += 1; return []; } });
  assert.strictEqual(await up.engine.isOnline(), true);
  assert.strictEqual(listed, 0);
  assert.strictEqual(await setup({ health: new Error("down") }).engine.isOnline(), false);
  assert.strictEqual(await setup({ health: { ...READY, alive: false, llama_server: null } }).engine.isOnline(), true);
});

test("collectProcessTree walks children and survives a ppid cycle", () => {
  const procs = [
    { pid: 1, ppid: 2, rss: 1, cmd: "a" },
    { pid: 2, ppid: 1, rss: 1, cmd: "b" },
    { pid: 3, ppid: 2, rss: 1, cmd: "c" },
    { pid: 7, ppid: 0, rss: 1, cmd: "other" },
  ];
  assert.deepStrictEqual(collectProcessTree(1, procs).map((p) => p.pid).sort(), [1, 2, 3]);
  assert.deepStrictEqual(collectProcessTree(5, procs), []);
});

test("parseProcessJson accepts one object or an array and drops bad rows", () => {
  const one = JSON.stringify({ ProcessId: 4, ParentProcessId: 1, WorkingSetSize: 2048, Name: "a.exe", CommandLine: null });
  assert.deepStrictEqual(parseProcessJson(one), [{ pid: 4, ppid: 1, rss: 2, cmd: "a.exe" }]);
  const many = JSON.stringify([
    { ProcessId: 5, ParentProcessId: 4, WorkingSetSize: 1048576, Name: "b.exe", CommandLine: "b.exe --x" },
    { ProcessId: 0, ParentProcessId: 0, WorkingSetSize: 0, Name: "Idle" },
    { ProcessId: "x" },
  ]);
  assert.deepStrictEqual(parseProcessJson(many), [{ pid: 5, ppid: 4, rss: 1024, cmd: "b.exe --x" }]);
  assert.deepStrictEqual(parseProcessJson(""), []);
});

test("defaultListProcesses asks PowerShell on Windows and ps elsewhere", async () => {
  const seen = [];
  const exec = (file, args, opts, cb) => {
    seen.push([file, args]);
    cb(null, file === "ps" ? "  10   1  2048  0.0 /bin/sidecar --x\n" : JSON.stringify([{ ProcessId: 10, ParentProcessId: 1, WorkingSetSize: 4096, Name: "s" }]));
  };
  assert.deepStrictEqual(await defaultListProcesses(exec, "win32")(), [{ pid: 10, ppid: 1, rss: 4, cmd: "s" }]);
  assert.strictEqual(seen[0][0], "powershell.exe");
  assert.match(seen[0][1].join(" "), /Get-CimInstance Win32_Process/);
  assert.deepStrictEqual(await defaultListProcesses(exec, "linux")(), [{ pid: 10, ppid: 1, rss: 2048, cmd: "/bin/sidecar --x" }]);
  assert.strictEqual(seen[1][0], "ps");
  const broken = (file, args, opts, cb) => cb(new Error("spawn failed"));
  await assert.rejects(() => defaultListProcesses(broken, "win32")(), /spawn failed/);
});
