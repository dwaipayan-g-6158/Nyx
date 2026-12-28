"use strict";

// The presences: pets of light and matter, drawn live with WebGL where other pets are pictures or a jointed drawing.
//
// Every stage of a presence is still a file of its own (themes/<id>/assets, a picture of that stage), so the theme rules,
// cards and previews need nothing new. The renderer loads the first file, this engine draws over it, and from then on a
// "new file" only changes the stage the presence moves toward (rendering.presenceStages in theme.json: file -> stage).
// Without WebGL 2 the pictures are what is shown.
//
// One presence is one file in src/nyx-presences: its layers (shaders), its own channels, and a function per stage that says
// where the channels go. Channels are springs, so any stage flows into any other. See src/nyx-presences/README.md.
//
// No require(): index.html loads this file through a <script> tag, so it publishes globalThis.NyxPresence as well as
// module.exports.

(function initNyxPresence(root) {
  const VIEW = 200; // the drawing is 200 x 200 units, like the jointed pets
  const RADIUS = 58; // drawing units per body unit: a presence is about 1 body unit from its middle to its edge
  const MIDDLE = Object.freeze({ x: 100, y: 114 });
  const GROUND = -(184 - MIDDLE.y) / RADIUS; // the ground, in body units from the middle
  const SUBSTEP_S = 1 / 240;
  const TELEPORT_PX = 300;
  const LEVEL_STALE_MS = 500;
  const TIME_WRAP_S = 3600; // a shader counts in 32 bits: after days its motion would come in steps, so its time starts over under a blink
  const BLINK_S = 0.5;
  const TAU = Math.PI * 2;

  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // What every stage may set. A channel a stage leaves out goes back to its rest value.
  const CHANNELS = Object.freeze({
    x: 0, y: 0, size: 1, wide: 1, tall: 1, tilt: 0, // the whole body: body units, factors, degrees (clockwise)
    gazeX: 0, gazeY: 0, track: 1, wander: 1, // where it attends, -1..1; how much it follows the cursor; its own glances
    rate: 1, // speed of its own time
    light: 1, form: 1, // brightness; 0 is dissolved
    provoke: 0, speak: 0, think: 0, alarm: 0, near: 0, voice: 0,
    ground: 1, // its light on the ground below
  });
  const UNIFORM_OF = Object.freeze({ provoke: "uE", speak: "uM", think: "uH", alarm: "uA", light: "uW", form: "uF" });

  // Every stage of a presence, and the places in Nyx that show it (theme.json is built from this, scripts/build-presence-pets.cjs).
  const LOOKS = Object.freeze({
    up: [0, 1], upRight: [0.7, 0.7], right: [1, 0], downRight: [0.7, -0.7], down: [0, -1], downLeft: [-0.7, -0.7], left: [-1, 0], upLeft: [-0.7, 0.7],
  });
  const STAGES = Object.freeze([
    "idle", "flourish", "survey", "settle", "roam",
    "think", "work-1", "work-2", "work-3", "juggle", "juggle-2",
    "error", "attention", "notification", "sweep", "carry",
    "yawn", "doze", "collapse", "sleep", "wake",
    "drag", "poke-left", "poke-right", "annoyed", "double",
    "walk", "run", "jump", "fall", "wave", "perch",
    ...Object.keys(LOOKS).map((dir) => "look-" + dir),
    "mini-idle", "mini-enter", "mini-enter-sleep", "mini-crabwalk", "mini-peek", "mini-working", "mini-alert", "mini-happy", "mini-sleep",
    "listen", "speak", "read", "remember", "confused",
  ]);

  function stageOf(def, name) {
    if (name.startsWith("look-")) {
      const [x, y] = LOOKS[name.slice(5)];
      return (t, b) => ({ gazeX: x, gazeY: y, track: 0, wander: 0, ...def.look(x, y, t, b) });
    }
    return def.stages[name];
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

  // A presence without its drawing: feed it where the window is, read what its shaders get.
  function createMind(def, { stage = "idle", random = Math.random } = {}) {
    const rest = { ...CHANNELS };
    const springs = {};
    const flows = {}; // channels that are a speed: how far they have run. speed * time would lurch whenever the speed changes
    const add = (key, spec) => {
      const s = typeof spec === "number" ? { rest: spec } : spec;
      rest[key] = s.rest;
      springs[key] = createSpring(s.rest, s.hz || 3, s.damping || 0.95);
      if (s.flow) flows[key] = 20 * s.rest;
    };
    for (const [key, value] of Object.entries(CHANNELS)) add(key, value);
    for (const [key, spec] of Object.entries(def.channels || {})) add(key, spec);
    const feel = { lean: 9, squash: 0.25, ...(def.feel || {}) }; // degrees at a run; how much a landing flattens it
    const lean = createSpring(0, 2.4, 0.5);
    const impact = createSpring(0, 3.6, 0.3); // > 0 pressed together
    const wind = createSpring(0, 5, 0.9);
    const spark = createSpring(0, 2.2, 1);
    let name = def.stages[stage] || stage.startsWith("look-") ? stage : "idle";
    let stageT = 0;
    let time = 20; // the shaders' own time; from 20 so that no pattern starts at its seam
    let clock = 0;
    let blink = 0; // seconds left of one
    let last = null;
    let vx = 0;
    let vy = 0;
    let going = 0;
    let facing = 0;
    let travelled = 0;
    let winding = false;
    let turned = false;
    const pointer = { x: 0, y: 0, on: 0, seen: -99, still: 0, target: 0 };
    const glance = { x: 0.2, y: 0.1, at: 0 };
    const gaze = { x: 0, y: 0 };
    let nearness = 0;
    let voice = 0;
    let level = 0;
    let levelAt = -99;

    function setStage(next) {
      if (next === name || !(def.stages[next] || next.startsWith("look-"))) return;
      name = next;
      stageT = 0;
      winding = false;
      turned = true;
    }

    // The cursor, in body units from the middle (y up). null: it is not known any more.
    function setPointer(p) {
      if (!p) { pointer.target = 0; return; }
      const moved = Math.hypot(p.x - pointer.x, p.y - pointer.y);
      if (moved > 0.02) { pointer.still = 0; pointer.seen = clock; }
      pointer.x = p.x;
      pointer.y = p.y;
      pointer.target = 1;
    }

    function setLevel(value) { level = clamp(Number(value) || 0, 0, 1); levelAt = clock; }
    function windup() { winding = true; }
    function kick(amount = 1) { spark.v += 16 * amount; }

    function update(dt, { x = 0, y = 0, scale = 1 } = {}) {
      const step = clamp(dt, 0.001, 0.05);
      const unit = scale * RADIUS;
      let dx = 0;
      let dy = 0;
      if (last && Math.abs(x - last.x) < TELEPORT_PX && Math.abs(y - last.y) < TELEPORT_PX) {
        dx = (x - last.x) / unit;
        dy = -(y - last.y) / unit;
      }
      last = { x, y };
      clock += step;
      stageT += step;
      const k = 1 - Math.exp(-step / 0.07);
      const wasX = vx;
      const wasY = vy;
      vx += (dx / step - vx) * k;
      vy += (dy / step - vy) * k;
      const ax = clamp((vx - wasX) / step, -30, 30);
      const ay = clamp((vy - wasY) / step, -60, 60);
      const speed = Math.hypot(vx, vy);
      going += ((speed > 0.15 ? 1 : 0) - going) * (1 - Math.exp(-step / 0.15));
      if (Math.abs(vx) > 0.15) facing += (Math.sign(vx) - facing) * (1 - Math.exp(-step / 0.18));
      travelled += speed * step;

      const target = { ...rest, ...stageOf(def, name)(stageT, { vx, vy, speed, going, facing, travelled, clock, impact: impact.x }) };

      // A new stage: the body turns to its angle the short way round, and a full turn it has made is not unwound.
      if (turned) { springs.tilt.x += 360 * Math.round((target.tilt - springs.tilt.x) / 360); turned = false; }

      // It follows the cursor; left alone for a while it finds something else to look at, sometimes only for an instant.
      pointer.still += step;
      const alone = clock - pointer.seen > 7 || !pointer.target;
      pointer.on += ((pointer.target && !alone ? 1 : 0) - pointer.on) * (1 - Math.exp(-step * 2));
      if (clock > glance.at) {
        glance.x = random() * 1.6 - 0.8;
        glance.y = random() - 0.5;
        glance.at = clock + (random() < 0.25 ? 0.35 : 2.5 + random() * 4);
      }
      const far = Math.max(1, Math.hypot(pointer.x, pointer.y) / 1.5);
      const follow = clamp(target.track, 0, 1) * pointer.on;
      const own = clamp(target.wander, 0, 1) * (1 - follow);
      const gx = clamp(target.gazeX * (1 - follow) + (pointer.x / 1.5 / far) * follow + glance.x * 0.55 * own, -1, 1);
      const gy = clamp(target.gazeY * (1 - follow) + (pointer.y / 1.5 / far) * follow + glance.y * 0.55 * own, -1, 1);
      const quick = 1 - Math.exp(-step * lerp(2.8, 9, clamp(Math.max(target.alarm, target.provoke), 0, 1)));
      gaze.x += (gx - gaze.x) * quick;
      gaze.y += (gy - gaze.y) * quick;
      const close = pointer.target && Math.hypot(pointer.x, pointer.y) < 1.7 && pointer.still > 1.2 && pointer.still < 9 ? target.track : 0;
      nearness += (Math.max(close, target.near) - nearness) * (1 - Math.exp(-step * 1.3));

      // The voice: the level of the speech when there is one, a speaking rhythm when there is not.
      const said = clock - levelAt < LEVEL_STALE_MS / 1000 ? level
        : Math.pow(Math.abs(Math.sin(clock * 8.3) * Math.sin(clock * 3.1 + 1)), 0.7) * (0.6 + 0.4 * Math.sin(clock * 23));
      voice += (Math.max(said * clamp(target.speak, 0, 1), target.voice) - voice) * (1 - Math.exp(-step * 20));

      for (let left = step; left > 1e-6; left -= SUBSTEP_S) {
        const h = Math.min(left, SUBSTEP_S);
        for (const key of Object.keys(springs)) springs[key].step(target[key], h);
        lean.step(clamp(vx * 2.1, -1.6, 1.6) * feel.lean + clamp(ax * 0.12, -0.8, 0.8) * feel.lean, h);
        impact.step(clamp(-Math.abs(vy) * 0.035, -0.5, 0), h, clamp(ay * 1.1, -26, 26));
        wind.step(winding ? 1 : 0, h);
        spark.step(0, h);
      }
      for (const key of Object.keys(springs)) if (!Number.isFinite(springs[key].x)) { springs[key].x = rest[key]; springs[key].v = 0; }
      time += step * Math.max(0, springs.rate.x);
      for (const key of Object.keys(flows)) flows[key] += step * Math.max(0, springs.rate.x) * springs[key].x;
      if (time > TIME_WRAP_S && !blink) blink = BLINK_S;
      if (blink) {
        const was = blink;
        blink = Math.max(0, blink - step);
        if (was > BLINK_S / 2 && blink <= BLINK_S / 2) {
          time = 20;
          for (const key of Object.keys(flows)) flows[key] %= 20;
        }
      }
      return state();
    }

    function state() {
      const c = {};
      for (const key of Object.keys(springs)) c[key] = springs[key].x;
      const lid = blink ? Math.abs(blink / (BLINK_S / 2) - 1) : 1;
      const press = clamp(impact.x + wind.x * 0.5, -0.9, 1) * feel.squash;
      return {
        ...c, stage: name, stageTime: stageT, time, vx: clamp(vx, -9, 9), vy: clamp(vy, -9, 9), going, facing,
        flows: { ...flows }, light: clamp(c.light, 0, 1.6) * lid, form: clamp(c.form, 0, 1), provoke: clamp(c.provoke, 0, 1.3), speak: clamp(c.speak, 0, 1), think: clamp(c.think, 0, 1.2), alarm: clamp(c.alarm, 0, 1.2),
        size: Math.max(0.05, c.size), wide: Math.max(0.2, c.wide * (1 + press * 0.7)), tall: Math.max(0.2, c.tall * (1 - press)),
        tilt: c.tilt + lean.x, gaze: { x: gaze.x, y: gaze.y }, near: clamp(nearness, 0, 1), voice: clamp(voice, 0, 1),
        impact: clamp(impact.x, -1, 1), wind: clamp(wind.x, 0, 1), spark: clamp(spark.x, 0, 1.5),
      };
    }

    function settle(seconds = 1.6) {
      for (let i = 0; i < seconds * 60; i++) update(1 / 60, last ? { x: last.x, y: last.y } : {});
      return state();
    }

    return { setStage, setPointer, setLevel, windup, kick, update, settle, state };
  }

  // ---- The drawing ----

  const HEAD = "#version 300 es\nprecision highp float;precision highp int;\n";
  // Shared by every layer: the uniforms, a hash, and how a body point gets onto the screen.
  const common = (def) => HEAD + `uniform vec2 uR,uC,uOff,uP,uVel;uniform float uS,uT,uQ,uE,uV,uM,uH,uA,uW,uF,uNr,uGo,uFace,uImp,uWind,uSpark,uSize,uWide,uTall,uTilt;uniform vec3 uCol;
${Object.keys(def.channels || {}).map((key) => "uniform float x_" + key + ";" + (def.channels[key].flow ? "uniform float t_" + key + ";" : "")).join("")}
#define TAU 6.2831853
float h(uint n,uint s){n=n*1664525u+s*1013904223u+77u;n^=n>>16;n*=2246822519u;n^=n>>13;n*=3266489917u;n^=n>>16;return float(n)/4294967295.;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
vec3 look(vec3 p,float g){p.yz*=rot(-uP.y*.7*g);p.xz*=rot(-uP.x*.9*g);return p;}
vec2 toBody(vec2 p){return (p-uOff)*rot(uTilt)/(vec2(uWide,uTall)*uSize);}
vec2 toView(vec2 p){return (p*vec2(uWide,uTall)*uSize)*rot(-uTilt)+uOff;}
vec4 proj(vec3 p){float w=4.2/(4.2-min(p.z,3.2));return vec4((uC+toView(p.xy*w)*uS)/uR*2.-1.,0.,1.);}
vec3 sph(float a,float b){float z=a*2.-1.;return vec3(sqrt(1.-z*z)*vec2(cos(b*TAU),sin(b*TAU)),z);}
float hs(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hs(i),hs(i+vec3(1,0,0)),f.x),mix(hs(i+vec3(0,1,0)),hs(i+vec3(1,1,0)),f.x),f.y),mix(mix(hs(i+vec3(0,0,1)),hs(i+vec3(1,0,1)),f.x),mix(hs(i+vec3(0,1,1)),hs(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){return ns(p)*.55+ns(p*2.1+3.)*.28+ns(p*4.3+7.)*.17;}
`;
  const POINT_FRAGMENT = HEAD + "in vec4 vC;uniform float uG;out vec4 o;void main(){vec2 q=gl_PointCoord*2.-1.;o=vec4(vC.rgb*uG*smoothstep(1.2,.2,dot(q,q)),0.);}";
  const FIELD_VERTEX = "out vec2 u;void main(){vec2 q=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;u=toBody((q*.5+.5)*uR/uS-uC/uS);gl_Position=vec4(q,0.,1.);}";
  const SCREEN_VERTEX = HEAD + "out vec2 v;void main(){v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(v*2.-1.,0.,1.);}";
  const BLUR = HEAD + "in vec2 v;uniform sampler2D t;uniform vec2 d;out vec4 o;void main(){vec3 c=vec3(0);float s=0.;for(int i=-6;i<=6;i++){float w=exp(-float(i*i)/16.);c+=texture(t,v+d*float(i)).rgb*w;s+=w;}o=vec4(c/s,1.);}";
  // Light and its glow over the desktop. Dark air gathers where the light is (uPool: strength, reach, outer radius), so it reads on a white window.
  const COMPOSITE = HEAD + `in vec2 v;uniform sampler2D t,b;uniform vec2 uR,uC,uOff;uniform float uS,uT,uGround,uGroundY,uW,uF,uSize,uWide,uTall,uBloom,uExpose;uniform vec3 uCol,uPool;out vec4 o;
void main(){vec4 s=texture(t,v);vec3 c=s.rgb+texture(b,v).rgb*uBloom*mix(1.,.3,s.a*(1.-smoothstep(0.,.25,max(s.r,s.g))));vec2 p=(v*uR-uC)/uS;
float gy=(p.y-uGroundY)/.1,gx=(p.x-uOff.x)/(.62*uSize);float near=1./(1.+max(0.,uOff.y+1.-uSize)*2.5);float lit=exp(-gx*gx*1.6-gy*gy)*uGround*uF*near;
vec3 fall=texture(b,(uC+vec2(p.x,uOff.y-.35)*uS)/uR).rgb;c+=(fall*.55+uCol*.05)*uW*lit;
c=1.-exp(-c*uExpose);float a=max(s.a,max(c.r,max(c.g,c.b)));
float around=0.;for(int i=0;i<8;i++){float g=float(i)*.7854+.3;vec2 q=v+vec2(cos(g),sin(g))*(i%2==0?.028:.062);vec3 l=textureLod(b,q,2.).rgb*.45+textureLod(b,q,3.).rgb*.55;around+=max(l.r,max(l.g,l.b));}
float dark=uPool.x*(1.-exp(-around*uPool.y))*smoothstep(uPool.z,uPool.z*.45,length((p-uOff)/max(uSize,.35)))*uF;c+=uCol*.035*dark;a=max(a,dark);a=max(a,.3*lit);
float g=fract(sin(dot(v*uR+uT,vec2(12.98,78.23)))*43758.5);c+=(g-.5)*.02*a;
vec2 e=abs(v*2.-1.);float edge=1.-smoothstep(.8,1.,pow(pow(e.x,5.)+pow(e.y,5.),.2));o=vec4(clamp(c,0.,a),a)*edge;}`;

  const rgb = (hex) => [1, 3, 5].map((i) => Math.pow(parseInt(hex.slice(i, i + 2), 16) / 255, 1.5));

  // Draws a mind's state on a canvas. onReady: its shaders are built (they build beside the page, not in its way).
  function createDrawing(canvas, def, { onReady = () => {}, onLost = () => {}, failOnSlow = true, wait = (fn) => setTimeout(fn, 30) } = {}) {
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: failOnSlow });
    if (!gl) return null;
    const hdr = !!gl.getExtension("EXT_color_buffer_float") && (gl.getExtension("OES_texture_float_linear"), true);
    const parallel = gl.getExtension("KHR_parallel_shader_compile");
    gl.bindVertexArray(gl.createVertexArray());
    const programs = [];
    let targets = null;
    let ready = false;
    let gone = false;

    function program(vertex, fragment) {
      const p = gl.createProgram();
      const shaders = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].map(([type, source]) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, source);
        gl.compileShader(s);
        gl.attachShader(p, s);
        return s;
      });
      gl.linkProgram(p);
      const entry = { p, shaders, u: null };
      programs.push(entry);
      return entry;
    }

    const head = common(def);
    const layers = def.layers.map((layer) => ({
      ...layer,
      program: layer.kind === "points" ? program(head + layer.vertex, layer.fragment ? head + layer.fragment : POINT_FRAGMENT)
        : layer.kind === "tiles" ? program(head + layer.vertex, head + layer.fragment)
          : program(head + FIELD_VERTEX, head + "in vec2 u;out vec4 o;\n" + layer.fragment),
    }));
    const blur = program(SCREEN_VERTEX, BLUR);
    const composite = program(SCREEN_VERTEX, COMPOSITE);

    const finish = () => {
      for (const entry of programs) {
        if (!gl.getProgramParameter(entry.p, gl.LINK_STATUS)) {
          if (!gl.isContextLost()) console.error("Nyx presence " + def.id + ": " + entry.shaders.map((s) => gl.getShaderInfoLog(s)).join("\n") + gl.getProgramInfoLog(entry.p));
          return false;
        }
        entry.u = {};
        const count = gl.getProgramParameter(entry.p, gl.ACTIVE_UNIFORMS);
        for (let i = 0; i < count; i++) {
          const { name } = gl.getActiveUniform(entry.p, i);
          entry.u[name] = gl.getUniformLocation(entry.p, name);
        }
      }
      return true;
    };
    const check = () => {
      if (gone) return;
      if (parallel && !gl.isContextLost() && programs.some((e) => !gl.getProgramParameter(e.p, parallel.COMPLETION_STATUS_KHR))) { wait(check); return; }
      if (!finish()) { dispose(); onLost(); return; }
      ready = true;
      onReady();
    };
    const lost = (event) => { event.preventDefault(); if (!gone) { gone = true; onLost(); } };
    canvas.addEventListener("webglcontextlost", lost);

    function target(w, h) {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      if (hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { t, f, w, h };
    }

    function resize(size) {
      if (targets && canvas.width === size) return;
      canvas.width = size;
      canvas.height = size;
      if (targets) for (const x of targets) { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); }
      const small = Math.max(8, size >> 2);
      targets = [target(size, size), target(small, small), target(small, small)];
    }

    function give(entry, values) {
      for (const key of Object.keys(entry.u)) {
        const v = values[key];
        if (v === undefined) continue;
        const at = entry.u[key];
        if (typeof v === "number") gl.uniform1f(at, v);
        else if (v.length === 2) gl.uniform2f(at, v[0], v[1]);
        else gl.uniform3f(at, v[0], v[1], v[2]);
      }
    }

    function draw(s, size) {
      if (!ready || gone) return false;
      resize(size);
      const [scene, one, two] = targets;
      const px = (size / VIEW) * RADIUS;
      const values = {
        uR: [size, size], uC: [(MIDDLE.x / VIEW) * size, (1 - MIDDLE.y / VIEW) * size], uS: px, uT: s.time, uQ: s.stageTime, uCol: rgb(def.color),
        uOff: [s.x, s.y], uP: [s.gaze.x, s.gaze.y], uVel: [s.vx / (1 + 0.3 * Math.hypot(s.vx, s.vy)), s.vy / (1 + 0.3 * Math.hypot(s.vx, s.vy))], uV: s.voice, uNr: s.near, uGo: s.going, uFace: s.facing, uImp: s.impact, uWind: s.wind, uSpark: s.spark,
        uSize: s.size, uWide: s.wide, uTall: s.tall, uTilt: (s.tilt * Math.PI) / 180,
        uG: clamp((px / 300) * 0.9 + 0.15, 0.32, 2.2) * (def.gain || 1),
        uGround: clamp(s.ground, 0, 1), uGroundY: GROUND, uPool: def.pool || [0.84, 1.1, 1.7], uBloom: def.bloom || 0.85, uExpose: def.exposure || 1.35,
      };
      for (const [key, name] of Object.entries(UNIFORM_OF)) values[name] = s[key];
      for (const key of Object.keys(def.channels || {})) values["x_" + key] = s[key];
      for (const key of Object.keys(s.flows)) values["t_" + key] = s.flows[key];

      gl.bindFramebuffer(gl.FRAMEBUFFER, scene.f);
      gl.viewport(0, 0, size, size);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      for (const layer of layers) {
        gl.useProgram(layer.program.p);
        give(layer.program, values);
        gl.blendFunc(gl.ONE, layer.kind === "field" ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE);
        if (layer.kind === "field") gl.drawArrays(gl.TRIANGLES, 0, 3);
        else if (layer.kind === "points") gl.drawArrays(gl.POINTS, 0, px < 150 ? Math.round(layer.count * 0.6) : layer.count);
        else gl.drawArraysInstanced(gl.TRIANGLES, 0, layer.corners || 6, layer.count);
      }
      gl.disable(gl.BLEND);
      gl.activeTexture(gl.TEXTURE0);
      gl.viewport(0, 0, one.w, one.h);
      gl.useProgram(blur.p);
      const r = Math.max(0.35, px / 330);
      let from = scene;
      for (const [to, d] of [[one, [r / one.w, 0]], [two, [0, r / one.h]], [one, [(2.6 * r) / one.w, 0]], [two, [0, (2.6 * r) / one.h]]]) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, to.f);
        gl.bindTexture(gl.TEXTURE_2D, from.t);
        gl.uniform2f(blur.u.d, d[0], d[1]);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        from = to;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, size, size);
      gl.useProgram(composite.p);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, two.t);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, scene.t);
      // The small picture's own smaller copies tell where the light is, softly.
      gl.activeTexture(gl.TEXTURE1);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(composite.u.t, 0);
      gl.uniform1i(composite.u.b, 1);
      give(composite, values);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindTexture(gl.TEXTURE_2D, two.t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      return true;
    }

    function dispose() {
      gone = true;
      canvas.removeEventListener("webglcontextlost", lost);
      const end = gl.getExtension("WEBGL_lose_context");
      if (end && !gl.isContextLost()) end.loseContext();
    }

    wait(check);
    return { draw, dispose, gl };
  }

  // The size it is drawn at, in pixels: finer than the screen, or its filaments turn to mush at pet size.
  const drawSize = (cssPx, ratio, quality) => Math.round(clamp(cssPx * ratio * 1.5, 420, 960) * quality / 4) * 4;

  const ASLEEP = new Set(["sleep", "doze", "mini-sleep"]);

  // Runs a presence on a loaded file of its theme; the same surface as NyxPetRig.createRig.
  function createPresence(d) {
    const { doc, def, where, requestFrame, cancelFrame, now } = d;
    const reducedMotion = d.reducedMotion || (() => false);
    const mind = createMind(def, { stage: d.stage, random: d.random });
    const still = doc.getElementById("still");
    const holder = doc.createElementNS("http://www.w3.org/2000/svg", "foreignObject");
    for (const [key, value] of [["width", VIEW], ["height", VIEW]]) holder.setAttribute(key, value);
    const canvas = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    canvas.style.cssText = "display:block;width:" + VIEW + "px;height:" + VIEW + "px";
    let frame = null;
    let last = null;
    let place = null;
    let busyUntil = 0;
    let paused = false;
    let live = false;
    let stopped = false;
    let quality = 1;
    let slow = 0;

    const drawing = createDrawing(canvas, def, {
      onReady() { if (!stopped) { live = true; start(); } },
      onLost() {
        const was = stopped;
        stop();
        holder.remove();
        if (still) still.removeAttribute("display");
        if (!was && d.onLost) d.onLost();
      },
    });
    if (!drawing) return null;
    holder.appendChild(canvas);

    function paint(s) {
      const w = where();
      const ratio = (d.pixelRatio && d.pixelRatio()) || 1;
      if (!drawing.draw(s, drawSize(w.scale * VIEW, ratio, quality))) return;
      if (!holder.parentNode) {
        doc.documentElement.appendChild(holder);
        if (still) still.setAttribute("display", "none");
      }
    }

    // Full speed while something happens, 30 frames a second at rest, 15 asleep.
    function gap(t) {
      if (t < busyUntil) return 0;
      return ASLEEP.has(mind.state().stage) ? 60 : 27;
    }

    function tick() {
      frame = requestFrame(tick);
      const t = now();
      const w = where();
      if (place && (w.x !== place.x || w.y !== place.y)) busyUntil = Math.max(busyUntil, t + 400);
      place = w;
      if (last !== null && t - last < gap(t)) return;
      if (reducedMotion()) { halt(); paint(mind.settle(1.2)); return; } // switched on while it moves
      const dt = last === null ? 1 / 60 : (t - last) / 1000;
      // A slow computer gets a coarser drawing rather than a stuttering one.
      if (last !== null && t < busyUntil && dt < 0.3) {
        slow = dt > 0.028 ? slow + 1 : Math.max(0, slow - 0.5);
        if (slow > 45 && quality > 0.55) { quality *= 0.82; slow = 0; }
      }
      last = t;
      paint(mind.update(dt, w));
    }

    function start() {
      if (frame !== null || paused || !live || stopped) return;
      if (reducedMotion()) { paint(mind.settle(1.2)); return; }
      last = null;
      frame = requestFrame(tick);
    }

    function halt() {
      if (frame !== null) cancelFrame(frame);
      frame = null;
    }

    function stop() {
      if (stopped) return;
      stopped = true;
      halt();
      drawing.dispose();
    }

    return {
      presence: true,
      setPose(stage) {
        mind.setStage(stage);
        busyUntil = now() + 1800;
        if (live && !paused && reducedMotion()) paint(mind.settle(1.2));
        else start(); // switched off again
      },
      windup() { mind.windup(); busyUntil = now() + 800; },
      spark() { mind.kick(); busyUntil = now() + 1200; },
      setLevel(value) { mind.setLevel(value); },
      // The cursor in drawing units, as the pointer feed sends it.
      setPointer(p) {
        if (!p || !p.inside) { mind.setPointer(null); return; }
        const at = { x: (p.x - MIDDLE.x) / RADIUS, y: -(p.y - MIDDLE.y) / RADIUS };
        mind.setPointer(at);
        if (Math.hypot(at.x, at.y) < 3) busyUntil = Math.max(busyUntil, now() + 600);
      },
      setPaused(value) { paused = !!value; if (paused) halt(); else start(); },
      stop,
    };
  }

  const api = {
    createPresence, createMind, createDrawing, stageOf, drawSize, STAGES, LOOKS, CHANNELS, VIEW, RADIUS, MIDDLE, GROUND,
    // What the stages are written with. beat: 1 at every start, fading; hump: up to 1 at peak and down again; ease: 0 to 1 over seconds.
    tools: {
      clamp, lerp, smooth, TAU,
      beat: (t, every, fade = 4) => Math.exp(-((t % every) / every) * fade),
      hump: (t, start, peak, end) => smooth(start, peak, t) * (1 - smooth(peak, end, t)),
      ease: (t, seconds) => smooth(0, seconds, t),
      wave: (t, hz, phase = 0) => Math.sin((t * hz + phase) * TAU),
    },
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.NyxPresence = api;
    root.NyxPresences = root.NyxPresences || {}; // the files of src/nyx-presences put themselves in here
  }
})(typeof globalThis !== "undefined" ? globalThis : null);
