"use strict";

// Thorn: a shell of broken violet glass around a hard white light, always growing from the inside. The splinters know more
// than one shape: a flower, a blade, a cage, a jaw, a heap. They go from one to the next splinter by splinter.

(function initThorn(root) {
  const { NyxPresence } = root;
  const { clamp, smooth, beat, hump, ease, wave } = NyxPresence.tools;

  // Where the light is, for the splinters of the core and for the dust.
  const CORE = String.raw`
#define C01(x) clamp(x,0.,1.)
float budW(){return C01(x_bloom/.3);}
float openW(){return C01((x_bloom-.3)/.7);}
vec3 dishAt(vec3 p){p.yz*=rot(-.3-uP.y*.6);p.xz*=rot(.62-uP.x*.8);return p;}
vec3 lightAt(){vec3 c=vec3(uP*(.13+.05*uNr),0.); // it moves in the shell toward what it looks at
 c=mix(c,vec3(0,-.12,0),budW());
 c=mix(c,vec3(0,-.98,.05),C01(x_fold));
 c=mix(c,vec3(0,0,-.5),C01(x_order));
 c=mix(c,vec3(0,.78,0),C01(x_grip));
 c=mix(c,vec3(0,-.74,.05),C01(x_root));
 c=mix(c,dishAt(vec3(0,0,.42)),C01(x_dish));
 c=mix(c,vec3(-.3,-.72,.05),C01(x_mark));
 c=mix(c,vec3(0,-.98,.05),C01(x_hook));
 c=mix(c,vec3(0),max(C01(x_wheel),C01(x_bars)));
 c=mix(c,vec3(0,-1.02,0),C01(x_heap*1.2-.2));
 c=mix(c,vec3(0,.12,0),C01(x_plume));
 return c;}
vec3 gazeAt(vec3 p,float g){p.yz*=rot(-uP.y*.6*g);p.xz*=rot(-uP.x*.8*g);return p;}
vec3 hotCol(){return mix(uCol,vec3(1,.1,.16),C01(uA));}
vec3 ember(vec3 c){return mix(c,c*vec3(1.25,.5,.62),C01(x_heap)*(1.-C01(x_plume)));} // what is left of the light under the heap
`;

  const SHARDS = CORE + String.raw`out vec3 vB;out vec4 vC;out vec2 vK;
vec3 C,N,T;float sz,asp,tum,hr;
vec3 fib(float i,float n){float z=1.-2.*(i+.5)/n,a=i*2.3999632;return vec3(sqrt(max(0.,1.-z*z))*vec2(cos(a),sin(a)),z);}
// One splinter goes over to another shape; each starts at its own moment and tumbles on the way.
void to(float w,vec3 c,vec3 n,vec3 t,float z,float a){float k=smoothstep(hr*.5,hr*.5+.5,C01(w));C=mix(C,c,k);N=mix(N,n,k);T=mix(T,t,k);sz=mix(sz,z,k);asp=mix(asp,a,k);tum+=k*(1.-k);}
// A blade along any line: s on its spine, tg along it, sd across. Two sharp edges, thick in the middle.
vec3 bc,bn,bt3;
void steel(vec3 s,vec3 tg,vec3 sd,float w,float a,float b,float e){float q=a*2.-1.;q=b<.45?sign(q):q;float f=e<.5?1.:-1.;vec3 nr=cross(tg,sd);bc=s+sd*q*w+nr*f*(1.-abs(q))*w*.5;bn=sd*sign(q)*.55+nr*f;bt3=tg;}
vec3 cyc(vec3 p,int k){return k==0?p:k==1?p.zxy:p.yzx;}
void main(){uint id=uint(gl_InstanceID);int v=gl_VertexID;float i=float(id);
vB=vec3(v==0,v==1,v==2);hr=h(id,1u);float h2=h(id,2u),h3=h(id,3u),h4=h(id,4u),h5=h(id,5u);
vec3 hot=hotCol(),col=hot;float al=0.,face=.2;vec3 p;tum=0.;
vec3 jit=vec3(h3,h4,h5)-.5;
float bw=budW(),op=openW(),blade=C01(x_fold),star=C01(-x_fold),slice=C01(x_shear),swirl=C01(-x_shear),page=C01(x_order),helix=C01(-x_order),heap=C01(x_heap),cage=C01(x_cage),orbs=C01(x_orbs),rise=C01(x_rise),jaw=max(0.,x_jaw),
 wheel=C01(x_wheel),grip=C01(x_grip),root=C01(x_root),dish=C01(x_dish),bars=C01(x_bars),mark=C01(x_mark),hook=C01(x_hook),plume=C01(x_plume);
float flat1=max(max(mark,hook),max(bars,max(grip,root))),made=max(max(wheel,dish),max(plume,flat1));
vec3 lc=lightAt();
if(id<1180u){
 float s=float(id%3u);bool in0=s<.5,mid=s>.5&&s<1.5;vec3 dr=fib(i,1180.);uint j=id/3u;
 float ck=uT*1.7+hr*20.;float pop=step(.955-uA*.25,h(id,uint(ck)+50u))*exp(-fract(ck)*4.)*(1.-heap);
 float ang=t_spin*(.1+.09*s)*(mid?-1.:1.);dr.xz*=rot(ang);
 vec3 t1=normalize(cross(dr,vec3(.31,.9,.2))),t2=cross(dr,t1);float an=hr*TAU;
 N=normalize(dr+jit*.35);T=t1*cos(an)+t2*sin(an);asp=1.;
 if(in0){ // the core: small bright splinters packed round the light
  float R=.17*(1.+.28*x_core+.06*sin(uT*1.3)+.45*uV+.3*uSpark);
  C=dr*R*(.35+1.*h2);sz=.05+.05*h3;
  if(orbs>0.)C*=1.-.35*orbs;
  C.y*=1.+1.2*helix;C.y*=1.-.6*heap;C.x*=1.+1.1*C01(jaw*1.5);C.y*=1.-.25*C01(jaw);
  C+=lc;al=mix(.13,.05,h2)*(1.+.9*x_core+1.2*uV)*(1.-.65*page);al*=max(0.,1.-.86*heap);col=ember(mix(hot,vec3(1),.75*(1.-h2)));face=.3;
 }else{
  float R=(mid?.47:.74)*(1.+.035*sin(uT*.7+s*2.));
  C=dr*(R+(h2-.5)*.09);sz=(mid?.12:.17)*(.45+1.*h3);
  float li=abs(dot(N,normalize(vec3(-.5,.8,.6))));
  // standing on end, in a wave that runs toward what it looks at
  float wv=pow(.5+.5*sin(dot(dr,normalize(vec3(uP*1.2,.5)))*3.6-uT*3.4),5.);float up=rise*mix(1.,.04+1.3*wv,C01(x_rise-1.));
  up*=mix(1.,.12+.88*smoothstep(-.25,.65,dot(dr,normalize(vec3(uP*1.35,.38)))),C01(x_aim));vec3 out1=normalize(dr-vec3(uVel*.42,0.)+vec3(uP,.3)*.35*rise+vec3(0,1e-3,0));
  C+=dr*.13*up;float thin=mix(1.,h5<.55?.3:1.25,up);T=mix(T,out1,up);N=mix(N,cross(out1,T.yzx),up);asp=mix(asp,h5<.55?1.9:3.1,up);sz*=1.-.3*up;
  // two halves come apart; the splinters at the rim are teeth
  if(jaw>.001){float g=C.y>0.?1.:-1.;float rim=smoothstep(.34,.12,abs(C.y))*(mid?0.:1.)*smoothstep(.06,.5,jaw);
   al+=rim*.3;T=mix(T,vec3(-C.x*.7,-g,-C.z*.7),rim);N=mix(N,normalize(vec3(C.x,0.,C.z)+1e-3),rim);asp=mix(asp,2.4,rim);sz=mix(sz,.045+.065*C01(jaw*1.4),rim);
   C.y*=1.-.3*C01(jaw);C.xz*=1.+.08*C01(jaw);C.y+=g*jaw*.52*(.8+.4*C.z);}
  float b;
  if(bw>0.){ // a flower: shut it is a bud, twisted closed
   float n=mid?5.:7.,k=float(j%(mid?5u:7u));float u=pow(h2,.75),q=h3*2.-1.;q=sign(q)*pow(abs(q),.55);
   float A=mix(.78,mid?.35:.72,op),B=mix(-1.56,mid?.75:1.05,op);if(abs(B)<.03)B=.03;float L=mix(mid?.95:1.55,mid?.85:1.12,op);
   float ph=A+B*u;float r=.05+L*(cos(A)-cos(ph))/B,y=L*(sin(ph)-sin(A))/B;float az=(k+(mid?.5:0.))/n*TAU+t_spin*.13+(1.-op)*u*1.5;
   float w=q*sin(3.1416*pow(u,.72))*mix(.26,mid?.24:.37,op);vec3 rd=vec3(cos(az),0,sin(az)),td=vec3(-sin(az),0,cos(az));
   vec3 c=rd*r+td*w+vec3(0,y-mix(.74,.3,op),0);c+=rd*(-.12*q*q*op);vec3 t=rd*sin(ph)+vec3(0,cos(ph),0)-td*q*.5*u,nn=rd*cos(ph)-vec3(0,sin(ph),0)+td*q*.4;
   float tip=mix(.12,.85,op);c.yz*=rot(tip);t.yz*=rot(tip);nn.yz*=rot(tip);
   to(bw,c,nn+jit*.3,t,.075+.07*h4,1.9);al+=bw*(.13*smoothstep(.55,1.,abs(q))+.1*u);
  }
  if(cage>0.){ // two cages of struts, one in the other
   int e=int(j%30u);vec3 a,bb;const float P=1.618;if(e<6){int k=e/2;float g=e%2==0?1.:-1.;a=cyc(vec3(0,1,g*P),k);bb=cyc(vec3(0,-1,g*P),k);}
   else{int m=e-6,k=m%3,q=m/3;float g1=(q&1)>0?1.:-1.,g2=(q&2)>0?1.:-1.,g3=(q&4)>0?1.:-1.;a=cyc(vec3(0,g1,g2*P),k);bb=cyc(vec3(g3,g1*P,0),k);}
   float R2=(mid?.56:1.02)/1.902*(1.+.025*sin(uT*2.1));vec3 c=mix(a,bb,h2)*R2,t=bb-a;c+=jit*.035;float g=t_spin*(mid?-.42:.26);c.xz*=rot(g);t.xz*=rot(g);c.xy*=rot(.35);t.xy*=rot(.35);
   to(cage,c,normalize(c)+jit,normalize(t),mid?.04:.05,2.6);al+=cage*(mid?.16:.2+.25*smoothstep(.38,.5,abs(h2-.5)));
  }
  if(slice>0.){ // cut into discs that turn against each other
   float k=floor(hr*4.999)-2.,y=k*.33;float ask=1.-C01(slice*2.-1.);float rr=sqrt(max(.05,1.-y*y/.72))*.86;float g=h2*TAU+t_spin*(mod(k,2.)<.5?1.:-1.)*(.55+.12*k);float r=rr*(h3<.62?.93+.07*h4:.45+.5*h4);
   vec3 c=vec3(cos(g)*r,y+(h5-.5)*.03,sin(g)*r),t=vec3(-sin(g),0,cos(g)),n=vec3(0,1,0)+jit*.5;y=.36+ask*1.1*sin(k*2.1+uT*.5);c.yz*=rot(y);t.yz*=rot(y);n.yz*=rot(y);y=ask*.9*cos(k*1.7+uT*.37);c.xy*=rot(y);t.xy*=rot(y);n.xy*=rot(y);
   to(slice*2.,c,n,t,.055+.06*h4,1.7);al+=slice*(h3<.62?.15:.02);
  }
  float inn=1.;
  if(swirl>0.){ // everything is drawn in along three arms
   float u=fract(h2-uT*.16),k=float(j%3u);float r=.16+.98*u,g=k/3.*TAU+u*4.4+t_spin*.5+(h3-.5)*.55*(.4+u);
   vec3 c=vec3(cos(g)*r,(h4-.5)*.09,sin(g)*r),t=normalize(vec3(cos(g),0,sin(g))+vec3(-sin(g),0,cos(g))*4.4*r),n=vec3(0,1,0)+jit*.9;c.yz*=rot(.95);t.yz*=rot(.95);n.yz*=rot(.95);
   inn=mix(1.,smoothstep(0.,.12,u)*smoothstep(1.,.88,u),swirl);to(swirl,c,n,t,.05+.07*u,2.);al+=swirl*(.1+.22*pow(1.-u,2.));
  }
  if(blade>0.){ // folded into one long blade
   float y=1.-1.72*pow(h2,.85);y=.12+y*1.0;float top=1.12,lo=-.6,wide=-.22;float w=y>wide?(top-y)/(top-wide):(y-lo)/(wide-lo);w=max(0.,w)*.36;
   float q=h3*2.-1.;q=h4<.34?sign(q):q;vec3 c=vec3(q*w,y,(1.-abs(q))*.13*(h5<.5?1.:-1.)*(w/.36)),n=vec3(sign(q)*.55,0,h5<.5?1.:-1.)+jit*.3,t=vec3(y>wide?-sign(q)*.27*abs(q):sign(q)*.8*abs(q),1,0);
   float g=.55*sin(uT*.8);c.xz*=rot(g);t.xz*=rot(g);n.xz*=rot(g);to(blade,c,n,t,.06+.06*hr*(w/.36),2.3);al+=blade*(h4<.34?.24:.01);
  }
  if(star>0.){ // folded flat into a star
   float g=h2*TAU,q=h2*8.+.5,odd=mod(floor(q),2.),pt=abs(fract(q)*2.-1.);
   float Rp=mix(.3,odd<.5?1.16:.74,pow(pt,1.7));float r=Rp*(h3<.42?1.:.25+.75*sqrt(h4));if(mid)r*=.8;float gg=g+t_spin*.22*(mid?-1.:1.);
   vec3 c=vec3(cos(gg)*r,sin(gg)*r,(h5-.5)*.06*(1.-r)),t=vec3(cos(gg),sin(gg),0);to(star,c,vec3(0,0,1)+jit*.55,t,.05+.06*hr,2.3);al+=star*(h3<.42?.2:.03);
  }
  if(page>0.){ // laid out in lines, like something written
   float cx=float((j*2u+(mid?0u:1u))%29u),ry=float((j*2u+(mid?0u:1u))/29u);float x=(cx-14.)/14.*.98,y=.8-ry/26.*1.55;float word=step(.2,h(uint(cx/2.)+uint(ry)*17u,71u));
   float line=mod(floor(uT*2.6),26.),pos=fract(uT*2.6)*2.3-1.15;float here=exp(-abs(ry-line)*1.6)*(.35+exp(-pow((x-pos)*3.2,2.)));
   vec3 c=vec3(x,y,.38*abs(x)-.12+here*.08),t=vec3(1,0,sign(x)*.38),n=vec3(-sign(x)*.38,.1,1)+jit*.12;c.yz*=rot(-.28);n.yz*=rot(-.28);
   to(page,c,n,t,.032,1.4);al=mix(al,(.42+1.3*here)*word,page);col=mix(col,vec3(1),.6*C01(here)*page);
  }
  if(helix>0.){ // two strands, wound, with what was kept between them
   float y=h2*2.-1.,k=float(j%2u);float g=y*4.3+t_spin*.5+k*3.14159;float rung=step(.7,h3);float gy=(floor(y*9.)+.5)/9.;if(rung>.5){y=gy;g=y*4.3+t_spin*.5;}
   float r=rung>.5?(h4*2.-1.)*.46:.46+.03*(h5-.5);vec3 c=vec3(cos(g)*r,y*1.12,sin(g)*r),t=rung>.5?vec3(cos(g),0,sin(g)):normalize(vec3(-sin(g)*.46*4.3,1.12,cos(g)*.46*4.3));
   to(helix,c,vec3(cos(g),.2,sin(g))+jit*.8,t,rung>.5?.035:.06,rung>.5?2.:2.4);float mem=exp(-pow(fract(uT*.28)*3.-1.5-y,2.)*14.);al+=helix*((rung>.5?.02:.14)+mem*.7);
  }
  if(orbs>0.){ // broken up into three small ones, or six
   uint g0=j%6u;float many=C01(x_orbs-1.);float g=float(g0/2u)/3.*TAU+float(g0%2u)*TAU/6.*many+t_spin*.8;float ro=mix(.27,.2,many);
   vec3 mc=vec3(cos(g)*.86,sin(g)*.74+.04,sin(g+1.)*.35);vec3 d=fib(float(j/6u)*2.+(mid?0.:1.),132.);d.xz*=rot(t_spin*1.3+g);d.xy*=rot(float(g0));
   vec3 c=mc+d*ro*(mid?.4:1.);to(orbs,c,d+jit*.4,cross(d,vec3(.3,.9,.2)),(mid?.035:.075)*(.6+.8*h4)*(ro/.24),1.2);al+=orbs*(mid?.35:.06);
  }
  if(heap>0.){ // broken glass on the ground
   bool slab=h(id,14u)<.036;float g=h3*TAU,r=slab?.12+.8*pow(h2,.8):h2*1.05,el=slab?mix(1.25,.1,r)*(.35+.9*h4):.1,z=slab?.15+.17*h5*(1.-.55*r):.018+.03*h5*h5,as=slab?2.3:1.4,a2=g+3.1416+(h(id,15u)-.5)*2.4;
   vec3 t=normalize(slab?vec3(cos(a2)*cos(el),sin(el),sin(a2)*cos(el)*.4):vec3(cos(an),.1,sin(an)));
   vec3 c=vec3(cos(g)*r,-1.13-sin(g)*r*.08,sin(g)*r*.5)+(slab?t*as*z*.5:vec3(0)),n=vec3(jit.x*1.2,.25+jit.y,1.);
   to(heap,c,n,t,z,as);al=mix(al,slab?.62:.03*step(.85,h4),heap);
  }
  if(wheel>0.){ // a wheel with a cutting rim, rolling on the ground
   float n=12.,k=float(j%12u),a0=h2*TAU;vec3 c,t,nn=vec3(0,0,1)+jit*.5;float zz=h4<.5?.09:-.09;
   if(!mid){ if(h3<.5){c=vec3(cos(a0)*.86,sin(a0)*.86,zz);t=vec3(-sin(a0),cos(a0),0);}
    else{float u=h4,g=(k+.5)/n*TAU+u*.42;float r=.86+.25*u;c=vec3(cos(g)*r,sin(g)*r,(h5-.5)*.16*(1.-u));t=normalize(vec3(cos(g),sin(g),0)*.25+vec3(-sin(g),cos(g),0)*.42);} }
   else if(h3<.3){c=vec3(cos(a0)*.3,sin(a0)*.3,zz);t=vec3(-sin(a0),cos(a0),0);}
   else{float g=floor(h5*6.)/6.*TAU+(h2-.5)*.7,r=.3+.56*h2;c=vec3(cos(g)*r,sin(g)*r,zz*.5);t=vec3(cos(g),sin(g),0);}
   c.xy*=rot(t_roll);t.xy*=rot(t_roll);nn.xy*=rot(t_roll);float yw=.62;c.xz*=rot(yw);t.xz*=rot(yw);nn.xz*=rot(yw);
   to(wheel,c,nn,t,mid?.05:.065,2.2);al+=wheel*(mid?.17:.27);
  }
  if(grip>0.){ // four prongs hang from the light and close round a block
   if(!mid){float k=float(j%3u),az=k/3.*TAU+.5+.3*sin(uT*.45),u=h2,R4=.66+.03*sin(uT*1.1);float r=.05+R4*sin(3.1416*pow(u,.8))+.1*u,dr1=R4*2.513*pow(max(u,.02),-.2)*cos(3.1416*pow(u,.8))+.1;
    vec3 rd=vec3(cos(az),0,sin(az)),sd=vec3(-sin(az),0,cos(az));steel(rd*r+vec3(0,.78-1.62*u,0),normalize(rd*dr1-vec3(0,1.62,0)),sd,.2*sin(3.1416*min(1.,.1+u*.9)),h3,h4,h5);}
   else{int e=int(j%12u),ax=e/4;vec3 a=cyc(vec3(h2*2.-1.,(e&1)>0?1.:-1.,(e&2)>0?1.:-1.),ax),d1=cyc(vec3(1,0,0),ax);if(h3<.3)a=cyc(vec3(h2*2.-1.,h4*2.-1.,(e&2)>0?1.:-1.),ax);
    float g=uT*.35;a.xy*=rot(.7854);d1.xy*=rot(.7854);a.yz*=rot(.6155);d1.yz*=rot(.6155);a.xz*=rot(g);d1.xz*=rot(g);bc=a*.27+vec3(0,-.16,0);bn=a+jit*.4;bt3=d1;}
   bc.yz*=rot(.2);bn.yz*=rot(.2);bt3.yz*=rot(.2);to(grip,bc,bn,bt3,mid?.036:.06,mid?2.8:2.3);al+=grip*(mid?(h3<.3?.1:.42):(h4<.45?.32:.03));col=mix(col,vec3(1),mid?.45*grip:0.);
  }
  if(root>0.){ // crystals grown out of an edge, and short ones hanging under it
   uint k=j%9u;float kf=float(k),r1=h(k,31u),q=h2;vec3 b0,up;float H,wd;
   if(k<6u){float x=(kf-2.5)/2.5;b0=vec3(x*.5,-1.06,(mod(kf,2.)-.5)*.24);H=k==0u?.78:k==1u?1.2:k==2u?1.72:k==3u?.98:k==4u?1.36:.62;wd=.1+.055*H;up=normalize(vec3(x*.62+.06,1.,0));}
   else{b0=vec3((kf-7.1)*.5,-1.06,.05);H=.2+.12*r1;wd=.07;up=vec3(0,-1,0);}
   float w=wd*(q<.62?.72+.28*q/.62:(1.-q)/.38);vec3 sd=vec3(up.y,-up.x,0);float tw=(r1-.5)*1.1;sd.xz*=rot(tw);steel(b0+up*q*H,up,sd,w,h3,h4,h5);
   if(h5<.1){bc=vec3((h3*2.-1.)*1.15,-1.06,.1);bt3=vec3(1,0,0);bn=vec3(0,.6,.8);}
   to(root,bc,bn+jit*.3,bt3,.05+.03*hr,2.5);al+=root*(h5<.1?.3:h4<.45?(k<6u?.3:.16):.04);
  }
  if(dish>0.){ // a dish: what is said runs down it to the light
   float r,g=h3*TAU;vec3 t;if(mid){r=.18+.86*h2;g=floor(h3*16.)/16.*TAU;t=vec3(cos(g),sin(g),1.05*r);}else{r=.32+.24*float(j%4u);t=vec3(-sin(g),cos(g),0);}
   vec3 c=vec3(cos(g)*r,sin(g)*r,.62*r*r-.34),nn=vec3(-cos(g)*r,-sin(g)*r,1.)+jit*.25;float in1=pow(.5+.5*sin(r*9.+uT*5.),4.);
   to(dish,dishAt(c),dishAt(nn),dishAt(normalize(t)),mid?.05:.06,2.4);al+=dish*(mid?.02+.12*in1:.1+.34*in1);
  }
  if(bars>0.){ // the voice, stood up in blades
   float k=float(j%15u)-7.,x=k/7.,en=exp(-x*x*2.2),own=.55+.45*cos(k*2.6),bt=pow(abs(sin(uT*7.1+k*1.9)*.6+sin(uT*11.3-k*2.7)*.4),.7);
   float H=.07+en*own*.32+en*uV*(.3+.7*bt)*1.2,q=h2*2.-1.;steel(vec3(x*1.12,q*H,-.16*x*x),vec3(0,1,0),vec3(1,0,0),.052*(1.-abs(q))+.004,h3,h4,h5);
   to(bars,bc,bn+jit*.3,bt3,.034+.03*H,2.);al+=bars*(.2+.12*abs(q));
  }
  if(mark>0.){ // done: two blades meet in the light
   bool sh=(j%10u)<3u;vec3 a=vec3(-.3,-.72,0),b1=sh?vec3(-.95,.02,0):vec3(.86,1.02,0),tg=normalize(b1-a);float u=h2,w=(sh?.15:.19)*(u<.26?u/.26:(1.-u)/.74);
   steel(mix(a+tg*.12,b1,u),tg,vec3(-tg.y,tg.x,0),w,h3,h4,h5);float g=.35*sin(uT*.7);bc.xz*=rot(g);bn.xz*=rot(g);bt3.xz*=rot(g);to(mark,bc,bn+jit*.3,bt3,.05+.045*hr,2.4);al+=mark*(h4<.45?.24:.02);
  }
  if(hook>0.){ // the blade again, but it has bent
   const float R3=.47;float u=h2,ag=mix(3.05,-1.3,u/.72);vec3 s,tg;if(u<.72){s=vec3(cos(ag)*R3,.5+sin(ag)*R3,0);tg=vec3(sin(ag),-cos(ag),0);}
   else{float v=(u-.72)/.28;vec3 a=vec3(cos(-1.3)*R3,.5+sin(-1.3)*R3,0),m=vec3(-.02,-.04,0),e=vec3(0,-.62,0);s=mix(mix(a,m,v),mix(m,e,v),v);tg=normalize(mix(m-a,e-m,v));}
   float w=.17*smoothstep(0.,.42,u)*(u<.72?1.:1.-(u-.72)/.28)+.004;steel(s,tg,vec3(-tg.y,tg.x,0),w,h3,h4,h5);float g=.6*sin(uT*.9);bc.xz*=rot(g);bn.xz*=rot(g);bt3.xz*=rot(g);
   to(hook,bc,bn+jit*.3,bt3,.042+.035*hr,2.1);al+=hook*(h4<.45?.22:.02);
  }
  if(plume>0.){ // a whirl stands up out of the heap with the light in it
   float u=pow(h2,.7),b1=float(j%3u),g=b1/3.*TAU+u*6.+t_spin*.7+(h3-.5)*(mid?2.1:.5),r=.07+.8*pow(u,1.35);bc=vec3(cos(g)*r,-1.12+1.75*u,sin(g)*r);vec3 t=normalize(vec3(-sin(g)*r*6.+cos(g)*.9*u,1.75,cos(g)*r*6.+sin(g)*.9*u));bn=vec3(cos(g),.2,sin(g));
   bc.yz*=rot(.22);t.yz*=rot(.22);
   to(plume,bc,bn+jit*.5,t,.04+.075*u*(.5+h4),2.2);al+=plume*(mid?.02:.17);
  }
  // apart, each hanging where it stopped
  float bu=max(0.,x_burst)+.12*uSpark;if(bu>0.){vec3 d=normalize(C+dr*.05+1e-4);float l=length(C);C+=d*bu*(.08+.5*h2*h2)*(l+.25);C+=jit*bu*.24;tum+=bu*.9;sz*=1.+.35*C01(bu)*h3;}
  C+=dr*pop*.2*(1.-.8*flat1)+dr*uV*(1.-bars)*.07*sin(dr.y*12.+uT*13.);
  C.xy-=uVel*(.02+.085*h4*(mid?.4:1.))*(1.-.6*max(blade,wheel)); // the loose ones trail behind
  float formed=max(max(max(bw,cage),max(slice,swirl)),max(max(blade,star),max(max(page,helix),max(orbs,heap))));formed=max(formed,made);
  al+=(mid?.075:.125)*(.35+li)*mix(1.,.55,formed)*(1.-page)+pop*.8+up*.05;al*=inn*mix(1.,thin,1.-formed);al*=1.-.4*bw*(1.-op);al*=1.+.7*C01(bu)*h2;
  col=mix(col,vec3(1),C01(.7*pop+.12*formed));face=.17*(1.-.6*heap);
 }
 float bt=min(tum,1.4)*(hr-.5)*9.;
 N=normalize(N+vec3(1e-4,2e-4,3e-4));T=T-N*dot(N,T);T=length(T)<1e-3?normalize(cross(N,vec3(.31,.9,.2))):normalize(T);
 vec3 B=cross(N,T);N=N*cos(bt)+B*sin(bt);B=cross(N,T);
 float gl=max(max(max(bw*.7,cage*.6),max(slice*.6,swirl*.5)),max(max(blade,star),max(page,helix)));float gg=mix(.9,.45,gl)*(1.-heap)*(1.-.8*orbs)*(1.-.75*flat1)*(1.-.7*wheel)*(1.-max(dish,plume));
 vec3 q=v==0?T*asp:v==1?-T*asp*(.35+.3*h4)+B*(.6+.4*h5):-T*asp*(.45+.3*h5)-B*(.6+.4*h4);
 p=C+q*sz;p-=lc*float(in0);p=gazeAt(p,gg);p+=lc*float(in0);vec3 n2=gazeAt(N,gg);
 // glass: each face catches the light for a moment as it turns
 float gli=pow(abs(dot(n2,normalize(vec3(-.45,.62,.64)))),26.);
 al*=1.+(in0?.5:3.2)*gli;col=mix(col,vec3(1),(in0?.2:.65)*gli);col*=1.+vec3(.25,-.12,.1)*(h5-.5)*2.;
 al*=mix(.45,1.15,smoothstep(-.55,.55,C.z));al*=1.+uSpark*.8;
}else{ // the spears
 uint k=id-1180u;vec3 f0=fib(float(k),120.);f0.xz*=rot(t_spin*.1);
 vec3 at=normalize(vec3(uP*1.35,.38));float lean=C01(max(0.,x_aim)+(.3+.4*uNr+.3*uE)*(1.-star)*(1.-.8*C01(jaw*2.)));vec3 dr=normalize(mix(f0,at+f0*.54,.95*lean)+1e-4);
 float len=max(0.,x_spear+(.3*uNr+.15*uE)*(1.-C01(-x_aim)))*(1.-C01(jaw*2.)*smoothstep(.5,.25,abs(dr.y))),L=.07+.13*h3*(.5+.5*sin(uT*1.6+i));float w=.017+.012*h4;float from=.48+.24*h5;float tip=min(1.56,.7+L+len*(.24+.52*h2*h2));
 float cr=C01(-x_aim);vec3 base=dr*from,end=dr*tip;
 if(cr>0.){float n=11.,m=float(k%11u),r2=float(k/11u)/11.;float g=(m+(r2-.5)*.62)/n*TAU+t_spin*.12;float hgt=(1.-abs(r2-.5)*1.7)*(mod(m,2.)<.5?1.:.68);vec3 rg=vec3(cos(g),0,sin(g));
  vec3 b2=mix(rg*.5+vec3(0,.42,0),rg*.14,bw),e2=mix(rg*(.56+.22*hgt*len)+vec3(0,.5+.8*hgt*len,0),rg*(.14+.46*hgt*len)+vec3(0,1.02*hgt*len,0),bw);float ti=mix(.22,.8,bw);b2.yz*=rot(ti);e2.yz*=rot(ti);base=mix(base,b2,cr);end=mix(end,e2,cr);}
 float gone=max(max(max(bw,heap),max(slice,swirl)),max(max(blade,page),max(helix,orbs)));gone=max(gone*(1.-C01(x_spear)),made);end=mix(end,base,gone);
 end.xy-=uVel*.07;end+=normalize(end+1e-4)*uV*.12*h2;
 vec3 dd=end-base;vec3 sd=cross(dd,vec3(.12,.1,1.));sd=length(sd)<1e-4?vec3(1,0,0):normalize(sd);
 p=v==0?end:base+sd*(v==1?w:-w);p=gazeAt(p,.6*(1.-lean));p.y=max(p.y,-1.2);
 al=(.2+.5*C01(len)*(1.-.4*lean*C01(x_spear)-.3*C01(-x_aim)))*(1.-gone);al*=mix(.5,1.1,smoothstep(-.5,.5,dr.z));col=mix(hot,vec3(1),.35);face=.35;
}
float d=h(id,9u);float f=smoothstep(d*.6,d*.6+.4,uF);f=f*f*(3.-2.*f);p=mix(p*(1.4+d*.5)+sph(d,h(id,12u))*.25,p,f);al*=smoothstep(0.,.8,uF)*mix(.2,1.,f);
vC=vec4(col,max(0.,al)*mix(.22,1.,uW));vK=vec2(face,id>=1180u?0.:id%3u==0u?1.:2.);gl_Position=proj(p);}`;

  // Bright along the edges, dim across the face, one corner clearer than the others. Its alpha is smoke in the glass: the body it has on a white window.
  const GLASS = String.raw`in vec3 vB;in vec4 vC;in vec2 vK;uniform float uG;out vec4 o;
void main(){vec3 w=fwidth(vB);vec3 s=smoothstep(vec3(0),w*1.35,vB);float e=1.-min(s.x,min(s.y,s.z));if(vK.y<.5){o=vec4(vC.rgb*vC.a*uG*smoothstep(-.05,.45,vB.x)*(1.25-.35*vB.x)*1.2,.05*vC.a);return;}
float k=vK.x*(.45+1.3*vB.x*vB.x)+e*1.3;float loose=clamp(x_burst,0.,1.),smoke=vK.y>1.5?min(.13+.3*loose,vC.a*(.8+2.*loose))*uF:.01;o=vec4(vC.rgb*(vC.a*k*uG*2.+smoke*(.13+.12*loose)),smoke);}`;

  // The light itself, and splinters too small to see except when they flash.
  const DUST = CORE + String.raw`out vec4 vC;
void main(){uint id=uint(gl_VertexID);float a=h(id,1u),b=h(id,2u),c=h(id,3u),d=h(id,4u),e=h(id,5u);vec3 hot=hotCol(),p,col;float al,sz=1.;
if(a<.45){p=sph(b,c)*pow(d,1.2)*.24*(1.+.35*x_core+.5*uV+.4*uSpark);p*=1.+.16*sin(p.x*30.+uT*3.)*sin(p.y*26.-uT*2.)*(1.+1.5*uH);p.y*=1.-.5*C01(x_heap);p+=lightAt();
 al=(.2+.2*max(-.7,x_core)+.3*uV+.3*uSpark)*(1.-.6*C01(x_order));col=ember(mix(hot,vec3(1),.6));}
else{float life=fract(uT*(.05+.05*b)+c);float R=.25+life*(.95+.2*max(0.,x_burst));p=sph(d,e)*R;p.xz*=rot(uT*.1+life*2.);p.y=mix(p.y,-1.02+life*.7*b,C01(x_heap));p.xy-=uVel*.16*life;
 float fl=pow(max(0.,sin(uT*(1.5+3.*b)+c*40.)),12.);al=(.1+1.6*fl)*smoothstep(0.,.15,life)*(1.-life)*.75;col=mix(hot,vec3(1),.3+.4*fl);sz=1.+.8*fl;}
al*=smoothstep(0.,.8,uF)*mix(.2,1.,uW);vC=vec4(col*al,1.);gl_Position=proj(p);gl_PointSize=max(1.,uS/210.*(1.2+p.z*.5)*sz);}`;

  const breathe = (t) => 0.02 * wave(t, 0.16);
  const loop = (t, every) => t % every;

  const def = {
    id: "thorn",
    name: "Thorn",
    collection: "The Matter",
    description: "A shell of broken violet glass, always growing from the inside. The splinters fold into a flower, a blade, a cage or a jaw, and end as a heap on the ground.",
    color: "#b196ff",
    gain: 1,
    pool: [0.86, 1.15, 1.6],
    feel: { lean: 6, squash: 0.16 },
    channels: {
      bloom: { rest: 0, hz: 1.7 }, // 0.3 a shut bud, 1 an opened flower
      fold: { rest: 0, hz: 2.6 }, // above 0 one long blade with the light under its foot, below 0 a flat star
      shear: { rest: 0, hz: 1.8 }, // above 0 discs that turn against each other, below 0 drawn in along three arms
      order: { rest: 0, hz: 1.8 }, // above 0 lines on a page, below 0 two wound strands
      cage: { rest: 0, hz: 2 }, // struts, the light in the open
      orbs: { rest: 0, hz: 1.8 }, // 1 three small ones, 2 six
      heap: { rest: 0, hz: 2 }, // broken glass on the ground
      burst: { rest: 0, hz: 4.5, damping: 0.8 }, // flown apart
      rise: { rest: 0, hz: 3.4, damping: 0.7 }, // 1 the splinters stand on end, 2 they do so in a wave
      wheel: { rest: 0, hz: 1.9 }, // a wheel with a cutting rim
      roll: { rest: 0, hz: 4, flow: true }, // how fast it turns
      grip: { rest: 0, hz: 1.9 }, // prongs under the light, closed round a block
      root: { rest: 0, hz: 1.8 }, // crystals grown out of an edge
      dish: { rest: 0, hz: 2.2 }, // a dish turned to what it hears
      bars: { rest: 0, hz: 2.4 }, // a row of blades as long as the voice is loud
      mark: { rest: 0, hz: 2.4 }, // two blades that meet: done
      hook: { rest: 0, hz: 2 }, // the blade bent over its light: a question
      plume: { rest: 0, hz: 3.2 }, // a whirl that stands up out of the heap
      jaw: { rest: 0, hz: 3 }, // two halves with teeth
      spear: { rest: 0, hz: 4.5, damping: 0.6 }, // how far the spears are out
      aim: { rest: 0, hz: 3 }, // 1 all toward what it looks at, -1 a crown
      core: { rest: 0, hz: 4 },
      spin: { rest: 1, hz: 1.8, flow: true },
    },
    layers: [{ kind: "tiles", count: 1300, corners: 3, vertex: SHARDS, fragment: GLASS }, { kind: "points", count: 5200, vertex: DUST }],
    still: { flourish: 2.6, settle: 3.7, "poke-left": 0.3, "poke-right": 0.3, wave: 0.75, double: 0.3, jump: 0.42, "mini-enter": 0.45, "mini-enter-sleep": 1.3, wake: 0.95, yawn: 1.6, collapse: 0.6, annoyed: 0.9, "work-3": 2.05, attention: 1.9 },

    // It bristles toward that side.
    look: (x, y, t) => ({ rise: 1, spear: 0.8 + 0.08 * wave(t, 0.4), aim: 0.9, x: x * 0.05, y: y * 0.05, core: 0.2, spin: 0.5 }),

    stages: {
      idle: (t) => ({ y: breathe(t), core: 0.12 * wave(t, 0.1) }),
      // The shell shuts to a bud, opens as a flower, and is a shell again.
      flourish: (t) => ({ bloom: 0.3 * ease(t, 0.9) * (1 - smooth(4.6, 5.8, t)) + 0.68 * hump(t, 1.1, 2.5, 5.2), core: 0.9 * hump(t, 1.2, 2.4, 5), y: 0.04 * hump(t, 1, 2.6, 5.4), spin: 1 + 2 * hump(t, 0.8, 2.2, 5), gazeY: 0.1, track: 0.2, wander: 0.1 }),
      // All its spears go round the room, slowly, and stop once.
      survey: (t) => { const a = 0.6 + 5.6 * ease(t, 6.3) + 0.4 * wave(t, 0.3); return { spear: 1.1 * ease(t, 0.7) * (1 - smooth(5.7, 6.5, t)), aim: 1, gazeX: 0.95 * Math.cos(a), gazeY: 0.8 * Math.sin(a), track: 0, wander: 0, spin: 0.35, core: 0.3 }; },
      // It shuts, opens a little like a lantern to let the light out, and shuts again.
      settle: (t) => ({ bloom: 0.3 * ease(t, 1.6) * (1 - smooth(6, 7, t)) + 0.11 * hump(t, 2, 3.6, 5.4), y: -0.34 * ease(t, 2) * (1 - smooth(6, 7, t)) + breathe(t), spin: 0.6, core: -0.35 + 1.2 * hump(t, 2, 3.6, 5.4), light: 0.9, wander: 0.3 }),
      // A wheel with a cutting rim: it rolls.
      roam: (t, b) => ({ wheel: 1, roll: (-b.vx || -1.5 * b.facing) / 0.95, core: 0.2, y: -0.14 + 0.012 * wave(b.travelled, 0.8), spin: 0.6, track: 0, wander: 0 }),

      think: (t) => ({ think: 0.8, shear: 1, spin: 3.4 + 1.2 * wave(t, 0.2), core: 0.45 + 0.4 * wave(t, 0.5), gazeX: 0.3, gazeY: 0.3, track: 0, wander: 0.2 }),
      // One: a wave runs over it. Two: the shell is a cage and the light works in it. Three: a saw.
      "work-1": (t) => ({ rise: 2, spin: 0.6, core: 0.25 + 0.35 * beat(t, 1.85), gazeX: 0.6 * wave(t, 0.09), gazeY: -0.5, track: 0.1, wander: 0 }),
      "work-2": (t) => ({ cage: 1, spin: 2.6, core: 0.6 + 0.9 * beat(t, 1.1), y: breathe(t), track: 0.15, wander: 0.2 }),
      "work-3": (t) => { const k = hump(loop(t, 0.9), 0, 0.2, 0.85); return { fold: -1, spear: 0.25 + 1.15 * k, spin: 4 + 11 * k, core: 0.6 + 1.3 * k, size: 0.9 + 0.1 * k, track: 0.1, wander: 0.1 }; },
      juggle: (t) => ({ orbs: 1, spin: 2.6 + 1.9 * wave(t, 0.4), core: 0.2 + 0.4 * wave(t, 0.4), size: 1 - 0.07 * wave(t, 0.4, 0.1), y: 0.05 * wave(t, 0.6), tilt: 9 * wave(t, 0.3), track: 0.1, wander: 0 }),
      "juggle-2": (t) => ({ orbs: 2, spin: 4, core: 0.7 + 0.4 * beat(t, 0.8), y: 0.04 * wave(t, 0.9), tilt: 8 * wave(t, 0.4), track: 0, wander: 0 }),

      // It has flown apart and nothing moves any more, except that it twitches.
      error: (t) => { const k = hump(loop(t, 2.1), 0, 0.1, 0.8); return { burst: 0.98 + 0.3 * k, alarm: 0.8, spin: 0.03, core: -0.5 + 1.5 * k, light: 0.85 + 0.3 * k, tilt: 6 + 5 * k, y: -0.04, wander: 0, track: 0.1 }; },
      // Done: two blades meet in the light, a tick.
      attention: (t) => { const k = hump(loop(t, 1.5), 0, 0.3, 1.4); return { mark: 1, core: 0.3 + 1.5 * k, y: 0.06 * k, size: 0.95 + 0.07 * k, spin: 1, gazeY: 0, track: 0.3, wander: 0 }; },
      // It needs you: a blade on its point of light.
      notification: (t) => { const l = loop(t, 1.1), k = hump(l, 0, 0.16, 0.95), ring = hump(l, 0, 0.1, 0.6); return { fold: 1, y: -0.06 + 0.3 * k, size: 0.93 + 0.17 * k, burst: 0.42 * ring, tilt: 5 * wave(t, 6) * ring, core: 0.1 + 2.2 * k, near: 0.5, spin: 1, track: 0.4, wander: 0 }; },
      sweep: (t) => ({ shear: -1, spin: 3, core: 0.4 + 0.3 * wave(t, 0.8), x: 0.1 * wave(t, 0.3), tilt: 9 * wave(t, 0.3, 0.2), track: 0, wander: 0 }),
      // Its prongs have closed round a block; it swings under the light.
      carry: (t) => ({ grip: 1, core: 0.1, y: -0.02 + 0.02 * wave(t, 1.3), tilt: 6 * wave(t, 0.45), spin: 0.5, gazeY: 0, track: 0.1, wander: 0.2 }),

      yawn: (t) => ({ jaw: 1.05 * hump(t, 0.25, 1.6, 2.7), core: 0.4 * hump(t, 0.3, 1.5, 2.4) - 0.3 * ease(t, 3), tilt: -9 * hump(t, 0.2, 1.5, 2.8), light: 1 - 0.3 * ease(t, 2.8), spin: 0.35, gazeY: 0.45 * hump(t, 0.2, 1.5, 2.8), track: 0, wander: 0.1 }),
      // The first splinters have come off already.
      doze: (t) => ({ heap: 0.44 + 0.05 * wave(t, 0.1), light: 0.62 + 0.08 * wave(t, 0.11), core: -0.35, spin: 0.15, rate: 0.7, y: -0.03, gazeY: -0.5 * smooth(0, 1, (t % 5) / 3), track: 0.1, wander: 0 }),
      collapse: (t) => ({ burst: 0.7 * hump(t, 0, 0.14, 1.05), heap: smooth(0.05, 0.8, t), light: 1 - 0.4 * ease(t, 1.4), core: 0.8 * hump(t, 0, 0.1, 0.5) - 0.6 * ease(t, 1), spin: 0.2, track: 0, wander: 0 }),
      // A heap of broken glass, and a light under it that breathes.
      sleep: (t) => ({ heap: 1, light: 0.55 + 0.2 * wave(t, 0.09), core: 0.4 + 0.5 * wave(t, 0.09), spin: 0.04, rate: 0.6, track: 0, wander: 0 }),
      wake: (t) => ({ heap: 1 - smooth(0.1, 0.6, t), plume: smooth(0.05, 0.55, t) * (1 - smooth(1.05, 1.5, t)), light: 0.55 + 0.5 * ease(t, 0.6), core: 1.1 * hump(t, 0.1, 0.8, 1.6), spin: 1 + 5 * hump(t, 0.1, 0.7, 1.6), track: 0.4 }),

      // Held: it comes loose and hangs after the hand.
      drag: (t, b) => ({ rise: 1, burst: 0.15 + 0.05 * clamp(b.speed, 0, 5), size: 0.92, core: 0.7, tilt: clamp(b.vx * 3.5, -24, 24), spin: 1.8, light: 1.05, track: 0, wander: 0, ground: 0 }),
      // It flinches, and the spears come out on that side.
      "poke-left": (t) => ({ x: 0.24 * hump(t, 0, 0.14, 0.95), tilt: 14 * hump(t, 0, 0.16, 1), spear: 1.35 * hump(t, 0.02, 0.2, 1.2), aim: hump(t, -0.1, 0.05, 1.5), rise: hump(t, 0, 0.12, 1.1), core: 1.1 * hump(t, 0, 0.1, 0.8), gazeX: -1, gazeY: 0.05, provoke: 1 - ease(t, 1.3), track: 0, wander: 0 }),
      "poke-right": (t) => ({ x: -0.24 * hump(t, 0, 0.14, 0.95), tilt: -14 * hump(t, 0, 0.16, 1), spear: 1.35 * hump(t, 0.02, 0.2, 1.2), aim: hump(t, -0.1, 0.05, 1.5), rise: hump(t, 0, 0.12, 1.1), core: 1.1 * hump(t, 0, 0.1, 0.8), gazeX: 1, gazeY: 0.05, provoke: 1 - ease(t, 1.3), track: 0, wander: 0 }),
      // The jaw, all its spears, and red.
      annoyed: (t) => { const on = 1 - smooth(1.6, 2.05, t); return { alarm: 1 - smooth(1.65, 1.95, t), jaw: 0.85 * hump(t, 0.1, 0.35, 2.05) + 0.15 * beat(t, 0.28) * on, spear: 0.9 * hump(t, 0.15, 0.4, 2), rise: 0.7 * on, core: 1.1 * on, size: 1 - 0.06 * on + 0.06 * hump(t, 0.1, 0.35, 2), x: 0.014 * wave(t, 9) * on, spin: 1 - 0.6 * on, near: on, provoke: on, track: 1, wander: 0 }; },
      // It goes to pieces with delight; the pieces snap into a cage, and the cage shuts.
      double: (t) => ({ burst: 1.25 * hump(t, 0.06, 0.2, 0.75), cage: ease(t - 0.3, 0.4) * (1 - smooth(1.1, 1.6, t)), spin: 1 + 9 * hump(t, 0.1, 0.6, 1.7), core: 1.6 * hump(t, 0, 0.3, 1.7), y: 0.14 * hump(t, 0.05, 0.42, 1.2), size: 1 - 0.2 * hump(t, 0, 0.08, 0.25), track: 0, wander: 0 }),

      // A bud lying on its side: it opens behind and shuts again, and that drives it on.
      walk: (t, b) => ({ bloom: 0.34 + 0.24 * Math.pow(0.5 + 0.5 * wave(b.travelled, 0.45), 2), tilt: -68 * b.facing, y: 0.03 * wave(b.travelled, 0.45, 0.25), core: 0.3 + 0.4 * wave(b.travelled, 0.45), spin: 1.2, track: 0, wander: 0 }),
      // The blade, flown point first.
      run: (t, b) => ({ fold: 1, tilt: 82 * b.facing, y: 0.02 * wave(b.travelled, 0.4), core: 1, spin: 2, track: 0, wander: 0 }),
      jump: (t) => ({ bloom: 0.3, tall: 1.12, wide: 0.9, core: 0.3, spin: 6, gazeY: 0.3, track: 0, wander: 0, ground: 0 }),
      fall: (t) => ({ spear: 1, aim: -1, burst: 0.35, core: 0.4, spin: 2, gazeY: -0.4, x: 0.015 * wave(t, 5), y: -0.1, track: 0, wander: 0, ground: 0 }),
      // It puts up a crown and bows with it.
      wave: (t) => ({ spear: 1.15 * ease(t, 0.3) * (1 - smooth(1.6, 2.1, t)), aim: -1, tilt: 24 * wave(t, 1) * ease(t, 0.3) * (1 - smooth(1.4, 2.1, t)), y: -0.12, core: 0.5, spin: 1, gazeY: 0, track: 0.2, wander: 0 }),
      // It has taken root on the edge.
      perch: (t) => ({ root: 1, core: 0.35 + 0.3 * wave(t, 0.13), spin: 0.4, wander: 0.8 }),

      "mini-idle": (t) => ({ x: -0.3, size: 0.86, y: breathe(t), gazeX: -0.5, track: 0.5, wander: 0.3, ground: 0 }),
      "mini-enter": (t) => ({ x: 0.6 - 0.95 * ease(t, 0.7), size: 0.88, burst: 0.8 * (1 - ease(t, 0.8)), spin: 1 + 4 * (1 - ease(t, 1)), core: 0.6 * hump(t, 0.2, 0.6, 1.3), gazeX: -0.8, track: 0, wander: 0, ground: 0 }),
      "mini-enter-sleep": (t) => ({ x: 0.5 - 0.77 * ease(t, 1.4), size: 0.85, bloom: 0.3 * ease(t, 1.3), light: 0.85 - 0.3 * ease(t, 1.8), core: -0.3, spin: 0.3, gazeX: -0.2, track: 0, wander: 0, ground: 0 }),
      "mini-crabwalk": (t) => ({ x: -0.3, size: 0.86, shear: 1, spin: 2.6, y: 0.04 * wave(t, 1.1), tilt: -8, gazeX: -0.7, track: 0, wander: 0, ground: 0 }),
      "mini-peek": (t) => ({ x: -0.42 * ease(t, 0.45), size: 0.88, rise: 0.8, spear: 0.75 * ease(t, 0.6), aim: 1, gazeX: -0.75, near: 0.6, core: 0.5, tilt: -6, track: 0.6, wander: 0, ground: 0 }),
      "mini-working": (t) => ({ x: -0.42, size: 0.78, cage: 1, spin: 2.6, core: 0.6 + 0.8 * beat(t, 1.1), gazeX: -0.3, track: 0, wander: 0.2, ground: 0 }),
      "mini-alert": (t) => { const l = loop(t, 0.9), k = hump(l, 0, 0.15, 0.8), ring = hump(l, 0, 0.1, 0.5); return { x: -0.42, y: -0.04 + 0.24 * k, size: 0.94 + 0.1 * k, fold: 1, burst: 0.3 * ring, tilt: 4 * wave(t, 6) * ring, alarm: 0.5, core: 0.1 + 2 * k, gazeX: -0.4, track: 0.2, wander: 0, ground: 0 }; },
      "mini-happy": (t) => ({ x: -0.45, bloom: 0.95, size: 0.82, core: 0.7 + 0.6 * beat(t, 1), spin: 3, y: 0.07 * Math.abs(wave(t, 0.5)), gazeX: -0.35, track: 0, wander: 0, ground: 0 }),
      "mini-sleep": (t) => ({ x: -0.58, y: 0.62, size: 0.72, heap: 1, light: 0.5 + 0.16 * wave(t, 0.09), core: 0.3 + 0.4 * wave(t, 0.09), spin: 0.04, rate: 0.6, track: 0, wander: 0, ground: 0 }),

      // A dish, and what it hears runs down to the light.
      listen: (t) => ({ dish: 1, spin: 0.2, core: 0.1 + 0.15 * wave(t, 0.5), near: 0.7, track: 1, wander: 0.2 }),
      speak: (t) => ({ speak: 1, bars: 1, core: -0.2, spin: 0.7, track: 0.8, wander: 0.2 }),
      read: (t) => ({ order: 1, core: -0.2, spin: 0.5, gazeX: 0.15 * wave(t, 0.1), gazeY: 0, track: 0, wander: 0 }),
      remember: (t) => ({ order: -1, think: 0.3, spin: -1.5, core: -0.2, y: breathe(t), gazeX: 0.1, track: 0, wander: 0.1 }),
      // The blade has bent, and sways over its light.
      confused: (t) => ({ hook: 1, tilt: 11 * wave(t, 0.3), burst: 0.22 * hump(loop(t, 1.9), 0, 0.12, 0.7), x: 0.05 * wave(t, 0.3, 0.2), core: 0.3 * wave(t, 0.8), gazeX: 0.7 * wave(t, 0.4), spin: 0.6, track: 0.2, wander: 0 }),
    },
  };

  root.NyxPresences[def.id] = def;
  if (typeof module !== "undefined" && module.exports) module.exports = def;
})(typeof globalThis !== "undefined" ? globalThis : null);
