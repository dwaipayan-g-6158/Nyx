"use strict";

// Vigil: a burning core inside eight rings of code that never agree on a direction. When something matters they fall into line,
// or become an instrument: a globe, a compass, a telescope, a wheel, an aperture, a dish. It is always the same eight rings and the core.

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
vec2 lineAt(){float l=mod(uT*.42,8.);return vec2(floor(l),fract(l));} // which line it reads, and how far through it is
float lineX(float f){return smoothstep(0.,.86,f);}
vec3 pageAt(float n,float x){float s=n<3.5?-1.:1.,X=s<0.?1.12-1.02*x:.1+1.02*x;return vec3(s*X,.5-.32*mod(n,4.)+.13*sin(pow(X/1.2,.6)*3.1),.32*X*X-.1);} // a line of the open book: 0 to 3 on the left, 4 to 7 on the right
vec3 cogAt(vec3 q){q.yz*=rot(.5);q.xz*=rot(.28);return q;}
void coreAt(){cp=vec3(0);cs=vec3(1);float w;
 w=C01(-x_dome);cp=mix(cp,vec3(x_bend*.3,-.62,0),w);
 w=C01(x_crown);cp=mix(cp,vec3(0,.12,0),w);
 w=C01(-x_crown);cp=mix(cp,vec3(0,-1.,0),w);
 w=C01(x_order);if(w>0.){vec2 l=lineAt();float n=mod(l.x+1.,8.),e=smoothstep(.88,1.,l.y);cp=mix(cp,mix(pageAt(l.x,lineX(l.y)),pageAt(n,0.),e)+vec3(0,0,.1),w);cp.yz*=rot(.24*w);cp*=mix(1.,.82,w);cs=mix(cs,vec3(.46),w);}
 w=C01(-x_order);cp=mix(cp,vec3(.25,.16,0),w);cs=mix(cs,vec3(.55),w);
 w=C01(x_iris);cs=mix(cs,vec3(.55+.9*x_hole),w);
 w=C01(-x_bloom);cs=mix(cs,vec3(1.1),w);
 w=C01(-x_wire);cp=mix(cp,vec3(x_slip*.55,0,.1),w);
 w=C01(x_trail);cp=mix(cp,-tailAt()*.82*length(vec2(x_ax,x_ay)),w);
 w=C01(x_roll);cs=mix(cs,vec3(1.1),w);
 w=C01(-x_roll);cp=mix(cp,vec3(0,.02,.05),w);cs=mix(cs,vec3(.62),w);
 w=C01(x_dart);cp=mix(cp,vec3(x_ax*.62,0,0),w);cs=mix(cs,vec3(1.5,.62,.62),w);
 w=C01(-x_dart);cp=mix(cp,vec3(0,mix(-.8,-.42,C01(x_hole)),0),w);cs=mix(cs,mix(vec3(1.2,.4,1.2),vec3(.6,1.4,.6),C01(x_hole)),w);
 w=C01(x_chute);cp=mix(cp,vec3(x_bend*.2,-.79,0),w);cs=mix(cs,vec3(.85),w);
 w=C01(-x_chute);cp=mix(cp,beamAt()*.24,w);cs=mix(cs,vec3(.75),w);
 w=C01(x_cog);cp=mix(cp,cogAt(vec3(-.36,-.24,0)),w);cs=mix(cs,vec3(.8),w);
 w=C01(x_dawn);cp=mix(cp,vec3(0,-.4+.2*x_hole,0),w);cs=mix(cs,vec3(1.1),w);
 w=C01(-x_dawn);cp=mix(cp,vec3(0,-.62,0),w);cs=mix(cs,vec3(1.5,.55,1.5),w);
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
 float life=fract(uT*(.12+.1*b)+c);vec3 q=sph(d,e);q.xz*=rot(life*2.5+c*9.);float R=.16+life*(.75+.5*x_flare+.5*uSpark);p=q*R*mix(1.,.45,C01(x_trail))+cp;p.x-=x_ax*life*1.5*C01(x_dart);p+=tailAt()*life*1.7*C01(x_trail)*length(vec2(x_ax,x_ay));p=mix(p,p+beamAt()*life*1.5,C01(-x_trail));p=mix(p,vec3(q.xz*(.12+.5*life),.15+life*1.5).xzy,C01(x_crown));p.xy-=uVel*.05*life;al=(1.-life)*smoothstep(0.,.1,life)*1.3;col=mix(hot,vec3(1),.3*(1.-life));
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
 if(x_order>.01){ // an open book: every ring is one line of large signs, and a light reads along it
  vec2 l=lineAt();float lx=lineX(l.y),at=step(abs(k-l.x),.5),sd=k<3.5?-1.:1.,rw=mod(k,4.);vec3 q;float A;
  if(z<.3){ // the pages: their edges, and the thickness of the book below them
   float lay=floor(max(0.,z/.3*6.-2.)),dn=lay*.035,X=mix(.0,1.2,c),Y;if(d<.62){float bt=step(.42,d/.62);Y=mix(.76,-.72-dn,bt);X=1.2*c+dn*.5*bt;if(bt<.5&&lay>0.5)X=0.;}else if(d<.9){X=1.2+dn*.6;Y=mix(.76-dn*2.,-.72-dn,c);}else{X=.012*c;Y=mix(.76,-.74,e);}
   q=vec3(sd*X,Y+.13*sin(pow(min(X,1.2)/1.2,.6)*3.1),.32*X*X-.1);A=lay<.5?1.7:.75;
  }else if(z<.4&&at>.5){float x=b*lx;q=pageAt(k,x);q.y-=.135+.012*c;A=1.1+1.6*pow(x/max(lx,.02),6.);} // what is read is underlined
  else{
   float n=5.,q0=floor(b*n),cx=floor(c*3.),cy=floor(d*4.);uint w=uint(k)*41u;float x=(q0+.14+(cx+.12+.76*e)*.24)/n;
   on=step(.36,h(uint(q0)+w,uint(cx+cy*3.)+20u))*step(q0,n-1.5+step(.3,h(uint(k),72u)));if(cx<.5&&cy<.5)on=1.;
   q=pageAt(k,x);q.y+=((cy+.14+.72*h(id,8u))/4.-.5)*.2;float past=step(k,l.x-.5)+at*step(x,lx);A=.95+.6*past+at*(.35+2.6*exp(-(x-lx)*(x-lx)*25.));
  }
  q.yz*=rot(.24);q*=.82;on=mix(1.,on,C01(x_order*1.6-.3));FORM(x_order,q,A)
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
 if(x_trail>.01){ // a chain that hangs from the core: a shackle round it, five links, and the open ring that held something (ax, ay: where it hangs)
  vec2 D=vec2(x_ax,x_ay);float L=length(D);D/=L+.02;vec2 S=vec2(-D.y,D.x);float tb=d*TAU,wr=.02+.012*step(k,.5);vec3 q;float A=al*.55+.35;
  if(k<.5||k>5.5){float R=k<.5?.27:.19,cy=k<.5?0.:1.72,an=k<.5?g:(b*.8+.1)*TAU;vec2 e2=vec2(cos(an),sin(an))*(R+wr*cos(tb));if(k>6.5)e2=vec2(cos(an),sin(an))*(R+.055);q=vec3(e2.x*S+(cy-e2.y*(k<.5?1.:-1.))*D,wr*sin(tb));if(k>5.5)A*=1.15;}
  else{float t4=b*4.,hl=.095,hw=.088,sx,sy;vec2 nr;if(t4<1.){sy=(t4*2.-1.)*hl;sx=hw;nr=vec2(1,0);}else if(t4<2.){float an=(t4-1.)*3.14159;nr=vec2(cos(an),sin(an));sx=nr.x*hw;sy=hl+nr.y*hw;}else if(t4<3.){sy=(t4*2.-5.)*hl;sx=-hw;nr=vec2(-1,0);}else{float an=(t4-3.)*3.14159;nr=vec2(cos(an),-sin(an));sx=nr.x*hw;sy=-hl+nr.y*hw;}
   vec2 e2=vec2(sx,sy)+nr*wr*cos(tb);float ed=mod(k,2.),ta=mix(.12,1.02,ed)+.2*sin(uT*.8+k);q=vec3((e2.x*cos(ta))*S+(.145+k*.262+e2.y)*D,e2.x*sin(ta)+wr*sin(tb));A*=.9+.35*ed;}
  float dd=max(0.,dot(q.xy,D));q.xy+=S*x_bend*sin(t_spin*.8-dd*.55)*dd*dd*.6;q.xy=q.xy*mix(.8,1.,C01(L))-D*.82*L;
  A*=.8+1.7*pow(fract(dd*.45-t_spin*.22),5.);FORM(x_trail,q,A)
 }
 if(x_trail<-.01){ // a searchlight: the core is the lamp and the rings stand in its beam (ax, ay: where it points)
  vec3 W=beamAt();float dd=.2+.2*k,R=.09+.068*k;vec3 q=circ(W*(dd-.62),W,R+o*.7,g);float A=al*(1.1-.05*k);
  if(z<.42){float t2=pow(d,.75);dd=.08+1.6*t2;R=(.05+.34*dd)*sqrt(c);float g2=floor(b*90.)/90.*TAU;q=circ(W*(dd-.62),W,R,g2);A=.42*(1.-t2)*(.5+.9*fract(h(uint(b*90.),63u)*5.+uT*.7-t2));}
  FORM(-x_trail,q,A)
 }
 if(x_roll>.01){ // a great wheel standing on its edge: two rims, the treads between them, crossed spokes, and the core for a hub
  float W=.17,an=b*TAU,R,zz,A=al;vec3 q;
  if(k<4.){R=mix(1.,.9,mod(k,2.))+o*.55;zz=k<2.?W:-W;zz+=.01*(c-.5);A*=mod(k,2.)<.5?1.35:.8;}
  else if(k<5.){an=(floor(b*26.)+.5+.1*(c-.5))/26.*TAU;R=1.+.02*e;zz=mix(-W,W,d);A=1.05;}
  else if(k<7.){float n=floor(b*20.),sg=mod(n,2.)*2.-1.;float s2=d;an=(floor(n*.5)+.5)/10.*TAU;R=mix(.24,.9,s2);an+=sg*1.0*(1.-s2)*(k<5.5?1.:.8);zz=(k<5.5?1.:-1.)*mix(.06,W,s2);A=.42;}
  else{R=.24+o*.5;zz=.1*sign(z-.5);A*=1.2;}
  an-=t_turn;q=vec3(cos(an)*R,sin(an)*R,zz);A*=1.+1.9*exp(-(q.y+1.)*(q.y+1.)*13.);A*=mix(.45,1.,smoothstep(-W,W,zz));q.xz*=rot(.72);FORM(x_roll,q,A)
 }
 if(x_roll<-.01){ // a compass: a graduated rim, the rose, and a needle that looks for the way it goes
  float A,an;vec3 q=vec3(0);
  if(k<2.5){an=b*TAU;float R=k<.5?1.14+o*.3:k<1.5?.96+.012*(c-.5):0.;if(k>1.5){float n=floor(b*72.),lg=mod(n,9.)<.5?1.:mod(n,3.)<.5?.55:.28;an=n/72.*TAU+(e-.5)*.012;R=1.13-.17*lg*d;A=.95;}else A=al*1.2;an+=t_spin*.07;q=vec3(cos(an)*R,sin(an)*R,0.);}
  else if(k<5.5){ // the rose: every point is half lit and half dark
   float mi=step(4.5,k),n=floor(b*4.),tip=mi>.5?.56:.9,sr=mi>.5?.2:.24,r1=sqrt(c),sg=z<.5?1.:-1.;vec2 T=vec2(tip,0.),S=vec2(cos(.7854),sin(.7854)*sg)*sr,v=d<.4||sg<0.?(d<.2?T*c:d<.6?mix(T,S,c):S*c):mix(T,S,e)*r1;
   A=sg>0.?.8:.5;if(d<.6)A*=1.25;an=(n+mi*.5)/4.*TAU+t_spin*.07;v*=rot(-an);q=vec3(v,.02);A*=mi>.5?.7:1.;}
  else{ // the needle
   float sg=k<6.5?1.:-1.,r1=sqrt(c),s2=z<.5?1.:-1.;vec2 v=mix(vec2(.84*sg,0.),vec2(0.,.085*s2),e)*(d<.45?1.:r1);if(sg<0.&&d>=.45)v=mix(vec2(-.84,0.),vec2(0.,.085*s2),e);an=(1.-uFace)*1.5708+.5*sin(uT*.62)+.22*sin(uT*1.7);v*=rot(-an);q=vec3(v,.17);A=sg>0.?2.1:.9;}
  q.yz*=rot(.82+.1*sin(uT*.5));q.xy*=rot(.16*sin(uT*.37));q.y+=.02;FORM(-x_roll,q,A)
 }
 if(x_dart>.01){ // a blade: two swept edges, the grain between them, and the air it cuts (ax: which way)
  float sg=z<.5?1.:-1.,A=al;vec2 v;float zz=0.;vec2 N=vec2(1.12,0.),T=vec2(-.62,.74),K=vec2(-.2,0.);
  if(k<2.){v=mix(N,T,pow(b,.85));v.y-=.1*sin(b*3.14159)*.9;v-=vec2(1.,0.)*(k*.05+o*.35);A=1.35*al+.3;}
  else if(k<3.){v=mix(K,T,b);v.x+=o*.4;A=al*1.2;}
  else if(k<5.){float s2=(floor(c*6.)+.6+(k-3.)*.45)/6.6;vec2 a2=mix(N,K,s2),b2=mix(N,T,mix(s2,1.,s2));float w=b;v=mix(a2,mix(K,T,1.-(1.-s2)*.15),w*(.4+.6*s2));v=mix(mix(N,K,s2),mix(K,T,s2),w);v.y-=.05*sin(w*3.14159);A=(.3+.5*on)*(.6+.9*pow(fract(w*.9-t_spin*.35+s2),4.));}
  else if(k<6.){v=mix(N,K,b);zz=.12*sin(b*3.14159);A=al*1.1;}
  else{float n=floor(b*13.),h1=h(uint(n),91u),h2=h(uint(n),92u+uint(k)),fl=fract(t_spin*(.16+.12*h2)+h1);v=vec2(-.35-.35*n/13.-fl*.55-c*.42*h2,n/13.*.8);A=.8*(1.-c)*sin(fl*3.14159);zz=.1*(h2-.5);}
  v.y*=sg;zz+=abs(v.y)*.16;vec3 q=vec3(v,zz);q.yz*=rot(.72);q.x*=x_ax;q.y-=.03;FORM(x_dart,q,A)
 }
 if(x_dart<-.01){ // a spire: the rings pressed to a disc, then let go into one tall needle, and the shock they leave on the ground (hole: how far it is out)
  vec3 q;float A,ht=mix(.07,1.,x_hole),wd=mix(2.7,1.,C01(x_hole));
  if(k<5.5){float n=floor(b*12.),v=c,an=n/12.*TAU+t_spin*.45;if(z<.3){v=(floor(c*9.)+.5)/9.*.62+.05+.02*(d-.5);an=b*TAU;}
   float pr=.3*wd*(v<.24?pow(v/.24,.7):pow(1.-(v-.24)/.76,1.25));q=vec3(cos(an)*pr,-1.+2.62*v*ht,sin(an)*pr);A=(z<.3?.8:.95)*(.7+1.6*pow(fract(v*1.3-t_spin*.4+n*.31),4.));}
  else{float R=(.34+.24*(k-6.))*(.55+.95*C01(x_pulse))+o*.6;q=vec3(cos(g)*R,-1.05,sin(g)*R);A=al*1.6*(1.-.6*C01(x_pulse));}
  q.yz*=rot(.3*(1.-.6*C01(x_hole)));q.xy=q.xy*.72-vec2(0.,.1);FORM(-x_dart,q,A)
 }
 if(x_chute>.01){ // a parachute: panels full of air, scalloped at the rim, and every line runs down to the core
  float N=10.,A=al,an=b*TAU,v=0.;vec3 q;float pn=(floor(b*N)+.5)/N*TAU;
  if(k<2.){an=pn+(e-.5)*.012;v=c;A=.9;}
  else if(k<3.5){v=.012*c;A=1.3;}
  else if(k<6.){v=(k<4.5?.22:.5)+(floor(d*4.)+.7*e)*.045;A=.8*on;}
  if(k<6.){float sc=abs(sin((an/TAU*N-.5)*3.14159)),rr=1.13*pow(max(0.,cos(v*1.5708)),.72)*(1.+.05*sc*(1.-v));float y=.34+.86*sin(v*1.5708)+.12*sc*(1.-v)*(1.-v)+.02*sin(uT*7.+an*3.)*(1.-v);q=vec3(cos(an)*rr,y,sin(an)*rr);}
  else{q=mix(vec3(cos(pn)*1.13,.34,sin(pn)*1.13),vec3(0,-.86,0),c);A=.5+.4*(1.-c);}
  q.yz*=rot(-.2);q.xy+=vec2(0.,.05);float up=(q.y+.86)*.5;q.x+=x_bend*mix(.25,-.2,C01(up));q.xy=q.xy*.82-vec2(0.,.12);FORM(x_chute,q,A)
 }
 if(x_chute<-.01){ // a telescope: three tubes drawn out toward it, the core for a lens, and its mark on what it looks at (ax, ay: where)
  vec3 W=beamAt(),q;float A=al,an=b*TAU+t_spin*.2;
  if(k<6.){float i=floor(k/2.),e1=mod(k,2.),R=.19+.115*i,s0=-1.02+.47*i,s1=s0+.54;
   if(z<.42){an=(floor(b*12.)+.03*c)/12.*TAU+t_spin*.2;q=circ(W*mix(s0,s1,d),W,R,an);A=.5;}
   else if(z<.72){float n=16.+6.*i;an=(floor(b*n)+.7*e)/n*TAU+t_spin*.2;q=circ(W*mix(s0,s1,.3+.13*floor(c*3.)+.1*d),W,R,an);A=.55*step(.45,h(uint(b*n)+uint(k)*31u,uint(c*3.)));}
   else{q=circ(W*mix(s0,s1,e1),W,R+.025*c*step(.5,e1),an);A=1.3;}}
  else if(k<7.){if(z<.5)q=circ(W*(.48+.02*c),W,.47+.05*c,an);else{float n=floor(b*7.);vec3 P1=circ(W*.47,W,.42,n/7.*TAU+t_spin*.2),P2=circ(W*.47,W,.2,(n+1.3)/7.*TAU+t_spin*.2);q=mix(P1,P2,c);}A=1.2;}
  else{float D=1.36;if(z<.3){float dz=(floor(b*7.)+.62*c)/7.;q=W*mix(.62,D-.05,dz)+vec3((d-.5)*.012);A=1.2;}
   else{vec2 r2;if(z<.75)r2=vec2(cos(b*TAU),sin(b*TAU))*(.17+.018*c);else{float n=floor(b*4.);r2=vec2(cos(n*1.5708),sin(n*1.5708))*mix(.1,.29,c)+.012*(d-.5);}q=W*D;q.xy+=r2;A=1.7;}}
  q=q*.8-W*.1;FORM(-x_chute,q,A)
 }
 if(x_cog>.01){ // clockwork: two wheels with teeth, the one drives the other
  float sm=step(4.5,k),N=mix(14.,8.,sm),R=mix(.72,.4114,sm),kk=mix(k,k-5.,sm),an=b*TAU,ta=t_spin*.22,phi=.72,rr,zz=0.,A=al;
  vec2 C=sm<.5?vec2(-.36,-.24):vec2(-.36,-.24)+1.1314*vec2(cos(phi),sin(phi));
  float tf=fract((an*N+(sm<.5?-ta*14.:.5*TAU-phi*14.+ta*14.-8.*(phi+3.14159)))/TAU),tw=abs(tf-.5);float prof=1.-smoothstep(.19,.27,tw);
  float spin=sm<.5?ta:-ta*14./8.;
  if(kk<(sm>.5?1.5:2.5)){float face=z<.5?1.:-1.;rr=R+.085*(prof*2.-1.);zz=face*.08;A=1.25;if(z>.36&&z<.64){zz=(e*2.-1.)*.08;A=.7;}if(kk>.5&&z>.64){rr=R-.13+.02*(c-.5);A=.9;}}
  else if(kk<(sm>.5?1.8:3.5)){float n=6.;an=(floor(b*n)+.5+.1*(step(.5,z)-.5)*2.)/n*TAU+spin;rr=mix(.2,R-.14,c);A=.7;}
  else{float hb=z<.4?.2:R-.2+.05*floor(c*2.);if(sm>.5)hb=z<.4?.06:z<.7?.12:.2+.03*c;rr=hb+.01*(d-.5);if(z>.4&&sm<.5)A=al*step(.4,h(uint(b*40.),uint(c*2.)));an+=spin;}
  vec3 q=vec3(C+vec2(cos(an),sin(an))*rr,zz);vec2 mp=vec2(-.36,-.24)+.72*vec2(cos(phi),sin(phi));vec2 md=q.xy-mp;A*=1.+2.2*exp(-dot(md,md)*26.);q=cogAt(q);FORM(x_cog,q,A)
 }
 if(x_cog<-.01){ // a saw: hooked blades that spring out of the rim, and it runs
  float N=14.,n=floor(b*N),A,rr,an;float ta=t_spin*1.15;
  if(k<5.){float ex=.05+.44*x_hole,s2=c,l1=.05-.13*sin(s2*2.6)+.12*s2*s2,l2=mix(-.4,.103,s2)-.05*sin(s2*3.14159);an=k<1.5?l1:k<2.5?l2:mix(l1,l2,d);rr=.68+ex*s2+(k<2.5?.014*(e-.5):0.);an+=n/N*TAU;A=k<2.5?1.5:.62+.5*pow(1.-d,3.);A*=.75+.7*s2;}
  else if(k<7.){rr=(k<6.?.67:.62)+o*.4;an=b*TAU;A=al*1.1;}
  else{float w=floor(b*6.),e3=z<.5?0.:.2;rr=mix(.3,.55,d);an=w/6.*TAU+1.1*d+e3*sin(d*3.14159);A=1.1;}
  an=-an-ta;vec3 q=vec3(cos(an)*rr,sin(an)*rr,.05*(z-.5));q.yz*=rot(.62);q.xz*=rot(.5);FORM(-x_cog,q,A)
 }
 if(x_dawn>.01){ // a sunrise: the level rings are the horizon, the others come up over it, and the rays open
  vec3 q;float A=al,hz=-.62,up=C01(x_hole);
  if(k<2.5){float R=1.22-.2*k+o*.5;q=vec3(cos(g)*R,hz,sin(g)*R*.95);q.y+=sin(g)*R*-.17;A*=1.25-.2*k;}
  else{float an=3.14159*b,R,s3=hz-.5*(1.-up);
   if(k<4.5){R=.42+.15*(k-3.)+o*.6;A*=1.3;}
   else{float n=floor(b*13.),lg=mod(n,2.)<.5?1.:.55;float s2=c,wd=.075*(1.-s2);an=(n+.5)/13.*3.14159+(k<6.?wd*sign(z-.5):wd*(d*2.-1.));R=.7+(.12+.78*lg*up)*s2;A=(k<6.?1.2:.45)*(1.25-.7*s2);}
   q=vec3(cos(an)*R,s3+sin(an)*R,0.);A*=smoothstep(hz-.01,hz+.03,q.y);}
  q.xy=q.xy*.84+vec2(0.,.12);  FORM(x_dawn,q,A)
 }
 if(x_dawn<-.01){ // a load: a crate of code, borne on a plate of light
  vec3 q;float A=al;
  if(k<5.){float H=.43;int ax=int(floor(b*3.));vec3 v;
   if(k<3.){float n=floor(d*4.);v=vec3(c*2.-1.,mod(n,2.)*2.-1.,floor(n*.5)*2.-1.);v.yz+=.05*(vec2(e,h(id,8u))-.5);if(z<.35)v.yz*=.86;A=z<.35?.6:1.4;}
   else{float gx=floor(c*6.),gy=floor(e*6.),sd=z<.5?1.:-1.;v=vec3(sd,(gx+.2+.6*j)/3.-1.,(gy+.2+.6*h(id,8u))/3.-1.);v.yz*=.8;A=.5*step(.55,h(uint(gx+gy*6.)+uint(ax)*40u+uint(z*2.)*200u,uint(floor(t_code*.5+h(uint(gx),4u)*3.))));}
   v=ax==0?v:ax==1?v.zxy:v.yzx;v*=H;v.xz*=rot(.62+t_spin*.16);v.yz*=rot(.36);q=v+vec3(0,.38+.1*x_bend,0);}
  else{float R=k<6.?1.04:k<7.?.86:.6;R+=o*.7;q=vec3(cos(g)*R,-.36-.045*(k-5.),sin(g)*R);q.yz*=rot(.28);A*=1.5;}
  FORM(-x_dawn,q,A)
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
      order: { rest: 0, hz: 1.9 }, // 1 an open book, -1 a nautilus
      iris: { rest: 0, hz: 3.4 }, // 1 an aperture
      hole: { rest: 0, hz: 3.2, damping: 0.6 }, // how far the aperture is open, the saw's teeth are out, the sun is up, the spire stands
      bloom: { rest: 0, hz: 1.8 }, // 1 a rosette, -1 a reactor
      wire: { rest: 0, hz: 2.6 }, // 1 strings for the voice, -1 a disc cut in two
      slip: { rest: 0, hz: 3, damping: 0.6 }, // how far its halves are out of place
      trail: { rest: 0, hz: 3 }, // 1 a chain, -1 a searchlight
      roll: { rest: 0, hz: 2.4 }, // 1 a wheel, -1 a compass
      turn: { rest: 0, hz: 3, flow: true }, // how fast the wheel rolls, clockwise
      dart: { rest: 0, hz: 5.5 }, // 1 a blade, -1 a spire
      chute: { rest: 0, hz: 2.8 }, // 1 a parachute, -1 a telescope
      cog: { rest: 0, hz: 2.8 }, // 1 clockwork, -1 a saw
      dawn: { rest: 0, hz: 2.6 }, // 1 a sunrise, -1 a crate on a plate
      ax: { rest: 0, hz: 3.4 }, // where chain, blade, light or telescope points
      ay: { rest: 0, hz: 3.4 },
      dish: { rest: 0, hz: 2.2 }, // 1 a dish, -1 a gyroscope
      bend: { rest: 0, hz: 3 }, // how a chain swings, a clapper hangs, a wiper stands, a load presses
      bend2: { rest: 0, hz: 5 }, // which way the wiper goes
      hollow: { rest: 0, hz: 2.2 }, // all of them out at the rim
      dent: { rest: 0, hz: 6, damping: 0.6 }, // pushed in, > 0 from the left
      lift: { rest: 0, hz: 3 }, // the rings raised off the core
      tip: { rest: 0, hz: 3 }, // and tipped, like a hat
    },
    layers: [{ kind: "points", count: 110000, vertex: RINGS }],
    still: { flourish: 2.9, survey: 1.5, settle: 2.45, "poke-left": 0.24, "poke-right": 0.24, annoyed: 0.95, notification: 1.72, wave: 0.85, double: 0.72, jump: 0.44, "mini-enter": 0.4, "mini-enter-sleep": 1.5, "mini-alert": 2.05, wake: 0.95, yawn: 1.55, collapse: 0.3, confused: 2.5, sweep: 2.75, speak: 2.3 },

    // A telescope drawn out toward it, and its mark on the spot.
    look: (x, y, t) => ({ chute: -1, ax: x * 0.82, ay: y * 0.82, x: -x * 0.04, y: 0.02 - y * 0.03 + (y < 0 ? 0.12 : 0), size: 1.2, core: 0.35 + 0.15 * wave(t, 0.4), spin: 0.55 }),

    stages: {
      idle: (t) => ({ y: breathe(t), core: 0.12 * wave(t, 0.1) }),
      // Every ring steps off the core and they close into a rosette, turn through each other once, and let go.
      flourish: (t) => ({ bloom: ease(t, 1.5) * (1 - smooth(4.7, 5.9, t)), spin: 1 + 3.4 * hump(t, 0.6, 2.4, 5.4), y: 0.06 * ease(t, 1.4), core: 0.7 * hump(t, 1, 2.6, 5.2), size: 0.9 + 0.12 * hump(t, 0.4, 2.8, 5.8), tilt: 30 * ease(t, 5.4) * (1 - smooth(5, 6.2, t)), track: 0, wander: 0 }),
      // A searchlight goes over the room, and for one moment it stands on you.
      survey: (t) => { const k = ease(t, 0.8) * (1 - smooth(5.6, 6.5, t)); const a = -1.25 + 1.25 * smooth(0.9, 2.6, t) + 1.25 * smooth(3.5, 5.2, t); return { trail: -k, ax: 0.98 * Math.sin(a), ay: 0.16 + 0.12 * Math.cos(a * 2), core: 0.8 + 0.7 * hump(t, 2.3, 3, 3.8), spin: 0.6, track: 0, wander: 0 }; },
      // The rings come down one by one until they lie level, open once like a water lily while a ripple goes out, and close.
      settle: (t) => ({ flat: 0.92 * ease(t, 1.8) * (1 - smooth(5.8, 7, t)), tower: 0.24 * hump(t, 1.9, 3.6, 5.6), pulse: t > 2.2 && t < 5.8 ? pulseOut(t - 2.2, 1.8) : 0, y: -0.1 * ease(t, 2) + breathe(t), spin: 0.45 + 1.1 * hump(t, 1.9, 3.6, 5.8), light: 0.9, core: 0.2 + 0.7 * hump(t, 2, 3.6, 5.6), wander: 0.2, track: 0.2 }),
      // A compass, adrift: its needle looks for the way.
      roam: (t, b) => ({ roll: -1, spin: 1.5, y: 0.06 * wave(t, 0.35), x: 0.05 * wave(t, 0.21), tilt: 5 * wave(t, 0.27), core: 0.2, track: 0, wander: 0 }),

      // A gyroscope: a thought turns until something locks.
      think: (t) => ({ dish: -1, think: 0.8, spin: 2.4, code: 3, core: 0.3 + 0.4 * beat(t, 1.0), y: breathe(t), gazeX: 0.2, gazeY: 0.25, track: 0, wander: 0.2 }),
      // One: a globe is written, pole to pole. Two: a pair of wheels that drive each other. Three: a reactor.
      "work-1": (t) => ({ dome: 1, code: 4, spin: 1.5, core: 0.25 + 0.15 * wave(t, 1.15), y: breathe(t), track: 0.15, wander: 0.2 }),
      "work-2": (t) => ({ cog: 1, code: 5.5, spin: 2.4, core: 0.35 + 0.3 * beat(t, 0.8), track: 0.1, wander: 0.2, y: breathe(t) }),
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
      // A crate lies on a plate of light: it sinks under the weight, and heaves it up again.
      carry: (t) => { const up = hump(t % 3, 0.3, 0.55, 2.6); return { dawn: -1, bend: 1 - 2 * up, y: -0.12 + 0.17 * up, core: 0.6 + 0.7 * hump(t % 3, 0.25, 0.5, 1.4), spin: 0.8, code: 1.2, tilt: 3 * wave(t, 1 / 3), track: 0.1, wander: 0.1 }; },

      // All of it draws back to the rim, wide and tall, round a core gone small; then it sags, half asleep.
      yawn: (t) => { const k = hump(t, 0.2, 1.5, 2.5), down = smooth(2, 2.9, t); return { align: ease(t, 0.7) * (1 - smooth(2, 2.7, t)), hollow: k, tall: 1 + 0.26 * k, wide: 1 - 0.14 * k, gazeY: 0.35 * k, core: -0.9 * k - 0.4 * down, flat: 0.96 * down, tower: -0.6 * down, gather: 0.3 * down, tilt: 6 * down, spin: 0.4, light: 1 - 0.38 * ease(t, 2.8), track: 0, wander: 0 }; },
      // Its rings hang down round the core like a shut umbrella; it lifts them, and they sink again.
      doze: (t) => { const up = hump(t % 6, 0, 0.8, 4.6); return { flat: 0.96, tower: -0.62 + 0.3 * up, gather: 0.3, y: 0.02 + 0.09 * up, light: 0.6 + 0.12 * up, core: -0.5 + 0.35 * up, spin: 0.25, code: 0.2, tilt: 7 - 6 * up, rate: 0.6, gazeY: -0.3 * (1 - up), track: 0.1, wander: 0 }; },
      // Nothing holds them: they drop like a coin, and rock till they lie still.
      collapse: (t) => ({ flat: 1, tower: 0.35 * hump(t, 0, 0.12, 0.4) - 0.1, gather: 0.42 * ease(t, 0.6), y: 0.08 * hump(t, 0, 0.12, 0.3) - 0.42 * smooth(0.12, 0.5, t) + 0.1 * hump(t, 0.5, 0.62, 0.85), light: 1 - 0.6 * ease(t, 1.3), tilt: 17 * ease(t, 0.12) * Math.exp(-2.8 * t) * Math.cos(t * 13), spin: 0.25 + 2.6 * (1 - ease(t, 0.9)), code: 0.1, core: -0.6, track: 0, wander: 0 }),
      // The rings lie in a heap; only the core still glows, slowly.
      sleep: (t) => ({ flat: 1, gather: 0.42, tower: -0.1, y: -0.42, light: 0.3 + 0.12 * wave(t, 0.09), core: -0.5 + 0.35 * wave(t, 0.09), spin: 0.08, code: 0.03, rate: 0.55, track: 0, wander: 0 }),
      // The heap is a horizon: the core comes up over it, its rays open, and the rings turn as they please again.
      wake: (t) => { const k = 1 - smooth(1.15, 1.6, t); return { size: 1 + 0.16 * smooth(0.1, 0.6, t) * k, dawn: ease(t, 0.18) * k, hole: 1.05 * smooth(0.15, 0.7, t) * k, flat: 1 - smooth(0.3, 0.9, t), gather: 0.42 * (1 - ease(t, 0.35)), y: -0.42 * (1 - ease(t, 0.5)), light: 0.4 + 0.8 * ease(t, 0.5) - 0.2 * smooth(1.1, 1.7, t), spin: 1 + 1.5 * hump(t, 0.2, 0.8, 1.6), core: 1.5 * hump(t, 0.1, 0.7, 1.6), track: 0.4 * (1 - k), wander: 0 }; },

      // Held: the core is in the hand, and a chain hangs from it and swings after it.
      drag: (t, b) => ({ trail: 1, ax: clamp(-b.vx * 0.3, -0.85, 0.85), ay: -0.9, bend: 0.1 + 0.025 * clamp(b.speed, 0, 4), spin: 2, core: 0.5, provoke: 0.35, y: 0.06, track: 0, wander: 0, ground: 0 }),
      // Struck: the rings buckle on that side, it is thrown off, and it looks at what did it.
      "poke-left": (t) => ({ align: 1 - smooth(1, 1.5, t), dent: 0.95 * hump(t, -0.05, 0.08, 1.05), x: 0.32 * hump(t, 0, 0.15, 1.1), tilt: 12 * hump(t, 0, 0.18, 1), core: 1.1 * hump(t, 0, 0.12, 0.8), pulse: clamp(t * 1.9, 0, 1.4), tunnel: 0.95 * hump(t, 0.3, 0.6, 1.5), gazeX: -hump(t, 0.05, 0.25, 1.5), track: 0, wander: 0 }),
      "poke-right": (t) => ({ align: 1 - smooth(1, 1.5, t), dent: -0.95 * hump(t, -0.05, 0.08, 1.05), x: -0.32 * hump(t, 0, 0.15, 1.1), tilt: -12 * hump(t, 0, 0.18, 1), core: 1.1 * hump(t, 0, 0.12, 0.8), pulse: clamp(t * 1.9, 0, 1.4), tunnel: 0.95 * hump(t, 0.3, 0.6, 1.5), gazeX: hump(t, 0.05, 0.25, 1.5), track: 0, wander: 0 }),
      // Enough. The rings lock into a saw, red; its teeth spring out, and once more, longer, as it comes nearer.
      annoyed: (t) => { const k = 1 - smooth(1.65, 2.15, t); const again = hump(t, 0.74, 0.9, 1.5); return { cog: -k * ease(t, 0.14), hole: (0.85 * smooth(0.1, 0.22, t) - 0.45 * hump(t, 0.52, 0.7, 0.86) + 0.25 * again) * k, alarm: 0.95 * k, provoke: 1.1 * k, near: k, core: (0.5 + 0.9 * hump(t, 0, 0.14, 0.7) + 1.4 * again) * k, size: 1 + (0.02 + 0.12 * again) * k, x: 0.016 * wave(t, 9) * k * (0.4 + again), spin: 1 + 3.4 * k + 3 * again, track: 0.3 * k, wander: 0 }; },
      // It draws in to a point, bursts into dust, and the dust finds its rings again.
      double: (t) => ({ gather: 1.1 * hump(t, 0, 0.2, 0.42), form: 1 - 0.58 * hump(t, 0.24, 0.42, 1.25), flare: 0.7 * hump(t, 0.24, 0.46, 1.3), spin: 1 + 6 * hump(t, 0, 0.5, 1.8), core: 1.9 * hump(t, 0, 0.28, 1.3), pulse: t > 0.25 && t < 1.2 ? (t - 0.25) * 1.6 : 0, light: 1 + 0.6 * hump(t, 0.3, 0.5, 1.4), y: 0.1 * hump(t, 0.1, 0.45, 1.3), track: 0.2, wander: 0 }),

      // It rolls: a wheel on its edge, as fast as the ground goes by.
      walk: (t, b) => ({ roll: 1, turn: b.vx, y: -0.13, size: 0.98, spin: 1.5, core: 0.4, track: 0, wander: 0 }),
      // A blade, flat to the air.
      run: (t, b) => ({ dart: 1, ax: b.facing || 1, spin: 3.4, core: 0.9, y: 0.03 * wave(b.travelled, 0.5), light: 1.1, track: 0, wander: 0 }),
      // Pressed to a disc; let go, it is a spire, and the shock runs out from its foot; it comes down a disc again.
      jump: (t) => { const up = smooth(0.13, 0.2, t) * (1 - smooth(0.56, 0.68, t)); return { flat: 1, gather: 0.3, dart: -1, hole: up, pulse: clamp((t - 0.14) * 1.7, 0, 1.2), size: 1.28, core: 0.7 + 0.5 * up, spin: 3, light: 1.1, track: 0, wander: 0, ground: 0 }; },
      // Its rings fill with air above it, and let it down.
      fall: (t) => ({ chute: 1, bend: 0.6 * wave(t, 0.55), tilt: 6 * wave(t, 0.55, 0.2), core: 0.5, spin: 1.4, size: 1.18, y: 0.08, track: 0, wander: 0, ground: 0 }),
      // It lifts its rings to you like a hat.
      wave: (t) => { const k = ease(t, 0.35) * (1 - smooth(1.6, 2.1, t)); return { flat: ease(t, 0.3) * (1 - smooth(1.8, 2.2, t)), tower: 0.16 * k, gather: 0.12 * k, lift: 0.62 * k - 0.1 * hump(t, 0, 0.12, 0.3), tip: (0.3 + 0.16 * wave(t, 1.6)) * k, x: -0.08 * k, tilt: 5 * wave(t, 0.8) * k, core: 0.9 * k, track: 0.5, wander: 0 }; },
      // A bell stood on the edge, and the core hangs in it and hardly swings.
      perch: (t) => ({ dome: -1, bend: 0.75 * wave(t, 0.32), spin: 0.5, core: 0.25 + 0.15 * wave(t, 0.2), track: 0.5, wander: 0.5 }),

      "mini-idle": (t) => ({ x: -0.5, size: 0.8, y: breathe(t), gazeX: -0.55, align: 0.3, track: 0.5, wander: 0.4, ground: 0 }),
      "mini-enter": (t) => ({ x: 0.75 - 1.15 * ease(t, 0.65), size: 0.84, dart: 1 - smooth(0.55, 1.15, t), ax: -1, spin: 4 * (1 - ease(t, 1)) + 1, core: 0.8 * hump(t, 0, 0.4, 1.2), gazeX: -0.5, track: 0, wander: 0, ground: 0 }),
      "mini-enter-sleep": (t) => ({ x: 0.6 - 1.04 * ease(t, 1.3), y: -0.2 * ease(t, 1.6), size: 0.82 - 0.17 * (1 - ease(t, 1.2)), roll: 1 - smooth(0.6, 1.4, t), turn: -2 * (1 - ease(t, 1.2)), flat: 0.95 * ease(t, 1.6), gather: 0.4 * ease(t, 1.6), light: 0.75 - 0.4 * ease(t, 1.6), spin: 0.3, core: -0.4 * ease(t, 1.5), track: 0, wander: 0, ground: 0 }),
      "mini-crabwalk": (t) => ({ x: -0.5, size: 0.62, roll: 1, turn: -1.6, core: 0.4, y: -0.05 + 0.02 * wave(t, 1), spin: 2.2, track: 0, wander: 0, ground: 0 }),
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
      // An open book; the core goes along the line it reads.
      read: (t) => ({ order: 1, size: 1.2, code: 2.6, spin: 0.5, core: 0.1, y: breathe(t), track: 0, wander: 0 }),
      // Wound up from now to the beginning, chamber by chamber, and a light goes back through them.
      remember: (t) => ({ order: -1, spin: -1.8, think: 0.4, core: 0.2 + 0.2 * wave(t, 0.4), y: breathe(t), tilt: 7 * wave(t, 0.09), track: 0, wander: 0 }),
      // Cut across, the halves try one place and then another, and do not meet.
      confused: (t) => ({ wire: -1, slip: [0.7, -0.35, 0.5, -0.65, 0.2, -0.55][Math.floor(t / 0.9) % 6], spin: 1.2 * wave(t, 0.23), break: 0.08, core: 0.3 * wave(t, 0.8), tilt: 7 * wave(t, 0.31), track: 0, wander: 0 }),
    },
  };

  root.NyxPresences[def.id] = def;
  if (typeof module !== "undefined" && module.exports) module.exports = def;
})(typeof globalThis !== "undefined" ? globalThis : null);
