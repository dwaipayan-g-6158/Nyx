'use strict';
// Real-capture check for the screen snip. Not part of npm test, and the one
// check that touches the real screen: the unit tests and nyx-snip-smoke.cjs use
// synthetic frames.
//
// What it does: opens a Nyx-owned, always-on-top fixture window that shows
//   Build report / Status: Complete / Duration: 42 seconds
// runs the real snip (createElectronSnip: desktopCapturer, the overlay windows
// and Windows OCR) with every window except the fixture hidden, drags a region
// fully inside the fixture through the overlay, and checks that the OCR text
// holds "Status" and "Complete" and that the OCR temp file is gone.
//
// What it captures: the WHOLE display, in memory, for about a second (that is
// what desktopCapturer returns). Only the cropped fixture region is kept, long
// enough to be read, and it is then deleted. No image is written anywhere else
// and the script prints no text it read from the screen. The overlays stay
// hidden, so nothing is dimmed. It uses a temp profile, never %APPDATA%\nyx,
// and never port 18765, so it can run beside an installed Nyx; keep the middle
// of the primary display free (a running Nyx's own windows are not hidden,
// they are another process).
//
// Run it from the repo root with ELECTRON_RUN_AS_NODE cleared (Claude Code
// sets it):
//   Git Bash:    env -u ELECTRON_RUN_AS_NODE clawd-on-desk/node_modules/.bin/electron clawd-on-desk/test/nyx-snip-fixture.cjs
//   PowerShell:  Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue; clawd-on-desk\node_modules\.bin\electron.cmd clawd-on-desk\test\nyx-snip-fixture.cjs
// Exit 0: passed. Exit 1: failed. Exit 2: no Windows OCR language is installed.
const electron = require('electron');
if (typeof electron === 'string') {
  console.error('Run this through Electron with ELECTRON_RUN_AS_NODE cleared: clawd-on-desk/node_modules/.bin/electron clawd-on-desk/test/nyx-snip-fixture.cjs');
  process.exit(1);
}
const { app, BrowserWindow, screen } = electron;
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { cropRect } = require('../src/nyx-snip');
const { createElectronSnip } = require('../src/nyx-snip-overlay');
const { ocrImageFile } = require('../src/nyx-ui-chat-docs');

const dir = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'nyx-snip-fixture-'));
app.setPath('userData', dir);
// Chromium keeps its caches in userData locked until this process ends, so a
// detached copy of this binary (as plain node) removes the folder after exit.
const cleanup = () => {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  if (!fs.existsSync(dir)) return;
  const remover = "const fs=require('fs');const d=process.argv[1];let n=0;const t=setInterval(()=>{try{fs.rmSync(d,{recursive:true,force:true})}catch{}if(!fs.existsSync(d)||++n>40)clearInterval(t)},250)";
  require('node:child_process').spawn(process.execPath, ['-e', remover, dir], {
    detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  }).unref();
};
const fail = (err) => { console.error(err); cleanup(); app.exit(1); };
const guard = setTimeout(() => fail(new Error('snip fixture check timed out')), 90000);
app.on('window-all-closed', () => {});

const sleep = ms => new Promise(r => setTimeout(r, ms));
const MARGIN = 24;
const PAGE = '<!doctype html><meta charset="utf-8"><body style="margin:0;padding:28px 40px;box-sizing:border-box;height:100vh;overflow:hidden;'
  + 'background:#fff;color:#000;font:600 40px/1.4 \'Segoe UI\',Arial,sans-serif">'
  + '<div style="font-size:52px">Build report</div><div>Status: Complete</div><div>Duration: 42 seconds</div>';

