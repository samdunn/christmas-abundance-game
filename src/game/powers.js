// Reindeer powers. Fly into an ornament, that reindeer rears up and does something unreasonable for a few seconds.
// const powers = createPowers(ctx)   after run, toss and route exist (hero may be a stub)
//   update(dt) every frame · reset() on run:start (also listens itself) · dress(chunk) / undress(chunk) are safe no-ops kept for the route
//   fixKind(house, kind) -> kind    Vixen: call it inside toss; with automatic gift or coal (settings.own 0) toss.js throws by itself while she is on        scoreMult() -> 1|2    Dancer & Prancer: multiply points with it
//   aim() -> x of the next pickup or null (for the autopilot)         start(name) for tests and cheats      active(name) -> seconds left
// Bus out: 'pickup' {name, label, color, pos}   'power' {name, label, color, dur, on}   plus 'shock' and 'say'.
// Draw calls: pickups 4 + ribbons 1 + bulbs 1 + gifts 1 + thunder wave 1. All pooled, all hidden when idle.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createPickups, LOOK, CELL, Build, mat4, fxMaterial, PREMUL } from '../world/pickups.js';

const TAU = Math.PI * 2, clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const backOut = (x, s = 1.9) => { x = clamp(x) - 1; return x * x * ((s + 1) * x + s) + 1; };
const V3 = THREE.Vector3;

// seconds each one lasts, who acts (index in the team, rear left first), what Santa does about it
const POWER = {
  blitzen: { dur: 6, deer: [2], santa: 'armsWide' }, cupid: { dur: 3, deer: [4], santa: 'point' }, comet: { dur: 2.6, deer: [3], santa: 'noLook' }, dasher: { dur: 4, deer: [6], santa: 'laugh' },
  vixen: { dur: 7, deer: [5], santa: 'checkList' }, donner: { dur: 2.4, deer: [0], santa: 'dustHands' }, dancer: { dur: 8, deer: [1, 7], santa: 'armsWide' },
};
const NAMES = Object.keys(POWER);
const SAY = {
  blitzen: [['elf', 'BLITZEN IS LIVE! BLITZEN IS LIVE!'], ['elf', 'He is plugged in! BLITZEN IS PLUGGED IN!'], ['santa', 'Everybody gets lights.']],
  cupid: [['elf', 'CUPID HAS TONE! HEARTS AWAY!'], ['santa', 'Love finds a way. I added guidance.'], ['elf', 'Eight hearts, no brakes!']],
  comet: [['elf', 'COMET CALLED IT IN! LOOK UP!'], ['mrs', 'Comet, that is not regulation size.'], ['santa', 'Sign here.']],
  dasher: [['elf', 'DASHER FOUND THE OTHER PEDAL!'], ['santa', 'Hold the cocoa.'], ['mrs', 'You are over the snow limit, dear.']],
  vixen: [['elf', 'VIXEN HAS THE LIST! PRESS ANYTHING!'], ['mrs', 'Vixen read it twice, dear. Just throw.'], ['santa', 'She checks it. I throw it.']],
  vixenThrows: [['elf', 'VIXEN HAS THE LIST! JUST POINT!'], ['mrs', 'Vixen read it twice, dear. Just point.'], ['santa', 'You point. She does the rest.']],
  donner: [['elf', 'DONNER IS STOMPING! BRACE THE GINGERBREAD!'], ['santa', 'That was a warning hoof.'], ['mrs', 'My good plates, Donner!']],
  dancer: [['elf', 'DANCER AND PRANCER HAVE THE STREET! DOUBLE POINTS!'], ['santa', 'Everybody dance. That is an order.'], ['elf', 'The houses are doing the thing!']],
  milk: [['santa', 'Mission fuel.'], ['santa', 'Still warm. I respect that.'], ['santa', 'Oatmeal raisin. I will allow it.'], ['mrs', 'That is your ninth, dear.']],
};
const XMAS = [[1, .07, .05], [.08, 1, .22], [1, .60, .08], [.08, .70, 1], [1, .16, .80]];

