"use strict";

// The files of the presences (src/nyx-presence.js, src/nyx-presences): for each, a picture of every stage and its theme.json.
// The pictures are drawn by the engine itself, so this runs in Electron, in a window nobody sees:
//
//   node node_modules/electron/cli.js scripts/build-presence-pets.cjs --write [--pet vigil]
//   ... --sheet out.png --pet vigil [--bg dark|light|half] [--size 180] [--cols 9] [--stages idle,walk]   every stage side by side
//   ... --strip out.png --pet vigil --stage double [--seconds 2] [--frames 12] [--bg half] [--size 220]   one stage over time
//   ... --flow out.png --pet vigil --from idle --to error                                                one stage becoming another
//   ... --speed --pet vigil [--size 480]                                                                  milliseconds a frame takes
//
// Run it with ELECTRON_RUN_AS_NODE unset.

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = path.join(__dirname, "..");
const THEMES = path.join(ROOT, "themes");
const DEFS = path.join(ROOT, "src", "nyx-presences");
const ORDER = ["vigil", "quorum", "choir", "null", "shroud", "ichor", "thorn", "maw", "helio", "tempest", "tide", "refrain", "medusa", "rime", "relief"];
const { STAGES, LOOKS } = require("../src/nyx-presence");
const STILL_PX = 256;

const text = (file) => fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
const available = () => ORDER.filter((id) => fs.existsSync(path.join(DEFS, id + ".js")));
const load = (id) => require(path.join(DEFS, id + ".js"));

// What a set of pictures was drawn from; each file carries it, so a test can tell when they are out of date.
function stampOf(id) {
  return crypto.createHash("sha256").update(text(path.join(ROOT, "src", "nyx-presence.js")) + text(path.join(DEFS, id + ".js"))).digest("hex").slice(0, 16);
}

function pictureSvg(id, dataUrl) {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" data-drawn-from="' + stampOf(id) + '">\n<image id="still" width="200" height="200" href="' + dataUrl + '"/>\n</svg>\n';
}

function themeFor(id) {
  const def = load(id);
  const f = (stage) => id + "-" + stage + ".svg";
  const one = (stage) => [f(stage)];
  const [x, y, w, h] = def.box || [38, 50, 124, 134];
  const mini = STAGES.filter((s) => s.startsWith("mini-"));
  const theme = {
    schemaVersion: 1,
    name: def.name,
    author: "Nyx",
    version: "1.0.0",
    description: def.description,
    preview: f("idle"),
    viewBox: { x: 0, y: 0, width: 200, height: 200 },
    layout: { contentBox: { x, y, width: w, height: h } },
    eyeTracking: { enabled: false, states: [] },
    rendering: { svgChannel: "object", presence: id, presenceStages: Object.fromEntries(STAGES.map((s) => [f(s), s])) },
    states: {
      idle: one("idle"), thinking: one("think"), working: one("work-1"), juggling: one("juggle"), sweeping: one("sweep"), carrying: one("carry"),
      notification: one("notification"), attention: one("attention"), error: one("error"),
      yawning: one("yawn"), dozing: one("doze"), collapsing: one("collapse"), sleeping: one("sleep"), waking: one("wake"), roam: one("roam"),
    },
    sleepSequence: { mode: "full" },
    timings: { yawnDuration: 3000, collapseDuration: 1500, wakeDuration: 1700 },
    idleAnimations: [{ file: f("flourish"), duration: 6000 }, { file: f("survey"), duration: 6500 }, { file: f("settle"), duration: 7000 }],
    workingTiers: [{ minSessions: 3, file: f("work-3") }, { minSessions: 2, file: f("work-2") }, { minSessions: 1, file: f("work-1") }],
    jugglingTiers: [{ minSessions: 2, file: f("juggle-2") }, { minSessions: 1, file: f("juggle") }],
    hitBoxes: { default: { x, y, w, h }, sleeping: { x, y: y + 34, w, h: h - 34 }, wide: { x: x - 12, y, w: w + 24, h } },
    wideHitboxFiles: [f("attention"), f("notification"), f("annoyed"), f("double")],
    sleepingHitboxFiles: [f("sleep"), f("collapse")],
    reactions: {
      drag: { file: f("drag") },
      clickLeft: { file: f("poke-left"), duration: 1500 },
      clickRight: { file: f("poke-right"), duration: 1500 },
      annoyed: { file: f("annoyed"), duration: 2200 },
      double: { files: [f("double")], duration: 1900 },
    },
    miniMode: {
      supported: true, flipAssets: true, offsetRatio: 0.45,
      states: Object.fromEntries(mini.map((s) => [s, one(s)])),
      timings: { minDisplay: { "mini-alert": 4000, "mini-happy": 4000, "mini-peek": 1500 }, autoReturn: { "mini-alert": 4000, "mini-happy": 4000, "mini-peek": 1500 } },
    },
    moods: {
      idle: f("idle"), reminder: f("notification"), success: f("attention"), error: f("error"), confused: f("confused"), listening: f("listen"),
      thinking: f("think"), reading: f("read"), sleeping: f("sleep"), remembering: f("remember"), speaking: f("speak"),
    },
    movement: {
      walk: { file: f("walk") }, run: { file: f("run") }, jump: { file: f("jump"), duration: 840 }, fall: { file: f("fall") },
      wave: { file: f("wave"), duration: 2200 }, perch: { file: f("perch") },
      look: Object.fromEntries(Object.keys(LOOKS).map((dir) => [dir, f("look-" + dir)])),
    },
    objectScale: { widthRatio: 0.7733, heightRatio: 0.7733, offsetX: 0.1133, offsetY: 0, objBottom: -0.0119, imgBottom: -0.0119 },
  };
  return JSON.stringify(theme, null, 2) + "\n";
}