app.whenReady().then(async () => {
  const primary = screen.getPrimaryDisplay();
  const width = 640;
  const height = 300;
  const fixture = new BrowserWindow({
    show: false,
    frame: false,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: false,
    backgroundColor: '#ffffff',
    x: Math.round(primary.bounds.x + (primary.bounds.width - width) / 2),
    y: Math.round(primary.bounds.y + (primary.bounds.height - height) / 2),
    width,
    height,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  fixture.setAlwaysOnTop(true, 'screen-saver');
  await fixture.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(PAGE));
  await fixture.webContents.executeJavaScript('document.fonts.ready.then(() => true)');
  fixture.showInactive();
  await sleep(600);

  const overlays = [];
  app.on('browser-window-created', (_e, win) => overlays.push(win));

  let ocrSeen = null;
  const snip = createElectronSnip({
    electron,
    ocrImageFile: async (file) => {
      ocrSeen = { file, existed: fs.existsSync(file) };
      return ocrImageFile(file);
    },
    tmpDir: dir,
    shouldHide: (win) => win !== fixture,
    showWindows: false,
  });

  const running = snip.run();

  // The fixture's display, as an index into getAllDisplays(): the overlays are created in that order.
  const displays = screen.getAllDisplays();
  const target = screen.getDisplayMatching(fixture.getBounds());
  const index = displays.findIndex(d => d.id === target.id);
  let overlay = null;
  for (let i = 0; i < 400 && !overlay; i++) {
    const candidate = overlays.length === displays.length ? overlays[index] : null;
    if (candidate && !candidate.isDestroyed()) {
      const ready = await candidate.webContents.executeJavaScript("document.getElementById('frame').src.startsWith('data:image/png')").catch(() => false);
      if (ready) overlay = candidate;
    }
    if (!overlay) await sleep(50);
  }
  assert.ok(overlay, 'the overlay on the fixture display never showed its frame');
  assert.equal(fixture.isVisible() && fixture.getOpacity() === 1, true, 'the fixture stayed visible while the snip ran');

  // A drag fully inside the fixture, in points relative to its display.
  const fb = fixture.getBounds();
  const x0 = fb.x - target.bounds.x + MARGIN;
  const y0 = fb.y - target.bounds.y + MARGIN;
  const x1 = fb.x - target.bounds.x + fb.width - MARGIN;
  const y1 = fb.y - target.bounds.y + fb.height - MARGIN;
  const wc = overlay.webContents;
  wc.sendInputEvent({ type: 'mouseMove', x: x0, y: y0 });
  wc.sendInputEvent({ type: 'mouseDown', x: x0, y: y0, button: 'left', clickCount: 1 });
  wc.sendInputEvent({ type: 'mouseMove', x: Math.round((x0 + x1) / 2), y: Math.round((y0 + y1) / 2), button: 'left', modifiers: ['leftButtonDown'] });
  wc.sendInputEvent({ type: 'mouseMove', x: x1, y: y1, button: 'left', modifiers: ['leftButtonDown'] });
  wc.sendInputEvent({ type: 'mouseUp', x: x1, y: y1, button: 'left', clickCount: 1 });

  const out = await running;
  if (!out.ok && /No OCR language/.test(out.message || '')) {
    console.error('snip fixture: not checked, Windows has no OCR language installed (Settings > Time & language > Language & region)');
    fixture.destroy();
    clearTimeout(guard);
    cleanup();
    app.exit(2);
    return;
  }
  // Messages never carry the OCR text: the screen's words are not logged.
  assert.equal(out.ok, true, 'the snip failed: ' + (out.reason || '') + ' ' + (out.message || ''));
  assert.ok(/Status/i.test(out.text), 'the OCR text does not contain "Status"');
  assert.ok(/Complete/i.test(out.text), 'the OCR text does not contain "Complete"');

  // The snip crops at the real frame's size over the display's bounds; the frame is taken to be bounds x scale here.
  const frameSize = { width: Math.round(target.bounds.width * target.scaleFactor), height: Math.round(target.bounds.height * target.scaleFactor) };
  const want = cropRect(
    { x: x0, y: y0, width: x1 - x0, height: y1 - y0 },
    { x: frameSize.width / target.bounds.width, y: frameSize.height / target.bounds.height },
    frameSize,
  );
  // A real capture can differ from that guess by a pixel.
  assert.ok(Math.abs(out.image.width - want.width) <= 1 && Math.abs(out.image.height - want.height) <= 1,
    'the crop is the dragged size: ' + out.image.width + 'x' + out.image.height + ', expected ' + want.width + 'x' + want.height);
  assert.ok(ocrSeen && ocrSeen.existed, 'the OCR temp file existed while OCR ran');
  assert.equal(fs.existsSync(ocrSeen.file), false, 'the OCR temp file is deleted');
  assert.deepEqual(fs.readdirSync(dir).filter(f => f.startsWith('nyx-snip-')), [], 'no snip file is left behind');
  assert.ok(overlays.every(w => w.isDestroyed()), 'every overlay closed');
  assert.equal(fixture.getOpacity(), 1, 'the fixture opacity is untouched');

  fixture.destroy();
  clearTimeout(guard);
  cleanup();
  console.log('snip fixture: real capture read the fixture (Status, Complete), crop ' + want.width + 'x' + want.height + ' at scale ' + target.scaleFactor + ', temp file deleted');
  app.exit(0);
}).catch(fail);
