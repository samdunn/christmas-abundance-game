// One painted PBR material for every prop, plus glow sprites / light pools and a tiny GPU particle pool.
import * as THREE from 'three';

const NOISE = /* glsl */`
float ph31(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p, p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float pvn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
  return mix(mix(mix(ph31(i),ph31(i+vec3(1,0,0)),f.x),mix(ph31(i+vec3(0,1,0)),ph31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(ph31(i+vec3(0,0,1)),ph31(i+vec3(1,0,1)),f.x),mix(ph31(i+vec3(0,1,1)),ph31(i+vec3(1,1,1)),f.x),f.y),f.z); }
`;
const VPARS = /* glsl */`
attribute vec4 aCol; attribute vec4 aFx; attribute vec2 aVar;
attribute vec4 iA; attribute vec4 iB; attribute vec4 iC;
uniform float uTime; uniform vec2 uWind;
`;
// iA = bendX, bendZ (metres at sway 1), power, coat(+cheer/-soot)   iB = tint rgb, phase   iC = snow load, variant, extra (squash), alarm
const VBEGIN = /* glsl */`
vec3 transformed = vec3(position);
{
#ifdef PLEAF
  float hide_ = 0.;
#else
  float hide_ = (aVar.x > .5 && abs(aVar.x - iC.y) > .5) ? 1. : 0.;
  if (aVar.y > 2.5 && aVar.y < 3.5 && iA.z <= .001) hide_ = 1.;
#endif
  transformed -= normal * aFx.w * (1. - clamp(iC.x, 0., 1.)) * .09;
  vec3 ip_ = instanceMatrix[3].xyz; float ph_ = iB.w*6.2831 + ip_.x*.13 + ip_.z*.11;
  vec2 w_ = uWind * vec2(sin(uTime*1.13+ph_)*.6 + sin(uTime*2.7+ph_*1.7+position.y*.6)*.3 + .35, cos(uTime*.93+ph_*1.3)*.5 + sin(uTime*2.1+ph_*2.1+position.y*.5)*.25);
  float sw_ = aFx.x;
#ifdef PLEAF
  transformed.y += (1. - clamp(iC.x, 0., 1.)) * length(position.xz) * .22; // boughs spring up once the snow is off
#else
  if (aVar.y > 3.5) {
    float ch_ = aVar.y;
    if (ch_ < 4.5) sw_ = 0.;                                                    // windows keep their id in the sway slot
    else if (ch_ > 7.5 && ch_ < 8.5) { transformed.y += iC.z * sw_; sw_ = 0.; }  // trampoline mat
    else if (ch_ > 8.5 && ch_ < 9.5) { float g_ = iC.z*sw_ + .06*sin(uTime*1.7 + sw_*2. + iB.w*6.28); vec2 q_ = vec2(transformed.y - 2.35, transformed.z); transformed.y = 2.35 + q_.x*cos(g_) - q_.y*sin(g_); transformed.z = q_.x*sin(g_) + q_.y*cos(g_); sw_ = 0.; } // swings
    else if (ch_ > 9.5 && ch_ < 10.5) { transformed.y += abs(position.x) * sin(uTime*42.) * iC.z; sw_ = 0.; } // wings
  }
#endif
  vec2 b_ = (iA.xy + w_) * sw_;
  // little shiver of the outer boughs while the tree is moving fast
  float sq_ = dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
  vec3 lb_ = (vec3(b_.x, 0., b_.y) * mat3(instanceMatrix)) / max(sq_, 1e-4);
  transformed += lb_; transformed.y -= dot(b_, b_) * .10 * step(.3, sw_);
  if (hide_ > .5) transformed = vec3(0.);
}
`;