module.exports = { themeFor, stampOf, available, load, ORDER };

// ---- Below runs in Electron only ----

// In the page: draws stages with the engine. How the window moves while a stage is drawn: px a second at 1.4 px a unit.
function pageTools() {
  const P = globalThis.NyxPresence;
  const MOVES = {
    walk: (t) => [90 * t, 0], roam: (t) => [90 * t, 0], run: (t) => [260 * t, 0], "mini-crabwalk": (t) => [-70 * t, 0],
    jump: (t) => [150 * t, -420 * t + 500 * t * t], fall: (t) => [0, 700 * t * t], drag: (t) => [260 * Math.sin(t * 3), 60 * Math.sin(t * 2)],
  };
  const drawings = {};
  async function drawing(id) {
    if (drawings[id]) return drawings[id];
    const canvas = document.createElement("canvas");
    const began = performance.now();
    await new Promise((resolve, reject) => {
      const made = P.createDrawing(canvas, globalThis.NyxPresences[id], { failOnSlow: false, onReady: resolve, onLost: () => reject(new Error("the shaders of " + id + " do not build, see above")) });
      if (!made) reject(new Error("no WebGL 2"));
      drawings[id] = { canvas, made };
    });
    drawings[id].builtMs = Math.round(performance.now() - began);
    return drawings[id];
  }
  function mindOf(id, stage) {
    const mind = P.createMind(globalThis.NyxPresences[id], { stage, random: () => 0.6 });
    return mind;
  }
  // Runs the mind on for seconds, moving as the stage does.
  function run(mind, stage, from, seconds, pointer) {
    const move = MOVES[stage] || (() => [0, 0]);
    let s = null;
    const n = Math.max(1, Math.round(seconds * 60));
    for (let i = 1; i <= n; i++) {
      if (pointer) mind.setPointer(pointer);
      const [x, y] = move(from + i / 60);
      s = mind.update(1 / 60, { x, y, scale: 1.4 });
    }
    return s;
  }
  function backdrop(ctx, x, y, size, bg) {
    ctx.fillStyle = bg === "light" ? "#f3f5f8" : "#10141c";
    ctx.fillRect(x, y, size, size);
    if (bg === "half") { ctx.fillStyle = "#f3f5f8"; ctx.fillRect(x + size / 2, y, size / 2, size); }
  }
  async function shot(id, s, size, ctx, x, y) {
    const d = await drawing(id);
    d.made.draw(s, P.drawSize(size, 1, 1));
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(d.canvas, x, y, size, size);
  }
  // In mini mode the right 45 % of the window is off the screen.
  const offScreen = (ctx, stage, x, y, size) => { if (stage.startsWith("mini-")) { ctx.fillStyle = "rgba(120,40,160,.55)"; ctx.fillRect(x + size * 0.565, y, size * 0.435, size); } };
  const stillAt = (def, stage) => (def.still && def.still[stage]) || 2.4;
  const label = (ctx, words, x, y) => { ctx.font = "11px Segoe UI"; ctx.fillStyle = "#7f8a9c"; ctx.fillText(words, x, y); };

  return {
    // Two seconds of idle first, so a stage is seen the way it is come to.
    async still(id, stage, size) {
      const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
      await shot(id, run(mindOf(id, stage), stage, 0, stillAt(globalThis.NyxPresences[id], stage)), size, canvas.getContext("2d"), 0, 0);
      return canvas.toDataURL("image/webp", 0.8);
    },
    async sheet(id, stages, size, cols, bg) {
      const rows = Math.ceil(stages.length / cols);
      const canvas = Object.assign(document.createElement("canvas"), { width: cols * size, height: rows * (size + 16) });
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#05070a";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < stages.length; i++) {
        const x = (i % cols) * size;
        const y = Math.floor(i / cols) * (size + 16);
        backdrop(ctx, x, y, size, bg);
        await shot(id, run(mindOf(id, stages[i]), stages[i], 0, stillAt(globalThis.NyxPresences[id], stages[i])), size, ctx, x, y);
        offScreen(ctx, stages[i], x, y, size);
        label(ctx, stages[i], x + 4, y + size + 12);
      }
      return canvas.toDataURL("image/png");
    },
    async strip(id, stage, seconds, frames, size, bg, from) {
      const cols = Math.min(frames, 6);
      const rows = Math.ceil(frames / cols);
      const canvas = Object.assign(document.createElement("canvas"), { width: cols * size, height: rows * (size + 16) });
      const ctx = canvas.getContext("2d");
      const mind = mindOf(id, from || "idle");
      run(mind, from || "idle", 0, 2);
      mind.setStage(stage);
      let t = 0;
      for (let i = 0; i < frames; i++) {
        const x = (i % cols) * size;
        const y = Math.floor(i / cols) * (size + 16);
        const s = run(mind, stage, t, seconds / frames);
        t += seconds / frames;
        backdrop(ctx, x, y, size, bg);
        await shot(id, s, size, ctx, x, y);
        offScreen(ctx, stage, x, y, size);
        label(ctx, stage + " " + t.toFixed(2) + " s", x + 4, y + size + 12);
      }
      return canvas.toDataURL("image/png");
    },
    async speed(id, size, stages) {
      const d = await drawing(id);
      const out = { builtMs: d.builtMs, drawnAt: P.drawSize(size, 1, 1) };
      for (const stage of stages) {
        const mind = mindOf(id, stage);
        const s = run(mind, stage, 0, 1);
        const pixel = new Uint8Array(4);
        const n = 40;
        for (let i = 0; i < 5; i++) d.made.draw(s, out.drawnAt);
        d.made.gl.readPixels(0, 0, 1, 1, d.made.gl.RGBA, d.made.gl.UNSIGNED_BYTE, pixel);
        const began = performance.now();
        for (let i = 0; i < n; i++) { d.made.draw(s, out.drawnAt); d.made.gl.readPixels(0, 0, 1, 1, d.made.gl.RGBA, d.made.gl.UNSIGNED_BYTE, pixel); }
        out[stage] = Math.round(((performance.now() - began) / n) * 100) / 100;
      }
      return out;
    },
  };
}

