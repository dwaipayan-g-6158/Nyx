"use strict";

// The jointed pet (src/nyx-pet-rig.js, themes/pip): feet that hold the ground, poses that flow, and a complete theme.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const rig = require("../src/nyx-pet-rig");
const skins = require("../src/nyx-pet-skins");
const { themeFor } = require("../scripts/build-rig-pets.cjs");
const { createFxController } = require("../src/nyx-pet-fx");
const themeLoader = require("../src/theme-loader");
const { listThemesWithMetadata } = require("../src/theme-metadata");
const { normalizeRendering } = require("../src/theme-schema");

const THEMES = path.join(__dirname, "..", "themes");
const ALL = [["pip", undefined], ...Object.entries(skins)];
themeLoader.init(path.join(__dirname, "..", "src"));
const SCALE = 1.4;

// The window's way across the screen in pet life: up to speed, along, and down again, in whole pixels.
function ride(speed, distance = 900) {
  const ms = (distance / speed) * 1000;
  const r = Math.min(0.5, 220 / ms);
  const v = 1 / (1 - r);
  const at = (t) => (t < r ? (v * t * t) / (2 * r) : t > 1 - r ? 1 - (v * (1 - t) * (1 - t)) / (2 * r) : v * (t - r / 2));
  return Array.from({ length: Math.floor(ms / 16.67) }, (_, i) => Math.round(distance * at((i * 16.67) / ms)));
}

for (const [gait, speed, pose] of [["walk", 90, "walk"], ["trot", 150, "walk"], ["scamper", 210, "run"], ["run", 260, "run"]]) {
  for (const way of [1, -1]) {
    test(`a foot on the ground stays where it stands: ${gait}, ${way > 0 ? "right" : "left"}`, () => {
      const body = rig.createBody({ pose, random: () => 0.5 });
      const planted = [null, null];
      let steps = 0;
      for (const d of ride(speed)) {
        const x = d * way;
        const s = body.update(1 / 60, { x, y: 0, scale: SCALE });
        s.feet.forEach((foot, i) => {
          if (!foot.down || Math.abs(s.speed) < 6) { planted[i] = null; return; }
          const on = x + foot.x * SCALE;
          if (planted[i] === null) { planted[i] = on; steps++; }
          assert.ok(Math.abs(on - planted[i]) < 1, `slid ${Math.abs(on - planted[i])} px`);
          assert.ok(Math.abs(foot.x) < 45, "the leg reaches its foot");
        });
      }
      assert.ok(steps >= 10, `it walks: ${steps} steps`);
    });
  }
}

test("every change of pose flows: no joint jumps from one frame to the next", () => {
  for (const from of rig.POSE_NAMES) {
    for (const to of rig.POSE_NAMES) {
      const body = rig.createBody({ pose: from, random: () => 0.5 });
      let was = body.settle();
      body.setPose(to);
      for (let i = 0; i < 40; i++) {
        const s = body.update(1 / 60, { x: 0, y: 0, scale: SCALE });
        for (const key of ["lhx", "lhy", "rhx", "rhy", "drop", "facing", "bend", "tilt", "nod"]) {
          assert.ok(Math.abs(s[key] - was[key]) < 14, `${from} -> ${to}: ${key} moved ${s[key] - was[key]}`);
        }
        s.feet.forEach((foot, n) => assert.ok(Math.hypot(foot.x - was.feet[n].x, foot.h - was.feet[n].h) < 9, `${from} -> ${to}: foot`));
        was = s;
      }
    }
  }
});

test("wild input never breaks the drawing", () => {
  const body = rig.createBody({ pose: "hang", random: () => 0.5 });
  for (let i = 0; i < 600; i++) {
    const s = body.update(i % 7 ? 0.016 : 2, { x: Math.sin(i * 1.7) * 1400, y: Math.cos(i * 2.3) * 900, scale: SCALE });
    for (const draw of [rig.draw, ...Object.values(skins).map((skin) => skin.draw)]) {
      assert.doesNotMatch(JSON.stringify(draw(s)), /null|NaN|Infinity|undefined/);
    }
  }
});

