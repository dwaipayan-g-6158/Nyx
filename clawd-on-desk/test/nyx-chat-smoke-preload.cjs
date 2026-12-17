'use strict';
// Fake host for the new chat in the voice smoke (plan A1 Task 11). It exposes window.nyx
// (contract C2: surface, invoke, on) with answers kept in memory, a scripted microphone as
// window.__NYX_CHAT_TEST__.makeRecorder, and window.sim, the state the smoke reads.
//
// installNyxStub is one self-contained function (globals only) so that it runs as an Electron
// preload (contextIsolation off, so it sets the page's own window) and as a Playwright init
// script. Tests call it with a fake window.

function installNyxStub(cfg) {
  const win = window;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const sim = (win.sim = {
    listening: false, speaking: false, heard: [], overlap: false, recordingWhileSpeaking: false,
    started: 0, released: 0, finish: null, moods: [], intentTaken: false,
  });
  const clone = (value) => JSON.parse(JSON.stringify(value));

  // The v3 store document (nyx-store-ops.js) with just the operations the chat sends.
  const doc = { version: 3, notes: [], tasks: [], conversations: [], settings: { recall: false, incognito: false, historyDays: 30 }, meta: {} };
  let nextId = 0;
  function patch(ops) {
    for (const op of ops) {
      const list = doc[op.collection];
      if (op.op === 'add') list.push({ id: 's' + ++nextId, createdAt: Date.now(), updatedAt: Date.now(), ...clone(op.value) });
      else if (op.op === 'set') Object.assign(list.find((item) => item.id === op.id) || {}, clone(op.value));
      else if (op.op === 'remove') list.splice(list.findIndex((item) => item.id === op.id), 1);
      else if (op.op === 'setSetting') doc.settings[op.key] = op.value;
    }
    return clone(doc);
  }

  const answers = {
    'app.getInfo': () => ({ version: '0.0.0-smoke', platform: 'win32', sidecarUrl: cfg.sidecarUrl, surface: 'chat' }),
    'settings.getSnapshot': () => ({}),
    'chat.takeIntent': () => (sim.intentTaken ? null : ((sim.intentTaken = true), { mode: 'conversation' })),
    'chat.getI18n': () => null,
    'chat.getParams': () => ({}),
    'chat.ensureSidecar': () => ({ ok: true }),
    'chat.setMode': (p) => ({ width: 560, height: 620, mode: p && p.mode }),
    'chat.hold': () => undefined,
    'chat.voices': () => [],
    'chat.stopSpeech': () => true,
    'chat.speak': async (p) => {
      if (sim.listening) sim.overlap = true;
      sim.speaking = true;
      sim.heard.push(p.text);
      await sleep(15);
      // The recording indicator must be off while Nyx talks.
      if (document.querySelector('[data-recording="true"]')) sim.recordingWhileSpeaking = true;
      await sleep(35);
      sim.speaking = false;
      return true;
    },
    'store.read': () => clone(doc),
    'store.patch': (ops) => patch(ops),
    'personality.getInstructions': () => '',
    'memory.recallCandidates': () => [],
    'memory.observe': () => [],
    'tasks.list': () => [],
    'mood.set': (p) => { sim.moods.push(p && p.mood); },
    'mood.level': () => undefined,
  };
  const listeners = [];
  win.nyx = {
    surface: 'chat',
    // Like the real host: a domain or method nobody registered rejects.
    invoke: async (domain, method, payload) => {
      const handler = answers[domain + '.' + method];
      if (!handler) throw new Error('No handler for ' + domain + '.' + method);
      return handler(payload);
    },
    on: (domain, event, cb) => {
      const entry = { domain, event, cb };
      listeners.push(entry);
      return () => { const at = listeners.indexOf(entry); if (at >= 0) listeners.splice(at, 1); };
    },
  };
  sim.emit = (domain, event, data) => { for (const l of [...listeners]) if (l.domain === domain && l.event === event) l.cb(data); };

  // A scripted microphone. Each recorder is released once, by stop() or cancel().
  win.__NYX_CHAT_TEST__ = {
    makeRecorder(hooks) {
      sim.finish = () => { if (hooks && hooks.onSilence) hooks.onSilence(); };
      let released = false;
      const release = () => { if (released) return; released = true; sim.released++; sim.listening = false; };
      return {
        async start() { if (sim.listening || sim.speaking) sim.overlap = true; sim.started++; sim.listening = true; },
        async stop() { release(); return { wav: new ArrayBuffer(64) }; },
        cancel: release,
        analyser: null,
      };
    },
  };
}

module.exports = { installNyxStub };

// As a preload: the smoke window passes the stub sidecar's URL in the query.
if (typeof window !== 'undefined' && typeof location !== 'undefined' && typeof process !== 'undefined' && process.type === 'renderer') {
  installNyxStub({ sidecarUrl: new URLSearchParams(location.search).get('sidecar') });
  // A window on a CI desktop can be occluded or throttled, which reports the page hidden and ends
  // the voice loop. The smoke is about the turns, so the page always reports visible; the hidden
  // path has unit tests (voice-loop and ChatSurface).
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
}
