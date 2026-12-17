"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { comparePerf } = require("../../scripts/nyx-perf-compare.cjs");

const ROOT = path.join(__dirname, "..", "..");
const CLI = path.join(ROOT, "scripts", "nyx-perf-compare.cjs");
const PS1 = path.join(ROOT, "scripts", "nyx-perf.ps1");
const REAL_BUDGET = path.join(ROOT, "docs", "superpowers", "specs", "perf-budget.json");

const budget = (patch = {}) => ({
  version: 1,
  baseline: { idleCpuPct: 2, idleRssMb: 400, startupSeconds: 6, ...patch.baseline },
  limits: {
    minSamples: 8, idleCpuRelative: 1.2, idleCpuFloorPct: 1, idleRssRelative: 1.15, startupDeltaSeconds: 1,
    windowOpenRssMb: 120, windowClosedDeltaMb: 40, ...patch.limits,
  },
  absolute: { idleRssTotalMb: 900, petIdleCpuPct: 3, ...patch.absolute },
});

// 8 samples around the given medians, shaped like .nyx-dev/perf/<label>.json.
function measure(opts = {}) {
  const { rssMb, cpuPct, electronCpuPct, electronRssMb, startupSeconds, count } = {
    rssMb: 440, cpuPct: 2.3, electronCpuPct: 1, electronRssMb: 150, startupSeconds: 6.8, count: 8, ...opts,
  };
  const samples = Array.from({ length: count }, (_, i) => ({ t: 5 * (i + 1), rssMb, cpuPct, electronRssMb, electronCpuPct }));
  const out = { label: "x", seconds: 40, samples, median: { rssMb, cpuPct, electronRssMb, electronCpuPct } };
  if (startupSeconds !== undefined) out.startupSeconds = startupSeconds;
  return out;
}

test("a measurement inside every limit passes", () => {
  assert.deepEqual(comparePerf(measure(), budget()), { ok: true, failures: [] });
});

test("idle cpu above max(base x relative, base + floor) fails", () => {
  const result = comparePerf(measure({ cpuPct: 3.1 }), budget());
  assert.equal(result.ok, false);
  assert.match(result.failures.join("\n"), /idle cpu/);
});

test("absolute CPU floor: a near-zero baseline is not a flaky ceiling", () => {
  assert.equal(comparePerf(measure({ cpuPct: 0.9 }), budget({ baseline: { idleCpuPct: 0.05 } })).ok, true);
  assert.equal(comparePerf(measure({ cpuPct: 1.2 }), budget({ baseline: { idleCpuPct: 0.05 } })).ok, false);
});

test("idle rss above base x relative fails", () => {
  const result = comparePerf(measure({ rssMb: 470 }), budget());
  assert.match(result.failures.join("\n"), /idle rss/);
});

test("startup above base + delta fails", () => {
  const result = comparePerf(measure({ startupSeconds: 7.2 }), budget());
  assert.equal(result.ok, false);
  assert.match(result.failures.join("\n"), /startup/);
});

test("the absolute total rss and pet cpu ceilings hold on their own", () => {
  const rss = comparePerf(measure({ rssMb: 950 }), budget({ baseline: { idleRssMb: 2000 } }));
  assert.equal(rss.ok, false);
  assert.match(rss.failures.join("\n"), /absolute/);
  const cpu = comparePerf(measure({ electronCpuPct: 3.5 }), budget({ baseline: { idleCpuPct: 9 } }));
  assert.equal(cpu.ok, false);
  assert.match(cpu.failures.join("\n"), /absolute.*cpu|pet cpu/);
});

test("an open window may add windowOpenRssMb, no more", () => {
  const idle = measure();
  assert.equal(comparePerf(idle, budget(), { open: measure({ rssMb: 440 + 120 }) }).ok, true);
  const over = comparePerf(idle, budget(), { open: measure({ rssMb: 440 + 130, startupSeconds: undefined }) });
  assert.equal(over.ok, false);
  assert.match(over.failures.join("\n"), /open window/);
});

