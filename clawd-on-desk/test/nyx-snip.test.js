"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  MIN_SELECTION_DIP, MAX_LONG_EDGE, CLAUDE_LONG_EDGE, MAX_CLAUDE_IMAGE_BYTES, SNIP_TIMEOUT_MS, CAPTURE_TIMEOUT_MS, HIDE_SETTLE_MS, THUMB_HEIGHT, THUMB_MAX_WIDTH, UNLINK_RETRY_MS,
  normalizeSelection, cropRect, fitLongEdge, fitThumb, createSnip,
} = require("../src/nyx-snip");

test("constants match the plan", () => {
  assert.equal(MIN_SELECTION_DIP, 8);
  assert.equal(MAX_LONG_EDGE, 2000);
  assert.equal(CLAUDE_LONG_EDGE, 1568);
  assert.equal(MAX_CLAUDE_IMAGE_BYTES, 4_500_000);
  assert.equal(SNIP_TIMEOUT_MS, 60000);
  assert.equal(CAPTURE_TIMEOUT_MS, 10000);
  assert.equal(HIDE_SETTLE_MS, 120);
  assert.equal(THUMB_HEIGHT, 48);
  assert.equal(THUMB_MAX_WIDTH, 256);
});

test("normalizeSelection orders the corners whichever way the drag went", () => {
  const cases = [
    [{ x: 10, y: 20 }, { x: 110, y: 80 }, { x: 10, y: 20, width: 100, height: 60 }],
    [{ x: 110, y: 80 }, { x: 10, y: 20 }, { x: 10, y: 20, width: 100, height: 60 }],
    [{ x: 110, y: 20 }, { x: 10, y: 80 }, { x: 10, y: 20, width: 100, height: 60 }],
    [{ x: 5, y: 5 }, { x: 5, y: 5 }, { x: 5, y: 5, width: 0, height: 0 }],
  ];
  for (const [a, b, want] of cases) assert.deepEqual(normalizeSelection(a, b), want);
});

test("cropRect scales points to pixels, rounds edges and clamps inside the image", () => {
  const cases = [
    // scale 1: unchanged
    [{ x: 10, y: 20, width: 100, height: 60 }, 1, { width: 1920, height: 1080 }, { x: 10, y: 20, width: 100, height: 60 }],
    // scale 1.5: edges round on their own, so width comes from the rounded edges
    [{ x: 1, y: 1, width: 3, height: 3 }, 1.5, { width: 2880, height: 1620 }, { x: 2, y: 2, width: 4, height: 4 }],
    [{ x: 100, y: 50, width: 200, height: 100 }, 1.5, { width: 2880, height: 1620 }, { x: 150, y: 75, width: 300, height: 150 }],
    // scale 2
    [{ x: 10, y: 20, width: 100, height: 60 }, 2, { width: 3840, height: 2160 }, { x: 20, y: 40, width: 200, height: 120 }],
    // clamped at the right and bottom edge
    [{ x: 1900, y: 1000, width: 100, height: 200 }, 1, { width: 1920, height: 1080 }, { x: 1900, y: 1000, width: 20, height: 80 }],
    // clamped at the left and top edge
    [{ x: -10, y: -5, width: 50, height: 50 }, 1, { width: 1920, height: 1080 }, { x: 0, y: 0, width: 40, height: 45 }],
    // fully outside: empty
    [{ x: 3000, y: 10, width: 50, height: 50 }, 1, { width: 1920, height: 1080 }, { x: 1920, y: 10, width: 0, height: 50 }],
  ];
  for (const [sel, scale, size, want] of cases) assert.deepEqual(cropRect(sel, scale, size), want, JSON.stringify([sel, scale]));
});

test("cropRect takes display-relative points, so a display at (-1920, -200) needs no origin offset", () => {
  // The overlay reports the rect relative to its own display; the frame is that display's own capture.
  assert.deepEqual(cropRect({ x: 100, y: 50, width: 200, height: 100 }, 1.5, { width: 2880, height: 1620 }),
    { x: 150, y: 75, width: 300, height: 150 });
});

