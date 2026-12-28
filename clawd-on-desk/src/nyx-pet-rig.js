"use strict";

// A jointed pet: one drawing that stays on screen and moves its joints, where other pets swap picture files.
//
// Every pose of the pet is still a file of its own (themes/pip/assets), so the theme rules, cards and previews need
// nothing new. Each file is this same drawing standing in that pose. The renderer loads the first one, and from then
// on a "new file" only changes what the joints aim for (rendering.rigPoses in theme.json maps file -> pose).
//
// Legs, lean, squash, scarf and leaves are driven by how the pet window really moves on screen, so they also fit a drag,
// a ride or a hop. A foot on the ground is held where it stands on the screen until it lifts.
//
// No require(): index.html loads this file through a <script> tag, so it publishes globalThis.NyxPetRig as well as
// module.exports.

(function initNyxPetRig(root) {
  const VIEW = 200; // the drawing is 200 x 200 units
  const CX = 100;
  const GROUND = 184;
  const STEP_S = 0.17; // a small step into a standing pose
  const SUBSTEP_S = 1 / 240;
  const TELEPORT_PX = 300; // a jump this far in one frame is a placement, not a movement
  const SCARF_LINKS = 5;
  const SCARF_LINK = 8;
  const TAU = Math.PI * 2;

  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => t * t * (3 - 2 * t);
  const rad = (deg) => (deg * Math.PI) / 180;
  const n2 = (n) => Math.round(n * 100) / 100;

  // What a pose may set. Hands are measured from the hip (y up is negative), feet from the middle of the ground.
  const REST = Object.freeze({
    drop: 0, lean: 0, tilt: 0, nod: 0, face: 0,
    lhx: -25, lhy: -10, rhx: 25, rhy: -10,
    lfx: -10, lfy: 0, rfx: 10, rfy: 0,
    eye: 1, smile: 1, mouth: 0, lookX: 0, lookY: 0, brow: 0,
    laptop: 0, balls: 0, box: 0, broom: 0, zzz: 0,
  });
  const KEYS = Object.keys(REST);
  const LOOKS = {
    up: [0, -1], upRight: [0.7, -0.7], right: [1, 0], downRight: [0.7, 0.7],
    down: [0, 1], downLeft: [-0.7, 0.7], left: [-1, 0], upLeft: [-0.7, -0.7],
  };

  // t: seconds in the pose. feet: "step" (stands), "free" (sits or hangs). travel: walks when the window moves.
  const POSES = {
    idle: (t) => {
      const glance = Math.sin(t * 0.55) > 0.8 ? Math.sin(t * 0.23) : 0;
      return { lean: Math.sin(t * 0.9) * 1.2, tilt: Math.sin(t * 0.7) * 2.5 + glance * 5, lookX: glance * 0.9, face: glance * 0.45 };
    },
    walk: () => ({ travel: true }),
    run: () => ({ travel: true, mouth: 0.35 }),
    jump: () => ({ feet: "free", lfx: -9, lfy: -5, rfx: 11, rfy: -10, lhx: -41, lhy: -46, rhx: 41, rhy: -46, mouth: 0.6, lookY: -0.4 }),
    fall: (t) => ({ feet: "free", lfx: -14, lfy: -8, rfx: 14, rfy: -5, lhx: -37, lhy: -38 + Math.sin(t * 16) * 6, rhx: 37, rhy: -38 - Math.sin(t * 16) * 6, mouth: 0.8, lookY: 0.6, eye: 1.12, brow: 0.4 }),
    sit: (t) => ({ feet: "free", drop: 17, lfx: -17, rfx: 17, lhx: -15, lhy: -5, rhx: 15, rhy: -5, lean: Math.sin(t * 0.8) * 1.5, tilt: Math.sin(t * 0.5) * 4, lookX: Math.sin(t * 0.37) * 0.6 }),
    wave: (t) => ({ rhx: 44 + Math.sin(t * 13) * 6, rhy: -52, lean: -3, tilt: 6, mouth: 0.5 }),
    cheer: (t) => ({ lhx: -43, lhy: -56 + Math.sin(t * 11) * 6, rhx: 43, rhy: -56 - Math.sin(t * 11) * 6, drop: -Math.abs(Math.sin(t * 5.5)) * 7 + 3, mouth: 0.8, eye: 0.12, tilt: Math.sin(t * 5.5) * 5 }),
    alert: (t) => ({ rhx: 43, rhy: -58 + Math.sin(t * 8) * 5, drop: 3 - Math.abs(Math.sin(t * 4)) * 6, mouth: 0.55, eye: 1.15, lookY: -0.2, brow: 0.3 }),
    sad: (t) => ({ drop: 6, tilt: 9 + Math.sin(t * 1.1) * 2, nod: 6, smile: -1, brow: 1, eye: 0.72, lookY: 0.7, lhx: -12, lhy: -6, rhx: 12, rhy: -6 }),
    think: (t) => ({ rhx: 13, rhy: -36, lhx: -4, lhy: -14, tilt: -7 + Math.sin(t * 1.3) * 2, lookX: 0.55, lookY: -0.75, face: 0.3, smile: 0.25 }),
    work: (t) => ({ feet: "free", drop: 17, lfx: -19, rfx: 19, lhx: -10, lhy: -6 + Math.max(0, Math.sin(t * 17)) * -5, rhx: 10, rhy: -6 + Math.max(0, -Math.sin(t * 17)) * -5, nod: 3 + Math.sin(t * 2.1), lookX: Math.sin(t * 1.7) * 0.35, lookY: 0.75, laptop: 1, smile: 0.6 }),
    juggle: (t) => ({ lhx: -25, lhy: -24 + Math.sin(t * 9) * 6, rhx: 25, rhy: -24 - Math.sin(t * 9) * 6, lookX: Math.sin(t * 4.5) * 0.6, lookY: -0.8, balls: 1, mouth: 0.3 }),
    carry: (t) => ({ lhx: -19, lhy: -17, rhx: 19, rhy: -17, drop: 2 + Math.sin(t * 5) * 1.2, lean: Math.sin(t * 2.5) * 2.5, box: 1 }),
    sweep: (t) => ({ lhx: 6 + Math.sin(t * 4.5) * 9, lhy: -22, rhx: 20 + Math.sin(t * 4.5) * 14, rhy: -8, lean: Math.sin(t * 4.5) * 4, face: 0.4, lookX: 0.5, lookY: 0.7, broom: 1 }),
    sleep: (t) => ({ feet: "free", drop: 19 + Math.sin(t * 1.5) * 0.9, lfx: -18, rfx: 18, lhx: -10, lhy: -5, rhx: 10, rhy: -5, nod: 9 + Math.sin(t * 1.5) * 1.5, tilt: 11, eye: 0.04, smile: 0.4, zzz: 1 }),
    hang: (t) => ({ feet: "free", hang: true, lfx: -8 + Math.sin(t * 6) * 4, lfy: 5, rfx: 8 + Math.sin(t * 6 + 2) * 4, rfy: 3, lhx: -40, lhy: -42, rhx: 40, rhy: -42, mouth: 0.6, eye: 1.12 }),
  };
  for (const [name, [x, y]] of Object.entries(LOOKS)) {
    POSES["look-" + name] = () => ({ lookX: x, lookY: y, face: x * 0.7, tilt: x * 4, nod: y * 3 });
  }

  function createSpring(value, hz, damping) {
    const w = TAU * hz;
    return {
      x: value, v: 0,
      step(target, h, push = 0) {
        this.v += (w * w * (target - this.x) - 2 * damping * w * this.v + push) * h;
        this.x += this.v * h;
      },
    };
  }

  // The body without any drawing: feed it where the window is, read where the joints are.
  function createBody({ pose = "idle", random = Math.random } = {}) {
    const joints = {};
    for (const key of KEYS) joints[key] = createSpring(REST[key], /^[lr]h/.test(key) ? 5.5 : 4, 0.85);
    const lean = createSpring(0, 3, 0.55);
    const squash = createSpring(0, 4.2, 0.32); // > 0 is low and wide
    const facing = createSpring(0, 3.2, 0.95);
    const crouch = createSpring(0, 5, 0.9);
    const leaf = createSpring(0, 2.6, 0.2);
    const leafTip = createSpring(0, 2.1, 0.16);
    const feet = [0, 1].map((i) => ({ x: i ? 10 : -10, h: 0, from: 0, down: true, step: 1 }));
    const scarf = Array.from({ length: SCARF_LINKS }, (_, i) => ({ x: -14 - i * 2, y: -34 + i * SCARF_LINK, vx: 0, vy: 0 }));
    let name = POSES[pose] ? pose : "idle";
    let poseT = 0;
    let time = 0;
    let last = null;
    let vx = 0;
    let vy = 0;
    let phase = 0;
    let going = 0; // 0 stands, 1 travels
    let running = 0;
    let heading = 0;
    let crouching = false;
    let blinkAt = 1.5;

    function setPose(next) {
      if (!POSES[next] || next === name) return;
      name = next;
      poseT = 0;
      crouching = false;
    }

    // The pet's own version of the window effects (nyx-pet-fx.js): it bends its knees instead of being flattened.
    function windup() { crouching = true; }

    function moveFeet(p, dt, dx, speed) {
      const travelling = !!p.travel && speed > 5;
      if (travelling) {
        const dir = vx < 0 ? -1 : 1;
        const stride = clamp(30 + speed * 0.27, 34, 90);
        const ground = lerp(0.6, 0.42, running); // the share of a stride a foot is on the ground
        const reach = (stride * ground) / 2;
        const raise = lerp(7, 13, running);
        phase = (phase + Math.abs(dx) / stride) % 1;
        feet.forEach((foot, i) => {
          const at = (phase + i * 0.5) % 1;
          foot.step = 0;
          foot.from = at < ground ? foot.x : foot.from;
          if (at < ground) {
            foot.down = true;
            foot.h = 0;
            foot.x -= dx; // held to the screen while the body passes over it
            foot.from = foot.x;
          } else {
            const q = (at - ground) / (1 - ground);
            foot.down = false;
            foot.x = lerp(foot.from, dir * reach + (i ? 3 : -3), smooth(q));
            foot.h = Math.sin(Math.PI * q) * raise;
          }
        });
        return;
      }
      feet.forEach((foot, i) => {
        const tx = i ? p.rfx : p.lfx;
        const ty = -(i ? p.rfy : p.lfy);
        if (p.feet === "free") {
          const k = 1 - Math.exp(-dt * 13);
          foot.x += (tx - foot.x) * k;
          foot.h += (ty - foot.h) * k;
          foot.down = false;
          foot.step = 0;
          foot.from = foot.x;
          return;
        }
        if (foot.step >= 1) {
          if (Math.abs(foot.x - tx) < 1.5) { foot.down = true; return; }
          foot.step = 0;
          foot.from = foot.x;
        }
        if (i === 1 && feet[0].step < 0.6) return; // one after the other
        if (foot.step === 0) { foot.from = foot.x; foot.lift = foot.h; }
        foot.down = false;
        foot.step = Math.min(1, foot.step + dt / STEP_S);
        foot.x = lerp(foot.from, tx, smooth(foot.step));
        foot.h = lerp(foot.lift || 0, 0, foot.step) + Math.sin(Math.PI * foot.step) * Math.min(5, Math.abs(tx - foot.from) * 0.4);
        if (foot.step >= 1) foot.down = true;
      });
    }

    // x, y: the window on screen in px. scale: px per drawing unit.
    function update(dt, { x = 0, y = 0, scale = 1 } = {}) {
      const step = clamp(dt, 0.001, 0.05);
      let dx = 0;
      let dy = 0;
      if (last && Math.abs(x - last.x) < TELEPORT_PX && Math.abs(y - last.y) < TELEPORT_PX) {
        dx = (x - last.x) / scale;
        dy = (y - last.y) / scale;
      }
      last = { x, y };
      time += step;
      poseT += step;
      const p = { ...REST, ...POSES[name](poseT) };
      const k = 1 - Math.exp(-step / 0.05);
      const wasX = vx;
      const wasY = vy;
      vx += (dx / step - vx) * k;
      vy += (dy / step - vy) * k;
      const ax = clamp((vx - wasX) / step, -1500, 1500);
      const ay = clamp((vy - wasY) / step, -4000, 4000);
      const speed = Math.abs(vx);
      const walks = !!p.travel && speed > 5;
      going += ((walks ? 1 : 0) - going) * (1 - Math.exp(-step / 0.08));
      running += ((walks ? clamp((speed - 85) / 70, 0, 1) : 0) - running) * (1 - Math.exp(-step / 0.12));
      if (walks || (p.hang && speed > 40)) heading = vx < 0 ? -1 : 1;
      moveFeet(p, step, dx, speed);

      const face = p.travel ? heading : p.face || heading * 0.3;
      const leanTo = p.hang
        ? clamp(-vx * 0.09, -32, 32)
        : p.lean + (p.travel ? clamp(vx * 0.055, -12, 12) + clamp(ax * 0.012, -9, 9) : clamp(-ax * 0.008, -7, 7));
      const stretch = p.feet === "free" ? -clamp(Math.abs(vy) * 0.00035, 0, 0.16) : 0;
      for (let left = step; left > 1e-6; left -= SUBSTEP_S) {
        const h = Math.min(left, SUBSTEP_S);
        for (const key of KEYS) joints[key].step(p[key], h);
        facing.step(face, h);
        lean.step(leanTo, h);
        crouch.step(crouching ? 11 : 0, h);
        squash.step(stretch, h, clamp(-ay * 0.012, -14, 14));
        const swing = -lean.x * 0.6 - joints.tilt.x * 0.5 - clamp(vx * 0.12, -26, 26) + Math.sin(time * 1.7) * 2;
        leaf.step(swing, h, clamp(-ax * 2.2, -2600, 2600));
        leafTip.step(leaf.x * 1.5 + clamp(vy * 0.08, -22, 22), h);
        moveScarf(h);
      }
      for (const key of KEYS) if (!Number.isFinite(joints[key].x)) joints[key] = createSpring(REST[key], 4, 0.85);
      if (time > blinkAt + 0.16) blinkAt = time + 1.8 + random() * 3.2;
      return state();
    }

    // The scarf's end hangs from the neck in air that rushes past as fast as the pet moves.
    function moveScarf(h) {
      const anchor = { x: -facing.x * 13 - (1 - Math.abs(facing.x)) * 13, y: -35 };
      const flutter = Math.sin(time * 15) * Math.min(120, Math.abs(vx) * 1.1);
      let up = anchor;
      scarf.forEach((q, i) => {
        q.vx += ((-vx * 1.1 - q.vx) * 4.5) * h;
        q.vy += (620 + (-vy - q.vy) * 4.5 + flutter * i) * h;
        q.x += q.vx * h;
        q.y += q.vy * h;
        const ex = q.x - up.x;
        const ey = q.y - up.y;
        const len = Math.hypot(ex, ey) || 1;
        const nx = up.x + (ex / len) * SCARF_LINK;
        const ny = up.y + (ey / len) * SCARF_LINK;
        q.vx += ((nx - q.x) / h) * 0.9;
        q.vy += ((ny - q.y) / h) * 0.9;
        q.vx *= 0.999;
        q.x = nx;
        q.y = ny;
        up = q;
      });
    }

    function state() {
      const j = {};
      for (const key of KEYS) j[key] = joints[key].x;
      const beat = running > 0.5 ? Math.abs(Math.sin(phase * TAU)) : 0.5 - 0.5 * Math.cos(phase * TAU * 2);
      const blink = time > blinkAt ? Math.abs((time - blinkAt) / 0.08 - 1) : 1;
      return {
        ...j, pose: name, time, phase, going, running, speed: vx,
        facing: facing.x, bend: lean.x, squash: clamp(squash.x, -0.24, 0.3), crouch: crouch.x,
        bob: going * beat * lerp(2.6, 6, running), breath: Math.sin(time * 2.1) * (1 - going),
        eye: j.eye * clamp(blink, 0.06, 1), leaf: clamp(leaf.x, -70, 70), leafTip: clamp(leafTip.x, -85, 85),
        feet: feet.map((f) => ({ x: f.x, h: f.h, down: f.down })), scarf: scarf.map((q) => ({ x: q.x, y: q.y })),
      };
    }

    // Lets the body come to rest in its pose at once (previews, reduced motion).
    function settle(seconds = 1.6) {
      let s = state();
      for (let i = 0; i < seconds * 60; i++) s = update(1 / 60, last ? { x: last.x, y: last.y } : {});
      blinkAt = time + 2;
      return s && state();
    }

    return { setPose, windup, update, settle, state };
  }

  // ---- The drawing: joints -> the attributes of each part. ----

  const INK = "#43303d";
  const SKIN = "#fff2df";
  const SHADE = "#f3d8bb";
  const RED = "#e5383b";
  const RED_DARK = "#b9252d";
  const LEAF = "#56b87c";
  const LEAF_DARK = "#35905e";

  const limb = (id, skin, ink = INK, width = 7.6) => `<g id="${id}"><path id="${id}-ink" fill="none" stroke="${ink}" stroke-width="${n2(width + 5.4)}" stroke-linecap="round"/><path id="${id}-skin" fill="none" stroke="${skin}" stroke-width="${width}" stroke-linecap="round"/></g>`;
  const boot = (id, fill = RED_DARK, ink = INK) => `<path id="${id}" fill="${fill}" stroke="${ink}" stroke-width="2.8" stroke-linejoin="round"/>`;
  const line = (id, width, ink = INK) => `<path id="${id}" fill="none" stroke="${ink}" stroke-width="${width}" stroke-linecap="round"/>`;
  const eye = (id) => `<g id="${id}"><ellipse rx="5" ry="7" fill="${INK}"/><circle cx="1.6" cy="-2.6" r="1.9" fill="#fff"/></g>`;
  // What a pet holds or has about it, the same for every character.
  const PROPS = {
    shadow: `<ellipse id="shadow" cx="100" cy="186" ry="4" fill="#1c1420"/>`,
    broom: `<g id="broom"><path d="M0-34L0 24" stroke="${INK}" stroke-width="6.5" stroke-linecap="round"/><path d="M0-34L0 24" stroke="#c58b57" stroke-width="3.2" stroke-linecap="round"/><path d="M-6 22L6 22L11 38L-11 38Z" fill="#f2c14e" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/></g>`,
    box: `<g id="box"><rect x="-17" y="-15" width="34" height="25" rx="2.5" fill="#d9a066" stroke="${INK}" stroke-width="2.8"/><path d="M-4-15H4V-6H-4Z" fill="#f4dcb8"/></g>`,
    laptop: `<g id="laptop"><path d="M-19-13H19L22 7H-22Z" fill="#c9ccd6" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/><circle cy="-3" r="3" fill="${RED}"/></g>`,
    balls: `<g id="balls"><circle id="ball-0" r="6" fill="${RED}" stroke="${INK}" stroke-width="2.4"/><circle id="ball-1" r="6" fill="#f2c14e" stroke="${INK}" stroke-width="2.4"/><circle id="ball-2" r="6" fill="${LEAF}" stroke="${INK}" stroke-width="2.4"/></g>`,
    zzz: `<g id="zzz" fill="none" stroke="#8b93b8" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path id="z-0" d="M-4-4H4L-4 4H4"/><path id="z-1" d="M-4-4H4L-4 4H4"/></g>`,
  };
  const PARTS = `${PROPS.shadow}
<path id="scarf-tail" fill="${RED_DARK}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>
${limb("arm-l-back", SHADE)}${limb("arm-r-back", SHADE)}
${limb("leg-l", SHADE)}${limb("leg-r", SHADE)}${boot("boot-l")}${boot("boot-r")}
<g id="torso"><path d="M-17-34C-24-22-27-6-20 3C-13 10 13 10 20 3C27-6 24-22 17-34Z" fill="${SKIN}" stroke="${INK}" stroke-width="3"/><path id="belly" d="M-12 4C-4 7 13 7 18 1C24-7 21-18 18-24C19-10 8 1-12 4Z" fill="${SHADE}"/></g>
${PROPS.broom}
<g id="head"><path id="stem" fill="none" stroke="${LEAF_DARK}" stroke-width="4" stroke-linecap="round"/><path id="leaf-a" fill="${LEAF}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/><path id="leaf-b" fill="${LEAF_DARK}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>
<path d="M-37-28C-38-50-21-62 0-62C21-62 38-50 37-28C36-8 20 1 0 1C-20 1-36-8-37-28Z" fill="${SKIN}" stroke="${INK}" stroke-width="3"/><path id="jaw" d="M-24-6C-8 0 26-1 33-26C35-8 20-1 0-1C-10-1-18-3-24-6Z" fill="${SHADE}"/>
<g id="face"><ellipse id="cheek-l" cy="-15" rx="6" ry="3.6" fill="#ffab98"/><ellipse id="cheek-r" cy="-15" rx="6" ry="3.6" fill="#ffab98"/>
${eye("eye-l")}${eye("eye-r")}${line("brow-l", 2.4)}${line("brow-r", 2.4)}
<path id="mouth" fill="#c8434a" stroke="${INK}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></g></g>
<path id="scarf" fill="${RED}" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/>
${PROPS.box}
${PROPS.laptop}
${limb("arm-l-front", SKIN)}${limb("arm-r-front", SKIN)}
${PROPS.balls}
${PROPS.zzz}`;

  const at = (x, y) => n2(x) + " " + n2(y);

  function curve(points) { // a smooth line through points
    let d = "M" + at(points[0].x, points[0].y);
    for (let i = 1; i < points.length - 1; i++) {
      const mid = { x: (points[i].x + points[i + 1].x) / 2, y: (points[i].y + points[i + 1].y) / 2 };
      d += "Q" + at(points[i].x, points[i].y) + " " + at(mid.x, mid.y);
    }
    const end = points[points.length - 1];
    return d + "L" + at(end.x, end.y);
  }

  function leafPath(x, y, angle, length, width) {
    const a = rad(angle);
    const tip = { x: x + Math.sin(a) * length, y: y - Math.cos(a) * length };
    const side = { x: Math.cos(a) * width, y: Math.sin(a) * width };
    const mid = { x: lerp(x, tip.x, 0.45), y: lerp(y, tip.y, 0.45) };
    return `M${at(x, y)}Q${at(mid.x + side.x, mid.y + side.y)} ${at(tip.x, tip.y)}Q${at(mid.x - side.x, mid.y - side.y)} ${at(x, y)}Z`;
  }

  // A tapered band along points, `from` wide at its start and `to` at its end.
  function ribbon(points, from, to) {
    const edge = (sign) => points.map((q, i) => {
      const before = points[Math.max(0, i - 1)];
      const after = points[Math.min(points.length - 1, i + 1)];
      const len = Math.hypot(after.x - before.x, after.y - before.y) || 1;
      const w = lerp(from, to, i / (points.length - 1)) * sign;
      return { x: q.x - ((after.y - before.y) / len) * w, y: q.y + ((after.x - before.x) / len) * w };
    });
    return curve(edge(1)) + "L" + curve(edge(-1).reverse()).slice(1) + "Z";
  }

  // How a character that stands on two legs is built, in drawing units. Pip's own measures are the ones to start from.
  const BUILD = Object.freeze({
    hip: 27, shin: 17, hipX: 9, shoulderX: 19, shoulderY: -27, arm: 15, neckY: -36, boot: 1, bow: 1,
    face: Object.freeze({ shift: 13, eyeX: 14, eyeY: -27, cheekX: 23, browY: -40, mouthY: -14 }),
  });

  // Everything a two-legged character shares: torso, legs, arms, head, face and what it holds. own(s, tools) adds the rest.
  function createBiped(build, own) {
    const b = { ...BUILD, ...build, face: { ...BUILD.face, ...(build.face || {}) } };
    const bends = b.hip / BUILD.hip; // a longer leg folds further
    const long = b.shoulderY / BUILD.shoulderY;
    return function draw(s) {
      const out = {};
      const set = (id, attrs) => { out[id] = attrs; };
      const turn = clamp(s.facing, -1.1, 1.1);
      const side = Math.cos(rad(turn * 68)); // how much of the front is seen
      const sx = 1 + s.squash * 0.75;
      const sy = 1 - s.squash;
      const hip = { x: CX, y: GROUND - b.hip + (s.drop + s.crouch) * bends + s.squash * 24 - s.bob + s.breath * 0.4 };
      hip.y = Math.min(hip.y, GROUND - 7);
      const a = rad(s.bend);
      // Body units -> drawing units.
      const body = (x, y) => ({
        x: hip.x + x * sx * Math.cos(a) - y * sy * Math.sin(a),
        y: hip.y + x * sx * Math.sin(a) + y * sy * Math.cos(a),
      });
      const onBody = `translate(${at(hip.x, hip.y)}) rotate(${n2(s.bend)}) scale(${n2(sx)} ${n2(sy)})`;
      set("torso", { transform: onBody });

      const limbs = {}; // where each hand is, and the line of each leg
      ["l", "r"].forEach((k, i) => {
        const foot = s.feet[i];
        const f = { x: CX + foot.x, y: GROUND - 5 - foot.h };
        const h = body((i ? b.hipX : -b.hipX) * side, 0);
        const dist = Math.hypot(f.x - h.x, f.y - h.y);
        const bend = Math.sqrt(Math.max(0, b.shin * b.shin - (dist * dist) / 4));
        const way = turn * 0.95 + (i ? 1 : -1) * (1 - Math.min(1, Math.abs(turn))) * b.bow;
        const knee = { x: (h.x + f.x) / 2 + way * bend * 1.2, y: (h.y + f.y) / 2 - bend * 0.15 };
        const d = `M${at(h.x, h.y)}Q${at(knee.x, knee.y)} ${at(f.x, f.y - 2)}`;
        limbs["leg-" + k] = d;
        set("leg-" + k + "-ink", { d });
        set("leg-" + k + "-skin", { d });
        const toe = turn * 4;
        const pitch = foot.down ? 0 : clamp(foot.h * 2.2, 0, 28) * turn * (foot.x * turn < 0 ? 1 : -0.5);
        set("boot-" + k, {
          d: `M${n2(-9 + Math.min(0, toe))} 5Q${n2(-10 + Math.min(0, toe * 1.3))}-7 0-7Q${n2(10 + Math.max(0, toe * 1.3))}-7 ${n2(9 + Math.max(0, toe))} 5Z`,
          transform: `translate(${at(f.x, f.y)}) rotate(${n2(pitch)})` + (b.boot === 1 ? "" : ` translate(0 ${n2(5 - 5 * b.boot)}) scale(${b.boot})`),
        });
      });

      const swing = Math.sin(s.phase * TAU + 0.6) * s.going * lerp(13, 21, s.running);
      ["l", "r"].forEach((k, i) => {
        const sign = i ? 1 : -1;
        const shoulder = body(sign * b.shoulderX * side, b.shoulderY);
        const restX = s[k + "hx"] * lerp(1, 0.7, Math.abs(turn));
        const walkX = sign * (b.shoulderX - 2) * side + sign * swing + turn * 5 * s.running;
        const walkY = lerp(-7, -19, s.running) - Math.abs(swing) * 0.25;
        const hand = body(lerp(restX, walkX, s.going), lerp(s[k + "hy"], walkY, s.going) * long);
        limbs["hand-" + k] = hand;
        const reach = Math.hypot(hand.x - shoulder.x, hand.y - shoulder.y);
        const elbow = Math.sqrt(Math.max(0, b.arm * b.arm - (reach * reach) / 4));
        const out1 = lerp(sign, -turn, s.going);
        const d = `M${at(shoulder.x, shoulder.y)}Q${at((shoulder.x + hand.x) / 2 + out1 * elbow, (shoulder.y + hand.y) / 2 + elbow * 0.5)} ${at(hand.x, hand.y)}`;
        const front = i ? turn < 0.12 : turn > -0.12; // the arm on the far side goes behind the body
        for (const layer of ["back", "front"]) {
          set("arm-" + k + "-" + layer, { display: (layer === "front") === front ? "inline" : "none" });
          set("arm-" + k + "-" + layer + "-ink", { d });
          set("arm-" + k + "-" + layer + "-skin", { d });
        }
        if (i) set("broom", { transform: `translate(${at(hand.x, hand.y)}) rotate(${n2(-12 - s.bend * 2)})`, opacity: n2(clamp(s.broom, 0, 1)) });
      });

      const neck = body(0, b.neckY);
      const headTurn = s.bend * 0.45 + s.tilt - Math.sin(s.phase * TAU * 2) * s.going * 1.6;
      const headAt = { x: neck.x + s.bend * 0.12, y: neck.y + s.nod + s.breath * 0.5 + s.squash * 5 };
      set("head", { transform: `translate(${at(headAt.x, headAt.y)}) rotate(${n2(headTurn)}) scale(${n2(1 + s.squash * 0.3)} ${n2(1 - s.squash * 0.35)})` });
      const face = b.face;
      set("face", { transform: `translate(${at(turn * face.shift + s.lookX * 2.5, s.lookY * 3)})` });
      ["l", "r"].forEach((k, i) => {
        const sign = i ? 1 : -1;
        const near = 1 - Math.max(0, sign * turn) * 0.28; // the far eye is narrower
        const ex = sign * (face.eyeX - Math.abs(turn) * 2.5) * (sign * turn > 0 ? 0.86 : 1);
        set("eye-" + k, { transform: `translate(${at(ex + s.lookX * 2, face.eyeY + s.lookY * 2)}) scale(${n2(near)} ${n2(clamp(s.eye, 0.08, 1.25))})` });
        set("cheek-" + k, { cx: n2(sign * face.cheekX * (sign * turn > 0 ? 0.8 : 1)), opacity: n2(clamp(0.85 - Math.max(0, sign * turn) * 0.35, 0, 1)) });
        set("brow-" + k, { d: `M${at(ex - sign * 5, face.browY - s.brow * 2)}L${at(ex + sign * 5, face.browY + 1 + s.brow * 1.5)}`, opacity: n2(clamp(s.brow, 0, 1)) });
      });
      const open = clamp(s.mouth, 0, 1);
      const corner = face.mouthY - s.smile * 0.8;
      set("mouth", { d: `M-6 ${n2(corner)}Q0 ${n2(corner + s.smile * 5 + open * 9)} 6 ${n2(corner)}Q0 ${n2(corner + s.smile * 5 * (1 - open))}-6 ${n2(corner)}Z` });

      drawProps(s, set, body(0, -4), body(0, -15));
      own(s, { set, turn, side, hip, body, onBody, headAt, limbs, open, corner });
      return out;
    };
  }

  function drawProps(s, set, lap, held) {
    set("laptop", { transform: `translate(${at(lap.x, lap.y + (1 - s.laptop) * 14)})`, opacity: n2(clamp(s.laptop, 0, 1)) });
    set("box", { transform: `translate(${at(held.x, held.y)}) rotate(${n2(s.bend)})`, opacity: n2(clamp(s.box, 0, 1)) });
    set("balls", { opacity: n2(clamp(s.balls, 0, 1)) });
    for (let i = 0; i < 3; i++) {
      const b = (s.time * 0.72 + i / 3) * TAU;
      set("ball-" + i, { cx: n2(CX + Math.cos(b) * 41), cy: n2(94 - Math.sin(b) * 44) });
    }
    set("zzz", { opacity: n2(clamp(s.zzz, 0, 1)) });
    for (let i = 0; i < 2; i++) {
      const q = (s.time * 0.36 + i * 0.5) % 1;
      set("z-" + i, { transform: `translate(${at(140 + q * 16 + Math.sin(q * 6) * 3, 92 - q * 38)}) scale(${n2(0.6 + q * 0.7)})`, opacity: n2(Math.sin(q * Math.PI)) });
    }
    const up = (s.feet[0].h + s.feet[1].h) / 2;
    set("shadow", { rx: n2(clamp(29 - up * 0.5 + s.squash * 20, 12, 40)), opacity: s.pose === "jump" || s.pose === "fall" || s.pose === "hang" ? 0 : 0.16 });
  }

  // Pip: the sprout on its head and the scarf.
  const draw = createBiped({}, (s, { set, turn, hip, onBody }) => {
    const shaded = { transform: turn < 0 ? "scale(-1 1)" : "scale(1 1)", opacity: n2(0.35 + Math.abs(turn) * 0.65) };
    set("belly", shaded);
    set("jaw", shaded);
    const bud = { x: Math.sin(rad(s.leaf * 0.7)) * 11, y: -61 - Math.cos(rad(s.leaf * 0.7)) * 11 };
    set("stem", { d: `M0 -61Q${at(0, -67)} ${at(bud.x, bud.y)}` });
    set("leaf-a", { d: leafPath(bud.x, bud.y, 48 + s.leafTip, 23, 8) });
    set("leaf-b", { d: leafPath(bud.x, bud.y, -46 + s.leafTip * 0.85, 18, 7) });
    set("scarf", {
      transform: onBody,
      d: "M-21-37C-12-29 12-29 21-37C25-33 24-27 19-24C8-18-8-18-19-24C-24-27-25-33-21-37Z",
    });
    const tail = [{ x: turn * -9 - (1 - Math.abs(turn)) * 12, y: -30 }, ...s.scarf].map((q) => ({ x: hip.x + q.x + s.bend * 0.3, y: hip.y + q.y }));
    set("scarf-tail", { d: ribbon(tail, 4, 7) });
  });
  const PIP = Object.freeze({ parts: PARTS, draw });

  // One pose as a file: the live drawing starts from it, and the Settings cards show it as it is.
  function poseSvg(pose, skin = PIP) {
    const body = createBody({ pose, random: () => 0.5 });
    const parts = skin.draw(body.settle());
    const drawn = skin.parts.replace(/ id="([^"]+)"/g, (whole, id) => whole + Object.entries(parts[id] || {}).map(([k, v]) => ` ${k}="${v}"`).join(""));
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEW} ${VIEW}">\n${drawn}\n</svg>\n`;
  }

  // Runs the body on a loaded drawing. where(): the window's place on screen and the size of the drawing in px.
  function createRig(d) {
    const { doc, where, requestFrame, cancelFrame, now } = d;
    const skin = d.skin || PIP;
    const reducedMotion = d.reducedMotion || (() => false);
    const body = createBody({ pose: d.pose, random: d.random });
    const nodes = {};
    const sent = {};
    let frame = null;
    let last = null;
    let skipped = false;
    let paused = false;
    let place = null;

    function paint(s) {
      const parts = skin.draw(s);
      for (const id of Object.keys(parts)) {
        const node = nodes[id] || (nodes[id] = doc.getElementById(id));
        if (!node) continue;
        const was = sent[id] || (sent[id] = {});
        for (const [key, value] of Object.entries(parts[id])) {
          if (was[key] === value) continue;
          was[key] = value;
          node.setAttribute(key, value);
        }
      }
    }

    function tick() {
      frame = requestFrame(tick);
      const w = where();
      const still = place && w.x === place.x && w.y === place.y;
      if (still && !skipped && now() - last < 25) { skipped = true; return; } // 30 frames a second are plenty at rest
      skipped = false;
      const t = now();
      const dt = last === null ? 1 / 60 : (t - last) / 1000;
      last = t;
      place = w;
      paint(body.update(dt, w));
    }

    function start() {
      if (frame !== null || paused) return;
      if (reducedMotion()) { paint(body.settle()); return; }
      last = null;
      frame = requestFrame(tick);
    }

    function stop() {
      if (frame !== null) cancelFrame(frame);
      frame = null;
    }

    paint(body.settle()); // the file it was loaded from stands in this pose already
    start();
    return {
      setPose(pose) { body.setPose(pose); if (reducedMotion()) paint(body.settle()); },
      windup() { body.windup(); },
      setPaused(value) { paused = !!value; if (paused) stop(); else start(); },
      stop,
    };
  }

  const api = {
    createBody, createRig, draw, poseSvg, POSE_NAMES: Object.freeze(Object.keys(POSES)), VIEW,
    kit: { createBiped, drawProps, ribbon, limb, boot, line, at, n2, clamp, lerp, rad, PROPS, CX, GROUND }, // for the other characters (nyx-pet-skins.js)
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.NyxPetRig = api;
})(typeof globalThis !== "undefined" ? globalThis : null);