export function makeMaterials(ctx) {
  const U = { uTime: { value: 0 }, uQ: { value: 2 }, uWind: { value: new THREE.Vector2(0.16, 0.10) }, uSnowLit: { value: new THREE.Color(0xeef3ff) }, uSnowShade: { value: new THREE.Color(0x8fa8ea) }, uGlowK: { value: 1 }, uRim: { value: new THREE.Color(0x4d74d8) } };
  function patch(m, opt = {}) {
    if (opt.leaf) m.defines = { ...(m.defines || {}), PLEAF: 1 };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
${VPARS}
varying vec4 vCol; varying vec4 vFx; varying vec4 vTint; varying vec4 vSt; varying vec3 vLp; varying vec3 vWp; varying vec3 vWn; varying vec2 vVr;`)
        .replace('#include <begin_vertex>', `${VBEGIN}
vCol = aCol; vFx = aFx; vTint = iB; vSt = vec4(iA.z, iA.w, iC.x, iC.w); vVr = aVar;
{ float sc_ = length(instanceMatrix[0].xyz); vLp = position*sc_ + vec3(iB.w*41., iB.w*17., iB.w*23.); }
vWp = (instanceMatrix * vec4(transformed, 1.)).xyz; vWn = normalize(mat3(instanceMatrix) * normal);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
${NOISE}
uniform float uTime; uniform float uQ; uniform vec3 uSnowLit, uSnowShade, uRim; uniform float uGlowK;
varying vec4 vCol; varying vec4 vFx; varying vec4 vTint; varying vec4 vSt; varying vec3 vLp; varying vec3 vWp; varying vec3 vWn; varying vec2 vVr;
float pSnow, pGloss, pN1; vec3 pEmit;
#ifdef PLEAF
  #define PCH 0.
#else
  #define PCH vVr.y
#endif`)
        .replace('#include <color_fragment>', `
{
  vec3 P = vLp; float n1 = .5, n2 = .5, vd_ = length(vViewPosition); if (vd_ < 60. + 45.*uQ) n1 = pvn(P*1.55); if (vd_ < 26. + 24.*uQ) n2 = pvn(P*5.7+11.3); pN1 = n1; // grain is smaller than a pixel further out
  float up = gl_FrontFacing ? vWn.y : -vWn.y;
  vec3 base = vCol.rgb * mix(vec3(1.), vTint.rgb, vFx.z);
  base *= .82 + .36*(n1*.55 + n2*.45);
  base *= mix(vec3(.94,.98,1.07), vec3(1.06,1.,.94), n1);
  pGloss = (PCH > 5.5 && PCH < 6.5) ? 1. : 0.;
#ifdef PLEAF
  // boughs: a comb of needles cut into the edge, painted in light and dark strokes
  float eu = abs(vVr.x), sl = vVr.y; float nd = abs(fract(sl*4.6 - eu*1.15 + n1*.5) - .5)*2., fi = abs(fract(sl*12.5 - eu*2.7 + n2*.6) - .5)*2.;
  if (eu > .58 + .44*nd*(.55+.45*fi) + .10*n2) discard;
  base *= mix(.52, 1.55, nd*.45 + fi*.55*smoothstep(.1,.6,eu)); base += vec3(.010,.035,.022)*smoothstep(.6,1.,eu)*fi;
#endif
  float th = 1.02 - clamp(vSt.z, 0., 1.)*.54;
  pSnow = smoothstep(th-.06, th+.06, vFx.w + (n2-.5)*.36 + (n1-.5)*.18) * step(.01, vFx.w);
  float ao = vCol.a;
  // clumps: bright rounded crowns, blue shaded lips where the snow ends
  float body = smoothstep(th-.02, th+.40, vFx.w + (n2-.5)*.30 + (n1-.5)*.22);
  vec3 snowC = mix(uSnowShade, uSnowLit, clamp(ao*(.30+.75*body) + (n1-.5)*.30, 0., 1.));
  base = mix(base * ao, snowC * mix(.42, 1., ao) * mix(.80, 1.04, body), pSnow);
  pEmit = vec3(0.);
  // coats: confetti + tinsel, or soot
  float coat = vSt.y;
  if (coat > .01) {
    float cov = coat * smoothstep(-.15, .65, up);
    vec2 g = vWp.xz*4.6 + vWp.y*1.7; vec2 c = floor(g), f = fract(g)-.5; vec4 h = fract(sin(vec4(dot(c,vec2(127.1,311.7)), dot(c,vec2(269.5,183.3)), dot(c,vec2(419.2,371.9)), dot(c,vec2(83.1,97.3))))*43758.5453);
    f -= (h.xy-.5)*.5; float a = h.z*6.28; f = mat2(cos(a),-sin(a),sin(a),cos(a))*f; float m = step(abs(f.x), .23)*step(abs(f.y), .13) * step(h.w, cov*.95);
    vec3 cc = h.x < .2 ? vec3(.95,.08,.10) : h.x < .4 ? vec3(1.,.68,.12) : h.x < .6 ? vec3(.08,.62,.28) : h.x < .78 ? vec3(.10,.55,.95) : vec3(.85,.18,.75);
    base = mix(base, cc, m); pSnow *= 1.-m; pEmit += cc*m*(.10 + 1.6*step(.93, fract(h.y*7.+uTime*.35)));
  } else if (coat < -.01) {
    float so = clamp(-coat*1.25 - (1.-n1)*.35 - (n2-.5)*.4, 0., 1.);
    base = mix(base, vec3(.022,.020,.022), so*.93); pSnow *= 1.-so;
  }
  diffuseColor.rgb = base;
}`)
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(mix(.80 + pN1*.12, .20, pGloss), .88, pSnow);`)
        .replace('#include <emissivemap_fragment>', `
{
  float ch = PCH; vec3 em = vec3(0.);
  if (ch > 1.5 && ch < 2.5) { float on = vSt.w > .01 ? step(.0, sin(uTime*15.7 + vTint.w*6.28)) : 0.; em = vCol.rgb * (.06 + 7.*on); }
  else if (ch > 2.5 && ch < 3.5) { float h = fract(sin(dot(floor(vVr.x*7.+vCol.rgb*13.), vec3(12.9,78.2,37.7)) + vTint.w*91.)*4375.5); em = vCol.rgb * vFx.y * vSt.x * (.72 + .28*sin(uTime*(1.5+h*2.5) + h*40.)); }
  else if (ch > 3.5 && ch < 4.5) { float h = fract(sin(vFx.x*91.7 + vTint.w*437.)*4375.5); float on = smoothstep(h-.02, h+.02, vSt.x); em = mix(vec3(.010,.018,.05), vCol.rgb * vFx.y * (.65+.5*h) * (.80+.35*pN1), on); }
  else em = vCol.rgb * vFx.y * vSt.x;
  totalEmissiveRadiance += em + pEmit;
  // moonlit snow keeps a soft inner glow; a cool rim separates silhouettes from the ground
  vec3 V = normalize(vViewPosition); float fr = pow(1. - clamp(dot(normalize(normal), V), 0., 1.), 3.);
  totalEmissiveRadiance += pSnow * vCol.a * vec3(.030,.052,.125) * uGlowK + uRim * fr * (.10 + .16*pSnow) * vCol.a;
  if (pSnow > .4 && uQ > .5 && length(vViewPosition) < 34.) { vec3 sp = floor(vWp*22.); float s = ph31(sp); vec3 vv = floor(V*14.+s*20.); float k = step(.9965, fract(s*91.7 + ph31(vv)*.9)); totalEmissiveRadiance += k * vec3(.9,1.05,1.5) * 1.6 * smoothstep(34., 8., length(vViewPosition)); }
}`);
    };
    m.customProgramCacheKey = () => 'sleighprops5' + (opt.key || ''); return m;
  }
  const mat = patch(new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 }));
  const leaf = patch(new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, side: THREE.DoubleSide }), { key: 'd', leaf: true });
  const mkDepth = (lf) => { const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: lf ? THREE.DoubleSide : THREE.FrontSide }); if (lf) d.defines = { PLEAF: 1 };
    d.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VPARS}`).replace('#include <begin_vertex>', VBEGIN); }; d.customProgramCacheKey = () => 'sleighpropsdepth3' + (lf ? 'l' : ''); return d; };
  return { U, mat, leaf, depth: mkDepth(false), depthLeaf: mkDepth(true) };
}

