"use strict";

// Decides whether a nyx-perf.ps1 measurement is within the budget in docs/superpowers/specs/perf-budget.json.
//   node scripts/nyx-perf-compare.cjs --perf-dir .nyx-dev/perf --label g1-idle [--open g1-open] [--closed g1-closed] [--budget <file>]
// Prints "perf: PASS" or one "perf: FAIL <reason>" line per failure; exit 0 pass, 1 a limit exceeded,
// 2 nothing usable to decide on (missing or empty measurement, null in the budget, bad arguments).
// It never passes on missing data.

const fs = require("node:fs");
const path = require("node:path");

const DEFAULT_BUDGET = path.join(__dirname, "..", "docs", "superpowers", "specs", "perf-budget.json");
const LABEL = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

function isNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}
function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function usableBudget(budget, extra) {
  const bad = (why) => { throw new Error("unusable budget: " + why); };
  if (!isObject(budget)) bad("not an object");
  if (budget.version !== 1) bad("version must be 1");
  const need = [
    ["baseline", "idleCpuPct"], ["baseline", "idleRssMb"], ["baseline", "startupSeconds"],
    ["limits", "minSamples"], ["limits", "idleCpuRelative"], ["limits", "idleCpuFloorPct"], ["limits", "idleRssRelative"],
    ["limits", "startupDeltaSeconds"], ["absolute", "idleRssTotalMb"], ["absolute", "petIdleCpuPct"],
  ];
  if (extra.open) need.push(["limits", "windowOpenRssMb"]);
  if (extra.closed) need.push(["limits", "windowClosedDeltaMb"]);
  for (const [group, key] of need) {
    if (!isObject(budget[group]) || !isNumber(budget[group][key])) bad(group + "." + key + " is " + (isObject(budget[group]) && budget[group][key] != null ? "not a number" : "missing or null"));
  }
  return budget;
}

function usableMeasure(m, what, minSamples, needStartup) {
  const bad = (why) => { throw new Error("unusable measurement (" + what + "): " + why); };
  if (!isObject(m)) bad("not an object");
  if (!Array.isArray(m.samples)) bad("no samples");
  if (m.samples.length < minSamples) bad(m.samples.length + " samples, at least " + minSamples + " needed");
  for (const s of m.samples) {
    if (!isObject(s) || !["t", "rssMb", "cpuPct", "electronRssMb", "electronCpuPct"].every((k) => isNumber(s[k])) || s.rssMb <= 0) {
      bad("a sample is incomplete or reads no memory");
    }
  }
  if (!isObject(m.median)) bad("no median");
  for (const key of ["rssMb", "cpuPct", "electronRssMb", "electronCpuPct"]) {
    if (!isNumber(m.median[key]) || m.median[key] < 0) bad("median." + key + " is missing or negative");
  }
  if (m.median.rssMb <= 0) bad("median.rssMb is 0");
  if (needStartup && !(isNumber(m.startupSeconds) && m.startupSeconds > 0)) {
    bad("startupSeconds is missing (measure the idle run with nyx-perf.ps1 -MeasureStartup)");
  }
  return m;
}

const fixed = (n, digits = 1) => Number(n).toFixed(digits);

