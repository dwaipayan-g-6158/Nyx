'use strict';
// Voice smoke on the new chat (plan A1 Task 11). Run by `nyx-dev smoke` through Electron:
//   node node_modules/electron/cli.js test/nyx-voice-smoke.cjs      (needs npm run build:ui first)
// It serves a stub sidecar on 127.0.0.1, loads ui-dist/host.html?surface=chat in a window whose
// preload (test/nyx-chat-smoke-preload.cjs) fakes window.nyx and the microphone, and drives ten
// hands-free voice turns through the real chat DOM. The old chat's smoke is
// test/nyx-voice-smoke-legacy.cjs.
//
// Everything above main() runs under plain node too (test/nyx-ui-chat-smoke.test.js and the
// nyx-ui twin test): only main() needs Electron.
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');

const DIST = path.resolve(__dirname, '..', 'ui-dist');
const PRELOAD = path.join(__dirname, 'nyx-chat-smoke-preload.cjs');
const REPLY = ['😁 One ', 'two. Three', ' four! 👋'];
const TURNS = 10;
const DONE = 'NYX-VOICE: 10 simulated turns, speech ordering, no echo overlap, late transcript cancelled';

/** Why the smoke cannot start, or null. */
function bundleProblem(distDir = DIST, exists = fs.existsSync) {
  return exists(path.join(distDir, 'host.html')) ? null : 'NYX-VOICE: ' + path.join(distDir, 'host.html') + ' is missing; run npm run build:ui';
}

/**
 * The sidecar endpoints the chat touches. The page is loaded from file://, so every answer
 * carries CORS headers and OPTIONS is answered (JSON and audio POSTs preflight).
 * state.chats counts /api/chat requests; holdTranscripts() parks /api/transcribe until
 * releaseTranscripts(); state.held counts the parked ones.
 */
function createSidecarStub({ chunks = REPLY, chunkDelayMs = 4, transcript = 'Good morning' } = {}) {
  const state = { chats: 0, transcribes: 0, held: 0, holding: false };
  let release = null;
  let gate = Promise.resolve();
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Allow-Private-Network': 'true',
  };
  const json = (res, status, body) => {
    res.writeHead(status, { ...cors, 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  const server = http.createServer((req, res) => {
    const route = new URL(req.url, 'http://127.0.0.1').pathname;
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
    req.resume();
    if (route === '/api/health') return json(res, 200, { alive: true, persona: 'default' });
    if (route === '/api/stt/status') return json(res, 200, { status: 'ready' });
    if (route === '/api/recall') return json(res, 503, { error: 'no recall in the smoke' });
    if (route === '/api/transcribe') {
      state.transcribes++;
      req.on('end', async () => {
        if (state.holding) { state.held++; await gate; }
        json(res, 200, { text: transcript });
      });
      return undefined;
    }
    if (route === '/api/chat') {
      state.chats++;
      req.on('end', async () => {
        res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream' });
        for (const content of chunks) {
          res.write('data: ' + JSON.stringify({ event: 'delta', content }) + '\n\n');
          await new Promise((resolve) => setTimeout(resolve, chunkDelayMs));
        }
        res.end();
      });
      return undefined;
    }
    return json(res, 404, { error: 'not found' });
  });
  return {
    state,
    get url() { return 'http://127.0.0.1:' + server.address().port; },
    listen: () => new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => resolve('http://127.0.0.1:' + server.address().port));
    }),
    close: () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(() => resolve()); }),
    holdTranscripts() { state.holding = true; gate = new Promise((resolve) => { release = resolve; }); },
    releaseTranscripts() { state.holding = false; if (release) release(); release = null; },
  };
}

/**
 * The scripted conversation. run(expression) evaluates in the chat page and returns the value
 * (Electron: webContents.executeJavaScript; the twin tests: eval). sidecar is a stub from
 * createSidecarStub. Throws on the first thing that is not as expected.
 */
