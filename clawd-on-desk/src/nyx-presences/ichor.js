"use strict";

// Ichor: black ferrofluid. A smooth drop at rest; it answers with spines, and it has other bodies: a pool with standing rows
// of spines, a ring that becomes a crown, a twisted column, three drops, a hollow that looks at you.

(function initIchor(root) {
  const { NyxPresence } = root;
  const { clamp, smooth, beat, hump, ease, wave } = NyxPresence.tools;

  // Distances, not a height field: the spines are real cones on an icosahedral lattice (32 great ones, 30 thorns between them),
  // found by folding space, so that sixty-two cost as much as three. Everything that depends on time alone is worked out once per
  // pixel in prep(); parts a stage does not use are skipped.
  const OIL = String.raw`
vec3 pd,sc[3];float sr[3];mat3 LM;float sml,spn,R,sx,sy,amax,B,tw2,rI,rM,rm,pitch,Rp,dk,dy,dr,nr;vec2 cp,ct,rak;float oy,py,iE,swk,sdx;
const vec3 V5=vec3(.525731,0.,.850651),V3=vec3(0.,.356822,.934172),V2=vec3(0.,0.,1.),NC=vec3(-.5,-.809017,.309017);
float sm(float a,float b,float k){float t=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,t)-k*t*(1.-t);}
float cone(float x,float y,float b,float am,float W){if(x<0.)return length(vec2(y,x));W*=smoothstep(0.,.26,am);float q=1.-clamp((x-b)/am,0.,1.);float w=W*q*(.3+.7*q)+.005;float k=1./sqrt(1.+2.9*W*W/(am*am));
 return x>b+am?length(vec2(y,x-b-am))-.005:(y-w)*k;}
void prep(){
 pd=normalize(vec3(uP*1.35,.62));float P=clamp(x_pool,0.,1.),S=clamp(x_split,0.,1.),G=clamp(x_ring,0.,1.);
 float M=max(0.,x_mass)*(1.-.97*P)*(1.-.46*S)*(1.-.97*G);R=max(.001,.6*min(M,1.12)*(1.+.02*sin(uT*1.1)));
 sy=exp(x_stretch*.62);sx=exp(-x_stretch*.36);tw2=x_twist;oy=x_lift;
 float a=t_turn*.13,b=t_turn*.09;if(x_shiver>.01){float k=floor(uT*15.);a+=x_shiver*.22*(h(uint(k),3u)-.5);b+=x_shiver*.22*(h(uint(k),4u)-.5);}
 float ca=cos(a),sa=sin(a),cb=cos(b),sb=sin(b);LM=mat3(ca,0.,sa,0.,1.,0.,-sa,0.,ca)*mat3(1.,0.,0.,0.,cb,sb,0.,-sb,cb);
 amax=(max(0.,x_spine)*max(0.,1.-G*1.15)+max(0.,x_reach)+.3*uNr+.45*uE)*1.02+.22*uV+.25*uSpark;amax=max(amax,max(0.,x_thorn)*1.02+amax*.3)+.1*x_reach*R+.02;sml=smoothstep(.02,.26,R);spn=max(0.,x_spine)*max(0.,1.-G*1.15);
 rak=uVel*.16;amax+=length(rak)*(amax+.2);
 float so=mix(.86,.6,S);
 for(int i=0;i<3;i++){float f=float(i),g=t_turn*.42+f*2.0944+(1.-S)*f*.7*sin(t_turn*.07);sr[i]=mix(.075-.015*f,.3-.03*f,S)*(1.-P)*(1.-G*.4)*smoothstep(.1,.5,x_mass+S);
  float e=mix(1.,.74+.26*cos(t_turn*.9+f*2.1),S);sc[i]=vec3(cos(g)*so*e,sin(g*1.3+f)*mix(.5,.34,S)+S*.1*sin(t_turn+f*2.),sin(g)*mix(.7,.45,S));sc[i].xy-=uVel*(.07+.08*S)*(f+1.);}
 rI=.42*max(0.,x_iris);float ie=rI/(R+.42*rI);iE=sqrt(max(0.,1.-ie*ie)); // where its rim is, as a cosine
 swk=1./(1.+abs(x_sway));{float v=R*sy*1.5;sdx=x_hung*x_sway*v*v*.5;}
 rM=.76*G;rm=.135*smoothstep(0.,.3,G);float lt=mix(.12,1.12,x_lie)+.05*sin(uT*.7);cp=vec2(cos(lt),sin(lt));
 Rp=.98*sqrt(P);py=mix(-.3,-.5,P);pitch=.5;ct=vec2(cos(pitch),sin(pitch));
 dk=fract(t_drip);dr=.085*smoothstep(0.,.3,dk)*clamp(abs(x_drip)*4.,0.,1.);float fall=max(0.,dk-.5);dy=oy-R*sy*.92-.3*smoothstep(.1,.5,dk)-fall*fall*5.;nr=.05*(1.-smoothstep(.34,.52,dk))*clamp(abs(x_drip)*4.,0.,1.);
 float flo=mix(-1.16-uOff.y,py+.04,smoothstep(0.,.2,P));dr*=smoothstep(flo-.02,flo+.1,dy);
 B=R*max(sx,sy)+amax+abs(oy)+.06+abs(x_sway)*.4;if(sr[0]>.01)B=max(B,so*1.12+sr[0]+.45*length(uVel));if(G>.01)B=max(B,rM+rm+.1+max(0.,x_spine)*.9);if(P>.01)B=max(B,length(vec2(Rp,py))+.12+(x_rows>.3?.12:0.));if(abs(x_drip)>.01)B=max(B,1.3);B=min(B,1.66);
}
float orb(vec3 p){
 vec3 q=p;q.y-=oy;if(swk<.99){float v=max(0.,mix(q.y,-q.y,x_hung)+R*sy*.6);q.x-=x_sway*v*v*.5;}float r0=length(q);float far=R*max(sx,sy)+amax*max(sx,sy)+.1+.1*abs(tw2);if(r0>far+.2)return (r0-far)*swk;
 float D;q/=vec3(sx,sy,sx);
 if(abs(tw2)>.01){float a=tw2*2.6*q.y,c=cos(a),s=sin(a);q.xz=mat2(c,-s,s,c)*q.xz;}
 float r=length(q);float ex=max(r-R*.9,0.),e1=min(ex,.35);q.xy+=rak*(e1*e1+ex); // the tips hang back when it travels
 r=max(length(q),1e-4);vec3 d=q/r;float tw=max(dot(d,pd),0.);
 vec3 l=LM*q;vec3 wv=sin(l.yzx/r*3.1+vec3(0.,uT*.21,2.));float b=R*(1.+.05*wv.y*wv.x+.1*x_reach*tw*tw);
 if(abs(tw2)>.01)b*=1.+.3*min(abs(tw2),1.2)*(d.x*d.x-d.z*d.z);
 if(uV>.01)b+=uV*.045*sin(tw*17.-uT*15.);
 if(x_shiver>.01)b+=x_shiver*.022*sin(d.x*21.+uT*43.)*sin(d.y*17.-uT*37.);
 D=r-b;if(rI>.01)D=-sm(-D,length(q-pd*(R+rI*.42))-rI,.05); // hollowed before it has spines, or those at the rim would be cut in two
 l+=.07*r*wv;float vy=.78+.24*wv.x*wv.z;
 float to=smoothstep(.3,1.,tw);float am=(spn+(max(0.,x_reach)+.3*uNr+.45*uE)*to)*vy+.22*uV*(.4+.6*to)+.25*uSpark;
 float off=rI>.01?1.-smoothstep(-.09*min(1.,rI*4.),.05,tw-iE):1.;am*=sml*off; // and none stands in the hollow
 float at=max(0.,x_thorn)*vy*sml*off+am*.3;
 float top=r-b*1.08-max(am,at);if(top>.21)return min(top-.02,rI>.01?.1:9.)*min(sx,sy)*swk; // above the local spines there is no need to look for them
 l.xy=abs(l.xy);for(int i=0;i<3;i++){l-=2.*min(0.,dot(l,NC))*NC;l.xy=abs(l.xy);}
 float rr=dot(l,l);float w=.17*min(1.,R*2.2);
 if(am>.012){float x=dot(l,V5);D=sm(D,cone(x,sqrt(max(0.,rr-x*x)),b*.93,am+b*.07,w),.055);x=dot(l,V3);D=sm(D,cone(x,sqrt(max(0.,rr-x*x)),b*.93,am*.86+b*.07,w*.92),.055);}
 if(at>.012){float x=dot(l,V2);D=sm(D,cone(x,sqrt(max(0.,rr-x*x)),b*.95,at+b*.05,w*.62),.04);if(am<.012||at>am){x=dot(l,V5);D=sm(D,cone(x,sqrt(max(0.,rr-x*x)),b*.95,at+b*.05,w*.7),.04);x=dot(l,V3);D=sm(D,cone(x,sqrt(max(0.,rr-x*x)),b*.95,at+b*.05,w*.7),.04);}}
 if(rI>.01)D=min(D,.1); // the spines change so quickly round the hollow that a long step would jump over one
 return D*min(sx,sy)*(abs(tw2)>.01?.72:.92)*swk;
}
float mp(vec3 p){
 float D=9.;if(R>.02)D=orb(p);
 if(sr[0]>.01)for(int i=0;i<3;i++)D=sm(D,length(p-sc[i])-sr[i],.17);
 if(rm>.01){ // the ring; with spines it is a crown
  vec3 q=p;q.y-=oy*.0;q.yz=vec2(q.y*cp.x+q.z*cp.y,-q.y*cp.y+q.z*cp.x);float l=length(q.xy)+1e-5;float T=length(vec2(l-rM,q.z));float am=max(0.,x_spine);float E=T-rm;
  if(T<rm+am+.12){float g=atan(q.y,q.x)-t_turn*.22;q.z=-q.z;E=T-rm*(1.+.2*sin(g*3.+uT*1.3)*sin(g*2.-uT));
   if(am>.012){float n=TAU/16.;float id=floor(g/n+.5);float e=(g-id*n)*l;float H=am*(.72+.28*cos(id*3.1416))*(.86+.14*sin(id*2.4+uT*2.));vec2 ax=normalize(mix(vec2(1.,.35),vec2(.42,1.),clamp(x_lie,0.,1.)));vec2 v=vec2(l-rM,q.z);float x=dot(v,ax),y=length(vec2(e,v.x*ax.y-v.y*ax.x));E=sm(E,cone(x,y,rm*.8,H,.13),.06)*.85;}
  }else E-=am;
  D=sm(D,E,.12);}
 if(Rp>.03){ // the pool, seen from a little above, with rows of spines standing on it
  vec3 q=p;q.y-=py;q.yz=vec2(q.y*ct.x+q.z*ct.y,-q.y*ct.y+q.z*ct.x);float l=length(q.xz);float ro=Rp*(1.+.025*sin(q.x*3.1+uT*.5)*sin(q.z*3.7-uT*.4));
  vec2 e=vec2(l-ro+.09,abs(q.y));float E=length(max(e,0.))-.085+min(0.,max(e.x,e.y));E-=((.012+.02*x_rows)*sin(l*13.-uT*2.2)*exp(-l*l*1.5)+.045*uV*cos(l*11.-uT*9.)+.006*sin(q.x*7.+uT*.9)*sin(q.z*6.-uT*.7))*smoothstep(.02,-.2,e.x);
  float hm=max(0.,x_rows)+max(0.,x_reach)*.8+uV*.8+uM*.2;
  if(hm>.012&&l<Rp+.1){if(q.y>hm+.16)E=min(E,q.y-hm-.06);else{const float gs=.225;float zi=floor(q.z/(gs*.866)+.5);float of=mod(zi,2.)*.5;vec2 c=vec2((floor(q.x/gs-of+.5)+of)*gs,zi*gs*.866);
   float rc=length(c),hh=fract(sin(dot(c,vec2(41.3,89.7)))*437.5);float be=.5+.5*sin(t_turn*2.+hh*1.6-c.x*5.-c.y*2.);vec2 gz=c-vec2(uP.x,-uP.y*.7)*.8;
   float H=max(0.,x_rows)*(.3+.7*be*be)+max(0.,x_reach)*.8*exp(-gz.x*gz.x*26.-gz.y*gz.y*1.2)+(uV*.7+uM*.17)*pow(.5+.5*cos(rc*11.-uT*9.),2.)*(1.15-rc*.75);
   H*=smoothstep(ro-.02,ro-.3,rc);if(H>.012){float C=cone(q.y,length(q.xz-c),.05,H,.105);E=sm(E,min(C,.1+max(0.,q.y-hm)),.06);}E*=.85;}}
  D=sm(D,E,.16);}
 if(dr>.004){float x=length(p-vec3(sdx,dy,0.))-dr;if(nr>.004){vec3 q=p;q.x-=sdx;q.y-=clamp(q.y,dy,oy-R*sy*.7);x=sm(x,length(q)-nr,.09);}D=sm(D,x,.09);}
 return D;
}
float bar(float x,float w,float s){return smoothstep(w+s,w,abs(x));}
vec3 env(vec3 r){ // a dark room: a tall window with a crossbar, a blade of light, a horizon, a lamp overhead
 float a=.18*sin(uT*.13);r.xz=vec2(r.x*cos(a)-r.z*sin(a),r.x*sin(a)+r.z*cos(a));
 float x=r.x+.47+.16*r.y;float win=bar(x,.15,.05)*smoothstep(-.12,.22,r.y)*(1.-.85*bar(r.y-.52,.012,.02))*(1.-.6*bar(x-.03,.006,.015));
 float bl=bar(r.x-.7-.08*r.y,.03,.03)*smoothstep(-.75,.0,r.y)*smoothstep(.98,.6,r.y);float hz=bar(r.y+.5,.035,.12);float rl=length(r.xz);float lamp=(bar(rl-.36,.035,.03)*smoothstep(-.98,-.6,sin(atan(r.z,r.x)*2.+.6))+.9*bar(rl-.13,.012,.02))*step(0.,r.y);float lo=bar(r.x-.15,.35,.3)*bar(r.y+.82,.03,.08);
 return vec3(.86,.94,1.)*win*(1.9-1.2*clamp(x_pool,0.,1.))+mix(uCol,vec3(.75,.7,1.),.4)*bl*2.+uCol*hz*.4+vec3(.84,.91,1.)*lamp*.75+vec3(.5,.55,1.)*lo*.3+uCol*.05*max(r.y+.2,0.);}
vec3 skin(vec3 p,vec3 rd){
 // Four taps for the way it faces and a fifth for what stands in its light, in one loop: the shader builds faster with fewer copies of mp().
 vec3 n=vec3(0.,0.,1e-7),rf=rd;float ao=1.;for(int i=0;i<5;i++){vec3 e=vec3(float(((i+3)>>1)&1),float((i>>1)&1),float(i&1))*2.-1.;if(i==4){n=normalize(n);rf=reflect(rd,n);}float d=mp(p+(i<4?e*.0022:rf*.13));if(i<4)n+=e*d;else ao=clamp(d/.11,0.,1.);}
 float nv=clamp(dot(n,-rd),0.,1.);nv=max(nv,.07);float fr=pow(1.-nv,3.);float deep=rI>.01?smoothstep(1.,.86,length((p-vec3(0.,oy,0.))/vec3(sx,sy,sx))/R):0.;
 vec3 c=env(rf)*(.6+.8*fr)*mix(.25,1.,ao)*(1.-.8*deep);
 float film=fr*1.15+n.y*.38+.9*ns(p*vec3(2.7,3.6,2.7)+vec3(0.,-uT*.12,uT*.05)+1.3*ns(p*2.1+uT*.06));vec3 ir=(.5+.5*cos(TAU*(film+vec3(0.,.33,.67))))*(1.-.85*clamp(uA,0.,1.));
 c+=ir*(fr*.6+.05*smoothstep(.0,.5,1.-nv))*mix(.4,1.,ao)*vec3(.78,.86,1.2);
 float rim=pow(1.-nv,5.);c+=mix(mix(uCol,vec3(.62,.6,1.),.5+.5*n.x),vec3(1.,.2,.12),clamp(uA,0.,1.)*.9)*(rim*1.1+fr*.3)*(.75+.25*n.y);
 c=mix(c,c*vec3(1.2,.5,.48),clamp(uA,0.,1.)*.8);c+=vec3(1.,.07,.04)*clamp(uA,0.,1.2)*(fr*fr*.5+fr*.15+.008);
 if(rI>.01){vec3 q=p;q.y-=oy;q/=vec3(sx,sy,sx);float g=length(q-pd*(R-rI*.58));c+=mix(uCol*vec3(.8,.95,1.2),vec3(1.,.1,.04),clamp(uA*1.4,0.,1.))*min(1.3,x_iris)*(.004/(g*g+.0035)+.05*exp(-g*g*16.)*(.6+.4*sin(g*46.-uT*2.)))*deep*(.75+.25*sin(uT*2.1)+uV);}
 return c+vec3(.006,.007,.011)+uCol*uSpark*fr*.8;}
vec4 oil(){
 vec3 ro=vec3(0.,0.,4.2),rd=normalize(vec3(u,-4.2));float bq=dot(ro,rd),ds=bq*bq-dot(ro,ro)+B*B;if(ds<=0.)return vec4(0.);ds=sqrt(ds);
 float t=-bq-ds,end=-bq+ds,mn=9.,tm=t;bool hit=false;float px=1./(uS*max(uSize,.1));
 for(int i=0;i<64;i++){float d=mp(ro+rd*t);if(d<mn){mn=d;tm=t;}if(d<px*.45){hit=true;break;}t+=d*.88;if(t>end)break;}
 float al=hit?1.:clamp(1.-mn/(px*1.3),0.,1.);if(al<=0.)return vec4(0.);
 vec3 c=skin(ro+rd*tm,rd);return vec4(max(c,0.)*mix(.35,1.,uW)*al,al);}
void main(){prep();vec4 c=oil();if(uF<.985){float n=ns(vec3(u*7.,1.))*.7+ns(vec3(u*23.,4.))*.3;float f=uF*1.35-.15,m=smoothstep(n-.06,n+.06,f);float ed=exp(-pow((f-n)/.05,2.))*step(.02,c.a);c=vec4(c.rgb*m+uCol*ed*1.6*c.a,c.a*m);}o=c;}
`;

  const hold = (t, start, up, down, end) => smooth(start, up, t) * (1 - smooth(down, end, t)); // up, stay, and down again
  const breathe = (t) => 0.025 * wave(t, 0.16);

  const def = {
    id: "ichor",
    name: "Ichor",
    collection: "The Matter",
    description: "Black liquid that behaves as if a magnet had found it. Smooth at rest; come close and it grows spines in your direction.",
    color: "#c6d0e4",
    bloom: 0.6,
    pool: [0.5, 0.9, 1.35],
    feel: { lean: 7, squash: 0.3 },
    channels: {
      spine: { rest: 0, hz: 3.2, damping: 0.42 }, // great spines all over; on the ring they make a crown
      reach: { rest: 0.3, hz: 3.4, damping: 0.45 }, // spines on the side it looks to; on the pool, a line of them there
      thorn: { rest: 0.02, hz: 4, damping: 0.5 }, // short ones everywhere
      pool: { rest: 0, hz: 1.7, damping: 0.8 }, // melted down and spread out
      rows: { rest: 0, hz: 3.4, damping: 0.5 }, // rows of spines standing on the pool, each with its own beat
      split: { rest: 0, hz: 1.7, damping: 0.7 }, // three equal drops go round what is left of it
      ring: { rest: 0, hz: 1.6, damping: 0.75 },
      lie: { rest: 1, hz: 1.5 }, // 1 the ring lies level, 0 it faces you
      mass: { rest: 1, hz: 2.2, damping: 0.65 }, // the middle drop; the pool, the ring and the split take from it
      lift: { rest: 0, hz: 2.2, damping: 0.6 }, // how high the middle drop floats over the rest
      stretch: { rest: 0, hz: 2.6, damping: 0.42 }, // a column, or below 0 a lens
      twist: { rest: 0, hz: 1.6, damping: 0.7 },
      sway: { rest: 0, hz: 2.4, damping: 0.5 }, // it bows sideways, the farther up the more
      hung: { rest: 0, hz: 3 }, // 1: it is held by the top, and the bow is in its lower end
      iris: { rest: 0, hz: 2.8, damping: 0.6 }, // a hollow with a light in it, on the side it looks to
      drip: { rest: 0, hz: 2, flow: true },
      shiver: { rest: 0, hz: 5 },
      turn: { rest: 1, hz: 1.6, flow: true },
    },
    layers: [{ kind: "field", fragment: OIL }],
    still: {
      "poke-left": 0.3, "poke-right": 0.3, wave: 0.74, double: 0.55, jump: 0.4, "mini-enter": 0.6, wake: 0.75, yawn: 1.5, collapse: 0.75, annoyed: 1, flourish: 3, survey: 2.4, settle: 3.6,
    },

    look: (x, y, t) => ({ reach: 0.62 + 0.05 * wave(t, 0.4), x: x * 0.02, y: y * 0.04, turn: 0.4, thorn: 0.01, stretch: 0.12 * Math.abs(y) - 0.1 * Math.abs(x) }),

    stages: {
      idle: (t) => ({ gazeX: 0.4, gazeY: 0.25, y: breathe(t), reach: 0.46 + 0.07 * wave(t, 0.13), stretch: 0.05 * wave(t, 0.16, 0.2) }),
      // The drop opens into a ring, the ring turns to face you, crowns itself, and closes again.
      flourish: (t) => ({ ring: 0.95 * hold(t, 0.2, 1.4, 4, 5.4), lie: 1 - hold(t, 0.9, 2.2, 3.8, 5.2), spine: 0.4 * hold(t, 1.9, 2.5, 3.6, 4.4), turn: 1 + 4 * hold(t, 0.6, 2.2, 3.8, 5.4), mass: 1 - 0.97 * hold(t, 0.3, 1.2, 4.2, 5.4), reach: 0, thorn: 0, wander: 0, y: 0.05 * ease(t, 1) }),
      // A hollow opens in it, and goes over the room.
      survey: (t) => ({ iris: 0.95 * hold(t, 0.2, 0.9, 5.4, 6.3), reach: 0.36, thorn: 0.05, gazeX: 0.45 * wave(t, 0.17), gazeY: 0.2 * wave(t, 0.11), track: 0.15, wander: 0, turn: 0.3, y: breathe(t) }),
      // It lies down as a mirror; one drop rises out of the middle, hangs, and is taken back.
      settle: (t) => ({ pool: hold(t, 0, 1.6, 6.1, 7), mass: 1 + 13 * hold(t, 1.7, 2.6, 5, 6.2), lift: -0.55 * hold(t, 0.6, 1.5, 6, 6.6) + 0.8 * hold(t, 1.9, 3.2, 4.2, 5.7), y: 0.05, rows: 0.1 * hump(t, 5.2, 5.7, 6.8), reach: 0, thorn: 0, turn: 0.5, wander: 0.3 }),
      roam: (t, b) => ({ reach: 0.4, spine: 0.08, gazeX: b.facing * 0.6, track: 0, wander: 0, stretch: -0.18, y: 0.05 * wave(t, 0.5), turn: 1.4 }),

      // A slow knot, wringing itself.
      think: (t) => ({ think: 0.8, twist: 1 + 0.4 * wave(t, 0.14), stretch: 0.62 + 0.12 * wave(t, 0.28), reach: 0.06, turn: 2.4, gazeX: 0.3, gazeY: 0.5, track: 0, wander: 0.2 }),
      // One: rows of spines at work.
      "work-1": (t) => ({ pool: 1, rows: 0.4, reach: 0, turn: 2.6, y: 0.1, track: 0.1, wander: 0.2 }),
      // Two: a drill stands up out of the rows.
      "work-2": (t) => ({ pool: 0.82, mass: 3.1, lift: -0.02, stretch: 0.75, twist: 0.9, rows: 0.32, reach: 0, turn: 4, y: 0.05, track: 0, wander: 0.1 }),
      // Three and more: all of it at once, a spined core in a ring with teeth, tumbling.
      "work-3": (t) => ({ ring: 0.97, mass: 9, thorn: 0.24 + 0.1 * beat(t, 0.6), spine: 0.4 + 0.1 * beat(t, 0.6), reach: 0, turn: 8, lie: 0.3 + 0.22 * wave(t, 0.4), tilt: 5 * wave(t, 0.4, 0.25), track: 0, wander: 0.1 }),
      juggle: (t) => ({ split: 1, mass: 0.45, reach: 0.05, turn: 4.2, y: 0.05 * wave(t, 0.8), track: 0, wander: 0.2 }),
      "juggle-2": (t) => ({ split: 1, mass: 1, spine: 0.34 + 0.08 * beat(t, 0.5), turn: 7, reach: 0, track: 0, wander: 0 }),

      error: (t) => ({ alarm: 0.8, shiver: 0.7 + 0.5 * beat(t, 0.9), thorn: 0.2 + 0.12 * beat(t, 0.9), spine: 0.02, reach: 0, stretch: -0.35, tilt: 8, y: -0.12, turn: 0.2, wander: 0, track: 0.2 }),
      // Done: a crown, and one perfect drop held over it.
      attention: (t) => ({ ring: 0.9, mass: 3.9, lift: 0.74 + 0.09 * wave(t, 0.75), spine: 0.42 + 0.16 * beat(t, 1.33), reach: 0, thorn: 0, turn: 2, y: -0.3, wander: 0 }),
      notification: (t) => ({ iris: 0.7 + 0.35 * beat(t, 1.1, 3), reach: 0.5 + 0.9 * beat(t, 1.1, 3), spine: 0.05 + 0.2 * beat(t, 1.1, 3), size: 0.98 + 0.12 * beat(t, 1.1, 3), track: 0.9, wander: 0, turn: 0.4 }),
      // A whirl that draws in what lies about.
      sweep: (t) => ({ stretch: 1.05, twist: 1.7, reach: 0, turn: 7, x: 0.22 * wave(t, 0.3), tilt: -15 * wave(t, 0.3, 0.25), mass: 0.95, track: 0, wander: 0 }),
      // A bed of spines holds something heavy.
      carry: (t) => ({ pool: 0.9, rows: 0.3, reach: 0, mass: 7.4, lift: 0.22 + 0.02 * wave(t, 1.3), stretch: -0.12, turn: 1.2, tilt: 3 * wave(t, 0.4), y: -0.04, track: 0.1, wander: 0.2 }),

      yawn: (t) => ({ iris: 1.45 * hold(t, 0.2, 1.1, 1.8, 2.8), spine: 0.12 * hump(t, 0.2, 1.4, 2.8), reach: 0.3 + 0.3 * hump(t, 0.3, 1.4, 2.7), stretch: 0.3 * hump(t, 0.2, 1.4, 2.8), gazeY: 0.35, turn: 0.3, light: 1 - 0.25 * ease(t, 2.8), track: 0, wander: 0 }),
      doze: (t) => ({ stretch: -0.75 + 0.08 * wave(t, 0.11), y: -0.5, mass: 1.08, reach: 0.02, thorn: 0, drip: 0, light: 0.75, turn: 0.15, rate: 0.7, track: 0.1, wander: 0 }),
      collapse: (t) => ({ pool: ease(t, 0.6), rows: 0.35 * hump(t, 0.35, 0.55, 1.1), reach: 0, y: -0.18 * ease(t, 0.8), light: 0.8, turn: 0.6, track: 0, wander: 0 }),
      // A black mirror. Something under it breathes.
      sleep: (t) => ({ pool: 1, reach: 0, thorn: 0, mass: 8 + 3 * wave(t, 0.1), lift: -0.5 + 0.03 * wave(t, 0.1), stretch: -0.2, y: -0.2, light: 0.55 + 0.1 * wave(t, 0.1), turn: 0.08, rate: 0.6, track: 0, wander: 0 }),
      wake: (t) => ({ pool: 1 - ease(t, 1), rows: 0.6 * hump(t, 0, 0.3, 0.65), spine: 0.4 * hump(t, 0.7, 1, 1.5), y: -0.18 * (1 - ease(t, 0.9)), stretch: 0.6 * hump(t, 0.4, 0.8, 1.3), light: 0.6 + 0.4 * ease(t, 0.5), turn: 1 + 2 * hump(t, 0.3, 0.8, 1.6), track: 0.4 }),

      // Held by the top: it hangs, and it drips.
      drag: (t, b) => ({ stretch: 0.8, reach: 0.12, mass: 0.8, drip: 0.9, hung: 1, sway: clamp(-b.vx * 0.16, -0.8, 0.8), tilt: clamp(b.vx * 2, -12, 12), y: 0.28, gazeY: 0.9, turn: 0.6, track: 0, wander: 0, ground: 0 }),
      "poke-left": (t) => ({ x: 0.27 * hump(t, 0, 0.14, 1), tilt: 12 * hump(t, 0, 0.16, 1), reach: 0.3 + 0.62 * hump(t, 0.08, 0.26, 1.2), stretch: 0.45 * hump(t, 0, 0.1, 0.5), shiver: 0.7 * hump(t, 0, 0.08, 0.6), gazeX: -1, gazeY: 0.05, track: 0, wander: 0 }),
      "poke-right": (t) => ({ x: -0.27 * hump(t, 0, 0.14, 1), tilt: -12 * hump(t, 0, 0.16, 1), reach: 0.3 + 0.62 * hump(t, 0.08, 0.26, 1.2), stretch: 0.45 * hump(t, 0, 0.1, 0.5), shiver: 0.7 * hump(t, 0, 0.08, 0.6), gazeX: 1, gazeY: 0.05, track: 0, wander: 0 }),
      annoyed: (t) => { const k = 1 - smooth(1.7, 2.2, t); return { alarm: 0.75 * k, spine: (0.5 + 0.2 * beat(t, 0.55, 3)) * k, reach: 0.3 - 0.25 * k, thorn: 0.12 * k, iris: 0.6 * k, shiver: 0.25 * k, size: 1 + (0.04 + 0.08 * beat(t, 0.55, 3)) * k, x: 0.012 * wave(t, 9) * k, track: 1, wander: 0, turn: 0.3 }; },
      // It bursts into three and slams back together.
      double: (t) => ({ split: hump(t, 0.1, 0.4, 1.1), spine: 0.5 * hump(t, 0, 0.12, 0.4) + 0.4 * hump(t, 1, 1.2, 1.8), turn: 1 + 13 * hump(t, 0, 0.45, 1.3), reach: 0.3 * ease(t, 1.8), y: 0.14 * hump(t, 0, 0.4, 1.1), wander: 0 }),

      // It glides, and drops of it run along.
      walk: (t, b) => ({ split: 0.5 + 0.08 * wave(b.travelled, 0.4), mass: 0.95, stretch: -0.25 + 0.12 * wave(b.travelled, 0.5), reach: 0, thorn: 0, gazeX: b.facing * 0.85, y: -0.08 + 0.05 * wave(b.travelled, 0.5), turn: 1.6, track: 0, wander: 0 }),
      run: (t, b) => ({ stretch: -0.55, spine: 0.42, reach: 0, thorn: 0.05, gazeX: b.facing, turn: 3, y: 0.03 * wave(b.travelled, 0.4), track: 0, wander: 0 }),
      jump: (t) => ({ size: 0.9, stretch: 0.95, twist: 0.5, reach: 0.4, spine: 0, gazeY: 1, turn: 3, track: 0, wander: 0, ground: 0 }),
      fall: (t) => ({ stretch: 0.5, spine: 0.36, reach: 0, gazeY: -0.8, turn: 2, shiver: 0.15, track: 0, wander: 0, ground: 0 }),
      // It melts at the foot and stands up out of itself, and what stands bows to one side and the other.
      wave: (t) => { const k = hold(t, 0, 0.35, 1.6, 2.15); return { pool: 0.62 * k, mass: 1 + 0.9 * k, lift: 0.3 * k, stretch: 0.75 * k, sway: 1 * wave(t, 1.25) * k, reach: 0.3 + 0.1 * k, y: -0.1 * k, gazeX: 0, gazeY: 1, turn: 0.3, track: 0, wander: 0 }; },
      // Half of it has run out over the edge it sits on; the rest looks about with a hollow.
      perch: (t) => ({ pool: 0.72, mass: 3, lift: -0.16, stretch: -0.1, y: -0.12, reach: 0, thorn: 0, iris: 0.8 + 0.06 * wave(t, 0.2), turn: 0.4, gazeY: -0.3, wander: 0.9 }),

      "mini-idle": (t) => ({ x: -0.34, size: 0.9, y: breathe(t), gazeX: -0.8, reach: 0.36, track: 0.4, wander: 0.2, turn: 0.6, ground: 0 }),
      "mini-enter": (t) => ({ x: 0.5 - 0.84 * ease(t, 0.6), size: 0.9, stretch: -0.5 * hump(t, 0, 0.35, 0.9), reach: 0.3 + 0.4 * hump(t, 0.3, 0.6, 1.1), gazeX: -1, track: 0, wander: 0, ground: 0 }),
      "mini-enter-sleep": (t) => ({ x: 0.5 - 0.72 * ease(t, 1.4), size: 0.8, stretch: -0.5 * ease(t, 1.5), reach: 0.1, y: -0.2 * ease(t, 1.5), light: 1 - 0.35 * ease(t, 1.5), gazeX: -0.4, turn: 0.3, track: 0, wander: 0, ground: 0 }),
      "mini-crabwalk": (t) => ({ x: -0.26, size: 0.88, stretch: -0.3 + 0.2 * wave(t, 1.2), spine: 0.16, reach: 0.3, gazeX: -1, y: 0.05 * wave(t, 1.2), turn: 2, track: 0, wander: 0, ground: 0 }),
      "mini-peek": (t) => ({ x: -0.52 * ease(t, 0.4), size: 0.95, iris: 0.95 * ease(t, 0.6), reach: 0.3, gazeX: -0.32, near: 0.3, track: 0.4, wander: 0, turn: 0.3, ground: 0 }),
      "mini-working": (t) => ({ x: -0.45, y: 0.2, size: 0.62, pool: 1, rows: 0.42, reach: 0, turn: 3.4, track: 0, wander: 0.1, ground: 0 }),
      "mini-alert": (t) => ({ x: -0.36 - 0.06 * beat(t, 0.8), size: 0.9, alarm: 0.5, iris: 0.6, reach: 0.5 + 0.25 * beat(t, 0.8), spine: 0.2, gazeX: -0.8, track: 0.2, wander: 0, turn: 0.4, ground: 0 }),
      "mini-happy": (t) => ({ x: -0.42, y: -0.1 + 0.05 * Math.abs(wave(t, 0.75)), size: 0.72, ring: 0.9, mass: 3.9, lift: 0.74 + 0.08 * wave(t, 0.75), spine: 0.45 + 0.12 * beat(t, 1.33), reach: 0, turn: 2.4, track: 0, wander: 0, ground: 0 }),
      "mini-sleep": (t) => ({ x: -0.3, y: -0.12, size: 0.76, stretch: -0.8 + 0.07 * wave(t, 0.1), reach: 0, thorn: 0, light: 0.6 + 0.08 * wave(t, 0.1), turn: 0.08, rate: 0.6, track: 0, wander: 0, ground: 0 }),

      // A dish, open toward the sound; the skin shows what it hears.
      listen: (t) => ({ iris: 1.25, stretch: -0.12, reach: 0.02, thorn: 0.06 + 0.04 * wave(t, 0.8), near: 0.1, turn: 0.1, voice: 0.3 + 0.2 * wave(t, 0.8), track: 1, wander: 0 }),
      // The voice stands up in rings, as on a speaker.
      speak: (t) => ({ speak: 1, pool: 0.95, rows: 0.04, reach: 0, turn: 0.8, y: 0.06, track: 0.5, wander: 0.2 }),
      // One line of spines goes over it, as an eye over a line.
      read: (t) => ({ pool: 1, rows: 0.05, reach: 0.62, gazeX: 0.9 * wave(t, 0.22), gazeY: 0, y: 0.06, turn: 0.8, track: 0, wander: 0 }),
      // Drops rise out of a pool and go back into it, one after another: time runs the other way.
      remember: (t) => ({ think: 0.4, pool: 0.42, mass: 1.15 + 0.12 * beat(t, 4 / 3, 3), lift: 0.62, drip: -0.75, reach: 0.04, turn: -1.2, y: -0.02, gazeX: -0.4, gazeY: 0.6, track: 0, wander: 0.2 }),
      // A coin that cannot decide which way to fall.
      confused: (t) => ({ ring: 0.72, mass: 1.1, lift: 0.1 * wave(t, 0.53), lie: 0.45 + 0.5 * wave(t, 0.47), tilt: 24 * wave(t, 0.31), reach: 0, thorn: 0, turn: 3 * wave(t, 0.21), gazeX: 0.7 * wave(t, 0.4), track: 0.3, wander: 0 }),
    },
  };

  root.NyxPresences[def.id] = def;
  if (typeof module !== "undefined" && module.exports) module.exports = def;
})(typeof globalThis !== "undefined" ? globalThis : null);