test("cropRect takes a scale per axis, for a frame that is not exactly the display size times its factor", () => {
  assert.deepEqual(cropRect({ x: 0, y: 1000, width: 2560, height: 441 }, { x: 1, y: 1442 / 1441 }, { width: 2560, height: 1442 }),
    { x: 0, y: 1001, width: 2560, height: 441 });
  // A number still means the same scale on both axes.
  assert.deepEqual(cropRect({ x: 10, y: 20, width: 100, height: 60 }, 2, { width: 3840, height: 2160 }),
    cropRect({ x: 10, y: 20, width: 100, height: 60 }, { x: 2, y: 2 }, { width: 3840, height: 2160 }));
});

test("fitLongEdge leaves small sizes alone and scales large ones to the cap", () => {
  assert.deepEqual(fitLongEdge({ width: 800, height: 600 }, 2000), { width: 800, height: 600 });
  assert.deepEqual(fitLongEdge({ width: 2000, height: 10 }, 2000), { width: 2000, height: 10 });
  assert.deepEqual(fitLongEdge({ width: 4000, height: 1000 }, 2000), { width: 2000, height: 500 });
  assert.deepEqual(fitLongEdge({ width: 1000, height: 3000 }, 2000), { width: 667, height: 2000 });
  assert.deepEqual(fitLongEdge({ width: 9000, height: 1 }, 2000), { width: 2000, height: 1 });
});

test("fitThumb fits inside 256x48 and keeps the aspect", () => {
  assert.deepEqual(fitThumb({ width: 100, height: 60 }), { width: 80, height: 48 });
  assert.deepEqual(fitThumb({ width: 2000, height: 400 }), { width: 240, height: 48 });
  assert.deepEqual(fitThumb({ width: 2000, height: 16 }), { width: 256, height: 2 });
  assert.deepEqual(fitThumb({ width: 2000, height: 1 }), { width: 256, height: 1 });
  assert.deepEqual(fitThumb({ width: 16, height: 2000 }), { width: 1, height: 48 });
});

// ---- run() with fakes ------------------------------------------------------------------------

class FakeImage {
  constructor(width, height, log, label = "frame") {
    this.width = width; this.height = height; this.log = log; this.label = label;
  }
  getSize() { return { width: this.width, height: this.height }; }
  crop(rect) { this.log.push(["crop", this.label, { ...rect }]); return new FakeImage(rect.width, rect.height, this.log, "crop"); }
  resize(opts) {
    this.log.push(["resize", this.label, { ...opts }]);
    const width = opts.width || Math.round(this.width * opts.height / this.height);
    const height = opts.height || Math.round(this.height * opts.width / this.width);
    // The thumbnail is the only resize that lands inside the 256x48 box; the 2000 px cap never does.
    return new FakeImage(width, height, this.log, width <= THUMB_MAX_WIDTH && height <= THUMB_HEIGHT ? "thumb" : "resized");
  }
  toPNG() { return Buffer.from(`png:${this.width}x${this.height}`); }
  toDataURL() { return `data:image/png;base64,${this.label}:${this.width}x${this.height}`; }
}

class FakeWin {
  constructor(name, log, { visible = true, opacity = 1, throwOnRestore = false } = {}) {
    this.name = name; this.log = log; this.visible = visible; this.opacity = opacity; this.throwOnRestore = throwOnRestore;
  }
  isVisible() { return this.visible; }
  getOpacity() { return this.opacity; }
  setOpacity(n) {
    if (n !== 0 && this.throwOnRestore) throw new Error("window is gone");
    this.opacity = n; this.log.push(["opacity", this.name, n]);
  }
}

const primary = { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 };
const left = { id: 2, bounds: { x: -1920, y: -200, width: 1920, height: 1080 }, scaleFactor: 1.5 };