test("the files are current, and each pose of the theme is one of them", () => {
  for (const [id, skin] of ALL) {
    const text = fs.readFileSync(path.join(THEMES, id, "theme.json"), "utf8").replace(/\r\n/g, "\n");
    if (skin) assert.strictEqual(text, themeFor(id, skin), `${id}/theme.json is stale: node scripts/build-rig-pets.cjs`);
    const theme = JSON.parse(text);
    assert.deepStrictEqual(Object.values(theme.rendering.rigPoses).sort(), [...rig.POSE_NAMES].sort());
    for (const [file, pose] of Object.entries(theme.rendering.rigPoses)) {
      assert.strictEqual(fs.readFileSync(path.join(THEMES, id, "assets", file), "utf8").replace(/\r\n/g, "\n"), rig.poseSvg(pose, skin), `${file} is stale: node scripts/build-rig-pets.cjs`);
    }
    const used = JSON.stringify({ ...theme, rendering: null }).match(/[\w-]+\.svg/g);
    for (const file of used) assert.ok(theme.rendering.rigPoses[file], file);
  }
});

test("each file is well-formed: an attribute written twice makes Chromium show an error box instead of the pet", () => {
  for (const [id, skin] of ALL) for (const pose of rig.POSE_NAMES) {
    for (const [tag] of rig.poseSvg(pose, skin).matchAll(/<[a-z][^>]*>/g)) {
      const names = [...tag.matchAll(/ ([\w-]+)="/g)].map((m) => m[1]);
      assert.strictEqual(new Set(names).size, names.length, `${id} ${pose}: ${tag}`);
    }
  }
});

test("Pip is in the list of built-in pets", () => {
  const pip = listThemesWithMetadata({ builtinThemesDir: THEMES }).find((pet) => pet.id === "pip");
  assert.ok(pip && pip.builtin && pip.previewFileUrl);
  assert.strictEqual(pip.name, "Pip");
  assert.strictEqual(themeLoader.loadTheme("pip").rendering.rigPoses["pip-walk.svg"], "walk");
});

test("every part a character moves is in its drawing, and in it once", () => {
  for (const [id, skin] of Object.entries(skins)) {
    const ids = [...skin.parts.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    assert.strictEqual(new Set(ids).size, ids.length, id);
    const moved = Object.keys(skin.draw(rig.createBody({ random: () => 0.5 }).settle()));
    // Cloudling has no limbs, Cybercat's cheeks are empty: everything else that is moved must exist.
    assert.deepStrictEqual(moved.filter((part) => !ids.includes(part)), [], id);
  }
});

test("the jointed versions are built-in pets of their own, beside the ones they are drawn after", () => {
  const listed = listThemesWithMetadata({ builtinThemesDir: THEMES });
  for (const [id, skin] of Object.entries(skins)) {
    const pet = listed.find((p) => p.id === id);
    assert.ok(pet && pet.builtin && pet.previewFileUrl, id);
    assert.strictEqual(pet.name, skin.name);
    assert.strictEqual(themeLoader.loadTheme(id).rendering.rigSkin, id);
  }
  for (const id of ["calico", "cloudling", "cybercat"]) assert.strictEqual(themeLoader.loadTheme(id).rendering.rigPoses, undefined);
});

test("only a built-in theme can be a jointed pet", () => {
  const raw = { svgChannel: "object", rigPoses: { "a.svg": "walk" } };
  assert.strictEqual(normalizeRendering(raw, false).rigPoses, undefined);
  assert.deepStrictEqual(normalizeRendering(raw, true).rigPoses, raw.rigPoses);
});

test("a jointed pet bends its own body, and keeps the fade", () => {
  const played = [];
  const own = [];
  const fx = createFxController({
    container: { animate: (frames) => { played.push(frames); return { cancel() {} }; } },
    ownBody: (payload) => { own.push(payload.kind); return true; },
  });
  for (const kind of ["windup", "land", "lean", "waddle", "sway"]) fx.play({ kind, ms: 200, deg: 5 });
  assert.deepStrictEqual(own, ["windup", "land", "lean", "waddle", "sway"]);
  assert.strictEqual(played.length, 0);
  fx.play({ kind: "fade", to: 0.5, ms: 200 });
  assert.strictEqual(played.length, 1);
});