test("a closed window must be back within windowClosedDeltaMb of idle", () => {
  const idle = measure();
  assert.equal(comparePerf(idle, budget(), { closed: measure({ rssMb: 440 + 40 }) }).ok, true);
  assert.equal(comparePerf(idle, budget(), { closed: measure({ rssMb: 400 }) }).ok, true, "lower than idle is fine");
  const leak = comparePerf(idle, budget(), { closed: measure({ rssMb: 440 + 60 }) });
  assert.equal(leak.ok, false);
  assert.match(leak.failures.join("\n"), /closed window/);
});

test("fails closed: an unusable measurement throws instead of passing", () => {
  const good = measure();
  const bad = [
    { ...good, samples: [] },
    { ...good, samples: good.samples.slice(0, 7) },
    { ...good, median: { ...good.median, rssMb: 0 } },
    { ...good, median: { ...good.median, cpuPct: null } },
    { ...good, median: { ...good.median, electronCpuPct: "1" } },
    { ...good, samples: [{ ...good.samples[0], rssMb: 0 }, ...good.samples.slice(1)] },
    measure({ startupSeconds: undefined }),
    { ...good, startupSeconds: 0 },
    { ...good, median: undefined },
    { ...good, samples: "none" },
    null,
    "text",
    [],
  ];
  for (const m of bad) {
    assert.throws(() => comparePerf(m, budget()), /unusable measurement/, JSON.stringify(m)?.slice(0, 80));
  }
});

test("fails closed: unusable open and closed measurements throw too, but need no startup time", () => {
  const idle = measure();
  assert.throws(() => comparePerf(idle, budget(), { open: measure({ count: 3 }) }), /unusable measurement.*open/);
  assert.throws(() => comparePerf(idle, budget(), { closed: { samples: [] } }), /unusable measurement.*closed/);
  assert.doesNotThrow(() => comparePerf(idle, budget(), { open: measure({ startupSeconds: undefined }) }));
});

test("fails closed: a budget with a null or missing value that the check uses throws", () => {
  assert.throws(() => comparePerf(measure(), budget({ baseline: { idleRssMb: null } })), /unusable budget/);
  assert.throws(() => comparePerf(measure(), budget({ baseline: { startupSeconds: null } })), /unusable budget.*startupSeconds/);
  assert.throws(() => comparePerf(measure(), budget({ limits: { idleCpuRelative: undefined } })), /unusable budget/);
  assert.throws(() => comparePerf(measure(), budget({ absolute: { petIdleCpuPct: null } })), /unusable budget/);
  assert.throws(() => comparePerf(measure(), { ...budget(), version: 2 }), /unusable budget/);
  assert.throws(() => comparePerf(measure(), null), /unusable budget/);
  // A window limit is only used, so only required, when that window is measured.
  assert.doesNotThrow(() => comparePerf(measure(), budget({ limits: { windowOpenRssMb: null, windowClosedDeltaMb: null } })));
  assert.throws(() => comparePerf(measure(), budget({ limits: { windowOpenRssMb: null } }), { open: measure() }), /unusable budget.*windowOpenRssMb/);
  assert.throws(() => comparePerf(measure(), budget({ limits: { windowClosedDeltaMb: null } }), { closed: measure() }), /unusable budget.*windowClosedDeltaMb/);
});

test("the shipped perf-budget.json holds the measured baseline and the decided limits", () => {
  const real = JSON.parse(fs.readFileSync(REAL_BUDGET, "utf8"));
  assert.equal(real.version, 1);
  assert.equal(real.baseline.idleRssMb, 1843);
  assert.equal(real.baseline.idleCpuPct, 6.09);
  assert.equal(real.limits.idleRssRelative, 1.1);
  assert.equal(real.limits.windowOpenRssMb, 120);
  assert.equal(real.limits.windowClosedDeltaMb, 40);
  for (const key of ["idleCpuRelative", "idleCpuFloorPct", "startupDeltaSeconds", "minSamples"]) {
    assert.ok(Number.isFinite(real.limits[key]), key);
  }
  for (const key of ["idleRssTotalMb", "petIdleCpuPct", "firstChatPaintMs", "commandPaletteOpenMs", "bundleHostGzipKb", "bundleChunkGzipKb"]) {
    assert.ok(Number.isFinite(real.absolute[key]), key);
  }
  // The 1B model alone is 1.05 GB: a ceiling below the baseline would fail every run.
  assert.ok(real.absolute.idleRssTotalMb >= real.baseline.idleRssMb * real.limits.idleRssRelative);
});

