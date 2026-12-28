"use strict";

// Maw: a small black hole with a burning disc. Its gravity bends the light behind it up over the top, so it is never seen whole.
// What it does, it does by eating, by tearing its own disc, and by what it lets back out.

(function initMaw(root) {
  const { NyxPresence } = root;
  const { clamp, lerp, smooth, beat, hump, ease, wave, TAU } = NyxPresence.tools;

  // Both layers count in horizon radii, 5.3 to a body unit. N: where the disc faces (z toward us); A, B: the disc's own axes; NB: the
  // outer half of a torn disc, which rolls around the inner one.
  const SPACE = String.raw`
#define PI 3.14159265
#define UNIT 5.3
#define SPLIT 3.35
#define STRIDE .62
vec3 N,A,B,NB;float M;
void axes(vec3 n,out vec3 a,out vec3 b){float k=1./max(1.+n.z,.03),c=-n.x*n.y*k;a=vec3(1.-n.x*n.x*k,c,-n.x);b=vec3(c,1.-n.y*n.y*k,-n.y);}
void space(){float ti=x_face+uP.y*.28*(1.-clamp(x_aim,0.,1.)),ro=-.16+uP.x*.3*(1.-clamp(x_aim,0.,1.));vec3 n=vec3(-sin(ro)*cos(ti),cos(ro)*cos(ti),sin(ti));
 n=mix(n,vec3(uP*1.05,.62),.8*clamp(x_aim,0.,1.));N=n/max(length(n),1e-3);axes(N,A,B);M=max(.3,x_mass)*(1.+.09*uV);
 float s=t_spin*.33;NB=N*cos(x_tear)+(A*cos(s)+B*sin(s))*sin(x_tear);}
vec3 moon(float i,out float size){float amt=clamp(x_moon-i,0.,1.),g=t_spin*.62+i*PI;size=amt*(.8+1.7*max(0.,1.-M));vec3 c=normalize(N+vec3(.25,.5,.15)),a,b;axes(c,a,b);return (a*cos(g)+b*sin(g))*mix(2.2,5.7-3.*max(0.,.9-M),amt);}
vec3 fire(){return mix(mix(uCol,vec3(1,.13,.06),clamp(uA,0.,1.)*.75),vec3(.62,0.,.025),clamp(x_wrath,0.,1.));} // its own colour, orange in trouble, blood when it has had enough
float pole(float s){return s>0.?1.-clamp(-x_aim*5.,0.,1.):1.-clamp(x_aim,0.,1.);} // attending, it keeps only the pole that points there; below 0 only the lower one
`;

  // The hole. A path of light stays in one plane, so each pixel follows its ray as 1/r over an angle, which is short and exact, and
  // knows beforehand at which angles that plane meets the disc: once for the disc itself, half a turn later for its underside.
  const HOLE = SPACE + String.raw`
vec3 hot;
float grain(float r,float az,out float fine){float P=5.,q=t_spin/P,s=0.,w=0.;float om=6./pow(r,1.5)-.55;
 for(int i=0;i<2;i++){float k=q+.5*float(i),f=fract(k),v=1.-abs(2.*f-1.),a=az-t_spin*.55-om*(f-.5)*P;vec2 e=vec2(cos(a),sin(a));float seed=mod(floor(k),50.)*3.7+float(i)*31.;
  s+=v*(ns(vec3(e*r*1.4,r*2.2+seed))*.62+ns(vec3(e*r*3.1,r*5.3+seed))*.38);w+=v*v;}
 fine=ns(vec3(r*9.,cos(az)*1.2,sin(az)*1.2));return clamp(.5+(s-.5)/sqrt(max(w,.3)),0.,1.);}
// One meeting with the disc: d is where, seen from the hole; r how far out.
vec4 disc(vec3 d,vec3 n,vec3 a,vec3 b,float r,float part){float az=atan(dot(d,b),dot(d,a)),R=r*M;
 float lag=clamp(-dot(d.xy,uVel)*.2,-.35,.45);R/=1.+lag;float edge=max(x_outer,1.9*M);if(R>edge)return vec4(0);
 float fine,g=grain(r,az,fine);
 float de=smoothstep(1.62,2.02,r)*smoothstep(edge,mix(1.75*M,edge,.28),R)*(.22+1.75*g*g)*(.45+.9*fine);
 float tear=smoothstep(.02,.2,abs(x_tear));de*=mix(1.,part<.5?smoothstep(SPLIT,SPLIT-.3,R):smoothstep(SPLIT,SPLIT+.3,R)*1.5,tear);
 if(x_arcs>.01){float ring=floor(R*1.35),n2=5.+ring,seg=(az-t_spin*(.5-.07*ring)*(mod(ring,2.)<.5?1.:-1.))/TAU+ring*.37,id=floor(seg*n2),f=fract(seg*n2);
  float live=h(uint(mod(id,n2)),uint(ring)+40u),flick=h(uint(mod(id,n2)),uint(ring)+uint(mod(floor(uT*9.),977.))*7u);
  float gate=smoothstep(0.,.05,f)*smoothstep(1.-.45*live,.95-.45*live,f)*smoothstep(0.,.12,fract(R*1.35))*step(.3,live)*(.45+1.9*step(.35,flick));de=mix(de,(de+.25*smoothstep(1.6,2.,r))*gate,clamp(x_arcs,0.,1.));}
 float eat=clamp(abs(x_feed),0.,2.);float ap=6.5*log(max(R,1.))-t_feed*2.2,arm=.5+.5*mix(mix(cos(2.*az+ap),cos(az+ap),max(0.,1.-abs(x_arms-1.))),cos(3.*az+ap),clamp(x_arms-2.,0.,1.));de*=1.+eat*.5*(2.6*arm*arm*arm-.75);
 float ring=sin(R*3.4-t_wave*7.);de*=max(0.,1.+(.75*min(abs(x_wave),1.)+.8*uV)*ring);
 if(abs(x_dent)+x_lid+x_burst>.01){if(abs(x_dent)>.01){float am=min(abs(x_dent),1.),cut=d.x*sign(x_dent)+.35*(ns(vec3(d.y*5.,R*1.3,3.))-.5);de*=1.-am*smoothstep(.45,.62,cut);de*=1.+2.2*am*smoothstep(.12,0.,abs(cut-.42));} // struck: a bite out of the disc, its edge glowing
 if(x_lid>.01)de*=1.-min(x_lid,1.);
 if(x_burst>.01)de*=mix(1.,smoothstep(2.7,2.2,r)*.6,min(x_burst*3.,1.));} // the shards have it
 float front=1.+.56*d.z+.2*cross(n,d).z;front=pow(max(front,.05),mix(2.4,.9,clamp(x_aim,0.,1.)));
 float near=clamp((3.1*M-R)*.62/M+x_heat*.42+uE*.15,0.,1.);vec3 c=mix(hot*vec3(1.,.55,.6),mix(vec3(1.,.9,.86),vec3(1.,.24,.15),clamp(uA,0.,1.)*.9),near);c=mix(c,vec3(1.,.05,.045)*(.35+.9*near),clamp(x_wrath,0.,1.));
 float lit=max(.05,1.+.85*x_heat)*(1.25+.5*uE+1.1*uV+.7*uSpark);
 float to=dot(d.xy,uP);lit*=max(.12,1.+clamp(x_aim,0.,1.)*1.5*to);
 return vec4(c*de*front*max(lit,.02),min(.6*de,.9));}
void main(){vec2 q=u*UNIT;o=vec4(0);if(dot(q,q)>70.)return;space();hot=fire();
 float px=UNIT/(uS*uSize);vec3 c=vec3(0);float al=0.,T=1.;
 // The blow: the picture itself is pushed in on that side and drawn out on the other, and the shock bends what it runs over.
 float side0=x_dent<0.?-1.:1.;vec2 hit=q-vec2(side0*2.3,.25);float hr=max(length(hit),1e-3);
 if(x_blast>.01){float z=(hr-x_shock*9.)/.55;q-=hit/hr*.55*z*exp(-z*z)*min(x_blast,1.);}
 if(abs(x_dent)>.01){float am=min(abs(x_dent),1.2),s=q.x*side0,y=q.y-.25;q.x+=side0*am*2.1*exp(-y*y*.55)*smoothstep(-.8,1.4,s)*smoothstep(8.,3.,s);q.x*=1.-.2*am*smoothstep(0.,2.5,-s);}
 // The small holes, and what they do to the picture behind them.
 vec3 m0=vec3(99),m1=vec3(99);float s0=0.,s1=0.;if(x_moon>.02){m0=moon(0.,s0);m1=moon(1.,s1);vec2 e=q-m0.xy;q-=e*s0*s0*1.5/(dot(e,e)+.05)*smoothstep(-1.,1.,m0.z);e=q-m1.xy;q-=e*s1*s1*1.5/(dot(e,e)+.05)*smoothstep(-1.,1.,m1.z);}
 float l=length(q);float wv=min(abs(x_wave),1.)*.035+uV*.07;q*=1.+wv*sin(l*2.6-t_wave*7.)*smoothstep(1.,3.,l);
 q/=M;float b=max(length(q),1e-3);vec2 k=q/b;float reach=max(x_outer,2.)*1.45/M+1.;
 if(b<reach){
  float in1=1.-smoothstep(2.6-px*1.5/M,2.6+px*.5/M,b);
  vec3 a2,b2;axes(NB,a2,b2);bool torn=abs(x_tear)>.02;
  float fa=atan(-N.z,dot(N.xy,k));if(fa<=0.)fa+=PI;float fb2=atan(-NB.z,dot(NB.xy,k));if(fb2<=0.)fb2+=PI;if(!torn)fb2=99.;
  float v=0.,w=1./b,ph=0.;const float dt=.13;
  for(int i=0;i<49;i++){float v0=v,ac=1.5*v*v-v;w+=.5*dt*ac;v+=dt*w;w+=.5*dt*(1.5*v*v-v);float p0=ph;ph+=dt;
   for(int j=0;j<2;j++){float f=j==0?fa:fb2;if(f>ph)continue;float x=(f-p0)/dt,vi=mix(v0,v,x)-.5*x*(1.-x)*dt*dt*ac;if(j==0)fa+=PI;else fb2+=PI;
    if(vi>.05&&vi<.625){vec3 d=vec3(sin(f)*k,cos(f));vec4 s=j==0?disc(d,N,A,B,1./vi,0.):disc(d,NB,a2,b2,1./vi,1.);c+=T*s.rgb;T*=1.-s.a;}}
   if(v<0.||v>1.||T<.03)break;}
  // Light that went round more than once: a line as thin as a hair.
  float e=(b-2.62)/max(.03,px*1.1/M);float side=.55+.45*dot(k,(vec2(-.4,.9)+uP*1.5)/max(length(vec2(-.4,.9)+uP*1.5),.4));float to=clamp(x_aim,0.,1.)*pow(max(dot(k,uP),0.),3.);
  float low=dot(k,vec2(-.39,-.92)),lid=clamp(x_lid,0.,1.);
  float lit=mix(1.,.1+1.5*smoothstep(-.1,.8,low),lid)*max(.12,1.+.7*x_heat)*(.75+.9*side+2.6*to+1.5*uV+uE+1.5*uSpark);
  c+=T*mix(hot,mix(vec3(1,.86,.8),vec3(1.,.1,.07),clamp(x_wrath,0.,1.)),.6)*exp(-e*e)*lit*.8;float hz=max(b-2.6,0.);c+=T*hot*(1.-in1)*exp(-hz*3.2)*(.13+.5*to+.25*uE)*max(.2,1.+x_heat);
  al=max(in1,(1.-T)*.85);
  // Nearly shut: all that is left is a crescent under it, guttering.
  if(lid>.01){float th=.1+1.05*pow(max(low,0.),2.2),z=b-2.6;float s=smoothstep(-.05,.5,low)*lid,gut=.6+.75*ns(vec3(k*2.6,uT*.45))+.3*ns(vec3(k*9.,uT*.9));
   c+=mix(hot,vec3(1,.88,.84),.65*exp(-max(z,0.)/th*3.))*s*gut*(z>0.?exp(-z/th*1.7):exp(z*5.)*.7)*1.15*(1.+.7*x_heat);}
 }
 // The glow of the jets: a beam along the axis, broken by what runs up it.
 if(x_jet>.01){float len=max(length(N.xy),.02);vec2 ax=N.xy/len,j=u*UNIT;float y=dot(j,ax),x=dot(j,vec2(-ax.y,ax.x)),s=y>0.?1.:-1.,on=min(x_jet,1.3),H=abs(y)/len/M;
  float far=clamp((H-1.)/((s>0.?7.4:5.2)/M*min(on,1.)),0.,1.),wd=(.15+.66*far*far+.22*far)*(1.-.55*clamp(x_aim,0.,1.));float run=.55+.75*ns(vec3(x*2.5,H*1.3-t_jet*4.5,s*4.));
  float beam=exp(-x*x/(wd*wd))*(1.-far)*(1.-far*.4)*smoothstep(.9,1.6,H)*run*smoothstep(.2,.6,len);beam*=(N.z*s>0.?1.:1.-al)*pole(s);c+=beam*on*(hot*1.15+vec3(1,.85,.82)*1.3*exp(-x*x/(wd*wd*.2))*(1.-far));}
 if(x_star>.01){vec2 e=u*UNIT-vec2(.35*sin(uT*.8),5.4);float r=length(e)/clamp(x_star,.05,1.2);c+=(vec3(1,.86,.82)*1.5*exp(-r*r*1.9)+hot*.75*exp(-r*1.5))*min(x_star,1.)*(.92+.08*sin(uT*5.));}
 for(int i=0;i<2;i++){vec3 m=i==0?m0:m1;float s=i==0?s0:s1;if(s<.03)continue;vec2 e=u*UNIT-m.xy;float r=length(e);if(r>s*4.)continue;float show=m.z>0.?1.:1.-al;
  float in2=1.-smoothstep(s-px,s+px,r);vec2 t=e*rot(.5);float el=length(vec2(t.x,t.y*3.4))/s;float band=smoothstep(1.1,1.5,el)*smoothstep(3.,1.5,el);band*=t.y<0.?1.:1.-in2;
  float z=(r-s*1.06)/max(px*1.3,.04*s),line=exp(-z*z);c=c*(1.-in2*show)+show*(mix(hot*vec3(1.,.6,.65),vec3(1,.9,.85),smoothstep(2.3,1.3,el)*.75)*band*(.35+1.5*ns(vec3(el*5.,t/s*1.1+t_spin*.4)))*(1.-t.x/s*.2)+mix(hot,vec3(1,.9,.85),.5)*line*1.3+hot*.18*(1.-in2)*exp(-max(r-s,0.)/s*1.6));al=max(al,in2*show);}
 // Enough: blades of its own disc close over the dark like a shutter.
 if(x_bite>.01){vec2 g=u*UNIT/M;float r=length(g),n=9.,at=atan(g.y,g.x)+.24*r+t_spin*.16,cell=at*n/TAU,id=mod(floor(cell),n),f=fract(cell)-.5,bi=min(x_bite,1.1);if(r<5.6){float tip=mix(4.6,.35+1.25*h(uint(id),71u),bi);
  float w=(.46*smoothstep(tip-.1,3.1,r))*TAU*r/n,x=f*TAU*r/n,aw=max(.05,px*1.2/M);float in4=smoothstep(w+aw,w-aw,abs(x))*step(tip-.1,r)*smoothstep(4.2,2.9,r)*min(bi*4.,1.);c*=1.-.45*min(bi,1.);
  float e1=(x-w)/.09,e2=(x+w)/.16;vec3 steel=vec3(.5,.0,.015)*(.2+1.1*ns(vec3(r*1.4,x*9.,id)))*(.15+smoothstep(-w,w,x))*(.6+1.1*smoothstep(3.6,1.6,r))+vec3(1.,.07,.05)*(1.+1.6*smoothstep(3.4,.8,r))*exp(-e1*e1)+vec3(.8,.01,.03)*.45*exp(-e2*e2);
  c=mix(c,steel,in4*.95);al=max(al,in4);}}
 float n=ns(vec3(u*7.,1.))*.7+ns(vec3(u*23.,4.))*.3,f=uF*1.35-.15,m=smoothstep(n-.06,n+.06,f);float y=(f-n)/.05,rim=exp(-y*y)*step(.02,al+c.r)*step(uF,.985);
 o=vec4((c*m+uCol*rim*1.6)*mix(.12,1.,uW),al*m);}
`;

  // What falls in, what is thrown out, what it carries, and the shape of the space it lies in.
  const DUST = SPACE + String.raw`out vec4 vC;
// Where a point is seen: the hole hides what is behind it, and drags what is beside it outward.
vec2 bent(vec3 p,inout float al){float r=length(p.xy);if(p.z<0.){float r2=.5*(r+sqrt(r*r+8.*M*-p.z));al*=smoothstep(2.6*M,2.75*M,r2);return p.xy*(r2/max(r,.05));}return p.xy;}
void main(){uint id=uint(gl_VertexID);float a=h(id,1u),b=h(id,2u),c=h(id,3u),d=h(id,4u),e=h(id,5u);space();vec3 hot=fire(),col=hot,p=vec3(0);float al=0.,big=1.;
if(a<.34){ // lumps on their way in, each pulled out into a streak
 float lump=floor(b*46.),l1=h(uint(lump),11u),l2=h(uint(lump),12u),l3=h(uint(lump),13u);float eat=clamp(abs(x_feed),0.,2.);
 float on=clamp(x_arms,0.,1.),va=clamp(abs(x_vac),0.,1.);uint li=uint(lump);
 float f=fract(l1+t_feed*(.13+.07*l2))-c*(.09+.13*l3);if(f>0.&&l3<.25+eat*.75+on+va){float far=min(7.8,max(x_outer*1.4+.6,4.2+1.7*eat)+1.2*on);float r=mix(1.55*M,far,pow(1.-f,.72));
  float from=mix(mix(fract(l2+l1*6.37),0.,on),float(li%2u)*.5,clamp(x_arms-1.,0.,1.));from=mix(from,float(li%3u)/3.,clamp(x_arms-2.,0.,1.)); // scattered, or in one, two, three streams
  float g=from*TAU+t_spin*.1+15./(r+.7);
  float th=(.03+.028*r)*(1.-c*.8)*(d<.12?3.:1.)*(1.-.35*on);r+=(h(id,7u)-.5)*th;p=(A*cos(g)+B*sin(g))*r+N*((e-.5)*th+(l3-.5)*1.5*(1.-f)*(1.-f));
  al=min(eat*1.4,1.5)*smoothstep(0.,.12,f)*smoothstep(1.5*M,2.3*M,r)*(1.-c)*(1.-c*.5)*1.5;col=mix(hot,vec3(1,.88,.82),clamp(1.2-(r-1.5)*.28,0.,1.)*.8+.2*step(.9,d));big=1.+.9*step(.93,d);al*=1.+.9*on;big+=.5*on;
  if(va>.01){vec3 q;float k,j=(h(id,7u)-.5),i=(h(id,8u)-.5);
   if(x_vac>0.){float x0=-8.4+8.2*l2,lie=-6.05-uOff.y*UNIT+.5*l3*l3;k=f*f*(.45+.55*f);float up=smoothstep(.12,1.,k); // it lies about on the ground; then it slides, faster and faster, and goes up into the dark in one long pull
     q=vec3(mix(x0-uOff.x*UNIT,-1.5*M,k),mix(lie,-1.5*M+1.9*M*(l1-.35),up*up*(1.6-.6*up)),.5)+vec3(j*(1.-k)*.6,i*(.5-.25*up),0.);k=smoothstep(0.,.08,f)*smoothstep(1.,.95,f)*(.4+1.3*up);}
   else{float y=mix(9.4,2.1*M,f),w=.35+.17*(y-2.);k=y*1.05-t_spin*.7+float(li%3u)/3.*TAU;q=vec3(cos(k)*w,y,sin(k)*w+.6)+vec3(j,i,0.)*(.2+.06*y);k=smoothstep(0.,.3,f)*smoothstep(1.,.93,f);} // out of it and up, in three strands
   p=mix(p,q,va);al=mix(al,1.9*k*(1.-c*.75),va);col=mix(col,mix(hot,vec3(1.,.9,.85),.25+.5*f),va);big+=.6*va;}
 }
}else if(a<.5){ // the jets
 float s=b<.5?1.:-1.,l=fract(c+t_jet*(.22+.3*d)),on=clamp(x_jet,0.,1.3);if(on>.01){float len=(s>0.?7.6:5.3)*min(on,1.);float H=1.1*M+l*len,strand=floor(e*3.);
  float wd=(.1+.6*l*l+.24*l)*(1.-.55*clamp(x_aim,0.,1.))*(h(id,7u)<.55?1.:h(id,8u)*.9);float g=strand/3.*TAU+H*1.15-t_jet*3.+(h(id,9u)-.5)*1.3;p=N*s*H+(A*cos(g)+B*sin(g))*wd;p.xy*=1.+max(p.z,0.)*.05;
  float knot=pow(.5+.5*sin(H*1.5-t_jet*6.),3.);al=on*pole(s)*smoothstep(.2,.6,length(N.xy))*(1.-l)*smoothstep(0.,.06,l)*(.8+1.6*knot);col=mix(hot,vec3(1,.9,.88),.75*(1.-l)*(1.-l)+.2*knot);big=1.+.5*knot;}
}else if(a<.92){ // space itself, sinking toward the hole
 float on=clamp(x_well,0.,1.2);if(on>.01){float R,g;bool circle=b<.55;if(circle){float k=floor(b/.55*8.);R=1.5+5.1*fract(k/8.-uT*.035);g=c*TAU;}else{g=floor(c*16.)/16.*TAU+uT*.03;R=1.5+5.1*sqrt(d);}
  float sink=-4.9*exp(-(R-1.3)*.72);float ring=sin(R*2.3-t_wave*7.);sink+=(min(abs(x_wave),1.)*.2+uV*.4)*ring;
  p=(A*cos(g)+B*sin(g))*R+N*(sink*min(on,1.)-.25);al=on*.95*smoothstep(6.6,4.9,R)*smoothstep(1.4,2.1,R)*(.75+(2.6*min(abs(x_wave),1.)+4.*uV)*pow(max(ring,0.),3.));if(circle)al*=smoothstep(6.6,5.6,R);
  col=mix(hot,vec3(1,.85,.85),.12+.3*max(ring,0.)*clamp(x_wave+uV,0.,1.));}
}else{ // a star it holds above itself, and the thread it draws out of it
 float on=clamp(x_star,0.,1.2);if(on>.01){vec3 at=vec3(.35*sin(uT*.8),5.4,.8);if(b<.55){vec3 q=sph(c,d);float boil=1.+.12*sin(q.x*7.+uT*3.)*sin(q.y*8.-uT*2.);float R=.86*on*(.35+.65*sqrt(e))*boil;q*=R;q.y-=.35*on*smoothstep(0.,-1.,q.y)*abs(q.y)*2.;p=at+q;al=on*1.1;col=mix(hot,vec3(1,.93,.88),.75);}
  else{float f=fract(c+uT*(.3+.12*d));float wd=mix(.42,.07,smoothstep(0.,.35,f));float g=f*f*7.5;float r=mix(5.2,2.1*M,pow(f,.75));vec3 from=at-vec3(0,.6,0),to=(A*cos(1.2+g)+B*sin(1.2+g))*r;p=mix(from,to,smoothstep(0.,.6,f))+(sph(d,e))*wd*.6;al=on*(1.-f*.7)*smoothstep(0.,.06,f)*1.2;col=mix(hot,vec3(1,.9,.85),.55);}}
}
float seen=al;vec2 s=bent(p,seen);vec3 w=vec3(s/UNIT,0);w.xy-=uVel*.05*length(w.xy)*step(a,.34);
float f=smoothstep(d*.6,d*.6+.4,uF);w.xy=mix(sph(e,c).xy*(.6+.6*b),w.xy,f);seen*=f*mix(.16,1.,uW);
vC=vec4(col*seen,1.);gl_Position=seen<.004?vec4(3.,3.,0.,1.):proj(w);gl_PointSize=max(1.,uS/250.*1.5*big);}
`;

  // What is drawn over all of it: the voice, a blow, a greeting, a stride. One square, and none at all while nothing of that goes on.
  const OVER = SPACE + String.raw`out vec2 u;
void main(){gl_Position=vec4(3.,3.,0.,1.);u=vec2(0);if(x_talk+x_blast+x_bowOn+abs(x_stepC)+abs(x_stepS)<.01)return;int c=gl_VertexID;vec2 e=(vec2(c==1||c==2||c==4?1.:0.,c==2||c==4||c==5?1.:0.)*2.-1.)*2.;u=toBody(e);gl_Position=vec4((uC+e*uS)/uR*2.-1.,0.,1.);}
`;
  const OVER_LIGHT = SPACE + String.raw`in vec2 u;out vec4 o;
void main(){vec2 q=u*UNIT;vec3 hot=fire(),c=vec3(0);M=max(.3,x_mass)*(1.+.09*uV);float px=UNIT/(uS*uSize),side0=x_dent<0.?-1.:1.,open=smoothstep(2.6*M-px,2.6*M+px,length(q)); // open: not in front of the dark
 vec2 hit=q-vec2(side0*2.3,.25);float hr=max(length(hit),1e-3);
 // The voice: a line of light behind it, standing up at every word, and bent round the dark like everything else.
 if(x_talk>.01){vec2 g=u*UNIT/M;float l2=max(dot(g,g),.1);vec2 s=g*(1.-8.4/l2);float cell=.66,ix=floor(s.x/cell+.5),fx=s.x-ix*cell,on=min(x_talk,1.);
  float loud=uM*.16+.85*uV,say=ns(vec3(abs(ix)*.8-t_talk*5.,ix*.03+4.,t_talk*1.3));float H=on*(.12+5.2*loud*exp(-ix*ix*.012)*smoothstep(.12,.85,say));
  float w=.17,y=abs(s.y),aw=px*1.2/M,bar=smoothstep(w+aw,w-aw,abs(fx))*smoothstep(H+.12,H-.12,y);
  float out1=smoothstep(2.55,2.8,sqrt(l2));c+=open*out1*on*bar*mix(hot*1.1,vec3(1,.9,.88),clamp(1.-y/max(H,.2),0.,1.)*.75)*(.9+.9*uV)*smoothstep(7.8,6.4,abs(u.x*UNIT));
  float hz=exp(-abs(s.y)*2.2)*exp(-s.x*s.x*.03);c+=open*out1*on*hot*hz*.22;}
 // The blow lands: a flash where it hit, and rings running out from there over everything.
 if(x_blast>.01){float on=min(x_blast,1.),p=clamp(x_shock,0.,1.2);for(int i=0;i<2;i++){float R=p*(i==0?9.:5.6),z=(hr-R)/(.1+.12*p);c+=mix(hot,vec3(1,.92,.9),.6)*exp(-z*z)*on*(1.-p*.6)*(i==0?1.3:.8)*smoothstep(0.,.8,R);}
  float an=atan(hit.y,hit.x*side0),ray=pow(abs(cos(an*3.5+.4)),24.)+.6*pow(abs(cos(an*5.+1.1)),40.);float f=on*max(0.,1.-p*1.5);c+=vec3(1,.9,.88)*f*(1.8*exp(-hr*hr*2.2)+1.5*ray*exp(-hr*.95));}
 // A greeting: a blade of light swung over it, from one side to the other and back.
 if(x_bowOn>.01){vec2 g=u*UNIT;float r=length(g),an=atan(g.x,g.y),h1=x_bow*1.4,h0=x_bowTail*1.4,sp=h1-h0;sp=(sp<0.?-1.:1.)*max(abs(sp),.12);float s=(an-h1+sp)/sp,on=min(x_bowOn,1.);
  float w=.06+.62*smoothstep(0.,.8,s)*smoothstep(1.06,.8,s),z=(r-5.9)/w;float in3=smoothstep(0.,.35,s)*smoothstep(1.05,.98,s);
  c+=on*in3*(hot*1.1*exp(-abs(z)*1.3)+vec3(1,.88,.86)*1.5*exp(-z*z*3.)*s);
  vec2 e2=g-5.9*vec2(sin(h1),cos(h1));float d2=dot(e2,e2);c+=on*(vec3(1,.92,.9)*1.5*exp(-d2*9.)+hot*.5*exp(-sqrt(d2)*2.2));float q0=(r-5.9)/max(.13,px*1.2),fan=smoothstep(1.55,1.1,abs(an));c+=on*fan*(hot*1.1+vec3(.5))*(exp(-q0*q0)*.75+.22*smoothstep(3.2,5.9,r)*step(r,5.9)*exp(-abs(an-h1)*1.5));}
 // Walking: where it comes down the ground gives, and the rings stay behind it.
 float am=length(vec2(x_stepC,x_stepS));if(am>.03){float ph=atan(x_stepS,x_stepC)/TAU;ph-=floor(ph);vec2 w=toView(u);for(int i=0;i<3;i++){float age=ph+float(i),rx=.07+.16*age;vec2 e2=(w-vec2(uOff.x-uFace*age*STRIDE,-1.17))/vec2(rx,rx*.26);float r=length(e2);
   float z=(r-1.)/(.028/rx+.05),f=1.-age/3.;c+=min(am,1.)*f*f*(mix(hot,vec3(1,.9,.88),.5*f)*exp(-z*z)*2.2+(i==0?vec3(1,.85,.85)*2.*exp(-r*r*1.5)*(1.-ph)*(1.-ph):vec3(0)));}
  float hy=clamp((w.y+1.17)/max(uOff.y+.75,.1),0.,1.),wt=.012+.13*hy*hy*hy+.03*pow(1.-hy,6.),z3=(w.x-uOff.x+uFace*ph*STRIDE*(1.-hy))/wt;c+=open*min(am,1.)*exp(-z3*z3)*step(-1.17,w.y)*step(hy,.999)*smoothstep(.75,.0,ph)*mix(vec3(1,.9,.88),hot,.35)*(1.1+.5*sin(hy*22.-ph*14.));}
 o=vec4(c*uF*mix(.12,1.,uW),0.);}
`;

  // What a blow knocks out of it, on the far side, and what drops out of it when it nods off.
  const SPRAY = SPACE + String.raw`out vec4 vC;
void main(){gl_Position=vec4(3.,3.,0.,1.);gl_PointSize=1.;vC=vec4(0);if(x_blast+x_lid<.01)return;uint id=uint(gl_VertexID);float a=h(id,21u),b=h(id,22u),c=h(id,23u),d=h(id,24u);vec3 hot=fire(),col=hot;vec2 p=vec2(0);float al=0.,big=1.;
if(x_blast>.01){float s=x_dent<0.?-1.:1.,clump=floor(a*54.),v=h(uint(clump),31u),g=(h(uint(clump),32u)-.5)*1.9;float t=clamp(x_shock,0.,1.2),r=2.4+t*(1.6+5.2*v)*(1.-c*.42);
 p=vec2(-s*cos(g),sin(g))*r+vec2(0,-1.1*t*t)+(vec2(b,d)-.5)*(.1+.16*v);al=min(x_blast,1.)*(1.-c)*2.1*smoothstep(0.,.12,t);col=mix(hot,vec3(1,.9,.87),.75*(1.-c));big=1.3;}
else if(x_lid>.01){float m=floor(a*15.),v=h(uint(m),33u),f=fract(v*7.+uT*(.07+.05*v));if(b<.35){float g=-1.97+(v-.5)*1.3;p=vec2(cos(g),sin(g))*2.75*x_mass;p.y=mix(p.y,-6.1-uOff.y*UNIT,f*f);p.x+=.3*sin(f*7.+v*20.);float q=c*TAU;p+=vec2(cos(q),sin(q))*.13*sqrt(d);al=min(x_lid,1.)*smoothstep(0.,.1,f)*(1.-f)*1.3;col=mix(hot,vec3(1,.8,.75),.5*(1.-f));}}
float seen=al*uF*mix(.16,1.,uW);vC=vec4(col*seen,1.);gl_Position=seen<.004?vec4(3.,3.,0.,1.):proj(vec3(p/UNIT,0.));gl_PointSize=max(1.,uS/250.*1.5*big);}
`;

  // The disc as plates: 46 of them in four rings, thrown out, turning over, and dragged back into place.
  const SHARDS = SPACE + String.raw`out vec4 vP;out vec3 vQ;out vec2 vL;
void main(){gl_Position=vec4(3.,3.,0.,1.);if(x_burst<.01)return;space();int i=gl_InstanceID,ring=0,n=7;for(int k=0;k<3;k++){if(i>=n){i-=n;n+=3;ring++;}else break;}uint id=uint(gl_InstanceID);float bu=clamp(x_burst,0.,1.2);
 float v1=h(id,61u),v2=h(id,62u),v3=h(id,63u),v4=h(id,64u);int c=gl_VertexID%6,k=gl_VertexID/6;vec2 e=vec2(c==1||c==2||c==4?1.:0.,c==2||c==4||c==5?1.:0.);float s=(e.x+float(k))/3.*2.-1.;
 float R=2.3+float(ring)*.82,az=(float(i)+.5*v4)/float(n)*TAU+t_spin*.3*(ring%2==0?1.:-1.),wa=PI/float(n)*(.62+.42*v2),rr=R+.86*(e.y-.5)*(.75+.5*v3);
 vec3 L=vec3(rr*cos(s*wa)-R,rr*sin(s*wa),0.);float ta=bu*(v2-.5)*7.,tb=bu*(v3-.5)*6.;L.yz*=rot(ta);L.xz*=rot(tb);
 float out1=bu*(.5+2.7*v1);vec3 er=A*cos(az)+B*sin(az),et=B*cos(az)-A*sin(az);vec3 p=er*(R+out1+L.x)+et*L.y+N*(L.z+bu*(v4-.5)*4.6);
 vec3 nn=vec3(0,0,1);nn.yz*=rot(ta);nn.xz*=rot(tb);vP=vec4(p,min(bu*4.,1.));vQ=vec3(v1,abs(nn.z),v3);vL=vec2(s,e.y*2.-1.);gl_Position=proj(p/UNIT);}
`;
  const PLATE = SPACE + String.raw`in vec4 vP;in vec3 vQ;in vec2 vL;out vec4 o;
void main(){if(vP.z<0.&&length(vP.xy)<2.62*M_)discard;vec3 hot=fire();float flick=.55+.75*step(.3,h(uint(vQ.x*977.),uint(mod(floor(uT*9.),977.))));vec2 l=abs(vL);float rim=max(smoothstep(.72,1.,l.x),smoothstep(.6,1.,l.y));
 vec3 c=mix(vec3(.8,.03,.03),vec3(1.,.36,.24),rim*.8+.2*vQ.z*vQ.y)*(.3+.6*vQ.y+1.1*rim)*flick*(.8+.6*max(x_heat,0.));o=vec4(c*vP.w*uF*mix(.12,1.,uW),0.);}
`.replace("M_", "max(.3,x_mass)");

  const breathe = (t) => 0.022 * wave(t, 0.14);
  // Up at once, held until `off`, and gone by `end`.
  const hold = (t, up, off, end) => smooth(0, up, t) * (1 - smooth(off, end, t));
  // A swallow: the shadow widens as something goes down, then draws in.
  const gulp = (t, every) => 0.16 * hump(t % every, every * 0.45, every * 0.62, every * 0.95);

  // Struck from one side (-1 left, 1 right): it is dented and thrown the other way, and what was in it flies out there.
  const struck = (from, t) => ({ dent: from * hump(t, 0, 0.07, 0.95), shock: 1.1 * smooth(0.02, 0.85, t) * (1 - smooth(1.15, 1.25, t)), blast: hump(t, 0, 0.05, 1.05), x: -from * 0.3 * hump(t, 0.02, 0.2, 1.1), tilt: -from * 16 * hump(t, 0, 0.18, 1.15), provoke: 0.5 * hump(t, 0, 0.08, 1), heat: 0.7 * hump(t, 0, 0.08, 0.9), mass: 1 - 0.12 * hump(t, 0, 0.08, 0.4) + 0.12 * hump(t, 0.4, 0.65, 1.15), outer: 5.4 - 0.8 * hump(t, 0, 0.1, 0.9), spin: 1 + 2 * hump(t, 0, 0.2, 1), face: 0.34, track: 0, wander: 0 });

  const def = {
    id: "maw",
    name: "Maw",
    collection: "The Matter",
    description: "A small black hole with a burning disc. Light from behind it is dragged over the top, and nothing you give it comes back.",
    color: "#ff7a9c",
    gain: 1.25,
    bloom: 0.8,
    pool: [0.92, 2, 2.2],
    feel: { lean: 7, squash: 0.1 },
    channels: {
      face: { rest: 0.26, hz: 1.7 }, // how far the disc is turned to us, in radians: 0 is its edge, 1.5 its whole face
      aim: { rest: 0, hz: 2.4 }, // the disc turns to where it attends, and burns on that side
      outer: { rest: 5.4, hz: 1.9 }, // how wide the disc is, in horizon radii
      heat: { rest: 0, hz: 2.8 }, // -1 starved, 1 white hot
      mass: { rest: 1, hz: 2.6, damping: 0.6 }, // the size of the dark itself
      spin: { rest: 1, hz: 1.6, flow: true },
      tear: { rest: 0, hz: 1.4 }, // the outer half of the disc leaves its plane, by this angle, and rolls
      arcs: { rest: 0, hz: 4.5 }, // the disc in pieces
      feed: { rest: 0.14, hz: 2.2, flow: true }, // what goes in; below 0 it comes back out
      arms: { rest: 0, hz: 1.8 }, // what falls in comes in this many streams, up to three; 0 from everywhere
      vac: { rest: 0, hz: 2.2 }, // 1 it comes up off the ground, -1 it goes out over the top
      jet: { rest: 0, hz: 3, flow: true }, // light thrown from both poles
      well: { rest: 0, hz: 1.8 }, // the space around it, drawn as a net that sinks into it
      wave: { rest: 0, hz: 3.2, flow: true }, // ripples in that space; below 0 they run inward
      moon: { rest: 0, hz: 1.9 }, // small holes around it: one, two
      star: { rest: 0, hz: 2.2 }, // a star held over it, bleeding into the disc
      dent: { rest: 0, hz: 7, damping: 1 }, // struck: -1 from the left, 1 from the right
      shock: { rest: 0, hz: 9, damping: 1 }, // how far the shock of it has run
      blast: { rest: 0, hz: 9, damping: 1 }, // how bright that is
      lid: { rest: 0, hz: 1.8 }, // the disc is out, and only a crescent of light is left under it
      talk: { rest: 0, hz: 3, flow: true }, // the voice as a line of light behind it
      burst: { rest: 0, hz: 4 }, // the disc in plates, this far apart
      wrath: { rest: 0, hz: 5 }, // blood red
      bite: { rest: 0, hz: 8, damping: 0.75 }, // blades closing over the dark
      bow: { rest: 0, hz: 3.4 }, bowTail: { rest: 0, hz: 1.15 }, bowOn: { rest: 0, hz: 5 }, // a blade of light over it: where its head is, where its tail is
      stepC: { rest: 0, hz: 8 }, stepS: { rest: 0, hz: 8 }, // where it is in its stride, as an angle
    },
    layers: [
      { kind: "field", fragment: HOLE },
      { kind: "points", count: 46000, vertex: DUST },
      { kind: "tiles", count: 1, corners: 6, vertex: OVER, fragment: OVER_LIGHT },
      { kind: "tiles", count: 46, corners: 18, vertex: SHARDS, fragment: PLATE },
      { kind: "points", count: 8000, vertex: SPRAY },
    ],
    still: { roam: 3.6, "poke-left": 0.36, "poke-right": 0.36, error: 1.1, wave: 0.55, double: 0.7, jump: 0.45, "mini-enter": 0.55, wake: 0.95, yawn: 1.6, collapse: 0.75, annoyed: 1.25, "mini-enter-sleep": 0.9, flourish: 3, survey: 2, settle: 5.6, notification: 2.5, "mini-happy": 2.2 },

    // The disc turns until it faces the thing, burns on that side, and one thin beam points.
    look: (x, y, t) => ({ aim: 1, x: x * 0.09, y: y * 0.08, outer: 4.7, heat: 0.15 + 0.08 * wave(t, 0.3), mass: 1.06, spin: 0.7, jet: 1, feed: 0 }),

    stages: {
      idle: (t) => ({ y: breathe(t), face: 0.26 + 0.05 * wave(t, 0.07), feed: 0.14, heat: 0.12 + 0.06 * wave(t, 0.1) }),
      // It turns its whole face to us, opens like a galaxy, and at the height of it the poles light.
      flourish: (t) => ({ face: 0.26 + 0.85 * hump(t, 0.2, 2, 4.4), outer: 5.4 + 0.5 * hump(t, 0.3, 2.4, 5.6), feed: 0.14 + 1.3 * hump(t, 0.3, 2.4, 5), jet: 1.15 * hump(t, 3.1, 4.3, 5.8), spin: 1 + 1.6 * hump(t, 0.4, 2.4, 5.4), heat: 0.45 * hump(t, 0.8, 2.8, 5.2), tilt: -16 * hump(t, 0.3, 2.6, 5.8), wander: 0, track: 0.2 }),
      // The net of space comes up around it, and a beam goes over it from one end to the other.
      survey: (t) => ({ well: 1.1 * hold(t, 1.4, 5.2, 6.3), aim: 0.95 * hold(t, 1, 5.3, 6.2), jet: 1.15 * hold(t - 0.3, 0.8, 4.8, 5.6), gazeX: 0.95 * wave(t, 0.155), gazeY: 0.45 + 0.15 * wave(t, 0.09), track: 0, wander: 0, outer: 3.6, wave: 0.3, y: 0.12, spin: 0.6 }),
      // The disc sinks into its own plane, rocks there like a spun coin, and comes to rest as one line of light with a dark sun in it.
      settle: (t) => { const k = Math.exp(-t * 0.42) * smooth(0, 0.8, t); return { face: 0.035 + 0.5 * k * (0.5 + 0.5 * wave(t, 0.62, 0.25)) + 0.2 * smooth(6, 7, t), outer: 5.4 + 1 * ease(t, 3), y: -0.06 * ease(t, 2) + breathe(t), spin: 0.4 + 1.6 * k, heat: 0.25 * ease(t, 3), feed: 0, tilt: 9 * ease(t, 2) * (1 - smooth(5.6, 7, t)) + 30 * k * wave(t, 0.62), track: 0, wander: 0.1 }; },
      // Out by itself: the disc stands up and faces where it is going, like a wheel.
      roam: (t, b) => ({ aim: 0.9, y: 0.05 * wave(t, 0.4), gazeX: b.facing * 0.9, gazeY: 0.1, outer: 4.9, feed: 0.5, heat: 0.15, spin: 1.3, track: 0, wander: 0.1 }),

      // The disc tears in two, and the halves turn through each other like the rings of a gyroscope.
      think: (t) => ({ think: 0.8, tear: 0.95 + 0.2 * wave(t, 0.13), face: 0.42, outer: 5, spin: 2.4, heat: 0.15 + 0.12 * wave(t, 0.5), gazeX: 0.3, gazeY: 0.45, track: 0, wander: 0.2, feed: 0 }),
      // It feeds: one stream, two, three, for how many agents are at it.
      "work-1": (t) => ({ arms: 1, feed: 1.3, face: 0.8, outer: 4, spin: 1.5, heat: 0.12 + 0.2 * beat(t, 2.4), mass: 0.94 + 1.3 * gulp(t, 2.4), tilt: 14, x: 0.05, track: 0.1, wander: 0.1 }),
      "work-2": (t) => ({ arms: 2, feed: 1.6, face: 0.92, outer: 4.7, spin: 2.1, heat: 0.3 + 0.25 * beat(t, 1.6), mass: 0.96 + 1.2 * gulp(t, 1.6), tilt: -8, track: 0.1, wander: 0.1 }),
      "work-3": (t) => ({ arms: 3, feed: 2, face: 1.12, outer: 5.6, spin: 3.4, heat: 0.4 + 0.35 * beat(t, 0.9), mass: 1.02 + 1.1 * gulp(t, 0.9), tilt: -14 + 4 * wave(t, 0.3), track: 0, wander: 0.05 }),
      // It keeps a smaller one of its kind going round.
      juggle: (t) => ({ moon: 1, face: 0.3, outer: 4, spin: 2, feed: 0.2, x: 0.05 * wave(t, 0.4), tilt: 4 * wave(t, 0.4, 0.25), track: 0, wander: 0 }),
      "juggle-2": (t) => ({ moon: 2, face: 0.62, outer: 3.7, spin: 3, feed: 0.7, heat: 0.35, wave: 0.35, x: 0.03 * wave(t, 0.7), track: 0, wander: 0 }),

      // The disc bursts into plates. They fly apart, turning over, are dragged back into place, and it does not hold.
      error: (t) => { const u = t % 2.8, k = (smooth(0.05, 0.3, u) * 0.8 + 0.3 * smooth(0.2, 1.8, u)) * (1 - smooth(1.75, 2.55, u)); return { arcs: 1, burst: k, alarm: 0.95, face: 0.72, spin: 0.75, heat: 0.15 + 0.7 * beat(u, 0.9), y: -0.03, tilt: 15 + 3 * beat(u, 0.9), x: 0.014 * wave(t, 11) * hump(u, 1.8, 2.45, 2.8), feed: 0, mass: 0.92 - 0.1 * hump(u, 0, 0.12, 0.5), wander: 0, track: 0.15 }; },
      // Fed: a shock runs out through the disc, it burns white and throws light from both poles, and again, slower.
      attention: (t) => { const k = hump(t % 2, 0, 0.14, 1.7); return { jet: 0.5 + 0.8 * k, heat: 0.25 + 0.75 * k, face: 0.24 + 0.2 * k, outer: 4.2 + 0.9 * k, spin: 2.2, mass: 1 - 0.13 * hump(t % 2, 0, 0.12, 0.6), wave: 0.9 * hump(t % 2, 0, 0.15, 1.2), tilt: 11, y: -0.08 + 0.11 * k, feed: 0.3, gazeY: 0, wander: 0, track: 0.15 }; },
      // It needs you: full face, and the dark in the middle swells toward you, again and again.
      notification: (t) => ({ face: 1.45, provoke: 0.45, near: 0.6, mass: 1.12 + 0.34 * hump(t % 1.25, 0, 0.2, 1.05), wave: 0.95, outer: 5.6, heat: 0.25 + 0.45 * beat(t, 1.25), size: 0.97 + 0.05 * beat(t, 1.25), spin: 0.8, feed: 0, track: 0.25, wander: 0 }),
      // It comes down beside the litter, and everything lying there slides over the ground and up into it.
      sweep: (t) => ({ vac: 1, feed: 2, outer: 3.3, face: 0.2, x: 0.5 + 0.12 * wave(t, 0.42), y: -0.36 + 0.02 * wave(t, 0.84), mass: 0.95 + 0.8 * gulp(t, 1.2), heat: 0.1 + 0.3 * beat(t, 1.2), spin: 1.6, gazeX: -0.8, gazeY: 0, track: 0, wander: 0 }),
      carry: (t) => ({ star: 1, y: -0.16 + 0.015 * wave(t, 1.1), face: 0.24, outer: 4.4, heat: 0.15, spin: 1.2, feed: 0, tilt: 2.5 * wave(t, 0.35), track: 0, wander: 0.1 }),

      // The dark opens until there is hardly anything else, draws a breath of light, and closes.
      yawn: (t) => ({ mass: 1 + 0.72 * hump(t, 0.2, 1.6, 2.8), face: 0.2 + 0.85 * hump(t, 0.1, 1.5, 2.9), outer: 5.4 - 0.6 * ease(t, 2.8), tall: 1 + 0.12 * hump(t, 0.3, 1.6, 2.6), feed: 1.1 * hump(t, 0.6, 1.5, 2.3), heat: -0.1 - 0.4 * ease(t, 2.8), spin: 0.4, tilt: -8 * hump(t, 0.2, 1.6, 2.8), track: 0, wander: 0 }),
      // Nearly shut: the disc is out, a crescent of light gutters under it, and embers drop from that.
      doze: (t) => ({ lid: 1, outer: 3.4, heat: -0.2 + 0.3 * wave(t, 0.13), face: 0.4, spin: 0.3, feed: 0, y: -0.2 + 0.035 * wave(t, 0.13), tilt: 13 * smooth(0, 1, (t % 6) / 4) * (1 - smooth(0.7, 1, (t % 6) / 6)), mass: 0.98 + 0.03 * wave(t, 0.13), track: 0.1, wander: 0 }),
      // The disc goes down all at once; a last flash, and it drops.
      collapse: (t) => ({ outer: lerp(5, 2.5, ease(t, 0.7)), heat: 1 * hump(t, 0.1, 0.55, 0.85) - 0.85 * ease(t, 1.3), face: lerp(0.4, 0.12, ease(t, 1.2)), spin: 0.2 + 3.5 * hump(t, 0, 0.4, 1), feed: 1.8 * hump(t, 0, 0.35, 0.9), mass: 1 - 0.12 * ease(t, 1.1), y: -0.44 * ease(t - 0.35, 0.9), track: 0, wander: 0 }),
      // Starved: a black disc, a hair of light around it, and one ember going round.
      sleep: (t) => ({ outer: 2.55 + 0.12 * wave(t, 0.09), heat: -0.74 + 0.14 * wave(t, 0.09), face: 0.14, mass: 0.88 + 0.02 * wave(t, 0.09), y: -0.46, spin: 0.2, feed: 0, light: 0.8, rate: 0.6, track: 0, wander: 0 }),
      // It catches: a ring of fire runs outward from the edge of the dark.
      wake: (t) => ({ outer: lerp(2.5, 5.4, ease(t - 0.3, 1)), heat: -0.8 + 0.8 * ease(t, 0.6) + 0.8 * hump(t, 0.3, 0.8, 1.6), mass: 0.88 + 0.12 * ease(t, 0.7) + 0.12 * hump(t, 0.1, 0.4, 0.9), face: 0.14 + 0.6 * hump(t, 0.3, 0.9, 1.7), y: -0.46 * (1 - ease(t - 0.1, 1)), spin: 0.4 + 2.6 * hump(t, 0.2, 0.8, 1.6), wave: 0.8 * hump(t, 0.3, 0.7, 1.5), feed: 0, track: 0.4 }),

      // Held: the disc streams off behind the hand that moves it.
      drag: (t, b) => ({ face: 0.55, outer: 5.6, feed: 0.8, tear: 0.12 * clamp(b.speed, 0, 3), heat: 0.25, spin: 2, tilt: clamp(b.vx * 5, -24, 24), track: 0, wander: 0, ground: 0 }),
      // Struck: the dark is dented where the blow lands, the shock runs out over it, and what was in it flies out on the far side.
      "poke-left": (t) => struck(-1, t),
      "poke-right": (t) => struck(1, t),
      // Enough: blood red, wide open, and the disc closes over the dark in blades, twice.
      annoyed: (t) => { const k = hold(t, 0.12, 1.5, 1.95); return { wrath: k, provoke: 0.5 * k, near: k, bite: hump(t, 0.2, 0.42, 0.72) + smooth(0.78, 0.95, t) * (1 - smooth(1.4, 1.85, t)), mass: 1 + 0.42 * k + 0.12 * hump(t, 0.5, 0.75, 0.95), face: 0.26 + 1.05 * k, outer: 5.4 + 1.3 * k, heat: 0.1 * k, spin: 1 + 4 * hold(t, 0.1, 1.3, 1.9), feed: 0, x: 0.016 * wave(t, 9) * hump(t, 0.9, 1.1, 1.8), track: 0.3, wander: 0 }; },
      // It splits into three, they go round one another, and close again with a shock.
      double: (t) => ({ moon: 2.6 * hump(t, 0, 0.45, 1.25), mass: 1 - 0.5 * hump(t, 0, 0.4, 1.2) + 0.25 * hump(t, 1.05, 1.25, 1.7), outer: 5.4 - 3 * hump(t, 0, 0.4, 1.3), spin: 1 + 8 * hump(t, 0, 0.6, 1.5), heat: 0.5 * hump(t, 0, 0.4, 1) + 0.9 * hump(t, 1, 1.25, 1.8), wave: 1 * hump(t, 1, 1.25, 1.85), face: 0.26 + 0.85 * hump(t, 0, 0.4, 1.7), y: 0.1 * hump(t, 0, 0.5, 1.4), wander: 0 }),

      // It comes down on a thread of light, vaults over it, and leaves a ring on the ground at every step.
      walk: (t, b) => { const k = b.travelled / 0.62, up = Math.abs(Math.sin(k * Math.PI)); return { stepC: b.going * Math.cos(k * TAU), stepS: b.going * Math.sin(k * TAU), face: 0.2, tilt: b.facing * (12 - 12 * up), y: -0.02 + 0.3 * up, tall: 0.93 + 0.1 * up, gazeX: b.facing * 0.7, spin: 1.6, feed: 0, outer: 4.1, heat: 0.12, ground: 0.25, track: 0, wander: 0 }; },
      run: (t, b) => ({ face: 0.1, tilt: b.facing * 9, gazeX: b.facing * 0.8, spin: 3.6, feed: 1.1, outer: 5.9, heat: 0.5, tall: 0.93, y: 0.02 * wave(b.travelled, 0.45), track: 0, wander: 0 }),
      // The lower pole pushes it up.
      jump: (t) => ({ jet: 1.4 * ease(Math.max(0, t - 0.06), 0.14), aim: -1, face: 0.16, outer: 3.9, heat: 0.7, spin: 3, mass: 1 - 0.16 * hump(t, 0, 0.12, 0.5), tall: 1.06, gazeY: 0, track: 0, wander: 0, ground: 0 }),
      // The disc is left above it, and we see it from below.
      fall: (t) => ({ face: -0.55, outer: 6, feed: 0.9, heat: 0.1, spin: 1.6, tear: 0.35, gazeY: 0, x: 0.02 * wave(t, 4), tilt: 7 * wave(t, 0.8), track: 0, wander: 0, ground: 0 }),
      // A greeting: light swung over it in an arc, from one side to the other and back.
      wave: (t) => { const on = hold(t, 0.2, 1.65, 1.95), s = Math.cos((clamp(t, 0.15, 1.75) - 0.15) * 0.94 * TAU); return { bowOn: on, bow: -s, bowTail: -s, tilt: -9 * s * on, x: -0.05 * s * on, y: -0.24 * on, face: 0.3, outer: 5.4 - 1.5 * on, heat: 0.2 * on, gazeX: 0, gazeY: 0.5 * on, track: 0, wander: 0 }; },
      // It sits in the dent it makes in the edge.
      perch: (t) => ({ well: 0.95, y: 0.16 + breathe(t), face: 0.17, outer: 3.9, spin: 0.7, feed: 0.05, gazeY: 0, track: 0.25, wander: 0.5 }),

      "mini-idle": (t) => ({ x: -0.32, size: 0.86, y: breathe(t), aim: 0.45, gazeX: -0.55, gazeY: 0.1, outer: 4.8, track: 0.3, wander: 0.3, ground: 0 }),
      "mini-enter": (t) => ({ x: 0.6 - 0.92 * ease(t, 0.75), size: 0.86, tilt: -18 * hump(t, 0.1, 0.5, 1.3), face: 0.2 + 0.7 * hump(t, 0.1, 0.55, 1.3), spin: 1 + 4 * (1 - ease(t, 1.1)), feed: 1.2 * hump(t, 0, 0.4, 1.2), heat: 0.5 * hump(t, 0.1, 0.5, 1.2), gazeX: -0.6, track: 0, wander: 0, ground: 0 }),
      "mini-enter-sleep": (t) => ({ x: 0.6 - 0.86 * ease(t, 1.4), size: 0.84, outer: lerp(5, 2.9, ease(t, 1.9)), heat: -0.65 * ease(t, 1.9), face: 0.14, y: -0.12 * ease(t, 1.9), spin: 0.4, feed: 0, gazeX: -0.2, track: 0, wander: 0, ground: 0 }),
      "mini-crabwalk": (t) => ({ x: -0.24, size: 0.86, face: 0.12, tilt: -12, gazeX: -0.6, feed: 0.8, outer: 5.2, y: 0.05 * wave(t, 1), spin: 2.4, heat: 0.3, track: 0, wander: 0, ground: 0 }),
      "mini-peek": (t) => ({ x: -0.62 * ease(t, 0.45), size: 0.86, aim: 0.95, gazeX: -0.75, gazeY: 0.15, outer: 4.4, heat: 0.35, mass: 1.15, jet: 1, near: 0.7, track: 0.4, wander: 0, ground: 0 }),
      "mini-working": (t) => ({ x: -0.4, size: 0.82, arms: 1, feed: 1.3, face: 0.8, spin: 2, outer: 4.4, heat: 0.3 + 0.2 * beat(t, 1.5), mass: 0.96 + 1.2 * gulp(t, 1.5), gazeX: -0.3, track: 0, wander: 0.1, ground: 0 }),
      "mini-alert": (t) => ({ x: -0.52, size: 0.86, face: 1.4, alarm: 0.55, provoke: 0.5, mass: 1.1 + 0.36 * hump(t % 0.9, 0, 0.15, 0.8), wave: 0.9, outer: 5, heat: 0.05 + 0.4 * beat(t, 0.9), feed: 0, gazeX: -0.3, track: 0, wander: 0, ground: 0 }),
      "mini-happy": (t) => ({ x: -0.44, size: 0.8, jet: 1, heat: 0.7 + 0.3 * beat(t, 1), face: 0.35, outer: 4.2, tilt: -8 + 7 * wave(t, 0.5), y: -0.02 + 0.06 * Math.abs(wave(t, 0.5)), spin: 2.6, gazeX: -0.2, track: 0, wander: 0, ground: 0 }),
      "mini-sleep": (t) => ({ x: -0.26, y: -0.16, size: 0.84, outer: 2.6 + 0.12 * wave(t, 0.09), heat: -0.72 + 0.14 * wave(t, 0.09), face: 0.14, mass: 0.9, spin: 0.2, feed: 0, light: 0.8, rate: 0.6, track: 0, wander: 0, ground: 0 }),

      // The net turned to you like a dish, the disc held small in it, and every sound runs down it to the middle.
      listen: (t) => ({ well: 1.1, face: 0.95, outer: 3, heat: -0.15 + 0.3 * hump(t % 1.7, 0.5, 0.9, 1.6), mass: 1 + 0.07 * hump(t % 1.7, 0.6, 1, 1.7), spin: 0.35, feed: 0, near: 0.6, wave: -0.75 - 0.25 * wave(t, 0.5), track: 0.6, wander: 0 }),
      // The voice stands up as a line of light behind it, bent round the dark like everything else.
      speak: (t) => ({ speak: 1, talk: 1, face: 0.24, outer: 3.1, spin: 0.9, heat: 0.15, feed: 0, y: 0.04, track: 0.3, wander: 0.1 }),
      // The disc breaks into characters, and they run past in a line.
      read: (t) => { const u = (t * 0.42) % 1, k = smooth(0, 0.82, u) * (1 - smooth(0.86, 1, u)); return { face: 0.055, outer: 6.6, arcs: 1, x: -0.13 + 0.26 * k, tilt: 9 - 4 * k, gazeX: 0, gazeY: 0, heat: 0.45, mass: 0.88, spin: 3, feed: 0, y: 0.05, track: 0, wander: 0 }; },
      // What it once took in comes back out, over the top, in three strands.
      remember: (t) => ({ vac: -1, feed: -1.1, face: 0.16, outer: 3.5, spin: 0.9, heat: -0.2 + 0.15 * wave(t, 0.2), mass: 0.9 + 0.03 * wave(t, 0.4), y: -0.42 + breathe(t), light: 0.95, gazeY: 0, track: 0, wander: 0.1 }),
      // The two halves of the disc cannot agree on a plane.
      confused: (t) => ({ tear: 0.75 + 0.45 * wave(t, 0.37, 0.4), arcs: 0.25 + 0.2 * wave(t, 0.6), face: 0.4 + 0.35 * wave(t, 0.23), spin: 1.9 * wave(t, 0.21), tilt: 17 * wave(t, 0.29), outer: 4.9, mass: 1 + 0.07 * wave(t, 0.8), feed: 0, gazeX: 0.5 * wave(t, 0.4), track: 0.1, wander: 0 }),
    },
  };

  root.NyxPresences[def.id] = def;
  if (typeof module !== "undefined" && module.exports) module.exports = def;
})(typeof globalThis !== "undefined" ? globalThis : null);
