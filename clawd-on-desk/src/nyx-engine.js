"use strict";

// AI engine status and a user-triggered benchmark (plan A2 Task 2). All I/O is
// injected so tests need no gateway and no PowerShell. Numbers are measured or
// null: tokensPerSec is only ever the result of the last explicit benchmark on
// the same device and model.

const HEALTH_TIMEOUT_MS = 2000;
const BENCHMARK_TIMEOUT_MS = 60000;

function createEngine(deps) {
  let bench = null;
  let generation = 0;
  let inflight = null;
  let listing = null;

  function url(suffix) {
    return deps.getSidecarUrl().replace(/\/+$/, "") + suffix;
  }

  async function readHealth() {
    try {
      const r = await deps.fetchJson("GET", url("/api/health"), undefined, HEALTH_TIMEOUT_MS);
      return r && r.status === 200 && r.json && typeof r.json === "object" ? r.json : null;
    } catch {
      return null;
    }
  }

  // One process listing at a time: two surfaces polling together share it.
  function listProcessesOnce() {
    if (!listing) listing = Promise.resolve().then(() => deps.listProcesses()).finally(() => { listing = null; });
    return listing;
  }

  async function memoryMb() {
    const pid = deps.getSidecarPid();
    if (!pid) return null;
    try {
      const tree = collectProcessTree(pid, await listProcessesOnce());
      if (!tree.length) return null;
      return Math.round(tree.reduce((sum, p) => sum + p.rss, 0) / 1024);
    } catch {
      return null;
    }
  }

  // Health only: no process listing, so the benchmark preflight stays cheap.
  async function readState() {
    const health = await readHealth();
    if (!health) return { state: "offline", device: null, modelName: null };
    const ready = health.alive === true || !!(health.llama_server && health.llama_server.status === "ok");
    return {
      state: health.startup_error ? "error" : ready ? "ready" : "starting",
      device: typeof health.device === "string" && health.device ? health.device : null,
      modelName: typeof health.model_name === "string" && health.model_name ? health.model_name : null,
    };
  }

  async function status() {
    const { state, device, modelName } = await readState();
    if (state === "offline") return { state, device: null, rssMb: null, tokensPerSec: null, modelName: null };
    const measured = bench && device !== null && bench.device === device && bench.model === modelName ? bench.rate : null;
    return { state, device, rssMb: await memoryMb(), tokensPerSec: measured, modelName };
  }

  function gatewayText(r) {
    const text = r && r.json && typeof r.json.error === "string" && r.json.error ? r.json.error : "";
    return text || "The benchmark failed (HTTP " + (r ? r.status : "?") + ")";
  }

  async function runBenchmark() {
    const before = await readState();
    if (before.state !== "ready") throw new Error("The engine is not ready (" + before.state + "). Wait for it to finish starting.");
    const started = generation;
    const r = await deps.fetchJson("POST", url("/api/benchmark"), {}, BENCHMARK_TIMEOUT_MS);
    const j = r && r.json;
    if (!r || r.status !== 200 || !j || !(j.tokens > 0) || !(j.rate > 0)) throw new Error(gatewayText(r));
    const result = { rate: j.rate, tokens: j.tokens, ms: j.ms, model: String(j.model), device: String(j.device) };
    if (started === generation) bench = result;
    return { ...result };
  }

  function benchmark() {
    if (!inflight) inflight = runBenchmark().finally(() => { inflight = null; });
    return inflight;
  }

  // The device, thread count or context changed: an old rate no longer applies.
  function noteRuntimeChanged() {
    generation += 1;
    bench = null;
  }

  // Cheap reachability probe (health only), used to decide whether an applied
  // profile needs a restart.
  async function isOnline() {
    return (await readState()).state !== "offline";
  }

  return { status, benchmark, noteRuntimeChanged, isOnline };
}

// rootPid and its descendants. A ppid cycle (pid reuse) cannot loop forever.
function collectProcessTree(rootPid, allProcs) {
  const byPpid = new Map();
  const byPid = new Map();
  for (const proc of allProcs) {
    byPid.set(proc.pid, proc);
    if (!byPpid.has(proc.ppid)) byPpid.set(proc.ppid, []);
    byPpid.get(proc.ppid).push(proc);
  }
  const tree = [];
  const queue = [rootPid];
  const seen = new Set();
  while (queue.length) {
    const pid = queue.shift();
    if (seen.has(pid)) continue;
    seen.add(pid);
    const proc = byPid.get(pid);
    if (proc) tree.push(proc);
    for (const child of byPpid.get(pid) || []) queue.push(child.pid);
  }
  return tree;
}

// Output of Get-CimInstance Win32_Process | ConvertTo-Json: one object or an
// array. rss is in KB, like ps.
function parseProcessJson(stdout) {
  const parsed = JSON.parse(stdout && stdout.trim() ? stdout : "[]");
  const rows = Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
  return rows
    .map((p) => ({
      pid: Number(p.ProcessId),
      ppid: Number(p.ParentProcessId),
      rss: Math.round(Number(p.WorkingSetSize || 0) / 1024),
      cmd: String(p.CommandLine || p.Name || ""),
    }))
    .filter((p) => Number.isFinite(p.pid) && p.pid > 0);
}

function parsePsOutput(stdout) {
  return String(stdout).trim().split("\n").map((line) => {
    const m = line.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+[\d.]+\s+(.*)$/);
    return m ? { pid: Number(m[1]), ppid: Number(m[2]), rss: Number(m[3]), cmd: m[4] || "" } : null;
  }).filter(Boolean);
}

// Same call as listAllProcesses in minicpm-chat.js (closure-private there).
// execFile is child_process.execFile (callback style).
function defaultListProcesses(execFile, platform = process.platform) {
  const run = (file, args, opts) => new Promise((resolve, reject) => {
    execFile(file, args, opts, (err, stdout) => (err ? reject(err) : resolve(String(stdout))));
  });
  return async function listProcesses() {
    if (platform === "win32") {
      const ps =
        "$OutputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::UTF8; " +
        "Get-CimInstance Win32_Process | " +
        "Select-Object ProcessId,ParentProcessId,WorkingSetSize,Name,CommandLine | " +
        "ConvertTo-Json -Compress";
      return parseProcessJson(await run("powershell.exe", ["-NoProfile", "-Command", ps], { maxBuffer: 12 * 1024 * 1024, windowsHide: true }));
    }
    return parsePsOutput(await run("ps", ["-axo", "pid=,ppid=,rss=,pcpu=,command="], { maxBuffer: 12 * 1024 * 1024 }));
  };
}

module.exports = { createEngine, collectProcessTree, parseProcessJson, defaultListProcesses };