async function main() {
  const { app, BrowserWindow } = require("electron");
  process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = "1";
  const os = require("node:os");
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-presence-"));
  app.setPath("userData", temp);
  const flag = (name, otherwise) => { const i = process.argv.indexOf("--" + name); return i < 0 ? otherwise : (process.argv[i + 1] || "").startsWith("--") || !process.argv[i + 1] ? true : process.argv[i + 1]; };
  await app.whenReady();
  const pets = typeof flag("pet") === "string" ? flag("pet").split(",") : available();
  const page = path.join(temp, "page.html");
  const src = (file) => '<script src="' + require("node:url").pathToFileURL(path.join(ROOT, "src", file)).href + '"></script>';
  fs.writeFileSync(page, "<!doctype html><meta charset=utf-8>" + src("nyx-presence.js") + pets.map((id) => src("nyx-presences/" + id + ".js")).join(""));
  const win = new BrowserWindow({ show: false, width: 400, height: 300, webPreferences: { backgroundThrottling: false } });
  let failed = false;
  win.webContents.on("console-message", (event) => { if (event.level === "error" || event.level === "warning") { failed = failed || event.level === "error"; console.error("page: " + event.message); } });
  await win.loadFile(page);
  await win.webContents.executeJavaScript("globalThis.T = (" + pageTools.toString() + ")(); 1");
  const ask = (method, ...args) => win.webContents.executeJavaScript("T." + method + "(" + args.map((a) => JSON.stringify(a === undefined ? null : a)).join(",") + ")");
  const save = (file, dataUrl) => { fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true }); fs.writeFileSync(file, Buffer.from(dataUrl.split(",")[1], "base64")); console.log("wrote " + file); };
  const bg = flag("bg", "half");
  try {
    for (const id of pets) {
      if (flag("sheet")) {
        const stages = typeof flag("stages") === "string" ? flag("stages").split(",") : STAGES;
        save(flag("sheet"), await ask("sheet", id, stages, Number(flag("size", 180)), Math.min(stages.length, Number(flag("cols", 9))), bg));
      }
      if (flag("strip")) save(flag("strip"), await ask("strip", id, flag("stage"), Number(flag("seconds", 2)), Number(flag("frames", 12)), Number(flag("size", 220)), bg, null));
      if (flag("flow")) save(flag("flow"), await ask("strip", id, flag("to"), Number(flag("seconds", 1.2)), Number(flag("frames", 12)), Number(flag("size", 220)), bg, flag("from", "idle")));
      if (flag("speed")) console.log(id, JSON.stringify(await ask("speed", id, Number(flag("size", 480)), STAGES)));
      if (flag("write")) {
        const dir = path.join(THEMES, id, "assets");
        fs.mkdirSync(dir, { recursive: true });
        let bytes = 0;
        for (const stage of STAGES) {
          const svg = pictureSvg(id, await ask("still", id, stage, STILL_PX));
          bytes += svg.length;
          fs.writeFileSync(path.join(dir, id + "-" + stage + ".svg"), svg);
        }
        fs.writeFileSync(path.join(THEMES, id, "theme.json"), themeFor(id));
        console.log(id + ": " + STAGES.length + " stages, " + Math.round(bytes / 1024) + " KB");
      }
    }
  } catch (err) {
    failed = true;
    console.error(String((err && err.message) || err));
  }
  app.exit(failed ? 1 : 0);
}

if (process.versions.electron && !process.env.ELECTRON_RUN_AS_NODE && process.type === "browser") main();
