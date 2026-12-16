'use strict';
const { app, safeStorage, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createVault } = require('../src/nyx-vault');
const dir = path.join(process.env.RUNNER_TEMP, 'nyx-memory-test');
fs.mkdirSync(dir, {recursive: true});
app.setPath('userData', dir);
app.whenReady().then(async () => {
  const vault = createVault(dir, safeStorage);
  const win = new BrowserWindow({ show: false, webPreferences: { preload: path.resolve(__dirname, '../src/preload-minicpm-chat.js') } });
  ipcMain.on('nyx:sidecar-url', event => { event.returnValue = 'http://127.0.0.1:18765'; });
  ipcMain.on('nyx:memory', (event, action, input) => {
    assert.equal(event.sender, win.webContents);
    event.returnValue = vault(action, input);
  });
  const page = path.join(dir, 'test.html');
  fs.writeFileSync(page, '<!doctype html><title>Memory test</title>');
  await win.loadFile(page);
  const run = code => win.webContents.executeJavaScript(code);
  await run(fs.readFileSync(path.resolve(__dirname, '../src/nyx-memory.js'), 'utf8'));
  if (process.argv.includes('migrate')) {
    await run(`localStorage.setItem('nyx.memory.v1', JSON.stringify({notes:['Blue Mango'], recent:[], recall:true}))`);
    assert.equal(await run('nyxMemory.read().notes[0]'), 'Blue Mango');
    await run(`nyxMemory.record('Fruit?', 'Mango')`);
    assert.match(vault('load'), /^encrypted:v2:win:/);
    assert.doesNotMatch(vault('load'), /Mango/);
    app.exit(0);
    return;
  }
  if (process.argv.includes('restart')) {
    assert.match(await run('nyxMemory.prompt()'), /Blue Mango/);
    assert.equal(await run('nyxMemory.read().recent[1].content'), 'Mango');
    await run('nyxMemory.remove(0)');
    assert.equal(await run('nyxMemory.prompt()'), '');
    assert.equal(await run('nyxMemory.clear()'), true);
  } else {
    assert.deepEqual(await run('nyxMemory.read()'), {notes:[], recent:[], recall:false});
    assert.equal(await run('nyxMemory.error'), '');
    assert.equal(await run(`localStorage.getItem('nyx.memory.v1')`), null);
  }
  app.quit();
}).catch(err => { console.error(err); app.exit(1); });
