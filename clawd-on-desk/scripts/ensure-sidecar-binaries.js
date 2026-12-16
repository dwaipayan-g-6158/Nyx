"use strict";
const fs = require('node:fs');
const path = require('node:path');
const { TARGETS, targetBinaryPath, fetchSidecarBinaries } = require('./fetch-sidecar-binaries');
const DEFAULT_PREFLIGHT_REQUEST_TIMEOUT_MS = 15000;

function runtimeSidecarTarget({ platform = process.platform, arch = process.arch }) {
  const os = platform === 'win32' ? 'windows' : platform;
  return TARGETS.find(t => t.platform === os && t.arch === arch) || null;
}

function resolveOverridePath(value, { platform = process.platform, fs: io = fs }) {
  let directory = /[\\/]$/.test(value);
  try { directory = io.statSync(value).isDirectory(); } catch {}
  return directory ? path.join(value, platform === 'win32' ? 'cc-connect-clawd.exe' : 'cc-connect-clawd') : value;
}

function sidecarFetchCommand(target) {
  return `npm run fetch:sidecars -- --target ${target}`;
}

async function ensureCurrentPlatformSidecar(options = {}) {
  const { env = process.env, fs: io = fs, rootDir = path.join(__dirname, '..'),
    stdout = process.stdout, stderr = process.stderr, strict = false } = options;
  if (env.CLAWD_SKIP_SIDECAR_FETCH === '1') return { ok: true, skipped: true, reason: 'env-skip' };
  const exists = file => io.existsSync(file) && io.statSync(file).isFile();
  const override = env.CLAWD_CC_CONNECT_CLAWD_PATH?.trim();
  if (override) {
    const file = resolveOverridePath(override, options);
    const ok = exists(file);
    if (!ok) stderr.write(`CLAWD_CC_CONNECT_CLAWD_PATH is set but no sidecar executable was found. ${strict ? 'Strict mode will stop launch' : 'Clawd will still launch'}.\n`);
    return { ok, skipped: true, reason: ok ? 'override-path' : 'override-path-missing', path: file };
  }
  const runtime = runtimeSidecarTarget(options);
  if (!runtime) return { ok: false, skipped: true, reason: 'unsupported-platform' };
  const target = runtime.dir;
  if (exists(targetBinaryPath(rootDir, runtime))) return { ok: true, existing: true, target };
  stdout.write(`Missing ${target} sidecar; fetching pinned binary.\n`);
  try {
    await (options.fetchSidecarBinaries || fetchSidecarBinaries)({ target, rootDir, requestTimeoutMs: DEFAULT_PREFLIGHT_REQUEST_TIMEOUT_MS });
    return { ok: true, fetched: true, target };
  } catch (error) {
    const command = sidecarFetchCommand(target);
    stderr.write(`Sidecar could not be fetched automatically: ${error.message}. Run ${command}. Set CLAWD_SKIP_SIDECAR_FETCH=1 before running npm start to skip.\n`);
    return { ok: false, command, target };
  }
}
module.exports = { runtimeSidecarTarget, resolveOverridePath, sidecarFetchCommand, ensureCurrentPlatformSidecar, DEFAULT_PREFLIGHT_REQUEST_TIMEOUT_MS };
