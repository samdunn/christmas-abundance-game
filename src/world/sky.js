// Sky, light rig, falling snow, dawn.
//   sky.update(dt, ctx)   sky.setPlace(place)   sky.sun (the one shadow light)   sky.blast(pos, {color, power, dur})
//   sky.blasts = [{light, ...}] pooled PointLights. Lights by ctx.quality: 0 = moon + sky + 1 blast, 1 = 2 blasts, 2 = 2 blasts + the warm key light on the sleigh.
//   Below quality 2 the last idle blast light rides with the sleigh as the key light. A change of quality builds the new shaders in the background, then switches.
//   sky.noise = shared 256px tiling noise (R clouds, G fine fbm, B brush strokes, A white)
// Everything is painted in (azimuth, v) space, v = height above the BENT horizon in tangent units, so hills sit exactly on the world's edge.
import * as THREE from 'three';
import { BEND } from '../core/bend.js';
import { bake, fill } from '../core/bakery.js';

let noiseTex = null;
export function noiseTexture() {
  if (noiseTex) return noiseTex; const t = noiseTex = new THREE.DataTexture(null, 256, 256, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  fill(bake('noise'), (d) => { t.image.data = d; t.needsUpdate = true; }); return t;
}

const f = (n) => { const s = String(n); return /[.e]/.test(s) ? s : s + '.0'; };
const DOME_V = /* glsl */`varying vec3 vDir, vVw; void main(){ vDir = position; vVw = mat3(viewMatrix)*position; gl_Position = (projectionMatrix*vec4(mat3(viewMatrix)*position, 1.)).xyww; }`;
// The sky is split in two. Soft and slow things (curtains, clouds; at quality 0 everything but stars and moon) are painted into a small map in (azimuth, height)
// space, refreshed a little at a time. Sharp things (stars, moon, sun, hills, village lights) are drawn straight on the dome.
const SKY_LIB = /* glsl */`
uniform sampler2D tN; uniform float uW, uT, uAurora, uStars, uCloud, uHills, uLights, uGlow; uniform vec3 uZen, uMid, uHor, uFog, uHillA, uHillB, uMoonC, uSunC, uCloudD, uCloudL, uAurA, uAurB; uniform vec4 uMoon, uSun; // az, v, radius, strength
vec3 h3(vec2 p){ vec3 q = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q += dot(q, q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx); }
float ridge(float a, float f, float s){ return texture2D(tN, vec2(a*f+s, s*1.7)).r*.7 + texture2D(tN, vec2(a*f*3.1+s, s*2.3+.4)).g*.3; }
// the middle of the view gets three times the pixels of the back, the horizon far more than the zenith. The middle of the first and of the last column (uW columns) is exactly behind him
vec2 toMap(float a, float v){ float w = max(v+.02, 0.); return vec2(.5+(.5-.5/uW)*a*3./(3.14159265+2.*abs(a)), w/(w+.5)); }
vec2 fromMap(vec2 m){ float s = clamp((m.x*2.-1.)*uW/(uW-1.), -1., 1.), y = min(m.y, .996); return vec2(3.14159265*s/(3.-2.*abs(s)), .5*y/(1.-y)-.02); }
vec3 grad(float a, float v){ // painted in soft uneven bands
  float br = texture2D(tN, vec2(a*.35, v*.9)).b - .5, vb = v + br*.045*smoothstep(.05,.3,v);
  vec3 c = mix(uFog, uHor, smoothstep(-.01, .085, v)); c = mix(c, uMid, smoothstep(.05, .27, vb)); return mix(c, uZen, smoothstep(.20, .62, vb)); }
vec3 halo(float mr){ return uMoonC*vec3(.62,.80,1.)*uMoon.w*(exp(-mr*.85)*.42 + exp(-mr*.24)*.075); }
vec4 air(float a, float v){ // two slow curtains, clouds over them. rgb = light to add, a = how much of the sky behind is hidden
  vec3 add = vec3(0.), cc = vec3(0.); float cl = 0.;
  if (uAurora > .01) { float w = texture2D(tN, vec2(a*.22+uT*.0035, .31)).r, y = v-.13-.10*w-.05*sin(a*2.3+uT*.05); float fold = texture2D(tN, vec2(a*1.7+w*.7-uT*.006, uT*.004)).g;
    float cur = smoothstep(0., .03, y)*exp(-max(y,0.)*(5.+6.*fold))*(.25+1.1*fold*fold)*smoothstep(.30,.62,w+.18*sin(a*1.4-.6)); add = mix(uAurA, uAurB, smoothstep(.02,.30,y))*cur*uAurora*smoothstep(2.6, 1.2, abs(a)); }
  if (uCloud > .01) { float mr = length(vec2(a-uMoon.x, v-uMoon.y)/uMoon.z), toMoon = exp(-mr*.13); vec2 cp = vec2(a*.42+uT*.0022, v*1.55); vec4 n0 = texture2D(tN, cp); float n = n0.r*.66 + texture2D(tN, cp*2.7+vec2(-uT*.0035,.2)).g*.34 + (n0.b-.5)*.10;
    vec2 ld = vec2(uMoon.x-a, uMoon.y-v); ld *= .022/max(length(ld), 1e-4); float nl = texture2D(tN, cp+ld*vec2(.42,1.55)).r*.66+.17;
    float band = smoothstep(.06,.17,v)*(1.-.55*smoothstep(.30,.62,v)); cl = smoothstep(.47,.66,n)*band*uCloud; float lit = clamp((n-nl-.17)*3.2+.35, 0., 1.);
    cc = mix(uCloudD, uCloudL, lit*(.45+.75*toMoon)) + uMoonC*uMoon.w*exp(-mr*.42)*.32*smoothstep(.75,.25,cl) + uSunC*uSun.w*exp(-length(vec2(a-uSun.x, (v-uSun.y)*1.6))*3.4)*.55*(.4+lit); }
  float k = clamp(cl*.86, 0., 1.); return vec4(add*(1.-k)+cc*k, k); }
vec3 sunny(vec3 c, float a, float v, float px){ // the sun and its glow along the horizon
  if (uSun.w <= .003) return c; vec2 sd = vec2(a-uSun.x, v-uSun.y); float r = length(sd); float ray = texture2D(tN, vec2(atan(sd.y, abs(sd.x) < 1e-5 ? 1e-5 : sd.x)*.9, uT*.004)).g;
  c += uSunC*uSun.w*(exp(-r*9.)*1.7 + exp(-r*2.6)*(.24+.42*ray) + exp(-abs(v-.03)*13.)*exp(-abs(sd.x)*1.1)*.7); return mix(c, uSunC*vec3(9.,8.,7.), smoothstep(uSun.z+px, uSun.z-px, r)*uSun.w); }
vec4 hills(vec4 s, float a, float v, float px){ // three snowy ridges, tree-dark patches, tiny village lights
  if (v >= .19 || uHills <= .01) return s; vec3 c = s.rgb; float da = dFdx(a); da = abs(da) < 1e-5 ? 1e-5 : da;
  for (int i=0;i<3;i++){ float k = float(i), fr = 1.-k*.5; float h = (.118-.034*k)*uHills*(.25+1.05*ridge(a, .17+.13*k, .13+.29*k)) - .010*k; float dh = clamp(dFdx(h)/da, -4., 4.), e = smoothstep(h+px, h-px, v); if (e <= 0.) continue;
      float dp = h-v, tr = texture2D(tN, vec2(a*(2.6+k*1.3), v*(5.+2.*k)+k*.37)).g*.6+texture2D(tN, vec2(a*(9.+k*4.), v*7.+k*.2)).r*.4, lit = clamp(.5-dh*2.2*sign(a-uMoon.x), .12, 1.), top = smoothstep(.026, .0, dp)*lit+smoothstep(.0045,.0,dp)*.35; vec3 hc = mix(uHillB, uHillA, clamp(.10+.22*fr+top*.62,0.,1.)); hc *= mix(1., .42, smoothstep(.46,.60,tr)*smoothstep(.004,.016,dp));
      hc = mix(hc, uHor, .34*fr) + uSunC*uSun.w*top*.35*exp(-abs(a-uSun.x)*1.5); hc = mix(uFog, hc, smoothstep(-.004, .045, v-.006*k)*.92);
      if (uLights > .01) { vec2 g = vec2(a, v*1.5)*(118.-26.*k), id = floor(g); vec3 r = h3(id+k*37.); vec2 q = fract(g)-.5-(r.xy-.5)*.5; float on = step(.80, r.z)*smoothstep(.50,.68,texture2D(tN, vec2(a*1.25+k*.31, v*1.7+k*.2)).g)*(.35+1.3*r.x); hc += vec3(1.,.55,.18)*on*(smoothstep(.20,.05,length(q*vec2(1.,.8)))*2.1+.18*smoothstep(.5,0.,length(q)))*(.8+.2*sin(uT*2.+r.x*50.))*uLights*smoothstep(.0,.02,v)*smoothstep(h,h-.02,v); }
      c = mix(c, hc, e); s.a = max(s.a, e); } return vec4(c, s.a); }
`;
const BAKE_F = /* glsl */`varying vec2 vUv; ${SKY_LIB}
vec4 paint(float a, float v){ vec4 T = air(a, v);
#ifdef WHOLE
  float px = fwidth(v)+1e-5; vec3 c = grad(a, v) + halo(length(vec2(a-uMoon.x, v-uMoon.y)/uMoon.z)); T = hills(vec4(sunny(c*(1.-T.a)+T.rgb, a, v, px), T.a), a, v, px); T.rgb = mix(uFog, T.rgb, smoothstep(-.004, .012, v));
#endif
  return clamp(T, 0., 60.); }
void main(){ vec2 av = fromMap(vUv); gl_FragColor = paint(av.x, av.y); float e = .5*smoothstep(2.4, 3.14, abs(av.x)); if (e > .001) gl_FragColor = mix(gl_FragColor, paint(av.x-6.2831853*sign(av.x), av.y), e); }   // straight behind him the two ends of the map meet: they are painted into each other there`;
const DOME_F = /* glsl */`varying vec3 vDir, vVw; uniform vec3 uMV; uniform float uH; uniform sampler2D tAir; ${SKY_LIB}
void main(){
  vec3 d = normalize(vDir); float hl = max(length(d.xz), 1e-3), cz = d.z/hl, ke = mix(${f(BEND.kx)}, ${f(BEND.k)}, cz*cz);
  float a = atan(d.x, abs(d.z) < 1e-6 ? -1e-6 : -d.z), v = d.y/hl + 2.*sqrt(ke*max(uH, 1.)) - ${f(12 * BEND.k)}*abs(cz), px = fwidth(v)+1e-5; vec4 T = textureLod(tAir, toMap(a, v), 0.);
  vec2 md = (vVw.z < -1e-3 && uMV.z < 0.) ? (vVw.xy/-vVw.z - uMV.xy/-uMV.z)/(uMoon.z*(1.+.5*dot(uMV.xy,uMV.xy)/(uMV.z*uMV.z))) : vec2(a-uMoon.x, v-uMoon.y)/uMoon.z; float mr = length(md);
#ifdef BAKED
  vec3 c = T.rgb; float open = 1.-T.a;
#else
  vec3 c = grad(a, v); float open = 1., back = .5*smoothstep(2.4, 3.14, abs(a)); if (back > .001) c = mix(c, grad(a-6.2831853*sign(a), v), back); // no seam straight behind him, where the camera looks when he is seen from the front
#endif
  if (uStars > .01 && v > .05) { vec2 sp = vec2(a, v)*54., id = floor(sp), fr = fract(sp)-.5; vec3 r = h3(id); float st = (r.z-.70)/.30;
    if (st > 0.) { float r3 = r.z*r.z*r.z, sz = .034+.056*r3*r3*r3; vec2 o = (r.xy-.5)*.7; float tw = .65+.35*sin(uT*(1.5+r.x*4.)+r.y*40.), b = .16+2.4*st*st*st*st*st, q = length(fr-o);
      c += mix(vec3(.75,.85,1.), vec3(1.,.86,.62), step(.8, r.x))*b*tw*(smoothstep(sz, sz*.3, q)+.07*smoothstep(sz*3., 0., q))*uStars*smoothstep(.06,.22,v)*open; } }
#ifndef BAKED
  c = (c + halo(mr))*(1.-T.a) + T.rgb;
#endif
  float disc = smoothstep(1.+px/uMoon.z, 1.-px/uMoon.z, mr);
  if (disc > 0. && uMoon.w > .003) { float nz = sqrt(max(0., 1.-mr*mr)); vec2 mp = md*(.22+.05*nz)/1.2; float m = texture2D(tN, mp*.62+vec2(.31,.62)).r, m2 = texture2D(tN, mp*1.9+.13).g;
    float mare = smoothstep(.40,.60,m)*.62 + smoothstep(.52,.70,m2)*.30 - smoothstep(.76,.86,m2)*.35; vec3 mc = mix(uMoonC, uMoonC*vec3(.36,.50,.86), clamp(mare,0.,1.))*(.50+.56*dot(vec3(md,nz), normalize(vec3(.40,.45,.80)))); c = mix(c, mc*.94*uMoon.w + c*(1.-uMoon.w), disc*(1.-min(1., T.a*1.163)*.78)); }
#ifndef BAKED
  c = hills(vec4(sunny(c, a, v, px), 0.), a, v, px).rgb; c = mix(uFog, c, smoothstep(-.004, .012, v));
#endif
  c += (h3(gl_FragCoord.xy+fract(uT)).x-.5)*.0035; gl_FragColor = vec4(clamp(c, 0., 60.)*uGlow, 1.);
}`;

// falling snow: one instanced quad per flake, stretched along its motion relative to the camera
const SNOW_V = /* glsl */`
attribute vec4 aS; attribute float aK; uniform float uT, uPx, uAsp, uDrift; uniform vec3 uCam, uVel, uCol; uniform vec4 uB[2]; uniform vec3 uBC[2]; varying vec2 vQ; varying vec3 vC; varying float vA; varying float vK;
void main(){
  vec3 box = aK > .5 ? vec3(9.,7.,9.) : vec3(64.,40.,72.); vec3 dr = vec3(sin(uT*.7+aS.w*40.)*.7, -(1.1+aS.w*1.5), cos(uT*.5+aS.x*30.)*.5)*(aK > .5 ? .5 : 1.)*uDrift;
  vec3 p = aS.xyz*box + vec3(uT*.9*uDrift, 0., 0.) + vec3(sin(uT*.8*sqrt(uDrift)+aS.w*31.)*.6, -uT*(1.1+aS.w*1.5)*uDrift, 0.); vec3 c = uCam + vec3(0., aK > .5 ? 0. : -6., aK > .5 ? -5.4 : -33.); p = c + mod(p - c + box*.5, box) - box*.5;
  vec4 a = viewMatrix*vec4(p, 1.), b = viewMatrix*vec4(p - (dr-uVel)*.020, 1.); float z = -a.z; vA = smoothstep(.6, 2.2, z)*(aK > .5 ? .10 : smoothstep(70., 30., z)*.85);
  float s = aK > .5 ? .030+.050*aS.w*aS.w : .020+.022*aS.w*aS.w; b.z = min(b.z, -.25); vec4 pa = projectionMatrix*a, pb = projectionMatrix*b;
  vec2 na = pa.xy/pa.w, nb = pb.xy/pb.w, d = (nb-na)*vec2(uAsp,1.); float L = length(d); vec2 dir = L > 1e-5 ? d/L : vec2(1.,0.); float r = max(s*projectionMatrix[1][1]/max(z,.3), uPx*.9); L = min(L, aK > .5 ? r*.25 : .30); vA *= min(1., (r*2.6)/(r*1.6+L));
  vec2 q = position.xy; vec2 o = dir*(q.x*r + (q.x > 0. ? L : 0.)) + vec2(-dir.y, dir.x)*q.y*r; gl_Position = vec4((na + o/vec2(uAsp,1.))*pa.w, pa.z, pa.w); if (z < .4) gl_Position = vec4(2.,2.,2.,1.);
  vQ = q; vK = aK; vec3 l = uCol; for (int i=0;i<2;i++){ vec3 e = uB[i].xyz-p; l += uBC[i]*uB[i].w/(30.+dot(e,e)); } if (uDrift < .99) { float g = max(0., sin(uT*(.9+aS.x*2.4)+aS.y*60.)); l *= .30+3.4*g*g*g*g*g*g; } vC = l; // slow glitter where there is no air
}`;
const SNOW_F = /* glsl */`varying vec2 vQ; varying vec3 vC; varying float vA, vK; void main(){ float r = length(vQ); float a = vK > .5 ? smoothstep(1., .55, r)*(.75+.25*smoothstep(.2,.8,r)) : smoothstep(1., .15, r); gl_FragColor = vec4(vC, a*vA); }`;

// ---- colour script -------------------------------------------------------------------------------------------------------------------
const C = (h) => new THREE.Color(h);
const KEYS = { // night, violet, sunrise
  zen: [0x050a22, 0x1a1c58, 0x5468b8], mid: [0x0e1f50, 0x4a3f92, 0xd98ab0], hor: [0x28508f, 0x9a679f, 0xffb877], fog: [0x18305f, 0x54509a, 0xe3a09a], hillA: [0x4f78b4, 0x8a7cc0, 0xe6a0ac], hillB: [0x132a55, 0x3c3a7c, 0x6f5892],
  cloudD: [0x0e1a48, 0x3a3478, 0xa8709e], cloudL: [0x5f83c4, 0xc18bb4, 0xffc79a], sun: [0xff8a4a, 0xff7a5a, 0xffb45e],
  key: [0x8fbcff, 0xcfa6e8, 0xffa860], hemiS: [0x3a7ae0, 0x7a74e0, 0x8f92f0], hemiG: [0x1c4482, 0x5e4c96, 0xc07f92], flake: [0x9db6ee, 0xb7a4e0, 0xffd9c0] };
const NUM = { keyI: [2.45, 2.1, 4.9], hemiI: [.60, .82, .88], env: [.30, .40, .46], dens: [.0082, .0080, .0072] };

export async function createSky(ctx) {
  const { scene, camera, renderer, run } = ctx; const tN = noiseTexture(); const q0 = (ctx.quality ?? 2) <= 0;
  const cur = {}, night = {}, nightTo = {}; for (const k in KEYS) { cur[k] = C(0); night[k] = C(KEYS[k][0]); nightTo[k] = night[k].clone(); }
  const base = { moon: C(0xdfe8ff), aurora: .55, cloud: 1, hills: 1, lights: 1, stars: 1, disc: 1, sun: 1 }, opt = { ...base, moon: base.moon.clone() }, optTo = { ...base, moon: base.moon.clone() };
  const aurA = C(0x1fd88a), aurB = C(0x7a4ae0);
  scene.matrixAutoUpdate = false; // the world itself never moves. Left on, three.js works out the place of every single thing again in every frame, also of what stands still
  scene.fog = new THREE.FogExp2(KEYS.fog[0], NUM.dens[0]); scene.background = cur.fog;

  const v3 = (c) => ({ value: c });
  const U = { tN: v3(tN), uW: v3(512), uT: v3(0), uH: v3(21), uAurora: v3(.5), uStars: v3(1), uCloud: v3(1), uHills: v3(1), uLights: v3(1), uDawn: v3(0), uGlow: v3(1), uZen: v3(cur.zen), uMid: v3(cur.mid), uHor: v3(cur.hor), uFog: v3(cur.fog), uHillA: v3(cur.hillA), uHillB: v3(cur.hillB),
    uMoonC: v3(opt.moon), uSunC: v3(cur.sun), uCloudD: v3(cur.cloudD), uCloudL: v3(cur.cloudL), uAurA: v3(aurA), uAurB: v3(aurB), uMV: v3(new THREE.Vector3(0, 0, -1)), uMoon: v3(new THREE.Vector4(-.19, .285, .056, 1)), uSun: v3(new THREE.Vector4(.13, -.05, .05, 0)) };
  const tAir = v3(null), domeMat = new THREE.ShaderMaterial({ vertexShader: DOME_V, fragmentShader: DOME_F, uniforms: { ...U, tAir }, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false });
  const bakeMat = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy*.5+.5; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: BAKE_F, uniforms: U, depthTest: false, depthWrite: false, fog: false, toneMapped: false });
  const bakeTri = new THREE.Mesh(new THREE.BufferGeometry(), bakeMat); bakeTri.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); bakeTri.frustumCulled = false; const bakeS = new THREE.Scene(), bakeC = new THREE.Camera(); bakeS.add(bakeTri); let air = null, airQ = -1, strip = 0, tick = 0, owed = true;
  const aimBake = (lite) => { airQ = +lite; air?.dispose(); air = new THREE.WebGLRenderTarget(U.uW.value = lite ? 1024 : 512, lite ? 512 : 256, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false }); tAir.value = air.texture; owed = true;
    if (lite) { domeMat.defines.BAKED = 1; bakeMat.defines.WHOLE = 1; } else { delete domeMat.defines.BAKED; delete bakeMat.defines.WHOLE; } domeMat.needsUpdate = bakeMat.needsUpdate = true; };
  function bake(q, all) { // quality 0: the whole sky, one eighth per frame. Above: curtains and clouds, every third frame
    const lite = q <= 0; if (airQ !== +lite) aimBake(lite);
    tick++; const pr = renderer.properties.get(bakeMat).currentProgram; if (pr && !pr.isReady()) { owed = true; return; } // the graphics driver is still building the shader (only while loading): nobody waits for it, the first picture comes a little later
    all ||= owed; owed = false; if (!all && !lite && tick % 3) return; const part = lite && !all, w = air.width / 8; air.scissorTest = part; if (part) { air.scissor.set(strip * w, 0, w, air.height); strip = (strip + 1) % 8; } else air.scissor.set(0, 0, air.width, air.height);
    const back = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(air); renderer.render(bakeS, bakeC); renderer.setRenderTarget(back); renderer.autoClear = ac; }
  { aimBake(q0); const back = renderer.getRenderTarget(); renderer.setRenderTarget(air); renderer.compile(bakeS, bakeC); renderer.setRenderTarget(back); }
  const dome = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), domeMat); dome.frustumCulled = false; dome.renderOrder = 900; dome.matrixAutoUpdate = false; dome.name = 'sky'; scene.add(dome);

  // ---- lights ----
  const sun = new THREE.DirectionalLight(0xffffff, 3); sun.castShadow = true; sun.name = 'moon-sun'; scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1); scene.add(hemi);
  const keyL = new THREE.PointLight(0xffb070, 60, 15, 1.6); scene.add(keyL); // warm back light that rides with the sleigh
  const blasts = []; for (let i = 0; i < 2; i++) { const l = new THREE.PointLight(0xffa040, 0, 75, 1.55); l.position.set(0, -500, 0); scene.add(l); blasts.push({ light: l, t: 1, dur: 0, power: 0, y: 0, ride: 0, seed: i * 7.3 }); }
  // which lights are on at this quality. The number of lights is baked into every shader, so new variants are built first and switched to when the driver has them
  let nB = 2, rider = null, lightQ = -1, relit = 0; const PCF5 = THREE.ShaderChunk.shadowmap_pars_fragment, PCF1 = PCF5.replace(/float phi = interleavedGradientNoise\( gl_FragCoord\.xy \) \* PI2;\s*shadow = \([\s\S]*?\) \* 0\.2;/, 'shadow = texture( shadowMap, shadowCoord.xyz );');
  const lightsFor = (q) => { keyL.visible = q >= 2; nB = q <= 0 ? 1 : 2; blasts.forEach((b, i) => { b.light.visible = i < nB; if (i >= nB) { b.t = b.dur; b.light.intensity = 0; } b.ride = 0; }); rider = q >= 2 ? null : blasts[nB - 1]; };
  function relight(q) {
    const was = lightQ; lightQ = q; THREE.ShaderChunk.shadowmap_pars_fragment = q <= 0 ? PCF1 : PCF5; if (was < 0) return lightsFor(q); const id = ++relit, back = renderer.getRenderTarget(); let t0 = performance.now();
    lightsFor(q); renderer.setRenderTarget(ctx.post?.target ?? null); try { renderer.compile(scene, camera); } catch (e) { console.warn('sky lights', e); } renderer.setRenderTarget(back); lightsFor(was);
    const look = () => { if (id !== relit) return; if (performance.now() - t0 < 5000 && (renderer.info.programs || []).some((p) => !p.isReady())) return setTimeout(look, 60); lightsFor(q); }; setTimeout(look, 60);
  }
  // shadows: a box around the visible street [half width, ahead, behind, roof height], seen from the light with the street running up the map
  let shadowQ = -1, BX = [36, 78, 10, 14], shW = 0, shH = 0, odd = 0; const street = new THREE.Vector3(0, 0, -1);
  const setShadow = () => { shadowQ = ctx.quality ?? 2; const i = Math.max(0, Math.min(2, shadowQ)), s = sun.shadow, n = [1024, 1024, 2048][i]; if (s.mapSize.x !== n) { s.mapSize.set(n, n); s.map?.dispose(); s.map = null; } BX = [[21, 64, 8, 12], [25, 70, 8, 13], [36, 78, 10, 14]][i];
    s.camera.up.copy(street); s.camera.near = 1; s.camera.far = 260; shW = shH = 0; s.bias = -.0004; s.normalBias = [.09, .08, .06][i]; s.radius = [1, 1.6, 2][i]; s.autoUpdate = i > 0; s.needsUpdate = true; relight(shadowQ); };
  setShadow();

  // ---- reflections: three tiny baked skies (night, violet, sunrise), swapped while dimmed ----
  const envs = (() => { const pm = new THREE.PMREMGenerator(renderer), out = [], es = new THREE.Scene(); const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, toneMapped: false, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      uniforms: { a: v3(C(0)), b: v3(C(0)), g: v3(C(0)), m: v3(C(0)), md: v3(new THREE.Vector3()), w: v3(1) }, fragmentShader: `varying vec3 d; uniform vec3 a,b,g,m,md; uniform float w; void main(){ vec3 n = normalize(d); float y = n.y; vec3 c = mix(b, a, smoothstep(0., .7, y)); c = mix(c, g, smoothstep(.04, -.10, y)); c += m*(smoothstep(.955,.985, dot(n, md))*9. + pow(max(dot(n,md),0.), 9.)*.8);
      float az = atan(n.x, n.z); float win = smoothstep(.55,.9, sin(az*9.)*.5+.5)*smoothstep(-.34,-.24,y)*smoothstep(-.04,-.12,y); c += vec3(1.,.52,.16)*win*1.1*w; gl_FragColor = vec4(c, 1.); }` });
    const box = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 20), m); es.add(box); const pt = renderer.getRenderTarget(), tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
    [[0x0c1a4e, 0x2f56b0, 0x5b78c8, 0xcfdcff, [-.62, .62, -.48], 1], [0x232466, 0xa070b0, 0x7a70b8, 0xffb0a0, [.1, .35, -.9], .8], [0x5c74c8, 0xffb27a, 0xd8a0a8, 0xffc27a, [.2, .22, -.95], .4]].forEach(([a, b, g, mm, md, w]) => { const u = m.uniforms; u.a.value.set(a); u.b.value.set(b); u.g.value.set(g).multiplyScalar(.55); u.m.value.set(mm); u.md.value.set(...md).normalize(); u.w.value = w; out.push(pm.fromScene(es, .02).texture); });
    renderer.toneMapping = tm; renderer.setRenderTarget(pt); pm.dispose(); m.dispose(); return out; })();
  let envI = 0; scene.environment = envs[0]; scene.environmentIntensity = NUM.env[0];

  // ---- snow ----
  const big = q0 ? 26 : 46, MAXN = q0 ? 620 : 2600, sg = new THREE.InstancedBufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); sg.setIndex([0, 1, 2, 0, 2, 3]);
  { const r = ctx.rng.fork ? ctx.rng.fork() : Math.random, a = new Float32Array(MAXN * 4), k = new Float32Array(MAXN); for (let i = 0; i < MAXN; i++) { a[i * 4] = r(); a[i * 4 + 1] = r(); a[i * 4 + 2] = r(); a[i * 4 + 3] = r(); k[i] = i < big ? 1 : 0; } sg.setAttribute('aS', new THREE.InstancedBufferAttribute(a, 4)); sg.setAttribute('aK', new THREE.InstancedBufferAttribute(k, 1)); }
  const SU = { uT: v3(0), uPx: v3(1 / 900), uAsp: v3(1.78), uDrift: v3(1), uCam: v3(new THREE.Vector3()), uVel: v3(new THREE.Vector3()), uCol: v3(cur.flake), uB: v3([new THREE.Vector4(0, -999, 0, 0), new THREE.Vector4(0, -999, 0, 0)]), uBC: v3([C(0), C(0)]) };
  const snow = new THREE.Mesh(sg, new THREE.ShaderMaterial({ vertexShader: SNOW_V, fragmentShader: SNOW_F, uniforms: SU, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false })); snow.frustumCulled = false; snow.renderOrder = 60; snow.name = 'snowfall'; scene.add(snow);

  // ---- state ----
  const dirN = new THREE.Vector3(-.60, .62, -.50).normalize(), dirV = new THREE.Vector3(-.10, .50, -.86).normalize(), dirD = new THREE.Vector3(.26, .30, -.92).normalize(), dir = dirN.clone(), dirS = dirN.clone();
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), ctr = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), prev = new THREE.Vector3(), vel = new THREE.Vector3(), size = new THREE.Vector2(), m3 = new THREE.Matrix3(); let t = 0, heroO = null, dawn = run?.dawn || 0, first = true, placeK = 1;
  const tri = (arr, d) => d < .5 ? arr[0] + (arr[1] - arr[0]) * d * 2 : arr[1] + (arr[2] - arr[1]) * (d * 2 - 1);
  const K1 = {}, K2 = {}; for (const k in KEYS) { K1[k] = C(KEYS[k][1]); K2[k] = C(KEYS[k][2]); }

  const api = {
    sun, hemi, key: keyL, blasts, noise: tN, dome, snow, palette: cur, dir, uniforms: U,
    get dawn() { return dawn; },
    // colours are optional: {zenith, mid, horizon, fog, hills, hillsDark, moon, cloud, cloudLit, key, ambient, bounce, aurora 0..1, clouds 0..1, hillHeight, lights 0..1, stars 0..1, snow 0..1}
    // and for places without air: disc 0..1 (the moon itself), sun (strength of the key light), drift (speed of what falls; below 1 it glitters)
    setPlace(place) { const s = place?.sky || {}; const map = { zen: 'zenith', mid: 'mid', hor: 'horizon', fog: 'fog', hillA: 'hills', hillB: 'hillsDark', cloudD: 'cloud', cloudL: 'cloudLit', key: 'key', hemiS: 'ambient', hemiG: 'bounce', flake: 'flake' };
      for (const k in KEYS) nightTo[k].set(s[map[k]] ?? KEYS[k][0]);
      if (s.zenith !== undefined && s.mid === undefined) nightTo.mid.copy(nightTo.zen).lerp(nightTo.hor, .42); if (s.fog === undefined && s.horizon !== undefined) nightTo.fog.copy(nightTo.hor).multiplyScalar(.72);
      if (s.hills !== undefined && s.hillsDark === undefined && typeof s.hills !== 'object') nightTo.hillB.copy(nightTo.hillA).multiplyScalar(.35);
      if (s.horizon !== undefined && s.cloud === undefined) nightTo.cloudD.copy(nightTo.zen).lerp(nightTo.mid, .5); if (s.horizon !== undefined && s.cloudLit === undefined) nightTo.cloudL.copy(nightTo.hor).lerp(C(0xffffff), .18);
      optTo.moon.set(s.moon ?? 0xdfe8ff); optTo.aurora = s.aurora === true ? 1 : s.aurora === false ? 0 : +(s.aurora ?? base.aurora); optTo.cloud = +(s.clouds ?? 1); optTo.hills = +(s.hillHeight ?? 1); optTo.lights = +(s.lights ?? 1); optTo.stars = +(s.stars ?? 1); optTo.snow = +(s.snow ?? 1); optTo.disc = +(s.disc ?? 1); optTo.sun = +(s.sun ?? 1); SU.uDrift.value = +(s.drift ?? 1); placeK = 0; },
    // a burst that lights the whole street
    blast(pos, { color = 0xffa836, power = 1, dur = 1.8 } = {}) { let b = blasts[0], best = 1e9; for (let i = 0; i < nB; i++) { const x = blasts[i]; const left = x.t >= x.dur ? -1 : x.power * (1 - x.t / x.dur); if (left < best) { best = left; b = x; } }
      if (best > power) return b; b.t = 0; b.dur = dur; b.power = power; b.ride = 0; b.light.decay = 1.55; b.light.color.set(color); b.light.position.copy(pos); b.y = pos.y + 2.5; return b; },
    update(dt, c = ctx) {
      dt = Math.min(dt || 0, .1); t += dt; const q = c.quality ?? 2; if (q !== shadowQ) setShadow();
      const want = Math.min(1, Math.max(0, run?.dawn ?? 0)); dawn = first ? want : dawn + (want - dawn) * (1 - Math.exp(-dt * (want < dawn ? 3.2 : 1.8)));
      if (placeK < 1) { placeK = first ? 1 : Math.min(1, placeK + dt / 2.5); const k = first ? 1 : 1 - Math.exp(-dt * 1.6); for (const n in night) night[n].lerp(nightTo[n], placeK >= 1 ? 1 : k); opt.moon.lerp(optTo.moon, k); for (const n of ['aurora', 'cloud', 'hills', 'lights', 'stars', 'disc', 'sun']) opt[n] += (optTo[n] - opt[n]) * (placeK >= 1 ? 1 : k); }
      for (const n in cur) { if (dawn < .5) cur[n].copy(night[n]).lerp(K1[n], dawn * 2); else cur[n].copy(K1[n]).lerp(K2[n], dawn * 2 - 1); }
      const cam = camera.position, sp = run?.sleigh?.pos, sv = run?.sleigh?.vel; if (first) prev.copy(cam);
      vel.copy(cam).sub(prev); if (dt > 1e-4 && vel.lengthSq() < 900) vel.multiplyScalar(1 / dt); else vel.set(0, 0, 0); prev.copy(cam); if (vel.lengthSq() < 1 && sv) vel.copy(sv);
      // dome
      const night01 = 1 - THREE.MathUtils.smoothstep(dawn, .25, .8), sunUp = THREE.MathUtils.smoothstep(dawn, .42, 1); U.uT.value = t % 5000; U.uH.value = cam.y; U.uDawn.value = dawn; U.uAurora.value = opt.aurora * night01; U.uStars.value = opt.stars * (1 - THREE.MathUtils.smoothstep(dawn, .3, .85)); U.uCloud.value = opt.cloud; U.uHills.value = opt.hills; U.uLights.value = opt.lights * (1 - .75 * dawn);
      U.uMoon.value.set(-.19, .285 - .10 * dawn, .056, (1 - .86 * THREE.MathUtils.smoothstep(dawn, .35, 1)) * opt.disc); { const m = U.uMoon.value, cz = Math.cos(m.x), ke = BEND.kx + (BEND.k - BEND.kx) * cz * cz, el = m.y - 2 * Math.sqrt(ke * Math.max(1, cam.y)) + 12 * BEND.k * cz; U.uMV.value.set(Math.sin(m.x), el, -cz).applyMatrix3(m3.setFromMatrix4(camera.matrixWorldInverse)); } U.uSun.value.set(.13, -.07 + .185 * sunUp, .046, THREE.MathUtils.smoothstep(dawn, .3, 1));
      bake(q, first || placeK < 1 || Math.abs(want - dawn) > .02);
      scene.fog.color.copy(cur.fog); scene.fog.density = tri(NUM.dens, dawn);
      // key light swings from the moon to the low sun, dimming through the middle
      if (dawn < .5) dirS.copy(dirN).lerp(dirV, dawn * 2).normalize(); else dirS.copy(dirV).lerp(dirD, dawn * 2 - 1).normalize(); dir.copy(dirS);
      sun.color.copy(cur.key); sun.intensity = tri(NUM.keyI, dawn) * (1 + (opt.sun - 1) * (1 - dawn)); hemi.color.copy(cur.hemiS); hemi.groundColor.copy(cur.hemiG); hemi.intensity = tri(NUM.hemiI, dawn);
      const e = dawn < .30 ? 0 : dawn < .72 ? 1 : 2; if (e !== envI) { envI = e; scene.environment = envs[e]; } const near = Math.min(Math.abs(dawn - .30), Math.abs(dawn - .72)); scene.environmentIntensity = tri(NUM.env, dawn) * (.55 + .45 * Math.min(1, near * 9));
      // shadow frustum: the street box projected on the map, whole metres, centre snapped to whole texels. Quality 0 draws it every second frame, a page that is too slow (ctx.shed) every third
      odd = (odd + 1) % (c.shed > 1 ? 3 : 2); if (q > 0 || odd === 1 || first) { const sh = sun.shadow, len = BX[1] + BX[2], n = sh.mapSize.x; X.crossVectors(street, dir).normalize(); Y.crossVectors(dir, X);
        const w = Math.ceil((Math.abs(X.x) * 2 * BX[0] + Math.abs(X.y) * BX[3] + Math.abs(X.z) * len) / 2) * 2, h = Math.ceil((Math.abs(Y.x) * 2 * BX[0] + Math.abs(Y.y) * BX[3] + Math.abs(Y.z) * len) / 2) * 2; if (w !== shW || h !== shH) { shW = w; shH = h; const k = sh.camera; k.left = -w / 2; k.right = w / 2; k.bottom = -h / 2; k.top = h / 2; k.updateProjectionMatrix(); }
        ctr.set((sp ? sp.x : cam.x) * .35, BX[3] * .42, (sp ? sp.z : cam.z - 13) + BX[2] - len / 2); const tx = w / n, ty = h / n, cx = Math.round(ctr.dot(X) / tx) * tx, cy = Math.round(ctr.dot(Y) / ty) * ty, cz = ctr.dot(dir);
        ctr.copy(X).multiplyScalar(cx).addScaledVector(Y, cy).addScaledVector(dir, cz); sun.target.position.copy(ctr); sun.position.copy(ctr).addScaledVector(dir, 120); sun.updateMatrixWorld(); sun.target.updateMatrixWorld(); if (q <= 0) sh.needsUpdate = true; }
      // the moving sleigh would find its own shadow one frame late every second frame and flicker: at quality 0 it casts but does not receive (models load late, so look again now and then)
      if (q <= 0 && tick % 64 === 1) { heroO ||= scene.getObjectByName('hero'); heroO?.traverse((o) => { if (o.receiveShadow) o.receiveShadow = false; }); }
      if (sp) { keyL.position.set(sp.x + 4.2, sp.y + 4.6, sp.z + 6.2); keyL.intensity = 62 * (1 - .35 * dawn); keyL.color.setHex(0xffa860);
        if (rider && rider.t >= rider.dur) { const l = rider.light; rider.ride = Math.min(1, rider.ride + dt * 1.4); l.position.copy(keyL.position); l.color.copy(keyL.color); l.decay = 1.6; l.distance = 15; l.intensity = keyL.intensity * rider.ride; } }
      // blasts
      for (const b of blasts) { const l = b.light; if (b.t >= b.dur) { b.lit = 0; if (l.intensity && !(b === rider && sp)) l.intensity = 0; continue; } b.t += dt; const k = Math.min(1, b.t / b.dur), at = Math.min(1, b.t / .045), fl = 1 + .16 * Math.sin(t * 41 + b.seed) + .10 * Math.sin(t * 67 + b.seed * 2);
        l.position.y = b.y + 7 * (1 - Math.exp(-b.t * 1.6)) * Math.min(1.5, b.power); l.intensity = b.power * (q <= 0 ? 448 : 560) * at * (Math.exp(-b.t * 4.2) + .42 * (1 - k) * (1 - k)) * fl; l.distance = 62 + 26 * Math.min(2, b.power); b.lit = l.intensity; }
      // snow
      renderer.getSize(size); SU.uT.value = t % 3000; SU.uAsp.value = camera.aspect; SU.uPx.value = 1 / Math.max(300, size.y); SU.uCam.value.copy(cam); SU.uVel.value.copy(vel); sg.instanceCount = Math.round((q <= 0 ? Math.min(600, MAXN) : q === 1 ? 1500 : MAXN) * (optTo.snow ?? 1));
      for (let i = 0; i < 2; i++) { const l = blasts[i].light; SU.uB.value[i].set(l.position.x, l.position.y, l.position.z, (blasts[i].lit || 0) * .32); SU.uBC.value[i].copy(l.color); }
      first = false;
    },
  };
  // explosions light the street by themselves
  const at = (p) => p?.pos || p?.house?.chimney;
  ctx.bus?.on('hit', (e) => { const p = at(e); if (!p) return; const pw = .8 + .5 * Math.min(1.6, e.power ?? 1); if (e.verdict === 'wreck' || e.verdict === 'wrongCoal') api.blast(p, { color: 0xff6a22, power: pw * .95, dur: 2 }); else if (e.verdict === 'wrongGift') api.blast(p, { color: 0xc6ff7a, power: .5, dur: 1.1 }); else api.blast(p, { color: 0xffa22c, power: pw * 1.15, dur: 2.4 }); });
  ctx.bus?.on('splat', (e) => { if (e.pos) api.blast(e.pos, { color: e.kind === 'coal' ? 0xff6a22 : 0xffc060, power: .34, dur: .8 }); });
  ctx.bus?.on('big:boom', (e) => { if (e.pos) { api.blast(e.pos, { color: 0xffc050, power: 3.4, dur: 5.5 }); api.blast(new THREE.Vector3(e.pos.x * .3, e.pos.y + 8, e.pos.z + 16), { color: 0xff7a3a, power: 1.6, dur: 4 }); } });
  api.update(0, ctx); return api;
}