// measure: the idle run (needs startupSeconds); extra.open / extra.closed: the runs with a surface window open / closed again.
function comparePerf(measure, budget, extra = {}) {
  usableBudget(budget, extra);
  const { baseline, limits, absolute } = budget;
  const idle = usableMeasure(measure, "idle", limits.minSamples, true);
  const open = extra.open ? usableMeasure(extra.open, "open", limits.minSamples, false) : null;
  const closed = extra.closed ? usableMeasure(extra.closed, "closed", limits.minSamples, false) : null;
  const failures = [];

  const cpuLimit = Math.max(baseline.idleCpuPct * limits.idleCpuRelative, baseline.idleCpuPct + limits.idleCpuFloorPct);
  if (idle.median.cpuPct > cpuLimit) {
    failures.push("idle cpu " + fixed(idle.median.cpuPct, 2) + "% is above " + fixed(cpuLimit, 2) + "% (baseline " + baseline.idleCpuPct + "% x" + limits.idleCpuRelative + " or + " + limits.idleCpuFloorPct + ")");
  }
  const rssLimit = baseline.idleRssMb * limits.idleRssRelative;
  if (idle.median.rssMb > rssLimit) {
    failures.push("idle rss " + fixed(idle.median.rssMb) + " MB is above " + fixed(rssLimit) + " MB (baseline " + baseline.idleRssMb + " MB x" + limits.idleRssRelative + ")");
  }
  const startupLimit = baseline.startupSeconds + limits.startupDeltaSeconds;
  if (idle.startupSeconds > startupLimit) {
    failures.push("startup " + fixed(idle.startupSeconds) + " s is above " + fixed(startupLimit) + " s (baseline " + baseline.startupSeconds + " s + " + limits.startupDeltaSeconds + ")");
  }
  if (idle.median.rssMb > absolute.idleRssTotalMb) {
    failures.push("absolute total rss " + fixed(idle.median.rssMb) + " MB is above the ceiling of " + absolute.idleRssTotalMb + " MB");
  }
  if (idle.median.electronCpuPct > absolute.petIdleCpuPct) {
    failures.push("absolute pet cpu " + fixed(idle.median.electronCpuPct, 2) + "% is above the ceiling of " + absolute.petIdleCpuPct + "%");
  }
  if (open) {
    const added = open.median.rssMb - idle.median.rssMb;
    if (added > limits.windowOpenRssMb) failures.push("open window adds " + fixed(added) + " MB, limit " + limits.windowOpenRssMb + " MB");
  }
  if (closed) {
    const above = closed.median.rssMb - idle.median.rssMb;
    if (above > limits.windowClosedDeltaMb) failures.push("closed window is still " + fixed(above) + " MB above idle, limit " + limits.windowClosedDeltaMb + " MB");
  }
  return { ok: failures.length === 0, failures };
}

function parseArgs(argv) {
  const opts = { perfDir: null, label: null, open: null, closed: null, budget: DEFAULT_BUDGET };
  const names = { "--perf-dir": "perfDir", "--label": "label", "--open": "open", "--closed": "closed", "--budget": "budget" };
  for (let i = 0; i < argv.length; i += 2) {
    const name = names[argv[i]];
    if (!name) throw new Error("unknown argument " + argv[i]);
    if (argv[i + 1] === undefined) throw new Error(argv[i] + " needs a value");
    opts[name] = argv[i + 1];
  }
  if (!opts.perfDir || !opts.label) throw new Error("usage: nyx-perf-compare.cjs --perf-dir <dir> --label <idle> [--open <label>] [--closed <label>] [--budget <file>]");
  for (const key of ["label", "open", "closed"]) {
    if (opts[key] !== null && !LABEL.test(opts[key])) throw new Error("--" + (key === "label" ? "label" : key) + " may only use letters, digits, . _ -");
  }
  return opts;
}

function readJson(file, what) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (err) {
    throw new Error("unusable " + what + ": cannot read " + file + " (" + err.code + ")");
  }
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("unusable " + what + ": " + file + " is not valid JSON");
  }
}

function main(argv) {
  try {
    const opts = parseArgs(argv);
    const load = (label) => readJson(path.join(opts.perfDir, label + ".json"), "measurement");
    const extra = {};
    if (opts.open) extra.open = load(opts.open);
    if (opts.closed) extra.closed = load(opts.closed);
    const result = comparePerf(load(opts.label), readJson(opts.budget, "budget"), extra);
    if (result.ok) {
      console.log("perf: PASS");
      return 0;
    }
    for (const failure of result.failures) console.log("perf: FAIL " + failure);
    return 1;
  } catch (err) {
    console.log("perf: " + (err && err.message ? err.message : String(err)));
    return 2;
  }
}

module.exports = { comparePerf, main };

if (require.main === module) process.exitCode = main(process.argv.slice(2));
