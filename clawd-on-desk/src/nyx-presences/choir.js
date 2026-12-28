"use strict";

// Choir: a hundred thousand motes of ash with one mind, strung on 520 filaments. It has no body of its own, only what it agrees to be.

(function initChoir(root) {
  const { NyxPresence } = root;
  const { clamp, smooth, beat, hump, ease, wave, TAU } = NyxPresence.tools;

  // Every mote keeps its filament (sid) and its place along it (s). A form is a curve for each filament, so whatever the
  // Choir becomes is drawn in strands. Filaments join a form one after another (f4), never all at once.
  const MOTES = String.raw`out vec4 vC;
void main(){uint id=uint(gl_VertexID);float a=h(id,1u),s=h(id,3u),b=h(id,2u),d=h(id,4u),e=h(id,5u);
uint sid=uint(floor(a*520.));float f1=h(sid,31u),f2=h(sid,32u),f3=h(sid,33u),f4=h(sid,34u),f5=h(sid,35u);
float lead=step(.86,h(sid,36u)),T=t_pace,m;vec3 dust=(vec3(d,e,b)-.5);
uint gi=sid%26u;vec3 n=sph(h(gi,51u),h(gi,52u)),ux=normalize(cross(n,vec3(.27,.80,.53))+1e-4),uy=cross(n,ux);
#define JOIN(w) smoothstep(f4*.4,f4*.4+.6,clamp(w,0.,1.))
// the loose cloud: filaments folded by their own current
uint cg=sid%120u;vec3 p=sph(h(cg,31u),h(cg,32u))*(.2+.72*s)+(vec3(f1,f2,f3)-.5)*.09+dust*.014*step(.35,e);
for(int i=1;i<5;i++){float f=float(i);p+=.42/f*sin(p.yzx*(2.3*f)+t_churn*vec3(.23,.17,.29)*(1.+.3*f)+f*2.1);}
p*=.74;p.xz*=rot(uT*.12);
float A=.3+.6*lead+.25*smoothstep(.7,1.,s),held=0.; // brightness of this mote; how much of a form it is in
if(x_orb>.01){ // wound tight: a ball of thread
 float g=f3*TAU+s*5.6+T*.55,k=(h(gi,53u)-.5)*1.1+(f5-.5)*.05,r=.6*(.8+.2*h(gi,54u))+(f4-.5)*.03;r*=(1.+.12*uV)*(1.-.14*max(0.,x_orb-1.));
 vec3 q=r*(sqrt(1.-k*k)*(cos(g)*ux+sin(g)*uy)+n*k);q+=.035*sin(q.yzx*8.+t_churn*.9);
 m=JOIN(x_orb);p=mix(p,q+dust*.012,m);A=mix(A,.34+.75*lead,m);held=max(held,m);
}
if(x_orb<-.01){ // burst: a seed head, every filament a ray with a tuft at its end
 float k=floor(f1*96.),z=1.-2.*(k+.5)/96.,g=k*2.3999632+T*.12;vec3 y=vec3(sqrt(1.-z*z)*vec2(cos(g),sin(g)),z);vec3 t=normalize(cross(y,vec3(.27,.80,.53))+1e-4),t2=cross(y,t);
 float o=smoothstep(.8,1.,s),r=(.12+.92*s*(.82+.18*h(uint(k),7u)))*(.55-.45*x_orb),fl=fract(h(sid,71u)+T*.1),go=step(.55,h(sid,72u))*step(.8,s);r+=go*fl*.55;t*=1.+go*fl*2.; // its seeds come loose
 vec3 q=y*r+(t*cos(b*TAU)+t2*sin(b*TAU))*o*.1*sqrt(d);q.xz*=rot(r*.5);
 m=JOIN(-x_orb);p=mix(p,q+dust*.012*(1.-o),m);A=mix(A,(.3+.9*o+.5*lead)*(1.-go*fl*fl),m);held=max(held,m);
}
if(x_level>.01){ // level: a pool that the voice crosses in rings; past 1 a drawn rosette
 float ro=clamp(x_level-1.,0.,1.),k=floor(f1*17.),rr=(k+.6)/17.*1.2,g=f2*TAU+s*2.+T*.1*(mod(k,2.)<.5?1.:-1.);
 float w=sin(rr*17.-uT*11.)*exp(-rr*.9)*(.045+.55*uV)*(1.-ro);rr*=1.+ro*.2*sin(rr*2.6)*cos(g*7.+k*.45*(1.-1.7*x_bend)-T*.6);
 vec3 q=vec3(cos(g)*rr,w+dust.x*.02,sin(g)*rr);q.xz+=dust.yz*.02;q.yz*=rot(-.5-.55*ro);
 m=JOIN(x_level);p=mix(p,q,m);A=mix(A,.36+.4*lead+1.1*max(0.,w*4.)+.25*step(15.5,k),m);held=max(held,m);
}
if(x_level<-.01){ // fallen: a drift of ash on the ground, its ridges are the filaments
 float k=floor(f2*13.),z=(k/12.*2.-1.),x=(f1*2.-1.)*.95*(1.-.45*abs(z))+(s-.5)*.6;float H=.5*exp(-x*x*3.2-z*z*1.6)+.12*exp(-(x-.62)*(x-.62)*20.7-z*z*3.);
 H*=1.+.1*sin(uT*.6);vec3 q=vec3(x+.05*sin(k*2.+x*4.),-1.17+H+.018*sin(x*19.+k*1.7),z*.5)+dust*vec3(.02,.014,.03);
 float fa=step(b,.035),fy=fract(uT*.09+e);q=mix(q,vec3((d*2.-1.)*.75+.06*sin(uT+e*20.),mix(.25,-1.15,fy),dust.z),fa);
 m=JOIN(-x_level);p=mix(p,q,m);A=mix(A,mix(.3+.5*lead+.5*smoothstep(.2,.5,H),1.6*sin(fy*3.14),fa),m);held=max(held,m);
}
if(x_vortex>.01){ // a funnel; at 2 it has a twin above; at 3 a disc is torn out of the waist
 float tw=clamp(x_vortex-1.,0.,1.),di=clamp(x_vortex-2.,0.,1.),v=fract(f2+s*.4),k=floor(f1*6.),in1=.72+.28*f3;
 float R=(.05+.78*pow(v,1.6))*in1,g=k/6.*TAU+v*6.5-T*(1.1+.5*floor(f3*3.));vec3 q=vec3(cos(g)*R,mix(-1.08+1.75*v,(f4<.5?1.:-1.)*(.03+.98*v),tw),sin(g)*R);
 float R2=.42+.85*f3,g2=f2*TAU+s*1.7-T*1.7/(.5+R2);q=mix(q,vec3(cos(g2)*R2,.03*sin(g2*3.+T),sin(g2)*R2),di*step(.55,f5));
 q.yz*=rot(-.3);q.x+=.06*sin(v*5.+uT*1.7)*(1.-tw);m=JOIN(x_vortex);p=mix(p,q+dust*.022,m);A=mix(A,.36+.8*lead+.3*(1.-v),m);held=max(held,m);
}
float loop=max(abs(x_ring),max(0.,x_weave));
if(loop>.01){ // closed curves, braided from nine strands: a ring, an eight (ring < 0), a trefoil (weave > 0)
 float g=f1*TAU+s*1.5+T*.35,k=floor(f2*9.),ph=g*6.+k/9.*TAU+T*.9,tr=smoothstep(0.,.2,x_weave),ei=smoothstep(0.,.2,-x_ring)*(1.-tr);float r=.86+uV*.13*sin(g*22.+uT*13.)*sin(g*3.-uT*4.);
 vec3 C=vec3(cos(g),sin(g),0.)*r;C=mix(C,vec3(sin(g)*1.1,sin(g*2.)*.52,cos(g)*.4),ei);C=mix(C,vec3(sin(g)+2.*sin(2.*g),cos(g)-2.*cos(2.*g),-sin(3.*g)*1.2)*.36,tr);
 vec3 N=normalize(vec3(C.xy,.001));float tu=(.035+.085*f3)*(1.+.4*ei);C+=(N*cos(ph)+vec3(0,0,1)*sin(ph))*tu;C.xz*=rot(.55*sin(uT*.31)*(1.-ei));C.xz*=rot(tr*x_bend*TAU);C.yz*=rot(.3*tr*sin(uT*.23));
 m=JOIN(loop);p=mix(p,C+dust*.012,m);A=mix(A,.34+.8*lead,m);held=max(held,m);
}
if(x_weave<-.01){ // a double helix with its rungs
 float v=fract(f2+s*.3),st=step(.5,f1),ru=step(.62,f5),k=floor(f3*15.);v=mix(v,(k+.5)/15.,ru);float g=v*TAU*1.5+T*.6,lt=fract(k/15.-T*.12)-.5;
 vec3 q=vec3(cos(g),0.,sin(g))*.45;q*=mix(st*2.-1.,s*2.-1.,ru);q.y=(v*2.-1.)*1.16;float ph=v*40.+f3*TAU;q+=vec3(cos(ph),sin(ph)*.5,sin(ph))*.045*(1.-ru)+dust*mix(.02,.012,ru);q.xy*=rot(-.2);
 m=JOIN(-x_weave);p=mix(p,q,m);A=mix(A,mix(.45+.7*lead,.5+1.2*exp(-lt*lt*90.),ru),m);held=max(held,m);
}
if(x_mouth>.01){ // a throat: it opens toward what it wants
 float k=floor(f1*52.),g=k/52.*TAU+(f3-.5)*.018+(1.-s)*1.1+T*.06,sp=pow(h(uint(k),9u),3.);float hw=max(0.,x_mouth-1.)*.42;float R=.17+hw+(.75-hw*.75)*pow(s,1.5);R+=uE*sp*.32*smoothstep(.72,1.,s);R*=1.+uV*.2*sin(s*9.-uT*14.);
 vec3 q=vec3(cos(g)*R,sin(g)*R,.18-1.7*pow(1.-s,1.6)+uE*sp*.4*smoothstep(.7,1.,s));q=look(q,.85)+dust*.014;
 m=JOIN(x_mouth);p=mix(p,q,m);A=mix(A,(.12+.6*s+.5*lead)*(1.+1.4*pow(fract(s+T*.45+h(uint(k),8u)*.2),8.)),m);held=max(held,m);
}
if(x_mouth<-.01){ // a net drawn shut round something that glows
 float v=fract(f2+s*.3),k=floor(f1*11.),g=k/11.*TAU+(f3<.5?1.:-1.)*v*2.6+uT*.12,R=1.66*sqrt(v)*pow(1.-v,.9)+.035;vec3 q=vec3(cos(g)*R,-1.02+1.85*v,sin(g)*R);
 float ld=step(.8,f5);float k2=(h(gi,53u)-.5)*1.4+(f4-.5)*.06,g2=f3*TAU+s*5.+T;q=mix(q,vec3(0,-.42,0)+.3*(sqrt(1.-k2*k2)*(cos(g2)*ux+sin(g2)*uy)+n*k2),ld);q.x+=.05*sin(uT*1.1+v*2.)*(1.-v);
 m=JOIN(-x_mouth);p=mix(p,q+dust*.01,m);A=mix(A,mix(.4+.5*lead,.85,ld),m);held=max(held,m);
}
if(x_split>.01){ // two swarms, or three past 1, and the motes they throw each other
 float th=clamp(x_split-1.,0.,1.),k=floor(f4*mix(2.,3.,step(.5,th)));float ob=clamp(x_orb,0.,1.);vec2 two=mix(vec2(k<.5?-.68:.68,(k<.5?1.:-1.)*x_bend*.34),vec2(cos(x_bend*TAU),sin(x_bend*TAU))*(k<.5?-.62:.62),ob);float g3=k/3.*TAU+1.57+T*.35;vec2 C=mix(two,vec2(cos(g3),sin(g3))*.7,th);
 float g=f3*TAU+s*5.6+T*(k<.5?1.:-1.),z=(h(gi,53u)-.5)*1.4+(f1-.5)*.07;vec3 q=vec3(C,0.)+(.31+.13*clamp(x_orb,0.,1.))*(sqrt(1.-z*z)*(cos(g)*ux+sin(g)*uy)+n*z);
 float tr=step(.6,f5)*(1.-clamp(x_orb,0.,1.)),la=floor(f2*3.),u1=fract(f1+s*.16+T*.22);float g4=u1*TAU;vec3 arc=mix(vec3(-cos(g4)*.68,(.45+.17*la)*sin(g4)-cos(g4)*x_bend*-.34,.3*sin(g4)*(la-1.)),vec3(cos(-g4),sin(-g4),.25*sin(g4*3.+la))*(.62+.12*la),th);
 q=mix(q,arc+(vec3(f3,f1,f4)-.5)*.13,tr);m=JOIN(x_split);p=mix(p,q+dust*.014,m);A=mix(A,mix(.36+.6*lead,.3+1.6*pow(s,5.),tr),m);held=max(held,m);
}
if(x_curtain>.01){ // walking: a standing veil of threads that glides; folds travel through it, it frays upward and its foot comes after
 float hem=step(.84,f5),k=floor(f1*110.),u=mix((k+.5)/55.-1.,clamp((f1*2.-1.)*1.12+(s-.5)*.24,-1.,1.),hem),v=mix(clamp((f2+s*.6)/1.6,0.,1.),.012*f3,hem),ph=t_tread*TAU+uT*.35;
 float H=(1.75+.5*cos(u*1.5))*(.74+.26*h(uint(k),88u)),lag=(1.-v)*(1.-v),wv=u*5.4+1.5*sin(u*2.1-ph*.5)+ph-lag*1.1,am=.6+.4*sin(u*2.6+ph*.5+1.);vec3 q=vec3(u*.8-.045*cos(wv)-.24*lag+.05*v*sin(v*5.+ph+u*3.),-1.08+H*v,.3*am*sin(wv)*(1.-.45*v));
 q.x*=x_way;q.yz*=rot(.24);m=JOIN(x_curtain);p=mix(p,q+dust*(.012+.16*step(.9,e)*v*v),m);A=mix(A,mix((.3+.75*lead)*(1.15-.72*v*v),.75+.4*lead,hem)*(.5+1.2*pow(max(0.,sin(wv)),2.)),m);held=max(held,m);
}
if(x_veil>.01){ // roaming: skeins of ash on one wind; they come apart, cross and close again, and none of them leads
 float v=(f1+s*.4)/1.4,j=floor(f2*5.)-2.,w=fract(f2*5.)*2.-1.,hj=h(uint(j+9.),95u),op=.6+.4*sin(uT*.6),ln=1.5+.7*hj,x=(hj-.5)*.9+.12*sin(uT*.5+j*2.)+ln*(.5-v);
 float env=pow(max(0.,sin(3.1416*v)),.8)*(.075+.05*hj),tw=v*5.+j*1.9-uT*.6;vec3 q=vec3(x,.26*sin(x*2.3-uT*.9)+j*.25*op+.13*op*sin(x*3.1+j*2.4+uT*.5),0.);
 q.y+=w*env*(.35+.8*abs(cos(tw)));q.z=w*env*2.*sin(tw)+j*.12;q+=.04*sin(q.yzx*7.+t_churn*.7+f3*1.6)+dust*(.035+.4*step(.88,e));q.x*=x_way;
 m=JOIN(x_veil);p=mix(p,q,m);A=mix(A,(.36+.75*lead)*(.5+.8*sin(3.1416*v)),m);held=max(held,m);
}
if(x_spear>.01){ // running: a barbed head, every strand drawn back from its point, and a shaft that tears off behind
 float k=floor(f1*9.)/8.,sd=f2<.5?-1.:1.,v=s;vec2 bk=mix(vec2(-.02,.05),vec2(-.52,.56),k);vec3 q=vec3(mix(vec2(1.42,0.),bk,v)*vec2(1.,sd),(1.-k)*.2*v*(f3<.5?-1.:1.));
 float ed=step(.8,f5);q=mix(q,vec3(mix(vec2(-.02,.05),vec2(-.52,.56),v)*vec2(1.,sd),0.),ed); // its barbs
 float sh=step(.62,f4),ln=.5+1.*f3,fl=fract(s-T*.5+f1);q=mix(q,vec3(-.05-ln*fl,(f2-.5)*(.12+.2*fl)+.02*sin(fl*14.+f1*20.),(f1-.5)*.12),sh);q.x*=x_way;
 m=JOIN(x_spear);p=mix(p,q+dust*.012,m);A=mix(A,mix(.3+.5*lead+.5*step(.95,k)+.6*ed,(.35+.6*lead)*(1.-fl),sh),m);held=max(held,m);
}
if(x_spring>.01){ // jumping: a ring of ash pressed to the ground, then let go; it goes up in one plume, and the ring runs outward
 float l=clamp(x_lift,0.,1.15),k=floor(f2*44.),hh=.62+.38*h(uint(k),91u),w=fract(s*.55+f1+T*.55),g=k/44.*TAU+f3*.07+w*1.5*l,up=l*w*2.35*hh,ri=step(.72,f4);
 float r=mix(.62+.1*(f3-.5),.08+.34*pow(1.-w,3.5)+.34*w*w*w*(.3+f5),min(l,1.));vec3 q=vec3(cos(g)*r,-1.12+up+(1.-min(l,1.))*.14*w,sin(g)*r);q.x+=.06*l*w*sin(w*7.-T*1.5+f5);
 float g2=f1*TAU+s*2.2,a2=f3*TAU+s*4.,rr=.62+.42*l,tb=mix(.13,.05,min(l,1.));vec3 q2=vec3(cos(g2)*(rr+cos(a2)*tb),-1.06+sin(a2)*tb,sin(g2)*(rr+cos(a2)*tb));
 q=mix(q,q2,ri);q.yz*=rot(.2);m=JOIN(x_spring);p=mix(p,q+dust*(.014+.12*step(.93,e)*w*l),m);A=mix(A,mix((.35+.6*lead)*(1.25-.7*w*min(l,1.)),(.6+.4*lead)*(1.-.45*min(l,1.)),ri),m);held=max(held,m);
}
if(x_ribs>.01){ // sidling: standing ribs, and the step goes through them one after another
 float k=floor(f1*7.),c=k*.95-T*2.6,st=max(0.,sin(c)),a1=(f2*2.-1.+(s-.5)*.5)*1.15;a1=clamp(a1,-1.15,1.15);float H=(.62+.045*k)*(1.+.16*st),th=.055*cos(a1*1.36)*(f3*2.-1.);
 vec3 q=vec3((k-3.)*.2+.09*cos(c)+(cos(a1)-.75)*.42+th,sin(a1)*H+.1*st,.3*cos(a1)*sin(c));q.x*=x_way;m=JOIN(x_ribs);p=mix(p,q+dust*.016,m);A=mix(A,.3+.55*lead+.75*st*st,m);held=max(held,m);
}
if(x_fan>.01){ // greeting: a fan of ribs snaps open and sways; the light goes along it and comes back
 float k=floor(f1*17.),kk=k/8.-1.,r=s,web=step(.6,f5),j=floor(f3*4.),u=clamp(f2*1.14-.07+(s-.5)*.135,0.,1.);r=mix(.06+.94*s,.52+.16*j,web);kk=mix(kk,u*2.-1.,web);
 float pl=abs(fract((kk+1.)*8.)-.5)*2.,lk=(kk-x_bend*1.1)*3.,li=exp(-lk*lk),an=kk*.8*x_open+x_bend*.36*r;r*=1.+.05*(pl-1.)*web+.1*li;
 vec3 q=vec3(sin(an)*r*1.88,-1.12+cos(an)*r*1.88,(pl-.5)*.14*r);m=JOIN(x_fan);p=mix(p,q+dust*.013,m);A=mix(A,(.26+.5*lead+.2*web)*(.8+1.5*li),m);held=max(held,m);
}
if(x_bell>.01){ // calling: a bell, swung, with its tongue, and the sound leaving it on both sides
 float v=clamp((f2+s*.4)/1.4,0.,1.),k=floor(f1*24.),g=k/24.*TAU+v*1.1+T*.08,hoop=step(.62,f5);float lv=floor(f3*6.);v=mix(v,lv<1.?.12:lv<2.?.3:lv<3.?.72:lv<4.?.8:1.,hoop);g=mix(g,f1*TAU+s*2.5,hoop);
 float R=.4*sqrt(smoothstep(0.,.3,v))+.1*v+.3*pow(v,5.);vec3 q=vec3(cos(g)*R,.72-1.36*v,sin(g)*R);float sw=x_bend*.42;
 float to=step(.9,f4),c1=f1*2.-1.,g2=f2*TAU+s*5.;vec3 t3=vec3(0.,-.86,0.)+.17*vec3(sqrt(1.-c1*c1)*vec2(cos(g2),sin(g2)),c1);t3.x-=x_bend*.42;q=mix(q,t3,to);
 float cr=step(.86,f4)*(1.-to);q=mix(q,vec3(cos(g2)*.13,.86+sin(g2)*.13,(f3-.5)*.05),cr);
 q.y-=.9;q.xy*=rot(sw);q.y+=.9;q.yz*=rot(-.24);
 float so=step(f4,.16),w1=fract(f3*.12+floor(f1*3.)/3.+T*.22),a1=(f2*2.-1.+(s-.5)*.3)*.5,sd=f5<.5?-1.:1.;q=mix(q,vec3(sd*(.62+.78*w1)*cos(a1),-.1+(.62+.78*w1)*sin(a1),0.),so);
 m=JOIN(x_bell);p=mix(p,q+dust*.013,m);A=mix(A,mix(.34+.55*lead+.4*hoop+.5*max(to,cr),1.1*sin(w1*3.1416)*(.4+uE),so),m);held=max(held,m);
}
if(x_fang>.01){ // threatening: long lances laid across each other round an empty middle, each with its point out; thrust drives them on
 uint k=uint(f1*21.);float L=h(k,93u),v=s,st=x_bite*(.6+.4*h(k,97u)),g=(float(k)+.8*h(k,95u))/21.*TAU+T*.09,d=.3+.2*h(k,96u),sd=f2*2.-1.;sd=mix(sd,sign(sd),step(.5,f3));
 vec2 n2=vec2(cos(g),sin(g)),t2=vec2(-n2.y,n2.x);float al=mix(-.55,.72+.5*L,v)+.3*st*(.3+.7*v),wd=.036*sd*(1.-v)*smoothstep(0.,.1,v);
 vec3 q=vec3(n2*(d+wd)+t2*al,(h(k,94u)-.5)*.5+.6*v*v);q=look(q,.6);
 m=JOIN(x_fang);p=mix(p,q+dust*.006,m);A=mix(A,(.3+.45*lead+.4*step(.5,f3))*(.45+.8*v)+1.1*smoothstep(.72,1.,v),m);held=max(held,m);
}
if(x_bang>.01){ // alarm at the edge: a tapering bar stood over a ball
 float v=clamp((f2+s*.4)/1.4,0.,1.),k=floor(f1*9.),sd=f3<.5?-1.:1.,g=k/9.*TAU+sd*v*4.2+T*.5,R=(.075+.25*v)*sqrt(clamp((1.-v)*9.,0.,1.)),ba=step(.74,f5);vec3 q=vec3(cos(g)*R,-.42+1.5*v,sin(g)*R);
 float z=(h(gi,53u)-.5)*1.5+(f4-.5)*.06,g2=f3*TAU+s*5.6+T;q=mix(q,vec3(0.,-.86,0.)+.21*(sqrt(1.-z*z)*(cos(g2)*ux+sin(g2)*uy)+n*z),ba);
 m=JOIN(x_bang);p=mix(p,q+dust*.012,m);A=mix(A,.42+.7*lead,m);held=max(held,m);
}
if(x_stalk>.01){ // a neck rising from the ground, with an open head that leans (bend)
 float v=fract(f2+s*.35),k=floor(f1*22.),rim=step(.88,f5);v=mix(v,1.-.05*step(.5,f3),rim);float hd=pow(smoothstep(.5,1.,v),1.7),R=.055+.42*pow(1.-v,4.)+.36*hd,g=mix(k/22.*TAU+v*4.,f2*TAU+s*3.,rim)+T*.35;vec2 c=vec2(x_bend*.85*v*v,-1.16+1.9*v-.35*x_bend*x_bend*v*v);float ln=-x_bend*1.1*v;
 vec3 q=vec3(cos(g)*R,-sin(g)*R*.42*hd,sin(g)*R);q.xy=q.xy*rot(-ln);q.xy+=c+vec2(.05*sin(v*6.-uT*1.6),0.);
 m=JOIN(x_stalk);p=mix(p,q+dust*.014,m);A=mix(A,.32+.55*lead+.25*rim,m);held=max(held,m);
}
if(x_stalk<-.01){ // a broom of strands from one point, dragging over the ground; ash rolls before it
 float sw=smoothstep(1.,1.25,-x_stalk),k=floor(f1*70.)/70.,v=s,g=(k-.5)*(.35+.6*v)+x_bend*(.75*v-.25*v*v);vec3 q=vec3(sin(g)*1.98*v,.86-1.98*v*cos(g),(f2-.5)*.35*v);q.y=max(q.y,-1.17+.03*f3);
 float jk=floor(f1*27.),jg=jk/27.*TAU+T*.12,jl=.4+.6*h(uint(jk),61u),ja=min(s/.28,1.)*1.57,jd=max(0.,s-.28)/.72*jl; // held (no broom, > -1): a bell of threads
 vec3 J=vec3(cos(jg),0.,sin(jg))*(.5*sin(ja)*(1.-.35*jd)+.05*jd*sin(uT*3.1+jk*2.));J.y=.86-.42*(1.-cos(ja))-1.75*jd;J.x+=x_bend*.95*(.12*ja+jd*jd*.9+jd*.2)+.09*jd*sin(jd*7.-uT*3.4+jk*.9);J.y+=abs(x_bend)*.35*jd*jd;J.yz*=rot(-.22);q=mix(J,q,sw);
 float de=step(.8,f5)*sw,r2=.05+.09*f3,g2=s*5.5+T*2.+f1*9.;q=mix(q,vec3((f2*2.-1.)*.5+x_bend*1.05+cos(g2)*r2,-1.15+r2+sin(g2)*r2,(f1-.5)*.4),de);
 m=JOIN(-x_stalk);p=mix(p,q+dust*.012,m);A=mix(A,mix(.26+.6*lead+.35*smoothstep(.75,1.,v)*sw,.4,de),m);held=max(held,m);
}
if(x_rows>.01){ // lines of writing; a light runs along them as they are read
 float k=floor(f1*9.),w=floor(f2*5.),x0=(w+.35*h(uint(k),uint(w)+3u))/5.,x1=(w+.92)/5.,x=mix(x0,x1,s)*(k>7.5?.62:1.);vec3 q=vec3(x*1.86-.93,(4.-k)*.2+.034*sin(x*95.+k*5.)*sin(x*37.+k),0.);
 float at=k+x-mod(T,9.),aw=at*3.2+.2;float lit=exp(-aw*aw)+.35*step(at,0.);q.z=.12*lit-.35*q.x*q.x;q.yz*=rot(-.25);q.xz*=rot(.3);
 m=JOIN(x_rows);p=mix(p,q+dust*.016,m);A=mix(A,.1+1.1*lit,m);held=max(held,m);
}
if(x_rows<-.01){ // roosting: it stands along an edge like reeds, a few strands over the side
 float x=(floor(f1*90.)/89.*2.-1.)*1.08,H=(.2+.8*exp(-x*x*2.6))*(.55+.45*f3),dn=step(.84,f5),v=s;vec3 q=vec3(x+v*v*H*(.32*sin(uT*.75-x*2.4)+.5*uP.x),-1.17+H*v-.1*v*v*abs(uP.x),(f2-.5)*.3);
 q=mix(q,vec3(x*.8+.05*sin(uT*.9+x*7.+v*4.)*v,-1.17-.24*v*f3,.15),dn);m=JOIN(-x_rows);p=mix(p,q+dust*.013,m);A=mix(A,(.32+.45*lead+1.1*smoothstep(.86,1.,v)*(1.-dn))*(.45+.55*smoothstep(.15,.6,H)),m);held=max(held,m);
}
if(x_snap>.01){ // the filaments break into splinters that will not line up
 uint k=uint(floor(s*3.)),z=(sid%44u)*7u+k;vec3 o=sph(h(z,41u),h(z,42u)),l=sph(h(z,43u),h(z,44u));float cl=clamp(x_snap,0.,1.3),tk=h(z,uint(floor(uT*5.))+50u);
 p=mix(p,o*(.3+.65*h(z,46u))*max(1.,cl)+l*(fract(s*3.)-.5)*.62+(vec3(f1,f2,f3)-.5)*.02,min(cl,1.)*step(h(z,45u),cl*.85));p+=l*.1*cl*step(.85,tk);A*=1.+.9*step(.85,tk)*cl;
}
p*=1.+.16*uSpark;p.z+=uNr*.2*(1.-held);p.xy-=uVel*.1*f3*(1.-clamp(max(max(x_curtain,x_veil),max(x_spear,max(x_spring,x_ribs))),0.,1.));
// it parts round the cursor (uP is that over 1.5; beyond the body the gap waits at its edge), and closes behind it
float ul=length(uP);vec2 pv=p.xy-uP*min(1.5,.62/max(ul,.01));float g=exp(-dot(pv,pv)*6.)*max(smoothstep(.14,.36,ul),uNr*(1.-held))*mix(1.,.3,held)*(1.-clamp(max(x_mouth,x_fang),0.,1.));p.xy+=normalize(pv+1e-4)*g*.42;p.z*=1.-.6*g;A*=1.+.5*g;
float run=pow(fract(s*.8+f3-T*.35),9.);A*=1.+run*(.5+2.2*uH)*(1.+lead); // thoughts run along the filaments
vec3 col=mix(uCol,vec3(.5,.58,.74),d*.55*(1.-lead));col=mix(col,vec3(1.,.97,.9),.35*lead);
col=mix(col,vec3(1.,.27,.17),clamp(uA,0.,1.)*(.62+.3*f3));p+=sph(d,e)*uA*.03*step(.8,h(sid,uint(uT*14.)));
A*=(.75+.6*step(.95,e))*(1.+uSpark*.6+.25*uV);
float f=smoothstep(d*.6,d*.6+.4,uF);vec3 du=sph(e,a)*(.75+s*.75);du.xz*=rot(uT*.6+s*3.);p=mix(du,p,f*f*(3.-2.*f));A*=smoothstep(0.,.5,uF)*mix(.35,1.,f);
A*=mix(.16,1.,uW);vC=vec4(col*A,1.);gl_Position=proj(p);gl_PointSize=max(1.,uS/250.*(1.2+p.z*.6)*(1.+.7*step(.97,e)));}`;

  const way = (b) => (b.facing < 0 ? -1 : 1);
  const breathe = (t) => 0.03 * wave(t, 0.14);
  const swing = (t, hz) => { const w = wave(t, hz); return w * (1.35 - 0.35 * w * w); }; // hangs at the ends, hurries through the middle

  const knock = (t, every) => { const u = t % every; return hump(u, 0, 0.12, 0.36) + hump(u, 0.36, 0.5, 1.2); }; // twice, and a wait

  const def = {
    id: "choir",
    name: "Choir",
    collection: "The Minds",
    description: "A hundred thousand motes of ash with one mind. They knot into filaments, become whatever the moment asks for, and part around your cursor.",
    color: "#efe6d2",
    gain: 1,
    bloom: 0.7,
    exposure: 1.35,
    pool: [0.64, 3.2, 2.2],
    feel: { lean: 5, squash: 0.16 },
    channels: { // the forms; two that exclude each other share a channel, one on each side of 0
      orb: { rest: 0, hz: 2.2, damping: 0.8 }, // 1 a ball of thread, -1 a burst of rays
      level: { rest: 0, hz: 1.7 }, // 1 a pool, 2 a rosette, -1 a drift on the ground
      vortex: { rest: 0, hz: 1.7 }, // 1 a funnel, 2 an hourglass, 3 with a disc
      ring: { rest: 0, hz: 1.7 }, // 1 a ring, -1 an eight
      weave: { rest: 0, hz: 1.4 }, // 1 a trefoil, -1 a double helix
      mouth: { rest: 0, hz: 2.4, damping: 0.8 }, // 1 a throat, -1 a net round something
      split: { rest: 0, hz: 2.2 }, // 1 two swarms, 2 three
      curtain: { rest: 0, hz: 2.4 }, // a standing veil
      tread: { rest: 0, hz: 4, flow: true }, // folds a second that go through that
      way: { rest: 1, hz: 2.6 }, // which way it goes, 1 right, -1 left
      veil: { rest: 0, hz: 1.8 }, // a loose drift that parts and closes
      spear: { rest: 0, hz: 3.2 }, // a barbed head and its shaft
      spring: { rest: 0, hz: 6 }, // a ring of ash on the ground
      lift: { rest: 0, hz: 4.2, damping: 0.6 }, // 0 it is pressed, 1 it has gone up in a plume
      ribs: { rest: 0, hz: 2.4 }, // a row of standing ribs
      fan: { rest: 0, hz: 3 }, // a fan
      open: { rest: 0, hz: 2.6, damping: 0.65 }, // how far that is open
      bell: { rest: 0, hz: 2.4 }, // a bell and its tongue; bend swings it
      fang: { rest: 0, hz: 4, damping: 0.6 }, // lances round an empty middle
      bite: { rest: 0, hz: 6, damping: 0.7 }, // 1 those are driven at you
      bang: { rest: 0, hz: 2.6 }, // a bar over a ball
      stalk: { rest: 0, hz: 2 }, // 1 a neck, -1 a bell of threads, below that a broom
      bend: { rest: 0, hz: 3, damping: 0.7 }, // which way neck, broom and swarms lean; how far the trefoil has rolled over, and the rosette is wound
      rows: { rest: 0, hz: 1.8 }, // 1 lines of writing, -1 reeds along an edge
      snap: { rest: 0, hz: 4.5 }, // splintered
      churn: { rest: 1, hz: 1.6, flow: true }, // how fast its currents fold
      pace: { rest: 1, hz: 1.8, flow: true }, // how fast a form turns and light runs in it
    },
    layers: [{ kind: "points", count: 100000, vertex: MOTES }],
    still: { roam: 3.4, sweep: 0.75, "poke-left": 0.3, "poke-right": 0.3, annoyed: 0.68, wave: 1.02, double: 0.75, jump: 0.4, "mini-enter": 0.45, "mini-enter-sleep": 1.6, wake: 0.75, yawn: 1.6, collapse: 0.55, flourish: 3, survey: 3.4, settle: 5.2 },

    // It leans over to that side and opens there, as if something stood in it.
    look: (x, y, t) => ({ x: x * 0.16, y: y * 0.14, tilt: x * 9, churn: 0.5, size: 1.04 + 0.01 * wave(t, 0.2) }),

    stages: {
      idle: (t) => ({ y: breathe(t), size: 1 + 0.025 * wave(t, 0.09), wander: 0.3 }),
      // One endless braid that passes through itself three times; it rolls over once, to show that it has no end.
      flourish: (t) => ({ bend: smooth(1.3, 5, t), weave: ease(t, 0.8) * (1 - smooth(5, 6, t)), pace: 1 + 4 * hump(t, 0.8, 3, 6), tilt: 40 * ease(t, 5.5) * (1 - smooth(5, 6.4, t)), size: 1 + 0.07 * hump(t, 0.5, 3, 6), light: 1 + 0.15 * hump(t, 1, 3, 6), track: 0, wander: 0 }),
      // A neck comes up out of the ash and looks over the desk, one side, then the other.
      survey: (t) => { const s = ease(t, 1.1) * (1 - smooth(5.4, 6.5, t)); return { stalk: s, bend: 0.8 * s * (smooth(1, 1.8, t) - 2 * smooth(3.3, 4.4, t) + smooth(5.3, 6.2, t)) * -1, pace: 0.8, track: 0, wander: 0 }; },
      // It lies down into a drawn figure, winds it the other way, and forgets it.
      settle: (t) => ({ bend: 1.2 * smooth(2.2, 5.6, t), level: 2 * ease(t, 2.4) * (1 - smooth(5.6, 7, t)), pace: 0.8 + 2 * hump(t, 1, 3, 6), y: -0.06 * ease(t, 2), light: 0.95, track: 0, wander: 0 }),
      // It drifts on a wind of its own, comes apart, and finds itself again.
      roam: (t, b) => ({ veil: 1, way: way(b), churn: 1.4, y: 0.08 * wave(t, 0.21), tilt: 5 * wave(t, 0.17, 0.25), track: 0, wander: 0 }),

      // Wound up tight on a thought: light runs through the thread.
      think: (t) => ({ orb: 1 + 0.35 * wave(t, 0.4), think: 1, pace: 2.2, churn: 2.4, size: 1.1 + 0.04 * wave(t, 0.4), y: 0.04, gazeX: 0.2, gazeY: 0.2, track: 0, wander: 0.2 }),
      // One funnel, then two, then the storm: how many agents are at it.
      "work-1": (t) => ({ vortex: 1, pace: 1.5, think: 0.2, x: 0.04 * wave(t, 0.23), track: 0, wander: 0 }),
      "work-2": (t) => ({ vortex: 2, pace: 2.1, think: 0.4, tilt: 5 * wave(t, 0.2), track: 0, wander: 0 }),
      "work-3": (t) => ({ vortex: 3, pace: 3.2, think: 0.9, tilt: 9 * wave(t, 0.3), size: 1.04 + 0.05 * beat(t, 0.8), light: 1.05 + 0.2 * beat(t, 0.8), track: 0, wander: 0 }),
      // Two swarms throw motes to each other; with more to juggle there are three, and they chase.
      juggle: (t) => ({ split: 1, bend: swing(t, 0.5), pace: 2, track: 0, wander: 0 }),
      "juggle-2": (t) => ({ split: 2, pace: 4, think: 0.5, size: 1.05 + 0.04 * wave(t, 0.8), track: 0, wander: 0 }),

      // Its filaments break and will not line up again.
      error: (t) => ({ snap: 1.05 + 0.25 * beat(t, 1.1), alarm: 0.9, churn: 0.3, pace: 0.3, y: -0.08, tilt: 8 + 2 * beat(t, 1.1), light: 0.85 + 0.35 * beat(t, 1.1), track: 0, wander: 0 }),
      // Finished: it bursts open like a seed head, and its seeds leave.
      attention: (t) => { const k = hump(t % 2.2, 0, 0.2, 2.1); return { orb: -0.86 - 0.4 * k - 0.5 * (1 - ease(t, 0.35)), pace: 1.6 + 2 * k, y: 0.05 + 0.06 * k, light: 0.95 + 0.4 * k, track: 0, wander: 0 }; },
      // It needs you: it is a bell, and it rings, hard at first and then only just, and hard again.
      notification: (t) => { const k = knock(t, 1.8); return { bell: 1, bend: Math.sin(t * TAU / 0.9) * (0.35 + 0.65 * (1 - smooth(0.5, 1.7, t % 1.8))), provoke: 1.1 * k, pace: 2.4, size: 0.94 + 0.1 * k, light: 0.9 + 0.35 * k, track: 0.5, wander: 0 }; },
      sweep: (t) => ({ stalk: -1.3, bend: 0.72 * swing(t, 0.42), pace: 1.8, x: -0.2 * swing(t, 0.42), track: 0, wander: 0 }),
      // A net pulled shut, and what is in it glows.
      carry: (t) => ({ mouth: -1, pace: 0.8, y: 0.05 + 0.035 * wave(t, 0.8), tilt: 4 * wave(t, 0.4), tall: 1 + 0.03 * wave(t, 0.8, 0.5), track: 0, wander: 0 }),

      yawn: (t) => ({ mouth: 2.1 * hump(t, 0.2, 1.5, 2.8), tall: 1 + 0.22 * hump(t, 0.3, 1.5, 2.6), wide: 1 - 0.12 * hump(t, 0.3, 1.5, 2.6), gazeY: 0.45 * hump(t, 0.2, 1.5, 2.6), churn: 0.4, pace: 0.5, light: 1 - 0.3 * ease(t, 2.9), y: -0.08 * ease(t, 2.9), track: 0, wander: 0 }),
      // Half of it has come down already; it catches itself, and sinks again.
      doze: (t) => { const u = t % 6, k = smooth(0.4, 4.6, u) * (1 - smooth(4.9, 5.5, u)); return { level: -0.4 - 0.34 * k, y: -0.02 - 0.05 * k, churn: 0.3, pace: 0.25, light: 0.72 - 0.16 * k, rate: 0.7, track: 0.1, wander: 0 }; },
      // It stands up straight for an instant, and then nothing holds it.
      collapse: (t) => ({ stalk: 0.75 * hump(t, 0, 0.25, 0.7), level: -ease(Math.max(0, t - 0.2), 0.8), light: 0.75 - 0.2 * ease(t, 1.2), churn: 0.4, pace: 0.4, track: 0, wander: 0 }),
      sleep: (t) => ({ level: -1, churn: 0.15, pace: 0.12, light: 0.5 + 0.1 * wave(t, 0.08), tall: 1, rate: 0.6, track: 0, wander: 0 }),
      wake: (t) => ({ level: -(1 - ease(t, 0.6)), vortex: hump(t, 0.1, 0.55, 1.05), orb: -0.75 * hump(t, 0.7, 1.05, 1.6), pace: 1 + 4 * hump(t, 0.2, 0.7, 1.5), light: 0.5 + 0.6 * ease(t, 0.7), size: 1 + 0.08 * hump(t, 0.6, 1, 1.6), track: 0.4, wander: 0 }),

      // Held by one place: it hangs from the hand like a bell, and its threads trail.
      drag: (t, b) => ({ stalk: -1, bend: clamp(-b.vx * 0.26, -0.8, 0.8) + 0.06 * wave(t, 0.8), tall: 0.92 + 0.02 * clamp(b.speed, 0, 5), size: 0.94, y: 0.06, pace: 2, track: 0, wander: 0, ground: 0 }),
      "poke-left": (t) => ({ x: 0.42 * hump(t, 0, 0.14, 1.1), wide: 1 - 0.24 * hump(t, 0, 0.12, 0.8), tilt: 15 * hump(t, 0, 0.16, 1), snap: 0.4 * hump(t, 0, 0.08, 0.35), churn: 3, light: 1 + 0.12 * hump(t, 0, 0.1, 0.8), ground: 0.5, gazeX: -hump(t, -0.1, 0.05, 1.05), provoke: 1, track: 0, wander: 0 }),
      "poke-right": (t) => ({ x: -0.42 * hump(t, 0, 0.14, 1.1), wide: 1 - 0.24 * hump(t, 0, 0.12, 0.8), tilt: -15 * hump(t, 0, 0.16, 1), snap: 0.4 * hump(t, 0, 0.08, 0.35), churn: 3, light: 1 + 0.12 * hump(t, 0, 0.1, 0.8), ground: 0.5, gazeX: hump(t, -0.1, 0.05, 1.05), provoke: 1, track: 0, wander: 0 }),
      // Enough. It is lances round an empty middle, every point out, and they drive twice.
      annoyed: (t) => { const k = 1 - smooth(1.75, 2.15, t), snap = hump(t, 0.78, 0.86, 1.12) + hump(t, 1.2, 1.28, 1.6); return { orb: 1.2 * hump(t, 0, 0.14, 0.34), fang: 1.05 * ease(Math.max(0, t - 0.12), 0.14) * k, bite: snap, provoke: 1.15 * k, alarm: 0.95 * k, size: 1 - 0.02 * k + 0.13 * snap, pace: 2, x: 0.018 * wave(t, 9) * k, light: 1.15 + 0.3 * snap, track: 0.7 * k, wander: 0 }; },
      // Struck twice, it is two for a moment; they circle and fall back into one.
      double: (t) => { const k = hump(t, 0, 0.22, 1.75); return { split: 1.1 * (t < 1.15 ? ease(t, 0.2) : 1 - ease(t - 1.15, 0.35)), orb: 1.05 * (ease(t, 0.12) - smooth(1.45, 1.9, t)), bend: t < 1.6 ? 1.25 * ease(Math.max(0, t - 0.1), 1.3) : 0, pace: 1 + 5 * k, light: 1 + 0.25 * k, track: 0, wander: 0 }; },

      walk: (t, b) => ({ curtain: 1, way: way(b), tilt: -5 * way(b), tread: clamp(b.speed * 0.5, 0, 1.6), track: 0, wander: 0 }),
      run: (t, b) => ({ spear: 1, way: way(b), pace: 3.5, light: 1.1, y: 0.03 * wave(b.travelled, 0.3), track: 0, wander: 0 }),
      jump: (t) => ({ spring: 1, lift: t < 0.16 ? 0 : 1, pace: 2, light: 1.1, track: 0, wander: 0, ground: 0 }),
      // It goes down head first; the threads stream up behind.
      fall: (t) => ({ stalk: -1, tilt: -180, bend: 0.22 * wave(t, 1.3), wide: 0.8, tall: 1.05, pace: 3, churn: 3, x: 0.03 * wave(t, 4), track: 0, wander: 0, ground: 0 }),
      // A fan snaps open, sways twice to you, and shuts.
      wave: (t) => { const k = ease(t, 0.2) * (1 - smooth(1.8, 2.2, t)); return { fan: k, open: smooth(0.12, 0.4, t) * (1 - smooth(1.55, 1.95, t)), bend: 0.85 * wave(Math.max(0, t - 0.3), 1.3) * k, pace: 1.5, light: 1.1, track: 0, wander: 0 }; },
      // It roosts along the edge like birds on a wire, all heads one way.
      perch: (t) => ({ rows: -1, gazeX: 0.45 * wave(t, 0.09), track: 0.8, wander: 0.4 }),

      "mini-idle": (t) => ({ x: -0.5, size: 0.8, y: breathe(t), tall: 1.12, track: 0.6, wander: 0.5, ground: 0 }),
      // It bores in through the edge, tip first, and rights itself.
      "mini-enter": (t) => ({ x: 0.75 - 1.25 * ease(t, 0.6), size: 0.85, vortex: 1 - ease(Math.max(0, t - 0.5), 0.6), tilt: 88 * (1 - ease(Math.max(0, t - 0.55), 0.6)), pace: 1 + 4 * (1 - ease(t, 0.9)), light: 1.1, track: 0, wander: 0, ground: 0 }),
      "mini-enter-sleep": (t) => ({ x: 0.6 - 1.05 * ease(t, 1.3), size: 0.85, stalk: -ease(Math.max(0, t - 0.5), 1.5), bend: 0.5 * hump(t, 0.4, 1.1, 2.6), light: 1 - 0.4 * ease(t, 1.8), pace: 0.4, churn: 0.4, track: 0, wander: 0, ground: 0 }),
      // Toward the edge, which is always on its right.
      "mini-crabwalk": (t) => ({ x: -0.72, size: 0.9, ribs: 1, pace: 2, y: 0.02 * wave(t, 1.1), track: 0, wander: 0, ground: 0 }),
      // A neck leans in from the edge.
      "mini-peek": (t) => ({ x: -0.42 * ease(t, 0.4), stalk: ease(t, 0.3), bend: -0.35 - 0.12 * wave(t, 0.7), tilt: -52, size: 0.98, light: 1.1, track: 0, wander: 0, ground: 0 }),
      "mini-working": (t) => ({ x: -0.55, size: 0.8, vortex: 1, pace: 1.8, think: 0.4, tilt: -30 + 5 * wave(t, 0.3), track: 0, wander: 0, ground: 0 }),
      "mini-alert": (t) => { const k = knock(t, 1.6); return { x: -0.55, y: 0.1 * k, size: 0.95 + 0.1 * k, bang: 1, provoke: 0.55, alarm: 0.5, tilt: 7 * wave(t, 5) * k, light: 1 + 0.4 * k, pace: 2.6, track: 0, wander: 0, ground: 0 }; },
      "mini-happy": (t) => ({ x: -0.6, size: 0.8, orb: -1 - 0.15 * beat(t, 1), y: 0.08 * Math.abs(wave(t, 0.5)), pace: 2.5, light: 1.05 + 0.25 * beat(t, 1), track: 0, wander: 0, ground: 0 }),
      // Asleep it hangs limp from the edge of the screen, threads down, hardly moving.
      "mini-sleep": (t) => ({ x: -0.45, size: 0.82 + 0.02 * wave(t, 0.09), stalk: -1, bend: 0.07 * wave(t, 0.06), wide: 0.84 + 0.05 * wave(t, 0.09), light: 0.52 + 0.12 * wave(t, 0.09), pace: 0.12, churn: 0.15, rate: 0.4, track: 0, wander: 0, ground: 0 }),

      // It draws a thin ring around the silence and holds it still; every sound shivers through it.
      listen: (t) => ({ ring: 1, pace: 0.35, near: 0.6, voice: 0.16 + 0.14 * wave(t, 0.7) + 0.1 * wave(t, 1.9), size: 1.02, track: 0, wander: 0 }),
      speak: (t) => ({ level: 1, speak: 1, pace: 1.4, light: 1.05, track: 0, wander: 0 }),
      read: (t) => ({ rows: 1, pace: 1.5, track: 0, wander: 0 }),
      remember: (t) => ({ weave: -1, pace: 1.1, think: 0.35, light: 0.95 + 0.1 * wave(t, 0.2), y: breathe(t), track: 0, wander: 0 }),
      // It goes round an eight and always comes back to where it was not sure.
      confused: (t) => ({ ring: -1, pace: 1.6 + 1.5 * wave(t, 0.35), tilt: 14 * wave(t, 0.23), snap: 0.42 * hump(t % 1.9, 0, 0.15, 1.1), track: 0, wander: 0 }),
    },
  };

  root.NyxPresences[def.id] = def;
  if (typeof module !== "undefined" && module.exports) module.exports = def;
})(typeof globalThis !== "undefined" ? globalThis : null);
