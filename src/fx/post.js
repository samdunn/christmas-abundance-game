// Post: HDR scene (half float, MSAA) -> bloom mip chain -> [streak] [AO] [DOF] -> ONE composite pass.
// Composite = motion blur + chromatic kick + bloom + filmic tone map + Bay grade + vignette + grain + sRGB.
//   post.render(dt)  post.setSize(w,h,dpr)  post.setScale(0.6..1)  post.dynamic(bool)
//   post.scale 0.6..1   post.level 0 full size, 1 reduced, 2 at the smallest size, 3 nothing left to give and still slow (lower ctx.quality)
//   post.capped true when the browser itself holds the frame rate (iPhone low power mode): resolution stays, nothing gets lowered any more
//   The scene is never drawn with more than CAP pixels, whatever the screen has. Steering is off on /dev/ pages and with ?dpr=.
//   post.kick({shake, flash, chroma, punch, color})   additive, all decay by themselves, sensible range 0..1
//   post.mood({bay, dawn, slow, speed, dof, focus, exposure})   targets, smoothed. speed 0..1, dof 0..1, focus in metres
// ctx.quality may change at any time: 0 phone (tile GPU: MSAA 2, quarter-res 4-level bloom, no depth reads), 1 laptop (MSAA 2), 2 desktop (MSAA 4, AO).
import * as THREE from 'three';
import { createSteer } from '../core/steer.js';

const VERT = /* glsl */`varying vec2 vUv; void main(){ vUv = position.xy*.5+.5; gl_Position = vec4(position.xy, 0., 1.); }`;

// a pixel that is not a number, or endless, counts as black here (comparisons, because min/max/clamp may let it through)
const OK = /* glsl */`vec3 ok(vec3 c, float m){ return vec3(c.r > 0. ? min(c.r, m) : 0., c.g > 0. ? min(c.g, m) : 0., c.b > 0. ? min(c.b, m) : 0.); }`;
const CAP = [.75e6, 1.3e6, 2.1e6], MSAA = [2, 2, 4];

