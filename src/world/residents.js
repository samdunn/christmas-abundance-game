// The residents: people in pajamas, blasted out of bed by unstoppable Christmas. Always completely fine, just stunned.
// One InstancedMesh per character (GPU-skinned from a small bone texture, one row per living person), shared prop meshes,
// springs on every joint, all acting procedural. createResidents(ctx) -> { update(dt), spotlight(house), spawn(...), people }
// Quality 2: modelled near and far versions, full props, all cast shadows. Quality 1: far version up close, light version further out, shadows within 35 m.
// Quality 0 (phones): light versions only, within 60 m, at most five kinds at once, all props in one mesh, simple gift boxes, soft blobs instead of shadows: 8 draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pacer } from '../core/warm.js';

const V3 = THREE.Vector3, PI = Math.PI, { abs, sin, cos, min, max, sqrt, exp } = Math;
const BONES = ['root', 'hips', 'chest', 'head', 'uaL', 'faL', 'haL', 'uaR', 'faR', 'haR', 'thL', 'shL', 'ftL', 'thR', 'shR', 'ftR', 'eyeL', 'eyeR', 'lidL', 'lidR',
  'browL', 'browR', 'mT', 'mB', 'mL', 'mR', 'hair', 'hairB', 'hem', 'tail', 'pet', 'acc'];
const PARENT = { hips: 'root', chest: 'hips', head: 'chest', uaL: 'chest', faL: 'uaL', haL: 'faL', uaR: 'chest', faR: 'uaR', haR: 'faR', thL: 'hips', shL: 'thL', ftL: 'shL', thR: 'hips', shR: 'thR', ftR: 'shR',
  eyeL: 'head', eyeR: 'head', lidL: 'head', lidR: 'head', browL: 'head', browR: 'head', mT: 'head', mB: 'head', mL: 'head', mR: 'head', hair: 'head', hairB: 'head', hem: 'hips', tail: 'head', pet: 'chest', acc: 'head' };
const B = {}; BONES.forEach((n, i) => B[n] = i);
const NB = 32, SW = NB * 3 + 8, S0 = NB * 3;
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t;
const wrap = (a) => { a = (a + PI) % (2 * PI); return a < 0 ? a + PI : a - PI; };

// ------------------------------------------------------------------ pose channels, each one a damped spring
const CH = {}; const FREQ = [], DAMP = [], REST = []; let NC = 0;
const chan = (names, w, z, rest = 0) => names.split(' ').forEach((n) => { CH[n] = NC++; FREQ.push(w); DAMP.push(z); REST.push(rest); });
chan('y x z', 15, .5); chan('px py pz', 13, .45); chan('cx cy cz', 13, .38); chan('hx hy hz', 13, .42);
chan('Le La Lt Lb', 12, .34); chan('Re Ra Rt Rb', 12, .34); chan('Lw Lv Rw Rv', 15, .3);
chan('Lx Lz Lk Lf Rx Rz Rk Rf', 14, .5);
chan('mo mw ms mk', 24, .62); chan('lL lR', 46, .9); chan('bL bR ba', 20, .45); chan('ex ey', 34, .85); chan('pu', 26, .5, 1);
chan('sq', 21, .2, 1); chan('hmx hmz', 9, .22); chan('tx tz', 7.5, .16); chan('rx rz', 12, .24); chan('gx gz', 10, .3);
const BASE = { Le: .16, La: 1.2, Lt: .1, Lb: .28, Re: .16, Ra: 1.2, Rt: .1, Rb: .28, Lz: .05, Rz: .05, pu: 1, sq: 1, lL: .12, lR: .12, mw: .1 };
const P = {
  stand: {},
  flail: { Le: 2.3, La: 1.1, Lt: .8, Lb: .5, Re: 2.3, Ra: 1.1, Rt: .8, Rb: .5, mo: 1, mw: .1, lL: -.2, lR: -.2, bL: 1, bR: 1, pu: .5 },
  halfUp: { Le: 1.35, La: 1.15, Lt: 1.1, Lb: 1.45, Re: 1.35, Ra: 1.15, Rt: 1.1, Rb: 1.45, mo: .42, mw: -.35, lL: -.25, lR: -.25, bL: 1, bR: 1, pu: .42, hx: -.05 },
  handsOnHead: { Le: 2.45, La: 1.45, Lt: 1.55, Lb: 1.75, Re: 2.45, Ra: 1.45, Rt: 1.55, Rb: 1.75, mo: 1, mw: -.05, lL: -.25, lR: -.25, bL: 1.1, bR: 1.1, pu: .5, hx: -.35, cx: -.1 },
  cheeks: { Le: 1.15, La: .75, Lt: -.05, Lb: 2.35, Re: 1.15, Ra: .75, Rt: -.05, Rb: 2.35, mo: .95, mw: -.1, lL: -.2, lR: -.2, bL: 1, bR: 1, pu: .55, hx: -.28 },
  joy: { Le: 2.75, La: 1.0, Lt: .8, Lb: .25, Re: 2.75, Ra: 1.0, Rt: .8, Rb: .25, mo: .95, mw: .55, ms: 1, lL: 0, lR: 0, bL: .8, bR: .8, pu: 1.1, hx: -.25 },
  stiff: { Le: .10, La: 1.4, Lb: .10, Re: .10, Ra: 1.4, Rb: .10, mo: 0, mw: -.35, ms: -.35, lL: -.18, lR: -.18, bL: .9, bR: .9, pu: .40 },
  mug: { Re: .75, Ra: .35, Rt: -.35, Rb: 1.35 },
  toast: { Re: 1.75, Ra: .5, Rt: .1, Rb: .75, ms: .8, mw: .3, bL: .4, bR: .7 },
  brush: { Re: .95, Ra: .4, Rt: -.75, Rb: 2.1 },
  shield: { Re: 1.95, Ra: .55, Rt: -.75, Rb: 1.55, Le: .9, La: .8, Lt: .5, Lb: 1.1, cx: -.22, px: -.1, hx: .12, lL: .62, lR: .55, bL: -.3, bR: -.3, ba: .5, mo: .3, mw: .5, ms: -.5, pu: .7 },
  sing: { Le: .85, La: .15, Lt: -.45, Lb: 1.35, Re: .85, Ra: .15, Rt: -.45, Rb: 1.35, bL: .6, bR: .6, ms: .4, hx: -.08 },
  smug: { ms: .95, mk: .8, mw: .35, lL: .48, lR: .48, bL: .5, bR: -.25, pu: .9 },
  sit: { y: -1, Lx: 1.45, Rx: 1.45, Lz: .22, Rz: .22, Lk: .25, Rk: .15, Le: .5, La: 1.6, Lt: .2, Lb: .2, Re: .5, Ra: 1.6, Rt: .2, Rb: .2 },
};
Object.assign(P, {
  hug: { Le: .7, La: .2, Lt: -.8, Lb: 1.35, Re: .7, Ra: .2, Rt: -.8, Rb: 1.35 }, scroll: { Re: .8, Ra: .3, Rt: -.4, Rb: 1.6, hx: .35, ey: -.2, lL: .35, lR: .35 }, brolly: { Le: .95, La: .5, Lt: .1, Lb: 1.6 }, sip: { Re: 1.25, Ra: .3, Rt: -.7, Rb: 2.1, hx: -.2, mo: .1 },
  dazed: { mo: .15, mw: -.4, lL: -.2, lR: -.2, bL: .9, bR: .9, pu: .5 }, dig: { La: .25, Lt: -.25, Lb: .22, Ra: .5, Rt: -.55 }, climb: { Le: 2.4, La: .35, Lt: 0, Re: 2.2, Ra: .5, Rt: 0, hx: -.45, Lx: .15, Rx: .75, Rk: .9, Lk: .1, ms: .35 },
});
for (const k in P) { const o = P[k], n = Object.keys(o); P[k] = { all: Float32Array.from(Object.keys(CH), (c) => o[c] ?? BASE[c] ?? 0), i: Uint8Array.from(n, (c) => CH[c]), v: Float32Array.from(n, (c) => o[c]) }; } // pose() copies all, add() only what the pose names
const SKINS = ['#e8ac86', '#f0bc9c', '#c98a62', '#a9673f', '#7f4a2d', '#f3c7a6', '#5f3722'];
const HAIRS = ['#4b2c1c', '#1d1a26', '#a5512a', '#c9822e', '#7a3517', '#2a1a17', '#6b6675'];
// the locals of moon.js (place.folk 'aliens'): the same family and the same acts, with another head: no hair, feelers with a tiny hat, big eyes, sometimes one or three
const ALIEN = ['#35c4b4', '#a9d63c', '#a184f2', '#2fb0a8', '#8fcf52', '#c07ae8'];
// pattern ids: 0 plain 1 stripes 2 dots 3 plaid 4 stars 5 hoops 6 scales 7 flowers 8 snowflakes
const LOOKS = {
  dad: [[1, '#f6efe2', '#d8313a', '#f6efe2'], [1, '#3f63b5', '#f2efe6', '#3f63b5'], [1, '#ffd98a', '#c8402f', '#fff1cf'], [3, '#d8313a', '#1d6b52', '#fff0dc']],
  mum: [[2, '#29b8b0', '#eafff8', '#ffe1ee'], [7, '#c45bd0', '#ffe9a8', '#fff2f7'], [2, '#ff6f91', '#fff4f0', '#fff6e8']],
  grandpa: [[1, '#ffe7a3', '#3f7fd0', '#ffffff'], [1, '#bfe3ff', '#d8405a', '#ffffff'], [3, '#e0483e', '#25406f', '#ffffff']],
  grandma: [[7, '#8d5fc0', '#ffd9f0', '#f7e9ff'], [7, '#2f9e7a', '#fff0b8', '#f2fff4'], [2, '#e2598b', '#ffe6d8', '#fff4f4']],
  burly: [[0, '#ff7fb2', '#ff5f9c', '#ffe8f2'], [2, '#ff8fbd', '#ffe3ef', '#fff4f8']],
  teen: [[3, '#d8313a', '#20283f', '#2f3a5c'], [3, '#2f9e7a', '#153a3a', '#ffb02e'], [5, '#5b46b8', '#e7dcff', '#e2453c']],
  kid: [[6, '#4fc24a', '#2f8f3f', '#ffd23f'], [6, '#ff7a3d', '#cf4a1d', '#3fd0c0'], [6, '#4aa8f0', '#2a6fc4', '#ff7ac0']],
  girl: [[4, '#ff5f9c', '#ffe066', '#ffe066'], [8, '#3f63d5', '#eaf4ff', '#eaf4ff'], [4, '#ffb02e', '#d8313a', '#d8313a']],
  dog: [[0, '#ffffff', '#ffffff', '#ffffff']],
};
const SIZE = { dad: 1, mum: 1, grandpa: 1.02, grandma: 1.02, burly: 1, teen: 1, kid: 1.06, girl: 1.06, dog: 1.08 };
const VOICE = { dad: .9, burly: .7, kid: 1.5, girl: 1.6 };

// ------------------------------------------------------------------ shaders
const SKIN_PARS = /* glsl */`
attribute vec4 aBone; attribute vec4 aPat; attribute vec4 aCol; attribute float aRow; uniform highp sampler2D uB;
mat4 boneAt(int b, int r){ vec4 p=texelFetch(uB,ivec2(b*3,r),0), q=texelFetch(uB,ivec2(b*3+1,r),0), s=texelFetch(uB,ivec2(b*3+2,r),0);
  return mat4(p.x,q.x,s.x,0., p.y,q.y,s.y,0., p.z,q.z,s.z,0., p.w,q.w,s.w,1.); }
mat4 skinMat(){ int r=int(aRow+.5); float w=aBone.z/255.; mat4 m=boneAt(int(aBone.x+.5),r); return w>.004 ? m*(1.-w)+boneAt(int(aBone.y+.5),r)*w : m; }
`;
const FRAG_PARS = /* glsl */`
varying vec4 vPat; varying vec4 vCol; varying vec3 vRest; varying vec3 vWN; varying vec3 vWP; flat varying int vRow; flat varying int vMat; uniform highp sampler2D uB; uniform float uT;
float h31(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float vn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float band(float x,float e,float w){ return smoothstep(e-w,e+w,x); }
float pattern(int id, vec2 q, vec2 w){
  float fw=max(w.x,w.y); float fade=clamp((fw-.35)*2.2,0.,1.); float r=0., avg=.5; vec2 g=fract(q)-.5; vec2 c=floor(q);
  if(id==1){ r=1.-band(abs(g.x),.25,w.x); }
  else if(id==5){ r=1.-band(abs(g.y),.25,w.y); }
  else if(id==2){ vec2 o=vec2(mod(c.y,2.)*.5,0.); vec2 k=fract(q+o)-.5; r=1.-band(length(k),.24,fw); avg=.18; }
  else if(id==3){ float a=1.-band(abs(g.x),.24,w.x), b=1.-band(abs(g.y),.24,w.y); r=a*.5+b*.5; float l=(1.-band(abs(abs(g.x)-.40),.025,w.x))+(1.-band(abs(abs(g.y)-.40),.025,w.y)); r=clamp(r+l*.35,0.,1.); }
  else if(id==4||id==8||id==7){ vec2 o=vec2(mod(c.y,2.)*.5,0.); vec2 k=fract(q+o)-.5; float a=atan(k.y,k.x)+h31(vec3(floor(q+o),1.))*6.28, l=length(k); avg=.2;
    if(id==4) r=1.-band(l,.19+.11*cos(a*5.),fw); else if(id==8) r=1.-band(l*(1.+.55*step(.5,abs(cos(a*3.)))*1.2-.35),.24,fw); else { r=1.-band(l,.20+.07*cos(a*5.),fw); r-=.75*(1.-band(l,.075,fw)); } }
  else if(id==6){ vec2 o=vec2(mod(c.y,2.)*.5,0.); vec2 k=vec2(fract(q.x+o.x)-.5,fract(q.y)-1.); float l=length(k*vec2(1.,.8)); r=band(l,.60,fw)*.9+.25*(1.-band(abs(l-.56),.05,fw)); avg=.3; }
  return mix(r,avg,fade);
}
`;
const FRAG_COL = /* glsl */`
vec4 s0=texelFetch(uB,ivec2(${S0},vRow),0), s1=texelFetch(uB,ivec2(${S0 + 1},vRow),0), s2=texelFetch(uB,ivec2(${S0 + 2},vRow),0), s3=texelFetch(uB,ivec2(${S0 + 3},vRow),0), s4=texelFetch(uB,ivec2(${S0 + 4},vRow),0), s5=texelFetch(uB,ivec2(${S0 + 5},vRow),0), s6=texelFetch(uB,ivec2(${S0 + 6},vRow),0);
vec3 shade=vCol.rgb*vCol.rgb*1.56; vec3 alb=vec3(1.); float rough=.86; vec3 emi=vec3(0.); float soot=s0.x; float isEye=0.; float n1=vn(vRest*7.+s0.w*13.), n2=vn(vRest*23.+s0.w*7.); float brush=vn(vRest*vec3(16.,5.,16.)+3.);
if(vMat==0&&s4.a>.01&&vRest.y>s4.a){ alb=s3.rgb; shade=vec3(dot(shade,vec3(.35,.5,.15))*1.45); rough=.62; } // a face with painted cream, on somebody who is not pink
if(vMat==1){ alb=s3.rgb; rough=.62; }
else if(vMat==2){ alb=s4.rgb*(.78+.44*vn(vRest*vec3(46.,9.,46.))); rough=.7; }
else if(vMat==3){ float N=vPat.w; vec2 q=vec2(atan(vPat.x,vPat.y)/6.2831853*N, vPat.z); vec2 w=vec2(length(fwidth(vPat.xy))*N/6.2831853, fwidth(vPat.z))*.75+.012; float k=pattern(int(s1.a+.5),q,w); alb=mix(s1.rgb,s2.rgb,k)*(.93+.14*brush); rough=.9; }
else if(vMat==4){ alb=s5.rgb*(.95+.1*brush); rough=.88; }
else if(vMat==7){ alb=s5.rgb*(.86+.24*n2); rough=1.; }
else if(vMat==5){ vec3 d=normalize(vPat.xyz); float a=acos(clamp(d.z,-1.,1.)); float w=max(fwidth(a),.004); isEye=1.; float pr=.30*s2.a, ir=.47*(.55+.45*s2.a); vec3 irisC=mix(vec3(.10,.045,.02),vec3(.05,.16,.30),step(.55,fract(s0.w*7.3))); if(vPat.w<.06) irisC=vec3(.25,.42,.05);
  vec3 iris=irisC*(1.+1.6*smoothstep(ir*.35,ir,a)*step(d.y,.05)+.5*(vn(vec3(atan(d.y,d.x)*5.,a*3.,1.))-.5)); iris=mix(iris,irisC*.25,smoothstep(ir*.86,ir,a));
  alb=mix(iris,vec3(.93,.91,.88),smoothstep(ir-w,ir+w,a)); alb=mix(vec3(.008),alb,smoothstep(pr-w,pr+w,a)); rough=.18; float wht=smoothstep(ir-w,ir+w,a); emi+=alb*wht*(.10+.42*soot); float hl=1.-smoothstep(.10-w,.10+w,length(d.xy-vec2(-.15,.19))); hl+=.7*(1.-smoothstep(.045-w,.045+w,length(d.xy-vec2(.14,-.13)))); emi+=vec3(.9)*min(hl,1.); }
else if(vMat==6){ vec2 m=vPat.xy; float r=length(m); float w=fwidth(r)+.01; vec3 lip=s3.rgb*vec3(.78,.45,.42); vec3 inn=mix(vec3(.055,.008,.012),vec3(.16,.02,.03),smoothstep(-.1,-.9,m.y));
  float tg=1.-smoothstep(.46,.46+w*2.,length((m-vec2(0.,-.72))*vec2(.8,1.))); inn=mix(inn,vec3(.62,.12,.14)*(.7+.5*m.y+.5),tg); float op=smoothstep(.10,.32,s3.a); float te=smoothstep(.40,.40+w*1.5,m.y+.10*m.x*m.x)*op; inn=mix(inn,vec3(.88,.85,.78),te); inn=mix(s3.rgb*vec3(.20,.09,.08),inn,op);
  alb=mix(inn,lip,smoothstep(.86-w,.86+w,r)); alb=mix(alb,s3.rgb*.92,smoothstep(1.06,1.30,r)); rough=.45; shade=vec3(mix(.95,.86,smoothstep(.86,1.2,r))); }
alb*=shade;
float nn=n1*.62+n2*.38; float cover=soot*smoothstep(.10,.62,nn+soot*.34); if(vMat==5) cover=0.; if(vMat==1) cover=soot*smoothstep(.40,.64,nn+.17*soot); if(vMat==1||vMat==0) cover*=1.-vCol.a; if(vMat==6) cover*=step(.9,length(vPat.xy))*.3;
cover*=.93; alb=mix(alb,vec3(.034,.035,.040)+alb*.07,cover); rough=mix(rough,.97,cover);
float tear=vCol.a*soot*1.25-n1*.55-n2*.45; if(vMat==3||vMat==4||vMat==7){ if(tear>.18) discard; emi+=vec3(4.2,.95,.10)*smoothstep(.05,.17,tear)*s0.z*(.6+.4*sin(uT*9.+n2*20.)); }
if(isEye<.5){ emi+=vec3(3.0,.62,.07)*s0.z*s0.z*smoothstep(.76,.86,n2)*smoothstep(.50,.72,n1)*soot; float sn=s5.a*smoothstep(.35,.75,vWN.y+n2*.35-.12); alb=mix(alb,vec3(.86,.91,1.),sn);
  if(s0.y>.01){ vec3 gp=vRest*62.; vec3 gi=floor(gp); float g=h31(gi+s0.w); float tw=.5+.5*sin(uT*(5.+9.*fract(g*17.))+g*80.); float on=step(1.-(vMat==1||vMat==6?.035:.13)*s0.y,g)*(1.-smoothstep(.16,.36,length(fract(gp)-.5))); vec3 gc=fract(g*91.)<.62?vec3(1.,.70,.22):(fract(g*37.)<.5?vec3(1.,.25,.35):vec3(.25,.9,.8)); emi+=gc*on*(.35+4.5*pow(tw,6.)); alb=mix(alb,gc*.8,on*.8); } }
diffuseColor.rgb=alb;
`;
const FRAG_EMI = /* glsl */`
#include <emissivemap_fragment>
{ vec3 wn=vWN/max(length(vWN),1e-4); float w1=max(0.,dot(wn,normalize(s6.xyz+vec3(0.,.0001,0.)))); emi+=alb*vec3(1.6,.80,.28)*s6.w*(.25+w1*1.35);
  vec3 vd=normalize(cameraPosition-vWP); float fr=pow(max(0.,1.-abs(dot(wn,vd))),2.6); emi+=(alb*.7+.05)*vec3(.34,.50,1.0)*fr*(.55+.45*wn.y)*.85; emi+=alb*(vMat==1||vMat==6?vec3(.20,.15,.13):vec3(.09,.10,.14)); totalEmissiveRadiance+=emi; }
`;

