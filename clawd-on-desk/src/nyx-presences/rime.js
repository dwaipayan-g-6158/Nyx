"use strict";

// Rime: frost with gold in its veins. It never moves: it grows on one side and melts on the other.

(function initRime(root) {
  const { NyxPresence } = root;
  const { clamp, smooth, beat, hump, ease, wave } = NyxPresence.tools;

  const hold = (t, start, up, down, end) => smooth(start, up, t) * (1 - smooth(down, end, t)); // up, stay, and down again
  const bare = { arm: 0, plate: 0, live: 0 }; // the star has melted away, and something else grows
  // The star at rest, seen a little from the side. One arm at a time melts to a bead and grows again.
  const star = (t) => ({ gazeX: 0.35, gazeY: 0.3, y: 0.03 + 0.015 * wave(t, 0.13), yaw: -0.42 + 0.1 * wave(t, 0.05), pitch: 0.42 + 0.07 * wave(t, 0.037), hue: 0.2 * wave(t, 0.03), gleam: 0.5, sweep: 0.09, dust: 0.22, mote: 0.6 });
  // Leaving in a hurry: the star is water at once, and does not hang about in front of what comes next.
  const gone = (t) => { const k = 1 - smooth(0.12, 0.42, t); return { ...bare, arm: -0.9 * k, plate: -0.35 * k, fan: -3 * k }; };
  const tower = { arm: 1.08, plate: 0.78, side: 0.35, leaf: 1.3, fern: 0, stack: 3, gap: 0.45, step: 0.52, axle: 1.25, wave: 1, layer: 1.5, pitch: -1.12, yaw: 0.2, live: 0, bias: 0, turn: 0.12 };
  const miniAsleep = (t) => ({ ...gone(t), pool: 0.96, dome: 0.09 + 0.02 * wave(t, 0.11), star: 1, ember: 0.45 + 0.4 * wave(t, 0.11), see: 0.5, x: -0.5, y: 0.3, size: 0.62, light: 0.72 + 0.2 * wave(t, 0.11), rate: 0.6, track: 0, wander: 0, ground: 0 });
  // A warm finger: the arms it touches go to water; then the same side freezes again, longer and sharper than before.
  const poke = (t, side) => { const m = hump(t, 0, 0.13, 0.6), g = hump(t, 0.45, 0.8, 1.45); return { ...star(t), provoke: 0.8 * hump(t, 0, 0.1, 1.2), gazeX: -side * m + side * g, gazeY: 0, bias: 0.12 + 0.75 * m + 0.35 * g, x: -side * 0.05 * hump(t, 0, 0.12, 0.9), arm: 1.27 - 0.24 * Math.max(m, g), yaw: -0.42 * (1 - Math.max(m, g)) - side * 0.45 * m, pitch: 0.42 - 0.3 * Math.max(m, g), live: 0, fan: 3 * g, fdir: side > 0 ? 0 : 3.1416, fspan: 0.5, fx: side * 0.3, fy: 0, flen: 0.3 + 0.95 * g, curl: 0.3, dust: 0.9 * hump(t, 0, 0.2, 1), dustx: side * 0.8, mote: 2.4, drip: hump(t, 0, 0.2, 1), dripw: 0.2, dripy: -0.4, track: 0, wander: 0 }; };

  const ICE = String.raw`
const float C3=.8660254;
// Two shapes joined or cut, with a soft corner of size k; x is the distance, yz the way it grows.
vec3 mn(vec3 a,vec3 b,float k){float h=clamp(.5+.5*(b.x-a.x)/k,0.,1.);vec3 r=mix(b,a,h);r.x-=k*h*(1.-h);return r;}
vec3 mx(vec3 a,vec3 b,float k){float h=clamp(.5+.5*(a.x-b.x)/k,0.,1.);vec3 r=mix(b,a,h);r.x+=k*h*(1.-h);return r;}
vec3 nrm(vec3 v){return v*inversesqrt(max(dot(v,v),1e-9));}
const vec3 KEY=vec3(-.5145,.6860,.5145),RIM=vec3(.8321,-.2774,.4804);
// The dark room it stands in: a large soft lamp up left, a cold strip low right, a pale floor.
vec3 room(vec3 r){float a=max(dot(r,KEY),0.),b=max(dot(r,RIM),0.);float a2=a*a,a4=a2*a2,b2=b*b,b4=b2*b2;
 return vec3(1.,.97,.92)*(.55*a4+2.6*pow(a,26.))+vec3(.32,.62,1.)*(.35*b4+1.5*pow(b,22.))+vec3(.03,.075,.13)*(1.+.8*r.y)+vec3(.20,.42,.62)*.35*smoothstep(-.35,-.8,r.y);}
vec3 film(float x){return .5+.5*cos(TAU*(x+vec3(0.,.33,.67)));}
// Gold: no light of its own, only the room in it, coloured. Dark where the room is dark.
vec3 metal(vec3 n){vec3 r=vec3(2.*n.z*n.xy,2.*n.z*n.z-1.);float a=max(dot(r,KEY),0.),b=max(dot(r,RIM),0.);float st=smoothstep(.52,.62,a)*.55+smoothstep(.86,.93,a)*2.6;
 vec3 e=vec3(1.,.96,.9)*st+vec3(.55,.75,1.)*(smoothstep(.80,.90,b)*1.1+.12*b*b)+vec3(.10,.12,.15)*(1.+r.y);float f=pow(1.-max(n.z,0.),4.);return mix(vec3(1.,.60,.17),vec3(1.,.93,.75),f)*(e*1.25+.05)+vec3(.085,.034,.004);}
// Gold that is too hot: white in the middle, red where it cools, and it never cools evenly.
vec3 hot(float c,float n){float q=c*.95+n*.8-.42;return mix(vec3(.42,.012,.0),mix(vec3(2.1,.30,.025),vec3(3.4,1.9,.55),smoothstep(.45,1.0,q)),smoothstep(-.25,.35,q));}
`;

  const SOLID = String.raw`
mat3 M,ML;mat2 BM;float px,B,DR;vec3 BC;
// One sphere round everything there is.
void grow(vec3 c,float r){if(B<=0.){B=r;BC=c;return;}vec3 e=c-BC;float d=length(e);if(d+r<=B)return;if(d+B<=r){B=r;BC=c;return;}float n=(d+r+B)*.5;BC+=e/max(d,1e-4)*(n-B);B=n;}
vec3 dp[4];float dr[4];
float sm(float a,float b,float k){float t=max(k-abs(a-b),0.);return min(a,b)-t*t*.25/k;}
float ell(vec3 p,vec3 s){float a=length(p/s),b=length(p/(s*s));return a*(a-1.)/max(b,1e-3);}
void prep(){
 float ya=x_cyaw+uP.x*.3,pi=x_see-uP.y*.2;vec3 ex=vec3(cos(ya),0.,-sin(ya)),nn=vec3(sin(ya)*cos(pi),-sin(pi),cos(ya)*cos(pi));M=mat3(ex,cross(nn,ex),nn);
 ya=x_yaw*.6+uP.x*.7;pi=x_pitch*.5-uP.y*.6;ex=vec3(cos(ya),0.,-sin(ya));nn=vec3(sin(ya)*cos(pi),-sin(pi),cos(ya)*cos(pi));ML=mat3(ex,cross(nn,ex),nn);
 BM=rot(t_tumble-x_set*(t_tumble-TAU*floor(t_tumble/TAU+.5)));
 B=0.;BC=vec3(0.);DR=clamp(x_drip+max(uImp,0.)*1.5,0.,1.);float fy=-1.-uOff.y*.9;
 if(x_lens>.02)grow(vec3(0.),x_lens+.03);if(x_pool>.02)grow(M*vec3(0.,fy+x_dome*.4,0.),x_pool*1.16+.03);if(x_block>.02)grow(M*vec3(0.,x_lift,0.),x_block*.66+.04);if(x_core>.02)grow(vec3(0.),x_core*1.17+.05);
 if(x_splash>.02)grow(M*vec3(0.,-.98-uOff.y*.6+.45*x_splash,0.),x_splash*1.0+.14);if(x_spike>.02)grow(vec3(x_spx,x_spy+x_spike*.95,0.),x_spike*.97+.2+abs(x_sway));
 // drops: they gather, let go, fall, and hang back when it is carried
 for(int i=0;i<4;i++){dr[i]=0.;dp[i]=vec3(0.);}
 if(DR>.01)for(int i=0;i<4;i++){float f=float(i),n=t_drop*.55*(.8+.3*h(uint(i),2u))+h(uint(i),4u),k=fract(n);uint c=uint(floor(n))*4u+uint(i);float fall=max(k-.45,0.);
  dp[i]=vec3((h(c,6u)-.5)*x_dripw*2.-uVel.x*fall*.55,x_dripy-(h(c,8u)-.5)*.2-fall*fall*5.5,.1);dr[i]=.062*(.7+.5*h(c,9u))*smoothstep(0.,.4,k)*DR*smoothstep(-1.24-uOff.y,-1.08-uOff.y,dp[i].y);if(dr[i]>.004)grow(dp[i],dr[i]*1.3+.05);}}
float mp(vec3 v){
 float D=9.;vec3 p=v*M;
 if(x_lens>.02)D=ell(v*ML,vec3(x_lens,x_lens,x_lens*.40));
 if(x_pool>.02){vec3 q=p-vec3(0.,-1.0-uOff.y*.9,0.);float far=max(abs(q.y)-.07-.03*x_pool-x_dome,length(q.xz)-1.2*x_pool);if(far>.16)D=min(D,far);else{ // a puddle with bays in its edge, higher on one side, and beads that did not run into it
  vec2 e=q.xz/x_pool;float w=.90+.10*sin(e.x*5.6+e.y*2.4+4.2)+.08*sin(e.x*2.0-e.y*5.0+3.4);D=sm(D,ell(q,vec3(x_pool*w,q.y>0.?.03+.03*x_pool+x_dome*(1.-.6*clamp(e.x+.4,0.,1.)):.04,x_pool*w*.72))*.9+(uV>.01?.006*uV*sin(length(q.xz)*30.-uT*9.):0.),.12);
  D=min(D,min(length(q-vec3(1.04,.0,.30)*x_pool)-.075*x_pool,min(length(q-vec3(.86,-.01,.60)*x_pool)-.045*x_pool,length(q-vec3(-1.05,.0,.34)*x_pool)-.055*x_pool)));}}
 if(x_block>.02){vec3 q=p-vec3(0.,x_lift,0.);float s=x_block*.46;q.xy=BM*q.xy;q.xz=vec2(q.x*.86-q.z*.51,q.x*.51+q.z*.86);vec3 a=abs(q)-s*vec3(1.,.86,.9);float d=max(a.x,max(a.y,a.z));d=max(d,dot(q,vec3(.62,.70,.35))-s*1.12);d=max(d,dot(q,vec3(-.55,.62,.56))-s*1.2);d=max(d,dot(q,vec3(.5,-.66,.56))-s*1.25);d=max(d,dot(q,vec3(-.73,-.55,.41))-s*1.28);d=max(d,dot(q,vec3(-.2,.55,-.81))-s*1.2);
  d+=.005*sin(q.x*6.1+q.y*3.7)*sin(q.z*5.3-q.y*4.1+1.);D=sm(D,d-.012,.03+.12*x_melt);}
 if(x_core>.02){vec3 q=p;vec2 e=vec2(length(q.yz)-.33,abs(q.x)-1.12*x_core);D=sm(D,min(max(e.x,e.y),0.)+length(max(e,0.))-.02+.0025*sin(q.x*31.+2.*sin(q.x*7.))-.006*(ns(q*6.)-.5),.05);}
 if(x_splash>.02){float g=atan(p.z,p.x),r=length(p.xz),lo=.5+.5*cos(g*9.+.6*sin(g*2.)),H=x_splash*(.66+.34*lo*lo+.08*sin(g*3.+1.));vec2 q=vec2(r-.20,p.y+.98+uOff.y*.6);vec2 dd=vec2(.46+.32*clamp(q.y,0.,1.4),1.)*.80;float t=clamp(dot(q,dd)/dot(dd,dd),0.,H*1.25);float th=.030+.075*(1.-clamp(t/.35,0.,1.))+.045*lo*smoothstep(H*.8,H*1.25,t);D=sm(D,(length(q-dd*t)-th)*.5,.10);}
 if(x_spike>.02){vec3 q=v;q.x-=x_spx+x_sway*(q.y-x_spy)*abs(q.y-x_spy);float y=(q.y-x_spy)/(x_spike*1.9),w=mix(.27,.02,clamp(y,0.,1.))*mix(1.,.12+.88*smoothstep(-.02,.42,y),clamp(1.-x_splash*3.,0.,1.))*(1.+.10*sin(y*30.*x_spike))*min(1.,x_spike*2.);float d=max(length(q.xz)-w,max(-y,y-1.)*x_spike*1.9);D=sm(D,d*.8,.10);}
 if(DR>.01)for(int i=0;i<4;i++)if(dr[i]>.004)D=sm(D,length((v-dp[i])*vec3(1.,.82,1.))-dr[i],.07);
 return D;}
void main(){o=vec4(0.);if(x_lens+x_pool+x_block+x_core+x_splash+x_spike+x_drip+max(uImp,0.)<.02||dot(u,u)>3.4)return;
 bool loose=x_lens+x_pool+x_block+x_core+x_splash+x_spike<.02;if(loose&&u.y>x_dripy+.4)return;prep();
 px=1.1/(uS*max(uSize,.1));vec3 ro=vec3(0.,0.,4.2),rd=nrm(vec3(u,-4.2));if(B<=0.)return;
 // nothing here but loose drops: only the rays that pass near one go on
 if(loose){bool near=false;for(int i=0;i<4;i++)if(dr[i]>.004&&length(u*(4.2-dp[i].z)/4.2-dp[i].xy)<dr[i]*1.35+.07)near=true;if(!near)return;}
vec3 rb=ro-BC;float bq=dot(rb,rd),ds=bq*bq-dot(rb,rb)+B*B;if(ds<=0.)return;ds=sqrt(ds);
 int ni=0;float t=-bq-ds,end=-bq+ds,mn=9.,tm=t,al=0.,ti=0.;vec3 p=ro+rd*t,e=vec3(0.),n=vec3(0.),T=rd,p2=p,n2=vec3(0.);int j=-1;
 // the puddle by itself is flat: only the part of the ray between its floor and its top
 if(x_pool>.02&&x_lens+x_block+x_core+x_splash+x_spike+DR<.03){float oy=dot(ro,M[1])+1.+uOff.y*.9,dy=dot(rd,M[1]);dy=abs(dy)<1e-4?1e-4:dy;float a=(-.13-oy)/dy,b=(.10+.04*x_pool+x_dome-oy)/dy;t=max(t,min(a,b));end=min(end,max(a,b));if(t>end)return;p=ro+rd*t;}
 // one loop: to the skin, the way it faces, through the ice, and the way the far side faces
 for(int i=0;i<104;i++){float d=mp(p+e);
  if(j<0){if(d<mn){mn=d;tm=t;}t+=d*.92;p=ro+rd*t;if(d<px*.6||t>end||i>58){al=d<px*.6?1.:clamp(1.-(mn/px-.6),0.,1.);if(al<=0.)return;p=ro+rd*tm;j=0;e=vec3(1.,-1.,-1.)*.003;}}
  else if(j<4){n+=e*d;j++;e=(vec3(float(((j+3)>>1)&1),float((j>>1)&1),float(j&1))*2.-1.)*.003;if(j>3){n=nrm(n);T=refract(rd,n,.763);ti=.03;p2=p+T*ti;p=p2;e=vec3(0.);}}
  else if(j==4){ti+=max(-d*1.4,.012);p2=ro+rd*tm+T*ti;p=p2;if(d>-.002||ti>2.4||++ni>22){j=5;e=vec3(1.,-1.,-1.)*.004;}}
  else {n2+=e*d;j++;int k=j-5;e=(vec3(float(((k+3)>>1)&1),float((k>>1)&1),float(k&1))*2.-1.)*.004;if(j>8)break;}}
 n2=nrm(n2);p=ro+rd*tm;vec3 X=refract(T,-n2,1.31);if(dot(X,X)<.01)X=reflect(T,n2);
 float c1=clamp(n.z,0.,1.),fr=.04+.96*pow(1.-c1,4.),W=mix(.16,1.,uW);vec3 q=p*M;
 vec3 lt=max(room(nrm(vec3(X.xy*1.25,abs(X.z)*.8+.05)))-vec3(.08,.12,.16),0.),rl=room(vec3(2.*n.z*n.xy,2.*n.z*n.z-1.)),ab=exp(-ti*vec3(2.6,.95,.5));
 vec3 c=mix(vec3(.02,.06,.105),vec3(.05,.15,.235),clamp(ti*1.2,0.,1.))*(.5+.6*c1)+lt*ab*2.*(.8+.4*ns(p*7.))+rl*fr*2.6;{float a=max(dot(vec3(2.*n.z*n.xy,2.*n.z*n.z-1.),KEY),0.);c+=vec3(1.,.98,.95)*(smoothstep(.955,.985,a)*mix(.5,1.7,x_set)+.25*pow(a,14.));}c+=film(p.y*.8+n.x*.5+n.y*.4)*fr*.22*(.4+x_irid);
 float still=smoothstep(.02,.5,x_pool)*(1.-clamp(x_splash*2.,0.,1.));c+=vec3(.12,.27,.38)*still*(.5+.5*c1); // shallow water is as light as what it lies on
 float ga=0.;
 // fractures inside it: planes that mirror
 if(x_block>.02){vec3 P=p*M-vec3(0.,x_lift,0.),D=T*M;P.xy=BM*P.xy;D.xy=BM*D.xy;for(int i=0;i<2;i++){vec3 N=i==0?vec3(.55,.30,.78):vec3(-.70,.5,.5);float dn=dot(D,N),tt=(float(i)*.16-.05-dot(P,N))/(abs(dn)<.05?.05:dn);if(tt>.02&&tt<ti){vec3 z=P+D*tt+vec3(0.,x_lift,0.);float f=ns(z*5.+float(i)*7.),g=smoothstep(.48,.56,f);c+=(film(f*2.4+dn)*.35+.12)*g*vec3(.8,.95,1.)*.5;c+=vec3(.9,1.,1.)*smoothstep(.03,.0,abs(f-.52))*.35;}}}
 // what is frozen into it: a gold star, or a frond of one
 if(x_star>.02){bool po=x_pool>max(x_lens,x_block);mat3 K=x_lens>.02?ML:M;vec3 P=(p-(po?M*vec3(0.,-1.02-uOff.y*.9,0.):x_block>.02?M*vec3(0.,x_lift,0.):vec3(0.)))*K,D=(x_block>.02?rd:T)*K;if(x_block>.02){P.xy=BM*P.xy;D.xy=BM*D.xy;}if(po){P=vec3(P.x,-P.z,P.y);D=vec3(D.x,-D.z,D.y);}float tt=-P.z/(abs(D.z)<.05?-.05:D.z);if(tt>0.&&(tt<ti||x_block>.02)){vec2 s=(P+D*tt).xy,z;float d,k,R;
  if(x_block>.02){float a=atan(s.y,s.x)+t_age*.02;k=floor(a/1.0472+.5)*1.0472;z=vec2(cos(a-k),abs(sin(a-k)))*length(s);R=.30*x_star*x_block;
   d=max(z.y-.020*(1.2-z.x/R),z.x-R);float xo=z.x-z.y*.577,g=R*.26,i=clamp(floor(xo/g+.5),1.,3.);vec2 b=z-vec2(i*g,0.);float bs=dot(b,vec2(.5,C3)),bt=abs(dot(b,vec2(C3,-.5)));d=min(d,max(bt-.011,max(bs-(R-i*g)*.75,-bs)));d=min(d,length(s)-.055*x_star);}
  else{ // in water and in a lens a single frond of it, from one rim to the other: a star in the middle of something round is an eye
   k=po?.16:.7;R=po?x_pool*.62:x_lens*.80;if(po)s-=vec2(-.12,.06)*x_pool;s=vec2(s.x*cos(k)+s.y*sin(k),-s.x*sin(k)+s.y*cos(k));float L=2.*R*x_star;s.x+=R;s.y-=R*(.34*sin(s.x/R*1.5+.2)-.26);float sy=s.y<0.?0.:.5;z=vec2(s.x,abs(s.y));
   d=max(z.y-.016*(1.3-z.x/L),max(z.x-L,-z.x));float xo=z.x-z.y*.577,g=R*.20,i=clamp(floor(xo/g+.5-sy),0.,9.)+sy;vec2 b=z-vec2(i*g,0.);float bs=dot(b,vec2(.5,C3)),bt=abs(dot(b,vec2(C3,-.5)));d=min(d,max(bt-.010,max(bs-min((L-i*g)*.52,R*.10+i*g*.75)*(po?.6:1.),-bs)));
   if(po)d+=.05*smoothstep(.52,.68,ns(vec3(s.x*5.,3.,1.)));}
  ga=smoothstep(px,-px,d);vec3 gn=nrm(vec3((z.y-.0)*18.*sin(k+vec2(0.,1.57))+(vec2(ns(vec3(s*40.,1.)),ns(vec3(s*40.,5.)))-.5)*1.3,1.));c=mix(c,mix(metal(gn)*1.5+(x_block>.02?vec3(.55,.29,.05):vec3(0.)),vec3(2.6,.55,.1),clamp(uA,0.,1.)),ga*.95);c+=vec3(1.,.55,.18)*(.10+x_ember+uSpark*.3)*exp(-max(d,0.)*(x_block>.02?16.:26.))/max(W,.4);}}
 // years, one pale and one clear, with the air of each in them
 if(x_core>.02){vec3 P=q+(T*M)*min(ti*.35,.25);float xx=P.x*6.+t_band;xx+=.42*sin(xx*1.7)+.22*sin(xx*3.1+1.)+.16*ns(vec3(P.yz*4.,1.));float yr=floor(xx),f=xx-yr,hh=h(uint(int(yr)+4000),3u);float pale=smoothstep(.0,.25,f)*smoothstep(.95,.5,f)*(.25+.75*hh);c=mix(c,vec3(.55,.74,.86)*(.25+1.0*max(dot(n,KEY),0.)+.25*c1)*(.75+.5*ns(P*38.)),pale*.72);c*=1.-.45*smoothstep(.72,.95,f)*smoothstep(1.,.97,f);
  c+=vec3(.8,.95,1.)*exp(-pow((f-.02)/.04,2.))*.35*c1;float gy=step(.80,hh);vec3 au_=metal(nrm(n+(vec3(ns(P*50.),ns(P*50.+9.),.5)-.5)*.9))*1.4;c=mix(c,au_,gy*smoothstep(.10,.06,abs(f-.5))*.9);}
 // air, frozen in while it was still rising
 {vec3 P=q+(T*M)*ti*.4;vec3 g=vec3(7.,5.,7.);vec3 ce=floor(P*g),fp=fract(P*g)-.5;float hh=fract(sin(dot(ce,vec3(12.99,78.23,37.7)))*43758.5);vec2 bo=vec2(hh-.5,fract(hh*91.)-.5)*.5;float r=length((fp.xy-bo)*vec2(1.,.7)),R=.05+.11*fract(hh*37.);float b=smoothstep(R,R*.75,r)*step(.72,hh)*smoothstep(.10,.3,ti);c=mix(c,c*.5+vec3(.75,.93,1.)*(smoothstep(R*.55,R*.95,r)*.55+smoothstep(R*.35,0.,length(fp.xy-bo+vec2(.3,-.3)*R))*1.2),b*.6);}
 float rim=smoothstep(.42,.12,c1);c*=1.-.55*smoothstep(.62,.40,c1)*(1.-rim)*(1.-still);c+=vec3(.75,.93,1.)*rim*(.12+1.5*pow(max(.5+.5*dot(n,KEY),0.),4.));
 al*=mix(.62,1.,clamp(rim+fr+ga+dot(lt,vec3(.35))+smoothstep(.62,.4,c1)*.7,0.,1.));o=clamp(vec4(max(c,0.)*W*al,al),0.,40.);}
`;

  const FROND = String.raw`
float au,px,LO,BD;vec2 aug; // LO: how few pixels there are; BD: the ice between the barbs
vec3 blade(vec2 p,float l,float w0,float w1,float k){float f=clamp(p.x/max(l,.03),0.,1.);return mx(mx(vec3(p.y-mix(w0,w1,f),0.,1.),vec3(dot(p-vec2(l,0.),vec2(C3,.5)),C3,.5),k),vec3(-p.x-w0,-1.,0.),k);}
// One feather of hoar: a rib with needles at 60 degrees, bent along a circle.
vec4 feather(vec2 q,float L,float cu,float sd,float me,float fs){
 if(L<.04)return vec4(0.);cu=abs(cu)<.02?.02:cu;float R=1./cu;vec2 v=q-vec2(0.,R);float rh=length(v),s=atan(v.x,-v.y*sign(R))*abs(R),t=(rh-abs(R))*-sign(R);if(s<-.1)s+=TAU*abs(R);
 if(s<-.08||s>L+.09||abs(t)>L*.62+.06)return vec4(0.);
 vec2 tx=vec2(-v.y,v.x)*sign(R)/max(rh,1e-3),ty=-v/max(rh,1e-3)*-sign(R)*-1.;float sy=t<0.?-1.:1.;vec2 z=vec2(s,abs(t));float K=.002+.03*me;
 float fat=1.+1.5*LO,fin=1.-smoothstep(.0,.6,LO);vec3 d=blade(z,L,(.017+.012*L)*(1.+.5*LO),.006,K);au=z.y-.012*(1.+1.0*LO)*(1.-.5*s/L);aug=vec2(0.,1.);
 float D=mix(.074,.205,LO);float xo=z.x-z.y*.57735,i0=floor((xo-.03)/D+.5);float up=xo-.03-i0*D>0.?1.:-1.;
 for(int j=0;j<2;j++){float i=i0+float(j)*up;if(i<0.)continue;float xi=.03+i*D;float hh=h(uint(i*2.+(sy>0.?1.:0.)+40.),uint(sd*31.)+3u);float l=min((L-xi)*.75,.10+xi*.85)*mix(.55+.45*hh,.86+.14*hh,LO)*(1.-.7*me)*fs;l=min(l,sy*sign(R)>0.?abs(R)*.95:9.);if(l<.02)continue;
  vec2 y=z-vec2(xi,0.),b=vec2(dot(y,vec2(.5,C3)),dot(y,vec2(C3,-.5)));float st=b.y<0.?-1.:1.;b.y=abs(b.y);vec3 e=blade(b,l,.013*fat*1.15,mix(.008,.026,step(.7,hh))*(1.+.9*LO),K);
  const float d2=.045;float so=b.x-b.y*.57735,jj=clamp(floor(so/d2+.5),1.,12.),sj=jj*d2,l2=min((l-sj)*.6,.05)*(1.-me)*fin;if(l2>.008){vec2 w=b-vec2(sj,0.),g=vec2(dot(w,vec2(.5,C3)),dot(w,vec2(C3,-.5)));float s2=g.y<0.?-1.:1.;g.y=abs(g.y);vec3 f=blade(g,l2,.008,.005,K);f.yz=f.y*vec2(.5,C3)+f.z*s2*vec2(C3,-.5);e=mn(e,f,.004+K);}
  e.yz=e.y*vec2(.5,C3)+e.z*st*vec2(C3,-.5);d=mn(d,e,.005+K);float ag=b.y-.0062*smoothstep(0.,.05,l*.8-b.x);if(ag<au){au=ag;aug=st*vec2(C3,-.5);}}
 float r=length(z-vec2(L,0.));if(me>.03)d=mn(d,vec3(r-.07*me,(z-vec2(L,0.))/max(r,1e-3)),.04);
 float cv=smoothstep(px,-px,d.x);
 // clear ice has filled in between the barbs: two vanes, one toward the lamp and one away from it
 vec4 bo=vec4(0.);{float le=min((L-xo)*.75,.10+xo*.85)*(.62+.06*LO)*(1.-.8*me)*fs,al_=z.y*1.1547,cl=(xo-.03)/D,ce=floor(cl),cf=cl-ce,tn=fract(sin(ce*12.99+sy*3.7+sd*40.)*437.5);le*=(1.28-.62*cf)*(.86+.2*tn);float db=(al_-le)*.7;float bc=smoothstep(px,-px,db)*step(0.,xo)*BD;
  if(bc>0.&&cv<1.){vec2 gv=nrm(vec3(ty*sy+tx*.35,0.)).xy;vec3 nb=nrm(vec3(gv*.5+tx*(1.1*cf-.5)+(tn-.5)*.25,1.));float lb=clamp(.5+.75*dot(nb.xy,KEY.xy),0.,1.),e2=clamp(al_/max(le,.02),0.,1.);
   vec3 b=mix(vec3(.008,.060,.175),vec3(.06,.36,.74),lb*lb)*(.65+.75*e2)+max(room(nrm(vec3(-nb.xy*1.3,.8)))-vec3(.10,.15,.20),0.)*vec3(.42,.80,1.)*.6+film(e2*.5+s*.6+sd)*.03;
   b*=.72+.62*(1.-cf);b+=vec3(.62,.90,1.)*(smoothstep(.030,.004,abs(db+.012))*.55+smoothstep(.16,.0,cf)*.30)*(.3+lb);if(uV>.02){float w=fract(-uT*1.3+s/max(L,.1));w*=w*w;b+=(vec3(1.,.66,.26)*(1.-e2)*(1.-e2)*2.4+vec3(.3,.7,1.)*.5)*uV*w*w;}
   b+=vec3(1.,.6,.2)*.05*exp(-z.y*22.)*x_gold;bo=vec4(b*mix(.16,1.,uW)*.84,.84)*bc;}}
 if(cv<=0.)return bo;
 d.z*=sy;aug.y*=sy;vec2 g=d.y*tx+d.z*ty,ag=aug.x*tx+aug.y*ty;float in_=-d.x,W=mix(.16,1.,uW);
 float mi=ns(vec3(q*46.,sd*9.)),m2=ns(vec3(q*46.,sd*9.+4.));vec3 n=nrm(vec3(g*(1.25*smoothstep(.03,.008,in_)+.28)+(vec2(mi,m2)-.5)*.5,1.));
 vec3 rl=room(vec3(2.*n.z*n.xy,2.*n.z*n.z-1.)),e1=max(room(nrm(vec3(-n.xy*1.4+vec2(-.04,.06),.8)))-vec3(.10,.15,.20),0.);float lit=.5+.5*dot(nrm(vec3(g,.0)),KEY);
 vec3 c=mix(vec3(.03,.11,.20),vec3(.18,.38,.54),.15+.6*mi)*.6+e1*vec3(.75,.93,1.)*1.6+rl*.35+vec3(.60,.86,1.)*max(dot(n,KEY)-.42,0.)*.6;
 float ed=smoothstep(.014,.005,in_)*(1.-.35*LO);c*=1.-.6*smoothstep(.009,.014,in_)*smoothstep(.030,.018,in_);c=mix(c,vec3(.78,.93,1.)*(.20+3.6*lit*lit*lit*lit),ed*.8);c=mix(vec3(.012,.055,.115),c,smoothstep(-.002,.006,in_));
 vec2 gc=floor(q*30.);float gh=fract(sin(dot(gc,vec2(12.99,78.23))+sd)*43758.5);vec3 gn=nrm(n+(vec3(gh,fract(gh*57.3),.5)-.5)*1.4);c+=vec3(1.,.98,.95)*pow(max(dot(vec3(2.*gn.z*gn.xy,2.*gn.z*gn.z-1.),KEY),0.),60.)*step(.5,fract(gh*913.))*2.4;
 float ga=smoothstep(px*.7,-px*.7,au)*x_gold;if(ga>0.){float x=clamp(1.+au/.012,0.,1.);vec3 gm=nrm(vec3(ag*smoothstep(.2,.5,x)*.95+(vec2(m2,mi)-.5)*.6,1.));c=mix(c,mix(metal(gm)*(1.1+.5*LO)+vec3(.30,.17,.04)*LO,vec3(2.6,.55,.1),clamp(uA,0.,1.)), ga*.93);c+=vec3(1.,.6,.2)*ga*uSpark*1.5;if(uV>.02){float w=fract(-uT*1.3+s/max(L,.1)*1.0);c+=vec3(1.,.72,.32)*ga*uV*(2.2+4.*LO)*pow(w,6.)+vec3(.7,.9,1.)*uV*.35*pow(w,8.);}}
 c+=mix(vec3(1.,.6,.2)*.04,vec3(1.6,.32,.05)*.5,clamp(uA,0.,1.))*exp(-max(au,0.)*34.)*x_gold;
 float al=mix(.72,1.,clamp(ed+ga+smoothstep(.03,.01,in_),0.,1.));vec4 q4=vec4(max(c,0.)*W*al,al)*cv;return q4+bo*(1.-q4.a);}
mat3 M;
float hexd(vec2 p){p=abs(p);return max(p.x*C3+p.y*.5,p.y);}
// A crystal that is only its rims: steps going down into it, one inside the other, without end.
vec4 hopper(vec3 ro,vec3 rd){
 float R=x_hop,s=R*.115,f=fract(t_steps),px=1.3/(uS*max(uSize,.1)),W=mix(.16,1.,uW);vec4 c=vec4(0.);float fs=rd.z<0.?1.:-1.,az=max(abs(rd.z),.4);vec2 P0=ro.xy-rd.xy*ro.z/(fs*-az);vec2 no=vec2(ns(vec3(P0*18.,1.)),ns(vec3(P0*18.,5.)))-.5,ng=vec2(ns(vec3(P0*60.,1.)),ns(vec3(P0*60.,7.)))-.5;float ca=cos(x_roll+t_turn),sa=sin(x_roll+t_turn);
 for(int k=-1;k<8;k++){float g=float(k)+f;if(k>=0||f>.0){float gg=max(g,0.),z=-gg*x_deep*.10*R;vec2 P=ro.xy+rd.xy*(z-ro.z)/(fs*-az);P=vec2(P.x*ca-P.y*sa,P.x*sa+P.y*ca);
  float Rk=(R-g*s)*C3;float hx=hexd(P)+uV*.018*sin(hexd(P)*34.+uT*11.);float d=hx-min(Rk,R*C3);if(k==-1)d=hx-R*C3+0.;float on=smoothstep(px,-px,d)*(k==-1?1.:1.);if(on<=0.)continue;
  float ang=atan(P.y,P.x),kk=floor(ang/1.0472+.5)*1.0472;float an2=floor((ang-.5236)/1.0472+.5)*1.0472+.5236;vec2 nd=vec2(cos(an2),sin(an2));vec2 fn=vec2(nd.x*ca+nd.y*sa,-nd.x*sa+nd.y*ca);
  float in_=-d,lit=.5+.5*dot(nrm(M*vec3(-fn,.35)),KEY),dp=clamp(gg/8.,0.,1.);
  vec3 n=nrm(M*nrm(vec3(fn*(-.9*smoothstep(.03,.0,in_)+.10)+no*(mod(float(k),2.)*2.-1.)*.22,1.)));vec3 rl=room(vec3(2.*n.z*n.xy,2.*n.z*n.z-1.));
  vec3 q=mix(vec3(.055,.135,.215),vec3(.010,.035,.10),dp)*(.25+1.5*lit*lit)+rl*.3+film(gg*.17+hx*1.3+lit*.5+x_hue)*vec3(.85,.9,1.2)*(.02+.10*x_irid)*(1.-dp*.5);q+=vec3(.55,.80,1.)*.16*smoothstep(.02,.115,in_/max(s,.05)*.115)*lit*lit*(1.-dp);
  float ed=smoothstep(.022,.004,in_),dk=smoothstep(.018,.028,in_)*smoothstep(.062,.034,in_);q*=1.-.62*dk;q=mix(q,vec3(.80,.94,1.)*(.14+3.6*lit*lit*lit)*(1.-.45*dp),ed*.92);
  float rb=abs(sin(ang-kk))*length(P),ga=smoothstep(.013+px*.5,.013-px*.5,rb)*x_gold;vec3 gn=nrm(vec3(ng*(mod(float(k),2.)*2.-1.)*.55+vec2(-.12,.2),1.));q=mix(q,mix(metal(gn)*1.2,vec3(2.6,.55,.1),clamp(uA,0.,1.))*(1.-.5*dp),ga*.9);
  float al=(k==-1?.9:mix(.55,.9,dp))*on;al=max(al,max(ed,ga)*on);if(k==7||g>7.6)q=mix(q,vec3(1.,.70,.3)*(.7+1.5*uV),.5);c=c*(1.-al)+vec4(q*W*al,al);}}
 return c;}
void fronds();
void main(){o=vec4(0.);if(dot(u,u)>3.4)return;fronds();if(x_hop>.02){float ya=x_yaw+uP.x*.38,pi=x_pitch-uP.y*.30;vec3 ex=vec3(cos(ya),0.,-sin(ya)),nn=vec3(sin(ya)*cos(pi),-sin(pi),cos(ya)*cos(pi));M=mat3(ex,cross(nn,ex),nn);vec4 q=clamp(hopper(vec3(0.,0.,4.2)*M,vec3(u,-4.2)*M),0.,40.);o=o*(1.-q.a)+q;}}
void fronds(){float wf=clamp(x_fan,0.,1.),most=max(max(wf,x_bed),x_pane);if(most<.02||dot(u,u)>3.4)return;px=1.1/(uS*max(uSize,.1));vec4 c=vec4(0.);
 // one arrangement at a time: lines on a pane, feathers rooted in the desktop, or a fan from one root
 bool pane=x_pane>=most,bed=!pane&&x_bed>=most;float mw=smoothstep(.0,.3,most-(pane?max(wf,x_bed):bed?max(wf,x_pane):max(x_bed,x_pane))),xp=x_pane*mw;float F=uFace<0.?-1.:1.,n=ceil(x_fan-.01),pcv=0.,r0=0.,r1=0.;vec2 pp=vec2(0.);const float sp=.27,rh=.262;int N=pane?2:bed?11:int(n);
 LO=smoothstep(.0062,.0088,1.1/uS);BD=1.;if(pane){LO*=.3;BD=0.;}
 if(pane){vec2 p=vec2(u.x*1.06-.03*u.y,u.y-.05-.10*u.x),b=vec2(.80,1.0)*xp;vec2 e=abs(p)-b+.05;float d=length(max(e,0.))+min(max(e.x,e.y),0.)-.05,cv=smoothstep(px,-px,d);
  if(cv>0.){float in_=-d,W=mix(.16,1.,uW);float hz=ns(vec3(p*3.,1.)),fz=ns(vec3(p*19.,2.)),f2=ns(vec3(p*47.,5.)),fr=smoothstep(.34,.02,in_-.16*hz)*(.35+.65*fz);vec2 g=e.x>e.y?vec2(sign(p.x),0.):vec2(0.,sign(p.y));float lit=.5+.5*dot(nrm(vec3(g,.0)),KEY);
   vec3 q=vec3(.022,.065,.115)*(1.+.5*p.y)+vec3(.40,.58,.70)*fr*(.35+.5*f2)+film(p.x*.6-p.y*.4+hz*.5)*.035;q+=vec3(.5,.75,.95)*(smoothstep(.10,.02,abs(p.x+p.y*.55+.42))*.10+smoothstep(.03,.0,abs(p.x+p.y*.55+.22))*.08);
   float ed=smoothstep(.022,.006,in_),dk=smoothstep(.018,.028,in_)*smoothstep(.06,.034,in_);q*=1.-.6*dk;q=mix(q,vec3(.8,.94,1.)*(.2+2.6*lit*lit*lit),ed*.9);float al=mix(.62,1.,clamp(ed+dk+fr,0.,1.));c=vec4(q*W*al,al);
  }pcv=cv;pp=p;r0=floor((.80-p.y)/rh+.5);r1=(.80-p.y)/rh>r0?1.:-1.;if(cv<=0.)return;}
 float j0=floor((t_go-clamp(uFace*1.6,-1.,1.)*.1)/sp+.5);
 for(int i0=0;i0<11;i0++){if(i0>=N||(!pane&&c.a>.9))break;int i=pane?i0:N-1-i0;float k=float(i),L=0.,cu=.03,sd=0.,me=0.,fs=1.,gr=0.,ag=9.;vec2 q=vec2(0.);
  if(pane){float r=r0+k*r1;if(r<0.||r>6.)continue;ag=mod(t_line-r,9.);gr=clamp(ag,0.,1.);float m=smoothstep(7.6,9.,ag);q=pp-vec2(-.68,.80-r*rh);L=(1.02+.32*h(uint(int(r)),13u))*xp*gr*(1.-m);sd=.1+r*.13;me=m*.6;fs=.34;}
  else{float an;vec2 at;
   if(bed){ // they stand still while the picture goes by, grow where it is going and melt where it was
    float fc=clamp(uFace*1.6,-1.,1.),j=j0+float(5-i),rx=j*sp-t_go;uint w=uint(int(j)+4000);float h1=h(w,3u);sd=h(w,5u);float fr=rx*fc;gr=smoothstep(1.28-.50*x_blean,.35-.42*x_blean,fr)*smoothstep(-1.35,-.35,fr)*smoothstep(1.5,1.15,abs(rx));me=smoothstep(-.1,-.8,fr)*.9;an=1.5708-fc*(x_blean+(h1-.5)*.7);at=vec2(rx,x_fy);L=(1.-.30*uWind-.2*max(uImp,0.))*mw*x_bed*x_flen*(.72+.40*sd)*gr;cu=-fc*min(x_curl*(.6+.8*h1),max(1.65-abs(an-1.5708),.1)/max(L,.4));{float ex=(abs(cu)<.02?cos(an)*L:(sin(an+cu*L)-sin(an))/cu)*fc;L*=clamp((1.27-.25*sd-fr)/max(ex,.05),0.,1.);}} // its tip, bent as it is, stays in the picture and over the ground
   else{float f1=((n-1.)*.5-k)/max((n-1.)*.5,1.),am=clamp(x_fan-k,0.,1.);an=x_fdir-f1*x_fspan;at=vec2(x_fx,x_fy);float g=x_fsel>2.?1.:exp(-pow(abs(f1-x_fsel)*1.5,2.));me=clamp(x_melt+(1.-g)*.9*step(x_fsel,2.),0.,1.)*.8;
    L=(1.-.30*uWind-.2*max(uImp,0.))*mw*x_flen*am*(1.-.28*abs(f1))*(.22+.78*g)*(1.+.05*sin(t_age*.5+k*2.));cu=x_curl*(abs(f1)<.01?1.:mix(1.,sign(f1)*abs(f1)*1.6,x_fsym));sd=h(uint(i),21u);}
   q=u-at;if(dot(q,q)>(L+.12)*(L+.12))continue;float ca=cos(an),sa=sin(an);q=vec2(q.x*ca+q.y*sa,-q.x*sa+q.y*ca);}
  vec4 f=feather(q,L,cu,sd,me,fs);
  if(pane){c.rgb=c.rgb*(1.-f.a)+f.rgb;c.a=max(c.a,f.a);if(ag<1.){float g2=length(q-vec2(L,0.));c.rgb+=(vec3(1.,.72,.3)*(.0016/(g2*g2+.0009))+vec3(1.,.9,.7)*smoothstep(.028,.018,g2))*min(1.,gr*8.)*(1.-smoothstep(.9,1.,gr));}}
  else c+=f*(1.-c.a);}
 if(pane)c*=pcv;
 o=clamp(c,0.,40.);}
`;

  const PLATE = String.raw`
mat3 M;mat2 MA;vec2 G,GN;float BI,TA,TG,LK,MK,au,wet,sdk;vec2 aug;
vec3 blade(vec2 p,float l,float w0,float w1,float k){float f=clamp(p.x/max(l*.75,.04),0.,1.);vec3 a=vec3(p.y-mix(w0,w1,f),0.,1.),b=vec3(dot(p-vec2(l,0.),vec2(C3,.5)),C3,.5);return mx(mx(a,b,k),vec3(-p.x-w0,-1.,0.),k);}
// One crystal in its own plane. Folded onto one arm; every arm has its own length.
vec3 flake(vec2 p,float R,float len){
 float ckd=9.;if(x_crack>.01){float a1=9.,a2=9.;int id=0;vec2 s1=vec2(0.),s2=vec2(0.);for(int i=0;i<7;i++){float f=float(i),g=f*2.39996+.7,rr=.30*sqrt(f+.4)*1.05;vec2 s=vec2(cos(g),sin(g))*rr;float q=dot(p-s,p-s);if(q<a1){a2=a1;s2=s1;a1=q;s1=s;id=i;}else if(q<a2){a2=q;s2=s;}}
   vec2 e=s1-s2;ckd=(a2-a1)*.5/max(length(e),1e-3)+.02*(ns(vec3(p*9.,3.))-.5);uint u1=uint(id);vec2 of=(vec2(h(u1,31u),h(u1,32u))-.5)*.26+s1*.24;float ja=(h(u1,33u)-.5)*.35*x_crack;p-=of*x_crack+s1;p=vec2(p.x*cos(ja)-p.y*sin(ja),p.x*sin(ja)+p.y*cos(ja))+s1;}
 float a=atan(p.y,p.x),k=floor(a/1.0471976+.5),th=k*1.0471976,c=cos(th),s=sin(th);vec2 q=vec2(p.x*c+p.y*s,-p.x*s+p.y*c);
 float id=mod(k+6.,6.),odd=mod(id,2.);vec2 ad=MA*vec2(c,s);
 TA=x_aim*clamp(dot(ad,GN)*8.-6.9,0.,1.);float ph=fract(t_age*.021+id*.618),ho=smoothstep(.72,.84,ph)*(1.-smoothstep(.86,1.,ph))*x_live*(1.-TA); // the arm that points does not melt
 float L=len*(1.-x_tri*.6*odd)*max(1.+BI*dot(ad,G),.12)*(1.+x_live*.06*sin(t_age*.37+id*2.4))*(1.-.42*ho);L*=1.+.34*TA;
 float back=clamp(-dot(ad,G)*BI*1.4,0.,1.);MK=clamp(x_melt+ho+back,0.,1.);float K=.004+.045*MK;
 q.x-=x_split;q.y-=x_bend*q.x*q.x*(1.-2.*odd);float sy=q.y<0.?-1.:1.;q.y=abs(q.y);LK=L;
 float tip=clamp((L-q.x)*4.,0.,1.);
 // the arm, ending in a broad plate
 float w=.042+.012*MK;vec3 d=blade(q,L,w,w*.8,K);
 float lw=x_leaf*min(L*.22,.17);d=mn(d,blade(q-vec2(L*.70,0.),L*.30,.03,max(lw,.02),K),K);
 au=q.y-.022*(.5+.5*tip)*smoothstep(0.,.05,max(L-.05,R*.93)-q.x);aug=vec2(0.,1.);
 TG=(q.x-L+.27)*TA;
 // side branches, 60 degrees off, the oldest the longest; each stops where the next arm has taken the vapour
 const float D=.158;float xo=q.x-q.y*.57735,i0=floor((xo-.10)/D+.5);float up=xo-.10-i0*D>0.?1.:-1.;
 for(int j=0;j<2;j++){float i=i0+float(j)*up;if(i<1.)continue;float xi=.10+i*D;uint u1=uint(i+20.);float hh=h(u1,7u),h2=h(u1,uint(id*2.+(sy>0.?1.:0.))+11u);
  float l=min((L-xi)*.92,(xi+x_split*.6)*.93)*(.74+.26*hh)*(.9+.1*h2)*x_side*(1.-.75*MK);if(l<.035)continue;
  vec2 z=q-vec2(xi,0.);vec2 b=vec2(dot(z,vec2(.5,C3)),dot(z,vec2(C3,-.5)));float st=b.y<0.?-1.:1.;b.y=abs(b.y);
  float bw=.026+.006*MK,lf=mix(bw*.8,min(.086,l*.36),x_leaf*step(.42,hh));vec3 e=blade(b,l,bw,lf,K);
  if(x_fern>.02){float d2=.075,so=b.x-b.y*.57735,jj=clamp(floor(so/d2+.5),1.,9.),sj=jj*d2,l2=min((l-sj)*.62,.092)*x_fern*(1.-MK);
   if(l2>.015){vec2 y=b-vec2(sj,0.);vec2 g=vec2(dot(y,vec2(.5,C3)),dot(y,vec2(C3,-.5)));float s2=g.y<0.?-1.:1.;g.y=abs(g.y);vec3 f=blade(g,l2,.013,.012,K*.5);f.yz=f.y*vec2(.5,C3)+f.z*s2*vec2(C3,-.5);e=mn(e,f,.006+K*.5);}}
  e.yz=e.y*vec2(.5,C3)+e.z*st*vec2(C3,-.5);d=mn(d,e,.008+K);
  float ag=b.y-.0125*smoothstep(0.,.04,l*.86-b.x);if(ag<au){au=ag;aug=st*vec2(C3,-.5);}
 }
 // meltwater on the end of it
 wet=MK;if(MK>.02){vec2 z=q-vec2(L-.02,0.);float r=length(z);d=mn(d,vec3(r-.075*MK,z/max(r,1e-3)),.05);}
 d.z*=sy;aug.y*=sy;d.yz=vec2(d.y*c-d.z*s,d.y*s+d.z*c);aug=vec2(aug.x*c-aug.y*s,aug.x*s+aug.y*c);
 // the plate in the middle: three axes, so that it may also be a triangle
 if(R>.01){vec2 n1=vec2(C3,.5),n2=vec2(0.,1.),n3=vec2(-C3,.5);float a1=dot(p,n1),a2=dot(p,n2),a3=dot(p,n3);float Ra=R*C3*(1.-.3*x_tri),Rb=R*C3*(1.+.25*x_tri);
  vec3 e=vec3(a1-Ra,n1);e=mx(e,vec3(-a2-Ra,-n2),K);e=mx(e,vec3(a3-Ra,n3),K);e=mx(e,vec3(-a1-Rb,-n1),K);e=mx(e,vec3(a2-Rb,n2),K);e=mx(e,vec3(-a3-Rb,-n3),K);sdk=e.x;d=mn(d,e,.006+K);}else sdk=9.;
 if(x_crack>.01){float g=ckd-.030*min(x_crack,1.3);if(g<au){au=g;aug=vec2(0.);}}
 return d;}
// Light in it: clear, so nearly all of what is seen is bent light at slopes, lines and edges.
vec4 ice(vec3 d,vec2 p,vec2 sl,float R,float len,float px,float fs,float wall,float bk){
 float in_=-d.x,W=mix(.16,1.,uW);
 float bv=.038;float sp=1.45*(1.-smoothstep(bv*.35,bv,in_))+mix(.30,.10,smoothstep(.09,.2,in_));if(wall>.5)sp=4.;
 float ln=smoothstep(.007,.001,abs(in_-.062))+.6*smoothstep(.006,.001,abs(in_-.09));
 float cr=0.,cr2=0.,tone=1.,fil=0.;if(sdk<0.){float x=-sdk,g=.088,bi=floor(x/g+.5),y=x-bi*g;float bh=h(uint(int(bi)+3),17u);tone=.72+.62*bh;fil=bh;cr=smoothstep(.011,.004,abs(y-.005));cr2=smoothstep(.013,.004,abs(y+.011));
  float a=atan(p.y,p.x),k=a/1.0471976-.5;k=abs(fract(k+.5)-.5)*1.0471976*length(p);float ps=clamp((x-.03)/max(R*.70,.05),0.,1.),pw=R*.20*sin(ps*3.1416)*(1.-.35*ps),pt=k-pw;
  float st=step(.001,ps)*step(ps,.999);cr=mix(cr,cr*.35,st*step(pt,0.));cr=max(cr,smoothstep(.013,.004,abs(pt))*st);cr2=max(cr2*mix(1.,.4,st*step(pt,0.)),smoothstep(.014,.004,abs(pt+.016))*st);tone*=1.+.55*st*smoothstep(0.,-.02,pt);fil+=.35*st*step(pt,0.);
  float w6=abs(fract(a/1.0471976*3.)-.5);cr2=max(cr2,.35*smoothstep(.10,.02,w6)*step(0.,pt)*smoothstep(.02,.08,x)*smoothstep(.2,.4,length(p)/max(R,.1)));}
 vec2 mic=vec2(ns(vec3(p*21.,2.)),ns(vec3(p*21.,9.)))-.5;
 vec2 gr=d.yz*(sp+.55*ln+.7*cr)+mic*mix(.34,.12,smoothstep(.03,.12,in_));vec3 n=nrm(M*nrm(vec3(gr,1.)*vec3(1.,1.,fs)));
 vec2 bn=n.xy-M[2].xy*fs;vec3 rf=nrm(vec3(-bn*1.5*(1.+wet*.6)+vec2(-.04,.06),.8));
 float nv=clamp(n.z,0.,1.),fr=.04+.96*pow(1.-nv,4.);
 vec3 e1=max(room(rf)-vec3(.10,.15,.20),0.),e2=room(nrm(vec3(2.*n.z*n.xy,2.*n.z*n.z-1.)));
 float r=length(p)/max(len,.3);
 vec3 tint=mix(vec3(.035,.10,.19),vec3(.16,.33,.47),.5+.5*dot(n,KEY));tint=mix(tint,tint*vec3(.55,.68,.82),smoothstep(0.,.14,in_));
 vec3 c=tint*vec3(.72,.9,1.05)*.85*tone+e1*vec3(.72,.92,1.)*1.5+e2*fr*2.;
 vec3 ir=film(r*.9+n.x*.7-n.y*.5+in_*3.5*(1.-step(sdk,0.))+fil*.9+x_hue);c+=ir*vec3(.9,.95,1.1)*(.03+.17*x_irid)*(1.-.6*smoothstep(0.,.03,.03-in_));
 c*=1.-.62*cr2;c+=vec3(.7,.9,1.)*(ln*.4+cr*.62)*(.35+1.3*max(dot(d.yz,(vec3(KEY.xy,0.)*M).xy),0.));
 // light going over it, under the outline: on white the outline is all that holds the arm
 float gle=x_gleam+uSpark*.8;if(gle>.01){float g=(M*vec3(p,0.)).x*.8+(M*vec3(p,0.)).y*.6,ph=fract(t_sweep)*4.6-2.3;c+=(vec3(.75,.93,1.)*.22+c*1.6)*exp(-pow((g-ph)/.20,2.))*gle;}
 // the outline: a bright thread, and the dark one beside it
 float lit=.5+.5*dot(nrm(M*vec3(d.yz,0.)),KEY);float ed=smoothstep(.025,.012,in_),dk=smoothstep(.020,.030,in_)*smoothstep(.056,.034,in_);
 if(wall>.5){dk=0.;ln=0.;c=tint*.45+e1*vec3(.7,.9,1.)*.6+e2*1.3;ed=0.;}c*=1.-.7*dk;c=mix(c,vec3(.80,.94,1.)*(.16+3.4*lit*lit*lit),ed*.92);
 if(wall<.5)c=mix(vec3(.012,.055,.115),c,smoothstep(.0,.011,in_));
 c+=vec3(.5,.8,1.)*bk;
 // facets that catch the lamp
 vec2 gc=floor(p*34.);float gh=fract(sin(dot(gc,vec2(12.99,78.23)))*43758.5),gh2=fract(gh*57.3),gh3=fract(gh*913.7);vec3 gn=nrm(n+vec3(gh2-.5,gh3-.5,0.)*1.1);float gl=pow(max(dot(vec3(2.*gn.z*gn.xy,2.*gn.z*gn.z-1.),KEY),0.),90.)*step(.55,gh);
 vec2 gf=abs(fract(p*34.)-.5);c+=vec3(1.,.98,.95)*gl*2.6*smoothstep(.5,.2,gf.x+gf.y);
 // gold in the ribs
 float gt=clamp(TG*40.,0.,1.)*clamp((in_-.018)*160.,0.,1.),ga=max(smoothstep(px*.8,-px*.8,au)*step(.004,in_),gt)*x_gold;if(ga>.0){float x=clamp(1.+au/.017,0.,1.);x=(smoothstep(.30,.42,x)*.85+.5*smoothstep(.7,1.,x))*(1.-gt);vec2 gm=vec2(ns(vec3(p*70.,2.)),ns(vec3(p*70.,9.)))-.5;vec3 gn2=nrm(M*nrm(vec3(aug*x+gm*.42+mic*.35,1.)*vec3(1.,1.,fs)));vec3 g=metal(gn2);if(uA>.01)g=mix(g,hot(1.-clamp(1.+au/.024,0.,1.),ns(vec3(p*13.,uT*.35))*.7+gm.x*.5+.15),clamp(uA,0.,1.));c=mix(c,g+vec3(1.,.60,.15)*gt*.6,ga*.96);}
 c+=mix(vec3(1.,.62,.2)*.05,vec3(1.5,.16,.02)*.5,clamp(uA,0.,1.))*exp(-max(au,0.)*24.)*x_gold;
 
 float al=mix(.58,1.,clamp(max(max(ed,dk*.95),ga)+.35*ln+.5*cr+bk+smoothstep(.10,.0,in_)*.35+dot(e1,vec3(.3))*.6+wall,0.,1.));
 return vec4(max(c,0.)*W*al,al);}
// The column two plates stand on: clear, with the gold in its middle.
vec4 axle(vec3 ro,vec3 rd,float z0,float z1){float r=.115*x_axle,px=1.1/(uS*max(uSize,.1));vec2 dd=rd.xy;float qa=max(dot(dd,dd),1e-6),qb=dot(ro.xy,dd),of=(ro.x*dd.y-ro.y*dd.x)/sqrt(qa),x=of/r;float cv=smoothstep(r+px,r-px,abs(of));if(cv<=0.||qa<2e-3)return vec4(0.);
 float s=sqrt(max(1.-x*x,0.)),t=-(qb+s*r*sqrt(qa))/qa;vec3 p=ro+rd*t;float pz=px*max(abs(rd.z)/sqrt(qa),1.);cv*=clamp((min(p.z-z0,z1-p.z))/pz+.5,0.,1.);if(cv<=0.)return vec4(0.);
 float a=atan(p.y,p.x),k=floor(a/1.0472+.5)*1.0472;vec3 n=nrm(M*vec3(cos(k),sin(k),0.)),n0=nrm(M*vec3(p.xy,0.));vec3 rl=room(vec3(2.*n.z*n.xy,2.*n.z*n.z-1.)),e1=max(room(nrm(vec3(-n.xy*1.3,.5)))-vec3(.1,.15,.2),0.);float fr=.05+.95*pow(1.-clamp(n0.z,0.,1.),3.);
 vec3 c=vec3(.035,.10,.17)+e1*1.4+rl*fr*1.6;float ed=smoothstep(.10,.02,abs(abs(a-k)-.5236));c+=vec3(.7,.9,1.)*ed*.4;float ga=smoothstep(.22,.15,abs(x+.05))*x_gold;c=mix(c,metal(nrm(vec3(x*3.,.2,1.)))*1.3,ga);c*=1.-.5*smoothstep(.75,.95,abs(x));float W=mix(.16,1.,uW);return vec4(c*W,1.)*cv*mix(.8,1.,ga);}
vec4 plate(vec2 v,float z0,float rl,float R,float len,float hh){
 vec3 ro=vec3(0.,0.,4.2)*M,rd=vec3(v,-4.2)*M;float fs=rd.z<0.?1.:-1.,az=max(abs(rd.z),.35);float zf=z0+fs*hh*.5;
 vec2 P=ro.xy+rd.xy*(zf-ro.z)/(fs*-az);vec2 sl=rd.xy/az*hh;float cr=cos(rl),sr=sin(rl);mat2 Q=mat2(cr,-sr,sr,cr);P=Q*P;sl=Q*sl;mat3 M0=M;M=M*mat3(cr,-sr,0.,sr,cr,0.,0.,0.,1.);MA=mat2(M)*(1.-x_aim)+mat2(cr,sr,-sr,cr)*x_aim;
 float px=1.1/(uS*max(uSize,.1)),B=len*(1.4+.75*x_aim)+x_split+.1;if(max(B,R*1.1)<length(P)-.2){M=M0;return vec4(0.);}
 float sn=max(length(sl),1e-4),t=0.,md=9.,bk=0.;vec3 d=vec3(9.,0.,0.),f=d;vec2 pp=P;vec4 o=vec4(0.);int st=0;bool isw=false;float au0=9.,k0=9.;vec2 ag0=vec2(0.);float wt=0.;
 for(int i=0;i<8;i++){vec3 e=flake(P+sl*t,R,len);
  if(st==0){if(e.x<md){md=e.x;d=e;pp=P+sl*t;au0=au;ag0=aug;k0=sdk;wt=wet;}if(e.x<px*.5||t>=1.||i==6){st=1;if(md>px)break;if(t>0.){isw=true;break;}t=.8;}else{if(e.x*.75>sn*(1.-t)+px*2.)break;t=min(t+max(e.x*.8,.008)/sn,1.);}}
  else{float x=abs(e.x+.012);bk=smoothstep(.013,.002,x)*.30*smoothstep(-.01,.03,-d.x);break;}}
 bool wl=isw&&md<px*.5;float cv=wl?1.:smoothstep(px,-px,md);if(cv>0.){au=au0;aug=ag0;sdk=k0;wet=wt;o=ice(vec3(wl?-.004:min(d.x,-.001),d.yz),pp,sl,R,len,px,fs,wl?1.:0.,bk)*cv;}
 M=M0;return o;}
void main(){
 o=vec4(0.);if(dot(u,u)>3.4||max(x_arm,x_plate)<.03)return;
 float ya=x_yaw+uP.x*.38,pi=x_pitch-uP.y*.30;vec3 ex=vec3(cos(ya),0.,-sin(ya)),nn=vec3(sin(ya)*cos(pi),-sin(pi),cos(ya)*cos(pi));M=mat3(ex,cross(nn,ex),nn);
 G=uP+uVel*.2;GN=G/max(length(G),.05);BI=x_bias+.10*min(length(uVel),1.)+.22*uSpark; // moving, it is longer in front; touched, toward the hand
 float RL=x_roll+t_turn;if(x_aim>.01){float w=atan(uP.y,uP.x+1e-5)-RL;RL+=(w-floor(w/1.0471976+.5)*1.0471976)*x_aim*smoothstep(.05,.3,length(uP));}
 vec4 c=vec4(0.);
 vec3 ro=vec3(0.,0.,4.2)*M,rd=vec3(u,-4.2)*M;bool fw=rd.z<0.;
 // a tower of plates, or two stars grown together 30 degrees apart; one turns into the other without a jump
 float tw=clamp(x_twin,0.,1.),sk=clamp(x_stack,0.,3.)*(1.-tw);int N=max(sk>.01?int(ceil(sk-.01))+1:1,tw>.01?2:1);
 for(int i=0;i<4;i++){if(i>=N)break;int k=fw?i:N-1-i;float f=float(k),am=k==0?1.:max(clamp(sk-f+1.,0.,1.),k==1?tw:0.);
  float z=mix((min(f,sk)-.5*sk)*x_gap,(f-.5)*.07,tw);float w=x_wave>.01?mix(1.,.30+.70*smoothstep(-.7,.8,sin(t_layer*1.5-f*1.35)),x_wave):1.;
  if(x_axle>.01&&sk>.01&&(fw?k>0:k<N-1)){float e=x_gap*clamp(sk-f+(fw?1.:0.),0.,1.),z0=fw?z-e:z,z1=z0+e;vec4 a=axle(ro,rd,z0,z1)*(1.-tw);c=c*(1.-a.a)+a;}
  float sc=am*w;vec4 q=plate(u,z,RL+f*mix(x_step,.5236,tw),x_plate*sc,max(x_arm,0.)*sc*(1.-.30*uWind-.26*max(uImp,0.)),.06);c=c*(1.-q.a)+q;}
 o=clamp(c,0.,40.);}
`;

  const COLUMNS = String.raw`
mat3 M;float px;int mode;float mw,flp;
// Six sides that may lean in, six facets of a point (or one flat end), and the foot. They come in pairs across three axes, so they are taken three at a time.
vec3 ax(vec2 v){return vec3(v.x*C3+v.y*.5,v.y,v.y*.5-v.x*C3);}
void cut(vec3 df,vec3 f0,inout float tn,inout float tf){df=mix(df,vec3(1e-5),lessThan(abs(df),vec3(1e-5)));vec3 t=-f0/df;bvec3 e=lessThan(df,vec3(0.));vec3 a=mix(vec3(-9.),t,e),b=mix(t,vec3(99.),e);tn=max(tn,max(a.x,max(a.y,a.z)));tf=min(tf,min(b.x,min(b.y,b.z)));}
// the two faces that are nearest
void two(float f,int j,inout float e1,inout float e2,inout int id){if(f>e1){e2=e1;e1=f;id=j;}else e2=max(e2,f);}
void near(vec3 p,float l,float r,float tp,float k,out float e1,out float e2,out int id){e1=-9.;e2=-9.;id=0;vec3 a=abs(ax(p.xy)),f=(a+k*p.z-r*C3)*inversesqrt(1.+k*k),g=(a*tp+p.z-l)*inversesqrt(1.+tp*tp);
 two(f.x,0,e1,e2,id);two(f.y,1,e1,e2,id);two(f.z,2,e1,e2,id);two(g.x,3,e1,e2,id);two(g.y,4,e1,e2,id);two(g.z,5,e1,e2,id);two(-p.z,6,e1,e2,id);}
vec3 face(int id,vec3 s,float tp,float k){if(id==6)return vec3(0.,0.,-1.);int m=id%3;vec2 n=(m==0?vec2(C3,.5):m==1?vec2(0.,1.):vec2(-C3,.5))*(s[m]<0.?-1.:1.);return id<3?vec3(n,k):vec3(n*tp,1.);}
void leave(vec3 t,int j,inout float tf,inout int id){if(t.x<tf){tf=t.x;id=j;}if(t.y<tf){tf=t.y;id=j+1;}if(t.z<tf){tf=t.z;id=j+2;}}
// Where column i stands, which way, how long and how thick. An arrangement never slides into another: it melts, and the next one grows.
void rod(int i,out vec3 b,out vec3 a,out float l,out float r){float f=float(i);uint n=uint(i);float h1=h(n,3u),h2=h(n,5u),am=clamp(x_rods-f,0.,1.);b=vec3(0.);a=vec3(0.,1.,0.);l=0.;r=x_rad*(.72+.5*h2);
 if(am*mw<.01)return;
 if(mode==0){float q=sqrt((f+.12)/max(x_rods,1.)),g=f*2.39996+t_gyre;vec2 e=vec2(cos(g),sin(g));b=vec3(e.x*q*x_disc,max(x_foot,-1.18-uOff.y),e.y*q*x_disc);a=vec3(e.x*q*x_flare,1.,e.y*q*x_flare);if(x_burst>.001)a=mix(a,sph(min((f+.5)/max(x_rods,1.),1.),fract(f*.381966)+.1),min(x_burst,1.));
  a=nrm(a);a=nrm(a-vec3(clamp(uVel.x,-1.5,1.5)*.24*(1.-clamp(x_burst,0.,1.)),0.,0.));b=mix(b,vec3(0.)+a*.05,clamp(x_burst,0.,1.));
  l=x_col*(1.-.42*q*(1.-x_burst))*(1.-x_var*h1)+x_pump*sin(t_beat*(1.4+.8*h2)+h1*TAU);}
 else if(mode==1){float g=f*TAU/12.+t_gyre,o=mod(f,2.);vec2 e=vec2(cos(g),sin(g));b=vec3(e.x*x_disc,x_foot,e.y*x_disc);a=nrm(vec3(e.x*x_flare,1.,e.y*x_flare));l=x_col*(1.-x_var*o)*(1.+x_pump*sin(t_beat*2.-f*1.05));am=clamp((x_rods-f*.3)*.5,0.,1.);}
 else if(mode==2){float sp=.22,sh=fract(t_go/sp),id=f-6.-sh,wd=f+floor(t_go/sp);float X=id*sp;uint w=uint(int(wd)+4000);h1=h(w,3u);h2=h(w,5u);float fr=X*uFace;
  float gr=smoothstep(1.22,.62,fr)*smoothstep(-1.25,-.55,fr);b=vec3(X,x_foot+x_arch*(1.-X*X*.8),0.);
  float dv=abs(id);float vk=uT*9.,vn=floor(vk);uint vi=uint(int(dv*1.0)+7);float vo=uV*(.30+.85*mix(h(vi,uint(int(vn))),h(vi,uint(int(vn)+1)),smoothstep(0.,1.,vk-vn)));l=x_col*(1.-x_var*h1)*(1.+x_pump*sin(t_beat*2.-dv*.9))+uM*vo*2.*(1.-dv*.1)*smoothstep(7.,5.,dv);r=x_rad*(.85+.25*h2);am=gr*clamp(x_rods*.4,0.,1.);b.y-=(1.-x_mid)*0.+l*.5*x_mid;}
 else{float m=max(min(x_rods,6.),1.),g=t_gyre*1.6+f*TAU/m;float big=.62+.12*sin(t_gyre*.7+f*2.);vec3 c=vec3(cos(g)*x_disc,sin(g)*x_disc*mix(.62,.92,clamp(x_burst,0.,1.))+.12*sin(g*2.+f)*(1.-clamp(x_burst,0.,1.)),sin(g)*.55);
  float tu=t_gyre*2.1+f*1.7;a=nrm(vec3(sin(tu)*.9,cos(tu),.5*sin(tu*.7+f)));float up=.5+.5*sin(g+.6);l=x_col*(.35+.75*up);r=x_rad*(.75+.35*up);b=c-a*l*.5;}
 b.y*=flp;a.y*=flp;l*=am*mw*(1.-.30*uWind-.26*max(uImp,0.));r*=smoothstep(0.,.25,l);}
vec4 hexice(vec3 ro,vec3 rd,vec3 b,vec3 a,float l,float r,float t0,float sd){
 vec3 U=nrm(cross(a,vec3(.13,.21,.97))),V=cross(a,U);mat3 K=mat3(U,V,a);vec3 O=(ro-b)*K,D=rd*K;float tp=x_tip*1.6,k=x_taper*r*C3/max(l,.05);
 vec3 p=O+D*t0;float e1,e2;int id;near(p,l,r,tp,k,e1,e2,id);vec3 n=nrm(face(id,ax(p.xy),tp,k));
 float edge=-e2,capz=n.z;
 // into the ice, across it, and out of the far side
 vec3 R=nrm(D),m=n;float rgh=ns(vec3(p.xy*30.,p.z*14.+sd*9.))-.5;m=nrm(n+vec3(rgh*.10,-rgh*.06,(fract(p.z*9.+sd)-.5)*.10*(1.-abs(n.z))));vec3 T=refract(R,m,.763);float tf=9.;id=5;
 // of each pair of faces only the one the ray goes toward is taken as the way out
 vec3 pa=ax(p.xy),ta=ax(T.xy),sg=mix(vec3(1.),vec3(-1.),lessThan(ta,vec3(0.)));{vec3 d1=abs(ta)+k*T.z,d2=abs(ta)*tp+T.z,far=vec3(99.);
  leave(mix(far,(r*C3-pa*sg-k*p.z)/d1,greaterThan(d1,vec3(1e-4))),0,tf,id);leave(mix(far,(l-pa*sg*tp-p.z)/d2,greaterThan(d2,vec3(1e-4))),3,tf,id);if(T.z<-1e-4&&p.z/-T.z<tf){tf=p.z/-T.z;id=6;}}
 tf=max(tf,0.);vec3 n2=nrm(face(id,sg,tp,k)),p2=p+T*tf;float g1,g2;near(p2,l,r,tp,k,g1,g2,id);
 vec3 X=refract(T,-n2,1.31);if(dot(X,X)<.01)X=reflect(T,n2);
 mat3 V2=M*K;vec3 nv=V2*m,xv=V2*X;float c1=clamp(nv.z,0.,1.),fr=.04+.96*pow(1.-c1,4.);
 vec3 lt=max(room(nrm(vec3(xv.xy*1.25,abs(xv.z)*.8+.05)))-vec3(.08,.12,.16),0.),rl=room(vec3(2.*nv.z*nv.xy,2.*nv.z*nv.z-1.));
 float W=mix(.16,1.,uW);vec3 ab=exp(-tf*vec3(3.4,1.35,.75));
 vec3 c=mix(vec3(.018,.055,.10),vec3(.07,.15,.22),clamp(tf/.3,0.,1.))*(.5+.7*c1)+lt*ab*2.4*(.75+.5*ns(vec3(p.xy*9.,p.z*3.)))+rl*fr*2.4+max(dot(nv,KEY),0.)*vec3(.05,.09,.12);
 // the hollow that columns have at their ends, and the gold wire along the axis, both seen through the face
 vec2 td=T.xy;float q2=max(dot(td,td),1e-5),tm=clamp(-dot(p.xy,td)/q2,0.,tf);vec3 pm=p+T*tm;float rm=length(pm.xy);
 float hd=min(l*.42,r*2.6),hz=(pm.z-(l-hd))/hd,hr=rm-r*.55*hz;float ho=smoothstep(.012,.002,abs(hr))*step(0.,hz)*step(hz,1.)*(1.-smoothstep(.0,.5,x_tip));c+=vec3(.65,.88,1.)*ho*.45;c*=1.-.25*smoothstep(.0,-.02,hr)*step(0.,hz)*(1.-x_tip);
 float bub=0.;{float zc=floor(pm.z/.07),bh=h(uint(int(zc)+60),uint(sd*10.)+3u);vec2 bc=vec2(rm-r*.45*bh,pm.z-(zc+.5)*.07);float rb=.003+.009*bh*bh,q=length(bc);bub=(smoothstep(rb*.45,rb*.1,abs(q-rb*.6))+smoothstep(rb*.4,0.,length(bc+vec2(rb*.3,-rb*.3))))*step(.62,bh);}c+=vec3(.7,.9,1.)*bub*.22;
 float bk=smoothstep(.016,.003,-g2);c+=vec3(.5,.8,1.)*bk*.32*(1.-smoothstep(0.,1.2,tf));
 float gw=min(.016,r*.2),ga=smoothstep(gw+px*.6,gw-px*.6,rm)*smoothstep(l*.93,l*.88,pm.z)*step(.02,pm.z)*x_gold;
 if(ga>0.){vec2 pd=vec2(-td.y,td.x)/sqrt(q2);float s=clamp(dot(pm.xy,pd)/gw,-1.,1.);vec3 gn=nrm(V2*vec3(pd*s-td/sqrt(q2)*sqrt(max(1.-s*s,0.)),.25*(ns(vec3(pm.z*60.,sd,s*3.))-.5)));vec3 g=metal(vec3(gn.xy,abs(gn.z)));if(uA>.01)g=mix(g,hot(1.-abs(s),ns(vec3(pm.z*9.,sd*7.,uT*.4))),clamp(uA,0.,1.));c=mix(c,g*1.15,ga*.92);}
 c+=mix(vec3(1.,.6,.2)*.05,vec3(1.6,.16,.02)*.5,clamp(uA,0.,1.))*exp(-max(rm-gw,0.)*22.)*x_gold;c+=vec3(1.,.56,.16)*(x_ember+uSpark*.6)*(1.6*exp(-max(rm-gw,0.)*20.)+.35)*smoothstep(1.1,.0,pm.z/max(l,.1)-.15);
 // flat ends are terraced; the sides are ruled across by the way they grew
 if(capz>.9){float hx=max(max(abs(dot(p.xy,vec2(C3,.5))),abs(p.y)),abs(dot(p.xy,vec2(-C3,.5))));c+=vec3(.6,.85,1.)*smoothstep(.007,.001,abs(fract(hx/.045)-.5)*.045)*.35+vec3(.10,.17,.22);}
 vec3 ir=film(p.z*1.1+nv.x+nv.y*.6+sd);c+=ir*fr*.35*(.4+x_irid);
 float ew=min(.0095,r*.12),ed=smoothstep(ew+px*.5,ew*.4,edge),dk=smoothstep(ew*.9,ew*1.6,edge)*smoothstep(ew*3.6,ew*2.,edge);c*=1.-.6*dk;
 float lit=.5+.5*dot(nrm(nv+vec3(-.2,.25,0.)),KEY);float al2=ns(vec3(p.xy*5.+sd*9.,p.z*4.5));c=mix(c,vec3(.80,.94,1.)*(.10+4.2*pow(max(lit,0.),6.)*smoothstep(.15,.8,al2))+lt*.5,ed*.85);
 vec3 fg=floor(vec3(p.xy*26.,p.z*20.));float gh=fract(sin(dot(fg,vec3(12.99,78.23,37.7))+sd)*43758.5);vec3 gn=nrm(nv+(vec3(gh,fract(gh*57.3),.5)-.5)*1.3);c+=vec3(1.,.98,.94)*pow(max(dot(vec3(2.*gn.z*gn.xy,2.*gn.z*gn.z-1.),KEY),0.),80.)*step(.6,fract(gh*913.))*2.2;
 float al=mix(.66,1.,clamp(ed+dk*.9+ga+bk*.4+fr+dot(lt,vec3(.3)),0.,1.));return vec4(c*W*al,al);}
void main(){o=vec4(0.);if(x_rods<.02||dot(u,u)>3.4)return;
 float w1=x_crown,w2=x_row,w3=x_orbit;mode=0;mw=1.-max(w1,max(w2,w3));if(w1>max(mw,max(w2,w3))){mode=1;mw=w1;}else if(w2>max(mw,w3)){mode=2;mw=w2;}else if(w3>mw){mode=3;mw=w3;}mw=mode==0?smoothstep(.93,.995,mw):smoothstep(.5,.95,mw);
 flp=x_flip>.5?-1.:1.;mw*=smoothstep(.0,.42,abs(x_flip-.5));if(mw<.01)return;
 float ya=x_cyaw+uP.x*.3,pi=x_see-uP.y*.2;vec3 ex=vec3(cos(ya),0.,-sin(ya)),nn=vec3(sin(ya)*cos(pi),-sin(pi),cos(ya)*cos(pi));M=mat3(ex,cross(nn,ex),nn);
 vec3 ro=vec3(0.,0.,4.2)*M,rd=vec3(u,-4.2)*M;px=1.1/(uS*max(uSize,.1));float dd=dot(rd,rd);
 // a sphere round all of them: most of the picture is outside it
 {float L=max(x_col+abs(x_pump),0.)+uM*uV*1.6,fl=x_flare/sqrt(1.+x_flare*x_flare);vec3 bc=vec3(0.);float br;if(mode==2)br=9.;else if(mode==3)br=x_disc*1.1+L*.6+.4;else{float bu=clamp(x_burst,0.,1.);bc=vec3(0.,(x_foot+L*.45)*flp,0.)*(1.-bu);br=mix(length(vec2(x_disc+L*fl,L*.58)),L,bu)+x_rad*1.3+.05+L*.05*min(abs(uVel.x),1.5);bc.x-=(1.-bu)*L*.11*clamp(uVel.x,-1.5,1.5);}
  vec3 w=ro-bc;float bq=dot(w,rd);if(dot(w,w)-bq*bq/dd>br*br)return;if(mode<2&&x_burst<.01){float R=x_disc+L*fl+x_rad*1.4+L*.24*min(abs(uVel.x),1.5)+px*2.,c=ro.x*rd.z-ro.z*rd.x;if(c*c>R*R*dot(rd.xz,rd.xz))return;}if(mode==2&&(u.y>x_foot+max(x_arch,0.)+L*(1.-.5*x_mid)+.35||u.y<x_foot-L*.5*x_mid-.35))return;}
 // the two nearest
 float t1=99.,t2=99.,cv1=0.,cv2=0.;int i1=-1,i2=-1;
 for(int i=0;i<18;i++){if(float(i)>=max(x_rods,(mode==1||mode==2)?13.:0.)||(mode==1&&i>11)||(mode==2&&i>12))break;vec3 b,a;float l,r;rod(i,b,a,l,r);if(l<.012)continue;
  // is it anywhere near this ray
  vec3 w=ro-b;float ad=dot(a,rd),A=dd-ad*ad,wa=dot(w,a),wd=dot(w,rd);float s=A>1e-4?clamp((wa*dd-wd*ad)/A,0.,l):0.;float tt=(s*ad-wd)/dd;vec3 cl=w+rd*tt-a*s;if(dot(cl,cl)>(r+px*2.)*(r+px*2.))continue;
  vec3 U=nrm(cross(a,vec3(.13,.21,.97))),V=cross(a,U);mat3 K=mat3(U,V,a);vec3 O=w*K,D=rd*K;float tp=x_tip*1.6,k=x_taper*r*C3/max(l,.05),tn=-9.,tf=99.;
  vec3 oa=ax(O.xy),da=ax(D.xy);cut(da+k*D.z,oa+k*O.z-r*C3,tn,tf);cut(k*D.z-da,k*O.z-oa-r*C3,tn,tf);cut(da*tp+D.z,oa*tp+O.z-l,tn,tf);cut(D.z-da*tp,O.z-oa*tp-l,tn,tf);cut(vec3(-D.z),vec3(-O.z),tn,tf);
  float gap=(tf-tn)*4.2;if(gap<=0.)continue;float cv=clamp(gap/(px*3.),0.,1.);
  if(tn<t1){t2=t1;i2=i1;cv2=cv1;t1=tn;i1=i;cv1=cv;}else if(tn<t2){t2=tn;i2=i;cv2=cv;}}
 vec4 c=vec4(0.);
 for(int k=0;k<2;k++){int i=k==0?i1:i2;if(i<0||c.a>.86)break;vec3 b,a;float l,r;rod(i,b,a,l,r);vec4 g=hexice(ro,rd,b,a,l,r,k==0?t1:t2,h(uint(i),9u))*(k==0?cv1:cv2);if(k==1)g.rgb*=.8;c+=g*(1.-c.a);}
 o=clamp(c,0.,40.);}
`;

  const DUST = String.raw`out vec4 vC;void main(){uint n=uint(gl_VertexID);float a=h(n,1u),b=h(n,2u),c=h(n,3u),k=fract(t_mote*(.10+.12*c)+a);vec3 s=sph(b,h(n,4u));float r=mix(.35,1.55,pow(k,.7));vec3 p=s*r*vec3(1.,.95,.7)+vec3(x_dustx*k,x_dusty*k-.0,0.);p.x+=.06*sin(uT*.7+a*40.);p.xy-=uVel*.22*k;
 float tw=pow(.5+.5*sin(uT*(2.+5.*c)+a*90.),14.);float l=(x_dust+uSpark*.9)*smoothstep(0.,.12,k)*smoothstep(1.,.55,k)*(.12+1.6*tw);gl_Position=l<.004?vec4(9.,9.,9.,1.):proj(p);gl_PointSize=max(1.6,uS*(.010+.016*c)*(1.+tw));
 vec3 q=mix(vec3(.70,.90,1.),vec3(1.,.78,.40),step(.72,c));vC=vec4(mix(q,vec3(1.,.4,.14),clamp(uA,0.,1.))*l*1.5,1.);}`;

  const def = {
    id: "rime",
    name: "Rime",
    collection: "The Matter",
    description: "Frost with gold in its veins. It never moves: it grows on one side and melts on the other, and so gets where it is going.",
    color: "#a8dcf6",
    bloom: 0.5,
    exposure: 1.35,
    pool: [0.42, 0.9, 1.45],
    feel: { lean: 0, squash: 0 }, // ice does not bend; what is loose, the water and the dust, hangs back instead
    channels: {
      arm: { rest: 1.27, hz: 1.3, damping: 0.8 },
      aim: { rest: 0, hz: 4.5, damping: 1 }, // one arm turned exactly the way it looks, longest, gold at its end
      side: { rest: 1, hz: 1.3, damping: 0.85 },
      fern: { rest: 0.7, hz: 1.3, damping: 0.9 },
      leaf: { rest: 0.7, hz: 1.4, damping: 0.85 },
      plate: { rest: 0.40, hz: 1.4, damping: 0.8 },
      live: { rest: 1, hz: 1 },
      bias: { rest: 0.12, hz: 1.4, damping: 0.8 },
      tri: { rest: 0, hz: 1.2, damping: 0.9 },
      melt: { rest: 0, hz: 1.6, damping: 0.9 },
      split: { rest: 0, hz: 2.2, damping: 0.6 },
      bend: { rest: 0, hz: 1.4, damping: 0.7 },
      stack: { rest: 0, hz: 1.4, damping: 0.8 },
      yaw: { rest: -0.42, hz: 1.2, damping: 0.8 },
      pitch: { rest: 0.42, hz: 1.2, damping: 0.8 },
      roll: { rest: 0.26, hz: 1.2, damping: 0.85 },
      gold: { rest: 1, hz: 2 },
      irid: { rest: 0.4, hz: 1.5 },
      hue: { rest: 0, hz: 1 },
      age: { rest: 1, hz: 1.5, flow: true },
      rods: { rest: 0, hz: 3, damping: 1 },
      col: { rest: 0.8, hz: 1.7, damping: 0.7 },
      rad: { rest: 0.13, hz: 1.7, damping: 0.85 },
      disc: { rest: 0.45, hz: 1.5, damping: 0.85 },
      flare: { rest: 0.7, hz: 1.6, damping: 0.6 },
      burst: { rest: 0, hz: 1.5, damping: 0.8 },
      var: { rest: 0.4, hz: 1.5 },
      tip: { rest: 0, hz: 1.5 },
      taper: { rest: 0, hz: 1.5 },
      pump: { rest: 0, hz: 1.5 },
      foot: { rest: -0.6, hz: 1.5 },
      arch: { rest: 0, hz: 1.5 },
      mid: { rest: 0, hz: 2 },
      crown: { rest: 0, hz: 2.6, damping: 1 },
      row: { rest: 0, hz: 2.6, damping: 1 },
      orbit: { rest: 0, hz: 2.6, damping: 1 },
      flip: { rest: 0, hz: 2.6, damping: 1 },
      cyaw: { rest: 0.3, hz: 1.2, damping: 0.8 },
      see: { rest: 0.4, hz: 1.2, damping: 0.8 },
      gyre: { rest: 0, hz: 1.2, flow: true },
      beat: { rest: 0, hz: 1.4, flow: true },
      go: { rest: 0, hz: 6, damping: 1, flow: true },
      lens: { rest: 0, hz: 1.8, damping: 0.7 },
      pool: { rest: 0, hz: 1.3, damping: 0.9 },
      block: { rest: 0, hz: 1.6, damping: 0.8 },
      lift: { rest: 0, hz: 1.6, damping: 0.6 },
      tumble: { rest: 0, hz: 3, flow: true }, // the block turns over
      set: { rest: 1, hz: 2, damping: 1 }, // and lies flat again, the short way round
      core: { rest: 0, hz: 1.4, damping: 0.85 },
      band: { rest: 0, hz: 1.5, flow: true },
      splash: { rest: 0, hz: 2.6, damping: 0.55 },
      spike: { rest: 0, hz: 2.6, damping: 0.6 },
      spy: { rest: -0.95, hz: 2 },
      spx: { rest: 0, hz: 2 },
      sway: { rest: 0, hz: 1.6, damping: 0.35 },
      star: { rest: 0, hz: 1.8 },
      drip: { rest: 0, hz: 2 },
      drop: { rest: 1, hz: 2, flow: true },
      dripw: { rest: 0.6, hz: 2 },
      dripy: { rest: -0.7, hz: 2 },
      fan: { rest: 0, hz: 1.6, damping: 0.9 },
      fdir: { rest: 1.5708, hz: 1.6, damping: 0.8 },
      fspan: { rest: 1, hz: 1.6, damping: 0.8 },
      fx: { rest: 0, hz: 1.6, damping: 0.9 },
      fy: { rest: -0.9, hz: 1.6, damping: 0.9 },
      flen: { rest: 1.4, hz: 1.5, damping: 0.75 },
      curl: { rest: 0.4, hz: 1.6, damping: 0.6 },
      fsel: { rest: 3, hz: 2 },
      fsym: { rest: 1, hz: 2 },
      bed: { rest: 0, hz: 3, damping: 0.9 },
      blean: { rest: 0.3, hz: 2 },
      crack: { rest: 0, hz: 3, damping: 0.6 },
      hop: { rest: 0, hz: 1.4, damping: 0.8 },
      deep: { rest: 1, hz: 1.5 },
      steps: { rest: 0.12, hz: 1.5, flow: true },
      twin: { rest: 0, hz: 1.3, damping: 0.9 },
      gap: { rest: 0.24, hz: 1.7, damping: 0.6 },
      step: { rest: 0.35, hz: 1.4, damping: 0.8 },
      wave: { rest: 0, hz: 2 },
      layer: { rest: 0, hz: 1.5, flow: true },
      axle: { rest: 0, hz: 1.6 },
      turn: { rest: 0, hz: 1, flow: true },
      gleam: { rest: 0, hz: 1.5 },
      sweep: { rest: 0.12, hz: 1.5, flow: true },
      dome: { rest: 0, hz: 1.4, damping: 0.9 },
      ember: { rest: 0, hz: 2 },
      pane: { rest: 0, hz: 1.5, damping: 0.8 },
      line: { rest: 0, hz: 2, flow: true },
      dust: { rest: 0, hz: 2 },
      dusty: { rest: -0.3, hz: 2 },
      dustx: { rest: 0, hz: 2 },
      mote: { rest: 1, hz: 2, flow: true },
    },
    layers: [
      { kind: "field", fragment: ICE + SOLID },
      { kind: "field", fragment: ICE + FROND },
      { kind: "field", fragment: ICE + PLATE },
      { kind: "field", fragment: ICE + COLUMNS },
      { kind: "points", count: 150, vertex: DUST },
    ],
    still: {
      flourish: 4, survey: 2.6, settle: 3.4, yawn: 1.4, collapse: 0.62, wake: 0.9, "poke-left": 0.3, "poke-right": 0.3, annoyed: 0.85, double: 0.42, jump: 0.26, wave: 0.62, "mini-enter": 0.75, "mini-enter-sleep": 2.2, read: 4.2,
    },

    // It attends to a side by growing there: long arms and feathers that way, meltwater on the other.
    look: (x, y, t) => ({ ...star(t), gazeX: x, gazeY: y, aim: 1, provoke: 0.8, bias: 0.5, arm: 0.82, leaf: 1, x: -x * 0.3, y: -y * 0.24, fan: 3, fdir: Math.atan2(y, x), fspan: 0.5, fx: x * 0.24, fy: y * 0.24, flen: 0.93 + 0.03 * wave(t, 0.23), curl: 0.35, yaw: 0, pitch: 0.12 }),

    stages: {
      idle: (t) => star(t),
      // The whole growth, as in a film: down to the seed, a plate, arms out of its six corners, broad plates on the arms.
      flourish: (t) => ({
        arm: 1.27 - 1.2 * hold(t, 0, 0.8, 1.7, 3), plate: 0.4 - 0.26 * hold(t, 0.1, 0.8, 1, 1.6) + 0.34 * hold(t, 1.1, 2, 4.8, 5.8), side: 1 - 0.55 * hold(t, 0.4, 1, 4.6, 5.8), leaf: 0.7 + 1.1 * hold(t, 0.4, 1, 4.6, 5.8), fern: 0.7 - 0.7 * hold(t, 0.4, 1, 4.6, 5.8),
        pitch: 0.42 - 0.32 * hold(t, 0.2, 1.4, 4.6, 5.8), yaw: -0.42 + 0.5 * hold(t, 0.2, 1.8, 4.6, 5.8), irid: 0.4 + 0.8 * hold(t, 1, 2.4, 4.4, 5.6), gleam: 0.8 * hold(t, 2.6, 3, 4, 4.6), sweep: 0.5, live: 0, bias: 0, dust: 0.5 * hold(t, 2.4, 3, 4, 5), wander: 0,
      }),
      // A lens of clear ice in a ring of six small crystals goes over the room; the gold behind it is large.
      survey: (t) => { const k = hold(t, 0, 0.8, 5.6, 6.4); return { ...star(t), size: 1 - 0.06 * k, arm: 1.27 - 0.65 * k, split: 0.8 * k, plate: 0.4 * (1 - k), side: 1 - 0.3 * k, leaf: 0.7 + 0.5 * k, lens: 0.76 * k, star: k, yaw: -0.42 + 0.5 * k, pitch: 0.42 - 0.4 * k, live: 1 - k, bias: 0.12 * (1 - k), gazeX: 0.75 * wave(t, 0.17), gazeY: 0.3 * wave(t, 0.23), track: 0.1, wander: 0 }; },
      // A capped column: one plate becomes two, and a column of ice grows between them.
      settle: (t) => { const k = hold(t, 0, 0.9, 6, 6.9), g = hold(t, 0.7, 2.6, 5, 6.3); return { ...star(t), arm: 1.27 - 0.95 * k, plate: 0.4 + 0.45 * k, stack: k, gap: 0.05 + 1.1 * g, axle: 2 * k, pitch: 0.42 - 1.42 * k, yaw: -0.42 + 0.7 * k, step: 0.12, turn: 0.35 * k, live: 1 - k, bias: 0, wander: 0.2 }; },
      // A meadow of hoar that comes up before it and melts behind it.
      roam: (t, b) => ({ ...gone(t), bed: 1, flen: 1.75, blean: -0.05, curl: 0.12, go: b.vx, fy: -1.1, track: 0, wander: 0 }),

      // A crystal that is only its rims, step inside step, going down without end.
      think: (t) => ({ ...gone(t), think: 0.7, hop: 1.16 + 0.03 * wave(t, 0.12), deep: 1.15, steps: 0.34, pitch: 0.3 + 0.12 * wave(t, 0.07), yaw: -0.3 + 0.22 * wave(t, 0.05), irid: 0.8, hue: 0.3 + 0.15 * wave(t, 0.06), turn: 0.05, wander: 0.4, track: 0.2 }),
      // One: plate upon plate on a gold pin, each growing as the one below it melts.
      "work-1": (t) => ({ ...tower, track: 0.2, wander: 0.2 }),
      // Two: the tower stands in a causeway of columns that rise and sink like pistons.
      "work-2": (t) => ({ ...tower, y: 0.42, arm: 0.86, plate: 0.6, stack: 2, gap: 0.42, rods: 12, disc: 0.88, flare: 0, rad: 0.21, col: 0.74, var: 0.45, pump: 0.14, beat: 1.5, foot: -1.5, see: 0.5, track: 0.1, wander: 0.2 }),
      // Three and more: feathers, columns and tower all at once.
      "work-3": (t) => ({ ...tower, y: 0.56, arm: 0.72, plate: 0.5, stack: 1, gap: 0.5, layer: 3, turn: 0.6, rods: 7, disc: 0.36, flare: 0.22, rad: 0.13, col: 1.15, var: 0.4, tip: 0.9, pump: 0.28, beat: 3, foot: -1.65, see: 0.5, fan: 2, fdir: 1.5708 + 0.26 * wave(t, 0.55), fspan: 1.2, fy: -1.45, flen: 1.72 + 0.12 * wave(t, 1.1), curl: 0.3, dust: 0.8, dusty: 0.8, mote: 2, track: 0.1, wander: 0.1 }),
      // Three columns in the air. Each is long at the top of its round and nearly gone at the bottom.
      juggle: (t) => ({ ...star(t), arm: 0.4, plate: 0.2, leaf: 1.2, side: 0.4, rods: 3, orbit: 1, burst: 1, disc: 1.12, col: 0.8, rad: 0.2, gyre: 1.1, live: 0, turn: 0.5, track: 0.1, wander: 0.2 }),
      "juggle-2": (t) => ({ ...star(t), arm: 0.62, plate: 0.22, side: 0.7, twin: 1, rods: 6, orbit: 1, disc: 1.12, col: 0.62, rad: 0.14, tip: 1, gyre: 1.9, live: 0, turn: 1, dust: 0.5, track: 0, wander: 0.1 }),

      // The plate has cracked, and the gold runs red-hot in the cracks.
      error: (t) => { const s = beat(t, 1.3, 5); return { alarm: 1, crack: 0.95 + 0.4 * s, arm: 0.98, plate: 0.86, side: 0.35, leaf: 0.5, fern: 0, live: 0, melt: 0.12, bias: 0, pitch: 0.3, yaw: -0.3, tilt: 7, y: -0.06, x: 0.018 * wave(t, 13) * s, drip: 0.9, dripw: 0.6, dripy: -0.55, drop: 1.3, track: 0.1, wander: 0 }; },
      // Done: two great crystals grown together at 30 degrees, twelve arms, and light going over them.
      attention: (t) => ({ arm: 1.36 + 0.03 * wave(t, 0.4), plate: 0.44, twin: 1, side: 1.05, leaf: 1, pitch: 0.12 + 0.06 * wave(t, 0.21), yaw: -0.12 + 0.16 * wave(t, 0.17), live: 0, bias: 0, irid: 1.1, gleam: 1.2, sweep: 0.62, dust: 1, mote: 1.4, turn: 0.06, track: 0.2, wander: 0 }),
      // It calls: needles all round it, longer at every call.
      notification: (t) => { const k = beat(t, 1.25, 3); return { ...bare, arm: 0.36, plate: 0.2, side: 0.2, live: 0, rods: 16, burst: 1, col: 0.98 + 0.56 * k, ember: 0.9 * k, rad: 0.135, tip: 1, taper: 0.35, var: 0.25, gyre: 0, see: 0.2, cyaw: 0.2, size: 1.08 + 0.05 * k, dust: 0.3 + 0.9 * k, mote: 1.6, gleam: 0.6 * k, track: 0.9, wander: 0 }; },
      // A fan of hoar that is grown at one edge while it melts at the other, and so goes to and fro like a broom.
      sweep: (t) => ({ ...gone(t), fan: 7, fspan: 1.0, flen: 2.05, fsel: 1.15 * wave(t, 0.36), fy: -0.98, fx: 0.1 * wave(t, 0.36, -0.12), curl: 0.4 * wave(t, 0.36, 0.2), fsym: 0, dust: 0.7, dustx: 0.9 * wave(t, 0.36, 0.2), dusty: -0.4, track: 0, wander: 0 }),
      // A block of glacier ice with gold frozen in it, borne up on columns.
      carry: (t) => ({ ...gone(t), block: 1.3, star: 1.1, lift: 0.36 + 0.03 * wave(t, 0.9), rods: 9, disc: 0.52, flare: 0.06, rad: 0.18, col: 0.9, var: 0.08, pump: 0.13, beat: 2.8, foot: -1.12, see: 0.32, cyaw: 0.3 + 0.14 * wave(t, 0.11), track: 0.1, wander: 0.2 }),

      // A bud of twelve needles opens as wide as it can, breathes out, and closes.
      yawn: (t) => { const k = hold(t, 0, 0.35, 2.3, 2.85), o = hold(t, 0.4, 1.6, 1.85, 2.7); return { ...star(t), arm: 1.27 * (1 - k), plate: 0.4 * (1 - k), crown: k, rods: 14 * k, disc: 0.2 + 0.12 * o, flare: 0.04 + 1.5 * o, col: 1.1, rad: 0.21, var: 1, tip: 0.6, taper: -0.35, foot: -0.72, see: 0.5, cyaw: 0, gazeX: 0, gazeY: 0, lens: 0.35 * o, star: o, ember: 0.12 * o, dust: 1.1 * hump(t, 1, 1.65, 2.5), dusty: 1.3, light: 1 - 0.2 * ease(t, 3), track: 0, wander: 0 }; },
      // Warm and heavy: it lies down in the air, its corners round, and drips.
      doze: (t) => ({ arm: 1.14 + 0.03 * wave(t, 0.1), plate: 0.55, side: 0.6, fern: 0, leaf: 1, melt: 0.62 + 0.06 * wave(t, 0.1), live: 0, bias: 0, pitch: -1.02 + 0.05 * wave(t, 0.1), yaw: 0.15, y: -0.42 + 0.03 * wave(t, 0.1), light: 0.8, drip: 0.8, dripw: 0.5, dripy: -0.42, drop: 0.45, rate: 0.7, track: 0.1, wander: 0 }),
      // The arms go to water, the water drops, throws up a crown, and lies still.
      collapse: (t) => ({ ...bare, arm: 1.1 * (1 - ease(t, 0.35)) - 0.9 * hump(t, 0.2, 0.4, 0.7), plate: 0.4 * (1 - ease(t, 0.4)) - 0.3 * hump(t, 0.2, 0.4, 0.7), pitch: -1.02, melt: ease(t, 0.2), y: -0.55 * (1 - smooth(0.35, 0.65, t)), splash: 0.85 * hump(t, 0.22, 0.55, 1.1), pool: 1.04 * smooth(0.15, 0.98, t), dome: 0.09 * smooth(0.9, 1.5, t), star: smooth(0.7, 1.4, t), ember: 0.3 * smooth(0.9, 1.5, t), see: 0.4, light: 1 - 0.3 * smooth(0.6, 1.5, t), live: 0, track: 0, wander: 0 }),
      // The frost has melted: a puddle and a few beads, and what is left of its gold glows as slowly as breath.
      sleep: (t) => ({ ...bare, pool: 1.04, dome: 0.09 + 0.02 * wave(t, 0.09), star: 1, ember: 0.32 + 0.28 * wave(t, 0.09), see: 0.5, light: 0.68, rate: 0.6, track: 0, wander: 0 }),
      // The puddle shoots up in needles, and the needles become a star.
      wake: (t) => { const k = 1 - smooth(0.8, 1.25, t); return { ...star(t), y: -0.25 * (1 - ease(t, 0.9)), arm: 1.27 * smooth(0.3, 1.15, t) - 0.9 * (1 - smooth(0.05, 0.3, t)), plate: 0.4 * smooth(0.35, 1.1, t), pool: 1.04 - 1.35 * ease(t, 0.5), dome: 0.09 * (1 - ease(t, 0.4)), star: 1 - ease(t, 0.4), rods: 11 * k * ease(t, 0.12), burst: smooth(0.3, 0.6, t), disc: 0.6, flare: 1.1, col: 1.35 * k, rad: 0.13, tip: 1, foot: -1.02, see: 0.42, dust: hump(t, 0.2, 0.7, 1.5), dusty: 0.9, light: 0.7 + 0.3 * ease(t, 0.5), live: 0, track: 0.3, wander: 0 }; },

      // Held by the top, it hangs: a star lying flat, icicles under it, and drops flung off behind.
      drag: (t, b) => ({ size: 1.12, arm: 0.5, plate: 0.82, side: 0.4, leaf: 1.1, fern: 0, live: 0, bias: 0, pitch: 1.14, yaw: 0.1, y: 0.62, tilt: clamp(b.vx * 4.5, -24, 24), flip: 1, rods: 11, disc: 0.58, flare: 0.05, foot: 0.03, col: 1.3, rad: 0.13, var: 0.5, tip: 1, taper: 0.82, see: -0.24, cyaw: 0.1, drip: 1, dripw: 0.45, dripy: -1.05, drop: 1.6, track: 0, wander: 0, ground: 0 }),
      "poke-left": (t) => poke(t, -1),
      "poke-right": (t) => poke(t, 1),
      // Three bare blades and hot gold, flaring three times.
      annoyed: (t) => { const k = 1 - smooth(1.6, 2.15, t), s = beat(t, 0.55, 3); return { ...star(t), alarm: 0.62 * k, tri: k, arm: 1.27 + (0.34 * s - 0.06) * k, plate: 0.4 + (0.16 + 0.12 * s) * k, side: 1 - (0.82 - 0.25 * s) * k, fern: 0.7 * (1 - k), leaf: 0.7 * (1 - k), bend: 0.4 * k * s, size: 1 + 0.13 * k * s - 0.03 * k, roll: 0.26 + 0.26 * k, pitch: 0.42 - 0.3 * k, yaw: -0.42 + 0.3 * k, live: 1 - k, bias: 0.1, x: 0.014 * wave(t, 11) * k * s, dust: 0.8 * k * s, mote: 2.4, track: 1, wander: 0 }; },
      // Its six arms leave it, each a crystal of its own, turn, and come home.
      double: (t) => ({ ...star(t), size: 1 - 0.07 * hump(t, 0, 0.38, 1.2), split: 0.52 * hump(t, 0.05, 0.38, 1.15), arm: 1.27 - 0.42 * hump(t, 0, 0.35, 1.2), leaf: 0.7 + 0.8 * hump(t, 0, 0.35, 1.2), turn: 3.4 * hump(t, 0, 0.3, 1.3), pitch: 0.42 - 0.3 * hump(t, 0, 0.3, 1.4), yaw: -0.42 + 0.4 * hump(t, 0, 0.3, 1.4), dust: 1.2 * hump(t, 0.9, 1.15, 1.8), gleam: hump(t, 1, 1.2, 1.8), mote: 2, live: 0, bias: 0, wander: 0 }),

      // A bridge of ice: the piers stand up ahead of it and are gone behind it, and it rolls along the top.
      walk: (t, b) => ({ arm: 0.74, plate: 0.34, side: 0.8, leaf: 1, fern: 0.3, live: 0, bias: 0, y: 0.4, pitch: 0.12, yaw: b.facing * 0.5, turn: b.vx * 1.35, rods: 13, row: 1, disc: 0.88, col: 0.7, var: 0.1, pump: 0.05, beat: 0.5, rad: 0.135, foot: -1.42, arch: 0.14, see: 0.3, cyaw: 0.12, go: b.vx, track: 0, wander: 0 }),
      // Frost racing over a pane: feathers laid flat by their own speed.
      run: (t, b) => ({ ...gone(t), bed: 1, flen: 1.85, blean: 0.45 + 0.3 * clamp(b.speed / 2.6, 0, 1), curl: 0.6, go: b.vx, fy: -0.95, drip: 0.7, dripw: 0.9, dripy: -0.6, drop: 2, dust: 0.8, dustx: -b.facing * 0.8, mote: 2.2, track: 0, wander: 0 }),
      // Water leaps out of its own crown and leaves the ground: a spindle of ice with its tip in front and its foot melting away in drops.
      // At the top it draws together into one round drop with the gold in it; coming down, crystals open out of it toward the landing.
      jump: (t, b) => { const r = clamp(1.35 * b.vy / (1.3 + Math.abs(b.vy)), -1, 1), up = Math.max(r, 0), down = Math.max(-r, 0), top = 1 - Math.max(up, down), air = smooth(0.08, 0.32, t), spike = (0.14 * (1 - smooth(0, 0.3, down)) + 0.88 * up) * ease(t, 0.14); return { ...gone(t), splash: 0.72 * hump(t, 0, 0.1, 0.36), spike, spy: -0.85 + air * (0.95 - 0.95 * spike), lens: (0.14 * up + 0.52 * top + 0.34 * down) * air, star: 1 - 0.8 * up, ember: 0.12 * top, sway: 0, drip: 0.9 * up, dripw: 0.16, dripy: -0.75, drop: 3, y: 0.1,
        rods: t < 0.12 ? -14 : 9 * smooth(0.02, 0.12, down) * smooth(0.2, 0.3, t), flip: t < 0.14 ? 0 : 1, col: 1.55 * smooth(0.05, 0.9, down), disc: 0.24, flare: 1.1, rad: 0.17, var: 0.3, tip: 1, taper: 0.35, foot: -0.12, see: -0.2, tilt: clamp(b.vx * 9, -20, 20) * r, dust: 0.5 * down, track: 0, wander: 0, ground: 0 }; },
      // A hailstone, with the ice it leaves in the air still standing over it.
      fall: (t, b) => ({ ...gone(t), size: 1.12, block: 1.08, melt: 0.35, star: 1.05, lift: -0.56, tumble: 4.2, set: 0, rods: 10, disc: 0.4, flare: 0.22, foot: -0.16, col: 0.95 + 0.5 * clamp(-b.vy / 3, 0, 1), pump: 0.3, beat: 9, rad: 0.11, var: 0.45, tip: 1, taper: 0.9, see: 0.35, cyaw: -0.2, dust: 1, dusty: 1.6, mote: 3, track: 0, wander: 0, ground: 0 }),
      // One long feather grows up and curls to one side, then the other.
      wave: (t) => { const k = hold(t, 0, 0.3, 1.65, 2.15); return { ...star(t), arm: 1.27 - 0.85 * k, plate: 0.4 - 0.15 * k, y: -0.62 * k, live: 1 - k, fan: k, fx: 0, fy: -0.35 * k, flen: 0.2 + 1.7 * k, fdir: 1.5708 + 0.25 * wave(t, 0.95) * k, fspan: 0, curl: 0.8 * wave(t, 0.95) * k + 0.02, fsym: 1, track: 0, wander: 0 }; },
      // A druse: clear points of ice grown out of the edge it sits on.
      perch: (t) => ({ ...gone(t), rods: t < 0.07 ? 36 : 15, row: t < 0.09 ? -4 : 0, flip: t < 0.1 ? -3 : 0, pump: 0.06, beat: 0.45, disc: 0.40, flare: 1.12, rad: 0.165, col: 2.2 + 0.03 * wave(t, 0.13), var: 0.42, tip: 1, foot: t < 0.09 ? -2.4 : -1.06, see: 0.38, cyaw: 0.3 + 0.12 * wave(t, 0.06), dust: 0.3, wander: 0.8 }),

      "mini-idle": (t) => ({ ...star(t), x: -0.55, size: 0.7, bias: 0.2, gazeX: -0.9, gazeY: 0.1, yaw: -0.1, track: 0.3, wander: 0.2, ground: 0 }),
      // Feathers creep in from the edge of the screen and draw back into a star.
      "mini-enter": (t) => { const k = 1 - smooth(0.9, 1.5, t); return { ...star(t), x: -0.55 + 0.19 * k, size: 0.7 + 0.2 * k, arm: 1.27 * (1 - k), plate: 0.4 * (1 - k), fan: 5 * k, fdir: 3.1416, fspan: 0.95, fx: 1, fy: 0, flen: 0.2 + 1.9 * ease(t, 0.5), curl: 0.35, live: 0, gazeX: -0.9, track: 0, wander: 0, ground: 0 }; },
      "mini-enter-sleep": (t) => ({ ...miniAsleep(t), arm: 1.27 * (1 - smooth(0.25, 0.65, t)) - 0.5 * hump(t, 0.5, 0.75, 1.2), plate: 0.4 * (1 - smooth(0.3, 0.7, t)) - 0.2 * hump(t, 0.5, 0.75, 1.2), pitch: -1.1, melt: 0.7 * ease(t, 0.4), y: 0.3 - 0.65 * hold(t, 0, 0.1, 0.55, 1.1), pool: 0.96 * smooth(0.1, 0.65, t), x: -0.62 + 0.12 * ease(t, 1) }),
      "mini-crabwalk": (t, b) => ({ ...gone(t), x: -0.54, y: 0.2, size: 0.62, rods: 13, row: 1, col: 1.6, var: 0.55, tip: 1, rad: 0.14, foot: -0.95, see: 0.35, cyaw: 0, go: b.vx, track: 0, wander: 0, ground: 0 }),
      "mini-peek": (t) => ({ ...bare, x: -0.42 * ease(t, 0.5), lens: 0.62, star: 1, gazeX: -0.35, gazeY: 0.15 * wave(t, 0.3), track: 0.5, wander: 0, near: 0.3, ground: 0 }),
      "mini-working": (t) => ({ ...tower, x: -0.55, size: 0.64, track: 0, wander: 0.1, ground: 0 }),
      "mini-alert": (t) => { const k = beat(t, 1, 3); return { ...bare, x: -0.47 - 0.08 * k, alarm: 0.5, arm: 0.3, plate: 0.18, live: 0, rods: 16, burst: 1, col: 0.74 + 0.46 * k, ember: 0.5 * k, rad: 0.09, tip: 1, taper: 0.35, var: 0.25, see: 0.2, dust: 0.8 * k, gazeX: -0.6, track: 0.2, wander: 0, ground: 0 }; },
      "mini-happy": (t) => ({ x: -0.58, y: 0.05 * Math.abs(wave(t, 0.6)), size: 0.6, arm: 1.34, plate: 0.42, twin: 1, side: 1, leaf: 1, pitch: 0.1, yaw: 0.14 * wave(t, 0.3), live: 0, bias: 0, irid: 1.1, gleam: 1.2, sweep: 0.7, dust: 1, turn: 0.12, track: 0, wander: 0, ground: 0 }),
      "mini-sleep": (t) => miniAsleep(t),

      // Seven feathers stand open like a shell toward the sound, and what they hear runs down their gold.
      listen: (t) => ({ ...gone(t), fan: 7, fdir: 0.42, fspan: 1.3, fx: -0.74, fy: -0.42, flen: 1.75, curl: 0.45, fsym: 1, voice: 0.8 + 0.2 * wave(t, 0.8), dust: 0.4, dustx: -0.9, track: 0.2, wander: 0.2 }),
      // Columns side by side, each as long as the voice is loud there.
      speak: (t) => ({ ...bare, speak: 1, rods: 13, row: 1, disc: 0.86, col: 0.34, var: 0.15, rad: 0.115, mid: 1, foot: 0, see: 0.26, cyaw: 0.2 + 0.1 * wave(t, 0.1), pump: 0.12, beat: 1.2, track: 0.3, wander: 0.2 }),
      // A frosted pane. A bead of gold goes along a line and leaves it written in frost.
      read: (t) => ({ ...bare, pane: 1, line: 0.85, track: 0, wander: 0 }),
      // A core drilled out of old ice: the years go by in it, back and back, and some of them are gold.
      remember: (t) => ({ ...bare, think: 0.4, core: 1.1, band: 0.62, cyaw: 0.34 + 0.12 * wave(t, 0.07), see: 0.16, tilt: -9 + 3 * wave(t, 0.09), track: 0, wander: 0.2 }),
      // A crystal grown wrong: three arms that bend, and cannot agree which way.
      confused: (t) => ({ tri: 0.85, y: 0.08, bend: 0.38 * wave(t, 0.3), arm: 1.32, plate: 0.6, side: 1.15, leaf: 1.3, fern: 0.7, live: 0, bias: 0.15, gazeX: 0.8 * wave(t, 0.23), gazeY: 0.6 * wave(t, 0.31), tilt: 16 * wave(t, 0.23), pitch: 0.15, yaw: 0.2 * wave(t, 0.19), track: 0.2, wander: 0 }),
    },
  };

  root.NyxPresences[def.id] = def;
  if (typeof module !== "undefined" && module.exports) module.exports = def;
})(typeof globalThis !== "undefined" ? globalThis : null);