// ---------- glows: camera-facing halos and flat light pools, one draw call ----------
// an eight-sided card that just covers the unit circle: a sixth less to fill than a square
const card = () => { const g = new THREE.BufferGeometry(), p = [], c = 1 / Math.cos(Math.PI / 8); for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * Math.PI * 2; p.push(Math.cos(a) * c, Math.sin(a) * c, 0); } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7]); return g; };
export function makeGlows(ctx, U, cap = 700) {
  const g = new THREE.InstancedBufferGeometry(); const q = card(); g.index = q.index; g.setAttribute('position', q.attributes.position);
  const P = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), Cc = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), M = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
  P.setUsage(THREE.DynamicDrawUsage); Cc.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iP', P); g.setAttribute('iCol', Cc); g.setAttribute('iMode', M); g.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: Object.assign(THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]), { uQ: U.uQ }), fog: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: /* glsl */`#include <common>
#include <bend_pars>
#include <fog_pars_vertex>
attribute vec4 iP; attribute vec4 iCol; attribute float iMode; uniform float uQ; varying vec2 vU; varying vec4 vC; varying float vM;
#ifdef USE_FOG
  uniform float fogDensity;
#endif
void main(){ vM = iMode; vec4 mvPosition = viewMatrix * vec4(bendWorld(iP.xyz), 1.); float d = -mvPosition.z, far_ = 1e4;
  #ifdef USE_FOG
    far_ = 1.7/max(fogDensity, 1e-4);
  #endif
  // gone behind the lens, in the fog and right in front of the glass; phones keep only the strong ones
  float p = iCol.a * smoothstep(iP.w*.8 + 1.5, iP.w*2.2 + 6., d); if (d > far_ || (uQ < .5 && (iMode > .5 || iCol.a < .3))) p = 0.;
  vC = vec4(iCol.rgb, p);
  // the card shrinks to where the light still shows
  float cut = pow(clamp(.0035/max(p*max(iCol.r, max(iCol.g, iCol.b))*(iMode > .5 ? .35 : .55), 1e-5), 0., 1.), iMode > .5 ? .5 : .3125), rv = 1. - cut; vU = position.xy*rv;
  if (rv < .03) { gl_Position = vec4(0., 0., 2., 1.);
    #ifdef USE_FOG
      vFogDepth = 0.;
    #endif
    return; }
  if (iMode > .5) { vec3 w = iP.xyz + vec3(vU.x, 0., -vU.y)*iP.w; mvPosition = viewMatrix * vec4(bendWorld(w), 1.); }
  else { mvPosition.xy += vU*iP.w; mvPosition.z += min(iP.w*.5, 1.2); }
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
    fragmentShader: /* glsl */`#include <common>
#include <fog_pars_fragment>
varying vec2 vU; varying vec4 vC; varying float vM;
void main(){ float r = length(vU); if (r > 1.) discard; float a = 1.-r; float k = vM > .5 ? a*a*(.35+.65*a) : (pow(a, 3.2)*.55 + pow(a, 9.)*1.3);
  vec3 c = vC.rgb * vC.a * k;
  #ifdef USE_FOG
    float ff = 1. - exp(-fogDensity*fogDensity*vFogDepth*vFogDepth); c *= 1.-ff;
  #endif
  gl_FragColor = vec4(c, 1.); }`,
  });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.name = 'props:glow'; ctx.scene.add(mesh);
  const own = []; let dirty = false;
  const api = {
    mesh, get count() { return own.length; },
    add(x, y, z, size, col, power, mode = 0) { if (own.length >= cap) return null; const h = { s: own.length, x, y, z, size, col, power, mode }; own.push(h); api.set(h); M.array[h.s] = mode; M.needsUpdate = true; g.instanceCount = own.length; return h; },
    set(h) { const o = h.s * 4, a = P.array, c = Cc.array; a[o] = h.x; a[o + 1] = h.y; a[o + 2] = h.z; a[o + 3] = h.size; c[o] = h.col[0]; c[o + 1] = h.col[1]; c[o + 2] = h.col[2]; c[o + 3] = h.power; dirty = true; },
    remove(h) { const l = own.pop(); if (l !== h) { own[h.s] = l; l.s = h.s; api.set(l); M.array[l.s] = l.mode; M.needsUpdate = true; } g.instanceCount = own.length; dirty = true; },
    flush() { if (dirty) { P.needsUpdate = true; Cc.needsUpdate = true; dirty = false; } },
  };
  return api;
}