function skinMaterial(tex, uT) {
  const m = new THREE.MeshStandardMaterial({ roughness: .85, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uB = { value: tex }; s.uniforms.uT = uT;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + SKIN_PARS + 'varying vec4 vPat; varying vec4 vCol; varying vec3 vRest; varying vec3 vWN; varying vec3 vWP; flat varying int vRow; flat varying int vMat;')
      .replace('#include <beginnormal_vertex>', `mat4 skM=skinMat(); mat3 sk3=mat3(skM); vec3 skL=max(vec3(dot(sk3[0],sk3[0]),dot(sk3[1],sk3[1]),dot(sk3[2],sk3[2])),vec3(1e-5)); vec3 objectNormal=sk3*(normal/skL);
        vPat=aPat; vCol=aCol; vRest=position; vRow=int(aRow+.5); vMat=int(aBone.w+.5); vWN=mat3(instanceMatrix)*objectNormal;`)
      .replace('#include <begin_vertex>', 'vec3 transformed=(skM*vec4(position,1.)).xyz; vWP=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_PARS).replace('#include <color_fragment>', FRAG_COL)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rough;').replace('#include <emissivemap_fragment>', FRAG_EMI);
  };
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  d.onBeforeCompile = (s) => { s.uniforms.uB = { value: tex }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + SKIN_PARS).replace('#include <begin_vertex>', 'vec3 transformed=(skinMat()*vec4(position,1.)).xyz;'); };
  return [m, d];
}

// ------------------------------------------------------------------ props: small painted meshes, one InstancedMesh each
const tint = (g, hex, k = 1) => {
  g = g.index ? g.toNonIndexed() : g; for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal') g.deleteAttribute(a);
  const c = new THREE.Color(hex), n = g.attributes.normal, A = new Float32Array(n.count * 3); for (let i = 0; i < n.count; i++) { const u = (.72 + .34 * (n.getY(i) * .5 + .5)) * k; A[i * 3] = c.r * u * 1.02; A[i * 3 + 1] = c.g * u; A[i * 3 + 2] = c.b * (u * .92 + .06); }
  g.setAttribute('color', new THREE.BufferAttribute(A, 3)); return g;
};
const at = (g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { g.applyMatrix4(new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(1, 1, 1))); return g; };
const Cy = (a, b, h, n = 12, o = false) => new THREE.CylinderGeometry(a, b, h, n, 1, o), Sp = (r, a = 10, b = 7) => new THREE.SphereGeometry(r, a, b), Bx = (x, y, z) => new THREE.BoxGeometry(x, y, z), To = (R, r, a = 6, b = 14, arc = PI * 2) => new THREE.TorusGeometry(R, r, a, b, arc);
function bowGeo(c1 = '#d8232a', c2 = '#a5141f') {
  const g = []; for (const k of [1, -1]) { const t = To(.115, .042, 5, 9); t.scale(1, .72, 1.5); g.push(tint(at(t, .125 * k, .05, 0, 0, 0, .28 * k), c1)); g.push(tint(at(new THREE.ConeGeometry(.07, .22, 4), .10 * k, -.09, .03, .1, .6, 2.72 * -k + PI), c2)); }
  g.push(tint(at(Sp(.062, 8, 6), 0, .02, .03), c1, 1.1)); return mergeGeometries(g);
}
// little horns, and a tail with a point like a spade: the locals of hell.js wear them over their pajamas
function devil(n, m, tail) {
  const tube = (P, r, a) => { const g = new THREE.CylinderGeometry(1, 1, 1, n, m, true), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getY(i) + .5, [x, y, z] = P(t), w = r(t); p.setXYZ(i, x + p.getX(i) * w, y + (a ? p.getZ(i) * w : 0), z + (a ? 0 : p.getZ(i) * w)); } g.computeVertexNormals(); return g; };
  if (!tail) return mergeGeometries([1, -1].map((k) => tint(tube((t) => [k * (.13 + .10 * sin(t * 2.2)), .19 * t - .03, 0], (t) => .047 * (1 - t) + .004), '#ff4a34', 1.15)));
  return mergeGeometries([tint(tube((t) => [.10 * sin(t * 5.2), -.10 + .16 * t + .42 * t * t - .22 * sin(t * PI), -.12 - .50 * sin(t * 1.9)], (t) => .030 - .010 * t, 1), '#f04030', 1.1), tint(at(new THREE.OctahedronGeometry(.10, 0).scale(1, 1.25, .45), .10 * sin(5.2), .56, -.12 - .50 * sin(1.9)), '#ff4a34', 1.15)]);
}
// and upstairs (heaven.js): a halo that keeps up, and two wings that would not lift a cat
function angel(n, m, wings) {
  if (!wings) return tint(at(To(.17, .026, m, n), 0, .20, 0, PI / 2 + .16), '#ffcf4a', 1.7);
  return mergeGeometries([1, -1].flatMap((k) => Array.from({ length: m }, (_, i) => { const t = i / (m - 1), L = .40 - .16 * t, a = .35 + 1.25 * t, g = m > 3 ? Sp(.5, n, max(3, n >> 1)) : new THREE.OctahedronGeometry(.5, 0); g.scale(.17, L, .06); g.translate(0, L * .42, 0); return tint(at(g, k * .05, .02 - .05 * t, -.01 * i, 0, 0, -k * a), i & 1 ? '#ffe6d2' : '#ffffff', 1.12); })));
}
// the staff of elfvillage.js (place.folk 'elves'): ears, a cap that has given up, a tool belt, and for the ones on strike a board on a stick
function staff(n, m, what) {
  if (what === 'ears') return mergeGeometries([1, -1].flatMap((k) => { const c = new THREE.ConeGeometry(.15, .62, n, 1, true); c.scale(1, 1, .5); const d = new THREE.ConeGeometry(.085, .42, max(3, n - 1), 1, true); d.scale(1, 1, .4); return [tint(at(c, k * .70, .10, -.02, 0, 0, -k * 1.12), '#ffffff'), ...(n > 3 ? [tint(at(d, k * .64, .085, .05, 0, 0, -k * 1.12), '#e8a090')] : [])]; }));
  if (what === 'cap') { const g = new THREE.CylinderGeometry(1, 1, 1, n, m, true), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getY(i) + .5, r = .52 * Math.pow(1 - t, .85) + .02; p.setXYZ(i, p.getX(i) * r + .46 * t * t, .06 + .86 * t - .42 * t * t * t, p.getZ(i) * r - .16 * t); } g.computeVertexNormals(); return mergeGeometries([tint(g, '#ffffff'), tint(at(Cy(.57, .59, .17, n + 2, true), 0, .06, 0), '#ffffff', 1.5), tint(at(new THREE.OctahedronGeometry(.12, 0), .50, .48, -.17), '#ffffff', 1.7)]); }
  if (what === 'belt') return mergeGeometries([tint(Cy(.30, .31, .085, n + 2, true).scale(1, 1, .82), '#8a4e26'), tint(at(Bx(.10, .09, .04), 0, 0, .255), '#f2c04a', 1.3), ...[1, -1].map((k) => tint(at(Bx(.13, .17, .11), k * .24, -.07, .13, 0, k * .7), '#b06a32')), ...(n > 4 ? [tint(at(Bx(.03, .24, .03), .27, .02, .17, 0, 0, .1), '#e8b878'), tint(at(Bx(.15, .06, .06), .262, .15, .17, 0, .7, .1), '#c8d0d8', 1.2), tint(at(Bx(.04, .20, .02), -.25, .05, .17), '#f7c52e', 1.2)] : [])]);
  return mergeGeometries([tint(at(Bx(.045, 1.5, .045), 0, .30, 0), '#c08a50'), tint(at(Bx(.92, .56, .035), 0, 1.10, .035), '#fbeed0', 1.15), ...(n > 4 ? [[-.24, .13, .30], [.15, .13, .36], [-.10, -.10, .56], [.29, -.10, .14]] : [[0, .13, .66], [-.06, -.10, .56]]).map(([x, y, w]) => tint(at(Bx(w, .13, .02), x, 1.10 + y, .058, 0, 0, (x > 0 ? 1 : -1) * .05), '#c4261f', 1.1))]);
}
// two feelers with a light at the end, and a hat for one of them
function feelers(n, m, hat) {
  if (hat) return mergeGeometries([tint(at(new THREE.ConeGeometry(.105, .24, n, 1, true), 0, .13, 0, 0, 0, -.12), '#e0242c', 1.15), tint(at(m > 3 ? new THREE.TorusGeometry(.10, .038, 5, n) : Cy(.13, .13, .07, n, true), 0, .02, 0, m > 3 ? PI / 2 : 0), '#ffffff', 1.1), tint(at(m > 3 ? Sp(.052, 7, 5) : new THREE.OctahedronGeometry(.06, 0), .03, .27, 0), '#ffffff', 1.2)]);
  return mergeGeometries([1, -1].flatMap((k) => { const g = Cy(.022, .034, 1, n, true), g2 = g.toNonIndexed(), p = g2.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getY(i) + .5; p.setXYZ(i, p.getX(i) + k * (.09 + .13 * t + .07 * t * t), -.04 + .36 * t, p.getZ(i) + .03 * sin(t * 3)); } g2.computeVertexNormals(); return [tint(g2, '#ffffff', .9), tint(at(m > 3 ? Sp(.062, 9, 6) : new THREE.OctahedronGeometry(.07, 0), k * .295, .355, 0), '#ffffff', 2.4)]; }));
}
// the third eye looks straight ahead and never blinks
const eye3 = (n) => mergeGeometries([tint(Sp(.125, n, max(3, n >> 1)), '#fbf8f0', 1.15), tint(at(new THREE.SphereGeometry(.127, n, 2, 0, PI * 2, 0, .60), 0, 0, 0, PI / 2), '#3f7fe0', 1.2), tint(at(new THREE.SphereGeometry(.129, n, 2, 0, PI * 2, 0, .36), 0, 0, 0, PI / 2), '#0a0612'), tint(at(new THREE.CircleGeometry(.021, max(5, n >> 1)), -.028, .034, .128), '#ffffff', 2)]);
function propGeos() {
  const G = {};
  G.mug = mergeGeometries([tint(Cy(.075, .068, .15, 14, true), '#e8433f'), tint(at(Cy(.066, .06, .14, 14, true).scale(-1, 1, 1), 0, .004, 0), '#8f1f22'), tint(at(new THREE.CircleGeometry(.066, 14), 0, .045, 0, -PI / 2), '#3a1c10'), tint(at(new THREE.CircleGeometry(.068, 14), 0, -.074, 0, PI / 2), '#a52a2a'), tint(at(To(.045, .015, 6, 10), .085, 0, 0), '#e8433f'), tint(at(To(.071, .009, 5, 14), 0, .075, 0, PI / 2), '#fff3e6')]);
  G.brush = mergeGeometries([tint(at(Bx(.022, .26, .028), 0, 0, 0), '#2fb8d8'), tint(at(Bx(.03, .075, .05), 0, .115, .032), '#ffffff'), tint(at(Sp(.034, 8, 6), 0, .125, .062), '#eafcff', 1.15)]);
  G.party = (() => { const c = new THREE.ConeGeometry(.125, .30, 16, 5, true); const g = tint(c, '#ffd23f'); const p = g.attributes.position, k = g.attributes.color, a = new THREE.Color('#ff3d8b'), b = new THREE.Color('#2fd0c0'); for (let i = 0; i < p.count; i += 3) { const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, th = Math.atan2(p.getZ(i), p.getX(i)); const s = Math.floor((y * 9 + th * .8) * 1.0) & 1; if (s) for (let j = 0; j < 3; j++) k.setXYZ(i + j, a.r, a.g, a.b); else if ((Math.floor(y * 9 + th * .8) & 3) === 0) for (let j = 0; j < 3; j++) k.setXYZ(i + j, b.r, b.g, b.b); } return mergeGeometries([at(g, 0, .15, 0), tint(at(Sp(.05, 8, 6), 0, .31, 0), '#ffffff'), tint(at(To(.125, .016, 5, 16), 0, .005, 0, PI / 2), '#ffffff')]); })();
  G.umbrella = (() => { const r = .34, n = 8, g = []; for (let i = 0; i < n; i++) { const c = new THREE.SphereGeometry(r, 3, 4, i / n * PI * 2, PI * 2 / n, 0, PI * .42); c.scale(1, .72, 1); g.push(tint(at(c, 0, .34, 0), i & 1 ? '#ffffff' : '#ff4fa0')); } g.push(tint(at(Cy(.009, .009, .62, 6), 0, .28, 0), '#c9962e'), tint(at(To(.035, .010, 5, 8, PI), -.035, -.03, 0, 0, 0, PI), '#c9962e'), tint(at(Sp(.02, 6, 5), 0, .60, 0), '#c9962e')); return mergeGeometries(g); })();
  G.bow = bowGeo(); G.tinsel = (() => { const g = []; for (let i = 0; i < 26; i++) { const a = i / 26 * PI * 2, c = ['#ffd36b', '#d8232a', '#ffd36b', '#2fae6a'][i & 3]; g.push(tint(at(new THREE.ConeGeometry(.035, .16, 3), cos(a) * .30, sin(i * 2.4) * .03, sin(a) * .29, i * 1.7, i * 2.3, a + (i & 1 ? .7 : 2.4)), c, 1.5)); } g.push(tint(at(To(.295, .032, 4, 20), 0, 0, 0, PI / 2), '#ffd36b', 1.2)); return mergeGeometries(g); })();
  G.book = mergeGeometries([tint(at(Bx(.24, .30, .018), .115, 0, 0, 0, -.32, 0), '#b3202a'), tint(at(Bx(.24, .30, .018), -.115, 0, 0, 0, .32, 0), '#b3202a'), tint(at(Bx(.21, .27, .02), .108, 0, -.014, 0, -.32, 0), '#fff4dc'), tint(at(Bx(.21, .27, .02), -.108, 0, -.014, 0, .32, 0), '#fff4dc')]);
  G.beanie = (() => { const d = new THREE.SphereGeometry(.31, 14, 7, 0, PI * 2, 0, PI * .5); d.scale(1, .92, 1); return mergeGeometries([tint(at(d, 0, .02, 0), '#ffffff'), tint(at(To(.292, .055, 6, 18), 0, .03, 0, PI / 2), '#e6e6e6'), tint(at(Sp(.09, 8, 6), 0, .34, 0), '#ffffff', 1.1)]); })();
  G.scarf = mergeGeometries([tint(at(To(.17, .062, 7, 16), 0, 0, 0, PI / 2 + .12), '#ffffff'), tint(at(Bx(.12, .40, .05), .10, -.20, .17, -.12, 0, .08), '#e8e8e8'), tint(at(Bx(.11, .30, .05), .02, -.16, .19, -.1, 0, -.1), '#ffffff')]);
  G.shovel = mergeGeometries([tint(at(Cy(.02, .02, 1.25, 7), 0, 0, 0), '#b07a45'), tint(at(To(.06, .018, 5, 10), 0, .66, 0), '#d8313a'), tint(at(Bx(.36, .40, .03), 0, -.76, .02, -.12), '#d8313a'), tint(at(Bx(.36, .05, .035), 0, -.95, .045, -.12), '#dfe6f2')]);
  G.ladder = (() => { const g = []; for (const k of [1, -1]) g.push(tint(at(Bx(.055, 3.4, .07), .25 * k, 1.7, 0), '#c99a5b')); for (let i = 0; i < 9; i++) g.push(tint(at(Cy(.022, .022, .5, 6), 0, .3 + i * .36, 0, 0, 0, PI / 2), '#e0b878')); return mergeGeometries(g); })();
  G.phone = mergeGeometries([tint(Bx(.09, .17, .016), '#15171f'), tint(at(Bx(.076, .15, .004), 0, 0, .009), '#7fd0ff', 1.6)]);
  G.clump = (() => { const s = new THREE.IcosahedronGeometry(.2, 1); s.scale(1.1, .7, 1); return tint(s, '#e6efff'); })();
  G.star = tint(new THREE.OctahedronGeometry(.055, 0), '#ffe066', 1.4);
  G.horns = devil(6, 3); G.tail = devil(6, 8, 1); G.nimbus = angel(18, 6); G.wings = angel(7, 5, 1); G.feelers = feelers(6, 4); G.tinyhat = feelers(12, 4, 1); G.eye3 = eye3(14); G.ears = staff(6, 1, 'ears'); G.elfcap = staff(10, 4, 'cap'); G.toolbelt = staff(10, 1, 'belt'); G.placard = staff(6, 1);
  return G;
}
function presentGeo() {
  const g = new THREE.BoxGeometry(1, 1, 1, 3, 3, 3), p = g.attributes.position; const k = (v) => abs(v) > .4 ? v : Math.sign(v) * .43;
  for (let i = 0; i < p.count; i++) { let x = k(p.getX(i)), y = k(p.getY(i)), z = k(p.getZ(i)); const e = (abs(x) > .45) + (abs(y) > .45) + (abs(z) > .45); if (e > 1) { const s = e === 3 ? .945 : .968; if (abs(x) > .45) x *= s; if (abs(y) > .45) y *= s; if (abs(z) > .45) z *= s; } p.setXYZ(i, x, y, z); }
  g.computeVertexNormals(); const n = g.attributes.normal; for (let i = 0; i < p.count; i++) { const v = new V3(p.getX(i), p.getY(i), p.getZ(i)); const m = new V3(n.getX(i), n.getY(i), n.getZ(i)); m.addScaledVector(v, (abs(v.x) > .44) + (abs(v.y) > .44) + (abs(v.z) > .44) > 1 ? 1.1 : 0).normalize(); n.setXYZ(i, m.x, m.y, m.z); }
  const box = tint(g, '#ffffff'); mark(box, 0);
  const loops = []; for (const s of [1, -1]) { const t = new THREE.TorusGeometry(.15, .055, 3, 7); t.scale(1, .8, 1.5); loops.push(mark(tint(at(t, .16 * s, .60, 0, 0, .5, .3 * s), '#ffffff'), 1)); } loops.push(mark(tint(at(Sp(.08, 5, 3), 0, .57, 0), '#ffffff'), 1)); return mergeGeometries([box, ...loops]);
}

