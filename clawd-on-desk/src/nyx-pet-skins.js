"use strict";

// The other jointed characters. nyx-pet-rig.js moves the body; each entry here is a drawing for it: the parts, and where
// each part goes for the state of the body. Their files and themes are written by scripts/build-rig-pets.cjs.
//
// index.html loads this through a <script> tag right after nyx-pet-rig.js, so it publishes globalThis.NyxPetSkins as
// well as module.exports.

(function initNyxPetSkins(root) {
  const rig = root && root.NyxPetRig ? root.NyxPetRig : require("./nyx-pet-rig");
  const { createBiped, drawProps, ribbon, limb, boot, line, at, n2, clamp, rad, PROPS, CX, GROUND } = rig.kit;

  const arms = (layer, colour, ink, width) => limb("arm-l-" + layer, colour, ink, width) + limb("arm-r-" + layer, colour, ink, width);
  const cheeks = (colour, rx = 6) => `<ellipse id="cheek-l" cy="-15" rx="${rx}" ry="3.8" fill="${colour}"/><ellipse id="cheek-r" cy="-15" rx="${rx}" ry="3.8" fill="${colour}"/>`;
  const mouth = (ink) => `<path id="mouth" fill="#c8434a" stroke="${ink}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;

  // A tail from behind the hip that curls up, on the right of a pet seen from the front and behind one that walks.
  function catTail(s, { turn, body }, length = 10) {
    const side = 1 - 2 * clamp(turn, 0, 1);
    let q = { x: 13 * side, y: -5 };
    const points = [body(q.x, q.y)];
    for (let i = 0; i < 6; i++) {
      const angle = rad(8 + i * 19 + s.leafTip * 0.09 * i + Math.sin(s.time * 1.9 - i * 0.55) * 3.5 * i ** 0.5);
      q = { x: q.x + Math.cos(angle) * length * side, y: q.y - Math.sin(angle) * length };
      points.push(body(q.x, q.y));
    }
    return "M" + points.map((p) => at(p.x, p.y)).join("L");
  }

  // The small "w" of a cat's mouth, with an open part below it.
  function catMouth(s, { set, open, corner }) {
    const dip = n2(corner + s.smile * 4.5);
    set("mouth", { d: `M-7 ${n2(corner)}Q-3.5 ${dip} 0 ${n2(corner)}Q3.5 ${dip} 7 ${n2(corner)}` });
    set("mouth-in", { d: `M-4.5 ${n2(corner + 1)}Q0 ${n2(corner + 4 + open * 13)} 4.5 ${n2(corner + 1)}Z`, opacity: n2(clamp(open * 4, 0, 1)) });
  }

  const ear = (id, d, inner, fill, innerFill, ink) => `<g id="${id}"><path d="${d}" fill="${fill}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/><path d="${inner}" fill="${innerFill}"/></g>`;
  const whiskers = (ink, x) => `<path d="M${-x}-20L${-x - 11}-23M${-x}-15L${-x - 11}-14M${x}-20L${x + 11}-23M${x}-15L${x + 11}-14" stroke="${ink}" stroke-width="2.2" stroke-linecap="round"/>`;

  // ---- Calico ----
  const calico = (() => {
    const INK = "#7d3d28";
    const WHITE = "#fffaf3";
    const SHADE = "#fbe6c4";
    const ORANGE = "#e9a455";
    const eye = (id) => `<g id="${id}"><ellipse rx="6.6" ry="7.8" fill="#4b2418"/><circle cx="2" cy="-3" r="2.3" fill="#fff"/><circle cx="-2.2" cy="3" r="1.2" fill="#fff" opacity=".7"/></g>`;
    const parts = `${PROPS.shadow}
<path id="tail-ink" fill="none" stroke="${INK}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/><path id="tail" fill="none" stroke="${ORANGE}" stroke-width="10.4" stroke-linecap="round" stroke-linejoin="round"/><path id="tail-bands" fill="none" stroke="${WHITE}" stroke-width="10.4" stroke-linejoin="round" stroke-dasharray="0 22 9 9 9 60"/>
${arms("back", SHADE, INK, 8.6)}
${limb("leg-l", WHITE, INK, 10)}${limb("leg-r", WHITE, INK, 10)}${boot("boot-l", WHITE, INK)}${boot("boot-r", WHITE, INK)}
<g id="torso"><path d="M-17-34C-25-23-29-6-21 4C-13 11 13 11 21 4C29-6 25-23 17-34Z" fill="${WHITE}" stroke="${INK}" stroke-width="3"/><path id="patch" d="M25-9C24-21 21-28 17-32C12-24 13-9 24-2C25-4 25-7 25-9Z" fill="${ORANGE}"/></g>
${PROPS.broom}
<g id="head">${ear("ear-l", "M-44-36C-48-60-45-80-37-80C-28-80-16-70-9-60Z", "M-38-48C-40-60-39-70-36-71C-31-71-25-66-21-61Z", ORANGE, "#a5654a", INK)}${ear("ear-r", "M44-36C48-60 45-80 37-80C28-80 16-70 9-60Z", "M38-48C40-60 39-70 36-71C31-71 25-66 21-61Z", ORANGE, "#a5654a", INK)}
<path d="M-47-29C-47-53-25-65 0-65C25-65 47-53 47-29C46-7 25 2 0 2C-25 2-46-7-47-29Z" fill="${WHITE}"/><path d="M-46-34C-45-54-26-64-5-65C-9-51-24-37-46-34Z" fill="${ORANGE}"/><path d="M46-34C45-54 27-64 8-65C11-48 25-35 46-34Z" fill="${ORANGE}"/>
<path id="jaw" d="M-32-6C-10 1 30-1 42-27C41-6 23 0 0 0C-12 0-24-2-32-6Z" fill="${SHADE}"/><path d="M-47-29C-47-53-25-65 0-65C25-65 47-53 47-29C46-7 25 2 0 2C-25 2-46-7-47-29Z" fill="none" stroke="${INK}" stroke-width="3"/>
<g id="face">${whiskers(INK, 37)}${cheeks("#f9a9a0", 6.6)}${eye("eye-l")}${eye("eye-r")}${line("brow-l", 2.4, INK)}${line("brow-r", 2.4, INK)}<path id="mouth-in" fill="#d9626a" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/><path id="mouth" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></g></g>
${PROPS.box}
${PROPS.laptop}
${arms("front", WHITE, INK, 8.6)}
${PROPS.balls}
${PROPS.zzz}`;
    const draw = createBiped({ hip: 25, shin: 15, hipX: 10, shoulderX: 19, face: { shift: 9, eyeX: 18, eyeY: -29, cheekX: 29, browY: -42, mouthY: -17 } }, (s, tools) => {
      const { set, turn } = tools;
      const d = catTail(s, tools);
      for (const id of ["tail-ink", "tail", "tail-bands"]) set(id, { d });
      set("patch", { transform: turn > 0.1 ? "scale(-1 1)" : "scale(1 1)" });
      set("jaw", { transform: turn < 0 ? "scale(-1 1)" : "scale(1 1)" });
      ears(s, tools);
      catMouth(s, tools);
    });
    return { name: "Calico Fluid", description: "Calico drawn again as one jointed figure: it walks on its own feet and moves from pose to pose without swapping pictures.", box: [50, 38, 102, 146], parts, draw };
  })();

  function ears(s, { set, turn }, x = 34, y = -52) {
    for (const [k, sign] of [["l", -1], ["r", 1]]) {
      set("ear-" + k, { transform: `translate(${n2(turn * 3)} 0) rotate(${n2(clamp(s.leaf * 0.16 + sign * s.brow * 9, -16, 16))} ${sign * x} ${y})` });
    }
  }

  // ---- Cybercat ----
  const cybercat = (() => {
    const INK = "#0d1446";
    const WHITE = "#f6f4ff";
    const SHADE = "#cdc6f2";
    const PURPLE = "#a04bff";
    const GLOW = "#2fb4ff";
    const eye = (id) => `<g id="${id}"><rect x="-4.6" y="-6.6" width="9.2" height="13.2" rx="1.6" fill="${GLOW}"/><rect x="-4.6" y="-6.6" width="9.2" height="4" rx="1.6" fill="#9be2ff"/></g>`;
    const parts = `${PROPS.shadow}
<path id="tail-ink" fill="none" stroke="${INK}" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/><path id="tail-tip" fill="none" stroke="${PURPLE}" stroke-width="8" stroke-linejoin="round" stroke-dasharray="0 44 60"/>
${arms("back", SHADE, INK, 8)}
${limb("leg-l", WHITE, INK, 9)}${limb("leg-r", WHITE, INK, 9)}${boot("boot-l", SHADE, INK)}${boot("boot-r", SHADE, INK)}
<g id="torso"><path d="M-17-34L-21-6Q-21 5-12 6L12 6Q21 5 21-6L17-34Z" fill="${WHITE}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path id="belly" d="M8 5L12 5Q20 4 20-6L17-28L12-28Q15-6 8 5Z" fill="${SHADE}"/><path d="M-17-33H17L18-27H-18Z" fill="${PURPLE}"/><g id="core"><circle cy="-15" r="8" fill="${INK}"/><circle cy="-15" r="5.6" fill="${GLOW}"/><circle id="core-light" cy="-15" r="3" fill="#e9fbff"/></g></g>
${PROPS.broom}
<g id="head">${ear("ear-l", "M-39-42L-41-78L-34-79L-12-58Z", "M-34-50L-35-68L-20-58Z", INK, PURPLE, INK)}${ear("ear-r", "M39-42L41-78L34-79L12-58Z", "M34-50L35-68L20-58Z", INK, PURPLE, INK)}
<path d="M-40-46Q-40-61-26-61H26Q40-61 40-46V-14Q40 1 26 1H-26Q-40 1-40-14Z" fill="${WHITE}" stroke="${INK}" stroke-width="3"/><path id="jaw" d="M-28 0H26Q39 0 39-14V-24Q34-6 14-5L-28-4Z" fill="${SHADE}"/><g id="marks" fill="${PURPLE}"><path d="M-11-60H-3V-47H-11Z"/><path d="M4-60H12V-47H4Z"/></g>
<g id="visor"><path d="M-46-30H-38M-46-22H-38M38-30H46M38-22H46" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><rect x="-33" y="-43" width="66" height="28" rx="7" fill="#101c66" stroke="${INK}" stroke-width="2.4"/><path d="M-28-39H-10L-20-20H-28Z" fill="#fff" opacity=".07"/></g>
<g id="face"><ellipse id="cheek-l" rx="0" ry="0"/><ellipse id="cheek-r" rx="0" ry="0"/><g id="open-eyes">${eye("eye-l")}${eye("eye-r")}</g><path id="glad" d="M-20-25Q-14-36-8-25M8-25Q14-36 20-25" fill="none" stroke="${GLOW}" stroke-width="4" stroke-linecap="round"/>${line("brow-l", 2.6, "#9be2ff")}${line("brow-r", 2.6, "#9be2ff")}${mouth(INK)}</g></g>
${PROPS.box}
${PROPS.laptop}
${arms("front", WHITE, INK, 8)}
${PROPS.balls}
${PROPS.zzz}`;
    const draw = createBiped({ hip: 25, shin: 15, hipX: 10, face: { shift: 7, eyeX: 14, eyeY: -29, cheekX: 26, browY: -39, mouthY: -8 } }, (s, tools) => {
      const { set, turn } = tools;
      const d = catTail(s, tools, 9);
      set("tail-ink", { d });
      set("tail-tip", { d });
      set("belly", { transform: turn < 0 ? "scale(-1 1)" : "scale(1 1)" });
      set("jaw", { transform: turn < 0 ? "scale(-1 1)" : "scale(1 1)" });
      set("marks", { transform: `translate(${n2(turn * 6)} 0)` });
      set("visor", { transform: `translate(${n2(turn * 4)} 0)` });
      set("core", { transform: `translate(${n2(turn * 7)} 0)` });
      set("core-light", { opacity: n2(0.65 + Math.sin(s.time * 3) * 0.35) });
      const glad = clamp((s.mouth - 0.6) * 6, 0, 1) * clamp((0.7 - s.eye) * 4, 0, 1);
      set("glad", { opacity: n2(glad) });
      set("open-eyes", { opacity: n2(1 - glad) });
      ears(s, tools, 28, -50);
    });
    return { name: "Cybercat Fluid", description: "Cybercat drawn again as one jointed figure with smooth lines: visor, chest light and all, moving without swapping pictures.", box: [50, 38, 102, 146], parts, draw };
  })();

  // ---- Cloudling: no legs. It floats over the ground, hops along as it travels and trails small puffs. ----
  const cloudling = (() => {
    const SHAPE = "M9.064 3.344a4.578 4.578 0 012.285-.312c1 .115 1.891.54 2.673 1.275.01.01.024.017.037.021a.09.09 0 00.043 0 4.55 4.55 0 013.046.275l.047.022.116.057a4.581 4.581 0 012.188 2.399c.209.51.313 1.041.315 1.595a4.24 4.24 0 01-.134 1.223.123.123 0 00.03.115c.594.607.988 1.33 1.183 2.17.289 1.425-.007 2.71-.887 3.854l-.136.166a4.548 4.548 0 01-2.201 1.388.123.123 0 00-.081.076c-.191.551-.383 1.023-.74 1.494-.9 1.187-2.222 1.846-3.711 1.838-1.187-.006-2.239-.44-3.157-1.302a.107.107 0 00-.105-.024c-.388.125-.78.143-1.204.138a4.441 4.441 0 01-1.945-.466 4.544 4.544 0 01-1.61-1.335c-.152-.202-.303-.392-.414-.617a5.81 5.81 0 01-.37-.961 4.582 4.582 0 01-.014-2.298.124.124 0 00.006-.056.085.085 0 00-.027-.048 4.467 4.467 0 01-1.034-1.651 3.896 3.896 0 01-.251-1.192 5.189 5.189 0 01.141-1.6c.337-1.112.982-1.985 1.933-2.618.212-.141.413-.251.601-.33.215-.089.43-.164.646-.227a.098.098 0 00.065-.066 4.51 4.51 0 01.829-1.615 4.535 4.535 0 011.837-1.388z";
    const EYE = 'fill="url(#cl-eye)" stroke="#fff" stroke-width=".08" stroke-opacity=".7"';
    const cross = (x) => `M${x - 1.2} 10.8L${x + 1.2} 13.2M${x + 1.2} 10.8L${x - 1.2} 13.2`;
    const parts = `<defs><linearGradient id="cl-body" x1="12" y1="2" x2="12" y2="22" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#f4f5f9"/><stop offset="1" stop-color="#d9deea"/></linearGradient><linearGradient id="cl-eye" x1="12" y1="3" x2="12" y2="21" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#b1a7ff"/><stop offset=".5" stop-color="#7a9dff"/><stop offset="1" stop-color="#3941ff"/></linearGradient><linearGradient id="cl-storm" x1="12" y1="2" x2="12" y2="22" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#6c7390"/><stop offset="1" stop-color="#262a40"/></linearGradient></defs>
${PROPS.shadow}
<circle id="puff-0" r="8" fill="#f4f5f9" stroke="#b9c3da" stroke-width="1.4"/><circle id="puff-1" r="5.5" fill="#f4f5f9" stroke="#b9c3da" stroke-width="1.4"/><circle id="puff-2" r="3.5" fill="#f4f5f9" stroke="#b9c3da" stroke-width="1.4"/>
${PROPS.broom}
<g id="cloud"><path d="${SHAPE}" fill="url(#cl-body)" stroke="#a9b6d6" stroke-width=".42" stroke-linejoin="round"/><path id="storm" d="${SHAPE}" fill="url(#cl-storm)"/>
<g id="face"><g id="open-eyes"><rect id="eye-l" x="7.7" ${EYE}/><rect id="eye-r" x="13.7" ${EYE}/></g><path id="glad" d="M7.4 13Q9 10.2 10.6 13M13.4 13Q15 10.2 16.6 13" fill="none" stroke="#5f7dff" stroke-width="1.1" stroke-linecap="round"/><path id="squeeze" d="M7.8 10.6L10 12L7.8 13.4M16.2 10.6L14 12L16.2 13.4" fill="none" stroke="#6f8cff" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/><path id="crossed" d="${cross(9)}${cross(15)}" stroke="#b9c1ff" stroke-width="1.1" stroke-linecap="round"/></g></g>
${PROPS.box}
${PROPS.laptop}
${PROPS.balls}
${PROPS.zzz}`;
    const SIZE = 4.7; // drawing units per unit of the shape, which is about 20 across around (12, 12)
    function draw(s) {
      const out = {};
      const set = (id, attrs) => { out[id] = attrs; };
      const turn = clamp(s.facing, -1.1, 1.1);
      const float = 9 + Math.sin(s.time * 1.7) * 2.5 * (1 - s.going);
      const hop = s.bob * 2.4;
      const land = s.going * clamp(1 - s.bob / 3, 0, 1) * 0.07; // it flattens where its hops touch down
      const wide = s.squash * 0.9 + land;
      const sink = clamp(s.drop, -8, 19) * 0.35;
      const c = { x: CX + s.bend * 0.5, y: GROUND - 47 - float - hop + sink + s.crouch * 0.8 + wide * 30 };
      const breath = 1 + s.breath * 0.015;
      set("cloud", { transform: `translate(${at(c.x, c.y)}) rotate(${n2(s.bend * 1.2 + s.tilt + s.nod * 0.4)}) scale(${n2(SIZE * (1 + wide) * breath)} ${n2(SIZE * (1 - wide) * breath)}) translate(-12 -12)` });
      const storm = clamp(-s.smile, 0, 1);
      set("storm", { opacity: n2(storm) });
      const glad = clamp((s.mouth - 0.6) * 6, 0, 1) * clamp((0.7 - s.eye) * 4, 0, 1);
      const squeeze = s.pose === "hang" ? clamp((s.mouth - 0.3) * 5, 0, 1) : 0;
      set("glad", { opacity: n2(glad) });
      set("squeeze", { opacity: n2(squeeze) });
      set("crossed", { opacity: n2(storm) });
      set("open-eyes", { opacity: n2(clamp(1 - glad - squeeze - storm, 0, 1)) });
      set("face", { transform: `translate(${at(turn * 2.6 + s.lookX * 1.5, s.lookY * 1.5)})` });
      const h = 5 * clamp(s.eye, 0.08, 1.25);
      ["l", "r"].forEach((k, i) => {
        const near = 1 - Math.max(0, (i ? 1 : -1) * turn) * 0.25;
        set("eye-" + k, { y: n2(12 - h / 2), height: n2(h), rx: n2(Math.min(1.3 * near, h / 2)), ry: n2(Math.min(1.3, h / 2)), width: n2(2.6 * near) });
      });
      // The puffs follow the end of the chain the body drags behind it.
      const puffs = [1, 3, 4];
      puffs.forEach((link, i) => {
        const q = s.scarf[link];
        const away = clamp(Math.abs(s.speed) / 70, 0, 1);
        set("puff-" + i, { cx: n2(c.x - Math.sign(turn || 1) * (30 + i * 13) * away + (q.x + 14) * 0.4), cy: n2(c.y + 26 - i * 3 + (q.y + 10) * 0.12 + Math.sin(s.time * 5 + i * 1.6) * 2), opacity: n2(away * (0.95 - i * 0.2)) });
      });
      set("broom", { transform: `translate(${at(c.x + 47 + s.rhx * 0.25, c.y + 14)}) rotate(${n2(-12 - s.bend * 2)})`, opacity: n2(clamp(s.broom, 0, 1)) });
      drawProps(s, set, { x: c.x, y: GROUND - 11 }, { x: c.x, y: c.y + 45 });
      const height = float + hop + (s.feet[0].h + s.feet[1].h) / 2;
      set("shadow", { rx: n2(clamp(34 - height * 0.6 + wide * 24, 14, 42)), opacity: out.shadow.opacity });
      return out;
    }
    return { name: "Cloudling Fluid", description: "Cloudling as one living drawing: it floats, hops along and squashes as it lands, without swapping pictures.", box: [54, 82, 92, 102], parts, draw };
  })();

  // ---- Two people, drawn small: a large head on a figure in everyday clothes. ----
  const personEye = (id, iris, ink) => `<g id="${id}"><ellipse rx="5.2" ry="6.8" fill="${ink}"/><ellipse cy="1.6" rx="3.6" ry="4.2" fill="${iris}"/><circle cx="1.6" cy="-2.4" r="1.9" fill="#fff"/><path d="M-6-5.4Q0-9.6 6-5.4" fill="none" stroke="${ink}" stroke-width="2.2" stroke-linecap="round"/></g>`;
  const HEAD = "M-29-26C-30-44-17-54 0-54C17-54 30-44 29-26C28-9 14 1 0 1C-14 1-28-9-29-26Z";
  const PERSON = Object.freeze({ hip: 44, shin: 21.5, bow: 0.55, hipX: 7.5, shoulderX: 14.5, shoulderY: -33, arm: 17, neckY: -39, boot: 0.82, face: Object.freeze({ shift: 8, eyeX: 12, eyeY: -21, cheekX: 19, browY: -33, mouthY: -10 }) });

  const dreamGirl = (() => {
    const INK = "#4a332c";
    const SKIN = "#ffe0c7";
    const SUIT = "#dcc4a0";
    const SUIT_DARK = "#c3a67e";
    const HAIR = "#f3cf72";
    const HAIR_DARK = "#d9a947";
    const parts = `${PROPS.shadow}
<path id="hair-back" fill="${HAIR_DARK}" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/>
${arms("back", SUIT_DARK, INK, 6.6)}<circle id="hand-l-back" r="4.6" fill="${SKIN}" stroke="${INK}" stroke-width="2.2"/><circle id="hand-r-back" r="4.6" fill="${SKIN}" stroke="${INK}" stroke-width="2.2"/>
${limb("leg-l", SUIT, INK, 10)}${limb("leg-r", SUIT, INK, 10)}${boot("boot-l", "#fffaf2", INK)}${boot("boot-r", "#fffaf2", INK)}
<g id="torso"><path d="M-15-37C-17-24-16-10-18 5Q0 10 18 5C16-10 17-24 15-37Q0-42-15-37Z" fill="${SUIT}" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/><g id="front"><path d="M-7-39L0-17L7-39Z" fill="#fffaf2"/><path d="M-8-39L0-16L8-39M0-16V6" fill="none" stroke="${INK}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="3.4" cy="-8" r="1.3" fill="${INK}"/><circle cx="3.4" cy="-1" r="1.3" fill="${INK}"/></g></g>
${PROPS.broom}
<g id="head"><path d="${HEAD}" fill="${SKIN}" stroke="${INK}" stroke-width="2.8"/>
<g id="face">${cheeks("#ffb3a1", 4.8)}${personEye("eye-l", "#5b8fd6", INK)}${personEye("eye-r", "#5b8fd6", INK)}${line("brow-l", 2, INK)}${line("brow-r", 2, INK)}${mouth(INK)}</g>
<path id="fringe" fill="${HAIR}" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/><path id="lock-l" fill="${HAIR}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/><path id="lock-r" fill="${HAIR}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/></g>
${PROPS.box}
${PROPS.laptop}
${arms("front", SUIT, INK, 6.6)}<circle id="hand-l-front" r="4.6" fill="${SKIN}" stroke="${INK}" stroke-width="2.2"/><circle id="hand-r-front" r="4.6" fill="${SKIN}" stroke="${INK}" stroke-width="2.2"/>
${PROPS.balls}
${PROPS.zzz}`;
    const draw = createBiped(PERSON, (s, tools) => {
      const { set, turn, headAt } = tools;
      set("front", { transform: `translate(${n2(turn * 6)} 0)` });
      hands(tools);
      // Long hair hangs from the head and swings with the way it moves.
      const w = clamp(s.leafTip * 0.42, -20, 20) - turn * 9;
      const lift = Math.abs(w) * 0.35;
      const x = headAt.x - turn * 4;
      const y = headAt.y;
      set("hair-back", { d: `M${at(x - 28, y - 34)}C${at(x - 38, y - 8)} ${at(x - 30 + w * 0.5, y + 16)} ${at(x - 25 + w, y + 36 - lift)}Q${at(x - 12 + w, y + 45 - lift)} ${at(x + w, y + 41 - lift)}Q${at(x + 13 + w, y + 45 - lift)} ${at(x + 25 + w, y + 36 - lift)}C${at(x + 30 + w * 0.5, y + 16)} ${at(x + 38, y - 8)} ${at(x + 28, y - 34)}Z` });
      const p = turn * 7;
      set("fringe", { d: `M-31-24C-35-47-20-59 0-59C20-59 35-47 31-24C${at(27, -33)} ${at(20 + p, -41)} ${at(7 + p, -45)}C${at(p - 4, -37)} ${at(-19 + p * 0.5, -32)} -31-24Z` });
      ["l", "r"].forEach((k, i) => {
        const sign = i ? 1 : -1;
        const tip = clamp(s.leaf * 0.22, -9, 9);
        const x0 = sign * 30 - turn * 2;
        set("lock-" + k, { d: `M${at(x0, -28)}Q${at(x0 + sign * 4, -8)} ${at(x0 + sign + tip, 9)}Q${at(x0 - sign * 7 + tip, -4)} ${at(x0 - sign * 5, -26)}Z` });
      });
    });
    return { name: "Dream Girl Fluid", description: "A small cartoon woman with long blond hair and a beige trouser suit, one jointed figure whose hair swings as she moves.", box: [64, 40, 74, 144], parts, draw };
  })();

  // The hands at the ends of the sleeves.
  function hands({ set, turn, limbs }) {
    ["l", "r"].forEach((k, i) => {
      const front = i ? turn < 0.12 : turn > -0.12;
      for (const layer of ["back", "front"]) set("hand-" + k + "-" + layer, { cx: n2(limbs["hand-" + k].x), cy: n2(limbs["hand-" + k].y), display: (layer === "front") === front ? "inline" : "none" });
    });
  }

  const sportySplit = (() => {
    const INK = "#33262b";
    const SKIN = "#f6cfae";
    const SKIN_DARK = "#e3b28d";
    const KIT = "#2d2f3d";
    const HAIR = "#3d2a2c";
    const parts = `${PROPS.shadow}
<path id="ponytail" fill="${HAIR}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>
${arms("back", SKIN_DARK, INK, 6.2)}
${limb("leg-l", KIT, INK, 9)}${limb("leg-r", SKIN, INK, 9)}<path id="sock" fill="none" stroke="#fff" stroke-width="9" stroke-dasharray="0 60 100" pathLength="100"/>${boot("boot-l", "#f4f4f8", INK)}${boot("boot-r", "#f4f4f8", INK)}
<g id="torso"><path d="M-14-37C-15-24-13-12-17 5Q0 10 17 5C13-12 15-24 14-37L8-39Q0-31-8-39Z" fill="${KIT}" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/><path d="M-15-6Q0-2 15-6" fill="none" stroke="#6a6f8a" stroke-width="2"/><path id="stripe" d="M11-34C11-22 10-12 13 3" fill="none" stroke="#e5383b" stroke-width="2.6" stroke-linecap="round"/></g>
${PROPS.broom}
<g id="head"><path d="${HEAD}" fill="${SKIN}" stroke="${INK}" stroke-width="2.8"/>
<g id="face">${cheeks("#f59f8d", 4.8)}${personEye("eye-l", "#7a5236", INK)}${personEye("eye-r", "#7a5236", INK)}${line("brow-l", 2, INK)}${line("brow-r", 2, INK)}${mouth(INK)}</g>
<path id="fringe" fill="${HAIR}" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/><path id="band" fill="none" stroke="#e5383b" stroke-width="4.4" stroke-linecap="round"/></g>
${PROPS.box}
${PROPS.laptop}
${arms("front", SKIN, INK, 6.2)}
${PROPS.balls}
${PROPS.zzz}`;
    const draw = createBiped(PERSON, (s, tools) => {
      const { set, turn, headAt, limbs } = tools;
      set("sock", { d: limbs["leg-r"] });
      set("stripe", { transform: turn > 0.1 ? "scale(-1 1)" : "scale(1 1)" });
      // The ponytail is the chain the body drags behind it, tied high on the back of the head.
      const knot = { x: headAt.x + s.bend * 0.6 + (1 - Math.abs(turn)) * 17 - turn * 27, y: headAt.y - 43 };
      const from = s.scarf[0];
      const chain = s.scarf.map((q, i) => ({ x: knot.x + (q.x - from.x) * 1.15 + (1 - Math.abs(turn)) * i * 4 - turn * 3 * i, y: knot.y + 5 + (q.y - from.y) * 1.2 }));
      set("ponytail", { d: ribbon([knot, ...chain], 6.5, 3.5) });
      const p = turn * 7;
      set("fringe", { d: `M-30-25C-34-47-20-58 0-58C20-58 34-47 30-25C${at(26, -36)} ${at(18 + p, -42)} ${at(-6 + p, -44)}C${at(p - 14, -38)} ${at(-25, -34)} -30-25Z` });
      set("band", { d: `M-29-39Q${at(p * 0.5, -56)} 29-39` });
    });
    return { name: "Sporty Split Fluid", description: "A small cartoon athlete with a dark ponytail, black sportswear and odd socks, one jointed figure that really runs.", box: [64, 40, 74, 144], parts, draw };
  })();

  const api = Object.freeze({ "calico-fluid": calico, "cloudling-fluid": cloudling, "cybercat-fluid": cybercat, "dream-girl-fluid": dreamGirl, "sporty-split-fluid": sportySplit });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.NyxPetSkins = api;
})(typeof globalThis !== "undefined" ? globalThis : null);
