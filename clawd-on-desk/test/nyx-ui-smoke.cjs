'use strict';

// Opens every nyx-ui surface through the real window host with a fake sidecar (Plan D Task 2).
//   node node_modules/electron/cli.js test/nyx-ui-smoke.cjs                 every surface of src/nyx-ui-surfaces.js
//   node node_modules/electron/cli.js test/nyx-ui-smoke.cjs missing-bundle  an empty ui-dist: must be a visible error page
// Run it with RUNNER_TEMP set and ELECTRON_RUN_AS_NODE cleared (nyx-dev smoke does both); needs ui-dist (npm run build:ui).
//
// Per surface: open(id) twice gives one window; within 10 s the page is the packaged bundle with the surface
// mounted (the same probe the capture harness uses); app.getInfo names the surface and the fake sidecar's url;
// store.read answers a v3 document; no error-level console message, render-process-gone, did-fail-load or
// preload-error; and an Escape key press closes it within 2 s (onboarding stays open). One window the host did
// not create is rejected. Only the app, settings and store domains are registered, plus a palette stub that
// closes the window on palette.hide: the palette hides itself through that call instead of letting the shell close it.
// Surfaces the host lists but whose page is not built yet (a missing nyx-ui/src/surfaces/<id>/index.tsx) fail here.

const { app, BrowserWindow, ipcMain, safeStorage, shell } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createNyxUiHost } = require('../src/nyx-ui-host');
const { registerNyxUiIpc } = require('../src/nyx-ui-ipc');
const { SURFACES } = require('../src/nyx-ui-surfaces');
const { sidecarUrl } = require('../src/nyx-sidecar-url');
const { createStore } = require('../src/nyx-store');
const { getDefaults } = require('../src/prefs');
const { PROBE_EXPRESSION, isSurfaceRendered } = require('../../scripts/nyx-capture/ready.cjs');
const { startFakeSidecar } = require('./nyx-fake-sidecar');
const { ESCAPE_EXEMPT, smokeSurfaceIds, consoleDetails, isUnexpectedConsoleError, waitFor } = require('./nyx-ui-smoke-helpers');

const MISSING_BUNDLE = process.argv.includes('missing-bundle');
const APP_DIR = path.resolve(__dirname, '..');
const PRELOAD = path.join(APP_DIR, 'src', 'preload-nyx-ui.js');
const RENDER_TIMEOUT_MS = 10000;
const WATCHDOG_MS = 120000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const dir = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'nyx-ui-smoke-'));
app.setPath('userData', dir);
// The smoke closes every window it opens: without a listener Electron would quit after the first one.
app.on('window-all-closed', () => {});
const watchdog = setTimeout(() => {
  console.error('nyx-ui-smoke: no result after ' + WATCHDOG_MS / 1000 + ' s');
  app.exit(1);
}, WATCHDOG_MS);

function createContext(distDir, fake) {
  const { screen, nativeTheme } = require('electron');
  process.env.MINICPM_PORT = String(fake.port);
  assert.equal(sidecarUrl(process.env), fake.url, 'MINICPM_PORT must reach sidecarUrl()');
  const host = createNyxUiHost({
    BrowserWindow,
    screen,
    nativeTheme,
    distDir,
    preloadPath: PRELOAD,
    getPetBounds: () => null,
    log: (...args) => console.log('host:', ...args),
  });
  const registry = registerNyxUiIpc({ ipcMain, host });
  const store = createStore({ dir, safeStorage });
  const settingsController = {
    getSnapshot: () => ({ ...getDefaults() }),
    applyUpdate: async () => ({ status: 'ok' }),
    applyCommand: async () => ({ status: 'ok' }),
  };
  require('../src/nyx-ui-app').register(registry, { host, app, shell });
  require('../src/nyx-ui-settings').register(registry, { settingsController });
  require('../src/nyx-ui-store').register(registry, { store });
  registry.registerDomain('palette', {
    ready: () => null,
    hide: (_payload, { sender }) => { host.closeForSender(sender); },
  });
  return { host, registry };
}

// What went wrong in one window, as text; filled by listeners attached right after host.open().
function watchProblems(webContents, fakeUrl, problems) {
  webContents.on('console-message', (...args) => {
    const details = consoleDetails(args);
    if (isUnexpectedConsoleError(details, fakeUrl)) problems.push('console error: ' + details.message.slice(0, 240));
  });
  webContents.on('render-process-gone', (_event, details) => problems.push('render process gone: ' + details.reason));
  // -3 is a navigation that was superseded or cancelled, not a failure to load.
  webContents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
    if (isMainFrame && code !== -3) problems.push('did-fail-load ' + code + ' ' + description + ' ' + url);
  });
  webContents.on('preload-error', (_event, file, error) => problems.push('preload error in ' + path.basename(file) + ': ' + (error && error.message)));
}

function pressEscape(webContents) {
  webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
  webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
}

async function closes(host, id, ms) {
  try {
    return await waitFor(() => !host.isOpen(id), id + ' closes', { timeoutMs: ms, intervalMs: 50 });
  } catch {
    return false;
  }
}

