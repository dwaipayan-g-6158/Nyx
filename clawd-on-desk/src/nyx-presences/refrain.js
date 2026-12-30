"use strict";
(function initRefrain(root) {
  const { NyxPresence } = root;
  const { clamp, lerp, smooth, beat, hump, ease, wave } = NyxPresence.tools;

  const hold = (t, start, up, down, end) => smooth(start, up, t) * (1 - smooth(down, end, t)); // up, stay, and down again
  const breathe = (t) => 0.02 * wave(t, 0.16);
  // A turn made in one go and then a rest, as a speed: the angle once in every so many seconds.
  const turnBy = (t, every, takes, angle) => { const u = (t % every) / takes; return u < 1 ? (angle / takes) * (1 - Math.cos(u * 2 * Math.PI)) : 0; };
  // How far the storeys have slid out of each other, 0..1: the topmost goes first, the lowest last.
  const slid = (u) => ({ slide: Math.max(u * u, 0.03), nest: clamp(Math.pow(Math.max(u, 0.01), -2 / 3), 1, 3) });
  const GLOBE = { bloom: 1.3, sweep: 0.6, gyre: 0.13, spin: 0, pitch: 0.5, yaw: -0.3 }; // it always leans toward us, its star up and to the left
  // Touched on one side: crystals burst out where it was touched, the rest is knocked the other way, and they sink back in.
  const poke = (t, side) => ({ ...GLOBE, rose: 0.96 - 0.2 * hump(t, 0, 0.14, 0.8), bloom: GLOBE.bloom - hump(t, 0, 0.12, 0.5) + 0.5 * hump(t, 0.25, 0.6, 1.4), sweep: GLOBE.sweep + side * 0.9 * hump(t, 0, 0.3, 1.35), x: -side * 0.26 * hump(t, 0, 0.14, 1), tilt: -side * 20 * hump(t, 0, 0.16, 1.1), yaw: GLOBE.yaw - side * 0.6 * hump(t, 0, 0.2, 1.3), core: 0.4 + 1.1 * hump(t, 0, 0.12, 0.9), gazeX: side, track: 0, wander: 0 });
  const FAMILY = String.raw`
out vec2 u;void main(){float on[9]=float[9](x_rose,x_hopper,x_flower,x_gear,x_foam,x_dome,x_coil,0.,x_sponge);
 int fam=0;for(int k=0;k<9;k++)if(on[k]>.012){int g=k==0?1:k==6||k==2?2:k==3||k==1?3:k==5?5:4;fam=fam==0||fam==g?g:6;}
 vec2 q=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;u=toBody((q*.5+.5)*uR/uS-uC/uS);gl_Position=max(fam,1)-1==PART?vec4(q,0.,1.):vec4(0.);}
`;
  const METAL = String.raw`
in vec2 u;out vec4 o;
#define HAS(k,g) ((PART==5||PART==g)&&SZ[k]>0.)
mat3 M;vec3 HC;float HR;bool OPEN,CUT,MT=false,WALK=true;vec2 FZ;vec2 ROLL=vec2(0.);float px,B,RISE,TW,TS;vec3 L1;float RO[3];vec4 K1;float SZ[10];vec3 CN;
mat3 M2(int i){return i==0?mat3(.36,.48,-.8,-.8,.6,0.,.48,.64,.6):mat3(.6,0.,.8,.64,.6,-.48,-.48,.8,.36);}vec3 CB,HT;float INV,HALF=0.,GR,GI,SR[6],AR[6];
mat2 r2(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float sm(float a,float b,float k){float g=max(k-abs(a-b),0.)/k;return min(a,b)-g*g*k*.25;}
float sz(float a){return a>.012?.94*pow(a,.6):0.;}
// ---- The architectures. Each one is about as big as the unit ball; m: oxide 0..1, edge (polished bevel), rough, hot.

// Seven blades folded round the heart, and seven more inside them, and again: each layer opens its star a little after the one within.
float rose(vec3 p,out vec4 m){m=vec4(0.);float r=length(p);if(r>1.32)return r-1.2;const float st=TAU/7.;
 // the layers never touch each other, so the distance from the heart says which one counts
 float i=step(r,.895)+step(r,.6265),s=i<.5?1.:i<1.5?.7:.49,op=i<.5?RO[0]:i<1.5?RO[1]:RO[2],near=min(i<1.5?r-.85*s:9.,i>.5?1.33*s-r:9.);
 float w=r/s,gap=max(.93-w,w-1.21);if(gap>.05)return min(gap*s,max(near,.02));
 float th=acos(clamp(p.z/max(r,1e-4),-1.,1.)),odd=i==1.?-1.:1.,sn=max(sin(th),.05),u=(atan(p.y,p.x)-.45*i-t_gyre*(i==1.?-.6:1.))*odd+x_sweep*th;
 float f=u-st*floor(u/st+.5),h=f/st,a=abs(h)*2.,o0=op;op+=.62*a*a;
 float tip=smoothstep(.55,.0,th-op),rho=1.+.1*h*sn+x_flare*tip*tip-.05*a*a*sn,g1=2.48*a/(st*sn);
 float sd=(st*.5-abs(f))*sn*w/sqrt(1.+x_sweep*x_sweep*sn*sn),e=min(sd+.02,(th-op)*w/sqrt(1.+g1*g1*(1.+x_sweep*x_sweep*sn*sn)));
 float d=max(abs(w-rho)/(1.+2.*x_flare*tip)-.03,-e);
 // far apart, each half keeps its own blades whole and lets go of the ends of the others; else the next blade counts too, it stands a step higher or lower
 if(PART==0&&HALF!=0.){float c=atan(p.y,p.x)-odd*(f+x_sweep*(1.9-th));if(dot(vec3(.95*cos(c),.95*sin(c),-.32),CN*M)*HALF<.12)d=min(d+.06*smoothstep(.2,.24,x_part),WALK?max(sd,px*2.5/(s*SZ[0])):9.);}
 else{float hn=h-sign(h),n2=4.*hn*hn;d=min(d,max(max(abs(w-1.-(.1*hn-.05*n2)*sn)-.03,sd),(o0+.62*n2-th)*w*.5));}
 if(MT){float he=smoothstep(.36,.02,e);m=vec4(.02+.3*i+.62*he*he*he,smoothstep(.034,.012,e),.13,smoothstep(.0,-.02,w-rho)*(.08+.1*i));}
 return min(d*s*.72,max(near,.02));}

// Bismuth: a cube whose faces are pits with a spiral stair, because its edges grew first.
float hop(vec3 q,float D,out vec4 m){vec3 a=abs(q);float g=max(a.x,max(a.y,a.z));vec2 f=a.x>=g?q.yz:(a.y>=g?q.zx:q.xy);float k0=max(abs(f.x),abs(f.y)),tu=atan(f.y,f.x)/TAU+.5;
 float bx=length(max(a-1.,0.))+min(g-1.,0.);m=vec4(0.);if(bx>.09)return bx;
 const float N=5.;const float W=.9;float k=floor(k0/W*N+tu);float l=(k-tu)/N*W,w=(k>N-.5?9.:l+W/N-k0),fl=1.-D*(1.-min(k/N,1.));
 float ln=(g-1.+D-D*(k0/W+tu/N))/sqrt(1.+D*D/(W*W));if(k0>W)ln=-1.;float pit=max(ln,min(w,g-fl));
 if(!MT)return max(bx,pit);float e=min(abs(k0-l),k>N-.5?1.-k0:9.);m=vec4(.1+.75*(1.-k/N)*D/.8,smoothstep(.035,.012,e),.35,smoothstep(.42,.0,k0)*D);return max(bx,pit);}
float hopper(vec3 p,out vec4 m){float D=9.,s=.5;vec3 q=p,o=vec3(17.3,41.7,9.1);m=vec4(0.);
 for(int i=0;i<3;i++){vec4 n;float hs=i==0?s*x_hub:s,bu=i==0?x_burst:x_burst*x_brood;if(hs>.02){float d=hop(q/hs,x_pit,n)*hs;if(d<D){D=d;m=n;m.x+=float(i)*.14;}}
  if(bu<.02||s<px*7.)break;vec3 g=step(0.,q)*2.-1.;vec3 a=abs(q);
  vec3 ax=a.x>=a.y&&a.x>=a.z?vec3(1.,0.,0.):(a.y>=a.z?vec3(0.,1.,0.):vec3(0.,0.,1.));float hh=fract(sin(dot(ax*g+float(i)*.37,o))*437.5);
  float c=mix(.34,.62,hh);q=mix(q,a,ax)-ax*s*bu*(.8+.5*hh)-(1.-ax)*s*.3*x_lean*(hh-.45);q.yz=vec2(K1.z*q.y-K1.w*q.z,K1.w*q.y+K1.z*q.z);q.xy=vec2(K1.x*q.x-K1.y*q.y,K1.y*q.x+K1.x*q.y);s*=c;if(length(q)-s*(1.4+1.35*x_burst*x_brood)>D)break;}
 return D;}

// A flower of plates with no first petal and no last: rings are born at the heart, open as they grow, and fold away behind.
// The oldest ring keeps its size until the next one has grown over it, so the outline stands still.
float flower(vec3 p,out vec4 m){float r=length(p)+1e-4,th=acos(clamp(p.z/r,-1.,1.)),ph=atan(p.y,p.x),sn=max(sin(th),.12);float D=9.,st=TAU/max(3.,floor(x_petals+.5));m=vec4(0.);
 if(r>1.3)return r-1.1;float fz=max(FZ.x-p.z,p.z-FZ.y);if(fz>.06)return fz;
 for(int j=0;j<6;j++){float s=SR[j],id=GI-float(j);if(s<px*5.){if(j==0)continue;break;}
  if(r-s>D){if(j==0)continue;break;}float f=ph+id*2.39996;f-=st*floor(f/st+.5);float t=r/s,a=AR[j];
  float w=min(st*x_leaf*(.22+1.25*t)*(1.-t*t*t),st*.47);if(t>1.)w=-(t-1.);float c=f/max(w,.2*st);a+=x_curl*(t-.55)-.16*min(c*c,1.5);
  float cg=c*c<1.5?.32*c/(max(w,.2*st)*sn):0.,dt=(th-a)*r/sqrt(1.+cg*cg),th0=s*(.028+.03*(1.-t));float d=max(max(min(abs(dt),r)-th0,min(abs(f)-w,1.)*r*sn),r-s);
  if(d<D){D=d;if(!MT)continue;float e=(w-abs(f))*r*sn/s;m=vec4(.72-.72*smoothstep(.0,1.05,t+.12*min(c*c,1.))+.14*fract(id*.382),max(smoothstep(.05,.02,e),smoothstep(.02,.008,abs(f)*r*sn/s)*.6),.3,smoothstep(.35,.05,t));}}
 return D*.72;}

// Gears of the same shape, each inside the last; they turn against each other, tip like gimbals, or go round as planets.
float gear(vec3 p,out vec4 m){float D=9.,s=1.;vec3 q=p;m=vec4(0.);
 if(abs(x_gyro)<.01){float h=1.08*x_tele,b=max(length(p.xy)-1.01,max(min(h,0.)-p.z,p.z-max(h,0.))-.12*x_thick-.01);if(b>.1)return b;}
 for(int i=0;i<4;i++){float r=length(q.xy),dir=i%2==0?1.:-1.;if((length(q)-1.03-1.1*abs(x_tele))*s>D)break;float a=0.,nb=max(r-1.01,abs(q.z)-.12*x_thick-.01);if(i==3&&x_tele>.3)break;bool near=nb<.12&&nb*s<D;if(near||x_planet>.01)a=atan(q.y,q.x);if(!near)D=min(D,max(nb,.02)*s);else{
  float a1=a+t_wheel*dir,ar=(.5-abs(fract(a1/TAU*30.)-.5))*TAU/30.*r,z=abs(q.z),tq=max(r-1.,(ar-.058+(r-.94)*.3)*.95);
  float ring=max(min(r-.885,tq),.7-r);float d2=ring;float d=max(d2,z-.1*x_thick+.03*smoothstep(.8,.76,r)*smoothstep(.7,.72,r));
  if(i==3)d=max(min(r-.885,tq),z-.12*x_thick);
  if(d*s<D){D=d*s;float gr=abs(r-.78);if(MT)m=vec4(.08+.2*float(i),max(smoothstep(.03,.01,abs(r-.7)),smoothstep(.035,.015,abs(z-.1*x_thick)))*.8,.2+.5*smoothstep(.06,.05,gr),(i==3?smoothstep(.5,.1,r):0.));}}
  if(s<px*8.)break;
  float k5=TAU/5.;if(x_planet>.01){float b=k5*floor((a+t_wheel*.2*dir)/k5+.5)-t_wheel*.2*dir;q.xy=q.xy*r2(-b);q.x-=x_planet*.5;}
  q.z-=x_tele*.5;float g=x_gyro*(1.+.35*float(i));q.yz*=r2(g);q.xz*=r2(g*.7);float sc=mix(.68,.27,clamp(x_planet/.8,0.,1.));q/=sc;s*=sc;}
 return D*.92;}

// Sphere packing seen from inside: a ball of lace. The strength of the inversion decides what is built.
float foam(vec3 p,out vec4 m){float R=length(p);m=vec4(0.);if(R>1.25)return R-1.;vec3 q=p*x_cell+vec3(.0,.0,t_drift*.13);float s=x_cell,t=9.,u1=9.;
 for(int i=0;i<4;i++){q=-1.+2.*fract(.5*q+.5);float rr=dot(q,q),k=x_inv/max(rr,.02);q*=k;s*=k;t=min(t,rr);u1=min(u1,abs(q.x));if(s*px>1.)break;}
 float d=.3*abs(q.y)/s-.004;if(MT)m=vec4(clamp(1.1-t*1.1,0.,1.),smoothstep(.3,.05,u1)*.5,.3,smoothstep(.8,.2,R)*.6);if(uV>.01)m.x+=.5*uV*(1.-uM)*sin(R*24.+uT*8.)*smoothstep(.2,.5,R);return max(d,max(R-1.,x_hollow-R));}

// Storeys of arches, each a smaller copy of the one below. They run out of each other, or sink back in.
float dome(vec3 p,out vec4 m){float D=9.,s=1.;vec3 q=p;m=vec4(0.);float ri=RISE;{float h=1.0026*HT.z,b=max(length(p.xy)-1.02-1.5*abs(x_lurch),max(min(h,0.)-p.z,p.z-max(h,0.))-.41);if(b>.1)return b;}
 for(int i=0;i<5;i++){float r=length(q.xy);{float o=max(r-1.02,abs(q.z)-.41);if(o*s>=D||o>.3){D=min(D,max(o,.05)*s);if(s<px*8.)break;q.z-=ri;q.xz*=r2(i%2==0?x_lurch:-1.6*x_lurch);ri*=x_nest;q/=.74;s*=.74;continue;}}float a=atan(q.y,q.x)+float(i)*.2618+t_wheel*.5*(i%2==0?1.:-1.),n=TAU/12.,az=atan(q.y,q.x)-uT*1.3+float(i)*1.1;a-=n*floor(a/n+.5);
  float H=.34,z=q.z,wl=max(abs(r-.86)-.09,abs(z)-H);float x=abs(a)*r;float ar=max(length(vec2(x+.12,max(z+.02,0.)))-.25,-(z+.25));wl=max(wl,-ar);
  float co=max(abs(r-.88)-.13,abs(z-H)-.045);float bs=max(abs(r-.88)-.13,abs(z+H)-.05);float d=min(wl,min(co,bs));
  if(d*s<D){D=d*s;if(MT)m=vec4(.12+.14*float(i)+.35*smoothstep(.0,-.3,z)*step(co,.02),max(smoothstep(.03,.01,abs(ar)),smoothstep(.02,.006,abs(abs(z-H)-.045))*.7),.45,smoothstep(.02,.0,r-.775)+1.5*pow(.5+.5*cos(az),6.)*step(.0,-ar+.06));}
  if(s<px*8.)break;q.z-=ri;q.xz*=r2(i%2==0?x_lurch:-1.6*x_lurch);ri*=x_nest;q/=.74;s*=.74;}
 return D*.85;}

// A frond of plates that rolls up: every joint is the last one again, smaller and turned.
float coil(vec3 p,out vec4 m){vec2 e0=p.xy/x_link-CB.xy;m=vec4(0.);float far=(length(vec3(e0,p.z/x_link))-CB.z)*x_link;far=max(far,abs(p.z)-.47*x_link);if(far>.12)return far;float D=9.,s=x_link;vec3 q=p/s;m=vec4(0.);mat2 rb=r2(-x_bend);const float g=.86;
 for(int i=0;i<16;i++){vec3 a=vec3(abs(q.x-.42)-.4,abs(q.yz));float w=.52+.12*(q.x-.42);vec3 e=vec3(a.x,a.y-w,a.z-.42);e.x=max(e.x,(a.x+a.y-w+.05)*.72);float d=max(e.x,max(e.y,max(e.z,(a.y+a.z-.8)*.72)));
  float gv=max(abs(a.y-.24)-.035,.38-a.z);d=max(d,-gv);
  float dd=d;if(x_pinna>.02){vec3 b=vec3(q.x-.3-(a.y-.4)*.75,a.y-.4,a.z);float L=x_pinna*min(1.9,3.1-.17*float(i)),t=clamp(b.y/L,0.,1.);b.y-=L*.5;float el=length(b.xy/vec2(.34*(1.-.5*b.y/L),L*.56));float pn=max((el-1.)*.4,abs(b.z-.1*b.x)-.05);dd=min(dd,pn);}
  if(dd*s<D){D=dd*s;float pin=step(dd,d-1e-4);if(MT)m=vec4(mix(.1+.05*float(i),.42+.45*clamp((a.y-.5)/(x_pinna*1.5+.1),0.,1.),pin),max(smoothstep(-.05,-.015,max(e.x,e.y))*step(a.z,.42)*.6,smoothstep(.03,.0,abs(a.y-.24)-.03)*.4),.25,smoothstep(.36,.42,a.x)*.5);}
  q.x-=.86;q.xy*=rb;q/=g;s*=g;if(s<px*4.||length(vec3(q.xy-CB.xy,q.z))-CB.z>D/s)break;}
 return D*.9;}

// The Menger sponge; it can be drawn apart in three sheets.
float sponge(vec3 p,out vec4 m){float R0=length(p),jac=1.;if(INV>.01){float k=mix(1.,1.15/max(R0*R0,.03),INV);p*=k;jac=.8/k;}vec3 q=p*1.45;float k=0.;if(x_leaves>.01){k=clamp(floor(q.z/(.667+x_leaves)+.5),-1.,1.);q.z-=k*x_leaves;}
 vec3 a=abs(q);float d=length(max(a-1.,0.))+min(max(a.x,max(a.y,a.z))-1.,0.);if(x_leaves>.01)d=max(d,max(abs(q.z-k*.667)-.333,(abs(q.z)-1.)));m=vec4(.05,0.,.3,0.);float gb=9.;if(INV>.01){gb=R0-mix(1.8,1.,.6*INV);if(gb>.1)return gb;}if(d>.4)return max(d/1.45*jac,gb>8.?-9.:gb);
 float s=1.;for(int i=0;i<3;i++){vec3 b=mod(q*s,2.)-1.;s*=3.;vec3 r=abs(1.-3.*abs(b));float c=(min(max(r.x,r.y),min(max(r.y,r.z),max(r.z,r.x)))-x_bore)/s-(i>0?INV:0.);if(c>d){d=c;m.x=.3+.27*float(i);m.w=smoothstep(.8,.0,length(p))*.7;}if(s*px>1.)break;}
 float e=1.-max(min(a.x,a.y),min(max(a.x,a.y),a.z));m.y=smoothstep(.05,.02,e);d*=jac/1.45;if(INV>.01&&gb>d){d=gb;m.x=min(m.x,.25);m.y=.0;m.z=.08;m.w=0.;}return d;}

// One polished ball. It is a shell in a shell in a shell, cut along curved seams.
float ball(vec3 p,out vec4 m){float D=9.,s=1.;vec3 q=p;m=vec4(0.);float R=length(p);if(R>1.5)return R-1.1;
 for(int i=0;i<3;i++){float r=length(q);float g=x_seam*.3+.004;vec3 c=q;c.xy*=r2(q.z*x_whorl);float cu=min(abs(c.x),abs(c.y));float d=max(r-1.,.86-r);
  if(i<2)d=max(d,(g-cu)*1.05/sqrt(1.+x_whorl*x_whorl));else d=r-1.;
  if(d*s<D){D=d*s;if(MT)m=vec4(.72+.1*q.y-.25*float(i),smoothstep(.03,.012,cu-g)*.8*step(float(i),1.5),0.,i==2?1.:smoothstep(.93,.87,r));}
  if(i<2&&x_seam<.01&&cu>.03)break;q=q*M2(i);q/=.74;s*=.74;}
 return D*.9;}

float mp(vec3 w,out vec4 m){
 vec3 p=w;p.xy-=ROLL;float rr=dot(p,p);p.xy+=uVel*min(rr,1.6)*.055;vec3 hp=p;{float k=TW*rr,z=1./(1.+k*k);p.xy=vec2((1.-k*k)*p.x+2.*k*p.y,(1.-k*k)*p.y-2.*k*p.x)*z;}
 float cc=9.;if(CUT){cc=dot(p,CN);float s=cc<0.?-1.:1.;HALF=x_part>.2?s:0.;p-=s*(min(abs(cc),max(x_part,0.))*CN+x_slip*normalize(cross(CN,vec3(.2,.3,1.))));cc=abs(cc);}
 vec3 q=p*M;float D=9.;m=vec4(0.);vec4 n;float d;
 if(HAS(0,0)){d=rose(q/SZ[0],n)*SZ[0];if(d<D){D=d;m=n;}
  // cut open it is solid: a stone with rings of growth round the heart
  if(CUT){float r=length(q)/SZ[0],k=max((r-.93*smoothstep(.0,.045,x_part))*SZ[0],cc-max(x_part,0.)-.07);if(k<D){D=k;float w=smoothstep(.55,.95,.5+.5*cos(r*44.-uT*1.2));m=vec4(.95-.85*r,w,.2,.95*smoothstep(.75,.15,r)*(.35+.65*w));}}}
 if(HAS(8,3)){d=sponge(q/SZ[8],n)*SZ[8];if(d<D){D=d;m=n;}}
 if(HAS(6,1)){d=coil(q/SZ[6]+vec3(CB.xy*2.*x_link*x_centre,0.),n)*SZ[6];if(d<D){D=d;m=n;}}
 if(HAS(5,4)){d=dome(q/SZ[5]+.99889*HT,n)*SZ[5];if(d<D){D=d;m=n;}}
 if(HAS(4,3)){d=max(foam(q.xzy/SZ[4],n)*SZ[4],1.2*SZ[9]-length((q-vec3(0.,0.,x_bz))*vec3(1.,1.,q.z>x_bz?1.-min(x_bz*2.,1.):1.)));if(d<D){D=d;m=n;}}
 if(HAS(3,2)){d=gear(q/SZ[3]+vec3(0.,0.,1.07*x_tele+x_gz),n)*SZ[3];if(d<D){D=d;m=n;}}
 if(HAS(2,1)){d=flower(q/(SZ[2]*1.45)+vec3(0.,0.,x_seat),n)*SZ[2]*1.45;if(d<D){D=d;m=n;}}
 if(HAS(1,2)){vec3 h=q/SZ[1];float b=length(h)-.95-x_burst*1.;if(b*SZ[1]<D){d=(b>.15?b:hopper(h,n))*SZ[1];if(d<D){D=d;m=n;}}}
 if(CUT){float k=x_part-cc;if(k>D){D=k;m.w=max(m.w,uA);}D=min(D,cc+max(x_part,0.)+.03);}
 if(x_cut<1.3){float k=dot(p,CN)-x_cut;if(k>D){D=k;m.y=.35;m.z=.05;m.w=max(m.w*.5,.3*smoothstep(.12,.0,x_cut-dot(p,CN)+.12));}}

 // The heart opens along its seams only when it is the whole body. Closed, it is met exactly, in main.
 if(OPEN){vec3 b=hp*M-vec3(0.,0.,x_bz);d=ball(b/SZ[9],n)*SZ[9];if(d<D){D=d;m=n;}}
 return D;}

void prepB(){px=1./(uS*max(uSize,.1));TW=.85*x_refold*(1.-x_plumb)*(1.-smoothstep(0.,.3,x_dome))+.6*uWind+.5*uImp;TS=1./(1.+.6*abs(TW));RISE=.66*(x_rise+x_talk*uV)*x_slide;
 SZ=float[10](sz(x_rose),sz(x_hopper),sz(x_flower),sz(x_gear),sz(x_foam),sz(x_dome),sz(x_coil),0.,sz(x_sponge),sz(x_ball));
 B=.05;B=max(B,SZ[0]*1.14);B=max(B,SZ[1]*(.87+x_burst*.95));B=max(B,SZ[2]*1.45*(1.03+max(x_seat,0.)*.6));B=max(B,SZ[3]*(1.04+.9*abs(x_tele)+abs(x_gz)*.5));B=max(B,SZ[4]);B=max(B,SZ[5]*(1.1+2.3*abs(RISE)));{vec2 k=vec2(1.-.86*cos(x_bend),.86*sin(x_bend));k=.43*k/dot(k,k);CB=vec3(k,length(k)*min(1.+2.*pow(.86,3.14/max(abs(x_bend),.02)),2.)+.75+1.4*max(x_pinna,0.));}if(SZ[6]>0.)B=max(B,(length(CB.xy)*abs(1.-2.*x_centre)+CB.z)*x_link*SZ[6]);B=max(B,SZ[8]*(1.2+x_leaves*.6));B=max(B,SZ[9]+abs(x_bz));B+=(x_edge>.01?.45*SZ[1]:0.)+max(x_part,0.)+abs(x_slip);B=min(B*1.03+.02,1.75);}
void prep(){INV=smoothstep(0.,.35,x_invert); // turned inside out while it is small, both ways
 HT=vec3(0.);for(int i=3;i>=0;i--){HT*=.74;HT.xz*=r2(i%2==0?-x_lurch:1.6*x_lurch);HT.z+=RISE*pow(max(x_nest,.01),float(i));}
 for(int i=0;i<3;i++)RO[i]=x_bloom*(1.+.16*sin(uT*.5+float(i)*.9))+x_tier*float(i);
 if(SZ[2]>0.){FZ=vec2(9.,-9.);GR=fract(t_grow);GI=floor(t_grow);for(int j=0;j<6;j++){float s=j==0?max(min(1.,5.*(1.-GR)),.002):exp((GR-float(j))*x_step),a=min(x_open*pow(s,.75)+(j==0?1.1*GR*GR*GR:0.),1.85),k=abs(x_curl)*.55;SR[j]=s;AR[j]=a;
  FZ=vec2(min(FZ.x,s*min(cos(min(a+k,3.14)),0.)),max(FZ.y,s*max(cos(max(a-k-.24,0.)),0.)));}FZ+=vec2(-.04,.04);}
 float a=x_yaw+uP.x*.4,b=x_pitch+uP.y*.36;vec3 ex=vec3(cos(a),0.,-sin(a)),n=vec3(sin(a)*cos(b),sin(b),cos(a)*cos(b));M=mat3(ex,cross(n,ex),n);
 // a cube that rolls: it hangs over its edge, falls on its next face, and its middle rises and dips on the way
 float an=(mod(t_spin+t_roll+3.14159,TAU)-3.14159)*(1.-x_fix);if(x_edge>.01){float k=t_roll/1.5707963,i=floor(k),f=k-i;if(uFace>0.)f=1.-f;float w=mix(f,pow(f,1.7),x_edge*min(abs(uFace),1.));float hf=.5*SZ[1],b=w*1.5707963-.7853982;vec2 o1=vec2(1.41421*hf*sin(b)+hf-2.*hf*f,1.41421*hf*cos(b)-hf);ROLL=vec2(uFace>0.?o1.x:-o1.x,o1.y)*x_edge;an=(i+(uFace>0.?1.-w:w))*1.5707963;an=(mod(an+3.14159,TAU)-3.14159)*(1.-x_fix);}
 float c=cos(an+x_turn),s=sin(an+x_turn);M=M*mat3(c,s,0.,-s,c,0.,0.,0.,1.);
 c=cos(x_kink);s=sin(x_kink);float c2=cos(x_kink*.7+t_kinks),s2=sin(x_kink*.7+t_kinks);K1=vec4(c,s,c2,s2);


 OPEN=x_seam>.01;HR=OPEN?0.:SZ[9];HC=vec3(ROLL,0.)+M*vec3(0.,0.,x_bz);
 L1=normalize(vec3(-.5,.75,.6));L1.xy*=r2(uTilt);
 float cy=x_cutyaw;CN=normalize(vec3(sin(cy)*.9,x_cutup,cos(cy)));CUT=x_part>.004||abs(x_slip)>.004;
}
float bar(float x,float w,float s){return smoothstep(w+s,w-s,abs(x));}
// A studio: a soft box overhead, a tall cool window, a warm strip low on the right, a dark floor.
vec3 env(vec3 r,float ro){float w=.05+.45*ro;r.xy*=r2(-uTilt);
 float top=smoothstep(.45-w,.5+w,r.y+.18*r.x)*bar(r.x+.1,.62,w)*(1.-.75*bar(r.x+.1,.015,.012+.3*ro)*(1.-ro));
 float win=bar(r.x+.72-.3*r.y,.17,w*.8)*smoothstep(-.35-w,-.1+w,r.y);float kick=bar(length(r.xy-vec2(-.25,.3))-1.08,.035,w*.45)*smoothstep(.1,-.45,r.y)*smoothstep(-.1,.5,r.x);float low=bar(r.y+.72,.1,w)*bar(r.x-.2,.5,.3);
 return vec3(1.05,1.,.95)*top*2.+vec3(.62,.8,1.15)*win*1.5+vec3(1.25,.78,.45)*kick*1.5+vec3(.5,.42,.6)*low*.35+vec3(.085,.085,.11)*(.75+.55*r.y)+vec3(.56,.5,.47)*smoothstep(.0,.95,r.z)*smoothstep(-.9,.5,r.y-.25*r.x);}
// What an oxide of this many nanometres does to white light: gold, magenta, violet, blue, teal.
vec3 film(float nm){vec3 k=.5+.5*cos(TAU*nm*5./vec3(640.,545.,460.));return mix(k,vec3(dot(k,vec3(.4,.4,.2))),.12);}
vec3 skin(vec3 p,vec3 rd,vec3 n,vec4 m,float ao,float ro,float sh){p.xy-=ROLL;m.x=mix(m.x,.8*smoothstep(1.,.22,length(p)),.55*smoothstep(.0,.06,m.z)); // gold outside, violet inside, in every shape
 float nv=clamp(dot(n,-rd),0.,1.),fr=pow(1.-nv,4.),r=length(p);vec3 rf=reflect(rd,n);float hot=clamp(uA,0.,1.);
 float edge=clamp(m.y,0.,1.),rough=clamp(m.z,0.,1.)*(1.-.75*edge);
 float ox=clamp((m.x+x_oxide*step(.01,m.z)),-.15,1.15)*(1.-.85*edge);
 vec3 f=film((127.+78.*ox)*(.9+.1*nv));vec3 metal=mix(vec3(.86,.8,.74),f*1.08,.86-.35*edge);metal*=vec3(1.,.93,1.04);metal=mix(metal,vec3(1.,.78,.5),edge*.55);
 metal=mix(metal,vec3(.2,.17,.18)*(.6+.8*f),hot*.88);
 vec3 F=metal+(1.-metal)*fr*.6;
 // the blades catch light from behind, so their outline shows on dark
 vec3 e=env(rf,rough)+vec3(.62,.5,.42)*SZ[0]*step(.01,m.z)*smoothstep(-.2,-.9,rf.z);float occ=mix(ao,1.,.12)*mix(ro,1.,.15);
 vec3 h1=normalize(L1-rd);float gl=mix(260.,14.,rough),sp=pow(max(dot(n,h1),0.),gl)*mix(2.6,.35,rough),df=max(dot(n,L1),0.);
 vec3 c=F*(e*occ*1.15+(sp+df*(.26+.3*rough))*sh*vec3(1.08,1.,.9))+metal*vec3(.05,.045,.07)*ao;
 // the fire at the heart lights whatever faces it
 vec3 fire=mix(vec3(1.,.47,.13),vec3(1.,.16,.04),hot);float in1=max(dot(n,-p/max(r,1e-3)),0.);
 float cr=max(x_core,0.)*(1.+.5*uV+.6*uSpark);c+=fire*(.35-.2*hot+.9*metal)*cr*(in1*.5/(.12+2.8*r*r)+(1.-ao)*(1.-ao)*.5/(.25+2.*r*r));
 c+=fire*cr*m.w*(.9+.5*sin(uT*1.7+r*9.)*hot)*1.15;c+=fire*fire*m.w*m.w*cr*.6;
 c+=vec3(1.,.13,.03)*hot*pow(max(1.-ao,0.),2.5)*.9;
 return c;}
void main(){o=vec4(0.);if(dot(u,u)>3.4)return;prepB();
 vec3 ro=vec3(0.,0.,4.2),rd=normalize(vec3(u,-4.2));float bq=dot(ro,rd),ds=bq*bq-dot(ro,ro)+B*B;if(ds<=0.)return;ds=sqrt(ds);prep();
 float t=-bq-ds,end=-bq+ds,mn=9.,tm=t,al=0.,ao=1.,oc=1.,sh=1.;vec3 p=ro+rd*t,e=vec3(0.),n=vec3(0.),rf=rd;vec4 m,mm=vec4(0.);int j=-1;vec2 odd=mod(floor(gl_FragCoord.xy),2.);float nr=9.,om=SZ[2]>0.?1.15:1.3,st=0.,pd=0.;
 // the heart: one closed ball, in the same place in every shape; no cut goes through it, and nothing behind it is walked to
 float hb=dot(HC-ro,rd),hd=HR>0.?sqrt(max(dot(HC-ro,HC-ro)-hb*hb,0.))-HR:9.,tH=99.;if(HR>0.&&hd<0.){tH=hb-sqrt(HR*HR-(hd+HR)*(hd+HR));if(tH<end)end=max(tH,t);}
 for(int i=0;i<156;i++){float d=mp(p+e,m);
  if(j<0){if(om>1.&&d+pd<st){t+=pd-st;st=pd;om=1.;p=ro+rd*t;continue;}if(d<mn){mn=d;tm=t;}pd=d;st=max(d*om*TS,px*1.);t+=st;p=ro+rd*t;
   if(d<px*1.5||t>end||i>120){if(d>=px*1.5&&hd<px*.5){tm=hd<0.?tH:hb;p=ro+rd*tm;n=normalize(p-HC);e=n*.2;j=20;continue;}al=d<px*1.5?1.:clamp(1.35-mn/px,0.,1.);
    if(al<=0.)break;p=ro+rd*tm;j=0;MT=true;WALK=false;e=vec3(1.,-1.,-1.)*px*.9;}}
  else if(j<4){n+=e*d;if(j==0)mm=m;else mm+=m;j++;e=(vec3(float(((j+3)>>1)&1),float((j>>1)&1),float(j&1))*2.-1.)*px*.9;if(j>3){MT=false;n=normalize(n+vec3(0.,0.,1e-7));mm*=.25;if(dot(n,rd)>0.)n=normalize(n-rd*dot(n,rd)*1.05);rf=reflect(rd,n);e=n*(odd.x>.5?.05:.17);}}
  else if(j==4){float v=clamp(d/(odd.x>.5?.05:.17),0.,1.);ao=v;j=odd.y>.5?6:7;nr=.05;e=j==6?rf*.14:n*.02+L1*nr;}
  else if(j==20){pd=d;break;}
  else if(j==6){oc=clamp(d/.14,0.,1.);break;}
  else{sh=min(sh,max(d,0.)*7./nr);nr+=clamp(d*1.3,.1,.4);e=n*.02+L1*nr;j++;if(j>9||sh<.05)break;}}
 bool ht=j==20;if(ht){al=clamp(.5-hd/px,0.,1.);ao=.35+.65*clamp(pd/.2,0.,1.);oc=ao;sh=mix(ao,1.,.3);
  vec3 q=(p-HC)*M/HR,c=q;c.xy*=r2(q.z*x_whorl);mm=vec4(.72+.1*q.y,smoothstep(.034,.016,min(abs(c.x),abs(c.y)))*.8,0.,0.);}
 // Each pixel of a block of four took one share of the soft samples; here they meet.
 float sk=step(fwidth(al>0.?tm:9.),px*25.)*step(dot(fwidth(n),vec3(1.)),.6);vec2 sd=(.5-odd)*sk,own=vec2(oc,clamp(sh,0.,1.));ao=ao+dFdx(ao)*sd.x;ao=ao+dFdy(ao)*sd.y;{vec2 s2=vec2(odd.y>.5?oc:0.,odd.y>.5?0.:clamp(sh,0.,1.));s2+=dFdy(s2)*sd.y;s2=mix(own,clamp(s2*2.,0.,1.),sk);oc=s2.x;sh=s2.y;}
 if(HR>0.&&!ht){vec3 k=HC-p;float l=length(k);ao*=1.-.75*clamp(dot(n,k)/l,0.,1.)*min(HR*HR/(l*l),1.);}
 vec4 c=vec4(0.);
 if(al>0.)c=vec4(max(skin(p,rd,n,mm,ao,oc,clamp(sh,0.,1.)),0.)*mix(.3,1.,uW)*al,al);
 o=c;}
`;
  const def = {
    id: "refrain", name: "Refrain", collection: "The Matter", description: "Metal that unfolds into itself without end.", color: "#ffb46a",
    bloom: 0.55, exposure: 1.35, pool: [0.5, 0.9, 1.35], feel: { lean: 7, squash: 0.1 },
    channels: {
      rose: { rest: 0, hz: 2.2, damping: 0.7 },
      hopper: { rest: 0, hz: 2.2, damping: 0.7 },
      flower: { rest: 0, hz: 2.2, damping: 0.7 },
      gear: { rest: 0, hz: 2.2, damping: 0.7 },
      foam: { rest: 0, hz: 2.2, damping: 0.7 },
      dome: { rest: 0, hz: 2.2, damping: 0.7 },
      coil: { rest: 0, hz: 2.2, damping: 0.7 },
     
      sponge: { rest: 0, hz: 2.2, damping: 0.7 },
      ball: { rest: 0.1, hz: 2.2, damping: 0.7 }, // never gone: the heart
      yaw: { rest: 0, hz: 2.6, damping: 0.7 }, pitch: { rest: 0, hz: 2.6, damping: 0.7 }, turn: { rest: 0, hz: 5, damping: 0.8 },
      spin: { rest: 0.12, hz: 1.6, flow: true }, roll: { rest: 0, hz: 9, damping: 1, flow: true }, // roll: over the ground, without sliding
      fix: { rest: 0, hz: 5 }, refold: { rest: 0, hz: 4, damping: 1 }, gz: { rest: 0, hz: 2 },
      bloom: { rest: 0.8, hz: 1.6, damping: 0.6 }, sweep: { rest: 0.8, hz: 1.6, damping: 0.6 }, flare: { rest: 0.16, hz: 2, damping: 0.5 }, tier: { rest: -0.06, hz: 3, damping: 0.8 }, gyre: { rest: 0.12, hz: 2, flow: true },
      pit: { rest: 0.7, hz: 2.4, damping: 0.6 }, hub: { rest: 1, hz: 2, damping: 0.7 }, brood: { rest: 1, hz: 2, damping: 0.6 }, lean: { rest: 0.8, hz: 2 }, edge: { rest: 0, hz: 7 }, burst: { rest: 0.9, hz: 2, damping: 0.5 }, kink: { rest: 0.5, hz: 1.8, damping: 0.6 }, kinks: { rest: 0, hz: 2, flow: true },
      seat: { rest: 0.1, hz: 2 }, open: { rest: 1.2, hz: 1.8, damping: 0.6 }, step: { rest: 0.42, hz: 1.6 }, petals: { rest: 7, hz: 14, damping: 1 }, leaf: { rest: 0.62, hz: 2 }, curl: { rest: 0.4, hz: 2, damping: 0.5 }, grow: { rest: 0.12, hz: 2, flow: true },
      wheel: { rest: 0.3, hz: 2, flow: true }, thick: { rest: 1, hz: 2 }, planet: { rest: 0, hz: 1.8, damping: 0.7 }, tele: { rest: 0, hz: 3, damping: 0.6 }, gyro: { rest: 0, hz: 1.6, damping: 0.6 },
      cell: { rest: 1.1, hz: 1.6 }, inv: { rest: 1.2, hz: 1.2 }, hollow: { rest: -1, hz: 2 }, drift: { rest: 0, hz: 2, flow: true },
      talk: { rest: 0, hz: 3 }, rise: { rest: 1, hz: 2, damping: 0.6 }, slide: { rest: 1, hz: 14, damping: 1 }, plumb: { rest: 0, hz: 3, damping: 1 }, nest: { rest: 1, hz: 14, damping: 1 }, lurch: { rest: 0, hz: 3, damping: 0.6 },
      link: { rest: 0.4, hz: 2 }, centre: { rest: 0, hz: 2 }, bend: { rest: 0.5, hz: 2.6, damping: 0.5 }, pinna: { rest: 0, hz: 2, damping: 0.6 },
     
      leaves: { rest: 0, hz: 1.8, damping: 0.6 }, invert: { rest: 0, hz: 4 }, bore: { rest: 1, hz: 2 },
      seam: { rest: 0, hz: 2, damping: 0.6 }, whorl: { rest: 1.1, hz: 2 }, bz: { rest: 0, hz: 2 },
      part: { rest: 0, hz: 2.4, damping: 0.6 }, slip: { rest: 0, hz: 3, damping: 0.4 }, cutup: { rest: 0.32, hz: 2 }, cut: { rest: 1.5, hz: 1.6 }, cutyaw: { rest: 0.6, hz: 1.6 }, 
      oxide: { rest: 0, hz: 1.4 }, core: { rest: 0.4, hz: 2.4, damping: 0.6 },
    },
    // One program per family of bodies, because a small one runs half again as fast; the last one draws the changes between families.
    // Only the one that is needed puts a triangle on the screen, so what it draws covers nothing and is simply added.
    layers: [0, 1, 2, 3, 4, 5].map((part) => ({ kind: "tiles", count: 1, corners: 3, vertex: "#define PART " + part + FAMILY, fragment: "#define PART " + part + METAL })),
    look: (x, y, t) => ({ gear: 0.72, ball: 0.16, tele: 0.92 + 0.04 * wave(t, 0.4), wheel: 0.5, thick: 1.5, yaw: x * 0.72, pitch: y * 0.75, x: x * 0.42, y: y * 0.42, tilt: x * 7, spin: 0.1, core: 1 }),
    still: { "poke-left": 0.4, "poke-right": 0.4, wave: 0.95, double: 0.75, jump: 0.4, "mini-enter": 0.6, "mini-enter-sleep": 0.7, wake: 0.7, yawn: 1.6, annoyed: 0.8, collapse: 0.82, flourish: 3.2, survey: 1.4, settle: 3.8, read: 1.5, "work-1": 0.9, "work-2": 1.7, notification: 2.45, "mini-alert": 2.6, "mini-peek": 1.4 },
    stages: {
      // The being at rest: a body of lobes that slowly turns itself out, gold where it is smooth, violet where it is deep.
      idle: (t) => ({ ...GLOBE, rose: 0.96, pitch: GLOBE.pitch + 0.1 * wave(t, 0.043), yaw: GLOBE.yaw + 0.14 * wave(t, 0.031, 0.2), core: 0.4 + 0.12 * wave(t, 0.16), y: breathe(t) }),
      flourish: (t) => { const back = 1 - smooth(4.5, 5.4, t), shut = hold(t, 0.1, 0.7, 5, 5.8), out = smooth(0.8, 1.7, t) * back, next = smooth(1.5, 3, t) * back; return { ...GLOBE, rose: 0.96 + 0.12 * out, bloom: lerp(GLOBE.bloom - 0.8 * shut * (1 - out), 1.3, out), tier: -0.06 - 0.62 * out + 0.5 * next, flare: 0.16 + 0.05 * out, gyre: 0.13 + 0.35 * hold(t, 0.6, 1.4, 4.2, 5.2), sweep: lerp(GLOBE.sweep, 0.45, out), pitch: lerp(GLOBE.pitch, 0.65, out), yaw: lerp(GLOBE.yaw, -0.15, out), core: 0.4 + 0.8 * hump(t, 1, 3, 5.4), y: 0.1 * out, wander: 0 }; },
      survey: (t) => ({ sponge: 0.84, invert: 1, ball: 0.2 + 0.02 * wave(t, 0.4), pitch: 0.22 + 0.14 * wave(t, 0.23), yaw: 0.12 + 0.42 * wave(t, 1 / 6.5), spin: 0.25, core: 0.9, track: 0.2, wander: 0, y: breathe(t) }),
      settle: (t) => ({ sponge: 0.86, leaves: 0.8 * hold(t, 0.9, 2.4, 4.9, 6.2), bore: 1, ball: 0.26, pitch: 0.42, yaw: 0.8 + 0.35 * hold(t, 0.9, 2.4, 4.9, 6.2), spin: 0.08, core: 0.35 + 0.9 * hump(t, 1, 3, 6.2), y: 0.02, wander: 0.2 }),
      roam: (t, b) => ({ gear: 0.95, thick: 1.8, wheel: 0, ball: 0.13, spin: 0, roll: -b.vx / 0.92, pitch: 0.16 + 0.05 * wave(t, 0.17), yaw: b.facing * (0.85 + 0.1 * wave(t, 0.13)), y: -0.28, core: 0.9, tilt: b.facing * 3 * wave(t, 0.19), track: 0, wander: 0 }),

      think: (t) => ({ think: 0.8, foam: 1.06, hollow: 0.5, ball: 0.22, cut: 0.12 + 0.05 * wave(t, 0.13), cutyaw: -0.95 + 0.1 * wave(t, 0.09), cutup: 0.75, inv: 1.45 + 0.14 * wave(t, 0.17), cell: 0.86 + 0.08 * wave(t, 0.11, 0.3), drift: 0.35, spin: 0.22, pitch: 0.4, yaw: 0.3 * wave(t, 0.07), core: 0.55 + 0.25 * wave(t, 0.4), gazeX: 0.3, gazeY: 0.4, track: 0, wander: 0.1 }),
      "work-1": (t) => ({ hopper: 1.3, burst: 0, pit: 0.62 + 0.3 * smooth(0, 0.5, t % 2.8) * (1 - smooth(1.4, 1.9, t % 2.8)), kink: 0, lean: 0, ball: 0.13, spin: turnBy(t, 1.4, 0.55, Math.PI / 2), pitch: 0.5, yaw: 0.62, core: 0.7, y: breathe(t), track: 0.1, wander: 0.1 }),
      "work-2": (t) => ({ hopper: 0.84, hub: 0, burst: 0.98 + 0.4 * smooth(0, 1.7, t % 2.4) * (1 - smooth(1.95, 2.4, t % 2.4)), kink: 0, lean: 0.5, pit: 0.8, ball: 0.4, spin: turnBy(t, 2.4, 0.5, Math.PI / 2), pitch: 0.52, yaw: 0.7 + 0.12 * wave(t, 0.21), core: 0.6, track: 0, wander: 0.1 }),
      "work-3": (t) => ({ gear: 1.02, planet: 0.8, wheel: 1.7, thick: 1.5, pitch: 0.42 + 0.18 * wave(t, 0.23), yaw: 0.5 * wave(t, 0.17), spin: 0, core: 1.1 + 0.5 * beat(t, 0.8), ball: 0.12, track: 0, wander: 0 }),
      juggle: (t) => ({ hopper: 0.86, hub: 0, burst: 1.72 + 0.12 * wave(t, 0.6), brood: 0, kink: 0.6, kinks: 1.6, lean: 0, spin: 0.85, pitch: 0.5 + 0.15 * wave(t, 0.2), yaw: 0.4, ball: 0.14, seam: 0, oxide: 0.05, core: 0.5, track: 0, wander: 0 }),
      "juggle-2": (t) => ({ hopper: 0.49, hub: 0, ball: 0.16, burst: 1.7 + 0.15 * beat(t, 0.9, 3), brood: 0.9, kink: 0.5, kinks: 1.1, lean: 0, spin: 1.5, pitch: 0.6 + 0.2 * wave(t, 0.3), yaw: 0.4, core: 1.1, track: 0, wander: 0 }),

      error: (t) => { const u = t % 1.3, grind = smooth(0.1, 0.18, u) + smooth(0.36, 0.44, u) + smooth(0.62, 0.7, u), back = smooth(0.92, 1.06, u); return { ...GLOBE, rose: 0.86, gyre: 0, alarm: 0.85, slip: -0.14 + 0.15 * grind * (1 - back), part: 0.05 + 0.14 * hump(u, 0.85, 1, 1.25), cutyaw: 1.35, cutup: 0.7, tilt: 10 - 4 * grind * (1 - back), y: -0.08, core: 0.9 + 1.1 * hump(u, 0.85, 1, 1.28), track: 0.1, wander: 0 }; },
      attention: (t) => ({ flower: 0.62, petals: 8, open: 1.45 + 0.12 * wave(t, 0.75), curl: 0.42, leaf: 0.6, grow: 0.55, seat: 0.1, ball: 0.12, bz: 0.2 + 0.06 * wave(t, 0.75), oxide: -0.05, pitch: 0.62, spin: 0.5, core: 1 + 0.7 * beat(t, 1.333, 3), y: 0.04 + 0.05 * wave(t, 0.75), track: 0.2, wander: 0 }),
      notification: (t) => ({ ball: 0.82 + 0.1 * beat(t, 1.1, 4), seam: 0.12 + 0.95 * hump(t % 1.1, 0, 0.22, 1.05), pitch: 0.25, yaw: 0.2 * wave(t, 0.45), spin: 0.5, core: 0.7 + 1.5 * hump(t % 1.1, 0, 0.18, 1), y: 0.07 * hump(t % 1.1, 0, 0.2, 0.8), track: 0.9, wander: 0 }),
      sweep: (t) => { const go = wave(t, 0.5); return { sponge: 0.4, wide: 1.55, tall: 0.9, fix: 1, pitch: 0.35, yaw: 0.45, x: 0.42 * wave(t, 0.5, -0.25), y: -0.79 + 0.03 * Math.abs(go), tilt: 9 * go, ball: 0.1, oxide: -0.12, core: 0.9, spin: 0, track: 0, wander: 0 }; },
      carry: (t) => ({ gear: 0.95, gz: 0.42, wheel: 0.5, thick: 1.6, pitch: 1.05 + 0.03 * wave(t, 0.7), y: 0.02 * wave(t, 1.3), hopper: 0.62, pit: 0.8, burst: 0, ball: 0.09, kink: 0, lean: 0.4, core: 0.5, tilt: 3 * wave(t, 0.4), spin: 0.15, track: 0.05, wander: 0.1 }),

      yawn: (t) => ({ flower: 0.68, petals: 5, leaf: 0.6, seat: 0.35, open: 0.62 + 0.75 * hold(t, 0.4, 1.4, 1.9, 2.9), curl: 0.1 + 0.6 * hump(t, 0.5, 1.6, 2.7), oxide: 0.18, pitch: 0.8, core: 0.5 - 0.3 * ease(t, 2.8), light: 1 - 0.25 * ease(t, 2.8), y: 0.05 * hump(t, 0.3, 1.4, 2.6), grow: 0.02, track: 0, wander: 0 }),
      doze: (t) => ({ rose: 0.55, bloom: 0.3 + 0.05 * wave(t, 0.1), sweep: 0.7, flare: 0.05, tier: 0, gyre: 0.03, pitch: 0.9, yaw: -0.1, tilt: 16 * smooth(0.6, 3.6, t % 5) * (1 - smooth(4.3, 4.8, t % 5)), y: -0.6, core: 0.7 + 0.2 * wave(t, 0.1), light: 0.8, spin: 0.03, rate: 0.7, track: 0.1, wander: 0 }),
      collapse: (t) => { const rise = 0.75 - 0.95 * smooth(0.35, 1.1, t); return { dome: 0.84, plumb: 1, rise, lurch: 0.2 * hump(t, 0.3, 0.6, 1.2), pitch: 1.12, y: -0.48 + 1.4 * rise, core: 0.7 * (1 - ease(t, 1.3)) + 0.1, light: 1 - 0.3 * ease(t, 1.4), wheel: 1.2 * (1 - ease(t, 1.2)), spin: 0.6 * (1 - ease(t, 1.2)), track: 0, wander: 0 }; },
      sleep: (t) => ({ ball: 0.42, seam: 0.09 + 0.06 * wave(t, 0.1), whorl: 2.8, plumb: 1, rise: 0, y: -0.64, pitch: 0.35, spin: 0.05, core: 0.8 + 0.6 * wave(t, 0.1), light: 0.62, rate: 0.6, track: 0, wander: 0 }),
      wake: (t) => ({ ...GLOBE, ball: 0.62 - 0.52 * smooth(0.6, 1.25, t), seam: 1.15 * hump(t, 0.05, 0.6, 1.3), rose: 0.96 * smooth(0.45, 1.4, t), bloom: lerp(0.5, GLOBE.bloom, smooth(0.8, 1.6, t)), pitch: lerp(0.55, GLOBE.pitch, smooth(0.8, 1.6, t)), yaw: lerp(-0.5, GLOBE.yaw, smooth(0.8, 1.6, t)), y: -0.6 * (1 - ease(t, 0.9)), spin: 1.4 * hump(t, 0, 0.5, 1.4), core: 0.4 + 1.2 * hump(t, 0.2, 0.7, 1.5), track: 0.3, wander: 0 }),

      drag: (t, b) => { const lag = clamp(b.vx * 7, -24, 24); return { dome: 0.7, rise: 0.8 + 0.05 * wave(t, 0.5) + clamp(b.vy * 0.05, -0.15, 0.2), plumb: 1, ball: 0.15, pitch: -1.2, yaw: 0.2 * wave(t, 0.2), wheel: 0.6, tilt: lag, x: -1.1 * Math.sin(lag * Math.PI / 180), y: -0.62, core: 0.9, spin: 0, track: 0, wander: 0, ground: 0 }; },
      "poke-left": (t) => poke(t, -1),
      "poke-right": (t) => poke(t, 1),
      annoyed: (t) => { const k = 1 - smooth(1.6, 2.1, t), b = beat(t, 0.55, 4); return { ...GLOBE, rose: 0.96 - 0.06 * k, bloom: lerp(GLOBE.bloom, 0.45, k) + 0.5 * b * k, flare: 0.16 + 0.12 * k, sweep: lerp(GLOBE.sweep, 0.1, k), alarm: 0.55 * k, core: 0.4 + 0.9 * b * k, size: 1 + 0.06 * b * k, x: 0.014 * wave(t, 9) * k, spin: turnBy(t, 0.55, 0.2, 0.6) * k, pitch: lerp(GLOBE.pitch, 0.8, k), track: k, wander: 0 }; },
      double: (t) => ({ ...GLOBE, rose: 0.96 - 0.22 * hold(t, 0, 0.4, 1.1, 1.7), part: 0.36 * hold(t, 0.1, 0.5, 1.05, 1.6), cutyaw: 1.5, cutup: 0.25, core: 0.5 + 0.7 * hold(t, 0.1, 0.5, 1.05, 1.7), y: 0.08 * hump(t, 0, 0.4, 1.4), track: 0, wander: 0 }),

      walk: (t, b) => ({ hopper: 1.4, burst: 0, kink: 0, pit: 0.72, ball: 0.12, edge: 1, spin: 0, roll: -b.vx * (Math.PI / 2) / 1.15, pitch: 0.22, yaw: 0.42, y: -0.62, core: 0.6, track: 0, wander: 0 }),
      run: (t, b) => ({ coil: 1, link: 0.6, centre: 1, bend: 0.6 + 0.05 * wave(t, 2.3), ball: 0.12, spin: 0, roll: -b.vx, yaw: b.facing * 0.3, y: -0.2, core: 1.1, track: 0, wander: 0 }),
      // It reads the arc, not the clock: a straight spike while it rises, rolled up at the top, its blades spread to brake on the way down.
      jump: (t, b) => { const own = 1 - b.going, v = b.vy + own * 3.6 * Math.cos(t * 5.2), up = smooth(0.2, 2.4, v), down = smooth(0.1, 2.2, -v); return { coil: 1, link: 0.3, turn: Math.PI / 2 - b.facing * (0.35 * up - 0.3 * down) + 0.12 * wave(t, 1.3), y: -0.5 + 0.35 * own * Math.max(0, Math.sin(t * 5.2)), bend: 0.66 - 0.63 * up - 0.46 * down + 0.05 * wave(t, 2.6), pinna: 0.85 * down, core: 0.8 + 0.6 * up, spin: 0, fix: 1, track: 0, wander: 0, ground: 0 }; },
      // The faster it drops, the further the air presses the blades together.
      fall: (t, b) => { const fast = smooth(0.4, 5, -b.vy + (1 - b.going) * (2.6 + 1.6 * wave(t, 0.9))); return { rose: 0.7, bloom: 1.4 - 0.45 * fast + 0.05 * wave(t, 1.9), sweep: 0.3, flare: 0.05, tier: 0, gyre: 0, pitch: 1.2, yaw: 0.15 * wave(t, 0.7), spin: 0.8, y: -0.1, tilt: 6 * wave(t, 0.8), core: 1.1, track: 0, wander: 0, ground: 0 }; },
      wave: (t) => { const k = hold(t, 0, 0.4, 1.6, 2.15); return { ...GLOBE, coil: k, rose: 0.96 * (1 - k), link: 0.3, turn: (Math.PI / 2 - 0.3 * wave(t, 1.25, -0.1)) * k, y: -0.65 * k, bend: 0.12 + 0.2 * wave(t, 1.25), pinna: 0.75, core: 0.4, fix: 1, pitch: GLOBE.pitch * (1 - k), yaw: GLOBE.yaw * (1 - k), track: 0, wander: 0 }; },
      perch: (t, b) => ({ dome: 0.74, rise: 0.6 + 0.04 * wave(t, 0.16) - clamp(b.vy * 0.07, -0.2, 0.25), ball: 0.14 + 0.012 * wave(t, 0.5), pitch: 1.12, yaw: 0.22 * wave(t, 0.1), wheel: 0.8 * wave(t, 0.09, 0.25), plumb: 1, ...slid(smooth(0.14, 0.62, t)), spin: 0, y: 0.26, core: 0.8 + 0.25 * wave(t, 0.23), tilt: -3 - clamp(b.vx * 5, -12, 12), track: 0.2, wander: 0.6 }),

      "mini-idle": (t) => ({ ...GLOBE, rose: 0.84, x: -0.34, y: breathe(t), core: 0.4 + 0.12 * wave(t, 0.16), track: 0.4, wander: 0.2, ground: 0 }),
      "mini-enter": (t) => ({ ...GLOBE, ball: 0.1 + 0.2 * hump(t, 0, 0.4, 1.3), hub: 1 - hump(t, 0.05, 0.5, 1.3), hopper: 0.8 * (1 - smooth(1, 1.7, t)), rose: 0.84 * smooth(0.9, 1.7, t), burst: 1.4 * hump(t, 0, 0.5, 1.4), kink: 0, x: 0.55 - 0.89 * ease(t, 0.7), spin: 1.2 * hump(t, 0, 0.3, 1.2), core: 0.6, track: 0, wander: 0, ground: 0 }),
      "mini-enter-sleep": (t) => ({ ball: 0.5, whorl: 2.8, seam: 1.2 * (1 - ease(t, 1.3)), x: 0.5 - 0.68 * ease(t, 1.4), y: -0.1 * ease(t, 1.4), spin: 2 * (1 - ease(t, 1.6)), pitch: 0.35, core: 0.9 - 0.5 * ease(t, 1.5), light: 1 - 0.25 * ease(t, 1.5), track: 0, wander: 0, ground: 0 }),
      "mini-crabwalk": (t, b) => ({ gear: 0.84, planet: 0.8, thick: 2.6, wheel: 0, spin: 0, roll: -b.vx * 1.18, x: -0.24, yaw: -0.7, pitch: 0.1, core: 0.8, track: 0, wander: 0, ground: 0 }),
      "mini-peek": (t) => ({ flower: 0.55, petals: 6, open: 1.15 * ease(t, 0.7) + 0.2, curl: 0.5, yaw: -0.85, pitch: 0.2, x: 0.1 - 0.46 * ease(t, 0.5), core: 0.7, near: 0.3, track: 0.4, wander: 0, ground: 0 }),
      "mini-working": (t) => ({ hopper: 0.66, hub: 0, ball: 0.3, burst: 0.98 + 0.4 * smooth(0, 1.2, t % 1.8) * (1 - smooth(1.4, 1.8, t % 1.8)), kink: 0, lean: 0.4, spin: turnBy(t, 1.8, 0.45, Math.PI / 2), x: -0.38, pitch: 0.5, yaw: 0.6, core: 0.6, track: 0, wander: 0.1, ground: 0 }),
      "mini-alert": (t) => ({ ball: 0.62 + 0.1 * beat(t, 0.8, 4), seam: 0.2 + 1.2 * hump(t % 0.8, 0, 0.18, 0.75), x: -0.4 - 0.06 * beat(t, 0.8), yaw: -0.4, pitch: 0.2, core: 0.9 + 1.6 * beat(t, 0.8, 3), spin: 0.8, alarm: 0.2, track: 0.2, wander: 0, ground: 0 }),
      "mini-happy": (t) => ({ coil: 1, link: 0.28, turn: Math.PI / 2 - 0.35 * wave(t, 1.2), bend: 0.13 + 0.12 * wave(t, 1.2), pinna: 0.7, x: -0.42, y: -0.45 + 0.06 * Math.abs(wave(t, 1.2)), fix: 1, pitch: 0, core: 0.8, track: 0, wander: 0, ground: 0 }),
      "mini-sleep": (t) => ({ ball: 0.36, seam: 0.09 + 0.06 * wave(t, 0.1), whorl: 2.8, x: -0.2, y: -0.12, pitch: 0.35, spin: 0.04, core: 0.8 + 0.6 * wave(t, 0.1), light: 0.62, rate: 0.6, track: 0, wander: 0, ground: 0 }),

      listen: (t) => ({ foam: 1.02, ball: 0.135, bz: 0.6, inv: 1.1 + 0.05 * wave(t, 0.4), cell: 1, near: 0.2, voice: 0.3 + 0.2 * wave(t, 0.8), pitch: 0.24, yaw: -0.58 + 0.14 * wave(t, 0.1), core: 0.7, spin: 0.1, track: 0.8, wander: 0.2 }),
      speak: (t) => ({ speak: 1, dome: 0.84, rise: 0.32, talk: 0.42, pitch: 1.1, y: 0.42, tilt: 10, yaw: 0.35 + 0.1 * wave(t, 0.17), wheel: 0.4, spin: 0.1, core: 0.8, track: 0.4, wander: 0.2 }),
      read: (t) => ({ sponge: 0.95, cut: 0.82 - 0.8 * smooth(0, 3.4, t % 4) + 0.8 * smooth(3.5, 4, t % 4), cutyaw: 0, cutup: 0, ball: 0.22, yaw: Math.PI / 4, pitch: 0.615, spin: 0, core: 0.5, y: breathe(t), fix: 1, track: 0, wander: 0 }),
      remember: (t) => ({ think: 0.4, dome: 0.8, rise: -0.34, plumb: 1, ...slid(0.68 + 0.32 * Math.cos(t * Math.PI / 2.5)), wheel: 0.35, ball: 0.13, bz: 0.06, pitch: 0.68 + 0.04 * wave(t, 0.09), yaw: -0.2, y: 0.05, oxide: 0.12, core: 0.55, gazeX: -0.4, gazeY: 0.5, track: 0, wander: 0.1 }),
      confused: (t) => ({ gear: 0.92, gyro: 0.75 + 0.55 * wave(t, 0.23), wheel: 1.5 * wave(t, 0.31), thick: 1.2, pitch: 0.4 * wave(t, 0.19), yaw: 0.5 * wave(t, 0.27), tilt: 14 * wave(t, 0.31), core: 0.7, spin: 0.3, track: 0.2, wander: 0 }),

    },
  };
  // A change of stage is one refolding: for a moment everything is wound round the heart, the old going in, the new coming out.
  // A stage that is plumb goes in and out in a straight line instead.
  const refold = (stage) => (...a) => { const now = stage(...a); return { ...now, refold: a[0] < 0.12 && !now.plumb ? 1 : 0 }; };
  for (const name of Object.keys(def.stages)) def.stages[name] = refold(def.stages[name]);
  const look = def.look;
  def.look = (x, y, t, b) => ({ ...look(x, y, t, b), refold: t < 0.06 ? 1 : 0 });
  root.NyxPresences[def.id] = def;
  if (typeof module !== "undefined" && module.exports) module.exports = def;
})(typeof globalThis !== "undefined" ? globalThis : null);