async function driveVoice({ run, sidecar, pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) {
  async function until(test, label, tries = 200) {
    for (let i = 0; i < tries; i++) {
      if (await test()) return;
      await pause(50);
    }
    throw new Error('Timeout: ' + label);
  }
  const page = (expression, label) => until(() => run(expression), label || expression);
  const recording = () => run('document.querySelector(\'[data-recording="true"]\') !== null');
  const click = (name) => run('(() => { const b = [...document.querySelectorAll("button")].find((x) => (x.getAttribute("aria-label") || x.textContent).trim() === ' + JSON.stringify(name) + '); if (!b) throw new Error("No button " + ' + JSON.stringify(name) + '); b.click(); return true; })()');

  // The chat is up and its engine answered; nothing records before a click.
  await page('(() => { const t = document.querySelector(\'textarea[aria-label="Ask Nyx"]\'); return !!t && !t.disabled; })()', 'the composer enabled');
  assert.equal(await run('sim.started'), 0);
  assert.equal(await recording(), false);

  // Voice opens the one-row bar and listens (hands-free); End goes back to idle.
  await click('Voice');
  await page('sim.listening', 'listening after the Voice click');
  await page('document.querySelector(\'[data-recording="true"]\') !== null', 'the recording indicator');
  await click('End');
  await page('!sim.listening', 'the mic released after End');
  assert.equal(await recording(), false);

  // Ten hands-free turns: the same Voice click starts them.
  await click('Voice');
  for (let i = 1; i <= TURNS; i++) {
    await page('sim.listening', 'listening for turn ' + i);
    assert.equal(await recording(), true, 'the indicator is on while listening, turn ' + i);
    await run('sim.finish()');
    await until(() => sidecar.state.chats === i, 'the model request of turn ' + i);
    await page('sim.listening', 'relistening after turn ' + i);
    assert.deepEqual(await run('sim.heard.slice(-2)'), ['One two.', 'Three four!'], 'speech of turn ' + i);
  }
  assert.equal(await run('sim.heard.length'), TURNS * 2);
  assert.equal(await run('sim.overlap'), false, 'Nyx never listened while speaking');
  assert.equal(await run('sim.recordingWhileSpeaking'), false, 'the indicator was off while Nyx spoke');
  assert.equal(await run('document.querySelectorAll(\'[data-role="assistant"]\').length'), TURNS);
  assert.equal(await run('document.querySelectorAll(\'[data-role="user"]\').length'), TURNS);

  // A transcript that arrives after End is discarded.
  sidecar.holdTranscripts();
  await page('sim.listening', 'listening for the late turn');
  await run('sim.finish()');
  await until(() => sidecar.state.held === 1, 'the held transcription request');
  await click('End');
  sidecar.releaseTranscripts();
  await pause(600);
  assert.equal(sidecar.state.chats, TURNS, 'a late transcript sent no question');
  assert.equal(await run('sim.listening'), false);
  assert.equal(await recording(), false);
  assert.equal(await run('document.querySelectorAll(\'[data-role="assistant"]\').length'), TURNS);
  assert.equal(await run('sim.released'), await run('sim.started'), 'every recorder was released');
  assert.equal(await run('sim.moods.includes("listening") && sim.moods.includes("thinking") && sim.moods.includes("speaking")'), true, 'the pet heard the moods');
}

async function main() {
  const { app, BrowserWindow } = require('electron');
  const problem = bundleProblem();
  if (problem) {
    console.error(problem);
    app.exit(2);
    return;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nyx-voice-'));
  app.setPath('userData', dir);
  const sidecar = createSidecarStub();
  const url = await sidecar.listen();
  const guard = setTimeout(() => { console.error('NYX-VOICE: timed out after 90 s'); app.exit(1); }, 90000);
  try {
    await app.whenReady();
    // Shown, like the old smoke's window; the preload also pins document.hidden to false.
    const win = new BrowserWindow({
      width: 560,
      height: 620,
      useContentSize: true,
      webPreferences: { preload: PRELOAD, contextIsolation: false, sandbox: false, backgroundThrottling: false },
    });
    // Electron 35+ passes one details event (level is a string); older builds pass positional arguments.
    win.webContents.on('console-message', (event, level, message) => {
      const text = typeof event.message === 'string' ? event.message : message;
      const severity = typeof event.level === 'string' ? event.level : level;
      if (severity === 'error' || severity === 3) console.log(text);
    });
    await win.loadFile(path.join(DIST, 'host.html'), { query: { surface: 'chat', sidecar: url } });
    await driveVoice({ run: (code) => win.webContents.executeJavaScript(code), sidecar });
    console.log(DONE);
    clearTimeout(guard);
    await sidecar.close();
    app.quit();
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
}

module.exports = { bundleProblem, createSidecarStub, driveVoice, REPLY, TURNS, DONE };

if (process.versions.electron) main().catch((error) => { console.error(error); process.exit(1); });
