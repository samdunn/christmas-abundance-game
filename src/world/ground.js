// Endless ground: one bent grid that follows the camera, painted in the shader from world position. Receives the moon's shadows and the blast lights.
//   createGround(ctx) -> { update(dt), setPlace(place), mesh, material, uniforms }
// place.palette = {snow, shade, road, kerb, walk, slush, glow}  place.ground = {road 0..1, wet 0..1, ruts 0..1, cobble 0..1, water 0..1, sparkle 0..1, tracks 0..1, cross 0..1, waves 0..1, pools 0..1}
import * as THREE from 'three';
import { noiseTexture } from './sky.js';

// must match route.js (LOT, row x, turn) and the lamp spacing in props.js
export const LAYOUT = { lot: 22, crossHalf: 3.2, roadHalf: 4.5, kerb: 6.5, rowX: [15.2, 33.5], turn: [0.62, 0.95], lampX: 6.25 };
const ROWS = 32;
const f = (n) => { const s = String(n); return /[.e]/.test(s) ? s : s + '.0'; };

const PARS = /* glsl */`
varying vec3 vGW; uniform float uPL; uniform sampler2D tN; uniform vec3 uSnow, uShade, uRoad, uKerb, uWalk, uSlush, uWarm, uSkyR, uMoonR, uMoonD; uniform float uGT, uPh; uniform highp sampler2D tL;
uniform vec4 uA; // road, wet, ruts, cobble
uniform vec4 uB4; // water, sparkle, tracks, cross
uniform vec2 uC2; // waves, pools
uniform vec4 uF; // the fork: where it splits, on, side that was picked, how far that is
float gH(float n){ return fract(sin(n*127.1+3.7)*43758.5453); }
float gH2(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float sq(float x){ return x*x; } // pow(x, 2.) is not a number for x < 0 on many phones: black dashes on the road
float gBand(float x, float w, float s){ return 1.-smoothstep(w-s, w+s, abs(x)); }
`;

