"use strict";

// Null: an eclipse behind black glass, in a steel drum. It is a real drum: it turns, rolls, lies down and shows its back.
// Nine blades can close over the light, and then the light stands around the drum instead.

(function initNull(root) {
  const { NyxPresence } = root;
  const { clamp, smooth, beat, hump, ease, wave } = NyxPresence.tools;

  // How the drum stands, for both layers: its own right, up and forward. It turns toward what it attends to.
  const POSE = String.raw`const float RAD=.95;const float HALF=.13;const float PI=3.14159265;
mat3 pose(){float a=x_yaw+uP.x*.4,b=x_pitch+uP.y*.34;vec3 ex=vec3(cos(a),0.,-sin(a)),n=vec3(sin(a)*cos(b),sin(b),cos(a)*cos(b));return mat3(ex,cross(n,ex),n);}
float pupil(){return clamp(.23*(1.+x_pupil)+.1*uNr+.05*uE+.03*uV-.05*uSpark+.008*sin(uT*.9),.022,.66);}
`;

  const LENS = POSE + String.raw`
vec3 L1,L2;
// Brushed steel under two lamps that stay where they are however it turns.
vec3 steel(vec3 n){vec3 r=2.*n.z*n-vec3(0,0,1);float a=max(dot(r,L1),0.),b=max(dot(r,L2),0.);return vec3(.5,.53,.58)*(.09+1.5*pow(a,4.)+1.1*pow(b,6.)+.14*max(r.y,0.));}
// The dark in the middle: a circle, a standing slit (x_slit > 0) or a lying one (< 0). Distance to its edge.
float dark(vec2 p,float R){float s=min(abs(x_slit),1.);p=abs(x_slit<0.?p.yx:p);float w=R*mix(1.,.17,s),b=R*mix(1.,1.75,s),d=(b*b-w*w)/(2.*w);
 return (p.y-b)*d>p.x*b?length(p-vec2(0.,b)):length(p-vec2(-d,0.))-(w+d);}
// The corona around it. q is on its own plane, deep behind the glass.
vec3 corona(vec2 q){
 float an=uT*.35;vec2 ax=vec2(cos(an),sin(an));q-=ax*(dot(q,ax)<0.?-1.:1.)*x_twin;
 float R=pupil(),rq=length(q);vec2 d=q/max(rq,1e-3);float a=atan(d.y,d.x);
 float bar=floor(a/TAU*56.);float word=min(uV*1.5,1.1)*(.2+.8*h(uint(int(bar)+90),uint(floor(uT*14.))));
 float e=dark(q,R+uV*.022*sin(a*9.+uT*13.)),x=max(e,0.);
 vec2 f=uP/max(length(uP),.25)*x_flare-uVel*.3;float fl=length(f);float to=pow(max(dot(d,f/max(fl,1e-3)),0.),6.)*min(fl,1.6);
 float reach=max(.3+.7*x_burn,.08)*(1.+to*3.2+.5*uE)*(1.-.3*min(fl,1.));
 float fi=fb(vec3(d*5.,x*3.-t_burn*.2)),fn=ns(vec3(d*26.,x*4.-t_burn*.34));
 float co=exp(-x*7./reach)*(.35+1.7*fi*fi)*(.65+.6*fn)*(1.+.7*to);
 co+=smoothstep(.36,.24,abs(fract(a/TAU*56.)-.5))*smoothstep(.02,0.,x-.05-word*.42)*step(.035,x)*uM*(.25+1.5*word);
 float line=exp(-pow(e/.013,2.));vec2 lit=normalize(vec2(-.6,.7)+uP*uE*2.+vec2(1e-3,0.));
 float bead=exp(-pow(length(d-lit)*1.6,2.));float out_=smoothstep(-.012,.004,e);
 return uCol*co*1.35*out_+mix(uCol,vec3(1,.8,.65),.65)*line*(.55+1.8*bead+1.5*uV+2.*uSpark);
}
// A small one of its kind, in orbit.
void moon(int i,float n,vec2 v,bool front,inout vec4 c){float s=clamp(n-float(i),0.,1.);if(s<.01)return;float g=uT*1.15+float(i)*TAU/max(n,1.);if((sin(g)<0.)!=front)return;
 vec3 p=vec3(cos(g)*1.26,.14+sin(g)*1.12+cos(g)*.22,-sin(g)*.9);float k=4.2/(4.2-p.z);float R=.24*s*k;float r=length(v-p.xy*k)/R;if(r>3.)return;vec2 q=(v-p.xy*k)/R-uP*.12;float rq=length(q);
 float in1=smoothstep(1.03,.97,r);float a=atan(q.y,q.x);vec3 m=vec3(.5,.53,.58)*smoothstep(.8,.86,r)*(.12+1.1*pow(abs(cos(a-2.1)),8.));
 m+=(uCol*exp(-max(rq-.3,0.)*6.)*1.5*smoothstep(.27,.31,rq)+vec3(1,.6,.42)*exp(-pow((rq-.3)/.06,2.)))*smoothstep(.84,.78,r)*mix(.2,1.,uW);
 c=vec4(mix(c.rgb,m,in1),max(c.a,in1));}

void main(){
 L1=normalize(vec3(-.5,.72,.55));L2=normalize(vec3(.55,-.7,.35));L1.xy=L1.xy*rot(uTilt);L2.xy=L2.xy*rot(uTilt);
 vec2 v=u;v.x+=uA*.045*(step(.86,h(uint(floor(v.y*9.+90.)),uint(floor(uT*11.))))-.0)*sin(uT*37.);
 mat3 M=pose();vec3 ro=vec3(0,0,4.2)*M/RAD,rd=vec3(v,-4.2)*M/RAD;float px=1.6/uS;
 float W=mix(.12,1.,uW),steelW=mix(.5,1.,min(uW,1.));vec4 c=vec4(0);
 // how far outside the outline of the drum, whichever way it stands
 vec2 nd=M[2].xy/max(length(M[2].xy),1e-3);vec2 oq=vec2(dot(v,vec2(-nd.y,nd.x)),dot(v,nd))/RAD,ob=vec2(1.02,abs(M[2].z)+HALF*length(M[2].xy)+.02);if(length(M[2].xy)<1e-3)oq=v/RAD;
 float ol=length(oq/ob),rv=1.+(ol-1.)*ol/max(length(oq/ob/ob),1e-3);
 // What the drum itself hides: a second, larger corona behind it.
 float spill=max(x_burn-1.4,0.);
 if(spill>.01&&length(v)<1.62&&rv>.8){vec2 d=v/max(length(v),1e-3);vec2 f=uP/max(length(uP),.25)*x_flare-uVel*.45;float fl=length(f),to=dot(d,f/max(fl,1e-3)),side=mix(1.,.45+1.35*smoothstep(-.4,1.,to),min(fl,1.));float x=max(rv-1.,0.)/side;float fi=fb(vec3(d*3.4,x*1.6-t_burn*.16)),fn=ns(vec3(d*19.,x*2.-t_burn*.22));float s=min(spill,1.6);
  c.rgb+=(uCol*exp(-x*9./(.4+s))*(.25+2.2*fi*fi)*(.6+.7*fn)*s*1.25+vec3(1,.62,.45)*exp(-x*42.)*s*.8)*smoothstep(1.62,1.3,length(v))*smoothstep(.93,1.,rv)*W;}
 for(int i=0;i<4;i++)moon(i,x_brood,v,false,c);
 // The wall
 vec2 dd=rd.xy;float qa=max(dot(dd,dd),1e-7),qb=dot(ro.xy,dd),off=abs(ro.x*dd.y-ro.y*dd.x)/sqrt(qa);
 float ts=(-qb-sqrt(max(qb*qb-qa*(dot(ro.xy,ro.xy)-1.),0.)))/qa;vec3 ps=ro+rd*ts;float pz=px*max(abs(rd.z)/sqrt(qa),1.);
 float wall=clamp((1.-off)/px,0.,1.)*clamp((HALF-abs(ps.z))/pz+.5,0.,1.)*step(.004,qa);
 if(wall>0.){float a=atan(ps.y,ps.x)-t_roll;float z=ps.z/HALF;vec3 n=M*normalize(vec3(ps.xy,smoothstep(.72,1.,abs(z))*sign(z)*1.4));
  float knurl=smoothstep(.12,.2,abs(fract(a/TAU*72.)-.5))*.55+.45;vec3 m=steel(n)*mix(1.,knurl,step(abs(z),.68)*step(.24,abs(z)))*1.25;
  m*=1.-.85*step(abs(z),.2);m+=uCol*exp(-pow(z/.1,2.))*(.5+.5*step(.5,fract(a/TAU*24.)))*1.1*W*smoothstep(HALF,HALF*.3,pz);c=mix(c,vec4(m*steelW,1.),wall);}
 // The face, or its back
 bool faces=rd.z<0.;float tf=((faces?HALF:-HALF)-ro.z)/(abs(rd.z)<1e-4?1e-4:rd.z);vec2 P=ro.xy+rd.xy*tf;float r=length(P);float slope=px/max(abs(rd.z)/length(rd),.08);float cap=clamp((1.-r)/slope+.5,0.,1.);
 if(cap>0.){vec3 m=vec3(0);vec2 d=P/max(r,1e-3);float a=atan(P.y,P.x),ar=a-t_roll;
  if(!faces){ // nine vents and turned steel
   vec3 n=M*normalize(vec3(d*.5*sin(r*70.)*step(r,.93),-1.));m=steel(n)*(.55+.2*sin(r*160.));
   float s=abs(fract(ar/TAU*9.)-.5);float vent=smoothstep(.3,.27,s+.12*(r-.6))*smoothstep(.36,.38,r)*smoothstep(.8,.78,r);m*=1.-vent;m+=vent*uCol*(.25+1.5*exp(-(r-.36)*5.))*W;
   m+=uCol*exp(-pow((r-.24)/.02,2.))*W;
  }else{
   // the rim: turned, engraved, with one red mark that shows how far it has rolled
   float s=clamp((r-.95)/.05,-1.,1.);vec3 n=M*normalize(vec3(d*s*.95,1.05-abs(s)*.6));float bz=smoothstep(.9,.91,r);
   float tick=smoothstep(.035,.0,abs(fract(ar/TAU*36.)-.5)-.03)*smoothstep(.03,.02,abs(r-.952));vec3 rim=steel(n)*(1.-.75*tick);
   float mk=abs(mod(ar,TAU)-PI);rim+=vec3(1,.26,.14)*smoothstep(.06,.04,mk)*smoothstep(.024,.014,abs(r-.952))*1.2*W;
   // through the glass: things lie at different depths, so they slide over each other as it turns
   vec2 sl=rd.xy/max(-rd.z,1e-3);sl/=max(1.,length(sl)/1.1);vec2 Pi=P+sl*.07,Pc=P+sl*.26-uP*.13-vec2(cos(uT*1.15),sin(uT*1.15))*.1*min(x_brood,1.);
   vec3 li=vec3(0);float crackl=0.;
   float ck=abs(x_crack);if(ck>.01){vec2 k=P-(x_crack<0.?vec2(-.42,.2):vec2(.32,.26));float kr=length(k),ka=atan(k.y,k.x)/TAU*11.+.9*abs(fract(kr*1.7+.2)-.5)+.5*abs(fract(kr*4.3)-.5);float id=floor(ka),fr=fract(ka);uint ui=uint(int(id)+11)%11u;ka=(.5-abs(fr-.5))*kr*TAU/11.;
    float len=ck*(.5+1.5*h(ui,5u));float edge=smoothstep(.011,.002,ka)*smoothstep(len,len-.25,kr);
    float br=.2+.55*h(ui,8u);edge=max(edge,smoothstep(.011,.002,abs(kr-br-.1*(fr-.5)))*step(br+.05,len)*step(.35,h(ui,9u)));edge=max(edge,smoothstep(.05,.0,kr)*.8);
    crackl=edge*min(ck*1.6,1.);uint sh=ui+(kr>br?20u:0u);Pc+=(vec2(h(sh,2u),h(sh,3u))-.5)*.2*min(ck,1.2);Pc*=1.+.2*ck*(h(sh,4u)-.5);}
   if(r<.92)li+=corona(Pc)*W;
   // another body in front of the light, until only its edge burns
   if(x_moon>.01){vec2 k=normalize(vec2(.62,-.6));vec2 w=Pc-k*mix(1.5,.045,min(x_moon,1.));float wr=length(w),e=wr-.56;li*=smoothstep(-.012,.012,e);
    float sd=max(dot(w/max(wr,1e-3),-k),0.);li+=(uCol*exp(-max(e,0.)*13.)*.9+vec3(1,.62,.45)*exp(-pow(e/.016,2.))*1.3)*smoothstep(-.012,.004,e)*pow(sd,3.5)*W*smoothstep(.2,.8,x_moon);}
   // nine blades
   float A=.8*(1.-clamp(x_iris,-.12,1.)),ri=length(Pi),st=TAU/9.;float th=atan(Pi.y,Pi.x)-t_roll-uT*.02-x_iris*1.5;
   float ap=ri*cos(th-floor(th/st+.5)*st);float bl=smoothstep(A-.002,A+.006,ap);
   if(bl>0.){float hw=acos(clamp(A/max(ri,1e-3),0.,1.));float id=floor((th+hw)/st);float ds=A-ri*cos(th-(id+1.)*st),de=ri*cos(th-id*st)-A;
    float ba=id*st+t_roll+uT*.02+x_iris*1.5;vec3 n=M*normalize(vec3(cos(ba)*.42,sin(ba)*.42,1.));
    vec3 b=steel(n)*.26*(.75+.25*sin(de*150.))*smoothstep(-.02,.13,ds)+vec3(.007);float shut=clamp(x_iris,0.,1.);
    b+=uCol*(exp(-pow(ds/.009,2.))*(.12+.5*shut)+exp(-max(de,0.)*24.)*.16*(.4+shut)+exp(-pow(de/.007,2.))*.42)*W;li=mix(li,b*mix(.45,1.,W),bl);}
   // sound coming in: fine circles that close on the dark
   float hear=uV*(1.-uM);if(hear>.01){float e=max(length(Pc)-pupil(),0.);li+=mix(uCol,vec3(1,.7,.55),.4)*pow(.5+.5*sin(e*58.+uT*7.),6.)*hear*3.2*step(.01,e)*W;}
   // the dark goes back and back (x_rings < 0): what it saw before, circle inside circle
   if(x_rings<-.01){float R=pupil();for(int i=0;i<6;i++){float g=fract(float(i)/6.+uT*.16);vec2 k=Pc-sl*g*.35-uP*g*.16;float R1=R*pow(1.-g,1.25),l=abs(length(k)-R1);
     li+=mix(uCol,vec3(1,.75,.6),.35)*(smoothstep(.012,.004,l)+.35*exp(-l*28.))*smoothstep(0.,.15,g)*(1.-g)*smoothstep(R+.01,R-.02,length(Pc))*min(-x_rings,1.)*1.5*W;}}
   // rings of light on the glass: one, two, three
   if(x_rings>.01)for(int i=0;i<3;i++){float on=clamp(x_rings-float(i),0.,1.);if(on<.01)continue;float R=mix(.9,.42+.15*float(i),on);float dir=i==1?-1.:1.;float g=mod(a-dir*t_burn*(.95-.15*float(i)),TAU);float q=0.;float l=r-R;
    if(i==0)q=1.3*smoothstep(.018,.008,abs(l))+1.2*smoothstep(.17,.1,abs(fract(g/TAU*36.)-.5))*smoothstep(.0,.006,l)*smoothstep(.072,.06,l);
    else if(i==1)q=smoothstep(.02,.012,abs(l))*step(.22,fract(g/TAU*5.))+.7*smoothstep(.01,.003,abs(l-.04));
    else q=smoothstep(.026,.02,abs(l))*step(.45,h(uint(floor(g/TAU*64.)),uint(floor(t_burn*.8))))+.6*smoothstep(.01,.003,abs(l+.045));
    li+=mix(uCol,vec3(1,.75,.6),.5)*q*on*(.35+1.6*pow(1.-g/TAU,4.))*W*smoothstep(.9,.85,r);}
   // a line of light that reads, and the rows it has read
   if(x_scan<1.2){float e=P.y-x_scan;float row=floor(P.y/.115),ry=abs(fract(P.y/.115)-.5);float w=step(.3,h(uint(int(row)+40),uint(int(floor(P.x*13.))+50)))*step(.8,.8+.5-ry)*smoothstep(.24,.17,ry);
    li+=(vec3(1,.7,.55)*exp(-pow(e/.014,2.))*1.7+uCol*exp(-abs(e)*9.)*.55+vec3(1,.4,.28)*w*smoothstep(0.,.05,e)*exp(-max(e,0.)*1.5)*.75)*W*smoothstep(1.2,1.,x_scan)*smoothstep(.88,.8,r);}
   // the glass over all of it
   vec2 w=(P+uP*.05);vec2 ld=normalize(L1.xy);float rf=smoothstep(.02,0.,abs(length(w-ld.yx*vec2(.12,.12)*vec2(1.,1.))-.8)-.03);rf*=smoothstep(.55,.97,dot(w/max(length(w),1e-3),ld));
   li+=rf*vec3(.1,.115,.14)*step(r,.9);li+=vec3(.02,.022,.028)*(1.-r);li+=crackl*(vec3(.75,.7,.72)*.55+uCol*.8*W);
   li*=smoothstep(.905,.885,r);m=mix(li,rim*steelW,bz);
  }
  c=mix(c,vec4(m,1.),cap);}
 for(int i=0;i<4;i++)moon(i,x_brood,v,true,c);
 float n=ns(vec3(u*7.,1.))*.7+ns(vec3(u*23.,4.))*.3,f=uF*1.35-.15,m=smoothstep(n-.06,n+.06,f);float ed=exp(-pow((f-n)/.05,2.))*step(.02,c.a+c.r)*step(uF,.985);
 o=vec4(max(c.rgb,0.)*m+uCol*ed*1.6,c.a*m);}`;

  // In front of the glass: arches of light that rise off the corona and fall back, and dust that the light catches.
  const ARCHES = POSE + String.raw`out vec4 vC;
void main(){uint id=uint(gl_VertexID);float a=h(id,1u),b=h(id,2u),c=h(id,3u),d=h(id,4u),e=h(id,5u);vec3 p;float al;vec3 col=uCol;float R=pupil();float open=smoothstep(.95,.5,x_iris)*smoothstep(.75,.2,x_moon);
if(a<.62){float k=floor(b*13.);float life=fract(uT*(.07+.05*h(uint(k),31u))+h(uint(k),32u));float turn=h(uint(k),33u)*TAU+life*.5;float wide=.12+.3*h(uint(k),34u);float up=sin(life*3.1416);
 float s=c+.02*sin(uT*2.+c*40.);float g=turn+(s-.5)*wide*2.;float arch=sin(s*3.1416);float high=(.1+.42*h(uint(k),35u))*up*(.35+.65*x_burn);
 p=vec3(vec2(cos(g),sin(g))*(R+.015+arch*high*.62+(d-.5)*.03*arch),-.12+arch*high*1.25);p.xy+=(uP*.13+vec2(cos(uT*1.15),sin(uT*1.15))*.1*min(x_brood,1.))*(1.-arch*.5);p.xy-=uVel*.05*arch;
 float run=fract(s*1.5-t_burn*.35+h(uint(k),36u));al=up*(.25+1.3*pow(run,4.))*.75*open*step(abs(x_slit),.6);col=mix(uCol,vec3(1,.75,.6),.35+.3*arch);al*=smoothstep(.2,.0,x_twin);
}else{float g=b*TAU+uT*.03*(c-.5),r=sqrt(c)*.86;p=vec3(cos(g)*r,sin(g)*r,.16+.34*d+.05*sin(uT*.4+e*20.));float near=exp(-max(r-R,0.)*3.6);al=(.12+.75*near)*step(.55,e)*(.5+.5*sin(uT*.8+d*30.))*open;col=mix(uCol,vec3(1),.25);}
mat3 M=pose();al*=smoothstep(-.02,.12,M[2].z);p=M*(p*RAD);float f=smoothstep(d*.6,d*.6+.4,uF);p=mix(sph(e,b)*(.8+c*.5),p,f);al*=mix(.12,1.,uW)*smoothstep(0.,.4,uF);vC=vec4(col*al,1.);gl_Position=al<.004?vec4(3.,3.,0.,1.):proj(p);gl_PointSize=max(1.,uS/250.*(1.5+p.z)*(1.+1.2*step(.97,e)));}`;

  const breathe = (t) => 0.02 * wave(t, 0.14);

  const def = {
    id: "null",
    name: "Null",
    collection: "The Watchers",
    description: "An eclipse behind black glass, in a steel drum. The darkest part of it is the part that looks at you.",
    color: "#ff3420",
    gain: 1.1,
    bloom: 0.8,
    pool: [0.7, 0.9, 1.5],
    feel: { lean: 7, squash: 0.03 },
    channels: {
      pupil: { rest: 0, hz: 3.4, damping: 0.7 }, // how much wider the dark is: 1 is twice as wide, -0.8 a point
      slit: { rest: 0, hz: 4 }, // the dark drawn to a standing slit; below 0 a lying one
      iris: { rest: 0, hz: 6, damping: 0.85 }, // the nine blades: 0 open, 1 shut
      moon: { rest: 0, hz: 1.6 }, // another body before the light: at 1 only a crescent is left
      burn: { rest: 1, hz: 2.4, flow: true }, // how far the corona reaches and how fast it streams; from 1.4 it stands around the drum too
      flare: { rest: 0, hz: 3 }, // it leans out toward what it attends to
      twin: { rest: 0, hz: 1.8, damping: 0.6 }, // the light comes apart in two
      rings: { rest: 0, hz: 2.4 }, // focus rings on the glass, one after the other up to 3
      scan: { rest: 1.4, hz: 6 }, // where the reading line is: 0.8 top, -0.8 bottom
      crack: { rest: 0, hz: 7 }, // the glass broken, the light behind it out of place; below 0 it was struck on the left
      brood: { rest: 0, hz: 2 }, // how many small ones orbit it, up to 4
      yaw: { rest: 0, hz: 2.2, damping: 0.62 }, // the drum turned to the right, and up, in radians
      pitch: { rest: 0, hz: 2, damping: 0.7 },
      roll: { rest: 0, hz: 4, flow: true }, // rim and blades turning, radians a second
    },
    layers: [{ kind: "field", fragment: LENS }, { kind: "points", count: 9000, vertex: ARCHES }],
    still: { "poke-left": 0.17, "poke-right": 0.17, wave: 0.92, double: 0.62, jump: 0.24, "mini-enter": 0.45, "mini-enter-sleep": 1.1, wake: 0.62, yawn: 1.4, annoyed: 1.15, collapse: 0.55, flourish: 2.6, survey: 1.6, settle: 3.2 },

    look: (x, y, t) => ({ yaw: x * 0.32, pitch: y * 0.34, x: x * 0.06, y: y * 0.05, pupil: -0.18 + 0.04 * wave(t, 0.3), iris: 0.14, flare: 0.35 }),

    stages: {
      // It breathes, and now and then refocuses.
      idle: (t) => ({ y: breathe(t), pupil: 0.06 * wave(t, 0.11), iris: 0.1 * hump(t % 9, 6, 6.25, 7.4), burn: 1 + 0.12 * wave(t, 0.07) }),
      // Total eclipse: the blades shut and what was behind them stands around the drum. Then they let it back in.
      flourish: (t) => ({ iris: 1.02 * smooth(0.2, 1, t) * (1 - smooth(3.9, 4.5, t)), burn: 1 + 1.9 * smooth(0.9, 2.4, t) * (1 - smooth(4.3, 5.8, t)), size: 1 - 0.19 * hump(t, 0.1, 1.2, 5.8), yaw: 0.6 * wave(t, 0.26, 0.5) * hump(t, 0.6, 2.4, 5.4), pitch: 0.3 * hump(t, 0.8, 2.6, 5), roll: 0.7 * hump(t, 0.6, 2, 5), y: 0.08 * hump(t, 0.3, 2, 5.6), pupil: -0.7 * hump(t, 3.8, 4.4, 5.6), flare: 0.6 * hump(t, 1, 3, 5), track: 0, wander: 0 }),
      // The drum turns like a searchlight, stops, and focuses on what it found.
      survey: (t) => {
        const side = t < 3 ? -1 : 1;
        const look = hump(t % 3, 0, 0.9, 3.1);
        return { yaw: side * (0.86 * look - 0.3 * hump(t % 3, 1.2, 1.45, 2)), pitch: 0.2 * wave(t, 0.17), gazeX: side * 0.8 * look, pupil: -0.5 * hump(t % 3, 0.9, 1.3, 2.7), rings: 1 * hump(t % 3, 0.8, 1.2, 2.7), iris: 0.12 + 0.42 * hump(t % 3, 0.6, 1.1, 2.7), flare: 1.1 * look, track: 0, wander: 0 };
      },
      // Something passes before the light, slowly, and moves on.
      settle: (t) => ({ moon: 0.97 * hump(t, 0.3, 3, 6.6), pitch: 0.22 * hump(t, 0, 2, 6.6), y: -0.04 * ease(t, 2) + breathe(t), burn: 0.8, roll: 0.12, track: 0.1, wander: 0.1 }),
      // Adrift: it banks and nods as it goes, and its light trails after it.
      roam: (t, b) => ({ yaw: b.facing * (0.3 + 0.34 * wave(t, 0.19)), pitch: 0.3 * wave(t, 0.27), roll: -b.vx * 0.9, gazeX: b.facing * 0.5, gazeY: 0.5 * wave(t, 0.27), y: 0.09 * wave(t, 0.27, 0.2), burn: 1.75, flare: -1.1, tilt: 9 * wave(t, 0.19, 0.25), track: 0, wander: 0 }),

      // It hunts for focus: the blades step in and out while it looks at nothing in the room.
      think: (t) => ({ think: 0.8, iris: [0.4, 0.7, 0.52, 0.78, 0.6][Math.floor(t / 0.8) % 5], roll: 2.2 * beat(t, 0.8), pupil: -0.42 + 0.3 * beat(t, 0.8), burn: 1.3, gazeX: 0.4 * wave(t, 0.13, 0.2), gazeY: 0.7, pitch: 0.14, yaw: 0.16 * wave(t, 0.17), track: 0, wander: 0.1 }),
      "work-1": (t) => ({ rings: 1, pupil: -0.2 + 0.05 * wave(t, 0.8), burn: 1.15, gazeX: [-0.45, 0.1, 0.5, -0.1][Math.floor(t / 0.9) % 4], gazeY: [-0.35, 0.25, -0.1, -0.45][Math.floor(t / 0.9) % 4], provoke: 0.12, track: 0.1, wander: 0, y: breathe(t) }),
      "work-2": (t) => ({ rings: 2, pupil: -0.35 + 0.08 * wave(t, 1), burn: 1.4, iris: 0.03, gazeX: 0.3 * wave(t, 0.23), gazeY: -0.2, track: 0.1, wander: 0.1 }),
      "work-3": (t) => ({ rings: 3, pupil: -0.5 + 0.18 * beat(t, 0.6), burn: 2.1 + 0.3 * beat(t, 0.6), size: 0.92, iris: -0.1, roll: 1.6, yaw: 0.3 * wave(t, 0.4), pitch: 0.24 * wave(t, 0.4, 0.25), track: 0, wander: 0.1 }),
      // Small ones of its own kind go round it, before and behind.
      juggle: (t) => ({ brood: 2, size: 0.72, tilt: 6 * wave(t, 0.18), pupil: -0.15, iris: 0.12, track: 0, wander: 0 }),
      "juggle-2": (t) => ({ brood: 4, size: 0.7, tilt: -8 + 5 * wave(t, 0.3), pupil: -0.55 + 0.15 * beat(t, 0.7), burn: 1.75, roll: 1.2, track: 0, wander: 0 }),

      // The glass is broken and the light behind it does not fit together any more.
      error: (t) => ({ crack: 1 + 0.12 * beat(t, 1.1), alarm: 0.6, burn: 0.8 + 0.7 * beat(t, 1.1), light: 0.72 + 0.4 * beat(t, 1.1, 7), tilt: 9, y: -0.04, pitch: -0.12, pupil: 0.15, track: 0.15, wander: 0 }),
      // Done: the lens shuts and the rings close on it one after the other, like a seal, and the light stands round it as a crown.
      attention: (t) => ({ iris: 1.02, rings: 3 * ease(t, 0.8), burn: 1.75 + 1.1 * beat(t, 1.6, 3), size: 0.85 + 0.06 * beat(t, 1.6), y: 0.04 + 0.08 * hump(t % 1.6, 0, 0.25, 1.1), yaw: 0.3 * wave(t, 0.3125), roll: 0.5, track: 0.2, wander: 0 }),
      // It needs you: the dark opens nearly to the rim, and the drum leans in.
      notification: (t) => ({ pupil: 0.7 + 0.8 * beat(t, 1.1), provoke: 0.6, burn: 1.35 + 1.5 * beat(t, 1.1, 3), size: 0.86 + 0.12 * beat(t, 1.1, 5), y: 0.08, iris: -0.12, near: 0.3, track: 0.9, wander: 0 }),
      // A beam goes round and takes the dust with it.
      sweep: (t) => { const a = t * 2 + 0.4 * Math.sin(t * 4); return { gazeX: Math.cos(a), gazeY: -Math.sin(a), flare: 1.5, burn: 0.75, pupil: -0.35, roll: -2, iris: -0.1, track: 0, wander: 0 }; },
      // It lies level, like a dish, and holds a fire up.
      carry: (t) => ({ pitch: 0.8 + 0.03 * wave(t, 0.7), y: -0.2 + 0.02 * wave(t, 1.3), gazeY: 0.6, flare: 1, burn: 2.3, pupil: -0.1, tilt: 2.5 * wave(t, 0.4), track: 0.05, wander: 0.1 }),

      // The dark opens as wide as it goes, the drum leans back, and the blades come halfway down.
      yawn: (t) => ({ pupil: 1 * hump(t, 0.2, 1.4, 2.4), slit: -0.55 * hump(t, 0, 0.9, 2.6), pitch: 0.6 * hump(t, 0.2, 1.3, 2.6), burn: 0.45, iris: -0.12 * hump(t, 0, 0.5, 1.6) + 0.5 * ease(Math.max(0, t - 2), 0.8), light: 1 - 0.3 * ease(t, 2.8), y: 0.05 * hump(t, 0.2, 1.4, 2.6), track: 0, wander: 0 }),
      doze: (t) => ({ slit: -0.85, iris: 0.42 + 0.14 * wave(t, 0.1), pupil: 0.25, light: 0.6 + 0.08 * wave(t, 0.1), burn: 0.6, tilt: 7 * smooth(0.6, 3.6, t % 5) * (1 - smooth(4.3, 4.7, t % 5)), pitch: -0.55 * smooth(0, 3.4, t % 5) * (1 - smooth(4.3, 4.7, t % 5)), y: -0.05, rate: 0.6, track: 0.1, wander: 0 }),
      collapse: (t) => ({ iris: 1.02 * ease(t, 0.5), moon: ease(Math.max(0, t - 0.4), 0.3), pitch: 1.12 * ease(t, 0.9), y: -0.5 * ease(t, 1), burn: 0.3, size: 1 - 0.06 * ease(t, 1), light: 0.8 - 0.35 * ease(t, 1.2), roll: 2.5 * (1 - ease(t, 1)), tilt: t < 0.4 ? 0 : 12 * Math.exp(-3.6 * (t - 0.4)) * Math.sin((t - 0.4) * 15), track: 0, wander: 0 }),
      sleep: (t) => ({ pitch: 1.12, y: -0.5, size: 0.94, moon: 1, iris: 0.2, light: 0.6 + 0.22 * wave(t, 0.09), burn: 0.4, rate: 0.6, track: 0, wander: 0 }),
      // Sunrise: it stands up, the shadow slides off, and the light is too much for it at first.
      wake: (t) => ({ pitch: 1.1 * (1 - ease(t, 0.8)), y: -0.48 * (1 - ease(t, 0.75)), moon: 1 - ease(t, 0.7), burn: 1 + 1.2 * hump(t, 0.35, 0.8, 1.6), pupil: -0.75 * hump(t, 0.5, 0.8, 1.6), light: 0.5 + 0.7 * ease(t, 0.7), track: 0.3, wander: 0 }),

      // Held: the dark is a point, and the drum swings after the hand.
      drag: (t, b) => ({ pupil: -0.78, yaw: clamp(-b.vx * 0.2, -0.8, 0.8), pitch: clamp(b.vy * 0.15, -0.5, 0.5) + 0.12, tilt: clamp(b.vx * 4, -22, 22), burn: 1.3, iris: -0.1, provoke: 0.3, track: 0, wander: 0, ground: 0 }),
      // Struck: knocked round by the blow, glass starred, and the dark goes straight to that side.
      "poke-left": (t) => ({ x: 0.26 * hump(t, 0, 0.12, 0.8), yaw: 1.75 * hump(t, 0, 0.14, 0.62) - 0.3 * hump(t, 0.5, 0.8, 1.45), crack: -0.5 * hump(t, 0, 0.05, 0.8), pupil: -0.6 * hump(t, 0, 0.15, 1.3), gazeX: -hump(t, 0, 0.1, 1.5), provoke: 0.4 * hump(t, 0, 0.1, 1.4), flare: 0.8 * hump(t, 0, 0.3, 1.5), track: 0, wander: 0 }),
      "poke-right": (t) => ({ x: -0.26 * hump(t, 0, 0.12, 0.8), yaw: -1.75 * hump(t, 0, 0.14, 0.62) + 0.3 * hump(t, 0.5, 0.8, 1.45), crack: 0.5 * hump(t, 0, 0.05, 0.8), pupil: -0.6 * hump(t, 0, 0.15, 1.3), gazeX: hump(t, 0, 0.1, 1.5), provoke: 0.4 * hump(t, 0, 0.1, 1.4), flare: 0.8 * hump(t, 0, 0.3, 1.5), track: 0, wander: 0 }),
      // A slit. It narrows its blades, and then everything behind it is on fire.
      annoyed: (t) => { const k = 1 - smooth(1.75, 2.2, t); const again = hump(t, 0.78, 0.95, 1.7); return { slit: ease(t, 0.12) * k, pupil: (0.7 - 0.75 * again) * k, burn: 1 + (1.1 * hump(t, 0, 0.25, 0.8) + 1.9 * again) * k, provoke: 0.7 * k, alarm: (0.2 + 0.3 * again) * k, size: 1 - 0.06 * k + 0.08 * again, y: 0.05 * k, x: 0.016 * wave(t, 11) * k * (0.4 + again), pitch: -0.2 * hump(t, 0.4, 0.75, 1), iris: 0.32 * hump(t, 0.4, 0.74, 0.92) - 0.1 * k, track: 1, wander: 0 }; },
      // It turns its back on you, and whips round.
      double: (t) => ({ yaw: 3.14 * hump(t, 0, 0.42, 1.25), y: 0.14 * hump(t, 0, 0.4, 1.1), burn: 1 + 1.4 * hump(t, 0.7, 1.05, 1.8), pupil: -0.7 * hump(t, 0.7, 1, 1.8), size: 1 - 0.05 * hump(t, 0, 0.4, 1.7), track: 0, wander: 0 }),

      walk: (t, b) => ({ roll: -b.vx * 1.05, yaw: b.facing * 0.05, gazeX: b.facing * 0.6, y: 0.02 * wave(b.travelled, 0.4), pupil: -0.1, flare: -1, iris: 0.05, track: 0, wander: 0 }),
      run: (t, b) => ({ roll: -b.vx * 1.05, yaw: b.facing * 0.72, gazeX: b.facing, slit: 0.6, burn: 2.4, size: 0.92, x: b.facing * 0.1, track: 0, wander: 0 }),
      jump: (t, b) => { const up = clamp(0.45 * Math.cos(Math.min(t / 0.84, 1) * Math.PI) + b.vy * 0.25, -1, 1); return { pitch: 0.62 * up, gazeY: 0.7 * up, burn: 1.3 + 0.9 * Math.max(up, 0), pupil: 0.2 - 0.7 * up, tall: 1.03, flare: -0.8, track: 0, wander: 0, ground: 0 }; },
      fall: (t) => ({ pitch: -0.62, gazeY: -0.7, pupil: 1.1, burn: 0.9, iris: -0.1, tilt: 4 * wave(t, 2.3), track: 0, wander: 0, ground: 0 }),
      // The whole drum waves, side to side like a hand, and winks once with all nine blades.
      wave: (t) => { const k = ease(t, 0.2) * (1 - smooth(1.15, 1.6, t)); const swing = Math.sin(t * 2 * Math.PI * 1.45) * k; return { yaw: 1.4 * swing, x: 0.18 * swing, tilt: 17 * swing, y: 0.1 * k, burn: 1 + 0.8 * k, iris: smooth(1.5, 1.6, t) * (1 - smooth(1.8, 1.98, t)), pupil: 0.3 * k, track: 0.3, wander: 0 }; },
      perch: (t) => ({ yaw: -0.5 + 0.3 * wave(t, 0.11), pitch: -0.2 + 0.12 * wave(t, 0.17), moon: 0.58, gazeX: 0.3, gazeY: -0.5, y: -0.1 + breathe(t), burn: 0.85, track: 0.3, wander: 0.7 }),

      "mini-idle": (t) => ({ x: -0.34, size: 0.9, yaw: -0.3, gazeX: -0.6, y: breathe(t), pupil: 0.06 * wave(t, 0.1), track: 0.5, wander: 0.3, ground: 0 }),
      "mini-enter": (t) => ({ x: 0.6 - 0.94 * ease(t, 0.7), size: 0.9, roll: 5 * (1 - ease(t, 1)), gazeX: -0.8, iris: 0.5 * (1 - ease(t, 0.9)), track: 0, wander: 0, ground: 0 }),
      "mini-enter-sleep": (t) => ({ x: 0.6 - 0.84 * ease(t, 1.4), size: 0.86, roll: 1.8 * (1 - ease(t, 1.7)), iris: 0.2 + 0.8 * ease(t, 1.2), moon: ease(Math.max(0, t - 0.8), 0.4), light: 0.85 - 0.35 * ease(t, 1.6), burn: 0.6, gazeX: -0.3, track: 0, wander: 0, ground: 0 }),
      "mini-crabwalk": (t, b) => ({ x: -0.3, size: 0.88, roll: -b.vx * 1.15, yaw: -0.5, gazeX: -0.95, slit: 0.4, track: 0, wander: 0, ground: 0 }),
      "mini-peek": (t) => ({ x: -0.5 * ease(t, 0.4), size: 0.86, yaw: -0.62, gazeX: -0.8, pupil: 0.8, near: 0.6, tilt: -8, track: 0.5, wander: 0, ground: 0 }),
      "mini-working": (t) => ({ x: -0.42, size: 0.88, rings: 2, pupil: -0.35 + 0.08 * wave(t, 1), burn: 1.3, gazeX: -0.35, gazeY: -0.2, track: 0, wander: 0.1, ground: 0 }),
      "mini-alert": (t) => ({ x: -0.44 - 0.07 * beat(t, 0.8), size: 0.78 + 0.08 * beat(t, 0.8, 5), yaw: -0.25, pupil: 0.7 + 0.8 * beat(t, 0.8), burn: 1.35 + 1.4 * beat(t, 0.8, 3), iris: -0.12, provoke: 0.6, gazeX: -0.9, track: 0.3, wander: 0, ground: 0 }),
      "mini-happy": (t) => ({ x: -0.42, size: 0.82, iris: 1.02, rings: 3 * ease(t, 0.9), burn: 1.2 + 0.9 * beat(t, 1, 3), roll: 0.8, y: 0.06 * Math.abs(wave(t, 0.5)), gazeX: -0.3, track: 0, wander: 0, ground: 0 }),
      "mini-sleep": (t) => ({ x: -0.24, y: -0.12, size: 0.82, moon: 1, iris: 0.24, yaw: -0.25, light: 0.42 + 0.14 * wave(t, 0.09), burn: 0.4, rate: 0.6, track: 0, wander: 0, ground: 0 }),

      // All dark, held wide open, with one thin line that shivers with the sound. It turns one side to it, then the other.
      listen: (t) => { const s = smooth(1.5, 1.8, t % 5) - smooth(4, 4.3, t % 5); return { pupil: 1.25 + 0.1 * wave(t, 0.4), burn: 0.35, near: 0.5, iris: -0.12, voice: 0.13 + 0.12 * wave(t, 0.8), yaw: -0.62 + 1.24 * s, tilt: -9 + 18 * s, track: 0.6, wander: 0 }; },
      speak: (t) => ({ speak: 1, burn: 0.35, pupil: 0.15, track: 0.8, wander: 0.2 }),
      read: (t) => ({ scan: 0.78 - 1.56 * smooth(0, 2.6, t % 3), burn: 0.45, pupil: -0.45, light: 0.95, gazeY: 0.4 - 0.8 * smooth(0, 2.6, t % 3), iris: -0.08, track: 0, wander: 0 }),
      // The dark goes deep: circle behind circle, back to what it saw before.
      remember: (t) => ({ think: 0.4, rings: -1, pupil: 1.15 + 0.12 * wave(t, 0.12), gazeX: -0.5, gazeY: 0.5, burn: 0.7, light: 0.85, roll: -0.35, iris: 0.05, track: 0, wander: 0.1 }),
      // It sees two of you.
      confused: (t) => ({ twin: 0.27 + 0.08 * wave(t, 0.5), pupil: -0.35 + 0.15 * wave(t, 0.8), tilt: 12 * wave(t, 0.27), burn: 0.8, iris: 0.05, yaw: 0.2 * wave(t, 0.37), track: 0.2, wander: 0 }),
    },
  };

  root.NyxPresences[def.id] = def;
  if (typeof module !== "undefined" && module.exports) module.exports = def;
})(typeof globalThis !== "undefined" ? globalThis : null);