// first downsample: 13 tap, soft-knee threshold, Karis-weighted so single hot pixels do not flicker
const PRE = /* glsl */`
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uPx; uniform vec4 uTh; // threshold, knee, veil, max
${OK}
vec3 g(vec2 o){ return ok(texture2D(tSrc, vUv + o*uPx).rgb, uTh.w); }
float kw(vec3 c){ return 1./(1.+max(c.r,max(c.g,c.b))); }
vec3 pre(vec3 c){ float b = max(c.r,max(c.g,c.b)); float s = clamp(b-uTh.x+uTh.y, 0., 2.*uTh.y); s = s*s/(4.*uTh.y+1e-4);
  return c*max(s, b-uTh.x)/max(b,1e-4) + c*uTh.z; }
void main(){
#ifdef LITE
  vec3 q0=g(vec2(-1,-1)), q1=g(vec2(1,-1)), q2=g(vec2(-1,1)), q3=g(vec2(1,1)); float w0=kw(q0), w1=kw(q1), w2=kw(q2), w3=kw(q3);
  vec3 r = (q0*w0+q1*w1+q2*w2+q3*w3)/(w0+w1+w2+w3);
#else
  vec3 a=g(vec2(-2,-2)), b=g(vec2(0,-2)), c=g(vec2(2,-2)), d=g(vec2(-1,-1)), e=g(vec2(1,-1)), f=g(vec2(-2,0)), h=g(vec2(0)),
       i=g(vec2(2,0)), j=g(vec2(-1,1)), k=g(vec2(1,1)), l=g(vec2(-2,2)), m=g(vec2(0,2)), n=g(vec2(2,2));
  vec3 q0=(d+e+j+k)*.25, q1=(a+b+h+f)*.25, q2=(b+c+i+h)*.25, q3=(f+h+m+l)*.25, q4=(h+i+n+m)*.25;
  float w0=.5*kw(q0), w1=.125*kw(q1), w2=.125*kw(q2), w3=.125*kw(q3), w4=.125*kw(q4);
  vec3 r = (q0*w0+q1*w1+q2*w2+q3*w3+q4*w4)/(w0+w1+w2+w3+w4);
#endif
  gl_FragColor = vec4(pre(r), 1.);
}`;
const DOWN = /* glsl */`
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uPx;
vec3 g(vec2 o){ return texture2D(tSrc, vUv + o*uPx).rgb; }
void main(){
#ifdef LITE
  vec3 r = (g(vec2(-1.,-1.))+g(vec2(1.,-1.))+g(vec2(-1.,1.))+g(vec2(1.,1.)))*.125 + g(vec2(0))*.5;
#else
  vec3 r = (g(vec2(-1,-1))+g(vec2(1,-1))+g(vec2(-1,1))+g(vec2(1,1)))*.125;
  r += (g(vec2(-2,-2))+g(vec2(2,-2))+g(vec2(-2,2))+g(vec2(2,2)))*.03125;
  r += (g(vec2(0,-2))+g(vec2(-2,0))+g(vec2(2,0))+g(vec2(0,2)))*.0625 + g(vec2(0))*.125;
#endif
  gl_FragColor = vec4(r, 1.);
}`;
const UP = /* glsl */`
varying vec2 vUv; uniform sampler2D tSrc, tBase; uniform vec2 uPx; uniform float uW, uS;
vec3 g(vec2 o){ return texture2D(tSrc, vUv + o*uPx).rgb; }
void main(){
#ifdef LITE
  vec3 r = (g(vec2(-.75,-.75))+g(vec2(.75,-.75))+g(vec2(-.75,.75))+g(vec2(.75,.75)))*4.;
#else
  vec3 r = g(vec2(0))*4. + (g(vec2(-1,0))+g(vec2(1,0))+g(vec2(0,-1))+g(vec2(0,1)))*2. + g(vec2(-1,-1))+g(vec2(1,-1))+g(vec2(-1,1))+g(vec2(1,1));
#endif
  gl_FragColor = vec4(texture2D(tBase, vUv).rgb*uW + r*(uS/16.), 1.);
}`;
const STREAK = /* glsl */`
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uPx; uniform float uT;
void main(){
  vec3 r = vec3(0.); float s = 0.;
  for (int i=-4;i<=4;i++){ float f = float(i), w = exp(-abs(f)*.42); vec3 c = texture2D(tSrc, vUv + vec2(f*uPx.x, 0.)).rgb;
    float b = max(c.r,max(c.g,c.b)); c *= max(0., b-uT)/max(b,1e-4); r += c*w; s += w; }
  gl_FragColor = vec4(r/s, 1.);
}`;

const DEPTH = /* glsl */`
uniform highp sampler2D tDepth; uniform vec2 uNF;
float viewZ(vec2 uv){ float d = textureLod(tDepth, uv, 0.).x; return uNF.x*uNF.y/(uNF.y - d*(uNF.y-uNF.x)); }`;

// half-res ambient obscurance, 10 spiral taps, normals rebuilt from depth
const AO = /* glsl */`
varying vec2 vUv; ${DEPTH} uniform vec2 uPx, uTan;
vec3 vp(vec2 uv){ return vec3((uv*2.-1.)*uTan, 1.)*viewZ(uv); }
void main(){
  vec3 p = vp(vUv); if (p.z > 110.) { gl_FragColor = vec4(1., p.z, 0., 1.); return; }
  vec3 px = vp(vUv+vec2(uPx.x,0.))-p, mx = p-vp(vUv-vec2(uPx.x,0.)), py = vp(vUv+vec2(0.,uPx.y))-p, my = p-vp(vUv-vec2(0.,uPx.y));
  vec3 dx = abs(px.z)<abs(mx.z)?px:mx, dy = abs(py.z)<abs(my.z)?py:my; vec3 n = cross(dy,dx); n /= max(length(n), 1e-7);
  float R = mix(.55, 2.2, smoothstep(12., 45., p.z)), rs = min(.09, R/p.z*.5/uTan.y);
  float a0 = 6.2831*fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715)))), o = 0.;
  for (int i=0;i<10;i++){ float t = (float(i)+.5)/10., an = a0+float(i)*2.39996; vec2 uv = vUv + vec2(cos(an)*uTan.y/uTan.x, sin(an))*rs*sqrt(t);
    vec3 v = vp(uv)-p; float d2 = dot(v,v); o += max(0., dot(v,n)-.0024*p.z)/(d2+.06*R)*smoothstep(R*R*1.6, 0., d2); }
  float ao = max(0., 1. - o*R*.24); gl_FragColor = vec4(mix(ao, 1., smoothstep(60., 110., p.z)), p.z, 0., 1.);
}`;
const AOB = /* glsl */`
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uPx;
void main(){ vec2 c = texture2D(tSrc, vUv).rg; float s = c.x, w = 1.;
  for (int y=-1;y<=2;y++) for (int x=-1;x<=2;x++){ vec2 q = texture2D(tSrc, vUv+(vec2(x,y)-.5)*uPx).rg; float k = exp(-abs(q.y-c.y)*(18./c.y)); s += q.x*k; w += k; }
  gl_FragColor = vec4(s/w, c.y, 0., 1.); }`;

