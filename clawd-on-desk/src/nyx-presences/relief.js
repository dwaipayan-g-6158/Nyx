"use strict";

// Relief: a bed of polished steel pins, and always something passing beneath it. No pin moves sideways: whatever is seen is only
// how far each one is pushed out. Behind the plate the same pins stand out by what is missing in front.
// The bed itself has many forms: disc, square, ring, ribbon, arch, drum, ball, bowl, broken in two. It bends without stretching.

(function initRelief(root) {
  const { NyxPresence } = root;
  const { clamp, smooth, beat, hump, ease, wave } = NyxPresence.tools;

  // What passes beneath. at: which flat program has it (-1: none) and whether the drum, the ball and the ribbon have it. tall: how high it stands.
  // In src: c the pin's place on the sheet, r its distance from the middle, T what has gone by, amp how far the motif has risen.
  const MOTIFS = {
    orb: { at: [0, 0, 0, 0], tall: 0.47, src: `if(b0.z>.01){vec3 d=vec3(b0.z*b0.z-dot(c-b0.xy,c-b0.xy),b1.z*b1.z-dot(c-b1.xy,c-b1.xy),b2.z*b2.z-dot(c-b2.xy,c-b2.xy));d=sqrt(max(d,0.))*1.12*max(amp,1.)-b0.w;h=max(h,max(d.x,max(d.y,d.z)));}` },
    tide: { at: [0, 0, 1, 0], tall: 0.58, src: `vec2 q=vec2(c.x*mr.x+c.y*mr.y,c.y*mr.x-c.x*mr.y);float y=q.y-.30*sin(q.x*2.5+T*.55)-.10*sin(q.x*5.3-T*.83),k=0.,l=0.;if(y>0.){k=exp(-y*y*7.);l=.055*cos(y*17.-T*3.2)*exp(-y*1.7)*smoothstep(.05,.3,y);}else k=smoothstep(-.17,.0,y);h+=V(amp,f)*((k>.02?.44*(.72+.28*sin(q.x*1.9-T*.62))*k*k*(1.-.35*smoothstep(.75,1.05,r)):0.)+l+.035*(1.+sin(c.x*2.3-c.y*3.1+T*.9))+(.10+.12*uNr)*exp(-dot(c-g2,c-g2)*9.));` },
    gear: { at: [0, 0, 0, 0], tall: 0.38, src: `h+=V(amp,f)*.27*max(gear(c-vec2(-.41,.05),.52,6.,T*.5),gear(c-vec2(.605,-.05),.34,4.,2.11-T*.75));` },
    hill: { at: [0, 0, 0, 0], tall: 0.95, src: `float d=length(c-g1);h+=amp*(.62*smoothstep(.24,.12,d)+.18*smoothstep(.41,.33,d)+.11*smoothstep(.60,.52,d));` },
    ebb: { at: [0, 0, 1, 0], tall: 0.24, src: `h+=V(amp,f)*.115*(1.+sin(T*1.05-r*2.7));` },
    pile: { at: [0, 0, 0, 0], tall: 0.5, src: `h+=amp*.42*(1.-snap((x_front-(c.x*.8-c.y*.6))*1.7));` },
    lane: { at: [1, 0, 0, 0], tall: 0.22, src: `float g=atan(c.y,c.x),k=TAU/5.,m=TAU/3.,a=T*.9,b=-T*1.4;a=g-a-floor((g-a)/k+.5)*k;b=g-b-floor((g-b)/m+.5)*m;vec2 e=vec2(r*cos(a)-.80,r*sin(a)),z=vec2(r*cos(b)-.50,r*sin(b));h+=V(amp,f)*1.15*sqrt(max(max(.0289-dot(e,e),.0225-dot(z,z)),0.));` },
    hand: { at: [1, 0, 0, 0], tall: 0.44, src: `float x=dot(c,mr),y=c.x*mr.y-c.y*mr.x,a=x>0.?-y/max(x,.05):9.,g=(fract(atan(c.y,c.x)/TAU*12.+.5)-.5)*TAU/12.;vec2 z=vec2(g*r,r-.86);h+=V(amp,f)*max(max(.42*smoothstep(.075,.045,abs(y))*smoothstep(.0,.06,x)*smoothstep(.90,.84,x),a>0.?.24*exp(-a*4.5)*smoothstep(.12,.3,r)*smoothstep(.86,.78,r):0.),.19*smoothstep(.115,.055,length(z)));` },
    shell: { at: [1, 0, 0, 0], tall: 0.5, src: `float g=fract((atan(c.y,c.x)+T*.25)/TAU),v=log(max(r,.02)/.94)/.98-g+1.;if(v<0.){float q=fract(v),s=abs(fract(v*3.+g*9.)-.5);h+=V(amp,f)*(.08+.42*sqrt(r)*pow(max(sin(q*3.1416),0.),.65)*(.80+.20*smoothstep(.05,.13,s)));}` },
    coil: { at: [1, 0, 1, 0], tall: 0.47, src: `float g=atan(c.y,c.x);h+=V(amp,f)*(.2+.13*sin(g*3.+r*8.-T*2.)+.13*sin(-g*4.+r*9.+T*1.6));` },
    bloom: { at: [1, 0, 0, 0], tall: 0.72, src: `float g=atan(c.y,c.x)+T*.2,p=abs(cos(g*2.5)),q=smoothstep(.05,-.04,r-(.16+.74*pow(p,.75))*min(amp,1.));h+=amp*(q*(.06+.42*p*smoothstep(0.,.75,r))+.30*smoothstep(.2,.1,r));` },
    city: { at: [2, 0, 0, 0], tall: 0.5, src: `vec2 b=floor(c/.27+.5),q=abs(c/.27-b);float n=hh(b*.37+2.),k=T*.42+n*7.,k0=floor(k),s=snap((k-k0)*1.6),a=mix(hi1(n*91.+k0-1.),hi1(n*91.+k0),s);h+=V(amp,f)*(.05+.43*a*a)*smoothstep(.47,.40,max(q.x,q.y));` },
    land: { at: [2, 0, 0, 0], tall: 0.52, src: `float x=c.x+T*.32,y=c.y,ry=.25*sin(x*2.1)+.10*sin(x*4.7+1.),a=1.-abs(sin(x*2.3+1.3*sin(y*2.1+x*.7))),b=1.-abs(sin(y*3.1-x*1.4+1.2*sin(x*2.3))),k=max(a,b*.85);h+=V(amp,f)*smoothstep(.10,.22,abs(y-ry))*(.19+.30*k*k);` },
    fish: { at: [2, 0, 0, 0], tall: 0.42, src: `vec2 q=c-mr;q=vec2(dot(q,fd),q.y*fd.x-q.x*fd.y)*.82;float wk=q.x+.45;h+=V(amp,f)*.035*sin(length(q+vec2(.5,0.))*19.-T*7.)*smoothstep(.1,-.2,q.x)*exp(-abs(q.y)*2.);q.y+=.085*sin(q.x*5.-T*5.)*smoothstep(.35,-.6,q.x);
  float x=(q.x-.05)/.44,w=.19*sqrt(max(1.-x*x,0.))*(1.+.4*x),a=q.x<-.3?smoothstep(.02,-.03,abs(q.y)-.03-.95*(-.3-q.x))*smoothstep(-.64,-.60,q.x+abs(q.y)*-.25)*(.35+1.1*min(abs(q.y)*3.,.5)):0.,fi=smoothstep(.02,-.02,abs(abs(q.y)-.17+.4*(q.x-.1))-.055)*step(abs(q.x-.05),.13)*.35;
  h+=V(amp,f)*.38*max(max(a,fi),w>.001?sqrt(max(1.-sq(q.y/w),0.)):0.);` },
    rain: { at: [2, 0, 0, 0], tall: 0.42, src: `vec3 d=vec3(length(c-d0.xy),length(c-d1.xy),length(c-d2.xy)),a=vec3(d0.z,d1.z,d2.z),q=d-a*.62;h+=amp*smoothstep(1.02,.80,r)*min(dot(vec3(d0.w,d1.w,d2.w),exp(-q*q*70.)*.27/(1.+a*.4)+.34*exp(-d*d*90.-(a-.32)*(a-.32)*36.)),.42);` },
    chev: { at: [2, 0, 0, 0], tall: 0.6, src: `float x=c.x*sign(x_dart)+abs(c.y)*1.05,q=fract((x-T)/.74);h+=V(amp,f)*smoothstep(.1,.5,abs(x_dart))*smoothstep(.36,.50,q)*smoothstep(.99,.92,q)*(.16+.32*smoothstep(-.9,1.,x));` },
    morph: { at: [3, 0, 0, 0], tall: 0.55, src: `float k=T*.36,i=floor(k),s=snap((fract(k)-.42)*1.8-.18*r);int a=int(mod(i,4.)),b=int(mod(i+1.,4.));vec2 q=vec2(c.x*mr.x+c.y*mr.y,c.y*mr.x-c.x*mr.y);h+=V(amp,f)*.44*mix(solid(a,q),solid(b,q),s);` },
    check: { at: [3, 0, 0, 0], tall: 0.52, src: `float k=clamp(x_draw*2.6,0.,1.),l=clamp(x_draw*1.6-.6,0.,1.2),d=min(seg(c,vec2(-.52,.04),vec2(-.16,-.36),k),l>0.?seg(c,vec2(-.16,-.36),vec2(.56,.46),l):9.);h+=.46*smoothstep(.175,.11,d)*min(x_draw*8.,1.)*amp;` },
    bell: { at: [3, 0, 0, 0], tall: 0.5, src: `vec2 q=c-vec2(0,.66);q=vec2(q.x*br.x+q.y*br.y,q.y*br.x-q.x*br.y);float t=(-q.y-.04)/.90,w=0.;if(t>0.&&t<1.){float s=smoothstep(.5,.94,t);w=(.25+.05*t+.205*s*s)*sqrt(min(t*4.,1.));};float a=w>.01?sqrt(sqrt(max(1.-sq(q.x/w),0.)))*(.74+.26*smoothstep(.80,.86,t)):0.;
  vec2 z=q-vec2(-br.y*.5,-1.13);a=max(a,sqrt(max(.0256-dot(z,z),0.))*5.6);z=q-vec2(0,.02);a=max(a,sqrt(max(.0144-dot(z,z),0.))*6.);h+=V(amp,f)*.46*a;` },
    line: { at: [3, 0, 0, 0], tall: 0.55, src: `float n=floor(c.y/.235+.5),y=abs(c.y/.235-n),s=mod(T,8.)-(3.-n),w=step(.22,hi1(floor(c.x/.17)+n*17.))*step(c.x,.42+.2*hi1(n*3.1)),x=clamp(s,0.,1.)*1.5-.75-c.x;h+=V(amp,f)*smoothstep(.36,.26,y)*((.05+.15*step(0.,x)*(1.-smoothstep(7.2,7.9,mod(T,8.))))*w+.40*snap(x*6.)*exp(-max(x,0.)*8.));` },
    say: { at: [3, 0, 0, 0], tall: 0.92, src: `float k=c.x*8.,w=exp(-c.x*c.x*1.9),s=.5+.5*sin(k+T*7.)*sin(k*.61-T*4.3);h=amp*(.07+(.20+.62*uV)*s*s*w*(1.-.3*sq(c.y/max(H2,.1))));` },
    jam: { at: [4, 0, 0, 0], tall: 0.7, src: `vec2 b=floor(c*vec2(4.3,3.7)+vec2(.3,.6)+.6*sin(c.yx*5.));float n=hh(b*.531+4.),m=hh(floor(c/cs+.5)*.37+7.),k=T*.8+n*.35,k0=floor(k);n=mix(hi1(n*57.+k0-1.),hi1(n*57.+k0),snap((k-k0)*3.));h+=amp*(.40*n*n*step(.35,n)+.10*step(.72,m)+.16*step(.93,m));` },
    iron: { at: [4, 0, 0, 0], tall: 0.45, src: `vec2 z=c-mr;float d=.1156-dot(z,z),q=length(z)-.42;h+=min(amp,1.)*(.27+.10*exp(-q*q*70.)-h*.5);if(d>0.)h=min(h,.62+(1.-amp)*1.6-sqrt(d)-rr*1.75);` },
    tread: { at: [-1, 1, 0, 0], tall: 0.34, src: `float a=c.x/max(abs(cc),.1),n=sin(a)*gd.x+cos(a)*gd.z,k=fract((c.x/W2*.5+t_turn/TAU)*14.+abs(c.y)*1.7);h=mix(h,(.10+.13*smoothstep(.0,.12,k)*smoothstep(.62,.5,k))*(1.-smoothstep(.70,.97,n))+.02+.11*smoothstep(.40,.60,n)*smoothstep(.86,.7,n),amp);` },
    drum: { at: [-1, 1, 0, 0], tall: 0.24, src: `float b=floor(c.y/.44+.5),y=abs(c.y/.44-b),k=c.x/max(abs(cc),.1)/TAU*7.+(mod(b,2.)<.5?1.:-1.)*T*.45+b*.37,x=fract(k);h+=V(amp,f)*(.19+.05*hi1(mod(floor(k),7.)*3.7+b*11.+40.))*smoothstep(.0,.06,x)*smoothstep(.60,.54,x)*smoothstep(.36,.30,y);` },
    sea: { at: [-1, 1, 0, 1], tall: 0.36, src: `float a=c.x*4.6-T*2.6+.7*sin(c.y*2.6+T*.5),b=c.x*7.3+c.y*3.-T*3.7;h+=V(amp,f)*(.24*pow(.5+.5*sin(a+.5*cos(a)),1.5)+.05*sin(b)+.05);` },
    spill: { at: [-1, 1, 0, 0], tall: 0.60, src: `float x=c.x/W2,k=(x*.5+.5)*1.55-T*.16+.07*sin(c.y*5.+T*.6)+.03*sin(c.y*11.-T),q=fract(k),w=smoothstep(.12,.80,q)*smoothstep(1.,.93,q)*smoothstep(-1.25,-.62,x),d=smoothstep(.15,.7,x);h+=V(amp,f)*(.03+.54*w*w*(1.-.45*x*x)*mix(1.,.45+.55*smoothstep(-.5,.5,sin(c.y*17.+floor(k)*2.)),d));` },
    star: { at: [-1, 0, 1, 0], tall: 0.62, src: `float R=max(abs(cc),.1),l=r/R;vec3 v=vec3(c/max(r,1e-3)*sin(l),cos(l));v.xz=vec2(v.x*sr.x-v.z*sr.y,v.x*sr.y+v.z*sr.x);v.yz=vec2(v.y*sr.z-v.z*sr.w,v.y*sr.w+v.z*sr.z);v=abs(v);float m=max(v.x,max(v.y,v.z));h+=amp*(.05+.52*smoothstep(.84,.985,m));` },
    drop: { at: [-1, 0, 1, 0], tall: 0.9, src: `float R=max(abs(cc),.1),l=r/R,n=hh(floor(c/cs+.5)*.713+2.);vec3 v=vec3(c/max(r,1e-3)*sin(l),cos(l));float g=dot(v,sr.xyz),k=max(g*.88+.12,0.);h+=amp*(.46+.30*sr.w)*k*k*(.18+.82*k)*(.80+.24*n)*(1.+.09*sin(T*3.5+g*9.));` },
    spike: { at: [-1, 0, 1, 0], tall: 0.5, src: `float n=hh(floor(c/cs+.5)*.713+1.);h+=amp*(.10+.38*n*n)*(.86+.14*sin(T*4.+n*40.));` },
    hark: { at: [-1, 0, 1, 0], tall: 0.28, src: `float q=.5+.5*cos(r*10.+T*5.);h+=amp*(.02+(.13+.30*uV)*q*q*q*q*smoothstep(1.5,.6,r));` },
    rung: { at: [-1, 0, 0, 1], tall: 0.3, src: `float a=abs(c.y)/H2,k=abs(fract(c.x/.26+T*.5)-.5);h+=V(amp,f)*max(.28*sqrt(max(1.-sq((a-.68)/.24),0.)),.15*smoothstep(.17,.11,k)*step(a,.7));` },
  };
  const TOOLS = {
    gear: `float gear(vec2 q,float R,float n,float a){float r=length(q);if(r>R+.14)return 0.;float g=atan(q.y,q.x)-a,t=smoothstep(-.12,.22,cos(g*n)-(r-R)*1.5);
 return smoothstep(.02,-.02,r-R+.11-t*.22)*smoothstep(R*.30,R*.38,r);} // six teeth and four, one always standing before a gap
`,
    check: `float seg(vec2 p,vec2 a,vec2 b,float k){vec2 e=(b-a)*k;return length(p-a-e*clamp(dot(p-a,e)/max(dot(e,e),1e-5),0.,1.));}
`,
    morph: `float solid(int i,vec2 q){vec2 a=abs(q);float r=length(q);if(i==0)return smoothstep(.02,-.02,max(a.x,a.y)-.55);if(i==1)return max(0.,1.15-max(a.x,a.y)*1.75);if(i==2)return sqrt(max(.42-r*r,0.))*1.55;
 float g=atan(q.y,q.x);return smoothstep(.05,-.02,r-(.5+.24*cos(g*5.)))*(1.15-r*.95);}
`,
  };
  const names = Object.keys(MOTIFS);
  names.forEach((k, i) => { MOTIFS[k].id = i; });
  // The programs. One of them draws, the others put their triangle out of the picture: a shader with all the motifs in it would be five times as slow.
  const PROGRAMS = [["DART"], ["HOLE"], ["DART", "SOFT"], ["TWOSIDED"], ["BROKEN", "IRON"], ["ROLL"], ["BALL"], ["WRUNG"]];
  const motifsOf = (n) => names.filter((k) => (n < 5 ? MOTIFS[k].at[0] === n : MOTIFS[k].at[n - 4]));

  const SHARED = String.raw`const float TH=.05,LIP=.075,LW=.05;const vec3 KC=vec3(1.75,1.12,.66),CC=vec3(.17,.50,1.30);
float sq(float x){return x*x;}
float hi1(float n){return fract(sin(n*127.1+3.7)*4375.5453);}
`;
  const PASSED = "IO mat3 M;IO vec3 KL,CL,BX,GC,LC,gd;IO float BL,cs,rr,rs,PL,gTop,kc,cc,zc,W2,H2,CR,SP,ST,PO,hpx,glo,fl,jl,amp;IO float lod,lt,RC,cv;\n#ifdef SOFT\nIO float soft;\n#endif\nIO vec4 sr,b0,b1,b2,d0,d1,d2;IO vec2 g1,g2,mr,fd,br,vl;IO int mid;";

  const BED = String.raw`
float hh(vec2 c){vec3 p=fract(vec3(c.xyx)*vec3(7.1031,9.1030,8.0973)+.37);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
#ifdef BROKEN
float zig(float y){return .09*(abs(fract(y*1.9+.2)-.5)*4.-1.)+.05*(abs(fract(y*4.7)-.5)*4.-1.)+y*.22;}
#endif
// From the room into the sheet: q.xy along it, q.z over it; d is carried along as a direction. fwd() is the way back.
void inv(inout vec3 p,inout vec3 d){
#ifdef BALL
 if(kc!=0.){float s=sign(kc);p.z+=cc-zc;float r=max(length(p.xy),1e-4),l2=r*r+p.z*p.z,l=sqrt(l2),R=abs(cc),th=atan(r,p.z*s);vec2 e=p.xy/r;float dr=dot(e,d.xy),dt=e.x*d.y-e.y*d.x;
  vec3 q=vec3(e*th*R,s*(l-R));d=vec3(e*R*s*(p.z*dr-r*d.z)/l2+vec2(-e.y,e.x)*dt*th*R/r,s*(r*dr+p.z*d.z)/l);p=q;}
#endif
#ifdef ROLL
 if(kc!=0.){float s=sign(kc);p.z+=cc-zc;float l2=dot(p.xz,p.xz)+1e-8,l=sqrt(l2),R=abs(cc),th=atan(p.x,p.z*s);vec3 q=vec3(th*R,p.y,s*(l-R));d=vec3(R*s*(p.z*d.x-p.x*d.z)/l2,d.y,s*(p.x*d.x+p.z*d.z)/l);p=q;}
#endif
#ifdef WRUNG
 {float a=kc*p.x,c=cos(a),s=sin(a);p.yz=vec2(c*p.y+s*p.z,c*p.z-s*p.y);d.yz=vec2(c*d.y+s*d.z,c*d.z-s*d.y)+kc*d.x*vec2(p.z,-p.y);}
#endif
#ifdef BROKEN
 if(SP>0.){float k=p.x>zig(p.y)?1.:-1.;p-=k*vec3(SP,-SP*.5,ST);if(k>0.)p.x+=PO;} // the right half lives on its own, far along the sheet
#endif
}
vec3 fwd(vec3 p,out vec3 n){n=vec3(0,0,1); // n: the way a pin points there
#ifdef BROKEN
 if(SP>0.){float k=p.x>5.?1.:-1.;if(k>0.)p.x-=PO;p+=k*vec3(SP,-SP*.5,ST);}
#endif
#ifdef WRUNG
 {float a=kc*p.x,c=cos(a),s=sin(a);p.yz=vec2(c*p.y-s*p.z,s*p.y+c*p.z);n.yz=vec2(-s,c);}
#endif
#ifdef ROLL
 if(kc!=0.){float s=sign(kc),R=abs(cc),t=p.x/R,l=R+s*p.z;n=vec3(s*sin(t),0.,cos(t));p=vec3(n.x*s*l,p.y,n.z*s*l-cc+zc);}
#endif
#ifdef BALL
 if(kc!=0.){float s=sign(kc),R=abs(cc),r=max(length(p.xy),1e-5),t=r/R,l=R+s*p.z;n=vec3(p.xy/r*s*sin(t),cos(t));p=n*s*l+vec3(0,0,zc-cc);}
#endif
 return p;}
// How far outside its outline: a rectangle with round corners, down to a disc; with a hole; drawn to a point (x_dart).
float outl(vec2 p){float e2=-9.;
#ifdef BROKEN
 if(SP>0.){float k=p.x>5.?1.:-1.;if(k>0.)p.x-=PO;e2=k*(zig(p.y)-p.x)-(LW+rr*2.)*(1.-min(SP*14.,1.));}
#endif
#ifdef DART
 p.x+=x_dart*(abs(p.y)-H2*.5);
#endif
 vec2 k=abs(p)-vec2(W2,H2)+CR;float e=length(max(k,0.))+min(max(k.x,k.y),0.)-CR;
#ifdef HOLE
 if(x_hole>.01)e=max(e,x_hole-length(p));
#endif
 return max(e,e2);}
`;

  const height = (list) => String.raw`
float V(float w,float f){return w>=1.?w:clamp(1.55*w-.55*f,0.,1.);} // a change runs over the bed as a wave
float snap(float x){return x<=0.?0.:1.-exp(-6.*x)*(cos(10.*x)+.6*sin(10.*x));} // pushed up, past its mark, and back to it
${list.map(k=>TOOLS[k]||'').join('')}// The height every pin is pushed to. j is a pin's own lateness, in units of what is going by.
float H(vec2 c,float j){
#ifdef BROKEN
 if(c.x>5.)c.x-=PO;
#endif
 float r=length(c),f=clamp(.5+.33*(c.x-c.y),0.,1.)+j*.2,T=fl+j*jl,h=x_base+.010*sin(c.x*4.1-c.y*2.7+uT*.7)+dot(c,vl)-.06*uWind;if(abs(uImp)>.001)h+=uImp*.20*cos(r*8.-uT*15.)*exp(-r*.7); // wound up they all go in; landed, a ring runs out
${list.map((k,i)=>` ${i?'else ':''}if(mid==${MOTIFS[k].id}){${MOTIFS[k].src}} // ${k}`).join('\n')}
 if(uSpark>.02){float q=length(c-g2);h+=uSpark*.17*cos(q*9.-uT*13.)*exp(-q*1.7);}
 if(abs(x_ring)+abs(x_dent)>.004){float e=length(c-vec2(x_hitx,x_hity)),q=e-x_front;h+=x_ring*.26*cos(q*10.)*exp(-q*q*16.)-x_dent*exp(-e*e*11.);}
 return max(h,0.);}
`;

  const PINS = String.raw`
#ifdef BALL
#define LAMP 8
#define STEPS 100
#else
#define STEPS 130
#ifdef ROLL
#define LAMP 10
#else
#define LAMP 9
#endif
#endif
float bar(float x,float w,float s){return smoothstep(w+s,w-s,abs(x));}
// A dark studio: a warm window high on the left with a crossbar, a cold strip on the right, a pale floor, a thin light overhead.
vec3 env(vec3 d,float b){
 float x=d.x+.50+.14*d.y,y=d.y-.54,a=bar(x,.23,.05+b)*bar(y,.27,.06+b)*(1.-.55*bar(x-.02,.012,.03+b));
 float c=bar(d.x-.76,.075,.04+b)*bar(d.y-.02,.62,.16+b),h=bar(d.y-.02,.04,.10+b),f=smoothstep(-.15,-1.,d.y),t=bar(length(d.xz-vec2(.1,.1))-.42,.05,.05+b)*step(0.,d.y);
 return KC*a*3.4+CC*c*2.3+vec3(.045,.053,.072)*(.7+.6*d.y)-vec3(.02,.022,.028)*h+vec3(.17,.16,.155)*f*f+vec3(.30,.33,.40)*t;}
void main(){o=vec4(0);
 if(dot(u,u)>3.4)return;
 vec3 e0=vec3(0,0,4.2),r0=normalize(vec3(u,-4.2));vec3 ro=e0*M,rd=r0*M;
 vec3 iv=1./(abs(rd)+1e-5)*(step(0.,rd)*2.-1.),t0=(vec3(-BX.xy,BL)-ro)*iv,t1=(BX-ro)*iv,ta=min(t0,t1),tz=max(t0,t1);float t=max(ta.x,max(ta.y,ta.z)),far=min(tz.x,min(tz.y,tz.z));if(far<=t)return;
 {float a=max(dot(rd.xy,rd.xy),1e-5),b=dot(ro.xy,rd.xy)/a,q=b*b-(dot(ro.xy,ro.xy)-RC*RC)/a;if(q<=0.)return;q=sqrt(q);t=max(t,-b-q);far=min(far,q-b);if(far<=t)return;}
 float px=1.72/(uS*max(uSize,.1));
#ifdef BALL
 if(kc!=0.){vec3 w=ro-vec3(0,0,zc-cc);float R=abs(cc)+(kc>0.?gTop+rr*2.:PL+.04);if(mid==DROP){float l=(.52+.34*sr.w)*max(amp,0.)*.5;w-=sr.xyz*l;R=abs(cc)+gTop+rr*2.-.9*max(amp,0.)+l;}float b=dot(w,rd),q=b*b-dot(w,w)+R*R;if(q<=0.)return;q=sqrt(q);t=max(t,-b-q);far=min(far,q-b);if(far<=t)return;} // curled up it fits in a sphere, a drop in a smaller one
#endif
#ifdef ROLL
 if(kc!=0.){vec2 w=ro.xz-vec2(0.,zc-cc);float a=max(dot(rd.xz,rd.xz),1e-4),b=dot(w,rd.xz)/a,R=abs(cc)+(kc>0.?gTop+rr*2.:PL+.04),q=b*b-(dot(w,w)-R*R)/a;if(q<=0.)return;q=sqrt(q);t=max(t,-b-q);far=min(far,q-b);if(far<=t)return;}
#endif
 vec4 A0=vec4(0),N0=A0;vec2 A1=vec2(0);float T0=0.,N1=0.;int n=0;
 float tI=99.;
#ifdef IRON
 float aI=0.;vec3 bI=vec3(mr,.62+(1.-amp)*1.6);if(mid==IRON){vec3 w=ro-bI;float b=dot(w,rd),r2=dot(w,w)-b*b;aI=clamp((.34-sqrt(max(r2,0.)))/px+.5,0.,1.);if(aI>0.)tI=-b-sqrt(max(.1156-r2,0.));}

#endif
#ifdef WRUNG
 const bool flat_=false,convex=false;
#elif defined(ROLL)||defined(BALL)
 bool flat_=kc==0.,convex=kc>=0.;
#else
 const bool flat_=true,convex=true;
#endif
float eP=9.,out0=0.,pw=px;
#ifdef SOFT
pw+=rr*soft; // seen small and moving, a pin ends softly
#endif
float top=gTop+rr*2.,bot=-PL-.02,low=top-(.30-.12*uNr)*max(amp,0.),bend=flat_?1.:.5; // toward a bent outline in shorter steps, or it is stepped over
#ifdef ROLL
 if(kc>0.)bend=.85;
#endif
 // The walk, from cell to cell. The first two things it meets are kept, so that the edge of a pin can be thin air in part.
 vec3 KB=KL*M,CB=CL*M;
 for(int i=0;i<STEPS;i++){
#ifdef IRON
  if(t>min(far,tI)&&tI<=far+1.&&aI>0.){vec4 r1=vec4(0,0,0,aI),r2=vec4(normalize(ro+rd*tI-bI),4.);if(n==0){A0=r1;N0=r2;T0=tI;}else{A1=r1.zw;N1=r2.w;}n++;tI=99.;if(aI>.98)break;aI=0.;}
#endif
  if(t>far)break;
  if(n>1)break;
  vec3 p=ro+rd*t,q=p,d=rd;inv(q,d);
  if(q.z>top){if(d.z>=-1e-3&&convex)t=far+1e-3;else t+=(convex?(q.z-top)/max(-d.z,.02):(q.z-top)+.014)+.002;continue;}
  if(q.z<bot){if(d.z<=1e-3&&flat_)t=far+1e-3;else t+=(bot-q.z)/max(flat_?d.z:1.,.02)+.002;continue;}
  float e=outl(q.xy);
  if(e>0.){if(cv>.5&&(flat_||rd.z<0.)&&outl(q.xy+d.xy*.01)>e)t=far+1e-3;else t+=e/max(length(d.xy),.05)*(q.z<0.&&!flat_?min(bend,.62):bend)+px*.6;continue;}
  if(q.z<0.&&q.z>-TH||(e>-LW&&q.z<LIP&&q.z>-TH)){vec4 r1=vec4(q,1.),r2=vec4(0,0,0,2.);float th=t;
   if(e>-LW){ // the edge: back to its inner wall, and thin air in part along its outline
    vec2 ge=vec2(outl(q.xy+vec2(.006,0.)),outl(q.xy+vec2(0.,.006)))-e;ge=normalize(ge+1e-7);float dn=dot(ge,d.xy),k=(e+LW)/max(dn,.05);if(eP<-LW&&dn>0.&&k<out0&&q.z-d.z*k<LIP){th-=k;r1.xyz-=d*k;e=-LW;}
    float zk=(dn<0.)!=(d.z<0.)?LIP:-TH;r1.w=clamp(abs(e*d.z+(zk-r1.z)*dn)/(length(vec2(dn,d.z))*px)+.15,0.,1.);r2=vec4(ge,e,3.);
    t=th+(dn<0.?(zk-r1.z)/d.z:-e/max(dn,.01))+px;}
   if(n==0){A0=r1;N0=r2;T0=th;}else{A1=r1.zw;N1=r2.w;}n++;if(r1.w>.98)break;continue;}
  eP=e;
#ifdef BALL
  if(mid==TIDE&&q.z>low&&convex&&d.z<0.){float x=q.x*mr.x+q.y*mr.y,y=q.y*mr.x-q.x*mr.y-.30*sin(x*2.5+fl*.55)-.10*sin(x*5.3-fl*.83),k=max(y-.52,-.24-y)*.55-cs;if(k>cs){t+=min(k/max(length(d.xy),.05),(q.z-low)/-d.z+.002);continue;}} // before and behind the wave there is only air
#endif
  // the cell this ray is in, and the way out of it: near the outline in short steps, but not high over it
  vec2 g=vec2(q.x/cs,q.y/(cs*.8660254));float y0=floor(g.y),y1=y0+1.,o0=mod(y0,2.)*.5,o1=.5-o0;vec2 c0=vec2((floor(g.x-o0+.5)+o0)*cs,y0*.8660254*cs),c1=vec2((floor(g.x-o1+.5)+o1)*cs,y1*.8660254*cs);
  vec2 a0=q.xy-c0,a1=q.xy-c1;bool k0=dot(a0,a0)<dot(a1,a1);vec2 c=k0?c0:c1,v=k0?a0:a1;
  vec3 pn=vec3(v.x,v.x*.5+v.y*.8660254,v.y*.8660254-v.x*.5),dn=vec3(d.x,d.x*.5+d.y*.8660254,d.y*.8660254-d.x*.5);
  vec3 ex=(cs*.5-pn*sign(dn))/max(abs(dn),1e-4);float out_=max(min(ex.x,min(ex.y,ex.z)),0.)+cs*.02,fl_=9.;if(e>-LW-cs){if(q.z<LIP||!convex)out_=min(out_,cs*.4);if(q.z>LIP&&d.z<0.)out_=min(out_,(LIP-q.z)/d.z+2e-4);}out0=out_;
#ifdef BALL
  if(mid==DROP&&q.z>.2)out_=min(out_,cs*1.7); // far out the cells grow narrow toward the middle
#endif
  if(q.z>=0.&&d.z<0.)fl_=-q.z/d.z;else if(q.z<=-TH&&d.z>0.)fl_=(-TH-q.z)/d.z; // the plate, from over it or from under it
#ifdef BALL
  if(mid==DROP&&q.z>.12){vec3 w=p-vec3(0,0,zc-cc);float g=dot(w,sr.xyz)/length(w),k=max(g*.88+.25,0.);if(q.z>.2+(.54+.36*sr.w)*max(amp,0.)*k*k*(.18+.82*k)){t+=max(out_,cs*.8);continue;}} // over the drop there is only air
#endif
  if(outl(c)<-LW-rr*.9){
   float k=hh(c),h=H(c,k>.984?-5.*lt:k-.5)+rr*.75+(k>.984?.02*lt:0.)+fract(k*37.)*.012,lo=min(q.z,q.z+d.z*out_),hi=max(q.z,q.z+d.z*out_);
   if(lo<h+rr&&hi>h-PL-rs){
    float L=max(PL,h+.03);
#ifdef TWOSIDED
    if(mid==TWOSIDED)L=2.*h+TH; // a wall with pins on both its faces
#endif
    vec3 ax,A=fwd(vec3(c,h),ax),w=p-A;float b=dot(w,rd),r2=dot(w,w)-b*b,dd=sqrt(max(r2,0.));
    if(dd<rr+pw*.5){float al=clamp((rr-dd)/pw+.5,0.,1.),tb=-b-sqrt(max(rr*rr-r2,0.));if(tb<fl_+rr&&t+tb<tI){vec4 r1=vec4(c,h,al),r2=vec4(normalize(w+rd*tb),0.);if(n==0){A0=r1;N0=r2;T0=t+tb;}else{A1=r1.zw;N1=r2.w;}n++;if(al>.98||n>1)break;}}
    
#ifdef TWOSIDED
    if(mid==TWOSIDED){vec3 z=w+ax*L;float bz=dot(z,rd),e2=dot(z,z)-bz*bz,ez=sqrt(max(e2,0.)),tz2=-bz-sqrt(max(rr*rr-e2,0.));if(ez<rr+px*.5&&t+tz2<tI){vec4 r1=vec4(c,h-L,clamp((rr-ez)/px+.5,0.,1.)),r2=vec4(normalize(z+rd*tz2),0.);if(n==0){A0=r1;N0=r2;T0=t+tz2;}else{A1=r1.zw;N1=r2.w;}n++;if(r1.w>.98||n>1)break;}}
#endif
    float da=dot(rd,ax),wa=dot(w,ax),s0=(da*wa-b)/max(1.-da*da,1e-4);vec3 m=w+rd*s0;float along=dot(m,ax);vec3 pe=m-ax*along;float x=length(pe);
    if(along<-L){vec3 wb=w+ax*L;s0=-dot(wb,rd);pe=wb+rd*s0;x=length(pe);along=-L;da=0.;}
    if(along<0.&&x<rs+pw*.5){float al=clamp((rs-x)/pw+.5,0.,1.),kz=sqrt(max(rs*rs-x*x,0.)),sd=sqrt(max(1.-da*da,.03)),ts=s0-kz/sd,zh=h+along-da*kz;
     if(ts<fl_+.01&&t+ts<tI&&(zh>-.01||zh<-TH+.01)){vec4 r1=vec4(c,zh,al),r2=vec4(normalize(pe-(rd-ax*da)*kz/sd),1.);if(n==0){A0=r1;N0=r2;T0=t+ts;}else{A1=r1.zw;N1=r2.w;}n++;if(al>.98||n>1)break;}}
   }}
  if(fl_<out_&&t+fl_<tI){vec4 r1=vec4(q.xy+d.xy*fl_,q.z+d.z*fl_,1.);t+=fl_;if(n==0){A0=r1;N0=vec4(0,0,0,2.);T0=t;}else{A1=r1.zw;N1=vec4(0,0,0,2.).w;}n++;break;}
  t+=out_;
 }
 if(n==0)return;
#ifdef SOFT
 if(soft>.02)A1.y=min(A1.y*2.,1.);
#endif
 vec4 C=vec4(0);float sh=1.,hm=0.,hM=0.;vec2 gr=vec2(0);
 {
  vec4 a=A0;vec3 n0=N0.xyz;float ty=N0.w;vec3 P=ro+rd*T0;vec3 m,m2=vec3(.30,.24,.20);
  vec3 W=M*P;float spot=mix(.42,1.12,exp(-dot(W-KL*vec3(.45,.88,.8),W-KL*vec3(.45,.88,.8))*.75)); // the lamp has a middle and an edge
#ifdef IRON
  if(ty>3.5){ // the steel ball that lies on them
   vec3 rf=reflect(rd,n0),vr=M*rf;m=env(vr,.02)*1.1;
   if(rf.z<-.02){vec3 z=P+rf*((.30-P.z)/rf.z);vec2 g=vec2(z.x/cs,z.y/(cs*.8660254));float yy=floor(g.y+.5),oo=mod(yy,2.)*.5;vec2 k=vec2(g.x-oo-floor(g.x-oo+.5),(g.y-yy)*.866);float bl=clamp(length(z-P)*1.3,0.,1.),q=dot(k,k);
    vec3 s=vec3(.40,.44,.54)*mix(smoothstep(.22,.05,q)*(.45+.55*bar(k.x+.12,.12,.1)*bar(k.y-.12,.12,.1)*2.),.42,bl);s*=smoothstep(1.35,.7,length(z.xy))*smoothstep(0.,.35,length(z-P));m=mix(m*.4,s*spot,smoothstep(-.02,-.12,rf.z));}
   m+=(KC*pow(max(dot(normalize(KB-rd),n0),0.),260.)*3.+KC*max(dot(n0,KB),0.)*.07)*spot;
  }else
#endif
  {
    vec3 fq=P,fd=KB;inv(fq,fd);
  {
  for(int s=1;s<LAMP;s++){ // four neighbours, then five steps toward the lamp; what shows through its edge lies in the same shadow
   float w=cs*1.5,g=float(s-4),f=cs*.9*g*(1.+.22*g);vec2 z=a.xy+(s<3?vec2(s==1?-w:w,0.):s<5?vec2(0.,s==3?-w:w):fd.xy*f);
   if(s>4&&(sh<=0.||fd.z<-.12&&a.z>=-.02||a.z<-.02||a.z+fd.z*f>top||outl(z)>0.))break;
   float h=H(z,0.);if(s<5){hm+=h;hM=max(hM,h);w=.5/w*((s&1)==1?-1.:1.);if(s<3)gr.x+=h*w;else gr.y+=h*w;}
   else sh=min(sh,1.-clamp((h+rr*.9-a.z-fd.z*f)*(9./(1.+g*.5)),0.,1.));}
  hm=hm*.25+rr*.75;hM+=rr*.75;}
  sh*=smoothstep(-.12,.2,fd.z*(a.z<-.02?-1.:1.));
#ifdef IRON
  if(mid==IRON&&a.z>-.02){vec3 w=bI-P;float al=dot(w,KB);if(al>0.)sh*=smoothstep(.26,.46,length(w-KB*al));}
#endif
  float key=sh*spot;
  // which way the sheet faces here, and the relief on it, as the room sees it
  vec3 N,X,Y,q0=fwd(vec3(a.xy,0.),N);X=normalize(fwd(vec3(a.xy+vec2(.01,0.),0.),X)-q0),Y=cross(N,X);
  vec3 G=normalize(N-(X*gr.x+Y*gr.y)*.8);
  float below=max(hM-a.z,0.);float ao=1./(1.+below*below*60.+below*3.);float hi=smoothstep(.05,.42,a.z)*min(.1+x_ember,1.),lift=smoothstep(.05,.34,hm);
  // the face that mirrors the studio, and how dull it is: a head (each a little askew), a shaft, the plate, its steel edge
  vec3 nr=n0;float bl=hpx;
  if(ty<.5)nr=normalize(n0+(vec3(hh(a.xy+3.),hh(a.xy+5.),hh(a.xy+9.))-.5)*.10);else if(ty<1.5)bl+=.12;else if(ty<2.5){nr=-N;bl=.35;}else{
   float e=n0.z;vec2 ge=n0.xy;
   float tp=smoothstep(LIP-.03,LIP-.004,a.z),s=clamp((e+LW*.5)/(LW*.5),-1.,1.);vec3 gx=X*ge.x+Y*ge.y;nr=normalize(mix(gx*(e>-LW*.5?1.:-1.),normalize(N+gx*s*s*s*.9),tp));if(a.z<-TH+.012)nr=normalize(nr*.5-N);bl=.10;}
  vec3 E=env(M*reflect(rd,nr),bl);
  if(ty<.5){
   float up=dot(n0,N),gap=smoothstep(-.35,.75,up),fr=1.+dot(rd,n0);
   float dif=max(dot(normalize(n0*.6+G*.7),KB),0.);
   vec3 tint=mix(mix(vec3(.19,.33,.58),vec3(1.0,.88,.76),hi),mix(vec3(.38,.13,.17),vec3(1.25,.42,.20),hi),clamp(uA,0.,1.)*.9);
   m=tint*(E*mix(.22,1.,sh)*mix(.40,1.2,spot)*mix(.3,1.,gap)+KC*dif*key*.95+CC*(max(dot(normalize(n0+G*.4),CB),0.)*.62+fr*fr*fr*.55)+vec3(.012,.022,.055));
   m*=mix(.28,1.,ao)*mix(.38,1.,gap);
   m+=LC*lift*(.62*(1.-gap)*(1.-gap)*exp(-a.z*1.2)+.02)+GC*glo*(.55*(1.-gap)*exp(-a.z*2.5)+.05+uA*.5*hi*hi*(.4+.6*gap));
  }else if(ty<1.5){ // a shaft
   float dif=max(dot(n0,KB),0.);
   m=vec3(.55,.66,.90)*(E*.75*mix(.25,1.,sh)+KC*dif*key*.7+CC*max(dot(n0,CB),0.)*.6+vec3(.012,.02,.045));
   float dep=a.z>0.?exp(-max(hm-a.z,0.)*7.)*smoothstep(-.03,.14,a.z):.85;m*=dep;if(a.z>0.)m+=(LC*lift*.80+GC*glo*.9)*exp(-a.z*5.5);else m+=GC*glo*clamp(-M[2].z*3.,0.,1.)*exp(a.z*4.5); // and behind, when it turns its back
  }else if(ty<2.5){ // the plate, and what shines through it
   m=vec3(.006,.012,.030)+(a.z<-.02?E*vec3(.12,.125,.14):vec3(.02,.028,.045)*key*exp(-hm*8.)+LC*lift*.42*exp(-hm*1.5)+vec3(.004,.022,.085)*(1.-lift))+(a.z>-.03?GC*glo*(.12+1.25*exp(-dot(a.xy,a.xy)*2.2)):vec3(0));
  }else{ // its steel edge
   m=vec3(.74,.77,.84)*(E*mix(.6,1.05,spot)+KC*max(dot(nr,KB),0.)*.30*spot+CC*max(dot(nr,CB),0.)*.12+.03)*(.93+.07*sin(a.z*900.));m=mix(m,m*vec3(1.2,.55,.45),clamp(uA,0.,1.)*.7);
  }
#ifdef SOFT
  if(lod>.01&&ty<2.5){float w=smoothstep(.05,.42,hm);vec3 z=a.z<-.02?vec3(.03,.06,.13)+vec3(.19,.33,.58)*(KC*max(dot(-N,KB),0.)*spot*.5+CC*max(dot(-N,CB),0.)*.5):mix(vec3(.19,.33,.58),vec3(1.0,.88,.76),w)*(KC*max(dot(G,KB),0.)*spot*mix(.55,.85,sh)+CC*max(dot(G,CB),0.)*.7+vec3(.05,.07,.13))+LC*lift*.13;m=mix(m,z,lod);}
#endif
  // what shows through the edge of a pin, less than a pixel of it: the same light, from the height it has
  float w2=smoothstep(.05,.42,A1.x);m2=mix(vec3(.19,.33,.58),vec3(1.0,.88,.76),w2)*(KC*max(dot(G,KB),0.)*key*.8+CC*max(dot(G,CB),0.)*.6+vec3(.04,.06,.11))*(N1<.5?1.:N1<1.5?.55:N1<2.5?.10:.5)+LC*lift*(N1<.5?.03:.16);m2=mix(m2,m2*vec3(1.3,.45,.4),clamp(uA,0.,1.));
  }
  C=vec4(m*a.w,a.w);if(n>1)C+=vec4(m2,1.)*A1.y*(1.-C.a);
 }
 float f=1.;if(uF<.985){float q=ns(vec3(u*7.,1.))*.7+ns(vec3(u*23.,4.))*.3;f=smoothstep(q-.06,q+.06,uF*1.35-.15);}
 o=vec4(max(C.rgb,0.)*mix(.22,1.,uW),C.a)*f;}
`;

  const vertex = (me, list) => String.raw`
// Everything that is the same for the whole picture is worked out here, once. The pins go back in, the bed takes its new form, the pins come out again:
// a motif only stands when its channel is past the middle, and never on a bed it was not made for. So one of these programs is enough at any time.
vec3 bendOf(float b,float E){float a=clamp(abs(b),0.,1.)*3.14159265;if(a<.012)return vec3(0.,E,0.);float k=(a<1.5707963?sin(a):1.)/E;return vec3(k*sign(b),a/k,(1.-cos(a))/k*.5*sign(b));} // half the angle it wraps and how far it may reach: how sharply it is bent, how long it must be, how far back its middle lies
vec4 fallen(float i){float k=t_go*.36+i*.36,n=floor(k)*7.+i*3.;k=fract(k);return vec4((vec2(hi1(n),hi1(n+41.))-.5)*.9,k*2.4,smoothstep(0.,.05,k)*(1.-smoothstep(.75,1.,k)));}
void main(){
 gl_Position=vec4(3.,3.,0.,1.);u=vec2(0);
 // which bed
 float r0=abs(x_roll),r1=abs(x_ball),r2=abs(x_twist)*.4;vec3 be=clamp((vec3(r0,r1,r2)-1.5*(vec3(r1+r2,r0+r2,r0+r1))-.08)/.92,0.,1.);int kind=be.x>0.?1:be.y>0.?2:be.z>0.?3:0;float bend=be.x+be.y+be.z;
 // which motif
 float w=.5,tall=0.;ivec4 in_=ivec4(0);mid=-1;
${names.map((k)=>` if(${k==='orb'?'x_orb+x_jug':'x_'+k}>w){w=${k==='orb'?'x_orb+x_jug':'x_'+k};mid=${MOTIFS[k].id};tall=${MOTIFS[k].tall.toFixed(2)};in_=ivec4(${MOTIFS[k].at});}`).join('\n')}
 amp=(w<1.?(w-.5)*2.:w)*x_high*(1.-.85*uWind);vec3 raw=vec3(r0,r1,r2),ok=vec3(in_.yzw);vec3 gate=mix(1.-smoothstep(.02,.08,raw),vec3(1),ok);amp*=gate.x*gate.y*gate.z;
 int me=0;if(kind==0){if(in_.x<0)amp=0.;me=max(in_.x,0);}else{me=4+kind;float has=kind==1?ok.x:kind==2?ok.y:ok.z;if(has<.5)amp=0.;else if(in_.x<0)amp*=smoothstep(0.,.3,bend);}
 if(me!=${me})return;
 float a=x_yaw+uP.x*.22,b=x_pitch+uP.y*.18+.34*uWind+.12*max(uImp,0.),z=x_spin;vec3 n=vec3(sin(a)*cos(b),sin(b),cos(a)*cos(b)),ex=vec3(cos(a),0.,-sin(a)),ey=cross(n,ex);M=mat3(ex*cos(z)+ey*sin(z),ey*cos(z)-ex*sin(z),n);
 KL=normalize(vec3(-.76,.50,.36)+clamp(x_hill,0.,1.)*vec3(max(uP.x,0.)*1.05,min(uP.y,0.)*.75,max(max(uP.x,-uP.y),0.)*.45)); /* a tower that leans away takes the lamp with it */CL=normalize(vec3(.88,-.10,.24));mat2 r=rot(uTilt);KL.xy=KL.xy*r;CL.xy=CL.xy*r;
 cs=(uS<175.?.078:.0625)*(1.+(.42-.30*clamp(x_drum,0.,1.))*smoothstep(.76,.97,abs(x_roll))+.20*smoothstep(.2,.42,abs(x_ball)));rr=cs*.47;rs=cs*.2;PL=max(x_pin,.12);hpx=.5/(rr*uS*max(uSize,.2));lod=smoothstep(200.,140.,uS)*abs(x_dart)*.4; // seen small and running, the heads run together into one smooth surface
 lt=kind==1?0.:smoothstep(.54,.64,x_bw); // the few pins that come late: on a small or an arched bed one alone would stick out
#ifdef SOFT
 soft=smoothstep(200.,140.,uS)*.45*clamp(abs(x_dart),0.,1.);
#endif
 LC=x_heat<0.?mix(vec3(1.30,.50,.24),vec3(.22,.85,1.35),clamp(-x_heat,0.,1.)):mix(vec3(1.30,.50,.24),vec3(1.9,.60,.10),clamp(x_heat,0.,1.));LC=mix(LC,vec3(1.9,.16,.06),clamp(uA,0.,1.))*x_ember;
PO=cs*200.;
 glo=abs(x_glow)*(1.+.25*uSpark);GC=mix(x_glow<0.?vec3(.16,.62,1.5):vec3(1.5,.74,.24),vec3(1.7,.13,.05),clamp(uA,0.,1.));
 SP=0.;ST=0.;W2=x_bw;H2=x_bh;kc=cc=zc=0.;float o=PL,E=x_bw;
#ifdef BROKEN
 SP=x_split*min(amp,1.);SP=SP>.003?SP:0.;ST=x_step*min(SP*14.,1.);
#endif
#ifdef ROLL
 if(kind==1){float N=floor(TAU*x_bw/cs+.5),k=smoothstep(.93,.995,bend);E=mix(E,N*cs/TAU,k);vec3 B=bendOf(bend*sign(x_roll),E);kc=B.x;zc=B.z;W2=B.y;W2+=k*k*.3; // a closed drum has no seam: it turns by the width of one pin, over and over
  float t=mod(t_turn,TAU/N)*k,c=cos(t),s=sin(t);M=mat3(M[0]*c-M[2]*s,M[1],M[2]*c+M[0]*s);}
#endif
#ifdef BALL
 if(kind==2){vec3 B=bendOf(bend*sign(x_ball),E);kc=B.x;zc=B.z;W2=B.y;H2=W2*x_bh/x_bw;W2+=smoothstep(.95,1.,bend)*.3;H2+=smoothstep(.95,1.,bend)*.3;}
#endif
#ifdef WRUNG
 kc=sign(x_twist)*be.z*2.5;
#else
 cc=kc!=0.?1./kc:0.;
#endif
 CR=clamp(x_bc,.05,1.)*min(W2,H2);
 // what passes: where it is now
 fl=t_go;jl=.035*x_go;g1=uP*vec2(.42,.42);g2=uP*.7;vl=vec2(dot(M[0].xy,uVel),dot(M[1].xy,uVel))*-.075;gd=vec3(0,-1,0)*M;
 {float k=clamp(x_jug/max(x_orb+x_jug,.01),0.,1.),a=fl*1.25,s=(1.-min(amp,1.))*.52;b0=vec4(mix(vec2(sin(fl*.37),sin(fl*.53+1.))*.5,vec2(.60*sin(a),.44*sin(a*2.)),k),mix(.40,.235,k),s);
  a+=2.0944;b1=vec4(mix(uP*vec2(.72,.68),vec2(.60*sin(a),.44*sin(a*2.)),k),mix(.25+.1*uNr,.235,k),s);a+=2.0944;b2=vec4(vec2(.60*sin(a),.44*sin(a*2.)),.235*k,s);}
 mr=vec2(cos(fl*.3),sin(fl*.3));fd=vec2(1,0);br=vec2(1,0);d0=d1=d2=vec4(0);sr=vec4(cos(fl*.9),sin(fl*.9),cos(fl*.63),sin(fl*.63));
${list.includes('drop')?' if(mid=='+MOTIFS.drop.id+'){vec2 e=vec2(-x_tugx,-1.-x_tugy);float k=length(e);e/=max(k,1e-3);sr=vec4(vec3(e*r,.12)*M,min(k*.62,1.));amp*=smoothstep(.55,.95,bend);}\n':''}${list.includes('star')?' if(mid=='+MOTIFS.star.id+')amp*=smoothstep(.6,.95,bend);\n':''}${list.includes('fish')?' {float a=fl*.42;mr=vec2(cos(a),sin(a))*.46;fd=vec2(-sin(a),cos(a));}\n':''}${list.includes('hand')?' mr=-vec2(sin(fl),cos(fl));\n':''}${list.includes('tide')?' mr=vec2(cos(fl*.11+.5),sin(fl*.11+.5));\n':''}${list.includes('iron')?' mr=vec2(sin(uT*.83),sin(uT*1.13+1.))*.10;\n':''}${list.includes('bell')?' {float a=.18*sin(fl*TAU*.5)*x_swing;br=vec2(cos(a),sin(a));}\n':''}${list.includes('rain')?' d0=fallen(0.);d1=fallen(1.);d2=fallen(2.);\n':''}
 gTop=min(max(x_base,0.)+.03+.20*abs(uImp)+length(vl)*max(W2,H2)+tall*max(amp,0.)+abs(x_ring)*.26+uSpark*.17+max(-x_dent,0.),1.1);
 // the box it fits in, seen from the sheet
 o=max(gTop+rr*2.,PL);float bn=kc==0.?0.:sin(min(W2*abs(kc),1.5708))*o,cr=clamp(x_bc,.05,1.)*min(x_bw,x_bh);BX=vec3(x_bw+SP*1.1+.02+bn,x_bh+SP*.6+.02+(kind==2?bn:0.),abs(zc)+abs(ST)+gTop+rr*2.);BL=-abs(zc)-abs(ST)-PL-.03;
 if(kind==3){float q=length(vec2(x_bh,o))+.02;BX.y=q;BX.z=q;BL=-q;BX.x=x_bw+.02;}BX.x+=abs(x_dart)*H2*.5;
 RC=kind==3||abs(x_dart)>.01||SP>0.?9.:length(vec2(x_bw,x_bh)-cr)+cr+.02+bn; // and the upright cylinder
 cv=RC>8.||x_hole>.01||kind==1?0.:kind==0||(kc>0.&&W2*kc<1.5&&x_bc>.98&&abs(x_bw-x_bh)<.01)?1.:0.; // a ray that leaves its outline never comes back
#ifdef IRON
 if(mid==${MOTIFS.iron.id})BX.z=max(BX.z,1.+(1.-amp)*1.6);
#endif
 vec2 q=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2))*2.-1.;u=toBody((q*.5+.5)*uR/uS-uC/uS);gl_Position=vec4(q,0.,1.);}`;

  const layers = PROGRAMS.map((flags, n) => {
    const list = motifsOf(n), head = flags.map((f) => "#define " + f + (f === "IRON" ? " " + MOTIFS.iron.id : f === "TWOSIDED" ? " " + MOTIFS.say.id : f === "BALL" ? "\n#define DROP " + MOTIFS.drop.id + "\n#define TIDE " + MOTIFS.tide.id : "") + "\n").join("") + SHARED;
    return { kind: "tiles", count: 1, corners: 3, vertex: head + PASSED.replace(/IO/g, "flat out") + "out vec2 u;" + vertex(n, list), fragment: head + PASSED.replace(/IO/g, "flat in") + "in vec2 u;out vec4 o;" + BED + height(list) + PINS };
  });
  const P = { rest: 0, hz: 2.3, damping: 0.72 }; // a motif: 1 when it is there

  const DOME = 0.16; // at rest the bed is a low dome
  const breathe = (t) => 0.02 * wave(t, 0.15);
  const hold = (t, start, up, down, end) => smooth(start, up, t) * (1 - smooth(down, end, t)); // up, stay, and down again
  const drumBeat = (t, every) => beat(t, every, 5);

  const def = {
    id: "relief",
    name: "Relief",
    collection: "The Matter",
    description: "A thousand and more polished steel pins, and always something passing beneath them. You never see what it is, only what it lifts.",
    color: "#c9d4e6",
    bloom: 0.4,
    pool: [0.5, 0.9, 1.4],
    feel: { lean: 6, squash: 0.06 },
    channels: {
      // the bed
      yaw: { rest: -0.3, hz: 1.8, damping: 0.72 }, // which way it faces, in radians: to the right, and up
      pitch: { rest: 0.62, hz: 1.8, damping: 0.72 },
      spin: { rest: 0, hz: 1.8, damping: 0.8 }, // turned in its own plane
      ball: { rest: 0, hz: 2.2, damping: 0.9 }, // curled up: 1 a closed ball with the pins outward, below 0 a bowl
      roll: { rest: 0, hz: 2.2, damping: 0.9 }, // rolled up: 0.5 an arch, 1 a closed drum, below 0 a trough
      turn: { rest: 0, hz: 3, flow: true }, // the drum turning about its axis, radians a second
      twist: { rest: 0, hz: 2.2, damping: 0.9 }, // a ribbon wrung about its length, radians a unit
      bw: { rest: 1.02, hz: 2, damping: 0.9 }, // half its width and height; bent, how far it reaches
      bh: { rest: 1.02, hz: 2, damping: 0.9 },
      bc: { rest: 1, hz: 2, damping: 1 }, // corners: 1 a disc, 0 a square
      hole: { rest: 0, hz: 2, damping: 0.95 },
      split: { rest: 0, hz: 3, damping: 0.6 }, step: { rest: 0, hz: 3, damping: 0.6 }, // broken in two, this far apart; one half higher than the other
      dart: { rest: 0, hz: 2.4 }, // drawn to a point, to the right
      pin: { rest: 0.42, hz: 3.4 }, // how long the pins are: what stands out in front is missing behind
      base: { rest: 0.03, hz: 3.2, damping: 0.45 }, // how far all of them are pushed out
      glow: { rest: 0, hz: 3 }, // light from under the pins; below 0 it is cold
      heat: { rest: 0.35, hz: 1.6 }, ember: { rest: 1, hz: 2 }, // the light that comes up where they are lifted: -1 ice, 0 rose, 1 fire; and how much of it
      // what passes beneath: one at a time, 1 is there
      go: { rest: 1, hz: 2.5, flow: true }, // how fast it moves on
      high: { rest: 1, hz: 3, damping: 0.6 }, // how tall it stands
      ...Object.fromEntries(names.concat("jug").map((k) => [k, P])), // jug: the wandering ones are three, and thrown round
      draw: { rest: 0, hz: 3, damping: 0.8 }, // how much of the check is drawn
      swing: { rest: 1, hz: 2 }, // how far the bell swings
      front: { rest: 0, hz: 8, damping: 1 }, // where the falling front is, and the ring
      ring: { rest: 0, hz: 5, damping: 0.8 }, dent: { rest: 0, hz: 6, damping: 0.45 }, // a ring running out, a place pressed in
      tugx: { rest: 0, hz: 1.7, damping: 0.32 }, tugy: { rest: 0, hz: 1.9, damping: 0.4 }, // the pull it is carried with; what trails swings after it
      hitx: { rest: 0, hz: 9, damping: 1 }, hity: { rest: 0, hz: 9, damping: 1 }, // from here
    },
    layers,
    still: { flourish: 2.6, collapse: 0.72, wake: 0.55, "poke-left": 0.42, "poke-right": 0.42, annoyed: 1.15, double: 0.55, jump: 0.5, wave: 0.95, yawn: 1.6, "mini-enter": 1.6, "mini-enter-sleep": 1.6, sweep: 1.7, "mini-alert": 2.1, speak: 1.25, notification: 2, settle: 3.4 },

    look: (x, y, t) => ({ hill: 1, yaw: x * 0.72 + 0.09 * wave(t, 0.29), pitch: y * 0.55 + 0.1 + 0.08 * wave(t, 0.21), high: 1 + 0.12 * wave(t, 0.4), spin: 0.16 * wave(t, 0.23), tilt: 3 * wave(t, 0.31), x: x * -0.08, y: y * -0.08 + breathe(t * 2), bw: 0.86, bh: 0.86 }),

    stages: {
      // Two globes go by beneath: one wanders, one comes where you are.
      idle: (t) => ({ tide: 1, ball: DOME + 0.015 * wave(t, 0.13), go: 0.85, high: 0.95 + 0.07 * wave(t, 0.17), base: 0.04 + 0.02 * wave(t, 0.13), bw: 1.02, bh: 1.02, y: 0.02 + breathe(t), yaw: -0.25 + 0.12 * wave(t, 0.07), pitch: 0.66 + 0.06 * wave(t, 0.093) }),
      // The sheet curls up into a ball, a whirl runs round it, and it lies open again.
      flourish: (t) => { const k = hold(t, 0.1, 0.9, 4.5, 5.3); return { heat: 0.5, ball: DOME + (1 - DOME) * k, bw: 1.02 - 0.36 * k, bh: 1.02 - 0.36 * k, coil: k > 0.5 ? 1 : 0, tide: t > 5 ? 1 : 0, go: 1 + 2.2 * k, high: 0.66 + 0.4 * hump(t, 1, 3, 4.6), glow: 0.3 * hump(t, 1, 2.8, 4.8), yaw: -0.3 + 0.7 * hump(t, 0.4, 2.6, 5), pitch: 0.62 - 0.3 * k, y: 0.08 * k, track: 0, wander: 0 }; },
      // A country goes by: hills, and a river between them.
      survey: (t) => ({ heat: 0.1, land: 1, go: 1.7, glow: -0.4, bw: 1.25, bh: 0.8, bc: 0.14, pitch: 0.6, yaw: -0.45 * Math.cos(t * 0.97), y: 0.02, track: 0, wander: 0.3 }),
      // Still water with cold light in it. A fish goes round.
      settle: (t) => ({ heat: -0.75, fish: 1, go: 1.35, pitch: 0.6, yaw: -0.2 + 0.1 * wave(t, 0.09), glow: -0.3 * ease(t, 1.6), high: 0.85, bw: 1.1, bh: 1.1, y: -0.02 + breathe(t), track: 0, wander: 0.3 }),
      // A ribbon wrung like a strand of life, rungs climbing along it.
      roam: (t, b) => { const f = b.facing < 0 ? -1 : 1; return { heat: -0.2, rung: 1, twist: -f * (0.95 + 0.25 * wave(t, 0.23)), bw: 1.26, bh: 0.42, bc: 0.24, pin: 0.4, go: 1.7 * f, high: 1.2, pitch: 0.75 + 0.15 * wave(t, 0.23, 1), yaw: f * 0.22, tilt: f * (-7 + 6 * wave(t, 0.23, 1.6)), y: 0.09 * wave(t, 0.23, 0.6), track: 0, wander: 0 }; },

      // One idea after another: a cube, a pyramid, a dome, a star.
      think: (t) => ({ heat: -0.9, morph: 1, think: 0.7, go: 1.35, bw: 0.88, bh: 0.88, bc: 0.14, pitch: 0.72, yaw: -0.2 + 0.18 * wave(t, 0.08), spin: 0.12 * wave(t, 0.06), y: 0.03 + breathe(t), track: 0, wander: 0.3 }),
      // One: two wheels that drive each other.
      "work-1": (t) => ({ heat: 0.1, gear: 1, go: 2.2, bw: 1.22, bh: 0.78, bc: 0.95, pitch: 0.3, yaw: -0.3 + 0.06 * wave(t, 0.1), y: breathe(t), track: 0.2, wander: 0 }),
      // Two: a town that keeps rebuilding itself.
      "work-2": (t) => ({ heat: 0.6, city: 1, go: 3.2, bw: 0.9, bh: 0.9, bc: 0.1, pitch: 0.86, yaw: 0.12, spin: 0.72 + 0.1 * wave(t, 0.08), y: -0.02, glow: 0.16, track: 0, wander: 0 }),
      // Three and more: the sheet is a drum, and blocks race round it both ways.
      "work-3": (t) => ({ heat: 1, drum: 1, roll: 1, turn: 0.35, go: 2.7, bw: 0.8, bh: 0.66, bc: 0.06, pitch: 0.26 + 0.06 * wave(t, 0.4), yaw: 0.1, tilt: 5 * wave(t, 0.27), glow: 0.14 + 0.2 * drumBeat(t, 0.6), base: 0.02 + 0.03 * drumBeat(t, 0.6), track: 0, wander: 0 }),
      juggle: (t) => ({ heat: 0, jug: 1, go: 2.7, bw: 1.2, bh: 0.78, bc: 1, pitch: 0.7, yaw: -0.12, tilt: 4 * wave(t, 0.27), high: 1.5, track: 0, wander: 0 }),
      "juggle-2": (t) => ({ heat: 0.5, lane: 1, go: 2.4, bw: 1.12, bh: 1.12, hole: 0.27, pitch: 0.8, yaw: 0.22 * wave(t, 0.13), tilt: -5 + 3 * wave(t, 0.2), high: 1.25, track: 0, wander: 0 }),

      // Broken across, jammed, and glowing where it rubs.
      error: (t) => { const k = drumBeat(t, 1.25); return { jam: 1, go: 1, bw: 0.93, bh: 0.93, split: 0.085 + 0.045 * k, step: 0.07 + 0.09 * k, alarm: 0.9, glow: 0.25 + 0.7 * k, high: 0.9 + 0.12 * k, pitch: 0.6, yaw: -0.2, tilt: 9 + 2.5 * k, y: -0.05, x: 0.012 * wave(t, 12) * k, track: 0, wander: 0 }; },
      // Done: the check rises, and the light with it.
      attention: (t) => ({ heat: 0.8, check: 1, draw: smooth(0.25, 0.85, t), high: 1 + 0.1 * beat(t, 1.7, 5), bw: 0.96, bh: 0.88, bc: 0.4, pitch: 0.4, yaw: -0.24 + 0.08 * wave(t, 0.29), glow: 0.5 * smooth(0.4, 1.1, t) + 0.35 * beat(t, 1.7, 4), y: 0.06 + 0.07 * hump(t % 1.7, 0, 0.28, 1), size: 1 + 0.03 * beat(t, 1.7), track: 0.2, wander: 0 }),
      // A bell swings, and each stroke runs out over the pins.
      notification: (t) => { const u = t % 1; return { heat: 0.6, bell: 1, go: 1, swing: 1.1, bw: 0.84, bh: 1, bc: 0.55, pitch: 0.24, yaw: -0.2 + 0.1 * wave(t, 0.5), glow: 0.3 + 0.5 * beat(t, 1, 4), ring: 0.45 * hump(u, 0, 0.14, 0.9), front: u * 1.6, hity: -0.35, size: 1 + 0.06 * beat(t, 1, 4), y: 0.05, near: 0.2, track: 0.7, wander: 0 }; },
      // One long hand goes round, and what it lifted sinks behind it.
      sweep: (t) => ({ heat: -0.4, hand: 1, go: 2.7, bw: 1.08, bh: 1.08, pitch: 0.5, yaw: 0.1 * wave(t, 0.43), tilt: 3 * wave(t, 0.43, 0.25), y: -0.02, track: 0, wander: 0 }),
      // A steel ball lies on them, and they give under it.
      carry: (t) => ({ heat: 0.3, iron: 1, bw: 0.84, bh: 0.84, bc: 0.32, pitch: 1.02, yaw: 0.35, tilt: 3 * wave(t, 0.41), y: -0.3 + 0.015 * wave(t, 0.8), track: 0, wander: 0 }),

      // The sheet draws back into a deep bowl, wide, and lets go.
      yawn: (t) => { const k = hold(t, -0.25, 0.55, 1.9, 2.8); return { heat: -0.3, ball: DOME * smooth(2.3, 2.9, t) - 0.5 * k, tide: t < 0.12 || t > 2.55 ? 1 : 0, base: 0.03 + 0.1 * k, bw: 1.02 - 0.12 * k, bh: 1.02 + 0.02 * k, pitch: 0.62 - 0.42 * k, yaw: -0.3 + 0.12 * k, y: 0.08 * k, light: 1 - 0.2 * ease(t, 2.8), glow: 0.42 * k, track: 0, wander: 0 }; },
      // Slow drops fall into it; it sinks forward, and catches itself.
      doze: (t) => { const u = t % 5; const nod = smooth(0.8, 3.8, u) * (1 - smooth(4.3, 4.65, u)); return { heat: -0.4, rain: 1, go: 0.75, high: 1.1, pitch: 0.7 + 0.42 * nod, tilt: 7 * nod, y: -0.22 - 0.1 * nod, light: 0.74, pin: 0.3, track: 0, wander: 0 }; },
      // They all stand up, and fall in one wave from corner to corner while the bed goes down.
      collapse: (t) => ({ heat: 0.3, pile: 1, front: -1.1 + 2.9 * smooth(0.22, 1.05, t), pitch: 0.55 + 0.7 * smooth(0.3, 1.1, t), y: -0.68 * smooth(0.35, 1.15, t), light: 1 - 0.3 * ease(t, 1.4), pin: 0.42 - 0.26 * smooth(0.5, 1.2, t), yaw: -0.3 + 0.2 * ease(t, 1), track: 0, wander: 0 }),
      // Flat on the ground. One slow ring at a time, like breath.
      sleep: (t) => ({ ember: 0.3 + 0.24 * wave(t, 0.17), heat: 0.9, ebb: t > 0.3 ? 1 : 0, high: smooth(0.3, 2, t), front: 1.8, go: 1, pitch: 1.24, y: -0.68, pin: 0.15, yaw: -0.1, light: 0.62 + 0.05 * wave(t, 0.17), rate: 0.8, track: 0, wander: 0 }),
      // A ring bursts from the middle, and it stands up behind it.
      wake: (t) => ({ heat: 0.7, tide: t > 1 ? 1 : 0, ball: DOME * ease(t, 1), ring: 1.3 * hump(t, 0, 0.12, 1), front: t * 1.7, base: 0.03 + 0.24 * hump(t, 0.05, 0.4, 1), pitch: 1.24 - 0.62 * ease(t, 0.8), y: -0.68 * (1 - ease(t, 0.7)) + 0.1 * hump(t, 0.3, 0.7, 1.3), pin: 0.15 + 0.27 * ease(t, 0.8), glow: 0.6 * hump(t, 0, 0.3, 1.2), light: 0.65 + 0.35 * ease(t, 0.5), track: 0.2, wander: 0 }),

      // Held by the top it gathers to a drop: the pins hang down long, and stream out behind the way it is pulled.
      drag: (t, b) => { const q = 1 / (1 + 0.25 * Math.hypot(b.vx, b.vy)); return { heat: 0.6, ball: 1, drop: 1, tugx: b.vx * q * 1.1 + 0.28 * wave(t, 0.55), tugy: b.vy * q * 1.1, go: 1.6 + 0.5 * b.speed, bw: 0.42, bh: 0.42, base: 0.07, glow: 0.45, light: 1.2, pin: 0.3, pitch: 0.2, yaw: -0.3 + 0.1 * wave(t, 0.3), y: 0.34, x: 0.03 * wave(t, 0.55, 0.2), track: 0, wander: 0, ground: 0 }; },
      // Pressed in on that side; the plate swings away and the ring runs across.
      "poke-left": (t) => ({ heat: 0.6, tide: t > 1.05 ? 1 : 0, ball: DOME * smooth(0.7, 1.2, t), hitx: -0.62, base: 0.03 + 0.27 * hump(t, 0, 0.12, 1.2), dent: 0.42 * hump(t, 0, 0.07, 0.6), ring: 1.15 * hump(t, 0.03, 0.16, 1.1), front: 0.1 + t * 1.75, x: 0.2 * hump(t, 0, 0.12, 0.9), yaw: -0.3 - 0.75 * hump(t, 0, 0.13, 1), pitch: 0.5, tilt: 7 * hump(t, 0, 0.14, 0.9), track: 0, wander: 0 }),
      "poke-right": (t) => ({ heat: 0.6, tide: t > 1.05 ? 1 : 0, ball: DOME * smooth(0.7, 1.2, t), hitx: 0.62, base: 0.03 + 0.27 * hump(t, 0, 0.12, 1.2), dent: 0.42 * hump(t, 0, 0.07, 0.6), ring: 1.15 * hump(t, 0.03, 0.16, 1.1), front: 0.1 + t * 1.75, x: -0.2 * hump(t, 0, 0.12, 0.9), yaw: -0.3 + 1.05 * hump(t, 0, 0.13, 1), pitch: 0.5, tilt: -7 * hump(t, 0, 0.14, 0.9), track: 0, wander: 0 }),
      // It rolls up with every pin outward, and bristles.
      annoyed: (t) => { const k = 1 - smooth(1.15, 1.45, t); return { ball: DOME + (1 - DOME) * k, spike: k > 0.5 ? 1 : 0, tide: k > 0.5 ? 0 : 1, bw: 1.02 - 0.45 * k, bh: 1.02 - 0.45 * k, high: 0.6 + 0.78 * beat(t, 0.52, 3), alarm: 0.55 * k, glow: (0.2 + 0.4 * beat(t, 0.52, 4)) * k, go: 1 + 4 * k, x: 0.012 * wave(t, 11) * k, y: 0.04 * k, pitch: 0.62 - 0.4 * k, track: 0.4, wander: 0 }; },
      // It turns its back, all bristles, and whips round again.
      double: (t) => ({ heat: 0.2, tide: t > 1.2 ? 1 : 0, ball: DOME * smooth(0.9, 1.4, t), yaw: -0.3 + 2.5 * hump(t, 0, 0.44, 1.2), pitch: 0.62 - 0.3 * hump(t, 0, 0.4, 1.3), pin: 0.42 + 0.4 * hump(t, 0, 0.4, 1.2), glow: 0.8 * hump(t, 0.1, 0.45, 1.1), base: 0.03 + 0.1 * hump(t, 0, 0.3, 1.7), ring: 1.4 * hump(t, 0.02, 0.4, 1.7), front: (t % 0.85) * 1.6, y: 0.12 * hump(t, 0, 0.4, 1.1), track: 0, wander: 0 }),

      // The sheet is a wheel. The pins that touch the ground go in, and come out behind.
      walk: (t, b) => { const f = b.facing, on = b.going; return { heat: 0.3, tread: 1, roll: 1, turn: b.vx * 1.11 + (1 - on) * 0.5 * wave(t, 0.4), bw: 0.688, bh: 0.27, bc: 0.05, pitch: 1.42, yaw: 0.55 * (Math.abs(f) < 0.05 ? 1 : f), y: -0.3 + 0.015 * wave(b.travelled, 0.8), tilt: f * 1.5, track: 0, wander: 0 }; },
      // Drawn out to an arrow, low, and arrows run through it.
      run: (t, b) => { const f = b.facing < 0 ? -1 : 1; return { heat: 0.9, chev: 1, dart: 0.95 * f, go: 1.2 + 0.7 * b.speed, bw: 1.07, bh: 0.66, bc: 0.1, pitch: 0.44, yaw: f * 0.22, tilt: f * (4 + 2 * wave(b.travelled, 0.3, 0.25)), y: -0.24 + 0.06 * wave(b.travelled, 0.3), pin: 0.3, high: 1.05, track: 0, wander: 0 }; },
      // A leaf spring: arched to start, bent the other way by its speed, gathered at the top, open once it has landed (falling speed gone; b.going alone is a quarter second late).
      jump: (t, b) => { const f = b.facing < 0 ? -1 : 1, up = clamp(b.vy * 0.3, -1, 1), down = (1 - smooth(0.15, 0.8, b.speed)) * (1 - smooth(0, 0.1, b.vy)) * smooth(0.3, 0.6, t), k = smooth(0.05, 0.16, t) * (1 - down), open = down > 0.5 && b.going < 0.85; return { star: open ? 0 : 1, tide: open ? 1 : 0, size: 1 - 0.17 * k, ball: DOME + 1.04 * k, bw: 0.8 - 0.34 * k + 0.16 * down, bh: 0.8 - 0.34 * k + 0.16 * down, pin: 1.05 - 0.8 * k - 0.63 * down, base: 0.02 + 0.05 * k, high: 0.95 - 0.07 * k - 0.13 * down, go: 2.4 - 1.4 * down, pitch: 1.05 - 0.8 * k - 0.43 * down, yaw: f * 0.35 * (1 - down) - 0.3 * down, tilt: -f * 24 * up * clamp(Math.abs(b.vx), 0, 1) * (1 - down), heat: 0.7, y: 0.1 * k, track: 0, wander: 0, ground: 0 }; },
      // A dome that catches the air; the pins stand up in what blows through.
      fall: (t) => ({ heat: -0.6, ball: 0.46, spike: 1, high: 0.62 + 0.12 * wave(t, 1.7), go: 7, bw: 0.87, bh: 0.87, pitch: 1.12, yaw: 0.25 * wave(t, 0.55), tilt: 11 * wave(t, 0.55, 0.2), x: 0.08 * wave(t, 0.55, 0.45), y: 0.05, pin: 0.5, track: 0, wander: 0, ground: 0 }),
      // A streamer, stood on end and shaken.
      wave: (t) => { const k = ease(t, 0.25) * (1 - smooth(1.55, 1.8, t)); return { heat: 0.2, ball: DOME * smooth(1.8, 2.1, t), sea: k > 0.5 ? 1 : 0, tide: k > 0.5 ? 0 : 1, twist: k * (1.6 + 1 * wave(t, 1.3)), spin: 1.5708 * k, bw: 1.02 + 0.1 * k, bh: 1.02 - 0.7 * k, bc: 1 - 0.7 * k, go: 1 + 2.5 * k, pitch: 0.62 - 0.55 * k, yaw: -0.3 * (1 - k), tilt: 15 * wave(t, 1.3, 0.12) * k, x: 0.1 * wave(t, 1.3, 0.12) * k, y: 0.06 * k, high: 0.7, track: 0, wander: 0 }; },
      // Laid over the edge like a saddle; something beneath looks out to one side and the other.
      perch: (t) => ({ spill: 1, roll: 0.52 + 0.02 * wave(t, 0.13), go: 1.5, high: 1 + 0.12 * wave(t, 0.19), bw: 0.86, bh: 0.58, bc: 0.22, pitch: 0.74 + 0.05 * wave(t, 0.11), yaw: 0.42 + 0.14 * wave(t, 0.08), y: -0.5 + breathe(t), track: 0.6, wander: 1 }),

      // It hangs over the edge as a ball, and a hill wanders over it.
      "mini-idle": (t) => ({ ball: 1, tide: 1, go: 0.8, x: -0.42, bw: 0.54, bh: 0.54, high: 0.6, yaw: -0.35, pitch: 0.2, spin: 0.5, y: breathe(t), gazeX: -0.5, track: 0.5, wander: 0.4, ground: 0 }),
      // A wheel rolls out of the edge.
      "mini-enter": (t) => ({ heat: 0.3, roll: 1, tread: 1, turn: -3.4 * (1 - ease(t, 1)) + 0.75 * ease(t, 1) * wave(t, 0.36), x: 0.75 - 1.4 * ease(t, 0.9) - 0.06 * ease(t, 1) * Math.cos(t * 2.26), bw: 0.44, bh: 0.22, bc: 0.05, pitch: 1.42, yaw: -0.5, track: 0, wander: 0, ground: 0 }),
      "mini-enter-sleep": (t) => ({ heat: 0.6, ebb: 1, x: 0.6 - 1.05 * ease(t, 1.3), bw: 0.62, bh: 0.62, pitch: 0.4 + 0.8 * ease(t, 1.5), y: -0.2 * ease(t, 1.5), pin: 0.4 - 0.22 * ease(t, 1.5), yaw: -0.4, light: 1 - 0.35 * ease(t, 1.6), track: 0, wander: 0, ground: 0 }),
      // It hunches and stretches like a measuring worm.
      "mini-crabwalk": (t) => ({ heat: 0, roll: 0.42 + 0.24 * wave(t, 1.1), sea: 1, high: 0.6, go: -2.4, x: -0.77 + 0.05 * wave(t, 1.1, 0.2), bw: 0.64, bh: 0.54, bc: 0.3, pitch: 0.72, yaw: -0.35, tilt: 6 * wave(t, 1.1, 0.3), track: 0, wander: 0, ground: 0 }),
      // A tower comes out toward you, round the corner.
      "mini-peek": (t) => ({ heat: 0.4, hill: 1, x: -0.15 - 0.19 * ease(t, 0.4), bw: 0.42, bh: 0.78, bc: 1, yaw: -0.85 + 0.2 * wave(t, 0.5, 0.1), pitch: 0.12 + 0.16 * wave(t, 0.36), gazeX: -0.5, tilt: -8 - 7 * wave(t, 0.5), near: 0.5, high: (0.9 - 0.12 * wave(t, 0.5, 0.2)) * ease(t, 0.5), track: 0.3, wander: 0, ground: 0 }),
      "mini-working": (t) => ({ heat: 0.6, city: 1, go: 4, x: -0.4, bw: 0.42, bh: 0.92, bc: 0.16, pitch: 0.3, yaw: -0.62, glow: 0.2, y: breathe(t), track: 0, wander: 0, ground: 0 }),
      "mini-alert": (t) => { const u = t % 0.9; return { heat: 0.8, ball: 1, x: -0.44 - 0.05 * beat(t, 0.9), bw: 0.46, bh: 0.46, base: 0.08, ring: 1.05 * hump(u, 0, 0.12, 0.88), front: u * 2.1, glow: 0.3 + 0.6 * beat(t, 0.9, 4), alarm: 0.12, yaw: -0.75, pitch: 0.2, gazeX: -0.4, track: 0.3, wander: 0, ground: 0 }; },
      // A flower opens in warm light.
      "mini-happy": (t) => ({ heat: 0.7, bloom: 1, go: 1.4, x: -0.46, bw: 0.7, bh: 0.7, high: 0.62 + 0.2 * hump(t % 1.4, 0, 0.4, 1.3), glow: 0.55 + 0.25 * beat(t, 1.4, 3), pitch: 0.42, yaw: -0.3, y: 0.07 * Math.abs(wave(t, 0.357)), track: 0, wander: 0, ground: 0 }),
      // A small bowl, dim, breathing.
      "mini-sleep": (t) => ({ ember: 0.3 + 0.24 * wave(t, 0.17), heat: 0.9, ball: -0.36, ebb: 1, x: -0.42, y: -0.2, bw: 0.6, bh: 0.6, pitch: 1.0, yaw: -0.15, pin: 0.2, light: 0.6 + 0.05 * wave(t, 0.17), rate: 0.8, track: 0, wander: 0, ground: 0 }),

      // A dish. Rings run in to the middle with every sound, and it turns one side to it, then the other.
      listen: (t) => { const s = smooth(1.6, 2.3, t % 5) - smooth(4.1, 4.8, t % 5); return { heat: -0.7, ball: -0.46, hark: 1, ember: 1.5, go: 1.6, voice: 0.2 + 0.18 * wave(t, 0.8), yaw: -0.55 + 1.1 * s, pitch: 0.22, tilt: -5 + 10 * s, x: 0.12 - 0.24 * s, bw: 0.8, bh: 0.8, y: 0.03, track: 0, wander: 0 }; },
      // On edge. The voice pushes them out on both sides of the plate.
      speak: (t) => ({ heat: 0.3, speak: 1, say: 1, bw: 1.26, bh: 0.26, bc: 0.4, pitch: 1.22, yaw: 0.14 * wave(t, 0.13), pin: 0.9, base: 0, y: 0.05, track: 0, wander: 0 }),
      // A page. Line after line rises under one moving crest, and stays.
      read: (t) => ({ heat: -0.3, line: 1, go: 0.95, bw: 0.76, bh: 0.98, bc: 0.08, pitch: 0.3, yaw: -0.42 + 0.05 * wave(t, 0.1), y: 0.02 + breathe(t), track: 0, wander: 0 }),
      // A shell turns backward, chamber by chamber, in cold light.
      remember: (t) => ({ heat: -1, shell: 1, think: 0.3, go: -1.5, pitch: 0.36, yaw: 0.3, glow: -0.34 - 0.1 * wave(t, 0.14), bw: 1.04, bh: 1.04, y: 0.02 + breathe(t), track: 0, wander: 0.2 }),
      // Two whirls cross and neither wins; the plate cannot find its feet.
      confused: (t) => ({ heat: -0.5, coil: 1, go: 2.2 * wave(t, 0.23), bw: 0.8, bh: 0.8, bc: 0.12, spin: 0.785 + 0.3 * wave(t, 0.31), pitch: 0.6 + 0.12 * wave(t, 0.47), yaw: 0.35 * wave(t, 0.37), tilt: 9 * wave(t, 0.29), high: 0.9, track: 0, wander: 0 }),
    },
  };
  for (const s of NyxPresence.STAGES) if (!s.startsWith("look-") && !def.stages[s]) def.stages[s] = () => ({});

  root.NyxPresences[def.id] = def;
  if (typeof module !== "undefined" && module.exports) module.exports = def;
})(typeof globalThis !== "undefined" ? globalThis : null);
