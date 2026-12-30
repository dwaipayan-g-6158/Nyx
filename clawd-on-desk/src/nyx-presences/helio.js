"use strict";

// Helio: a small living star. The surface boils in cells that are cut out of a volume, sunspots drift over it in groups, and
// from every group stand arches of field with matter raining down them. The field is its body language: lines point, grip, walk,
// throw, listen and speak. Regions, spots and arches come from one place (SHARED), so an arch always stands on its own spots.

(function initHelio(root) {
  const { NyxPresence } = root;
  const { clamp, smooth, beat, hump, ease, wave, TAU } = NyxPresence.tools;

  const SHARED = String.raw`const float PI=3.14159265;
#define S(a,b,x) smoothstep(a,b,x)
#define sat(x) clamp(x,0.,1.)
float rad(){return .6*max(.03,x_rad)*(1.+.008*sin(uT*1.3)+.03*uNr+.03*uE+.015*uV+.02*uSpark-.06*uWind);}
// The star's own axes as we see them: tipped a little, turning, and it turns its face to what it attends to.
mat3 frame(){float b=t_spin+uP.x*.62,a=.2+uP.y*.5;float cb=cos(b),sb=sin(b),ca=cos(a),sa=sin(a);return mat3(1.,0.,0.,0.,ca,sa,0.,-sa,ca)*mat3(cb,0.,-sb,0.,1.,0.,sb,0.,cb);}
vec3 sphe(float lat,float lon){float c=cos(lat);return vec3(c*sin(lon),sin(lat),c*cos(lon));}
// Six active regions. Each is born, grows, drifts at the speed of its own latitude and decays; the next comes up elsewhere.
float region(int i,out vec3 a,out vec3 b,out float big){uint k=uint(i);float l=t_age*(.022+.014*h(k,1u))+h(k,2u)*7.+float(i)*.37,id=floor(l),c=l-id;uint n=uint(int(id))*7u+k*131u;
 float la=(i%2==0?1.:-1.)*(.14+.42*h(n,3u)),lo=float(i)*2.399+.9*h(n,4u)-t_spin*.16*la*la*4.;big=.45+.85*pow(h(n,5u),1.5);float se=(.17+.15*h(n,6u))*S(0.,.25,c)*mix(.6,1.,big),ti=.35*se*sign(la);
 a=sphe(la-ti,lo+se);b=sphe(la+ti,lo-se);return S(0.,.16,c)*S(1.,.86,c);}
// The year it remembers: an eight that goes round it, before it and behind.
vec3 year(float a){return vec3(.66*sin(2.*a),.98*sin(a),.95*cos(a));}
vec3 bead(vec2 v,bool front){vec3 q=year(atan(x_anaS,x_anaC+1e-4));if((q.z>=0.)!=front)return vec3(0);float l=length(v-q.xy*4.2/(4.2-q.z))*(4.2-q.z)/4.2;return (vec3(2.2,1.7,1.)*S(.075,.05,l)+vec3(1.3,.55,.12)*exp(-l*l*90.)+vec3(1.,.3,.04)*exp(-l*9.)*.5)*x_ana;}
float above(vec2 v){return (toView(v).y+1.17)/max(uTall*uSize,.1);} // how far over the edge it sits on; that stays level when it leans
// The others that keep it company, and how it is pulled about by them.
vec4 pal(int k){float s=sat(x_pals-float(k)),f=t_orbit*(k==0?1.:k==1?.74:1.31)+float(k)*2.2,e=k==0?.26:k==1?-.52:.7;float d=k==0?1.12:k==1?1.22:.96;vec3 q=vec3(cos(f)*d,sin(f)*d*e+(k==2?.05:0.),sin(f)*-d*.8);return vec4(q,s*(k==0?.22:k==1?.17:.125));}
vec2 mid(){if(x_pals<.01)return vec2(0.);return -pal(0).xy*.16*sat(x_pals)-pal(1).xy*.07*sat(x_pals-1.);}
vec3 planet(){return vec3(x_planX,x_planY,.75*S(.85,.4,x_planY));}
vec2 windward(){float k=1.-uFace*uFace;return normalize(uVel+vec2(uFace+.6*k,.5*k)*.35+1e-4);} // when it turns round, this swings over the top and never jumps
vec3 hotly(vec3 c){return mix(c,vec3(dot(c,vec3(.2,.5,.3)))*vec3(.86,.98,1.42),sat(x_hot));}
// Its outline on the screen: where it is struck it gives way, where it sits it is sunk behind the edge.
struct Edge{vec2 p,d;float r,an,R,Rl,mir;};
Edge outline(vec2 v){Edge E;vec2 p=v-mid();float R=rad();float mir=0.;
 if(x_set>.01){float hi=above(v),y=hi/(2.*R);p.x/=1.+x_set*.09*(ns(vec3(y*15.,uT*.22,3.))-.5)*exp(-max(y,0.)*5.);mir=x_set;if(hi<0.)mir=x_set+10.;}
 float r=length(p);vec2 d=p/max(r,1e-3);float an=atan(d.y,d.x);
 float Rl=R*(1.+x_lump*(.05*sin(an*3.+uT*5.)+.04*sin(an*5.-uT*7.3)+.03*sin(an*2.+uT*3.1)));
 if(x_dent*x_dent>1e-4){float a=acos(clamp(dot(d,normalize(vec2(x_dent<0.?-1.:1.,.14))),-1.,1.));Rl*=1.-abs(x_dent)*(.2*exp(-a*a*5.)-.07*exp(-pow((a-.75)/.3,2.)));}
 if(x_quake>.01){float a=acos(clamp(dot(d,normalize(vec2(x_side<0.?-1.:1.,.14))),-1.,1.)),z=a-x_quakeA*2.6;Rl*=1.+.03*x_quake*sin(z*20.)*exp(-z*z*14.);}
  E.p=p;E.d=d;E.r=r;E.an=an;E.R=R;E.Rl=Rl;E.mir=mir;return E;}
float stoop(){return 1.-.5*S(-.75,-.97,uP.y/max(length(uP),.2));} // straight down its streamer is short: the ground is near
vec3 warm(float t){vec3 c=mix(vec3(.035,.006,.002),vec3(.72,.12,.008),S(-.05,.36,t));c=mix(c,vec3(1.15,.4,.04),S(.26,.62,t));c=mix(c,vec3(1.5,.86,.26),S(.55,.98,t));return mix(c,vec3(2.2,1.9,1.45),S(.95,1.7,t));}
`;

  // What is behind it and round about it: corona, streamers, tails, a shell thrown off; and the place where it stands, left dark.
  const STAR = SHARED + String.raw`vec3 heatc(float t,float hot,float cool){vec3 c=warm(t);if(hot>.01){vec3 b=mix(vec3(.02,.018,.05),vec3(.2,.2,.62),S(0.,.4,t));b=mix(b,vec3(.62,.72,1.35),S(.35,.85,t));b=mix(b,vec3(1.9,2.,2.3),S(.8,1.6,t));c=mix(c,b,sat(hot));}
 return mix(c,vec3(1.25,.17,.03)*(.06+t*t*.95),sat(cool));}
// Its companions: a small blue one, a red one, a golden one.
void moons(vec2 v,bool front,float px,inout vec4 c){for(int i=0;i<3;i++){vec4 b=pal(i);if(b.w<.02||(b.z>0.)!=front)continue;vec2 q=(v-b.xy)/b.w;float l=length(q);vec3 g=i==0?vec3(.65,.85,1.5):i==1?vec3(1.3,.3,.06):vec3(1.5,1.,.4);
  c.rgb+=g*(exp(-max(l-1.,0.)*b.w*13.)*.8+exp(-max(l-1.,0.)*b.w*4.)*.16)*step(1.,l)*sat(b.w*20.);float k=S(1.+px/b.w,1.-px/b.w,l);if(k<=0.)continue;float z=sqrt(max(1.-l*l,0.));vec3 n=vec3(q,z);n.xz*=rot(uT*.5);
  float t=ns(n*5.+float(i)*9.)*.5+ns(n*11.-t_boil*.2)*.5,lane=S(.0,.12,abs(ns(n*7.+4.)-.5));t=(.25+.75*t)*(.6+.4*lane);vec3 s=g*(.12+1.25*t*t)*(.35+.75*pow(z,.5))+(i==0?vec3(.5):vec3(.5,.35,.1))*S(.6,.9,t);c=mix(c,vec4(s,1.),k);}}
float streamAt(vec2 v,out float bt){vec4 a=pal(0);vec2 e=a.xy-mid(),t1=normalize(vec2(-e.y,e.x)+1e-4),A0=mid(),B0=a.xy,M0=(A0+B0)*.5+t1*.16,o1=A0;float bd=9.;bt=0.;for(int i=1;i<=8;i++){float t=float(i)/8.;vec2 n=mix(mix(A0,M0,t),mix(M0,B0,t),t),z=n-o1;float k=sat(dot(v-o1,z)/max(dot(z,z),1e-5)),l=length(v-o1-z*k);if(l<bd){bd=l;bt=t-.125+.125*k;}o1=n;}
 float w=mix(.13,.03,S(.35,.85,bt));return exp(-pow(bd/w,2.))*(.35+1.1*pow(ns(vec3(bt*9.-t_wind*1.6,bd*22.,2.)),2.))*1.5*sat(x_pals);}
float helm(vec2 p,vec2 dir,float R,float len,float wide){vec2 q=vec2(dot(p,dir),dot(p,vec2(-dir.y,dir.x)));float ex=(q.x-R*.8)/len;if(ex<0.)return 0.;float w=wide*(.045+.95*pow(max(1.-ex*1.5,0.),1.7));float e=abs(q.y)/w;float ray=.55+.75*ns(vec3(q.y/w*5.,ex*2.-t_wind*.5,dir.x*3.));return exp(-e*e*1.4)*ray*S(1.,.45,ex)*S(0.,.1,ex)+.5*exp(-pow((e-1.)/.22,2.))*S(.62,.4,ex)*S(.0,.2,ex);}
// Noise for the flame. It runs so fast that ns() is soon too coarse to agree with itself from one cell to the next; this counts in whole numbers.
float lick(vec2 p,uint s){ivec2 i=ivec2(floor(p));vec2 f=fract(p);f=f*f*(3.-2.*f);uint n=uint(i.x)+uint(i.y)*4099u;return mix(mix(h(n,s),h(n+1u,s),f.x),mix(h(n+4099u,s),h(n+4100u,s),f.x),f.y);}

void main(){
 o=vec4(0);vec2 v=u;float W=mix(.1,1.,uW),px=1.2/(uS*max(uSize,.1));{vec2 s=abs(toView(v));if(max(s.x,s.y)>1.9)return;}
 Edge E=outline(v);vec2 p=E.p,d=E.d;float r=E.r,an=E.an,R=E.R,Rl=E.Rl,mir=E.mir,ex=max(r-Rl,0.),A=0.,alive=1.-sat(x_dwarf*1.2);vec3 c=vec3(0);
 vec3 inner=hotly(mix(vec3(1.45,.72,.2),vec3(1.2,.22,.04),sat(x_cool))),outer=hotly(mix(vec3(1.,.27,.03),vec3(.7,.06,.01),sat(x_cool)));
 if(mir<5.&&r<Rl-px&&uF>=.99){o=vec4(0.,0.,0.,1.);return;} // under the body nothing of this is seen
 // the corona: rays that lean toward what it attends to and are blown back when it travels
 float cor=max(x_cor,0.),fine=.5,hair=.5;
 if(r<1.62&&r>Rl*.96&&cor+x_wings+abs(x_comet)>.01){vec2 wi=windward();float go=min(length(uVel)*.5,1.4),dn=dot(d,-wi);
  float st=fb(vec3(d*2.3,r*1.2-t_wind*.13));fine=ns(vec3(d*17.,r*1.6-t_wind*.3));hair=ns(vec3(d*44.,r*2.-t_wind*.35));
  float reach=(.12+1.25*st*st)*(1.+.7*dot(d,uP)*alive)*(1.+go*(1.6*pow(max(dn,0.),3.)-.45*max(-dn,0.)))*(1.+.35*uE);
  float k=exp(-ex*4.6/max(reach,.05));vec3 l=mix(outer,inner,exp(-ex*8.))*k*(.5+.5*fine+.3*hair)*.85+inner*exp(-ex*24.)*.22;c+=l*cor*mix(.22,1.,alive)*S(1.6,1.1,r);
  if(x_wings>.01){float fl=.16*sin(uT*1.1)-.06;float h1=helm(p,normalize(vec2(1.,fl)),R,1.05,.36)+helm(p,normalize(vec2(-1.,fl)),R,1.05,.36);c+=mix(outer,inner,.35*h1)*h1*.8*x_wings;
   float po=pow(abs(d.y),7.)*exp(-ex*3.4)*pow(ns(vec3(d*vec2(30.,8.),3.+t_wind*.1)),2.)*3.;c+=mix(outer,inner,.5)*po*x_wings;}
  if(x_aim>.01){vec2 g=uP/max(length(uP),.2);float h1=helm(p,normalize(g+1e-4),R,.98*stoop(),.34);c+=mix(outer,inner,.3*h1)*h1*.75*x_aim*min(length(uP)*1.4,1.);}}
 // running: a shock stands in front of it, its corona is a comet's tail: a straight one of gas and a bent one of dust
 if(x_comet>.01){vec2 wi=windward();vec2 q=vec2(dot(p,-wi),dot(p,vec2(-wi.y,wi.x)));float l=(q.x+R*.2),y=q.y;float tail=0.,dust=0.;if(l>0.){float w=R*(.5-.24*S(0.,1.3,l));float n1=ns(vec3(l*1.6-t_wind*2.4,y*13.,1.)),n2=ns(vec3(l*3.-t_wind*3.4,y*31.,4.));float yy=y-.03*sin(l*7.-t_wind*3.)*l;tail=exp(-pow(yy/w,2.)*2.2)*(.25+.95*n1*n1+.6*n2*n2)*S(1.95,.45,l)*1.5;
   float yd=y-.36*l*l*wi.x;float wd=R*(.55+.25*l);dust=exp(-pow(yd/wd,2.)*2.)*(.4+.6*fb(vec3(l*2.-t_wind*1.2,yd*5.,9.)))*S(1.9,.3,l)*1.4;}
  float bx=-q.x-R-.13+y*y*.75;float bow=exp(-pow(bx/.018,2.))*1.1+exp(-abs(bx)*14.)*S(.06,-.1,bx)*.35;bow*=S(.85,.1,abs(y))*step(q.x,.35);
  c+=(mix(outer,inner,tail)*tail*1.7+outer*dust*1.1+inner*bow*.9)*x_comet;}
 // falling: it burns from below, and sheds
 if(x_flame>.01){float y=p.y+R*.55,w=R*(1.12-.5*S(0.,1.9,y));vec2 q=vec2(p.x*3.6,y*1.7-t_wind*2.6);float n1=lick(q,1u)*.55+lick(q*2.1,2u)*.28+lick(q*4.3,3u)*.17,n2=lick(vec2(p.x*11.,y*3.5-t_wind*4.2),4u);float e=abs(p.x+.12*(n1-.5)*y*3.)/max(w,.05);float n3=lick(vec2(p.x*23.,y*4.5-t_wind*5.),5u),f0=sat((n1*1.7+.6*n2+.3*n3-y*.33-e*.6-.04)*.95);float f=f0*f0*(1.5-.5*f0)*S(-.05,.5,y)*S(1.6,1.15,r)*S(1.6,.8,e);
  float bl=exp(-pow((r-R-.05)/.03,2.))*S(.2,-.8,d.y)*1.5+exp(-ex*9.)*S(.1,-.9,d.y)*.9;c+=(heatc(f*1.35,x_hot,0.)*f*1.5+inner*bl)*x_flame;}
 // a small and terrible light in the middle, when it has fallen in
 float g2=r*r;if(x_core>.01){float ry=pow(abs(cos(an*2.+.5)),60.)*exp(-r*3.);c+=(vec3(1.6,1.7,1.9)*(.004/(g2+.0018)+1.3*exp(-g2*60.))+vec3(.5,.6,.9)*exp(-r*4.5)*.6+vec3(1.,1.1,1.3)*ry*.8)*x_core;
  // until its shell opens, a blue blaze round it: white light alone is lost on a white window
  float b=x_core*S(.8,.3,x_nebR)*(1.-sat(x_beam))*(exp(-g2*3.6)+1.1*pow(abs(cos(an*2.+.5)),12.)*exp(-r*2.1))*S(1.6,1.1,r);c+=vec3(.05,.12,.6)*b;A=max(A,min(b*.7,.6));}
 // what it threw off: oxygen inside in teal, hydrogen outside in red, and knots with tails that point away
 if(x_neb>.01&&r<1.62){float N=max(x_nebR,.05),z=r/N;float n1=fb(vec3(d*2.7,x_nebR*.8)),kn=ns(vec3(d*15.,r*1.4)),k2=ns(vec3(d*34.,r*2.6+3.));float sh=z*(1.17-.34*n1);float ri=exp(-pow((sh-.98)/.13,2.)),in1=exp(-pow((sh-.72)/.2,2.));float fil=S(.1,.0,abs(fb(vec3(p*4.6/max(x_nebR,.3),7.))-.5)),comb=.12+1.5*kn*kn+.9*k2*k2+.55*fil*kn;
  vec3 n=vec3(.05,.5,.56)*in1*comb+vec3(1.15,.24,.1)*(ri*1.3+.35*exp(-pow((sh-1.16)/.1,2.)))*comb+vec3(1.3,.85,.4)*exp(-pow((sh-.98)/.025,2.))*.5*comb+vec3(.1,.22,.5)*exp(-z*z*2.)*.4;c+=n*x_neb*S(1.6,1.25,r);}
 // the middle has fallen in: its shell hangs there in pieces, light comes out between them, and it comes down after
 if(x_shell>.01){float n=ns(vec3(d*6.,3.))*.6+fine*.4,Q=x_shellR*.6*(1.+.22*(n-.5)),z=r-Q,g=S(.6,.3,n);c+=(mix(outer,inner,.7*n)*(z<0.?exp(z*15.):exp(-z*42.))*S(.33,.62,n)*2.3+inner*(.12+g)*exp(-abs(z)*3.4)*(z>0.?.8:.4)*(.2+hair)*S(1.6,1.,r))*x_shell;}
 // two beams, for as long as it is a pulsar
 if(x_beam>.01){float ph=t_sweep,ti=.95;vec3 ax=vec3(sin(ti)*cos(ph),cos(ti),sin(ti)*sin(ph));vec2 a2=ax.xy;float la=length(a2);a2/=max(la,1e-3);float l=dot(p,a2),y=dot(p,vec2(-a2.y,a2.x));float w=.018+.12*abs(l);float f=exp(-pow(y/w,2.))*exp(-abs(l)*.8)*(.6+.4*ns(vec3(y/w*3.,abs(l)*5.-t_wind*4.,1.)));float to=(l>0.?ax.z:-ax.z);f*=(1.1+.8*to)*x_beam*S(1.6,1.1,r);c+=mix(vec3(.36,.42,1.6),vec3(1.8,1.75,1.85),exp(-pow(y/w*3.2,2.))*S(.05,.55,f))*f;A=max(A,sat(f*.8));}
 // the bulb of a mass ejection, faint: a bright front, a dark hollow (its threads are drawn by the loops)
 if(x_cme>.01){float ca=cos(x_cmeD),sa=sin(x_cmeD);vec2 q=vec2(p.x*ca-p.y*sa,p.x*sa+p.y*ca);float H=.1+.98*x_cmeA,s=(q.y-R*.85)/H;if(s>0.&&s<1.3){float w=H*.56*pow(s,.75)*sqrt(max(1.02-s,0.))*1.5+.004;float e=abs(q.x)/w,f=s>1.02?0.:exp(-pow((e-1.)/.16,2.))*S(.1,.8,s);float top=exp(-pow((length(vec2(q.x*.8,q.y-R*.85-H*.55))-H*.47)/.03,2.))*S(.35,.9,s);c+=(outer*f*.5+inner*top*.75)*x_cme*(.5+.8*ns(vec3(q*9.,t_wind)));}}
 if(x_ana>.01)c+=bead(p,false);
 // the evening: rays stand up from it, and its light runs out along the edge it sits on
 if(x_set>.01){float y=above(u),ax=abs(p.x);float ra=pow(ns(vec3(d*9.,uT*.09)),2.)*(.5+ns(vec3(d*31.,uT*.13)))*exp(-ex*2.1)*S(-.1,.35,d.y)*S(1.5,.9,r);c+=mix(outer,inner,.35)*ra*2.1*x_set;c*=mix(1.,S(-.16,.01,y),x_set);
  c+=(inner*exp(-y*y*2600.)*1.5+outer*exp(-abs(y)*15.)*.55)*exp(-ax*ax*1.5)*S(1.45,1.,ax)*x_set;}
  if(x_pals>.01){vec4 k=vec4(c,A);float bt;if(pal(0).z<0.)k.rgb+=streamAt(v,bt)*mix(outer,inner,.5);moons(v,false,px,k);c=k.rgb;A=k.a;}
 // spicules: a burning prairie along the edge
 if(ex>0.&&ex<.16&&x_spic>.01&&alive>.01&&mir<5.){float f=0.;for(int i=0;i<2;i++){float sl=(i==0?1.:-1.)*ex*2.2;vec2 e=vec2(cos(an+sl),sin(an+sl));float n=ns(vec3(e*(i==0?58.:33.),t_boil*.55+float(i)*9.));float H=(.012+.085*n*n)*x_spic*(i==0?1.:1.35);f+=S(H,H*.25,ex)*(.35+.75*n);}
  c+=hotly(mix(vec3(1.15,.2,.03),vec3(1.4,.6,.14),exp(-ex*40.)))*f*.95*alive;}
 float cv=mir<5.?S(px,-px,r-Rl):0.;c*=1.-cv;A=mix(A,1.,cv); // the body itself is laid over this
 c*=W;float m=1.;if(uF<.99){float n=ns(vec3(u*7.,1.))*.7+ns(vec3(u*23.,4.))*.3,f=uF*1.35-.15;m=S(n-.06,n+.06,f);}o=vec4(max(c,0.)*m,A*m);
}
`;

  // The body, laid into that place. A layer of its own: its regions are worked out once a frame and not at every pixel.
  const DISC = SHARED + String.raw`out vec2 u;flat out vec4 vA[6];flat out vec4 vB[6];flat out mat3 vF;flat out float vL[6];
void main(){int c=gl_VertexID;vec2 e=vec2(c==1||c==2||c==4?1.:0.,c==2||c==4||c==5?1.:0.)*2.-1.;u=mid()+e*rad()*1.14;for(int i=0;i<6;i++){vec3 a,b;float big,g=region(i,a,b,big);vA[i]=vec4(a,g);vB[i]=vec4(b,big);}vF=frame();
 // large spots keep off the middle of its face; asleep only the foremost is left, and never two side by side
 if(x_spot<2.9){for(int i=0;i<6;i++)vL[i]=mix(1.,S(.99,.86,(vF*vA[i].xyz).z),S(1.7,2.4,x_spot));}else{float k1=0.,k2=0.;for(int i=0;i<6;i++){float z=(vF*vA[i].xyz).z,k=vA[i].w*vB[i].w*S(-.1,.5,z)*S(.99,.82,z);vL[i]=k;k2=max(k2,min(k,k1));k1=max(k1,k);}for(int i=0;i<6;i++)vL[i]=mix(1.,vL[i]<k1?0.:1.35*S(.0,.3,(k1-k2)/max(k1,.01)),S(2.9,3.4,x_spot));}gl_Position=vec4((uC+toView(u)*uS)/uR*2.-1.,0.,1.);}
`;
  const SURFACE = SHARED + String.raw`in vec2 u;flat in vec4 vA[6];flat in vec4 vB[6];flat in mat3 vF;flat in float vL[6];out vec4 o;
vec3 h3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973)+.013);p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
// Convection cells cut through by the surface: how far to the middle of the nearest, how far to its edge, and which it is.
vec3 cells(vec3 x,float t){vec3 i=floor(x-.5),f=x-i;float a=9.,b=9.,w=0.;for(int k=0;k<8;k++){vec3 g=vec3(float(k&1),float((k>>1)&1),float(k>>2));vec3 q=h3(i+g+50.);vec3 d=g+.5+.31*sin(t*(.7+.6*q.zxy)+q*TAU)-f;float l=dot(d,d);if(l<a){b=a;a=l;w=q.x+q.y;}else b=min(b,l);}a=sqrt(a);return vec3(a,sqrt(b)-a,fract(w));}
vec3 heatc(float t,float hot,float cool){vec3 c=warm(t);if(hot>.01){vec3 b=mix(vec3(.02,.018,.05),vec3(.2,.2,.62),S(0.,.4,t));b=mix(b,vec3(.62,.72,1.35),S(.35,.85,t));b=mix(b,vec3(1.9,2.,2.3),S(.8,1.6,t));vec3 w=vec3(1.7,1.55,1.35)*(1.+1.3*dot(c,vec3(.4,.6,.5)));c=mix(mix(c,w,S(0.,.5,hot)),b,S(.35,.88,hot));
  c+=vec3(1.3,.75,.15)*S(0.,.2,hot)*S(.55,.25,hot)+vec3(.3,.6,1.7)*S(.35,.6,hot)*S(.88,.65,hot);} // from orange to blue it goes through white heat, never through grey
 return mix(c,vec3(1.25,.17,.03)*(.06+t*t*.95),sat(cool));}
// What the light of one element shows: gold, scarlet, teal, blue, one after the other.
vec3 lineOf(float k,float t){k=mod(k,4.);vec3 a=k<.5?vec3(1.3,.72,.14):k<1.5?vec3(1.4,.2,.05):k<2.5?vec3(.1,.95,.85):vec3(.28,.42,1.5);float l=max(t,0.);return a*(.05+l*l*1.1)+vec3(1.1)*S(.8,1.6,t);}

// The surface. n: which way it faces, q: the same in its own axes.
vec3 surface(vec3 n,vec3 q){const float grain=9.;
 vec3 wv=vec3(ns(q*2.7+t_boil*.05),ns(q*2.7+17.),ns(q*2.7+31.-t_boil*.04))-.5;float mu=n.z;
 vec3 qq=q*mat3(.36,.48,-.8,-.8,.6,0.,.48,.64,.6);float net=ns(qq*4.6+wv*1.6+9.),low=ns(qq*1.9+wv*1.4+40.)*.72+ns(qq.zxy*4.3-wv+3.)*.28;
 float dw=sat((x_dwarf*1.85-.3-.62*(1.-dot(n,normalize(vec3(.55,.5,.67))))+(net-.5)*.16+(ns(q*13.)-.5)*.22)*5.);
 bool crust=dw>.5;float fz=ns(q*grain*1.9+3.);vec3 g=cells(crust?q*3.6+wv*1.3:(q+wv*.12)*grain+(fz-.5)*.4,crust?1.7:t_boil);
 float lane=S(.0,.34,g.y+.1*(fz-.5)),bump=lane*(1.12-.62*g.x)*(.62+.55*g.z);
 float thr=S(.11,.0,abs(ns(q*6.3+wv*4.2+vec3(0.,t_boil*.07,0.))-.5));
 float t=.17+.3*bump+.36*S(.48,.8,net*.6+low*.5)-.12*S(.5,.2,low)+.2*thr*S(.3,.7,net)+x_heat*.35;
 {float v=ns(q*31.+t_boil*.3);t+=(v-.5)*.15;}
 // filaments: cool gas lying over the line where the field turns over
 float fl=S(.52,.66,ns(q*1.2+21.))*(1.-dw);float fd=abs(ns(q*1.55+wv*.55+5.)-.5)+.045*(ns(q*19.+wv*3.)-.5);t-=.4*S(.042,.012,fd)*fl;t+=.12*S(.1,.05,fd)*fl;
 
 if(dw<.99){ // which of the six regions this place belongs to; only that one is drawn
  vec3 ra=vec3(0),rb=vec3(0);float bg=0.,rg=0.,n1=0.,n2=0.,ri=0.;for(int i=0;i<6;i++){vec3 a=vA[i].xyz,b=vB[i].xyz;float big=vB[i].w,gr=vA[i].w;vec3 m=(a+b)*.5,z=q-m;float s2=dot(a-b,a-b)*.25,ne=exp(-dot(z,z)/(s2*2.6+.012))*gr;if(ne>n1){n2=n1;n1=ne;ra=a;rb=b;bg=big;rg=gr;ri=float(i);}else n2=max(n2,ne);}
  if(n1>.004){vec3 e1=normalize(ra-rb+1e-6),e2=cross(normalize(ra+rb+1e-6),e1);float sp=length(ra-rb)*.5;vec2 z=vec2(dot(q,e1),dot(q,e2)),d1=z-vec2(sp,0.),d2=z+vec2(sp,0.);float ps=atan(d1.x*d2.y-d1.y*d2.x,dot(d1,d2)+1e-6);
   // threads that run from one pole to the other: circles through both
   float th=ns(vec3(cos(ps),sin(ps),ri)*vec3(8.,8.,3.)+vec3(0.,0.,(length(d1)-length(d2))*3.));float vast=S(1.6,2.5,x_spot);t+=(n1-n2*.5)*(.1+.95*th*th)*.8*(1.-.75*vast);
   // one spot that leads, and a swarm of pores behind it. A large one is long, ragged and broken by bridges of light: a round one would be an eye
   float wob=1.+.6*(ns(vec3(z*24.+9.,ri))-.5),s=9.;vec2 w=vec2(1,0),d0=mix(d1,(d1*rot(.35)+wv.xy*.35)*vec2(.5,1.4),vast);for(int j=0;j<4;j++){vec2 d=j==0?d0:d1+(j==1?vec2(.105,.02):j==2?vec2(.155,-.035):vec2(.2,.03))*bg;float sz=(j==0?.07:j==1?.045:j==2?.028:.02)*bg*rg*max(x_spot,0.)*wob*vL[int(ri)]*mix(.62,1.,sat(x_loops+x_snap)),l=length(d)+1e-4;if(sz>.008&&l/sz<s){s=l/sz;w=d/l;}}
   if(s<2.7){float fil=ns(vec3(w*(11.+4.*S(1.,3.,x_spot)),s*2.2-t_boil*.35+ri));fil=mix(fil,fz,vast);float pen=S(2.15+.4*fil,1.7,s),u1=S(1.06+.18*fil,.86,s);
    t=mix(t,.22+.5*fil*S(.8,1.5,s)+.1*S(1.4,1.9,s)+.3*S(2.7,3.4,x_spot)*S(.95,1.3,s),pen);t=mix(t,.0+.12*S(.55,.8,ns(vec3(z*52.,t_boil*.2))),u1*(1.-vast*S(.07,.02,abs(net-.5))));}}}
 // the feet of what it builds when it works: two ribbons over its crown, two bright regions face to face, or fires all round its edge
 if(x_arc>.01){float w1=sat(1.-abs(x_arc-1.)),w2=sat(1.-abs(x_arc-2.)),w3=sat(x_arc-2.),gr=.6+.8*ns(q*24.);t*=1.-.18*sat(x_arc);
  if(w1>.01)t+=w1*gr*(exp(-pow((n.z-.55)/.05,2.))+.3*exp(-pow((n.z-.5)/.2,2.)))*S(.3,.7,n.y)*.9;
  if(w2>.01){float a=dot(n,vec3(-.88,-.41,.24)),b=dot(n,vec3(.88,.41,.24));t+=w2*gr*(exp((max(a,b)-1.)*16.)*1.4+.5*S(.05,.0,abs(fract(max(a,b)*9.-t_run*.5)-.5))*S(.45,.9,max(a,b)));}
  if(w3>.01){float an=atan(n.x,n.y)/TAU*9.-t_run*.172;t+=w3*gr*(.25+.9*pow(.5+.5*sin(t_run*1.5+floor(an+.5)*2.4),6.))*S(.35,.1,abs(fract(an+.5)-.5))*S(.75,.3,n.z);}}
 // a hole in the corona: it opens in the middle and the light goes out of it
 if(x_hole>.01){float e=length(n.xy*vec2(1.,.85)+(wv.xy)*.35)-x_hole*.86;t=mix(t,.02+.2*lane*g.z,S(.1,-.1,e)*.92);t+=.6*exp(-pow(e/.07,2.))*sat(x_hole*3.);}
 if(x_dent*x_dent+x_quake*x_quake>1e-4){vec3 hp=normalize(vec3(x_side<0.?-.86:.86,.12,.42));float an=acos(clamp(dot(n,hp),-1.,1.)),z=(an-x_quakeA*2.6);t+=x_quake*sin(z*34.)*exp(-z*z*22.)*.75+x_flare*1.9*exp(-an*an*13.)*(.5+ns(q*13.));}
 if(x_rings>.01){vec3 hp=normalize(vec3(uP*.9,.75));float an=acos(clamp(dot(n,hp),-1.,1.));t+=x_rings*(.2+.8*uV)*sin(an*24.+t_ring*5.)*S(2.2,.1,an)*.42;}
 // pressed: it glows where the weight is, and a landing sends rings up over it
 t+=(uWind*.45+max(uImp,0.)*.55)*S(.3,-.95,n.y);if(uImp>.02){float an=acos(clamp(-n.y,-1.,1.));t+=uImp*1.3*sin(an*17.+uImp*9.)*exp(-an*.9);}
 // toward its edge we look through more of the cool air over it: darker, redder; only the fires between the cells shine there
 float li=pow(max(mu,0.),.42);t+=.55*S(.72,.4,mu)*S(.03,.25,mu)*S(.42,.7,net)*(.4+.6*lane)*(1.-dw);t*=.78+.24*li;
 vec3 c=heatc(t,x_hot,x_cool);
 if(x_spec>.01){float ps=floor(t_scan),x=fract(t_scan)*2.5-1.25;float k=n.x<x?ps+1.:ps;vec3 l=lineOf(k,t);c=mix(c,l+vec3(1.4,1.35,1.2)*exp(-pow((n.x-x)/.016,2.))+l*exp(-abs(n.x-x)*7.)*.9,sat(x_spec));}
 {vec3 lm=pow(vec3(mu*.97+.03),vec3(.55,1.,1.4));lm=mix(lm,vec3(lm.g),sat(x_hot));float sd=.5+.5*dot(n,vec3(-.29,.4,.87));c*=lm*(.3+.95*sd*sd)*1.18;}
 if(dw>.001){ // burnt out: a crust, and what is left of the fire under it
  vec3 k=g;float c2=ns(q*9.+wv*5.);float br=.8+.25*sin(uT*.8+q.x*2.+q.y*3.),ck=S(.075+min(6./uS,.06),.0,k.y)*(.6+1.1*ns(q*5.+uT*.06)),fine=S(.035,.0,abs(c2-.5))*S(.42,.7,low);
  vec3 L=normalize(vec3(-.5,.65,.6));float sh=max(dot(n,L),0.);vec3 r=vec3(.055,.03,.026)*(.35+.9*k.z)*(.35+1.2*sh)*(.7+.6*ns(q*23.));r+=vec3(.1,.02,.006)*(.3+.7*ns(q*3.));
  r+=(vec3(1.7,.34,.04)*ck+vec3(1.6,1.,.4)*ck*ck*ck*.9+vec3(.9,.13,.015)*fine*.55)*br*.8;r+=vec3(.62,.1,.02)*exp(-k.y*6.)*.75*br;r*=.35+.75*pow(max(mu,0.),.5);r+=vec3(.85,.15,.03)*pow(1.-mu,3.)*1.5;
  float ed=dw*(1.-dw)*4.;c=mix(c,r,dw)+vec3(2.2,1.2,.4)*ed*.8;}
 return c;}

void main(){
 float px=1.2/(uS*max(uSize,.1));Edge E=outline(u);float cv=S(px,-px,E.r-E.Rl);if(cv<=0.||E.mir>5.){o=vec4(0);return;}
 vec2 q=E.p/E.Rl;float l=length(q);q*=min(l,.9995)/max(l,1e-4);l=min(l,.9995);vec3 n=vec3(q,sqrt(1.-l*l)),s=surface(n,n*vF);
 if(E.mir>.01){float y=(E.p.y+E.R)/(2.*E.R);s=mix(s,s*mix(vec3(1.25,.62,.3),vec3(1.15,1.05,.9),S(.3,.8,y))*1.1,E.mir);s+=vec3(.2,1.5,.5)*S(.975,1.,y)*E.mir*1.5*S(.86,.97,sin(uT*.42));}
 s+=hotly(vec3(1.1,.17,.02))*pow(1.-n.z,6.)*.3*(1.-sat(x_dwarf*1.2));
 float m=1.;if(uF<.99){float g=ns(vec3(u*7.,1.))*.7+ns(vec3(u*23.,4.))*.3,f=uF*1.35-.15;m=S(g-.06,g+.06,f);}o=vec4(max(s,0.)*cv*mix(.1,1.,uW)*m,0.);}
`;

  // Field lines: threads in space. Those of the active regions keep to their spots; the others are its gestures, and every gesture is
  // a place for the same threads to be, so they go from one to the other. In several programs: one with all of them is slow on small chips.
  const THREAD = String.raw`
out vec4 vA;out vec3 vP;flat out vec4 vB;flat out vec4 vD;
int I;float A1,A2,A3,A4,A5,A6,B1,B2,B3,B4,B5,R,RG,RS;vec3 RA,RB;mat3 F;vec4 acc;float ws;
// A field line with both feet in the surface: it leaves upright, widens, and comes back upright.
vec3 arch(vec3 a,vec3 b,float ht,float om,float s){vec3 c=(a+b)*.5,e=(b-a)*.5;float n=length(c);vec3 up=c/max(n,1e-3);float x=-cos(PI*s),y=sin(PI*s);return R*(c+e*x*(1.+om*y*y))+up*y*(ht+R*(1.-n));}
vec3 bez(vec3 a,vec3 b,vec3 c,float s){return mix(mix(a,b,s),mix(b,c,s),s);}
void add(float w,vec3 p,float br){w=sat(w);acc+=vec4(p*w,br*w);ws+=w;}
`;
  const REGIONS = SHARED + THREAD + String.raw`vec4 at(float s){acc=vec4(0);ws=1e-4;float gr0=1.;s=sat(s);float bow=max(sin(PI*s),0.);
 {vec3 a=RA,b=RB;float big=RS,g=RG;int n=(I/6)%6;vec3 m=normalize(a+b);float se=length(a-b);
  vec3 jj=(vec3(B1,B2,B3)-.5)*.24+(vec3(A1,A2,A3)-.5)*.055,j2=jj+(vec3(A4,A5,A2)-.5)*.05;a=normalize(a+jj*(.4+se));b=normalize(b+j2*(.4+se));
  if(n==4)b=normalize(m*1.1+(vec3(B4,B1,B2)-.5)*1.6+(vec3(A4,A5,A6)-.5)*.12);if(n==5)a=normalize(m*1.1+(vec3(B2,B4,B1)-.5)*1.5+(vec3(A4,A5,A6)-.5)*.12);
  float ht=R*se*(.35+1.15*B4*B4*(n<2?.4:1.))*(.6+.75*A5)*x_high*(.45+.6*big)*(1.+.05*sin(uT*.6+A3*9.))*S(0.,.5,g);float bo=I%6<3&&n<2?x_bold:0.;if(bo>.01){vec3 e=normalize(cross(m,RA-RB)+(RA-RB)*.6)*.3;a=normalize(mix(a,normalize(m+e+(vec3(A1,A2,A3)-.5)*.1),bo));b=normalize(mix(b,normalize(m-e+(vec3(A4,A5,A2)-.5)*.1),bo));ht=mix(ht,R*(.62+.16*A5)*S(0.,.5,g)*(1.+.04*sin(uT*.5+float(I%6))),bo);}vec3 p=arch(a,b,ht,.5,s);p+=cross(m,b-a)*bow*bow*((B2-.5)*1.4*(1.-.8*bo)+(A6-.5)*.22)*R*x_high;
  p=F*p;float br=g*mix(.14+.55*A3*A3,.55+.6*A3,bo);
  if(x_snap>.01){float e=min(s,1.-s),o=.5-.34*x_snap*(.7+.6*A2);vec3 r=normalize(p);p+=x_snap*S(.04,.5,e)*(r*.34+.13*vec3(sin(uT*(7.+4.*A1)+e*13.+A4*6.),sin(uT*(6.+5.*A2)-e*11.+A5*6.),0.));br*=mix(1.,S(o+.02,o-.03,e)*(1.+2.6*S(o-.1,o-.02,e)),sat(x_snap*3.));}
  float q=S(0.,.25,x_loops-.75*B5);acc=vec4(p,br*q*max(1.,x_loops));ws=1.;gr0=q;}
 vec4 r=vec4(acc.xyz/ws,acc.w);{float k=S(0.,.7,min(gr0,ws)),l=length(r.xyz);if(k<1.&&l>R)r.xyz*=mix(R/l,1.,k);} // it comes up out of the surface, and goes back into it
 float up=max(length(r.xyz)-R,0.);
 r.xy-=uVel*.17*up*(1.-sat(x_comet+x_leg+x_grip*.4))*(1.+.4*A2);r.xy+=.012*up*4.*vec2(sin(uT*1.1+A1*4.+r.y*4.),cos(uT*.9+A2*4.+r.x*4.));r.xy+=mid();return r;}
void main(){gl_Position=vec4(3.,3.,0.,1.);vA=vec4(0);vP=vec3(0);vB=vec4(0);vD=vec4(0);
 I=gl_InstanceID;uint id=uint(I);A1=h(id,11u);A2=h(id,12u);A3=h(id,13u);A4=h(id,14u);A5=h(id,15u);A6=h(id,16u);if(x_dwarf>.76||x_loops<.01)return;R=rad();F=frame();{int k=I%6;uint G=uint(k*8+(I/6)%6);RG=region(k,RA,RB,RS);B1=h(G,71u);B2=h(G,72u);B3=h(G,73u);B4=h(G,74u);B5=h(G,75u);if(x_loops<.75*B5||RG<.01)return;}
 int c=gl_VertexID%6,k=gl_VertexID/6;float ex=c==1||c==2||c==4?1.:0.,sd=c==2||c==4||c==5?1.:-1.;float s=(float(k)+ex)/22.;
 vec4 a=vec4(0),b=vec4(0);float ds=s<.99?.012:-.012;a=at(s);b=at(s+ds);if(ds<0.)b.xyz=2.*a.xyz-b.xyz;
 vec4 A=proj(a.xyz),B=proj(b.xyz);vec2 t=B.xy-A.xy;float l=length(t),face=S(.04,.4,l*uR.x*.5/(uS*uSize*max(length(b.xyz-a.xyz),1e-5)));vec2 n=l>1e-6?vec2(-t.y,t.x)/l:vec2(0,1);
 float cool=step(.9,A4),w=(.0055+.007*A6*A6+.012*cool)*.9,pw=w*uS*uSize,pp=max(pw,1.05);
 vA=vec4(s,sd,sat(pw/pp),sat(a.w*.5)*2.*face*uF*mix(.1,1.,uW)*(1.-.9*sat(x_dwarf*1.3)));vP=a.xyz-vec3(mid(),0.);vB=vec4(A1,A2,A3,cool);vD=vec4(R,A5,A6,float(I%97));
 gl_Position=A+vec4(n*sd*pp*2.05/uR*2.,0.,0.);}
`;
  const gestures = (names, steps, parts) => SHARED + THREAD + String.raw`vec4 at(float s){acc=vec4(0);ws=1e-4;float gr0=1.;s=sat(s);float bow=max(sin(PI*s),0.);
` + parts + String.raw` vec4 r=vec4(acc.xyz/ws,acc.w);{float k=S(0.,.7,min(gr0,ws)),l=length(r.xyz);if(k<1.&&l>R)r.xyz*=mix(R/l,1.,k);} // it comes up out of the surface, and goes back into it
 float up=max(length(r.xyz)-R,0.);
 r.xy-=uVel*.17*up*(1.-sat(x_comet+x_leg+x_grip*.4))*(1.+.4*A2);r.xy+=.012*up*4.*vec2(sin(uT*1.1+A1*4.+r.y*4.),cos(uT*.9+A2*4.+r.x*4.));r.xy+=mid();return r;}
void main(){gl_Position=vec4(3.,3.,0.,1.);vA=vec4(0);vP=vec3(0);vB=vec4(0);vD=vec4(0);
 I=gl_InstanceID;if(x_dwarf>.76||COND<.01||(x_mast*x_cool>.3&&I>=176))return;uint id=uint(I);A1=h(id,11u);A2=h(id,12u);A3=h(id,13u);A4=h(id,14u);A5=h(id,15u);A6=h(id,16u);R=rad();
 int c=gl_VertexID%6,k=gl_VertexID/6;float ex=c==1||c==2||c==4?1.:0.,sd=c==2||c==4||c==5?1.:-1.;float s=(float(k)+ex)/STEPS.;
 vec4 a=vec4(0),b=vec4(0);float ds=s<.99?.012:-.012;a=at(s);b=at(s+ds);if(ds<0.)b.xyz=2.*a.xyz-b.xyz;
 vec4 A=proj(a.xyz),B=proj(b.xyz);vec2 t=B.xy-A.xy;float l=length(t),face=S(.04,.4,l*uR.x*.5/(uS*uSize*max(length(b.xyz-a.xyz),1e-5)));vec2 n=l>1e-6?vec2(-t.y,t.x)/l:vec2(0,1);
 float cool=step(.9,A4),w=(.0055+.007*A6*A6+.012*cool)*.9,pw=w*uS*uSize,pp=max(pw,1.05);
 vA=vec4(s,sd,sat(pw/pp),sat(a.w*.5)*2.*face*uF*mix(.1,1.,uW)*(1.-.9*sat(x_dwarf*1.3)));vP=a.xyz-vec3(mid(),0.);vB=vec4(A1,A2,A3,cool);vD=vec4(R,A5,A6,float(I%97));
 gl_Position=A+vec4(n*sd*pp*2.05/uR*2.,0.,0.);}
`.replace("COND", names.map((n) => "x_" + n).join("+")).replace("STEPS", steps);
  const GESTURES_A = gestures(["arc", "rope", "spike", "harp", "mast", "ana"], "30", String.raw` if(x_arc>.01){float w1=sat(1.-abs(x_arc-1.)),w2=sat(1.-abs(x_arc-2.)),w3=sat(x_arc-2.);
  // one arcade over its crown, put up arch by arch
  if(w1>.01){float k=float(I%6),c0=fract(t_run*.1+.4)*8.,g=S(k,k+1.1,c0)*S(8.,7.1,c0),ph=(k-2.5)*.36;vec3 c=vec3(sin(ph),cos(ph),0.),e=vec3(cos(ph),-sin(ph),0.)*.2,jj=(vec3(A1,A2,A3)-.5)*.09;vec3 a=normalize(c*.84+e+vec3(0.,0.,.56)+jj),b=normalize(c*.9-e-vec3(0.,0.,.3)+jj);add(w1,arch(a,b,(.09+.4*g)*(.9+.16*A4)*x_high,.3,s),(.12+.32*g+1.*exp(-pow((c0-k-.8)/.5,2.)))*(.25+.75*A5));}
  // two regions face to face, and what one throws the other catches
  if(w2>.01){float sd=I%2==0?1.:-1.;vec3 jj=(vec3(A1,A2,A3)-.5)*.13,a=normalize(vec3(-.88,-.41,.24)+jj),b=normalize(vec3(.88,.41,.24)-jj.yxz);float th=PI*s;vec3 m=vec3(-.42,.9,0.)*sd*(1.3+.42*A4)*(.5+.4*x_high)+vec3(0.,0.,(A5-.3)*.5);float f=fract(s*1.5-sd*t_run*.16+.12*A6+.5*step(0.,sd));add(w2,R*(mix(a,b,.5-.5*cos(th))+m*sin(th)),(.13+1.1*exp(-pow((f-.5)/.09,2.)))*(.3+.7*A3));}
  // a crown of streamers going round, with fires at their feet
  if(w3>.01){float k=float(I%9),an=(k+t_run*.172)/9.*TAU,sd=I%2==0?1.:-1.,fl=pow(.5+.5*sin(t_run*1.5+k*2.4),6.);vec3 g=vec3(sin(an),cos(an),0.),e=vec3(g.y,-g.x,0.),f=normalize(g+e*sd*(.09+.2*A2)+vec3(0.,0.,(A3-.4)*.5));float H=R+.3+.16*fl+.1*A4,z=min(s/.72,1.);vec3 p=bez(f*R,f*R*1.1+g*.16+e*sd*.05,g*H+e*sd*.012*A5,z)+g*max(s-.72,0.)*(.75+.5*A6);add(w3,p,(.2+1.1*fl)*(.3+.7*A5)*S(1.,.7,s));}}
 // the year: a fine line, brightest where it has just been
 if(x_ana>.01){float a=TAU*(float(I%48)+s)/48.,ag=fract((a-atan(x_anaS,x_anaC+1e-4))/TAU);add(x_ana,year(a)+(vec3(A1,A2,A3)-.5)*.035,.16+.8*exp(-ag*5.)*(.4+.6*A5));}
 // two strands wound round each other to a column over its crown: more turns, then it lets go
 if(x_rope>.01&&I<216){float g=float(I%2)*PI+.6*(A2-.5)+x_twist*TAU*.9*s+t_run*1.1,rr=(.05+.14*sin(PI*min(s*.92+.06,1.)))*(.75+.35*A3)*sat(x_rope);
  vec3 p=vec3(rr*cos(g)+.17*s*s+.03*s*sin(uT*.7+s*3.),R*.93+(.9+.08*A4)*s*x_rope,rr*sin(g));add(x_rope,p,.2*(.3+1.2*A5)*(.7+.35*sin(g))*S(1.,.86,s));}
 if(x_spike>.01){uint t=uint(I/6);vec3 g=sph(h(t,51u),h(t,52u));g=normalize(g+(vec3(A1,A2,A3)-.5)*.2);float L=x_spike*(.2+.6*pow(h(t,53u),.7))*(.55+.6*A4);vec3 q=cross(g,normalize(vec3(A5-.5,.6,A6-.5)));vec3 p=g*(R*.97+s*L)+(vec3(A1,A2,A3)-.5)*.34*s*s*L+q*.05*s*s*sin(uT*21.+A1*3.+float(t));add(x_spike*1.6,p,pow(max(1.-s,0.),1.3)*1.1);}
 if(x_harp>.01){int k=I%6;float fk=float(k);vec3 a=normalize(vec3(-.56-.08*fk,.8-.145*fk,.3*(1.-fk*.18))),b=a*vec3(-1.,1.,1.);float h0=.07+.115*fk;vec3 p=arch(a,b,h0*x_harp,.04+.1*fk,s);vec3 r=normalize(p);float vb=(.01+.15*uV*(.45+.75*ns(vec3(fk*3.,uT*4.,1.))));p+=r*vb*bow*(sin(PI*s*(2.+fk))*sin(uT*(19.-1.7*fk)+fk)+.5*sin(PI*s*(5.+fk))*sin(uT*31.+fk*2.));p+=(vec3(A1,A2,A3)-.5)*(.025+.045*bow);add(x_harp,p,.2*(.3+.75*A4)*(1.+1.6*uV));}
 if(x_mast>.01){float de=.2+.05*A1,sd=I%2==0?1.:-1.;vec3 a=normalize(vec3(-sin(de)*sd,cos(de),.3+(A2-.5)*.16)),b=normalize(vec3(sin(de)*sd,cos(de),.12+(A3-.5)*.16));float H=.86*x_mast*(.66+.4*A4);vec3 p=arch(a,b,H,.25,s);float y=max(p.y-R*.9,0.);float o1=x_lean*y*1.1+(x_leanB-x_lean)*y*y*1.5;p.x+=o1;p.y-=.42*o1*o1*sat(y*2.);add(x_mast,p,.13*(.25+1.*A5*A5)*(1.+.9*S(.6,1.,bow)));}
`);
  const GESTURES_B = gestures(["willow", "cme", "tangle", "torn", "wound", "comet"], "24", String.raw` if(x_willow>.01){float ps=A1*TAU,de=.12+.12*A6,ro=(.42+.8*A2)*x_willow,V=(3.+.55*A3)*sqrt(max(x_willow,0.)),G=V+1.35;vec3 a=vec3(sin(de)*cos(ps),cos(de),sin(de)*sin(ps)*.8);vec3 p=a*R*.98+vec3(cos(ps)*ro*s,(V*s-G*s*s),sin(ps)*ro*s*.75);add(x_willow,p,.6*pow(max(1.-s,0.),.55)*(.12+1.7*pow(fract(A4-s*.8+t_rain*.42),5.)+.25*A5));}
 if(x_cme>.01){float ps=(A1-.5)*2.6,H=(.1+.98*x_cmeA)*(.93+.1*A2),t=s*TAU;bool core=I%4==0;vec3 q=vec3(H*.58*sin(t)*pow(max(sin(t*.5),0.),.9)*(.85+.3*A3)+.13*cos(t*.5)*(.6+.8*A4),H*(.5-.5*cos(t)),0.);if(core){float w=t*3.+A2*6.;q=vec3((s-.5)*H*.5,H*.42+.07*H*sin(w),.07*H*cos(w));}q.xz=vec2(q.x*cos(ps),q.x*sin(ps)+q.z);float ca=cos(x_cmeD),sa=sin(x_cmeD);vec3 p=vec3(q.x*ca+q.y*sa,-q.x*sa+q.y*ca,q.z)+vec3(sa,ca,0.)*R*.9;add(x_cme*3.,p,.3*x_cme*(core?1.1:.12+.75*A3*A3+.9*S(.75,1.,.5-.5*cos(t))));}
 if(x_tangle>.01){uint t=uint(I/12);vec3 a=sph(h(t,41u),h(t,42u)+.02*uT),b=sph(h(t,43u),h(t,44u)-.017*uT);a=normalize(a+(vec3(A1,A2,A3)-.5)*.1);b=normalize(b+(vec3(A4,A5,A6)-.5)*.1);float ft=float(t);vec3 p=arch(a,b+1e-3,.1+.3*h(t,45u)+.05*A1,.3,s);p*=max(1.,1.04*R/max(length(p),1e-3));
  p+=bow*.13*vec3(sin(s*9.+uT*.9+ft),sin(s*11.-uT*1.1+ft*2.),sin(s*7.+uT*.7+ft*3.));add(x_tangle,p,.22+.45*A3*bow);}
 if(x_torn>.01){float ps=A1*TAU+s*7.5-t_run*4.,y0=-R*.86,y1=(-1.17-uOff.y)/max(uTall*uSize,.1);float w=mix(.3,.055,S(0.,.5,s))+.15*S(.72,1.,s)*(.5+.5*A2);w*=.7+.5*A3;float cx=.13*sin(s*4.2-uT*2.3)*s*(1.2-s)-x_lean*s*s*.5;vec3 p=vec3(cx+w*cos(ps),mix(y0,y1,s),w*sin(ps));add(x_torn,p,.17*(.35+.8*A4)*(.65+.5*sin(ps)));}
 if(x_wound>.01){vec3 g=normalize(vec3(x_side<0.?-.93:.93,.12,.26)),e1=normalize(cross(g,vec3(0,0,1))),e2=cross(g,e1);float al=(A1-.5)*1.15,wd=.06+.13*floor(A2*5.)/5.+.01*A3;vec3 a=normalize(g+e2*al*.9+e1*wd*1.7),b=normalize(g+e2*(al+.06)*.9-e1*wd*1.7);vec3 p=arch(a,b,(.02+1.15*wd+.05*A3)*x_wound,.45,s);add(x_wound*1.5,p,.09*(.2+1.3*A4)*sat(x_wound*2.));}
 if(x_comet>.01&&I%3>0){vec2 wi=windward();vec3 f=vec3(wi,0.),e1=vec3(-wi.y,wi.x,0.);float ps=A1*TAU,ro=R+.03+.12*A2;vec3 la=e1*cos(ps)+vec3(0,0,1)*sin(ps);float al=min(s/.42,1.)*PI*.5,l=max(s-.36,0.)*(1.5+.7*A3);vec3 p=(f*cos(al)+la*sin(al))*ro*(1.-.22*S(.4,1.,s))-f*l*1.15+e1*.05*sin(l*8.-t_wind*4.+A4*2.)*l;add(x_comet,p,(.1+.4*A5)*S(1.,.55,s)*S(.0,.25,s));}
`);
  const GESTURES_C = gestures(["aim", "cup", "leg", "crab", "dish", "grip", "feet"], "24", String.raw` if(x_aim>.01){float am=x_aim*sat(length(uP)*1.5);vec2 g0=uP/max(length(uP),.05);vec3 g=normalize(vec3(g0,.22)),e1=normalize(vec3(-g0.y,g0.x,.0)+1e-5),e2=cross(g,e1);float sd=I%2==0?1.:-1.;float ps=(A1-.5)*1.5,de=.12+.62*A2;vec3 la=(e1*cos(ps)+e2*sin(ps));vec3 a=g*cos(de)+la*sin(de)*sd,b=g*cos(de)-la*sin(de)*sd;vec3 p;float br;
  if(I%5<2){p=arch(a,b,.05+.52*de*(.8+.4*A3),.15,s);p+=g*pow(bow,8.)*.1*de;br=.22*(.25+A3);}
  else{float f=S(0.,.55,s);p=R*(g*cos(de))+la*sd*R*sin(de)*(1.+.25*sin(PI*min(s*1.8,1.)))*(1.-f)+la*sd*.045*A4*f*(1.+s)+g*(s*(.6+.55*A5)*stoop()+.06*sin(PI*min(s*1.6,1.)));br=.24*pow(max(1.-s,0.),.7)*(.35+A3)*(1.-.55*S(.2,.5,s)*S(.8,.4,s));}
  add(am,p,br);}
 if(x_cup>.01){float ps=A1*TAU+uT*.12,de=.28+.4*A2;vec3 pl=planet();float Rp=.2*max(x_planet,.2);vec3 a=vec3(sin(de)*cos(ps),cos(de),sin(de)*sin(ps));float th=mix(.1,1.5+.5*A3,s),q=ps+s*1.1;vec3 p2=pl+(Rp+.055+.06*A4+.16*max(s-.75,0.))*vec3(sin(th)*cos(q),-cos(th),sin(th)*sin(q));vec3 p=mix(a*R+a*s*.25,p2,S(0.,.62,s));add(x_cup,p,.2*(.4+.7*A5)*S(1.,.72,s));}
 if(x_leg>.01){int k=I%5;float f=fract(t_run+float(k)*.2),gr=S(0.,.2,f)*S(1.,.8,f),dr=uFace,x=1.05-2.1*f;
  float w=.15+.075*A2+.05*floor(A3*3.)/3.,hi=(uOff.y-R*.985*uSize+1.17)/uSize*(1.-.4*x*x)*(.62+.38*pow(A2,.4))*gr;vec2 e=vec2(x-cos(PI*s)*w*(1.+.35*bow*bow)*(.4+.6*gr)-dr*.1*(1.-gr)*bow,hi*bow);vec3 p=vec3(toBody(vec2(uOff.x+e.x*uSize,-1.17+e.y*uSize)),(A1-.5)*.34);add(x_leg,p,(I%3==0?.5:.1)*(.3+.9*A6)*S(0.,.12,f)*S(1.,.88,f)*(1.+.9*exp(-x*x*9.)*bow));}
 if(x_crab>.01){vec3 a=normalize(vec3(-.35+.4*(A1-.5),.8,.35*(A2-.5))),b=vec3((-1.1+.34*(A3-.5)),(-.6+.1*(A4-.5)),.3*(A5-.5));vec3 g=vec3(mix(-.25,b.x,x_reach),mix(R*1.5,b.y,x_reach*x_reach),b.z);vec3 p=bez(a*R*.98,vec3(mix(-.2,-.86,x_reach)+.42*(A5-.5),R*1.5+.5*(A6-.5),.3*(A4-.5)),g,s);add(x_crab,p,(I%5==0?.45:.012)*(.3+.9*A4)*(1.+1.5*S(.85,1.,s)*S(.6,1.,x_reach)));}
 // arches that reach down: to the place it will land on; and when it sits, slowly over the edge and down in front of it
 if(x_feet>.01){float x0=float(I%7)/3.-1.,j1=A1-.5,j2=A2-.5,j3=A3-.5;float x1=float(I%3)-1.;vec3 a=normalize(vec3(x1*.46-.15+j1*.1,-.8,.3+j2*.2)),b=normalize(vec3(x1*.46+.15+j2*.1,-.8,.2+j3*.2)),d=arch(a,b,(.2+.24*A4)*sat(x_feet),.35,s),m,f;
  a=normalize(vec3(x0*.8+j1*.2,.14+.3*(1.-x0*x0)+.2*j2,.62));m=vec3(x0*1.08+j1*.2,.3+.32*A4+.1*(1.-x0*x0),.95);f=vec3(toBody(vec2(uOff.x+(x0*.98+j3*.3)*uSize,-1.17-.17*uSize)),.7);
  add(x_feet*2.,mix(d,bez(a*R,m,f,s*sat(x_feet)),sat(x_set)),mix(.3,.06+.8*pow(fract(A5-s*.7+t_rain*.16),4.),x_set)*(.3+.8*A6)*mix(1.,S(1.,.8,s),sat(x_set)));}
 if(x_dish>.01){vec3 g=normalize(vec3(uP*1.1+vec2(1e-3,.0),.62)),e1=normalize(cross(vec3(0,1,0),g)+1e-5),e2=cross(g,e1);float hoop=I%5==0?1.:0.;float ps=hoop>.5?s*TAU:A1*TAU+.7*s,l=hoop>.5?(floor(A2*5.)+1.)/5.:s;float ro=R*.52+.62*pow(l,1.7)*x_dish,al=R*.86+.5*l*x_dish;vec3 p=g*al+(e1*cos(ps)+e2*sin(ps))*ro;float pu=pow(.5+.5*sin(l*17.+t_ring*5.),4.);add(x_dish,p,(hoop>.5?.3+1.1*pu:(.3+1.3*pu)*(.35+.6*A3))*S(1.02,.8,hoop>.5?0.:s)*(.55+1.3*uV));}
 if(x_grip>.01){float ps=A1*TAU,de=.25+1.05*A2;vec3 a=vec3(sin(de)*cos(ps),cos(de),sin(de)*sin(ps));vec3 K=vec3((A3-.5)*.05,R+.52+.03*(A4-.5),(A5-.5)*.05);vec3 p=bez(a*R*.98,vec3(a.x*R*.62,R*1.08+.1*A4,a.z*R*.62),K,min(s*1.18,1.));if(s>.847){float z=(s-.847)*1.6;p+=vec3((A3-.5)*1.5*z,z*(.6+.5*A5),(A5-.5)*z);}add(x_grip,p,.18*(.4+.7*A6)*(1.+1.2*S(.6,.85,s))*S(1.,.86,s));}
`);
  const PLASMA = SHARED + String.raw`in vec4 vA;in vec3 vP;flat in vec4 vB;flat in vec4 vD;out vec4 o;
void main(){float r=length(vP.xy),hid=vP.z<.02?S(vD.x*1.003,vD.x*.985,r):0.;float br=vA.w*(1.-hid);if(br<.003)discard;
 float s=vA.x,v=abs(vA.y)*2.05,e=min(s,1.-s),core=exp(-v*v*2.3),halo=exp(-v*1.9)*.16;
 float run=ns(vec3(s*7.-t_rain*(vB.x-.5)*1.6,vD.w*3.7,uT*.12)),fine=.5+.25*(sin(s*61.+t_rain*(vB.y-.5)*6.+vD.w)+sin(s*97.-t_rain*(vB.x-.5)*7.+vD.w*2.));
 float f=(.3+1.15*run)*(.75+.5*fine)+.5*exp(-e*18.);
 vec3 c=mix(vec3(1.05,.36,.05),vec3(1.5,.98,.42),sat(f*.75*br+.1));c=mix(c,vec3(1.15,.2,.05),vB.w*.75);c=hotly(mix(c,vec3(1.1,.16,.03),sat(x_cool)*.8))*f;
 c=mix(c,vec3(.4,.48,2.)*dot(c,vec3(.35,.5,.35)),sat(x_hot)); // hot threads are deep blue: pale ones are lost on white
 // rain: what has cooled at the top lets go and runs down both legs, slowly first
 float dr=0.;if(vD.z>.45&&x_wet>.01)for(int i=0;i<2;i++){float k=fract(t_rain*(.11+.09*vD.y)+vB.z+float(i)*.5+(s<.5?0.:.23)),x=.5-e,q=.5*k*(.25+.75*k),z=(x-q)/.5;dr+=(exp(-pow(z/.028,2.))*1.5+S(-.2,.0,z)*step(z,0.)*.45)*S(0.,.1,k)*S(1.,.9,k);}
 c+=hotly(vec3(1.7,.95,.42))*dr*sat(x_wet);
o=vec4(c*(core+halo)*br*vA.z*1.15,0.);}
`;

  // What comes between it and us: a companion, a world, the flare of a blow, its light taken apart.
  const FRONT = SHARED + String.raw`// Its companions: a small blue one, a red one, a golden one.
void moons(vec2 v,bool front,float px,inout vec4 c){for(int i=0;i<3;i++){vec4 b=pal(i);if(b.w<.02||(b.z>0.)!=front)continue;vec2 q=(v-b.xy)/b.w;float l=length(q);vec3 g=i==0?vec3(.65,.85,1.5):i==1?vec3(1.3,.3,.06):vec3(1.5,1.,.4);
  c.rgb+=g*(exp(-max(l-1.,0.)*b.w*13.)*.8+exp(-max(l-1.,0.)*b.w*4.)*.16)*step(1.,l)*sat(b.w*20.);float k=S(1.+px/b.w,1.-px/b.w,l);if(k<=0.)continue;float z=sqrt(max(1.-l*l,0.));vec3 n=vec3(q,z);n.xz*=rot(uT*.5);
  float t=ns(n*5.+float(i)*9.)*.5+ns(n*11.-t_boil*.2)*.5,lane=S(.0,.12,abs(ns(n*7.+4.)-.5));t=(.25+.75*t)*(.6+.4*lane);vec3 s=g*(.12+1.25*t*t)*(.35+.75*pow(z,.5))+(i==0?vec3(.5):vec3(.5,.35,.1))*S(.6,.9,t);c=mix(c,vec4(s,1.),k);}}
float streamAt(vec2 v,out float bt){vec4 a=pal(0);vec2 e=a.xy-mid(),t1=normalize(vec2(-e.y,e.x)+1e-4),A0=mid(),B0=a.xy,M0=(A0+B0)*.5+t1*.16,o1=A0;float bd=9.;bt=0.;for(int i=1;i<=8;i++){float t=float(i)/8.;vec2 n=mix(mix(A0,M0,t),mix(M0,B0,t),t),z=n-o1;float k=sat(dot(v-o1,z)/max(dot(z,z),1e-5)),l=length(v-o1-z*k);if(l<bd){bd=l;bt=t-.125+.125*k;}o1=n;}
 float w=mix(.13,.03,S(.35,.85,bt));return exp(-pow(bd/w,2.))*(.35+1.1*pow(ns(vec3(bt*9.-t_wind*1.6,bd*22.,2.)),2.))*1.5*sat(x_pals);}
vec3 rainbow(float x){vec3 c=vec3(S(.42,.7,x)+.45*S(.16,.0,x),S(.2,.45,x)*S(.85,.58,x),S(.55,.3,x)*(.45+.55*S(.0,.12,x)));return (c*.9+.09)*S(-.02,.12,x)*S(1.02,.88,x);}
void main(){
 o=vec4(0);if(x_pals+x_flare+x_planet+x_spec+x_ana<.01)return;vec2 v=u;float W=mix(.1,1.,uW),px=1.2/(uS*max(uSize,.1)),A=0.,R=rad();{vec2 s=abs(toView(v));if(max(s.x,s.y)>1.9)return;}vec2 p=v-mid();vec3 c=vec3(0);
 vec3 inner=hotly(mix(vec3(1.45,.72,.2),vec3(1.2,.22,.04),sat(x_cool))),outer=hotly(mix(vec3(1.,.27,.03),vec3(.7,.06,.01),sat(x_cool)));
 if(x_pals>.01){vec4 k=vec4(0);float bt;if(pal(0).z>=0.)k.rgb+=streamAt(v,bt)*mix(outer,inner,.5);moons(v,true,px,k);c=k.rgb;A=k.a;}
 float Rp=max(x_planet,0.)*.2;vec3 pl=planet();
 // the flare where it was struck
 if(x_flare>.01){vec2 q=p-vec2(x_side<0.?-1.:1.,.14)*R*.96;float l=length(q);c+=(vec3(2.,1.7,1.3)*exp(-l*l*70.)*1.6+inner*exp(-l*5.)*.8+vec3(1.4,1.1,.8)*exp(-abs(q.y)*60.)*exp(-abs(q.x)*3.2)*.8)*x_flare;}
 // a world: it crosses the face of it, or is held up over it
 if(Rp>.01){vec2 q=(v-pl.xy)/Rp;float l=length(q);if(l<1.6){vec3 n=vec3(q,sqrt(max(1.-l*l,0.)));vec3 L=normalize(vec3(-pl.xy,-pl.z*.9));float li=S(-.15,.75,dot(n,L)+.12);float ba=q.y*.94+q.x*.34;float tx=ns(vec3(ba*7.,q.x*1.2+uT*.05,2.)),t2=fb(vec3(ba*13.+.5*ns(vec3(q*4.,uT*.05)),q.x*2.4+uT*.07,7.));
   vec3 g=mix(vec3(.16,.42,.75),vec3(.95,.86,.74),S(.38,.62,tx*.6+t2*.5))*(vec3(.02,.03,.05)*(1.+11.*S(.3,.8,pl.y))+li*vec3(1.9,1.15,.65))*(.65+.6*t2);float rim=exp(-abs(l-1.)*26.)*(.18+1.5*S(-.5,.7,dot(normalize(vec3(q,0.)+1e-4),L)));rim*=S(R*.9,R*1.1,length(pl.xy));
   float k=S(1.+px/Rp,1.-px/Rp,l);c=mix(c,g,k)+mix(vec3(.9,.55,.3),vec3(.55,.75,1.),.45)*rim*sat(x_planet*2.);A=max(A,k);}}
 if(x_ana>.01)c+=bead(p,true);
 // its light taken apart: a strip of colour with the lines that are missing from it. The slit writes each pass over the last
 if(x_spec>.01){vec2 s=toView(u);float y=(s.y+.98)/.1,x=s.x/.86*.5+.5;if(abs(y)<1.6&&x>-.05&&x<1.05){float z=fract(t_scan)*1.2-.05-x,ln=1.;int pass=int(floor(t_scan))-(z>0.?0:1);for(int i=0;i<4;i++){float k=x*(i==0?9.:i==1?17.:i==2?31.:47.),id=floor(k),q=h(uint(int(id)+90),uint(i)+uint(pass)*4u);ln*=1.-(.55+.45*q)*step(.42,q)*S((i<2?.09:.16),.02,abs(k-id-.2-.6*q));}
   float m=S(1.,.86,abs(y))*S(0.,.03,x)*S(1.,.97,x);c=mix(c,rainbow(1.-x)*ln*1.25+vec3(1.4,1.35,1.2)*exp(-z*z*9000.),m*x_spec);A=max(A,m*.85*x_spec*S(-.02,.12,x)*S(1.02,.88,x));c+=rainbow(1.-clamp(x,0.,1.))*exp(-abs(abs(y)-1.)*5.)*.12*x_spec*S(-.05,.05,x)*S(1.05,.95,x)*step(1.,abs(y));}}
 c*=W;float m=1.;if(uF<.99){float n=ns(vec3(u*7.,1.))*.7+ns(vec3(u*23.,4.))*.3,f=uF*1.35-.15;m=S(n-.06,n+.06,f);}o=vec4(max(c,0.)*m,A*m);
}
`;

  // Sparks: what a blow throws out, dust off the ground, knots of the nebula, the wind.
  const MOTES = SHARED + String.raw`out vec4 vC;
void main(){gl_Position=vec4(3.,3.,0.,1.);gl_PointSize=1.;vC=vec4(0);uint id=uint(gl_VertexID);float a=h(id,21u),b=h(id,22u),c=h(id,23u),d=h(id,24u),e=h(id,25u),R=rad();vec3 p=vec3(0),col=mix(vec3(1.1,.4,.07),vec3(1.5,1.1,.6),d);float al=0.,big=1.;
 if(x_flare>.01&&a<.45){float sd=x_side<0.?-1.:1.,cl=floor(b*30.),v=h(uint(cl),31u),g=(h(uint(cl),32u)-.5)*1.7,t=x_quakeA*1.05,q=t*(.35+1.15*v)*(1.-.45*c);p=vec3(sd*cos(g),sin(g)+.14,(d-.5)*.5)*(R+q)+vec3(0.,-.75*t*t*(1.-.4*v),0.)+(vec3(c,d,e)-.5)*(.03+.09*t);al=x_flare*(1.-.75*c)*1.7;big=1.3;}
 else if(x_torn>.01&&a<.75){float gy=(-1.15-uOff.y)/max(uTall*uSize,.1),f=fract(b+t_run*(.16+.1*c)),sw=S(.0,.55,f);float ps=c*TAU-t_run*(1.2+4.*f)-f*5.;float ro=mix(.95,.1,sw)*(.7+.4*d)+.12*S(.7,1.,f);p=vec3(-x_lean*.5*S(1.,.4,f)+ro*cos(ps),mix(gy+.03*d,-R*.9,S(.45,1.,f)*(.75+.25*d)),ro*sin(ps)*.5);al=x_torn*S(0.,.12,f)*S(1.,.85,f)*.8;}
 else if(x_neb>.01&&a<.7){float cl=floor(b*90.);vec3 g=sph(h(uint(cl),33u),h(uint(cl),34u));float k=c*c*.32;p=g*x_nebR*(.86+k)+(vec3(c,d,e)-.5)*.035*(1.+3.*k);al=x_neb*(1.-c)*1.1;col=mix(vec3(1.3,.35,.15),vec3(.4,1.1,1.1),step(.45,h(uint(cl),35u)));}
 else if(x_mote>.01){float f=fract(b+t_wind*(.05+.07*c));vec3 g=sph(d,e+.01*uT);p=g*(R*.98+f*f*.25+f*.75);p.xy-=uVel*.35*f;al=x_mote*S(0.,.1,f)*pow(1.-f,1.6)*step(.45,a)*.75;if(p.z<0.&&length(p.xy)<R)al=0.;}
 col=hotly(col);float seen=al*uF*mix(.1,1.,uW);vC=vec4(col*seen,1.);if(seen<.004)return;p.xy+=mid();gl_Position=proj(p);gl_PointSize=max(1.,uS/250.*1.7*big*(.7+.8*e));}
`;

  const breathe = (t) => 0.022 * wave(t, 0.13);
  const hold = (t, up, off, end, start = 0) => smooth(start, up, t) * (1 - smooth(off, end, t)); // up, stay, and down again
  const STILL = { track: 0, wander: 0 };

  // Struck from one side (-1 left, 1 right): the limb gives way there, a flare, waves run round it, what was torn out falls back, and arches close over the wound.
  const struck = (from, t) => ({ side: from, dent: from * hump(t, 0, 0.07, 0.42), flare: hump(t, 0, 0.05, 0.95), quake: hump(t, 0.02, 0.12, 1.1), quakeA: 1.05 * smooth(0, 1, t), x: -from * 0.2 * hump(t, 0, 0.13, 0.9), tilt: from * -11 * hump(t, 0, 0.16, 1), wound: 1.1 * hold(t, 0.5, 1, 1.45, 0.15), heat: 0.35 * hump(t, 0, 0.08, 0.7), loops: 1 - 0.6 * hold(t, 0.15, 0.9, 1.4), gazeX: from * hold(t, 0.12, 0.9, 1.4), gazeY: 0.1, cor: 1 + 0.3 * hump(t, 0, 0.1, 0.8), ...STILL });
  // A bubble thrown off every so many seconds: slow, then all at once, then thin.
  const eject = (t, every) => { const u = (t % every) / every; return { cme: hold(u, 0.12, 0.42, 0.86), cmeA: 0.12 * smooth(0, 0.18, u) + 1.05 * smooth(0.14, 0.72, u) * (1 - smooth(0.88, 0.93, u)) }; };

  const def = {
    id: "helio",
    name: "Helio",
    collection: "The Matter",
    description: "A small living star. Its surface boils, arches of fire stand on it, and its field lines are how it points, grips, throws and walks.",
    color: "#ffa040",
    gain: 1,
    bloom: 0.6,
    exposure: 1.3,
    pool: [0, 0.9, 1.15], // no dark air: past its own glow that would lie on white in grey patches
    feel: { lean: 6, squash: 0.22 },
    channels: {
      spin: { rest: 0.13, hz: 1.4, flow: true }, // the star turning, radians a second
      boil: { rest: 0.9, hz: 2, flow: true }, // how fast the cells of its surface turn over
      age: { rest: 1, hz: 1.5, flow: true }, // how fast active regions come and go
      rain: { rest: 1, hz: 2, flow: true }, // how fast matter runs along its loops
      wind: { rest: 1, hz: 2, flow: true }, // the corona streaming out; below 0 it is drawn in
      run: { rest: 0, hz: 3, flow: true }, // the beat along the arcades, the turning of ropes, the steps of its feet
      ring: { rest: 1, hz: 3, flow: true }, // waves that close on the point it listens with
      orbit: { rest: 0.6, hz: 1.6, flow: true },
      sweep: { rest: 0, hz: 3, flow: true }, // the beams of the pulsar going round
      scan: { rest: 0, hz: 3, flow: true }, // the slit going over its face, in passes a second
      rad: { rest: 1, hz: 2.8, damping: 0.55 }, // the size of the body itself
      heat: { rest: 0, hz: 3 }, // brighter everywhere on the surface; below 0 dimmer
      hot: { rest: 0, hz: 3 }, // blue-white
      cool: { rest: 0, hz: 1.8 }, // a red giant's red
      spot: { rest: 1, hz: 1.8 }, // how large the sunspots are
      dwarf: { rest: 0, hz: 1.5 }, // burnt out: a crust with embers under it. It spreads over the face from one place
      hole: { rest: 0, hz: 2.4 }, // a hole in the corona, opening in the middle of its face
      lump: { rest: 0, hz: 4 }, // its outline out of round
      spic: { rest: 1, hz: 3 }, // the burning prairie on its edge
      cor: { rest: 1, hz: 2.6 }, // the corona
      mote: { rest: 0.2, hz: 2 }, // sparks carried off by its wind
      loops: { rest: 1, hz: 2.2, damping: 0.8 }, // arches over the active regions
      high: { rest: 1, hz: 2.4, damping: 0.5 }, // how high arches stand
      wet: { rest: 1, hz: 2 }, // matter raining down them
      bold: { rest: 0, hz: 2 }, // over three of the six regions one great arch, clear of the glow
      shell: { rest: 0, hz: 9, damping: 1 }, shellR: { rest: 1.2, hz: 9, damping: 1 }, // what is left hanging when the middle falls in, and how far out it still is
      snap: { rest: 0, hz: 6, damping: 0.6 }, // arches torn at the top, both ends lashing
      arc: { rest: 0, hz: 1.7, damping: 0.8 }, // arcades: tunnels of arches round it, up to three
      rope: { rest: 0, hz: 1.7, damping: 0.75 }, // a twisted rope of field standing on it
      twist: { rest: 0, hz: 1.6, damping: 0.7 },
      aim: { rest: 0, hz: 2.4, damping: 0.6 }, // a streamer, pointed like a helmet, toward what it attends to
      wings: { rest: 0, hz: 1.7 }, // two of them, left and right, and plumes at the poles
      spike: { rest: 0, hz: 4.2, damping: 0.5 }, // field lines torn open, standing out all over
      tangle: { rest: 0, hz: 1.8 }, // arches that join the wrong places
      cup: { rest: 0, hz: 2.2, damping: 0.7 }, // field lines round the world it holds up
      leg: { rest: 0, hz: 2.6 }, // arches that rise out of the ground before it, stay where they stand while it rides over them, and sink behind
      crab: { rest: 0, hz: 2.8 }, reach: { rest: 0, hz: 4, damping: 0.7 }, // one arch thrown over to the left, and how far it has got
      harp: { rest: 0, hz: 2.2, damping: 0.7 }, // six arches from side to side, strung like strings: the voice
      dish: { rest: 0, hz: 2.2, damping: 0.7 }, // open lines, a horn toward what it hears
      mast: { rest: 0, hz: 2.6, damping: 0.6 }, // one arch, tall and narrow, that it bends about
      lean: { rest: 0, hz: 3.4, damping: 0.6 }, leanB: { rest: 0, hz: 1.7, damping: 0.38 }, // which way that bends: near its foot, and at its top, which comes after
      willow: { rest: 0, hz: 1.9, damping: 0.75 }, // a fountain that falls all round it
      cme: { rest: 0, hz: 6 }, cmeA: { rest: 0, hz: 8, damping: 1 }, cmeD: { rest: 0, hz: 3 }, // a bubble thrown off: how bright, how far, which way (radians from up)
      feet: { rest: 0, hz: 3.2, damping: 0.7 }, // arches that reach down to land, and hang over the edge it sits on
      grip: { rest: 0, hz: 2.8, damping: 0.6 }, // its lines drawn up into one knot: it is held there
      wound: { rest: 0, hz: 3, damping: 0.6 }, // arches that close over the place where it was struck
      torn: { rest: 0, hz: 2.2 }, // a tornado from its foot to the ground
      comet: { rest: 0, hz: 2.6 }, // shock before it, two tails behind it
      flame: { rest: 0, hz: 5 }, // burning from below as it falls
      side: { rest: 0, hz: 14, damping: 1 }, // which side was struck
      dent: { rest: 0, hz: 6, damping: 0.4 }, flare: { rest: 0, hz: 8, damping: 1 }, quake: { rest: 0, hz: 7, damping: 1 }, quakeA: { rest: 0, hz: 8, damping: 1 }, // the blow: its dent, its light, the waves it sends round and how far they have run
      rings: { rest: 0, hz: 2.4 }, // waves on its face closing on the point it listens with
      planet: { rest: 0, hz: 2.4 }, planX: { rest: 0, hz: 4 }, planY: { rest: 1.06, hz: 4 }, // a world before it: how large, where
      pals: { rest: 0, hz: 1.9, damping: 0.8 }, // stars that go round with it, up to three
      ana: { rest: 0, hz: 2 }, anaC: { rest: 1, hz: 6 }, anaS: { rest: 0, hz: 6 }, // the suns of a whole year in the sky, and which day it is
      set: { rest: 0, hz: 2 }, // seen through thick air at the horizon
      neb: { rest: 0, hz: 4 }, nebR: { rest: 0.1, hz: 5, damping: 1 }, // the shell it has thrown off
      core: { rest: 0, hz: 4 }, // the light of a star fallen in
      beam: { rest: 0, hz: 4 },
      spec: { rest: 0, hz: 2.4 }, // its light taken apart
    },
    layers: [
      { kind: "field", fragment: STAR },
      { kind: "tiles", count: 1, corners: 6, vertex: DISC, fragment: SURFACE },
      { kind: "tiles", count: 216, corners: 132, vertex: REGIONS, fragment: PLASMA },
      { kind: "tiles", count: 288, corners: 180, vertex: GESTURES_A, fragment: PLASMA },
      { kind: "tiles", count: 288, corners: 144, vertex: GESTURES_B, fragment: PLASMA },
      { kind: "tiles", count: 288, corners: 144, vertex: GESTURES_C, fragment: PLASMA },
      { kind: "field", fragment: FRONT },
      { kind: "points", count: 5000, vertex: MOTES },
    ],
    still: { "mini-crabwalk": 0.65, "poke-left": 0.3, "poke-right": 0.3, wave: 0.8, double: 0.8, jump: 0.42, "mini-enter": 0.5, "mini-enter-sleep": 1.1, wake: 0.7, yawn: 1.5, collapse: 0.6, annoyed: 1, flourish: 3.2, survey: 1.6, settle: 3.3, notification: 3.15, "mini-alert": 2.45 },

    // A streamer stands out toward the thing, its face turns there, and its other side goes quiet.
    look: (x, y, t) => ({ aim: 1, x: x * 0.09, y: y < -0.9 ? 0.06 : y * 0.08, loops: 0.3, size: 0.94, cor: 0.85, high: 0.8, heat: 0.05 * wave(t, 0.3), provoke: 0.9 * (1 - smooth(0.3, 0.9, t)) }),

    stages: {
      idle: (t) => ({ bold: 1, y: breathe(t), high: 1.3 + 0.1 * wave(t, 0.07), heat: 0.03 * wave(t, 0.11) }),
      // A whole life: it swells to a red giant, falls in to a point, throws its shell into the dark, and catches again.
      flourish: (t) => ({ rad: 1 + 0.5 * hump(t, 0.1, 1.25, 1.75) - 0.93 * hold(t, 1.8, 4.1, 5, 1.35), cool: hold(t, 1.2, 1.5, 1.8, 0.1), core: hold(t, 1.85, 4, 4.9, 1.5) + 0.8 * hump(t, 1.55, 1.8, 2.3), neb: hold(t, 1.95, 3.5, 5.1, 1.7), nebR: 0.1 + 1.12 * Math.pow(smooth(1.6, 5.4, t), 0.7) * (1 - smooth(5.5, 5.8, t)), loops: 1 - hold(t, 0.8, 4.6, 5.8), cor: 1 - 0.9 * hold(t, 1.8, 4.3, 5.2, 1.4), mote: 0.3 + 0.6 * hump(t, 4.2, 4.8, 5.8), spic: 1 - hold(t, 1.6, 4.4, 5.2, 1), boil: 0.6, heat: 0.4 * hump(t, 4.2, 5, 5.9), ...STILL }),
      // One arch grows tall as a neck and bends over to one side, then to the other.
      survey: (t) => { const s = wave(t, 1 / 6.5, 0.02) * 1.25; const k = hold(t, 0.9, 5.5, 6.4); return { mast: k, lean: 0.75 * s * k, leanB: 1.0 * s * k, loops: 1 - 0.75 * k, size: 1 - 0.1 * k, y: -0.16 * k + breathe(t), gazeX: 0.8 * s, gazeY: 0.3, tilt: 5 * s * k, spin: 0.05, ...STILL }; },
      // A world crosses its face, and it holds still for it.
      settle: (t) => ({ planet: 0.38 * hold(t, 0.8, 6, 6.9), planX: -1.1 + 2.2 * smooth(-0.6, 7.4, t), planY: 0.42 - 0.3 * smooth(0, 7, t), loops: 0.55 + 0.45 * smooth(6, 7, t), high: 0.7 + 0.3 * smooth(6, 7, t), spot: 0.7 + 0.3 * smooth(6, 7, t), cor: 0.8 + 0.2 * smooth(6, 7, t), spin: 0.06, boil: 0.6, y: breathe(t), ...STILL }),
      // Adrift: streamers like wings to both sides, plumes at the poles.
      roam: (t, b) => ({ wings: 1, loops: 0.3, high: 0.7, cor: 0.35, size: 0.84, tilt: b.facing * 7 + 6 * wave(t, 0.23), y: 0.08 * wave(t, 0.27), gazeX: b.facing * 0.5, mote: 0.7, spin: 0.22, ...STILL }),

      // A rope of field over it, wound tighter and tighter, and let go.
      think: (t) => { const u = t % 5.2; return { think: 0.8, rope: 1, twist: 0.5 + 2 * smooth(0, 4.2, u) * (1 - smooth(4.35, 5.1, u)), run: 0.5, y: -0.34 + 0.03 * hump(u, 4.2, 4.5, 5.2) + breathe(t), size: 0.92, loops: 0.1, heat: 0.45 * hump(u, 4.25, 4.45, 5.1) - 0.06, cor: 0.8, gazeX: 0.12, gazeY: 0.55, spin: 0.08, boil: 0.6, track: 0, wander: 0.2 }; },
      "work-1": (t) => ({ arc: 1, run: 1.5, loops: 0, high: 1.05, heat: -0.04, spin: 0.3, boil: 1.3, y: -0.14 + breathe(t), size: 0.9, tilt: 3 * wave(t, 0.2), track: 0.1, wander: 0.1 }),
      "work-2": (t) => ({ arc: 2, run: 2.1, loops: 0, high: 1.25, heat: -0.02, spin: 0.5, boil: 1.7, size: 0.93, cor: 1.1, tilt: 5 * wave(t, 0.27), track: 0, wander: 0.1 }),
      "work-3": (t) => ({ arc: 3, run: 3, loops: 0, high: 1.75 + 0.35 * beat(t, 0.8), heat: 0.1 + 0.14 * beat(t, 0.8), spin: 0.9, boil: 2.6, size: 0.84, cor: 1, spic: 1.8, mote: 1, tilt: 9 * wave(t, 0.4), ...STILL }),
      juggle: (t) => ({ pals: 1, orbit: 1.25, size: 0.78, loops: 0.7, high: 0.8, wind: 1.6, tilt: 5 * wave(t, 0.17), ...STILL }),
      "juggle-2": (t) => ({ pals: 3, orbit: 1.7, size: 0.72, loops: 0.7, wind: 2.4, heat: 0.12, cor: 1.1, tilt: -6 + 5 * wave(t, 0.23), ...STILL }),

      // Gone wrong: cold and blotched with spots, its arches torn at the top, both ends lashing.
      error: (t) => { const u = t % 2.3; return { alarm: 0.7, hot: 1, snap: 1, spot: 2.7, high: 2.6, lump: 0.8 + 0.5 * beat(u, 2.3), heat: -0.22 + 0.65 * hump(u, 0, 0.05, 0.5) + 0.3 * hump(u, 0.5, 0.56, 0.8), cor: 0.45 + 0.6 * hump(u, 0, 0.05, 0.6), light: 0.9, spic: 0.4, wet: 0, x: 0.012 * wave(t, 8) * hump(u, 0, 0.1, 0.9), tilt: 10, y: -0.05, boil: 2.4, spin: 0.06, age: 0, mote: 0.5, track: 0.15, wander: 0 }; },
      // Done: a fountain of gold goes up over it and rains down all round.
      attention: (t) => ({ willow: 1, rain: 1.3, loops: 0, heat: 0.22 + 0.2 * beat(t, 2), size: 0.88, y: -0.12 + 0.05 * hump(t % 2, 0, 0.3, 1.5), cor: 1.1, mote: 0.6, spin: 0.5, gazeY: 0.3, ...STILL }),
      // It needs you: bubble after bubble goes up from it.
      notification: (t) => ({ ...eject(t, 2), cmeD: 0, y: -0.3 + 0.07 * hump(t % 2, 0.1, 0.35, 1.2), size: 0.88 + 0.05 * hump(t % 2, 0.1, 0.32, 1), loops: 0.3, high: 0.7, heat: 0.05 + 0.5 * hump(t % 2, 0.1, 0.32, 1.1), provoke: 0.3, cor: 1.1, track: 0.3, wander: 0 }),
      // A tornado under it goes over the ground.
      sweep: (t) => ({ torn: 1, run: 1.5, x: 0.36 * wave(t, 0.28), lean: 0.9 * wave(t, 0.28, 0.25), tilt: 9 * wave(t, 0.28, 0.25), y: 0.32, size: 0.86, loops: 0.35, high: 0.7, gazeY: -0.5, gazeX: 0.5 * wave(t, 0.28, 0.2), ...STILL }),
      // It holds a world up on its field lines.
      carry: (t) => ({ cup: 1, planet: 1.55, planX: 0.03 * wave(t, 0.31), planY: 1.06 + 0.03 * wave(t, 0.8), y: -0.42 + 0.02 * wave(t, 0.8, -0.15), size: 0.92, loops: 0.2, high: 0.7, tilt: 3 * wave(t, 0.31, 0.2), gazeY: 0.4, spin: 0.2, track: 0, wander: 0.1 }),

      // A hole opens in its face until there is little else, a long breath of wind goes out, and it closes.
      yawn: (t) => ({ hole: 0.84 * hold(t, 1.2, 1.8, 2.7, 0.1), rad: 1 + 0.16 * hump(t, 0.1, 1.3, 2.6), cool: 0.75 * smooth(0.3, 2.6, t), loops: 1 - 0.8 * hold(t, 0.8, 2, 2.8), mote: 0.3 + 1.5 * hump(t, 1, 1.7, 2.7), wind: 0.4 + 1.8 * hump(t, 1.1, 1.6, 2.6), heat: -0.12 * ease(t, 2.8), y: 0.04 * hump(t, 0.2, 1.3, 2.6), gazeY: 0.2, boil: 0.5, spin: 0.05, ...STILL }),
      // Red, small and slow. Great dark spots go over its face, and its one arch nods with it as it sinks, and catches itself.
      doze: (t) => { const u = t % 5; const n = smooth(0, 3.6, u) * (1 - smooth(4.2, 4.6, u)); return { cool: 1, rad: 0.86, heat: -0.1 + 0.05 * wave(t, 0.12), spot: 3.6, loops: 0, mast: 0.5, lean: 0.35 + 0.75 * n, leanB: 0.4 + 1.1 * n, cor: 0.45, spic: 0.5, y: -0.36 - 0.1 * n, tilt: 11 * n, boil: 0.35, spin: 0.2, rain: 0.4, mote: 0.1, rate: 0.7, ground: 0.6, track: 0.1, wander: 0 }; },
      // The fire goes out in the middle and that falls in; the shell is left hanging, light comes out through it, then it falls after and strikes, and what is left drops.
      collapse: (t) => ({ rad: 1 + 0.08 * hump(t, 0, 0.12, 0.26) - 0.5 * smooth(0.14, 0.42, t) + 0.08 * smooth(0.75, 0.9, t) + 0.16 * smooth(0.9, 1.4, t), shell: hold(t, 0.26, 0.7, 0.9, 0.1), shellR: 1.2 + 0.12 * smooth(0.15, 0.4, t) - 0.75 * Math.pow(smooth(0.3, 0.86, t), 1.6), dwarf: smooth(0.6, 1.3, t), cool: 1 - 0.6 * hump(t, 0.1, 0.45, 1), heat: 0.7 * hump(t, 0.12, 0.4, 0.75) + 0.7 * hump(t, 0.68, 0.8, 1.1), wind: -3 * hump(t, 0.1, 0.4, 0.9), mote: 1.4 * hump(t, 0, 0.35, 0.8), loops: 1 - smooth(0, 0.3, t), cor: 1 - 0.8 * smooth(0.1, 0.4, t), spic: 1 - smooth(0.1, 0.5, t), y: -0.62 * smooth(0.6, 1.15, t), tilt: 14 * smooth(0.7, 1.4, t), ...STILL }),
      // An ember in its crust. It breathes.
      sleep: (t) => ({ dwarf: 1, cool: 1, rad: 0.76 + 0.014 * wave(t, 0.11), loops: 0, cor: 0.5 + 0.12 * wave(t, 0.11), spic: 0, mote: 0, y: -0.67, ground: 0.6, tilt: 14, light: 1.05 + 0.1 * wave(t, 0.11), spin: 0.02, boil: 0.2, rate: 0.7, ...STILL }),
      // The crust breaks in one place and daylight runs over it from there.
      wake: (t) => ({ dwarf: 1 - smooth(0.1, 0.85, t), rad: 0.76 + 0.24 * smooth(0.45, 1, t), cool: 1 - smooth(0.3, 1.1, t), heat: 0.7 * hump(t, 0.3, 0.8, 1.6), y: -0.67 * (1 - smooth(0.4, 1.15, t)), tilt: 14 * (1 - smooth(0.3, 1, t)), loops: smooth(0.7, 1.5, t), high: 1 + 0.9 * hump(t, 0.8, 1.15, 1.7), cor: 0.3 + 0.7 * smooth(0.4, 1, t) + 0.6 * hump(t, 0.5, 0.9, 1.6), spic: smooth(0.6, 1.1, t), mote: 0.35 + 1.1 * hump(t, 0.4, 0.8, 1.6), wind: 1 + 2 * hump(t, 0.4, 0.8, 1.5), ...STILL }),

      // Held by a knot in its own field lines, it hangs and swings.
      drag: (t, b) => ({ grip: 1, loops: 0, tilt: clamp(b.vx * 7, -34, 34), y: -0.16, x: clamp(-b.vx * 0.1, -0.2, 0.2), tall: 1.06, wide: 0.96, size: 0.9, cor: 0.8, mote: 0.6, gazeY: 0.5, ...STILL, ground: 0 }),
      "poke-left": (t) => struck(-1, t),
      "poke-right": (t) => struck(1, t),
      // Enough: every field line tears open and stands out from it, twice, white.
      annoyed: (t) => { const k = 1 - smooth(1.7, 2.15, t); const a = (0.85 * hold(t, 0.12, 0.42, 0.62) + 1.25 * hold(t, 0.82, 1.45, 2, 0.68)) * k; return { spike: a, heat: 0.95 * a, loops: 1 - k, lump: 0.35 * a, cor: 1 + 0.9 * a, rad: 1 - 0.13 * hump(t, 0.5, 0.68, 0.84), x: 0.016 * wave(t, 13) * a, provoke: 0.7 * k, spic: 1 + 2 * a, boil: 1 + 5 * k, spin: 0.05, spot: 1.6, track: 1, wander: 0 }; },
      // For a moment it is a pulsar: small, furious, two beams going round.
      double: (t) => { const k = hold(t, 0.4, 1.05, 1.5, 0.05); return { rad: 1 - 0.645 * k, beam: 1.25 * k, core: 0.6 * k, sweep: 8 * k, hot: 0.9 * k, loops: 1 - k, cor: 1 - 0.7 * k, spic: 1 - k, spin: 0.13 + 6 * k, heat: 0.5 * hump(t, 1, 1.35, 1.85), mote: 0.35 + 1.1 * hump(t, 1, 1.3, 1.8), high: 1 + 0.8 * hump(t, 1.2, 1.5, 1.9), y: 0.08 * k, ground: 1 - 0.6 * k, ...STILL }; },

      // It rides on arches: they rise out of the ground before it, stay where they stand, and sink when it has passed.
      walk: (t, b) => ({ leg: 1, run: b.vx / 1.9, loops: 0.15, high: 0.7, size: 0.9, y: 0.1 + 0.03 * wave(b.travelled, 1.39) + breathe(t) * (1 - b.going), tilt: b.facing * 4, gazeX: b.facing * 0.7, cor: 0.8, spin: 0.13, ...STILL }),
      // A comet.
      run: (t, b) => ({ comet: 1, loops: 0, cor: 0.35, wind: 2, size: 0.8, x: b.facing * 0.34, heat: 0.15, spic: 0.7, mote: 1.2, tall: 0.95, wide: 1.04, gazeX: b.facing * 0.8, y: 0.02 * wave(b.travelled, 0.4), ...STILL }),
      // A blast from under it. It goes up with a tail, is round and quiet at the top, and reaches for the place it comes down on.
      jump: (t, b) => { const go = smooth(0.12, 0.32, t); const still = 1 - b.going; const vy = b.vy + still * 5 * (t < 1.1 ? 1 - t / 0.55 : 0); const up = clamp(vy / 2.2, 0, 1); const down = clamp(-vy / 2.2, 0, 1) * go; const top = (1 - up) * (1 - down) * go; return { cmeD: 3.1416, cme: hump(t, 0, 0.1, 0.6), cmeA: 0.85 * smooth(0, 0.5, t), heat: 0.5 * hump(t, 0, 0.12, 0.6) + 0.1 * up, comet: 0.8 * up * go, wind: 1 + up, loops: 0.15 + 0.75 * top, high: 0.8 + 0.4 * top, tall: 1 + 0.14 * up + 0.05 * down, wide: 1 - 0.07 * up - 0.03 * down, size: 0.88, y: 0.04 + 0.3 * still * hump(t, 0.05, 0.5, 1.1), cor: 0.9 - 0.4 * up, feet: down, provoke: 0.7 * down, gazeX: 0.5 * clamp(b.vx / 2, -1, 1), gazeY: 0.8 * up - 0.9 * down, mote: 0.4 + 0.8 * up, ...STILL, ground: 0 }; },
      fall: (t, b) => ({ flame: 0.6 + 0.4 * clamp(-b.vy / 2.5, 0, 1), wind: 1.6, loops: 0, cor: 0.3, size: 0.84, y: -0.2 + 0.02 * wave(t, 3), tilt: 4 * wave(t, 0.7), spic: 0.4, heat: 0.05, boil: 2, gazeY: -0.7, spin: 0.5, ...STILL, ground: 0 }),
      // One tall arch, waved from side to side; its top comes after. It stays upright: laid over, it would be the survey.
      wave: (t) => { const k = hold(t, 0.35, 1.7, 2.15); const s = Math.sin(Math.max(0, t - 0.2) * TAU * 1.05); return { mast: 1.0 * k, lean: 0.28 * s * k, leanB: 0.5 * s * k, loops: 1 - 0.8 * k, y: -0.2 * k, size: 1 - 0.08 * k, tilt: 5 * s * k, gazeY: 0.4 * k, gazeX: 0.3 * s * k, heat: 0.12 * k, ...STILL }; },
      // Sunset: it is sunk behind the edge it sits on, rays stand up from it, its light runs out along the edge, and slow arches spill over and hang down in front.
      perch: (t, b) => ({ set: 1, tilt: -6 * clamp(b.vx * 2.1, -1.6, 1.6), feet: 1, y: -0.88 + 0.012 * wave(t, 0.13), tall: 1, wide: 1, size: 1.2, cool: 0.1, heat: 0.08, loops: 0.3, high: 0.8, x: clamp(-b.vx * 0.04, -0.12, 0.12), cor: 0.7, spic: 0.8, boil: 0.5, spin: 0.04, mote: 0, rain: 0.8, track: 0.15, wander: 0.4, ground: 0 }),

      "mini-idle": (t) => ({ x: -0.3, size: 0.92, y: breathe(t), gazeX: -0.5, loops: 1, high: 1.15, track: 0.4, wander: 0.3, ground: 0 }),
      "mini-enter": (t) => ({ x: 0.75 - 1.05 * ease(t, 0.75), size: 0.92, aim: 1.1 * hold(t, 0.3, 0.8, 1.5), gazeX: -1, heat: 0.3 * hump(t, 0.3, 0.7, 1.3), loops: 0.3 + 0.7 * smooth(0.8, 1.5, t), cor: 1.2, ...STILL, ground: 0 }),
      "mini-enter-sleep": (t) => ({ x: 0.7 - 0.92 * ease(t, 1.4), size: 0.92, cool: ease(t, 0.9), heat: -0.2 * ease(t, 1.4), rad: 1 - 0.2 * ease(t, 1.7), dwarf: 0.85 * smooth(1, 2.4, t), loops: 0.4 * (1 - ease(t, 1.2)), cor: 0.6, spic: 1 - ease(t, 1.5), y: -0.1 * ease(t, 1.6), gazeX: -0.3, ...STILL, ground: 0 }),
      // An arch goes out to the left, takes hold, and it is drawn after it.
      "mini-crabwalk": (t) => { const u = (t % 1.3) / 1.3; const r = smooth(0, 0.42, u) * (1 - smooth(0.55, 0.96, u)); const pull = smooth(0.42, 0.85, u) * (1 - smooth(0.9, 1, u)); return { x: -0.02 - 0.2 * pull, size: 0.84, crab: 1, reach: r, gazeX: -0.8, tilt: -9 * r + 5 * pull, wide: 1 + 0.05 * pull, loops: 0.1, ...STILL, ground: 0 }; },
      // Sunrise over the edge of the screen.
      "mini-peek": (t) => ({ x: 0.85 - 0.87 * ease(t, 0.7), size: 1.12, y: 0.03 * wave(t, 0.4), gazeX: -0.9, gazeY: 0.1, heat: 0.2, cor: 2, spic: 1.8, wings: 0.8, loops: 1, high: 1.5, near: 0.5, track: 0.1, wander: 0, ground: 0 }),
      "mini-working": (t) => ({ x: -0.38, size: 0.86, arc: 2, run: 2, loops: 0, high: 1.3, spin: 0.4, boil: 1.6, tilt: 4 * wave(t, 0.3), gazeX: -0.2, track: 0, wander: 0.1, ground: 0 }),
      "mini-alert": (t) => ({ ...eject(t, 1.6), cmeD: -1.15, x: -0.06 + 0.05 * hump(t % 1.6, 0.1, 0.3, 1), size: 0.84, loops: 0.3, high: 0.7, heat: 0.05 + 0.5 * hump(t % 1.6, 0.1, 0.3, 0.9), provoke: 0.3, gazeX: -0.6, gazeY: 0.2, ...STILL, ground: 0 }),
      "mini-happy": (t) => ({ willow: 0.85, rain: 1.4, x: -0.46, size: 0.74, y: -0.1 + 0.06 * Math.abs(wave(t, 0.5)), loops: 0, heat: 0.25 + 0.15 * beat(t, 1), mote: 0.8, spin: 0.5, ...STILL, ground: 0 }),
      "mini-sleep": (t) => ({ x: -0.25, y: -0.14, size: 0.94, dwarf: 1, cool: 1, rad: 0.8 + 0.014 * wave(t, 0.11), loops: 0, cor: 0.5 + 0.12 * wave(t, 0.11), spic: 0, mote: 0, tilt: -10, light: 1.05 + 0.1 * wave(t, 0.11), spin: 0.02, boil: 0.2, rate: 0.7, ...STILL, ground: 0 }),

      // Its lines open into a horn, and what it hears runs down that and over its face to one point.
      listen: (t) => ({ dish: 1, rings: 1, ring: 1, voice: 0.3 + 0.22 * wave(t, 0.8), loops: 0, cor: 0.5, wind: -0.8, mote: 0.8, size: 0.84, heat: -0.1, boil: 0.4, spin: 0.04, x: 0.02, gazeX: 0.5, gazeY: 0.35, track: 0.7, wander: 0 }),
      // Six arches strung over it from side to side, and its voice plays on them.
      speak: (t) => ({ speak: 1, harp: 1, loops: 0, y: -0.26, size: 0.92, cor: 0.8, heat: 0.02, spin: 0.1, gazeY: 0.2, track: 0.4, wander: 0.2 }),
      // A slit goes over its face and shows it in the light of one element after another; below, that light taken apart.
      read: (t) => ({ spec: 1, scan: 0.36, loops: 0, cor: 0.45, spic: 0.6, size: 0.9, y: 0.14 + breathe(t), spin: 0.05, boil: 0.5, mote: 0.1, ...STILL }),
      // The way it went in a whole year, an eight in the sky: a bright bead runs back along it, before it and behind.
      remember: (t) => { const a = 2.2 - t * 1.05; return { think: 0.4, ana: 1, anaC: Math.cos(a), anaS: Math.sin(a), rad: 0.6, size: 0.94, tilt: -9, y: 0.12, loops: 0, cor: 0.6, mote: 0.2, light: 0.95, ...STILL }; },
      // Its lines have joined the wrong places, and it leans one way and the other over it.
      confused: (t) => ({ tangle: 1, loops: 0, tilt: 17 * wave(t, 0.29), x: 0.07 * wave(t, 0.29, 0.2), spin: 0.5 * wave(t, 0.21), size: 0.86, spot: 1.3, heat: -0.06 + 0.08 * wave(t, 0.9), cor: 0.7, gazeX: 0.6 * wave(t, 0.4), track: 0.1, wander: 0 }),
    },
  };

  root.NyxPresences[def.id] = def;
  if (typeof module !== "undefined" && module.exports) module.exports = def;
})(typeof globalThis !== "undefined" ? globalThis : null);