function setup(over = {}) {
  const log = [];
  const files = new Map();
  let unlinkFails = over.unlinkFails || 0;
  const wins = over.wins || [new FakeWin("chat", log), new FakeWin("pet", log, { opacity: 0.8 })];
  let selections = 0;
  const deps = {
    listWindows: () => wins,
    displays: () => over.displays || [primary],
    captureDisplay: over.captureDisplay || (async (display) => {
      log.push(["capture", display.id]);
      return new FakeImage(Math.round(display.bounds.width * display.scaleFactor), Math.round(display.bounds.height * display.scaleFactor), log, `frame${display.id}`);
    }),
    selectRegion: async (frames) => {
      selections += 1;
      log.push(["select", frames.map(f => f.display.id)]);
      if (over.onSelect) await over.onSelect(frames);
      return "selection" in over ? over.selection : { displayId: 1, rect: { x: 10, y: 20, width: 100, height: 60 } };
    },
    ocr: over.ocr || (async (file) => { log.push(["ocr", file, files.has(file)]); return "Build failed\nexit 1"; }),
    fs: {
      writeFile: async (file, data) => { files.set(file, data); log.push(["write", file]); },
      unlink: async (file) => {
        if (unlinkFails > 0) {
          unlinkFails -= 1;
          log.push(["unlink-failed", file]);
          throw Object.assign(new Error("unlink failed"), { code: over.unlinkCode || "EBUSY" });
        }
        files.delete(file);
        log.push(["unlink", file]);
      },
    },
    tmpPath: () => "C:/tmp/nyx-snip-abc.png",
    delay: async (ms) => { log.push(["delay", ms]); },
  };
  if (over.shouldHide) deps.shouldHide = over.shouldHide;
  if (over.setTimeoutFn) deps.setTimeoutFn = over.setTimeoutFn;
  if (over.clearTimeoutFn) deps.clearTimeoutFn = over.clearTimeoutFn;
  const snip = createSnip(deps);
  return { snip, log, files, wins, selections: () => selections };
}

test("happy path returns text, thumb and a PNG for Claude capped at 1568 px, read from the 2000 px copy", async () => {
  const big = { id: 1, bounds: { x: 0, y: 0, width: 3000, height: 2000 }, scaleFactor: 2 };
  const t = setup({ displays: [big], selection: { displayId: 1, rect: { x: 0, y: 0, width: 2500, height: 500 } } });
  const out = await t.snip.run();
  assert.equal(out.ok, true);
  assert.equal(out.text, "Build failed\nexit 1");
  // 2500x500 points at scale 2 = 5000x1000 px, capped to 2000x400 for the text reader and to 1568x314 for Claude
  assert.deepEqual(t.log.find(e => e[0] === "crop"), ["crop", "frame1", { x: 0, y: 0, width: 5000, height: 1000 }]);
  assert.deepEqual(out.image, {
    mediaType: "image/png",
    data: Buffer.from("png:1568x314").toString("base64"),
    width: 1568,
    height: 314,
  });
  assert.equal(t.files.size, 0, "the OCR temp file is gone");
  assert.ok(t.log.some(e => e[0] === "write"), "the OCR still read a file");
  assert.equal(out.thumb, "data:image/png;base64,thumb:240x48");
});

test("a very wide crop gets a thumbnail inside 256x48, not a 6000 px one", async () => {
  const wide = { id: 1, bounds: { x: 0, y: 0, width: 3000, height: 2000 }, scaleFactor: 1 };
  const t = setup({ displays: [wide], selection: { displayId: 1, rect: { x: 0, y: 0, width: 2000, height: 16 } } });
  const out = await t.snip.run();
  assert.equal(out.ok, true);
  assert.deepEqual([out.image.width, out.image.height], [1568, 13]);
  assert.equal(out.thumb, "data:image/png;base64,thumb:256x2");
});

class HeavyImage extends FakeImage {
  crop(rect) { return new HeavyImage(rect.width, rect.height, this.log, "crop"); }
  resize(opts) {
    const width = opts.width || Math.round(this.width * opts.height / this.height);
    const height = opts.height || Math.round(this.height * opts.width / this.width);
    return new HeavyImage(width, height, this.log, "resized");
  }
  // A busy screen: a PNG too big for the Claude API's 5 MB limit, a JPEG of the same picture far smaller.
  toPNG() { return Buffer.alloc(MAX_CLAUDE_IMAGE_BYTES + 1); }
  toJPEG(quality) { this.log.push(["jpeg", this.width, this.height, quality]); return Buffer.from(`jpeg:${this.width}x${this.height}`); }
}

test("a PNG over the Claude limit is sent as a JPEG instead", async () => {
  const t = setup({ captureDisplay: async (display) => new HeavyImage(display.bounds.width, display.bounds.height, [], "frame") });
  const out = await t.snip.run();
  assert.equal(out.ok, true);
  assert.deepEqual(out.image, { mediaType: "image/jpeg", data: Buffer.from("jpeg:100x60").toString("base64"), width: 100, height: 60 });
});