// hero-shot depth of field: half-res golden-spiral disc, circle of confusion in alpha
const DOF = /* glsl */`
varying vec2 vUv; uniform sampler2D tSrc; ${DEPTH} ${OK} uniform vec2 uPx; uniform vec2 uFocus; // distance, strength
float coc(float z){ float d = z-uFocus.x; return clamp(sign(d)*max(abs(d)-uFocus.x*.34, 0.)/z*1.7, -1., 1.)*uFocus.y; } // a third of the distance stays sharp in front and behind: the whole Santa
void main(){
  float z0 = viewZ(vUv), c0 = coc(z0), R = 15.; vec3 s = ok(texture2D(tSrc, vUv).rgb, 64.); float w = 1., m = abs(c0);
  for (int i=1;i<52;i++){ float r = sqrt(float(i)/52.)*R, a = float(i)*2.39996; vec2 uv = vUv + vec2(cos(a),sin(a))*r*uPx;
    float z = viewZ(uv), c = coc(z); float k = abs(c)*R; if (z > z0) k = min(k, abs(c0)*R*2.); float q = smoothstep(r-1.5, r+1.5, k);
    vec3 t = ok(textureLod(tSrc, uv, 0.).rgb, 14.); q *= 1.+.35*max(t.r,max(t.g,t.b)); s += t*q; w += q; m = max(m, abs(c)*step(r, abs(c)*R)*.8); }
  gl_FragColor = vec4(s/w, m);
}`;

// the eye: how bright the whole picture is, read from the smallest bloom level in the VERTEX shader (3 vertices x 96 reads, no readback). A blast that would
// drown the street pulls the exposure down, a moment late so that the first hit of light stays white hot
const EYE_V = /* glsl */`varying vec2 vUv; varying float vEye; uniform sampler2D tEye; uniform vec3 uEye; uniform vec4 uFlash; // night level, strength, darkest
void main(){ vUv = position.xy*.5+.5; gl_Position = vec4(position.xy, 0., 1.); float L = 0.;
  for (int y=0;y<12;y++) for (int x=0;x<8;x++){ vec3 c = textureLod(tEye, (vec2(x, y)+.5)*vec2(.125, .0833), 0.).rgb; float m = max(c.r, max(c.g, c.b)); L += m/(1.+m*.35); }
  vEye = max(uEye.z, 1./(1.+max(0., L/96.-uEye.x)*uEye.y)); vEye = mix(vEye, 1., min(.6, uFlash.a*.7)); }`;
