"use strict";

// Tempest: a storm with no planet under it. Its mood is its weather, and there are fifty-four kinds.
// The cloud is a field of distances (body) roughened by folded waves (bil), which boil upward. A ray goes straight to its edge and
// then feels its way in with short steps, so the edge is air and the middle is solid. There are three families of bodies, each with
// a program of its own, and one that has nothing to show costs nothing: the thunderhead (STORM), heaps and layers (LAYERS), and
// lenses, the cyclone and the ring (FORMS). Round them: the sky (BACK), rain and lightning (FRONT), and specks: stars, snow, hail,
// dust, embers.

(function initTempest(root) {
  const { NyxPresence } = root;
  const { clamp, smooth, beat, hump, ease, wave, TAU } = NyxPresence.tools;

  // Shared by the layers: where the heaps of cloud are, how the wind shears it, where the ground is, how lightning flickers.
  const BASE = String.raw`
vec3 cP[5];float cR[5],cH[5];
float gnd(){return clamp((-1.2-uOff.y)/(uSize*uTall),-1.5,-.7);}
float shear(float y){return x_lean*(y+.35)-uVel.x*.13*(y+.75);}
float lin(float x,float s){float i=floor(x),f=x-i;return mix(fract(sin(i*127.1+s*311.7)*43758.55),fract(sin((i+1.)*127.1+s*311.7)*43758.55),f)-.5;}
float pulse(float k){float c=fract(k);return exp(-c*11.)+.75*exp(-abs(c-.13)*42.)+.5*exp(-abs(c-.24)*50.);}
float h1(float n){return fract(sin(n*91.7+4.1)*43758.55);}
vec4 tP[4];vec2 tD;
// The thunderhead's turrets: each on its own height, each rising and sinking in its own time, and all turning with the storm.
void towers(){float H=x_high-x_foot,w=x_plate/.74,k=t_boil*.55;mat2 R=rot(x_turn);tD=vec2(cos(x_turn),sin(x_turn));vec3 u3=.5+.5*sin(vec3(k,k*.83+2.1,k*1.21+4.));
 tP[0]=vec4(-.31*w,x_foot+H*(.58+.13*u3.x),.1,.19+.05*u3.x);tP[1]=vec4(-.58*w,x_foot+H*(.3+.14*u3.y),-.02,.19+.055*u3.y);tP[2]=vec4(.37*w,x_foot+H*(.26+.14*u3.z),.13,.185+.05*u3.z);tP[3]=vec4(-.03,x_high-.1+.035*u3.x,0.,.15+.03*u3.y);
 for(int i=0;i<4;i++){tP[i].xz=vec2(tP[i].x*tD.x-tP[i].z*tD.y,(tP[i].x*tD.y+tP[i].z*tD.x)*.6);tP[i].w*=mix(.55,1.,clamp(H*1.1,0.,1.));}}
void cells(){float n=max(x_cells,1.);for(int i=0;i<5;i++){float f=float(i),w=clamp(x_cells-f,0.,1.),s=f-(n-1.)*.5,g=t_gait+f*TAU/n,k=t_gait+f*2.4;
  float up=.5+.5*sin(k);up=up*up*(3.-2.*up);vec3 a=vec3(s*x_gap,x_level+.03*sin(k*.7),.12*sin(f*2.6)),b=vec3(cos(g)*x_gap*1.7,x_level+sin(g)*x_gap*.55,sin(g)*x_gap*1.1);
  float o=clamp(x_orbit,0.,1.);cP[i]=mix(a,b,o);cH[i]=x_rise*mix(up,(.93+.07*up)*(1.-.42*fract(f*.618+.4)),x_stand)*(1.-.18*abs(s));cR[i]=max(x_puff,0.)*(.82+.3*fract(f*.618+.3))*mix(1.,.6+.5*up,x_pump)*w;
  if(x_plume>.01){float j=f*.25,sw=t_gait*1.7+f*2.5;vec3 c=vec3(.1*cos(sw)*(.35+.65*j)-x_trail_x*(j*1.15-.32)+(f-2.)*.43*x_open*(1.-min(abs(x_trail_x)*.75,.8)),x_level+.1*sin(sw)*(.35+.65*j)*(1.-.6*x_open)-x_trail_y*(j*1.15-.32)-.2*x_open*abs(f-2.)*.5,.12*sin(sw*.7+f));float l=min(length(vec2(x_trail_x,x_trail_y)),1.2);cP[i]=mix(cP[i],c,x_plume);cR[i]=mix(cR[i],mix(mix(.33,.42-.3*j,min(l,1.)),.3-.04*abs(f-2.),x_open)*w,x_plume);cH[i]*=1.-x_plume;}}}
`;

  // One family of bodies. gate: how much of it there is. bounds: the box it is in. held: it may carry a stone or a ball of plasma. twist: its skin is wound up.
  const cloud = (gate, bounds, bodies, { held = 0, twist = 0, stormy = 0, dust = 0 } = {}) => BASE + "\n#define GATE (" + gate + ")\n#define HELD " + held + "\n#define TWIST " + twist + "\n#define STORMY " + stormy + "\n#define DUST " + dust + "\n" + String.raw`#define MOOD (STORMY==1?clamp(x_mood,0.,1.):max(clamp(x_low,0.,1.)*1.25,clamp(x_drama,0.,1.)))
#define HB float(DUST)
#define BASED (DUST==1?0.:HELD==1?1.-clamp(x_low,0.,1.):TWIST==1?0.:clamp(x_tower,0.,1.))
vec3 L;vec2 fA;float fY,fL;
float sm(float a,float b,float k){float t=max(k-abs(a-b),0.)/k;return min(a,b)-t*t*k*.25;}
float body(vec3 p,out float rg){
 float D=9.;rg=1.;p.x-=shear(p.y);
` + bodies + String.raw` return D;}
${bounds}
vec3 sn(vec3 x){x=fract(x*.1591549)*2.-1.;return -4.*x*(1.-abs(x));}
float bil(vec3 p){return abs(dot(sn(p),sn(p.yzx+1.5708)));}
void main(){o=vec4(0.);if(GATE<.2||dot(u,u)>2.7)return;
 L=normalize(mix(vec3(-.6,.78,.16),mix(vec3(-.93,.16,.1),vec3(-.95,.34,-.1),STORMY==1?1.:clamp(x_drama,0.,1.)),MOOD*.8));L.xy=L.xy*rot(uTilt);
#if STORMY
 towers();
#else
 cells();
#endif

 vec3 V=vec3(0.,0.,4.2),rd=normalize(vec3(u,-4.2));float cx=cos(x_pitch),sx=-sin(x_pitch);mat3 C=mat3(1.,0.,0.,0.,cx,sx,0.,-sx,cx);vec3 ro=C*V;rd=C*rd;L=C*L;
 fA=vec2(x_fx,.05);fY=min(x_foot,-.1)+.02;if(x_tower<.3)fY=mix(x_level,fY,clamp(x_tower/.3,0.,1.));fL=max((fY-gnd())*x_funnel,.02);
 float B=1.62,bq=dot(ro,rd),ds=bq*bq-dot(ro,ro)+B*B;if(ds<=0.)return;ds=sqrt(ds);
 // Its box: how low, how high and how deep it reaches. A ray that misses it is done, the others start at its side.
 vec3 bx=bounds();vec3 iv=1./(rd+vec3(1e-5,1.1e-5,1.2e-5)),ba=(vec3(-1.7,bx.x,-bx.z)-ro)*iv,bb=(vec3(1.7,bx.y,bx.z)-ro)*iv,bn=min(ba,bb),bf=max(ba,bb);
 float t=max(-bq-ds,max(bn.x,max(bn.y,bn.z))),end=min(-bq+ds,min(bf.x,min(bf.y,bf.z)));if(t>end)return;float jt=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 const mat3 M=mat3(.36,.48,-.8,-.8,.6,0.,.48,.64,.6);
 // The light: what comes from the sun, from the sky, and from inside
 float du=clamp(x_dusk,0.,1.),mk=clamp(x_murk,0.,1.),fi=max(x_fire,0.);vec3 K=mix(vec3(1.26,1.21,1.12),vec3(1.46,1.0,.56),du)*(1.-.84*mk)*mix(vec3(1.),vec3(.66,.82,1.16),clamp(max(x_night,x_blue),0.,1.)),A=mix(mix(vec3(.07,.1,.17),vec3(.1,.15,.34),du),vec3(.035,.062,.07),mk*.8)*(1.-.5*min(fi,1.));
 float md=clamp(STORMY==1?x_mood:DUST==1?0.:x_drama,0.,1.);K=mix(K,vec3(1.75,1.02,.5)*(1.-.8*mk),md);A=mix(A,vec3(.11,.17,.3)*(1.-.45*mk),md);
 vec3 alb=mix(vec3(1.),vec3(.8,.54,.31),clamp(x_sand,0.,1.))*(1.-.62*min(fi,1.));
 vec3 g0=vec3((h1(floor(t_storm)*1.3)-.5)*.9,(h1(floor(t_storm)*2.1+3.)-.25)*.5,.12),g1=vec3((h1(floor(t_storm*.77+.4)*1.7+9.)-.5)*1.1,(h1(floor(t_storm*.77+.4)*2.3+5.)-.3)*.55,.1),g2=vec3(x_gx,x_gy,.12);
 float f0=pulse(t_storm)*x_flick*step(.25,h1(floor(t_storm)*3.1+1.)),f1=pulse(t_storm*.77+.4)*x_flick*step(.45,h1(floor(t_storm*.77+.4)*4.3+2.)),f2=max(x_glow,0.);
 // A stone of ice, or a ball of plasma, that hangs in it
 vec3 sc=vec3(x_stx,x_sty,.05);float sR=mix(.27,.2,step(x_stone,x_ball))*clamp(x_stone+x_ball,0.,1.2),ts=99.;vec3 sC=vec3(0.);

#if HELD
 if(sR>.02){vec3 oc=ro-sc;float b=dot(oc,rd),q=b*b-dot(oc,oc)+sR*sR;if(q>0.){ts=-b-sqrt(q);vec3 n=(oc+rd*ts)/sR,vn=n*C;float nv=max(vn.z,0.),fr=pow(1.-nv,3.);
   if(x_stone>x_ball){vec3 r=reflect(rd,n);float on=length(vn.xy)*(1.-.25*vn.z);float ring=.5+.38*sin(on*30.+2.6*ns(n*2.6)),mil=.45+.35*ring*smoothstep(1.,.5,on)+.3*smoothstep(.42,.2,on);float lum=ns(n*3.2+7.);vec3 m2=normalize(n+.55*vec3(lum-.5,ns(n*3.2+17.)-.5,ns(n*3.2+27.)-.5));
     float ba=max(dot(n,-L),0.),di=max(dot(m2,L)*.62+.38,0.);sC=mix(vec3(.42,.58,.7),vec3(1.,1.06,1.1),mil)*di*K*1.02+vec3(.5,.78,1.)*pow(ba,2.)*.55+vec3(.75,.9,1.)*fr*.45+vec3(1.8)*pow(max(dot(reflect(rd,m2),L),0.),60.)+A*.6;}
   else{float w=0.;vec3 k=n*3.;k.xy=k.xy*rot(uT*.7);for(int i=0;i<3;i++){float e=abs(ns(k+uT*.9)-.5);w+=.018/(e+.018)*(.9-.2*float(i));k=M*k*1.7;}sC=vec3(1.5,.72,.2)*(.4+.9*nv)+vec3(1.6,1.25,.8)*w*.6+vec3(2.2,1.7,1.)*pow(nv,5.);sC*=x_ball;}}}
#endif
 float c=cos(t_spin),s=-sin(t_spin),bump=max(x_bump,0.)*(STORMY==1?.12:.19),ex=mix(1.9,.38,clamp(x_soft,0.,1.)),W=mix(.045,.19,clamp(x_soft,0.,1.));
 vec3 cb=vec3(1.+min(x_comb,0.)*-.7,1.,1.);cb=x_comb>0.?mix(vec3(1.),vec3(.28,1.5,1.),min(x_comb,1.)):mix(vec3(1.),vec3(1.35,.3,1.2),min(-x_comb,1.));
 float ga=.73*clamp((.5-GATE)/.3,0.,1.);ex*=1.-.8*ga; // the last of it is thin, and full of holes; until then it is whole, so that one body stands while another grows in it
 vec3 p=ro+rd*t,e=vec3(0.);float tr=1.,d0=0.,big=0.,dep=0.,sh=0.,cav=0.,cv0=0.;vec3 col=vec3(0.);int st=0;bool first=true;
 for(int i=0;i<46;i++){
  vec3 q=p+e;float rg;float d=body(q,rg);
  if(d<bump*rg&&(st==0||st==1)){vec3 w=q;w.x-=shear(w.y);w.xz=vec2(w.x*c-w.z*s,w.x*s+w.z*c);
   if(x_stria>.01){float a=atan(w.z,w.x);d-=x_stria*.05*rg*(abs(sin(w.y*15.+a+uT*.2))+.4*abs(sin(w.y*37.+a*3.)))*smoothstep(.55,.2,q.y);}

#if TWIST
   if(x_gyre>.01){float g=2.1*log(max(length(w.xz),.06))*min(x_gyre,1.);w.xz=w.xz*rot(-g);}
#endif
   w.y-=t_boil*.12;w.x-=t_run;w*=cb*5.;float n=bil(w);w=M*w*2.07+n*.6+uT*.05;float n2=bil(w);w=M*w*2.13+n2*.45;float bm=bump*rg;d+=bm*(.48-n*.56-n2*.26)+ga*.26*n;
   if(st==0&&d<.05){float n3=bil(w);d-=bm*.13*n3;cav=n2*.62+n3*.55;if(d<.03){w=M*w*2.2+n3*.3;float n4=bil(w);d-=bm*(.07+.12*x_rag)*(n4-.4);cav+=n4*.18;}}else d-=bm*.07;}
  bool lit=st==1;
  if(st==0){if(d>0.){t+=max(d*(d>.1?1.25:1.),.022+.01*x_soft+HB*.012+.03*ga);p=ro+rd*t;if(t>ts||t>end)break;}else{d0=d;cv0=cav;if(first){t+=d*.9;p=ro+rd*t;d0=max(d,-.016);}if(dep>.8+.7*x_soft)lit=true;else if(first){st=2;e=L*.3;}else{st=1;e=L*.085;}}}
  else if(st==2){big=clamp(-d*(2.6+2.4*md)+.05,0.,1.)*.8;first=false;st=3;e=L*.72;}
  else if(st==3){big=1.-(1.-big)*(1.-clamp(-d*(4.+3.*md)+.1,0.,1.)*(.72+.2*md));st=1;e=L*.085;}
  else sh=clamp(-d/.085+.12,0.,1.);
  if(lit){float den=min(-d0/W,1.);
#if DUST
   {float k=smoothstep(-1.02,.55,p.x*x_wedge+.5*(ns(vec3(p.x*2.6+t_run*3.*x_wedge,p.y*7.,1.))-.5)-.25*max(p.y-gnd()-.5,0.));den*=mix(1.,k*k*.62*smoothstep(1.3,.85,abs(p.x)),x_haboob);}
#endif
#if STORMY
   {float k=dot(p.xz-vec2(shear(p.y),0.),tD)/max(x_crown,.3);den*=mix(1.,.55*smoothstep(.25,.8,ns(vec3(p.x*2.+uT*.04,p.y*17.,p.z*4.))),smoothstep(.3,.95,k)*smoothstep(x_high-.45,x_high-.25,p.y)*step(x_split,.02));}
#endif
   float a=1.-exp(-den*ex);dep+=den;
   float hy=smoothstep(-.75,.7,p.y),T=exp(-sh*1.9)*(1.-(.88+.1*md)*big)*1.*mix(1.,mix(.55,1.12,clamp(cv0,0.,1.)),min(x_bump,1.))*mix(1.,
#if HELD
    mix(1.,mix(.38,1.,smoothstep(x_level-.2-.12*x_sand,x_level+.2+.18*x_sand,p.y)),x_heavy)*1.
#else
    mix(.22,1.,smoothstep(x_foot-.08,mix(x_foot,x_high,.7),p.y))
#endif
    ,BASED);
   float pow_=mix(.72,1.,min(dep*.5,1.)); // light has not yet scattered in the thinnest edge: it is a little darker from the front
   float sd=mix(1.,smoothstep(.5,-.52,p.x-shear(p.y)-.2*p.y),md);T*=mix(.12,1.,sd);
   vec3 cc=K*mix(vec3(.4,.55,1.05),vec3(1.),sd)*mix(vec3(1.),mix(vec3(.72,.56,.66),vec3(1.),smoothstep(-.4,.35,p.y)),md)*(T*pow_+.11*exp(-sh*.5)*(1.-big)*sd)+A*(.3+1.05*hy)*(1.-.55*sh)*(1.-.5*big);
   cc+=x_behind*mix(.25,1.,sd)*mix(vec3(1.5,1.42,1.3),vec3(2.,1.05,.5),du)*exp(-dep*1.5)*(.35+.65*smoothstep(-.6,1.,dot(normalize(u+1e-3),normalize(vec2(x_sx,x_sy)+1e-3))));
   cc*=alb;
   if(fi>.01){float lo=smoothstep(.75,-.9,p.y);cc+=vec3(2.1,.36,.05)*fi*(lo*lo*(.25+.9*sh)+.0)*(.55+.45*sin(p.x*7.+uT*2.7)*sin(p.y*5.-uT*3.1));}
   vec3 v0=p-g0,v1=p-g1,v2=p-g2;float in_=.45+.55*sh;
   cc+=mix(vec3(.78,.86,1.38),vec3(1.,.85,2.2),md)*in_*(f0*.052/(dot(v0,v0)+.026)+f1*.052/(dot(v1,v1)+.026))+mix(vec3(.75,.85,1.5),fi>.3?vec3(2.4,.35,.12):vec3(1.7,.85,.3),clamp(x_amber+fi*2.,0.,1.))*in_*f2*.075/(dot(v2,v2)+.028);

   col+=cc*a*tr;tr*=1.-a;if(tr<.1){tr=0.;break;}t+=.041+.03*x_soft+HB*.06+.07*ga+.012*jt*step(dep,1.)+.02*min(dep,2.);p=ro+rd*t;st=0;e=vec3(0.);}
 }

#if HELD
 if(ts<98.&&tr>.02&&t>=ts-.02){float ed=smoothstep(1.,.93,length((ro+rd*ts-sc-rd*dot(ro+rd*ts-sc,rd)))/sR);col+=sC*tr*ed;tr*=1.-ed*(x_stone>x_ball?.96:.9);}
#endif
 float al=1.-tr;
#if DUST
 // It is gone before the drawn circle ends; more so while it swings over to the other side and is wide.
 {float w=min(abs(x_wedge),1.),k=smoothstep(1.6,mix(1.15,1.47,w*w),length(u));tr=1.-al*k;col*=k;al*=k;}
#elif STORMY
 {float k=smoothstep(1.62,1.46,length(u));tr=1.-al*k;col*=k;al*=k;}
#endif
 col*=mix(.3,1.,min(uW,1.2));
 float n=uF<.985?smoothstep(-.06,.06,uF*1.35-.15-(ns(vec3(u*6.,1.))*.7+ns(vec3(u*21.,4.))*.3)):1.;
 vec3 tc=1.-exp(-max(col,0.)/max(al,1e-3)*1.35);col=-log(max(1.-tc*al,1e-3))/1.35; // what a thin edge looks like after the tone curve is what it is before it
 al=(1.-pow(1.-al,1.7))*smoothstep(.73,.1,ga);col*=smoothstep(.73,.1,ga);o=vec4(col*n,al*n);}
`;

  const STORM = cloud("x_tower", `vec3 bounds(){return vec3(min(x_foot-.34,x_funnel>.01?gnd()-.25:9.),x_high+.34,max(max(x_crown*abs(sin(x_turn)),max(x_plate*.53,x_girth*1.3)+.03),x_thick*1.3)+.22);}`, String.raw` if(x_tower>.01){
  vec3 q=p;float yb=x_foot,yt=x_high,H=max(yt-yb,.1),pl=max(x_plate,.05),g=max(x_girth,.02);float sp=max(x_split,0.);if(sp>.002)q.x=sqrt(q.x*q.x+.004*min(sp*9.,1.))-sp;
  // the broad base, flat underneath; the body that narrows as it goes up; the turrets on its flank; the anvil, blown out to one side
  float d=length(vec2(max(length(q.xz*vec2(1.,1.9))-pl+.13,0.),(q.y-yb-.11)*(q.y<yb+.11?1.35:.85)))-.14;
  float h=clamp((q.y-yb-.16)/max(H-.3,.08),0.,1.);vec3 a=q-vec3((-.05+.1*h)*tD.x,yb+.16+h*max(H-.3,.02),0.);a.z*=1.15;d=sm(d,length(a)-g*mix(1.42,.86,h),.16);
  d=sm(d,length(q-tP[0].xyz)-tP[0].w,.07);d=sm(d,length(q-tP[1].xyz)-tP[1].w,.08);d=sm(d,length(q-tP[2].xyz)-tP[2].w,.08);d=sm(d,length(q-tP[3].xyz)-tP[3].w,.09);
  float cr=max(x_crown,0.),l=dot(q.xz,tD),k=clamp((l+.15)/(cr+.15),0.,1.),th=mix(.36,.0,pow(k,.7))*min(cr*2.5,1.);a=vec3(max(l-cr,-l-.2),abs(q.y-yt-.05-.03*k+th)-th,abs(dot(q.xz,vec2(-tD.y,tD.x)))-.26-.1*k)+.035;d=sm(d,(length(max(a,0.))-.035)*.85,.2);
  d=sm(d,length((q-vec3(-.2*tD.x,yb-.05,.02))*vec3(.62,1.35,.8))-.12*min(pl*2.,1.),.07);
  rg=mix(1.,.5,smoothstep(.08,.4,l)*smoothstep(yt-.45,yt-.25,q.y));D=d*.94+max(1.-x_tower*2.,0.)*.05;}
 if(x_funnel>.01){float y=p.y,k=(fY-y)/max(fL,.05),kk=clamp(k,0.,1.);vec2 c=fA+vec2(x_rope*(.17*sin(y*4.3+uT*.9)+.07*sin(y*9.1-uT*1.3)),x_rope*.1*cos(y*4.+uT*.8))*smoothstep(0.,.6,kk);c.x-=uVel.x*.2*kk*kk;
  float R=max(x_thick,.01)*(.16+.3*(1.-kk)+.75*pow(1.-kk,4.));R*=mix(1.,smoothstep(1.,.45,kk),smoothstep(1.02,.9,x_funnel));float d=(length(p.xz-c)-R)*.8;d=max(d,max(y-fY-.12,fY-fL-y));rg=mix(rg,mix(.17,.06,kk),smoothstep(.0,-.09,y-fY)*smoothstep(R+.42,R+.24,length(p.xz-c)));D=sm(D,d,.1+.1*(1.-kk));}

`, { stormy: 1 });

  const LAYERS = cloud("max(x_cells,x_bank)", `vec3 bounds(){float o=clamp(x_orbit,0.,1.),lo=9.,hi=-9.,z=.1;if(x_bank>.01){lo=x_level-x_deep*(1.+.75*abs(x_wedge))-.25-x_spill*.5-x_ripple*.1;hi=x_level+x_deep+.27+x_ripple*.55+x_crest*.25;z=x_shelf*.9+x_deep+.16+x_spill*.1;}
 if(x_cells>.01){float m=x_puff*1.15+.2;lo=min(lo,x_level-o*x_gap*.55-m);hi=max(hi,x_level+o*x_gap*.55+max(x_rise,0.)*1.25+m);z=max(z,m+.12+o*x_gap*1.1);if(x_plume>.01){float e=x_trail_y;lo=min(lo,x_level-x_plume*(max(.85*e,-.34*e)+.6+.2*x_open));hi=max(hi,x_level+x_plume*(max(.34*e,-.85*e)+.6));z=max(z,.68);}}
 if(x_stone+x_ball>.01){lo=min(lo,x_sty-.36);hi=max(hi,x_sty+.36);z=max(z,.4);}return vec3(lo,hi,z);}`, String.raw` if(x_cells>.01){float kk=.13+.2*x_plume;rg=1.+.3*x_plume;for(int i=0;i<5;i++){if(cR[i]<.02)continue;vec3 q=p-cP[i];float k=clamp(q.y/max(cH[i],1e-3),0.,1.)*step(.001,cH[i]);q.y-=k*cH[i];if(q.y<0.)q.y*=1.+.5*(1.-clamp(x_orbit*.5,0.,1.));D=sm(D,length(q)-cR[i]*(1.-.25*k),kk);}}
 if(x_bank>.01){
  vec3 q=p-vec3(0.,x_level,0.);float dp=max(x_deep,.03),sx=max(x_span,.1);
  float s=clamp(q.x/sx,-1.,1.);dp*=1.-abs(x_wedge)*(.5-.5*s*sign(x_wedge+1e-4))*.86;if(abs(x_wedge)>.01)q.y+=(max(x_deep,.03)-dp)*.8;
  float zz=max(x_shelf,0.)*.9;q.y-=x_ripple*(.42*dot(q.xz,q.xz)-.2);vec2 hb=vec2(max(sx-dp,.01),zz);float rc=min(hb.x,hb.y)*.96;float d=length(vec2(max(length(max(abs(q.xz)-hb+rc,0.))-rc,0.),q.y<0.?q.y*(1.+x_flat):q.y))-dp;
  if(x_crest>.01){float la=.62,X=q.x-t_run,ci=floor(X/la),at=(ci+.5)*la+t_run;vec2 c=vec2(X-(ci+.5)*la,q.y-dp);float z=.72+.5*h1(ci+3.);c/=z;float a=x_crest*mix(1.6,5.4,smoothstep(-.8,.75,at/sx))*exp(-dot(c,c)*17.)*smoothstep(.31,.19,length(c))*smoothstep(sx+.05,sx-.32,abs(at));c=c*rot(-a)*z; // each its own height; it rises on the left, curls and breaks on the right
   float yy=mix(q.y,c.y+dp,smoothstep(-dp*1.1,-dp*.2,q.y)),hx=max(length(max(abs(q.xz)-hb+rc,0.))-rc,0.);float d2=length(vec2(hx,yy))-dp;float d3=length(vec2(hx,(q.y+dp*.62)*1.3))-dp*.5;d=sm(d2*.8,d3,.07);}
  if(x_ripple>.01){float l=length(q.xz*vec2(1.,1.15));d-=x_ripple*(.012+.05*uV+.03)*sin(l*25.+uT*5.)*smoothstep(1.1,.7,l);}
  if(x_hole>.01)d=-sm(-d,length(q.xz*vec2(1.,1.15))-x_hole,.12);
  if(x_spill>.01){float e=(.5+.32*sin(p.x*6.+.6)+.18*sin(p.x*13.+2.))*x_spill*.5,y=p.y-x_level+.12;e*=1.+.22*sin(t_pour*.4+p.x*4.);vec2 h=vec2(abs(p.x)-sx*.86,abs(y+e*.5)-e*.5);float f=(length(vec3(max(h,0.),p.z-x_puff-.02+y*.12))-.075-.03*x_spill*sin(y*17.+t_pour+2.*sin(p.x*5.)))*.7;rg=mix(rg,.45,smoothstep(-.1,-.2,y));d=sm(d,f,.12);} // tongues of it run down over the edge, one swell after another
  D=sm(D,d*.86+max(1.-x_bank*2.2,0.)*.3,.16);}
`, { held: 1 });

  const DUST = cloud("x_haboob", `vec3 bounds(){return vec3(gnd()-.2,gnd()+1.72,.58);}`, String.raw` if(x_haboob>.01){ // a wall of dust: steep in front, where it rolls up and over, and thinning away behind
  float s=p.x*clamp(x_wedge*1.03,-1.,1.),y=p.y-gnd(),ht=1.42*exp(-max(.62-s,0.)*1.35)*(.93+.07*sin(p.x*5.-t_run*6.)),a=y-ht,b=s-.66-.16*smoothstep(.15,.95,y)+.1*sin(y*5.+t_run*5.)*.5;
  float k=max(.3-abs(a-b),0.)/.3,d=(max(a,b)+k*k*.075)*.66;d=max(d,abs(p.z)-.36);d=max(d,(abs(p.x)-1.08)*.8);
  for(int i=0;i<3;i++){float f=fract(t_run*.8+float(i)/3.),g=f*2.2;vec3 c=vec3(s-(.62+.16*sin(g*1.3))+max(f-.62,0.)*1.5,y-.12-1.12*sin(min(g,1.57)),p.z-.2*sin(float(i)*2.4));d=sm(d,length(c)-.27*sin(f*3.1416),.07);}
  rg=mix(1.35,1.,smoothstep(-.6,.5,s));D=sm(D,d+max(1.-x_haboob*2.,0.)*.06,.1);}
`, { dust: 1 });

  const FORMS = cloud("max(x_lens,max(x_gyre,x_clear))", `vec3 bounds(){float lo=9.,hi=-9.,z=.1;if(x_lens>.01){lo=-.78;hi=.72;z=1.1;}if(x_gyre>.01){lo=min(lo,-.5);hi=max(hi,.5);z=1.45;}if(x_clear>.01){float r=x_clear*.86+x_rim+.28;lo=min(lo,.05-r);hi=max(hi,.05+r);z=max(z,(x_rim+.3)*1.3);}return vec3(lo,hi,z);}`, String.raw` if(x_lens>.01){for(int i=0;i<4;i++){float f=float(i),w=clamp(x_lens-f,0.,1.);if(w<.02)continue;float R=(.98-.13*f+.1*sin(f*2.4+.5))*w;vec3 q=p-vec3(.07*sin(f*2.3+uT*.3),f*.275-.46+.02*sin(uT*.5+f),0.);q.y+=q.x*.06*sin(f*3.+uT*.23)+dot(q.xz,q.xz)*.12;float h=(.17-.015*f)*w,ro=(R*R+h*h)/(2.*h);D=sm(D,length(vec3(q.x,abs(q.y)+ro-h,q.z*1.1))-ro,.03);}}
 if(x_gyre>.01){vec3 q=p;float r=length(q.xz),a=atan(q.z,q.x)-t_spin,lr=log(max(r,.06)),e=max(x_eye,.02);
  float b1=cos(2.*a+4.6*lr),b2=cos(5.*a+8.*lr+1.3*b1),out_=smoothstep(.34,.95,r);float wal=exp(-pow((r-e*1.9)/.11,2.));
  float th=.085+.12*wal+(.06*b1+.022*b2)*(.5+.5*out_)-out_*(.075-.055*b1);float yc=.1-.2*r*r+.07*wal;
  float d=max(abs(q.y-yc)-th,(r-1.28)*.9)*.62;float wl=e*(.8+1.5*smoothstep(-.12,.26,q.y-yc+.04));d=-sm(-d,(r-wl)*.7,.04);rg=.5;D=sm(D,d+max(1.-x_gyre*2.2,0.)*.2,.12);}
 if(x_clear>.01){vec2 q=p.xy-vec2(0.,.05);float R=x_clear*.86,a=atan(q.y,q.x);D=sm(D,(length(vec2(length(q)-R,p.z*.8))-max(x_rim,.02)-.045*sin(a*5.+uT*.2)-.03*sin(a*3.-uT*.13))*.9,.15);}
`, { twist: 1 });

  const BACK = BASE + String.raw`
vec3 spec(float x){return clamp(vec3(smoothstep(.45,.72,x)+.45*smoothstep(.16,.0,x),smoothstep(.18,.42,x)*smoothstep(.86,.6,x),smoothstep(.5,.22,x)),0.,1.);}
void main(){o=vec4(0.);float r0=length(u);if(r0>1.75)return;vec3 c=vec3(0.);float a=0.;vec2 sp=vec2(x_sx,x_sy);
 if(x_night>.01){float cl=smoothstep(0.,.4,x_clear),R=x_sky*smoothstep(.06,.6,x_night);R=mix(R,min(R,x_clear*.86+.04),cl);float y0=mix(mix(x_level-.4*x_deep,x_foot+.12,smoothstep(.15,.5,x_tower))+R,.05,cl),m=smoothstep(R,R-.07,length(u-vec2(0.,y0))+.03*(ns(vec3(u*5.,2.))-.5))*smoothstep(0.,.1,x_night);a=.95*m;c=mix(vec3(.012,.018,.05),vec3(.028,.046,.12),smoothstep(.9,-.8,u.y))*a;} // a piece of night with an edge to it, that comes up from behind the cloud that is there and goes down behind it (in the ring it opens from the middle): a soft or half clear one is a grey smudge on white
 if(x_veil>.01){float m=smoothstep(1.35,.35,length((u-vec2(0.,-.15))*vec2(.95,1.))+.25*ns(vec3(u*2.4+vec2(uT*.2,0.),uT*.2)))*x_veil;c=mix(c,vec3(.16,.2,.27),m);a=max(a,m*.62);}
 if(x_sun>.01||x_dogs>.01){vec2 d=u-sp;float r=length(d),out_=smoothstep(1.6,.5,r0);vec3 w=mix(vec3(1.5,1.36,1.1),vec3(1.7,.86,.38),clamp(x_dusk,0.,1.));
  float disc=smoothstep(.115,.1,r)*smoothstep(gnd(),gnd()+.1,u.y)*smoothstep(.35,.75,x_sun)/max(x_sun,.35);c+=x_sun*(w*(1.7*disc+.42*exp(-max(r-.1,0.)*5.5)+.1*exp(-r*1.6)*out_)+vec3(1.2)*disc*.6);a=max(a,x_sun*(disc+.55*exp(-max(r-.1,0.)*5.)));
  if(x_dogs>.01){float R=.8,x=(r-R)/.13;vec3 rb=vec3(1.,.55,.3)*exp(-pow((x+.1)*4.,2.))+vec3(.85,.85,.6)*exp(-pow((x-.22)*3.4,2.))+vec3(.45,.62,1.)*exp(-pow((x-.62)*2.6,2.));
   float dg=0.;for(int i=0;i<2;i++){vec2 q=d-vec2(i==0?-R-.02:R+.02,0.);float s=i==0?-1.:1.;dg+=exp(-q.y*q.y*60.)*exp(-pow((q.x*s-.02)/(q.x*s>0.02?.17:.055),2.));}
   vec3 dc=mix(vec3(1.7,.55,.2),vec3(1.1,1.25,1.5),smoothstep(-.07,.13,r-R));c+=x_dogs*(rb*.3*(.6+.4*abs(d.x)/max(r,1e-3))+dc*dg*1.5+vec3(.9,.92,1.)*exp(-pow(d.y/.014,2.))*.2*smoothstep(1.3,.3,abs(d.x)));
   c+=x_dogs*vec3(1.2,1.1,.95)*.35*exp(-pow(d.x/.03,2.))*exp(-abs(d.y)*2.2);}}
 if(x_rays>.01){vec2 d=u-vec2(x_rx,.52);float an=atan(d.x,-d.y)-x_raylean,l=length(d);float n=ns(vec3(an*19.,uT*.16,1.))*.45+ns(vec3(an*37.,uT*.11,4.))*.4+ns(vec3(an*70.,uT*.2,7.))*.15;n=smoothstep(.44,.7,n);
  float rim=smoothstep(1.72,1.35,r0),v=exp(-an*an*9.)*smoothstep(.22,.5,l)*smoothstep(gnd()+.0,gnd()+.3,u.y+.12*n)*rim;float pool=rim*exp(-pow((u.y-gnd()-.03)/.04,2.)-pow((u.x-x_rx-tan(clamp(x_raylean,-1.,1.))*1.7)/.34,2.));
  float air=v*.3*x_rays,g=min((v*n*.75+pool*.8)*x_rays,.9);c=mix(mix(c,vec3(.16,.11,.09),air),vec3(1.5,.92,.36),g);a=mix(mix(a,1.,air),1.,g);} // shafts, and darker air between them
 if(x_bow>.01){vec2 d=u-vec2(x_bx,-.62);float r=length(d),R=1.32,x=(r-R)/.15;float fade=smoothstep(gnd()-.02,gnd()+.3,u.y)*x_bow*(.75+.25*ns(vec3(u*4.,uT*.1)));
  if(abs(x)<4.){vec3 k=spec(clamp(x,0.,1.))*smoothstep(-.02,.12,x)*smoothstep(1.02,.86,x);float x2=(r-R-.31)/.2;vec3 k2=spec(clamp(1.-x2,0.,1.))*smoothstep(0.,.2,x2)*smoothstep(1.,.8,x2);
   c+=(k*.95+k2*.13)*fade+vec3(.12,.13,.15)*smoothstep(0.02,-.5,x)*smoothstep(-4.,0.,x)*fade;a=max(a,fade*max(.55*max(k.r,max(k.g,k.b)),.09*max(k2.r,max(k2.g,k2.b))));}}
 if(x_tail>.01){float y=u.y-x_level,X=(u.x-shear(u.y))/(1.+.22*y),k=y/(.45+1.5*ns(vec3(X*6.,3.,uT*.12)));float s=ns(vec3(X*34.,y*1.1-t_fall*.45,1.))*.55+ns(vec3(X*76.,y*1.6-t_fall*.7,4.))*.45;s=smoothstep(.34,.74,s)*smoothstep(-.12,.1,y)*exp(-k*k*2.2)*smoothstep(.78,.4,abs(X))*smoothstep(1.7,1.2,r0)*x_tail*.8;c=mix(c,vec3(.36,.47,.72),s);a=mix(a,1.,s);} // ice combed out above what falls
 if(x_aur>.01){for(int i=0;i<3;i++){float f=float(i),x=u.x+.13*sin(u.y*1.3+f)+.05*sin(uT*.4+f*2.);float yb=-.46+f*.2+.13*sin(x*2.3+uT*.33+f*1.7)+.055*sin(x*5.7-uT*.47+f);float y=u.y-yb;float fd=x*9.+2.2*sin(x*2.3+uT*.33+f*1.7);float ry=ns(vec3(fd*1.4,uT*.35,f))*.55+ns(vec3(fd*4.6,uT*.8,f+5.))*.45;
   float bar=.5+.5*sin(floor((x+2.)*7.)*2.3+uT*7.),hgt=.16+.2*ry+uV*(.18+.75*ry*bar)+.18*(1.-uM);float e=smoothstep(-.03,.025,y)*exp(-max(y,0.)/hgt)*(.18+1.35*ry*ry)*smoothstep(1.28,.35,abs(u.x))*smoothstep(1.7,1.2,u.y);
   vec3 k=mix(vec3(.12,1.15,.5),vec3(.62,.2,1.05),smoothstep(.12,.75,y/max(hgt*2.4,.1)));k=mix(k,vec3(.9,.25,.5),exp(-pow((y)/.03,2.))*.55);c+=k*e*x_aur*(.85-.2*f);a=max(a,e*x_aur*.35);}}
 if(x_sprite>.01){float y0=.78;for(int i=0;i<4;i++){float f=float(i),sd=f*7.7+floor(x_seed+.5)*3.1,x0=(f-1.5)*.31+.16*(h1(sd)-.5)+x_sprx,h=.42+.34*h1(sd+1.),k=(u.y-y0)/h;if(k<-.5||k>1.35)continue;float x=u.x-x0;
   float col_=exp(-pow(x/(.012+.012*k),2.))*smoothstep(-.4,.1,k)*smoothstep(1.02,.8,k);float te=0.,up=0.;for(int j=0;j<5;j++){float g=float(j)-2.;te+=exp(-pow((x-g*(.02+.075*max(.55-k,0.)*1.6)-.03*lin(k*5.,sd+g)-.01*lin(k*17.,sd+g+9.))/.0075,2.));up+=exp(-pow((x-g*(.004+.06*max(k-.45,0.)*1.5)-.02*lin(k*7.,sd+g+4.))/.012,2.));}
   te*=smoothstep(-.5,.1,k)*smoothstep(.62,.35,k);up*=smoothstep(.4,.62,k)*smoothstep(1.12,.85,k);float halo=exp(-pow(x/.1,2.)-pow((k-.8)/.22,2.));
   vec3 s=vec3(1.9,.36,.32)*(up*.42+col_*.7)+mix(vec3(.7,.3,1.4),vec3(2.1,.4,.42),smoothstep(-.3,.45,k))*te*.55+vec3(1.3,.16,.14)*halo*.5;s*=x_sprite*(.35+.8*h1(sd+2.));c+=s;a=max(a,min(max(s.r,s.b)*.35,.6));}
  c+=x_sprite*vec3(.8,.12,.12)*exp(-pow((u.y-1.45)/.07,2.)-u.x*u.x*4.)*.5;}
 if(x_moon>.01){float mo=x_moon*smoothstep(.5,.59,x_night);vec2 d=u-vec2(x_mx,x_my);float r=length(d)/.15,l=smoothstep(1.03,.95,r),s=smoothstep(-.06,.12,length(d/.15-vec2(.42,.2))-.93);float t=.72+.28*ns(vec3(d*17.,3.));c=mix(c,vec3(1.,.96,.86)*(1.05*t*s+.03),l*mo*step(.02,s+.02));c+=vec3(.5,.56,.72)*exp(-max(r-1.,0.)*1.1)*.17*mo;a=max(a,l*mo*(s*.95+.0));}
 float W=mix(.3,1.,min(uW,1.2))*smoothstep(0.,.8,uF);o=vec4(max(c,0.)*W,clamp(a,0.,1.)*smoothstep(0.,.8,uF));}
`;

  // Weather with no body: a mackerel sky in streets, and the under side of an anvil in the last sun.
  const SKY = BASE + String.raw`
void main(){o=vec4(0.);float rw=clamp(x_rows,0.,1.),pc=clamp(x_pouch,0.,1.);if(max(rw,pc)<.02||dot(u,u)>2.6)return;vec3 c=vec3(0.);float a=0.;
 if(rw>.02){float v=u.y+.07*u.x*u.x+1.55,r=4.6-3.9*log(v/.72),X=u.x/v*1.5;vec2 w=vec2(X+.22*sin(r*1.7),r);float dr=uT*.05;
  vec3 q=vec3(w.x*5.2-dr,w.y*2.3,uT*.06);float e=ns(q)*.55+ns(q*vec3(2.2,2.1,1.)+7.)*.3+ns(q*vec3(4.7,4.3,1.)+3.)*.15;vec3 l=vec3(-.34,-.3,0.);float f=ns(q+l)*.55+ns((q+l)*vec3(2.2,2.1,1.)+7.)*.3;
  float st=.5+.5*cos(TAU*(r+.16*sin(X*3.)));float un=smoothstep(-.25,.8,sin(TAU*(r+.16*sin(X*3.))));float d=smoothstep(.44,.8,e*.8+st*.5)*smoothstep(1.12,.5,length(u*vec2(.86,1.12))+.42*(ns(vec3(u*2.6,2.))-.5));
  float lit=clamp(.62+(e-.15*.5-f)*4.2,0.,1.);float y=r-x_scany,g=exp(-y*y*9.)*(exp(-pow((u.x-x_scanx)*3.6,2.))+.2*smoothstep(.1,-.15,u.x-x_scanx)*smoothstep(-1.4,-.2,u.x-x_scanx))*x_scan;
  a=(1.-exp(-d*2.4))*.96;c=mix(vec3(.07,.1,.23),vec3(.86,.76,.74),clamp(lit*.8+.25*st-.62*un,0.,1.));c=mix(c,vec3(2.1,1.02,.2)*(1.05-.55*un),min(g*1.1,.95))*a;float w1=smoothstep(.1,.6,rw);c*=w1;a*=w1;} // rows with a dark under side; the light turns a row to gold
 if(pc>.02&&length(vec2(u.x*.78,u.y*1.1-.09))<.98*smoothstep(0.,.7,pc)+.65){vec2 z=u-vec2(0.,.08);float v=max(z.y+1.45,.3);vec2 w=vec2(z.x/v*2.7,3.1*log(v));w+=.2*vec2(ns(vec3(w*.9,uT*.03))-.5,ns(vec3(w*.9+9.,uT*.03))-.5)*2.;w+=.1*(vec2(ns(vec3(w*2.6,3.)),ns(vec3(w*2.6,7.)))-.5);w.y-=uT*.12;w.x+=uT*.03;vec2 g=vec2(0.);float h=0.,sum=0.;float j0=floor(w.y);
  for(int y=-1;y<=1;y++){float iy=j0+float(y),of=.5*mod(iy,2.)+.13*sin(iy*2.3),ix0=floor(w.x-of);for(int x=-1;x<=1;x++){float ix=ix0+float(x),n=h1(ix*3.7+iy*17.3),m=h1(ix*7.1+iy*5.9+3.);vec2 e=vec2(w.x-of-ix-.5-.62*(n-.5),w.y-iy-.5-.62*(m-.5));float s=.5+.5*m*m+.42*sin(uT*1.5+n*6.3),q=s-1.8*dot(e,e),b=exp(q*4.6)*pow(max(1.-e.x*e.x*.7,0.)*max(1.-e.y*e.y*.7,0.),2.)+1e-5;sum+=b;h+=q*b;g-=3.6*e*b;}}g/=sum;h/=sum;
  vec3 t3=vec3(z*5.5-vec2(0.,uT*.1),uT*.12);float n1=fb(t3),n2=fb(t3*2.7+5.),nl=fb(t3+vec3(-.12,-.16,0.)),nk=fb(t3*2.7+5.+vec3(-.14,-.18,0.));float re=(n1-nl)*1.9+(n2-nk)*1.3;vec3 N=normalize(vec3(-g*.8,1.));float far=smoothstep(.65,-.8,z.y);
  float li=clamp(dot(N,normalize(vec3(-.5,-.75,.4))),0.,1.),am=smoothstep(-.1,.95,h);vec3 sh=mix(vec3(.25,.27,.46),vec3(.55,.36,.42),far),gd=mix(vec3(1.15,.62,.5),vec3(1.7,1.02,.46),li*.7+.3*far);
  c=mix(sh*.75,gd,smoothstep(.05,1.05,li*(.6+.4*am)+.12*far+re*.5))*(.55+.45*am)*(1.+re*.6);
  float m=length(vec2(z.x*.78-.12*z.y,z.y*(z.y>0.?1.75:1.12)))+.3*(ns(vec3(u*2.3,1.+uT*.03))-.5)+.3*(n1-.5)+.2*(n2-.5)-.14*h;float R=.98*smoothstep(0.,.7,pc),k=smoothstep(R,R-.09,m);c+=vec3(1.5,.8,.4)*.22*(1.-k)*far;float w1=smoothstep(0.,.25,pc)*.97*k;a=max(a,w1);c*=w1;}
 float W=mix(.3,1.,min(uW,1.2))*smoothstep(0.,.8,uF);o=vec4(max(c,0.)*W,clamp(a,0.,1.)*smoothstep(0.,.8,uF));}
`;

  const FRONT = BASE + String.raw`
// One channel of lightning from a to b with its branches: x is the light of the core, y the glow round it.
vec2 bolt(vec2 p,float sd,vec2 a,vec2 b,float grow,float wd){vec2 e=b-a;float Le=max(length(e),.05);vec2 d=e/Le,n=vec2(-d.y,d.x);vec2 res=vec2(0.);
 for(int i=0;i<5;i++){vec2 A=a,D=d,N=n;float l=Le,w=wd,off0=0.,br=1.,s=sd+float(i)*7.3,am=1.;
  if(i>0){float tb=.1+.17*float(i)+.1*h1(s);float o1=(lin(tb*4.*Le+sd,sd)*.34+lin(tb*13.*Le,sd+2.)*.13)*smoothstep(0.,.15,tb)*sqrt(Le);A=a+d*tb*Le+n*o1;float g=(i%2==0?1.:-1.)*(.45+.55*h1(s+1.));D=d*rot(g);N=vec2(-D.y,D.x);l=Le*(.22+.35*h1(s+2.))*(1.-tb*.4);w=wd*.55;br=.55;if(tb>grow)continue;}
  vec2 q=p-A;float t=dot(q,D)/l;if(t<-.05||t>1.08)continue;float tc=clamp(t,0.,1.),z=tc*l;
  float of=(lin((i>0?z:tc*Le)*4.+s*step(.5,float(i))+sd*step(float(i),.5),i>0?s:sd)*.34+lin(z*13.,(i>0?s:sd)+2.)*.13+lin(z*37.,s+4.)*.045+lin(z*90.,s+5.)*.016)*smoothstep(0.,.15,tc)*(i>0?.5:sqrt(Le));
  float x=abs(dot(q,N)-of)*.82+max(abs(t-tc)*l-.0,0.);float vis=smoothstep(grow+.015,grow-.015,i>0?tc*.5+.3:tc)*br*(i>0?1.-tc*.75:1.);w*=i>0?1.-.7*tc:1.;
  res+=vec2(smoothstep(w+.75/(uS*uSize),w*.35,x)*vis,(w*.022/(x*x+.0009)+.05*exp(-x*7.))*vis);}
 return res;}
void main(){o=vec4(0.);if(dot(u,u)>3.1)return;vec3 c=vec3(0.);float a=0.,G=gnd();
 // Rain, snow or ice as it is seen from far: grey curtains with streaks in them
 if(x_rain>.01||x_hail>.01){float yb=x_foot-.02,y=u.y;float sl=.1+.22*clamp(x_tower,0.,1.)+uVel.x*.17-x_lean*.2;float X=u.x-x_rainx+(y-yb)*sl*-1.-shear(yb);float k=clamp((yb-y)/max(yb-G,.05),0.,1.2);
  float w=max(x_rainw,.05)*(1.+.12*k),in_=smoothstep(w,w*.55,abs(X)+.09*(ns(vec3(X*9.,k*1.5,uT*.2))-.5))*smoothstep(-.02,.13,yb-y+.05*ns(vec3(X*8.,3.,1.)))*smoothstep(G-.03,G+.02,y);
  float reach=smoothstep(x_fallto+.12,x_fallto-.3,k+.35*(ns(vec3(X*7.,2.,uT*.25))-.5));in_*=reach;
  float cur=.45+.75*ns(vec3(X*6.5,k*.6-t_fall*.05,uT*.12));float st=ns(vec3(X*70.,y*2.4+t_fall*1.6,1.))*.5+ns(vec3(X*135.+9.,y*3.6+t_fall*2.3,2.))*.5;st=smoothstep(.3,.8,st);
  float al=clamp(x_rain,0.,1.5)*in_*cur*mix(.5+.3*st,.3+.13*st,clamp(x_dusk,0.,1.)*.8);vec3 rc=mix(vec3(.33,.365,.43),vec3(1.15,.95,.7),clamp(x_dusk,0.,1.)*.85)*(1.-.55*clamp(x_murk,0.,1.))*(.62+.45*st)+vec3(.6,.7,1.2)*(max(x_bolt,0.)*.4+max(x_glow,0.)*.05);
  al=min(al,.85);c+=rc*al;a+=al;
  float ms=exp(-pow((y-G-.03)/.055,2.))*smoothstep(w*1.5,w*.5,abs(X))*clamp(x_rain,0.,1.)*smoothstep(.75,1.05,x_fallto)*(1.-.7*clamp(x_tower,0.,1.))*(.5+.6*ns(vec3(X*11.,uT*2.4,7.)));c+=vec3(.5,.57,.68)*ms*.5*(1.-a);a+=ms*.42*(1.-a);}
 if(x_foam>.01){float X=u.x-mix(x_rainx,x_fx-uVel.x*.2+shear(G),clamp(x_white,0.,1.)),sp=x_foam*1.05;float s=abs(X)/sp;float top=G+.03+.2*x_foam*exp(-pow((s-.82)/.2,2.))+.05*x_foam;float n=ns(vec3(X*7.-sign(X)*t_fall*.8,u.y*9.,uT))*.6+ns(vec3(X*17.-sign(X)*t_fall*1.4,u.y*19.,uT*1.4+3.))*.4;float m=smoothstep(0.,.09,top+.11*(n-.4)-u.y)*smoothstep(G-.05,G+.0,u.y)*smoothstep(1.05,.55,s+.25*(n-.5))*min(x_foam*3.,1.)*(1.-smoothstep(.75,1.,x_foam)*.4);
  vec3 k=mix(vec3(.3,.36,.46),vec3(.92,.95,1.),clamp(n*1.3-.25+(u.y-G)*2.2,0.,1.));c=c*(1.-m*.9)+k*m*.9;a=a*(1.-m*.9)+m*.9;}
 if(x_dust>.01){float X=u.x-x_fx+uVel.x*.2-shear(G),y=(u.y-G)/(.5*x_dust),R=x_dust*(.27+.24*smoothstep(0.,.3,y)-.2*smoothstep(.4,1.1,y));if(y>-.12&&y<1.15&&abs(X)<R*1.3){float v=clamp(X/(R*1.3),-1.,1.),an=asin(v),cz=sqrt(max(1.-v*v,0.));float f=0.;
   for(int i=0;i<2;i++){float g=i==0?an+t_whirl*.8:3.1416-an+t_whirl*.8;vec2 w=vec2(cos(g),sin(g))*1.9;float n=ns(vec3(w*1.6,y*2.1-t_whirl*.12))*.62+ns(vec3(w*4.2,y*5.-t_whirl*.2+5.))*.38;f+=smoothstep(.26,.66,n)*(i==0?.7:.5);}
   float k=f*smoothstep(1.,.35,abs(v)+.25*(ns(vec3(v*5.,y*4.,uT))-.5))*smoothstep(-.12,.06,y)*smoothstep(1.12,.3,y)*min(x_dust*1.5,1.);k=min(k*1.15,.82);float li=mix(1.,.35,smoothstep(-.7,.8,v))*(.55+.6*f);vec3 dc=mix(vec3(.62,.47,.36),vec3(.9,.95,1.05),clamp(x_white,0.,1.))*li;c=c*(1.-k)+dc*k;a=a*(1.-k)+k;}}
 if(x_haboob>.01){float dr=x_wedge,X=u.x*dr,y=u.y-G;if(y>-.06&&y<1.5&&X<1.1){float n=ns(vec3(X*2.4+t_run*5.,y*7.,uT*.3))*.6+ns(vec3(X*6.+t_run*9.,y*19.,3.))*.4,h=1.3*exp(-max(.6-X,0.)*.95);float k=smoothstep(.36,.75,n)*smoothstep(h,h*.35,y)*smoothstep(-.06,.02,y)*smoothstep(1.74,1.6,length(u))*smoothstep(-1.5,-.5,X)*smoothstep(1.05,.75,X)*(.5-.32*smoothstep(-.5,.1,X)*step(y,h))*x_haboob;c=c*(1.-k)+vec3(.86,.6,.34)*(.6+.5*n)*k;a=a*(1.-k)+k;}}
 // Lightning
 float bl=max(x_bolt,0.),ld=clamp(x_lead,0.,1.);float sd=floor(x_seed+.5)*1.37+2.;
 if(bl>.015||x_faint>.02){for(int i=0;i<3;i++){float f=float(i),w=clamp(x_bolts-f,0.,1.);if(w<.02)continue;float s=sd+f*3.1;vec2 A=vec2(x_ax,x_ay),B=vec2(x_tx,x_ty);
   if(i>0||x_spray>.5){float g=(h1(s)*.8+f/3.)*TAU;vec2 dir=vec2(cos(g),sin(g)*.8);A=mix(A+vec2((h1(s+5.)-.5)*.5,0.),vec2(0.,.12)+dir*.3,clamp(x_spray,0.,1.));B=mix(B+vec2((h1(s+6.)-.5)*1.1,(h1(s+7.)-.5)*.1),vec2(0.,.05)+dir*1.18,clamp(x_spray,0.,1.));}
   vec2 q=bolt(u,s,A,B,bl>.12?1.:ld,.0085*(1.+.5*bl));float lead=(1.-smoothstep(.0,.2,bl))*x_faint;vec3 hu=mix(vec3(.62,.7,1.7),vec3(1.9,.4,.22),clamp(x_fire*1.4,0.,1.));
   c+=w*(vec3(1.5,1.5,1.75)*q.x*(bl*2.2+lead)+hu*q.y*(bl*1.05+lead*.35));a=max(a,w*clamp(q.x*min(bl*2.+lead,1.)+min(q.y*.22,.35)*bl,0.,1.));}}
 if(x_link>.01){cells();for(int i=0;i<4;i++){float n=max(x_cells,1.),f=float(i);if(f>n-1.01)continue;int j=f+1.>n-.5?0:i+1;float k=t_storm*1.7+f*.37,id=floor(k),v=pulse(k)*step(.25,h1(id*1.7+f*3.))*x_link;if(v<.03)continue;vec2 A=cP[i].xy,B=cP[j].xy;vec2 q=bolt(u,id*2.3+f*5.,A,B,1.,.007);c+=(vec3(1.5,1.5,1.8)*q.x*1.8+vec3(.6,.7,1.7)*q.y)*v;a=max(a,q.x*min(v,1.));}}
 // The air round a ball of plasma
 if(x_ball>.01){vec2 q=u-vec2(x_stx,x_sty);float r=length(q),R=.2*x_ball;c+=vec3(1.5,.68,.2)*x_ball*(.38*exp(-max(r-R,0.)*7.)*step(R*.92,r)+.0);for(int i=0;i<2;i++){float k=fract(t_ping+float(i)*.5),Q=R+k*.95;c+=vec3(1.4,.75,.32)*exp(-pow((r-Q)/(.012+.03*k),2.))*(1.-k)*(1.-k)*smoothstep(0.,.08,k)*.85*x_ball;a=max(a,exp(-pow((r-Q)/.02,2.))*(1.-k)*(1.-k)*.45*x_ball*smoothstep(0.,.08,k));}}
 float W=mix(.3,1.,min(uW,1.2))*smoothstep(0.,.8,uF);o=vec4(max(c,0.)*W,clamp(a,0.,1.)*smoothstep(0.,.8,uF));}
`;

  const SPECKS = BASE + String.raw`out vec4 vC;
void main(){uint id=uint(gl_VertexID);float a=h(id,1u),b=h(id,2u),c=h(id,3u),d=h(id,4u),e=h(id,5u);vec3 p=vec3(0.);float al=0.,sz=1.5;vec3 col=vec3(.9,.95,1.);float G=gnd(),W=mix(.35,1.,min(uW,1.2));
 if(id<1260u){ // stars; with x_trail they turn round the pole and leave their light behind them
  if(x_stars>.01){uint s=id;float tl=0.;if(x_trail>.02){s=id/36u;tl=float(id%36u)/36.;}float r=(x_trail>.02?.05+.95*h(s,11u):sqrt(h(s,11u))*1.12),g=h(s,12u)*TAU+t_pole*.12+tl*x_trail*1.15;p=vec3(cos(g)*r,sin(g)*r+.05,-.5);if(x_trail<=.02)p.xy=vec2(cos(g),sin(g))*r+vec2(0.,.1);float m=h(s,13u);al=x_stars*(.18+.95*m*m*m)*(.75+.25*sin(uT*(1.+3.*h(s,14u))+m*40.))*smoothstep(1.2,.95,r);if(x_trail>.02)al*=(.35+1.3*tl*tl*tl);else if(id>420u)al=0.;al*=smoothstep(-.8,-.3,p.y);col=mix(vec3(1.,.82,.62),vec3(.7,.82,1.),h(s,15u));sz=1.+1.6*m*m;}
 }else if(id<2900u){ // snow and hail
  float sn=x_snow,hl=x_hail;if(sn+hl>.01){float k=fract(b+t_fall*(.09+.06*c)*(1.+hl*2.6));float w=x_snoww;float x=(a*2.-1.)*w,y=mix(x_foot+.1,G,k);float sw=.1*sin(uT*1.3+d*30.+k*7.)+.05*sin(uT*2.7+c*20.);p=vec3(x*(1.+.15*k)+(sw+x_gust*(k-.4)*.9)*min(sn*2.,1.)-uVel.x*.25*k,y,c*.7-.2);
   float g=x_gust;p.x+=g*.22*sin(k*6.+uT*2.+d*3.);al=(sn*(.35+.65*e)*.85+hl*.8*step(.55,e))*smoothstep(0.,.07,k)*smoothstep(1.,.93,k)*step(d,max(sn,hl)*1.2);sz=1.6+2.2*e*e+hl*.8;if(hl>.3&&k>.9)p.y+=.12*sin((k-.9)*31.4)*e;}
 }else if(id<3900u){ // what a vortex carries round, or what a fire throws up
  if(x_debris>.01){float k=fract(b+uT*.0+t_fall*.05*(.5+c));float y=G+.02+k*k*(.75*x_debris+.1),rr=(.1+.36*sqrt(a))*(.5+.9*k)*(.55+x_dust*.6);float g=d*TAU+t_whirl*(1.8/(.35+a));p=vec3(x_fx+cos(g)*rr-uVel.x*.1*k,y+.02*sin(g*3.),sin(g)*rr);al=x_debris*(.25+.75*e*e)*smoothstep(0.,.05,k)*smoothstep(1.,.6,k)*(.55+.45*sin(g))*.75;col=mix(vec3(.75,.68,.58),vec3(.9,.95,1.),clamp(x_white,0.,1.));sz=1.4+1.8*e*e;}
  if(x_haboob>.01){float k=fract(b+t_run*(.7+.9*c));p=vec3((.95-2.3*k)*x_wedge,G+.02+a*a*(1.35-.95*k)+.05*sin(k*14.+d*20.),.5);al=x_haboob*(.3+.7*e*e)*smoothstep(0.,.1,k)*smoothstep(1.,.5,k)*step(d,.6)*.9;col=vec3(1.15,.8,.45);sz=1.2+1.7*e*e;}
  if(x_ember>.01){float k=fract(b+t_fall*.055*(.6+c));p=vec3((a-.5)*(.5+.9*k)+.1*sin(k*9.+d*20.+uT)+x_lean*k,mix(-.95,.95,k),.3*(c-.3));al=x_ember*(.3+.9*e*e)*smoothstep(0.,.08,k)*smoothstep(1.,.35,k)*(.6+.4*sin(uT*9.+d*50.))*step(d,.55);col=mix(vec3(2.,.55,.12),vec3(1.4,.2,.05),k);sz=1.3+1.6*e*e;}
 }
 al*=W*smoothstep(0.,.7,uF);vC=vec4(col*al,1.);gl_Position=al<.004?vec4(3.,3.,0.,1.):proj(p);gl_PointSize=max(1.,uS/230.*sz);}
`;

  const hold = (t, start, up, down, end) => smooth(start, up, t) * (1 - smooth(down, end, t)); // up, stay, and down again
  const breathe = (t) => 0.018 * wave(t, 0.13);
  const rnd = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const none = { tower: 0, rain: 0 }; // the thunderhead has gone, and its rain

  // One stroke, seconds since it began: a leader feels its way down, the channel lights, and lights again twice.
  function stroke(u, { seed = 0, ax = 0.05, ay = -0.36, tx = 0.1, ty = -1.2, bolts = 1, spray = 0, sprite = 0 } = {}) {
    const after = (s, fade) => (u > s ? Math.exp(-(u - s) * fade) : 0);
    const bright = u < 0 ? 0 : after(0.15, 9) + 0.75 * after(0.3, 12) + 0.55 * after(0.47, 8);
    return { bolt: bright, lead: clamp(u / 0.14, 0, 1), faint: u > 0 && u < 0.16 ? 1 : 0, seed, ax, ay, tx, ty, bolts, spray, glow: 1.5 * bright, gx: ax * 0.9, gy: ay + 0.12, ...(sprite ? { sprite: sprite * (after(0.2, 7) + 0.4 * after(0.42, 7)) } : {}) };
  }
  // A stroke now and then: about every so many seconds, never on the beat; skip is how often it stays away.
  function strike(t, every, o = {}) {
    const k = Math.floor(t / every);
    const u = t - k * every - every * (0.1 + 0.4 * rnd(k + (o.seed || 0)));
    return stroke(rnd(k * 1.7 + 5 + (o.seed || 0)) < (o.skip || 0) ? -1 : u, { ...o, seed: (o.seed || 0) + (k % 40) });
  }
  // Strokes at given times.
  function many(t, times, o = {}) {
    let k = 0;
    for (let i = 0; i < times.length; i++) if (t >= times[i] - 0.1) k = i;
    return stroke(t - times[k], { ...o, seed: (o.seed || 0) + k * 3 });
  }
  function poke(t, side) {
    const hit = hump(t, 0, 0.09, 0.75), back = hump(t, 0.35, 0.62, 1.4);
    return { x: -side * 0.2 * hump(t, 0, 0.12, 0.9), lean: -side * 0.75 * hump(t, 0, 0.16, 0.85) + side * 0.25 * back, crown: 1.02 - 1 * (1 - smooth(0.75, 1.35, t)), plate: 0.84 - 0.14 * hit, foam: 0, rag: 0.3 + 0.9 * hump(t, 0, 0.1, 1.2), boil: 1 + 7 * hump(t, 0, 0.1, 0.9), murk: 0.06 + 0.35 * hump(t, 0, 0.1, 1.2),
      ...stroke(t - 0.02, { seed: 50 + side, ax: side * 0.3, ay: 0.12, tx: side * 1.32, ty: 0.2, bolts: 2 }), gx: side * 0.5, gy: 0.15, gazeX: side, provoke: 0.4 * hit, flick: 0.3, track: 0, wander: 0 };
  }


  const def = {
    id: "tempest",
    name: "Tempest",
    collection: "The Weather",
    description: "A storm with no planet under it. It thinks in lightning, and its mood is its weather.",
    color: "#b9c6ff",
    bloom: 0.5,
    pool: [0, 1, 1], // no dark air round it: a cloud has its own shade, and on white the air stood apart from it like dirt
    feel: { lean: 3, squash: 0.38 },
    channels: {
      // What there is of each body of air. They condense and evaporate into one another.
      tower: { rest: 1, hz: 1.6, damping: 0.9 }, // the thunderhead
      foot: { rest: -0.42, hz: 2 }, // how high its flat base is, how high its top
      high: { rest: 0.7, hz: 1.5, damping: 0.75 },
      girth: { rest: 0.26, hz: 1.8 }, // its trunk, its anvil, and the turning plate at its base
      crown: { rest: 1.02, hz: 2, damping: 0.8 },
      plate: { rest: 0.84, hz: 1.8 },
      turn: { rest: 0, hz: 1.1, damping: 0.85 }, mood: { rest: 0.85, hz: 1.6 }, drama: { rest: 0, hz: 2 }, // which way the anvil is blown; how low and gold the sun is on it
      split: { rest: 0, hz: 1.7, damping: 0.75 }, // two storms, this far apart from the middle
      cells: { rest: 0, hz: 1.6, damping: 0.9 }, // up to five heaps of cloud
      gap: { rest: 0.4, hz: 1.8 }, puff: { rest: 0.26, hz: 1.8 }, rise: { rest: 0, hz: 2, damping: 0.8 }, pump: { rest: 0, hz: 2 }, stand: { rest: 0, hz: 2 },
      plume: { rest: 0, hz: 3 }, trail_x: { rest: 0, hz: 5, damping: 0.8 }, trail_y: { rest: 0, hz: 5, damping: 0.8 }, open: { rest: 0, hz: 3.4, damping: 0.8 }, // a leaping turret: which way its torn foot trails, how far it is spread
      orbit: { rest: 0, hz: 1.5 }, tail: { rest: 0, hz: 1.6 }, gait: { rest: 0, hz: 1.6, flow: true },
      bank: { rest: 0, hz: 1.6, damping: 0.9 }, // a layer: fog, a deck, a roll, a wall of dust
      level: { rest: 0, hz: 1.8, damping: 0.85 }, span: { rest: 1, hz: 1.7 }, deep: { rest: 0.14, hz: 1.9, damping: 0.8 }, shelf: { rest: 0.4, hz: 1.8 }, flat: { rest: 0.6, hz: 2 },
      wedge: { rest: 0, hz: 2 }, crest: { rest: 0, hz: 1.8 }, run: { rest: 0, hz: 1.6, flow: true }, hole: { rest: 0, hz: 1.6, damping: 0.8 }, spill: { rest: 0, hz: 1.4 }, pour: { rest: 0, hz: 1.6, flow: true }, haboob: { rest: 0, hz: 2, damping: 0.9 }, pouch: { rest: 0, hz: 1.3 },
      lens: { rest: 0, hz: 1.4 }, // smooth standing lenses, up to four
      gyre: { rest: 0, hz: 1.9, damping: 0.9 }, eye: { rest: 0.13, hz: 1.4 }, // the cyclone and its eye
      clear: { rest: 0, hz: 1.5, damping: 0.85 }, rim: { rest: 0.2, hz: 1.6 }, // a ring of cloud with the sky in it
      funnel: { rest: 0, hz: 1.5, damping: 0.8 }, thick: { rest: 0.34, hz: 1.8 }, rope: { rest: 0.4, hz: 1.2 }, fx: { rest: 0, hz: 1.3, damping: 0.6 }, dust: { rest: 0, hz: 2 },
      lean: { rest: 0, hz: 1.7, damping: 0.6 }, // the wind aloft
      // Its skin
      boil: { rest: 1, hz: 1.2, flow: true }, spin: { rest: 0.1, hz: 1, flow: true }, bump: { rest: 1, hz: 1.7 }, stria: { rest: 0.6, hz: 1.6 }, soft: { rest: 0, hz: 1.7 }, rag: { rest: 0.3, hz: 1.7 }, comb: { rest: 0, hz: 1.6 },
      pitch: { rest: 0, hz: 1.4, damping: 0.85 }, // seen from above, or below 0 from below
      // The light on it: a low sun, how dark the under side of a heap is, the blue hour
      low: { rest: 0, hz: 1.5 }, heavy: { rest: 1, hz: 1.6 }, blue: { rest: 0, hz: 1.5 },
      dusk: { rest: 0, hz: 1.4 }, murk: { rest: 0.06, hz: 1.8 }, fire: { rest: 0, hz: 2.2 }, sand: { rest: 0, hz: 2 }, behind: { rest: 0.12, hz: 1.8 },
      storm: { rest: 0.42, hz: 1.6, flow: true }, flick: { rest: 0.7, hz: 2 }, glow: { rest: 0, hz: 11, damping: 1 }, gx: { rest: 0, hz: 5 }, gy: { rest: 0, hz: 5 }, amber: { rest: 0, hz: 3 },
      // What falls out of it
      rain: { rest: 0.55, hz: 1.7 }, rainx: { rest: 0.12, hz: 1.7 }, rainw: { rest: 0.46, hz: 1.7 }, fallto: { rest: 1.3, hz: 1.6 }, fall: { rest: 2.4, hz: 1.6, flow: true }, foam: { rest: 0, hz: 2.4 },
      hail: { rest: 0, hz: 2.4 }, snow: { rest: 0, hz: 1.7 }, snoww: { rest: 0.7, hz: 2 }, gust: { rest: 0, hz: 1.4 }, debris: { rest: 0, hz: 2 }, whirl: { rest: 1, hz: 1.6, flow: true }, white: { rest: 0, hz: 3 }, ember: { rest: 0, hz: 2 },
      // Lightning: how bright, how far its leader has felt its way, from where to where
      bolt: { rest: 0, hz: 20, damping: 1 }, faint: { rest: 0, hz: 14, damping: 1 }, lead: { rest: 0, hz: 14, damping: 1 }, seed: { rest: 0, hz: 20, damping: 1 }, bolts: { rest: 1, hz: 8, damping: 1 }, spray: { rest: 0, hz: 8, damping: 1 },
      ax: { rest: 0.05, hz: 14, damping: 1 }, ay: { rest: -0.36, hz: 9, damping: 1 }, tx: { rest: 0.1, hz: 14, damping: 1 }, ty: { rest: -1.2, hz: 9, damping: 1 }, link: { rest: 0, hz: 3 },
      // The sky round it
      night: { rest: 0, hz: 1.5 }, sky: { rest: 0.98, hz: 1.7 }, veil: { rest: 0, hz: 1.6 }, // night behind it and how far that reaches, or grey air full of snow
      stars: { rest: 0, hz: 1.4 }, trail: { rest: 0, hz: 1.6 }, pole: { rest: 0.1, hz: 1.4, flow: true }, moon: { rest: 0, hz: 1.5 }, mx: { rest: 0.5, hz: 1.4 }, my: { rest: 0.75, hz: 1.4 },
      sun: { rest: 0, hz: 1.7 }, sx: { rest: -0.8, hz: 1.7 }, sy: { rest: 0.9, hz: 1.7 }, dogs: { rest: 0, hz: 1.6 }, bow: { rest: 0, hz: 1.3 }, bx: { rest: 0, hz: 1.6 }, rays: { rest: 0, hz: 1.8 }, rx: { rest: 0, hz: 1.4 }, raylean: { rest: 0, hz: 1.5 },
      aur: { rest: 0, hz: 1.6 }, sprite: { rest: 0, hz: 12, damping: 1 }, sprx: { rest: 0, hz: 4 },
      stone: { rest: 0, hz: 2.2, damping: 0.7 }, ball: { rest: 0, hz: 2.4, damping: 0.7 }, stx: { rest: 0, hz: 2.2, damping: 0.6 }, sty: { rest: 0, hz: 2.2, damping: 0.5 }, ping: { rest: 0.3, hz: 2, flow: true },
      ripple: { rest: 0, hz: 1.8 }, rows: { rest: 0, hz: 1.8 }, scan: { rest: 0, hz: 5 }, scanx: { rest: 0, hz: 6, damping: 1 }, scany: { rest: 0, hz: 6, damping: 1 },
    },
    layers: [{ kind: "field", fragment: BACK }, { kind: "field", fragment: FORMS }, { kind: "field", fragment: LAYERS }, { kind: "field", fragment: DUST }, { kind: "field", fragment: SKY }, { kind: "field", fragment: STORM }, { kind: "field", fragment: FRONT }, { kind: "points", count: 3900, vertex: SPECKS }],
    still: { flourish: 3.6, survey: 2, settle: 3.6, wake: 0.75, yawn: 1.5, collapse: 0.75, double: 0.72, annoyed: 0.85, "poke-left": 0.24, "poke-right": 0.24, wave: 1.1, jump: 0.3, "mini-enter": 0.8, "mini-enter-sleep": 1.2 },

    // The wind turns that way: the anvil leans over, an arm of inflow reaches out, and it is lit from there.
    look: (x, y, t) => ({ lean: 0.5 * x, turn: x < 0 ? -2.6 : x > 0 ? 0.4 : 0.5, crown: x > 0 ? 0.5 : 0.22, plate: x > 0 ? 0.68 : 0.84, rag: x > 0 ? 1 : 0.3, high: 0.62 + 0.24 * y, girth: 0.31 - 0.03 * Math.max(y, 0) + 0.02 * Math.max(-y, 0), foot: -0.42 + 0.14 * Math.max(-y, 0), funnel: y < -0.5 ? 0.66 : 0, thick: x > 0 ? 0.2 : 0.34, rope: 0.15, fx: x > 0 ? 0.12 : 0.42 * x, sx: x * 1.2, sy: y * 1.2, behind: 0.3, glow: 0.8 + 0.25 * wave(t, 0.7), gx: x * 0.5, gy: 0.12 + y * 0.42, rain: 0.4 + 0.2 * Math.min(y, 0), rainx: -0.2 * x, x: x * 0.13, y: y * 0.08, tilt: x > 0 ? -9 : 4 * x }),

    stages: {
      // A thunderhead turning on its base, boiling upward; it flickers inside, and rarely strikes.
      idle: (t) => ({ y: breathe(t), turn: 0.5 * wave(t, 0.031), crown: 1.02 + 0.05 * wave(t, 0.06), lean: 0.08 * wave(t, 0.05), rainx: 0.12 + 0.05 * wave(t, 0.07), flick: 0.9, ...strike(t, 7.3, { seed: 3, skip: 0.35, ax: 0.1, tx: 0.3 }) }),
      // Its whole life in six seconds: a heap boils up, breaks against the top of the sky, and red sprites answer above it.
      flourish: (t) => { const g = smooth(0.5, 1.9, t); return { high: -0.12 + 0.82 * g, crown: 0.05 + 0.97 * smooth(1.9, 3.4, t), girth: 0.3 - 0.04 * smooth(1.4, 2.6, t), plate: 0.62 + 0.22 * g, turn: 0.35 * smooth(0, 4, t) - 0.35 * smooth(4, 6, t), boil: 1 + 4 * hold(t, 0.2, 0.8, 2.2, 3.4), y: -0.42 * hold(t, 0.1, 0.8, 4.6, 5.8), size: 1 - 0.1 * hold(t, 0.1, 0.8, 4.6, 5.8), rain: 0.55 * smooth(2.4, 3.6, t), flick: 1.3, ...many(t, [2.55, 3.35, 4.05], { seed: 11, sprite: 1, ty: -0.78 }), murk: 0.06 + 0.24 * hold(t, 2, 2.6, 4.2, 5.4), track: 0, wander: 0 }; },
      // A deck of cloud with a gap in it; the light comes through and goes over the ground, one way and back.
      survey: (t) => { const k = hold(t, 0.1, 1, 5.3, 6.4), s = Math.sin((clamp(t, 0.6, 5.6) - 0.6) / 5 * TAU); return { tower: 1 - k, drama: 0.55 * k, rain: 0.55 * (1 - k), bank: k, level: 0.32, span: 1.15, deep: 0.17, shelf: 0.4, flat: 0.9, rays: 1.2 * k, rx: 0.32 * s, raylean: 0.3 * s, behind: 0.12 + 0.5 * k, sx: 0.3 * s, sy: 0.9, murk: 0.3, glow: 0.7 * k, gx: 0.32 * s, gy: 0.3, amber: 1, y: breathe(t), gazeX: 0.8 * s, gazeY: -0.5, track: 0, wander: 0 }; },
      // Evening under the anvil: pouches of cold air sink out of it, gold from the side, and draw up again.
      settle: (t) => { const k = hold(t, 0.2, 1.8, 5.4, 6.9); return { tower: Math.max(0, 1 - 1.5 * k), rain: 0.55 * (1 - k), high: 0.7 - 0.2 * k, foot: -0.42 + 0.3 * k, plate: 0.84 + 0.25 * k, pouch: smooth(0, 0.6, k), boil: 1 - 0.6 * k, flick: 0.7 - 0.5 * k, y: breathe(t), track: 0.1, wander: 0.2 }; },
      // Fair weather: small flat-bottomed heaps go by, one behind another.
      roam: (t, b) => ({ ...none, drama: 0.5, cells: 3, gap: 0.7, puff: 0.36, rise: 0.08, pump: 0.5, gait: -b.facing * (0.3 + 0.5 * b.speed), level: -0.02, boil: 1.6, lean: b.facing * 0.1, y: 0.04 * wave(t, 0.21), behind: 0.3, sx: b.facing, sy: 0.8, size: 0.95, gazeX: b.facing * 0.5, track: 0, wander: 0 }),

      // Smooth lenses stand over one another in the wind. A light goes up through them, one to the next.
      think: (t) => { const u = (t % 2.6) / 2.6; return { ...none, think: 0.6, lens: 4, bump: 0.09, stria: 0.12, boil: 0.25, rag: 0, soft: 0.22, dusk: 0.3 + 0.2 * wave(t, 0.07), glow: 1.5 * Math.sin(Math.PI * u), gy: -0.6 + 1.2 * u, gx: 0.15 * wave(t, 0.31), pitch: 0.2, tilt: 2 * wave(t, 0.09), gazeX: 0.3, gazeY: 0.6, track: 0, wander: 0.1 }; },
      // One: turrets go up in turn like pistons.
      "work-1": (t) => ({ ...none, drama: 0.7, cells: 3, gap: 0.5, puff: 0.25, rise: 0.62, pump: 0.6, gait: 2.4, level: -0.42, boil: 3, rain: 0.3, foot: -0.52, rainw: 0.6, fall: 3, murk: 0.1, flick: 0.5, storm: 0.7, y: 0.04, track: 0.1, wander: 0.1 }),
      // Two: a squall line. The shelf rolls ahead of the rain, and the rain is full of lightning.
      "work-2": (t) => ({ ...none, drama: 0.75, bank: 1, level: 0.02, span: 1.2, deep: 0.23, shelf: 0.42, flat: 1, wedge: -0.55, run: -0.16, stria: 0.8, cells: 2, gap: 0.6, puff: 0.3, rise: 0.22, gait: 1.2, boil: 2.2, rain: 1.1, rainw: 0.95, rainx: 0.05, foot: -0.1, fall: 4.5, murk: 0.34, flick: 1.2, storm: 1.1, y: 0.02, pitch: 0.06, ...strike(t, 1.45, { seed: 20, ax: -0.55 + 1.1 * rnd(Math.floor(t / 1.45) + 3), tx: -0.7 + 1.4 * rnd(Math.floor(t / 1.45) + 3), ay: -0.12 }), track: 0, wander: 0 }),
      // Three and more: a cyclone, seen from orbit, with an eye you can look down into and lightning in its wall.
      "work-3": (t) => ({ ...none, drama: 0.65, gyre: 1, eye: 0.14, pitch: 0.86, spin: -0.62, boil: 1.4, bump: 0.62, rag: 0.7, storm: 2.2, flick: 1.6, murk: 0.06, size: 0.98, tilt: 4 * wave(t, 0.11), y: 0.05, glow: 1.4 * beat(t, 0.9, 5), gx: 0.3 * Math.cos(Math.floor(t / 0.9) * 2.4), gy: 0.25 * Math.sin(Math.floor(t / 0.9) * 2.4), track: 0, wander: 0 }),
      // Two storms go round each other and talk in lightning.
      juggle: (t) => ({ ...none, drama: 0.7, cells: 2, orbit: 1, gap: 0.38, puff: 0.36, gait: 1.1, boil: 2, link: 1, storm: 0.9, flick: 0.8, murk: 0.2, y: 0.05, track: 0, wander: 0.1 }),
      "juggle-2": (t) => ({ ...none, drama: 0.75, cells: 5, orbit: 1, gap: 0.5, puff: 0.27, gait: 1.9, boil: 3, link: 1.2, storm: 1.6, flick: 1.1, murk: 0.26, y: 0.05, tilt: -9 + 3 * wave(t, 0.2), track: 0, wander: 0 }),

      // A fire storm: black smoke with the fire under it, and red lightning.
      error: (t) => ({ alarm: 0.7, mood: 0, fire: 0.95 + 0.4 * beat(t, 1.3, 3), murk: 0.85, crown: 0.45, turn: 0.15, high: 0.6, girth: 0.34, plate: 0.8, foot: -0.62, lean: 0.34 + 0.06 * wave(t, 0.4), boil: 4.2, rag: 0.9, bump: 1.4, rain: 0, ember: 1.1, fall: 4.5, flick: 0.2, tilt: 5, stria: 0, glow: 1.2 * beat(t, 1.3, 5), gx: -0.1, gy: 0.1, ...strike(t, 1.9, { seed: 40, ax: -0.05, tx: -0.55 + 0.9 * rnd(Math.floor(t / 1.9)), ay: -0.5 }), track: 0.1, wander: 0 }),
      // Done: the cloud opens round the sun, and a rainbow stands over it.
      attention: (t) => ({ ...none, clear: 0.8 + 0.03 * wave(t, 0.4), sun: 1.1 + 0.18 * beat(t, 2, 2), sx: 0, sy: 0.05, dusk: 0.62, behind: 0.7, bow: 1 * ease(t, 1), bump: 1.05, boil: 1.3, y: 0.02 + 0.04 * hump(t % 2, 0, 0.35, 1.5), size: 0.96, glow: 0.75 + 0.3 * beat(t, 2, 2), gx: 0, gy: 0.05, amber: 1, flick: 0, murk: 0, track: 0.2, wander: 0 }),
      // It needs you: a ball of lightning hangs under it and rings, and the cloud leans in.
      notification: (t) => ({ ...none, cells: 3, gap: 0.42, puff: 0.36 + 0.02 * beat(t, 1.1), level: 0.36, rise: 0.16, gait: 0.5, ball: 0.95 + 0.2 * beat(t, 1.1, 3), stx: 0.09 * wave(t, 0.45), sty: -0.5 + 0.03 * wave(t, 0.9), ping: 0.91, glow: 1.3 + 1.6 * beat(t, 1.1, 3), gx: 0.03, gy: 0, amber: 1, murk: 0.4, boil: 1.8, flick: 0.4, size: 0.98 + 0.05 * beat(t, 1.1, 4), provoke: 0.35, near: 0.3, track: 0.7, wander: 0 }),
      // A tornado goes from side to side and takes up what lies there.
      sweep: (t) => ({ crown: 1, high: 0.86, plate: 0.86, girth: 0.34, foot: 0.14, turn: 0.3 * wave(t, 0.1), funnel: 1.02, thick: 0.34, rope: 0.35, fx: 0.4 * wave(t, 0.24), dust: 1, debris: 1.3, whirl: 5, spin: 0.9, stria: 0.9, rain: 0, murk: 0.3, flick: 1, fall: 4, boil: 1.8, lean: 0.16 * wave(t, 0.24, -0.2), y: 0.02, track: 0, wander: 0 }),
      // The updraft holds up a stone of ice, the way hail is grown.
      carry: (t) => ({ ...none, drama: 0.55, bank: 1, level: -0.34, span: 0.72, deep: 0.17, shelf: 0.55, hole: 0.2, flat: 0.2, cells: 1, gap: 0, puff: 0.24, stone: 1, stx: 0.03 * wave(t, 0.5), sty: 0.2 + 0.05 * wave(t, 0.7), foot: -0.42, pitch: 0.34, boil: 3.4, snow: 0.0, glow: 0.6 + 0.25 * wave(t, 0.7), gx: 0, gy: -0.15, tilt: 2.5 * wave(t, 0.31), y: 0.0, stria: 0.3, track: 0.05, wander: 0.1 }),

      // A hole opens in the layer, wider and wider; the ice falls out of it like a breath, and it heals.
      yawn: (t) => { const k = hold(t, 0.05, 0.9, 2, 2.9); return { tower: 1 - k, drama: 0.4 * k, rain: 0.2 * (1 - k), bank: k, level: 0.1, span: 1.12, deep: 0.13, shelf: 0.95, flat: 0, hole: 0.72 * hump(t, 0.35, 1.45, 2.55), pitch: -1.02 * k, comb: 0, snow: 0.8 * hump(t, 0.9, 1.5, 2.8), snoww: 0.22, foot: -0.05, dusk: 0.45 * ease(t, 2.6), bump: 0.8, boil: 0.7, flick: 0.1, light: 1 - 0.2 * ease(t, 2.8), track: 0, wander: 0 }; },
      // In the blue hour a low layer nods and sinks; what it rains is gone before it lands.
      doze: (t) => { const n = smooth(0.4, 3.8, t % 5) * (1 - smooth(4.2, 4.8, t % 5)); return { ...none, bank: 1, level: -0.26 - 0.36 * n, span: 0.84 + 0.1 * n, deep: 0.3 - 0.09 * n, shelf: 0.5, flat: 0.9, rain: 0.6 * (1 - 0.6 * n), rainw: 0.5, foot: -0.4 - 0.36 * n, fallto: 0.55, fall: 1, blue: 0.95, murk: 0.25, soft: 0.6, bump: 0.75, comb: 0.3, boil: 0.35, flick: 0, tilt: 11 * n, light: 0.8 - 0.15 * n, rate: 0.75, track: 0.1, wander: 0 }; },
      // It lets go of everything at once: the rain comes down as one body, hits, and runs out along the ground.
      collapse: (t) => ({ ...none, drama: 0.45 * (1 - smooth(0.5, 1.2, t)), cells: 3 * (1 - smooth(0.8, 1.3, t)), gap: 0.4, puff: 0.36 * (1 - smooth(0.4, 1.15, t)), rise: 0.6 * (1 - smooth(0.05, 0.65, t)), stand: 1, gait: 0.5, bank: 1, level: -0.2 - 0.72 * smooth(0.1, 0.95, t), span: 0.78 + 0.36 * smooth(0.3, 1.2, t), deep: 0.24 - 0.12 * smooth(0.3, 1.2, t), shelf: 0.1 + 0.3 * smooth(0.6, 1, t), stria: 0, flat: 0.8, rain: 1.5 * hold(t, 0, 0.15, 0.6, 1.1), rainw: 0.62, fall: 9, foam: 0.7 * hold(t, 0.28, 0.65, 0.7, 1.05), foot: -0.42 - 0.4 * smooth(0.1, 0.9, t), dusk: 0.4 * ease(t, 1.5), flick: 0.1, murk: 0.06 + 0.3 * ease(t, 1.2), light: 1 - 0.2 * ease(t, 1.5), y: -0.05 * ease(t, 1), track: 0, wander: 0 }),
      // Fog lies in the valley under the moon and breathes.
      sleep: (t) => ({ ...none, bank: 1, level: -0.86 + 0.02 * wave(t, 0.09), span: 1.16, deep: 0.12 + 0.018 * wave(t, 0.09), shelf: 0.45, flat: 0.8, run: 0.02, soft: 1, bump: 0.8, comb: 0.45, boil: 0.18, spin: 0, dusk: 0.16, murk: 0.12, heavy: 0.6, behind: 0.35, sx: 0.42, sy: 0.52, flick: 0, night: 0.62, sky: 0.95, moon: 0.9, mx: 0.42, my: 0.52, stars: 0.55, light: 0.8 + 0.07 * wave(t, 0.09), rate: 0.7, track: 0, wander: 0 }),
      // The sun comes up, the fog lifts off the ground in columns, and they join.
      wake: (t) => ({ tower: smooth(0.7, 1.5, t), high: -0.1 + 0.8 * smooth(0.8, 1.7, t), crown: 0.1 + 0.92 * smooth(1, 1.7, t), cells: 4 * hold(t, 0, 0.3, 0.9, 1.5), gap: 0.42, level: -0.75 + 0.4 * ease(t, 1.1), rise: 0.75 * ease(t, 0.8), puff: 0.2, gait: 1.5, bank: 1 - smooth(0.2, 0.9, t), span: 1.1, deep: 0.12, soft: 0.6 * (1 - ease(t, 1)), sun: 0.95 * hold(t, 0.25, 0.5, 0.9, 1.6), sx: -0.2, sy: -0.75 + 1.1 * ease(t, 1.3), behind: 0.12 + 0.8 * hold(t, 0, 0.4, 0.9, 1.6), dusk: 0.9, low: 0.6, boil: 3.5, rain: 0.5 * smooth(1.2, 1.7, t), flick: 0.3, light: 0.8 + 0.2 * ease(t, 0.6), track: 0.3, wander: 0 }),

      // Held by the crown: a dark little storm on a thread, with its rope of cloud swinging after it.
      drag: (t, b) => ({ y: 0.24, crown: 0.2, high: 0.56, girth: 0.27, plate: 0.6, foot: 0, funnel: 0.86, thick: 0.28, rope: 0.6, fx: clamp(-b.vx * 0.1, -0.45, 0.45), lean: clamp(b.vx * 0.13, -0.5, 0.5), spin: 0.8, stria: 0.6, rain: 0, boil: 2, flick: 1.1, storm: 1.2, murk: 0.2, behind: 0.2, tilt: clamp(b.vx * 2, -10, 10), gazeY: 0.6, track: 0, wander: 0, ground: 0 }),
      // Struck on the left: that side is blown in, lights up, and throws a bolt back the way it came.
      "poke-left": (t) => poke(t, -1),
      "poke-right": (t) => poke(t, 1),
      // It goes black, throws hail, and lightning crawls out of it on every side.
      annoyed: (t) => { const k = 1 - smooth(1.65, 2.2, t), e = ease(t, 0.16) * k; return { mood: 0.85 - 0.35 * e, murk: 0.06 + 0.84 * e, veil: 0.5 * e, crown: 1.02 - 0.25 * e, plate: 0.84 + 0.12 * e, foot: -0.42 + 0.14 * e, girth: 0.26 + 0.07 * e, hail: 1.1 * e, snoww: 0.7, fall: 2.4 + 8 * e, rain: 0.55 + 0.5 * e, rainw: 0.46 + 0.1 * e, boil: 1 + 6 * e, rag: 0.3 + 0.5 * e, flick: 0.7 + 1 * k, storm: 0.42 + 2.6 * k, ...many(t, [0.02, 0.62, 1.12], { seed: 60, bolts: 3, spray: 1 }), provoke: 0.6 * k, size: 1 + 0.05 * hump(t, 0, 0.15, 0.6) * k, x: 0.012 * wave(t, 9) * k, track: 0.6, wander: 0 }; },
      // The storm splits: a left one and a right one part, lean away, strike between them, and close again.
      double: (t) => { const k = hold(t, 0.12, 0.6, 1.05, 1.7); return { split: 0.66 * k, crown: 1.02 - 1 * hold(t, 0, 0.12, 1.65, 1.95), plate: 0.84 - 0.4 * k, foot: -0.42 - 0.1 * k, girth: 0.26 - 0.02 * k, rain: 0.55 * (1 - k), high: 0.7 - 0.08 * k, y: 0.06 * hump(t, 0, 0.4, 1.4), boil: 1 + 4 * k, flick: 1, ...many(t, [0.42, 0.85], { seed: 71, ax: -0.42, ay: 0.12, tx: 0.42, ty: 0.05 }), track: 0, wander: 0 }; },

      // How storms really walk: they grow at the front and die behind. Each step is a new tower.
      walk: (t, b) => ({ ...none, drama: 0.7, cells: 5, gap: 0.33, puff: 0.24, rise: 0.4, pump: 0.8, gait: -b.facing * Math.max(1.2, b.speed * 2.6), level: -0.4, lean: -b.facing * 0.16, bank: 0.9, wedge: b.facing * 0.5, span: 1, deep: 0.15, shelf: 0.25, flat: 1, rain: 0.75, rainx: -b.facing * 0.3, rainw: 0.5, foot: -0.46, boil: 2.6, murk: 0.16, y: 0.06, sx: b.facing, gazeX: b.facing * 0.6, track: 0, wander: 0 }),
      // A wall of dust runs before the wind.
      run: (t, b) => ({ ...none, haboob: 1, wedge: b.facing, level: -0.7, sand: 1, dusk: 0.45, low: 0.15, boil: 3, run: 0.35 + 0.16 * b.speed, rag: 0.8, bump: 1.15, soft: 0.62, heavy: 0.3, behind: 0.3, sx: b.facing, sy: 0.6, debris: 0, snow: 0, murk: 0.04, y: 0.03 * wave(b.travelled, 0.4), x: b.facing * 0.1, flick: 0.1, gazeX: b.facing, track: 0, wander: 0 }),
      // A pulse of warm air: it is pressed flat, and shoots up as a column with a cap on it.
      jump: (t, b) => { const l = Math.max(1, Math.hypot(b.vx, b.vy) / 1.9), down = clamp(-b.vy * 0.45 - 0.15, 0, 1), up = clamp(b.vy * 0.4, 0, 1); return { ...none, cells: 5, plume: 1, puff: 0.3, gap: 0.35, gait: 4, level: 0, trail_x: (b.vx * 0.42) / l, trail_y: ((b.vy * 0.42) / l) * (1 - 0.75 * down) * (1 + 0.4 * up), y: 0.15 * up, tall: 1 + 0.1 * up, wide: 1 - 0.12 * up, open: down, rag: 0.9, bump: 1, boil: 6, drama: 0.8, soft: 0.25, behind: 0.45, sx: clamp(b.vx * 0.5, -1, 1), sy: clamp(b.vy * 0.5, -1, 1), flick: 0.2, glow: 0.7, gx: clamp(b.vx * 0.12, -0.35, 0.35), gy: clamp(b.vy * 0.12, -0.35, 0.35), gazeX: clamp(b.vx * 0.4, -0.8, 0.8), gazeY: clamp(b.vy * 0.4, -0.8, 0.8), track: 0, wander: 0, ground: 0 }; },
      // It falls as high ice does: bright heads below, long combed tails above.
      fall: (t, b) => ({ ...none, drama: 0.45, cells: 5, plume: 1, puff: 0.3, gait: 1.2, level: -0.5, trail_x: clamp(b.vx * 0.2, -0.4, 0.4), glow: 0.9, gx: 0, gy: -0.75, trail_y: -0.3 - 0.2 * clamp(-b.vy * 0.25, 0, 1), open: 0.26, tail: 0.8 + 0.3 * clamp(-b.vy * 0.25, 0, 1), soft: 0.2, comb: -0.2, bump: 1, rag: 1, boil: 2, behind: 0.45, sx: 0.3, sy: -1, murk: 0, snow: 0.35, snoww: 0.6, foot: 0.9, fall: 2.4, lean: 0.12 * wave(t, 0.7), x: 0.05 * wave(t, 0.6), tilt: 4 * wave(t, 0.5), gazeY: -0.6, flick: 0.1, track: 0, wander: 0, ground: 0 }),
      // A row of breakers rolls over the top of it: the air waves.
      wave: (t) => { const k = hold(t, 0, 0.35, 1.5, 2.1); return { tower: 1 - k, drama: 0.48 * k, rain: 0.55 * (1 - k), bank: k, level: -0.2, span: 1.22, deep: 0.19, shelf: 0.22, flat: 0.7, crest: k, run: 0.7 * k, bump: 0.55 + 0.45 * (1 - k), rag: 0.4 + 0.6 * k, soft: 0.1 * k, behind: 0.3, murk: 0.02, boil: 1, flick: 0.3, y: 0.05 * k, track: 0.2, wander: 0 }; },
      // It sits on the edge, and pours over it.
      perch: (t) => ({ ...none, drama: 0.8, cells: 3, gap: 0.4, level: -0.63 + 0.015 * wave(t, 0.12), rise: 1.05, stand: 1, gait: 0.5, bank: 1, span: 0.68, deep: 0.17, shelf: 0.3, flat: 0.9, spill: 0.75, pour: 2.6, lean: -0.16, puff: 0.3, comb: -0.2, boil: 0.9, bump: 1.1, rag: 0.6, behind: 0.25, dusk: 0.15, flick: 0.5, storm: 0.4, glow: 0.55 + 0.5 * wave(t, 0.31), gx: 0.12 * wave(t, 0.17), gy: 0.42, y: breathe(t), sx: 0.7, sy: 0.7, track: 0.3, wander: 0.7 }),

      // What came round the edge stays there: a small thunderhead, breathing.
      "mini-idle": (t) => ({ x: -0.4 + 0.015 * wave(t, 0.07), y: breathe(t), size: 0.84, crown: 0.5 + 0.04 * wave(t, 0.09), plate: 0.64, high: 0.62 + 0.03 * wave(t, 0.11), lean: -0.06 + 0.06 * wave(t, 0.06), boil: 1.3, flick: 0.6, rain: 0.5, rainx: -0.18, gazeX: -0.6, track: 0.4, wander: 0.3, ground: 0 }),
      // A roll of cloud comes round the edge first, turning, and the storm grows up on it.
      "mini-enter": (t) => ({ x: 0.75 - 1.05 * ease(t, 0.8), size: 0.84, tower: smooth(0.5, 1.4, t), bank: 1 - smooth(0.9, 1.7, t), level: -0.12, span: 0.85, deep: 0.2, shelf: 0.5, flat: 0, stria: 0.7, dusk: 0.45, low: 0.7, crown: 0.1 + 0.4 * smooth(0.9, 1.7, t), plate: 0.66, high: 0.1 + 0.52 * smooth(0.7, 1.6, t), spin: 1.6 * (1 - ease(t, 1.5)), boil: 2.5, rain: 0.5 * smooth(1.2, 2, t), rainx: -0.18, gazeX: -0.6, track: 0, wander: 0, ground: 0 }),
      "mini-enter-sleep": (t) => ({ ...none, x: 0.6 - 1 * ease(t, 1.6), size: 0.86, bank: 1, level: -0.5 - 0.2 * ease(t, 1.7), span: 0.8 - 0.22 * ease(t, 1.6), deep: 0.2, shelf: 0.5, flat: 0.8, soft: 0.3 + 0.2 * ease(t, 1.5), bump: 0.85, dusk: 0.16, heavy: 0.6, comb: 0.3, boil: 0.8, flick: 0, light: 1 - 0.15 * ease(t, 1.6), track: 0, wander: 0, ground: 0 }),
      // It goes along the edge as a waterspout.
      "mini-crabwalk": (t, b) => ({ x: -0.34, size: 0.86, crown: 0.3, high: 0.62, plate: 0.62, foot: 0.02, funnel: 1, thick: 0.24, rope: 0.9, fx: -0.12 + 0.06 * wave(t, 0.8), foam: 0, dust: 0.7, rainx: -0.12, white: 1, debris: 0.7, whirl: 6, rain: 0, spin: 1.4, stria: 0.8, lean: -0.2, boil: 2, flick: 0.5, fall: 3, gazeX: -0.9, track: 0, wander: 0, ground: 0 }),
      // The sun looks round the cloud.
      "mini-peek": (t) => ({ ...none, x: -0.12, cells: 2, gap: 0.3, puff: 0.44, level: -0.1, rise: 0.2, sun: 1.05 * ease(t, 0.6), sx: -0.12 - 0.5 * ease(t, 0.8), sy: 0.34, dogs: 0.75 * ease(t, 1.1), behind: 0.9, dusk: 0.3, boil: 1.4, size: 0.9, near: 0.3, gazeX: -0.8, flick: 0, track: 0.4, wander: 0, ground: 0 }),
      // Snow is being made: a small dark cloud with a steady fall.
      "mini-working": (t) => ({ ...none, x: -0.4, size: 0.86, cells: 3, gap: 0.3, puff: 0.3, level: 0.18, rise: 0.3, pump: 0.6, gait: 2.6, boil: 2.6, veil: 0.6, snow: 1.2, snoww: 0.55, foot: 0.05, fall: 2.2, rain: 0.35, rainw: 0.42, murk: 0.2, storm: 1.2, flick: 1, gazeX: -0.35, track: 0, wander: 0.1, ground: 0 }),
      "mini-alert": (t) => ({ ...none, x: -0.3, size: 0.9, bank: 1, level: 0.2, span: 0.82, deep: 0.36, shelf: 0.4, flat: 1.2, wedge: -0.9, run: -0.25, stria: 0.9, boil: 2.4, murk: 0.5, amber: 1, flick: 0.3, provoke: 0.4, ...strike(t, 1.5, { seed: 8, ax: -0.4, ay: 0, tx: -0.62 + 0.4 * rnd(Math.floor(t / 1.5)), bolts: 1 }), gazeX: -0.9, track: 0.2, wander: 0, ground: 0 }),
      // A sun shower: rain with the sun on it, and the near foot of a rainbow.
      "mini-happy": (t) => ({ ...none, x: -0.3, size: 0.86, cells: 2, gap: 0.42, puff: 0.36, level: 0.42 + 0.03 * Math.abs(wave(t, 0.5)), rise: 0.12, rain: 0.8, dusk: 0.85, rainw: 0.4, rainx: -0.05, foot: 0.3, fall: 3.4, bow: 1.15 * ease(t, 0.9), bx: 0.35, behind: 0.7, sx: -1, sy: 0.8, boil: 1.6, murk: 0, flick: 0, gazeX: -0.3, track: 0, wander: 0, ground: 0 }),
      "mini-sleep": (t) => ({ ...none, x: -0.4, size: 0.86, bank: 1, level: -0.7 + 0.02 * wave(t, 0.09), span: 0.58, deep: 0.2 + 0.015 * wave(t, 0.09), shelf: 0.5, flat: 0.8, soft: 0.5, bump: 0.85, comb: 0.3, boil: 0.25, dusk: 0.16, heavy: 0.6, murk: 0.1, night: 0.6, sky: 0.62, stars: 0.6, moon: 1, mx: 0.06, my: -0.03 + 0.02 * wave(t, 0.09), sx: 0.1, sy: 0.4, behind: 0.5, flick: 0, light: 0.85 + 0.06 * wave(t, 0.09), rate: 0.7, track: 0, wander: 0, ground: 0 }),

      // It becomes a bowl, and what it hears runs inward through it in rings.
      listen: (t) => ({ ...none, drama: 0.45, near: 0.4, bank: 1, level: 0, span: 1.05, deep: 0.16, shelf: 0.85, hole: 0.16, flat: 0.2, pitch: 0.62, ripple: 1, bump: 0.3, stria: 0, boil: 0.5, soft: 0.1, voice: 0.3 + 0.2 * wave(t, 0.8), flick: 0.15, murk: 0.1, glow: 0.5 + 0.3 * wave(t, 0.8), gx: 0, gy: 0, tilt: 5 * wave(t, 0.13), track: 0.7, wander: 0.1 }),
      // Its voice is the aurora: curtains over a low dark bank, as tall as the word is loud.
      speak: (t) => ({ ...none, speak: 1, aur: 1.25, night: 0.85, stars: 0.35, bank: 1, level: -0.72, span: 1.1, deep: 0.17, shelf: 0.4, flat: 0.8, run: 0.05, murk: 0.62, bump: 0.95, boil: 0.8, flick: 0, y: 0.03, track: 0.2, wander: 0.2 }),
      // A mackerel sky in rows. The light goes along one row, then the next.
      read: (t) => { const u = (t % 1.5) / 1.5, row = Math.floor(t / 1.5) % 4; return { ...none, rows: 1, scanx: -1.05 + 2.1 * smooth(0.02, 0.86, u), scany: 1 + row, scan: 1.4 * hump(u, 0, 0.1, 0.98), flick: 0, y: 0.02, track: 0, wander: 0 }; },
      // Night, and the cloud stands back. The stars leave their trails, and they run backward.
      remember: (t) => ({ ...none, think: 0.3, clear: 1.14, rim: 0.13, night: 1, stars: 2.4, trail: 1, pole: -1.4, murk: 0.5, behind: 0.3, sx: 0, sy: 0.1, bump: 1, boil: 0.35, flick: 0.35, storm: 0.25, y: 0.02, size: 0.96, light: 0.95, track: 0, wander: 0.1 }),
      // A snow squall that has lost its way: it is blown one way above and the other below.
      confused: (t) => ({ ...none, drama: 0.6, tower: 0.0, cells: 3, gap: 0.44, puff: 0.4, orbit: 0.35, gait: 1.6 * wave(t, 0.17), level: 0.1, rise: 0.1, lean: 0.75 * wave(t, 0.23), veil: 0.95, snow: 1.5, snoww: 0.95, gust: 1.2 * wave(t, 0.23, 0.35), foot: 0.62, fall: 2, soft: 0.3, rag: 1, comb: 0.5, tilt: 9 * wave(t, 0.19), boil: 2, murk: 0.15, flick: 0.2, x: 0.05 * wave(t, 0.37), track: 0.2, wander: 0 }),
    },
  };

  root.NyxPresences[def.id] = def;
  if (typeof module !== "undefined" && module.exports) module.exports = def;
})(typeof globalThis !== "undefined" ? globalThis : null);
