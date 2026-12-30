"use strict";

// Tide: a round column cut out of the open sea, with everything still in it. There is no glass: it is water that stands up.

(function initTide(root) {
  const { NyxPresence } = root;
  const { clamp, smooth, beat, hump, ease, wave, TAU } = NyxPresence.tools;

  // Shared: how it stands to the eye, the light of the day, and the height of the sea.
  const WORLD = String.raw`mat3 view(){float a=x_yaw+uP.x*.2,b=x_pitch-uP.y*.1;float c=cos(a),s=sin(a),cb=cos(b),sb=sin(b);return mat3(c,s*sb,-s*cb, 0.,cb,sb, s,-c*sb,c*cb);}
// Value noise, four corners at a time: a shader that is quick to build and quick to run.
vec4 hs(vec4 p){uvec4 q=uvec4(ivec4(p))*1597334677u;q=(q^(q>>15))*3812015801u;return vec4(q>>8)/16777215.;}
// Sine and cosine from parabolas, and a sharpened wave from its sine: cheap enough to use everywhere.
vec2 sc(float x){vec2 t=fract(vec2(x,x+1.5707963)*.15915494+.5)*2.-1.;t*=4.-4.*abs(t);return t*(.775+.225*abs(t));}
float ew(float s){s=.5+.5*s;s*=s;return s*(.3+.7*s);}
float nz(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);float n=i.x+i.y*57.+i.z*113.;vec4 k=vec4(n,n+1.,n+57.,n+58.);k=mix(hs(k),hs(k+113.),f.z);k.xy=mix(k.xz,k.yw,f.x);return mix(k.x,k.y,f.y);}
float cw,sw;float Rd,Lv,Bt,px,RB,Ym,Yh,Yl,Ls_;vec3 Ls,cZen,cHor,cSun,cSct,cAbs,wO;mat3 V,W;vec2 xv,zv,mo,cc;
const float PI=3.14159265;
float sat(float x){return clamp(x,0.,1.);}
float smx(float a,float b,float k){float t=max(k-abs(a-b),0.);return max(a,b)+t*t*.25/k;}
float smn(float a,float b,float k){float t=max(k-abs(a-b),0.);return min(a,b)-t*t*.25/k;}
void prep(){
 cw=cos(x_wind);sw=sin(x_wind);V=view();xv=vec2(V[0].x,V[2].x);zv=vec2(-xv.y,xv.x);px=1.2/(uS*max(uSize,.1));
 Rd=.9*max(x_rad,.02)*(1.+.15*uWind);Lv=.22+x_level-.17*uWind;Bt=-.87+x_foot;mo=xv*uP.x-zv*uP.y*.8;cc=xv*x_cx+zv*x_cz;
}
// Where the drops fall, one after another: the place, and how far each is on its way.
vec4 d0,d1,d2,d3;
vec4 drop(int i){float f=float(i),c=t_pace*.62+f*.31,n=floor(c);c-=n;uint k=uint(int(n+(c>.74?1.:0.)+f*17.)+99);return vec4((xv*(h(k,1u)-.5)*1.25+zv*(h(k,2u)-.5)*.95)*Rd,c,0.);}
void drops(){if(x_drip>.01){d0=drop(0);d1=drop(1);d2=drop(2);d3=drop(3);}}
// The light of the hour.
void light(){
 float n=sat(x_night),d=sat(x_dusk),s=sat(x_storm),r=sat(x_red);
 cZen=vec3(.07,.21,.46);cHor=vec3(.55,.77,.90);cSun=vec3(1.35,1.22,1.);cSct=vec3(.006,.33,.52);cAbs=vec3(3.0,1.35,.82);
 cZen=mix(cZen,vec3(.16,.10,.26),d);cHor=mix(cHor,vec3(1.15,.47,.2),d);cSun=mix(cSun,vec3(1.8,.72,.25),d);cSct=mix(cSct,vec3(.17,.24,.40),d);
 cZen=mix(cZen,vec3(.006,.012,.035),n);cHor=mix(cHor,vec3(.05,.10,.19),n);cSun=mix(cSun,vec3(.72,.84,1.05),n);cSct=mix(cSct,vec3(.015,.13,.29),n);
 cZen=mix(cZen,vec3(.09,.11,.13),s);cHor=mix(cHor,vec3(.36,.42,.45),s);cSun=mix(cSun,vec3(.35,.4,.42),s);cSct=mix(cSct,vec3(.03,.24,.27),s);cAbs=mix(cAbs,vec3(3.,1.6,1.4),s);
 cSct*=1.-.55*sat(x_glow);cSct=mix(cSct,vec3(.010,.075,.135),r);cAbs=mix(cAbs,vec3(1.4,1.9,1.6),r);cZen=mix(cZen,vec3(.03,.04,.055),r);cHor=mix(cHor,vec3(.26,.31,.36),r);cSun=mix(cSun,vec3(.50,.56,.62),r);
 cSct=mix(cSct,vec3(.015,.37,.41),sat(x_clear));cAbs=mix(cAbs,vec3(1.9,.62,.52),sat(x_clear));
 float el=mix(.80,.46,max(n,d*.9)),az=mix(-2.2,-1.66,max(n,d));vec3 l=vec3(cos(az)*cos(el),sin(el),sin(az)*cos(el));Ls=normalize(vec3(xv*l.x+zv*l.z,l.y).xzy);
}
vec3 sky(vec3 r){
 float y=max(r.y,0.);vec3 c=mix(cHor,cZen,sqrt(y));float s=max(dot(r,Ls),0.);
 c*=.75+.7*smoothstep(.35,.75,.5+.24*(sin(r.x/(y+.35)*3.1+uT*.05+sin(r.z*4.))+sin(r.z/(y+.35)*3.7-uT*.04+2.*sin(r.x*3.))));
 float a=s*s*s;a*=a*s;float b=a*a*a;b*=b*a;float d=b*b;d*=d;d*=d;return c+cSun*(d*22.+b*1.2+a*.22);}
// Where the waves gather the light.
float foc(vec2 p){p=vec2(cw*p.x+sw*p.y,cw*p.y-sw*p.x);float s=0.,th;
#define FOC(D,K,O,F) th=dot(D,p)*K-t_sea*O+F;p+=.05*vec2(cos(th),sin(th*.7));s+=abs(sin(th*.5));
 FOC(vec2(0.496,0.8683),6.6,2.4406,0.)FOC(vec2(0.9494,-0.314),10.56,3.0871,1.9)FOC(vec2(0.836,-0.5487),16.896,3.905,3.8)
 s=1.-s/3.;return s*s*s*7.;}
// The sea. Sharp crests and broad troughs; long waves outrun short ones, w = sqrt(g k). swell() is the height of the great waves,
// sea() the slope of all the small ones that ride on them (yz) and the height of the great ones (x), dt seconds from now.
vec4 sn(vec4 x){x=fract(x*.15915494+.5)*2.-1.;x*=4.-4.*abs(x);return x*(.775+.225*abs(x));}
vec4 ew4(vec4 s){s=.5+.5*s;s*=s;return s*(.3+.7*s);}
float swell(vec2 p,float dt){p=vec2(cw*p.x+sw*p.y,cw*p.y-sw*p.x);const vec4 K=vec4(4.7,5.969,8.017,9.927),A=vec4(.082,.0607,.0449,.0332);
 vec4 th=p.x*K*vec4(1.,.7364,.4660,.6590)+p.y*K*vec4(0.,.6766,-.8848,.7522)-(t_sea+dt)*vec4(2.493,2.810,3.256,3.623)+vec4(0.,1.9,3.8,5.7);
 // each wave is carried along by the longer ones under it, which is what draws the crests sharp
 vec4 e=A*ew4(sn(th))*sn(th+1.5707963);th-=x_swell*(mat4(0.000,5.996,5.096,8.923,0.000,0.000,-2.794,13.462,0.000,0.000,0.000,-4.854,0.000,0.000,0.000,0.000)*e);
 return x_swell*(dot(A,ew4(sn(th)))-.0687);}
vec3 sea(vec2 p){float z=swell(p,0.),a=.0246*x_swell,q=mix(.66,.80,sat(x_chop)),k=12.4;p=vec2(cw*p.x+sw*p.y,cw*p.y-sw*p.x);vec2 s=vec2(0.);
 for(int i=4;i<11;i++){float f=float(i);vec2 d=vec2(cos(f*2.4),sin(f*2.4)),w=sc(dot(d,p)*k-t_sea*sqrt(k)*1.15+f*1.9);float e=2.2*ew(w.x)*w.y*a;s+=d*e*k;p-=d*e*.62;k*=1.27+.09*sin(f*5.);a*=q;}
 return vec3(z,cw*s.x-sw*s.y,cw*s.y+sw*s.x);}
float dip(vec2 p,vec4 d){float c=d.z,l=length(p-d.xy);if(l>.6||c>.74||c<.04)return 0.;
 return -.20*exp(-l*l*75.)*smoothstep(.04,.11,c)*smoothstep(.27,.15,c)+.075*sin((l-(c-.1)*.66)*44.)*exp(-pow((l-(c-.1)*.58)*6.5,2.))*smoothstep(.08,.18,c)*smoothstep(.74,.3,c);}
// The seas that run through it on the way: each rises, steepens, breaks, spills down its own front and dies, and the next is already behind it.
// What is the same for every point of one is worked out once: where it is and how it bends, its height and how it breaks, its front and how steep.
vec4 sA[2],sB[2];
void seas(){for(int i=0;i<2;i++){float k=t_roll+.5*float(i),c=fract(k),n=floor(k);sA[i]=vec4(mix(-1.25,1.0,c),n*2.4,c*46.,c*11.);
 sB[i]=vec4(smoothstep(0.,.42,c)*smoothstep(1.,.78,c)*.50,smoothstep(.30,.48,c)*smoothstep(.99,.80,c),mix(.03,.42,smoothstep(.34,.80,c)),mix(8.,18.,smoothstep(.15,.5,c))*(1.-.6*smoothstep(.55,.95,c)));}}
// x the height, y the foam that tumbles down the front, z the lace it leaves.
vec3 surge(float a,float b){vec3 r=vec3(-.13,0.,0.);
 for(int i=0;i<2;i++){float q=a*x_way+.13*b*b+.05*sin(b*4.+sA[i].y)-sA[i].x,br=sB[i].y,toe=sB[i].z;
  float f=br*smoothstep(-.11,.0,q)*smoothstep(toe+.05,toe-.05,q),e=q*q*(q<0.?4.2:sB[i].w);
  r+=vec3(sB[i].x*exp(-e)+f*(.045+.028*sin(b*15.+2.*sin(b*6.+sA[i].w))*sin(q*24.-sA[i].z)),f,br*step(q,0.)*exp(q*2.8));}
 return r*x_bore*abs(x_way);}
// The wave that sweeps: low and wide, it carries what lies on the water off to the right. Then the foam gathers anew.
vec3 bq; // where it is, how high it stands, how much foam has come back
void broom(){float c=fract(t_roll);bq=vec3(mix(-1.3,1.3,c/.72),smoothstep(0.,.12,c)*smoothstep(.74,.62,c),smoothstep(.72,1.,c));}
float top(vec2 p){
 float hh=Lv+swell(p,0.),a=dot(p,xv);vec2 m=p-mo*.55;
 hh+=x_moon*(.30*exp(-dot(m,m)*3.4)-.06)+a*x_slosh;
 float r=length(p);
 if(abs(x_vortex)>.01){float q=r*r*11.;hh+=x_vortex*(.16*r*r-1.05/(1.+q)*step(0.,x_vortex)-.6*exp(-q*.6)*step(x_vortex,0.));vec2 z=p/(r+1e-4),w=sc(log(r+.05)*7.+t_spin*2.),s=z*z;hh+=abs(x_vortex)*.035*(z.y*(3.*s.x-s.y)*w.y+z.x*(s.x-3.*s.y)*w.x)*smoothstep(.16,.5,r);}
 if(abs(x_ring)>.01){float q=length(p-cc);hh+=x_ring*.055*cos(q*19.-t_rr*6.)*exp(-q*1.3)*smoothstep(0.,.08,q+.02);}
 if(abs(x_dome)>.01){float q=length(p-cc)/(x_dome<0.?.68:.36);hh+=x_dome*.42*exp(-q*q*1.4);}
 if(x_stand>.01){float b=dot(p,zv),q=sin(a*7.2)*sin(b*7.2+.6)*cos(t_pace*3.);hh+=x_stand*(.13*q+.20*q*q*q*step(0.,q));}
 if(x_bore>.01)hh+=surge(a,dot(p,zv)).x;
 if(x_broom>.01){float q=a-bq.x;hh+=x_broom*bq.y*.17*exp(-q*q*(q>0.?20.:6.));}
 if(x_drip>.01)for(int i=0;i<4;i++){vec4 d=i<1?d0:i<2?d1:i<3?d2:d3;hh+=x_drip*dip(p,d);}
 return hh;}
`;
  // The water: one surface found by marching, everything under it worked out from the way the light goes through it.
  // It is built twice, side by side, each time with half of what it can do: what the pet does on the desktop (and in thought), and what it does at work. That halves the wait.
  // Passing from one half to the other, the second fades in over the first.
  const HALF = { roads: ["bore", "broom", "curl", "pour", "chain", "leak", "glow", "rch", "gyre"], works: ["vortex", "jet", "drip", "rim", "part", "two", "stand", "bed", "globes"] };
  const sum = (keys) => keys.map((k) => "abs(x_" + k + ")").join("+");
  const seaOf = (works) => "float share(){float a=" + sum(HALF.roads) + ",b=" + sum(HALF.works) + ";return b<.01?0.:a<.02?1.:b/(a+b);}\n" + HALF[works ? "roads" : "works"].map((k) => "#define x_" + k + " 0.\n").join("") + "#define WORKS " + (works ? 1 : 0) + "\n" + SEA;
  const SEA = WORLD + String.raw`// How far it reaches, before anything dear is worked out.
float Cu; // the breaking wave: while it turns to run the other way it sinks, and rears up again
void reach(){Cu=x_curl*smoothstep(.05,.75,abs(x_way));float gl=max(x_globes,max(x_chain,x_leak))-.01;Rd=.9*max(x_rad,.02)*(1.+.15*uWind);Lv=.22+x_level-.17*uWind;Bt=-.87+x_foot;
 RB=Rd*(1.+max(x_flare,0.)*.55+max(x_waist,0.)*.5)+.05+max(x_part,0.)+abs(x_sway)*.7+(x_pour>.01?.14:0.);RB=max(RB,length(vec2(x_cx,x_cz))+(x_crown>.01?x_cr+x_crown*.95:0.));if(x_rch>.01)RB=max(RB,mix(Rd,1.58,sat(x_rch)));if(gl>.0)RB=max(RB,1.05);if(x_curl>.01&&Cu>.01)RB=max(RB,Rd+.06);RB=min(RB,1.6);
 Ym=Lv+.12+x_swell*.14+x_moon*.3+abs(x_slosh)*Rd+max(x_bore,0.)*.5+max(x_broom,0.)*.2+x_stand*.25+max(x_dome,0.)*.45+abs(x_ring)*.08;Ls_=.72/(1.+max(x_vortex,0.)*1.3+abs(x_dome)*.45+x_bore*.7+x_broom*.5+x_stand*.8+abs(x_slosh)*.4+x_drip*.3+max(x_swell-1.,0.)*.4);Ym+=max(-x_vortex,0.)*.7+x_vortex*x_vortex*.34;Yh=Ym+(x_rch>.01?.24:0.);Yl=Lv-.10-x_swell*.10-x_moon*.08-abs(x_slosh)*Rd*1.1-max(x_bore,0.)*.16-x_stand*.36-abs(x_ring)*.07-max(-x_dome,0.)*.44-x_drip*.3-max(x_vortex,0.)*1.1-.06-.5*max(x_round,0.);if(x_jet>.01)Ym=max(Ym,Lv+x_jet*.62+.12);if(x_crown>.01)Ym=max(Ym,Lv+x_crown*1.+.08);if(x_curl>.01&&Cu>.01)Ym=max(Ym,Lv+Cu*1.08+.08);if(x_drip>.01)Ym=max(Ym,Lv+1.26);if(x_rch>.01)Ym=max(Ym,Lv+.12+x_rch*(.62*abs(x_tgx)+1.22*max(x_tgy,0.))+.32*max(-x_tgy,0.));if(x_rim>.01)Ym=max(Ym,Lv+x_rim*(.10+uV*1.1)+.06);if(x_globes>.01)Ym=max(Ym,Lv+x_arc+.34);if(x_chain>.01){Ym=max(Ym,Lv+.42*max(x_dome,0.)+1.08);Yh+=.2*sat(x_chain);}Ym=min(Ym,1.9);
}
vec4 gb[5];float ng,gk;
// The tide it raises: a tongue of water that reaches out toward you, thin at the end, with a drop hanging from it. A bent line: T0, and T1 t + T2 t t.
vec3 T0,T1,T2,Td;
float tongue(vec3 p){vec3 q=p-T0,C=T1+T2,d;float t=sat(dot(q,C)/dot(C,C));for(int i=0;i<3;i++){d=T1+2.*T2*t;t=sat(t+dot(q-t*(T1+T2*t),d)/dot(d,d));}
 float k=1.-t,D=(length(q-t*(T1+T2*t))-(.020+.070*k+.26*k*k*k+max(-x_tgy,0.)*(.17*k+.02))-.007*sin(t*19.-uT*6.)*t*k*4.)*.85;return smn(D,length((p-Td)*vec3(1.,.86,1.))-.066*sat(x_rch*1.3),.05);}
void prepSea(){
 if(x_rch>.01){float X=x_tgx,U=max(x_tgy,0.),D=max(-x_tgy,0.),A=abs(X),r=x_rch,w=.05*sin(uT*2.1);T0=vec3(xv*X*.40+zv*D*.42*Rd,Lv-.10).xzy;
  vec3 C=vec3(xv*(X*1.30+w*U)+zv*D*(Rd+.24),Lv+.40*A*(1.-D)+1.12*U*(1.-.25*A)-D*(.68-.10*A)+w*(1.-U)).xzy,B=vec3(xv*(X*.95-w*2.*U)+zv*D*(Rd+.36),Lv+.62*A*(1.-D)+.34*U+.30*D).xzy;C=mix(T0,C,r);B=mix(T0,B,r);T1=2.*(B-T0);T2=T0-2.*B+C;
  Td=C+vec3(0.,U*.17-(1.-U)*(.15-.03*D+.025*sin(uT*3.3)),0.)*r;}
 // globes of water in the air: three thrown high to one side and low back again, five in an arch over the jet; torn off above, or falling from below
 ng=0.;gk=mix(.13,.05,sat(x_globes+x_leak));for(int i=0;i<5;i++){float f=float(i);vec4 g=vec4(0.);
  float on=sat(x_globes-f);if(on>.01){float k=sat(x_globes*.5-1.5),c=fract(t_jug*.5+f/mix(3.,5.,k)),m=mix(.667,1.,k),w=c<m?c/m:(1.-c)/(1.-m+1e-4),z=c<m?1.:.25;
   vec2 q=mix(vec2(w-.5,4.*w*(1.-w)*z),vec2(-.68*cos(w*PI),sin(w*PI)),k);g=vec4(xv*q.x+zv*.12,Lv+mix(.13,-.20,k)+x_arc*q.y,on*mix((.170+.012*sin(f*4.))*sat(x_arc*1.15-.03),.135,k)).xzyw;}
  on=sat(x_chain-f);if(on>.01){float c=fract(t_pace*.5+f/3.);g=vec4(xv*(.04*sin(uT*3.+f*2.)-uVel.x*.25*c),Lv+.02+.42*max(x_dome,0.)+.82*c,on*.095*(1.-.45*c)*smoothstep(0.,.18,c)*smoothstep(1.,.8,c)).xzyw;}
  on=sat(x_leak-f);if(on>.01){float c=fract(t_pace*.6+f*.37),k=max(c-.3,0.);vec2 s=xv*(.45*sin(f*2.4+1.)*x_rad+x_sway*x_hung*(Lv-Bt)*(Lv-Bt)*.5)+zv*.2*cos(f*3.);g=vec4(s-xv*uVel.x*k*.25,0.,.085*smoothstep(0.,.3,c)*on*(1.-.5*smoothstep(.7,1.,c))).xzyw;g.y=Bt+.05-.10*smoothstep(.0,.3,c)-k*k*2.2;}
  gb[i]=g;ng=max(ng,g.w);}
}
vec3 unbend(vec3 p){
 if(abs(x_sway)>.005){float q=mix(p.y-Bt,Lv-p.y,sat(x_hung));q=max(q,0.);p.xz-=xv*x_sway*q*q*.5;}
 return p;}
float wall(vec3 p,float r,float a){
 float R=Rd,y=sat((p.y-Bt)/max(Lv-Bt,.05));
 R*=1.+x_waist*4.*y*(1.-y)*.5+x_flare*.5*exp(-y*4.5);
 return (r-R-.010*sin(p.y*7.+a*4.-t_sea*1.1)*sin(a*5.+t_sea*.7))/(1.+max(x_flare,0.)*1.1);}
// What a drop does over the water: it falls (c>.74), and then the thin jet stands up and lets go of its bead.
float jet(vec3 p,vec4 d,float D){float c=d.z;vec3 q=p-vec3(d.x,Lv,d.y);float l=length(q.xz);
 if(l>.22)return min(D,l-.12);
 float H=x_drip*.52*smoothstep(.17,.34,c)*smoothstep(.62,.36,c),r1=mix(.034,.011,sat(q.y/max(H,.01)))+.050*exp(-max(q.y,0.)*13.);
 if(H>.01){D=smn(D,max(max(l-r1,q.y-H),-q.y-.1)*.7,.06);D=smn(D,length(vec2(l,q.y-H-.12*smoothstep(.36,.60,c)))-.036*smoothstep(.2,.34,c)*smoothstep(.61,.54,c),.03);}
 if(c>.74){float f=1.-(c-.74)/.26;D=smn(D,length(vec2(l,q.y-1.15*f+.35*f*f-.04))-.046*x_drip*smoothstep(1.,.75,f),.05);}
 return D;}
float map(vec3 p){
 vec3 p0=p;p=unbend(p);float a=dot(p.xz,xv),b=dot(p.xz,zv);
 float cut=-9.;if(x_part>.005){cut=min(x_part-abs(a)+.05*x_part*sin(p.y*9.+b*5.+t_sea*2.),p.y-Bt-.17*smoothstep(0.,.25,x_part)-.02*sin(a*9.)*sin(b*7.));p.xz=xv*sign(a)*max(abs(a)-x_part,0.)+zv*b;a=dot(p.xz,xv);}
 float r=length(p.xz),t=p.y>Yh+.02?(p.y-Yh)*.8+.06+(x_rch+x_chain>.01?.2:0.):p.y<Yl?(p.y-Yl)*.72-.06-.5*max(x_round,0.):(p.y-top(p.xz))*Ls_,w=wall(p,r,a),bt=Bt-p.y;
 if(x_pour>.01){float g=atan(a,b+1e-4),q=nz(vec3(g*7.,1.,t_pace*.3)),s=smoothstep(1.35,.9,abs(g-x_pa)),fr=.45+.55*q;w-=x_pour*s*.10*smoothstep(-.02,.30,Lv-p.y)*fr;bt-=x_pour*s*.46*smoothstep(Rd-.16,Rd-.04,r);}
 if(x_curl>.01&&Cu>.01){ // a breaking wave, cut through: a long back, a hollow face, and the lip thrown forward over it
  float ax=a*sign(x_way),z=b/Rd,k=Cu*(1.-.16*z*z+.10*z),H=.98*k,xc=-.16+.07*z,f=ax-xc,y=p.y-Lv+.10*k*smoothstep(-.1,.5,ax);
  float E=f<0.?H*exp(-f*f*2.6):H-(1.75+.25*sin(b*8.+t_sea*2.))*f*f;float ev=(y-E)*(f<0.?.74:.60);vec2 q=(vec2(ax,y)-vec2(xc+.285,.37*k))/vec2(.30,.385*k+.001);float m=length(q),tu=(m-1.)*.29*min(1.,k+.2);
  float g=smx(ev,-tu,.02);g=smx(g,min(f-.27,.40*k-y),.03);g=max(g,f-.50);t=smn(t,g,.05);}
 float D=smx(smx(w,t,.035+.5*max(x_round,0.)),bt,.10+.4*max(x_round,0.));
 if(x_part>.005)D=smx(D,cut,.07);
 if(p.y>Lv-.3){
 if(x_jet>.01){float y=p.y-Lv,H=x_jet*.62,k=sat(y/H);vec3 q=p;q.xz-=cc;q.xz-=xv*.03*sin(y*9.-uT*9.)*k;float R=mix(.12,.05,k)+.10*exp(-max(y,0.)*9.)+.055*smoothstep(.55,.95,k);R+=.022*sin(y*31.-uT*24.)*k+.03*(nz(vec3(q.xz*13.,y*8.-uT*9.))-.5);
  float g=max(length(q.xz)-R,y-H);g=max(smx(length(q.xz)-R,y-H,.12),-y-.15);D=smn(D,g*.7,.09);}
 if(x_drip>.01)for(int i=0;i<4;i++){vec4 d=i<1?d0:i<2?d1:i<3?d2:d3;D=jet(p,d,D);}
 }
 if(x_crown>.01){ // a splash: a low wall, and out of it fingers that end in beads
  float x_=x_crown;vec3 q=p;q.xz-=cc;q.y-=Lv-.03;float l=length(q.xz),bd=max(max(q.y-x_*1.14,-q.y-.08-.5*abs(x_slosh)),max(l-x_cr-x_*1.05-.05,x_cr-.08-l));if(bd>.07)D=min(D,bd);else{
  float g=atan(q.z,q.x+1e-4),e=(fract((g*12.+1.3*sin(g*3.+1.))/TAU+.5)-.5)*TAU/(12.+3.9*cos(g*3.+1.)),y=max(q.y,0.),k=min(x_*5.,1.);
  float R=x_cr+y*(.36+.10*sin(g*3.)+.07*sin(g*7.+2.)+y*.5),H0=x_*(.36+.10*cos(g*2.+.6)),H=H0+x_*.60*(.62+.38*cos((g-e)*5.+2.));vec3 s=vec3(e*l,(l-R)*.78,q.y-H);
  float g2=smx(abs(s.y)-k*mix(.028,.010,sat(y/H0)),q.y-H0,.03);g2=smn(g2,length(vec3(s.xy,max(s.z,0.)))-k*mix(.050,.013,sqrt(sat(y/H))),.06);g2=smn(g2,length(s)-k*.024,.02);D=smn(D,max(g2,-q.y-(.08+.5*abs(x_slosh))*k)*.62,.05);}}
 if(p.y>Lv-.3)
 if(x_rim>.01){ // the voice stands up as a crown: a thin wall of water, as high at each place as the sound is loud there
  float n=TAU/16.,g=(atan(p.z,p.x+1e-4)+PI)/n,id=floor(g),f=g-id;uint ui=uint(int(id)),u2=uint(int(mod(id+1.,16.)));float k=uT*7.,fk=floor(k),w=smoothstep(0.,1.,k-fk);uint a0=uint(fk);
  float v=mix(mix(h(ui,a0),h(ui,a0+1u),w),mix(h(u2,a0),h(u2,a0+1u),w),smoothstep(0.,1.,f));float H=x_rim*(.06+uV*(.10+.95*v*v)*(.60+.40*cos(f*TAU)))+.01,y=p.y-Lv+.03,R=.70*Rd+max(y,0.)*.20;
  float q=max(abs(r-R)-mix(.030,.010,sat(y/H)),y-H);D=smn(D,max(q*.62,-y-.10),.06);}
 if(x_rch>.01)D=smn(D,tongue(p),.16);
 if(ng>.004&&x_leak>.01&&x_globes+x_chain<.01&&p0.y>Bt+.42)D=min(D,p0.y-Bt-.27);
 else if(ng>.004)for(int i=0;i<5;i++)if(gb[i].w>.004)D=smn(D,length(p0-gb[i].xyz)-gb[i].w,gk);
 return D;}
float lines(){return smoothstep(-1.9,-1.,x_scan);} // the sand lies in rows, to be read
float sand(vec2 p){float a=dot(p,xv),b=dot(p,zv),ln=lines();
 float q=mix(.030,.052,ln)*(1.-.75*x_dune)*(1.-abs(sin(mix(b*13.+a*2.2+1.6*sin(a*3.1+b),b*15.+.5*sin(a*2.3+1.),ln))))+.05*(1.-ln)*sin(a*2.7+1.)*sin(b*2.3);if(x_dune>.01)q+=x_dune*(.46*exp(-pow(length(p-xv*.10+zv*.02)*2.0,4.)*.9)*(1.+.25*sin(a*4.+1.))+.22*exp(-pow(length(p+xv*.60-zv*.28)*4.2,2.))+.025+.022*sin(p.x*8.+2.*p.y)*sin(p.y*11.-3.*p.x));
 return Bt-.02+x_bed*.16+q*min(x_bed,1.);}
vec3 sandy(vec3 p,float dep){vec2 e=vec2(.012,0.);float s=sand(p.xz);vec3 n=normalize(vec3(s-sand(p.xz+e.xy),e.x,s-sand(p.xz+e.yx)));float g=nz(vec3(p.xz*70.,1.)),sp=nz(vec3(p.xz*11.,7.));
 vec3 c=mix(vec3(.72,.60,.42),vec3(.50,.40,.29),sp)*(.8+.4*g);c*=(.30+.95*sat(dot(n,Ls))*(cSun*.75))*(1.+.9*lines());
 if(dep>.001)c*=(.62+.75*(1.-.7*lines())*x_sun*foc(p.xz+Ls.xz*dep)*foc(p.xz*1.7+3.)*1.1)*mix(vec3(1.),vec3(.45,1.45,1.5),sat(x_dune)*sat(dep*7.));else c*=mix(.8,2.1,sat(-dep*8.));c*=1.+.35*x_dune;
 if(x_scan>-1.9){float a=dot(p.xz,xv),b=dot(p.xz,zv);c*=mix(1.,.55+2.3*exp(-pow((b+.033*sin(a*2.3+1.)-x_scan)*9.,2.)),lines());}
 return c*exp(-cAbs*max(dep,0.)*.9);}
float upw,sh,sd,sl;vec3 sq; // the sea bed under the water: whether it is met, how deep, how far, where
vec3 inside(vec3 p,vec3 r,float dep){
 vec2 d=r.xz;float qa=max(dot(d,d),1e-4),qb=dot(p.xz,d),R2=max(Rd,length(p.xz)+.015),qc=dot(p.xz,p.xz)-R2*R2;float l=(-qb+sqrt(max(qb*qb-qa*min(qc,0.),0.)))/qa;
 if(r.y<-1e-3)l=min(l,(Bt-p.y)/r.y);l=max(l,.02+(x_leak>.01?.35*sat(x_leak)*smoothstep(-.12,.0,Bt-p.y):0.));
 float dn=-r.y;sh=0.;
 if(x_bed>.01&&r.y<-.02){float s=max((Bt+x_bed*.2+x_dune*.5-p.y)/r.y,0.);vec3 q=p;for(int i=0;i<5;i++){q=p+r*s;s+=max(q.y-sand(q.xz),0.)*.85;}q=p+r*s;if(s<l){l=s;sh=min(x_bed*2.,1.);sq=q;}}
 sd=dep+dn*l;sl=l;
 vec3 k=cAbs*max(dn,-.3)*.9+cAbs*.38+.28;
 vec3 c=cSct*exp(-cAbs*dep)*(1.-exp(-k*l))/max(k,.05)*1.5;
 vec2 lt=Ls.xz/max(Ls.y,.35)*.75;float g=0.,ws=0.,ur=0.;
 for(int i=0;i<3;i++){float s=(float(i)+.5)/3.*min(l,1.3);vec3 q=p+r*s;float dq=max(dep+dn*s,0.),w=exp(-s*1.6),f=foc(q.xz+lt*dq);g+=w*f*exp(-dq*.95);ws+=w;ur+=w*(.06+2.*f*f)*exp(-max(q.y-Bt,0.)*5.4);}
 g/=ws;ur*=(1.-.8*upw)/ws;if(x_vortex>.01)g=mix(g,.30,sat(x_vortex*1.4)*.6*upw);c*=.46+x_sun*g*1.7;c+=(cSct*.8+vec3(.02,.07,.05))*cSun*x_sun*g*g*.55;c+=x_red*vec3(1.9,.085,.02)*ur*min(l*2.,1.)*.75;
 return c;}
vec4 water(vec3 ro,vec3 rd){
 vec2 d=rd.xz;float qa=max(dot(d,d),1e-5),qb=dot(ro.xz,d),dc=qb*qb-qa*(dot(ro.xz,ro.xz)-RB*RB);
 float al=0.,t=99.;vec3 p=vec3(0.),e=vec3(0.),n=vec3(0.,1e-6,0.);int j=-1;
 if(dc>0.){t=(-qb-sqrt(dc))/qa;float te=(-qb+sqrt(dc))/qa;if(rd.y<-1e-3){t=max(t,(Ym-ro.y)/rd.y);te=min(te,(Bt-.6-.4*x_rch*max(-x_tgy,0.)-ro.y)/rd.y);}float mn=9.,tm=t;p=ro+rd*t;
 for(int i=0;i<64;i++){float q=map(p+e);
  if(j<0){if(q<mn){mn=q;tm=t;}t+=q;p=ro+rd*t;if(q<px*.5||t>te||i>57){al=q<px*.5?1.:sat(1.-(mn/px-.5));if(al<=0.)break;t=tm;p=ro+rd*t;j=0;e=vec3(1.,-1.,-1.)*.004;}}
  else{n+=e*q;j++;e=(vec3(float(((j+3)>>1)&1),float((j>>1)&1),float(j&1))*2.-1.)*.004;if(j>3){n=normalize(n);break;}}}}
 vec4 r=vec4(0.);
 if(al>0.&&j>3){light();if(x_rch>.01)n=normalize(n+x_rch*.16*smoothstep(.02,.12,max(wall(p,length(p.xz),0.),p.y-top(p.xz)))*sin(p.yzx*vec3(29.,23.,26.)-uT*vec3(-5.,3.,4.)+2.*sin(p.zxy*13.)));
  vec3 pb=unbend(p);float pt=0.,pf=0.;vec2 ps=pb.xz;if(x_part>.005){float a=dot(pb.xz,xv);pt=smoothstep(.10,.0,abs(abs(a)-x_part))*smoothstep(0.,.1,x_part);pf=abs(a)<x_part+.05?1.:0.;pb.xz-=xv*sign(a)*min(x_part,abs(a));}
  float hv=top(pb.xz),dep=max(hv-pb.y,0.),rr0=length(pb.xz);float ab=pb.y-hv,thn=max(smoothstep(.03,.22,ab)*(1.-sat(Cu*2.)),max(smoothstep(.0,.15,Bt-pb.y+(x_leak>.01?.09*sat(x_leak):0.)),ng+x_rch>.004?smoothstep(.04,.14,wall(pb,rr0,dot(pb.xz,xv))):0.));if(x_curl>.01&&Cu>.01){float f=dot(pb.xz,xv)*sign(x_way)+.16,E=Cu*.95*(f<0.?exp(-f*f*2.6):1.-1.8*f*f);dep=mix(dep,max(Lv+max(E,0.)-pb.y,0.)*.8,sat(Cu));}
  dep*=1.-.9*smoothstep(Rd+.02,Rd+.16,rr0);if(x_leak>.01)dep*=1.-.9*sat(x_leak)*smoothstep(-.10,.06,Bt-pb.y);if(x_chain>.01){float k=sat(x_chain);thn*=mix(1.,.6*smoothstep(-.1,.4,pb.y-Lv-.42*max(x_dome,0.)),k);dep=mix(dep,max(dep,.22),k);} // what tears off the tail is still its blue, and pales as it rises
   float up=smoothstep(.2,.6,n.y)*(1.-thn)*(1.-.8*sat(x_chain));vec3 s=vec3(0.);if(up>.01)s=sea(pb.xz);
  vec3 nn=normalize(n-vec3(s.y,0.,s.z)*up*.95);float nv=max(dot(nn,-rd),.03),fr=.02+.98*pow(1.-nv,5.);vec3 rf=reflect(rd,nn);float dn=step(rf.y,0.);rf.y=abs(rf.y);
  vec3 c;float A=1.;
  float sa=x_bed>.01?sand(ps):-9.;if(x_part>.05&&abs(dot(ps,xv))<x_part-.02){dep=0.;sa=max(sa,pb.y);}
  bool dry=sa>pb.y-.004&&thn<.5;sh=0.;sd=0.;sl=0.;sq=vec3(0.);
  if(!dry){vec3 rr=refract(rd,nn,.75);upw=smoothstep(.05,.3,n.y);c=inside(pb,rr,dep);}else{sq=vec3(ps,sa).xzy;sd=min(dep,hv-sa);}
  vec3 sb=vec3(0.);if(x_bed>.01&&(dry||sh>0.))sb=sandy(sq,sd);
  if(dry){c=sb;if(up<.5)c=mix(c,c*(.75+.35*sin((sa-pb.y)*90.+3.*nz(pb*6.)))*exp(-(sa-pb.y)*2.5),.85);c*=1.-.2*up;
   if(up<1.)c=mix(c,vec3(.60,.47,.31)*(.30+.55*sat(dot(nn,Ls)*.6+.5))*cSun*(.62+.5*nz(vec3(pb.x*3.,pb.y*15.,pb.z*3.))+.22*nz(pb*60.))*(1.-.5*sat((sa-pb.y)*1.3)),lines()*(1.-up));}
  else{
   c+=sb*sh*exp(-(cAbs*.5+.22)*sl);
   if(thn>.01){vec3 q=refract(rd,nn,.62);c=mix(c,sky(vec3(q.x,abs(q.y)*.4,q.z))*vec3(.35,.62,.68)*max(.55+.5*nn.y*sign(q.y+.2),.5)+cSct*.55*(.35+pow(1.-nv,2.)*1.4),thn*(1.-.55*x_rch));c+=thn*(cSct*.9+cSun*.22)*pow(sat(.5-.62*dot(nn,Ls)),3.)*1.5;A=1.-(1.-.6*x_rch)*mix(.46,.72,sat(x_crown*3.)*step(.03,ab))*thn*nv;}
   float cr=s.x/.13;
   // light that comes through a thin crest from behind
   float bk=pow(sat(dot(rd,normalize(Ls-vec3(0.,.3,0.)))*.5+.5),2.);float cs=smoothstep(.1,1.2,cr+ab*2.);c+=mix(mix(vec3(.02,.55,.46),cSct*.8,sat(x_night)),vec3(.55,.02,.004)*smoothstep(.2,1.6,cr),sat(x_red))*cSun*up*cs*bk*(1.-.6*n.y)*1.25;
   if(x_curl>.01&&Cu>.01){float hi=smoothstep(.05,.9,pb.y-Lv);c+=vec3(.0,.13,.10)*cSun*hi*Cu*up;c*=1.-.35*hi*(1.-up);}
   c=mix(c,sky(rf)*(1.-.45*dn),fr*mix(.6,1.,up));
   // foam: it is made on the crests, hangs behind them in strands, and dissolves
   vec2 fp=pb.xz*mat2(.8,.6,-.6,.8);float n1=.5,n2=.5,lace=.5,fo=0.;
   float any=max(max(max(x_vortex,x_froth),max(x_bore+x_broom,x_stand)),max(max(x_globes,x_jet+x_spout),max(x_crown,Cu)))+x_pour+x_part+x_two+x_dune;
   if(any>.01||(up>.01&&cr+x_foam*2.>.95)){n1=nz(vec3(fp*15.,t_sea*.12));n2=nz(vec3(fp*37.+n1*2.,t_sea*.2));lace=1.-min(abs(n1*2.-1.)*1.5,abs(n2*2.-1.)*1.3);
   float fm=0.;if(up>.01){float cd=swell(pb.xz,-.55)/.13;fm=(max(cr,cd*.8)-1.08)*max(x_swell,.3)+x_foam;
    if(x_dune>.01){float h_=hv-sand(ps);fm=max(fm,x_dune*(.95*smoothstep(.075,.0,h_)+.55*smoothstep(.035,.0,abs(h_-.12-.03*sin(uT*.9)))));}
    if(x_vortex>.01){float g=atan(pb.z,pb.x+1e-4);fm=max(fm,x_vortex*(.75*smoothstep(.15,1.,sin(3.*g+log(rr0+.05)*7.+t_spin*2.+.6))*smoothstep(.95,.35,rr0)+.7*smoothstep(.30,.08,rr0)));}
    if(x_froth>.01){float q=length(pb.xz-cc);q+=.10*(n1-.5)+.05*sin(atan(pb.z-cc.y,pb.x-cc.x+1e-4)*5.+uT);fm=max(fm,x_froth*smoothstep(x_cr+.14,x_cr-.12,q)*(.50+.24*smoothstep(.14,.0,abs(q-x_cr))+.16*smoothstep(x_cr*.6,0.,q)));}
    if(x_bore>.01){vec3 g=surge(dot(pb.xz,xv),dot(pb.xz,zv));fm=max(fm,max(g.y*1.05,g.z*.60));}
    if(x_broom>.01){float q=dot(pb.xz,xv)-bq.x+.06*(n1-.5);fm=max(fm,x_broom*max(.60*smoothstep(.46,.66,nz(vec3(fp*6.,3.+5.*floor(t_roll+.28)))-.35*(1.-max(smoothstep(-.03,.03,q),bq.z))),.70*bq.y*smoothstep(-.06,.05,q)*smoothstep(.40,.05,q)));}
    if(x_stand>.01)fm=max(fm,x_stand*.52*smoothstep(.08,.30,hv-Lv));
    if(x_globes>.01)for(int i=0;i<5;i++){fm=max(fm,.75*smoothstep(.26,.10,length(pb.xz-gb[i].xz))*smoothstep(.30,.14,gb[i].y-Lv)*smoothstep(.0,.1,gb[i].w));}
    if(x_jet+x_spout+x_dome>.01)fm=max(fm,(min(x_jet,1.)+min(x_spout,1.))*smoothstep(.42,.12,length(pb.xz-cc*step(x_spout,.01)))+.0);}
   float ff=0.;if(x_jet>.01)ff=max(ff,smoothstep(.02,.2,ab)*smoothstep(.26,.12,length(pb.xz-cc))*smoothstep(.22,.08,ab-x_jet*.62)*min(x_jet*2.,1.)*.85);if(x_spout>.01)ff=max(ff,smoothstep(.02,.2,ab)*.8*x_spout);if(x_crown>.01)ff=max(ff,smoothstep(.10,.55,ab)*.50);if(x_curl>.01&&Cu>.01){float q=dot(pb.xz,xv)*sign(x_way);ff=max(ff,Cu*(smoothstep(.22,.5,q)*smoothstep(.15,.35,ab)*.95));}
   if(pt>.0){float st=nz(vec3(dot(pb.xz,zv)*24.,pb.y*2.5+t_pace*3.,2.)),s2=nz(vec3(dot(pb.xz,zv)*55.,pb.y*4.+t_pace*4.4,6.));fm=max(fm,pt*.62);ff=max(ff,(1.-up)*pf*(.10+.85*smoothstep(.40,.72,st*.6+s2*.4))*(.45+.55*smoothstep(Bt+.45,Bt+.15,pb.y)));lace=mix(lace,s2,(1.-up)*pf);}
   float pw=0.,q_=0.;if(x_pour>.01){float g=atan(dot(pb.xz,xv),dot(pb.xz,zv)+1e-4),q=smoothstep(1.35,.75,abs(g-x_pa))*x_pour*(1.-up)*smoothstep(Rd-.25,Rd-.02,rr0),y=max(Lv-pb.y,0.),v=sqrt(y+.02);float f=v*1.7-t_pace*1.1;float st=nz(vec3(g*5.,f*1.1,2.)),s2=nz(vec3(g*15.+st*2.,f*1.5,5.)),s3=nz(vec3(g*36.+s2*2.,f*1.6,8.));float k=st*.5+s2*.35+s3*.15;q*=smoothstep(.22,.44,k+.12*smoothstep(1.2,.2,abs(g-x_pa)));
    q_=q;pw=q*smoothstep(.58,.10,.56-.46*smoothstep(.0,1.2,y)+1.15*(.55-k))*(.78+.25*s3)*smoothstep(.0,.16,y);float s4=nz(vec3(g*80.+s3*2.,f*2.2,3.));lace=mix(lace,k*.7+s4*.3,q);float lo=sat((Bt+.26-pb.y)/.68);A*=1.-q*(1.-smoothstep(lo*1.5-.42,lo*1.4-.08,sat((s2*.4+s3*.35+s4*.25-.5)*2.1+.5))*sat(3.2-3.2*lo));q_=q*lo;lace-=.30*q*lo*lo;}
   fm=max(fm*up,ff);float bub=nz(vec3(fp*83.,uT*.6))*.55+n2*.45,fd=fm*1.12+(lace-.55)*.5+(bub-.5)*.34,fq=smoothstep(.50,.86,fd);fo=max(fq,pw);
   vec3 fc=(cHor*.62+cSct*.25)+cSun*sat(dot(nn,Ls)*.75+.3)*.95;fc*=(.62+.55*bub)*mix(.78,1.12,smoothstep(.7,1.2,fd));if(x_pour>.01)fc=mix(fc,mix(vec3(.10,.62,1.15),vec3(1.7,2.2,2.6),smoothstep(.30,.66,lace)),min(x_pour*8.,1.)*(1.-up)*.97);if(x_red>.01)fc=mix(fc,fc*mix(vec3(.34,.42,.50),vec3(.05,.065,.08),x_pour*(1.-up))+vec3(1.1,.035,.01)*smoothstep(Bt+.30,Bt-.35,pb.y),x_red);c=mix(c,fc,fo*.95)*(1.+1.2*q_);A=max(A,x_pour>.01?A*fo:fo);}
   c+=cSct*vec3(.5,.62,.6)*smoothstep(Rd+.02,Rd+.22,rr0)*(1.-thn)*.9;
   // the line where the surface is cut
   c+=((cSct*.8+cHor*.30)*exp(-dep*60.)+cSct*.55*exp(-dep*9.))*(1.-up)*(1.-thn)*.9;
   if(x_glow>.01){float g=nz(vec3(pb.xz*26.,uT*.5)),q=smoothstep(.5,1.4,cr)*up+.9*exp(-dep*30.)*(1.-up)+fo;q+=.8*exp(-pow((rr0-fract(uT*.22)*1.2)*9.,2.))*up;c+=vec3(.06,.75,1.35)*x_glow*q*(.25+1.7*g*g*g)*2.+vec3(.0,.10,.24)*x_glow*exp(-dep*3.);}
   if(x_gyre>.01&&up>.01){float g=atan(pb.z,pb.x+1e-4)+t_spin*.35,q=log(rr0+.12);vec2 w=vec2(cos(g+q*2.1),sin(g+q*2.1))*(rr0+.15);float a1=nz(vec3(w*4.2,1.)),a2=nz(vec3(w*10.+a1*3.,2.)),a3=sin(g*2.+q*5.6+a1*2.5);float m=smoothstep(.15,.9,.5+.5*a3)*(.35+.9*a2);c=mix(c,mix(vec3(.01,.09,.24),mix(vec3(.02,.50,.52),vec3(.46,.86,.62),a2),m)*(.45+.65*nn.y+cr*.25),x_gyre*up*.86*(1.-fr));c+=sky(rf)*(fr*.8+.03)*x_gyre*up;}
   if(x_two>.01&&up>.01){float q=dot(pb.xz,xv)+.10*sin(dot(pb.xz,zv)*5.+t_sea*.6)+.05*sin(dot(pb.xz,zv)*12.-t_sea);c=mix(c,mix(vec3(.05,.33,.24),vec3(.008,.085,.26),smoothstep(-.012,.012,q))*(.6+.55*nn.y)*(.5+cr*.45)+sky(rf)*fr*1.6,x_two*.72*up*(1.-fo));float se=exp(-pow(q*24.,2.));c=mix(c,vec3(.9,.95,.95),x_two*se*smoothstep(.35,.6,n2+.3*se)*up);}
   if(x_two>.01&&up<1.){float q=dot(pb.xz,xv)+.12*sin(pb.y*5.+t_sea*.8);c=mix(c,c*mix(vec3(1.6,1.35,.55),vec3(.5,.62,1.15),smoothstep(-.02,.02,q))+vec3(.0,.03,.02),x_two*(1.-up));}
  }
  r=vec4(c*al*A,al*A);
 }
 return r;}
void main(){
 o=vec4(0.);if(abs(u.x)>1.66||u.y>1.9||u.y<-1.45)return;float mine=share();mine=WORKS==1?smoothstep(0.,.4,mine):smoothstep(.8,.3,mine);if(mine<=0.)return;reach();
 {float lo=Bt-.10-max(-x_tgy,0.)*x_rch*.35-RB*max(sin(x_pitch),0.)*1.45-.25*(x_pour+step(.01,x_leak)*2.)-x_round*.0,hi=Ym*1.12+RB*abs(sin(x_pitch))*.95+.12;if(abs(u.x)>RB*1.34||u.y<lo||u.y>hi)return;}
 prep();drops();if(x_bore>.01)seas();if(x_broom>.01)broom();prepSea();
 vec4 c=water(vec3(0.,0.,4.2)*V,normalize(vec3(u,-4.2)*V))*mine;
 c.rgb=max(c.rgb,0.)*mix(.3,1.,uW);
 if(uF<.985){float n=nz(vec3(u*7.,1.))*.7+nz(vec3(u*23.,4.))*.3;c*=smoothstep(n-.06,n+.06,uF*1.35-.15);}
 o=c;}
`;
  // What lives or floats in it.
  const LIFE = WORLD + String.raw`// The whale. Its own space: nose at +.5 x, back up, one unit long.
float el3(vec3 p,vec3 r){float k=length(p/r);return k*(k-1.)/max(length(p/(r*r)),1e-4);}
float whale(vec3 p){
 float t=.5-p.x,s=clamp(t,0.,1.),be=t_beat*2.4-s*2.;p.y-=(.10*sin(be)*x_wb+x_wbend*.55)*s*s-.03;
 float az=abs(p.z),r=.335*sqrt(s+.0012)*pow(1.-s,1.18)+.011*smoothstep(.3,.8,s);float ke=smoothstep(.45,.95,s);
 vec2 yz=vec2(p.y*mix(1.,.80,ke)+.022*smoothstep(.42,.1,s),p.z*mix(1.,1.45,ke));yz.x*=yz.x<0.?mix(.76,1.,smoothstep(.15,.55,s)):mix(1.22,1.,smoothstep(.05,.40,s));
 float d=(length(vec2(length(yz),max(max(-t,t-1.),0.)))-r)*.72;
 d=smn(d,el3(p-vec3(-.17,.082,0.),vec3(.05,.026,.012)),.035);
 // long arms, a third of its length, knobbed along the front
 {vec3 q=vec3(p.x-.20,p.y+.045,az-.075);float c=cos(x_wfin),n=sin(x_wfin);vec3 D=normalize(vec3(-.42,n,c)),N=normalize(vec3(0.,c,-n)),C=cross(D,N);float y=dot(q,D);vec3 e=vec3(y-.15,dot(q,C)-.03*sin(y*8.),dot(q,N));d=smn(d,el3(e,vec3(.172,.040*(1.+.10*sin(y*85.)),.012))*.8,.02);}
 // flukes
 {vec3 q=p-vec3(-.475,0.,0.);float fa=-.55*cos(be)*x_wb+x_wbend*.5;q.xy=q.xy*mat2(cos(fa),-sin(fa),sin(fa),cos(fa));float z=az/.185,xc=-.012-.085*z*z+.02*z,hc=.050*pow(max(1.-z,0.),.62)+.002-.022*exp(-z*z*90.);float e=max(abs(q.x-xc)-hc,az-.185);d=smn(d,max(abs(q.y)-.009*(1.-.7*min(z,1.))-.001,e)*.66,.022);}
 return d;}
vec3 whaleSkin(vec3 q,vec3 n,vec3 nl,vec3 rd,float wet){
 float t=.5-q.x;float bl=nz(q*9.+3.),bf=nz(q*46.);
 float arm=smoothstep(.10,.13,abs(q.z));float und=smoothstep(.12,-.28,nl.y+.30*(bl-.5)+arm*.1);if(t>.93)und=max(und,smoothstep(.5,.75,bl+.2)*step(nl.y,0.));und=max(und,arm*smoothstep(.30,.55,bl+.25*step(nl.y,.2)));
 vec3 c=mix(vec3(.030,.040,.050)*(.92+.2*bf),vec3(.66,.70,.71)*(.92+.12*bf),und);
 float pl=smoothstep(.55,.42,t)*smoothstep(-.1,-.5,nl.y)*smoothstep(.02,.06,t)*(1.-arm);c*=1.-.62*pl*(1.-.85*wet)*smoothstep(.2,.8,.5+.5*sin(q.z*330.));
 {float jl=q.y-.012+.05*smoothstep(.20,.33,t)-.02*sin(t*9.),jm=smoothstep(.36,.30,t)*(1.-arm);c*=1.-.8*jm*smoothstep(.010,.002,abs(jl));c+=vec3(.10,.12,.13)*jm*smoothstep(.012,.0,abs(jl+.014));}
 float dl=sat(dot(n,Ls)*.75+.25);vec3 rf=reflect(rd,n);float f=.045+.95*pow(1.-sat(dot(n,-rd)),3.4);
 vec3 a=c*(cSun*dl*1.15+cHor*.30*(.6+.4*n.y)+cSct*.12)+sky(vec3(rf.x,abs(rf.y),rf.z))*f*(.6+.5*step(0.,rf.y));
 vec3 H=normalize(Ls-rd);a+=cSun*pow(sat(dot(n,H)),60.)*.55*(.6+.8*bf);
 return mix(a,c*(cSct*1.2+.1)*(.5+.8*dl)+cSct*.05,wet);}
// Ice: two faceted blocks, one tenth above the water.
vec4 berg(vec3 ro,vec3 rd,vec3 c,float s,float sd){
 vec3 o=(ro-c)/s;float tn=-9.,tf=9.;vec3 N=vec3(0.);
 for(int i=0;i<13;i++){vec3 n;float w;float f=float(i);
  if(i<5){float g=f*1.2566+sd+.3*sin(f*3.);n=normalize(vec3(cos(g),.42+.22*sin(f*2.+sd),sin(g)));w=.34+.06*sin(f*5.+sd);}
  else if(i<10){float g=f*1.2566+.6+sd;n=normalize(vec3(cos(g),-.30-.14*sin(f*1.7),sin(g)));w=.55+.05*sin(f*4.+sd);}
  else if(i==10){n=normalize(vec3(.35,1.,.15));w=.50;}else if(i==11){n=normalize(vec3(-.5,1.,-.25));w=.52;}else{n=vec3(0.,-1.,0.);w=.92;}
  float a=dot(rd,n)/s*1.,b=w-dot(o,n);float t=b/(abs(a)<1e-4?1e-4:a);if(a<0.){if(t>tn){tn=t;N=n;}}else tf=min(tf,t);}
 return tn<tf&&tn>0.?vec4(N,tn):vec4(0.,0.,0.,99.);}
vec3 ice(vec3 p,vec3 n,vec3 rd,float un){float g=nz(p*9.),f=nz(p*31.),st=nz(vec3(p.x*2.,p.y*17.+g*1.5,p.z*2.));n=normalize(n+(vec3(g,f*.6+.2,nz(p*6.+5.))-.5)*.26);
 float d=sat(dot(n,Ls)*.6+.42),sn=smoothstep(.12,.62,n.y+.45*(g-.5));vec3 b=mix(vec3(.14,.55,.82),vec3(.55,.86,1.02),st);vec3 c=mix(b*(.55+.95*d),vec3(1.15,1.24,1.32)*(.50+.95*d),sn*(1.-un));
 c+=vec3(.02,.20,.27)*pow(1.-sat(dot(n,-rd)),2.);vec3 H=normalize(Ls-rd);c+=cSun*pow(sat(dot(n,H)),40.)*.5;
 return mix(c,vec3(.20,.95,1.10)*(.45+.8*d)*(.7+.5*st),un);}
// A moon jelly: the bell closes quickly and opens slowly, and everything that hangs from it comes after.
vec4 jelly(vec2 s,float ph){float P=pow(.5+.5*sin(ph),2.2),P2=pow(.5+.5*sin(ph-.9),2.);float w=1.-.24*P,hh=.66+.16*P;vec4 c=vec4(0.);
 float tq=s.x/w,rim=.15*sqrt(max(1.-tq*tq,0.)),ed=-rim+.018*cos(tq*19.);vec2 q=vec2(tq,s.y/(s.y>0.?hh:rim+.02));float r=length(q);
 if(s.y>ed&&r<1.05){float ri=pow(min(r,1.),5.),lip=smoothstep(.05,.0,s.y-ed),fi=.5+.5*cos(q.x/sqrt(max(1.02-q.y*q.y*step(0.,q.y),.05))*22.);
  vec3 k=vec3(.42,.72,.95)*(.14+.70*ri+.08*fi*r+.5*lip)+vec3(.9,.95,1.)*.6*pow(sat(1.-length(q-vec2(-.35,.55))*2.6),2.);
  // the four rings, a clover seen through the dome from below its top
  float g=0.;for(int i=0;i<4;i++){float a=float(i)*1.5708+.5+.25*sin(ph*.2);vec2 o=s-vec2(cos(a)*.25*w,.33+.05*P+sin(a)*.15);o.y*=1.5;g+=smoothstep(.10,.0,abs(length(o)-.12))*(.65-.35*sin(a));}g=min(g,1.);
  k+=vec3(.95,.45,.72)*g*.42;c=vec4(k,.18+.40*ri+.30*g+.3*lip)*smoothstep(1.05,.98,r)*smoothstep(-.0,.03,s.y-ed);}
 if(s.y<.05&&s.y>-1.9){float d=-s.y,sw=.10*sin(d*4.-ph*1.+.6)*d*.8+.05*sin(d*9.-ph*1.5)*d;float a=0.;for(int i=0;i<4;i++){float f=float(i),o=(f-1.5)*.17*(1.-.25*P2);a+=smoothstep(.060,.0,abs(s.x-o*(1.+.4*d)-sw-.03*sin(d*(17.+f*3.)+f*2.-ph)))*smoothstep(.85+.22*sin(f*2.3+1.),.1,d)*.55;}
  float tx=(s.x-sw*1.4)/(w*(1.-.12*d))*8.5,n=floor(tx+.5);tx+=.16*sin(d*(5.+sin(n*3.7))+n*2.1-ph)*d;float t=smoothstep(.16,.0,abs(tx-n))*step(abs(n),8.)*smoothstep(1.15+.65*sin(n*4.7+1.),.05,d)*.40;c+=vec4(vec3(.60,.78,.95)*a+vec3(.45,.72,.9)*t,(a+t)*.5)*(1.-c.a)*smoothstep(-.05,.05,d);}
 return c;}
void prepLife(){
 float a=x_wyaw,b=x_wpitch,e=x_wroll;mat3 Y=mat3(cos(a),0.,sin(a),0.,1.,0.,-sin(a),0.,cos(a)),Z=mat3(cos(b),sin(b),0.,-sin(b),cos(b),0.,0.,0.,1.),X=mat3(1.,0.,0.,0.,cos(e),sin(e),0.,-sin(e),cos(e));
 W=mat3(xv.x,0.,xv.y, 0.,1.,0., zv.x,0.,zv.y)*Y*Z*X;wO=vec3(xv*x_wx+zv*x_wz,x_wy).xzy;
}
void main(){
 o=vec4(0.);if(max(max(x_whale-.03,x_berg-.02),x_jelly-.01)<0.||abs(u.x)>1.66||u.y>1.9||u.y<-1.45)return;prep();light();drops();prepLife();
 vec3 ro=vec3(0.,0.,4.2)*V,rd=normalize(vec3(u,-4.2)*V);
 // the whale and the ice stand in the same light, in the water or out of it
 float tob=99.,oal=0.,wdp=-1.,wr=0.;vec3 ob=vec3(0.),op=vec3(0.);
 if(x_whale>.03){float s=x_whale;vec3 wo=(ro-wO)*W/s,wd=rd*W/s;float a=dot(wd,wd),b=dot(wo,wd),q=b*b-a*(dot(wo,wo)-.36);if(q>0.){q=sqrt(q);float t=(-b-q)/a,te=(-b+q)/a,mn=9.,tm=t;float ps=px/s;vec3 e=vec3(0.),n=vec3(0.,1e-6,0.);int j=-1;
  for(int i=0;i<44;i++){float g=whale(wo+wd*t+e);
   if(j<0){if(g<mn){mn=g;tm=t;}if(g<ps*.5||t+g*s>te||i>36){oal=g<ps*.5?1.:sat(1.5-mn/ps);if(oal<=0.)break;t=tm;j=0;e=vec3(1.,-1.,-1.)*.003;}else t+=g*s;}
   else{n+=e*g;j++;e=(vec3(float(((j+3)>>1)&1),float((j>>1)&1),float(j&1))*2.-1.)*.003;if(j>3){n=normalize(n);break;}}}
  if(oal>0.&&j>3){tob=t;op=ro+rd*t;vec3 pl=wo+wd*t;wdp=-1.;ob=vec3(0.);float dp=top(op.xz)-op.y;wdp=dp;wr=pow(1.-sat(dot(W*n,-rd)),1.6)*(.4+1.6*pow(nz(op*24.+uT*.4),3.));ob=whaleSkin(pl,W*n,n,rd,smoothstep(-.01,.06,dp));if(dp>0.)ob*=exp(-cAbs*max(dp,0.)*.7)*(.7+.8*x_sun*foc(op.xz+Ls.xz*dp));}}}
 if(x_berg>.02){float by=Lv+(x_berg-1.)*1.1+.02*sin(uT*.9);vec4 A=berg(ro,rd,vec3(-xv.x*.12,by-.10,-xv.y*.12),.98*x_bs,.4),B=berg(ro,rd,vec3(xv*.34+zv*.12,by-.26).xzy,.74*x_bs,2.1);if(B.w<A.w)A=B;if(A.w<90.&&A.w<tob){tob=A.w;oal=1.;op=ro+rd*tob;float dp=top(op.xz)-op.y;wdp=dp;ob=ice(op-vec3(0.,by,0.),A.xyz,rd,smoothstep(-.03,.03,dp+.02*sin(op.x*20.)));ob*=cSun*.5+.45;ob=mix(ob,vec3(.9,.97,1.),.6*smoothstep(.025,.0,abs(dp)));}}
 vec4 jl=vec4(0.);if(x_jelly>.01){ // seen through the wall only, never through the top: where the look goes in must be under water
  vec2 d=rd.xz;float qa=max(dot(d,d),1e-5),qb=dot(ro.xz,d),t1=(-qb-sqrt(max(qb*qb-qa*(dot(ro.xz,ro.xz)-Rd*Rd),0.)))/qa;vec3 e=ro+rd*t1;float in_=smoothstep(.01,.07,top(e.xz)-e.y);
  vec4 j=vec4(0.);if(in_>0.)for(int i=0;i<4;i++){float f=float(i),g=uT*.16+f*2.1;vec2 at=vec2((i==0?-.26:i==1?.38:i==2?.06:-.58)+.12*sin(g*.9+f*1.3),-.50+.07*f+.07*sin(g*1.3+f)+.02*sin(t_pace*3.+f*1.7));float R=.36-.075*f;vec2 s=(u-at)/R;s*=rot(.30*sin(g+f*2.));if(length(s-vec2(0.,-.45))<1.75){vec4 k=jelly(s,t_pace*3.+f*1.7-.6);k.rgb*=exp(-(.12+.42*f)*vec3(1.5,.6,.35))*(.7+.35*cSun);j=k*1.25*(1.-.17*f)*(1.-j.a)*x_jelly+j;}}
  jl=j*in_*smoothstep(Rd,Rd-.06,abs(u.x))*mix(.3,1.,uW)*smoothstep(.3,.9,uF);}
 if(oal<=0.){o=jl;return;}
 // Under water it is seen through what lies before it, and only inside the column.
 float dp=wdp;if(dp>0.){vec2 d=rd.xz;float qa=max(dot(d,d),1e-5),qb=dot(ro.xz,d),dc=max(qb*qb-qa*(dot(ro.xz,ro.xz)-Rd*Rd),0.),t1=(-qb-sqrt(dc))/qa,ts=tob-dp/max(-rd.y,.02),l=max(tob-max(t1,ts),0.);
  oal*=smoothstep(Bt+.03,Bt+.28,op.y)*smoothstep(Rd,Rd-.03,length(op.xz))*(ts>t1?.72:1.);float br=step(.02,x_berg);vec3 T=exp(-(cAbs*mix(.62,.38,br)+.30*(1.-br))*l);float a=oal*exp(-l*mix(1.05,.7,br));o=vec4(max(ob,0.)*T*oal,a);if(x_glow>.01)o.rgb+=vec3(.04,.42,.85)*x_glow*oal*exp(-l*.7)*(wr*2.2+.05+1.6*pow(nz(op*30.),6.)+9.*dot(ob,vec3(.33)));}
 else o=vec4(max(ob,0.)*oal,oal);
 o.rgb*=mix(.3,1.,uW);o*=smoothstep(.3,.9,uF);o+=jl*(1.-o.a);}
`;
  // What hangs over it: steam, cloud, lightning, a rainbow.
  const AIR = String.raw`mat3 view(){float a=x_yaw+uP.x*.2,b=x_pitch-uP.y*.1;float c=cos(a),s=sin(a),cb=cos(b),sb=sin(b);return mat3(c,s*sb,-s*cb, 0.,cb,sb, s,-c*sb,c*cb);}
// Value noise, four corners at a time: a shader that is quick to build and quick to run.
vec4 hs(vec4 p){uvec4 q=uvec4(ivec4(p))*1597334677u;q=(q^(q>>15))*3812015801u;return vec4(q>>8)/16777215.;}
// Sine and cosine from parabolas, and a sharpened wave from its sine: cheap enough to use everywhere.
vec2 sc(float x){vec2 t=fract(vec2(x,x+1.5707963)*.15915494+.5)*2.-1.;t*=4.-4.*abs(t);return t*(.775+.225*abs(t));}
float ew(float s){s=.5+.5*s;s*=s;return s*(.3+.7*s);}
float nz(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);float n=i.x+i.y*57.+i.z*113.;vec4 k=vec4(n,n+1.,n+57.,n+58.);k=mix(hs(k),hs(k+113.),f.z);k.xy=mix(k.xz,k.yw,f.x);return mix(k.x,k.y,f.y);}
float cw,sw;float Rd,Lv,Bt,px,RB,Ym,Yh,Yl,Ls_;vec3 Ls,cZen,cHor,cSun,cSct,cAbs,wO;mat3 V,W;vec2 xv,zv,mo,cc;
const float PI=3.14159265;
float sat(float x){return clamp(x,0.,1.);}
float smx(float a,float b,float k){float t=max(k-abs(a-b),0.);return max(a,b)+t*t*.25/k;}
float smn(float a,float b,float k){float t=max(k-abs(a-b),0.);return min(a,b)-t*t*.25/k;}
void prep(){
 cw=cos(x_wind);sw=sin(x_wind);V=view();xv=vec2(V[0].x,V[2].x);zv=vec2(-xv.y,xv.x);px=1.2/(uS*max(uSize,.1));
 Rd=.9*max(x_rad,.02)*(1.+.15*uWind);Lv=.22+x_level-.17*uWind;Bt=-.87+x_foot;mo=xv*uP.x-zv*uP.y*.8;cc=xv*x_cx+zv*x_cz;
}
// Where the drops fall, one after another: the place, and how far each is on its way.
vec4 d0,d1,d2,d3;
vec4 drop(int i){float f=float(i),c=t_pace*.62+f*.31,n=floor(c);c-=n;uint k=uint(int(n+(c>.74?1.:0.)+f*17.)+99);return vec4((xv*(h(k,1u)-.5)*1.25+zv*(h(k,2u)-.5)*.95)*Rd,c,0.);}
void drops(){if(x_drip>.01){d0=drop(0);d1=drop(1);d2=drop(2);d3=drop(3);}}
// The light of the hour.
void light(){
 float n=sat(x_night),d=sat(x_dusk),s=sat(x_storm),r=sat(x_red);
 cZen=vec3(.07,.21,.46);cHor=vec3(.55,.77,.90);cSun=vec3(1.35,1.22,1.);cSct=vec3(.006,.33,.52);cAbs=vec3(3.0,1.35,.82);
 cZen=mix(cZen,vec3(.16,.10,.26),d);cHor=mix(cHor,vec3(1.15,.47,.2),d);cSun=mix(cSun,vec3(1.8,.72,.25),d);cSct=mix(cSct,vec3(.17,.24,.40),d);
 cZen=mix(cZen,vec3(.006,.012,.035),n);cHor=mix(cHor,vec3(.05,.10,.19),n);cSun=mix(cSun,vec3(.72,.84,1.05),n);cSct=mix(cSct,vec3(.015,.13,.29),n);
 cZen=mix(cZen,vec3(.09,.11,.13),s);cHor=mix(cHor,vec3(.36,.42,.45),s);cSun=mix(cSun,vec3(.35,.4,.42),s);cSct=mix(cSct,vec3(.03,.24,.27),s);cAbs=mix(cAbs,vec3(3.,1.6,1.4),s);
 cSct*=1.-.55*sat(x_glow);cSct=mix(cSct,vec3(.010,.075,.135),r);cAbs=mix(cAbs,vec3(1.4,1.9,1.6),r);cZen=mix(cZen,vec3(.03,.04,.055),r);cHor=mix(cHor,vec3(.26,.31,.36),r);cSun=mix(cSun,vec3(.50,.56,.62),r);
 cSct=mix(cSct,vec3(.015,.37,.41),sat(x_clear));cAbs=mix(cAbs,vec3(1.9,.62,.52),sat(x_clear));
 float el=mix(.80,.46,max(n,d*.9)),az=mix(-2.2,-1.66,max(n,d));vec3 l=vec3(cos(az)*cos(el),sin(el),sin(az)*cos(el));Ls=normalize(vec3(xv*l.x+zv*l.z,l.y).xzy);
}
float fz(vec3 p){return nz(p)*.55+nz(p*2.1+3.)*.28+nz(p*4.3+7.)*.17;}
// Vapour: x how thick, y how lit.
vec2 vap(vec2 q,float seed,float gro,float asp){float l=length(q);if(l>1.25)return vec2(0.);vec3 a=vec3(q*vec2(2.1,2.1*asp)+vec2(seed,-t_pace*gro),seed+uT*.10);float n=fz(a),m=fz(a+vec3(-.22,.30,.12));float e=1.-l*l*.95;
 return vec2(smoothstep(.10,.62,e*.95+(n-.5)*1.5-.28),sat(.62+(n-m)*2.1+q.y*.28));}
void over(inout vec4 c,vec3 k,float a){a=sat(a);c=vec4(mix(c.rgb,k*a+c.rgb*(1.-a),1.),c.a+a*(1.-c.a));}
// The path of the lightning: how far to the side it is at each height.
float path(float y){float s=floor(t_strike),x=x_clx+.44*(h(uint(s),5u)-.5);for(int i=0;i<4;i++){float f=exp2(float(i));x+=(nz(vec3(y*3.6*f,s*7.3,float(i)))-.5)*.36/f;}return x;}
void main(){
 o=vec4(0.);if(max(max(max(x_mist,x_cloud),max(x_bolt,x_bow)),max(x_spout,x_steam))<.01||abs(u.x)>1.66||u.y>1.9||u.y<-1.45)return;prep();light();
 vec4 c=vec4(0.);
 if(x_bow>.01){float r=length(u-vec2(.0,-.30))-1.22,k=r/.085;if(abs(k)<1.){float q=k*.5+.5;vec3 b=vec3(smoothstep(.45,.85,q)+.25*smoothstep(.22,.05,q),smoothstep(.12,.45,q)*smoothstep(.95,.6,q),smoothstep(.62,.25,q));over(c,b*1.1+.12,x_bow*.46*(1.-k*k)*smoothstep(.0,.5,u.y)*smoothstep(1.32,.9,abs(u.x)));}}
 // a waterspout: a hollow rope of spray, so its edges are denser than its middle
 if(x_spout>.01){float y=u.y-Lv,H=1.42-Lv,k=sat(y/H),cx=(.13*sin(u.y*2.3-uT*1.3)+.05*sin(u.y*5.+uT*.9))*k;float R=(.050+.030*sin(u.y*3.+uT)*k+.36*pow(k,4.)+.16*exp(-max(y,0.)*8.))*sat(x_spout*1.4-k*.4);float q=(u.x-cx)/max(R,.01);
  if(abs(q)<1.5&&y>-.12&&k<1.){float qq=min(abs(q),1.),as_=asin(clamp(q,-1.,1.));float f1=nz(vec3((as_*1.3+u.y*3.4-t_spin*2.4)*2.,u.y*3.-t_spin*1.2,1.)),f2=nz(vec3((-as_*1.3+u.y*3.4-t_spin*2.4)*2.,u.y*3.-t_spin*1.2,5.)),f3=nz(vec3(q*4.,u.y*19.-t_spin*5.,3.));
   float d=(.34+.50*qq*qq*qq)*(.45+.75*f1+.30*f2)*(.75+.5*f3)*smoothstep(1.+.45*f3,.86,abs(q))*smoothstep(-.12,.03,y)*sat(x_spout);vec3 kk=mix(vec3(.20,.25,.28),vec3(.80,.90,.95),sat(.30+.55*f1-.42*q));over(c,kk,d*1.25*mix(1.,.7,k)*smoothstep(1.,.80,k+.12*(f1-.5)));}}
 // white water thrown up, and what the wind takes of it
 if(x_steam>.01){float y0=Lv-.02-x_cz*.2,y=(u.y-y0)/(1.32*max(x_steam,.05)),x=u.x-x_cx;if(y>-.1&&y<1.15){float k=sat(y),w=.070+.035*k+.15*pow(k,3.)+.10*exp(-k*16.);float n=nz(vec3(x*11.,u.y*5.5-uT*7.,1.))*.6+nz(vec3(x*27.,u.y*12.-uT*10.,4.))*.4,m=nz(vec3(x*11.+.7,u.y*5.5-uT*7.+.8,1.))*.6+nz(vec3(x*27.+.8,u.y*12.-uT*10.+.6,4.))*.4;float q=abs(x+.05*(n-.5)*k)/w,v=mix(.45,1.,smoothstep(.55,.85,x_steam)); // a low one is one body, a high one tears
   float d=smoothstep(1.15,.35,q+(n-.5)*1.5*v*(.35+k)+max(k-.72,0.)*2.4);float l=sat(.60+(n-m)*2.2*v-.30*x/w);over(c,mix(cHor*.45+cSct*.35,cSun*.75+cHor*.45,l),d*.97*smoothstep(1.12,.72,y+.45*(n-.5))*smoothstep(-.02,.18,u.y-y0+.16*(n-.5))*smoothstep(.02,.25,x_steam));}}
 if(x_mist>.01){vec2 q=(u-vec2(x_mx,x_my))/vec2(x_ms,x_ms*x_mt);vec2 m=vap(q,3.,1.,mix(1.,x_mt,.75));m.x*=smoothstep(1.2,.35,length(q));over(c,mix(cHor*.60+.06,cSun*.5+cHor*.6,m.y),m.x*x_mist*.80);}
 if(x_cloud>.01){vec2 q=(u-vec2(x_clx,1.22))/vec2(1.05,.40);q.y*=q.y<0.?1.5:1.;vec2 m=vap(q*.98,9.,.12,.5);vec3 k=mix(vec3(.05,.065,.085),vec3(.42,.47,.52),m.y*m.y);if(x_bolt>.02){vec2 e=(u-vec2(path(1.1),1.1))*vec2(4.5,5.5);k+=vec3(.55,.65,1.)*x_bolt*exp(-dot(e,e))*1.6;}over(c,k,m.x*x_cloud);}
 if(x_bolt>.02){float y=u.y,e=abs(u.x-path(y)),k=smoothstep(1.25,1.1,y)*smoothstep(Lv-.08,Lv+.02,y)*min(x_bolt,1.4);over(c,vec3(.12,.15,.34),k*.6*exp(-e*9.));over(c,vec3(.80,.88,1.25)*1.8,k*(smoothstep(.016,.006,e)+.06*exp(-e*30.)));}
 c.rgb=max(c.rgb,0.)*mix(.3,1.,uW);
 if(uF<.985){float n=nz(vec3(u*7.,1.))*.7+nz(vec3(u*23.,4.))*.3;c*=smoothstep(n-.06,n+.06,uF*1.35-.15);}
 o=c;}
`;
  // What moves in the water and what flies off it: the shoal, bubbles, drops, plankton.
  const SPARKS = String.raw`mat3 view(){float a=x_yaw+uP.x*.2,b=x_pitch-uP.y*.1;float c=cos(a),s=sin(a),cb=cos(b),sb=sin(b);return mat3(c,s*sb,-s*cb, 0.,cb,sb, s,-c*sb,c*cb);}
out vec4 vC;out vec2 vQ;out float vK;
float sat1(float x){return clamp(x,0.,1.);}
void main(){
 mat3 V=view();vec2 xv=vec2(V[0].x,V[2].x),zv=vec2(-xv.y,xv.x);float Rd=.9*max(x_rad,.02),Lv=.22+x_level,Bt=-.87+x_foot;
 int I=gl_InstanceID;uint n=uint(I);vec2 q=vec2(float(gl_VertexID==1||gl_VertexID==2||gl_VertexID==4),float(gl_VertexID==2||gl_VertexID==4||gl_VertexID==5))*2.-1.;
 float a=h(n,1u),b=h(n,2u),c=h(n,3u),d=h(n,4u);vec3 p=vec3(0.),col=vec3(0.);vec2 ax=vec2(1.,0.),sz=vec2(0.);float al=0.,k=0.,vis=1.;float mn=.75/(uS*max(uSize,.1));
 bool wet=false;float day=1.-.75*sat1(x_night);
 if(I<170){k=0.;float on=sat1(x_shoal*170.-float(I));if(on>0.){ // the shoal: a turning ring of silver, that all changes its mind at once
   float g=a*TAU+t_fish*(.95+.1*b)+.35*sin(t_fish*.7+b*2.),R=(.22+.30*sqrt(c))*x_shr,y=(d-.5)*.46+.05*sin(t_fish*2.+a*9.);
   vec3 o=vec3(cos(g)*R,y*x_shr,sin(g)*R*.8),v=vec3(-sin(g),.10*cos(t_fish*2.+a*9.),cos(g)*.8);vec3 sc=vec3(xv*x_shx+zv*x_shz,x_shy).xzy;p=sc+o;float l=length(p.xz);p.xz*=min(1.,Rd*.90/max(l,.01));p.y=min(p.y,Lv-.10);
   vec3 vv=V*v;ax=normalize(vv.xy+vec2(1e-4,0.));float side=length(vv.xy)/max(length(vv),1e-3);sz=vec2(.036*max(side,.3),.0095)*(.8+.5*b);
   float ph=g-1.1+.5*sin(uT*.8),fl=pow(max(cos(ph),0.),14.)+.9*pow(max(sin(uT*1.9-R*7.-a*1.4),0.),24.);
   col=mix(vec3(.10,.30,.36),vec3(1.7,1.95,1.9),min(fl,1.))*on*day;wet=true;}}
 else if(I<240){k=1.;float f=float(I-170),on=sat1(x_bub*70.-f);if(on>0.){float s=.6+.9*b,cy=fract(t_pace*.28*s+a),g=c*TAU;vec2 r=mix(vec2(cos(g),sin(g))*sqrt(d)*.84*Rd,(xv*x_cx+zv*x_cz)+vec2(cos(g),sin(g))*(.05+.16*cy)*d,x_plume);
   float w=t_pace*9.*s+a*40.;p=vec3(r+.018*vec2(cos(w),sin(w)),0.).xzy;p.y=mix(Bt+.06,Lv-.02,cy);float R=(.007+.013*b*b)*(.6+.6*cy);sz=vec2(R*(1.+.22*sin(w*2.)),R*(1.-.22*sin(w*2.)));ax=normalize(vec2(1.,.4*cos(w)));col=vec3(.62,1.05,1.1)*on*day*smoothstep(0.,.08,cy)*smoothstep(1.,.96,cy);wet=true;}}
 else if(I<380){k=2.;float f=float(I-240),on=sat1(x_spray*140.-f);if(on>0.){float sp=.7+.6*b,cy=fract(t_spr*sp+a),T=cy*x_sl,g=(c-.5)*x_sw+x_sd,v=x_sv*(.45+.75*d);
   vec2 dr=vec2(sin(g),cos(g));p=xv.xyy*0.;float zz=(h(n,7u)-.5);vec2 s0=vec2(x_sx+(h(n,6u)-.5)*x_ss,x_sy);vec2 pos=s0+dr*v*T-vec2(0.,1.5)*T*T-uVel*vec2(.10,.05)*T;vec2 vel=dr*v-vec2(0.,3.)*T;
   p=vec3(xv*pos.x+zv*zz*x_ss*.8,pos.y).xzy;float R=(.006+.013*b*b*b+.004*c)*(1.-.5*cy)*on;ax=normalize(vel+vec2(1e-4,0.));sz=vec2(R*(1.+min(length(vel)*.6,3.)),R*.8);al=smoothstep(0.,.06,cy)*smoothstep(1.,.8,cy)*smoothstep(-1.28,-1.15,pos.y);col=mix(vec3(.55,.80,.90),vec3(1.05,1.12,1.15),b);col=mix(col,vec3(.95,.40,.30),sat1(x_red)*.6)*mix(1.,.55,sat1(x_night));}}
 else if(I<500){k=3.;float on=max(x_glow,.0),f=float(I-380);float g=a*TAU+.12*uT*(.5+d)*.0+t_sea*.05*(b-.3),R=sqrt(c)*.95*Rd;p=vec3(cos(g)*R,mix(Bt+.05,Lv-.03,d)+.03*sin(uT*.6+a*20.),sin(g)*R);
   float tw=pow(max(sin(uT*(1.2+b*1.6)+a*50.),0.),mix(3.,18.,b));float m=x_snow*.16*(1.-on);sz=vec2(.006+.009*b*tw*on);col=vec3(.12,.75,1.5)*on*tw*1.5+vec3(.45,.75,.8)*m*(.4+.6*b);wet=true;if(on+m<.01)sz*=0.;}
 if(wet){float l=length(p.xz);if(l>Rd*.96||p.y>Lv)sz*=0.;vec3 e=vec3(0.,0.,1.)*V;float qa=dot(e.xz,e.xz),qb=dot(p.xz,e.xz),s=(-qb+sqrt(max(qb*qb-qa*(l*l-Rd*Rd),0.)))/max(qa,1e-3);float y=p.y+e.y*s;
  vis=mix(.10,1.,smoothstep(Lv+.10,Lv-.08,y));col*=vis*exp(-(max(Lv-p.y,0.)*vec3(1.1,.5,.3)+s*vec3(.9,.42,.3)));if(x_part>.005){float e2=dot(p.xz,xv);p.xz+=xv*sign(e2)*x_part;}if(x_flare>.4||x_rad<.3)sz*=0.;}
 col*=uW*uF;if(max(sz.x,sz.y)<1e-5||al+max(col.r,max(col.g,col.b))<.004){gl_Position=vec4(2.,2.,0.,1.);vC=vec4(0.);vQ=vec2(0.);vK=0.;return;}
 float gr=max(1.,mn*1.15/max(min(sz.x,sz.y),1e-5));if(gr>1.){sz=max(sz,vec2(mn*1.15));col/=sqrt(gr);al/=sqrt(gr);}
 vec3 c3=V*p;if(!wet&&abs(x_sway)>.005){float y=max(p.y-Bt,0.);c3.x+=x_sway*y*y*.5*0.;}
 c3.xy+=ax*q.x*sz.x+vec2(-ax.y,ax.x)*q.y*sz.y;gl_Position=proj(c3);vC=vec4(col,al*uF);vQ=q;vK=k;}
`;
  const SPARK = String.raw`
in vec4 vC;in vec2 vQ;in float vK;out vec4 o;
void main(){vec2 q=vQ;float r=dot(q,q);
 if(vK<.5){float x=q.x*.5+.5;float w=.95*sqrt(max(x*(1.-x),0.))*2.*smoothstep(0.,.35,x)+.75*smoothstep(.22,.0,x)*(1.-x);float m=smoothstep(w,w-.45,abs(q.y));o=vec4(vC.rgb*m*(.55+.75*smoothstep(-.2,.7,q.y)),0.);}
 else if(vK<1.5){float m=smoothstep(1.,.8,r),e=smoothstep(.35,.85,r);float s=smoothstep(.35,.0,length(q-vec2(-.35,.4)));o=vec4(vC.rgb*m*(.12+.75*e+1.3*s),0.);}
 else if(vK<2.5){float m=smoothstep(1.,.55,r);float s=smoothstep(.6,.0,length(q-vec2(.1,.35)));o=vec4(vC.rgb*(.55+.55*q.y*.6+.9*s),1.)*m*vC.a;}
 else o=vec4(vC.rgb*exp(-r*3.)*smoothstep(1.,.7,r),0.);}
`;

  // Every stage gets what the water does by itself: it lags behind when the sea is carried, and sloshes back and forth when it stops.
  const carried = (fn) => (...a) => { const b = a[a.length - 1]; const s = fn(...a), hit = clamp(b.impact * 14, 0, 1) * (1 - clamp(b.speed, 0, 1)); return { ...s, ring: (s.ring || 0) + 2.2 * hit, froth: Math.max(s.froth || 0, hit), slosh: (s.slosh || 0) - clamp(b.vx * 0.12, -0.42, 0.42) * (1 - (s.round || 0) * 0.85), tall: (s.tall || 1) * (1 + clamp(Math.abs(b.vy) * 0.03, 0, 0.12)) }; };
  const hold = (t, start, up, down, end) => smooth(start, up, t) * (1 - smooth(down, end, t)); // up, stay, and down again
  const way = (b) => (b.facing ? clamp(b.facing * 2.5, -1, 1) : 1); // the way it goes; it turns round through nothing, never at a blow
  const pace = (b, full) => clamp(b.speed / full, 0, 1.2);
  const row = (t) => { const c = (t * 1.25) % 9, n = Math.floor(c); return c < 8 ? -0.75 + 0.2094 * (n + smooth(0.5, 1, c - n) * (n < 7 ? 1 : 0)) : 0.716 - 1.466 * smooth(8, 9, c); }; // from line to line, and back to the first
  const breathe = (t) => 0.018 * wave(t, 0.13);

  // The whale goes to and fro, always turning toward you.
  const swim = (t, period, r, y, z) => { const c = (t / period) % 1, turn = c < 0.5 ? smooth(0.4, 0.5, c) : 1 - smooth(0.9, 1, c); return { wx: -r * Math.cos(c * TAU), wy: y + 0.05 * wave(t, 0.09), wz: -z * Math.cos(c * TAU * 2) + 0.05, wyaw: Math.PI * turn, wpitch: 0.12 * wave(t, 0.09, 0.2), wroll: 0.3 * Math.sin(turn * Math.PI), beat: 0.8 }; };
  const poke = (t, s) => { const k = hump(t, 0, 0.13, 0.75); return { cx: s * 0.56, cz: 0.15, crown: 0.62 * hump(t, 0, 0.16, 0.75), cr: 0.10 + 0.24 * smooth(0, 0.7, t), ring: 1.5 * hump(t, 0, 0.16, 1.4), froth: hump(t, 0, 0.15, 1.45), slosh: -s * 0.42 * hump(t, 0, 0.12, 0.35), spray: hump(t, 0, 0.1, 0.8), sx: s * 0.6, sy: 0.3, ss: 0.25, sd: s * 0.55, sv: 1.7, sw: 1.7, x: -s * 0.13 * k, tilt: -s * 5 * k, moon: 0.1, shx: -s * 0.55, fish: 0.7 + 3 * k, yaw: 0.5, gazeX: s, track: 0, wander: 0 }; };
  const MINI = { x: -0.34, size: 0.84, ground: 0 };

  const def = {
    id: "tide",
    name: "Tide",
    collection: "The Elements",
    description: "A round column cut out of the open sea, with no glass around it. The light, the shoal and the whale are still in it, and the water rises toward your cursor as if you were its moon.",
    color: "#5fcfe0",
    bloom: 0.42,
    exposure: 1.35,
    pool: [0.42, 0.9, 1.35],
    feel: { lean: 5, squash: 0.3 },
    channels: {
      yaw: { rest: 0.5, hz: 1.4 }, pitch: { rest: 0.44, hz: 1.4 }, // how it is turned, and from how high it is seen
      rad: { rest: 1, hz: 2, damping: 0.6 }, level: { rest: 0, hz: 1.6, damping: 0.5 }, foot: { rest: 0, hz: 1.8, damping: 0.8 },
      round: { rest: 0, hz: 2.4, damping: 0.8 }, jelly: { rest: 0, hz: 1, damping: 1 }, steam: { rest: 0, hz: 3, damping: 1 }, waist: { rest: 0, hz: 2, damping: 0.5 }, flare: { rest: 0, hz: 2, damping: 0.6 }, sway: { rest: 0, hz: 1.7, damping: 0.35 }, hung: { rest: 0, hz: 4 },
      slosh: { rest: 0, hz: 1.15, damping: 0.16 }, // the tilt of the whole surface: water in a bowl
      wind: { rest: 0.6, hz: 0.6 }, swell: { rest: 1, hz: 1.2 }, chop: { rest: 0.35, hz: 1.2 }, foam: { rest: 0, hz: 1.2 }, sea: { rest: 1, hz: 1.4, flow: true },
      moon: { rest: 0.42, hz: 1.2, damping: 0.5 }, // the tide it raises toward you
      vortex: { rest: 0, hz: 1.2, damping: 0.8 }, spin: { rest: 0.4, hz: 1.2, flow: true },
      part: { rest: 0, hz: 2.2, damping: 0.6 }, ring: { rest: 0, hz: 3, damping: 0.8 }, dome: { rest: 0, hz: 3, damping: 0.6 },
      stand: { rest: 0, hz: 1.4 }, bore: { rest: 0, hz: 2 }, broom: { rest: 0, hz: 2, damping: 1 }, roll: { rest: 0, hz: 3, damping: 1, flow: true }, rch: { rest: 0, hz: 2.6, damping: 0.6 }, tgx: { rest: 0, hz: 5, damping: 1 }, tgy: { rest: 0, hz: 5, damping: 1 }, way: { rest: 0, hz: 4, damping: 1 }, drip: { rest: 0, hz: 2 },
      curl: { rest: 0, hz: 1.8, damping: 0.7 }, jet: { rest: 0, hz: 3.4, damping: 0.7 }, spout: { rest: 0, hz: 1.3, damping: 0.8 }, crown: { rest: 0, hz: 4, damping: 0.8 }, cr: { rest: 0.2, hz: 4, damping: 1 }, cx: { rest: 0, hz: 6, damping: 1 }, cz: { rest: 0, hz: 6, damping: 1 },
      froth: { rest: 0, hz: 1.6, damping: 1 }, rim: { rest: 0, hz: 2.4 }, globes: { rest: 0, hz: 1.6, damping: 1 }, arc: { rest: 0.6, hz: 2 }, jug: { rest: 1, hz: 2, flow: true },
      chain: { rest: 0, hz: 2.2, damping: 0.8 }, leak: { rest: 0, hz: 2, damping: 1 }, pour: { rest: 0, hz: 1.6, damping: 1 }, pa: { rest: 0, hz: 2 },
      whale: { rest: 0, hz: 1.6, damping: 1 }, wx: { rest: 0, hz: 4, damping: 1 }, wy: { rest: -0.6, hz: 4, damping: 1 }, wz: { rest: 0, hz: 3, damping: 1 }, wyaw: { rest: 0, hz: 2, damping: 1 }, wpitch: { rest: 0, hz: 3.5, damping: 1 }, wroll: { rest: 0, hz: 2.5, damping: 1 }, wfin: { rest: -0.35, hz: 3, damping: 0.8 }, wb: { rest: 1, hz: 2 }, wbend: { rest: 0, hz: 3 },
      berg: { rest: 0, hz: 1.4, damping: 0.55 }, bs: { rest: 1, hz: 2 },
      sun: { rest: 1, hz: 1.2 }, night: { rest: 0, hz: 0.9, damping: 1 }, dusk: { rest: 0, hz: 0.9, damping: 1 }, storm: { rest: 0, hz: 1.3, damping: 1 }, red: { rest: 0, hz: 1.4, damping: 1 }, clear: { rest: 0, hz: 1.2, damping: 1 },
      bed: { rest: 0, hz: 1.2, damping: 1 }, dune: { rest: 0, hz: 1.2, damping: 1 }, scan: { rest: -2, hz: 5, damping: 1 },
      glow: { rest: 0, hz: 1.4, damping: 1 }, gyre: { rest: 0, hz: 1.4, damping: 1 }, two: { rest: 0, hz: 1.4, damping: 1 },
      mist: { rest: 0, hz: 2, damping: 1 }, mx: { rest: 0, hz: 4, damping: 1 }, my: { rest: 0.6, hz: 4, damping: 1 }, ms: { rest: 0.5, hz: 2.5, damping: 1 }, mt: { rest: 1, hz: 2 },
      cloud: { rest: 0, hz: 1.4, damping: 1 }, clx: { rest: 0, hz: 1.5 }, bolt: { rest: 0, hz: 9, damping: 1 }, bow: { rest: 0, hz: 1.2, damping: 1 },
      shoal: { rest: 0.55, hz: 1, damping: 1 }, shx: { rest: 0, hz: 0.7, damping: 0.8 }, shy: { rest: -0.35, hz: 0.7, damping: 0.8 }, shz: { rest: 0.1, hz: 0.7 }, shr: { rest: 1, hz: 1.2 }, fish: { rest: 0.7, hz: 1.2, flow: true },
      bub: { rest: 0.35, hz: 1.2, damping: 1 }, plume: { rest: 0, hz: 1.5, damping: 1 }, snow: { rest: 1, hz: 1.2 }, pace: { rest: 1, hz: 1.4, flow: true }, rr: { rest: 1, hz: 1.4, flow: true }, beat: { rest: 1, hz: 1.4, flow: true }, spr: { rest: 1, hz: 1.4, flow: true }, strike: { rest: 0, hz: 3, flow: true },
      spray: { rest: 0, hz: 3, damping: 1 }, sx: { rest: 0, hz: 6, damping: 1 }, sy: { rest: 0.3, hz: 6, damping: 1 }, ss: { rest: 0.3, hz: 4, damping: 1 }, sv: { rest: 1.4, hz: 4, damping: 1 }, sw: { rest: 1.6, hz: 4, damping: 1 }, sd: { rest: 0, hz: 4, damping: 1 }, sl: { rest: 1, hz: 4, damping: 1 },
    },
    layers: [{ kind: "field", fragment: seaOf(false) }, { kind: "field", fragment: seaOf(true) }, { kind: "field", fragment: ["bore", "broom", "drip", "stand", "vortex"].map((k) => "#define x_" + k + " 0.\n").join("") + LIFE }, { kind: "tiles", count: 500, corners: 6, vertex: SPARKS, fragment: SPARK }, { kind: "field", fragment: AIR }],
    still: { flourish: 1.95, survey: 3.2, settle: 3.4, double: 0.7, "poke-left": 0.24, "poke-right": 0.24, annoyed: 1.1, wave: 0.9, yawn: 1.5, collapse: 0.5, wake: 0.72, jump: 0.42, notification: 0.9, "mini-enter": 0.45, "mini-enter-sleep": 0.8, "mini-alert": 2.4, sweep: 1.5 },

    look: (x, y, t) => ({ rch: 1 + 0.04 * wave(t, 0.5), tgx: x, tgy: y, size: 0.92, rad: 0.84, moon: 0.6, slosh: x * 0.16, sway: x * 0.16, yaw: 0.5 - x * 0.35, pitch: 0.42 - y * 0.08, level: -0.12 - Math.max(y, 0) * 0.1, foot: 0.06, shx: x * 0.55, shy: -0.32 + y * 0.18, shz: -y * 0.3, shr: 0.7, fish: 1.1, swell: 0.7 }),

    stages: {
      idle: (t) => ({ ...swim(t, 34, 0.42, -0.42, 0.2), whale: 0.62, y: breathe(t), moon: 0.42 + 0.1 * wave(t, 0.07), swell: 1 + 0.12 * wave(t, 0.05), shx: 0.35 * wave(t, 0.045), shy: -0.3 + 0.12 * wave(t, 0.06, 0.3) }),
      // The whale: it gathers speed under water, leaps clear, turns over in the air, falls on its side; then it comes up to breathe.
      flourish: (t) => {
        const s = clamp((t - 1.0) / 1.75, 0, 1), up = smooth(0.4, 1.05, t), back = smooth(2.65, 3.2, t), again = hold(t, 3.7, 4.3, 5, 5.8);
        return { whale: 1.3, wx: -0.42 + 0.66 * s - 0.35 * smooth(3.3, 4.2, t), wy: -0.66 + 0.2 * up + 1.5 * 4 * s * (1 - s) - 0.12 * back + 0.66 * again, wz: 0.05, wyaw: 0.35 - 0.5 * s + 0.2 * back, wpitch: 0.15 + 1.0 * up - 0.95 * smooth(1.45, 2.65, t) - 0.35 * hump(t, 2.6, 3, 3.9), wroll: 2.6 * smooth(1.25, 2.6, t) * (1 - smooth(3.1, 3.8, t)), wfin: -0.3 + 1.0 * hump(t, 1.2, 1.9, 2.8), beat: 1.6 + 1.2 * hump(t, 0.2, 0.8, 1.6), wbend: 0.4 * hump(t, 1.2, 1.9, 2.7) - 0.5 * hump(t, 4.6, 5.2, 5.9),
          crown: 0.42 * hump(t, 1.05, 1.3, 1.9) + 0.95 * hump(t, 2.5, 2.85, 3.6), cx: t < 2.1 ? -0.32 : 0.22, cr: t < 2.1 ? 0.14 + 0.2 * smooth(1.1, 1.9, t) : 0.2 + 0.36 * smooth(2.45, 3.4, t), froth: hump(t, 1, 1.4, 2.4) + 1.15 * hump(t, 2.45, 2.8, 5.8), ring: 1.2 * hump(t, 2.5, 2.9, 5.5), spray: 0.6 * hump(t, 1, 1.3, 2.3) + hump(t, 2.4, 2.7, 3.7), sx: t < 2.1 ? -0.3 : 0.22, sy: 0.35, ss: 0.55, sw: 2.2, sv: 2,
          mist: 0.8 * hump(t, 4.25, 4.6, 5.6), mx: 0.05 + 0.12 * smooth(4.2, 5.6, t), my: 0.52 + 0.3 * smooth(4.2, 4.9, t), ms: 0.14 + 0.2 * smooth(4.2, 5.4, t), mt: 1.5,
          size: 0.84, y: -0.12 * ease(t, 1), moon: 0.1, swell: 0.8, shoal: 0.35, shy: -0.6, yaw: 0.2, pitch: 0.36, track: 0, wander: 0 };
      },
      survey: (t) => { const k = hold(t, 0.4, 1.7, 5, 6.2); return { whale: 1.6, wx: -0.16, wy: -0.95 + 1.2 * k, wz: 0.15, wpitch: 0.35 + 0.65 * k, wroll: -0.75 - 0.3 * wave(t, 0.2), wyaw: -0.5 + 1.0 * smooth(1.5, 5, t), wfin: 0.45 + 0.3 * wave(t, 0.4), beat: 0.7, ring: 0.45 * hold(t, 0.9, 1.6, 4.6, 6), froth: 0.5 * hold(t, 1, 1.7, 4.4, 5.8), cr: 0.16, pitch: 0.44 - 0.3 * k, swell: 0.6, moon: 0, size: 0.94, y: -0.05 * k, shy: -0.6, track: 0, wander: 0 }; },
      settle: (t) => { const k = hold(t, 0, 2.4, 4.1, 6.3); return { level: -0.66 * k + 0.12 * hump(t, 5.8, 6.4, 7), bed: 1.2 * hold(t, 0, 0.8, 6, 7), dune: hold(t, 0, 1.2, 6, 7), clear: 0.9 * k, foam: 0.35 * hump(t, 4, 5, 6.6) + 0.15 * k, swell: 0.7, moon: 0.1, shoal: 0.3, shr: 0.5, shy: -0.55, pitch: 0.56, bub: 0, track: 0.1, wander: 0.1 }; },
      roam: (t, b) => ({ jelly: 1, rad: 0.94 + 0.06 * wave(t, 0.48), level: -0.06 + 0.05 * wave(t, 0.48, 0.35), y: 0.05 + 0.05 * wave(t, 0.48, 0.2), pitch: 0.24, dusk: 0.18, sway: -b.facing * 0.1, swell: 0.6, moon: 0.3, shoal: 0, bub: 0.3, sun: 0.8, gazeX: b.facing * 0.8, track: 0, wander: 0 }),

      think: (t) => ({ think: 0.6, gyre: 1, spin: 1, pitch: 0.76, foot: 0.14, level: -0.1, rad: 1.02, swell: 0.4, chop: 0.8, moon: 0.1, shoal: 0, bub: 0, yaw: 0.4 + 0.1 * wave(t, 0.1), y: 0.1 + breathe(t), track: 0.1, wander: 0.2 }),
      "work-1": (t) => ({ size: 0.97, drip: 1, pace: 1.15, swell: 0.1, chop: 0.1, moon: 0, pitch: 0.4, clear: 0.35, level: -0.1, fish: 1, y: breathe(t), track: 0.1, wander: 0.2 }),
      "work-2": (t) => ({ stand: 1.2, swell: 0.25, moon: 0, pace: 1.25, pitch: 0.5, spray: 0.4, sx: 0, sy: 0.45, ss: 1.2, sw: 0.5, sv: 1.2, sl: 0.8, bub: 0.8, fish: 1.4, level: -0.08, track: 0, wander: 0.1 }),
      "work-3": (t) => ({ spout: 1, cloud: 0.8, storm: 0.45, swell: 1.5, chop: 0.8, foam: 0.05, vortex: 0.22, spin: 2.4, moon: 0, level: -0.22, spray: 1, sx: 0, sy: 0.05, ss: 0.5, sw: 2.6, sv: 1.3, spr: 1.5, mist: 0.85, mx: 0, my: 0.12, ms: 0.42, mt: 0.42, froth: 0.9, cr: 0.3, ring: 0.6, pitch: 0.34, foot: 0.06, y: -0.01, shoal: 0.7, fish: 2.4, bub: 1, sea: 1.6, yaw: 0.5 + 0.1 * wave(t, 0.2), track: 0, wander: 0 }),
      juggle: (t) => ({ size: 0.96, globes: 3, arc: 0.9, jug: 1.1, swell: 0.5, moon: 0, level: -0.22, spray: 0.3, sx: 0, sy: 0.1, ss: 1, sv: 1, fish: 1.2, pitch: 0.4, track: 0, wander: 0.2 }),
      "juggle-2": (t) => ({ size: 0.96, globes: 5, arc: 1.12, jug: 1, jet: 0.55 + 0.1 * wave(t, 1.1), steam: 0.44 + 0.1 * wave(t, 1.1), swell: 0.9, chop: 0.7, moon: 0, level: -0.3, spray: 0.8, sx: 0, sy: 0.2, ss: 0.9, sv: 1.6, sw: 1.8, bub: 1, fish: 2, pitch: 0.38, froth: 0.5, cr: 0.3, track: 0, wander: 0 }),

      error: (t) => ({ size: 0.95, alarm: 0.5, red: 1, storm: 0.35, swell: 2.5, chop: 1, foam: 0.12, sea: 1.35, moon: 0, slosh: -0.34 + 0.1 * wave(t, 0.55), tilt: 9 + 2 * wave(t, 0.55, 0.2), pour: 1, pa: 0.95, level: -0.14, foot: 0.22, shoal: 0, bub: 0.1, snow: 0, sun: 0.5, whale: 0, spray: 0.4, sx: 0.6, sy: 0.1, ss: 0.5, sd: 0.6, light: 0.95, y: -0.02, track: 0.1, wander: 0 }),
      attention: (t) => { const c = t % 4.7, k = hold(c, 0.15, 1, 3.1, 4.2); return { whale: 1.3, wx: 0, wz: 0.05, wy: -0.62 + 0.62 * k, wyaw: -1.3, wpitch: -0.35 - 0.95 * k, wroll: 0, wb: 0.25, wbend: 0.5 * hump(c, 0.4, 1.4, 4), beat: 1, bow: ease(t, 0.8), clear: 0.6, sun: 1.6, moon: 0, swell: 0.55, level: -0.18, froth: 1.05 * hold(c, 0.4, 1, 3.6, 5), cr: 0.2, ring: 0.7 * hold(c, 0.5, 1, 3.6, 5), spray: 0.55 * hold(c, 0.4, 0.9, 1.9, 2.8), sx: 0, sy: 0.55, ss: 0.6, sv: 0.4, sw: 2.6, sl: 0.9, pitch: 0.32, y: -0.06 + 0.04 * k, size: 0.96, shoal: 1, fish: 1.2, track: 0, wander: 0 }; },
      notification: (t) => { const c = t % 2.1, up = hump(c, 0.42, 0.72, 1.7); return { dome: 1.05 * hump(c, 0, 0.36, 0.62), jet: 0.92 * up, steam: 0.95 * up, mist: 0.6 * hump(c, 0.55, 0.95, 2.05), mx: 0.06, my: 0.62 + 0.5 * smooth(0.4, 0.9, c), ms: 0.24 + 0.16 * smooth(0.5, 1.7, c), mt: 1.35, ring: 0.9 * hump(c, 0.4, 0.7, 2.1), froth: 0.8 * hump(c, 0.4, 0.8, 2.1), cr: 0.16 + 0.25 * smooth(0.5, 1.9, c), spray: hump(c, 0.4, 0.7, 1.7), sx: 0, sy: 0.75, ss: 0.12, sv: 1.1, sw: 1.8, level: -0.28, swell: 0.4, clear: 0.7, moon: 0, bub: 1, plume: 1, pitch: 0.36, size: 0.98 + 0.03 * up, provoke: 0.2, track: 0.4, wander: 0 }; },
      sweep: (t) => ({ broom: 1, roll: 0.36, swell: 0.25, moon: 0, level: -0.12, yaw: 0.1, pitch: 0.5, foot: 0.07, track: 0, wander: 0 }),
      carry: (t) => ({ berg: 1, bs: 0.98, swell: 0.4, clear: 0.55, moon: 0.05, level: -0.12, tilt: 3 * wave(t, 0.22), slosh: 0.05 * wave(t, 0.22), pitch: 0.34, shoal: 0.25, shr: 1.3, shy: -0.7, y: -0.06 + breathe(t), track: 0.05, wander: 0.1 }),

      yawn: (t) => ({ vortex: 0.95 * hold(t, 0.1, 1.2, 1.9, 2.8), spin: 0.4 + 3 * hump(t, 0, 1.2, 2.8), swell: 0.5, moon: 0, dusk: ease(t, 2.6), rad: 1 + 0.05 * hump(t, 0.2, 1.3, 2.7), pitch: 0.44 + 0.3 * hump(t, 0.1, 1.2, 2.8), shoal: 0.4, fish: 1.4, level: 0.06 * hump(t, 0.2, 1.2, 2.6), light: 1 - 0.1 * ease(t, 2.8), track: 0, wander: 0 }),
      doze: (t) => ({ dusk: 1, swell: 0.38 + 0.08 * wave(t, 0.08), sea: 0.55, moon: 0.05, level: -0.2, slosh: 0.05 * wave(t, 0.1), tilt: 2 * wave(t, 0.1), mist: 0.62, mx: 0.1 * wave(t, 0.05), my: 0.26, ms: 0.95, mt: 0.22, shoal: 0.2, fish: 0.4, sun: 0.7, y: 0.02, rate: 0.75, track: 0.1, wander: 0 }),
      collapse: (t) => ({ level: -0.62 * ease(t, 0.5) + 0.1 * hump(t, 0.6, 0.95, 1.5), foot: 0.12 * hump(t, 0.05, 0.42, 1.4), y: 0.08 * hump(t, 0.05, 0.42, 1.4), flare: 0.38 * hump(t, 0.05, 0.42, 1.4), rad: 1 + 0.08 * hump(t, 0.1, 0.45, 1.3), crown: 0.5 * hump(t, 0.2, 0.45, 1.0), cr: 0.25 + 0.5 * smooth(0.2, 0.9, t), froth: 0.9 * hump(t, 0.2, 0.5, 1.6), spray: hump(t, 0.15, 0.4, 1), sx: 0, sy: -0.2, ss: 1.2, sv: 1.2, sw: 2.4, ring: 0.9 * hump(t, 0.3, 0.6, 1.5), swell: 0.5, moon: 0, dusk: 1 - ease(t, 1.4), night: ease(t, 1.3), shoal: 0.15, shy: -0.6, track: 0, wander: 0 }),
      sleep: (t) => ({ night: 1, level: -0.55 + 0.02 * wave(t, 0.1), swell: 0.24, chop: 0.35, sea: 0.45, moon: 0, pitch: 0.5, sun: 0.7, glow: 0.1, shoal: 0.12, shr: 0.6, shy: -0.6, fish: 0.3, bub: 0.08, light: 0.9 + 0.08 * wave(t, 0.1), rate: 0.7, track: 0, wander: 0 }),
      wake: (t) => ({ level: -0.55 * (1 - ease(t, 0.6)) + 0.16 * hump(t, 0.4, 0.75, 1.4), night: 1 - ease(t, 0.7), dusk: 0.8 * hump(t, 0.2, 0.6, 1.6), dome: 0.75 * hump(t, 0.25, 0.65, 1.3), rad: 1 - 0.12 * hump(t, 0.2, 0.6, 1.3), ring: 0.8 * hump(t, 0.7, 1, 1.7), spray: 0.5 * hump(t, 0.5, 0.75, 1.3), sy: 0.5, bub: 1, shy: -0.35, fish: 1.4, sun: 1 + 0.6 * hump(t, 0.3, 0.8, 1.6), track: 0.4 }),

      drag: (t, b) => ({ size: 0.97, round: 0.12, hung: 1, sway: clamp(-b.vx * 0.16, -0.6, 0.6), rad: 0.84, flare: -1.05, waist: 0.1, foot: -0.02, level: 0.12, leak: 4, pace: 1.3, y: 0.24, swell: 1.4, foam: 0.05, moon: 0.1, tilt: clamp(b.vx * 1.5, -10, 10), spray: 0.4, sx: clamp(-b.vx * 0.2, -0.7, 0.7), sy: 0.45, ss: 0.5, sv: 0.9, bub: 1, track: 0, wander: 0, ground: 0 }),
      "poke-left": (t) => poke(t, -1),
      "poke-right": (t) => poke(t, 1),
      annoyed: (t) => { const k = 1 - smooth(1.7, 2.2, t), f = Math.max(beat(Math.max(t - 0.35, 0), 9, 40) * (t > 0.35 ? 1 : 0), t > 1.05 ? beat(t - 1.05, 9, 34) : 0); return { alarm: 0.35 * k, storm: k, cloud: k, bolt: 1.5 * f, strike: 2, swell: 1 + 1.7 * k, chop: 0.35 + 0.6 * k, foam: 0.16 * k, sea: 1 + 0.7 * k, moon: 0.42 * (1 - k), level: -0.3 * k, spray: k, sx: 0, sy: 1.05, ss: 1.5, sd: 3.0, sv: 1.5, sw: 0.1, sl: 0.75, spr: 1.6, foot: 0.06 * k, shoal: 0.55 - 0.4 * k, x: 0.012 * wave(t, 8) * k * f, track: 0.3, wander: 0 }; },
      double: (t) => ({ part: 0.44 * hold(t, 0, 0.35, 0.85, 1.15), rad: 1 - 0.2 * hold(t, 0, 0.35, 0.9, 1.3), jet: 0.95 * hump(t, 1.1, 1.32, 1.85), steam: 0.95 * hump(t, 1.1, 1.32, 1.85), bed: hump(t, 0, 0.3, 1.5), crown: 0.45 * hump(t, 1.1, 1.3, 1.8), cr: 0.15 + 0.3 * smooth(1.1, 1.7, t), froth: 0.9 * hump(t, 1, 1.25, 1.9), ring: 0.8 * hump(t, 1.1, 1.35, 1.9), spray: hump(t, 1, 1.25, 1.8), sy: 0.5, ss: 0.3, sv: 1.7, sw: 1.6, yaw: 0.25, pitch: 0.36, moon: 0.42 * smooth(1.4, 1.9, t), clear: 0.5 * hump(t, 0, 0.5, 1.6), level: -0.1 * hump(t, 0, 0.5, 1.6), track: 0, wander: 0 }),

      walk: (t, b) => ({ bore: 1, roll: 0.4 * b.speed, way: way(b), level: -0.2, sway: b.facing * (0.06 + 0.07 * pace(b, 1.85)), sea: 0.9 + 0.5 * pace(b, 1.85), rad: 0.98, swell: 0.45, moon: 0, yaw: 0.15, pitch: 0.36, spray: 0.4, sx: b.facing * 0.4, sy: 0.2, ss: 0.3, sd: -b.facing * 0.7, sv: 0.9, shx: b.facing * 0.3, fish: 1.3, foot: 0.1, y: -0.07, track: 0, wander: 0 }),
      run: (t, b) => ({ curl: 0.9 + 0.1 * pace(b, 3.2) + 0.05 * wave(b.travelled, 0.3), way: way(b), level: -0.5 + 0.03 * wave(b.travelled, 0.3, 0.3), foot: 0.12, swell: 0.4, moon: 0, slosh: 0.25 * b.facing, yaw: 0.05, pitch: 0.2, froth: 0.7, cx: b.facing * 0.55, cr: 0.35, spray: 1, sx: b.facing * 0.2, sy: 0.6, ss: 0.4, sd: -b.facing * 1.1, sv: 1.6, sw: 0.9, spr: 1.5, mist: 0.18, mx: -b.facing * 0.35, my: 0.45, ms: 0.45, mt: 0.6, y: -0.08, sea: 1 + 0.6 * pace(b, 3.2), shoal: 0.3, bub: 1, track: 0, wander: 0 }),
      // It throws itself up as a jet with its crown of drops, gathers at the top into a trembling ball, and opens downward as it falls.
      jump: (t, b) => { const v = clamp(b.vy / 4.5, -1, 1), up = smooth(0.12, 0.75, v), down = smooth(0.12, 0.8, -v), top = 1 - up - down, w = wave(t, 2.6, 0.1); return { y: 0.14 * down, round: 0.15 + 0.85 * top + 0.3 * down, crown: 0.58 * up, cr: 0.32, leak: 3 * up, chain: 3 * down, rad: 0.5 * up + (0.7 + 0.02 * w) * top + 0.86 * down, wide: 1 + 0.08 * down, tall: 1 + 0.12 * up - 0.1 * down + 0.05 * w * top, flare: -0.75 * up - 0.2 * top + 0.35 * down, waist: 0.15 * up, foot: -0.05 * up + 0.1 * top + 0.36 * down, level: 0.24 * up + (-0.02 - 0.02 * w) * top - 0.16 * down, dome: 0.5 * down, tilt: clamp(b.vx * v * 6, -15, 15), pace: 1.9, swell: 0.4 + 0.3 * up, moon: 0, spray: 0.9 * up + 0.9 * down, sx: 0, sy: up > 0.5 ? 0.9 : 0.3, ss: 0.4, sv: 1.2, sw: 2.4, sun: 1 + 0.9 * top, clear: 0.6 * top, shoal: 1, shr: 0.55, shy: -0.3, shz: 0.3, fish: 1.6, pitch: 0.36 - 0.12 * up + 0.05 * down, bub: 1, track: 0, wander: 0, ground: 0 }; },
      fall: (t) => ({ round: 0.7, rad: 0.5, flare: -0.6, waist: 0.25, foot: 0.08, level: -0.42, chain: 3, dome: 1.7 + 0.12 * wave(t, 1.3), swell: 0.7, moon: 0, spray: 0.9, sx: 0, sy: 0.4, ss: 0.5, sd: 0, sv: 2, sw: 0.6, y: -0.1, tilt: 4 * wave(t, 0.8), bub: 0.5, shoal: 0.15, shr: 0.5, track: 0, wander: 0, ground: 0 }),
      wave: (t) => { const k = hold(t, 0, 0.4, 1.65, 2.15), w = Math.sin(t * TAU * 1.2) * smooth(0.25, 0.5, t); return { whale: 1.62, wx: -0.02, wz: 0.12, wy: -0.75 + 0.92 * k, wroll: -1.35 - 0.42 * w * k, wfin: 0.05 + 0.25 * w, wyaw: 0.1, wpitch: 0.05, wb: 0.2, froth: 0.7 * k, cr: 0.3, ring: 0.5 * k, spray: 0.35 * k, sy: 0.9, ss: 0.5, sv: 0.5, sw: 3, level: -0.2 * k, swell: 0.5, moon: 0, pitch: 0.36, yaw: 0.2, shoal: 0.2, y: -0.05 * k, track: 0, wander: 0 }; },
      perch: (t) => ({ pour: 1, pa: 0.15 + 0.15 * wave(t, 0.07), foot: 0.17, level: 0.02, swell: 0.7, clear: 0.45, moon: 0.2, pitch: 0.48, mist: 0.3, mx: 0.1, my: -1.22, ms: 0.6, mt: 0.26, y: 0, shoal: 0.5, shy: -0.2, shr: 0.8, bub: 0.2, track: 0.3, wander: 0.7 }),

      "mini-idle": (t) => ({ ...MINI, y: breathe(t), moon: 0.75, gazeX: -0.85, slosh: -0.08, shx: -0.4, track: 0.4, wander: 0.2 }),
      "mini-enter": (t) => ({ ...MINI, x: 0.55 - 0.9 * ease(t, 0.7), curl: 0.95 * hump(t, 0, 0.35, 1.2), way: -1, level: -0.35 * hump(t, 0, 0.3, 1.2), slosh: -0.2 * hump(t, 0, 0.4, 1), froth: 0.7 * hump(t, 0.3, 0.7, 1.6), cx: -0.4, cr: 0.4, spray: hump(t, 0.1, 0.4, 1.2), sx: -0.5, sy: 0.3, sd: -0.8, yaw: 0.1, pitch: 0.3, gazeX: -0.8, moon: 0.6 * smooth(1, 1.6, t), track: 0, wander: 0 }),
      "mini-enter-sleep": (t) => ({ ...MINI, x: 0.55 - 0.85 * ease(t, 1.3), level: -0.5, bore: 0.5 * (1 - ease(t, 1.7)), way: -1, roll: 0.6, swell: 0.3, night: ease(t, 1.6), dusk: 0.6 * (1 - ease(t, 1.6)), moon: 0, pitch: 0.5, shoal: 0.1, y: -0.1, track: 0, wander: 0 }),
      "mini-crabwalk": (t, b) => ({ ...MINI, bore: 1, roll: 0.35 + 0.35 * b.speed, way: -1, level: -0.3, sway: -0.1, swell: 0.5, moon: 0, yaw: 0.15, pitch: 0.36, spray: 0.5, sx: -0.45, sy: 0.2, sd: 0.7, shx: -0.4, track: 0, wander: 0 }),
      "mini-peek": (t) => { const k = ease(t, 0.7); return { ...MINI, x: -0.46, whale: 1.25, wx: 0.06, wz: 0.2, wy: -0.8 + 0.96 * k, wpitch: 1.0, wyaw: Math.PI, wroll: 0.8 + 0.2 * wave(t, 0.14), wfin: 0.4 + 0.25 * wave(t, 0.4), wbend: 0, froth: 0.55, cx: -0.22, cz: 0.2, cr: 0.16, ring: 0.5, pitch: 0.2, swell: 0.5, moon: 0, level: -0.1, track: 0, wander: 0 }; },
      "mini-working": (t) => ({ ...MINI, drip: 1, swell: 0.1, chop: 0.1, moon: 0, clear: 0.35, pace: 1.5, pitch: 0.46, level: -0.1, track: 0, wander: 0.1 }),
      "mini-alert": (t) => { const c = t % 1.7, up = hump(c, 0.34, 0.6, 1.4); return { ...MINI, x: -0.46, cx: -0.12, dome: hump(c, 0, 0.3, 0.55), jet: 0.8 * up, steam: 0.85 * up, mist: 0.55 * hump(c, 0.45, 0.8, 1.65), mx: -0.1, my: 0.55 + 0.4 * smooth(0.3, 0.8, c), ms: 0.22 + 0.14 * smooth(0.4, 1.4, c), mt: 1.3, ring: 0.9 * up, froth: 0.8 * up, cr: 0.25, spray: up, sx: -0.12, sy: 0.6, ss: 0.12, sv: 1.1, sw: 1.8, level: -0.3, swell: 0.4, clear: 0.7, moon: 0, bub: 1, plume: 1, pitch: 0.36, track: 0.2, wander: 0 }; },
      "mini-happy": (t) => ({ ...MINI, x: -0.46, globes: 3, arc: 0.64, jug: 1.1, bow: 0.9 * ease(t, 0.8), clear: 0.7, sun: 1.6, swell: 0.5, moon: 0, level: -0.3, spray: 0.4, sy: 0.1, ss: 0.8, shoal: 1, fish: 1.4, shx: -0.3, pitch: 0.36, track: 0, wander: 0 }),
      "mini-sleep": (t) => ({ ...MINI, night: 1, level: -0.55 + 0.02 * wave(t, 0.1), swell: 0.24, chop: 0.35, sea: 0.45, moon: 0, pitch: 0.52, sun: 0.7, glow: 0.1, shoal: 0.1, bub: 0.05, light: 0.88 + 0.08 * wave(t, 0.1), y: -0.05, rate: 0.7, track: 0, wander: 0 }),

      listen: (t) => ({ dome: -0.9, ring: 1.8 + 0.35 * wave(t, 0.8), rr: -1.1, swell: 0.06, chop: 0, moon: 0, pitch: 0.86, clear: 0.3, foot: 0.25, level: 0.0, near: 0.2, shoal: 0.3, shr: 1.4, shy: -0.4, voice: 0.2 + 0.15 * wave(t, 0.8), track: 0.5, wander: 0 }),
      speak: (t) => ({ speak: 1, rim: 1, level: -0.35, swell: 0.3, moon: 0, clear: 0.6, pitch: 0.42, sun: 1.2, spray: 0.35, sx: 0, sy: 0.15, ss: 1.2, sv: 1, sw: 1.2, y: -0.04, yaw: 0.5 + 0.12 * wave(t, 0.1), track: 0.3, wander: 0.2 }),
      read: (t) => ({ bed: 2.9, clear: 1, level: -0.26, foot: 0.08, rad: 1.02, pitch: 0.66, sun: 0.3, scan: row(t), swell: 0.3, moon: 0, shoal: 0.12, shr: 0.8, shy: -0.4, bub: 0, yaw: 0.15, y: 0.08 + breathe(t), track: 0, wander: 0 }),
      remember: (t) => ({ ...swim(t, 20, 0.22, -0.35, 0.22), wfin: -0.75, whale: 1.12, wz: 0.36, wy: -0.38 + 0.05 * wave(t, 0.09), think: 0.4, night: 1, glow: 1, sun: 0.35, swell: 0.9, sea: 0.7, moon: 0.2, bub: 0.3, shoal: 0.3, fish: 0.5, rate: 0.85, y: breathe(t), pitch: 0.4, track: 0.1, wander: 0.2 }),
      confused: (t) => ({ two: 1, swell: 0.9, chop: 0.9, moon: 0, slosh: 0.13 * wave(t, 0.4), yaw: 0.35 * wave(t, 0.23), tilt: 7 * wave(t, 0.31), sway: 0.16 * wave(t, 0.31, 0.2), pitch: 0.56, shx: 0.6 * wave(t, 0.36), fish: 1.6, gazeX: 0.7 * wave(t, 0.36), track: 0.2, wander: 0 }),
    },

  };
  for (const name of Object.keys(def.stages)) def.stages[name] = carried(def.stages[name]);
  def.look = carried(def.look);

  root.NyxPresences[def.id] = def;
  if (typeof module !== "undefined" && module.exports) module.exports = def;
})(typeof globalThis !== "undefined" ? globalThis : null);
