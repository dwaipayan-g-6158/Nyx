"use strict";

// Vigil: a burning core inside eight rings of code that never agree on a direction. When something matters they fall into line,
// or become an instrument: a globe, a wiper, an aperture, a dish, a searchlight. It is always the same eight rings and the core.

(function initVigil(root) {
  const { NyxPresence } = root;
  const { clamp, smooth, beat, hump, ease, wave } = NyxPresence.tools;

  // Where the core is in each form (cp) and how it is stretched (cs). The rings, the core and the embers all go by this.
  // A ring is a line (g, the angle on it) with a band of code beside it (o, how far out in the band); a form says where line and band lie.
  const CORE = String.raw`
#define C01(x) clamp(x,0.,1.)
vec3 cp,cs;
vec3 circ(vec3 c,vec3 n,float r,float g){vec3 u=normalize(cross(n,vec3(.23,-.31,-.92))+1e-5),v=cross(n,u);return c+(u*cos(g)+v*sin(g))*r;}
vec3 beamAt(){vec2 a=vec2(x_ax,x_ay);return normalize(vec3(a,sqrt(max(.14,1.-dot(a,a)))));}
vec3 tailAt(){vec2 a=vec2(x_ax,x_ay);return normalize(vec3(a/(length(a)+.02),-.4));}
float line8(){return mod(uT*.42,8.);}
void coreAt(){cp=vec3(0);cs=vec3(1);float w;
 w=C01(-x_dome);cp=mix(cp,vec3(x_bend*.3,-.62,0),w);
 w=C01(x_crown);cp=mix(cp,vec3(0,.12,0),w);
 w=C01(-x_crown);cp=mix(cp,vec3(0,-1.,0),w);
 w=C01(x_order);if(w>0.){float l=line8(),f=fract(l),k=floor(l);float x=mix(-1.,1.,smoothstep(0.,.86,f)-smoothstep(.88,1.,f)),y=.8-.23*k-.23*smoothstep(.88,1.,f);if(k>6.5)y=mix(y,.8,smoothstep(.88,1.,f));cp=mix(cp,vec3(x,y-.05,.2),w);cs=mix(cs,vec3(.42),w);}
 w=C01(-x_order);cp=mix(cp,vec3(.25,.16,0),w);cs=mix(cs,vec3(.55),w);
 w=C01(x_iris);cs=mix(cs,vec3(.55+.9*x_hole),w);
 w=C01(-x_iris);cs=mix(cs,vec3(.4,2.1,.4),w);
 w=C01(-x_bloom);cs=mix(cs,vec3(1.1),w);
 w=C01(-x_wire);cp=mix(cp,vec3(x_slip*.55,0,.1),w);
 w=C01(x_trail);cp=mix(cp,-tailAt()*.62*length(vec2(x_ax,x_ay)),w);
 w=C01(-x_trail);cp=mix(cp,-beamAt()*.62,w);
 w=C01(x_dish);cp=mix(cp,beamAt()*.5,w);
 cp.y-=x_lift*.5;}
`;

  const RINGS = CORE + String.raw`out vec4 vC;
#define JOIN(w) smoothstep(k*.055+j*.06,k*.055+j*.06+.55,C01(w))
#define FORM(w,q,A) {m=JOIN(w);p=mix(p,q,m);al=mix(al,(A),m);held=max(held,m);}
void main(){coreAt();uint id=uint(gl_VertexID);float a=h(id,1u),b=h(id,2u),c=h(id,3u),d=h(id,4u),e=h(id,5u);vec3 p=vec3(0);float al=1.,on=1.;vec3 col=uCol;vec3 hot=mix(uCol,vec3(1,.16,.07),clamp(uA,0.,1.));
if(a<.1){ // the core: a small sun, boiling
 p=sph(b,c);float R=(.15+.05*x_core)*(1.+.1*sin(uT*1.3)+.5*uV+.35*uSpark);float boil=1.+.18*sin(p.x*9.+uT*3.)*sin(p.y*8.-uT*2.)+.1*sin(p.z*17.+uT*5.);
 float flare=step(.94,e)*pow(max(0.,sin(p.x*5.+p.y*7.+uT*.9)),4.)*.55;p*=R*(.5+.5*sqrt(d))*boil+flare*(.12+.1*x_core)*d;
 al=.5+uV+.5*x_core+uSpark;col=mix(hot,vec3(1),.55);p=look(p,1.)*cs+look(cp,.35);al/=max(.45,sqrt(cs.x*cs.y));al*=1.+.7*max(C01(x_iris)*C01(x_hole*2.),C01(-x_bloom));
}else if(a<.13){ // embers: thrown off the core, caught by the rings
 float life=fract(uT*(.12+.1*b)+c);vec3 q=sph(d,e);q.xz*=rot(life*2.5+c*9.);float R=.16+life*(.75+.5*x_flare+.5*uSpark);p=q*R*mix(1.,.45,C01(x_trail))+cp;p+=tailAt()*life*1.7*C01(x_trail)*length(vec2(x_ax,x_ay));p=mix(p,p+beamAt()*life*1.5,C01(-x_trail));p=mix(p,vec3(q.xz*(.12+.5*life),.15+life*1.5).xzy,C01(x_crown));p.xy-=uVel*.05*life;al=(1.-life)*smoothstep(0.,.1,life)*1.3;col=mix(hot,vec3(1),.3*(1.-life));
}else{
 float t=(a-.13)/.87*8.,k=floor(t);float r=.29+.1*k,g=b*TAU;int s=int(k)%4;al=.62;
 if(s==0){r+=(c-.5)*.006;al=.85;}
 if(s==1){float q=floor(b*144.);g=q/144.*TAU;r+=c*(mod(q,6.)<.5?.07:.03);g+=(d-.5)*.004;al=.8;}
 if(s==2){float n=22.,q=floor(b*n);on=step(h(uint(q),uint(k)+9u),.6+.3*x_code);g=(q+fract(b*n)*.86)/n*TAU;r+=(c<.35?0.:c<.7?.055:c*.055);al=.5;}
 if(s==3){float n=110.,q=floor(b*n);float cx=floor(c*3.),cy=floor(d*5.);uint z=uint(q)+uint(floor(t_code*1.6+h(uint(q),3u)*9.))*131u;on=step(.5,h(z,uint(cx+cy*3.)+20u));g=(q+cx*.24+e*.1)/n*TAU;r+=cy*.012+h(id,8u)*.006;al=.75;}
 float dir=mod(k,2.)<.5?1.:-1.;
 float sw=mod(g-t_sweep*(1.+.12*k)*dir,TAU)/TAU;al*=1.+2.6*clamp(x_sweep,0.,1.)*pow(sw,7.);al*=mix(1.,.45,clamp(x_sweep,0.,1.)*.7);
 float seg=floor(g/TAU*14.);float br=h(uint(seg)+uint(k)*37u,uint(floor(uT*7.)));r+=x_break*(br-.5)*.34;g+=x_break*(h(uint(seg),uint(k)+60u)-.5)*.5;al*=1.-x_break*.55*step(.62,br);
 g+=t_spin*dir*(.5-.045*k);
 float o=r-(.29+.1*k),j=h(id,9u),z=h(id,10u),u=b,m,held=0.; // o: out in the band; u: along the line, 0 to 1
 r=mix(r,.19+.022*k,x_gather);r=mix(r,.66+.05*k+o*.6,x_hollow);r*=1.+.32*x_flare;
 float ph=x_pulse-(r-.2);float ring=exp(-ph*ph*90.)*step(.001,x_pulse);r+=ring*.05;al*=1.+ring*2.4;
 float vib=uV*(.05+.02*k)*sin(g*(7.+k)+uT*17.+k*2.);r*=1.+vib*.8;
 p=vec3(cos(g)*r,sin(g)*r,vib);
 float fr=1.-clamp(x_align,0.,1.);
 float tx=sin(uT*.23+k*1.7)*1.15*fr,ty=cos(uT*.19+k*2.3)*1.15*fr;
 tx=mix(tx,1.36+.03*sin(uT*.7+k),x_flat);ty=mix(ty,.0,x_flat);
 p.yz*=rot(tx);p.xz*=rot(ty);
 float cage=k*.3927;vec3 gy=vec3(cos(b*TAU+t_spin*.4)*r,sin(b*TAU+t_spin*.4)*r,vib);gy.xz*=rot(cage+t_spin*.22);p=mix(p,gy*1.02,x_cage*step(.5,on));
 p.y+=(k-3.5)*.2*x_tower;p.z+=x_tunnel*(k-3.)*.17;

 if(x_dome>.01){ // a globe: the rings are its parallels, a band of light reads it from pole to pole
  float ph=(k-3.5)*.37+o*1.15,mer=step(z,.24),gg=g;if(mer>.5){gg=(floor(b*9.)+.5)/9.*TAU+t_spin*.32+(c-.5)*.02;ph=(d*2.-1.)*1.42;}
  vec3 q=vec3(cos(gg)*cos(ph),sin(ph),sin(gg)*cos(ph))*(.98+uV*.05);float sc=ph-1.25*sin(uT*1.15);q.yz*=rot(.38);q.xy*=rot(.3);
  FORM(x_dome,q,mix(al,.2,mer)*(.75+2.6*exp(-sc*sc*26.)))
 }
 if(x_dome<-.01){ // a bell on its rim, the core is the clapper
  float y=k/7.+o*1.4,mer=step(z,.2),gg=g;if(mer>.5){gg=(floor(b*14.)+.5)/14.*TAU+t_spin*.25;y=d;}
  float rr=1.02-.66*pow(C01(y),.55)-.3*smoothstep(.8,1.25,y)+.1*exp(-y*9.);vec3 q=vec3(cos(gg)*rr,-1.+1.5*y,sin(gg)*rr);q.yz*=rot(.13);q.xy*=rot(x_bend*.07);
  FORM(-x_dome,q,mix(al,.22,mer)*(k<.5&&mer<.5?1.7:1.))
 }
 if(x_crown>.01){ // a crown: the low rings are the band, the high ones rise to its points
  float gg=g,n7=abs(fract(gg*7./TAU)*2.-1.),pt=pow(n7,1.35),up=pow(max(0.,k-1.)/6.,1.15),y=-.52+.055*k+o*.8+pt*up*(.86+.15*x_core),rr=.74+.05*up+.2*pt*up,climb=fract(pt*up*.8-uT*.7+z*.12);gg+=t_spin*.13;
  vec3 q=vec3(cos(gg)*rr,y,sin(gg)*rr);q.yz*=rot(.32);FORM(x_crown,q,al*(.6+1.5*smoothstep(.82,1.,n7)*up+2.*pow(climb,6.)))
 }
 if(x_crown<-.01){ // a wiper: arcs about the core on the ground, swinging over
  float w=.92,th=x_bend+(u-.5)*w,rr=.34+.175*k+o*1.2;vec3 q=vec3(sin(th)*rr,-1.+cos(th)*rr,0.);float edge=(x_bend2>0.?u:1.-u),lead=pow(edge,5.);
  if(z<.1){float s2=sign(x_bend2+1e-4)*.5*w+x_bend;rr=.2+1.42*d;q=vec3(sin(s2)*rr,-1.+cos(s2)*rr,0.);lead=.5;}
  q.z=.25*sin(th);FORM(-x_crown,q,al*(.55+2.3*lead)*smoothstep(0.,.06,u)*smoothstep(1.,.94,u))
 }
 if(x_dials>.01){ // planets: three with rings of their own, or eight small dials
  float many=C01(x_dials-1.),pl=mod(k,3.),sh=floor(k/3.),oa=mix(pl/3.,k/8.,many)*TAU+t_spin*.42;float R=mix(.35-.105*sh,.2,many),in2=many*step(z,.35);R=mix(R,.095,in2);
  vec3 C=vec3(cos(oa),0.,sin(oa))*mix(.95,1.05,many);C.y+=many*.24*sin(oa*2.);C.yz*=rot(.82);C.xy*=rot(-.22);
  float ta=t_spin*.5+k*2.1;vec3 N=normalize(vec3(sin(ta)*.8,cos(ta)*.8,mix(.55,1.1,many)));vec3 q=circ(C,N,R+o*.55,g*(1.+in2));float A=al*mix(1.05,.95,many);
  if(z>.94){float g2=b*TAU;q=vec3(cos(g2),0.,sin(g2))*mix(.95,1.05,many);q.y+=many*.24*sin(g2*2.);q.yz*=rot(.82);q.xy*=rot(-.22);A=.3;}
  if(z>.9&&z<.94){q=C+sph(b,c)*mix(.07,.035,many);A=.9;}
  FORM(x_dials,q,A)
 }
 if(x_order>.01){ // the rings opened out into rows of code; the core reads along them
  float n=25.,q0=floor(b*n),cx=floor(c*3.),cy=floor(d*5.);uint w=uint(k)*41u;float word=step(.22,h(uint(q0/3.+k*.37)+w,71u))*step(q0,n*(.72+.28*h(uint(k),72u)));
  float x=((q0+(cx+.35+.6*e)*.25)/n*2.-1.)*1.08,y=.8-.23*k+((cy+.7*h(id,8u))/5.-.5)*.155;float l=line8(),lk=floor(l),lx=mix(-1.,1.,smoothstep(0.,.86,fract(l)));
  float at=step(abs(k-lk),.5),rd=at*(.8*step(x,lx)+3.*exp(-pow((x-lx)*4.,2.)))+.28*step(k,lk-.5);vec3 q=vec3(x,y,.3*x*x-.12+rd*.02);q.xz*=rot(.24);q.yz*=rot(.12);
  float in1=step(.42,h(uint(q0)+w,uint(cx+cy*3.)+20u))*word;on=mix(on,in1,step(j,C01(x_order*1.6-.3)));FORM(x_order,q,.62+1.15*rd)
 }
 if(x_order<-.01){ // the rings joined end to end: a nautilus, wound round the core, with its chambers
  float vv=(k+b)/8.,rr=mix(.075,1.12,pow(vv,.85)),th=log(rr/.075)/.172,A=al*1.05;float o2=o*1.3*rr;
  if(z<.42){float n=floor(vv*34.);rr=mix(.075,1.12,pow((n+.5)/34.,.85));th=log(rr/.075)/.172;float s2=d;float ri=rr/2.95;o2=(ri-rr)*s2;th-=.42*sin(s2*3.14159)*(1.-.2*s2);A=.42;}
  float me=fract(t_spin*.16-vv);A*=.75+2.8*pow(me,9.);float a1=th+2.35;vec3 q=vec3(cos(a1)*(rr+o2)*1.14+.25,sin(a1)*(rr+o2)*1.14+.16,(rr-.5)*.22);q.xz*=rot(.3*sin(uT*.35));q.yz*=rot(.22);
  FORM(-x_order,q,A)
 }
 if(x_iris>.01){ // an aperture: eight blades of code round an opening
  float H=.1+.62*C01(x_hole)+uV*.08,th=k/8.*TAU+x_hole*1.1+t_spin*.05,A;vec2 q2;
  if(z<.3){float g2=b*TAU+t_spin*.08;float r2=1.1+(z<.12?0.:z<.2?.05*step(.5,fract(g2*36./TAU))*c:.1)+(d-.5)*.008;q2=vec2(cos(g2),sin(g2))*r2;A=.62;}
  else{float ln=z<.62?0.:floor((z-.62)/.38*5.)+1.,e1=ln*.075+(ln<.5?o*.5:0.),L=sqrt(max(.02,1.17-H*H)),s2=mix(-H*.41,L,u);vec2 T=vec2(cos(th),sin(th)),D=vec2(-T.y,T.x);q2=T*(H+e1+.2*s2*s2)+D*s2;
   A=ln<.5?al*1.25:.4*step(.3,h(uint(u*26.+k*40.),uint(ln)+80u))*step(s2,L*.9);A*=1.-smoothstep(1.03,1.07,length(q2));}
  vec3 q=vec3(q2,.12*smoothstep(1.1,.2,length(q2)));FORM(x_iris,q,A)
 }
 if(x_iris<-.01){ // a slit: the rings drawn out to one great almond
  float in3=step(k,2.5),W=.8+.095*(k-3.),Hh=.3+.085*(k-3.),x=cos(g),y=sin(g);vec3 q=vec3(x*(W+o*.3),sign(y)*pow(abs(y),1.75)*(Hh+o),-.1*k+.5*x*x*-.3);if(in3>.5)q=vec3(x*(.15+.085*k+o*.5),y*(.15+.085*k+o*.5),.12);
  float A=al*(in3>.5?1.1:1.45);
  FORM(-x_iris,q,A)
 }
 if(x_bloom>.01){ // a rosette: every ring stands off the core and all of them pass through each other, two and two
  float fa=(k+.5*step(.5,z))/8.*TAU+t_spin*.16,be=(z<.5?1.:-1.)*.72;vec3 U=vec3(cos(fa),sin(fa),0.),V=vec3(-sin(fa)*cos(be),cos(fa)*cos(be),sin(be));float R=.54+o*.8;vec3 q=U*.5+(U*cos(g)+V*sin(g))*R;
  q.yz*=rot(.5+.25*sin(t_spin*.11));FORM(x_bloom,q,al*(.62+.8*pow(.5+.5*cos(g-t_spin*.9),6.)))
 }
 if(x_bloom<-.01){ // a reactor: forty coils round a hollow, and what arcs between them and the core
  float n=floor(b*5.),co=(k*5.+n)/40.*TAU+t_spin*.1,mi=fract(b*5.)*TAU+t_spin*.6,rr=.27+o*.8;vec3 Rd=vec3(cos(co),0.,sin(co));vec3 q=Rd*(.84+cos(mi)*rr)+vec3(0,sin(mi)*rr,0);float A=al*.85;
  if(z<.16){float g2=b*TAU,r2=z<.08?.55:1.14;q=vec3(cos(g2)*r2,(c-.5)*.05,sin(g2)*r2);A=.55;}
  if(z>.9){uint cl=uint(floor(uT*9.));float bt=floor(d*7.),a2=h(uint(bt),cl)*TAU,s2=b;q=vec3(cos(a2),0.,sin(a2))*(.1+.48*s2)+(vec3(h(uint(s2*9.)+uint(bt)*20u,cl),h(uint(s2*9.)+uint(bt)*20u,cl+7u),.5)-.5)*.16;A=1.1;}
  float chase=fract(co/TAU*2.-t_spin*.17);A*=.75+2.2*pow(chase,4.);q.yz*=rot(.88);q.xy*=rot(.2);FORM(-x_bloom,q,A)
 }
 if(x_wire>.01){ // the rings pulled out to strings, and the voice in them
  float t4=mod(g,TAU)/TAU*2.,s1=t4<1.?1.:-1.,x=(fract(t4)*2.-1.)*1.36,ev=1.-x*x/1.85;ev*=ev;float am=(.2+.85*uV)*(1.-.07*k);float y=am*ev*sin(x*(3.4+.85*k)-uT*(5.+.9*k)+k*1.7)*s1;vec3 q=vec3(x,y+o*.5*ev,s1*.3*ev);
  FORM(x_wire,q,al*(.2+1.25*ev))
 }
 if(x_wire<-.01){ // cut in two: the halves slide and do not meet
  float hs2=sin(g)>0.?1.:-1.;vec2 q2=vec2(cos(g),sin(g))*(.25+.115*k+o);q2.y+=hs2*(.05+.06*abs(x_slip));q2.x+=hs2*x_slip*.55;q2*=rot(hs2*x_slip*.22);q2*=rot(.5);
  vec3 q=vec3(q2,hs2*x_slip*.35);float A=al;if(z<.09){q2=vec2((b*2.-1.)*1.15,hs2*(.05+.06*abs(x_slip)))+vec2(hs2*x_slip*.55,0.);q2*=rot(hs2*x_slip*.22);q=vec3(q2*rot(.5),0.);A=.55;}
  FORM(-x_wire,q,A)
 }
 if(x_trail>.01){ // a comet: the rings strung out behind the core (ax, ay: where the tail goes)
  float L=length(vec2(x_ax,x_ay)),dd=.02+.115*k+.0165*k*k;vec3 W=tailAt();float R=.1+.38*sin(3.1*pow((k+.35)/8.6,.47));vec3 C=W*(dd-.62)*L;vec2 pr=vec2(-W.y,W.x);C.xy+=pr*x_bend*sin(dd*3.6-t_spin*1.5)*(.15+dd*.6);
  vec3 q=circ(C,W,R+o*.8,g);float A=al*(1.15-.07*k);if(z<.34){float sd=floor(b*70.),h1=h(uint(sd),81u),le=.7+1.1*h(uint(sd),82u),s2=d*le,g2=sd*2.4+t_spin*.3;R=(.06+.3*sqrt(h1))*smoothstep(-.12,.35,s2)*(1.-.45*s2/le);C=W*(s2-.62)*L;C.xy+=pr*x_bend*sin(s2*3.6-t_spin*1.5)*(.15+s2*.6);q=circ(C,W,R,g2);A=.6*pow(1.-d,1.3)*(.55+1.2*pow(fract(d*1.2-t_spin*.35+h1*7.),4.));}
  FORM(x_trail,q,A)
 }
 if(x_trail<-.01){ // a searchlight: the core is the lamp and the rings stand in its beam (ax, ay: where it points)
  vec3 W=beamAt();float dd=.2+.2*k,R=.09+.068*k;vec3 q=circ(W*(dd-.62),W,R+o*.7,g);float A=al*(1.1-.05*k);
  if(z<.42){float t2=pow(d,.75);dd=.08+1.6*t2;R=(.05+.34*dd)*sqrt(c);float g2=floor(b*90.)/90.*TAU;q=circ(W*(dd-.62),W,R,g2);A=.42*(1.-t2)*(.5+.9*fract(h(uint(b*90.),63u)*5.+uT*.7-t2));}
  FORM(-x_trail,q,A)
 }
 if(x_dish>.01){ // a dish, and the core held where all it hears comes together
  float R=.17+.125*k+o,A=al;float g2=g;if(z<.2){g2=floor(b*20.)/20.*TAU+t_spin*.1;R=.15+.95*d;A=.24;}vec3 q=vec3(cos(g2)*R,sin(g2)*R,-.5+.68*R*R);
  if(z>.95){float s2=floor(b*3.)/3.*TAU+.5;q=mix(vec3(cos(s2)*1.04,sin(s2)*1.04,.23),vec3(0,0,.5),d);A=.7;}
  vec3 W=beamAt(),U=normalize(cross(W,vec3(.23,-.31,-.92)));q=U*q.x+cross(W,U)*q.y+W*q.z;
  float wv=fract(R*.8+uT*.42);A*=1.15+1.9*pow(wv,7.)*(.5+uV*3.);FORM(x_dish,q,A)
 }
 if(x_dish<-.01){ // a gyroscope: two gimbals that turn and lock, and a rotor on its spindle
  float st=t_spin*.42,s1=floor(st)+smoothstep(.15,.62,fract(st)),s2=floor(st+.5)+smoothstep(.15,.62,fract(st+.5));vec3 q;float A=al;
  if(k>5.5){float R=.98+.07*(k-6.)+o*.7;q=vec3(cos(g)*R,sin(g)*R,0.);q.xz*=rot(s1*1.0472+.5);}
  else{float ro=step(k,3.5);if(ro<.5){float R=.8+.07*(k-4.)+o*.6;q=vec3(cos(g)*R,sin(g)*R,0.);}else{float R=.27+.115*k+o;q=vec3(cos(g+t_spin*1.4)*R,(k<2.5?0.:.05*(c-.5)),sin(g+t_spin*1.4)*R);A*=1.15;}
   if(ro>.5&&z<.12){q=vec3((c-.5)*.03,(d*2.-1.)*.8,(e-.5)*.03);A=.7;}
   q.yz*=rot(s2*1.0472+.45);q.xz*=rot(s1*.5236);}
  q.xy*=rot(.36+.1*sin(uT*.8));FORM(-x_dish,q,A)
 }
 p.xy-=uVel*.028*(k+1.)*(.4+.6*fr)*(1.-held); // the outer rings trail behind when it travels
 p.xy+=vec2(sin(uT*31.+k*2.),cos(uT*27.+k*3.))*uA*.012;
 p.xy*=rot(-x_tip);p.y+=x_lift;
 if(abs(x_dent)>.01){float sg=sign(x_dent);vec2 e2=p.xy+vec2(sg*.85,0.);float hit=exp(-dot(e2,e2)*1.9);p.x+=x_dent*hit*.95;p.y+=e2.y*hit*abs(x_dent)*.35;al*=1.+2.2*hit*abs(x_dent);}
 al*=mix(1.,mix(.5,1.15,smoothstep(-.7,.6,p.z)),held);
 p=look(p,mix(1.-.06*k,.35,held));p.xy+=uP*.05*x_tunnel*k;
 col=mix(hot,vec3(1),.25*step(.8,d)+.25*ring);al*=1.+uSpark*.6;
}
float f=smoothstep(d*.6,d*.6+.4,uF);vec3 du=sph(e,a)*(.75+c*.75);du.xz*=rot(uT*.6+c*3.);p=mix(du,p,f*f*(3.-2.*f));al*=smoothstep(0.,.5,uF)*mix(.3,1.,f);
al*=mix(.16,1.,uW)*on;vC=vec4(col*al,1.);gl_Position=on<.5?vec4(3.,3.,0.,1.):proj(p);gl_PointSize=max(1.,uS/250.*(1.2+p.z*.7)*(1.+.8*step(.97,e)));}`;

  const breathe = (t) => 0.025 * wave(t, 0.16);
  const pulseOut = (t, every) => ((t % every) / every) * 1.25; // a ripple from the core to the last ring

  const def = {
    id: "vigil",
    name: "Vigil",
    collection: "The Minds",
    description: "A burning core inside eight rings of code. They turn as they please until something matters, then fall into line and aim at it.",
    color: "#ffb45e",
    gain: 1.15,
    feel: { lean: 8, squash: 0.12 },
    channels: {
      align: { rest: 0, hz: 1.7 }, // the rings share one plane, facing what it looks at
      tunnel: { rest: 0, hz: 1.8 }, // and stand one behind another
      gather: { rest: 0, hz: 1.8 }, // drawn in onto the core
      flare: { rest: 0, hz: 2.4, damping: 0.6 }, // thrown wide
      flat: { rest: 0, hz: 1.4 }, // lying level
      tower: { rest: 0, hz: 1.6 }, // level and stacked
      cage: { rest: 0, hz: 1.5 }, // an armillary sphere
      break: { rest: 0, hz: 4 }, // their segments out of place
      sweep: { rest: 0, hz: 2, flow: true }, // a bright hand goes round
      spin: { rest: 1, hz: 1.6, flow: true },
      code: { rest: 1, hz: 2, flow: true }, // how fast it writes
      pulse: { rest: 0, hz: 14 }, // how far out a ripple is
      core: { rest: 0, hz: 3 },
      // What the rings become; two forms that exclude each other share a channel, one on each side of 0.
      dome: { rest: 0, hz: 2.2 }, // 1 a globe, -1 a bell on the ground
      crown: { rest: 0, hz: 2.4 }, // 1 a crown, -1 a wiper of arcs
      dials: { rest: 0, hz: 2 }, // 1 three planets, 2 eight dials
      order: { rest: 0, hz: 1.9 }, // 1 rows of code, -1 a nautilus
      iris: { rest: 0, hz: 3.4 }, // 1 an aperture, -1 a slit
      hole: { rest: 0, hz: 3.2, damping: 0.6 }, // how far the aperture is open
      bloom: { rest: 0, hz: 1.8 }, // 1 a rosette, -1 a reactor
      wire: { rest: 0, hz: 2.6 }, // 1 strings for the voice, -1 a disc cut in two
      slip: { rest: 0, hz: 3, damping: 0.6 }, // how far its halves are out of place
      trail: { rest: 0, hz: 3 }, // 1 a comet, -1 a searchlight
      ax: { rest: 0, hz: 3.4 }, // where tail or light goes
      ay: { rest: 0, hz: 3.4 },
      dish: { rest: 0, hz: 2.2 }, // 1 a dish, -1 a gyroscope
      bend: { rest: 0, hz: 3 }, // how a tail winds, a clapper hangs, a wiper stands
      bend2: { rest: 0, hz: 5 }, // which way the wiper goes
      hollow: { rest: 0, hz: 2.2 }, // all of them out at the rim
      dent: { rest: 0, hz: 6, damping: 0.6 }, // pushed in, > 0 from the left
      lift: { rest: 0, hz: 3 }, // the rings raised off the core
      tip: { rest: 0, hz: 3 }, // and tipped, like a hat
    },
    layers: [{ kind: "points", count: 110000, vertex: RINGS }],
    still: { flourish: 2.9, survey: 1.5, settle: 2.45, "poke-left": 0.24, "poke-right": 0.24, annoyed: 0.9, notification: 1.72, wave: 0.85, double: 0.72, jump: 0.24, "mini-enter": 0.4, "mini-enter-sleep": 1.5, "mini-alert": 2.05, wake: 0.6, yawn: 1.55, collapse: 0.3, confused: 2.5, sweep: 2.75, speak: 2.3 },

    look: (x, y, t) => ({ align: 0.9 + 0.05 * wave(t, 0.3), tunnel: 0.75, x: x * 0.05, y: y > 0 ? y * 0.05 : -y * 0.12, size: 0.95, core: 0.35, spin: 0.55 }),

    stages: {
      idle: (t) => ({ y: breathe(t), core: 0.12 * wave(t, 0.1) }),
      // Every ring steps off the core and they close into a rosette, turn through each other once, and let go.
      flourish: (t) => ({ bloom: ease(t, 1.5) * (1 - smooth(4.7, 5.9, t)), spin: 1 + 3.4 * hump(t, 0.6, 2.4, 5.4), y: 0.06 * ease(t, 1.4), core: 0.7 * hump(t, 1, 2.6, 5.2), size: 0.9 + 0.12 * hump(t, 0.4, 2.8, 5.8), tilt: 30 * ease(t, 5.4) * (1 - smooth(5, 6.2, t)), track: 0, wander: 0 }),
      // A searchlight goes over the room, and for one moment it stands on you.
      survey: (t) => { const k = ease(t, 0.8) * (1 - smooth(5.6, 6.5, t)); const a = -1.25 + 1.25 * smooth(0.9, 2.6, t) + 1.25 * smooth(3.5, 5.2, t); return { trail: -k, ax: 0.98 * Math.sin(a), ay: 0.16 + 0.12 * Math.cos(a * 2), core: 0.8 + 0.7 * hump(t, 2.3, 3, 3.8), spin: 0.6, track: 0, wander: 0 }; },
      // The rings come down one by one until they lie level, open once like a water lily while a ripple goes out, and close.
      settle: (t) => ({ flat: 0.92 * ease(t, 1.8) * (1 - smooth(5.8, 7, t)), tower: 0.24 * hump(t, 1.9, 3.6, 5.6), pulse: t > 2.2 && t < 5.8 ? pulseOut(t - 2.2, 1.8) : 0, y: -0.1 * ease(t, 2) + breathe(t), spin: 0.45 + 1.1 * hump(t, 1.9, 3.6, 5.8), light: 0.9, core: 0.2 + 0.7 * hump(t, 2, 3.6, 5.6), wander: 0.2, track: 0.2 }),
      // Strung out loosely, winding through the air.
      roam: (t, b) => ({ trail: 1, ax: -(b.facing || 1), ay: 0.05, bend: 0.5, spin: 1.5, y: 0.08 * wave(t, 0.35), core: 0.3, track: 0, wander: 0 }),

      // A gyroscope: a thought turns until something locks.
      think: (t) => ({ dish: -1, think: 0.8, spin: 2.4, code: 3, core: 0.3 + 0.4 * beat(t, 1.0), y: breathe(t), gazeX: 0.2, gazeY: 0.25, track: 0, wander: 0.2 }),
      // One: a globe is written, pole to pole. Two: a funnel. Three: a reactor.
      "work-1": (t) => ({ dome: 1, code: 4, spin: 1.5, core: 0.25 + 0.15 * wave(t, 1.15), y: breathe(t), track: 0.15, wander: 0.2 }),
      "work-2": (t) => ({ code: 5.5, spin: 2, tower: 0.55, flat: 0.8, core: 0.35, pulse: pulseOut(t, 1.6), track: 0.1, wander: 0.2, y: breathe(t) }),
      "work-3": (t) => ({ bloom: -1, code: 8, spin: 4.2, core: 1.2 + 0.9 * beat(t, 0.55), size: 0.98 + 0.03 * beat(t, 0.55), tilt: 5 * wave(t, 0.35), track: 0, wander: 0.1 }),
      // Planets: it keeps three little worlds going, or eight.
      juggle: (t) => ({ dials: 1, spin: 2.6, code: 3, core: 0.35, y: 0.03 * wave(t, 0.5), tilt: 5 * wave(t, 0.3), track: 0, wander: 0 }),
      "juggle-2": (t) => ({ dials: 2, spin: 3.6, code: 5, core: 0.7 + 0.3 * beat(t, 0.8), tilt: 7 * wave(t, 0.35), track: 0, wander: 0 }),

      error: (t) => ({ break: 0.75 + 0.25 * beat(t, 0.9), alarm: 0.75, spin: 0.35, code: 0.5, light: 0.8 + 0.25 * beat(t, 0.9), y: -0.07, tilt: 7, core: -0.6, wander: 0, track: 0.2 }),
      // Done: it wears a crown, and light goes up through it.
      attention: (t) => ({ crown: 1, spin: 2.4, core: 0.5 + 1.2 * beat(t, 1.5, 3), size: 1 + 0.07 * beat(t, 1.5), y: 0.04 + 0.12 * hump(t % 1.5, 0, 0.3, 1.2), light: 1.05 + 0.25 * beat(t, 1.5), tilt: 4 * wave(t, 1 / 3), gazeY: 0, track: 0.3, wander: 0 }),
      // It needs you: an aperture, shut, that snaps open on the fire behind it.
      notification: (t) => ({ iris: 1, hole: 0.62 * hump(t % 1.3, 0.12, 0.3, 1.25), core: 0.2 + 1.5 * hump(t % 1.3, 0.1, 0.3, 1.2), provoke: 0.4, near: 0.5, size: 1 + 0.06 * hump(t % 1.3, 0.1, 0.32, 1.2), spin: 1.2, track: 0.7, wander: 0 }),
      // Arcs swing over the ground from side to side, and nothing is left behind them.
      sweep: (t) => ({ crown: -1, bend: 0.62 * wave(t, 0.42), bend2: Math.cos(t * 0.42 * Math.PI * 2), spin: 0.5, core: 0.4, code: 0.6, y: 0.08, track: 0, wander: 0 }),
      // Something heavy lies on the stacked rings: they sink, and heave it up again.
      carry: (t) => { const up = hump(t % 3, 0.3, 0.55, 2.6); return { flat: 1, tower: 0.3 + 0.2 * up, y: -0.2 + 0.2 * up, tall: 0.92 + 0.1 * up, core: 0.8 + 0.5 * hump(t % 3, 0.25, 0.5, 1.4), gather: 0.12, spin: 0.7, tilt: 4 * wave(t, 1 / 3), track: 0.1, wander: 0.2 }; },

      // All of it draws back to the rim, wide and tall, round a core gone small; then it sags, half asleep.
      yawn: (t) => { const k = hump(t, 0.2, 1.5, 2.5), down = smooth(2, 2.9, t); return { align: ease(t, 0.7) * (1 - smooth(2, 2.7, t)), hollow: k, tall: 1 + 0.26 * k, wide: 1 - 0.14 * k, gazeY: 0.35 * k, core: -0.9 * k - 0.4 * down, flat: 0.96 * down, tower: -0.6 * down, gather: 0.3 * down, tilt: 6 * down, spin: 0.4, light: 1 - 0.38 * ease(t, 2.8), track: 0, wander: 0 }; },
      // Its rings hang down round the core like a shut umbrella; it lifts them, and they sink again.
      doze: (t) => { const up = hump(t % 6, 0, 0.8, 4.6); return { flat: 0.96, tower: -0.62 + 0.3 * up, gather: 0.3, y: 0.02 + 0.09 * up, light: 0.6 + 0.12 * up, core: -0.5 + 0.35 * up, spin: 0.25, code: 0.2, tilt: 7 - 6 * up, rate: 0.6, gazeY: -0.3 * (1 - up), track: 0.1, wander: 0 }; },
      // Nothing holds them: they drop like a coin, and rock till they lie still.
      collapse: (t) => ({ flat: 1, tower: 0.35 * hump(t, 0, 0.12, 0.4) - 0.1, gather: 0.42 * ease(t, 0.6), y: 0.08 * hump(t, 0, 0.12, 0.3) - 0.42 * smooth(0.12, 0.5, t) + 0.1 * hump(t, 0.5, 0.62, 0.85), light: 1 - 0.6 * ease(t, 1.3), tilt: 17 * ease(t, 0.12) * Math.exp(-2.8 * t) * Math.cos(t * 13), spin: 0.25 + 2.6 * (1 - ease(t, 0.9)), code: 0.1, core: -0.6, track: 0, wander: 0 }),
      // The rings lie in a heap; only the core still glows, slowly.
      sleep: (t) => ({ flat: 1, gather: 0.42, tower: -0.1, y: -0.42, light: 0.3 + 0.12 * wave(t, 0.09), core: -0.5 + 0.35 * wave(t, 0.09), spin: 0.08, code: 0.03, rate: 0.55, track: 0, wander: 0 }),
      // They leap up off the ground in a column, stand as a sphere, and turn as they please again.
      wake: (t) => ({ flat: 1 - smooth(0.75, 1.3, t), tower: -0.1 + 1.2 * hump(t, 0.1, 0.5, 1), hollow: 0.75 * hump(t, 0, 0.4, 1), cage: hump(t, 0.75, 1.1, 1.6), gather: 0.42 * (1 - ease(t, 0.35)), y: -0.42 * (1 - ease(t, 0.55)), light: 0.4 + 0.75 * ease(t, 0.5), spin: 1 + 4 * hump(t, 0.2, 0.8, 1.6), core: 1.3 * hump(t, 0.05, 0.5, 1.5), track: 0.4, wander: 0 }),

      // Held: the core is in the hand and the rings hang from it, and swing after it.
      drag: (t, b) => ({ trail: 1, ax: clamp(-b.vx * 0.3, -0.85, 0.85), ay: -0.85, bend: 0.12 + 0.05 * clamp(b.speed, 0, 4), spin: 2, core: 0.7, provoke: 0.35, track: 0, wander: 0, ground: 0 }),
      // Struck: the rings buckle on that side, it is thrown off, and it looks at what did it.
      "poke-left": (t) => ({ align: 1 - smooth(1, 1.5, t), dent: 0.95 * hump(t, -0.05, 0.08, 1.05), x: 0.32 * hump(t, 0, 0.15, 1.1), tilt: 12 * hump(t, 0, 0.18, 1), core: 1.1 * hump(t, 0, 0.12, 0.8), pulse: clamp(t * 1.9, 0, 1.4), tunnel: 0.95 * hump(t, 0.3, 0.6, 1.5), gazeX: -hump(t, 0.05, 0.25, 1.5), track: 0, wander: 0 }),
      "poke-right": (t) => ({ align: 1 - smooth(1, 1.5, t), dent: -0.95 * hump(t, -0.05, 0.08, 1.05), x: -0.32 * hump(t, 0, 0.15, 1.1), tilt: -12 * hump(t, 0, 0.18, 1), core: 1.1 * hump(t, 0, 0.12, 0.8), pulse: clamp(t * 1.9, 0, 1.4), tunnel: 0.95 * hump(t, 0.3, 0.6, 1.5), gazeX: hump(t, 0.05, 0.25, 1.5), track: 0, wander: 0 }),
      // Enough. The rings narrow to a slit, red, with the fire standing upright in it; then it narrows once more, and comes nearer.
      annoyed: (t) => { const k = 1 - smooth(1.65, 2.2, t); const again = hump(t, 0.72, 0.9, 1.5); return { iris: -k * ease(t, 0.16), alarm: 0.95 * k, provoke: 1.1 * k, near: k, core: (0.4 + 0.9 * hump(t, 0, 0.14, 0.7) + 1.3 * again) * k, tall: 1 - 0.3 * hump(t, 0, 0.12, 0.34) + (0.12 - 0.42 * again) * k, wide: 1 + 0.08 * again, size: 1 + (0.06 + 0.12 * again) * k, x: 0.016 * wave(t, 9) * k * (0.4 + again), spin: 2.4, track: 0.8 * k, wander: 0 }; },
      // It draws in to a point, bursts into dust, and the dust finds its rings again.
      double: (t) => ({ gather: 1.1 * hump(t, 0, 0.2, 0.42), form: 1 - 0.58 * hump(t, 0.24, 0.42, 1.25), flare: 0.7 * hump(t, 0.24, 0.46, 1.3), spin: 1 + 6 * hump(t, 0, 0.5, 1.8), core: 1.9 * hump(t, 0, 0.28, 1.3), pulse: t > 0.25 && t < 1.2 ? (t - 0.25) * 1.6 : 0, light: 1 + 0.6 * hump(t, 0.3, 0.5, 1.4), y: 0.1 * hump(t, 0.1, 0.45, 1.3), track: 0.2, wander: 0 }),

      // It glides: the rings lean back off the core like the wake of a ship.
      walk: (t, b) => ({ trail: 0.95, ax: -(b.facing || 1) * 0.62, ay: 0.02, bend: 0.08, spin: 1.5, y: 0.035 * wave(b.travelled, 0.45), core: 0.3, size: 1.05, track: 0, wander: 0 }),
      run: (t, b) => ({ trail: 1, ax: -(b.facing || 1) * 1.12, ay: 0.03, bend: 0.05, spin: 3.4, core: 1, tall: 0.78, y: 0.03 * wave(b.travelled, 0.5), light: 1.1, track: 0, wander: 0 }),
      // Up it is a rocket; at the top the tail turns over, and down it is a falling star.
      jump: (t, b) => { const up = clamp(0.45 * Math.cos(Math.min(t / 0.84, 1) * Math.PI) + b.vy * 0.25, -1, 1); return { trail: 1, ax: clamp(-b.vx * 0.12, -0.4, 0.4), ay: -up, bend: 0.03, core: 1.1, spin: 3, wide: 0.85, tall: 1.05, light: 1.1, track: 0, wander: 0, ground: 0 }; },
      fall: (t) => ({ trail: 1, ax: 0.05 * wave(t, 1.3), ay: 1.1, bend: 0.14, core: 0.8, spin: 3.4, wide: 0.72, x: 0.02 * wave(t, 5), track: 0, wander: 0, ground: 0 }),
      // It lifts its rings to you like a hat.
      wave: (t) => { const k = ease(t, 0.35) * (1 - smooth(1.6, 2.1, t)); return { flat: ease(t, 0.3) * (1 - smooth(1.8, 2.2, t)), tower: 0.16 * k, gather: 0.12 * k, lift: 0.62 * k - 0.1 * hump(t, 0, 0.12, 0.3), tip: (0.3 + 0.16 * wave(t, 1.6)) * k, x: -0.08 * k, tilt: 5 * wave(t, 0.8) * k, core: 0.9 * k, track: 0.5, wander: 0 }; },
      // A bell stood on the edge, and the core hangs in it and hardly swings.
      perch: (t) => ({ dome: -1, bend: 0.75 * wave(t, 0.32), spin: 0.5, core: 0.25 + 0.15 * wave(t, 0.2), track: 0.5, wander: 0.5 }),

      "mini-idle": (t) => ({ x: -0.5, size: 0.8, y: breathe(t), gazeX: -0.55, align: 0.3, track: 0.5, wander: 0.4, ground: 0 }),
      "mini-enter": (t) => ({ x: 0.75 - 1.15 * ease(t, 0.65), size: 0.84, trail: 1 - smooth(0.55, 1.15, t), ax: 1, ay: 0.05, spin: 4 * (1 - ease(t, 1)) + 1, core: 0.8 * hump(t, 0, 0.4, 1.2), gazeX: -0.5, track: 0, wander: 0, ground: 0 }),
      "mini-enter-sleep": (t) => ({ x: 0.6 - 1.04 * ease(t, 1.3), y: -0.2 * ease(t, 1.6), size: 0.82, trail: 0.9 * (1 - smooth(0.3, 1.1, t)), ax: 0.7, ay: 0.1, flat: 0.95 * ease(t, 1.6), gather: 0.4 * ease(t, 1.6), light: 0.75 - 0.4 * ease(t, 1.6), spin: 0.3, core: -0.4 * ease(t, 1.5), track: 0, wander: 0, ground: 0 }),
      "mini-crabwalk": (t) => ({ x: -0.42, size: 0.72, trail: 1, ax: 0.85, ay: 0.03, bend: 0.16, core: 0.4, y: 0.04 * wave(t, 1), spin: 2.2, track: 0, wander: 0, ground: 0 }),
      // The lamp stays at the edge and its light comes in.
      "mini-peek": (t) => ({ x: -0.5 * ease(t, 0.4), size: 0.86, trail: -1, ax: -0.9 * ease(t, 0.3), ay: 0.2 + 0.16 * wave(t, 0.5), core: 0.9, near: 0.5, track: 0, wander: 0, ground: 0 }),
      "mini-working": (t) => ({ x: -0.5, size: 0.72, dome: 1, code: 5, spin: 1.8, core: 0.4 + 0.2 * wave(t, 1.15), y: breathe(t), track: 0, wander: 0.1, ground: 0 }),
      "mini-alert": (t) => ({ x: -0.55, size: 0.68 + 0.06 * hump(t % 0.9, 0.05, 0.2, 0.8), iris: 1, hole: 0.62 * hump(t % 0.9, 0.05, 0.2, 0.85), alarm: 0.6, core: 0.2 + 1.5 * hump(t % 0.9, 0.05, 0.2, 0.8), gazeX: -0.35, track: 0.2, wander: 0, ground: 0 }),
      "mini-happy": (t) => ({ x: -0.55, size: 0.76, crown: 1, spin: 2.6, core: 0.6 + 0.6 * beat(t, 1), light: 1.05 + 0.25 * beat(t, 1), y: 0.04 + 0.07 * Math.abs(wave(t, 0.5)), track: 0, wander: 0, ground: 0 }),
      "mini-sleep": (t) => ({ x: -0.44, y: -0.2, size: 0.82, flat: 0.95, gather: 0.4, light: 0.3 + 0.1 * wave(t, 0.09), core: -0.4, spin: 0.08, code: 0.03, rate: 0.55, track: 0, wander: 0, ground: 0 }),

      // A dish, turned up to the sound; what it hears runs in to the core. Now and then it turns to hear better.
      listen: (t) => { const s = smooth(1.6, 1.95, t % 5) - smooth(4.1, 4.45, t % 5); return { dish: 1, ax: -0.78 + 0.42 * s, ay: 0.36 + 0.3 * s, gazeX: 0, gazeY: 0, spin: 0.15, code: 0.15, core: 0.2 + 0.2 * wave(t, 0.5), voice: 0.2 + 0.16 * wave(t, 0.8), x: 0.05, tilt: -5 * s, track: 0, wander: 0 }; },
      // The rings are strings, and the voice is in them.
      speak: (t) => ({ wire: 1, speak: 1, core: 0.5, spin: 0.7, code: 2, light: 1.05, track: 0.3, wander: 0 }),
      // Opened out into rows; the core goes along the line it reads.
      read: (t) => ({ order: 1, code: 2.6, spin: 0.5, core: 0.2, y: breathe(t), track: 0, wander: 0 }),
      // Wound up from now to the beginning, chamber by chamber, and a light goes back through them.
      remember: (t) => ({ order: -1, spin: -1.8, think: 0.4, core: 0.2 + 0.2 * wave(t, 0.4), y: breathe(t), tilt: 7 * wave(t, 0.09), track: 0, wander: 0 }),
      // Cut across, the halves try one place and then another, and do not meet.
      confused: (t) => ({ wire: -1, slip: [0.7, -0.35, 0.5, -0.65, 0.2, -0.55][Math.floor(t / 0.9) % 6], spin: 1.2 * wave(t, 0.23), break: 0.08, core: 0.3 * wave(t, 0.8), tilt: 7 * wave(t, 0.31), track: 0, wander: 0 }),
    },
  };

  root.NyxPresences[def.id] = def;
  if (typeof module !== "undefined" && module.exports) module.exports = def;
})(typeof globalThis !== "undefined" ? globalThis : null);