// everything about one point of ground: colour, roughness, height gradient, warm light. Runs once per pixel.
const MAIN = /* glsl */`
vec2 gp = vGW.xz; float gDist = length(vViewPosition), gNear = 1.-smoothstep(38., 95., gDist);
vec4 n1 = texture2D(tN, gp*.0131, 2.2), n2 = texture2D(tN, gp*.047+.37), n3 = texture2D(tN, gp*vec2(.21,.17));
float wob = (n2.r-.5)*.9 + (n1.g-.5)*.8;                                   // hand-drawn edges
// where the street splits: rx0 = metres from the middle of the nearer branch (the same curves as in game/fork.js)
float rx0 = gp.x, fq = -1.; if (uF.y > .5) { fq = uF.x-gp.y; if (fq > 0.) { float s0 = 13.*smoothstep(0., 34., fq), fo = s0+.02*sq(max(0., fq-30.)), fb = mix(fo, s0*(1.-smoothstep(38., 84., fq)), uF.w); float fr = gp.x-(uF.z > .5 ? fb : fo), fl = gp.x+(uF.z < -.5 ? fb : fo); rx0 = abs(fr) < abs(fl) ? fr : fl; } }
float ra = abs(rx0), noLamp = step(0., fq)*step(fq, 134.);
float ax = abs(gp.x), side = gp.x < 0. ? -1. : 1., row = step(24.4, ax), lo = side < 0. ? 11.0 : 0.;
float lq = (uPh-gp.y-lo)/22.0, li = floor(lq+.5); int lj = int(mod(li, 32.0)), lc = side > 0. ? 2 : 0; vec4 hd = texelFetch(tL, ivec2(lc+int(row), lj), 0); // the house on this lot: light, dx, dz, state
vec2 hp = vec2(side*mix(15.2,33.5,row)+hd.y, uPh-lo-22.*li+hd.z), rel = gp-hp; float tn = mix(.62,.95,row); vec2 hf = vec2(-side*cos(tn), sin(tn)); float hu = dot(rel,hf), hv = dot(rel,vec2(hf.y,-hf.x)), home = step(.01, hd.x);
float dMain = ra-4.5, dCross = hd.w < -.5 ? abs(rel.y)-3.2 : 99.; float dRoad = min(dMain, dCross) + wob*.62 + (n3.r-.5)*.55;
float road = (1.-smoothstep(-.35, .45, dRoad))*uA.x; float bank = gBand(dRoad-1.15, .75, .85)*uA.x*(1.-road);
float walk = (1.-smoothstep(.55, .85, abs(ra-7.9)+wob*.12))*uA.x*smoothstep(1.2,2.4,dCross)*(1.-noLamp);
// driveway and garden path run out from the turned house front to the street
float lr = gH(li*2.+side*.5+11.+row*5.); float reach = mix(1.-smoothstep(9.5,10.8,-(ax-15.2)), 1.-smoothstep(8.,11.,hu), row); float drive = gBand(hv-3.7+(n2.g-.5)*.5, 1.25, .30)*step(3.,hu)*reach*step(.30, fract(lr*7.3))*home*uA.x*uB4.z, path = gBand(hv+(n2.g-.5)*1.1, .55, .26)*step(4.,hu)*reach*(1.-drive)*home*uA.x*uB4.z;
// ruts: two pairs of tyres that wander, plus stray tracks across the yards
float wan = sin(gp.y*.021)*.35+sin(gp.y*.057+2.)*.16; float rx = abs(abs(rx0+wan)-2.15); float rut = gBand(rx-.78, .20, .16)*uA.z; float cx = gp.x-7.*sin(gp.y*.043)-18.*sign(gp.x); float stray = gBand(abs(cx)-.7, .13, .12)*step(9.,ax)*uB4.z*smoothstep(.45,.6,n1.r);
float slN = texture2D(tN, vec2(gp.x*.12, gp.y*.021)).g*.62+n3.g*.38; float slush = clamp(smoothstep(.56,.72, slN + .16*smoothstep(3.1,4.6,ra)+.05*gBand(rx0+wan,.5,.5) - .06)*(1.-rut*.95), 0., 1.)*uA.z;
// footprints: dotted pairs along soft paths in the yards
float feet = 0.;
#ifdef G_HI
if (gNear > .01) { float fx = gp.x-side*(21.5+2.2*sin(gp.y*.11+side)+1.3*sin(gp.y*.31)), st = gp.y*1.55, id = floor(st); vec2 q = vec2(fx-(mod(id,2.)*2.-1.)*.17, (fract(st)-.5)/1.55); feet = (1.-smoothstep(.09,.17,length(q*vec2(1.,.62))))*gNear*uB4.z*step(.25, gH(floor(gp.y/19.)+side)); }
#endif
float carve = clamp(max(max(road, walk*.75), max(drive*.85, path*.8)), 0., 1.);
// height field for the light: rolling drifts, banks thrown up by the plough, carved tracks (analytic slopes from the noise texture)
float e = .55; float hx = texture2D(tN, (gp+vec2(4.6,0.))*.0131, 2.2).r-n1.r, hz = texture2D(tN, (gp+vec2(0.,4.6))*.0131, 2.2).r-n1.r; 
#ifdef G_HI
float mx = texture2D(tN, (gp+vec2(e,0.))*.047+.37).r-n2.r, mz = texture2D(tN, (gp+vec2(0.,e))*.047+.37).r-n2.r;
#else
float mx = 0., mz = 0.;
#endif

float soft = 1.-carve*.88; vec2 slope = vec2(hx,hz)*2.1*soft + vec2(mx,mz)*.70*soft; 
{ float s1 = (rx0 < 0. ? -1. : 1.)*step(dMain, dCross), s2 = sign(rel.y)*step(dCross, dMain); float g = (smoothstep(-.2,.7,dRoad)-1.6*smoothstep(.9,2.6,dRoad)+.6*smoothstep(2.4,3.4,dRoad))*step(dRoad,3.4)*step(-.4,dRoad)*uA.x; slope += vec2(s1,s2)*g*1.15*(.45+1.1*n3.r); }
#ifdef G_HI
slope += (vec2(texture2D(tN,(gp+vec2(.10,0.))*vec2(.21,.17)).g, texture2D(tN,(gp+vec2(0.,.10))*vec2(.21,.17)).g)-n3.g)*.95*gNear*(1.-road*.4);
#endif
float wv = 0.; if (uC2.x > .001) { wv = sin(gp.x*1.1+gp.y*.35+uGT*1.1+n2.r*6.)*.5+sin(gp.x*-.6+gp.y*.9-uGT*.8+n1.g*8.)*.5; slope += vec2(cos(gp.x*1.1+gp.y*.35+uGT*1.1+n2.r*6.), cos(gp.y*.9-gp.x*.6-uGT*.8+n1.g*8.))*.10*uC2.x; }
// colour: broad brush strokes between lit snow and blue hollow
float hollow = clamp(.46-(n1.r-.5)*1.25-(n2.r-.5)*.26+(n3.b-.5)*.10, 0., 1.); float strokes = texture2D(tN, vec2(gp.x*.019+gp.y*.031, gp.y*.012-gp.x*.02)).b;
vec3 col = mix(uSnow, uShade, smoothstep(.30,.95,hollow+(strokes-.5)*.30)*.55*soft); col *= .96+.09*strokes;
col = mix(col, uShade*1.15, clamp(stray*.55+feet*.65, 0., 1.)); col = mix(col, uSnow*1.06, bank*.55*n3.r);
vec3 roadC = uRoad*(.78+.5*n3.b); if (uA.w > .001) { vec2 cq = gp*vec2(1.55,1.9); cq.x += .5*mod(floor(cq.y),2.); vec2 cf = abs(fract(cq)-.5); float cob = 1.-smoothstep(.34,.48,max(cf.x,cf.y)); roadC *= mix(1., mix(.45, .85+.45*gH2(floor(cq)), cob), uA.w*mix(.35,1.,gNear)); }
vec3 sl = mix(uSlush, uSnow, .35*n3.r+.25*n2.b); roadC = mix(roadC, sl, slush*.60); col = mix(col, roadC, road); col = mix(col, uWalk*(.86+.28*n3.b), max(walk*.62, max(drive*.55, path*.6))); 
float wet = clamp(road*(1.-slush*.85)*(.55+.45*smoothstep(.35,.6,n2.g))+rut*road*.5, 0., 1.)*uA.y + uB4.x*(1.-step(.01,uA.x)*(1.-road)); wet = clamp(wet, 0., 1.);
// ambient occlusion painted in: under the banks, inside tracks, beside the houses
float ao = 1.-.30*gBand(dRoad-.10,.10,.38)*uA.x*(1.-road*.4)-.34*feet-.22*stray; float hs = length(max(abs(vec2(hv,hu))-vec2(4.6,3.9), 0.)); ao *= 1.-.42*exp(-hs*.75)*home;
// warm pools: street lamps on both kerbs, windows of the two rows
float lz2 = (uPh-gp.y-(side < 0. ? -1.2 : 11.))/22., lampZ = (floor(lz2+.5)-lz2)*22.; float lampD = length(vec2(ax-6.25, lampZ)); float gWarm = exp(-lampD*lampD*.050)*.80*uC2.y*(1.-noLamp);
{ float panes = .74+.26*smoothstep(-.2,.7,cos(hv*2.05)); float front = smoothstep(3.4,4.8,hu)*exp(-max(hu-4.6,0.)*.27)*(1.-smoothstep(3.4,7.2,abs(hv)))*panes; gWarm += hd.x*uC2.y*(front*1.05 + exp(-hs*.55)*.22)*(1.-road*.6)*(1.-smoothstep(8.6,10.9,abs(rel.y))); }
gWarm *= .82+.36*strokes; float gW1 = clamp(gWarm,0.,1.); diffuseColor.rgb = col*ao*mix(vec3(1.), vec3(.95,.66,.34), pow(gW1,.7)*.9);
`;
const ROUGH = /* glsl */`float roughnessFactor = mix(mix(.92,.72,hollow*.5), mix(.20,.46,n3.g), wet);`;
const NORMAL = /* glsl */`
vec3 gN = normalize(vec3(-slope.x*mix(1.,.16,wet), 1., -slope.y*mix(1.,.16,wet))); normal = normalize((viewMatrix*vec4(gN,0.)).xyz); vec3 nonPerturbedNormalG = normal;`;
const GLOW = /* glsl */`
totalEmissiveRadiance += (.35+.65*col)*ao*uWarm*gWarm*(.62+.38*gW1)*(1.-wet*.5);
{ // wet reflections: stretched towards the viewer like in the picture, windows and lamps in warm strokes, moon in one cold streak
  vec3 V = normalize(cameraPosition - vGW); float fr = pow(clamp(1.-V.y, 0., 1.), 3.5)*.9+.10; float ripple = (texture2D(tN, vec2(gp.x*.035+.2, gp.y*.26)).g-.5)*1.5+wv*.6; 
  float rl = exp(-sq((ax-3.7+ripple*.5)*1.25))*exp(-sq((lampZ-3.2-22.*floor((lampZ-3.2)/22.+.5))*.185)); float rw = exp(-sq((ax-1.9+ripple*.6)*.85))*exp(-sq((rel.y-3.5)*.20))*(1.-smoothstep(7.,10.8,abs(rel.y)))*hd.x*(1.-row)*.85;
  float dash = (.35+.9*smoothstep(.36,.66,texture2D(tN, vec2(gp.x*.17+.1, gp.y*.022)).g))*(.62+.6*smoothstep(.35,.65,texture2D(tN, vec2(gp.x*.05, gp.y*.19+.3)).r)); totalEmissiveRadiance += uWarm*(rl*2.0+rw*.85)*dash*wet*fr*2.4*uC2.y;
  vec3 Rr = reflect(-V, normalize(vec3(-slope.x*.22+ripple*.030, 1., -slope.y*.22+(n3.b-.5)*.06))); float ms = pow(max(dot(normalize(Rr*vec3(1.,.42,1.)), normalize(uMoonD*vec3(1.,.42,1.))),0.), 90.); totalEmissiveRadiance += (uMoonR*ms*1.8 + uSkyR*fr*.55)*wet;
#ifdef G_HI
  if (gNear > .01) { vec2 sp = gp*9.; vec2 id = floor(sp); float r = gH2(id); if (r > .955) { vec2 q = fract(sp)-.5; vec3 sn = normalize(vec3(gH2(id+7.1)-.5, .75, gH2(id+3.3)-.5)); float g = pow(max(dot(sn, normalize(V+uMoonD)),0.), 60.); float tw = smoothstep(.40,.06,length(q)); totalEmissiveRadiance += (uMoonR*.8+uWarm*gWarm*.5)*g*tw*6.*uB4.y*(1.-carve)*gNear; } }
#endif
}`;

