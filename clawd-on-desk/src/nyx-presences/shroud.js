"use strict";

// Shroud: a veil of cold light with nothing under it. The hood turns toward you before the cloth does, and what it shows is the inside of an empty hood.

(function initShroud(root) {
  const { NyxPresence } = root;
  const { clamp, smooth, beat, hump, ease, wave } = NyxPresence.tools;

  // Drawn twice: first as one black sheet, so that the hollow of it is dark on a white window too, then as threads of light.
  const VEIL = String.raw`out vec4 vC;
#define PI 3.14159265
float sq(float x){return x*x;}
float S(float a,float b,float x){return smoothstep(a,b,x);}
float tight(){return clamp(-x_billow,0.,1.);}
// The hood on its neck: it bows and rises first, then turns.
vec3 hood(vec3 p,float w,float yaw){float top=p.y;float a=clamp(x_pitch+uP.y*.62,-.56,.95)*w;p.y-=.46;p.yz*=rot(a);p.y+=.46+min(a,0.)*(.1-.34*pow(S(.66,1.05,top),1.6));p.xz*=rot(-yaw);return p;}
vec2 workAt(){return vec2(.2*sin(t_loom*2.3),-.86+.05*sin(t_loom*5.9));}
// The whole of it bent over to one side, along an arc: a bow, seen from the side.
vec3 bend(vec3 p){float k=x_bow*1.8,l=p.y+.12;if(abs(k)<.002||l<=0.)return p;float g=k*l;return vec3((1.-cos(g))/k+p.x*cos(g),-.12+sin(g)/k-p.x*sin(g),p.z);}
void main(){uint id=uint(gl_VertexID);
#ifdef DARK
id=uint(gl_InstanceID);
#endif
#ifdef SOOT
if(abs(x_draw)<.01||h(id,6u)<.085||h(id,6u)>=.12){gl_Position=vec4(3.,3.,0.,1.);gl_PointSize=1.;vC=vec4(0);return;} // only the dust, grain for grain
#endif
float a=h(id,1u),b=h(id,2u),c=h(id,3u),d=h(id,4u),e=h(id,5u),role=h(id,6u);
#ifdef DARK
uint sheet=id/1440u,cell=id%1440u;if(sheet>0u&&(sheet<5u?x_kin:x_halo)<.01){gl_Position=vec4(3.,3.,0.,1.);vC=vec4(0);return;} // a grid of 48 by 30; four more of them for the lesser ones, one for the disc behind the hood
vec2 at=vec2(cell%48u,cell/48u)+vec2(gl_VertexID==1||gl_VertexID==2||gl_VertexID==4,gl_VertexID==2||gl_VertexID==4||gl_VertexID==5);
uint col_=cell%48u,row_=cell/48u;role=1.;a=at.x/48.;b=pow(at.y/30.,1./.85);c=.9;d=.5;e=.5;
#endif
vec3 p=vec3(0);float al=1.,on=1.,big=1.;
vec3 col=uCol,hot=mix(uCol,vec3(1,.17,.1),S(.2,.45,uA)*.92);
float pool=clamp(x_pool,0.,1.),gape=clamp(x_gape+uV*.4,-.6,1.2),part=clamp(x_part,0.,1.),wrap=clamp(x_wrap,-1.2,1.2),aw=abs(wrap),bell=clamp(x_billow,0.,1.3),thin=tight(),glow=clamp(x_glow+uV*.55+uSpark*.6,0.,1.6),ember=clamp(x_ember,0.,1.3);
float blow=clamp(x_blow-uVel.x*.42,-1.25,1.25),rise=clamp(-uVel.y*.2,-.3,.5);
float sunk=S(.6,.95,pool),drop=.86*S(.22,.9,pool);
if(role<.05){ // the light in the opening: no source, only a haze that leans on the rim
 float r=pow(c,.62),g=b*TAU,o=1.+.3*gape;p=vec3(cos(g)*r*.115*o,.675+(sin(g)*r*.17-.02)*o+.012*sin(uT*1.1),.12);
 p=hood(p,1.,uP.x);p.y-=drop+x_stoop*.6;p.z+=uE*.8+uNr*.3+x_stoop*.95;al=glow*(1.-sunk)*(1.-c)*(1.-c)*(.4-.34*sin(g)*r)*(.8+.2*sin(uT*2.3+d*4.));col=mix(hot,vec3(1),.35*(1.-c));on=step(.004,al);
}else if(role<.085){ // a light it keeps in the cloth
 vec3 q=sph(c,b);float r=.23*pow(d,.75)*(1.+.08*sin(uT*2.1));p=q*r*vec3(1.,1.1,1.)+vec3(0.,-.17+.02*sin(uT*.9),.3);p.x+=blow*.1;p=mix(p,vec3(q.xy*.13*pow(d,.75)+workAt(),.3),clamp(x_loom,0.,1.));al=ember*.75*(1.-.85*d);col=mix(hot,vec3(1),.5*(1.-d));on=step(.004,al);
}else if(role<.12){ // dust: along the ground, up under the hem and into the opening; the other way round when it lets go
 float life=fract(c+t_draw*(.22+.16*d)),far=1.-S(0.,.55,life),up=S(.45,1.,life);float g=b*TAU+life*3.;
 vec3 q=vec3(sin(g)*(.16+1.05*far),-1.02+.5*far*far*e+.12*sin(life*9.+c*20.)*(1.-up),cos(g)*(.1+.5*far));p=mix(q,vec3(sin(g+up*7.)*.2*e*(1.-.45*up),.6,.12+cos(g+up*7.)*.12),up*up);
 al=(1.-.6*up)*S(0.,.12,life)*S(1.,.85,life)*clamp(abs(x_draw),0.,1.)*1.7;
col=mix(hot,vec3(1),.35*d);big=1.9;on=step(.004,al);
}else{
 uint tid=uint(floor(a*210.));float q1=h(tid,50u),q2=h(tid,51u),q3=h(tid,52u);
#ifdef DARK
q1=.45;q2=.5;q3=.35;
#endif
 float spin=mod(t_twist,TAU),t0=mod((float(tid)+.5)/210.*TAU+spin,TAU)-PI;
#ifdef DARK
t0=a*TAU-PI;
#endif
 float v=pow(b,.85),side=t0<0.?-1.:1.;
 float gap=part*.95*S(.2,.7,v),th=side*(gap+abs(t0)*(PI-gap)/PI)+(e-.5)*.004;
 float fold0=th-spin;float seam=part*exp(-t0*t0*160.)*S(.2,.34,v);
 float he=S(.72,1.,v),fo=S(.24,.9,v);
 // the cut of the cloth
 float R=.25*pow(min(v/.17,1.),.6);R-=.035*exp(-sq((v-.25)/.05));R+=.22*S(.22,.42,v)+.27*S(.36,1.,v);
 R*=1.+gape*.36*exp(-sq((v-.13)/.09));
 R=mix(R,.225*pow(min(v/.17,1.),.6)*(1.-.35*v),thin*.92);R*=1.-aw*.46*S(.2,.8,v);
 float puls=.85+.15*sin(uT*1.7-v*5.);R+=bell*.42*pow(S(.34,1.,v),1.6)*puls;
 float wound=th;
#ifndef DARK
 wound+=wrap*4.6*S(.16,1.,v);
#endif
 float whirl=clamp(abs(x_wrap)*bell*1.6,0.,1.)*S(.35,1.,v)*sin((wound-spin)*2.);R*=1.+.34*whirl; // a spinning cloth stands out in two wings, or its turning would not be seen
#ifndef DARK
 R*=1.+fo*(.17+.1*bell)*sin(fold0*8.+sin(v*5.-uT*.9)*1.3+uT*.35)+fo*.06*sin(fold0*19.-uT*.6)+aw*.16*S(.2,.5,v)*sin(fold0*3.+v*4.);R*=1.+uV*.17*sin(v*38.-uT*15.)*S(.1,.3,v);
#endif
#ifdef DARK
wrap=0.;aw=0.;R*=1.+.1*fo+.2*he;
#endif
 float an=th+wrap*4.6*S(.16,1.,v);
 float y=1.02-v*1.95;p=vec3(sin(an)*R,y,cos(an)*R*.72);
 // the opening
 float vd=length(vec2(p.x/((.165-.06*S(.7,.95,y))*(1.+.5*gape)),(y-.7+.05*gape)/(.215*(1.+.36*gape))));float hole=S(.82,1.05,vd);if(v>.3)hole=1.;
 float rim=exp(-sq((vd-1.08)/.1))*step(v,.3)*S(-.1,.5,cos(an));
 float yaw=mix(uP.x,uP.x*.28+x_turn,S(.15,.5,v)),nz=abs(cos(an+yaw)),sx=sin(an+yaw);
 al=(.07+.75*pow(1.-nz,1.6))*hole+rim*(.55+.75*glow)*S(-.62,-.25,x_pitch+uP.y*.62-.12)+seam*3.;al+=.35*glow*exp(-sq((v-.3)/.07))*S(.2,1.,cos(an));
 p.z-=.16*sq(1.-min(v/.2,1.));p=hood(p,1.-S(.17,.36,v),yaw);
 // corners of the cloth rise, a whole side at a time
 float wl=pow(max(0.,-sx),.7)*S(.2,.62,v)*x_left,wr=pow(max(0.,sx),.7)*S(.2,.62,v)*x_right,lw=wl-wr,la=abs(lw);
 vec2 piv=vec2(lw>0.?-.2:.2,.42),q=(p.xy-piv)*(1.-.36*min(la,1.2));float A=1.45*lw,ca=cos(A),sa=sin(A);p.xy=mix(p.xy,vec2(q.x*ca+q.y*sa,-q.x*sa+q.y*ca)+piv,step(.0005,la));p.y+=la*.05*sin(v*7.-uT*2.2);
 // hem: lifted by a bell, streaming when it moves
 float s2=pow(S(.12,1.,v),1.5),ab=abs(blow);p.y+=bell*.22*he*puls+.2*whirl+thin*(.1*(1.-v)-.1*v)+rise*1.5*s2+ab*.24*s2;p.x=p.x*(1.-.38*ab*s2)+blow*.72*s2+ab*.09*s2*sin(v*10.-uT*6.5+an);
 p.x+=.1*v*v*sin(uT*.6+v*3.)+uP.x*.1*(1.-v);p.y+=.03*sin(uT*.8);
 p+=he*vec3(d-.5,-(c*c)*.5*(1.-.6*bell),e-.5)*.5*vec3(1.-.4*thin,1.,.6);p.x+=he*.1*sin(uT+c*9.);al*=1.-he*.9;
 // what the cloth can become below the hood. Each is laid over the cloth by its own channel, in strands gi (gl: across one)
 float u=clamp((v-.2)/.8,0.,1.),kk=S(.17,.34,v),fk=0.,fd=.8,gi,gl,face=clamp(uFace,-1.,1.),down=.42-u*1.42;
#ifdef DARK
#define GROUP(n) gi=float(col_/(48u/n));gl=(at.x-gi*float(48u/n))/float(48u/n);
#else
#define GROUP(n) {float g_=fract((t0+PI)/TAU+(e-.5)/210.)*float(n);gi=min(floor(g_),float(n)-1.);gl=g_-gi;}
#endif
#define BECOME(k,W,A,D) {float k_=clamp(k,0.,1.)*kk;p=mix(p,W,k_);al=mix(al,A,k_);fd=fk>0.?mix(fd,D,k_):D;fk=max(fk,k_);}
#define EDGE(g) pow(abs(2.*(g)-1.),4.)
 if(x_loom>.002){GROUP(24u) // its threads let down out of a short mantle, all to the one point it is at work on
#ifdef DARK
  const float thin_=1.; // nothing shows between them
#else
  const float thin_=.2;
#endif
  float under=S(.3,.42,u),s=(gi+.5+(gl-.5)*mix(1.,thin_,under))/24.-.5,edge=-.06+.1*cos(s*TAU)-.1;vec2 at_=workAt();float m=clamp(u/.42,0.,1.),n=clamp((u-.42)/.58,0.,1.);
  vec2 top=vec2(s*mix(.7,1.36,S(0.,.75,m)),mix(.42-.5*s*s,edge+.05*abs(sin(s*TAU*2.)),m));vec3 w=vec3(mix(top,at_,n),.12*(1.-n));w.x+=.012*sin(uT*9.+gi*2.)*sin(n*PI);
  BECOME(x_loom,w,mix(.1+.32*pow(abs(2.*s),5.)+.8*exp(-sq((m-1.)/.05)),.42+.5*pow(fract(n*1.2-uT*.9+gi*.37),6.),under),mix(.88,.8*S(1.,.8,n),under))}
 if(x_helix>.002){GROUP(2u) // two cords wound round each other
  float g=u*8.2+t_helix*1.5+gi*PI,q=gl*TAU+u*5.,rr=.165*(1.-.45*u);vec3 w=vec3(sin(g)*.36*S(0.,.3,u)+sin(q)*rr,down,cos(g)*.3+cos(q)*rr);
  BECOME(x_helix,w,(.12+1.05*pow(1.-abs(cos(q)),1.4))*(.62+.38*cos(g))*S(1.,.9,u),.9*S(1.,.88,u))}
 if(x_say>.002){float jb,fb; // the voice as a shape: hoops of cloth, each as wide as what was said
#ifdef DARK
  int rb=int(row_)-8;jb=float(max(rb,0)/3);fb=(at.y-8.-3.*jb)/3.;if(rb>=0&&rb%3==2)al=0.;float open_=(rb>=0&&rb%3==2)?0.:.85;
#else
  jb=max(0.,floor((v*30.-8.)/3.));fb=fract((v*30.-8.)/3.)*.667;float open_=.85;
#endif
  float am=abs(sin(jb*2.1-t_say*2.6)*.75+.35*sin(jb*4.4-t_say*4.1)),rr=.15+(.62+.35*uV)*am*sin(min(jb*.42+.75,2.7)),t1=th+(e-.5)*.05;
  vec3 w=vec3(sin(t1)*rr*(1.-.25*fb),.38-(jb+fb)*.19-cos(t1)*rr*.17,cos(t1)*rr*.6);
  BECOME(x_say*S(.24,.3,v),w,(.07+.3*pow(1.-abs(cos(t1)),2.)*(1.-fb)+1.15*exp(-sq(fb/.07)))*(.68+.32*cos(t1)),open_)}
 if(x_tuck>.002){float rr=.41*S(-.75,.22,u)*sqrt(max(0.,1.-pow(u,3.2))),c1=fract(u*5.+sin(th)*.55),c2=fract(u*5.-sin(th)*.55+.5); // folded shut, bound crosswise like something laid by
  BECOME(x_tuck,vec3(sin(th)*rr,.5-u*1.36-cos(th)*rr*.08,cos(th)*rr*.7),.05+.55*pow(1.-abs(cos(th)),1.6)+S(-.1,.4,cos(th))*(.75*exp(-sq((c1-.5)/.05))+.75*exp(-sq((c2-.5)/.05))),.9)}
 if(x_trail>.002){float bk=.5-.5*sin(th)*face,rr=.2+.1*S(0.,.5,u); // upright, a train of cloth drawn over the ground behind it
  vec3 w=vec3(sin(th)*rr*(1.-.5*u*bk)-face*1.3*pow(u,2.3)*bk,.42-1.44*mix(u,1.-pow(1.-u,1.9),bk)+.05*sin(u*15.-uT*3.)*S(.55,.9,u)*bk,cos(th)*rr);
  BECOME(x_trail,w,(.08+.7*pow(1.-abs(cos(th)),1.5)+.35*pow(.5+.5*sin(th*7.),5.))*S(1.02,.85,u),.88*S(1.,.88,u))}
 if(x_wisp>.002){ // torn to a few long wisps, curled up behind it
#ifdef DARK
  gi=float(col_/8u);
#else
  gi=floor(fract((th+PI)/TAU)*6.);
#endif
  float ln=.72+.42*h(uint(gi),61u),tip=S(.25,1.,u),rr=.33*S(-.35,.2,u),mid=(gi+.5)/6.*TAU-PI,t1=mix(th,mid,tip);
  vec3 w=vec3(sin(t1)*rr*(1.-.6*tip)-face*1.2*ln*pow(u,2.)+.06*u*sin(u*7.-uT*2.1+gi),.42-1.55*u*ln+.8*u*u*u*ln+(gi-2.5)*.05*tip,cos(t1)*rr);
  BECOME(x_wisp,w,(.1+.75*pow(1.-abs(cos(th)),1.5)+.35*pow(abs(fract((th+PI)/TAU*6.)*2.-1.),4.))*mix(1.,.55,tip)*S(1.02,.8,u),.88*S(1.,.85,u))}
 if(x_streak>.002){GROUP(12u) // torn into streamers by its own speed
  float o=gi/11.-.5,len=.95+.6*h(uint(gi),71u),wd=.055*pow(1.-u,.6)+.004;
  vec3 w=vec3(-face*u*len,.3-o*(.42+.12*u)-.12*u+(gl-.5)*2.*wd+.05*u*sin(u*6.-uT*8.+gi*.9),.1*sin(gi*2.4));
#ifdef DARK
  w.y+=(gl-.5)*(.07+.05*u);
#endif
  BECOME(x_streak,w,(.16+.6*EDGE(gl))*S(1.02,.7,u),.88*S(1.,.7,u))}
 if(x_broom>.002){GROUP(16u) // a stem, and bristles spread on the ground
  float fl=S(.42,1.,u),rr=.15;float x=((gi+.5+(gl-.5)*mix(1.,.3,fl))/16.-.5)*1.35;
  vec3 w=vec3(mix(sin(th)*rr,x,fl)+x_blow*(.12-.62*u*u*(1.-.4*fl)),down+.12*fl*x*x-.03*fl*sin(gi*2.7),cos(th)*rr*(1.-fl)+.1*fl);
  BECOME(x_broom,w,mix(.1+.75*pow(1.-abs(cos(th)),1.5),.36,fl)+.3*exp(-sq((u-.45)/.02)),.86)}
 if(x_bristle>.002){GROUP(24u) // it stands on end: black blades all round the hood
  float g=(gi+.5)/24.*TAU+.05*sin(uT*7.+gi*3.),low=.5-.5*cos(g),len=.3+.42*h(uint(gi),83u)+.55*low*low+.12*mod(gi,2.);vec2 dr=vec2(-sin(g),cos(g));
  vec3 w=vec3(vec2(0.,.56)+dr*(.14+u*(len+.16))*vec2(1.12,1.)+vec2(-dr.y,dr.x)*((gl-.5)*(.23*pow(1.-u,.8)+.3*S(.3,.05,u))+.1*u*u*sin(gi*5.)),-.25);
  float clear_=S(.9,1.15,length((w.xy-vec2(0.,.7))/vec2(.4,.46)));BECOME(x_bristle,w,(.1+.85*EDGE(gl))*clear_,.93)}
 if(x_stoop>.002){float m=1.-S(.05,1.,v),n=1.-S(.16,.42,v);p.y-=x_stoop*(.3*m+.3*n);p.x*=1.+.2*x_stoop*S(.2,.6,v);p.z+=x_stoop*.95*n;al*=1.-.6*x_stoop*S(.17,.24,v)*S(.5,.36,v);} // bent down over what is below it, the hood foremost
 // what runs along the threads
 float wv=clamp(x_weave,0.,1.);if(wv>.001){float r=fract(v*1.3-t_weave*(.22+.12*q2)+q1);al*=1.-.35*wv;al+=wv*(.22+.5*(1.-nz))*pow(r,7.)*3.4*S(.18,.3,v)*(1.-he);col=mix(col,vec3(1),wv*.5*pow(r,14.));}
 float sc=clamp(x_script,0.,1.);if(sc>.001){float row=floor((v-.29)*20.),fr=fract((v-.29)*20.),cell=floor(an*8.);float now=mod(t_script*1.6,11.),lit=exp(-sq((row-now)*.55));float ink=step(.42,h(uint(int(cell)+400),uint(int(row)+70)))*step(.25,fr)*step(fr,.8)*step(0.,row)*step(row,10.)*S(.1,.6,cos(an+yaw));al*=1.-.3*sc;al+=sc*ink*(.3+1.9*lit);col=mix(col,vec3(1),sc*ink*lit*.6);}
 // threads that have come loose, each on its own
 float fr=clamp(x_fray,0.,1.4),fq=S(q1*.8,q1*.8+.35,fr)*S(.02+.2*(1.-min(fr,1.)),.62,v);
 p+=fq*vec3((q2-.5)*1.1*v+.13*sin(v*(7.+6.*q3)+q1*40.+uT*.9),(q3-.35)*.75*v+.07*sin(v*11.+q2*30.-uT*1.3),(q3-.5)*.8);al=mix(al,.2+.35*q2,fq*.85);p.xy+=fq*(vec2(d,c)-.5)*.008;
#ifdef DARK
p-=fq*vec3(.13*sin(v*(7.+6.*q3)+q1*40.+uT*.9),.07*sin(v*11.+q2*30.-uT*1.3),0.);p.x*=1.+.35*fq*v;
#endif
 // looming: the hood is over you, the hem is still over there
 p.z+=uE*(1.05-1.5*v)+uNr*.3*(1.-v);p.y-=uE*.12*(1.-v);
 // poured out: the hem goes first, the hood last
 float pl=S(0.,1.,clamp(pool*2.3-1.3*S(1.,.2,v),0.,1.));p.y-=drop*(1.-pl)*S(1.,.3,v);if(pl>0.){float rp=.06+.86*pow(v,.75),fold=sin(v*30.+sin(th*3.)*1.6+sin(th*7.+1.)*.7+uT*.25),crest=.5+.5*fold;
#ifdef DARK
crest=.5;
#endif
rp*=1.+.07*sin(th*5.+2.)+.05*sin(th*9.+uT*.2);
  vec3 w=vec3(sin(th)*rp,-.56+.4*exp(-v*8.5)+.05*crest*(1.-v*.7)-cos(th)*rp*.24,cos(th)*rp*.5);w.x=w.x*(1.-.1*x_train)+x_train*.42*S(.4,1.,v);w.x+=.16*exp(-v*8.5);w.xy+=(vec2(d,c)-.5)*he*.12;p=mix(p,w,pl);al=mix(al,(.05+.62*crest*crest*crest)*(1.-.75*he)+.4*exp(-v*14.),pl);
#ifndef DARK
  float half_=S(.1,.4,pool)*S(.98,.8,pool),front=S(-.3,.2,cos(th));al*=1.-.9*half_*(1.-front)*S(.98,.8,abs(sin(th)));al+=.2*half_*front*(1.-he)*S(.2,.34,v); // half poured, what lies behind it is hidden by it
#endif
 }
 // lesser ones: some of its threads stand beside it for a while
 float kr=h(id,20u);
#ifdef DARK
kr=sheet==0u?1.:(float(sheet)-.5)*.1;
#endif
 if(kr<.4){float k=floor(kr*10.),kk=S(0.,1.,clamp(x_kin-floor(k/2.),0.,1.));float g=t_kin*.55+k*PI+floor(k/2.)*1.57;vec3 off=vec3(sin(g)*.92,-.42+.1*sin(uT*1.3+k*1.7)+.2*floor(k/2.),cos(g)*.75);p=mix(p,p*.4+off,kk);al*=1.+kk*.9;big=mix(1.,.62,kk);}
 if(x_halo>.002){float hk=clamp(x_halo*1.3,0.,1.); // a ring of its threads stands behind the hood
#ifdef DARK
  if(sheet==5u){float g=a*TAU;p=vec3(vec2(sin(g),cos(g))*at.y/30.*(.62+.1*uSpark)*x_halo+vec2(0.,.72),-.2);}
#else
  if(kr>.84){float g=d*TAU,r=.62+(e-.5)*.03;if(c>.6){g=(floor(d*36.)+.5)/36.*TAU+t_halo*.12+(e-.5)*.012;r=.68+.15*(c-.6)/.4*(1.+step(.5,fract(floor(d*36.)*.25)));}p=mix(p,vec3(vec2(sin(g),cos(g))*r*x_halo+vec2(0.,.72),-.2),hk);al=mix(al,.75,hk);}
#endif
 }
#ifndef DARK
 if(uA>.01)p.x+=uA*.05*(1.-.85*clamp(x_bristle,0.,1.))*S(.12,.5,v)*sin(p.y*30.+uT*30.)*step(.35,h(uint(int(floor(p.y*14.))+90),uint(floor(uT*9.))));
#endif
 col=hot+max(col-uCol,0.);al*=.75*(1.+uSpark*.8);
#ifdef DARK
float hang=S(.34,.72,v)*(1.-S(.65,1.,abs(sx)))*clamp(x_left*S(-.25,.6,-sx)+x_right*S(-.25,.6,sx)+x_left*x_right*(1.-abs(sx)),0.,1.);al=.62*(1.-.2*S(.4,.8,v))*(1.-S(.7,1.,v))*(1.-.45*fq)*mix(1.,S(0.,.6,nz),fq)*mix(1.,S(0.,.2,nz),he)*(1.-.5*hang)*(1.+.5*part*S(.2,-.4,cos(an)))*(1.+.3*uE)*(1.-min(part*2.,1.)*S(.18,.3,v)*(1.-S(.12,.28,abs(t0))));al=mix(al,.95*(1.-S(mix(.6,.93,S(.25,.5,pool)),1.,v)),max(pl,S(.02,.4,pool)*S(.2,.4,v)));if(sheet>0u)al*=S(0.,1.,clamp(x_kin-floor(float(sheet-1u)/2.),0.,1.));
al=mix(al,fd*(1.-.35*fq),fk);if(sheet==5u)al=.8*clamp(x_halo,0.,1.)*S(1.,.9,at.y/30.);
#endif
}
p=bend(p);
float f=S(d*.6,d*.6+.4,uF);vec3 du=sph(e,a)*(.75+c*.75);du.xz*=rot(uT*.6+c*3.);p=mix(du,p,f*f*(3.-2.*f));al*=S(0.,.5,uF)*mix(.35,1.,f);
#ifdef DARK
al*=S(0.,.4,uW);
#else
al*=mix(.2,1.,uW)*on;
#endif
vC=vec4(col*al,al);gl_Position=on<.5?vec4(3.,3.,0.,1.):proj(p);gl_PointSize=max(1.,uS/250.*(1.2+p.z*.7)*big*(1.+.8*step(.97,e)));
#ifdef SOOT
gl_PointSize*=1.7;
#endif
}`;
  const HOLLOW = "in vec4 vC;out vec4 o;void main(){o=vec4(0.,0.,0.,vC.a);}";

  // On a white window the dust and the loose threads have no cloth behind them. One low bank of dark air lies there, without an edge, and each grain has a dark core.
  const BANK = String.raw`void main(){float dust=clamp(abs(x_draw),0.,1.),loose=smoothstep(.45,1.,x_fray);if(dust+loose<.004||uF<.01){o=vec4(0.);return;}
float mist=.85+.3*ns(vec3(u.x*1.3+uT*.05,u.y*1.7,uT*.09)),up=u.y+.9;
float bank=exp(-u.x*u.x*1.9-up*up*(up>0.?7.:16.))*.68+exp(-u.x*u.x*22.-pow(abs(u.y+.5)*1.9,4.))*.22;
float hem=exp(-u.x*u.x*2.1-pow(u.y+.6,2.)*4.6)*.74;
o=vec4(0.,0.,0.,(1.-(1.-bank*dust)*(1.-hem*loose))*min(mist,1.)*smoothstep(0.,.5,uW)*uF);}`;
  const GRAIN = "in vec4 vC;out vec4 o;void main(){vec2 q=gl_PointCoord*2.-1.;o=vec4(0.,0.,0.,.45*min(vC.a,1.)*smoothstep(1.,.1,dot(q,q)));}";

  const breathe = (t) => 0.02 * wave(t, 0.14);
  const loop = (t, every) => t % every;

  const def = {
    id: "shroud",
    name: "Shroud",
    collection: "The Watchers",
    description: "A veil of cold light with nothing under it. The hood turns toward you before the rest of it does.",
    color: "#8df0da",
    gain: 1.6,
    feel: { lean: 7, squash: 0.14 },
    channels: {
      pitch: { rest: 0, hz: 1.8, damping: 0.8 }, // the hood: raised, or bowed when below 0
      turn: { rest: 0, hz: 0.8 }, // the cloth under it, always later than the hood
      left: { rest: 0, hz: 1.7, damping: 0.65 }, // that side of the cloth rises
      right: { rest: 0, hz: 1.7, damping: 0.65 },
      billow: { rest: 0, hz: 1.6, damping: 0.6 }, // the hem fills like a bell; below 0 it is drawn in, a spindle
      wrap: { rest: 0, hz: 1.4 }, // wound around itself
      twist: { rest: 0, hz: 1.4, flow: true }, // and turning
      blow: { rest: 0, hz: 1.8, damping: 0.55 }, // carried to one side
      pool: { rest: 0, hz: 1.7 }, // poured out on the ground
      fray: { rest: 0, hz: 2.6 }, // come apart into threads
      part: { rest: 0, hz: 1.7 }, // open down the front: nothing there
      gape: { rest: 0, hz: 2.6, damping: 0.7 }, // the opening, wider
      glow: { rest: 0, hz: 3 }, // a little light in it
      ember: { rest: 0, hz: 2 }, // a light kept in the cloth
      kin: { rest: 0, hz: 1.2, flow: true }, // lesser ones beside it: 1 is a pair, 2 is two
      weave: { rest: 0, hz: 2, flow: true }, // light running down the threads
      script: { rest: 0, hz: 2, flow: true }, // writing on the cloth
      draw: { rest: 0, hz: 2, flow: true }, // dust drawn in under the hem; below 0 let go
      // What it can become below the hood, each from 0 to 1.
      loom: { rest: 0, hz: 1.5, flow: true }, // woven, a light for a shuttle
      helix: { rest: 0, hz: 1.4, flow: true }, // two cords round each other
      say: { rest: 0, hz: 1.8, flow: true }, // hoops as wide as the voice
      tuck: { rest: 0, hz: 1.1 }, // folded shut
      trail: { rest: 0, hz: 1.6 }, // a train over the ground
      wisp: { rest: 0, hz: 1.4 }, // one curled end
      streak: { rest: 0, hz: 2 }, // streamers
      broom: { rest: 0, hz: 1.6 }, // a stem and bristles
      bristle: { rest: 0, hz: 2.6, damping: 0.65 }, // blades all round
      halo: { rest: 0, hz: 1.8, damping: 0.7, flow: true }, // a ring behind the hood
      bow: { rest: 0, hz: 2 }, // bent over to that side
      stoop: { rest: 0, hz: 1.6 }, // the hood let down before the shoulders
      train: { rest: 0, hz: 1.7 }, // poured out to one side
    },
    layers: [
      { kind: "tiles", count: 8640, corners: 6, vertex: "#define DARK\n" + VEIL, fragment: HOLLOW },
      { kind: "field", fragment: BANK },
      { kind: "points", count: 170000, vertex: "#define SOOT\n" + VEIL, fragment: GRAIN },
      { kind: "points", count: 170000, vertex: VEIL },
    ],
    pool: [0.55, 1.1, 1.6],
    still: { "poke-left": 0.3, "poke-right": 0.3, wave: 1, double: 0.62, jump: 0.45, fall: 0.5, "mini-enter": 0.55, "mini-enter-sleep": 1.1, collapse: 0.8, wake: 0.95, confused: 1.5, listen: 2.4, yawn: 1.6, annoyed: 0.75, flourish: 2.6, survey: 1.9, settle: 2.6, attention: 2.1, notification: 1.6, error: 1.7, "mini-alert": 2 },

    // The hood goes all the way; the cloth comes after it, and the corner on that side stirs.
    look: (x, y, t) => ({ turn: 0.55 * x * ease(t, 1.6), pitch: 0.2 * y, x: 0.05 * x, y: 0.04 * y, left: 0.16 * Math.max(0, -x), right: 0.16 * Math.max(0, x), billow: y < -0.5 ? 0.2 : -0.18 * Math.max(0, y), blow: -0.14 * x, tilt: 3 * x, stoop: Math.max(0, -y) }),

    stages: {
      // It stands. Now and then the opening widens a little, as if at a scent.
      idle: (t) => ({ y: breathe(t), billow: 0.08 + 0.08 * wave(t, 0.11), blow: 0.07 * wave(t, 0.07), gape: 0.4 * hump(loop(t, 11), 6, 7.2, 9.5), glow: 0.3 * hump(loop(t, 11), 6.4, 7.6, 9.8), pitch: 0.06 * wave(t, 0.09) }),
      // It opens itself, both corners rising, to show that there is nothing inside; then winds shut around a light.
      flourish: (t) => ({ left: 0.78 * hump(t, 0.3, 2, 3.6), right: 0.78 * hump(t, 0.5, 2.2, 3.8), part: hump(t, 0.4, 1.9, 4), ember: 0.95 * hump(t, 1.2, 2.6, 4.9), draw: 0.7 * hump(t, 0.6, 2, 4.4), wrap: 0.85 * hump(t, 3.1, 4.3, 5.9), twist: 1.1 * hump(t, 3.1, 4, 5.6), pitch: 0.4 * hump(t, 0.4, 1.8, 3.6) - 0.3 * hump(t, 3.4, 4.4, 5.8), glow: 0.5 * hump(t, 3.6, 4.6, 5.9), y: 0.06 * hump(t, 0.3, 2, 5.6), track: 0, wander: 0, gazeX: 0 }),
      // It draws itself up into a needle and the hood goes round alone; the cloth remembers to follow.
      survey: (t) => ({ billow: -0.95 * ease(t, 1.2) * (1 - smooth(5, 6.2, t)), y: 0.04 * hump(t, 0, 1.2, 6), gazeX: 0.95 * wave(t, 0.17, 0.5) * smooth(0, 0.8, t), turn: 0.8 * wave(t - 0.9, 0.17, 0.5) * smooth(0.9, 2, t), pitch: 0.3 * hump(t, 0.2, 1.2, 5.8), gazeY: 0.15 * wave(t, 0.3), glow: 0.25 * hump(t, 0.4, 1.5, 6), weave: 0.35, track: 0, wander: 0 }),
      // The hem sinks and spreads on the ground until it stands in its own cloth.
      settle: (t) => ({ tuck: ease(t, 2.2), pitch: -0.42 * ease(t, 2.6) + 0.1 * wave(t, 0.3), y: -0.3 * ease(t, 2.2) + 0.015 * wave(t, 0.2), light: 0.92, glow: 0.25 + 0.25 * wave(t, 0.3), gazeX: 0.45 * wave(t, 0.15) * ease(t, 2), wander: 0, track: 0.4 }),
      roam: (t, b) => ({ wisp: 1, gazeX: b.facing * 0.65, turn: 0.3 * b.facing, y: 0.16 + 0.06 * wave(t, 0.4), tilt: -6 * b.facing, track: 0, wander: 0.15 }),

      // Wound up in itself, hood bent to one side, letting the dust come to it.
      think: (t) => ({ wrap: 0.72 + 0.12 * wave(t, 0.13), twist: 0.32, think: 0.8, pitch: -0.12, gazeX: 0.55, gazeY: 0.25 + 0.15 * wave(t, 0.12), glow: 0.28 + 0.22 * wave(t, 0.36), draw: 0.45, weave: 0.35, tilt: 4, track: 0, wander: 0.15 }),
      // One at work: bent over it, light running down the threads.
      "work-1": (t) => { const k = hump(loop(t, 1.6), 0, 0.4, 1.5); return { loom: 1, ember: 1.1 + 0.2 * k, pitch: -0.2 - 0.3 * k, glow: 0.25 + 0.5 * k, y: breathe(t), track: 0.1, wander: 0.15, gazeY: -0.1 }; },
      // Two: a corner for each; one rises as the other comes down.
      "work-2": (t) => ({ helix: 1, weave: 1.2, glow: 0.5 + 0.2 * wave(t, 0.5), billow: -0.3, pitch: -0.05, gazeX: -0.45 * wave(t, 0.24), track: 0, wander: 0, y: breathe(t) }),
      // Three and more: it spins, and the cloth stands out from it like a bell.
      "work-3": (t) => ({ billow: 1.05 + 0.12 * wave(t, 1.1), wrap: 0.5, twist: 2.6, weave: 2.4, draw: 1.5, glow: 0.85 + 0.2 * wave(t, 1.6), pitch: 0.25, tilt: 3 * wave(t, 0.8), y: 0.04, track: 0, wander: 0 }),
      // Lesser ones step out of its cloth and go round it.
      juggle: (t) => ({ kin: 1, pitch: 0.05, gazeX: 0.5 * wave(t, 0.09), billow: -0.2, weave: 0.35, glow: 0.2, y: 0.05, track: 0.1, wander: 0 }),
      "juggle-2": (t) => ({ kin: 2, billow: -0.5, left: 0.12, right: 0.12, weave: 0.9, glow: 0.55, pitch: 0.25 + 0.06 * wave(t, 0.4), y: 0.07, track: 0, wander: 0 }),

      // It comes undone. The hood holds; what hung from it is only threads.
      error: (t) => { const k = hump(loop(t, 1.5), 0, 0.12, 0.9); return { fray: 0.6 + 0.65 * k, alarm: 0.75 + 0.25 * k, pitch: -0.15 - 0.3 * k, tilt: 6 + 6 * k, x: 0.05 * k, y: -0.03 - 0.04 * k, light: 0.9 + 0.4 * k, track: 0.15, wander: 0 }; },
      // Finished: the hood goes up, the hem fills, and the light is let out one breath after another.
      attention: (t) => { const k = hump(loop(t, 1.6), 0, 0.4, 1.55); return { halo: 0.94 + 0.14 * k, pitch: 0.3 + 0.2 * k, billow: 0.1 + 0.3 * k, glow: 0.7 + 0.8 * k, draw: -0.5 - 0.5 * k, gape: 0.2 + 0.25 * k, y: 0.02 + 0.08 * k, wander: 0, track: 0.3 }; },
      // It needs you: it has come close, stands over you, and opens on what it is holding for you.
      notification: (t) => { const k = hump(loop(t, 1.3), 0, 0.2, 1.2); return { provoke: 0.72 + 0.5 * k, near: 0.8, size: 0.98 + 0.09 * k, part: 0.8, ember: 0.35 + 1.05 * k, left: 0.1 + 0.34 * k, right: 0.1 + 0.34 * k, glow: 0.15 + 0.7 * k, gape: 0.2 + 0.35 * k, pitch: 0.1, y: 0.03, track: 0.85, wander: 0 }; },
      // The hem goes over the ground from side to side and takes the dust with it.
      sweep: (t) => ({ broom: 1, blow: 0.92 * wave(t, 0.36), x: -0.1 * wave(t, 0.36, -0.07), tilt: 6 * wave(t, 0.36, -0.07), draw: 1.8, pitch: -0.3, gazeX: 0.6 * wave(t, 0.36, 0.06), track: 0, wander: 0 }),
      // Wound tight around a light, bent over it: only what gets through the cloth is seen.
      carry: (t) => ({ wrap: 0.62, ember: 1.25 + 0.12 * wave(t, 0.9), pitch: -0.5, y: -0.06 + 0.02 * wave(t, 0.9), tilt: 3 * wave(t, 0.45), tall: 0.95, track: 0, wander: 0.15 }),

      // The opening grows until the hood is mostly opening.
      yawn: (t) => ({ gape: 1.15 * hump(t, 0.25, 1.4, 2.8), pitch: 0.85 * hump(t, 0.1, 1.3, 2.4) - 0.3 * smooth(2.2, 3, t), billow: -0.8 * hump(t, 0.1, 1.3, 2.5), draw: 0.8 * hump(t, 0.3, 1.2, 2.2), light: 1 - 0.25 * ease(t, 2.8), y: 0.05 * hump(t, 0.2, 1.4, 2.8), track: 0, wander: 0 }),
      // Drawn in and leaning; the hood drops by itself and is caught again.
      doze: (t) => ({ billow: -0.68, pitch: -0.7 * smooth(0.4, 3.4, loop(t, 5.5)) * (1 - smooth(4.7, 5.1, loop(t, 5.5))), y: -0.12, tall: 0.88, tilt: 6 + 7 * smooth(0.4, 3.4, loop(t, 5.5)) * (1 - smooth(4.7, 5.1, loop(t, 5.5))), light: 0.66 + 0.06 * wave(t, 0.1), rate: 0.6, track: 0.1, wander: 0 }),
      // The hem gives way first and the hood is left with nothing to stand on.
      collapse: (t) => ({ pool: ease(t, 1), y: -0.4 * ease(t, 0.95), pitch: 0.45 * hump(t, 0, 0.2, 0.7), billow: 0.55 * hump(t, 0.1, 0.4, 1), light: 1 - 0.35 * ease(t, 1.2), draw: -0.6 * hump(t, 0.4, 0.8, 1.4), track: 0, wander: 0 }),
      sleep: (t) => ({ pool: 1, y: -0.4 + 0.008 * wave(t, 0.09), light: 0.52 + 0.14 * wave(t, 0.09), size: 0.98 + 0.02 * wave(t, 0.09), rate: 0.5, track: 0, wander: 0 }),
      // The hood comes up out of the cloth, then pulls the rest after it.
      wake: (t) => ({ pool: 1 - ease(t, 1.05), y: -0.4 * (1 - ease(t, 0.95)) + 0.05 * hump(t, 0.7, 1, 1.6), light: 0.7 + 0.5 * hump(t, 0.2, 0.8, 1.6) + 0.3 * ease(t, 1), billow: -0.85 * hump(t, 0.4, 0.95, 1.6), glow: 0.8 * hump(t, 0.35, 0.9, 1.6), pitch: 0.5 * hump(t, 0.5, 1, 1.6), track: 0.4, wander: 0 }),

      // Held by the hood: everything below hangs after the hand.
      drag: (t, b) => ({ billow: -0.5 + 0.08 * clamp(b.speed, 0, 5), pitch: 0.25, wrap: 0.25 * wave(t, 0.5), y: 0.05, tilt: clamp(b.vx * 2.4, -16, 16), gape: 0.25, glow: 0.15, track: 0, wander: 0, gazeY: 0.3, ground: 0 }),
      // It shrinks from the finger, cloth flung the other way, and only the hood turns to it.
      "poke-left": (t) => ({ x: 0.2 * hump(t, 0, 0.16, 1), blow: 0.95 * hump(t, 0, 0.12, 0.7), tilt: 9 * hump(t, 0, 0.16, 0.9), right: 0.5 * hump(t, 0.02, 0.2, 0.9), gape: 0.5 * hump(t, 0.05, 0.25, 1.2), alarm: 0.25 * hump(t, 0, 0.1, 0.5), provoke: 0.35 * hump(t, 0, 0.15, 1.2), glow: 0.4 * hump(t, 0, 0.15, 1), gazeX: -1 + smooth(0.85, 1.35, t), turn: 0.3 * hump(t, 0, 0.2, 1), track: 0, wander: 0 }),
      "poke-right": (t) => ({ x: -0.2 * hump(t, 0, 0.16, 1), blow: -0.95 * hump(t, 0, 0.12, 0.7), tilt: -9 * hump(t, 0, 0.16, 0.9), left: 0.5 * hump(t, 0.02, 0.2, 0.9), gape: 0.5 * hump(t, 0.05, 0.25, 1.2), alarm: 0.25 * hump(t, 0, 0.1, 0.5), provoke: 0.35 * hump(t, 0, 0.15, 1.2), glow: 0.4 * hump(t, 0, 0.15, 1), gazeX: 1 - smooth(0.85, 1.35, t), turn: -0.3 * hump(t, 0, 0.2, 1), track: 0, wander: 0 }),
      // Everything it has goes up around you.
      annoyed: (t) => { const on = 1 - smooth(1.45, 1.95, t); return { bristle: ease(t, 0.28) * on, provoke: 0.9 * ease(t, 0.35) * on, near: on, alarm: 0.95 * (1 - smooth(1.6, 1.8, t)), billow: -0.5 * hump(t, 0, 0.12, 0.35), gape: 0.8 * on, pitch: -0.1 * on, y: -0.08 * on, x: 0.01 * wave(t, 9) * on, track: 1, wander: 0 }; },
      // One turn on the spot, hem flying, and it is as it was.
      double: (t) => ({ wrap: 0.95 * hump(t, 0, 0.22, 0.75), twist: 9 * hump(t, 0, 0.45, 1.5), billow: -0.5 * hump(t, 0, 0.14, 0.35) + 1.25 * hump(t, 0.25, 0.65, 1.6), y: 0.12 * hump(t, 0.1, 0.5, 1.3), draw: -1.2 * hump(t, 0.2, 0.6, 1.5), glow: hump(t, 0.1, 0.55, 1.6), pitch: 0.35 * hump(t, 0.2, 0.6, 1.5), wander: 0 }),

      walk: (t, b) => ({ trail: 1, gazeX: b.facing * 0.7, turn: 0.45 * b.facing, billow: -0.2, x: 0.2 * b.facing, y: 0.03 * wave(b.travelled, 0.5), tilt: -4 * b.facing, track: 0, wander: 0 }),
      run: (t, b) => ({ streak: 1, gazeX: b.facing, turn: 0.7 * b.facing, billow: -0.35, pitch: -0.3, x: 0.35 * b.facing, y: -0.1 + 0.03 * wave(b.travelled, 0.45), tilt: 5 * b.facing, weave: 0.7, glow: 0.3, track: 0, wander: 0 }),
      // Off the ground it is only a long line, the hem last.
      jump: (t) => ({ billow: -0.9, pitch: 0.6, gazeY: 0.6, y: 0.05, glow: 0.5, weave: 0.9, draw: -0.5, track: 0, wander: 0, ground: 0 }),
      // The air gets under it.
      fall: (t) => ({ billow: 0.8, left: 0.4, right: 0.4, pitch: -0.5, gazeY: -0.6, y: -0.05, x: 0.02 * wave(t, 2.4), tilt: 4 * wave(t, 1.2), track: 0, wander: 0, ground: 0 }),
      // A greeting: a slow bow, and one corner of the cloth goes out and back.
      wave: (t) => { const go = hump(t, 0.1, 0.85, 1.85); return { bow: go, x: -0.22 * go, billow: -0.35 * go, pitch: 0.35 * hump(t, 1.4, 1.75, 2.15), gazeX: 0.9 * go, gape: 0.4 * hump(t, 1.2, 1.6, 2.1), glow: 0.5 * go + 0.9 * hump(t, 1.2, 1.65, 2.15), track: 0.4 * (1 - go), wander: 0 }; },
      // On an edge: all of it is laid down except the hood, which stays up to look.
      perch: (t) => ({ pool: 0.67, train: 0.55, billow: -0.3, x: -0.22, y: -0.14 + breathe(t), pitch: 0.05, gazeX: 0.3 * wave(t, 0.06), tilt: -4, wander: 0.8 }),

      "mini-idle": (t) => ({ x: -0.3, y: breathe(t), size: 0.94, tilt: -7, gazeX: -0.55, turn: -0.3, blow: 0.3, billow: -0.25, track: 0.5, wander: 0.35, ground: 0 }),
      "mini-enter": (t) => ({ x: 0.7 - 1 * ease(t, 0.75), size: 0.94, tilt: -7 - 9 * hump(t, 0.1, 0.5, 1.2), blow: 0.95 * (1 - ease(t, 1.3)) + 0.3, billow: -0.5, gazeX: -1, turn: -0.3, glow: 0.5 * hump(t, 0.2, 0.6, 1.4), track: 0, wander: 0, ground: 0 }),
      "mini-enter-sleep": (t) => ({ x: 0.6 - 0.92 * ease(t, 1), y: -0.32 * smooth(0.6, 1.6, t), size: 0.8, pool: smooth(0.6, 1.8, t), pitch: -0.55 * ease(t, 0.9), light: 0.9 - 0.35 * ease(t, 1.7), blow: 0.3 * (1 - ease(t, 1.4)), gazeX: -0.3, track: 0, wander: 0, ground: 0 }),
      "mini-crabwalk": (t) => ({ x: -0.24, size: 0.92, tilt: -12, blow: 0.4 + 0.12 * wave(t, 1.1), billow: -0.4, gazeX: -1, turn: -0.5, pitch: -0.1, y: 0.03 * wave(t, 1.1), track: 0, wander: 0, ground: 0 }),
      // The hood comes round the edge a long way, the cloth stays behind it.
      "mini-peek": (t) => ({ x: -0.62 * ease(t, 0.45), size: 1.02, tilt: -20 * ease(t, 0.5), blow: 0.6, gape: 0.4, glow: 0.35, gazeX: -0.55, provoke: 0.45, near: 0.6, billow: -0.3, track: 0.6, wander: 0, ground: 0 }),
      "mini-working": (t) => ({ x: -0.32, size: 0.92, tilt: -5, pitch: -0.4, weave: 1.6, glow: 0.5, left: 0.24 + 0.1 * wave(t, 0.7), gazeX: -0.35, track: 0, wander: 0.1, ground: 0 }),
      "mini-alert": (t) => { const k = hump(loop(t, 0.9), 0, 0.18, 0.85); return { x: -0.32 - 0.16 * k, size: 0.92 + 0.08 * k, tilt: -7 - 6 * k, provoke: 0.55 + 0.5 * k, alarm: 0.5, part: 0.7, ember: 0.3 + 1.1 * k, left: 0.12 + 0.14 * k, right: 0.12, gape: 0.3 + 0.5 * k, glow: 0.3 + 0.7 * k, gazeX: -0.5, track: 0.4, wander: 0, ground: 0 }; },
      "mini-happy": (t) => ({ x: -0.4, size: 0.92, wrap: 0.35, twist: 1.6, billow: 0.75 + 0.2 * wave(t, 0.8), glow: 0.8 + 0.3 * wave(t, 0.8), pitch: 0.5, draw: -0.8, y: 0.05 + 0.05 * wave(t, 0.8), gazeX: -0.35, track: 0, wander: 0, ground: 0 }),
      "mini-sleep": (t) => ({ x: -0.32, y: -0.32, size: 0.8, pool: 1, light: 0.52 + 0.14 * wave(t, 0.09), rate: 0.5, track: 0, wander: 0, ground: 0 }),

      // Quite still, hood on one side, the hollow a little lit.
      listen: (t) => ({ glow: 1 + 0.14 * wave(t, 0.45), near: 0.6, tilt: 13, gape: 0.6, billow: -0.62, pitch: 0.2, turn: -0.4, left: 0.2, voice: 0.08 + 0.06 * wave(t, 0.7), rate: 0.6, track: 1, wander: 0 }),
      // The words go down the cloth as waves.
      speak: (t) => ({ say: 1, speak: 1, glow: 0.6, gape: 0.25, pitch: 0.12, y: 0.03 + breathe(t), track: 0.8, wander: 0.15 }),
      // The writing is on the inside of it; it bows to follow the lines.
      read: (t) => ({ script: 1, pitch: -0.5 + 0.06 * wave(t, 0.3), glow: 0.35, billow: 0.1, gazeX: -0.35 + 0.7 * loop(t * 0.4, 1), track: 0, wander: 0 }),
      // Old writing comes up on the cloth, and it looks up while the dust goes back into it.
      remember: (t) => ({ billow: -0.62, script: 0.7, draw: 0.9, glow: 0.8 + 0.25 * wave(t, 0.17), pitch: 0.5, gazeX: -0.45, gazeY: 0.55, tilt: -4, track: 0, wander: 0 }),
      // Wound one way, then the other; the hood never where the cloth is.
      confused: (t) => ({ wrap: 1.1 * wave(t, 0.21), tilt: 13 * wave(t, 0.21, 0.12), gazeX: -0.85 * wave(t, 0.21), turn: 0.5 * wave(t, 0.21), fray: 0.42 + 0.12 * wave(t, 0.5), gape: 0.3, glow: 0.15 + 0.15 * wave(t, 1.3), track: 0.1, wander: 0 }),
    },
  };

  root.NyxPresences[def.id] = def;
  if (typeof module !== "undefined" && module.exports) module.exports = def;
})(typeof globalThis !== "undefined" ? globalThis : null);