const mark = (q, v) => { const a = new Float32Array(q.attributes.position.count).fill(v); q.setAttribute('aRib', new THREE.BufferAttribute(a, 1)); return q; };
function giftLite() { const g = [mark(tint(new THREE.BoxGeometry(1, 1, 1), '#ffffff'), 0)]; for (const k of [1, -1]) { const o = new THREE.OctahedronGeometry(.19, 0); o.scale(1.2, .8, .85); g.push(mark(tint(at(o, .18 * k, .60, 0, 0, .5, .35 * k), '#ffffff'), 1)); } return mergeGeometries(g); }
// the same props for small screens and mid distances: 8 to 66 triangles each, all poured into one mesh every frame
function propsLite() {
  const oct = (r, x = 1, y = 1, z = 1) => new THREE.OctahedronGeometry(r, 0).scale(x, y, z), G = {}, many = (n, f) => mergeGeometries(Array.from({ length: n }, (_, i) => f(i)));
  G.mug = mergeGeometries([tint(Cy(.078, .070, .16, 6), '#e8433f'), tint(at(Bx(.05, .08, .025), .10, 0, 0), '#e8433f')]); G.brush = mergeGeometries([tint(Bx(.026, .26, .03), '#2fb8d8'), tint(at(Bx(.04, .08, .07), 0, .115, .03), '#ffffff')]);
  G.party = mergeGeometries([tint(at(new THREE.ConeGeometry(.13, .30, 7, 1, true), 0, .15, 0), '#ff3d8b'), tint(at(oct(.06), 0, .31, 0), '#ffffff')]);
  G.umbrella = mergeGeometries([many(8, (i) => { const c = new THREE.SphereGeometry(.34, 1, 2, i / 8 * PI * 2, PI / 4, 0, PI * .42); c.scale(1, .72, 1); return tint(at(c, 0, .34, 0), i & 1 ? '#ffffff' : '#ff4fa0'); }), tint(at(Cy(.012, .012, .62, 3, true), 0, .28, 0), '#c9962e')]);
  G.bow = mergeGeometries([many(2, (i) => tint(at(oct(.13, 1.15, .8, .6), .13 * (i ? -1 : 1), .05, 0, 0, 0, .3 * (i ? -1 : 1)), '#d8232a')), tint(at(oct(.07), 0, .02, .04), '#a5141f')]);
  G.tinsel = many(8, (i) => tint(new THREE.TorusGeometry(.30, .06, 3, 1, PI / 4).rotateZ(i * PI / 4).rotateX(PI / 2), ['#ffd36b', '#d8232a', '#ffd36b', '#2fae6a'][i & 3], 1.3));
  G.book = mergeGeometries([1, -1].map((k) => tint(at(Bx(.24, .30, .02), .115 * k, 0, 0, 0, -.32 * k, 0), '#b3202a')).concat([1, -1].map((k) => tint(at(new THREE.PlaneGeometry(.21, .27), .108 * k, 0, -.016, 0, -.32 * k + PI, 0), '#fff4dc'))));
  G.beanie = mergeGeometries([tint(at(new THREE.SphereGeometry(.32, 8, 2, 0, PI * 2, 0, PI * .5), 0, .02, 0), '#ffffff'), tint(at(Cy(.34, .34, .11, 8, true), 0, .03, 0), '#e6e6e6'), tint(at(oct(.10), 0, .36, 0), '#ffffff', 1.1)]);
  G.scarf = mergeGeometries([tint(at(To(.17, .07, 3, 7), 0, 0, 0, PI / 2 + .12), '#ffffff'), tint(at(Bx(.12, .38, .05), .08, -.19, .18, -.12, 0, .06), '#e8e8e8')]);
  G.shovel = mergeGeometries([tint(Cy(.022, .022, 1.25, 3, true), '#b07a45'), tint(at(Bx(.13, .03, .03), 0, .66, 0), '#d8313a'), tint(at(Bx(.36, .42, .03), 0, -.76, .02, -.12), '#d8313a')]);
  G.ladder = mergeGeometries([many(2, (i) => tint(at(Bx(.055, 3.4, .07), i ? -.25 : .25, 1.7, 0), '#c99a5b')), many(7, (i) => tint(at(Cy(.026, .026, .5, 3, true), 0, .35 + i * .46, 0, 0, 0, PI / 2), '#e0b878'))]);
  G.phone = tint(Bx(.09, .17, .02), '#7fd0ff', 1.2); G.clump = tint(oct(.2, 1.1, .7, 1), '#e6efff'); G.star = tint(oct(.055), '#ffe066', 1.4); G.horns = devil(3, 2); G.tail = devil(3, 4, 1); G.nimbus = angel(8, 3); G.wings = angel(3, 3, 1); G.feelers = feelers(3, 2); G.tinyhat = feelers(5, 2, 1); G.eye3 = eye3(6); G.ears = staff(3, 1, 'ears'); G.elfcap = staff(5, 2, 'cap'); G.toolbelt = staff(4, 1, 'belt'); G.placard = staff(4, 1);
  for (const k in G) { const a = G[k].attributes; G[k] = { n: a.position.count, p: a.position.array, d: a.normal.array, c: a.color.array }; } return G;
}
// A light version over the very same vertices: only a new index list. Vertices that share a grid cell, a bone and a material fall together
// onto the one nearest to their middle (blown-up hair keeps its tips). Cells are finer on the head, so the face stays readable.
export async function lighten(pos, bone, idx, goal, neck, pace) {
  const n = pos.length / 3, to = new Uint16Array(n), sum = [], best = [], dist = [], cell = new Map(); let out = null;
  const pass = (c) => {
    cell.clear(); sum.length = 0;
    for (let i = 0; i < n; i++) { const m = bone[i * 4 + 3], b = bone[i * 4 + 2] > 127 ? bone[i * 4 + 1] : bone[i * 4], y = pos[i * 3 + 1]; const f = (m === 6 ? .5 : b === 27 ? 1.7 : b === 6 || b === 9 ? .62 : b === 18 || b === 19 ? .8 : y > neck ? .92 : b > 9 && b < 16 ? .95 : 1.12) * c;
      const k = m === 5 ? -1 - i : ((((((((pos[i * 3] / f + 32.5) | 0) << 6) | ((y / f + 2.5) | 0)) << 6) | ((pos[i * 3 + 2] / f + 32.5) | 0)) * 32 + b) * 8 + m); let q = cell.get(k); if (q === undefined) { q = sum.length / 4; cell.set(k, q); sum.push(0, 0, 0, 0); } to[i] = q; sum[q * 4] += pos[i * 3]; sum[q * 4 + 1] += y; sum[q * 4 + 2] += pos[i * 3 + 2]; sum[q * 4 + 3]++; }
    const N = sum.length / 4; for (let q = 0; q < N; q++) { best[q] = -1; dist[q] = 1e9; }
    for (let i = 0; i < n; i++) { const q = to[i], w = sum[q * 4 + 3], x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; const d = bone[i * 4] === 27 ? -(x * x + (y - neck - .3) ** 2 + z * z) : (x - sum[q * 4] / w) ** 2 + (y - sum[q * 4 + 1] / w) ** 2 + (z - sum[q * 4 + 2] / w) ** 2; if (d < dist[q]) { dist[q] = d; best[q] = i; } }
    const T = [], seen = new Set(); for (let t = 0; t < idx.length; t += 3) { const a = to[idx[t]], b = to[idx[t + 1]], c2 = to[idx[t + 2]]; if (a === b || b === c2 || a === c2) continue; const lo = Math.min(a, b, c2), hi = Math.max(a, b, c2), k = (lo * 4096 + (a + b + c2 - lo - hi)) * 4096 + hi; if (seen.has(k)) continue; seen.add(k); T.push(best[a], best[b], best[c2]); }
    return T;
  };
  let a = .06, b = .30; for (let i = 0; i < 6; i++) { if (pace.due) await pace.rest(); const c = (a + b) / 2, T = pass(c); if (T.length / 3 > goal) a = c; else { b = c; out = T; } }
  return new Uint16Array(out || pass(b));
}

const UPV = new V3(0, 1, 0), h1 = new V3(), h2 = new V3(), h3 = new V3(), q2 = new THREE.Quaternion();
// ------------------------------------------------------------------ 3x4 row-major matrices
const R = new Float64Array(9), ARG = new Float64Array(7); // ARG: angle, then scale and offset of the next bone. Numbers handed over this way cost no garbage
const rI = () => { R[0] = R[4] = R[8] = 1; R[1] = R[2] = R[3] = R[5] = R[6] = R[7] = 0; };
const rX = () => { const a = ARG[0]; if (!a) return; const c = cos(a), s = sin(a); for (let i = 0; i < 9; i += 3) { const b = R[i + 1], d = R[i + 2]; R[i + 1] = b * c + d * s; R[i + 2] = d * c - b * s; } };
const rY = () => { const a = ARG[0]; if (!a) return; const c = cos(a), s = sin(a); for (let i = 0; i < 9; i += 3) { const b = R[i], d = R[i + 2]; R[i] = b * c - d * s; R[i + 2] = b * s + d * c; } };
const rZ = () => { const a = ARG[0]; if (!a) return; const c = cos(a), s = sin(a); for (let i = 0; i < 9; i += 3) { const b = R[i], d = R[i + 1]; R[i] = b * c + d * s; R[i + 1] = d * c - b * s; } };