test("a PNG within the Claude limit stays a PNG", async () => {
  const t = setup();
  const out = await t.snip.run();
  assert.equal(out.image.mediaType, "image/png");
});

test("a small crop is not resized before encoding", async () => {
  const t = setup();
  const out = await t.snip.run();
  assert.deepEqual([out.image.width, out.image.height], [100, 60]);
  // Only the thumbnail is resized: nothing larger than its box.
  assert.equal(t.log.filter(e => e[0] === "resize" && Math.max(e[2].width, e[2].height) > THUMB_MAX_WIDTH).length, 0);
});

test("the crop uses the chosen display's frame and scale, also at a negative origin", async () => {
  const t = setup({ displays: [primary, left], selection: { displayId: 2, rect: { x: 100, y: 50, width: 200, height: 100 } } });
  const out = await t.snip.run();
  assert.equal(out.ok, true);
  assert.deepEqual(t.log.filter(e => e[0] === "capture"), [["capture", 1], ["capture", 2]]);
  assert.deepEqual(t.log.find(e => e[0] === "crop"), ["crop", "frame2", { x: 150, y: 75, width: 300, height: 150 }]);
  assert.deepEqual([out.image.width, out.image.height], [300, 150]);
});

// The overlay stretches the frame over the display's bounds, so a point in the selection lands on the
// frame's own pixel at (point x frame width / bounds width), whatever scaleFactor says.
test("the crop scales each axis by the frame's own size over the display's bounds", async () => {
  // The 150% scale case from the smoke: the frame comes out 2560x1442 for bounds of 2560x1441.
  const odd = { id: 1, bounds: { x: 0, y: 0, width: 2560, height: 1441 }, scaleFactor: 1 };
  const frameLog = [];
  const t = setup({ displays: [odd], captureDisplay: async () => new FakeImage(2560, 1442, frameLog, "frame1"), selection: { displayId: 1, rect: { x: 0, y: 1000, width: 2560, height: 441 } } });
  const out = await t.snip.run();
  assert.equal(out.ok, true);
  // The bottom edge of the display (y 1441) is the bottom edge of the frame (y 1442), not a pixel above it.
  assert.deepEqual(frameLog.find(e => e[0] === "crop"), ["crop", "frame1", { x: 0, y: 1001, width: 2560, height: 441 }]);
});

test("a frame smaller than bounds x scaleFactor is cropped at the scale it really has", async () => {
  // The display says 150% but the capture came back at 1x: the selection maps one to one.
  const scaled = { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, scaleFactor: 1.5 };
  const frameLog = [];
  const t = setup({ displays: [scaled], captureDisplay: async () => new FakeImage(1920, 1080, frameLog, "frame1"), selection: { displayId: 1, rect: { x: 100, y: 50, width: 200, height: 100 } } });
  const out = await t.snip.run();
  assert.equal(out.ok, true);
  assert.deepEqual(frameLog.find(e => e[0] === "crop"), ["crop", "frame1", { x: 100, y: 50, width: 200, height: 100 }]);
  assert.deepEqual([out.image.width, out.image.height], [200, 100]);
});

test("windows are hidden before the first capture and restored after, in order", async () => {
  const t = setup();
  await t.snip.run();
  const steps = t.log.filter(e => ["opacity", "delay", "capture", "select"].includes(e[0]));
  assert.deepEqual(steps.slice(0, 5), [
    ["opacity", "chat", 0], ["opacity", "pet", 0], ["delay", HIDE_SETTLE_MS], ["capture", 1], ["select", [1]],
  ]);
  assert.deepEqual(steps.slice(5), [["opacity", "chat", 1], ["opacity", "pet", 0.8]]);
  assert.equal(t.wins[0].opacity, 1);
  assert.equal(t.wins[1].opacity, 0.8);
});

test("windows stay hidden while the region is being selected", async () => {
  let during;
  const t = setup({ onSelect: () => { during = t.wins.map(w => w.opacity); } });
  await t.snip.run();
  assert.deepEqual(during, [0, 0]);
});

