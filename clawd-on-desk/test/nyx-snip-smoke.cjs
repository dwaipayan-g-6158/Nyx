'use strict';
// Electron smoke for the screen snip overlay. Synthetic solid-colour frames
// stand in for desktopCapturer, and the overlays stay hidden (showWindows:
// false) and are driven with sendInputEvent, so nothing on the owner's screen
// is captured, dimmed or flashed. Uses its own temp profile and deletes it.
const { app, BrowserWindow, ipcMain, screen, nativeImage } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createSnip, cropRect } = require('../src/nyx-snip');
const { createOverlayOpener } = require('../src/nyx-snip-overlay');

const dir = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'nyx-snip-smoke-'));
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
const guard = setTimeout(() => fail(new Error('snip smoke timed out')), 60000);
app.on('window-all-closed', () => {});

const sleep = ms => new Promise(r => setTimeout(r, ms));
const COLOUR = { r: 0xe0, g: 0x80, b: 0x20 };

function solidFrame(width, height) {
  const buf = Buffer.alloc(width * height * 4);
  for (let i = 0; i < buf.length; i += 4) { buf[i] = COLOUR.b; buf[i + 1] = COLOUR.g; buf[i + 2] = COLOUR.r; buf[i + 3] = 255; }
  return nativeImage.createFromBitmap(buf, { width, height, scaleFactor: 1 });
}

let overlays = [];
app.on('browser-window-created', (_e, win) => overlays.push(win));

async function waitForOverlays(count) {
  for (let i = 0; i < 200; i++) {
    const live = overlays.filter(w => !w.isDestroyed());
    if (live.length === count) {
      const ready = await Promise.all(live.map(w => w.webContents.executeJavaScript("document.getElementById('frame').src.startsWith('data:image/png')").catch(() => false)));
      if (ready.every(Boolean)) return live;
    }
    await sleep(50);
  }
  throw new Error('overlays never showed their frame');
}

async function waitClosed(wins) {
  for (let i = 0; i < 100 && !wins.every(w => w.isDestroyed()); i++) await sleep(50);
  assert.ok(wins.every(w => w.isDestroyed()), 'every overlay closed');
}

