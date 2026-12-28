"use strict";

// Quorum: a cube of light tiles in twenty-seven pieces that keeps solving itself, with something inside that presses on the walls.

(function initQuorum(root) {
  const { NyxPresence } = root;
  const { clamp, smooth, beat, hump, ease, wave } = NyxPresence.tools;

  // Where the cube is seen from; both layers use it. x_face turns it from a corner to a flat side.
  const VIEW = String.raw`
float face01(){return clamp(x_face,0.,1.);}
// Seen from a little below, so that it looms; from above as soon as its top has something to show.
float above(){return clamp(max(max(x_slab*1.3,max(abs(x_stair)*1.8,x_swell*1.4)),x_orbit),0.,1.);}
vec3 view(vec3 p){float f=face01();p.xz*=rot(mix(.7+.13*sin(uT*.21),0.,f)+x_yaw);p.yz*=rot(mix(mix(-.46,.55,above()),0.,f));float g=.45+.3*f;p.yz*=rot(-uP.y*.7*g);p.xz*=rot(-uP.x*.9*g);return p*.8;}
`;

  // One instance is one tile: 27 pieces x 6 sides x 81 tiles. place() says where a point of the solved cube is now;
  // the middle of the tile and two points beside it go through it, so the tiles turn with whatever the pieces do.
  const TILES = VIEW + String.raw`out vec4 vC;out vec2 vQ;out float vD;
vec3 cc,n0;float cid,rnd,turnAt,crest,rollA;int turnAxis;
vec3 place(vec3 L){
 vec3 C=cc*(.545+.42*x_apart);
 C+=n0*step(.5,dot(cc,n0))*.36*x_open;
 vec3 p=C+L;
 // One layer turns at a time; past a speed of 1 the other layers turn against it.
 if(turnAxis==0)p.yz*=rot(turnAt);else if(turnAxis==1)p.xz*=rot(turnAt);else p.xy*=rot(turnAt);
 // Unfolded: the three layers stand side by side like a folding screen.
 float fn=clamp(x_fan,0.,1.);if(fn>.001){float s=cc.z;vec3 q=(vec3(cc.xy*.545,0.)+L*vec3(1.,1.,.4))*.72;
  if(abs(s)>.5){float r=q.x+s*.6,a=.5;q=vec3(s*.6+r*cos(a)-s*q.z*sin(a),q.y,abs(r)*sin(a)+q.z*cos(a));}p=mix(p,q,fn);}
 // In orbit: every piece leaves its place and goes round what was inside.
 float two=mod(cid,2.),k=two>.5?(cid-(cid>13.?3.:1.))*.5:cid*.5,late=two>.5?rnd*.3:.6+rnd*.12; // the twelve edges go first and farthest

 float o=smoothstep(late,late+.28,x_orbit);
 if(x_toss>.001){float f=fract(uT*.3+k*.4167);o=mix(o,two>.5?smoothstep(0.,.2,f)*(1.-smoothstep(.62,.88,f)):0.,min(x_toss,1.));} // thrown: the edges leave one after another and come home
 if(o>.001){float a=k/(two>.5?12.:14.)*TAU+uT*(two>.5?-.5:.65);
  vec3 l=L;l.xy*=rot(uT*.6+rnd*9.);l.yz*=rot(uT*.45+rnd*5.);vec3 q=vec3(cos(a),0.,sin(a))*(two>.5?1.3+.25*x_toss:.9);q.y+=.07*sin(a*2.+uT);q.xy*=rot(two>.5?.2:-.12);q.yz*=rot(1.35*x_face);
  q+=l*(cid==13.?0.:.5);p=mix(p,q,o);}
 p.y+=x_stair*(cc.x-cc.z)*.27;
 p.y*=(1.-.84*x_slab)*(1.+uV*uM*2.6*abs(sin(p.x*5.5+uT*5.)*sin(p.x*3.1-uT*3.7+1.)));p.xz*=1.+.14*x_slab;
 p.y+=crest*.62;p.y-=x_hang*(1.-cc.y)*.19;
 p.xz*=rot(x_wring*p.y);
 // It walks by falling over its own edge, without slipping: every quarter turn it is the same cube again.
 if(x_roll>.001){p.xy*=rot(-rollA);p.y+=.807*(cos(rollA)+abs(sin(rollA))-1.);}
 return p;}
void main(){uint id=uint(gl_InstanceID);int v=gl_VertexID,cb=int(id)/486,fc=(int(id)/81)%6,tl=int(id)%81;
 cc=vec3(cb%3,(cb/3)%3,cb/9)-1.;cid=float(cb);rnd=h(uint(cb),71u);
 vec2 q=vec2(v==1||v==2||v==4?1.:-1.,v==2||v==4||v==5?1.:-1.);vQ=q;
 vec2 g=vec2(tl%9,tl/9)-4.;float sg=fc<3?1.:-1.;int ax=fc%3;
 n0=ax==0?vec3(sg,0,0):ax==1?vec3(0,sg,0):vec3(0,0,sg);vec3 t1=ax==0?vec3(0,1,0):ax==1?vec3(0,0,1):vec3(1,0,0),t2=cross(n0,t1);
 float cd=cc.x-cc.z-x_crest;crest=x_swell*exp(-cd*cd*.8);rollA=(acos((1.-2.*fract(t_tread))*.70711)-TAU*.125)*clamp(x_roll,0.,1.);
 float outer=step(.5,dot(cc,n0));
 float calm=1.-clamp(max(max(abs(x_well)*1.4,abs(x_stair)*3.),max(x_fan,x_slab*1.6)),0.,1.);
 float ph=floor(t_turn);turnAxis=int(mod(ph,3.));turnAt=smoothstep(.12,.88,fract(t_turn))*TAU*.25;
 float ly=floor(h(uint(ph),5u)*3.)-1.,at=turnAxis==0?cc.x:turnAxis==1?cc.y:cc.z;
 float mine=abs(at-ly)<.1?1.:-smoothstep(1.15,1.45,x_turn);turnAt*=mine*calm*smoothstep(0.,.15,x_turn);
 vec3 L=n0*.262+(t1*g.x+t2*g.y)*.058,home=cc*.545+L;
 // The front goes down in square steps, or comes out in them.
 float sq=max(abs(home.x),abs(home.y))/.8,stp=floor((1.-min(sq,.999))*7.)/6.,front=outer*step(1.5,float(fc))*step(float(fc),2.5);
 float heard=x_hear*sin(stp*7.-uT*5.);L.z+=front*(heard*.05-x_well*stp*1.05); // a sound goes down the steps
 vec3 c=place(L),a1=place(L+t1*.03)-c,a2=place(L+t2*.03)-c;
 c=view(c);vec3 z0=view(vec3(0));a1=view(a1)-z0;a2=view(a2)-z0;
 vec3 n=cross(a1,a2);float nl=length(n);n=nl>1e-7?n/nl:vec3(0,0,1);
 vec3 p=c+(a1*q.x+a2*q.y)*.98;
 // One piece stands off toward what it attends to.
 float lone=cb==26?smoothstep(0.,1.,x_lone):0.,knock=clamp(x_lone-1.,0.,1.);
 if(cb==26){vec3 l=L;l.xz*=rot(uT*.8);l.yz*=rot(.5);vec3 m=vec3(uP*(1.-.12*uNr),.7+.4*uNr)+l*(.92+.2*uNr+.5*knock),e1=t1,e2=t2;e1.xz*=rot(uT*.8);e1.yz*=rot(.5);e2.xz*=rot(uT*.8);e2.yz*=rot(.5);vec3 nn=n0;nn.xz*=rot(uT*.8);nn.yz*=rot(.5);
  n=mix(n,nn,lone);p=mix(p,m+(e1*q.x+e2*q.y)*.027,lone);c=mix(c,m,lone);}
 float loose=clamp(max(max(x_apart*2.,x_orbit*2.),max(lone*2.,max(x_fan,max(abs(x_stair)*1.6,max(x_swell,x_hang))))),0.,1.);
 if(distance(cc+n0,vec3(1))<.1)loose=max(loose,clamp(x_lone,0.,1.));
 // What is inside presses where it attends.
 vec3 m=vec3(uP*.72,.5+uNr*.25);float ds=dot(c-m,c-m),pr=exp(-ds*5.)*x_press*(1.-lone)*smoothstep(-.25,.2,n.z);p+=n*pr*.13;
 // Rows out of register; where the scan has been they are back in place.
 float going=smoothstep(0.,.3,x_scan),pass=fract(t_scan),at0=-1.6+3.2*pass;
 float row=floor((home.y+.82)/.0606),slot=floor(uT*7.+h(uint(row),3u)*5.),j=h(uint(row)+uint(slot)*41u,8u);
 float wrong=x_shift*mix(1.,smoothstep(at0-.05,at0+.1,c.x)*smoothstep(0.,.25,pass),going)*step(.45,j);p.x+=wrong*(h(uint(row)+uint(slot)*17u,9u)-.5)*.75;
 // The vote: agreement climbs from the ground, each tile turning over as it is won.
 float when=(home.y+.82)*.5+.32*h(id,31u),dv=x_vote-when,edge=exp(-dv*dv*130.)*step(.001,x_vote)*(1.-clamp(x_hush,0.,1.)),yes=smoothstep(0.,.05,dv)*step(.001,x_vote)*exp(-max(dv,0.)*3.2*x_cool);p+=n*edge*.07;
 // The pieces lag behind when it is carried off, the lowest most, and single tiles are lost on the way.
 p.xy-=uVel*((.035+.03*x_hang*(1.-cc.y))*(1.-cc.y)*(1.-clamp(x_roll,0.,1.))+.09*(1.-.7*x_hang)*min(dot(uVel,uVel)*.4,1.5)*pow(h(id,33u),26.));
 float im=sin(c.x*7.+uT*.5+sin(c.y*5.-uT*.3)*2.)*sin(c.y*8.-uT*.4+sin(c.z*6.)*1.5);
 float lit=.5+.5*max(0.,dot(n,vec3(-.45,.62,.64)));
 float rim=step(3.5,max(abs(g.x),abs(g.y)));
 float al=(.1+.34*smoothstep(.1,.9,im))*(1.+.7*clamp(uA,0.,1.))*(.5+.95*lit*lit)+.1*rim*lit+min(pr,1.)*(.35+.5*min(pr,1.))*(1.-.6*loose);
 al+=.9*step(.992,h(id,uint(uT*2.+h(id,1u)*7.)));
 float ring=front*abs(x_well);al+=ring*((.12+.55*stp*stp)*(1.-.45*x_hear)+.8*max(heard,0.)*heard*heard)+ring*.35*step(.5,fract((1.-min(sq,.999))*7.*.5));
 al+=(edge*.95+yes*.4*lit)*(1.-.45*loose);
 float sc=c.x-at0;float beam=exp(-sc*sc*420.)*going;al+=beam*1.7*max(outer,x_fan);
 // Unfolded, it has lines on it; what the light has passed stays lit.
 if(x_fan>.01){float col=floor(c.x/.036),line=floor(home.y/.0606+20.);al+=x_fan*step(1.5,mod(line,3.))*step(.3,h(uint(floor(col/4.)+40.)+uint(line)*53u,14u))*(.16+.5*smoothstep(-.1,.02,at0-c.x)*going*(1.-smoothstep(.88,1.,pass)))*step(.5,n.z);}
 al+=crest*.35*lit;al+=uV*uM*.8*step(.45,h(id,uint(uT*9.)))*smoothstep(.0,.5,.2+uV-abs(c.y)*.6);
 al+=lone*(.9+.5*uNr+2.*knock)*lit*lit+uSpark*.4+clamp(x_orbit,0.,1.)*.4*lit*lit;
 al*=n.z>0.?1.:.16;al*=mix(mix(.2,.06,clamp(max(abs(x_well),x_open),0.,1.)),1.,max(outer,max(clamp(max(max(x_orbit*2.,lone*2.),x_fan),0.,1.),loose*.45)));
 vec3 hot=mix(uCol,vec3(1.,.13,.08),clamp(uA,0.,1.)*(.45+.55*step(.4,h(id,uint(uT*5.)+40u))));
 vec3 col=mix(hot,vec3(1),clamp(pr*.8+edge*.8+beam*.7+lone*.25+ring*stp*.5,0.,.8)*(1.-.6*clamp(uA,0.,1.)));
 float d=h(id,9u),f=smoothstep(d*.6,d*.6+.4,uF);p=mix(p*(1.5+d*.9)+sph(d,h(id,12u))*.35,p,f*f*(3.-2.*f));
 al*=smoothstep(0.,.8,uF)*mix(.2,1.,uW);vC=vec4(col,al);vD=(n.z>0.?.85:.35)*max(max(outer,loose),.25)*smoothstep(.1,.9,uF)*mix(.5,1.,uW);gl_Position=proj(p);}
`;
  const TILE = "in vec4 vC;in vec2 vQ;in float vD;out vec4 o;void main(){vec2 q=abs(vQ);float m=max(q.x,q.y),k=m<.88?.8+.45*step(.62,m):.22;o=vec4(vC.rgb*vC.a*k,vD);}";

  // What is inside. It has no shape of its own and is only seen when the walls let it.
  const INSIDE = VIEW + String.raw`out vec4 vC;
void main(){uint id=uint(gl_VertexID);float b=h(id,2u),c=h(id,3u),d=h(id,4u),e=h(id,5u);
 float seen=clamp(max(max(smoothstep(0.,.35,x_open),x_orbit*1.3),max(x_apart*.8,x_well*.5)),0.,1.);
 vec3 s=sph(b,c);float w=sin(s.x*6.+uT*1.3+sin(s.y*5.-uT))*sin(s.y*7.-uT*.9+s.z*4.);
 float R=.2+.13*w+.32*pow(max(0.,w),4.)*d+.12*uV+.1*uSpark;vec3 p=s*R*(.55+.45*sqrt(d));p.xz*=rot(uT*.5+p.y*4.);
 p=view(p)+vec3(uP*.12,0.);vec3 col=mix(mix(uCol,vec3(1.,.13,.08),clamp(uA,0.,1.)),vec3(1),.35+.4*step(.8,e));
 vC=vec4(col*seen*(.35+.5*max(0.,w)+uV)*(1.+.9*clamp(x_vote-.5,0.,1.)*clamp(x_open*3.,0.,1.))*mix(.2,1.,uW)*smoothstep(.2,.9,uF),1.);gl_Position=seen<.01?vec4(3.,3.,0.,1.):proj(p);gl_PointSize=max(1.,uS/250.*(1.4+p.z));}`;

  const breathe = (t) => 0.02 * wave(t, 0.15);
  const loop = (t, every) => (t % every) / every;
  // A vote is carried from the ground up, holds, and is put again.
  const ballot = (t, every, held = 0.18) => { const f = loop(t, every); return 1.5 * smooth(0, 1 - held, f) * (1 - smooth(0.92, 1, f)); };
  const hush = (t, every) => { const f = loop(t, every); return f > 0.5 ? smooth(0.82, 0.9, f) : 1 - smooth(0, 0.04, f); };

  const def = {
    id: "quorum",
    name: "Quorum",
    collection: "The Minds",
    description: "Thirteen thousand tiles of light in one cube that keeps solving itself. They vote on everything, and something inside presses against the wall nearest your hand.",
    color: "#8fc4ff",
    feel: { lean: 7, squash: 0.2 },
    channels: {
      turn: { rest: 0.32, hz: 2, flow: true }, // layer twists a second; past 1 the other layers turn against it
      apart: { rest: 0, hz: 2.6, damping: 0.6 }, // the twenty-seven come loose
      wring: { rest: 0, hz: 1.8, damping: 0.7 }, // wrung like a cloth, radians a unit of height
      slab: { rest: 0, hz: 1.4, damping: 0.8 }, // pressed flat; below 0 drawn tall
      fan: { rest: 0, hz: 1.5 }, // unfolded into a screen of three leaves
      stair: { rest: 0, hz: 2.2, damping: 0.7 }, // its columns stand as steps
      orbit: { rest: 0, hz: 1.4 }, // the pieces circle what was inside
      open: { rest: 0, hz: 2, damping: 0.7 }, // its six walls stand off, hollow
      well: { rest: 0, hz: 2.2, damping: 0.65 }, // the front sinks in square steps; below 0 it comes out at you
      face: { rest: 0, hz: 1.7 }, // turned from a corner to a flat side
      yaw: { rest: 0, hz: 2.2 }, // turned further, radians
      lone: { rest: 0, hz: 3.6, damping: 0.7 }, // one piece stands off toward what it attends to; past 1 it knocks
      shift: { rest: 0, hz: 5 }, // rows out of register
      scan: { rest: 0, hz: 3, flow: true }, // a plane of light goes through, left to right: passes a second
      vote: { rest: 0, hz: 7 }, // how far agreement has climbed
      cool: { rest: 0, hz: 3 }, // what has been agreed goes dark again behind the vote
      hush: { rest: 0, hz: 7 }, // hides the front while the vote is put back to nothing
      toss: { rest: 0, hz: 2 }, // the edge pieces leave in turn, go round and come home
      swell: { rest: 0, hz: 3 }, // one row of columns stands up...
      crest: { rest: 0, hz: 3 }, // ...this one: -2 the left corner, 2 the right
      hang: { rest: 0, hz: 2.4, damping: 0.6 }, // held by the top layer, the other two on a string under it
      roll: { rest: 0, hz: 2.4 }, // it goes over its edges
      tread: { rest: 0, hz: 4, flow: true }, // quarter turns a second, to the right
      hear: { rest: 0, hz: 3 }, // rings go down the steps of the hollow
      press: { rest: 1, hz: 3 }, // how hard the thing inside leans on the wall
    },
    layers: [
      { kind: "points", count: 9000, vertex: INSIDE },
      { kind: "tiles", count: 13122, corners: 6, vertex: TILES, fragment: TILE },
    ],
    still: { "work-1": 0.7, "work-3": 1.7, walk: 2.15, "poke-left": 0.28, "poke-right": 0.28, wave: 0.75, double: 0.65, jump: 0.4, annoyed: 0.9, "mini-enter": 0.45, wake: 0.8, yawn: 1.6, collapse: 0.45, flourish: 3, survey: 3.4, settle: 3.2, read: 1.25, sweep: 1.05, attention: 2.9 },

    // It turns a flat side that way and the side opens: a lens with nobody behind it.
    look: (x, y, t) => ({ face: 0.8, well: 0.75 + 0.05 * wave(t, 0.3), x: x * 0.08, y: y * 0.08, turn: 0, press: 0.6 }),

    stages: {
      idle: (t) => ({ y: breathe(t), press: 1 + 0.25 * wave(t, 0.23) }),
      // It comes apart around what it holds, lets the pieces circle, and closes over it again.
      flourish: (t) => ({ apart: 0.35 * hump(t, 0, 0.7, 1.8), orbit: hump(t, 0.6, 2.2, 5.2), turn: 0.2, y: 0.04 * ease(t, 1), size: 1 - 0.06 * hump(t, 0.6, 2, 5), press: 0.4, gazeX: 0.25 * wave(t, 0.2), gazeY: -0.4 * hump(t, 0.4, 1.6, 5), track: 0, wander: 0, vote: 1.5 * hump(t, 4.2, 4.9, 5.7), hush: hump(t, 4.8, 5, 5.9) }),
      // The walls stand off and the thing inside takes a slow look round.
      survey: (t) => ({ open: hump(t, 0.1, 1.2, 6.1), turn: 0, yaw: 0.75 * Math.sin(t * 0.97), gazeX: 0.9 * wave(t, 0.155), gazeY: 0.3 * wave(t, 0.31), track: 0, wander: 0, press: 0.5, size: 0.9, y: breathe(t) }),
      // It wrings itself out, slowly, and stands straight again.
      settle: (t) => ({ wring: 1.5 * hump(t, 0.2, 2.8, 6.3), slab: -0.42 * hump(t, 0.2, 2.6, 6), turn: 0, press: 0.3, light: 0.9, size: 0.92, wander: 0.3 }),
      roam: (t, b) => ({ apart: 0.2 + 0.05 * wave(t, 0.3), turn: 0.9, gazeX: b.facing * 0.7, track: 0, wander: 0, y: 0.06 * wave(t, 0.4), size: 0.92 }),

      // One twist after another; no answer yet.
      think: (t) => ({ think: 0.8, turn: 1, apart: 0.1 + 0.05 * wave(t, 0.5), gazeX: 0.45 * wave(t, 0.37), gazeY: 0.55, press: 1.4, track: 0, wander: 0 }),
      // It comes loose, the vote goes through it from the ground up, and it snaps shut; then the next question.
      "work-1": (t) => { const f = loop(t, 2.2); return { turn: 1, apart: 0.34 * smooth(0, 0.16, f) * (1 - smooth(0.6, 0.74, f)), size: 0.94 + 0.05 * hump(f, 0.7, 0.8, 1), vote: ballot(t, 2.2, 0.3), hush: hush(t, 2.2), cool: 1, gazeY: -0.3, track: 0.15, wander: 0.2, press: 0.5 }; },
      "work-2": (t) => ({ stair: 0.62 * wave(t, 0.6), turn: 0, vote: ballot(t, 1.67), hush: hush(t, 1.67), cool: 0.8, size: 0.88, press: 0.5, track: 0.1, wander: 0.2 }),
      "work-3": (t) => ({ turn: 2.4, apart: 0.55 + 0.1 * wave(t, 0.8), vote: ballot(t, 1.2), hush: hush(t, 1.2), cool: 0.6, size: 0.84, press: 0.25, track: 0, wander: 0.2, tilt: 3 * wave(t, 0.35) }),
      // Some of the pieces are always out, going round the rest; others come home for them.
      juggle: (t) => ({ orbit: 0.3, toss: 1, turn: 0, size: 0.94, tilt: 6 * wave(t, 0.35), gazeY: -0.35, press: 0.2, track: 0, wander: 0 }),
      "juggle-2": (t) => ({ orbit: 1, face: 0.9, turn: 0.4, size: 0.9 + 0.05 * wave(t, 0.7), tilt: 9 * wave(t, 0.3), y: 0.04 * wave(t, 0.6), press: 0.2, track: 0, wander: 0 }),

      error: (t) => ({ shift: 0.7 + 0.4 * beat(t, 1.1), alarm: 0.85, turn: 0, tilt: 9, y: -0.08, apart: 0.08 * beat(t, 1.1), press: 0.3, light: 0.85 + 0.3 * beat(t, 1.1), track: 0.2, wander: 0 }),
      // Carried without a voice against: it stands solved, all of it alight.
      attention: (t) => ({ vote: 1.5 * ease(t, 0.7), turn: 0, press: 0.2, open: 0.42 * ease(t, 0.9) + 0.45 * hump(t % 2.4, 0.1, 0.5, 1.9), y: 0.1 * hump(t % 2.4, 0.1, 0.5, 1.8), size: 0.9, light: 1.15, wander: 0, gazeY: 0.15, track: 0.4 }),
      // One of them is sent out to you.
      notification: (t) => ({ lone: 1 + 0.8 * hump(t % 1.5, 0.1, 0.22, 0.4) + 0.8 * hump(t % 1.5, 0.42, 0.54, 0.95), provoke: 0.6, size: 0.93, light: 0.9, gazeX: 0.62, gazeY: 0.62, turn: 0, near: 0.5, stair: 0.12 * beat(t, 1.2), track: 0.35, wander: 0, press: 0.4 }),
      // A plane of light goes through and leaves every row straight behind it.
      sweep: (t) => ({ shift: 0.8, scan: 0.5, face: 0.55, turn: 0, press: 0, track: 0, wander: 0, x: 0.05 * wave(t, 0.5) }),
      // Pressed into a plinth, with a piece of something lying heavy on it.
      carry: (t) => { const k = beat(t, 1.5, 3); return { slab: 0.5 + 0.26 * k, stair: 0.13 * wave(t, 1 / 3), y: -0.27 - 0.1 * k, lone: 1, gazeY: 0.42 - 0.1 * k, turn: 0, press: 0, tilt: 5 * wave(t, 1 / 3), track: 0, wander: 0 }; },

      yawn: (t) => ({ face: 0.85 * hump(t, 0, 0.8, 3), well: 1.7 * hump(t, 0.35, 1.7, 2.8) - 0.12 * hump(t, 0, 0.2, 0.5), slab: 0.14 * hump(t, 0, 0.3, 0.8) - 0.55 * hump(t, 0.4, 1.7, 2.8), size: 1 - 0.1 * hump(t, 0.2, 1.6, 2.9), gazeY: 0.55 * hump(t, 0.3, 1.6, 2.7), gazeX: 0.25, turn: 0, light: 1 - 0.35 * ease(t, 2.8), press: 0.2, track: 0, wander: 0.2 }),
      doze: (t) => ({ slab: 0.4 + 0.06 * wave(t, 0.11), y: -0.38, wring: 0.25 * wave(t, 0.07), turn: 0, light: 0.5 + 0.08 * wave(t, 0.11), press: 0.4, gazeY: -0.5, rate: 0.6, track: 0.1, wander: 0.2 }),
      collapse: (t) => ({ slab: 0.95 * smooth(0.15, 0.7, t), apart: 0.4 * hump(t, 0, 0.3, 1), stair: 0.35 * hump(t, 0.05, 0.4, 0.9), y: -0.52 * smooth(0.15, 0.75, t), light: 1 - 0.55 * ease(t, 1.2), turn: 0, press: 0, track: 0, wander: 0 }),
      // Pressed down to a dark slab. Now and then one tile is still awake.
      sleep: (t) => ({ slab: 0.95 + 0.03 * wave(t, 0.09), y: -0.52, light: 0.32 + 0.12 * wave(t, 0.09), turn: 0, press: 0.5 + 0.4 * wave(t, 0.09), rate: 0.5, track: 0, wander: 0 }),
      wake: (t) => ({ slab: 0.95 * (1 - ease(t, 0.55)) - 0.35 * hump(t, 0.35, 0.8, 1.4), y: -0.52 * (1 - ease(t, 0.6)), light: 0.4 + 0.7 * ease(t, 0.7), vote: 1.5 * smooth(0.3, 0.95, t) * (1 - smooth(1.2, 1.5, t)), hush: hump(t, 1, 1.15, 1.8), wring: 0.8 * hump(t, 0.3, 0.7, 1.4), turn: 0, track: 0.4 }),

      // Held by the top, the rest hangs.
      drag: (t, b) => ({ hang: 1, wring: clamp(b.vx * 0.05, -0.2, 0.2), press: 0.4, size: 0.76, y: 0.2, tilt: clamp(b.vx * 1.5, -10, 10), gazeY: 0.8, turn: 0, track: 0, wander: 0, ground: 0 }),
      "poke-left": (t) => ({ x: 0.26 * hump(t, 0, 0.14, 0.9), tilt: 13 * hump(t, 0, 0.16, 1), stair: 0.6 * hump(t, 0, 0.12, 0.8), shift: 0.35 * hump(t, 0, 0.08, 0.45), press: 0.2 + 1.7 * hump(t, 0.2, 0.5, 1.4), gazeX: -0.95, turn: 0, track: 0, wander: 0 }),
      "poke-right": (t) => ({ x: -0.26 * hump(t, 0, 0.14, 0.9), tilt: -13 * hump(t, 0, 0.16, 1), stair: -0.6 * hump(t, 0, 0.12, 0.8), shift: 0.35 * hump(t, 0, 0.08, 0.45), press: 0.2 + 1.7 * hump(t, 0.2, 0.5, 1.4), gazeX: 0.95, yaw: 0.17, turn: 0, track: 0, wander: 0 }),
      // The front comes out at you, step by step.
      annoyed: (t) => { const k = 1 - smooth(1.6, 2.15, t); return { alarm: k, face: 0.8 * k, well: 0.5 * hump(t, 0, 0.14, 0.3) - 1.15 * smooth(0.2, 0.45, t) * k, provoke: 0.9 * k, near: k, size: 1 + 0.05 * wave(t, 6) * k, yaw: (0.4 + 0.14 * wave(t, 0.9)) * k, turn: 0, press: 1 - k, track: 1, wander: 0, x: 0.012 * wave(t, 9) * k }; },
      double: (t) => ({ apart: 0.75 * hump(t, 0.02, 0.3, 1), yaw: 3.1416 * hump(t, 0, 0.7, 1.8), size: 1 - 0.2 * hump(t, 0, 0.35, 1.2), y: 0.14 * hump(t, 0, 0.4, 1.2), turn: 0, vote: 1.5 * hump(t, 0.6, 1.2, 1.8), hush: hump(t, 1.1, 1.25, 2.1), wander: 0 }),

      walk: (t, b) => ({ roll: 1, tread: b.vx / 1.26, face: 1, tilt: -clamp(b.vx * 2.1, -1.6, 1.6) * 7, size: 0.9, y: -0.42, gazeX: b.facing * 0.4, gazeY: 0.1, turn: 0, press: 0.6, track: 0, wander: 0 }),
      run: (t, b) => { const k = wave(b.travelled, 0.4); return { slab: 0.34 + 0.14 * k, wide: 1.1 - 0.08 * k, yaw: -0.7 * b.facing, gazeX: b.facing, gazeY: -0.05, x: -0.1 * b.facing, turn: 0, apart: 0.16 - 0.16 * k, press: 1.3, y: 0.07 * wave(b.travelled, 0.4, 0.25), track: 0, wander: 0 }; },
      jump: (t) => ({ slab: -0.5, apart: 0.16, wring: 0.9 * ease(t, 0.6), size: 0.86, gazeY: 0.9, turn: 0, press: 1.3, track: 0, wander: 0, ground: 0 }),
      fall: (t) => ({ apart: 0.34, stair: 0.3 * wave(t, 1.6), slab: -0.15, size: 0.82, gazeY: -0.95, shift: 0.1, turn: 0, press: 1.4, track: 0, wander: 0, ground: 0 }),
      // The columns stand up one after another and sit down again, across and back: a wave as a crowd does it.
      wave: (t) => { const k = smooth(0, 0.2, t) * (1 - smooth(1.7, 2.15, t)); return { swell: k, crest: -2.4 * Math.cos(t * 1.15 * 6.2832), size: 1 - 0.12 * k, y: -0.14 * k, tilt: -7 * Math.cos(t * 1.15 * 6.2832) * k, turn: 0, press: 1 - 0.8 * k, gazeX: 0, gazeY: 0.2 * k, track: 0, wander: 0 }; },
      // Its columns let themselves down over the edge.
      perch: (t) => ({ stair: 0.85 + 0.04 * wave(t, 0.2), size: 0.88, y: breathe(t) - 0.05, turn: 0, gazeY: -0.35, press: 0.45, wander: 0.9 }),

      "mini-idle": (t) => ({ x: -0.42, size: 0.72, y: breathe(t), gazeX: -0.7, track: 0.5, wander: 0.4, ground: 0 }),
      "mini-enter": (t) => ({ x: 0.7 - 1.12 * ease(t, 0.7), size: 0.72, apart: 0.6 * hump(t, 0, 0.35, 1.1), yaw: -1.57 * (1 - ease(t, 0.9)), gazeX: -0.8, turn: 0, track: 0, wander: 0, ground: 0 }),
      "mini-enter-sleep": (t) => ({ x: 0.6 - 1 * ease(t, 1.2), size: 0.7, slab: 0.92 * smooth(0.5, 1.7, t), y: -0.35 * smooth(0.5, 1.7, t), light: 0.85 - 0.45 * ease(t, 1.8), turn: 0, press: 0.3, track: 0, wander: 0, ground: 0 }),
      "mini-crabwalk": (t) => ({ x: -0.36, size: 0.68, stair: 0.6 * wave(t, 1.1), gazeX: -0.95, yaw: 0.3, turn: 0, track: 0, wander: 0, ground: 0 }),
      "mini-peek": (t) => ({ x: -0.6 * ease(t, 0.4), size: 0.76, face: 0.75, well: 1, gazeX: -0.55, near: 0.6, tilt: -8, turn: 0, press: 0.5, track: 0.5, wander: 0, ground: 0 }),
      "mini-working": (t) => ({ x: -0.44, size: 0.68, turn: 1.5, vote: ballot(t, 1.7), hush: hush(t, 1.7), cool: 0.9, gazeX: -0.4, gazeY: -0.3, press: 0.6, track: 0, wander: 0.2, ground: 0 }),
      "mini-alert": (t) => ({ x: -0.5 - 0.06 * beat(t, 0.9), size: 0.68, face: 0.7, well: -0.8 - 0.35 * beat(t, 0.9), alarm: 0.7, provoke: 0.6, gazeX: -0.6, turn: 0, press: 0, track: 0.3, wander: 0, ground: 0 }),
      "mini-happy": (t) => ({ x: -0.44, size: 0.68, vote: 1.5 * ease(t, 0.6), y: 0.12 * Math.abs(wave(t, 0.5)), open: 0.3 * hump(t % 1, 0, 0.3, 0.9), turn: 0, press: 0, gazeX: -0.4, track: 0, wander: 0, ground: 0 }),
      "mini-sleep": (t) => ({ x: -0.4, y: -0.35, size: 0.7, slab: 0.92 + 0.03 * wave(t, 0.09), light: 0.34 + 0.1 * wave(t, 0.09), turn: 0, press: 0.4, rate: 0.5, track: 0, wander: 0, ground: 0 }),

      // The side toward you hollows out, step under step, and waits.
      listen: (t) => ({ hear: 1, face: 1, well: 1.35 + 0.12 * wave(t, 0.4), near: 0.8, size: 1.02, turn: 0, press: 0, light: 0.9, track: 0.9, wander: 0 }),
      speak: (t) => ({ speak: 1, face: 0.9, slab: 0.62, turn: 0, size: 1.05, press: 0.35, track: 0.6, wander: 0.2 }),
      // Unfolded, with a light going along the lines.
      read: (t) => ({ fan: 1, face: 0.88, size: 0.9, scan: 0.4, turn: 0, press: 0, gazeX: 0.25 * wave(t, 0.2), gazeY: -0.3, track: 0, wander: 0 }),
      // It opens, takes one piece out from the back of itself, turns it over, and puts it away again.
      remember: (t) => ({ think: 0.4, open: 0.65 * hump(t % 5, 0, 1.2, 5), lone: hump(t % 5, 0.3, 1.6, 4.8), gazeX: -0.8, gazeY: 0.7, light: 0.8, turn: 0, size: 0.8, x: 0.1, y: -0.1, press: 0.2, track: 0, wander: 0 }),
      // The top wants one thing and the bottom another, and the vote will not carry.
      confused: (t) => ({ wring: 1.1 * wave(t, 0.33), vote: 0.55 + 0.16 * wave(t, 0.7), shift: 0.18 * beat(t, 1.5), tilt: 10 * wave(t, 0.33, 0.2), turn: 0, press: 0.35, gazeX: 0.7 * wave(t, 0.4), track: 0.2, wander: 0 }),
    },
  };

  root.NyxPresences[def.id] = def;
  if (typeof module !== "undefined" && module.exports) module.exports = def;
})(typeof globalThis !== "undefined" ? globalThis : null);