test("invisible windows and windows shouldHide rejects are left alone", async () => {
  const log = [];
  const wins = [new FakeWin("chat", log), new FakeWin("hidden", log, { visible: false }), new FakeWin("fixture", log)];
  const t = setup({ wins, shouldHide: (win) => win.name !== "fixture" });
  t.log.push(...log);
  await t.snip.run();
  const touched = [...new Set(t.log.concat(log).filter(e => e[0] === "opacity").map(e => e[1]))];
  assert.deepEqual(touched, ["chat"]);
});

test("a window that throws on restore does not stop the others", async () => {
  const log = [];
  const wins = [new FakeWin("gone", log, { throwOnRestore: true }), new FakeWin("pet", log, { opacity: 0.8 })];
  const t = setup({ wins });
  const out = await t.snip.run();
  assert.equal(out.ok, true);
  assert.equal(wins[1].opacity, 0.8);
});

test("the temp file is written then deleted on success", async () => {
  const t = setup();
  await t.snip.run();
  const fileSteps = t.log.filter(e => ["write", "ocr", "unlink"].includes(e[0]));
  assert.deepEqual(fileSteps, [
    ["write", "C:/tmp/nyx-snip-abc.png"],
    ["ocr", "C:/tmp/nyx-snip-abc.png", true],
    ["unlink", "C:/tmp/nyx-snip-abc.png"],
  ]);
  assert.equal(t.files.size, 0);
});

test("an unlink that fails is retried once after a short delay, and the file is gone", async () => {
  const t = setup({ unlinkFails: 1 });
  const out = await t.snip.run();
  assert.equal(out.ok, true);
  const steps = t.log.filter(e => ["unlink-failed", "unlink", "delay"].includes(e[0]));
  assert.deepEqual(steps, [["delay", HIDE_SETTLE_MS], ["unlink-failed", "C:/tmp/nyx-snip-abc.png"], ["delay", UNLINK_RETRY_MS], ["unlink", "C:/tmp/nyx-snip-abc.png"]]);
  assert.equal(t.files.size, 0);
});

test("an unlink that keeps failing is tried twice, then given up on without changing the result", async () => {
  const t = setup({ unlinkFails: 5 });
  const out = await t.snip.run();
  assert.equal(out.ok, true);
  assert.equal(out.text, "Build failed\nexit 1");
  assert.equal(t.log.filter(e => e[0] === "unlink-failed").length, 2);
  assert.equal(t.log.filter(e => e[0] === "unlink").length, 0);
  // The next snip still runs.
  assert.equal((await t.snip.run()).ok, true);
});

test("a temp file that is already gone is not retried", async () => {
  const t = setup({ unlinkFails: 1, unlinkCode: "ENOENT" });
  await t.snip.run();
  assert.equal(t.log.filter(e => e[0] === "unlink-failed").length, 1);
  assert.deepEqual(t.log.filter(e => e[0] === "delay"), [["delay", HIDE_SETTLE_MS]]);
});

test("a second run while one is active returns busy and calls selectRegion once", async () => {
  let release;
  const gate = new Promise(r => { release = r; });
  const t = setup({ onSelect: () => gate });
  const first = t.snip.run();
  await new Promise(r => setImmediate(r));
  const second = await t.snip.run();
  assert.deepEqual(second, { ok: false, reason: "busy" });
  // the refused run must not restore the first run's windows
  assert.deepEqual(t.wins.map(w => w.opacity), [0, 0]);
  release();
  assert.equal((await first).ok, true);
  assert.equal(t.selections(), 1);
});

test("selectRegion null returns cancelled and writes nothing", async () => {
  const t = setup({ selection: null });
  assert.deepEqual(await t.snip.run(), { ok: false, reason: "cancelled" });
  assert.equal(t.log.filter(e => e[0] === "write" || e[0] === "ocr").length, 0);
  assert.deepEqual(t.wins.map(w => w.opacity), [1, 0.8]);
});

test("a selection under 8x8 returns cancelled", async () => {
  for (const rect of [{ x: 0, y: 0, width: 7, height: 100 }, { x: 0, y: 0, width: 100, height: 7.9 }]) {
    const t = setup({ selection: { displayId: 1, rect } });
    assert.deepEqual(await t.snip.run(), { ok: false, reason: "cancelled" });
    assert.equal(t.log.filter(e => e[0] === "write").length, 0);
  }
});