async function smokeSurface({ host }, id, fake) {
  const problems = [];
  const before = BrowserWindow.getAllWindows().length;
  const win = host.open(id);
  const wc = win.webContents;
  watchProblems(wc, fake.url, problems);
  if (host.open(id) !== win) problems.push('open() twice returned two windows');
  if (BrowserWindow.getAllWindows().length !== before + 1) problems.push('open() twice made ' + (BrowserWindow.getAllWindows().length - before) + ' windows');
  // Radial and the cards close themselves after 15 to 60 s of no focus; this window is being watched.
  const release = host.hold(id, 'smoke');
  try {
    await waitFor(async () => {
      const state = isSurfaceRendered(await wc.executeJavaScript(PROBE_EXPRESSION), id);
      if (!state.ok) throw new Error(state.reason);
      return true;
    }, 'surface ' + id + ' renders', { timeoutMs: RENDER_TIMEOUT_MS });
    const info = await wc.executeJavaScript('window.nyx.invoke("app", "getInfo")');
    if (info.surface !== id) problems.push('app.getInfo says surface ' + info.surface);
    if (info.sidecarUrl !== fake.url) problems.push('app.getInfo says sidecarUrl ' + info.sidecarUrl + ', expected ' + fake.url);
    const doc = await wc.executeJavaScript('window.nyx.invoke("store", "read")');
    if (!doc || doc.version !== 3) problems.push('store.read did not return a version 3 document');

    win.show();
    win.focus();
    wc.focus();
    // Let the surface attach its key handlers and finish the calls it makes on mount (so their errors are counted).
    await sleep(400);
    if (ESCAPE_EXEMPT.includes(id)) {
      pressEscape(wc);
      await sleep(700);
      if (!host.isOpen(id)) problems.push('Escape closed ' + id + ', which must stay open');
    } else {
      // A second press covers a surface that was still mounting when the first one arrived.
      let closed = false;
      for (let attempt = 0; attempt < 2 && !closed; attempt++) {
        pressEscape(wc);
        closed = await closes(host, id, 1000);
      }
      if (!closed) problems.push('Escape did not close the window within 2 s');
    }
  } catch (err) {
    problems.push(err && err.message ? err.message : String(err));
  } finally {
    release();
    host.close(id);
  }
  return problems;
}

async function smokeRogueWindow() {
  const page = path.join(dir, 'rogue.html');
  fs.writeFileSync(page, '<!doctype html><title>rogue</title>');
  const rogue = new BrowserWindow({ show: false, webPreferences: { preload: PRELOAD, contextIsolation: true } });
  try {
    await rogue.loadFile(page, { query: { surface: 'hello' } });
    const answer = await rogue.webContents.executeJavaScript('window.nyx.invoke("app", "getInfo").then(() => "allowed", (e) => String(e && e.message))');
    assert.match(answer, /sender not allowed/, 'a window the host did not create got an answer: ' + answer);
  } finally {
    rogue.destroy();
  }
}

async function runSurfaces(fake) {
  const distDir = path.join(APP_DIR, 'ui-dist');
  if (!fs.existsSync(path.join(distDir, 'host.html'))) throw new Error(distDir + '\\host.html is missing; run npm run build:ui first');
  const expected = JSON.parse(fs.readFileSync(path.join(__dirname, 'nyx-ui-surfaces.expected.json'), 'utf8'));
  const ids = smokeSurfaceIds(SURFACES, expected.required);
  const ctx = createContext(distDir, fake);
  await smokeRogueWindow();
  console.log('nyx-ui-smoke: foreign window rejected');
  const failures = [];
  for (const id of ids) {
    const problems = await smokeSurface(ctx, id, fake);
    console.log('nyx-ui-smoke: ' + id + (problems.length ? ' FAILED' : ' ok'));
    for (const problem of problems) {
      console.error('  ' + id + ': ' + problem);
      failures.push(id + ': ' + problem);
    }
  }
  ctx.host.dispose();
  return failures;
}

async function runMissingBundle(fake) {
  const distDir = path.join(dir, 'empty', 'ui-dist');
  fs.mkdirSync(distDir, { recursive: true });
  const ctx = createContext(distDir, fake);
  const win = ctx.host.open('hello');
  const wc = win.webContents;
  try {
    await waitFor(() => !wc.isLoading() && wc.getURL().startsWith('data:'), 'the error page loads', { timeoutMs: RENDER_TIMEOUT_MS });
    const probe = await wc.executeJavaScript(PROBE_EXPRESSION);
    const state = isSurfaceRendered(probe, 'hello');
    assert.equal(state.ok, false, 'a missing bundle must not read as a rendered surface');
    assert.match(state.reason, /bundle/);
    assert.match(probe.text, /not built/i, 'the window must say the UI is not built, not stay blank');
    console.log('nyx-ui-smoke: missing bundle shows the error page');
    return [];
  } finally {
    ctx.host.dispose();
  }
}

app.whenReady().then(async () => {
  const fake = await startFakeSidecar();
  let failures;
  try {
    failures = MISSING_BUNDLE ? await runMissingBundle(fake) : await runSurfaces(fake);
  } finally {
    await fake.close();
    clearTimeout(watchdog);
  }
  if (failures.length) {
    console.error('nyx-ui-smoke: ' + failures.length + ' problem(s)');
    process.exitCode = 1;
  }
  // Electron still holds some of its profile files here; the caller removes RUNNER_TEMP afterwards anyway.
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* leave it */ }
  app.exit(process.exitCode || 0);
}).catch((err) => {
  console.error(err);
  app.exit(1);
});