// ---------- GPU particles: ballistic snow clumps, soft puffs, water, gas, confetti ----------
export function makePuffs(ctx, U, cap = 900) {
  const g = new THREE.InstancedBufferGeometry(); const q = card(); g.index = q.index; g.setAttribute('position', q.attributes.position);
  const A = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
  const a0 = A(4), a1 = A(4), a2 = A(4), a3 = A(4); a0.array.fill(-1e3); g.setAttribute('p0', a0); g.setAttribute('p1', a1); g.setAttribute('p2', a2); g.setAttribute('p3', a3); g.instanceCount = cap;
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: Object.assign(THREE.UniformsUtils.merge([THREE.UniformsLib.fog]), { uTime: U.uTime }), fog: true,
    vertexShader: /* glsl */`#include <common>
#include <bend_pars>
#include <fog_pars_vertex>
attribute vec4 p0,p1,p2,p3; uniform float uTime; varying vec2 vU; varying vec4 vC; varying float vK; varying float vS;
void main(){ float t = uTime - p0.w; float life = p1.w; float a = t/life; vU = position.xy; vK = p2.z; vS = p2.w; vec4 mvPosition = vec4(0.);
  if (t < 0. || a >= 1.) { gl_Position = vec4(0.,0.,2.,1.); vC = vec4(0.); 
#ifdef USE_FOG
  vFogDepth = 0.;
#endif
  return; }
  float drag = p2.z < .5 ? 2.6 : p2.z < 1.5 ? .5 : p2.z < 2.5 ? .25 : 1.4; float g = p2.z < .5 ? -.7 : p2.z < 1.5 ? -9. : p2.z < 2.5 ? -10. : p2.z < 3.5 ? -2.2 : .6;
  vec3 w = p0.xyz + p1.xyz*(1.-exp(-drag*t))/drag + vec3(0., .5*g*t*t*(p2.z > 2.5 && p2.z < 3.5 ? .5 : 1.), 0.);
  if (p2.z > .5 && p2.z < 2.5) w.y = max(w.y, .05);
  float s = mix(p2.x, p2.y, 1.-pow(1.-a, 2.));
  mvPosition = viewMatrix * vec4(bendWorld(w), 1.); float near_ = smoothstep(s + 1.5, s*2.5 + 6., -mvPosition.z);
  float r = p2.w*6.28 + (p2.z > 2.5 && p2.z < 3.5 ? t*7. : t*.5); vec2 q = position.xy; if (p2.z > 2.5 && p2.z < 3.5) q.y *= .55*cos(t*9.+p2.w*20.);
  mvPosition.xy += mat2(cos(r),sin(r),-sin(r),cos(r))*q*s;
  gl_Position = projectionMatrix * mvPosition; vC = p3; vC.a *= p2.z < .5 || p2.z > 3.5 ? (1.-a)*(1.-a)*smoothstep(0.,.08,a) : 1.-smoothstep(.75,1.,a);
  vC.a *= near_; if (vC.a < .012) gl_Position = vec4(0., 0., 2., 1.); // too faint or too close to the lens
  #include <fog_vertex>
}`,
    fragmentShader: /* glsl */`#include <common>
${NOISE}
#include <fog_pars_fragment>
varying vec2 vU; varying vec4 vC; varying float vK; varying float vS;
void main(){ float r = length(vU); float a; vec3 c = vC.rgb;
  if (vK > 2.5 && vK < 3.5) a = 1.;
  else if (vK < .5 || vK > 3.5) { float n = pvn(vec3(vU*2.3+vS*30., vS*9.)); a = smoothstep(1., .1, r + (n-.5)*.7) * (.55+.6*n); c *= .72 + .4*(vU.y*.5+.5) + .15*n; }
  else { a = smoothstep(1., .72, r); c *= .62 + .45*(vU.y*.5+.5); }
  gl_FragColor = vec4(c, vC.a*a); if (gl_FragColor.a < .01) discard;
  #include <fog_fragment>
}`,
  });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.name = 'props:puffs'; ctx.scene.add(mesh);
  let head = 0, live = 0, tick = false; mesh.visible = false;
  const R = Math.random; const attrs = [a0, a1, a2, a3];
  return {
    mesh,
    // kind: 0 soft puff, 1 snow clump, 2 water, 3 confetti, 4 gas
    emit(kind, x, y, z, vx, vy, vz, life, s0, s1, col, alpha) {
      if (U.uQ.value < 1) { if ((tick = !tick)) return; if (head >= 260) head = 0; } if (kind === 0 || kind === 4) s1 *= 0.86; const i = head * 4; a0.array[i] = x; a0.array[i + 1] = y; a0.array[i + 2] = z; a0.array[i + 3] = U.uTime.value; a1.array[i] = vx; a1.array[i + 1] = vy; a1.array[i + 2] = vz; a1.array[i + 3] = life;
      a2.array[i] = s0; a2.array[i + 1] = s1; a2.array[i + 2] = kind; a2.array[i + 3] = R(); a3.array[i] = col[0]; a3.array[i + 1] = col[1]; a3.array[i + 2] = col[2]; a3.array[i + 3] = alpha;
      head = (head + 1) % cap; live = Math.max(live, U.uTime.value + life); for (const a of attrs) a.needsUpdate = true; mesh.visible = true;
    },
    update() { if (mesh.visible && U.uTime.value > live) mesh.visible = false; },
  };
}