app.whenReady().then(async () => {
  const displays = screen.getAllDisplays();
  const probe = new BrowserWindow({ show: false, width: 200, height: 120 });
  probe.setOpacity(0.7);
  overlays = [];
  const original = probe.getOpacity();
  assert.ok(Math.abs(original - 0.7) < 0.01, 'probe opacity set');
  // A hidden probe would never be hidden by the snip, so it reports itself as
  // visible; its opacity calls go to the real window.
  const probeLike = {
    isVisible: () => true,
    isDestroyed: () => probe.isDestroyed(),
    getOpacity: () => probe.getOpacity(),
    setOpacity: n => probe.setOpacity(n),
  };
  const open = createOverlayOpener({
    BrowserWindow, ipcMain, screen,
    htmlPath: path.resolve(__dirname, '../src/nyx-snip.html'),
    preloadPath: path.resolve(__dirname, '../src/preload-nyx-snip.js'),
    showWindows: false,
  });
  let ocrSeen = null;
  const snip = createSnip({
    listWindows: () => [probeLike],
    displays: () => displays,
    captureDisplay: async d => solidFrame(Math.round(d.bounds.width * d.scaleFactor), Math.round(d.bounds.height * d.scaleFactor)),
    selectRegion: open,
    ocr: async file => {
      const img = nativeImage.createFromPath(file);
      const bmp = img.toBitmap();
      ocrSeen = { file, exists: fs.existsSync(file), size: img.getSize(), pixel: [bmp[2], bmp[1], bmp[0]] };
      return 'SMOKE TEXT';
    },
    fs: fs.promises,
    tmpPath: () => path.join(dir, 'nyx-snip-smoke.png'),
    delay: ms => sleep(ms),
  });

  // 1. Escape cancels and the probe gets its opacity back.
  let running = snip.run();
  let live = await waitForOverlays(displays.length);
  assert.equal(probe.getOpacity(), 0, 'probe hidden while the overlay is up');
  live[0].webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
  assert.deepEqual(await running, { ok: false, reason: 'cancelled' });
  assert.ok(Math.abs(probe.getOpacity() - original) < 0.01, 'probe opacity restored after Esc');
  await waitClosed(live);
  console.log('snip smoke: Esc cancels on ' + displays.length + ' display(s), opacity restored');

  // 2. A scripted drag yields a crop of the dragged size.
  overlays = [];
  running = snip.run();
  live = await waitForOverlays(displays.length);
  const wc = live[0].webContents;
  wc.sendInputEvent({ type: 'mouseMove', x: 10, y: 20 });
  wc.sendInputEvent({ type: 'mouseDown', x: 10, y: 20, button: 'left', clickCount: 1 });
  wc.sendInputEvent({ type: 'mouseMove', x: 60, y: 50, button: 'left', modifiers: ['leftButtonDown'] });
  wc.sendInputEvent({ type: 'mouseMove', x: 110, y: 80, button: 'left', modifiers: ['leftButtonDown'] });
  wc.sendInputEvent({ type: 'mouseUp', x: 110, y: 80, button: 'left', clickCount: 1 });
  const out = await running;
  assert.equal(out.ok, true, JSON.stringify({ ok: out.ok, reason: out.reason, message: out.message }));
  const d = displays[0];
  const frameSize = { width: Math.round(d.bounds.width * d.scaleFactor), height: Math.round(d.bounds.height * d.scaleFactor) };
  const want = cropRect({ x: 10, y: 20, width: 100, height: 60 }, { x: frameSize.width / d.bounds.width, y: frameSize.height / d.bounds.height }, frameSize);
  assert.equal(out.text, 'SMOKE TEXT');
  assert.deepEqual([out.image.width, out.image.height], [want.width, want.height]);
  assert.deepEqual(ocrSeen.size, { width: want.width, height: want.height });
  assert.equal(ocrSeen.exists, true);
  assert.deepEqual(ocrSeen.pixel, [COLOUR.r, COLOUR.g, COLOUR.b]);
  assert.equal(fs.existsSync(ocrSeen.file), false, 'OCR temp file deleted');
  assert.match(out.thumb, /^data:image\/png;base64,/);
  assert.ok(Math.abs(probe.getOpacity() - original) < 0.01, 'probe opacity restored after the drag');
  await waitClosed(live);
  console.log('snip smoke: drag gives a ' + want.width + 'x' + want.height + ' crop at scale ' + d.scaleFactor);

  // 3. A drag that runs past the far corner of the last display is accepted. The overlay clamps to the size it
  // was sent, because a window can come out a point larger than its display (seen at 150%) and the main side
  // refuses a rect that leaves the display.
  overlays = [];
  running = snip.run();
  live = await waitForOverlays(displays.length);
  const last = displays[displays.length - 1];
  const wcLast = live[live.length - 1].webContents;
  const cx = last.bounds.width - 50;
  const cy = last.bounds.height - 50;
  wcLast.sendInputEvent({ type: 'mouseMove', x: cx, y: cy });
  wcLast.sendInputEvent({ type: 'mouseDown', x: cx, y: cy, button: 'left', clickCount: 1 });
  wcLast.sendInputEvent({ type: 'mouseMove', x: cx + 30, y: cy + 30, button: 'left', modifiers: ['leftButtonDown'] });
  wcLast.sendInputEvent({ type: 'mouseUp', x: cx + 80, y: cy + 80, button: 'left', clickCount: 1 });
  const corner = await Promise.race([running, sleep(5000).then(() => null)]);
  if (!corner) {
    wcLast.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    await running;
  }
  assert.ok(corner && corner.ok, 'a drag past the far corner of the last display is accepted');
  const lastSize = { width: Math.round(last.bounds.width * last.scaleFactor), height: Math.round(last.bounds.height * last.scaleFactor) };
  const wantCorner = cropRect({ x: cx, y: cy, width: 50, height: 50 }, { x: lastSize.width / last.bounds.width, y: lastSize.height / last.bounds.height }, lastSize);
  assert.deepEqual([corner.image.width, corner.image.height], [wantCorner.width, wantCorner.height]);
  await waitClosed(live);
  console.log('snip smoke: a drag past the corner of the last display (' + last.bounds.width + 'x' + last.bounds.height + ' at scale ' + last.scaleFactor + ') gives a ' + wantCorner.width + 'x' + wantCorner.height + ' crop');

  probe.destroy();
  clearTimeout(guard);
  cleanup();
  app.exit(0);
}).catch(fail);