const GIFTBEAM = [1, .70, .20], COALBEAM = [1, .07, .05];
export function createPowers(ctx) {
  const { scene, bus } = ctx, r = ctx.run, S = r.sleigh, q0 = (ctx.quality ?? 1) <= 0, rng = ctx.rng.fork(), P = createPickups(ctx), quads = P.quads, rr = P.rr, rnd = P.rnd, uTime = P.uTime; const FAR = new THREE.Sphere(new V3(), Infinity);
  const left = {}, hist = {}; for (const n of NAMES) { left[n] = 0; hist[n] = 9; } // seconds left, seconds since it started
  let guard = 0; const v0 = new V3(), v1 = new V3(), v2 = new V3(), v3 = new V3();
  const right = (h) => h.info.naughty ? 'coal' : 'gift', alive = (h) => !!h && !h.served && !!h.group.parent;
  const live = () => r.active && !r.over && !ctx.chase?.hero?.on;

  /* ================================================================== ribbons: bolts, satin trails, speed streaks, fire. Points live in a float texture */
  const RN = q0 ? 30 : 42, RP = 22, TW = RP + 1, rd = new Float32Array(TW * RN * 2 * 4), rt = new THREE.DataTexture(rd, TW, RN * 2, THREE.RGBAFormat, THREE.FloatType), rUsed = new Uint8Array(RN); rt.needsUpdate = true;
  const rg = (() => { const p = [], ix = []; for (let i = 0; i < RN; i++) for (let k = 0; k < RP; k++) { const b = p.length / 3; p.push(i, k, -1, i, k, 1); if (k < RP - 1) ix.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.boundingSphere = FAR; return g; })();
  const K = { off: 0, bolt: 1, satin: 2, streak: 3, wire: 4, fire: 5 };
  const rm = new THREE.Mesh(rg, fxMaterial({ uPts: { value: rt }, uTime }, /* glsl */`
uniform highp sampler2D uPts; uniform float uTime; varying vec2 vQ; varying vec4 vC; varying vec4 vK;
void main(){
  int row = int(position.x + .5)*2, k = int(position.y + .5); vec4 m = texelFetch(uPts, ivec2(${RP}, row), 0); if (m.x < .5) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec4 p = texelFetch(uPts, ivec2(k, row), 0); vec3 a = texelFetch(uPts, ivec2(max(k - 1, 0), row), 0).xyz, b = texelFetch(uPts, ivec2(min(k + 1, ${RP - 1}), row), 0).xyz;
  vec3 d = b - a; if (dot(d, d) < 1e-6) d = vec3(0., 0., 1.); d = normalize(d); vec3 side = cross(d, normalize(cameraPosition - p.xyz)); side /= max(length(side), .12); float u = float(k)/${(RP - 1).toFixed(1)}, w = p.w, tw = 1.;
  if (m.x > 1.5 && m.x < 2.5) { float ph = u*9. - uTime*5. + m.y*6.; tw = cos(ph); w *= .34 + .66*abs(tw); vec3 up = cross(side, d); p.xyz += up*sin(ph*.8)*p.w*.35; }
  vec4 mvPosition = viewMatrix * vec4(bendWorld(p.xyz + side*position.z*w), 1.); gl_Position = projectionMatrix * mvPosition; vQ = vec2(position.z, u); vC = texelFetch(uPts, ivec2(k, row + 1), 0); vK = vec4(m.x, m.y, m.z, tw);
  #include <fog_vertex>
}`, /* glsl */`
uniform float uTime; varying vec2 vQ; varying vec4 vC; varying vec4 vK;
float h1(float p){ return fract(sin(p*91.7)*43758.5453); } float n1(float p){ float i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(h1(i), h1(i+1.), f); }
void main(){
  float x = vQ.x, a = vC.a, add = 1.; vec3 c = vC.rgb;
  if (vK.x < 1.5) { float core = exp(-x*x*46.), glow = exp(-x*x*5.) - .0067; c = c*glow*1.5 + mix(vec3(1.), c, .25)*core*7.; }
  else if (vK.x < 2.5) { add = 0.; float sh = .42 + .58*abs(vK.w); c *= sh*(vK.w < 0. ? .62 : 1.); c += vec3(1.,.9,.7)*pow(max(0., 1. - abs(x - .25)*2.4), 6.)*.5*sh; a *= 1. - smoothstep(.92, 1., abs(x)); }
  else if (vK.x < 3.5) c *= exp(-x*x*5.) - .0067;
  else if (vK.x < 4.5) { add = 0.; c *= .55 + .6*sqrt(max(0., 1. - x*x)); }
  else { float n = n1(vQ.y*9. - uTime*16. + vK.y*7. + x*1.7)*.6 + n1(vQ.y*23. - uTime*31. + x*4.)*.4; float e = exp(-x*x*(3. + vQ.y*5.)); float k = clamp(e*1.5 - vQ.y*.55 - n*.55, 0., 1.); c = mix(c*.55, mix(c, vec3(1.,.95,.75), .7)*3.4, k*k)*k; add = .85; a *= smoothstep(0., .25, k); }
  if (a < .003) discard; float f = fogK(); gl_FragColor = vec4(mix(c, fogC(), f*(1.-add))*a*(1.-f*add*.7), a*(1.-add));
}`, { ...PREMUL, side: THREE.DoubleSide })); rm.frustumCulled = false; rm.renderOrder = 5; rm.visible = false; scene.add(rm);
  const rib = (kind, seed = rnd() * 10) => { for (let i = 0; i < RN; i++) if (!rUsed[i]) { rUsed[i] = 1; const o = (i * 2 * TW + RP) * 4; rd[o] = kind; rd[o + 1] = seed; for (let k = 0; k < RP; k++) rd[(i * 2 * TW + k) * 4 + 3] = 0; return i; } return -1; };
  const ribKind = (i, kind) => { if (i >= 0) rd[(i * 2 * TW + RP) * 4] = kind; }, ribOff = (i) => { if (i >= 0) { rUsed[i] = 0; rd[(i * 2 * TW + RP) * 4] = 0; } return -1; };
  const pt = (i, k, x, y, z, w, c, g, a) => { if (i < 0) return; let o = (i * 2 * TW + k) * 4; rd[o] = x; rd[o + 1] = y; rd[o + 2] = z; rd[o + 3] = w; o += TW * 4; rd[o] = c[0] * g; rd[o + 1] = c[1] * g; rd[o + 2] = c[2] * g; rd[o + 3] = a; };

  /* ================================================================== bulbs: comically large Christmas lights */
  const BN = q0 ? 190 : 330, bulbG = (() => { const b = new Build(); b.add(new THREE.LatheGeometry([[.001, -.62], [.10, -.56], [.24, -.34], [.27, -.12], [.20, .06], [.14, .12]].map(([x, y]) => new THREE.Vector2(x, y)), q0 ? 7 : 9), { color: [1, 1, 1] }); b.add(new THREE.CylinderGeometry(.13, .15, .2, 7), { m: mat4(0, .2, 0), color: [.012, .05, .02] }); return b.done(); })();
  const bm = new THREE.InstancedMesh(bulbG, new THREE.MeshBasicMaterial({ vertexColors: true }), BN); bm.frustumCulled = false; bm.visible = false; bm.count = 0; bm.instanceMatrix.setUsage(THREE.DynamicDrawUsage); bm.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(BN * 3), 3); bm.instanceColor.setUsage(THREE.DynamicDrawUsage); scene.add(bm); let bn = 0; const BM = bm.instanceMatrix.array, BC = bm.instanceColor.array;
  function bulb(x, y, z, s, rz, c, g) { if (bn >= BN) return; const o = bn * 16, co = Math.cos(rz) * s, si = Math.sin(rz) * s; BM[o] = co; BM[o + 1] = si; BM[o + 2] = 0; BM[o + 3] = 0; BM[o + 4] = -si; BM[o + 5] = co; BM[o + 6] = 0; BM[o + 7] = 0; BM[o + 8] = 0; BM[o + 9] = 0; BM[o + 10] = s; BM[o + 11] = 0; BM[o + 12] = x; BM[o + 13] = y; BM[o + 14] = z; BM[o + 15] = 1; BC[bn * 3] = c[0] * g; BC[bn * 3 + 1] = c[1] * g; BC[bn * 3 + 2] = c[2] * g; bn++; }

  /* ================================================================== flying things: present (0), heart-seeker (1), coal (2) */
  const GN = 26, giftG = (() => {
    const b = new Build(), W = [1, 1, 1], ao = (x, y, z, nx, ny) => { const k = .72 + .28 * clamp(y * .5 + .55) + .08 * ny; return [k, k, k]; };
    b.add(new RoundedBoxGeometry(2, 1.8, 2, 2, .10), { part: 0, paint: ao }); b.add(new RoundedBoxGeometry(2.16, .46, 2.16, 2, .09), { m: mat4(0, .78, 0), part: 0, paint: (x, y, z, nx, ny) => ny > .5 ? [1.12, 1.12, 1.12] : [.86, .86, .86] });
    b.add(new THREE.BoxGeometry(.44, 1.84, 2.05), { part: 1, paint: ao }); b.add(new THREE.BoxGeometry(2.05, 1.84, .44), { part: 1, paint: ao }); b.add(new THREE.BoxGeometry(.46, .5, 2.2), { m: mat4(0, .78, 0), part: 1 }); b.add(new THREE.BoxGeometry(2.2, .5, .46), { m: mat4(0, .78, 0), part: 1 });
    for (let i = 0; i < 4; i++) { const g = new THREE.TorusGeometry(.36, .13, 6, 14); g.scale(1, .78, 1.5); b.add(g, { m: mat4(Math.cos(i * TAU / 4 + .5) * .42, 1.30, Math.sin(i * TAU / 4 + .5) * .42, 0, -(i * TAU / 4 + .5), .42), part: 1, paint: (x, y) => { const k = .7 + .3 * clamp((y - .9) * 1.4); return [k, k, k]; } }); } b.add(new THREE.IcosahedronGeometry(.24, 1), { m: mat4(0, 1.22, 0), part: 1, color: [1.1, 1.1, 1.1] });
    // heart fins at the back, a cone that means it at the front (-Z)
    const hs = new THREE.Shape(); hs.moveTo(0, -.62); hs.bezierCurveTo(-.30, -.38, -.78, -.12, -.78, .28); hs.bezierCurveTo(-.78, .62, -.52, .74, -.34, .74); hs.bezierCurveTo(-.14, .74, -.02, .58, 0, .42); hs.bezierCurveTo(.02, .58, .14, .74, .34, .74); hs.bezierCurveTo(.52, .74, .78, .62, .78, .28); hs.bezierCurveTo(.78, -.12, .30, -.38, 0, -.62);
    for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + TAU / 8, g = new THREE.ExtrudeGeometry(hs, { depth: .10, bevelEnabled: true, bevelThickness: .07, bevelSize: .07, bevelSegments: 1, curveSegments: 7 }); g.translate(0, .55, 0); b.add(g, { m: mat4(Math.cos(a + TAU / 4) * 1.15, Math.sin(a + TAU / 4) * 1.15, 1.05, 0, 0, a), part: 2, paint: (x, y, z) => { const k = z > 1.1 ? 1.35 : .8; return [1.1 * k, .13 * k, .30 * k]; } }); }
    b.add(new THREE.ConeGeometry(.86, 1.5, 16, 1), { m: mat4(0, 0, -1.7, -Math.PI / 2), part: 2, paint: (x, y, z) => z < -2.0 ? [1.4, .95, .3] : [.95, .05, .10] });
    // coal: facets and embers
    const c = new THREE.IcosahedronGeometry(1.05, 1), CP = c.attributes.position; for (let i = 0; i < CP.count; i++) { const x = CP.getX(i), y = CP.getY(i), z = CP.getZ(i), k = 1 + .22 * Math.sin(x * 5.1 + y * 3.3) * Math.cos(z * 4.7 + x); CP.setXYZ(i, x * k, y * k * .9, z * k); } c.computeVertexNormals(); let f = 0; b.add(c, { part: 3, paint: (x, y, z, nx, ny) => { const j = Math.floor(f++ / 3); if (j % 7 === 3) return [3.4, .85, .12]; const k = .030 + .085 * clamp(ny * .6 + .4) + (j % 3) * .012; return [k * .95, k, k * 1.25]; } }); return b.done();
  })();
  const gA = new THREE.InstancedBufferAttribute(new Float32Array(GN * 3), 3), gB = new THREE.InstancedBufferAttribute(new Float32Array(GN * 3), 3), gM = new THREE.InstancedBufferAttribute(new Float32Array(GN), 1); for (const a of [gA, gB, gM]) a.setUsage(THREE.DynamicDrawUsage); giftG.setAttribute('iColA', gA); giftG.setAttribute('iColB', gB); giftG.setAttribute('iMode', gM);
  const giftM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: 0 }); giftM.onBeforeCompile = (s) => {
    s.vertexShader = 'attribute float aPart, iMode; attribute vec3 iColA, iColB; varying vec3 vLoc; varying float vPart, vMode;\n' + s.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n vColor.rgb = aPart < .5 ? iColA*color : aPart < 1.5 ? iColB*color : color; vLoc = position; vPart = aPart; vMode = iMode;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed *= aPart < 1.5 ? step(iMode, 1.5) : aPart < 2.5 ? step(.5, iMode)*step(iMode, 1.5) : step(1.5, iMode);');
    s.fragmentShader = 'varying vec3 vLoc; varying float vPart, vMode;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
 if (vPart < .5) { vec3 n_ = abs(cross(dFdx(vLoc), dFdy(vLoc))); n_ /= max(length(n_), 1e-9); vec2 p_ = n_.x > .6 ? vLoc.zy : n_.y > .6 ? vLoc.xz : vLoc.xy; float d_; if (vMode > .5) d_ = smoothstep(.42, .5, abs(fract((p_.x + p_.y)*1.6) - .5)*2.); else { vec2 g_ = p_*2.6; g_.x += .5*mod(floor(g_.y), 2.); vec2 q_ = fract(g_) - .5; float a_ = atan(q_.y, q_.x); d_ = 1. - smoothstep(.20, .25, length(q_)*(1. + .28*cos(a_*5.))); } diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.,.90,.70)*dot(vColor.rgb, vec3(.5)) + vec3(.42,.36,.26), d_*.85); }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vPart > 2.5 ? max(vColor.rgb - .4, 0.)*2.4 : diffuseColor.rgb*.30;');
  };
  const gm = new THREE.InstancedMesh(giftG, giftM, GN); gm.frustumCulled = false; gm.visible = false; gm.count = 0; gm.castShadow = !q0; gm.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(gm); let gn = 0;
  const RED = [.80, .03, .05], GOLD = [1.0, .56, .10], GREEN = [.03, .36, .14], CREAM = [.95, .88, .74], PINK = [1.0, .26, .46], VIOLET = [.34, .08, .62]; const PAPERS = [[RED, GOLD], [GREEN, RED], [VIOLET, GOLD], [CREAM, RED]];
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _s = new V3(), _p = new V3(), _e = new THREE.Euler(), FWD = new V3(0, 0, -1), UP = new V3(0, 1, 0);
  function drawGift(pos, q, sx, sy, sz, mode, A, B) { if (gn >= GN) return; _m.compose(pos, q, _s.set(sx, sy, sz)); gm.setMatrixAt(gn, _m); gA.setXYZ(gn, A[0], A[1], A[2]); gB.setXYZ(gn, B[0], B[1], B[2]); gM.setX(gn, mode); gn++; }

  /* ================================================================== the thunder wave */
  const wU = { uZ: { value: 0 }, uX: { value: 0 }, uAmp: { value: 0 }, uTime }, wg = new THREE.PlaneGeometry(2, 1, q0 ? 56 : 96, 8); wg.translate(0, .5, 0); wg.boundingSphere = FAR;
  const wm = new THREE.Mesh(wg, fxMaterial(wU, /* glsl */`
uniform float uZ, uX, uAmp, uTime; varying vec2 vQ; varying vec3 vW2; varying float vH;
float h1(float p){ return fract(sin(p*91.7)*43758.5453); } float n1(float p){ float i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(h1(i), h1(i+1.), f); }
void main(){
  float x = position.x, v = position.y, X = x*48.; float n = n1(X*.35 + uTime*7.) * .5 + n1(X*.9 - uTime*11.)*.3 + n1(X*2.3)*.2; float H = (3.2 + 5.6*n)*uAmp*(1. - .55*x*x);
  vec3 w = vec3(uX + X, .1 + H*sin(v*1.75), uZ + x*x*17. - H*.62*(1. - cos(v*1.9)) + (n - .5)*1.6);
  vec4 mvPosition = viewMatrix * vec4(bendWorld(w), 1.); gl_Position = projectionMatrix * mvPosition; vQ = vec2(x, v); vW2 = w; vH = n;
  #include <fog_vertex>
}`, /* glsl */`
uniform float uAmp, uTime; varying vec2 vQ; varying vec3 vW2; varying float vH;
float h2(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1)))*43758.5453); } float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
void main(){
  float v = vQ.y, X = vW2.x; float n = n2(vec2(X*.55, v*3. - uTime*6.))*.6 + n2(vec2(X*1.7, v*7. - uTime*11.))*.4; float crest = smoothstep(.62, 1., v + (n-.5)*.35);
  vec3 c = mix(vec3(.10,.20,.62), vec3(.72,.86,1.25), smoothstep(.1, .9, v + (n-.5)*.5)); c = mix(c, vec3(1.5,1.6,1.9), crest);
  float z1 = abs(v - .52 - .42*(n2(vec2(X*.42 + uTime*3., floor(uTime*17.))) - .5)), z2 = abs(v - .30 - .36*(n2(vec2(X*.8 - uTime*2., floor(uTime*23.) + 9.)) - .5)); float arc = exp(-z1*z1*900.) + .7*exp(-z2*z2*1400.); c += vec3(1.7,1.25,.45)*arc*4.2; c += vec3(.5,.75,1.6)*exp(-z1*z1*40.)*.8;
  float a = clamp((.34 + .5*n + crest*.5)*smoothstep(0., .16, v)*(1. - smoothstep(.72, 1., abs(vQ.x))) + arc*.6, 0., 1.)*smoothstep(0., .25, uAmp); a *= 1. - smoothstep(.93, 1., v)*step(.45, n);
  if (a < .01) discard; float f = fogK(); gl_FragColor = vec4(mix(c, fogC(), f*.6)*a, a*.72);
}`, { ...PREMUL, side: THREE.DoubleSide })); wm.frustumCulled = false; wm.renderOrder = 4; wm.visible = false; scene.add(wm);

  /* ================================================================== small shared helpers */
  const near = []; const byD = (a, b) => a._pd - b._pd;
  // unserved houses between d0 and d1 metres ahead, nearest to (x, z) first
  function gather(d0, d1, x, z, maxR = 1e9, only) { near.length = 0; for (const h of ctx.route.houses) { if (!alive(h) || h.pending || (only && right(h) !== only)) continue; const d = S.pos.z - h.chimney.z; if (d < d0 || d > d1) continue; const q = Math.hypot(h.chimney.x - x, h.chimney.z - z); if (q > maxR) continue; h._pd = q; near.push(h); } return near.sort(byD); }
  const claim = (h, kind, T) => { h.pending = 1; try { h.incoming?.(kind, T); } catch (e) { console.error(e); } };
  function serve(h) {
    if (!alive(h)) return; const kind = right(h); guard++; try { ctx.game.resolve(h, kind, { quiet: true }); } finally { guard--; } 
    const d = S.pos.z - h.chimney.z, k = clamp(1.2 - d / 110, .2, 1); ctx.chase?.shake?.(.13 * k); ctx.post?.kick?.({ flash: .03 * k, chroma: .05 * k, punch: .08 * k });
  }
  const FL = []; for (let i = 0; i < 14; i++) FL.push({ t: 9, dur: .2, x: 0, y: 0, z: 0, s: 1, c: GOLD, g: 1, cell: 13, rot: 0 }); let fi = 0;
  function flash(x, y, z, s, c, g = 3, dur = .22, cell = CELL.soft) { const f = FL[fi = (fi + 1) % FL.length]; f.t = 0; f.dur = dur; f.x = x; f.y = y; f.z = z; f.s = s; f.c = c; f.g = g; f.cell = cell; f.rot = rnd() * TAU; }
  const spray = (type, n, x, y, z, sp, c, g, size, life, vz = 0, drag = 2, grav = 6) => { n = q0 ? n >> 1 : n; for (let i = 0; i < n; i++) { const a = rnd() * TAU, u = rr(-1, 1), w = Math.sqrt(1 - u * u), q = sp * rr(.35, 1); P.shard(type, x, y, z, w * Math.cos(a) * q, u * q + sp * .25, w * Math.sin(a) * q + vz, life * rr(.6, 1.2), size * rr(.6, 1.4), c || XMAS[(rnd() * 5) | 0], g, drag, grav); } };
  const shock = (x, y, z, radius, strength, kind = 'cheer') => { bus.emit('shock', { pos: new V3(x, y, z), radius, strength, kind }); };
  const sfx = (n, o) => { try { ctx.audio?.sfx?.(n, o); } catch {} };
  let lastSay = '';
  function announce(name) {
    let l = null; try { l = ctx.game.talk('power:' + name, { label: LOOK[name].label }, true); } catch {} if (l) return; const a = SAY[name === 'vixen' && !ctx.settings?.own ? 'vixenThrows' : name]; let s = rng.pick(a); if (s[1] === lastSay) s = a[(a.indexOf(s) + 1) % a.length]; lastSay = s[1]; bus.emit('say', { who: s[0], text: s[1], tone: name === 'milk' ? 'calm' : 'hype', pri: 2, ev: 'power:' + name });
  }

  /* ================================================================== the reindeer in question rears up. Runs inside team.update so the reins follow */
  const rear = { on: false, t: 9, dur: 1, list: [], stomp: false, dance: false }; let hooked = null;
  function hookTeam() {
    const team = ctx.hero?.team; if (!team || team === hooked || !team.deer || !team.update) return; hooked = team; const orig = team.update.bind(team);
    team.update = (dt) => { orig(dt); if (!rear.on && !(left.dancer > 0)) return; const a = pose(rear.t); for (const D of team.deer) {
      const i = D.index ?? team.deer.indexOf(D), act = rear.on && rear.list.includes(i); let k = act ? a : 0, hop = 0, sw = 0; if (left.dancer > 0) { const e = Math.min(1, left.dancer * 2), b = beat.p, s = (i + beat.n) & 1 ? 1 : -1; hop = Math.sin(b * Math.PI) * .34 * e; sw = s * Math.sin(b * Math.PI) * .30 * e; } if (!k && !hop) continue;
      const m = D.mesh, b = D.b; m.rotation.x += k * .92; m.position.y += k * .85 + hop; m.position.z += k * .25; m.rotation.z += sw; m.rotation.y += sw * .5;
      if (b && k) { const p = ctx.time * 19; if (b.f1L) { b.f1L.rotation.x += k * (.9 + .5 * Math.sin(p)); b.f1R.rotation.x += k * (.9 - .5 * Math.sin(p)); b.f2L.rotation.x += k * (.6 + .6 * Math.cos(p)); b.f2R.rotation.x += k * (.6 - .6 * Math.cos(p)); } if (b.h1L) { b.h1L.rotation.x -= k * .55; b.h1R.rotation.x -= k * .55; } if (b.neck1) { b.neck1.rotation.x -= k * .30; b.head.rotation.x -= k * .35; } if (b.jaw) b.jaw.rotation.x -= k * .4; } m.updateMatrixWorld(true);
    } };
  }
  // up with a snap, hold and pedal, slam down; Donner does it twice
  const pose = (t) => { const one = (u) => u < 0 || u > .95 ? 0 : u < .16 ? backOut(u / .16, 2.2) : u < .62 ? 1 + .05 * Math.sin(u * 30) : 1 - smooth(.62, .82, u) * 1.12 + .12 * smooth(.82, .95, u); return rear.stomp ? Math.max(one(t * 1.35), one(t * 1.35 - .82)) : one(t); };
  const deerPos = (i, out) => { const D = ctx.hero?.team?.deer?.[i]; if (D?.mesh) return out.copy(D.mesh.position); const row = i >> 1; return out.set(S.pos.x + (i & 1 ? 1.08 : -1.08), S.pos.y - .6, S.pos.z - 5.4 - row * 3); };

  /* ================================================================== collecting */
  let nextPower = .3, nextMilk = 9, bag = [], lastX = 0, side = 1, first = true, slot = 0; const beat = { p: 0, n: 0 };
  function pickName() { if (!bag.length) { const a = first ? ['blitzen', 'cupid', 'dasher'] : NAMES.slice(), b = first ? NAMES.filter((n) => !a.includes(n)) : []; const mix = (l) => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; }; bag = [...mix(b), ...mix(a)]; first = false; } return bag.pop(); }
  function place(name, dist) { const z = S.pos.z - dist; for (const it of P.items) if (it.on && Math.abs(it.z - z) < 48) return false; if (rng() < .72) side = -side; let x = side * (3.5 + rng() * 12.5); if (Math.abs(x - lastX) > 21) x = lastX + Math.sign(x - lastX) * 21; x = clamp(x, -16.5, 16.5); const ok = !!P.spawn(name, x, z); if (ok) lastX = x; return ok; }
  function schedule(dt) {
    if (r.big || (!r.stage && r.wave < 2)) return; /* the first houses of the first flight belong to the player alone */ const dist = q0 ? 165 : 185; nextPower -= dt; nextMilk -= dt;
    if (nextPower <= 0) { const n = bag.held || pickName(); if (place(n, slot === 0 ? 118 : dist)) { bag.held = null; slot++; nextPower = 9 + rng() * 3; } else { bag.held = n; nextPower = .4; } }
    if (nextMilk <= 0) nextMilk = place('milk', dist) ? (ctx.route.plan.kinds[r.wave]?.milk ? 4 : 13) + rng() * 4 : .5;
  }
  function collect(it) {
    const name = it.name, L = it.L, pos = new V3(it.x, it.y, it.z); bus.emit('pickup', { name, label: L.label, color: L.css, pos });
    flash(it.x, it.y, it.z, it.milk ? 5 : 9, L.glow, 3.2, .34); flash(it.x, it.y, it.z, it.milk ? 6 : 12, L.glow, 2.2, .5, CELL.spark); ctx.chase?.punch?.(it.milk ? .3 : .7);
    if (it.milk) { P.munch(it); r.reins = 1; r.spirit = Math.min(1, r.spirit + .12); r.score += 500 * r.mult; try { ctx.hero?.play?.('laugh'); } catch {} munching = .9; sfx('bell', { pitch: 1.5 }); sfx('chimneyGulp', { flat: true, gain: 1.2 }); ctx.slow?.(.55, .14); announce('milk'); return; }
    P.shatter(it); try { ctx.fx?.sparkle?.(pos, { n: 40 }); ctx.fx?.flash?.(pos, { power: .7, color: new THREE.Color(...L.glow) }); } catch (e) { console.error(e); } sfx('glassWindow', { flat: true, gain: 1.4 }); sfx('whoosh', { gain: 1.3 }); sfx('bell', { pitch: 1.26 });
    ctx.post?.kick?.({ flash: .16, chroma: .30, punch: .5, color: new THREE.Color(...L.glow) }); ctx.chase?.shake?.(.28); start(name);
  }
  function start(name) {
    const p = POWER[name]; if (!p) return; const L = LOOK[name]; hookTeam(); left[name] = p.dur; hist[name] = 0; ctx.slow?.(.38, .55, .07); rear.on = true; rear.t = 0; rear.list = p.deer; rear.stomp = name === 'donner'; rear.name = name;
    try { ctx.hero?.play?.(p.santa); ctx.hero?.team?.flare?.(1); } catch (e) { console.error(e); } bus.emit('power', { name, label: L.label, color: L.css, dur: p.dur, on: true }); announce(name); GO[name]?.();
  }
  function stop(name) { left[name] = 0; const L = LOOK[name]; END[name]?.(); bus.emit('power', { name, label: L.label, color: L.css, dur: 0, on: false }); }

  /* ================================================================== BLITZEN: lightning made of Christmas lights, chimney to chimney */
  const SP = q0 ? 13 : 18, ST = []; for (let i = 0; i < (q0 ? 13 : 18); i++) ST.push({ on: false, delay: 0, t: 0, a: new V3(), b: new V3(), px: 0, pz: 0, len: 1, h: null, hit: false, seed: 0, rib: -1, y: 0, vy: 0, deer: -1, sag: 1, end: 5 });
  function bolt(a, h, delay, deer = -1) { let s = ST.find((q) => !q.on); if (!s) { s = ST[0]; for (const q of ST) if (q.t > s.t && q.hit) s = q; if (!s.hit) return false; ribOff(s.rib); } s.on = true; s.delay = delay; s.t = 0; s.a.copy(a); s.b.copy(h.chimney); s.h = h; s.hit = false; s.seed = (rnd() * 900) | 0; s.rib = -1; s.deer = deer; s.end = 5.5; claim(h, right(h), delay + .1); return true; }
  function chain(from, n, d0 = 6, deer = -1) { let ax = from.x, az = from.z, a = v0.copy(from), del = 0; for (let i = 0; i < n; i++) { const l = gather(d0, 125, ax, az, 78); if (!l.length) return i; const h = l[0]; if (!bolt(a, h, del, i ? -1 : deer)) return i; a = v0.copy(h.chimney); ax = a.x; az = a.z; del += .13; } return n; }
  bus.on('hit', (e) => { if (guard || !(left.blitzen > 0) || !(e.verdict === 'cheer' || e.verdict === 'wreck')) return; chain(e.house?.chimney || e.pos, q0 ? 2 : 3); });
  function strands(dt) {
    for (const s of ST) {
      if (!s.on) continue; if (s.delay > 0) { s.delay -= dt; if (!alive(s.h)) { s.on = false; continue; } if (s.delay > 0) continue; s.rib = rib(K.bolt, s.seed); if (s.deer >= 0) deerPos(s.deer, s.a).add(v1.set(0, 1.5, -1)); s.len = s.a.distanceTo(s.b); s.y = 3 + s.len * .10; s.vy = 0; s.sag = 1.0 + s.len * .055; const dx = s.b.x - s.a.x, dz = s.b.z - s.a.z, l = Math.hypot(dx, dz) || 1; s.px = -dz / l; s.pz = dx / l; flash(s.a.x, s.a.y + .3, s.a.z, 4.5, [.7, .85, 1], 4, .16); }
      s.t += dt; const grow = clamp(s.t / .10), zap = 1 - smooth(.26, .50, s.t), fade = 1 - smooth(s.end - .5, s.end, s.t); if (s.b.z > S.pos.z + 30 && s.a.z > S.pos.z + 30) s.t = Math.max(s.t, s.end); if (s.t >= s.end) { s.rib = ribOff(s.rib); s.on = false; continue; }
      if (grow >= 1 && !s.hit) { s.hit = true; const b = s.b; flash(b.x, b.y + .4, b.z, 8, [.75, .88, 1], 5, .2); flash(b.x, b.y + .4, b.z, 7, LOOK.blitzen.glow, 3, .34, CELL.spark); spray(0, 26, b.x, b.y + .5, b.z, 15, null, 1.6, .16, 1.0); ctx.post?.kick?.({ flash: .04, chroma: .06 }); sfx('zap', { pos: b }); serve(s.h); }
      if (s.t > .3) { s.vy += (70 * (-s.sag - s.y) - 5.2 * s.vy) * dt; s.y += s.vy * dt; } if (s.deer >= 0) { s.end = .62; } // the one from the antlers never becomes a strand
      const j = Math.floor(s.t / .038), el = zap > .02; if (s.rib >= 0) ribKind(s.rib, el ? K.bolt : K.wire); const flick = el ? .7 + .5 * rnd() : 1, amp = zap * (.9 + s.len * .035);
      for (let k = 0; k < RP; k++) {
        const u = k / (RP - 1) * grow, e = Math.min(1, u * 6, (1 - u) * 6 + (1 - grow) * 6), h1 = rand(k * 13 + j * 57 + s.seed) - .5, h2 = rand(k * 29 + j * 91 + s.seed * 3) - .5, sw = (1 - zap) * Math.sin(ctx.time * 2.1 + s.seed + u * 3) * .25 * Math.sin(u * Math.PI);
        const x = s.a.x + (s.b.x - s.a.x) * u + s.px * (h1 * 2 * amp * e + sw), y = s.a.y + (s.b.y - s.a.y) * u + s.y * 4 * u * (1 - u) + h2 * 2 * amp * e, z = s.a.z + (s.b.z - s.a.z) * u + s.pz * (h1 * 2 * amp * e + sw), c = EL[(k + j) % 5];
        if (s.rib >= 0) { if (el) pt(s.rib, k, x, y, z, (1.1 + .9 * zap) * flick, c, 1.7 * flick, zap); else pt(s.rib, k, x, y, z, .075 * fade, WIRE, 1, 1); }
        if (k % (q0 ? 2 : 1) === 0 && k > 0 && k < RP - 1) { const tw = .5 + .5 * Math.sin(ctx.time * 9 + k * 2.4 + s.seed), pop = backOut(clamp((s.t - u * .1 - .02) / .16), 2.6) * fade; if (pop > .01) bulb(x, y - .12, z, pop * (q0 ? 1.2 : 1.02) * (1 + zap * .35), Math.sin(ctx.time * 5 + k + s.seed) * .35, XMAS[k % 5], el ? 9 * flick : 2.4 + 4.2 * tw * tw); }
      }
    }
  }
  const WIRE = [.02, .10, .045], EL = XMAS.map((c) => [c[0] * .42 + .30, c[1] * .42 + .52, c[2] * .42 + 1.25]); const RT = new Float32Array(1024); for (let i = 0; i < 1024; i++) RT[i] = rng(); const rand = (i) => RT[i & 1023];

  /* ================================================================== flights: Cupid's heart-seekers, Dasher's express mail, Donner's coal */
  const FN = 22, FT = []; for (let i = 0; i < FN; i++) FT.push({ on: false, mode: 0, delay: 0, t: 0, T: 1, p: new Float32Array(12), h: null, size: 1, rib: -1, A: RED, B: GOLD, done: false, roll: 0, ease: 0, seed: 0, gap: .02, tc: PINK, wig: 0 });
  function send(o) { const f = FT.find((q) => !q.on); if (!f) return null; f.on = true; f.done = false; f.t = 0; f.rib = -1; f.delay = 0; f.h = null; f.size = .8; f.ease = .5; f.wig = 0; f.gap = .02; f.tc = PINK; f.seed = rnd() * 10; f.A = RED; f.B = GOLD; f.mode = 0; f.trail = 0; Object.assign(f, o); return f; }
  const path = (f, k0, k1, k2, k3) => { const p = f.p; p[0] = k0.x; p[1] = k0.y; p[2] = k0.z; p[3] = k1.x; p[4] = k1.y; p[5] = k1.z; p[6] = k2.x; p[7] = k2.y; p[8] = k2.z; p[9] = k3.x; p[10] = k3.y; p[11] = k3.z; };
  const at = (f, t, out) => { let u = clamp(t / f.T); u = lerp(u, u * u, f.ease); const i = 1 - u, a = i * i * i, b = 3 * i * i * u, c = 3 * i * u * u, d = u * u * u, p = f.p; out.set(a * p[0] + b * p[3] + c * p[6] + d * p[9], a * p[1] + b * p[4] + c * p[7] + d * p[10], a * p[2] + b * p[5] + c * p[8] + d * p[11]); if (f.wig) { const w = f.wig * Math.sin(u * Math.PI); out.x += Math.cos(u * 17 + f.seed) * w; out.y += Math.sin(u * 17 + f.seed) * w; } return out; };
  function flights(dt) {
    for (const f of FT) {
      if (!f.on) continue; if (f.delay > 0) { f.delay -= dt; if (f.delay > 0) continue; if (f.launch) f.launch(f); if (f.trail) f.rib = rib(f.trail); } f.t += dt; const u = f.t / f.T;
      if (u < 1) {
        at(f, f.t, v1); at(f, Math.min(f.T, f.t + .03), v2); v2.sub(v1); if (v2.lengthSq() < 1e-6) v2.copy(FWD); v2.normalize(); const pop = backOut(clamp(f.t / .16), 1.8), s = f.size * pop;
        if (f.mode === 1) { _q.setFromUnitVectors(FWD, v2); _q1.setFromAxisAngle(FWD, f.t * 7 + f.seed); _q.multiply(_q1); quads.sprite(v1.x - v2.x * s * 1.6, v1.y - v2.y * s * 1.6, v1.z - v2.z * s * 1.6, s * (2.0 + .4 * Math.sin(f.t * 60)), CELL.soft, PINK, 1.5, .6); } else { _e.set(f.t * 7 + f.seed, f.t * 4, f.t * 5); _q.setFromEuler(_e); if (f.mode === 2) quads.sprite(v1.x, v1.y, v1.z, s * 2.6, CELL.soft, [1, .32, .06], 1.5, .7); }
        drawGift(v1, _q, s, s, s, f.mode, f.A, f.B); if (f.mode === 1 && rnd() < (q0 ? .25 : .5)) P.shard(rnd() < .4 ? 3 : 0, v1.x, v1.y, v1.z, rr(-2, 2), rr(-1, 3), rr(-2, 2) - v2.z * 4, rr(.4, .9), rr(.12, .26), PINK, 1.4, 1.5, 2);
        if (f.h && !alive(f.h)) f.h = null;
      } else if (!f.done) { f.done = true; at(f, f.T, v1); if (f.h) { const h = f.h; f.h = null; if (f.mode === 1) { heartBurst(v1.x, v1.y + 2, v1.z, 30); } serve(h); } else if (f.mode === 1) heartBurst(v1.x, v1.y, v1.z, 54, true); if (f.mode === 1) flash(v1.x, v1.y + 1, v1.z, 6, PINK, 3, .3); }
      if (f.rib >= 0) { for (let k = 0; k < RP; k++) { const tk = clamp(f.t - k * f.gap, 0, f.T); at(f, tk, v1); const a = 1 - k / (RP - 1); pt(f.rib, k, v1.x, v1.y, v1.z, f.size * (f.trail === K.satin ? .40 : .7) * Math.pow(a, .6) * (f.t > f.T ? 1 - clamp((f.t - f.T) / (RP * f.gap)) : 1), f.tc, 1, 1); } }
      if (f.t > f.T + (f.rib >= 0 ? RP * f.gap : 0)) { f.rib = ribOff(f.rib); f.on = false; }
    }
  }
  // a heart you can see from the next street
  function heartBurst(x, y, z, n, big) { n = q0 ? n >> 1 : n; const s = big ? 13 : 7.5; for (let i = 0; i < n; i++) { const a = i / n * TAU, hx = 16 * Math.sin(a) ** 3 / 17, hy = (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 17; P.shard(i % 3 ? 3 : 0, x, y + 1, z, hx * s, hy * s + 2, rr(-1, 1) - (big ? r.speed * .5 : 0), rr(.8, 1.3), big ? .42 : .30, i % 4 ? PINK : RED, 1.7, 2.6, 2.5); } }

  /* ================================================================== COMET: one present, delivery to the block */
  const C = { on: false, t: 0, T: 1.15, x: 0, z: 0, rib: -1, rib2: -1, landed: false, burst: false, size: 4.4, a: new V3() };
  function comet(dt) {
    if (!C.on) return; C.t += dt; const u = clamp(C.t / C.T), e = u * u * (.4 + .6 * u), s = C.size * (1 + .8 * (1 - u)), gy = C.size * .9; const px = lerp(C.a.x, C.x, e), py = lerp(C.a.y, gy, e), pz = lerp(C.a.z, C.z, e); const c = LOOK.comet.glow;
    if (!C.landed) {
      _e.set(C.t * 3.1 * (1 - u), .5 + C.t * 2, (1 - u) * 1.2); _q.setFromEuler(_e); drawGift(v1.set(px, py, pz), _q, s, s, s, 0, RED, GOLD); quads.sprite(px, py, pz + s, s * (4 + .4 * Math.sin(C.t * 50)), CELL.rays, GOLD, 2.0, .9, 1, C.t * 2); quads.sprite(px, py, pz - 1, s * 7, CELL.soft, c, 1.2, .55); quads.flat(C.x, .3, C.z, s * lerp(5, 1.7, u), s * lerp(5, 1.7, u), CELL.spot, [.01, .01, .05], 1, .75 * u, 0); quads.flat(C.x, .34, C.z, s * lerp(6.5, 2.4, u), s * lerp(6.5, 2.4, u), CELL.ring, GOLD, 2.4, .4 + .6 * u, 1, C.t * 3);
      for (let k = 0; k < RP; k++) { const q = Math.max(0, C.t - k * .020), w = clamp(q / C.T), f = w * w * (.4 + .6 * w), a = 1 - k / (RP - 1); const X = lerp(C.a.x, C.x, f), Y = lerp(C.a.y, gy, f), Z = lerp(C.a.z, C.z, f); pt(C.rib, k, X, Y, Z, s * 1.25 * (.35 + .65 * a), GOLD, 1.3, 1); pt(C.rib2, k, X, Y, Z, s * 2.3 * a, c, .8, .8); }
      if (rnd() < .8) spray(0, 6, px, py, pz, 9, null, 1.8, .34, 1.3);
      if (u >= 1) { C.landed = true; C.lt = 0; C.rib = ribOff(C.rib); C.rib2 = ribOff(C.rib2); ctx.chase?.shake?.(.65); ctx.fx?.snowPuff?.(v1.set(C.x, .4, C.z), { radius: 13, power: 1.5 }); sfx('thud', { pos: v1.clone(), gain: 1.6 }); shock(C.x, 0, C.z, 26, 1.1); ctx.slow?.(.4, .55, .05); }
    } else {
      C.lt += dt; const w = C.lt, sq = 1 + Math.exp(-w * 7) * Math.sin(w * 26) * .42, wob = smooth(.16, .42, w), sc = s * (1 + wob * .18 + Math.sin(w * 70) * .03 * wob); if (w < .44) { _e.set(0, .5 + C.T * 2, Math.sin(w * 60) * .05 * wob); _q.setFromEuler(_e); const k = 1 / Math.sqrt(sq); drawGift(v1.set(C.x, sc * .9 * sq, C.z), _q, sc * k, sc * sq, sc * k, 0, RED, GOLD); quads.sprite(C.x, sc, C.z + s, s * (3 + wob * 5), CELL.rays, GOLD, 1 + wob * 4, .9, 1, w * 5); }
      else if (!C.burst) {
        C.burst = true; const p = new V3(C.x, 3, C.z); ctx.fx?.cheerBurst?.(p, { power: 2.4, floorY: 0 }); ctx.fx?.shockwave?.(new V3(C.x, .4, C.z), { radius: 58, color: 0xffd36b, power: 2 }); ctx.fx?.burst?.('present', p, { n: q0 ? 7 : 14, speed: 24 }); shock(C.x, 1, C.z, 62, 2.2); ctx.chase?.shake?.(.75); ctx.chase?.punch?.(1); ctx.post?.kick?.({ flash: .35, chroma: .45, punch: .6 }); flash(C.x, 6, C.z, 20, GOLD, 3, .4); flash(C.x, 8, C.z, 30, c, 2.4, .7, CELL.spark); spray(4, 120, C.x, 4, C.z, 34, null, .8, .34, 2.6, 0, 1.4, 9); spray(0, 120, C.x, 4, C.z, 42, null, 2, .3, 2.2, 0, 1.6, 6); sfx('cheerBoom', { pos: p, power: 1.6 });
        // Comet does not read the list: everybody on this block was good
        const coal = !!ctx.route?.place?.naughty?.(); /* except where the place itself says otherwise */ let i = 0; for (const h of gather(-8, 400, C.x, C.z, 50)) { if (h.info.naughty && !coal) { try { h.setNaughty?.(false, false); } catch (e) { console.error(e); } h.info.naughty = false; } claim(h, coal ? 'coal' : 'gift', .1 + i * .07); later(.06 + h._pd / 95, h); if (++i > 13) break; }
      } else if (w > 3) C.on = false;
    }
  }
  const L8 = []; for (let i = 0; i < 24; i++) L8.push({ t: 0, h: null }); const later = (t, h) => { const q = L8.find((e) => !e.h); if (q) { q.t = t; q.h = h; } else serve(h); };
  function laters(dt) { for (const q of L8) if (q.h && (q.t -= dt) <= 0) { const h = q.h; q.h = null; serve(h); } }

  /* ================================================================== DONNER: thunder, delivered by hoof */
  const W = { on: false, t: 0, z: 0, x: 0, z0: 0, next: 0 };
  function wave(dt) {
    wm.visible = W.on; if (!W.on) return; W.t += dt; if (W.t < 0) { wm.visible = false; return; } const v = 118, z = W.z0 - W.t * v; W.z = z; const u = W.t / 1.35, amp = smooth(0, .12, u) * (1 - smooth(.72, 1, u)); wU.uZ.value = z; wU.uX.value = W.x; wU.uAmp.value = Math.max(.001, amp); if (u >= 1) { W.on = false; wm.visible = false; return; }
    quads.flat(W.x, .35, z + 5, 34, 12, CELL.soft, [.45, .65, 1.2], 1.4, .7 * amp); quads.sprite(W.x, 4, z, 26, CELL.soft, [.5, .7, 1.2], .9, .5 * amp);
    if (z < W.next) { W.next = z - 21; shock(W.x * .3, 0, z, 34, 1.5, 'coal'); const s = (W.k = (W.k || 0) + 1) & 1 ? 1 : -1; ctx.fx?.snowPuff?.(v1.set(s * 9, .5, z - 4), { radius: 9, power: 1.1 }); ctx.chase?.shake?.(.12); }
    for (let i = 0; i < (q0 ? 2 : 5); i++) P.shard(rnd() < .3 ? 0 : 4, W.x + rr(-24, 24), rr(1, 6) * amp, z, rr(-4, 4), rr(6, 18), rr(-40, -10), rr(.5, 1.1), rr(.10, .30), SNOW, 1.1, 1.5, 22);
    for (const h of ctx.route.houses) { if (!alive(h) || h.pending || !h.info.naughty) continue; const dz = z - h.chimney.z; if (dz < 26 && dz > -10) drop(h, .22); }
  }
  const SNOW = [.75, .85, 1.1];
  function drop(h, T) { const c = h.chimney; const f = send({ mode: 2, T, h, size: 1.25, ease: .7, trail: K.fire, gap: .012, tc: EMBER }); if (!f) { claim(h, 'coal', .05); later(.05, h); return; } path(f, v0.set(c.x + rr(-6, 6), c.y + 34, c.z + 14), v1.set(c.x, c.y + 24, c.z + 8), v2.set(c.x, c.y + 10, c.z + 2), c); f.rib = rib(K.fire); claim(h, 'coal', T); }
  const EMBER = [1, .30, .05];

  /* ================================================================== DASHER: speed, express mail, no more snow on anything */
  const SN = q0 ? 7 : 12, SK = []; for (let i = 0; i < SN; i++) SK.push({ rib: -1, a: 0, r: 0, z: 0, v: 0, l: 8, c: GOLD }); const JET = [-1, -1]; let mailT = 0, shoveZ = 1e9;
  const HOT = [[1, .50, .10], [1, .80, .35], [1, .95, .8], [1, .28, .08]];
  function dash(dt) {
    const on = left.dasher > 0, k = Math.min(1, hist.dasher * 5) * Math.min(1, left.dasher * 2.5); if (!on) return; r.boostT = Math.max(r.boostT, Math.min(.3, left.dasher)); mailT -= dt;
    for (let i = 0; i < SN; i++) { const s = SK[i]; if (s.rib < 0) { s.rib = rib(K.streak); s.z = rr(-60, 12); } s.z += s.v * dt; if (s.z > 16 || !s.v) { s.z = rr(-75, -45); s.a = rnd() * TAU; s.r = rr(3.6, 11); s.v = rr(95, 170); s.l = rr(9, 22); s.c = HOT[i % 4]; } const x = S.pos.x + Math.cos(s.a) * s.r * 1.5, y = S.pos.y + 1.6 + Math.sin(s.a) * s.r * .8; for (let j = 0; j < RP; j++) { const u = j / (RP - 1); pt(s.rib, j, x, y, S.pos.z + s.z - u * s.l, .10 + .05 * s.r * .3, s.c, 1.7 * k, Math.sin(u * Math.PI)); } }
    for (let i = 0; i < 2; i++) { if (JET[i] < 0) JET[i] = rib(K.fire); const sx = i ? 1 : -1, cy = Math.cos(S.bank), sy = Math.sin(S.bank); for (let j = 0; j < RP; j++) { const u = j / (RP - 1); pt(JET[i], j, S.pos.x + sx * 1.05 * cy - S.vel.x * u * .10 + Math.sin(ctx.time * 31 + j * .8 + i) * u * .28, S.pos.y - .35 + sx * 1.05 * sy + u * .7 + Math.sin(ctx.time * 27 + j + i * 2) * u * .2, S.pos.z + 1.5 + u * 8.5, (.42 + .75 * u) * k, EMBERS[i], 1.5, 1); } }
    quads.sprite(S.pos.x, S.pos.y + .2, S.pos.z + 2.6, 3.4 * k, CELL.soft, HOT[0], 1.6, .8);
    // express mail: anything he can reach gets served on the way past
    if (mailT <= 0 && live()) { mailT = .085; const l = gather(5, 50, S.pos.x, S.pos.z - 16, 44); if (l.length) { const h = l[0], c = h.chimney, coal = h.info.naughty, pp = PAPERS[(rnd() * 4) | 0], f = send({ mode: coal ? 2 : 0, T: .34, h, size: coal ? .75 : .72, ease: .2, trail: coal ? K.fire : K.satin, gap: .010, tc: coal ? EMBER : pp[1], A: pp[0], B: pp[1] }); if (f) { v0.set(S.pos.x + Math.sign(c.x - S.pos.x) * 1.2, S.pos.y + 1.6, S.pos.z - .5); path(f, v0, v1.set(lerp(v0.x, c.x, .45), v0.y + 5, lerp(v0.z, c.z, .4) - 6), v2.set(c.x, c.y + 6, c.z), c); f.rib = rib(f.trail); claim(h, right(h), .34); } } }
    // the slipstream takes the snow with it, and shoves the trees around on the way
    if (Math.abs(S.pos.z - shoveZ) > 22) { shoveZ = S.pos.z; shock(S.pos.x, 1, S.pos.z - 4, 32, .75); }
    for (const h of ctx.route.houses) { const d = S.pos.z - h.group.position.z; if (h._blown || d > 9 || d < -16) continue; h._blown = true; const g = h.group.position; ctx.fx?.snowPuff?.(v1.set(g.x, 7.5, g.z), { radius: h.row ? 6 : 8, power: 1.1 }); try { h.shock?.({ pos: v2.set(g.x * .5, 2, g.z + 5).clone(), radius: 22, strength: 1.2, kind: 'cheer' }); } catch {} spray(4, 16, g.x, 8, g.z, 13, SNOW, 1, .36, 1.6, -r.speed * .3, 1.6, 9); }
  }
  const EMBERS = [[1, .42, .06], [1, .36, .05]];

  /* ================================================================== VIXEN: the list, but readable */
  function read(dt) { const k = Math.min(1, hist.vixen * 4) * Math.min(1, left.vixen * 3); if (!(left.vixen > 0)) return; const g = LOOK.vixen.glow; for (const h of ctx.route.houses) { if (!alive(h) || h.pending) continue; const c = h.chimney, d = S.pos.z - c.z; if (d < 9 || d > 135) continue; const a = k * smooth(9, 16, d) * smooth(135, 105, d), b = Math.sin(ctx.time * 5 + c.z) * .3, s = (1.55 + d * .012) * (h === r.lock ? 1.35 + .1 * Math.sin(ctx.time * 16) : 1) * k; quads.sprite(c.x, c.y + 3.1 + b, c.z - .4, s * 1.75, CELL.soft, h.info.naughty ? [1, .30, .08] : g, 1.1, .6 * a); quads.sprite(c.x, c.y + 3.1 + b, c.z, s, h.info.naughty ? CELL.coal : CELL.gift, WHITE, 1.35, a, 0, Math.sin(ctx.time * 3 + c.x) * .12); } }
  const WHITE = [1, 1, 1];

  /* ================================================================== DANCER & PRANCER: the street has the beat now */
  const DISCO = [[1, .15, .25], [.15, 1, .45], [.2, .6, 1], [1, .75, .15], [1, .25, 1], [.2, 1, 1], [1, .45, .1], [.6, .35, 1]]; let danced = false;
  function clock(rd) { const a = ctx.audio, sc = a?.score, b = sc?.beat || .476; let p = beat.p + rd * (ctx.timeScale || 1) / b; try { const ac = a?.graph?.ctx; if (ac && ac.state === 'running' && sc?.nextBeat) { const n = ac.currentTime, nb = sc.nextBeat(n); if (nb >= n && nb - n <= b * 1.05) { const w = 1 - (nb - n) / b; let d = w - (p % 1); d -= Math.round(d); p += d * .25; } } } catch {} while (p >= 1) { p -= 1; beat.n++; beat.hit = true; } if (p < 0) p = 0; beat.p = p; }
  function dance(dt, rd) {
    const on = left.dancer > 0; if (!on) { if (danced) { danced = false; for (const h of ctx.route.houses) { h.group.scale.set(1, 1, 1); h.group.rotation.z = 0; h.group.position.y = 0; } } return; }
    danced = true; beat.hit = false; clock(rd); const k = Math.min(1, hist.dancer * 3) * Math.min(1, left.dancer * 2), p = beat.p, hop = Math.sin(p * Math.PI), land = Math.exp(-p * 7), z = S.pos.z;
    for (const h of ctx.route.houses) { const g = h.group, i = h.side > 0 ? 1 : -1, s = ((beat.n + (h.row ? 1 : 0)) & 1 ? 1 : -1) * i, sq = (-.17 * land + .10 * hop) * k; g.scale.set(1 - sq * .55, 1 + sq, 1 - sq * .55); g.rotation.z = s * Math.sin(p * Math.PI) * .13 * k; g.position.y = hop * .95 * k; }
    if (beat.hit) { if (beat.n & 1) shock(S.pos.x * .4, 0, z - 46, 72, .34); for (const h of ctx.route.houses) { const d = z - h.group.position.z; if (d > 6 && d < 90 && rnd() < .5) spray(4, 5, h.group.position.x, 9, h.group.position.z, 10, null, .9, .30, 1.5, 0, 1.5, 9); } ctx.chase?.punch?.(.12); }
    // the mirror ball comes down out of the sky, because of course it does
    const inn = backOut(clamp(hist.dancer / .8), 1.5), out = smooth(.55, 0, left.dancer), bx = S.pos.x * .25, by = 25 + (1 - inn) * 34 + out * 40, bz = z - 44, R = 4.1; P.extra('dancer', bx, by, bz, R, ctx.time * 1.1, 0, .3 + land * .9); quads.sprite(bx, by, bz - 4, R * 2.6 * (1 + land * .25), CELL.rays, LOOK.dancer.glow, .8 + land, .8 * k, 1, ctx.time * .5); quads.ray(bx, by + R * 1.2, bz, bx, by + 60, bz, .10, .10, WHITE, .5, .5 * k);
    const n = q0 ? 5 : 8; for (let i = 0; i < n; i++) { const a = ctx.time * (.55 + (i & 1) * .22) * (i & 1 ? 1 : -1) + i / n * TAU, q = 15 + 13 * Math.sin(ctx.time * .8 + i * 2.1), x = bx + Math.cos(a) * q * 1.25, y = bz + Math.sin(a) * q * 1.3 - 6, c = DISCO[(i + beat.n) % 8], g = (.65 + land * 1.0) * k; quads.ray(bx, by, bz, x, .2, y, .5, 5.2, c, 1.1 * g, .62); quads.flat(x, .36, y, 6.4, 6.4, CELL.spot, c, .75 * g, .8); }
  }

  /* ================================================================== what happens at the start and the end of each */
  const GO = {
    blitzen() { deerPos(2, v3).add(v1.set(0, 1.6, -1)); chain(v3.clone(), 3, 10, 2); for (let i = 0; i < 2; i++) flash(v3.x, v3.y, v3.z, 5, [.7, .85, 1], 5, .25); ctx.post?.kick?.({ flash: .16, chroma: .3 }); },
    cupid() {
      const l = gather(20, 150, S.pos.x, S.pos.z - 30, 1e9, 'gift'), n = 8, m = new V3(); for (let i = 0; i < n; i++) {
        const h = l[i] || null, a = (i / n) * TAU + .4, fan = 9 + (i % 3) * 3.5;
        const sent = send({ mode: 1, delay: .30 + i * .065, T: h ? 1.0 + clamp((S.pos.z - h.chimney.z) / 150) * .75 : 1.15, h, size: .56, ease: .62, trail: K.satin, gap: .026, tc: i & 1 ? PINK : RED, A: i & 1 ? RED : CREAM, B: i & 1 ? CREAM : PINK, wig: .55, launch(f) {
          m.set(S.pos.x + Math.cos(a) * .8, S.pos.y + 1.4, S.pos.z + .6); const T = f.h ? v3.copy(f.h.chimney) : v3.set(S.pos.x + Math.cos(a) * 15, S.pos.y + 7 + Math.sin(a) * 6, S.pos.z - r.speed * f.T - 34); path(f, m, v1.set(m.x + Math.cos(a) * fan * 1.5, m.y + Math.max(1.5, Math.sin(a) * fan + 5), m.z - r.speed * .5), v2.set(T.x + Math.cos(a) * 7, T.y + 15, lerp(m.z, T.z, .78)), T); flash(m.x, m.y, m.z, 2.4, PINK, 3, .14); sfx('tossGift', { gain: .7, pitch: 1 + i * .05 }); } }); if (sent && h) claim(h, 'gift', 1.4);
      }
    },
    comet() { const l = gather(48, 125, S.pos.x, S.pos.z - 80); C.on = true; C.landed = C.burst = false; C.t = -.12; C.T = 1.2; C.z = l.length ? clamp(l[0].chimney.z, S.pos.z - 118, S.pos.z - 74) : S.pos.z - 90; C.z = Math.min(C.z, S.pos.z - r.speed * 1.9 - 26); C.x = clamp(S.pos.x * .25, -3, 3); C.a.set(C.x + (S.pos.x > 0 ? -40 : 40), 74, C.z - 84); ribOff(C.rib); ribOff(C.rib2); C.rib = rib(K.fire); C.rib2 = rib(K.streak); sfx('whistle', { T: 1.2, gain: 1.2 }); },
    dasher() { mailT = .25; ctx.flight?.kick?.(0, 3); sfx('whoosh', { gain: 1.8, pitch: .8 }); ctx.post?.kick?.({ punch: 1, chroma: .6 }); },
    donner() { W.on = true; W.t = -.62; W.z0 = S.pos.z - 30; W.x = S.pos.x * .4; W.next = S.pos.z; W.k = 0; W.boom = false; },
    dancer() { beat.p = 0; beat.n = 0; },
  };
  const END = { dasher() { for (const s of SK) { s.rib = ribOff(s.rib); s.v = 0; } JET[0] = ribOff(JET[0]); JET[1] = ribOff(JET[1]); }, dancer() { dance(0, 0); } };

  /* ================================================================== frame */
  let munching = 0;
  function reset() { for (const n of NAMES) if (left[n] > 0) stop(n); P.clear(); for (const s of ST) { s.on = false; s.rib = -1; } for (const f of FT) { f.on = false; f.rib = -1; f.h = null; } for (const q of L8) q.h = null; for (const f of FL) f.t = 9; C.on = false; C.rib = C.rib2 = -1; W.on = false; for (const s of SK) s.rib = -1; JET[0] = JET[1] = -1; rUsed.fill(0); for (let i = 0; i < RN; i++) rd[(i * 2 * TW + RP) * 4] = 0; rear.on = false; nextPower = .3; nextMilk = 8 + rng() * 4; bag = []; first = true; slot = 0; lastX = 0; munching = 0; }
  bus.on('run:start', () => { reset(); nextPower = r.stage ? 5 : 4; });
  function update(dt) {
    const rd = ctx.realDt || dt, on = live(); P.begin(); bn = 0; gn = 0; if (!hooked) hookTeam(); if (on) schedule(dt); const got = P.update(dt, on); if (got) collect(got);
    if (rear.on) { rear.t += Math.max(dt, rd * .55); if (rear.t > 1.35) rear.on = false; }
    for (const n of NAMES) { hist[n] += dt; if (left[n] > 0) { if (!ctx.chase?.hero?.on) left[n] -= dt; if (left[n] <= 0 || !r.active) stop(n); else aura(n, dt); } }
    if (W.on && W.t >= -.03 && !W.boom) { W.boom = true; deerPos(0, v1); ctx.chase?.shake?.(.9); ctx.chase?.punch?.(1); ctx.post?.kick?.({ flash: .4, chroma: .9, punch: .7, color: 0xa8c8ff }); ctx.slow?.(.45, .3, .04); ctx.fx?.shockwave?.(new V3(S.pos.x * .4, .4, S.pos.z - 26), { radius: 46, color: 0xa8c8ff, power: 1.8 }); flash(v1.x, v1.y - 1.2, v1.z, 9, [.6, .8, 1.3], 4, .3); spray(0, 60, v1.x, v1.y - 1, v1.z, 24, [.7, .85, 1.2], 2, .2, .9, S.vel.z * .7); sfx('thud', { flat: true, gain: 2 }); sfx('coalBoom', { gain: .9, power: 1.2 }); }
    dash(dt); strands(dt); wave(dt); comet(dt); flights(dt); laters(dt); read(dt); dance(dt, rd);
    if (munching > 0) { munching -= dt; if (rnd() < .5) P.shard(2, S.pos.x + rr(-.4, .4), S.pos.y + 2.9, S.pos.z - .3, rr(-2, 2), rr(1, 4), S.vel.z * .97 + rr(0, 4), .7, .09, [.62, .32, .12], 1, 1, 14); }
    for (const f of FL) { if (f.t >= f.dur) continue; f.t += dt; const u = clamp(f.t / f.dur), a = (1 - u) * (1 - u); quads.sprite(f.x, f.y, f.z, f.s * (.35 + .65 * Math.sqrt(u) + .2), f.cell, f.c, f.g, a, 1, f.rot + u * .5); }
    let any = false; for (let i = 0; i < RN; i++) if (rUsed[i]) { any = true; break; } rm.visible = any; if (any) rt.needsUpdate = true;
    bm.count = bn; bm.visible = bn > 0; if (bn) { bm.instanceMatrix.needsUpdate = true; bm.instanceColor.needsUpdate = true; }
    gm.count = gn; gm.visible = gn > 0; if (gn) gm.instanceMatrix.needsUpdate = gA.needsUpdate = gB.needsUpdate = gM.needsUpdate = true;
    // a light over every house that is waiting: gold for a gift, red for coal, to be read from the far end of the street
    if (ctx.run.active && ctx.route?.plan.on && !(ctx.run.bliss > 0)) { const zs = ctx.run.sleigh.pos.z; for (const h of ctx.route.ahead(6)) { const d = zs - h.chimney.z, n = h.info.naughty, a = Math.min(1, Math.max(0, (d - 14) / 26)); if (a > 0) P.quads.beam(h.chimney.x, h.chimney.y - .5, h.chimney.z, 1.1 + d * .012, 17 + d * .1, n ? COALBEAM : GIFTBEAM, n ? 3.4 : 2.4, .8 * a); } }
    P.end();
  }
  // whoever is acting glows in their own colour
  function aura(n, dt) { const p = POWER[n], L = LOOK[n], k = Math.min(1, left[n] * 2) * Math.min(1, hist[n] * 6), b = .5 + .5 * Math.sin(ctx.time * 11); for (const i of p.deer) { deerPos(i, v1); const s = 2.5 + b * .35 + 2.5 * Math.exp(-hist[n] * 5); quads.sprite(v1.x, v1.y + .7, v1.z - .9, s, CELL.rays, L.glow, 1.15, .75 * k, 1, ctx.time * 1.3 + i); if (rnd() < (q0 ? .3 : .7)) P.shard(0, v1.x + rr(-.7, .7), v1.y + rr(-.5, 1.6), v1.z + rr(-.8, .8), rr(-1.5, 1.5), rr(0, 3), S.vel.z * .72, rr(.4, .9), rr(.07, .16), L.glow, 1.5, 1.2, 4); } }

  return {
    update, reset, start, stop, dress() {}, undress() {}, pickups: P, active: (n) => Math.max(0, left[n] || 0),
    fixKind: (house, kind) => left.vixen > 0 && house?.info && kind !== 'big' ? right(house) : kind, scoreMult: () => left.dancer > 0 ? 2 : 1,
    aim() { let b = null; for (const it of P.items) if (it.on && S.pos.z - it.z > 6 && S.pos.z - it.z < 85 && (!b || it.z > b.z)) b = it; return b ? b.x : null; }, spawn: (n, dist = 70, x = S.pos.x) => P.spawn(n, x, S.pos.z - dist),
    stats: () => ({ ribbons: rUsed.reduce((a, b) => a + b, 0), bulbs: bn, gifts: gn, left: { ...left } }), meshes: { ...P.meshes, ribbons: rm, bulbs: bm, gifts: gm, wave: wm },
  };
}
