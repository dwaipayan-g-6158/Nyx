'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'nyx-voice-'));
app.setPath('userData', dir);

function simulate() {
  const state = window.sim = { listening: false, heard: [], count: 0, overlap: false };
  window.minicpm = {
    start: async () => ({ok:true}), windowsSpeech:true, voices:async () => [], stopSpeech() {},
    speak: async ({text}) => {
      if (state.listening) state.overlap = true;
      state.speaking = true;
      state.heard.push(text);
      await new Promise(resolve => setTimeout(resolve, 50));
      state.speaking = false;
    },
  };
  Object.assign(window.ClawdMinicpmPtt, {
    prepare: async () => {},
    createRecorder({ onSilence }) {
      state.finish = onSilence;
      return {
        async start() {
          if (state.listening || state.speaking) state.overlap = true;
          state.listening = true;
        },
        async stop() { state.listening = false; return {wav: 'audio'}; },
        cancel() { state.listening = false; },
      };
    },
    transcribe: async () => {
      if (state.delay) await new Promise(resolve => { state.release = resolve; });
      return 'Good morning';
    },
  });
  window.fetch = async () => {
    state.count++;
    return new Response(['😁 One ', 'two. Three', ' four! 👋'].map(content =>
      'data: ' + JSON.stringify({event:'delta',content}) + '\n\n').join(''));
  };
}
app.whenReady().then(async () => {
  const src = path.resolve(__dirname, '../src');
  const html = fs.readFileSync(path.join(src,'minicpm-chat.html'),'utf8');
  for (const [,file] of html.matchAll(/(?:href|src)="([\w-]+\.(?:css|js))"/g)) {
    fs.copyFileSync(path.join(src,file), path.join(dir,file));
  }
  fs.writeFileSync(path.join(dir,'simulate.js'), `(${simulate})();`);
  fs.writeFileSync(path.join(dir,'index.html'), html.replace('<script src="nyx-memory.js"', '<script src="simulate.js"></script><script src="nyx-memory.js"'));
  const win = new BrowserWindow({width:410,height:372, useContentSize:true, webPreferences:{backgroundThrottling:false}});
  win.webContents.on('console-message', (_, details) => { if (details.level === 'error') console.log(details.message); });
  await win.loadFile(path.join(dir,'index.html'));
  const run = code => win.webContents.executeJavaScript(code);
  async function wait(condition) {
    for (let i = 0; i < 100; i++) {
      if (await run(condition)) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error(`Timeout: ${condition}`);
  }
  await wait(`!!document.getElementById('ask-input')`);
  await run(`document.getElementById('talk').click()`);
  for (let i = 1; i <= 10; i++) {
    await wait('sim.listening');
    await run('sim.finish()');
    await wait(`sim.count === ${i} && sim.listening`);
    assert.deepEqual(await run('sim.heard.slice(-2)'), ['One two.', 'Three four!']);
  }
  assert.equal(await run('sim.heard.length'), 20);
  assert.equal(await run('sim.overlap'), false);
  await run('sim.delay = true; sim.finish()');
  await wait('!!sim.release');
  await run(`document.getElementById('talk').click(); sim.release()`);
  await new Promise(resolve => setTimeout(resolve, 600));
  assert.equal(await run('sim.count'), 10);
  assert.equal(await run('sim.listening'), false);
  assert.equal(await run(`document.querySelectorAll('.assistant').length`), 10);
  console.log('NYX-VOICE: 10 simulated turns, speech ordering, no echo overlap, late transcript cancelled');
  app.quit();
}).catch(error => {console.error(error); app.exit(1);});