const FINAL = /* glsl */`
varying vec2 vUv; varying float vEye;
uniform sampler2D tScene, tBloom, tStreak;
uniform vec2 uSrcPx, uVan; uniform float uAspect, uTime, uBloom, uStreak, uBay, uDawn, uSlow, uBlur, uChroma, uPunch, uDofOn, uAOAmt, uExp, uVig, uGrain, uSharp;
uniform vec3 uShake; uniform vec4 uFlash;
#ifdef EXTRAS
uniform sampler2D tAO, tDof; ${DEPTH}
#endif
${OK}
// the scene, with a broken pixel replaced by a neighbour
vec3 at(vec2 p){ vec3 c = textureLod(tScene, p, 0.).rgb; if (!(c.r >= 0. && c.g >= 0. && c.b >= 0. && c.r+c.g+c.b < 6e4)) c = textureLod(tScene, p+uSrcPx*vec2(3., 2.), 0.).rgb; return ok(c, 64.); }
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float luma(vec3 c){ return dot(c, vec3(.2126,.7152,.0722)); }
vec3 film(vec3 x){ return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14), 0., 1.); }
// half per-channel (natural roll-off to white), half hue-preserving (reds stay red, gold stays gold)
vec3 tone(vec3 c){
  float p = max(c.r, max(c.g, c.b)); vec3 hue = c/max(p, 1e-5);
  hue = mix(hue, vec3(1.), smoothstep(3.5, 26., p)*.75);
  return mix(film(c), hue*film(vec3(p)).x, .56);
}
void main(){
  vec2 uv = (vUv - .5)*vec2(uAspect,1.); float cs = cos(uShake.z), sn = sin(uShake.z); uv = vec2(uv.x*cs-uv.y*sn, uv.x*sn+uv.y*cs)/vec2(uAspect,1.);
  uv = uv*(1.-uPunch) + .5 + uShake.xy;
  vec2 rc = uv-.5, ra = rc*vec2(max(uAspect*.62, .75),1.); float r2 = dot(ra, ra); vec3 c;
  vec2 co = rc*uChroma*(.25+r2*2.2);
#ifdef EXTRAS
  float z = 0.; vec2 d = uv - uVan, bo = vec2(0.);
  if (uBlur > .002) { z = viewZ(uv); bo = -d*uBlur*min(1., 26./z)*smoothstep(170., 90., z)*smoothstep(.10, .9, length(d*vec2(uAspect,1.)))*smoothstep(19., 30., z); }
  if (abs(bo.x)+abs(bo.y)+abs(co.x)+abs(co.y) > .0012) {
    float j = fract(52.9829189*fract(dot(gl_FragCoord.xy+fract(uTime*3.1)*37., vec2(.06711056,.00583715)))); vec3 ws = vec3(0.); c = vec3(0.); float sp = smoothstep(0., .004, abs(co.x)+abs(co.y));
    for (int i=0;i<9;i++){ float t = (float(i)+j)/9.; vec2 q = uv + bo*t + co*(t*2.-1.);
      vec3 w = mix(vec3(1.), clamp(vec3(1.6-t*3.2, 1.6-abs(t-.5)*3.6, t*3.2-1.6), 0., 1.), sp);
      if (uBlur > .002 && i > 0) w *= mix(1., smoothstep(18., 26., viewZ(q)), step(26., z));
      c += ok(textureLod(tScene, q, 0.).rgb, 40.)*w; ws += w; }
    c /= max(ws, vec3(1e-3));
  } else {
    c = at(uv);
    vec3 n = ok(textureLod(tScene, uv+vec2(uSrcPx.x,0.), 0.).rgb, 2.) + ok(textureLod(tScene, uv-vec2(uSrcPx.x,0.), 0.).rgb, 2.) + ok(textureLod(tScene, uv+vec2(0.,uSrcPx.y), 0.).rgb, 2.) + ok(textureLod(tScene, uv-vec2(0.,uSrcPx.y), 0.).rgb, 2.);
    vec3 b = min(c, 2.); c = max(c + clamp((b-n*.25)*uSharp, -.12*(b+.05), .12*(b+.05)), 0.);
  }
  if (uAOAmt > 0.) { float ao = texture2D(tAO, uv).r; ao = ao >= 0. ? min(ao, 1.) : 1.; float k = uAOAmt*(1.-smoothstep(.7, 1.6, luma(c))); c *= mix(vec3(1.), pow(vec3(ao), vec3(1.15, 1., .72)), k); }
  if (uDofOn > .5) { vec4 df = texture2D(tDof, uv); vec2 q = uSrcPx*2.9; vec3 soft = df.rgb*.24 + .19*(texture2D(tDof, uv+q).rgb + texture2D(tDof, uv-q).rgb + texture2D(tDof, uv+vec2(q.x,-q.y)).rgb + texture2D(tDof, uv+vec2(-q.x,q.y)).rgb); c = mix(c, mix(df.rgb, soft, smoothstep(.3, .6, df.a)), smoothstep(.04, .22, df.a)); }
#else
  c = at(uv);
  if (uChroma > .001) { c.r = at(uv-co).r; c.b = at(uv+co).b; }
#endif
  c = ok(c, 64.);
  float dim = 1.-vEye; c += texture2D(tBloom, uv).rgb*uBloom*(1.-.45*dim);
  vec3 st = vec3(0.);
#ifdef EXTRAS
  st = texture2D(tStreak, uv).rgb;
#else
  if (uStreak > .16) for (int i=-3;i<=3;i++) { float f = float(i); st += max(texture2D(tStreak, uv+vec2(f*.055,0.)).rgb-.05, 0.)*exp(-abs(f)*.55)*.30; } // phone: read a low bloom mip sideways
#endif
  float sl = luma(st); c += mix(st, sl*vec3(.30,.62,1.35), .42)*uStreak;
  // flash: white heat at the first instant, gold as it dies
  c += mix(uFlash.rgb, vec3(1.), smoothstep(.35, 1., uFlash.a))*uFlash.a*(1.5+1.2*uFlash.a)*(1.1-.5*r2);
  float vg = 1. - uVig*smoothstep(.12, .78, r2); c *= mix(vec3(vg), vec3(1.), vec3(0., .02, .09)*(1.-vg));
  c = tone(c*uExp*vEye);
  // grade in display space
  vec3 g = pow(max(c, 0.), vec3(1./2.2)); float L = luma(g);
  float sh = 1.-smoothstep(.0, .55, L), hi = smoothstep(.38, .95, L), by = .28 + .72*uBay;
  g += sh*(1.-sh*.35)*mix(vec3(-.030,.004,.040), vec3(.022,-.006,.030), uDawn*.8)*by;
  g += hi*vec3(.045,.012,-.055)*by*mix(1., .7, uDawn);
  g = mix(g, g*g*(3.-2.*g), .16 + .16*uBay + .10*uSlow + .30*dim);                       // contrast
  L = luma(g); g = max(mix(vec3(L), g, 1.04 + .12*uBay + .06*uSlow + .34*dim), 0.);       // saturation
  g += (hash(gl_FragCoord.xy + fract(uTime*7.13)*311.7) - .5)*(uGrain*(1.-.6*L) + .005);
  // display 2.2 -> exact sRGB
  vec3 l = pow(clamp(g, 0., 1.), vec3(2.2)); gl_FragColor = vec4(mix(l*12.92, 1.055*pow(l, vec3(1./2.4))-.055, step(.0031308, l)), 1.);
}`;

