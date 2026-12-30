"use strict";

// Medusa: a deep-sea body made of clear light. Every part is real skin in space, drawn from thin sheets that add up.

(function initMedusa(root) {
  const { NyxPresence } = root;
  const { clamp, smooth, beat, hump, ease, wave } = NyxPresence.tools;

  const BODY = String.raw`
#define S(a,b,x) smoothstep(a,b,x)
#define C(x) clamp(x,0.,1.)
#define PI 3.14159265
// How far it has turned about its own axis; opened as two leaves, its rows settle to the same places on both.
float turn(){float r=t_spin*.3;if(abs(x_leaf)>.001)for(int i=0;i<2;i++)r-=C(x_leaf)*sin(r*8.)/8.;return r;}
// One beat: a fast squeeze, a slow elastic refill, a pause in which it opens a little too wide.
float beat(float p){p=fract(p);return S(0.,.19,p)*(1.-S(.19,.64,p))-.13*S(.55,.72,p)*(1.-S(.76,1.,p));}
// How far one beat has carried it: it goes on gliding after the squeeze.
float surge(float p){p=fract(p);return S(.04,.42,p)*(1.-S(.46,1.,p));}
float sinc(float x){return abs(x)<1e-3?1.:sin(x)/x;}
// The outline of the skin is three bends, one after the other: q is radius, height, and how far it has turned down.
vec3 bend(vec3 q,float a,float l,float s){s=clamp(s,0.,l);float k=a*s/l,m=q.z+k*.5;return vec3(q.xy+s*sinc(k*.5)*vec2(cos(m),-sin(m)),q.z+k);}
// How hard the skin is squeezed there: later toward the margin, more on the side x_asx, x_asy points to, or in a wave that runs round.
float squeeze(float a,float s,float late){float p=t_beat-.13*s-late;float b=beat(p);if(abs(x_whirl)>.01)b=mix(b,.5+.5*sin(a*2.+t_pin*TAU-s*1.6-late*3.),x_whirl);
 return x_amp*b+x_tight+.4*uSpark-.3*uWind-.35*max(uImp,0.)+(x_asx*cos(a)-x_asy*sin(a))*S(0.,.8,s);}
// Sound on the skin: rings that go out when it speaks and in when it listens.
float rings(float s){return mix(sin(s*17.+uT*9.),sin(s*24.-uT*17.),uM);}
vec3 skin(float a,float s,float in_,float late){
 float c=squeeze(a,s,late),e=s*s;
 float L=x_span*(1.+x_lobe*e*cos(a*2.)*S(0.,.6,s)+x_petal*e*(.5+.5*cos(a*8.))),l1=.42*L,l2=.4*L,l3=.18*L,d=s*L;
 vec3 q=bend(vec3(0.),x_crown+.16*c,l1,d);q=bend(q,x_wall+.8*c,l2,d-l1);q=bend(q,x_lip+.55*c,l3,d-l1-l2);
 float f=S(.35,1.,s);q.x=sqrt(q.x*q.x+1e-6);
 q.x*=1.+f*(x_fold*.5+.06*max(c,0.))*cos(a*16.);
 float lap=S(.8,1.,s)*x_lap*(.06*(1.-abs(sin(a*8.)))*-1.+.03+.01*cos(a*5.+1.)+.008*sin(a*11.));q.xy+=vec2(cos(q.z),-sin(q.z))*lap;
 q.xy+=vec2(sin(q.z),cos(q.z))*x_puff*S(.12,.5,s)*S(1.02,.86,s)*(.013*(1.-cos(a*16.))+.012*sin(a*3.+s*5.+t_drift*.3)*s);
 if(uV>.0005)q.xy+=vec2(sin(q.z),cos(q.z))*uV*.03*rings(s)*S(.05,.4,s);
 if(abs(x_pull)>.0005)q.y+=x_pull*.36*exp(-s*s*24.);
 float th=x_thick*(.115*pow(max(1.-s,0.),.75)+.012)*S(1.02,.9,s)*(1.+.35*c);q.xy-=in_*th*vec2(sin(q.z),cos(q.z));
 return vec3(q.x*cos(a)*(1.+x_oval),q.y,q.x*sin(a)*(1.-x_oval));}
// How it stands: leaning (clockwise), tipped toward you (its crown comes forward) or away, and which way it heads.
mat3 stand(){float a=x_lean+uP.x*.16*(1.-abs(x_lean)*.5),b=x_tip+uP.y*-.16;float ca=cos(a),sa=sin(a),cb=cos(b),sb=sin(b);
 return mat3(ca,-sa,0.,sa,ca,0.,0.,0.,1.)*mat3(1.,0.,0.,0.,cb,sb,0.,-sb,cb);}
vec3 at(mat3 M,vec3 p){float g=x_bell;vec3 A=M[1];return M*((p+vec3(0.,.4,0.))*g)+A*(.33*x_hang+.11*x_amp*surge(t_beat-.06));}
// The way the light in the room falls, and the way down, whatever the body does.
vec3 lamp(){vec3 L=normalize(vec3(-.5,.74,.5));L.xy=L.xy*rot(uTilt);return L;}
vec3 down(){return vec3(vec2(0.,-1.)*rot(uTilt),0.);}
// The light that runs ahead of the squeeze, from the crown to the last end of the threads. x: 0 crown, 1 margin, on to 3.
float runner(float x){float p=fract(t_beat+.1);float k=p*3.6-.25;k=mix(k,3.35-k,C(x_rev));return exp(-pow((x-k)*(3.4-.6*min(x,2.)),2.))*x_run*.6;}
vec3 hue(float x){return .5+.5*cos(TAU*(x+vec3(0.,.33,.67)));}
const vec3 CYAN=vec3(.1,.56,.95),VIO=vec3(.52,.26,.98),ROSE=vec3(1.,.36,.5);
vec3 mood(vec3 c){float r=C(uA),l=dot(max(c,0.),vec3(.3,.4,.3));return mix(c,mix(vec3(.85,.015,.04),vec3(1.25,.42,.26),S(.1,.75,l))*(l*1.55+.0)+c*vec3(.12,.02,.10),r);}

// The stem of the chain: it rises from the float in an arch and comes down in a long coil.
vec3 stem(float s){float w=t_drift*.24;return vec3(x_arc*.5*sin((s-.08)*5.1+.14*sin(w))*(.75+.5*s),(1.02-2.06*s)*x_long,.34*cos(s*5.2+w)*min(s*2.,1.));}
// The wheel of the alarm: two arms with a soft front and a long fading back, and no part of the bell quite dark.
float wheel(float a0,float s){float a=a0-s*1.5;float f=fract((a*2.-t_pin*TAU)/TAU),g=1.-f;return (.2+.95*exp(-g*3.)*S(0.,.3,f)*S(0.,.26,g))*x_wheel;}
// Where it was touched: a front of light that starts there and crosses the body.
float struck(vec2 p){float d=length(p-vec2(sign(x_hit)*.62,.12));return exp(-pow((d-x_front*2.1)*7.,2.))*.8*min(abs(x_hit),1.4)*S(2.1,1.2,d);}
// Which way hung a moment ago: the far ends still point there.
vec3 older(){float a=x_follow+uP.x*.16*(1.-abs(x_follow)*.5),b=x_followt;return -vec3(sin(a)*cos(b),cos(a)*cos(b),sin(b));}
// Let go on the ground: what hangs below it lies down there, in loops, and spreads.
vec3 pile(vec3 p,float r){float y=-(1.17+uOff.y)/uSize+.12*r,d=max(y-p.y,0.)*C(x_pile);p.y+=d*(1.-.07*r);p.x+=d*(.55*p.x+.22*sin(r*41.+d*7.));p.z+=d*.4*cos(r*29.+d*6.);return p;}
// Nothing reaches the edge of the picture: it has faded before.
float room(vec2 p){p=toView(p);return S(1.62,1.3,abs(p.x))*S(1.86,1.55,p.y)*S(-1.42,-1.18,p.y);}
`;

  const BELL = BODY + String.raw`out vec3 vN,vP;out vec4 vK;
void main(){int q=gl_VertexID/6,k=gl_VertexID%6;ivec2 g=ivec2(q%112,gl_InstanceID)+ivec2(k==1||k==2||k==4?1:0,k==2||k==4||k==5?1:0);
 float a=float(g.x)/112.*TAU,y=float(abs(g.y-25))/25.,in_=g.y<25?0.:1.;float s=clamp(1.-pow(max(y,1e-5),1.35),.004,1.);
 mat3 M=stand();float b=a+turn();vec3 p=skin(b,s,in_,0.),pa=skin(b+.02,s,in_,0.),ps=skin(b,s>.985?s-.012:s+.012,in_,0.);if(s>.985)ps=p+(p-ps);
 vec3 n=cross(ps-p,pa-p);n=n/max(length(n),1e-7)*(in_>.5?1.:-1.);vN=M*n;vP=at(M,p);vK=vec4(a,s,in_,squeeze(b,s,0.));gl_Position=proj(vP);}`;

  const TISSUE = BODY + String.raw`in vec3 vN,vP;in vec4 vK;out vec4 o;
float ln(float x,float w,float f){return S(w+f,max(w-f,0.),abs(x));}
void main(){vec3 n=vN/max(length(vN),1e-6);float a=vK.x,s=vK.y,in_=vK.z,c=vK.w;float nz=abs(n.z),aa=C(nz/(fwidth(nz)*1.1+1e-4));
 bool out_=in_<.5;float front=S(-.15,.15,n.z*(out_?1.:-1.));front=mix(.5,1.,front);
 float th=(.1*pow(max(1.-s,0.),.75)+.02)*mix(.35,1.,C(x_thick));float path=th/max(nz,.1);float milk=1.-exp(-path*(2.4*x_milk));float ed=pow(max(1.-nz,0.),3.2);
 vec3 L=lamp(),V=vec3(0,0,1),nn=n*(n.z<0.?-1.:1.);float wrap=C(.45+.55*dot(n,L)),thru=pow(C(dot(-L,V)*.3+.5+.5*dot(n,-L)),3.);
 vec3 base=mix(VIO,CYAN,S(.15,.95,s));vec3 t=base*(.10+.42*wrap*wrap+.2*thru)*milk;float al=milk*.9;
 // the skin seen edge on
 t+=mix(base,vec3(.7,.95,1.1),.35)*ed*(.16+.62*wrap)*(out_?1.:.55);al+=ed*(out_?1.:.5);
 // canals, sixteen of them, from the stomach out to the ring round the margin
 float wig=.10*sin(s*17.+floor(a/TAU*16.+.5)*2.3)*S(.2,.6,s)+.05*sin(s*41.+a*3.);float ua=a/TAU*16.,da=fwidth(ua),x0=fract(ua+.5)-.5,x=x0+wig,wd=mix(.085,.03,S(.1,.6,s))*(1.+.3*sin(s*60.+floor(ua+.5)));
 float can=ln(x,wd,da)*S(.12,.24,s)*S(.97,.92,s);float fk=S(.42,.86,s),x2=abs(x0)-.27*fk-.03*sin(s*38.+floor(ua+.5)*4.),x3=abs(abs(x0)-.27*fk)-.12*S(.68,.92,s)+.02*sin(s*55.);
 can+=(ln(x2,.022,da)*.7*S(.42,.5,s)+ln(x3,.014,da)*.5*S(.68,.76,s))*S(.96,.92,s);can=min(can,1.);can*=mix(1.,.35,C(da*2.4-.3));
float ds=fwidth(s);
if(x_net>.01){float u1=a/TAU*18.+.35*sin(s*11.+a*2.),v1=s*15.+.4*sin(a*5.+s*4.),dg=da*1.6+ds*19.;float g=max(ln(abs(fract(u1+v1*.5)-.5),.05,dg*.8),ln(abs(fract(u1-v1*.5)-.5),.05,dg*.8))*S(.1,.2,s)*C(1.7-dg*2.);can=mix(can,g*.8,C(x_net));}
 float ring=ln(s-.945-.006*sin(a*40.),.009,ds);
 float rn=runner(s);t+=base*(can*.2+ring*.3)*(.5+.5*wrap);al+=can*.3+ring*.4;
 t+=mix(CYAN,vec3(.75,1.,1.15),.25)*rn*(.09+.25*ed)*uW+vec3(.1,.55,1.)*rn*(.85*can+.4*ring)*uW;al+=rn*(.06+1.3*can+1.2*ring+.3*ed);
 float wh=abs(x_wheel)>.0005?wheel(a,s):0.,hi=abs(x_hit)>.0005?struck(vP.xy):0.;if(wh+hi!=0.)t+=mix(vec3(.10,.42,1.5),vec3(.7,.95,1.4),wh*.5)*wh*S(.2,.75,s)*(.34+.95*can+.8*ring+.5*ed)*uW+mix(CYAN,vec3(.85,1.,1.2),.7)*hi*(.35+.8*can+.4*ed)*uW;al+=wh*S(.2,.75,s)*.2;
 if(x_code>.01&&out_){float cu=a/TAU*16.,id=floor(cu+.5);uint ui=uint(int(mod(id,16.)));float y=s*11.,iy=floor(y),pk=fract((iy+.5)/11.*1.1-t_signal*(.35+.3*h(ui,41u))+h(ui,42u)),on=pow(pk,5.)*S(1.,.96,pk);vec2 f=vec2((fract(cu+.5)-.5)/.24/(.6+.6*s),(fract(y)-.5)/.36);float q=S(1.,.45,length(f));
  float far=.5+.5*sin(a*3.+t_signal*2.4);t+=mix(vec3(.35,.95,1.05),vec3(1.),on*.5)*q*(.06+1.5*on)*x_code*S(.12,.2,s)*S(.95,.88,s)*uW;al+=q*(.12+.4*on)*x_code;t+=mix(CYAN,vec3(1.),.4)*ring*pow(far,6.)*1.1*x_code*uW;}
 if(uV>.0005){float vo=uV*pow(C(.5+.5*rings(s)),3.);t+=mix(CYAN,vec3(.9,.95,1.1),.5)*vo*(.35+.7*can+.5*ed)*1.5*uW;}
 if(!out_){ // ring muscle: fine pleats that show when it pulls
  float st=.5+.5*sin(s*190.);float fs=ds*190.;t+=base*st*C(1.6-fs)*S(.45,.7,s)*S(.95,.85,s)*(.05+.22*C(c));}
 else{ // small warts, and light on wet skin
  vec2 w=vec2(a/TAU*96.,s*30.),id=floor(w);float hh=h(uint(int(mod(id.x,96.))),uint(int(id.y)+3));vec2 f=fract(w)-.5-.3*(vec2(hh,fract(hh*7.3))-.5);float dt=S(.28,.08,length(f))*step(.62,hh)*C(1.5-ds*30.)*S(.1,.3,s)*S(1.,.9,s);t+=mix(base,vec3(1.),.5)*dt*.16*(wrap+.3);al+=dt*.1;
  vec3 H=normalize(L+V);float hh2=C(dot(nn,H)),sp=pow(hh2,90.)*.85;t+=mix(base,vec3(.7,.9,1.),.35)*pow(hh2,14.)*.13*front*step(0.,n.z);vec3 L2=normalize(vec3(.75,-.1,.4));float s2=pow(C(dot(nn,normalize(L2+V))),40.)*.2;t+=vec3(.85,.96,1.)*(sp+s2)*front*step(0.,n.z);al+=sp*.5;}
 // read: each line runs from the tip of one leaf, over the middle, to the tip of the other, and the light goes along it
 if(x_leaf>.01&&out_){float cu=a/TAU*8.,ra=(floor(cu)+.5)/8.*TAU+turn(),sn=sin(ra),li=sn>.65?0.:sn>0.?1.:sn>-.65?2.:3.,ps=cos(ra)>0.?s:-s,cx=abs(fract(cu)-.5+.05*sin(s*13.+floor(cu)*2.)*S(.1,.4,s)),wd=mix(.15,.085,S(.1,.8,s)),fu=da*.5;
  float row=S(wd+fu,max(wd-fu,0.),cx)*S(.05,.14,s)*S(.97,.9,s),hd=fract(min(x_scan,3.999))*2.3-1.15,on=1.-S(.45,.55,abs(floor(min(x_scan,3.999))-li)),nr=exp(-pow((ps-hd)*6.5,2.))*on,was=max(on*S(.0,.12,hd-ps),S(li+.98,li+1.,x_scan)*.42)*x_glow;
  t+=(mix(vec3(.03,.34,.95),vec3(.35,.9,1.15),was)*row*(.3+1.6*was)+mix(hue(s*1.4-t_shine*.2),vec3(1.),.55)*nr*x_glow*(row*4.+.7*S(.45,.0,cx)))*x_leaf*uW;al+=(row*(.75+.5*was)+nr*x_glow*S(.45,.1,cx)*.5)*x_leaf;}
 // the sign it gives: deep folds between the canals, and a rim that flares at every call
 if(x_sign>.001&&out_){float fo=pow(.5-.5*cos(a*16.+.5*sin(s*9.+a*3.)),2.5)*S(.22,.5,s)*S(.93,.82,s),w8=.5+.5*cos(a*8.),sg=C(x_sign);t*=1.-.72*fo*sg;t+=vec3(.05,.03,.22)*fo*sg;al+=fo*.55*sg;
  float rm=S(.8,.9,s)*S(1.01,.97,s),pu=C(x_sign-1.);t+=(mix(vec3(.05,.35,1.1),vec3(.45,.88,1.2),pu)*rm*(.25+1.25*pu)*(.45+.55*w8))*uW;al+=rm*(.5+.3*pu);}
 // combs: rows of small plates that break the light, a wave of them at a time
 float cu=a/TAU*8.+.06*sin(s*7.+floor(a/TAU*8.)*1.7),fu=fwidth(cu),cx=abs(fract(cu)-.5),y=s*62.+3.*cx*cx*60.,fy=fwidth(y);
 if(x_comb>.01&&out_){float cw=(.026+.022*min(x_comb,2.))*S(1.,.5,abs(s-.52)*2.)+.006,pl=mix(.55,S(.46,.2,abs(fract(y)-.5)),C(1.25-fy*1.3));
  float w=pow(.5+.5*sin(s*19.-t_shine*TAU+floor(cu)*.7),5.);float m=S(cw+fu*.8,cw-fu*.4,cx)*pl*S(.13,.2,s)*S(.93,.86,s)*x_comb;
  t+=mix(hue(s*2.6-t_shine*.23+nz*1.5+floor(cu)*.13),vec3(1.),.18)*vec3(1.,.95,1.2)*m*(.16+3.1*w)*(.45+.55*wrap)*uW;al+=m*.55;}
 o=vec4(max(mood(t),0.)*(1.+.7*uSpark),al)*front*aa*C(uF)*S(0.,.12,x_bell);}`;

  const THREAD = BODY + String.raw`out vec2 vT;out vec4 vK;out float vL;
// One thread. Its root is on the margin; the farther down it, the older the margin it still follows.
vec3 thread(mat3 M,float a,float s0,float l,float len,vec4 r,vec3 dn){
 vec3 m=skin(a,s0,.5,l*.42),e=vec3(cos(a),0.,sin(a));vec3 R=at(M,m);
 vec3 ax=-M[1],o=M*e;vec3 D0=normalize(mix(mix(ax,older(),S(0.,.8,l)),o,x_ray)+vec3(0.,1e-4,0.));D0=normalize(D0+o*.25*x_flare);
 float g=x_sag*l*.5;vec3 p=D0*(l-l*g)+dn*l*g*(1.-.35*x_ray);
 float k=(1.-exp(-l*2.2));p+=o*x_flare*.22*k;
 vec3 w1=vec3(cos(r.x*TAU),0.,sin(r.x*TAU)),w2=vec3(-w1.z,0.,w1.x);float wa=x_wavy*l*(.35+.65*l);
 float ph=l*(4.6+2.2*r.y)*x_kink-t_drift*(.55+.2*r.z)+r.w*TAU;p+=M*(w1*sin(ph)+w2*.8*cos(ph*.83+r.x*9.))*.075*wa;
 if(x_coil>.01){float q=l*TAU*(4.+3.*r.y)+r.w*TAU;p=mix(p,p*.55,x_coil)+(M*vec3(cos(q),0.,sin(q))*.034)*x_coil*S(0.,.25,l);}
 p.xy-=vec2(x_lagx,x_lagy)*l*(.35+.65*l)*mix(1.,.55,x_ray);p.xy-=vec2(x_tailx,x_taily)*l*l;
 p.xy+=uP*uNr*.22*l*l;if(uV>.0005)p.y+=uV*.03*sin(l*30.-uT*17.)*l;
 float hd=C(x_code+x_grasp);if(hd>.01){ // at work: they reach out with their tips turned up, never still, or close under the mouth like the fingers of a hand
  float gr=C(x_grasp-1.),u=l*PI,j=t_signal*TAU,in_=length(m.xz)*x_bell/len;vec3 busy=M*vec3(sin(j*.7+r.x*40.),.8*sin(j*1.1+r.y*50.),cos(j*.6+r.z*40.))*.05*S(.45,1.,l)*(1.-.6*gr);
  vec3 op=ax*(.92*l-.62*C(x_grasp)*l)+o*mix(.42,.85,C(x_grasp))*sin(l*1.7)-dn*.3*S(.5,1.05,l)*C(x_code),cl=ax*.86*sin(u*.74)+o*(.24*sin(u)-in_*S(.3,1.,l)*.9);
  p=mix(p,mix(op,cl,gr)+busy+M*(w1*sin(ph)+w2*cos(ph*.83))*.035*l,hd);p.xy-=vec2(x_lagx,x_lagy)*.35*l*l*hd;}
 vec3 e2=R+p*len;if(x_braid>.01){float th=a+l*6.-t_drift*.35,rd=.085+.03*sin(l*9.+a);vec3 q=at(M,vec3(0.,m.y,0.))+(ax*(1.-.4*l*x_sag)+dn*.4*l*x_sag)*l*len*.95;q+=M*vec3(cos(th),0.,sin(th))*mix(length(m.xz)*x_bell,rd,S(0.,.3,l));e2=mix(e2,q,C(x_braid));}
 if(x_shed>.01)e2+=(o*(.35+.5*r.y)-M[1]*(.1+.4*r.x)+vec3(.25*sin(r.w*40.),.2*sin(r.w*70.),0.)*l)*x_shed;if(x_pile>.01)e2=pile(e2,r.y);return e2;}
void main(){int q=gl_VertexID/6,k=gl_VertexID%6;float sg=float(q)+(k==2||k==4||k==5?1.:0.),sd=(k==1||k==2||k==4)?1.:-1.;uint id=uint(gl_InstanceID);
 vec4 r=vec4(h(id,1u),h(id,2u),h(id,3u),h(id,4u));float fi=float(id);bool big=gl_InstanceID==0;float a=(fi+.5+.3*(r.x-.5))/36.*TAU+turn();if(big)a=.6+turn();
 float N=x_threads;float on=C(N*36.-mod(fi*13.,36.));float len=x_len*x_bell*(.62+.75*r.y*r.y)*(big?1.75:1.);float l=pow(sg/40.,1.15),hd=C(x_code+x_grasp);len=mix(len,x_len*x_bell*(.88+.24*r.y),hd);
 if(on<.01||len<.02){gl_Position=vec4(3.,3.,0.,1.);return;}
 mat3 M=stand();vec3 dn=down();vec3 p=thread(M,a,.97,l,len,r,dn),p1=thread(M,a,.97,l+.012,len,r,dn);
 vec2 t=p1.xy-p.xy;t/=max(length(t),1e-5);float w=(big?.024:.0125)*(1.-.62*l)*(1.+1.1*S(.055,.012,l)*S(.0,.012,l));w=mix(w,.036*(1.-.55*l)*(1.+1.5*exp(-pow((l-.955)*20.,2.))),hd);float px=1.35/(uS*uSize);float cv=min(1.,w/px);w=max(w,px);
 p.xy+=vec2(-t.y,t.x)*w*sd;vT=vec2(sd,l*len/x_bell);vK=vec4(l,r.w,on*cv*S(1.,mix(.72,.985,hd),l),big?1.:hd);vL=(abs(x_wheel)>.0005?wheel(a,1.+.5*l)*(1.-.35*l):0.)+(abs(x_hit)>.0005?struck(p.xy):0.)+x_shed*.7;vK.z*=S(1.,.5,x_shed)*room(p.xy);gl_Position=proj(p);}`;

  const GLOW = BODY + String.raw`in vec2 vT;in vec4 vK;in float vL;out vec4 o;
void main(){float x=abs(vT.x),l=vK.x,b=vT.y;float body=S(1.,.35,x),core=S(.6,.0,x);
 vec3 c=mix(CYAN,mix(VIO,vec3(.86,.4,.9),.5),S(0.,.5,l)*(.5+.5*vK.y));float bead=.5+.5*sin(b*70.+vK.y*40.);
 float rn=runner(1.+l*2.);vec3 t=c*(.22+.2*core)*(.75+.35*bead)+mix(c,vec3(.8,1.,1.15),.25)*rn*(.4+.8*bead)*body*uW;
 t+=mix(c,vec3(1.,.8,.9),.6)*S(.06,.02,l)*.5*body;float al=(.62+.3*core+rn*.5)*body*(vK.w>.5?1.2:1.);t+=mix(vec3(.12,.45,1.5),vec3(.8,1.,1.3),vL*.4)*vL*(.4+.5*bead)*uW;if(x_code>.01){float q=pow(fract(b*1.6-t_signal*.7+vK.y*7.),7.);t+=vec3(.6,1.,1.1)*q*.5*x_code*uW;}
 float hd=C(x_code+x_grasp);if(hd>.01){float g=fract(l*1.5-t_signal*mix(.75,-.75,C(x_grasp-1.))+vK.y*3.),q=exp(-pow((g-.5)*8.,2.)),tip=S(.89,.95,l),on=.35+.65*S(-.2,.6,sin(t_signal*TAU*1.5+vK.y*25.));t+=(mix(CYAN,vec3(.85,1.,1.1),q*core)*q*1.5+mix(vec3(.1,.7,1.),vec3(1.),core*.6)*tip*on*1.8)*hd*uW;al+=(q*.5+tip*.5)*body*hd;}t*=body;o=vec4(max(mood(t),0.),al)*vK.z*mix(.5,1.,uW)*S(0.,.012,l)*C(uF);}`;

  const ARM = BODY + String.raw`out vec3 vN;out vec4 vK;
// An arm of the mouth: a ribbon with far more edge than middle, so the edge has to ruffle.
vec3 arm(mat3 M,float i,float l,float w,float len,vec3 dn){
 float a=(i+.5)/5.*TAU+turn()+.3;float c=squeeze(a,.5,.18+l*.4);vec3 e=vec3(cos(a),0.,sin(a));
 vec3 root=e*(.07+.03*sin(l*5.))-vec3(0.,x_thick*.11+.06,0.);root=at(M,root);vec3 o=M*e,ax=normalize(mix(-M[1],older(),S(0.,.8,l))+vec3(0.,1e-4,0.));
 float g=x_sag*l*.5;vec3 p=ax*(l-l*g)+dn*l*g+o*(.16*x_flare+.55*x_ray*S(0.,.7,l)-.08*c)*S(0.,.6,l);
 float ph=l*4.2-t_drift*.62+i*1.9;p+=M*vec3(sin(ph),0.,cos(ph*.9))*.085*l*x_wavy;
 p.xy-=(vec2(x_lagx,x_lagy)*.4+vec2(x_tailx,x_taily)*.5*l)*l*S(.1,.75,l);
 float tw=a+l*2.6*(1.+.4*sin(i*2.))+.5*sin(t_drift*.31+i);vec3 x=vec3(cos(tw),0.,sin(tw)),y=vec3(-sin(tw),0.,cos(tw));
 float wd=(.105*S(0.,.16,l)*(1.-.72*l)+.02)*x_frill,rf=w*w;float q=l*34.+i*2.+w*1.3-t_drift*.8;
 p+=M*(x*w*wd+y*wd*rf*(.62*sin(q)+.2*sin(q*2.3+1.+w*2.))+vec3(0.,1.,0.)*rf*wd*.4*cos(q*1.1));p=root+p*len;if(x_pile>.01)p=pile(p,.25+.6*fract(i*.37)+.1*w);return p;}
void main(){int q=gl_VertexID/6,k=gl_VertexID%6;ivec2 g=ivec2(q%8,q/8)+ivec2(k==1||k==2||k==4?1:0,k==2||k==4||k==5?1:0);float w=float(g.x)/4.-1.,l=float(g.y)/46.,i=float(gl_InstanceID);
 float len=x_arms*x_bell*(.72+.28*sin(i*2.4+1.));if(len<.02){gl_Position=vec4(3.,3.,0.,1.);return;}
 mat3 M=stand();vec3 dn=down();vec3 p=arm(M,i,l,w,len,dn),a=arm(M,i,l+.006,w,len,dn),b=arm(M,i,l,w+.06,len,dn);vec3 n=cross(a-p,b-p);vN=n/max(length(n),1e-8);vK=vec4(l,w,i,room(p.xy));gl_Position=proj(p);}`;

  const ORGAN = BODY + String.raw`out vec3 vN;out vec4 vK;
// What it carries inside: the stomach under the crown, and eight long pouches on the canals that swing after every beat.
vec3 organ(mat3 M,int i,float a,float v,vec3 dn,float b,vec3 m,vec3 q){float z=cos(v*PI),r=sin(v*PI);
 if(i==0){float k=r*(1.+.24*cos(a*4.)*S(.95,.3,v));vec3 p=vec3(cos(a)*k*.17,-x_thick*.115-.13+z*.15-.05*(1.-z),sin(a)*k*.17);p.xz*=1.-.25*S(.5,1.,v);return at(M,p*vec3(x_gut,S(0.,.5,x_gut),x_gut));}
 vec3 R=at(M,m);vec3 d=normalize(mix(-M[1],dn,.35*x_sag)+M*(q-m)*2.+vec3(0.,1e-4,0.));d.xy-=vec2(x_lagx,x_lagy)*.35;
 float up=.5-.5*z;vec3 o=M*vec3(cos(b),0.,sin(b)),t=M*vec3(-sin(b),0.,cos(b));float w=(.034+.022*up)*r*(1.+.12*sin(up*19.+a*2.))*x_pouch;return R+(d*up*.23+o*w*cos(a)*.8+t*w*sin(a))*x_bell*(.35+.65*x_pouch);}
void main(){int q=gl_VertexID/6,k=gl_VertexID%6;ivec2 g=ivec2(q%16,q/16)+ivec2(k==1||k==2||k==4?1:0,k==2||k==4||k==5?1:0);float a=float(g.x)/16.*TAU,v=clamp(float(g.y)/10.,.004,.996);
 if((gl_InstanceID==0?x_gut:x_pouch)<.02){gl_Position=vec4(3.,3.,0.,1.);return;}
 mat3 M=stand();vec3 dn=down();float b=(float(gl_InstanceID)-.5)/8.*TAU+turn();vec3 m=skin(b,.40,1.,.05),u=skin(b,.40,1.,.32);vec3 p=organ(M,gl_InstanceID,a,v,dn,b,m,u),pa=organ(M,gl_InstanceID,a+.05,v,dn,b,m,u),pv=organ(M,gl_InstanceID,a,v+.02*(v>.5?-1.:1.),dn,b,m,u);vec3 n=cross(pv-p,pa-p)*(v>.5?-1.:1.);vN=n/max(length(n),1e-9);
 vK=vec4(v,a,float(gl_InstanceID),1.);gl_Position=proj(p);}`;

  const FLESH = BODY + String.raw`in vec3 vN;in vec4 vK;out vec4 o;
void main(){vec3 n=vN/max(length(vN),1e-6);float nz=abs(n.z),aa=C(nz/(fwidth(nz)+1e-4));vec3 L=lamp();if(n.z<0.)discard;float wr=C(.4+.6*dot(n,L)),ed=pow(max(1.-nz,0.),2.),v=vK.x;bool gut=vK.z<.5;
 vec3 c=gut?mix(vec3(1.,.30,.34),vec3(1.,.62,.42),S(.9,.2,v)):mix(vec3(1.,.34,.46),vec3(.72,.24,.72),v);
 float gr=.75+.25*sin(vK.y*(gut?12.:6.)+v*23.)*sin(v*51.);float rn=runner(gut?.15:.5+.2*v);
 vec3 t=c*(.13+.55*wr*wr)*gr+c*ed*.32+vec3(1.,.93,.9)*pow(C(dot(n,normalize(L+vec3(0,0,1)))),50.)*.35+(c*.5+.25)*rn*1.3*nz*uW;
 float al=(.62+.2*ed)*(gut?.95:.85);float f=aa*S(0.,.12,v);o=vec4(max(mood(t),0.),al)*f*mix(.5,1.,uW)*C(uF);}`;

  const SMALL = BODY + String.raw`out vec3 vN;out vec4 vK;
// The little ones. Where each of them is: going round it, on a chain, hanging under the bell, or stacked like plates.
const float STALK=.1;
void place(int i,mat3 M,out vec3 c,out vec3 up,out float g,out float ph){float f=float(i),r=h(uint(i),21u),r2=h(uint(i),22u);
 float n=max(x_brood,1.),a=f/n*TAU+t_orbit*.55+.25*sin(t_drift*.21+f*2.);
 float grown=S(0.,1.,C(x_brood-f)); // they come out of the bell and go back into it
 vec3 c1=grown*vec3(cos(a)*x_reach*(1.+.12*r),.16*sin(a*2.+f)+.25*sin(a)+.12*sin(t_drift*.4+f*2.1),sin(a)*x_reach*.8),u1=normalize(vec3(-sin(a)*.8,.9,cos(a)*.5));
 float s2=.07+.68*f/n,g2=.29*mix(.6,1.1,S(0.,.45,s2))*x_small;vec3 st=stem(s2),tn=normalize(stem(s2+.03)-stem(s2-.03));float sd=mod(f,2.)*2.-1.;vec3 oo=vec3(sd,0.,.3*sin(f*2.4+t_drift*.12)),u2=-normalize(oo+vec3(0.,-.62,0.)+tn*.2),c2=st-u2*(.5*g2+STALK);
 vec3 c3=at(M,(i<2?vec3(f*.56-.28,-.46,.1):vec3(f*.29-.87,i==3?-.8:-.86,.2))+vec3(.02*sin(t_drift*.5+f*2.),.03*sin(t_drift*.7+f*1.7),0.)),u3=normalize(M[1]+.2*M*vec3(sin(t_drift*.5+f),0.,cos(t_drift*.4+f)));
 vec3 c4=at(M,vec3(.0,-.40-x_gap/max(x_bell,.3),.0)),u4=normalize(M[1]+.16*vec3(sin(t_drift*.8-f*.8),0.,cos(t_drift*.7-f*.7)));
 float w2=C(x_chain),w3=C(x_nest),w4=C(x_stack),w1=max(1.-w2-w3-w4,0.),sw=w1+w2+w3+w4;c=(c1*w1+c2*w2+c3*w3+c4*w4)/sw;up=(u1*w1+u2*w2+u3*w3+u4*w4)/sw;up=up/max(length(up),1e-3);
 g=(w1*(.24+.07*r)*x_small+w2*g2+w3*(.21+.03*r2)*x_small+(i<1?w4*.46*x_small:0.))/sw*grown;ph=t_beat*(1.)+(w1*r+w2*-s2*2.2+w3*r+w4*.5)/sw;}
void main(){if(x_brood<.02||float(gl_InstanceID)>=x_brood){gl_Position=vec4(3.,3.,0.,1.);return;}float ph,g;vec3 c,up;mat3 M=stand();int i=gl_InstanceID;place(i,M,c,up,g,ph);if(g<.004){gl_Position=vec4(3.,3.,0.,1.);return;}
 vec3 X=normalize(cross(up,vec3(.13,.2,1.))),Z=cross(X,up);float b0=beat(ph),fl=C(x_stack);
 if(gl_VertexID<1920){int q=gl_VertexID/6,k=gl_VertexID%6;ivec2 e=ivec2(q%40,q/40)+ivec2(k==1||k==2||k==4?1:0,k==2||k==4||k==5?1:0);float a=float(e.x)/40.*TAU,s=max(float(e.y)/8.,.01);
  float b=beat(ph-.12*s),A=mix(1.25+.5*b,1.05+.3*b,fl),L=1.35*(1.+fl*(.16*(sqrt(.5+.5*cos(a*8.)+.02)-.6)*s*s));vec3 u0=bend(vec3(0.),A,L*.5,s*L);u0=bend(u0,.6+.75*b*(1.-.3*fl)-fl*.5,L*.5,s*L-L*.5);u0.x*=1.+.05*cos(a*8.)*s;
  vec3 r3=vec3(cos(a),0.,sin(a));vec3 p=c+(X*r3.x+Z*r3.z)*u0.x*g+up*(u0.y+.5)*g;vN=(X*r3.x+Z*r3.z)*sin(u0.z)+up*cos(u0.z);vK=vec4(a,s,ph,0.);gl_Position=proj(p);return;}
 int id=(gl_VertexID-1920)/60,j=(gl_VertexID-1920)%60,q=j/6,k=j%6;float l=(float(q)+(k==2||k==4||k==5?1.:0.))/10.,sd=k==1||k==2||k==4?1.:-1.;bool gut=id==8;
 if(id==9){ // on a chain: the stalk that holds it to the stem
  if(x_chain<.02){gl_Position=vec4(3.,3.,0.,1.);return;}vec3 v=c+up*mix(.44*g,.5*g+STALK*.85,l);vec2 t=normalize(up.xy+vec2(1e-4,0.));v.xy+=vec2(-t.y,t.x)*sd*max(.024,1.3/(uS*uSize));vN=vec3(sd,0.,C(x_chain));vK=vec4(1.,l,ph,2.);gl_Position=proj(v);return;}float a=(float(id)+.5)/8.*TAU;
 float ln_=(gut?.75:(1.3+.6*h(uint(id+i*9),3u)))*(1.-.62*fl)*(1.-.45*C(x_nest));vec3 rr=X*cos(a)+Z*sin(a),p,p1,dn=down();
 for(int z=0;z<2;z++){float m=l+float(z)*.03,b=beat(ph-.12-m*.4);vec3 u0=bend(vec3(0.),mix(1.25+.5*b,1.05+.3*b,fl),.675,2.);u0=bend(u0,.6+.75*b*(1.-.3*fl)-fl*.5,.675,2.);vec3 v=c+(gut?up*.32*g:rr*u0.x*g*(1.+.12*m)+up*(u0.y+.5)*g)+(mix(-up,dn,m*.45))*m*ln_*g+(X*sin(m*5.-t_drift*.9+a*3.)+Z*cos(m*4.-t_drift*.7+a))*.13*m*g;v.xy-=vec2(x_lagx,x_lagy)*m*g*1.2;if(z==0)p=v;else p1=v;}
 vec2 t=p1.xy-p.xy;t/=max(length(t),1e-5);float px=1.3/(uS*uSize),w=(gut?.17*sin(PI*min(l*.95+.05,1.)):.032*(1.-.6*l))*g;float cv=min(1.,w/px);w=max(w,px);p.xy+=vec2(-t.y,t.x)*sd*w;
 vN=vec3(sd,0.,cv);vK=vec4(gut?1.:0.,l,ph,1.);gl_Position=proj(p);}`;

  const POLYP = BODY + String.raw`in vec3 vN;in vec4 vK;out vec4 o;
void main(){vec3 L=lamp(),t;float al;float s=vK.y,p=fract(vK.z+.1)*3.6-.25;
 if(vK.w<.5){vec3 n=vN/max(length(vN),1e-6);float nz=abs(n.z),aa=C(nz/(fwidth(nz)+1e-4)),ed=pow(max(1.-nz,0.),2.4),wr=.45+.55*dot(n,L);vec3 c=mix(mix(VIO,CYAN,S(.1,.9,s)),mix(ROSE,vec3(1.,.6,.3),s),C(x_nest));float m=1.-exp(-.09/max(nz,.1)*2.);float ua=vK.x/TAU*8.,can=S(.09+fwidth(ua),.03,abs(fract(ua)-.5))*S(.1,.3,s)*C(1.4-fwidth(ua)*2.);float ring=S(.05+fwidth(s),.0,abs(s-.95)),rn=exp(-pow((s-p)*2.6,2.))*x_run;
  t=c*(m*(.12+.5*wr*wr)+ed*(.22+.5*wr)+can*.22+ring*.35)+mix(c,vec3(.8,1.,1.15),.25)*rn*(.25+.7*can)*uW+vec3(.9,.97,1.)*pow(C(dot(n*(n.z<0.?-1.:1.),normalize(L+vec3(0,0,1)))),40.)*.5;al=(m*1.+ed*.95+can*.25+ring*.4+rn*(.2+.6*can));t*=aa*(n.z>0.?1.:.6);al*=aa*(n.z>0.?1.:.6);}
 else{float x=abs(vN.x),b=S(1.,.3,x),gut=vK.x;vec3 c=mix(mix(CYAN,VIO,s*.8),mix(ROSE,vec3(1.,.6,.45),.35),max(gut,C(x_nest)*.7));if(vK.w>1.5)c=mix(VIO,CYAN,.5);float rn=exp(-pow((mix(1.,.2,gut)+s*2.-p)*2.,2.))*x_run;t=(c*(.28+.3*gut)+mix(c,vec3(1.),.2)*rn*.8*uW)*b;al=b*mix(min(.65+rn*.4,1.),.85,gut);float f=vN.z*mix(S(1.,.5,s),1.,gut);t*=f;al*=f;}
 o=vec4(max(mood(t),0.),al)*mix(.5,1.,uW)*C(uF);}`;

  const STEM = BODY + String.raw`out vec2 vT;out vec4 vK;
void main(){int q=gl_VertexID/6,k=gl_VertexID%6;float l=(float(q)+(k==2||k==4||k==5?1.:0.))/48.,sd=(k==1||k==2||k==4)?1.:-1.;int i=gl_InstanceID;float ch=C(x_chain);if(ch<.02&&(i!=1||max(x_stalk,x_stack)<.02)){gl_Position=vec4(3.,3.,0.,1.);return;}
 vec3 p,p1;float w,big=0.;
 if(i==0){p=stem(l*1.02-.02);p1=stem(l*1.02);w=.036*(1.-.5*l);}
 else if(i==1){vec3 a=stem(-.02);float y=l*l;p=a+vec3(0.,.23*(1.-y)-.02,0.);p1=p-vec3(0.,.01,0.);w=max(.088*sqrt(max(1.-pow(1.-min(y*2.6,1.),2.),0.))*(1.-.62*S(.38,1.,y)),.001);big=2.;}
 else{float f=float(i-2),s=.70+.33*f/21.;vec3 a=stem(s);float ln_=(.2+.4*h(uint(i),5u))*S(.66,.8,s);vec3 d=down();for(int z=0;z<2;z++){float u_=z==0?l:l+.02;vec3 v=a+d*u_*ln_+vec3(sin(u_*7.-t_drift*.9+f)*.05,0.,cos(u_*6.-t_drift*.7+f*2.)*.05)*u_;v.xy-=vec2(x_lagx,x_lagy)*u_*.35;if(z==0)p=v;else p1=v;}w=.0085*(1.-.4*l);big=1.;}
 if(i==1&&ch<.02){mat3 M=stand();vec3 a=at(M,vec3(0.,-.035,0.)),b=vec3(toBody(vec2(0.,-1.2)),0.);float sk=C(x_stack);a=mix(a,at(M,vec3(0.,-.2,0.)),sk);b=mix(b,at(M,vec3(0.,-.4-x_gap/max(x_bell,.3),0.))+M[1]*.23*x_small,sk);p=mix(a,b,l);p1=mix(a,b,l+.02);p.x+=.03*sin(l*4.+t_drift*.4)*sin(l*PI);p1.x+=.03*sin((l+.02)*4.+t_drift*.4)*sin(l*PI);w=mix(.042,.03,sk)*(1.+2.2*pow(abs(l-.5)*2.,4.)+.05*sin(l*60.));ch=C(x_stalk+x_stack);big=3.;}
 vec2 t=p1.xy-p.xy;t/=max(length(t),1e-5);float px=1.3/(uS*uSize),cv=min(1.,w/px);w=max(w,px);p.xy+=vec2(-t.y,t.x)*w*sd;vT=vec2(sd,l);vK=vec4(big,cv*ch*(big>2.5?1.:room(p.xy)),float(i),0.);gl_Position=proj(p);}`;

  const CORD = BODY + String.raw`in vec2 vT;in vec4 vK;out vec4 o;
void main(){float x=abs(vT.x),l=vT.y,b=S(1.,.4,x);float k=vK.x;float rn=exp(-pow((l-fract(t_beat*.5)*1.6+.3)*5.,2.))*x_run;vec3 c=k>2.5?mix(VIO,CYAN,.35):k>1.5?mix(ROSE,vec3(1.,.7,.5),.4):k>.5?mix(VIO,ROSE,.35):mix(VIO,CYAN,.6);
 float dots=k>.5&&k<1.5?S(.35,.1,abs(fract(l*7.)-.5)):0.;float ed=k>1.5?pow(x,3.)*.5:0.;vec3 t=c*(.3+.35*dots+ed+rn*(k>.5?1.3:.7)*uW)*b+(k>1.5&&k<2.5?vec3(1.)*S(.22,.0,length(vec2(vT.x+.35,(l-.3)*2.)))*.5:vec3(0.));float al=(k>1.5?.55:k>.5?.5:.95)*b+dots*.2;if(k>2.5){t*=.55+1.*pow(x,2.)+.25*S(.5,1.,sin(vT.x*9.));al*=.6+.5*x*x;}float f=k>.5&&k<1.5?S(1.,.7,l):1.;o=vec4(max(mood(t),0.),al)*vK.y*f*mix(.5,1.,uW)*C(uF);}`;

  const WATER = BODY + String.raw`out vec4 vC;out float vS;
// What the water shows: snow drifting past, and the ring each beat leaves behind, rolling as it sinks.
void main(){uint id=uint(gl_VertexID);int cls=gl_VertexID%20,nth=gl_VertexID/20;float a=h(id,1u),b=h(id,2u),c=h(id,3u),d=h(id,4u);vec3 p;float al;vec3 col=uCol;mat3 M=stand();float sz=1.;
 if(cls>12&&x_spark<=.01){gl_Position=vec4(3.,3.,0.,1.);gl_PointSize=1.;return;}
 if(cls==0){float f=fract(b-uT*.012*(.5+d));p=vec3((a-.5)*2.7+.08*sin(uT*.3+c*30.),1.45-2.7*f,(c-.5)*1.6);p.xy-=vec2(x_lagx,x_lagy)*.2*(c-.5);float r=length(p.xy/vec2(1.3,1.4));al=S(1.,.7,r)*sin(f*PI)*(.10+.22*S(.7,1.,sin(uT*(.5+d)+d*40.)))*x_snow;col=mix(CYAN,vec3(1.),.5);sz=.7+.8*d;}
 else if(cls<13){if(x_wake<.002){gl_Position=vec4(3.,3.,0.,1.);gl_PointSize=1.;return;}int k=cls%2;float ag=fract((t_beat-.16-float(k))*.5);float n=fract(a*7.7+b);float R=mix(.44,.80,sqrt(ag))*x_span*.72,r=(.035+.085*ag)*(.55+.45*d),th=b*TAU,q=c*TAU-ag*13.*(1.2-d*.6);vec3 e=vec3(cos(th),0.,sin(th));vec3 l=e*(R+r*cos(q))+vec3(0.,-x_span*.62-.75*ag-r*sin(q),0.);p=at(M,l*(1.));p-=(M[1])*.0;p.xy-=vec2(x_lagx,x_lagy)*ag*.6;al=S(0.,.05,ag)*S(.8,.12,ag)*x_wake*.42*(.35+.65*a);col=mix(CYAN,vec3(.8,.95,1.1),.45);sz=.75;}
 else if(x_spark>.01){ // sparks thrown off: from the margin outward, falling behind it
  float t0=fract(a+t_drift*.21),th=b*TAU;vec3 m=at(M,skin(th,.98,.5,0.));vec3 v=normalize(M*vec3(cos(th),.25-.8*c,sin(th))+vec3(0.,1e-3,0.));p=m+v*(1.-exp(-t0*3.))*(.25+.55*d)*x_burst+vec3(.03*sin(t0*9.+a*50.),-.14*t0*t0,0.);al=1.5*x_spark*S(0.,.06,t0)*pow(1.-t0,1.6)*(.4+.6*sin(t_drift*3.+a*90.));col=mix(hue(a*.35+.5+x_warm*.35),vec3(1.),.35);sz=1.3+1.3*step(.85,d);}
 if(al<.004){gl_Position=vec4(3.,3.,0.,1.);gl_PointSize=1.;return;}
 al*=room(p.xy);vC=vec4(mood(col)*al*mix(.2,1.,uW)*uF,al*.5*uF);gl_Position=proj(p);gl_PointSize=max(1.6,uS*uSize*.017*sz);}`;

  const MOTE = BODY + String.raw`in vec4 vC;out vec4 o;void main(){vec2 q=gl_PointCoord*2.-1.;o=vC*S(1.,.1,dot(q,q));}`;

  const FRILL = BODY + String.raw`in vec3 vN;in vec4 vK;out vec4 o;
void main(){vec3 n=vN/max(length(vN),1e-6);float nz=abs(n.z),aa=C(nz/(fwidth(nz)+1e-4)),l=vK.x,w=abs(vK.y);vec3 L=lamp();float wr=.5+.5*abs(dot(n,L));float ed=pow(max(1.-nz,0.),2.);
 vec3 c=mix(mix(ROSE,vec3(1.,.72,.62),.45),VIO,S(.2,1.,l));float th=1.-exp(-(.14+.1*(1.-w))/max(nz,.12)*1.4);
 float rim=S(1.,1.-1.6*fwidth(vK.y)-.05,w);rim=1.-rim;float rn=runner(.7+l*1.7);
 vec3 t=c*(th*(.5*wr+.1)+ed*.24+rim*.32)+mix(c,vec3(1.,.95,1.),.5)*rn*(.25+.6*rim)*uW;float al=th*.8+ed*.4+rim*.4;
 float f=S(1.,.8,l)*S(0.,.05,l)*aa*vK.w;o=vec4(max(mood(t),0.),al)*f*mix(.55,1.,uW)*C(uF);}`;

  const hold = (t, start, up, down, end) => smooth(start, up, t) * (1 - smooth(down, end, t)); // up, stay, and down again
  const step = (t, every) => Math.floor(t / every);
  // Never the same beat twice: three slow waves that do not fit each other.
  const uneven = (t, size = 1) => size * (0.5 * wave(t, 0.071) + 0.32 * wave(t, 0.113, 0.3) + 0.18 * wave(t, 0.029, 0.6));

  // The skins it can take on.
  const SAUCER = { crown: 0.7, wall: 0.1, lip: -0.25 };
  const DISC = { crown: 0.28, wall: -0.02, lip: -0.3 };
  const TUBE = { crown: 1.5, wall: 0.1, lip: -0.06, span: 1.42 };
  const BUD = { crown: 1.42, wall: 1.3, lip: 0.42 };
  const BARE = { threads: 0, arms: 0, gut: 0, pouch: 0 };
  const COLONY = { ...BARE, chain: 1, reach: 0.3, bell: 0.03, wake: 0, comb: 0 };
  const BED = -0.45; // how low it is when it lies on the ground

  // What every stage has: the threads and the arms are dragged by the water, and they still hang from where the body was.
  const inWater = (fn) => (t, b) => {
    const s = fn(t, b);
    const vx = clamp(b.vx, -4, 4);
    const vy = clamp(b.vy, -5, 5);
    return { ...s, follow: s.lean || 0, followt: s.tip === undefined ? 0.1 : s.tip, lagx: (s.lagx || 0) + vx * 0.2, lagy: (s.lagy || 0) + vy * 0.16, tailx: (s.tailx || 0) + vx * 0.16, taily: (s.taily || 0) + vy * 0.12 };
  };

  // It swims over to that side: the crown goes first, the threads are left behind, and the light runs down the near side.
  const LOOKS = { "0,1": [0, -0.35], "1,1": [0.72, 0.1], "1,0": [1.32, 0.3], "1,-1": [2.05, 0.5], "0,-1": [0, 2.5] };
  const look = (x, y, t, b) => {
    const side = Math.sign(x);
    const [lean, tip] = LOOKS[Math.abs(side) + "," + Math.sign(y)];
    const up = x === 0 && y > 0;
    const first = 1 + 0.4 * (1 - smooth(0.08, 0.32, t)); // it goes there at once, and then settles
    return inWater(() => ({ lean: side * lean * first, tip: tip * (y < 0 ? 1 + (first - 1) * 0.5 : 1) + 0.03 * wave(t, 0.19), sag: 0.62, asx: 0.22 * side * (1 + 4 * (first - 1)), beat: 0.34, amp: 0.7, run: 1.5, len: up ? 1.5 : 1.15, ...(up ? { crown: 1.46, wall: 0.06, span: 1.72, hang: 1.75, braid: 0.62, flare: 0, amp: 0.4 } : {}), y: up ? 0.12 : 0, spin: 0.1 }))(t, b);
  };

  // Which way it is going. Before it ever went anywhere, and standing still, it takes the right.
  const way = (t, b) => b.facing + (1 - Math.abs(b.facing)) * (1 - b.going) * smooth(0.25, 0.7, t);
  // One beat to every stretch of the road, however fast it goes; standing still it beats slowly.
  const stroke = (b, least, most) => clamp(0.65 * b.speed, least, most);

  const plain = {
    // It hangs in the water and beats when it needs to, never quite evenly. The light runs down it first.
    idle: (t) => ({ beat: 0.3 + 0.1 * uneven(t) + 1.1 * (1 - smooth(0.1, 0.9, t)), amp: 0.56 + 0.22 * uneven(t + 7), lean: 0.1 * wave(t, 0.047), tip: 0.12 + 0.08 * wave(t, 0.061, 0.2), y: 0.03 * wave(t, 0.09), comb: 0.22 + 0.15 * wave(t, 0.05), spin: 0.22 }),
    // It closes to a clear egg and becomes a comb jelly: eight rows break the light, and it turns so that all are seen.
    flourish: (t) => { const k = hold(t, 0.1, 1.5, 4.5, 5.9); return { crown: 1.15 + 0.12 * k, wall: 0.42 + 0.88 * k, lip: -0.15 + 0.6 * k, span: 1.32 + 0.6 * k, lobe: 0.05 * k, oval: 0.12 * k, comb: 0.25 + 1.75 * k, shine: 0.35 + 0.75 * k, spin: 0.25 + 1.5 * k, threads: 1 - 0.94 * k, len: 1.3 + 0.2 * k, arms: 0.95 - 0.85 * k, pouch: 1 - k, amp: 1 - 0.95 * k, run: 1 - k, lean: 0.35 * wave(t, 0.17) * k, tip: 0.1 + 0.3 * k * wave(t, 0.14, 0.1), wake: 1 - k, puff: 1 - 0.6 * k, lap: 1 - 0.7 * k, wander: 0 }; },
    // It fishes: every thread is held straight out in a wheel, and the wheel turns slowly over the room.
    survey: (t) => { const k = hold(t, 0, 1.6, 5.5, 6.5); return { ray: 0.92 * k, flare: 0.3 + 0.2 * k, sag: 0.35 - 0.25 * k, wavy: 1 - 0.55 * k, len: 1.3 - 0.42 * k, crown: 1.15 - 0.3 * k, wall: 0.42 - 0.2 * k, amp: 1 - 0.8 * k, tip: 0.1 + 0.32 * k, lean: 0.34 * wave(t, 0.16) * k, spin: 0.25 + 0.9 * k, y: 0.12 * k, arms: 0.95 - 0.35 * k, run: 1 + k, beat: 0.42, wander: 0, track: 0.1 }; },
    // It lets go: the bell goes wide and flat, the threads draw up into curls, and it sinks a little.
    settle: (t) => { const k = hold(t, 0, 2, 5.6, 7); return { ...mixTo(SAUCER, k), span: 1.32 + 0.12 * k, coil: k, len: 1.3 - 0.35 * k, wavy: 1 - 0.5 * k, frill: 1 + 0.35 * k, arms: 0.95 - 0.35 * k, beat: 0.3 - 0.14 * k, amp: 1 - 0.55 * k, y: -0.16 * k, tip: 0.1 + 0.12 * k, light: 1 - 0.12 * k, lean: 0.06 * wave(t, 0.08), wander: 0.2 }; },
    // It glides with the bell flat and the threads held out stiff, like a thing that flies.
    roam: (t, b) => ({ ...SAUCER, crown: 0.85, span: 1.4, lean: way(t, b) * (0.5 + 0.08 * wave(t, 0.21)), tip: 0.38, ray: 0.62, flare: 0.5, sag: 0.1, wavy: 0.35, len: 0.95, arms: 0.5, amp: 0.22, beat: stroke(b, 0.3, 0.9), spin: 0.7, run: 1.7, y: 0.1 + 0.06 * wave(t, 0.23), track: 0, wander: 0 }),

    // The threads wind into one cord under a closed lantern, and light climbs the cord into it.
    think: (t) => ({ think: 0.8, crown: 1.35, wall: 0.95, lip: 0.25, braid: 1, rev: 1, run: 2.1, beat: 0.4, amp: 0.12, len: 1.45, arms: 0.2, frill: 0.5, pouch: 0.5, gut: 1.25, spin: 0.9, drift: 1.6, comb: 0.1, wake: 0, y: 0.14 + 0.03 * wave(t, 0.13), lean: 0.05 * wave(t, 0.1), tip: 0.05, milk: 1.3, track: 0, wander: 0.2 }),
    // One: beads of light run down its tentacles to the tips, and the tips are never still.
    "work-1": (t) => ({ code: 1, signal: 1.1, beat: 0.62, amp: 0.55, run: 0.5, crown: 1.1, wall: 0.16, span: 1.3, bell: 0.84, hang: 1.9, tip: 0.3, lean: 0.12 * wave(t, 0.155), spin: 0.5, arms: 0.6, threads: 0.34, len: 1.3, comb: 0, y: 0.12, track: 0.1, wander: 0.1 }),
    // Two: a second bell has grown on the same stem, and the two of them beat in turn.
    "work-2": (t) => ({ stack: 1, brood: 1, gap: 1.3, small: 1.3, size: 1.06, bell: 0.66, crown: 1.1, wall: 0.24, span: 1.36, len: 0.3, threads: 0.6, flare: 0.5, arms: 0, pouch: 0.6, gut: 0.9, beat: 0.8, amp: 0.8, hang: 1.7, y: 0.3, tip: 0.12, lean: 0.12 * wave(t, 0.17), spin: 0.8, comb: 0, wake: 0, track: 0, wander: 0.1 }),
    // Three and more: a whole colony on one stem, every bell of it at work.
    "work-3": (t) => ({ ...COLONY, brood: 8, beat: 1.15, run: 1.8, arc: 0.5 + 0.06 * wave(t, 0.2), drift: 2.2, y: 0.04 + 0.03 * wave(t, 0.31), size: 1.06, track: 0, wander: 0 }),
    // Little ones are loose and swim round it.
    juggle: (t) => ({ brood: 3, reach: 1.0, bell: 0.74, small: 1.1, orbit: 1.5, len: 1, beat: 0.5, tip: 0.3, y: 0.05, lean: 0.12 * wave(t, 0.2), track: 0, wander: 0.2 }),
    "juggle-2": (t) => ({ brood: 9, reach: 1.12, bell: 0.55, small: 0.86, orbit: 2.4, len: 0.8, beat: 0.9, run: 1.6, tip: 0.5, y: 0.08, lean: 0.2 * wave(t, 0.3), spin: 1.2, spark: 0.35, track: 0, wander: 0 }),

    // One side has given way: the bell is folded in, the colour has gone to blood, and the light only stutters.
    error: (t) => { const s = 0.5 + 0.5 * Math.sign(Math.sin(t * 9.1) + Math.sin(t * 5.3) + 0.5); return { alarm: 1, asx: 0.62 + 0.08 * wave(t, 1.9), asy: -0.3, crown: 1.1, wall: 0.2, lip: -0.9, fold: 0.7, amp: 0.3, beat: 0.9 + 0.7 * wave(t, 0.7), run: 0.5 + 1.2 * s, light: 0.62 + 0.3 * s, lean: 0.62, tip: -0.22, len: 1.05, kink: 2.4, wavy: 1.9, flare: 0.1, sag: 0.8, y: -0.18, comb: 0, spin: 0.03, x: 0.02 * wave(t, 6.1) * beat(t, 0.9), wake: 0, track: 0.1, wander: 0 }; },
    // Done: it turns its face to you and opens like a flower, and light bursts out along every row.
    attention: (t) => { const k = ease(t, 1.1); return { ...mixTo(DISC, k), tip: 0.1 + 1.4 * k, hang: 1 - k, petal: 0.32 * k, span: 1.32 - 0.22 * k, y: 0.05 * k, ray: k, flare: 0.3, sag: 0.35 - 0.3 * k, len: 1.3 - 0.75 * k, amp: 0.45, beat: 0.62, comb: 1.5 * k, shine: 1.2, run: 1.5, spark: 1.2 * k, warm: 1, spin: 0.35, wavy: 1, size: 0.97 + 0.04 * beat(t, 1 / 0.62), wake: 0, wander: 0, track: 0.2 }; },
    // It calls: its rim beats like a signal, twice and a rest, and a soft wheel of light goes round over deep folds.
    notification: (t) => { const u = t % 2.4; const k = hump(u, 0, 0.18, 0.7) + hump(u, 0.7, 0.88, 1.7); return { ...DISC, crown: 0.72 - 0.22 * k, wall: 0.34 - 0.28 * k, lip: -0.1 - 0.7 * k, span: 1.3, fold: 0.1, petal: 0.12, sign: 1 + k, wheel: 0.16 + 0.62 * k, pin: 1.0, milk: 1.2, tip: 1.05, lean: 0.16 * wave(t, 1 / 2.4), hang: 0.12, flare: 0.75, ray: 0.92, sag: 0.15, len: 0.72, y: 0.12 + 0.09 * k, size: 0.96 + 0.06 * k, amp: 0.12, beat: 1 / 1.2, run: 0.15, comb: 0, spin: 0.1, wake: 0, track: 0.8, wander: 0 }; },
    // Its arms reach out wide into what drifts there, close on it like a hand, and carry it up under the netted bell.
    sweep: (t) => { const u = t % 4.4; const k = hold(u, 0.9, 1.9, 3.1, 4.3); return { ...BARE, gut: 0.7 + 0.35 * k, span: 1.5 - 0.1 * k, crown: 1.0 + 0.15 * k, wall: 0.1 + 0.4 * k, lip: -0.3 + 0.5 * k, thick: 0.3, net: 1, milk: 1.3, puff: 1.6, lap: 0.6, bell: 0.76, amp: 0, wake: 0, comb: 0, threads: 0.4, len: 0.98 + 0.24 * k, grasp: 1 + k, signal: 0.8, spark: 1.4 * (1 - k), burst: -0.75, run: 1.4 * k, beat: 0.8, tip: 0.1, lean: 0.18 * wave(t, 1 / 4.4), hang: 1.7, y: 0.22 - 0.04 * k, spin: 0.35, snow: 2.2, track: 0, wander: 0 }; },
    // It broods: five young, warm as its own inside, float under a tall bell, and it swims heavily for them.
    carry: (t) => ({ nest: 1, brood: 5, reach: 0.3, crown: 1.38, wall: 0.36, lip: -0.1, span: 1.7, thick: 0.75, milk: 0.6, threads: 0.55, flare: 0.5, len: 0.62, arms: 0, pouch: 0, gut: 0.55, beat: 0.42, amp: 0.3, run: 0.6, comb: 0, tip: -0.12, lean: 0.07 * wave(t, 0.21), y: -0.1, hang: 0.7, spin: 0.35, light: 1.05, track: 0.1, wander: 0.2 }),

    // The margin rolls back as far as it goes, stays there, and folds down with a shiver.
    yawn: (t) => { const k = hold(t, 0.1, 1.25, 1.75, 2.7); const s = hump(t, 2, 2.3, 2.9); return { crown: 1.15 - 0.25 * k, wall: 0.42 - 1.15 * k, lip: -0.15 - 1.5 * k, span: 1.32 + 0.16 * k, amp: 0.1, tight: 0.35 * s, x: 0.012 * wave(t, 9) * s, len: 1.3 + 0.2 * k, flare: 0.3 + 0.5 * k, tip: 0.1 - 0.5 * k, y: 0.08 * k, light: 1 - 0.25 * ease(t, 2.8), run: 0.3, beat: 0.15, lean: -0.1 * k, comb: 0, track: 0, wander: 0 }; },
    // Half shut, it tips over a little at a time, and rights itself with one weak beat.
    doze: (t) => { const u = (t % 6) / 6; const tip = smooth(0.1, 0.78, u) * (1 - smooth(0.82, 0.95, u)); return { crown: 1.05, wall: 0.5, lip: -0.7, span: 1.36, amp: 0, tight: 0.4 * hump(u, 0.78, 0.84, 1), lean: 0.6 * tip, y: -0.52 - 0.05 * tip, len: 0.62, arms: 0.45, flare: 1.7, ray: 0.35, sag: 0.3, wavy: 1.2, light: 0.66, run: 0.5 * hump(u, 0.7, 0.8, 0.98), beat: 0.17, drift: 0.5, spin: 0.08, comb: 0, wake: 0, rate: 0.8, track: 0.05, wander: 0 }; },
    // It gives way softly: it sinks, the bell folds down over its own arms, and then it rolls onto its back.
    collapse: (t) => { const k = ease(t, 0.5); const r = smooth(0.5, 1.05, t); const heap = { crown: 1.15 - 0.2 * k, wall: 0.42 + 0.1 * k, lip: -0.15 - 0.75 * k, span: 1.32 - 0.26 * k, fold: 0.85 * k, tip: 0.1 + 0.25 * k, threads: 1 - 0.5 * k, hang: 1 - 0.7 * k, arms: 0.95, frill: 1 + 0.15 * k, len: 1.3 - 0.6 * k, flare: 0.3 + 0.3 * k, sag: 0.35 + 0.3 * k, wavy: 1 + 0.6 * k, lean: 0.16 * k, ray: 0.15 * k, comb: 0.2 * (1 - k), coil: 0, drift: 1 - 0.4 * k, spin: 0.25 - 0.2 * k, wake: 0, track: 0, wander: 0 }; const end = SLEEP(1); return { ...Object.fromEntries(Object.keys(heap).map((key) => [key, heap[key] + ((key in end ? end[key] : 0) - heap[key]) * r])), y: -0.6 * k + 0.2 * smooth(0.5, 0.8, t) + (BED + 0.4) * smooth(0.75, 1.15, t), pile: k * (1 - r), light: 0.95 - 0.3 * ease(t, 1.2), run: 0.6 * (1 - k), rate: 1, amp: 0.4 * (1 - k) }; },
    // It lies on its back on the ground like a dish, arms up, and once in a long while it breathes.
    sleep: (t) => ({ ...SLEEP(1), light: 0.58 + 0.07 * wave(t, 0.085), amp: 0.2, beat: 0.11, run: 0.4, rate: 0.75, lean: 0.03 * wave(t, 0.05) }),
    // Light climbs from the last end of the threads, the body turns over after it, and the first beat shakes it out.
    wake: (t) => { const k = ease(Math.max(0, t - 0.15), 0.9); return { ...SLEEP(1 - k), light: 0.6 + 0.5 * ease(t, 0.5), rev: 1 - smooth(0.8, 1.1, t), run: 2, beat: 0.9, amp: 0.3, tight: 0.75 * hump(t, 0.75, 0.98, 1.5), fold: 0.7 * hump(t, 0.7, 1, 1.5), lean: -0.45 * hump(t, 0.15, 0.6, 1.2), y: BED * (1 - k) + 0.14 * hump(t, 0.85, 1.15, 1.7), track: 0.3, wander: 0 }; },

    // Held by the crown: it is drawn out long, and all that hangs from it swings after the hand.
    drag: (t, b) => ({ crown: 1.25, wall: 0.12, lip: 0.25, span: 1.62, pull: 1, thick: 0.8, fold: 1.1, amp: 0.05, beat: 0.6, lean: clamp(b.vx * 0.07, -0.25, 0.25), tip: 0.02, y: 0.22, hang: 1, len: 1.35, flare: -0.1, sag: 0.8, wavy: 0.6, run: 0.5, lagx: b.vx * 0.05, tailx: b.vx * 0.06, comb: 0.3, wake: 0, track: 0, wander: 0, ground: 0 }),
    "poke-left": (t) => touched(-1, t),
    "poke-right": (t) => touched(1, t),
    // It shuts to a tube and throws its threads away, still burning, for you to chase. They burn out, and new ones grow.
    annoyed: (t) => { const k = 1 - smooth(1.65, 2.2, t); const go = 1.3 * smooth(0.32, 1.3, t) * (1 - smooth(1.45, 1.5, t)); const grown = smooth(1.65, 2.15, t); return { ...mixTo({ ...TUBE, span: 1.62 }, ease(t, 0.16) * k), tight: 0.3 * hump(t, 0.1, 0.26, 0.9) + 0.14 * k, shed: go, threads: 1, wheel: 1.6 * k * smooth(0, 0.2, t), pin: 3.4, amp: 0, run: 0, comb: 0, arms: 0.95 - 0.5 * k, y: 0.22 * hump(t, 0.28, 0.6, 2), lean: 0.05 * wave(t, 7) * k, len: 0.9 * (1 - smooth(1, 1.2, t)) + 1.3 * grown, size: 1 + 0.05 * k, spin: 2 * k, spark: 0.9 * hump(t, 0.3, 0.6, 1.6), wake: 1.6, track: 0.6, wander: 0 }; },
    // It draws in its stomach and arms, turns itself inside out like a glove, and back again.
    double: (t) => { const k = hold(t, 0.08, 0.5, 0.85, 1.35); const bare = 1 - hold(t, 0, 0.22, 1.1, 1.5); return { crown: 1.15 - 2.0 * k, wall: 0.42 - 0.75 * k, lip: -0.15 - 0.25 * k, tight: 0.5 * hump(t, 0, 0.07, 0.25) + 0.45 * hump(t, 1.2, 1.4, 1.85), y: 0.1 * hump(t, 0, 0.4, 1.4) - 0.25 * k, hang: 1 - 2.1 * k, arms: 0.95 * bare, gut: bare, pouch: bare, ray: 0.55 * k, len: 1.3 - 0.35 * k, flare: 0.3 + 0.6 * k, amp: 0, comb: 1.3 * k, shine: 1.5, spin: 0.25 + 3 * k, spark: 1.1 * hump(t, 0.2, 0.55, 1.6), warm: 1, run: 1.4, beat: 0.8, wander: 0 }; },

    // It leans that way and swims, one beat to every stretch of the road.
    walk: (t, b) => ({ lean: way(t, b) * clamp(0.5 + 0.17 * b.speed, 0.5, 0.95), tip: 0.3, beat: stroke(b, 0.32, 1.4), amp: 0.85, sag: 0.45, len: 1.25, flare: 0.2, run: 1.3, wake: 1.5, y: 0.02, crown: 0.98, wall: 0.24, span: 1.36, spin: 0.15, track: 0, wander: 0 }),
    // A tube, flat out: hard short jets, every thread drawn straight behind it.
    run: (t, b) => ({ ...TUBE, span: 1.5, lean: way(t, b) * 1.5, tip: 0.06 + 0.5 * (1 - Math.abs(way(t, b))), beat: stroke(b, 1.1, 2.4), amp: 0.42, bell: 0.92, hang: 1.25, sag: 0.02, wavy: 0.3, flare: -0.1, len: 1.05, arms: 0.8, frill: 0.55, run: 1.9, wake: 2.2, spark: 0.75, comb: 0.8, shine: 2, spin: 0.9, track: 0, wander: 0 }),
    // One great squeeze, and it shoots up like a seed with its threads shut behind it. Down again, it hangs as it does at rest.
    jump: (t, b) => { const rise = b.vy / (b.speed + 0.5); const up = smooth(0, 0.75, rise); const open = smooth(0.1, 0.6, -rise) * smooth(0.12, 0.4, t); const top = (1 - up) * (1 - open); const landed = Math.max(smooth(0.5, 0.8, t), (1 - b.going) * smooth(0.3, 0.7, t)); return { ...toRest({ crown: 1.42 - 0.4 * open, wall: 0.8 + 0.42 * top - 0.42 * open, lip: 0.1 + 0.2 * top + 0.15 * open, span: 1.4 + 0.24 * up, tight: 0.42 * hump(t, 0, 0.1, 0.4), hang: 1.2 - 0.3 * open, bell: 0.92, len: 1.15 - 0.15 * open, flare: -0.05 + 0.6 * open, ray: 0.38 * open, wavy: 0.35 + 0.7 * (1 - up), sag: 0, lean: clamp(Math.atan2(b.vx, 1.6 + Math.abs(b.vy)), -0.8, 0.8) * (1 - 0.5 * open), tip: 0.1 - 0.25 * open, run: 0.7 + 0.7 * open, beat: 1.4, wake: 2.4 * (1 - 0.6 * open), spark: 0.7 * up }, landed), amp: 0.5 * landed, track: 0, wander: 0, ground: 0 }; },
    // The bell fills like a parachute and every thread streams up past it.
    fall: (t) => ({ ...SAUCER, crown: 0.62, wall: 0.55 + 0.1 * wave(t, 3.1), lip: 0.35 + 0.2 * wave(t, 3.7), span: 1.55, ray: 0.75, flare: 0.8, sag: 1, len: 0.88, lagy: -0.75, taily: -0.6, wavy: 1.3, drift: 3, arms: 0.55, amp: 0, tip: -0.3, lean: 0.2 * wave(t, 0.8), y: -0.12, hang: 0.5, run: 0.8, beat: 1, comb: 0, wake: 0, track: 0, wander: 0, ground: 0 }),
    // It lies over, shows you its open hand of eight petals, and closes it, twice.
    wave: (t) => { const k = hold(t, 0, 0.35, 1.75, 2.2); const shut = 0.5 - 0.5 * Math.cos(clamp(t - 0.35, 0, 1.4) / 0.7 * Math.PI * 2); return { tip: 0.1 - 1.25 * k, lean: 0.55 * k, petal: 0.75 * k, crown: 1.15 - (0.55 - 0.45 * shut) * k, wall: 0.42 - (0.42 - 1.0 * shut) * k, lip: -0.15 - 0.3 * k + 0.7 * shut * k, span: 1.32 - 0.28 * k, threads: 1 - 0.55 * k, len: 1.3 - 0.85 * k, ray: 0.7 * k, hang: 1 - 0.9 * k, arms: 0.95 - 0.6 * k, amp: 0, run: 1.6, beat: 1.43, comb: 1.1 * k, shine: 1, y: 0.06 * k, wake: 0, track: 0.2, wander: 0 }; },
    // Upside down on a stalk, like a goblet on the edge. It sways, looks about, and now and then shuts over what it caught.
    perch: (t, b) => { const u = (t + 1.2) % 5.2; const eat = hump(u, 2.6, 3.3, 4.7); const turn = uneven(t * 1.6 + 2, 1); return { crown: 1.5 - 0.08 * eat, wall: -0.95 + 1.0 * eat, lip: -0.55 + 0.75 * eat, span: 1.42 + 0.08 * eat, tip: 2.82 + 0.16 * wave(t, 0.083), lean: clamp(0.2 * turn - b.vx * 0.16, -0.7, 0.7), hang: 0.2, stalk: 1, y: 0.3 + 0.03 * wave(t, 0.19) - 0.05 * eat, len: 0.46, flare: 0.9 - 0.9 * eat, ray: 0.35 - 0.3 * eat, sag: 0, coil: 0.5 + 0.35 * eat, arms: 0.4 + 0.15 * eat, frill: 1.2, gut: 0.8 + 0.5 * eat, pouch: 0.9, amp: 0.14, beat: 0.3, rev: eat, run: 1.1, thick: 0.8, comb: 0, wake: 0, spin: 0.2, track: 0.3, wander: 1 }; },

    // --- At the edge of the screen: only what is left of it shows ---
    "mini-idle": (t) => ({ x: -0.28, size: 0.86, lean: -0.42 + 0.05 * wave(t, 0.07), tip: 0.15, beat: 0.28 + 0.08 * uneven(t), amp: 0.62, sag: 0.6, len: 1.05, track: 0.3, wander: 0.2, ground: 0 }),
    // It jets in on its side, throws the bell open to brake, and swings upright.
    "mini-enter": (t) => { const k = ease(t, 0.55); const open = smooth(0.4, 0.85, t); return { x: 0.75 - 1.05 * k, size: 0.86, ...mixTo(TUBE, 1 - open), lean: -1.5 + 1.05 * smooth(0.45, 1.3, t), lip: -0.15 - 0.9 * hump(t, 0.35, 0.6, 1.2), wall: 0.42 - 0.5 * hump(t, 0.35, 0.6, 1.2), beat: 0.8, amp: 0.2, len: 1.05, lagx: -1.2 * (1 - k) + 0.7 * hump(t, 0.4, 0.75, 1.5), run: 1.6, wake: 2, spark: 0.8 * (1 - open), track: 0, wander: 0, ground: 0 }; },
    "mini-enter-sleep": (t) => { const k = ease(t, 1.7); return { x: 0.55 - 0.8 * k, y: 0.16 * k, size: 0.86, ...mixTo(BUD, k), span: 1.32 + 0.28 * k, len: 1.3 - 0.55 * k, arms: 0.95 - 0.95 * k, coil: 0.8 * k, amp: 0.4 * (1 - k), lean: -0.5 + 0.35 * k, light: 1 - 0.38 * k, run: 0.6, beat: 0.4, spin: 0.1, comb: 0, wake: 0, track: 0, wander: 0, ground: 0 }; },
    // It rows itself along the edge: a wave of squeezing runs round and round the margin.
    "mini-crabwalk": (t) => ({ x: -0.34, size: 0.84, ...SAUCER, crown: 0.9, wall: 0.25, whirl: 1, amp: 0.62, pin: 0.95, lean: -0.62, tip: 0.55, flare: 0.6, len: 0.85, sag: 0.4, spin: -0.3, run: 0.8, beat: 0.6, track: 0, wander: 0, ground: 0 }),
    // It leans out and turns its open underside to you, to see what there is.
    "mini-peek": (t) => { const k = ease(t, 0.5); return { x: -0.05 - 0.38 * k, y: 0.05, size: 0.9, crown: 0.95, wall: 0.05, lip: -0.6, tip: -0.85 * k, lean: 0.95 * k, ray: 0.45, flare: 0.7, len: 0.7, sag: 0.3, arms: 0.7, hang: 0.3, amp: 0.25, beat: 0.4, run: 1.4, near: 0.4, wake: 0, track: 0.3, wander: 0, ground: 0 }; },
    "mini-working": (t) => ({ ...COLONY, x: -0.53, y: 0.02, size: 1.05, brood: 6, small: 1.15, arc: 0.2, beat: 1, run: 1.7, drift: 1.8, track: 0, wander: 0, ground: 0 }),
    "mini-alert": (t) => { const k = hump(t % 1.2, 0, 0.16, 0.8); return { x: -0.62, y: 0.05, size: 0.6 + 0.05 * k, ...DISC, crown: 0.55 - 0.15 * k, wall: 0.2 - 0.2 * k, lip: -0.1 - 0.5 * k, sign: 1 + 1.2 * k, tip: 1.12, lean: -0.3, ray: 0.9, len: 0.55, sag: 0.05, hang: 0.1, light: 0.75 + 0.45 * k, wheel: 0.1 + 1.2 * k, pin: 1.0, milk: 1.5, amp: 0.1, beat: 1 / 1.2, run: 0.2, comb: 0, wake: 0, spin: 0.1, track: 0.2, wander: 0, ground: 0 }; },
    "mini-happy": (t) => ({ x: -0.64, y: 0.03 + 0.06 * Math.abs(wave(t, 0.5)), size: 0.45, ...DISC, petal: 0.5, wall: 0.1 + 0.35 * wave(t, 1), tip: 1.3, lean: 0.25 * wave(t, 0.5), hang: 0, ray: 1, len: 0.4, sag: 0, comb: 1.5, shine: 1.4, spark: 1.2, warm: 1, amp: 0, run: 1.4, beat: 1, spin: 1.2, wake: 0, track: 0, wander: 0, ground: 0 }),
    // Shut to a bud, it hangs in the corner like a lamp turned low.
    "mini-sleep": (t) => ({ x: -0.25, y: 0.16 + 0.02 * wave(t, 0.09), size: 0.86, ...BUD, span: 1.6, len: 0.75, arms: 0, coil: 0.8, amp: 0.08, beat: 0.12, lean: -0.15 + 0.03 * wave(t, 0.06), light: 0.58 + 0.07 * wave(t, 0.09), run: 0.45, spin: 0.06, comb: 0, wake: 0, rate: 0.8, track: 0, wander: 0, ground: 0 }),

    // It rolls itself into a horn, holds every thread still, and rings of light go in where the sound does.
    listen: (t) => ({ crown: 1.5, wall: -0.62, lip: -0.9, span: 1.55, thick: 0.6, tip: -0.55, lean: 1.25 + 0.07 * wave(t, 0.13), hang: 0.75, len: 0.8, ray: 0.5, flare: 0.3, sag: 0, wavy: 0.12, drift: 0.2, arms: 0.3, amp: 0.05, beat: 0.45, rev: 1, run: 1, voice: 0.28 + 0.16 * wave(t, 0.7), comb: 0, wake: 0, spin: 0.05, y: -0.02, track: 0.3, wander: 0 }),
    // The bell is the skin of a drum: the voice stands on it in rings and leaves it as rings in the water.
    speak: (t) => ({ speak: 1, ...SAUCER, crown: 0.95, wall: 0.18, lip: -0.45, span: 1.4, tip: -0.62, lean: 0.28 + 0.06 * wave(t, 0.17), hang: 0.85, y: 0.1, amp: 0.3, beat: 1.3, wake: 3.4, run: 0.7, flare: 0.75, len: 0.9, arms: 0.8, frill: 1.2, comb: 0, track: 0.5, wander: 0.2 }),
    // It opens out flat like the two leaves of a book, and the light goes along its rows from leaf to leaf: it stops, goes back, and reads on.
    read: (t) => { const u = t % 7.6; const n = Math.min(3, Math.floor(u / 1.75)); const w = clamp((u - n * 1.75) / 1.7, 0, 1); const go = [w, 0.62 * smooth(0, 0.42, w) + 0.38 * smooth(0.6, 1, w), 0.7 * smooth(0, 0.4, w) - 0.34 * smooth(0.46, 0.62, w) + 0.64 * smooth(0.68, 1, w), w][n]; return { leaf: 1, light: 1.25, scan: n + 0.995 * go, glow: smooth(0.02, 0.2, u) * (1 - smooth(7.05, 7.4, u)), crown: 0.5 + 0.1 * wave(t, 0.13), wall: 0.06, lip: -0.3, span: 1.12, lobe: 0.4, oval: 0.02, milk: 1.7, tip: -1.4 + 0.05 * wave(t, 0.16), lean: 0.05 * wave(t, 0.11), hang: 0.05, y: 0.06, amp: 0.05, beat: 0.3, run: 0, spin: 0, threads: 0.8, len: 0.42, ray: 0.85, flare: 0.4, sag: 0.2, arms: 0, pouch: 0, gut: 0.75, comb: 0, shine: 0.45, wake: 0, track: 0, wander: 0 }; },
    // It grows young: it rolls over sideways, back to a bud on a stalk, while the light runs the wrong way, and comes round again.
    remember: (t) => { const k = 0.5 - 0.5 * Math.cos((t % 7) / 7 * Math.PI * 2); const over = smooth(0.12, 0.72, k); const open = smooth(0.75, 1, k); return { think: 0.4, crown: 1.15 + 0.2 * k, wall: 0.42 + 0.4 * k, lip: -0.15 + 0.1 * k, span: 1.32 + 0.2 * k, stalk: smooth(0.6, 0.95, k), tip: 0.1 + 0.15 * k, hang: 1 - 0.9 * k, ray: 0.35 * open, flare: 0.3 + 0.5 * open, sag: 0.35 * (1 - k), len: 1.3 - 0.75 * k, coil: 0.3 * k, arms: 0.95 - 0.95 * k, pouch: 1 - 0.7 * k, amp: 0.4 * (1 - k), beat: 0.5, rev: 1, run: 1.7, spin: -0.6, drift: 0.7, comb: 0, spark: 0.7, burst: -1.1, wake: 0, y: 0.1, lean: Math.PI * over + 0.1 * wave(t, 1 / 7), light: 1 - 0.1 * k, track: 0, wander: 0.2 }; },
    // The halves of the bell beat against each other, and it rolls one way, then the other, getting nowhere.
    confused: (t) => ({ whirl: 0.9, amp: 0.95, pin: 0.75 * wave(t, 0.19), asx: 0.4 * wave(t, 0.31), crown: 0.95, wall: 0.2, lip: -0.3, lean: 0.62 * wave(t, 0.23) + 0.16 * wave(t, 0.61), tip: 0.35 * wave(t, 0.17, 0.2), wavy: 2, kink: 1.8, wheel: 0.4, beat: 0.8 + 0.4 * wave(t, 0.43), run: 0.8, len: 1.15, spin: 1.5 * wave(t, 0.19), comb: 0, wake: 0.3, track: 0.2, wander: 0 }),
  };

  // From how it hangs (0) to one of its skins (1).
  function mixTo(skin, k) {
    const rest = { crown: 1.15, wall: 0.42, lip: -0.15, span: 1.32 };
    return Object.fromEntries(Object.keys(skin).map((key) => [key, rest[key] + (skin[key] - rest[key]) * k]));
  }

  // From a pose (0) to how it hangs (1).
  function toRest(pose, k) {
    return Object.fromEntries(Object.keys(pose).map((key) => [key, pose[key] + (def.channels[key].rest - pose[key]) * k]));
  }

  // Asleep on its back, by how much.
  function SLEEP(k) {
    return { crown: 1.15 - 0.4 * k, wall: 0.42 - 0.12 * k, lip: -0.15 + 0.1 * k, span: 1.32, tip: 0.1 + 2.72 * k, hang: 1, y: BED * k, len: 1.3 - 0.85 * k, flare: 0.3 + 0.7 * k, ray: 0.35 * k, sag: 0.35 - 0.35 * k, coil: 0.6 * k, arms: 0.95 - 0.45 * k, frill: 1 + 0.5 * k, wavy: 1 - 0.4 * k, drift: 1 - 0.55 * k, spin: 0.25 - 0.2 * k, comb: 0.2 * (1 - k), wake: 0, track: 0, wander: 0 };
  }

  // Touched: light bursts where the finger was and crosses the body; that side shrinks from it, and then the rest follows.
  function touched(side, t) {
    return { hit: side * 1.5 * (1 - smooth(0.7, 1.1, t)), front: ease(t, 0.75), asx: side * 1.5 * hump(t, 0.05, 0.2, 0.85), x: -side * 0.22 * hump(t, 0.05, 0.28, 1.3), lean: -side * 0.62 * hump(t, 0.06, 0.34, 1.35), tight: 0.4 * hump(t, 0.3, 0.45, 0.9), amp: 0, wavy: 1 + 1.2 * hump(t, 0.1, 0.4, 1.2), run: 0, tailx: side * 0.5 * hump(t, 0.1, 0.35, 0.9), spark: 0.8 * hump(t, 0, 0.12, 0.7), spin: 0.2, track: 0, wander: 0 };
  }

  const stages = Object.fromEntries(Object.entries(plain).map(([name, fn]) => [name, inWater(fn)]));

  const STILL = { perch: 1, "poke-left": 0.24, "poke-right": 0.24, wave: 0.36, double: 0.68, jump: 0.4, "mini-enter": 0.5, "mini-enter-sleep": 1.2, wake: 0.66, yawn: 1.5, collapse: 0.6, annoyed: 0.75, "mini-alert": 2.65, flourish: 3, survey: 3.2, settle: 4, sweep: 1.45, notification: 0.95, attention: 2.6, remember: 3.5, fall: 0.8, roam: 0.9, walk: 1.1, run: 0.8 };

  const def = {
    id: "medusa",
    name: "Medusa",
    collection: "The Deep",
    description: "A deep-sea body made of clear light. The light goes first and the body follows.",
    color: "#4fb4ff",
    bloom: 0.75,
    pool: [0.34, 0.8, 1.4],
    feel: { lean: 6, squash: 0.16 },
    channels: // name: [rest, hz, damping, flow]
{
      amp: { rest: 1, hz: 3 },
      beat: { rest: 0.3, hz: 3, damping: 1, flow: true },
      tight: { rest: 0, hz: 4, damping: 0.6 },
      asx: { rest: 0, hz: 3, damping: 0.7 },
      asy: { rest: 0, hz: 3, damping: 0.7 },
      whirl: { rest: 0, hz: 2 },
      pin: { rest: 0, hz: 2, damping: 1, flow: true },
      crown: { rest: 1.15, hz: 2, damping: 0.7 },
      wall: { rest: 0.42, hz: 2, damping: 0.7 },
      lip: { rest: -0.15, hz: 2, damping: 0.6 },
      span: { rest: 1.32, hz: 2, damping: 0.8 },
      thick: { rest: 1, hz: 2 },
      lobe: { rest: 0, hz: 2, damping: 0.7 },
      petal: { rest: 0, hz: 2, damping: 0.7 },
      oval: { rest: 0, hz: 2.4, damping: 0.6 },
      fold: { rest: 0, hz: 2.5 },
      lap: { rest: 1, hz: 3 },
      lean: { rest: 0, hz: 1.7, damping: 0.75 },
      tip: { rest: 0.1, hz: 1.5, damping: 0.8 },
      spin: { rest: 0.25, hz: 1.6, damping: 1, flow: true },
      hang: { rest: 1, hz: 1.7, damping: 0.8 },
      bell: { rest: 1, hz: 2, damping: 0.8 },
      run: { rest: 1, hz: 3 },
      comb: { rest: 0.25, hz: 2.4, damping: 0.95 },
      milk: { rest: 1, hz: 2 },
      threads: { rest: 1, hz: 2.5 },
      len: { rest: 1.3, hz: 1.8, damping: 0.8 },
      flare: { rest: 0.3, hz: 1.6, damping: 0.7 },
      ray: { rest: 0, hz: 1.6, damping: 0.8 },
      sag: { rest: 0.35, hz: 1.5 },
      wavy: { rest: 1, hz: 2 },
      kink: { rest: 1, hz: 1.4 },
      coil: { rest: 0, hz: 2.2 },
      drift: { rest: 1, hz: 2, damping: 1, flow: true },
      arms: { rest: 0.95, hz: 1.8, damping: 0.8 },
      frill: { rest: 1, hz: 2 },
      lagx: { rest: 0, hz: 1.3, damping: 0.42 },
      lagy: { rest: 0, hz: 1.3, damping: 0.5 },
      tailx: { rest: 0, hz: 0.62, damping: 0.32 },
      taily: { rest: 0, hz: 0.7, damping: 0.4 },
      shine: { rest: 0.35, hz: 3, damping: 1, flow: true },
      gut: { rest: 1, hz: 2 },
      pouch: { rest: 1, hz: 2 },
      puff: { rest: 1, hz: 2 },
      brood: { rest: 0, hz: 1.8, damping: 1 },
      reach: { rest: 1.05, hz: 1.6, damping: 0.8 },
      small: { rest: 1, hz: 2 },
      gap: { rest: 1, hz: 2, damping: 0.7 },
      chain: { rest: 0, hz: 1.5 },
      nest: { rest: 0, hz: 1.5 },
      stack: { rest: 0, hz: 1.5 },
      orbit: { rest: 1, hz: 2, damping: 1, flow: true },
      arc: { rest: 1, hz: 1.4, damping: 0.7 },
      long: { rest: 1, hz: 1.6, damping: 0.8 },
      snow: { rest: 1, hz: 1.5 },
      wake: { rest: 1, hz: 2 },
      burst: { rest: 1, hz: 2 },
      spark: { rest: 0, hz: 2.5 },
      warm: { rest: 0, hz: 2 },
      rev: { rest: 0, hz: 2 },
      wheel: { rest: 0, hz: 3 },
      hit: { rest: 0, hz: 7, damping: 1 },
      front: { rest: 0, hz: 9, damping: 1 },
      net: { rest: 0, hz: 2 },
      code: { rest: 0, hz: 2.2 },
      signal: { rest: 1, hz: 2, damping: 1, flow: true },
      braid: { rest: 0, hz: 1.5, damping: 0.85 },
      shed: { rest: 0, hz: 4, damping: 1 },
      leaf: { rest: 0, hz: 1.8, damping: 0.9 },
      grasp: { rest: 0, hz: 1.8, damping: 0.85 },
      pile: { rest: 0, hz: 2.6 },
      sign: { rest: 0, hz: 4 },
      pull: { rest: 0, hz: 2.2, damping: 0.6 },
      scan: { rest: 0, hz: 9, damping: 1 },
      follow: { rest: 0, hz: 0.75, damping: 0.45 },
      followt: { rest: 0.1, hz: 0.75, damping: 0.5 },
      stalk: { rest: 0, hz: 1.8, damping: 0.9 },
      glow: { rest: 1, hz: 5 },
    },
    layers: [
      { kind: "tiles", count: 50, corners: 672, vertex: BELL, fragment: TISSUE },
      { kind: "tiles", count: 9, corners: 960, vertex: ORGAN, fragment: FLESH },
      { kind: "tiles", count: 5, corners: 2208, vertex: ARM, fragment: FRILL },
      { kind: "tiles", count: 36, corners: 240, vertex: THREAD, fragment: GLOW },
      { kind: "tiles", count: 24, corners: 288, vertex: STEM, fragment: CORD },
      { kind: "tiles", count: 12, corners: 2520, vertex: SMALL, fragment: POLYP },
      { kind: "points", count: 2600, vertex: WATER, fragment: MOTE },
    ],
    still: STILL,
    look,
    stages,
  };

  root.NyxPresences[def.id] = def;
  if (typeof module !== "undefined" && module.exports) module.exports = def;
})(typeof globalThis !== "undefined" ? globalThis : null);
