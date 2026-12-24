// Suburbia: six storybook house archetypes, each in several colourways, nice and naughty dressing, all from code.
// One texture-array material paints brick, clapboard, shingles, snow, wood, stone, signs and the lit rooms behind the windows.
import * as THREE from 'three';
import { makeRng } from '../core/ctx.js';
import { House, HU, deformable, houseKit, PARTS, partDepth } from './houseBase.js';
import { pacer } from '../core/warm.js';
import { bake, fill } from '../core/bakery.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const STYLES = ['colonial', 'craftsman', 'victorian', 'ranch', 'cottage', 'aframe'], NODES = ['body', 'porchN', 'roof', 'snow', 'chimney', 'nice', 'niceRoof', 'naughty', 'naughtyRoof']; // as in house-plan.js, where they are built

/* ------------------------------------------------------------------ from the arrays of house-plan.js to textures and meshes */
const PAINTED = new Map(); // same page, same size: never painted twice
function paintArrays(size, aniso) {
  let p = PAINTED.get(size); if (p) return p; const mk = () => { const t = new THREE.DataArrayTexture(null, size, size, 10); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; return t; };
  PAINTED.set(size, p = [mk(), mk()]); fill(bake('paint', size), (d) => { p[0].image.data = d.col; p[1].image.data = d.nrm; p[0].needsUpdate = p[1].needsUpdate = true; }); return p;
}
function build(d) { // one shared vertex buffer in root space, one index list per use
  const a = d.attr, B = (x, n, norm) => new THREE.BufferAttribute(x, n, norm), A = { position: B(a.P, 3), normal: B(a.N, 4, true), uv: B(a.U, 2), color: B(a.C, 4, true), aMisc: B(a.X, 4), aHinge: B(a.H, 4), aGI: B(a.G, 4, true) }, at = (v) => v && V(v.x, v.y, v.z);
  const geo = (I, y = 2, z = 1, r = 14) => { const g = new THREE.BufferGeometry(); for (const k in A) g.setAttribute(k, A[k]); g.setIndex(B(I, 1)); g.boundingSphere = new THREE.Sphere(V(0, y, z), r); return g; }, op = (l) => l.map((w) => ({ ...w, pos: at(w.pos), dir: at(w.dir) }));
  const spill = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) spill.setAttribute(k, B(d.spill[k], n)); spill.setIndex(B(d.spill.index, 1)); spill.boundingSphere = new THREE.Sphere(V(0, -12, 0), 28);
  return { ...d, attr: null, chimneyTop: at(d.chimneyTop), pivot: at(d.pivot), porchAt: at(d.porchAt), windows: op(d.windows), doors: op(d.doors), nodes: Object.fromEntries(Object.entries(d.nodes).map(([n, I]) => [n, geo(I)])), idle: d.idle.map((I) => geo(I)), lo: d.lo.map((I) => geo(I)), far: d.far.map((I) => geo(I, -12, 0, 28)), spill };
}