// ---- the CLI and the PowerShell switch -------------------------------------------------------

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-perf-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function fixture(t, { idle = measure(), extra = {}, budgetValue = budget() } = {}) {
  const dir = tempDir(t);
  fs.writeFileSync(path.join(dir, "g-idle.json"), JSON.stringify(idle));
  for (const [name, value] of Object.entries(extra)) fs.writeFileSync(path.join(dir, name + ".json"), JSON.stringify(value));
  const budgetPath = path.join(dir, "b.json");
  fs.writeFileSync(budgetPath, JSON.stringify(budgetValue));
  return { dir, budgetPath };
}
function runCli({ dir, budgetPath }, extra = []) {
  const r = spawnSync(process.execPath, [CLI, "--perf-dir", dir, "--label", "g-idle", "--budget", budgetPath, ...extra], { encoding: "utf8" });
  return { code: r.status, out: r.stdout + r.stderr };
}

test("CLI exits 0 with perf: PASS, 1 with one perf: FAIL line per failure, 2 when unusable", (t) => {
  const pass = runCli(fixture(t));
  assert.equal(pass.code, 0);
  assert.match(pass.out, /^perf: PASS$/m);

  const fail = runCli(fixture(t, { idle: measure({ cpuPct: 5, rssMb: 700 }) }));
  assert.equal(fail.code, 1);
  assert.equal((fail.out.match(/^perf: FAIL /gm) || []).length, 2, fail.out);

  const empty = runCli(fixture(t, { idle: { label: "x", samples: [], median: {} } }));
  assert.equal(empty.code, 2);
  assert.match(empty.out, /^perf: unusable measurement/m);

  const nullBudget = runCli(fixture(t, { budgetValue: budget({ baseline: { startupSeconds: null } }) }));
  assert.equal(nullBudget.code, 2);
  assert.match(nullBudget.out, /unusable budget/);
});

test("CLI exits 2 for a missing file, bad JSON, and bad arguments", (t) => {
  const f = fixture(t);
  assert.equal(runCli({ ...f, dir: path.join(f.dir, "nope") }).code, 2);
  fs.writeFileSync(path.join(f.dir, "g-idle.json"), "{ not json");
  assert.equal(runCli(f).code, 2);
  assert.equal(runCli(f, ["--open", "../escape"]).code, 2);
  assert.equal(spawnSync(process.execPath, [CLI], { encoding: "utf8" }).status, 2);
  assert.equal(spawnSync(process.execPath, [CLI, "--wat"], { encoding: "utf8" }).status, 2);
});

test("CLI reads the open and closed measures", (t) => {
  const f = fixture(t, { extra: { "g-open": measure({ rssMb: 440 + 500, startupSeconds: undefined }), "g-closed": measure({ startupSeconds: undefined }) } });
  const both = runCli(f, ["--open", "g-open", "--closed", "g-closed"]);
  assert.equal(both.code, 1);
  assert.match(both.out, /perf: FAIL .*open window/);
  assert.equal(runCli(f, ["--closed", "g-closed"]).code, 0);
  assert.equal(runCli(f, ["--open", "g-missing"]).code, 2);
});

test("nyx-perf.ps1 -Compare passes the exit codes through", { skip: process.platform !== "win32" }, (t) => {
  const run = (f, labels = ["-Label", "g-idle"]) => {
    const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", PS1, "-Compare", ...labels, "-PerfDir", f.dir, "-BudgetPath", f.budgetPath], { encoding: "utf8" });
    return { code: r.status, out: r.stdout + r.stderr };
  };
  const pass = run(fixture(t));
  assert.equal(pass.code, 0, pass.out);
  assert.match(pass.out, /perf: PASS/);
  const over = run(fixture(t, { idle: measure({ cpuPct: 5 }) }));
  assert.equal(over.code, 1, over.out);
  assert.match(over.out, /perf: FAIL/);
  const empty = run(fixture(t, { idle: { label: "x", samples: [], median: {} } }));
  assert.equal(empty.code, 2, empty.out);
  assert.equal(run(fixture(t), ["-Label", "g-nothing"]).code, 2);
  assert.equal(run(fixture(t), []).code, 2, "-Compare without -Label");
});