test("a selection on an unknown display returns cancelled", async () => {
  const t = setup({ selection: { displayId: 9, rect: { x: 0, y: 0, width: 100, height: 100 } } });
  assert.deepEqual(await t.snip.run(), { ok: false, reason: "cancelled" });
});

test("blank OCR returns no-text and the temp file is deleted", async () => {
  const t = setup({ ocr: async () => "  \r\n " });
  assert.deepEqual(await t.snip.run(), { ok: false, reason: "no-text" });
  assert.equal(t.files.size, 0);
  assert.ok(t.log.some(e => e[0] === "unlink"));
});

test("OCR throwing returns error with the message and the temp file is deleted", async () => {
  const t = setup({ ocr: async () => { throw new Error("No OCR language is installed"); } });
  assert.deepEqual(await t.snip.run(), { ok: false, reason: "error", message: "No OCR language is installed" });
  assert.equal(t.files.size, 0);
  assert.deepEqual(t.wins.map(w => w.opacity), [1, 0.8]);
});

test("captureDisplay rejecting returns error and restores windows", async () => {
  const t = setup({ captureDisplay: async () => { throw new Error("capture failed"); } });
  assert.deepEqual(await t.snip.run(), { ok: false, reason: "error", message: "capture failed" });
  assert.deepEqual(t.wins.map(w => w.opacity), [1, 0.8]);
  assert.equal(t.selections(), 0);
});

function fakeTimers() {
  const timers = [];
  return {
    timers,
    setTimeoutFn: (fn, ms) => { const timer = { fn, ms, live: true }; timers.push(timer); return timer; },
    clearTimeoutFn: (timer) => { if (timer) timer.live = false; },
  };
}

const tick = () => new Promise(r => setImmediate(r));

test("a capture that never settles times out, restores the windows and frees the next run", async () => {
  const clock = fakeTimers();
  let hang = true;
  const t = setup({
    ...clock,
    captureDisplay: async () => (hang ? new Promise(() => {}) : new FakeImage(1920, 1080, [], "frame1")),
  });
  const pending = t.snip.run();
  await tick();
  assert.deepEqual(t.wins.map(w => w.opacity), [0, 0]);
  assert.equal(clock.timers.length, 1);
  assert.equal(clock.timers[0].ms, CAPTURE_TIMEOUT_MS);
  clock.timers[0].fn();
  assert.deepEqual(await pending, { ok: false, reason: "error", message: "Screen capture timed out." });
  assert.deepEqual(t.wins.map(w => w.opacity), [1, 0.8]);
  assert.equal(t.selections(), 0);
  hang = false;
  assert.equal((await t.snip.run()).ok, true);
});

test("a capture that settles after the timeout is ignored: no overlay and no further capture", async () => {
  for (const mode of ["resolve", "reject"]) {
    const clock = fakeTimers();
    const captured = [];
    let settleLate;
    const t = setup({
      ...clock,
      displays: [primary, left],
      captureDisplay: (display) => {
        captured.push(display.id);
        return new Promise((resolve, reject) => {
          settleLate = () => (mode === "resolve" ? resolve(new FakeImage(1920, 1080, [], "late")) : reject(new Error("too late")));
        });
      },
    });
    const pending = t.snip.run();
    await tick();
    clock.timers[0].fn();
    assert.equal((await pending).message, "Screen capture timed out.");
    settleLate();
    await tick();
    assert.equal(t.selections(), 0, mode);
    assert.deepEqual(captured, [1], mode);
    assert.deepEqual(t.wins.map(w => w.opacity), [1, 0.8], mode);
  }
});

test("a capture that settles in time clears its timer", async () => {
  const clock = fakeTimers();
  const t = setup(clock);
  assert.equal((await t.snip.run()).ok, true);
  assert.equal(clock.timers.length, 1);
  assert.equal(clock.timers[0].live, false);
});

test("after any outcome run() works again", async () => {
  let mode = "throw";
  const t = setup({
    ocr: async () => {
      if (mode === "throw") throw new Error("boom");
      if (mode === "blank") return "";
      return "ok";
    },
  });
  assert.equal((await t.snip.run()).reason, "error");
  mode = "blank";
  assert.equal((await t.snip.run()).reason, "no-text");
  mode = "text";
  assert.equal((await t.snip.run()).ok, true);
  assert.equal((await t.snip.run()).ok, true);
});