/* ------------------------------------------------------------------ the one material */
function paintMaterial(tex, naughty, q) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, metalness: 0 });
  const U = { tDet: { value: tex[0] }, tNrm: { value: tex[1] }, uNaughty: { value: naughty ? 1 : 0 } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = `uniform float uSoot; attribute vec4 aMisc, aHinge, aGI; varying vec4 vMx, vGI; varying vec2 vUvm; varying vec3 vOP;\n` + s.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n if (aHinge.w > .5 && aHinge.w < 1.5) { float ha_ = aHinge.z*uOpen, hc_ = cos(ha_), hs_ = sin(ha_); objectNormal.xz = vec2(hc_*objectNormal.x + hs_*objectNormal.z, -hs_*objectNormal.x + hc_*objectNormal.z); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n vMx = aMisc; vGI = aGI; vUvm = uv; vOP = position; if (aHinge.w > 1.5) { float go_ = smoothstep(0., .3, uSoot); transformed = mix(transformed, vec3(aHinge.x, aHinge.z + 7., aHinge.y), go_); } else if (aHinge.w > .5) { float ha_ = aHinge.z*uOpen, hc_ = cos(ha_), hs_ = sin(ha_); vec2 q_ = transformed.xz - aHinge.xy; transformed.xz = aHinge.xy + vec2(hc_*q_.x + hs_*q_.y, -hs_*q_.x + hc_*q_.y); }
       if (aMisc.w > 0.) { transformed.x += sin(uTime*1.7 + position.x*2.)*aMisc.w*.05; transformed.z += sin(uTime*2.3 + position.y*2.)*aMisc.w*.05; }`);
    s.fragmentShader = `precision highp sampler2DArray; uniform sampler2DArray tDet, tNrm; uniform float uNaughty; varying vec4 vMx, vGI; varying vec2 vUvm; varying vec3 vOP;
      float hsh(float n){ return fract(sin(n*91.345)*47453.5453); }
      vec3 roomC(vec2 uv, vec2 sz, vec3 rd, float id){
        vec3 p = vec3((uv-.5)*sz, 0.); vec2 hf = sz*.5 + vec2(.55,.4); float D = 1.9; rd.z = max(rd.z, .06); vec3 t3 = vec3((sign(rd.x)*hf.x - p.x)/rd.x, (sign(rd.y)*hf.y - p.y)/rd.y, D/rd.z);
        float t = min(t3.x, min(t3.y, t3.z)); vec3 h = p + rd*t; float r1 = hsh(id+1.), r2 = hsh(id*3.+2.), r3 = hsh(id*7.+5.);
        vec3 wall = mix(vec3(1.,.5,.13), vec3(1.,.63,.25), r1); if (r2 > .8) wall = vec3(1.,.44,.22); vec3 c;
        if (t == t3.z) { c = wall; vec2 f = abs(h.xy - vec2((r3-.5)*sz.x*.7, .12)); if (max(f.x*1.2, f.y) < .26) c *= vec3(.55,.42,.32); } else if (t == t3.y) c = rd.y < 0. ? vec3(.62,.28,.1) : vec3(1.,.86,.6); else c = wall*vec3(.8,.7,.6);
        vec3 lp = vec3((r1-.5)*.7, hf.y*.55, .95); vec3 dl = h - lp; c *= .55 + 1.9/(1. + dot(dl,dl)*1.35);
        vec3 m = p + rd*(1.05/rd.z); float sil = 0.; 
        if (r2 < .3) { vec2 q = vec2(m.x - (r3-.5)*sz.x*.4, m.y + sz.y*.5); float hh = q.y/(sz.y*.95); float w = (.34 - .32*hh)*(.8+.35*fract(hh*4.)); if (abs(q.x) < w*sz.y*.8 && hh < 1.) { c = mix(vec3(.04,.2,.07), c, .1); vec2 g = fract(q*4.6)-.5; c += vec3(1.,.45,.12)*smoothstep(.09,.0,dot(g,g))*1.3; } }
        else if (r2 < .52) { vec2 q = vec2(m.x - (r3-.5)*sz.x*.6, m.y + sz.y*.5); float hy = sz.y*.62; float d = min(length((q - vec2(0.,hy))*vec2(1.,.9)) - .2, max(abs(q.x) - .27*(1.-smoothstep(hy*.7,hy,q.y)*.6), q.y - hy + .1)); c *= mix(.16, 1., smoothstep(-.02,.03,d)); }
        else if (r2 < .6) { vec3 s = p + rd*(.12/rd.z); vec2 q = vec2(s.x - (r3-.5)*sz.x*.5, s.y + sz.y*.5); float d = min(length((q-vec2(0.,.16))*vec2(1.,.85))-.15, length(q-vec2(.05,.38))-.09); d = min(d, max(abs(abs(q.x-.05)-.06)-.03+max(0.,q.y-.44)*.5, abs(q.y-.47)-.05)); c *= mix(.1, 1., smoothstep(-.01,.02,d)); }
        float cw = .17 + .05*r1 + .02*sin(uv.y*9.+id) + .07*(1.-uv.y); float cu = abs(uv.x-.5)*2.; if (r3 < .8 && cu > 1.-cw*2.) { vec3 cc = r1 < .4 ? vec3(.95,.2,.12) : r1 < .7 ? vec3(1.,.8,.5) : vec3(.35,.62,.3); c = cc*(.72 + .2*sin(uv.x*sz.x*34.))*(.8+.35*uv.y); }
        return c; }
      ` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        int L_ = int(vMx.x + .5); bool isG_ = L_ == 8; vec4 dt_ = isG_ ? vec4(.5,.5,.5,.16) : texture(tDet, vec3(vUvm, float(L_))); diffuseColor.rgb *= dt_.rgb*2.;
        if (uNaughty > .0 && !isG_ && L_ != 9) { float lm_ = dot(diffuseColor.rgb, vec3(.3,.6,.1)); if (L_ != 5) { diffuseColor.rgb = mix(vec3(lm_)*vec3(.74,.8,.72), diffuseColor.rgb, .42)*1.12; if (L_ == 2 || L_ == 0) { float pe_ = hdN_(vOP.xy*vec2(.9,1.6)+vOP.z*1.3)*.6 + hdN_(vOP.xy*vec2(3.1,5.)+vOP.z*4.)*.4; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.085,.07,.055)*(dt_.r*2.4), smoothstep(.56,.62,pe_)*.8); } } else diffuseColor.rgb *= vec3(.7,.76,.8); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = dt_.a;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (!isG_) { vec3 nt_ = texture(tNrm, vec3(vUvm, float(L_))).xyz*2.-1.; vec3 q0_ = dFdx(-vViewPosition), q1_ = dFdy(-vViewPosition); vec2 s0_ = dFdx(vUvm), s1_ = dFdy(vUvm); vec3 a_ = cross(q1_, normal), b_ = cross(normal, q0_); vec3 T_ = a_*s0_.x + b_*s1_.x, B_ = a_*s0_.y + b_*s1_.y; float dm_ = max(dot(T_,T_), dot(B_,B_)); float sc_ = dm_ <= 0. ? 0. : inversesqrt(dm_); normal = normalize(T_*(nt_.x*sc_) + B_*(nt_.y*sc_) + normal*max(nt_.z,.2)); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (isG_) { vec3 up_ = normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz); vec3 N_ = normalize(vNormal); vec3 X_ = normalize(cross(up_, N_)), Y_ = cross(N_, X_); vec3 rd_ = -normalize(vViewPosition); vec2 sz_ = vGI.xy*4.; diffuseColor.rgb = vec3(.012,.016,.03); vec3 lr_ = vec3(dot(rd_,X_), dot(rd_,Y_), -dot(rd_,N_));
          vec3 rc_ = roomC(vUvm, sz_, lr_, vMx.z*97.); float fr_ = pow(1.-max(0.,-dot(rd_,N_)),4.); float wg_ = uGlow;
          if (uNaughty > .5) { float on_ = step(.93, vMx.w); float tv_ = .75 + .25*sin(uTime*9.+vMx.z*40.)*sin(uTime*13.7); vec3 sick_ = mix(vec3(.38,1.,.22), vec3(.66,.2,1.), step(.5,vMx.z)); float pty_ = clamp(uGlow-1.3, 0., 1.); vec3 disco_ = .5+.5*cos(6.283*(floor(uTime*3.2+vMx.z*9.)*.31+vec3(.0,.42,.72))); rc_ = dot(rc_,vec3(.33))*mix(mix(vec3(.02,.03,.05)*.6, sick_*2.1*tv_, on_), disco_*1.5, pty_); }
          totalEmissiveRadiance += rc_*vMx.y*1.55*wg_ + vec3(.10,.16,.34)*fr_*.8 + vec3(1.,.8,.45)*max(0.,wg_-1.4)*.9; }
        else { float bk_ = vMx.y > 1.5 ? .78 + .34*sin(uTime*2.6 + vMx.z*6.283) : 1.; if (vMx.w < -.5) bk_ = clamp(uGlow, .0, 1.8); totalEmissiveRadiance += (L_ == 9 ? diffuseColor.rgb*2.2 : vColor.rgb)*vMx.y*bk_;
          vec3 g_ = uNaughty > .5 ? vec3(.36,1.,.26)*vGI.a*vGI.a*.35 : vGI.rgb*vGI.rgb*1.5; totalEmissiveRadiance += diffuseColor.rgb*g_*(L_ == 5 ? 1.7 : 1.5)*(uNaughty > .5 ? 1. : mix(1., uGlow, .75));
          if (L_ == 5) totalEmissiveRadiance += vec3(.03,.055,.13)*.55*diffuseColor.b; }`);
  };
  m.customProgramCacheKey = () => 'housepaint' + q; m.name = naughty ? 'paintNaughty' : 'paintNice'; m.hdParts = !q; return deformable(m);
}