const BASE = { snow: 0xdbe8ff, shade: 0x7d9be0, road: 0x20283f, kerb: 0xaebbe0, walk: 0xb2bfe2, slush: 0x8398c6, glow: 0xffa238 };
const FEAT = { road: 1, wet: 1, ruts: 1, cobble: 0, water: 0, sparkle: 1, tracks: 1, cross: 0, waves: 0, pools: 1 };

export function createGround(ctx) {
  const { scene, camera, run } = ctx; const C = (h) => new THREE.Color(h), v = (x) => ({ value: x }); const tN = noiseTexture();
  // grid: fine near the flight path, stretched to the horizon; vertices only matter for the bend
  const xs = [], zs = []; for (let i = -26; i <= 26; i++) { const a = i / 26; xs.push(Math.sign(a) * (Math.abs(a) * 60 + Math.pow(Math.abs(a), 3) * 260)); } for (let i = 0; i <= 74; i++) zs.push(40 - i * 5.2);
  const g = new THREE.BufferGeometry(), P = new Float32Array(xs.length * zs.length * 3), N = new Float32Array(P.length), I = []; let k = 0; for (const z of zs) for (const x of xs) { N[k + 1] = 1; P[k++] = x; P[k++] = 0; P[k++] = z; }
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) { const a = j * xs.length + i, b = a + 1, c = a + xs.length, d = c + 1; I.push(a, b, c, b, d, c); }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setIndex(I);
  const col = {}, colTo = {}; for (const n in BASE) { col[n] = C(BASE[n]); colTo[n] = C(BASE[n]); } const ft = { ...FEAT }, ftTo = { ...FEAT };
  const U = { tN: v(tN), uSnow: v(col.snow), uShade: v(col.shade), uRoad: v(col.road), uKerb: v(col.kerb), uWalk: v(col.walk), uSlush: v(col.slush), uWarm: v(C(0)), uSkyR: v(C(0x2c4b96)), uMoonR: v(C(0xbfd2ff)), uMoonD: v(new THREE.Vector3(-.2, .3, -.9)), uPL: v(1), uGT: v(0), uPh: v(30), tL: v(null),
    uA: v(new THREE.Vector4(1, 1, 1, 0)), uB4: v(new THREE.Vector4(0, 1, 1, 1)), uC2: v(new THREE.Vector2(0, 1)), uF: v(new THREE.Vector4()) };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9, metalness: 0 }); if ((ctx.quality ?? 2) > 0) mat.defines.G_HI = 1;
  mat.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGW;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvGW = (modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + PARS).replace('#include <color_fragment>', '#include <color_fragment>\n' + MAIN).replace('#include <roughnessmap_fragment>', ROUGH).replace('#include <normal_fragment_maps>', NORMAL).replace('#include <emissivemap_fragment>', GLOW)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getPointLightInfo( pointLight, geometryPosition, directLight );', 'getPointLightInfo( pointLight, geometryPosition, directLight ); directLight.color *= uPL;')); }; // white snow saturates first
  const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = 'ground'; mesh.renderOrder = 500; scene.add(mesh);
  const LT = new Float32Array(4 * ROWS * 4), lotTex = new THREE.DataTexture(LT, 4, ROWS, THREE.RGBAFormat, THREE.FloatType); lotTex.minFilter = lotTex.magFilter = THREE.NearestFilter; lotTex.needsUpdate = true; U.tL.value = lotTex;
  const state = new WeakMap(); let phase = null, lotClock = 0;
  ctx.bus?.on('hit', (e) => { if (e.house) state.set(e.house, { v: e.verdict, t: 0 }); });
  ctx.bus?.on('list:flip', (e) => { if (e.house && !state.get(e.house)) state.set(e.house, { v: null, t: 0 }); });
  function lots(dt) { // which lots are lit, and how strongly
    const ch = ctx.route?.chunks; if (!ch || !ch.length) { if (phase === null) { phase = 30; for (let r = 0; r < ROWS; r++) for (let c = 0; c < 4; c++) { LT[(r * 4 + c) * 4] = .8; } lotTex.needsUpdate = true; } return; }
    const L = LAYOUT.lot, z0 = ch[0].z0; if (phase === null || Math.abs(((z0 - phase) / L) - Math.round((z0 - phase) / L)) > .01) { phase = z0; U.uPh.value = phase; }
    LT.fill(0);
    for (const c of ch) for (const l of c.lots) { const off = l.side < 0 ? L / 2 : 0, li = Math.round((phase - off - l.z) / L), r = ((li % ROWS) + ROWS) % ROWS, k = (r * 4 + (l.side > 0 ? 2 : 0) + (l.row ? 1 : 0)) * 4; const h = l.house;
      LT[k + 1] = (h ? h.group.position.x : l.x) - l.side * LAYOUT.rowX[l.row ? 1 : 0]; LT[k + 2] = (h ? h.group.position.z : l.z) - (phase - off - L * li); if (l.street) { LT[k + 3] = -1; continue; } if (!h) continue;
      const s = state.get(h); let p = h.info?.naughty ? .30 : .85; if (s) { s.t += dt; const a = Math.min(1, s.t / .5); if (s.v === 'cheer') p = .85 + 1.0 * a; else if (s.v === 'wreck' || s.v === 'wrongCoal') p = Math.max(.12, (1 - a) * .8 + .12 + .10 * Math.sin(t * 9 + li)); } LT[k] = p; }
    lotTex.needsUpdate = true;
  }
  let t = 0, kP = 1, hi = (ctx.quality ?? 2) > 0;
  const push = () => { U.uA.value.set(ft.road, ft.wet, ft.ruts, ft.cobble); U.uB4.value.set(ft.water, ft.sparkle, ft.tracks, ft.cross > .5 ? 1 : 0); U.uC2.value.set(ft.waves, ft.pools); };
  const api = { mesh, material: mat, uniforms: U, LAYOUT,
    setPlace(place) { const p = place?.palette || {}, gr = place?.ground || {}; for (const n in BASE) colTo[n].set(p[n] ?? (n === 'walk' && p.kerb !== undefined ? p.kerb : n === 'slush' && p.snow !== undefined ? p.shade ?? p.snow : BASE[n])); for (const n in FEAT) ftTo[n] = +(gr[n] ?? FEAT[n]); kP = 0; },
    update(dt) { dt = Math.min(dt || 0, .1); t += dt; U.uGT.value = t % 1000; { const F = ctx.route?.fork, k = F ? F.k || 0 : 0; if (F) U.uF.value.set(F.z, 1, F.side, k * k * (3 - 2 * k)); else U.uF.value.y = 0; } const c = camera.position; mesh.position.set(0, 0, Math.round(c.z / 5.2) * 5.2); mesh.updateMatrixWorld();
      if ((lotClock += dt) > .05 || phase === null) { lots(lotClock); lotClock = 0; }
      const h = (ctx.quality ?? 2) > 0; U.uPL.value = h ? 1 : .75; if (h !== hi) { hi = h; if (h) mat.defines.G_HI = 1; else delete mat.defines.G_HI; mat.needsUpdate = true; }
      if (kP < 1) { const f0 = t < .2; kP = f0 ? 1 : Math.min(1, kP + dt / 2.5); const a = kP >= 1 ? 1 : 1 - Math.exp(-dt * 1.6); for (const n in col) col[n].lerp(colTo[n], a); for (const n in ft) ft[n] += (ftTo[n] - ft[n]) * a; push(); }
      const dawn = ctx.sky?.dawn ?? run?.dawn ?? 0, pal = ctx.sky?.palette; U.uWarm.value.copy(col.glow).multiplyScalar(1.15 * (1 - .75 * dawn)); if (pal) { U.uSkyR.value.copy(pal.hor).lerp(pal.mid, .25 + .55 * dawn).multiplyScalar(1 - .45 * dawn); U.uMoonR.value.copy(pal.key); } if (ctx.sky?.dir) U.uMoonD.value.copy(ctx.sky.dir).setY(Math.max(.16, ctx.sky.dir.y * .55)).normalize(); },
    dispose() { scene.remove(mesh); g.dispose(); mat.dispose(); lotTex.dispose(); } };
  push(); return api;
}