export async function createResidents(ctx) {
  const gltf = await ctx.assets.load(new URL(`../../assets/residents${['-q0', '-q1', ''][clamp(ctx.quality ?? 2, 0, 2) | 0]}.glb`, import.meta.url).href); // the smaller files: tools/people-lod.mjs
  const group = new THREE.Group(); group.name = 'residents'; ctx.scene.add(group);
  const START = clamp(ctx.quality ?? 2, 0, 2) | 0, ROWS = START ? 28 : 20; let Q = START; // the safety net only ever lowers the quality
  const span = (a) => { const o = { start: 0, count: 0 }; return (from, n) => { o.start = from; o.count = n; a.updateRanges.length = 0; if (n) { a.updateRanges.push(o); a.needsUpdate = true; } }; }; // upload only what is in use, without new objects
  const data = new Float32Array(SW * ROWS * 4), tex = new THREE.DataTexture(data, SW, ROWS, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
  const uT = { value: 0 }; const [mat, depth] = skinMaterial(tex, uT); const M4 = new THREE.Matrix4(), M4b = new THREE.Matrix4(), v1 = new V3(), v2 = new V3(), v3 = new V3(), q1 = new THREE.Quaternion(), e1 = new THREE.Euler(), col = new THREE.Color();
  const rng = ctx.rng.fork ? ctx.rng.fork() : ctx.rng; const rr = (a, b) => a + (b - a) * rng();

  // ---- characters
  const KIND = {}, CAP = 12, VERS = [];
  function version(src, index) { // one instanced mesh; the ones close enough for a shadow come first
    const a = src.attributes, g = new THREE.BufferGeometry(); g.setIndex(index); g.setAttribute('position', a.position); g.setAttribute('normal', a.normal); g.setAttribute('aBone', a._bone); g.setAttribute('aPat', a._pat); g.setAttribute('aCol', a._col);
    const row = new THREE.InstancedBufferAttribute(new Float32Array(CAP), 1); row.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aRow', row); const m = new THREE.InstancedMesh(g, mat, CAP); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.customDepthMaterial = depth; m.frustumCulled = false; m.castShadow = START > 0; m.receiveShadow = true; m.count = 0; m.visible = false; group.add(m);
    const L = { m, row, n: 0, near: 0, upM: span(m.instanceMatrix), upR: span(row) }; m.onBeforeShadow = () => { m.count = L.near; }; m.onAfterShadow = () => { m.count = L.n; }; VERS.push(L); return L;
  }
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return; const u = o.userData.J ? o.userData : o.parent.userData, K = KIND[u.kind] ||= { lod: [null, null, null], alive: 0 }; if (u.far ? START : START > 1) K.lod[u.far ? 1 : 0] = version(o.geometry, o.geometry.index); if (u.far) K.src = o.geometry; if (K.J) return;
    const J = new Float32Array(NB * 3), D = new Float32Array(NB * 3), par = new Int8Array(NB).fill(-1); BONES.forEach((n, i) => { const j = u.J[n] || u.J.head; J.set(j, i * 3); });
    BONES.forEach((n, i) => { let q = PARENT[n]; if (u.kind === 'kid' && n === 'tail') q = 'hips'; if (u.kind === 'dog' && n === 'tail') q = 'hips'; if (q) { par[i] = B[q]; for (let k = 0; k < 3; k++) D[i * 3 + k] = J[i * 3 + k] - J[B[q] * 3 + k]; } else for (let k = 0; k < 3; k++) D[i * 3 + k] = J[i * 3 + k]; });
    Object.assign(K, { J, D, par, u, H: u.H, mz: u.mz, mr: u.mr, my: u.my, hipY: J[4], dog: u.kind === 'dog', small: u.kind === 'dog' || u.kind === 'kid' || u.kind === 'girl' });
  });
  const pace = pacer(5), KINDS = Object.values(KIND);
  for (const K of KINDS) { const a = K.src.attributes; K.lod[2] = version(K.src, START ? new THREE.BufferAttribute(await lighten(a.position.array, a._bone.array, K.src.index.array, 580, K.J[10], pace), 1) : K.src.index); if (pace.due) await pace.rest(); }
  // ---- props
  const PG = START > 1 ? propGeos() : {}, PM = {}, PROPS = []; const pmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, side: THREE.DoubleSide });
  pmat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance+=diffuseColor.rgb*(.10+.35*pow(max(0.,1.-abs(dot(normalize(vNormal),normalize(vViewPosition)))),2.5));'); };
  for (const k in PG) { const cap = 26; const m = new THREE.InstancedMesh(PG[k], pmat, cap); m.setColorAt(0, col.set('#fff')); m.frustumCulled = false; m.castShadow = k !== 'star'; m.count = 0; m.visible = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor.setUsage(THREE.DynamicDrawUsage); group.add(m); PM[k] = { m, n: 0, upM: span(m.instanceMatrix), upC: span(m.instanceColor) }; PROPS.push(PM[k]); }
  // ... and all of them in one mesh, at quality 0 and 1 (an instanced mesh of one, so it wears the very same shader)
  const LP = propsLite(), SV = 3600, sg = new THREE.BufferGeometry(), sA = ['position', 'normal', 'color'].map((k) => { const a = new THREE.BufferAttribute(new Float32Array(SV * 3), 3); a.setUsage(THREE.DynamicDrawUsage); sg.setAttribute(k, a); return a; }), sUp = sA.map(span), soup = new THREE.InstancedMesh(sg, pmat, 1); let sv = 0, svNear = 0;
  soup.setMatrixAt(0, M4.identity()); soup.setColorAt(0, col.set('#fff')); soup.frustumCulled = false; soup.castShadow = START > 0; soup.visible = false; soup.onBeforeShadow = () => { sg.drawRange.count = svNear; soup.count = svNear ? 1 : 0; }; soup.onAfterShadow = () => { sg.drawRange.count = sv; soup.count = 1; }; group.add(soup);
  function pour(g, m, c) { if (sv + g.n > SV) return; const e = m.elements, P3 = sA[0].array, N3 = sA[1].array, C3 = sA[2].array, p = g.p, d = g.d, k = g.c; let o = sv * 3; for (let i = 0; i < p.length; i += 3, o += 3) { const x = p[i], y = p[i + 1], z = p[i + 2], u = d[i], v = d[i + 1], w = d[i + 2]; P3[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; P3[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; P3[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; N3[o] = e[0] * u + e[4] * v + e[8] * w; N3[o + 1] = e[1] * u + e[5] * v + e[9] * w; N3[o + 2] = e[2] * u + e[6] * v + e[10] * w; C3[o] = k[i] * c.r; C3[o + 1] = k[i + 1] * c.g; C3[o + 2] = k[i + 2] * c.b; } sv += g.n; }
  // presents heaped around people
  const NP = START ? 448 : 160, BLOCK = START ? 16 : 8, boxes = [giftLite(), START > 1 ? presentGeo() : null], pres = new THREE.InstancedMesh(boxes[START > 1 ? 1 : 0], new THREE.MeshStandardMaterial({ roughness: .5, vertexColors: true }), NP); const ribbon = new THREE.InstancedBufferAttribute(new Float32Array(NP * 4), 4); for (const g of boxes) g?.setAttribute('aRibbon', ribbon); pres.setColorAt(0, col.set('#fff')); pres.frustumCulled = false; pres.castShadow = START > 1; pres.receiveShadow = true; pres.count = 0; pres.visible = false; group.add(pres); pres.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  pres.material.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aRibbon; attribute float aRib; varying vec4 vRib; varying vec3 vP0; varying float vR;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vRib=aRibbon; vP0=position; vR=aRib;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vRib; varying vec3 vP0; varying float vR;').replace('#include <color_fragment>', `#include <color_fragment>
      vec3 ap=abs(vP0); float top=step(ap.x,ap.y)*step(ap.z,ap.y); float d1=min(ap.x,ap.z), d2=ap.y>.485?min(ap.x,ap.z):(ap.x>ap.z?ap.z:ap.x); float w=fwidth(d2)+.004; float rb=max(vR,1.-smoothstep(.095-w,.095+w,d2));
      vec2 q=(ap.y>.485?vP0.xz:(ap.x>ap.z?vP0.zy:vP0.xy))*(vRib.a>2.5?9.:5.); vec2 g=fract(q)-.5; float fw=max(fwidth(q.x),fwidth(q.y))+.02; float pt=vRib.a<.5?0.:(vRib.a<1.5?1.-smoothstep(.2-fw,.2+fw,length(g)):(vRib.a<2.5?1.-smoothstep(.25-fw,.25+fw,abs(fract((q.x+q.y)*.7)-.5)):1.-smoothstep(.1-fw,.1+fw,min(abs(g.x),abs(g.y)))*1.));
      vec3 wrapc=mix(diffuseColor.rgb,mix(diffuseColor.rgb,vec3(1.,.93,.8),.55),pt*(1.-clamp(fw*1.6-.4,0.,1.))); float ed=smoothstep(.40,.5,max(max(min(ap.x,ap.y),min(ap.y,ap.z)),min(ap.x,ap.z))); diffuseColor.rgb=mix(wrapc*(1.+.28*ed),vRib.rgb*(.75+.45*(vP0.y+.5)),rb); float isR=rb;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.5,.28,isR);').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance+=diffuseColor.rgb*(.12+isR*.12);');
  };
  const WRAP = ['#c4161f', '#0f7a4a', '#6a1fb0', '#d89a1c', '#1f4fc4', '#d8307a', '#c4161f', '#12908a'], RIB = ['#ffc94a', '#ffe9b0', '#d8232a', '#ffffff', '#ffc94a'];
  const blocks = Array.from({ length: NP / BLOCK }, (_, i) => ({ i, on: false, t: 0, items: Array.from({ length: BLOCK }, () => ({ p: new V3(), q: new THREE.Quaternion(), s: 0, d: 0, T: 1, h: 0, sp: new V3(), sy: 1 })), from: new V3(), live: false, x: 0, y: 0, z: 0, r: 1, range: { start: 0, count: 0 } }));
  for (let i = 0; i < NP; i++) pres.setMatrixAt(i, M4.makeScale(0, 0, 0));
  // ---- puffs: smoke rings, wisps, snow, breath
  const NF = 240, NS = 48, NI = NF + NS, fg = new THREE.InstancedBufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); fg.setIndex([0, 1, 2, 0, 2, 3]); const fA = new THREE.InstancedBufferAttribute(new Float32Array(NI * 4), 4), fB = new THREE.InstancedBufferAttribute(new Float32Array(NI * 4), 4), fC = new THREE.InstancedBufferAttribute(new Float32Array(NI * 4), 4); fA.setUsage(THREE.DynamicDrawUsage); fB.setUsage(THREE.DynamicDrawUsage); fC.setUsage(THREE.DynamicDrawUsage); fg.setAttribute('aA', fA); fg.setAttribute('aB', fB); fg.setAttribute('aC', fC); const fUp = [span(fA), span(fB), span(fC)]; fg.instanceCount = 0;
  const fm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { fogColor: { value: new THREE.Color(0x0b1536) }, fogDensity: { value: .006 } },
    vertexShader: `#include <common>\n#include <bend_pars>\nattribute vec4 aA,aB,aC; varying vec2 vU; varying vec4 vC; varying vec2 vK; varying float vF; void main(){ vU=position.xy; vC=aC; vK=vec2(aB.x,aB.z); float c=cos(aB.y),s=sin(aB.y); vec2 o=mat2(c,s,-s,c)*position.xy*aA.w; if(aB.x>.5&&aB.x<1.5) o=position.xy*aA.w*vec2(1.,aB.w); bool blob=aB.x>2.5; vec4 mv=viewMatrix*vec4(bendWorld(blob?aA.xyz+vec3(position.x,0.,-position.y)*aA.w:aA.xyz),1.); if(blob) mv.xyz*=1.-.22/max(-mv.z,2.); else mv.xy+=o; vF=-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec2 vU; varying vec4 vC; varying vec2 vK; varying float vF; uniform vec3 fogColor; uniform float fogDensity; float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      void main(){ float r=length(vU); if(r>1.) discard; float k=vK.x, a; if(k>2.5){ a=1.-r; a*=a*(3.-2.*a); gl_FragColor=vec4(vC.rgb,a*vC.a*exp(-fogDensity*vF)); return; } float nn=n(vU*2.6+vK.y*17.)*.65+n(vU*6.+vK.y*31.)*.35; if(k>1.5&&k<2.5){ vec2 q=vU*1.15; float b=1.; q=mat2(.97,.24,-.24,.97)*q; float hd=length((q-vec2(-.28,-.55))*vec2(1.,1.35))-.27; float st=max(abs(q.x+.055)-.055,abs(q.y-.10)-.66); float fl=max(length(q-vec2(-.02,.30))-.52,-(length(q-vec2(-.12,.16))-.50)); fl=max(fl,-q.x-.02); float d=min(hd,min(st,fl)); float w=fwidth(d); a=1.-smoothstep(-w,w,d); if(a<.02) discard; nn=.5; } else if(k>.5&&k<1.5){ float d=abs(r-.70+.05*(nn-.5)); a=smoothstep(.24,.06,d)*(.75+.5*nn); } else { a=smoothstep(1.,.15,r+(nn-.5)*.75); a*=.55+.7*nn; } vec3 c=vC.rgb*(.72+.45*(vU.y*.5+.5)+.25*(nn-.5)); float f=1.-exp(-fogDensity*fogDensity*vF*vF); gl_FragColor=vec4(mix(c,fogColor,f),clamp(a,0.,1.)*vC.a); }` });
  const fmesh = new THREE.Mesh(fg, fm); fmesh.frustumCulled = false; fmesh.renderOrder = 6; fmesh.visible = false; group.add(fmesh);
  const puffs = Array.from({ length: NF }, () => ({ on: false, p: new V3(), v: new V3(), t: 0, T: 1, s0: 0, s1: 1, a: 1, k: 0, r: 0, w: 0, c: new THREE.Color(), seed: 0, sq: 1, drag: 1 })); let pi = 0, pLive = 0;
  function puff(p, v, T, s0, s1, a, c, drag = 1.2, k = 0, sq = 1, e = 1) { const f = puffs[pi = (pi + 1) % NF]; f.on = true; f.p.copy(p); f.v.copy(v); f.t = 0; f.T = T; f.s0 = s0; f.s1 = s1; f.a = a; f.k = k; f.r = rng() * 6; f.w = (rng() - .5) * 1.2; f.c.copy(c).multiplyScalar(e); f.seed = rng(); f.sq = sq; f.drag = drag; pLive = 1; }
  const tone = (h) => new THREE.Color(h), C_ = { snow: tone('#dfe9ff'), ring: tone('#8d8893'), cough: tone('#4a444c'), dark: tone('#3a343c'), mid: tone('#6a646c'), steam: tone('#ffffff'), fire: tone('#ff7a18'), spark: tone('#ffc040'), dug: tone('#e8f0ff'), soot: tone('#1a1a20'), song: ['#ffd36b', '#ff6f6f', '#8fe0ff'].map(tone) };
  const fxAt = (name, ...a) => { const f = ctx.fx; if (!f) return false; const h = typeof f[name] === 'function' ? f : f.cheer && typeof f.cheer[name] === 'function' ? f.cheer : f.coal && typeof f.coal[name] === 'function' ? f.coal : null; if (!h) return false; try { h[name](...a); return true; } catch (e) { return false; } };
  const snow = (p, n = 7, s = 1) => { for (let i = 0; i < n; i++) { const a = rng() * 6.28, k = rr(.6, 1.8) * s; puff(v1.set(p.x + cos(a) * .25 * s, p.y + .1, p.z + sin(a) * .25 * s), v2.set(cos(a) * k, rr(.6, 2.2) * s, sin(a) * k), rr(.45, .9), .12 * s, rr(.4, .75) * s, .75, C_.snow, 2.6); } };

  // ------------------------------------------------------------------ people
  const people = [], free = []; const FAM = ['dad', 'mum', 'kid', 'grandpa', 'grandma', 'burly', 'teen', 'girl', 'dog'];
  class Person {
    constructor(row) { this.row = row; this.range = { start: 0, count: 0 }; this.M = new THREE.Matrix4();
      for (const n of ['d2', 't', 'yaw', 'yaw0', 'tum', 'tumV', 'roll', 'y0', 'scale', 'seed', 'ph', 'soot', 'glit', 'ember', 'snowy', 'glow', 'blast', 'nextBlink', 'blink', 'blinkR', 'blinkL', 'wisp', 'beat', 'landed', 'delay', 'mouthT', 'fire', 'walk', 'v', 'fT', 'arc', 'spin', 'lookT']) this[n] = .5; // every number exists from the start: one shape for all people keeps the engine fast and free of garbage
      this.stage = this.group = this.alien = 0; this.k = this.house = this.fam = this.block = this.look = this.late = null; this.kind = this.act = this.role = this.hold = this.skin = this.hair = ''; this.vis = this.land = this.gone = this.hat = this.burn = this.flung = this.rigged = false; this.X = new Float32Array(NC); this.Vv = new Float32Array(NC); this.T = new Float32Array(NC); this.W = new Float32Array(NB * 12); this.pos = new V3(); this.vel = new V3(); this.from = new V3(); this.to = new V3(); this.wind = new V3(); this.face = new V3(); this.props = []; this.glowDir = new V3(0, 0, -1); this.st = new Float32Array(32); this.on = false; }
    init(kind, pos, yaw, o = {}) {
      this.k = KIND[kind] || KIND.dad; this.kind = kind; this.on = true; this.t = 0; this.act = o.act || 'idle'; this.house = o.house || null; this.role = o.role || ''; this.fam = o.fam || null; this.pos.copy(pos); this.vel.set(0, 0, 0); this.yaw = this.yaw0 = yaw; this.tum = 0; this.tumV = 0; this.roll = 0; this.y0 = pos.y; this.vis = true;
      this.scale = 1.28 * (SIZE[kind] || 1) * (o.scale || 1) * rr(.97, 1.03); this.seed = rng(); this.ph = rng() * 6.28; this.soot = 0; this.glit = 0; this.ember = 0; this.snowy = 0; this.glow = 0; this.blast = 0; this.wind.set(0, 0, 0); this.nextBlink = rr(.6, 2); this.blink = 0; this.blinkL = 0; this.land = false; this.block = null; this.wisp = 0; this.gone = false; this.stage = 0; this.beat = rr(.9, 1.15); this.landed = 0; this.delay = o.delay || 0; this.mouthT = 0; this.group = o.group || 0; this.hat = false; this.burn = false; this.fire = 0; this.hold = ''; this.late = null; this.walk = 0; this.flung = false; this.v = 0; this.rigged = false;
      const L = LOOKS[kind], look = o.look ?? Math.floor(rng() * L.length); this.look = L[look % L.length]; this.skin = o.skin ?? (rng() < .5 ? this.k.u.skin : SKINS[Math.floor(rng() * SKINS.length)]); this.hair = kind === 'grandpa' || kind === 'grandma' ? this.k.u.hair : (rng() < .5 ? this.k.u.hair : HAIRS[Math.floor(rng() * HAIRS.length)]);
      this.alien = ctx.route?.place?.folk === 'aliens' ? kind === 'dog' ? 1 : [1, 2, 3, 1, 3][Math.floor(rng() * 5)] : 0; if (this.alien) { this.skin = ALIEN[Math.floor(rng() * ALIEN.length)]; this.hair = '#' + col.set(this.skin).multiplyScalar(.42).getHexString(); } // how many eyes: 1 means the usual two, 2 one big one, 3 three
      if (o.coat) this.look = [0, o.coat, o.coat, o.coat2 || o.coat]; this.props.length = 0; this.paint();
      const T = this.T, X = this.X; for (let i = 0; i < NC; i++) { T[i] = X[i] = REST[i]; this.Vv[i] = 0; } this.pose(P.stand); for (let i = 0; i < NC; i++) X[i] = T[i]; return this;
    }
    paint() { const s = this.st, L = this.look, k = (i, h) => { col.set(h); s[i] = col.r; s[i + 1] = col.g; s[i + 2] = col.b; }; k(4, L[1]); s[7] = L[0]; k(8, L[2]); k(12, this.skin); s[15] = 0; k(16, this.hair); s[19] = this.alien && this.kind === 'mum' ? this.k.J[10] : 0; k(20, L[3]); }
    pose(p) { this.T.set((p.all ? p : P.stand).all); return this; }
    add(p) { const T = this.T, I = p.i, v = p.v; for (let i = 0; i < I.length; i++) T[I[i]] = v[i]; return this; }
    arms(a, b, c, d, e, f, g, h) { const T = this.T; T[CH.Le] = a; T[CH.La] = b; T[CH.Lt] = c; T[CH.Lb] = d; T[CH.Re] = e; T[CH.Ra] = f; T[CH.Rt] = g; T[CH.Rb] = h; return this; }
    set(n, v) { this.T[CH[n]] = v; return this; } inc(n, v) { this.T[CH[n]] += v; return this; } kick(n, v) { this.Vv[CH[n]] += v; return this; } snap(n, v) { this.X[CH[n]] = this.T[CH[n]] = v; this.Vv[CH[n]] = 0; return this; }
    give(name, o = {}) { const p = { name, bone: B[o.bone || 'haR'], off: o.off || [0, -.12, .06], rot: o.rot || [0, 0, 0], s: o.s ?? 1, col: new THREE.Color(o.c || '#ffffff'), fall: 0, pos: new V3(), vel: new V3(), q: new THREE.Quaternion(), av: new V3(), t: 0, soot: 0 }; this.props.push(p); return p; }
    drop(name, up = 2.4) { for (const p of this.props) if (p.name === name && !p.fall) { this.propM(p, M4); M4.decompose(p.pos, p.q, v1); p.fall = 1; p.vel.set(rr(-1.2, 1.2), up, rr(.2, 1.6)); p.av.set(rr(-9, 9), rr(-5, 5), rr(-9, 9)); } }
    handPos(i, out) { const W = this.W, o = i * 12; return out.set(W[o + 3] - W[o + 1] * .13, W[o + 7] - W[o + 5] * .13, W[o + 11] - W[o + 9] * .13).applyMatrix4(this.M); }
    propM(p, out) {
      if (p.up) { this.handPos(p.bone, h1); q1.setFromEuler(e1.set(p.rot[0] + sin(this.t * 2.3) * .06, this.yaw, p.rot[2] + sin(this.t * 1.9 + this.ph) * .08)); return out.compose(h1, q1, v2.setScalar(p.s * this.scale)); } // stays upright whatever the arm does
      if (p.two) { this.handPos(B.haR, h1); this.handPos(B.haL, h2); h3.subVectors(h1, h2).normalize(); q1.setFromUnitVectors(UPV, h3); q2.setFromAxisAngle(h3, p.rot[1] + this.yaw); q1.premultiply(q2); h1.addScaledVector(h3, -p.off[1] * this.scale); return out.compose(h1, q1, v2.setScalar(p.s * this.scale)); } // held in both fists
      const W = this.W, i = p.bone * 12; out.set(W[i], W[i + 1], W[i + 2], W[i + 3], W[i + 4], W[i + 5], W[i + 6], W[i + 7], W[i + 8], W[i + 9], W[i + 10], W[i + 11], 0, 0, 0, 1); M4b.compose(v1.set(p.off[0], p.off[1], p.off[2]), q1.setFromEuler(e1.set(p.rot[0], p.rot[1], p.rot[2])), v2.setScalar(p.s)); out.multiply(M4b); out.premultiply(this.M); return out; }
    lookAt(w, wt = 1, eyes = 1) {
      const hx = this.pos.x, hy = this.pos.y + this.k.J[10] * this.scale + .3, hz = this.pos.z; const dx = w.x - hx, dy = w.y - hy, dz = w.z - hz, d = Math.hypot(dx, dz); const ya = clamp(wrap(Math.atan2(dx, dz) - this.yaw), -1.25, 1.25), pi = clamp(Math.atan2(dy, max(d, .5)), -.6, 1.15);
      this.set('hy', ya * wt * .78); this.set('hx', -pi * wt * .72); this.set('ex', clamp(ya * .38 * eyes, -.5, .5)); this.set('ey', clamp(pi * .42 * eyes, -.4, .45)); this.set('cy', ya * wt * .2);
    }
    face_(out) { const W = this.W, i = B.head * 12, hc = this.k.u.hc, J = this.k.J, x = 0, y = hc[1] - J[10], z = hc[2] - J[11] + .1; out.set(W[i] * x + W[i + 1] * y + W[i + 2] * z + W[i + 3], W[i + 4] * x + W[i + 5] * y + W[i + 6] * z + W[i + 7], W[i + 8] * x + W[i + 9] * y + W[i + 10] * z + W[i + 11]); return this.M ? out.applyMatrix4(this.M) : out.add(this.pos); }
    mouth(out) { const W = this.W, i = B.head * 12, J = this.k.J, x = 0, y = this.k.my - J[10], z = this.k.mz[0] - J[11] + .06; out.set(W[i] * x + W[i + 1] * y + W[i + 2] * z + W[i + 3], W[i + 4] * x + W[i + 5] * y + W[i + 6] * z + W[i + 7], W[i + 8] * x + W[i + 9] * y + W[i + 10] * z + W[i + 11]); return out.applyMatrix4(this.M); }
    top(out) { const W = this.W, i = B.head * 12, y = this.k.H - this.k.J[10]; out.set(W[i + 1] * y + W[i + 3], W[i + 5] * y + W[i + 7], W[i + 9] * y + W[i + 11]); return out.applyMatrix4(this.M); }

    bone(i) { ARG[1] = ARG[2] = ARG[3] = 1; ARG[4] = ARG[5] = ARG[6] = 0; this.boneS(i); }
    boneS(i) { const sx = ARG[1], sy = ARG[2], sz = ARG[3], dx = ARG[4], dy = ARG[5], dz = ARG[6]; // world = parent * T(rest offset + d) * R * S
      const W = this.W, D = this.k.D, o = i * 12, pr = this.k.par[i]; const x = D[i * 3] + dx, y = D[i * 3 + 1] + dy, z = D[i * 3 + 2] + dz;
      if (pr < 0) { for (let r = 0; r < 3; r++) { W[o + r * 4] = R[r * 3] * sx; W[o + r * 4 + 1] = R[r * 3 + 1] * sy; W[o + r * 4 + 2] = R[r * 3 + 2] * sz; } W[o + 3] = x; W[o + 7] = y; W[o + 11] = z; return; }
      const p = pr * 12; for (let r = 0; r < 12; r += 4) { const a = W[p + r], b = W[p + r + 1], c = W[p + r + 2]; W[o + r] = (a * R[0] + b * R[3] + c * R[6]) * sx; W[o + r + 1] = (a * R[1] + b * R[4] + c * R[7]) * sy; W[o + r + 2] = (a * R[2] + b * R[5] + c * R[8]) * sz; W[o + r + 3] = a * x + b * y + c * z + W[p + r + 3]; }
    }
    eyeS(i, s, al) { const e = al === 2 ? s ? .001 : 1.85 : 1.32; ARG[1] = ARG[2] = ARG[3] = e; ARG[4] = al === 2 ? -this.k.D[i * 3] : (s ? -1 : 1) * .014; ARG[5] = al === 2 ? .035 : .012; ARG[6] = al === 2 ? .02 : -.012; this.boneS(i); } // an alien's eye and its lid
    rig() {
      const X = this.X, k = this.k, c = CH, dog = k.dog; const sq = clamp(X[c.sq], .45, 1.6), si = 1 / sqrt(sq), mid = k.hipY * .9;
      rI(); (ARG[0] = this.tum, rX()); (ARG[0] = this.roll, rZ()); const oy = R[4] * mid, ox = R[1] * mid, oz = R[7] * mid; (ARG[1] = si, ARG[2] = sq, ARG[3] = si, ARG[4] = -ox, ARG[5] = mid - oy, ARG[6] = -oz, this.boneS(0));
      const hy = X[c.y] < -.9 ? -(k.hipY - .17) * min(1, -X[c.y]) : X[c.y]; rI(); (ARG[0] = X[c.py], rY()); (ARG[0] = X[c.px], rX()); (ARG[0] = X[c.pz], rZ()); (ARG[1] = 1, ARG[2] = 1, ARG[3] = 1, ARG[4] = X[c.x], ARG[5] = hy, ARG[6] = X[c.z], this.boneS(1));
      rI(); (ARG[0] = X[c.cy], rY()); (ARG[0] = X[c.cx], rX()); (ARG[0] = X[c.cz], rZ()); this.bone(2); rI(); (ARG[0] = X[c.hy], rY()); (ARG[0] = X[c.hx], rX()); (ARG[0] = X[c.hz], rZ()); const al = this.alien, big = al && !dog ? 1.28 : 1, hs = 1 + (sq - 1) * -.35; (ARG[1] = hs * big, ARG[2] = big / hs, ARG[3] = hs * big, ARG[4] = 0, ARG[5] = 0, ARG[6] = 0, this.boneS(3));
      for (let s = 0; s < 2; s++) {
        const g = s ? -1 : 1, a = s ? c.Re : c.Le, b = s ? 7 : 4, w = s ? c.Rw : c.Lw; const el = X[a], az = X[a + 1] * g, tw = X[a + 2] * g;
        if (dog) { rI(); (ARG[0] = -X[a], rX()); this.bone(b); rI(); (ARG[0] = X[a + 3], rX()); this.bone(b + 1); rI(); this.bone(b + 2); } else { rI(); (ARG[0] = az, rY()); (ARG[0] = -el, rX()); (ARG[0] = tw - az, rY()); this.bone(b); rI(); (ARG[0] = -clamp(X[a + 3], -.1, 2.5), rX()); this.bone(b + 1); rI(); (ARG[0] = X[w], rX()); (ARG[0] = X[w + 1] * g, rZ()); this.bone(b + 2); }
        const l = s ? c.Rx : c.Lx, t = s ? 13 : 10; rI(); (ARG[0] = -X[l], rX()); (ARG[0] = X[l + 1] * g, rZ()); this.bone(t); rI(); (ARG[0] = clamp(X[l + 2], -.1, 2.4), rX()); this.bone(t + 1); rI(); (ARG[0] = X[l + 3], rX()); this.bone(t + 2);
      }
      const bk = this.blink; for (let s = 0; s < 2; s++) { rI(); (ARG[0] = X[c.ex], rY()); (ARG[0] = -X[c.ey], rX()); if (al && !dog) this.eyeS(16 + s, s, al); else this.bone(16 + s); const l = max(X[s ? c.lR : c.lL], s ? this.blinkR : bk); rI(); (ARG[0] = lerp(-.92, 1.0, clamp(l, -.3, 1.02) * .85 + .10), rX()); if (al && !dog) this.eyeS(18 + s, s, al); else this.bone(18 + s); const b = X[s ? c.bR : c.bL]; rI(); (ARG[0] = (X[c.ba] * -.6 + b * .10) * (s ? -1 : 1), rZ()); (ARG[1] = 1, ARG[2] = 1, ARG[3] = 1, ARG[4] = 0, ARG[5] = b * .055 - max(0, l) * .02, ARG[6] = b * .012); if (al && !dog) { ARG[5] += al === 2 ? .10 : .045; ARG[6] += .015; if (al === 2) { ARG[4] = -k.D[(20 + s) * 3]; ARG[1] = s ? .001 : 1.5; ARG[2] = s ? .001 : 1.2; ARG[3] = s ? .001 : 1; } } this.boneS(20 + s); }
      // mouth: open, wide, smile, skew, riding on the fitted face surface
      if (!dog) {
        const mr = k.mr, o = clamp(X[c.mo], 0, 1.25), wd = X[c.mw], sm = X[c.ms], sk = X[c.mk], z = k.mz; const zz = (x, dy) => z[1] * dy + z[2] * dy * dy + z[3] * x * x;
        const tp = lerp(-mr * .93, mr * .30, o) - sm * mr * .18, bt = lerp(mr * .93, -mr * .75, o) - sm * mr * .30, sx = mr * (.12 + wd * .75 + max(0, sm) * .35 - o * .10), cyy = sm * mr * .62 - o * mr * .22; rI();
        const sw = 1 + wd * .6 + max(0, sm) * .3; (ARG[1] = sw, ARG[2] = 1, ARG[3] = 1, ARG[4] = sk * .02, ARG[5] = tp, ARG[6] = zz(0, mr + tp) - zz(0, 0) + .004, this.boneS(22)); (ARG[1] = sw, ARG[2] = 1, ARG[3] = 1, ARG[4] = sk * .02, ARG[5] = bt, ARG[6] = zz(0, bt - mr) + .004, this.boneS(23)); const cs = .55 + .45 * o; (ARG[1] = 1, ARG[2] = cs, ARG[3] = 1, ARG[4] = sx + sk * .02, ARG[5] = cyy + sk * .03, ARG[6] = zz(mr + sx, cyy) + .006, this.boneS(24)); (ARG[1] = 1, ARG[2] = cs, ARG[3] = 1, ARG[4] = -sx + sk * .02, ARG[5] = cyy - sk * .03, ARG[6] = zz(mr + sx, cyy) + .006, this.boneS(25));
      } else { rI(); (ARG[0] = X[c.mo] * .7, rX()); for (let i = 22; i < 26; i++) (ARG[1] = 1, ARG[2] = 1, ARG[3] = X[c.mo] > .05 ? 1 : .01, ARG[4] = 0, ARG[5] = 0, ARG[6] = 0, this.boneS(i)); }
      const bl = this.blast; rI(); (ARG[0] = X[c.rx] * .25, rX()); (ARG[0] = X[c.rz] * .25, rZ()); const hh = bl > .5 && this.kind !== 'kid' && this.kind !== 'grandpa' && this.kind !== 'mum' && !dog || al && !dog ? .001 : 1; if (dog) { rI(); (ARG[0] = X[c.rz] * .8, rZ()); this.bone(26); } else (ARG[1] = hh, ARG[2] = this.hat && hh === 1 ? .78 : hh, ARG[3] = hh, ARG[4] = 0, ARG[5] = 0, ARG[6] = 0, this.boneS(26));
      const b2 = bl > .5 && this.kind !== 'kid' && !dog && !al ? (this.kind === 'mum' || this.kind === 'grandpa' ? .001 : 1) : .001; rI(); (ARG[0] = X[c.rx] * .6 - .05, rX()); (ARG[0] = X[c.rz] * .6, rZ()); (ARG[1] = b2, ARG[2] = b2 * (1 + .04 * sin(this.t * 31)), ARG[3] = b2, ARG[4] = 0, ARG[5] = 0, ARG[6] = 0, this.boneS(27));
      const f = .5 + .5 * sq; rI(); (ARG[0] = X[c.hmx], rX()); (ARG[0] = X[c.hmz], rZ()); (ARG[1] = 1 + abs(X[c.hmx]) * .1 + (1 - sq) * .3, ARG[2] = f, ARG[3] = 1 + (1 - sq) * .3, ARG[4] = 0, ARG[5] = 0, ARG[6] = 0, this.boneS(28)); rI(); (ARG[0] = X[c.tx], rX()); if (dog || this.kind === 'kid') (ARG[0] = X[c.tz], rY()); else (ARG[0] = X[c.tz], rZ()); this.bone(29);
      rI(); (ARG[0] = X[c.gx], rX()); (ARG[0] = X[c.gz], rZ()); this.bone(30); rI(); this.bone(31);
      // skin matrices into the texture
      const W = this.W, J = k.J; let o = this.row * SW * 4; for (let i = 0; i < NB; i++) { const w = i * 12, a = J[i * 3], b = J[i * 3 + 1], d = J[i * 3 + 2]; for (let r = 0; r < 12; r += 4) { data[o++] = W[w + r]; data[o++] = W[w + r + 1]; data[o++] = W[w + r + 2]; data[o++] = W[w + r + 3] - W[w + r] * a - W[w + r + 1] * b - W[w + r + 2] * d; } }
      const s = this.st; s[0] = this.soot; s[1] = this.glit; s[2] = this.ember; s[3] = this.seed; s[11] = clamp(X[c.pu], .25, 1.6); s[23] = this.snowy; s[24] = this.glowDir.x; s[25] = this.glowDir.y; s[26] = this.glowDir.z; s[27] = this.glow; s[15] = clamp(X[c.mo]); data.set(s, o);
    }
    springs(dt) {
      const X = this.X, V = this.Vv, T = this.T; const n = dt > .02 ? 2 : 1, h = dt / n;
      for (let j = 0; j < n; j++) for (let i = 0; i < NC; i++) { const w = FREQ[i]; V[i] += (w * w * (T[i] - X[i]) - 2 * DAMP[i] * w * V[i]) * h; X[i] += V[i] * h; }
    }
  }
  for (let i = 0; i < ROWS - 1; i++) { free.push(new Person(i)); }

  const camPos = v3; const tmp = new V3(), tmp2 = new V3(), sleighP = new V3();
  function spawn(kind, pos, yaw, o) {
    if (!free.length) { // steal the least interesting: idle and furthest behind, then oldest
      let best = -1, bs = -1e9; for (let i = 0; i < people.length; i++) { const p = people[i], s = (p.pos.z - ctx.camera.position.z) + (p.act === 'idle' ? 30 : 0) + p.t * 2 - (p.t < 1.5 ? 200 : 0); if (s > bs) { bs = s; best = i; } } if (best < 0) return null; drop(best);
    }
    if (!Q && !KIND[kind]?.alive) { // phones: five kinds at once at most, one draw call each. A sixth is played by someone already on set
      let n = 0, pick = null; for (const K of KINDS) if (K.alive) { n++; if (!pick || (K.small === KIND[kind].small && (pick.small !== K.small || rng() < .5))) pick = K; } if (n >= 5) kind = pick.u.kind; }
    const elf = ctx.route?.place?.folk === 'elves', p = free.pop().init(kind, pos, yaw, elf ? { ...o, scale: (o.scale || 1) * .8 } : o); p.k.alive++; people.push(p); if (elf) { const J = p.k.J, a = p.k.u, h = a.hs, y = a.hc[1] - J[10], z = a.hc[2] - J[11], i = p.id = (p.id || 0) + 1, capped = kind !== 'dog' && kind !== 'kid' && kind !== 'grandpa' && p.act !== 'sing'; p.elf = kind !== 'dog'; if (kind !== 'dog') { p.give('ears', { bone: 'head', off: [0, y - h * .04, z], s: h * (kind === 'girl' ? 1.75 : 1.62), c: p.skin }); p.give('toolbelt', { bone: 'hips', off: [0, .06, 0], s: p.k.small ? .8 : kind === 'burly' ? 1.3 : 1.05 }); } if (capped) p.give('elfcap', { bone: 'head', off: [0, y + h * (kind === 'grandma' ? .74 : .60), z - h * .06], rot: [-.16, 0, i & 1 ? .1 : -.1], s: h * (kind === 'mum' || kind === 'grandma' ? 1.72 : 1.6), c: ['#d8322b', '#2f8a5a', '#f0b030', '#2f7f9a'][Math.floor(p.seed * 4)] }); if (o.house?.info?.naughty && p.act === 'idle' && kind !== 'dog') p.give('placard', { bone: 'haL', off: [0, -.02, .05], rot: [.1, 0, .06] }); }
    if (ctx.route?.place?.horns) { const J = p.k.J, a = p.k.u; if (kind !== 'dog') p.give('tail', { bone: 'hips', off: [0, .02, -.10], s: p.k.small ? .9 : 1.3 }); p.give('horns', { bone: 'head', off: [0, a.hc[1] + a.hs * (kind === 'dog' ? .62 : kind === 'kid' ? .95 : .60) - J[10], a.hc[2] - J[11] + .06], s: p.k.small ? 1.35 : 1.75 }); }
    if (ctx.route?.place?.wings) { const J = p.k.J, a = p.k.u, sm = p.k.small; p.give('wings', { bone: 'chest', off: [0, kind === 'dog' ? .16 : (J[10] - J[7]) * .42, kind === 'dog' ? -.02 : sm ? -.13 : -.18], s: sm ? 1.4 : 2.1 }); p.give('nimbus', { bone: 'head', off: [0, a.hc[1] + a.hs * (kind === 'dog' ? .62 : kind === 'kid' ? .95 : .62) - J[10], a.hc[2] - J[11]], s: sm ? 1.15 : 1.5 }); }
    if (p.alien) { const J = p.k.J, a = p.k.u, y = a.hc[1] + a.hs * (kind === 'dog' ? .60 : .52) - J[10], z = a.hc[2] - J[11], s = p.k.small ? .95 : 1.05, k = p.seed < .5 ? 1 : -1; p.give('feelers', { bone: 'head', off: [0, y, z], s, c: p.skin }); p.give('tinyhat', { bone: 'head', off: [k * .295 * s, y + .39 * s, z], rot: [0, 0, -k * .22], s: s * .95 }); if (p.alien === 3) p.give('eye3', { bone: 'head', off: [0, a.hc[1] + a.hs * .37 - J[10], z + a.hs * .46], rot: [-.42, 0, 0], s: s * 1.12 }); }
    return p;
  }
  function drop(i) { retire(people[i]); for (let j = i + 1; j < people.length; j++) people[j - 1] = people[j]; people.length--; }
  function retire(p) { p.on = false; p.house = null; p.k.alive--; if (p.block) { freeBlock(p.block); p.block = null; } p.props.length = 0; free.push(p); }
  const sendBlock = (b) => { const a = pres.instanceMatrix, o = b.range; if (!a.updateRanges.includes(o)) a.updateRanges.push(o); o.start = b.i * BLOCK * 16; o.count = BLOCK * 16; a.needsUpdate = true; };
  function freeBlock(b) { b.on = false; b.live = false; M4b.makeScale(0, 0, 0); for (let i = 0; i < BLOCK; i++) pres.setMatrixAt(b.i * BLOCK + i, M4b); sendBlock(b); }

  // a heap of presents that arrives with the wave out of the door
  let coalHeap = false; const SOOTY = ['#17131f', '#221b2e', '#1b1622', '#2b2238'], GLOW = ['#ff8a2a', '#ffc040', '#ff5a24'];
  function heap(from, to, n, delay, rad = 1.35, hgt = .85, big = 1) {
    let b = blocks.find((q) => !q.on); if (!b) { b = blocks.reduce((a, q) => (q.z > a.z ? q : a), blocks[0]); freeBlock(b); } b.on = true; b.live = true; b.t = -delay; b.from.copy(from); b.x = to.x; b.y = to.y; b.z = to.z; b.r = rad + 1.3; if (n > BLOCK) { n = BLOCK; big *= 1.2; }
    for (let i = 0; i < BLOCK; i++) { const it = b.items[i], id = b.i * BLOCK + i; if (i >= n) { it.s = 0; pres.setMatrixAt(id, M4.makeScale(0, 0, 0)); continue; }
      const f = (i + .5) / n, a = i * 2.39996 + rng() * .5, r = lerp(.60, rad, f ** .7) * rr(.94, 1.08), s = rr(.42, .70) * (i % 7 === 3 ? 1.3 : 1) * big; it.s = s; it.sy = rr(.65, 1.05); it.p.set(to.x + cos(a) * r, to.y + max(s * it.sy * .5, (hgt * (1 - f * .9) + .12) * rr(.7, 1.05) - s * .15), to.z + sin(a) * r); it.q.setFromEuler(e1.set(rr(-.45, .45), rng() * 6.28, rr(-.45, .45))); it.d = rng() * .28 + f * .18; it.T = rr(.62, .95); it.h = rr(1.6, 4.2); it.sp.set(rr(-9, 9), rr(-6, 6), rr(-9, 9));
      const w = Math.floor(rng() * WRAP.length), rb = Math.floor(rng() * RIB.length); pres.setColorAt(id, col.set(coalHeap ? SOOTY[w & 3] : WRAP[w])); col.set(coalHeap ? GLOW[rb % 3] : RIB[rb]); ribbon.setXYZW(id, col.r, col.g, col.b, Math.floor(rng() * 4)); }
    pres.instanceColor.needsUpdate = true; ribbon.needsUpdate = true; sendBlock(b); return b;
  }
  function heaps(dt) {
    let mx = 0; for (const b of blocks) { if (!b.on) continue; mx = max(mx, (b.i + 1) * BLOCK); if (b.z > ctx.camera.position.z + 26) { freeBlock(b); continue; } if (!b.live) continue; b.t += dt; let busy = false;
      for (let i = 0; i < BLOCK; i++) { const it = b.items[i]; if (!it.s) continue; const u = (b.t - it.d) / it.T, id = b.i * BLOCK + i; if (u < 0) { busy = true; pres.setMatrixAt(id, M4.makeScale(0, 0, 0)); continue; }
        const f = min(u, 1), k = u < 1 ? min(1, u * 5) : 1; tmp.lerpVectors(b.from, it.p, f); tmp.y += it.h * 4 * f * (1 - f); let sy = it.sy; if (u >= 1) { const a = (u - 1) * it.T; if (a < .9) { busy = true; const e = exp(-a * 7); tmp.y += abs(sin(a * 13)) * .22 * e; sy *= 1 - .28 * e * cos(a * 26); } } else busy = true;
        q1.setFromEuler(e1.set(it.sp.x * (1 - f), it.sp.y * (1 - f), it.sp.z * (1 - f))).premultiply(it.q); pres.setMatrixAt(id, M4.compose(tmp, q1, v1.set(it.s * k, it.s * sy * k, it.s * k))); }
      sendBlock(b); if (!busy) b.live = false; }
    pres.count = mx; pres.visible = mx > 0;
  }

  // ------------------------------------------------------------------ acting
  const NOPE = { wreck: 1, stiff: 1 };
  function blinkAt(p, t, at, dur = .13, both = true) { const a = t - at; if (a > 0 && a < dur) { const k = sin(a / dur * PI); p.blink = max(p.blink, k); if (both) p.blinkR = max(p.blinkR, k); } }
  function autoBlink(p, dt) { p.nextBlink -= dt; if (p.nextBlink < .14 && p.nextBlink > 0) { const k = sin(p.nextBlink / .14 * PI); p.blink = max(p.blink, k); p.blinkR = max(p.blinkR, k); } if (p.nextBlink <= 0) p.nextBlink = rng() < .25 ? .2 : rr(1.1, 3.2); }
  const ringV = new V3(), ringP = new V3();
  function smokeRing(p, s = 1) { p.mouth(ringP); const y = p.yaw + p.X[CH.hy]; ringV.set(sin(y) * 1.1, .55, cos(y) * 1.1); puff(ringP, ringV, 2.6, .07 * s, .58 * s, .8, C_.ring, .9, 1, .82); for (let i = 0; i < 4; i++) puff(ringP, tmp.set(ringV.x * rr(.5, 1.2) + rr(-.3, .3), rr(.2, .7), ringV.z * rr(.5, 1.2) + rr(-.3, .3)), rr(.5, 1), .05, .24, .7, C_.cough, 2); }
  function wisps(p, dt, rate = 7) { p.wisp += dt * rate; while (p.wisp > 1) { p.wisp--; p.top(ringP); const far = ringP.distanceToSquared(ctx.camera.position) > 8100; if (far && rng() < .6) continue; puff(ringP.set(ringP.x + rr(-.22, .22), ringP.y - rr(0, .5), ringP.z + rr(-.2, .2)), tmp.set(rr(-.15, .15), rr(.7, 1.3), rr(-.15, .15)), rr(1, 1.9), .07, rr(.28, .55), .42, rng() < .5 ? C_.dark : C_.mid, .4); } }
  function notes(p, dt, c) { p.wisp += dt * 1.15; if (p.wisp > 1) { p.wisp -= 1 + rng() * .3; p.mouth(ringP); const y = p.yaw + rr(-.7, .7); puff(ringP.addScaledVector(ringV.set(sin(y), .2, cos(y)), .3), ringV.set(sin(y) * .5, rr(.9, 1.3), cos(y) * .5), 1.9, .10, .27, 1, c, .35, 2, 1, 1.6); } }
  function steam(p, dt) { p.wisp += dt * 3; if (p.wisp > 1) { p.wisp--; let q = null; for (const x of p.props) if (x.name === 'mug' && !x.fall) q = x; if (!q) return; p.propM(q, M4); ringP.setFromMatrixPosition(M4); ringP.y += .12; puff(ringP, ringV.set(rr(-.08, .08), rr(.35, .6), rr(-.08, .08)), rr(.8, 1.3), .04, .17, .38, C_.steam, .3); } }
  function flame(p, dt) { p.fire = (p.fire || 0) + dt * 26; while (p.fire > 1) { p.fire--; p.top(ringP); puff(ringP.set(ringP.x + rr(-.10, .10), ringP.y + rr(-.12, .05), ringP.z + rr(-.10, .10)), ringV.set(rr(-.2, .2), rr(1.1, 2), rr(-.2, .2)), rr(.22, .42), .17, .03, .95, rng() < .5 ? C_.fire : C_.spark, .5, 0, 1, 3.2); } }
  function flight(p, T, H, spin) { // ballistic arc from p.from to p.to
    const u = clamp(p.t / T); p.pos.lerpVectors(p.from, p.to, u); p.pos.y = lerp(p.from.y, p.to.y, u) + H * 4 * u * (1 - u); p.vel.set((p.to.x - p.from.x) / T, 0, (p.to.z - p.from.z) / T); p.tum = spin * (1 - (1 - u) ** 1.25); const w = p.t * 17 + p.ph;
    p.pose(P.flail); p.set('Le', 2.0 + sin(w) * .9).set('Re', 2.0 + cos(w * 1.1) * .9).set('Lx', .7 + sin(w * .9) * .8).set('Rx', .3 - sin(w * .9) * .8).set('Lk', .9).set('Rk', .7).set('Lz', .35).set('Rz', .35).set('hmx', .6).set('tx', -1.2).set('rx', -1); return u >= 1;
  }
  function impact(p, power = 1) { p.landed = p.t; p.tum = 0; p.vel.set(0, 0, 0); p.snap('sq', .58); p.kick('sq', -2 * power); p.kick('hx', 7 * power).kick('cx', 4 * power).kick('Lb', 6).kick('Rb', 6).kick('hmx', -5).kick('tx', 9).kick('rx', 8).kick('gx', 5); snow(p.pos, 8, 1.1); }
  const track = (p, w = 1) => { sleighP.copy(ctx.run?.sleigh?.pos || ctx.camera.position); p.lookAt(sleighP, w); };
  const other = (p) => { if (!p.fam || p.fam.length < 2) return null; const i = p.fam.indexOf(p); const q = p.fam[(i + 1) % p.fam.length]; return q && q.on ? q : null; };
  const petLife = (p) => { if (p.kind === 'grandma') { p.set('gx', sin(p.t * 5) * .05); } };

  const ACT = {
    hold(p) { p.pose(P[p.role] || {}); if (p.role === 'wreck') p.blast = p.soot = 1; },
    idle(p, dt) { p.pose(P.stand); const s = sin(p.t * 1.6 + p.ph); p.set('cz', s * .03).set('hz', sin(p.t * .9 + p.ph) * .07).set('hy', sin(p.t * .45 + p.ph) * .5).set('Lb', .45).set('Rb', .45).set('ms', .3); if (p.kind === 'grandma') p.add(P.hug); if (p.kind === 'teen') p.add(P.scroll); if (p.kind === 'dog') p.set('tz', sin(p.t * 11) * .6).set('mo', .5); autoBlink(p, dt); },
    cheer(p, dt) {
      if (p.t < 0) { p.vis = false; return; } p.vis = true; const T = p.fT;
      if (!p.landed) { p.glow = 1.1; if (flight(p, T, p.arc, p.spin)) { p.pos.copy(p.to); impact(p, 1); p.glit = 1; if (p.role === 'mug') p.give('mug', { off: [0, -.13, .07], rot: [0, 0, 0] }); } return; }
      const t = (p.t - p.landed) * p.beat; p.glow = max(.25, p.glow - dt * .5); const f = other(p);
      if (p.kind === 'dog') { p.pose(P.stand); const j = max(0, sin(p.t * 9)); p.set('y', j * .45).set('tz', sin(p.t * 24) * .9).set('mo', .8).set('px', -.12 * j).set('pz', sin(p.t * 4.5) * .1).set('Lx', j * .6).set('Rx', j * .6).set('Le', -j * .7).set('Re', -j * .7).set('rz', j * 1.2); if (j > .98 && rng() < .2) p.kick('hz', rr(-3, 3)); autoBlink(p, dt); track(p, .7); return; }
      if (p.role === 'wild' && t > .5) { // absolutely wild with joy
        const w = 8.4 * p.beat, j = abs(sin(t * w * .5)); p.pose(P.joy); p.set('y', j * .62).set('Lx', .5 * j).set('Rx', .5 * j).set('Lk', 1.5 * j).set('Rk', 1.5 * j).set('Le', 2.6 + .45 * sin(t * w)).set('Re', 2.6 - .45 * sin(t * w)).set('Lb', .5 + .4 * cos(t * w)).set('Rb', .5 - .4 * cos(t * w)).set('hz', .22 * sin(t * w * .5)).set('py', sin(t * 1.3) * .8).set('hmx', -.3 + .5 * j).set('tx', -j * 1.2); if (j < .10 && p.X[CH.sq] > .9) p.kick('sq', -2.2); autoBlink(p, dt); return; }
      p.pose(P.halfUp); p.set('hz', sin(t * 2.1 + p.ph) * .04); blinkAt(p, t, .45); blinkAt(p, t, .82, .10); blinkAt(p, t, .98, .10);
      if (t > 1.15 && t < 2.1 && f) { f.face_(tmp); p.lookAt(tmp, 1, 1.2); p.set('Le', 1.0).set('Re', 1.0); }
      if (t >= 2.1) { if (p.role === 'mug') { p.pose(P.stand); p.add(P.toast); p.set('hx', -.2).set('Re', 1.85 + .1 * sin(t * 3)); p.set('mo', .15); track(p, .8); steam(p, dt); } else { p.pose(p.role === 'cheeks' ? P.cheeks : P.handsOnHead); track(p, .9); p.set('cz', sin(t * 2.4) * .05); } p.set('mo', p.role === 'mug' ? .12 : .75 + .25 * sin(t * 5)); }
      if (t > 1.2) autoBlink(p, dt);
    },
    wreck(p, dt) { // same spot, charred, still holding the mug
      p.vis = p.t > .05; const t = p.t * p.beat * 1.22 - .30; p.pose(P.stiff); if (p.hold === 'mug') p.add(P.mug); if (p.hold === 'brush') p.add(P.brush); if (p.hold === 'umbrella') p.add(P.brolly); p.ember = max(0, 1 - p.t * .22); p.soot = 1; p.blast = 1; p.glow = max(0, .9 - p.t * .8);
      p.set('hz', sin(p.t * 1.7) * .03).set('cz', sin(p.t * 1.2) * .02).set('rx', -.3 + .1 * sin(p.t * 14)); wisps(p, dt, 6); if (p.stage < 2 && p.burn && p.vis) flame(p, dt);
      blinkAt(p, t, .75, .11); blinkAt(p, t, 1.0, .11); if (t > 1.18 && t < 1.32) p.blink = max(p.blink, sin((t - 1.18) / .14 * PI));
      if (t > 1.5 && p.stage < 1) { p.stage = 1; p.kick('cx', 7).kick('hx', 9).kick('sq', -3).kick('Lb', 3).kick('Rb', 3).kick('hmx', 3).kick('rx', 6); }
      if (t > 1.62 && p.stage < 2) { p.stage = 2; smokeRing(p); ctx.audio?.sfx?.('cough', { pos: p.pos, power: .6 }); } if (t > 1.48 && t < 1.95) p.set('mo', .55).set('mw', -.7).set('lL', .5).set('lR', .5);
      if (t > 2.35) { const w = ss(2.35, 3.5, t); track(p, w); p.set('bL', .9 + w * .3).set('bR', .9 + w * .3); if (t > 3.6) p.set('mo', .22); if (p.hold === 'umbrella') p.set('Le', lerp(.95, 1.5, w)); } if (t > 2.2) autoBlink(p, dt);
      if (t > 5 && p.hold === 'mug') { const s = (t - 5) % 6; if (s < 1.8) p.add(P.sip); }
    },
    dance(p, dt) { // naughty and rewarded: smug dance on the pile
      if (p.t < 0) { p.vis = false; return; } p.vis = true; if (!p.landed) { p.glow = 1; if (flight(p, p.fT, p.arc, p.spin)) { p.pos.copy(p.to); impact(p, .9); p.glit = .8; } return; }
      const t = p.t - p.landed, w = 7.6; p.glow = max(.25, p.glow - dt * .5); if (t < .55) { p.pose(P.halfUp); blinkAt(p, t, .25); return; } const a = sin(t * w), b = sin(t * w * .5), c4 = Math.floor(t * w / (PI * 4)) % 3; p.pose(P.stand); p.add(P.smug);
      p.set('x', a * .13).set('pz', -a * .20).set('cz', a * .24).set('y', -.05 + abs(sin(t * w)) * .07).set('Lk', .35 + a * .3).set('Rk', .35 - a * .3).set('Lx', .2 + a * .2).set('Rx', .2 - a * .2).set('hz', b * .16).set('hy', b * .45).set('hx', -.05 + abs(a) * .12).set('hmz', -a * .3);
      if (c4 === 0) p.arms(1.2, .9, .9 + a * .4, 1.7 + a * .3, 1.2, .9, .9 - a * .4, 1.7 - a * .3); else if (c4 === 1) p.arms(2.7, 1, .8, .3 + a * .3, .7, 1.1, -.9, 1.7); else p.arms(1.25 + b * .5, 1.5, .1, .5 + a * .5, 1.25 - b * .5, 1.5, .1, .5 - a * .5); autoBlink(p, dt);
    },
    shield(p, dt) { // neighbour caught by the shock wave
      const t = p.t; if (t < 0) { p.vis = false; return; } p.vis = true; if (p.walk) { const u = clamp(t / p.walk); p.pos.lerpVectors(p.from, p.to, u * u * (3 - 2 * u)); if (u < 1) { const w = t * 15; p.pose(P.stand); p.set('Lx', sin(w) * .8).set('Rx', -sin(w) * .8).set('Lk', .6 - .6 * cos(w)).set('Rk', .6 + .6 * cos(w)).set('Le', .7).set('Re', .7).set('Lb', 1.2).set('Rb', 1.2).set('mo', .4).set('y', abs(sin(w)) * .06).set('hmx', .2 * sin(w)); return; } }
      const k = exp(-(t - (p.walk || 0)) * .9); if (k > .28) { p.pose(P.shield); p.set('px', -.18 * k).set('cx', -.3 * k).set('hz', sin(t * 23) * .05 * k); } else { p.pose(P.halfUp); p.set('Le', .7).set('Re', .7).set('mo', .5); track(p, .9); autoBlink(p, dt); } p.glow = max(0, p.glow - dt * .45);
    },
    sing(p, dt) { // mid-song, no matter what
      const b = p.t * 2.6, i = Math.floor(b), f = b - i, vow = [.9, .55, .75, .35, 1, .6, .45, .8][(i + p.group) & 7]; p.pose(P.sing); p.set('mo', f < .82 ? vow : .12).set('mw', vow > .7 ? -.35 : .25).set('hz', sin(p.t * 1.3 + p.group) * .10).set('cz', sin(p.t * 1.3 + p.group * .3) * .06).set('hx', -.10 - .10 * vow).set('y', .02 * sin(b * PI)).set('bL', .4 + vow * .6).set('bR', .4 + vow * .6).set('lL', vow > .85 ? .55 : .12).set('lR', vow > .85 ? .55 : .12); if (p.soot > .5 || p.glit > .5) { if (p.group === 1 && p.t % 5 > 3.6) p.set('ex', .5).set('hy', .25); p.set('pu', .55); } autoBlink(p, dt); notes(p, dt, p.soot > .5 ? C_.soot : C_.song[p.group % 3]); p.glow = max(0, p.glow - dt * .5); },
    shovel(p, dt) {
      const c = (p.t * .62 + p.ph) % 1; p.pose(P.stand); const dig = ss(0, .3, c) - ss(.35, .55, c), fl = ss(.42, .58, c) - ss(.72, .95, c); p.set('cx', .25 + dig * .45 - fl * .15).set('px', .1 + dig * .15).set('py', fl * .9).set('hx', .15 - fl * .25).set('Lk', .3 + dig * .3).set('Rk', .3 + dig * .3).set('Lx', .3 + dig * .25).set('Rx', .1 + dig * .2);
      p.add(P.dig).set('Le', .55 + dig * .1 + fl * .75).set('Re', .45 + fl * .55).set('Rb', 1.55 - dig * .3); if (c > .5 && c < .56 && !p.flung) { p.flung = true; tmp.set(p.pos.x + sin(p.yaw + .9) * 1.2, p.pos.y + .9, p.pos.z + cos(p.yaw + .9) * 1.2); for (let i = 0; i < 6; i++) puff(tmp, tmp2.set(sin(p.yaw + 1.1) * rr(1.5, 3), rr(1.5, 3), cos(p.yaw + 1.1) * rr(1.5, 3)), rr(.5, .9), .12, .4, .85, C_.dug, 1); } if (c < .3) p.flung = false; autoBlink(p, dt);
    },
    ladder(p, dt) { p.pose(P.stand); p.pos.y = p.y0 + 1.5; const s = sin(p.t * 2.2 + p.ph); p.add(P.climb).set('Lb', .5 + s * .3).set('Rb', .6 - s * .3); p.set('hz', s * .12).set('pz', s * .03); autoBlink(p, dt); },
    windmill(p, dt) { // the ladder has left, the person has not noticed yet
      const t = p.t; if (t < .85) { p.pose(P.flail); const w = t * 26; p.set('Le', 1.6 + 1.5 * sin(w)).set('Re', 1.6 - 1.5 * sin(w)).set('Lx', .6 * sin(w)).set('Rx', -.6 * sin(w)).set('hx', t < .4 ? .5 : -.1); p.pos.y = p.y0 + 1.5 + sin(t * 9) * .05; } else { p.v = (p.v || 0) + 16 * dt; p.pos.y -= p.v * dt; p.pose(P.flail); p.set('Le', 2.9).set('Re', 2.9); if (p.pos.y <= p.y0) { p.pos.y = p.y0; p.v = 0; impact(p, 1.2); p.act = 'seated'; p.t = 0; p.give('bow', { bone: 'head', off: hatOff(p, .02), s: 1.25 }); snow(p.pos, 16, 1.6); } }
    },
    tumble(p, dt) { // bowled over by a near miss
      const T = p.fT; if (flight(p, T, p.arc, p.spin)) { p.pos.copy(p.to); impact(p, 1.2); snow(p.pos, 14, 1.5); p.act = 'seated'; p.t = 0; p.snowy = .75; p.give('bow', { bone: 'head', off: hatOff(p, .02), s: 1.25 }); }
    },
    seated(p, dt) { p.pose(P.stand); p.add(P.sit); const t = p.t; p.add(P.dazed); p.set('hz', sin(t * 6) * .25 * exp(-t * .9)).set('hy', cos(t * 6) * .25 * exp(-t * .9)).set('cx', -.12); if (t < 1.7) { p.set('ex', cos(t * 13) * .4).set('ey', sin(t * 13) * .4); } else track(p, .85); blinkAt(p, t, 1.75, .12); blinkAt(p, t, 2.0, .12); if (t > 2.4) autoBlink(p, dt); p.glow = max(0, p.glow - dt); },
  };
  const hatOff = (p, up = 0) => { const u = p.k.u, J = p.k.J; return [0, u.hc[1] + u.hs * (p.kind === 'kid' ? 1.12 : p.kind === 'grandpa' ? .72 : .74) - J[10] + up, u.hc[2] - J[11] + (p.kind === 'grandpa' ? .12 : .02)]; };

  // ------------------------------------------------------------------ staging
  const local = (house, x, y, z, out) => out.set(x, y, z).applyMatrix4(house.group.matrixWorld);
  function door(house, out) { const d = house.parts?.doors?.[0]; if (d?.pos) { out.copy(d.pos); if (house.parts.root && house.parts.root !== house.group) { house.parts.root.updateWorldMatrix(true, false); return out.applyMatrix4(house.parts.root.matrixWorld); } return out.applyMatrix4(house.group.matrixWorld); } return local(house, 0, .2, 4.6, out); }
  // a spot on the lawn that no tree, car or snowman is standing in
  const TRY = [[0, 0], [1.5, .3], [-1.5, .4], [0, 1.6], [2.8, .9], [-2.8, .9], [0, -1.1], [4, .4], [-4, .4]]; const sp = new V3();
  function spot_(house, x, z, r, out) { for (const [a, b] of TRY) { local(house, x + a, 0, z + b, out); out.y = 0; if (ctx.route?.chunks && abs(out.x) < 6.8) continue; let hit = null; try { hit = ctx.props?.hitTest?.(sp.copy(out).setY(1), r); } catch {} if (!hit) return out; } local(house, x, 0, z, out); out.y = 0; return out; }
  const houseYaw = (h) => { const e = h.group.matrixWorld.elements; return Math.atan2(e[8], e[10]); };
  function cast(n, seedless) { const a = []; const adults = ['dad', 'mum', 'burly', 'grandpa', 'grandma', 'teen'], kids = ['kid', 'girl', 'kid']; const i = Math.floor(rng() * adults.length); a.push(adults[i]); a.push(kids[Math.floor(rng() * kids.length)]); if (n > 2) a.push(adults[(i + 1 + Math.floor(rng() * (adults.length - 1))) % adults.length]); if (n > 3) a.push(rng() < .55 ? 'dog' : kids[Math.floor(rng() * 2)]); return a; }
  function clearHouse(house) { for (let i = people.length - 1; i >= 0; i--) if (people[i].house === house && people[i].act !== 'sing') drop(i); }

  function onHit(e) {
    const { house, verdict } = e; if (!house?.group) return; house.group.updateWorldMatrix(true, false); clearHouse(house); const yaw = houseYaw(house), big = e.kind === 'big'; const far = house.group.position.distanceToSquared(ctx.camera.position) > 150 * 150; if (far && !big) return;
    const D = door(house, new V3()), q = Q;
    const joy = verdict === 'wreck' && !!ctx.route?.place?.coalIsJoy; coalHeap = joy; // where coal is a treat it is met the way presents are, and the heap is wrapped coal
    if (verdict === 'cheer' || joy) {
      const c = cast(big ? 4 : q > 0 ? 3 + (rng() < .5) : 2), fam = []; const xs = [-2.1, .2, 2.5, 4.4]; const roles = ['mug', 'wild', rng() < .5 ? 'cheeks' : 'head', 'wild']; const sh = rr(-.6, .4);
      c.forEach((k, i) => { const p = spawn(k, D, yaw + rr(-.25, .25), { act: 'cheer', house, role: roles[i], fam }); if (!p) return; fam.push(p); p.from.copy(D); p.from.y += .5; spot_(house, xs[i] + sh + rr(-.25, .25), 8 + rr(-.4, .8) + (i === 1 ? 1.1 : 0), 1, p.to); p.fT = rr(.72, .95); p.arc = rr(2.2, 3.6); p.t = -.18 - i * .13; p.spin = -PI * 2 * (rng() < .75 ? 1 : 0); p.glowDir.set(-sin(yaw), .45, -cos(yaw)); p.vis = false;
        const small = k === 'kid' || k === 'girl' || k === 'dog'; p.block = heap(D, p.to, small ? 11 : 15, -p.t - .05, small ? 1.35 : 1.7, small ? .55 : 1.1, small ? 1 : 1.25); if (k !== 'dog') { if (!joy && !p.elf && !ctx.route?.place?.wings && rng() < .8 && k !== 'kid') p.give('bow', { bone: 'head', off: hatOff(p), rot: [-.1, 0, rr(-.3, .3)], s: k === 'girl' ? 1.1 : 1.3, c: '#ffffff' }); if (rng() < .75) p.give('tinsel', { bone: 'chest', off: [0, p.k.J[10] - p.k.J[7] - .02, 0], rot: [.12, 0, rr(-.15, .15)], s: k === 'girl' || k === 'kid' ? .72 : 1 }); } });
    } else if (verdict === 'wreck' || verdict === 'wrongCoal') {
      const adults = ['dad', 'burly', 'mum', 'grandpa', 'teen', 'grandma'], n = verdict === 'wreck' ? (rng() < .45 ? 2 : 1) : 2, i0 = Math.floor(rng() * adults.length), fam = [];
      for (let i = 0; i < n; i++) { const k = i === 0 ? adults[i0] : (rng() < .5 ? 'girl' : adults[(i0 + 2) % adults.length]); spot_(house, (i ? 2.3 : -.3) + rr(-.3, .3), 8.2 + rr(-.2, .6), 1, tmp); const p = spawn(k, tmp, yaw + rr(-.12, .12), { act: 'wreck', house, fam, role: 'charred' }); if (!p) continue; fam.push(p); p.hold = verdict === 'wrongCoal' && i === 0 ? 'umbrella' : (rng() < .6 ? 'mug' : 'brush'); p.t = -i * .12; p.soot = 1; p.blast = 1; p.burn = rng() < .7; p.glowDir.set(-sin(yaw), .5, -cos(yaw)); p.pose(P.stiff); for (let j = 0; j < NC; j++) p.X[j] = p.T[j]; p.kick('cx', -5).kick('hx', -6).kick('rx', -9);
        if (p.hold === 'mug') p.give('mug', { off: [0, -.13, .07] }); if (p.hold === 'brush') p.give('brush', { off: [-.02, -.12, .05], rot: [1.2, 0, .6] }); if (p.hold === 'umbrella') p.give('umbrella', { bone: 'haL', rot: [.10, 0, -.12], s: 1.35 }).up = true; if (verdict === 'wrongCoal' && i > 0 && k !== 'grandpa') p.give('party', { bone: 'head', off: hatOff(p, .07), rot: [-.08, 0, .16], s: 1.35 }); }
    } else if (verdict === 'wrongGift') {
      const k = ['burly', 'dad', 'grandma', 'teen', 'grandpa', 'mum'][Math.floor(rng() * 6)]; const p = spawn(k, D, yaw, { act: 'dance', house, role: 'smug' }); if (p) { p.from.copy(D); p.from.y += .5; spot_(house, rr(-.6, .6), 8.2, 1.2, p.to); p.to.y += .62; p.fT = .85; p.arc = 2.8; p.t = -.2; p.spin = -PI * 2; p.vis = false; p.glowDir.set(-sin(yaw), .45, -cos(yaw)); tmp.copy(p.to); tmp.y -= .62; p.block = heap(D, tmp, 16, .15, 1.9, .7, 1.2); p.give('bow', { bone: 'head', off: hatOff(p), s: 1.3 }); }
    }
  }
  function onShock(e) {
    const { pos, radius = 20, strength = 1, kind } = e; if (!pos) return; const coal = kind === 'coal', near = radius * .32;
    for (const p of people) {
      if ((p.act === 'cheer' || p.act === 'wreck' || p.act === 'dance') && p.t < 3) continue; const dx = p.pos.x - pos.x, dz = p.pos.z - pos.z, d = Math.hypot(dx, dz) || 1; if (d > radius * 1.7) continue; const k = strength * (1 - d / (radius * 1.8)); if (k < .4) { p.kick('hx', -3 * k).kick('hz', rr(-3, 3) * k); p.wind.set(dx / d, 0, dz / d).multiplyScalar(8 * k); continue; } p.wind.set(dx / d, 0, dz / d).multiplyScalar(9 * k + 4); p.glowDir.set(-dx / d, .35, -dz / d); p.glow = coal ? .7 * k : 1.3 * k + .3; if (coal) { if (d < 19) { const q = clamp(1.5 - d / 15); p.soot = max(p.soot, q * .95); p.ember = q * .8; if (q > .6) p.blast = 1; } } else p.glit = max(p.glit, clamp(k + .35)); p.kick('sq', -2 * k).kick('hx', -5 * k).kick('hz', rr(-5, 5) * k);
      if (p.act === 'sing') { p.kick('cx', -4 * k); continue; } if (p.act === 'ladder') { p.act = 'windmill'; p.t = 0; for (const q of p.props) if (q.name === 'ladder') { p.propM(q, M4); M4.decompose(q.pos, q.q, v1); q.fall = 1; q.vel.set(dx / d * 3, 1.5, dz / d * 3); q.av.set(rr(-1, 1), rr(-1, 1), rr(1.5, 2.5)); q.lad = 1; } continue; }
      if (p.act === 'seated' || p.act === 'tumble' || p.act === 'windmill') continue; if (d < near && strength >= 1) { bowl(p, dx / d, dz / d, k); continue; }
      p.act = 'shield'; p.t = 0; p.walk = 0; p.yaw = Math.atan2(-dx, -dz); if (p.props.length) for (const q of p.props) if (q.bone === B.haR || q.bone === B.haL) p.drop(q.name);
    }
    // nearby neighbours come out to look, and get a face full of it
    const hs = ctx.route?.houses; if (!hs || strength < .8) return; let n = 0; const cand = hs.filter((h) => !h.served && !h.pending && h.group && h !== e.house).map((h) => ({ h, d: h.group.position.distanceTo(pos) })).filter((c) => c.d > 9 && c.d < radius * 1.6 + 14).sort((a, b) => a.d - b.d);
    for (const c of cand) { if (n >= (Q ? 2 : 1)) break; if (people.some((p) => p.house === c.h)) continue; if (c.h.group.position.z > ctx.camera.position.z - 6) continue; n++; c.h.group.updateWorldMatrix(true, false); const D = door(c.h, new V3()), L = new V3(); spot_(c.h, rr(-1.6, 1.6), 7.8 + rr(0, .8), 1, L); const p = spawn(FAM[Math.floor(rng() * 8)], D, houseYaw(c.h), { act: 'shield', house: c.h }); if (!p) break; p.from.copy(D); p.from.y = 0; p.to.copy(L); p.walk = .55; p.t = -.1 - n * .12; const dx = L.x - pos.x, dz = L.z - pos.z, d = Math.hypot(dx, dz); p.wind.set(dx / d, 0, dz / d).multiplyScalar(9); p.glowDir.set(-dx / d, .35, -dz / d); p.glow = coal ? .4 : 1.1; if (!coal) p.glit = .8; p.late = Math.atan2(-dx, -dz); }
  }
  function bowl(p, nx, nz, k) { p.act = 'tumble'; p.t = 0; p.from.copy(p.pos); p.to.set(p.pos.x + nx * rr(2, 3.6) * (.6 + k * .5), p.y0, p.pos.z + nz * rr(2, 3.6) * (.6 + k * .5)); p.fT = rr(.75, 1.05); p.arc = rr(1.2, 2.3); p.spin = (rng() < .5 ? 1 : -1) * PI * 2 * (rng() < .4 ? 2 : 1); for (const q of p.props) if (q.bone === B.haR || q.bone === B.haL) p.drop(q.name, 4); }
  function onSplat(e) { if (!e.pos) return; for (const p of people) { if ((p.act === 'cheer' || p.act === 'wreck' || p.act === 'dance') && p.t < 2) continue; const dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z, d = Math.hypot(dx, dz) || .1; if (d < 5.5) { if (e.kind === 'coal') { p.soot = max(p.soot, .7); p.ember = .7; } else p.glit = 1; if (p.act === 'sing') { p.kick('cz', 5).kick('hx', -7); continue; } bowl(p, dx / d, dz / d, 1); } else if (d < 14 && p.act !== 'sing') { p.kick('hx', -5).kick('sq', -2); p.lookT = 1.2; } } }
  ctx.bus.on('hit', onHit); ctx.bus.on('shock', onShock); ctx.bus.on('splat', onSplat);
  const clear = () => { while (people.length) retire(people.pop()); for (const b of blocks) if (b.on) freeBlock(b); seen.clear(); }; ctx.bus.on('run:start', () => clear());

  // people who were outside anyway
  const seen = new Map(); let ambT = 0; const COATS = [['#b3202a', '#f4e6c8'], ['#1f6b4a', '#ffd36b'], ['#2b4a9e', '#f2f2f2'], ['#7a2f6b', '#ffd9a8']];
  function vignette(type, pos, yaw, house) {
    if (type === 'carol') { const g = ['dad', 'grandma', 'burly', 'mum', 'teen', 'girl']; const i0 = Math.floor(rng() * 6); for (let i = 0; i < 3; i++) { const a = (i - 1) * 1.05; tmp.set(pos.x + cos(yaw) * a - sin(yaw) * (i === 1 ? -.35 : 0), pos.y, pos.z - sin(yaw) * a - cos(yaw) * (i === 1 ? -.35 : 0)); const k = g[(i0 + i * 2 + (i === 1 ? 1 : 0)) % 6], c = COATS[(i0 + i) % 4], p = spawn(k, tmp, yaw + a * -.18, { act: 'sing', group: i, house, coat: c[0], coat2: c[1] }); if (!p) return; const j = p.k.J; if (k !== 'grandpa') { p.hat = true; const u = p.k.u; p.give('beanie', { bone: 'head', off: [0, u.hc[1] + .13 - j[10], u.hc[2] - j[11] - .035], rot: [-.12, 0, 0], c: c[1], s: 1.12 }); } p.give('scarf', { bone: 'chest', off: [0, j[10] - j[7] - .04, .01], c: COATS[(i0 + i + 1) % 4][1], s: k === 'girl' ? .75 : k === 'burly' ? 1.25 : 1 }); p.give('book', { bone: 'chest', off: [0, .16 * (j[7] / 1.2), .47 + (k === 'burly' ? .1 : 0)], rot: [.75, 0, 0], s: 1.05 }); } }
    if (type === 'shovel') { const p = spawn(['burly', 'grandpa', 'dad'][Math.floor(rng() * 3)], pos, yaw, { act: 'shovel', house }); if (p) p.give('shovel', { off: [0, .55, 0], rot: [0, PI, 0] }).two = true; }
    if (type === 'ladder') { const p = spawn(['dad', 'grandpa', 'teen'][Math.floor(rng() * 3)], pos, yaw, { act: 'ladder', house }); if (p) { p.pos.y += 1.5; p.y0 = pos.y; p.give('ladder', { bone: 'root', off: [0, -1.5, .42], rot: [-.13, 0, 0] }); } }
    if (type === 'gawk') { const p = spawn(FAM[Math.floor(rng() * FAM.length)], pos, yaw, { act: 'idle', house }); if (p && p.kind === 'teen') p.give('phone', { off: [0, -.14, .06], rot: [-.9, 0, 0] }); else if (p && rng() < .5 && p.kind !== 'grandma' && p.kind !== 'dog') { p.give('mug', { off: [0, -.13, .07] }); p.hold = 'mug'; } }
  }
  function ambient(dt) {
    ambT -= dt; if (ambT > 0) return; ambT = .25; const hs = ctx.route?.houses; if (!hs) return; const cz = ctx.camera.position.z; let live = 0; for (const p of people) if (!p.role) live++;
    for (const h of hs) { if (seen.has(h) || h.served || !h.group) continue; const z = h.group.position.z; if (z > cz - 45 || z < cz - (Q ? 125 : 80)) continue; seen.set(h, 1); if (h.row === 1 && rng() < .75) continue; if (live > (Q ? 9 : 3) || free.length < 9) continue; const r = rng(); h.group.updateWorldMatrix(true, false); const yaw = houseYaw(h);
      if (r < .20) { spot_(h, rr(-2.5, 2.5), 9.2, 2, tmp2); vignette('carol', new V3(tmp2.x, 0, tmp2.z), h.info?.naughty ? yaw : yaw + rr(-.3, .3), h); live += 3; } else if (r < .36) { spot_(h, rr(-1, 3), 8.6, 1.2, tmp2); vignette('shovel', new V3(tmp2.x, 0, tmp2.z), yaw + rr(-.6, .6), h); live++; } else if (r < .48 && !h.info?.naughty) { local(h, 3.6, 0, 5.9, tmp2); vignette('ladder', new V3(tmp2.x, 0, tmp2.z), yaw + PI, h); live++; } else if (r < .66) { spot_(h, rr(-3, 3), 7.8, 1, tmp2); vignette('gawk', new V3(tmp2.x, 0, tmp2.z), yaw + rr(-.5, .5), h); live++; } }
    if (seen.size > 160) for (const k of seen.keys()) { if (!hs.includes(k)) seen.delete(k); }
  }

  // ------------------------------------------------------------------ frame
  const SEE = 60, SHADE = 35, CROWD = 12, INK = tone('#0a1230'); let frame = 0; const fwd = new V3(); const cast_ = new Array(32).fill(null); let cn = 0;
  function setQuality(q) { Q = q; for (const L of VERS) L.m.castShadow = q > 0; for (const k in PM) PM[k].m.castShadow = q > 1 && k !== 'star'; soup.castShadow = q === 1; pres.castShadow = q > 1; pres.geometry = boxes[q > 1 ? 1 : 0]; }
  function act(p, dt) {
    ACT[p.act](p, dt); if (p.act === 'shield' && p.late != null && p.t > (p.walk || 0)) { p.yaw = p.late; p.late = null; }
    const w = p.wind.length(); if (w > .05) { const lx = p.wind.x * cos(p.yaw) - p.wind.z * sin(p.yaw), lz = p.wind.x * sin(p.yaw) + p.wind.z * cos(p.yaw); const g = 1 + .35 * sin(p.t * 21 + p.ph); p.inc('hmx', -lz * .10 * g).inc('hmz', lx * .10 * g).inc('rx', lz * .14 * g).inc('rz', -lx * .14 * g).inc('tx', lz * .16 * g).inc('tz', -lx * .16 * g).inc('cx', lz * .015).inc('cz', -lx * .02); p.wind.multiplyScalar(exp(-dt * 1.15)); }
    else if (p.act !== 'cheer' && p.act !== 'tumble') p.inc('tx', .06 * sin(p.t * 1.7 + p.ph)).inc('hmx', .03 * sin(p.t * 1.3 + p.ph)); petLife(p); p.springs(dt);
  }
  function carry(p, q, dt) { // where a held or falling prop is now, into M4
    if (!q.fall) return p.propM(q, M4);
    if (q.fall === 1) { q.vel.y -= 12 * dt; q.pos.addScaledVector(q.vel, dt); q1.setFromEuler(e1.set(q.av.x * dt, q.av.y * dt, q.av.z * dt)); q.q.premultiply(q1); const fl = q.lad ? .1 : .07; if (q.pos.y < p.y0 + fl) { q.pos.y = p.y0 + fl; if (abs(q.vel.y) > 1.2 && !q.lad) { q.vel.y *= -.35; q.vel.x *= .6; q.vel.z *= .6; q.av.multiplyScalar(.5); } else q.fall = 2; } if (q.lad) q.lt = (q.lt || 0) + dt; }
    return M4.compose(q.pos, q.q, v1.setScalar(q.s * p.scale));
  }
  function blob(n, x, y, z, r, a) { const o = n * 4, A = fA.array, K = fB.array, C = fC.array; A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = r; K[o] = 3; K[o + 1] = K[o + 2] = 0; K[o + 3] = 1; C[o] = INK.r; C[o + 1] = INK.g; C[o + 2] = INK.b; C[o + 3] = a; return n + 1; }
  function smoke(n, dt) { // every living puff, written behind the blobs
    const A = fA.array, K = fB.array, C = fC.array; for (const f of puffs) { if (!f.on) continue; f.t += dt; if (f.t >= f.T) { f.on = false; continue; } const u = f.t / f.T, v = f.v, p = f.p, d = exp(-f.drag * dt), w = 1 - u, o = n++ * 4; v.x *= d; v.y *= d; v.z *= d; p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt; f.r += f.w * dt;
      A[o] = p.x; A[o + 1] = p.y; A[o + 2] = p.z; A[o + 3] = f.s0 + (f.s1 - f.s0) * (1 - w * w); K[o] = f.k; K[o + 1] = f.r; K[o + 2] = f.seed; K[o + 3] = f.sq; C[o] = f.c.r; C[o + 1] = f.c.g; C[o + 2] = f.c.b; C[o + 3] = f.a * min(1, u * 9) * w ** (f.k ? .8 : 1.3); }
    return n;
  }
  function update(dt) {
    dt = min(dt ?? ctx.dt, .05); uT.value = ctx.time; const cam = ctx.camera.position, cz = cam.z, q = min(ctx.quality ?? 2, START); if (q !== Q) setQuality(q); ambient(dt); frame++; ctx.camera.getWorldDirection(fwd);
    const see2 = Q ? 1e9 : SEE * SEE, shade2 = Q > 1 ? 1e9 : Q ? SHADE * SHADE : 0, lodA = ctx.debug?.resFar ? 0 : Q > 1 ? 1600 : 0, lodB = Q > 1 ? 1e9 : Q ? 484 : 0; cn = 0;
    for (let i = people.length - 1; i >= 0; i--) {
      const p = people[i]; if (p.pos.z > cz + 25 && p.t > 0) { drop(i); continue; } p.t += dt; p.blink = p.blinkR = 0; if (p.t < -.0 && !p.landed) p.vis = false;
      const dx = p.pos.x - cam.x, dz = p.pos.z - cz, d2 = p.d2 = dx * dx + dz * dz; if (d2 > see2) { p.rigged = false; continue; } // phones: nobody out there yet
      if (d2 < 11025 || p.act === 'cheer' || p.act === 'wreck' || ((p.row + frame) & 3) === 0 || !p.rigged) act(p, dt);
      if (p.vis && (Q > 1 || dx * fwd.x + dz * fwd.z > -4)) { let j = cn++; for (; j > 0 && cast_[j - 1].d2 > d2; j--) cast_[j] = cast_[j - 1]; cast_[j] = p; } // nearest first: they get the shadows and, on phones, the seats
    }
    if (!Q) cn = min(cn, CROWD - 2 * (ctx.shed || 0));
    for (const L of VERS) L.n = L.near = 0; for (const L of PROPS) L.n = 0; sv = svNear = 0; tex.updateRanges.length = 0; let mid = 0, bn = 0;
    for (let i = 0; i < cn; i++) {
      const p = cast_[i]; p.rigged = true; q1.setFromAxisAngle(UPV, p.yaw); p.M.compose(p.pos, q1, v1.setScalar(Q ? p.scale : p.scale * clamp((SEE - sqrt(p.d2)) / 3, .05, 1))); p.rig(); p.range.start = p.row * SW * 4; p.range.count = SW * 4; tex.updateRanges.push(p.range);
      const L = p.k.lod[p.d2 < lodA ? 0 : p.d2 < lodB && (Q > 1 || mid++ < 3) ? 1 : 2]; if (L.n < CAP) { L.m.setMatrixAt(L.n, p.M); L.row.array[L.n++] = p.row; if (p.d2 < shade2) L.near++; }
      for (const h of p.props) { carry(p, h, dt); col.copy(h.col); if (p.soot > .5) col.multiplyScalar(h.name === 'umbrella' || h.name === 'party' ? .8 : .45); if (Q < 2) pour(LP[h.name], M4, col); else { const m = PM[h.name]; if (m.n < m.m.instanceMatrix.count) { m.m.setMatrixAt(m.n, M4); m.m.setColorAt(m.n++, col); } } } if (p.d2 < shade2) svNear = sv;
      if (Q < 2 && bn < NS) { const up = max(0, p.pos.y), far = Q ? ss(30, 38, sqrt(p.d2)) : 1; if (far > .02 && up < 6 && p.act !== 'ladder') bn = blob(bn, p.pos.x, .05, p.pos.z, (p.k.small ? .85 : 1.15) * (1 - up * .09), .8 * far * (1 - up / 6)); }
    }
    for (const L of VERS) { L.m.count = L.n; if ((L.m.visible = L.n > 0)) { L.upM(0, L.n * 16); L.upR(0, L.n); } } for (const L of PROPS) { L.m.count = L.n; if ((L.m.visible = L.n > 0)) { L.upM(0, L.n * 16); L.upC(0, L.n * 3); } } if (cn) tex.needsUpdate = true;
    if ((soup.visible = sv > 0)) { sg.drawRange.count = sv; for (const up of sUp) up(0, sv * 3); }
    heaps(dt);
    if (Q < 2) for (const b of blocks) if (b.on && bn < NS) bn = blob(bn, b.x, .04, b.z, b.r, .8 * clamp(b.t * 1.6 - .4));
    if (pLive || bn) { const n = pLive ? smoke(bn, dt) : bn; pLive = n - bn;
      fg.instanceCount = n; for (const up of fUp) up(0, n * 4); const g = ctx.scene.fog; if (g) { fm.uniforms.fogColor.value.copy(g.color); fm.uniforms.fogDensity.value = g.density || .004; } } fmesh.visible = (pLive || bn) > 0;
  }
  const spot = new V3();
  function spotlight(house) { let best = null, bs = -1; for (const p of people) { if (p.house !== house || !p.rigged || !p.vis) continue; const s = (p.role === 'charred' ? 5 : p.role === 'smug' ? 5 : p.role === 'mug' ? 4 : p.role ? 3 : 1) + (p.landed ? 1 : 0) - (p.kind === 'dog' ? 2 : 0); if (s > bs) { bs = s; best = p; } } if (!best) return null; best.face_(spot); const v = spot.clone(); v.dir = new V3(sin(best.yaw), 0, cos(best.yaw)); v.person = best; return v; }
  return { update, spotlight, spawn, vignette, people, group, clear, kinds: Object.keys(KIND), P, tex };
}