/* ------------------------------------------------------------------ factory */
export async function createHouses(ctx) {
  const q = ctx.quality ?? 2, WAYS = q ? 3 : 2; const tex = paintArrays(q > 1 ? 512 : q ? 256 : 128, q > 1 ? 8 : q ? 6 : 3), first = [['colonial', 0], ['craftsman', 1], ['aframe', 0], ['victorian', 1]].map(([s, w]) => [s, w, bake('plan', s, w, q)]); const paint = [paintMaterial(tex, false, q), paintMaterial(tex, true, q)];
  const sc = document.createElement('canvas'); sc.width = 64; sc.height = 64; { const x = sc.getContext('2d'), im = x.createImageData(64, 64); for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) { const u = i / 63, v = j / 63 * 2 - 1; const k = Math.pow(1 - u, 1.5) * Math.pow(Math.max(0, 1 - v * v), 1.2) * Math.min(1, u * 9 + .5); im.data.set([255, 255, 255, 255].map((a, z) => z < 3 ? k * 255 : 255), (j * 64 + i) * 4); } x.putImageData(im, 0, 0); }
  const st = new THREE.CanvasTexture(sc); const spillM = new THREE.MeshBasicMaterial({ map: st, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }); spillM.name = 'spill'; const spillN = spillM.clone(); spillN.color.setRGB(.09, .5, .1); for (const m of [spillM, spillN]) { m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight *= smoothstep(' + (q ? '111., 80.' : '65., 46.') + ', 1./gl_FragCoord.w);\n#include <opaque_fragment>'); }; m.customProgramCacheKey = () => 'spill'; } // fades out before it is switched off
  const names = STYLES, lib = new Map(), pool = new Map(), ways = new Map(); const add = async (s, w, p) => { const k = s + w; if (lib.has(k)) return; lib.set(k, build(await (p || bake('plan', s, w, q)))); ways.set(s, [...(ways.get(s) || []), w]); };
  for (const [s, w, p] of first) await add(s, w, p);
  const ready = (async () => { for (let i = 0; i < 40 && (ctx.realTime ?? 9) < .7; i++) await nap(250); for (let w = 0; w < WAYS; w++) for (const s of names) { await nap(60); await add(s, w); } })().catch((e) => console.error('houses, later styles', e));

  // near: everything. middle: without small detail. far (over 60 m): under 600 triangles, no shadow
  const MID = q > 1 ? 60 : q ? 42 : 24, FAR = q ? 61 : 50, SPILL = q ? 112 : 66;
  function assemble(B, seed) { let lod = 0, bad = 0; const LOD = [B.idle, B.lo, B.far];
    const root = new THREE.Group(), live = new THREE.Group(), idle = new THREE.Mesh(B.idle[0], paint[0]); idle.castShadow = idle.receiveShadow = true; idle.name = 'idle'; const spill = new THREE.Mesh(B.spill, spillM); spill.renderOrder = 2; root.add(idle, live, spill);
    const one = !q, partM = one ? new Float32Array(PARTS * 16) : null; // quality 0: the merged mesh does the acting too, the parts below only carry its matrices (and the tree or the coal in the roof)
    const grp = (x, y, z, par) => { const g = new THREE.Group(); g.position.set(x, y, z); if (one && par !== live) g.parent = par; else par.add(g); return g; }; const D = B.dims; const roof = grp(0, D.eave, 0, live), body = grp(0, 0, 0, live), porchN = B.porchAt ? grp(B.porchAt.x, B.porchAt.y, B.porchAt.z, live) : body, chimney = grp(B.pivot.x, B.pivot.y - D.eave, B.pivot.z, roof), snow = grp(0, 0, 0, roof), nice = grp(0, 0, 0, live), naughty = grp(0, 0, 0, live), niceRoof = grp(0, 0, 0, roof), naughtyRoof = grp(0, 0, 0, roof);
    const at = { body, porchN, roof, snow, chimney, nice, niceRoof, naughty, naughtyRoof }, meshes = [], off = NODES.map((n) => { let y = 0, x = 0, z = 0; for (let g = at[n]; g !== live; g = g.parent) { x += g.position.x; y += g.position.y; z += g.position.z; } return [-x, -y, -z]; }); let depth = null; if (one) for (const g of new Set([body, porchN, nice, naughty])) { live.remove(g); g.parent = live; }
    const M = new THREE.Matrix4(); const pose = () => { roof.updateMatrix(); for (let i = 0; i < NODES.length; i++) { const g = at[NODES[i]], o = off[i], e = M.elements; if (g !== roof) g.updateMatrix(); if (g.parent === roof) M.multiplyMatrices(roof.matrix, g.matrix); else M.copy(g.matrix); const s = g.visible ? 1 : 0; for (let r = 0; r < 3; r++) { e[12 + r] += e[r] * o[0] + e[4 + r] * o[1] + e[8 + r] * o[2]; e[r] *= s; e[4 + r] *= s; e[8 + r] *= s; } M.toArray(partM, i * 16); } }; if (one) pose();
    if (!one) for (const n of NODES) if (B.nodes[n]) { const m = new THREE.Mesh(B.nodes[n], paint[0]); const p = at[n]; m.castShadow = !n.startsWith('nice'); m.receiveShadow = true; let y = 0, x = 0, z = 0; for (let g = p; g !== live; g = g.parent) { x += g.position.x; y += g.position.y; z += g.position.z; } m.position.set(-x, -y, -z); p.add(m); meshes.push(m); }
    const parts = { seed, root, body, porch: B.porchAt ? porchN : null, roof, chimney, snow, nice: [nice, niceRoof], naughty: [naughty, naughtyRoof], chimneyTop: B.chimneyTop, doors: B.doors, windows: B.windows, holeAt: B.holeAt, dims: D, glass: [spillM, spillN], B, style: B.style, partM, onPose: one ? pose : null,
      onNaughty(n) { bad = n ? 1 : 0; idle.geometry = LOD[lod][bad]; idle.material = paint[n ? 1 : 0]; for (const m of meshes) m.material = paint[n ? 1 : 0]; spill.material = n ? spillN : spillM; }, onLive(b) { if (b) { if (!live.parent) root.add(live); } else live.removeFromParent(); if (!one) { idle.visible = !b; return; } if (b && !depth) { depth = partDepth(); depth.uNode.value = partM; } idle.customDepthMaterial = b ? depth : undefined; if (b) pose(); }, onLod(d) { const e = lod === 0 ? 2 : lod === 2 ? -2 : 0, f = d > FAR + e ? 2 : d > MID + e ? 1 : 0; if (f !== lod) { lod = f; idle.geometry = LOD[f][bad]; idle.castShadow = f < 2; } spill.visible = d < SPILL; }, release(h) { const k = B.style + B.way; if (!pool.has(k)) pool.set(k, []); pool.get(k).push(h); } };
    return parts;
  }
  let last = '', last2 = '';
  { const pl = new THREE.PlaneGeometry(1, 1); for (const [k, s] of [['aMisc', 4], ['aHinge', 4], ['aGI', 4]]) pl.setAttribute(k, new THREE.BufferAttribute(new Float32Array(4 * s), s)); pl.setAttribute('color', new THREE.BufferAttribute(new Float32Array(16).fill(1), 4)); await houseKit().warm(ctx, [[paint[0], pl, 24], [paint[1], pl, 14], [spillM, null, 12], [spillN, null, 7]], pacer(4)); }
  return {
    styles: names, lib, paint, ready,
    make({ seed = 1, naughty = false, info = {}, style } = {}) {
      const r = makeRng(seed), have = names.filter((n) => ways.has(n)); let s = have.includes(style) ? style : null; if (!s) { do s = r.pick(have); while (s === last || s === last2); } last2 = last; last = s; const w = r.pick(ways.get(s)), k = s + w; const inf = { ...info, naughty: !!naughty }; const free = pool.get(k); let h;
      if (free && free.length) { h = free.pop(); h.reset(inf); } else { h = new House(ctx, assemble(lib.get(k), seed % 9973), inf); h.parts.onLive(false); } h.style = s; return h;
    },
  };
}