export function createPost(ctx) {
  const { renderer } = ctx; const H = THREE.HalfFloatType, L = THREE.LinearFilter;
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const quad = new THREE.Mesh(tri); quad.frustumCulled = false; quad.matrixAutoUpdate = false; const qs = new THREE.Scene(); qs.add(quad); qs.matrixWorldAutoUpdate = false; const qc = new THREE.Camera();
  const mk = (fragmentShader, uniforms, defines = {}, vertexShader = VERT) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const V2 = (x = 0, y = 0) => ({ value: new THREE.Vector2(x, y) }), F = (v) => ({ value: v }), T = () => ({ value: null });
  const nf = V2(.3, 900);
  const mPre = mk(PRE, { tSrc: T(), uPx: V2(), uTh: { value: new THREE.Vector4(1.05, .45, .018, 40) } });
  const mDown = mk(DOWN, { tSrc: T(), uPx: V2() }), mUp = mk(UP, { tSrc: T(), tBase: T(), uPx: V2(), uW: F(1), uS: F(1) }), mStreak = mk(STREAK, { tSrc: T(), uPx: V2(), uT: F(0) });
  const mAO = mk(AO, { tDepth: T(), uNF: nf, uPx: V2(), uTan: V2() }), mAOB = mk(AOB, { tSrc: T(), uPx: V2() });
  const mDof = mk(DOF, { tSrc: T(), tDepth: T(), uNF: nf, uPx: V2(), uFocus: V2(14, 1) });
  const U = { tScene: T(), tBloom: T(), tStreak: T(), tAO: T(), tDof: T(), tDepth: T(), uNF: nf, uSrcPx: V2(), uVan: V2(.5, .8), uAspect: F(1), uTime: F(0), uBloom: F(.85), uStreak: F(.2), uBay: F(0), uDawn: F(0), uSlow: F(0),
    uBlur: F(0), uChroma: F(0), uPunch: F(0), uDofOn: F(0), uAOAmt: F(0), uExp: F(1), uVig: F(.5), uGrain: F(.018), uSharp: F(.22), uShake: { value: new THREE.Vector3() }, uFlash: { value: new THREE.Vector4(1, .78, .36, 0) } };
  U.tEye = T(); U.uEye = { value: new THREE.Vector3(.035, 12, .38) }; const eyeK = [12, 7, 4], eyeMin = [.38, .42, .5], mFinal = mk(FINAL, U, { EXTRAS: 1 }, EYE_V);

  const c0 = renderer.getSize(new THREE.Vector2());
  let W = 0, Ht = 0, css = [c0.x || innerWidth, c0.y || innerHeight, renderer.getPixelRatio()], scale = 1, q = -1, rt = null, down = [], up = [], sk = [], ao = [], dof = null;
  const WT6 = [.19, .24, .23, .17, .11, .06], WT4 = [.32, .31, .23, .14]; let WT = WT6;
  const target = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: H, minFilter: L, magFilter: L, depthBuffer: false, generateMipmaps: false, ...o });
  const free = () => { rt?.depthTexture?.dispose(); rt?.dispose(); for (const t of [...down, ...up, ...sk, ...ao]) t.dispose(); dof?.dispose(); down = []; up = []; sk = []; ao = []; dof = rt = null; };
  const def = (m, name, on) => { if ((name in m.defines) === on) return; if (on) m.defines[name] = 1; else delete m.defines[name]; m.needsUpdate = true; };
  // ---- steering: who is slow, the card (smaller picture) or the page (same picture, less work)? The thinking is in core/steer.js
  const gl = renderer.getContext(), S = createSteer({ size: () => scale, resize: (v) => api.setScale(v), cpu: () => ctx.debug?.ft?.cpu || 0, period: () => ctx.debug?.pace?.period || 1000 / 60, low: () => q <= 0, shed: (n) => { ctx.shed = n; } }); let ask = false;
  function fence(t0) { // from the start of this frame until the card has finished it
    if (S.open > 1) return; let s = null; try { s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); } catch { /* lost context */ } if (!s) return; S.open++;
    const look = () => { const el = performance.now() - t0; let ok = false; try { ok = gl.getSyncParameter(s, gl.SYNC_STATUS) === gl.SIGNALED; } catch { /* lost */ } if (!ok && el < 300) return setTimeout(look, 1); if (ok) S.busy.push(el); S.open--; try { gl.deleteSync(s); } catch { /* lost */ } }; setTimeout(look, 1);
  }

  function build() {
    free(); const nq = Math.max(0, Math.min(2, ctx.quality ?? 2)); if (q >= 0 && nq !== q) { scale = 1; S.restart(); } q = nq; // another quality starts at its full size
    const [cw, ch, dpr] = css, k = Math.min(1, Math.sqrt(CAP[q] / Math.max(1, cw * ch * dpr * dpr))) * scale; W = Math.max(2, Math.round(cw * dpr * k)); Ht = Math.max(2, Math.round(ch * dpr * k)); U.uSharp.value = .22 + .30 * (1 - k); S.hold = Math.max(S.hold, .15);
    const lite = q <= 0;
    if (lite) rt = target(W, Ht, { samples: MSAA[0], depthBuffer: true, resolveDepthBuffer: false, resolveStencilBuffer: false });
    else rt = target(W, Ht, { samples: MSAA[q], depthBuffer: true, depthTexture: new THREE.DepthTexture(W, Ht, THREE.UnsignedIntType) });
    let w = W >> (lite ? 2 : 1), h = Ht >> (lite ? 2 : 1); const n = lite ? 4 : 6; WT = lite ? WT4 : WT6;
    for (let i = 0; i < n && h > 2 && w > 2; i++) { down.push(target(w, h)); up.push(target(w, h)); w >>= 1; h >>= 1; }
    if (!lite) for (let i = 0; i < 2; i++) sk.push(target(W >> 3, Ht >> 2));
    if (q >= 2) for (let i = 0; i < 2; i++) ao.push(target(W >> 1, Ht >> 1, { format: THREE.RGFormat }));
    for (const m of [mPre, mDown, mUp]) def(m, 'LITE', lite); def(mFinal, 'EXTRAS', !lite);
  }
  const run = (m, t) => { quad.material = m; renderer.setRenderTarget(t); renderer.render(qs, qc); };

  // state
  const now = { bay: 0, dawn: 0, slow: 0, speed: 0, dof: 0, focus: 14, exposure: 1 }, want = { ...now }, RATE = { bay: 5, dawn: 3, slow: 8, speed: 4, dof: 5, focus: 8, exposure: 4 };
  const k = { shake: 0, flash: 0, chroma: 0, punch: 0 }; const flashCol = new THREE.Color(1, .74, .30), dir = new THREE.Vector3();
  let t = 0, dyn = typeof location !== 'undefined' && !/\/dev\//.test(location.pathname) && !/[?&]dpr=/.test(location.search);

  const api = {
    setSize(w, h, dpr = 1) { css = [w, h, dpr]; build(); },
    setScale(s) { s = Math.min(1, Math.max(.4, s)); if (Math.abs(s - scale) < .005) return; scale = s; build(); },
    get scale() { return scale; }, get level() { return S.level; }, get capped() { return S.capped; }, steer: S, relief(gap) { if (dyn) S.relief(gap, ctx.debug?.ft?.last || 0); }, dynamic(b) { dyn = b; S.clear(); }, get target() { return rt; }, get eye() { return down[down.length - 1]; }, eyeK, now, uniforms: U, bloom: mPre.uniforms.uTh.value,
    // for the warm-up: [mesh, material, draws to the screen]. all = also what only the hero shot needs
    programs(all) { const lite = q <= 0; return [[quad, mPre], [quad, mDown], [quad, mUp], ...(lite ? [] : [[quad, mStreak]]), ...(q >= 2 ? [[quad, mAO], [quad, mAOB]] : []), ...(all && !lite ? [[quad, mDof]] : []), [quad, mFinal, true]]; },
    kick({ shake = 0, flash = 0, chroma = 0, punch = 0, color } = {}) {
      k.shake = Math.min(1.6, k.shake + shake); k.flash = Math.min(1.25, Math.max(k.flash, flash) + Math.min(k.flash, flash) * .3); k.chroma = Math.min(1.5, k.chroma + chroma); k.punch = Math.min(1.5, k.punch + punch);
      if (color !== undefined) flashCol.set(color); else flashCol.setRGB(1, .74, .30);
    },
    mood(m = {}) { for (const n in m) if (n in want && Number.isFinite(m[n])) want[n] = m[n]; },
    render(dt = 1 / 60) {
      const t0 = performance.now(); if (!rt || q !== Math.max(0, Math.min(2, ctx.quality ?? 2))) build();
      const cam = ctx.camera, R = Math.min(dt, .05), lite = q <= 0; t += R; if (dyn && !document.hidden) ask = S.frame(t0); else { ask = false; S.last = t0; S.clear(); }
      for (const n in now) now[n] += (want[n] - now[n]) * (1 - Math.exp(-RATE[n] * R));
      if (t < .1) Object.assign(now, want);
      k.shake *= Math.exp(-5.5 * R); k.flash *= Math.exp(-6.5 * R); k.chroma *= Math.exp(-4.2 * R); k.punch *= Math.exp(-6 * R);
      const pr = renderer.autoClear, pi = renderer.info.autoReset; renderer.info.autoReset = false; renderer.info.reset();
      renderer.autoClear = true; renderer.setRenderTarget(rt); renderer.render(ctx.scene, cam);
      renderer.autoClear = lite; // tile GPUs like a cleared target, desktop does not care

      // bloom
      mPre.uniforms.tSrc.value = rt.texture; mPre.uniforms.uPx.value.set(1 / W, 1 / Ht); run(mPre, down[0]);
      for (let i = 1; i < down.length; i++) { mDown.uniforms.tSrc.value = down[i - 1].texture; mDown.uniforms.uPx.value.set(1 / down[i - 1].width, 1 / down[i - 1].height); run(mDown, down[i]); }
      const n = down.length; let last = down[n - 1].texture;
      for (let i = n - 2; i >= 0; i--) { const u = mUp.uniforms; u.tSrc.value = last; u.tBase.value = down[i].texture; u.uPx.value.set(1 / down[i + 1].width, 1 / down[i + 1].height); u.uW.value = WT[i]; u.uS.value = i === n - 2 ? WT[n - 1] : 1; run(mUp, up[i]); last = up[i].texture; }
      let src = down[Math.min(2, n - 1)].texture;
      const tan = Math.tan(cam.fov * Math.PI / 360) / (cam.zoom || 1);
      let useAO = false, useDof = false;
      if (!lite) {
        const su = mStreak.uniforms; src = down[1].texture;
        for (let i = 0; i < 3; i++) { su.tSrc.value = src; su.uT.value = i ? 0 : .55; su.uPx.value.set([1, 3.7, 13][i] / sk[0].width, 0); run(mStreak, sk[i & 1]); src = sk[i & 1].texture; }
        nf.value.set(cam.near, cam.far);
        useAO = q >= 2 && ctx.debug?.ao !== false;
        if (useAO) { const u = mAO.uniforms; u.tDepth.value = rt.depthTexture; u.uPx.value.set(1 / ao[0].width, 1 / ao[0].height); u.uTan.value.set(tan * cam.aspect, tan); run(mAO, ao[0]);
          mAOB.uniforms.tSrc.value = ao[0].texture; mAOB.uniforms.uPx.value.copy(u.uPx.value); run(mAOB, ao[1]); U.tAO.value = ao[1].texture; }
        useDof = now.dof > .02;
        if (useDof) { dof ??= target(W >> 1, Ht >> 1); const u = mDof.uniforms; u.tSrc.value = rt.texture; u.tDepth.value = rt.depthTexture; u.uPx.value.set(1 / dof.width, 1 / dof.height); u.uFocus.value.set(now.focus, Math.min(1.5, now.dof)); run(mDof, dof); U.tDof.value = dof.texture; }
      }
      U.tEye.value = down[n - 1].texture; U.uEye.value.y = eyeK[q]; U.uEye.value.z = eyeMin[q];
      U.uAOAmt.value = useAO ? .85 : 0; U.uDofOn.value = useDof ? 1 : 0;

      // vanishing point of the flight direction, for the motion blur
      const v = ctx.run?.sleigh?.vel; if (v && v.lengthSq() > 1) dir.copy(v); else dir.set(0, 0, -1);
      dir.transformDirection(cam.matrixWorldInverse); const fwd = -dir.z; if (fwd > .2) U.uVan.value.set(.5 + dir.x / fwd / (tan * cam.aspect) * .5, .5 + dir.y / fwd / tan * .5);
      const sp = now.speed * Math.min(1, Math.max(0, (fwd - .35) * 2.5)) * (1 - now.slow * .8);
      U.tScene.value = rt.texture; U.tDepth.value = lite ? null : rt.depthTexture; U.tBloom.value = last; U.tStreak.value = src; U.uSrcPx.value.set(1 / W, 1 / Ht); U.uAspect.value = W / Ht; U.uTime.value = t % 97;
      U.uBay.value = now.bay; U.uDawn.value = now.dawn; U.uSlow.value = now.slow; U.uExp.value = now.exposure;
      U.uBloom.value = .72 + .45 * now.bay + .15 * now.slow; U.uStreak.value = .10 + .85 * now.bay * now.bay + .35 * k.flash; U.uBlur.value = sp * sp * .075 + sp * .018 + k.punch * .06; // only really bites at boost speed
      U.uChroma.value = k.chroma * .009 + sp * .0008;
      const s = k.shake * k.shake; U.uShake.value.set(Math.sin(t * 71.3) * .6 + Math.sin(t * 43.1 + 1.3) * .4, Math.sin(t * 63.7 + 4.2) * .6 + Math.sin(t * 51.9) * .4, Math.sin(t * 57.3 + 2.1) * .5).multiplyScalar(s * .008);
      U.uPunch.value = k.punch * .055 + s * .014; U.uVig.value = .46 + .16 * now.bay + .14 * now.slow; U.uFlash.value.set(flashCol.r, flashCol.g, flashCol.b, k.flash);
      renderer.autoClear = false; run(mFinal, null); S.sent += (performance.now() - t0 - S.sent) * .1; if (ask) fence(t0); renderer.autoClear = pr; renderer.info.autoReset = pi;
    },
    dispose() { free(); tri.dispose(); for (const m of [mPre, mDown, mUp, mStreak, mAO, mAOB, mDof, mFinal]) m.dispose(); },
  };
  build(); return api;
}
