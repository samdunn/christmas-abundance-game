// House: the choreography engine behind every target house in the world.
//
// const house = new House(ctx, parts, info)         // place house.group in the scene, call house.update(dt, t) every frame
// parts (every field optional except root):
//   root, body, roof (pivot at eave height, centre), chimney (pivot at its base), chimneyTop:V3 (local to root),
//   doors:[{node (pivot on the hinge), pos, dir}], windows:[{node, pos, dir, w, h}]   pos/dir local to root
//   glass: material | [materials] of the lit windows (shared is fine, House clones what it animates)
//   nice, naughty: Object3D | [Object3D] decorations (parent them under roof if they ride on it), snow: roof snow (parent it under roof)
//   stuffed, wreck: Object3D shown at the end of a cheer / a wreck. Leave them out and House makes generic ones.
//   porch: Object3D that drops when wrecked
//   dims:{w,d,eave,ridge}, holeAt:{x,z} (roof-local spot where the tree / coal comes through), onNaughty(b), onReset(), release(house)
// All MeshStandardMaterials under root are patched in place (deformable()) so walls can bulge, splay, soot over and get holes.
import * as THREE from 'three';
import '../core/bend.js';
import { makeRng } from '../core/ctx.js';
import { Geo, BULB_COLORS } from './geo.js';
export { Geo, BULB_COLORS };
Geo.prototype.build = function ({ misc = true, hinge = false } = {}) {
  const g = new THREE.BufferGeometry(); const f = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); f('position', this.P, 3); f('normal', this.N, 3); f('uv', this.U, 2); f('color', this.C, 3); if (misc) f('aMisc', this.X, 4); if (hinge) f('aHinge', this.H, 4);
  g.setIndex(this.P.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.I, 1) : new THREE.Uint16BufferAttribute(this.I, 1)); g.computeBoundingSphere(); g.userData.pal = this.L; return g;
};
import { shadowKind } from '../core/still.js';

export const HU = { uTime: { value: 0 } };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _a = V(), _b = V(), _c = V(), _p = V(), _col = new THREE.Color(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _box = new THREE.Box3();
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const backOut = (x, s = 1.9) => { x = clamp(x) - 1; return x * x * ((s + 1) * x + s) + 1; };
const WHITEGOLD = new THREE.Color(1.0, 0.86, 0.55);

export class Spring {
  constructor(k = 120, c = 8, x = 0) { this.k = k; this.c = c; this.x = x; this.v = 0; this.to = x; }
  step(dt) { this.v += ((this.to - this.x) * this.k - this.v * this.c) * dt; this.x += this.v * dt; return this.x; }
  kick(v) { this.v += v; return this; }
  set(x) { this.x = this.to = x; this.v = 0; return this; }
  get still() { return Math.abs(this.v) < 0.004 && Math.abs(this.x - this.to) < 0.0012; }
}

/* ---------- material patch: bulge, splay, hole, soot, flash ---------- */
const DEF_V = /* glsl */`
uniform float uBulge, uSplay, uHSeed, uCave, uOpen, uTime; uniform vec4 uHouse, uHole; varying vec3 vHL;
`;
const DEF_V_BODY = /* glsl */`
vHL = position;
{
  mat3 hm_ = mat3(modelMatrix);
  if (uHole.z > .01) { float cd_ = distance(position.xz, uHole.xy); transformed.y -= uCave * smoothstep(uHole.z*2.5, uHole.z*.5, cd_); }
  if (abs(uBulge) + abs(uSplay) > .0005) {
    vec3 hw_ = (modelMatrix * vec4(transformed, 1.)).xyz - uHouse.xyz;
    float hy_ = clamp(hw_.y / uHouse.w, 0., 1.5);
    float hr_ = length(hw_.xz) + .001; vec2 hd_ = hw_.xz / hr_; float an_ = atan(hd_.y, hd_.x);
    float o_ = uBulge * sin(clamp(hy_, 0., 1.12)*2.72 + .1) * (1. + .16*sin(an_*4. + uHSeed));
    o_ += uSplay * hy_*hy_ * (.7 + .75*sin(an_*3. + uHSeed*7.) + .3*sin(an_*7.+uHSeed));
    vec3 dw_ = vec3(hd_.x*o_, -abs(uSplay)*.35*hy_*hy_, hd_.y*o_);
    transformed += (dw_ * hm_) / max(dot(hm_[0], hm_[0]), 1e-4);
  }
}
`;
const DEF_F = /* glsl */`
uniform float uSoot, uHSeed, uTime, uGlow; uniform vec4 uHole; uniform vec3 uFlash, uRim; varying vec3 vHL;
float hdH_(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1)))*43758.5453); }
float hdN_(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hdH_(i),hdH_(i+vec2(1,0)),f.x), mix(hdH_(i+vec2(0,1)),hdH_(i+vec2(1,1)),f.x), f.y); }
float hdHole_(){ vec2 d = vHL.xz - uHole.xy; float a = atan(d.y, d.x);
  return length(d) - uHole.z*(1. + .2*sin(a*5.+uHSeed) + .15*sin(a*11.+uHSeed*2.) + .1*sin(a*23.+uHSeed*3.)); }
`;
const DEF_F_CUT = /* glsl */`
float hdE_ = 9.; if (uHole.z > .01) { hdE_ = hdHole_(); if (hdE_ < 0.) discard; }
`;
const DEF_F_COL = /* glsl */`
if (uSoot > .001) { float n_ = hdN_(vHL.xz*1.1 + vHL.y*1.7)*.6 + hdN_(vHL.zy*2.7 + vHL.x)*.4; float s_ = clamp(uSoot*1.5 - n_*.75, 0., .96); if (uHole.z > .01) s_ = max(s_, uSoot*smoothstep(2.6, .1, hdE_)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.02,.018,.018), s_); }
`;
const DEF_F_EM = /* glsl */`
totalEmissiveRadiance += uFlash * (diffuseColor.rgb*.8 + .06);
if (uHole.z > .01) totalEmissiveRadiance += uRim * exp(-max(hdE_, 0.)*2.6) * (diffuseColor.rgb + .1);
`;
const DEFKEY = THREE.Material.prototype.customProgramCacheKey;
// quality 0: a house stays one mesh (one draw) also while it acts. Every vertex knows its part (colour alpha * 255, order as in NODES of houses.js),
// every part has a matrix in uNode; the hole, the cave-in and the glowing rim are only for the parts of the roof (2 = roof, 3 = its snow)
export const PARTS = 10; const REST = new Float32Array(PARTS * 16); for (let i = 0; i < PARTS; i++) REST[i * 16] = REST[i * 16 + 5] = REST[i * 16 + 10] = REST[i * 16 + 15] = 1;
const PART_V = `uniform mat4 uNode[${PARTS}]; mat4 nd_;\n`, PART_GET = `float ni_ = floor(min(color.a*255. + .5, ${PARTS - 1}.)); nd_ = uNode[int(ni_)];\n`, PART_SET = '\n transformed = (nd_ * vec4(transformed, 1.)).xyz;\n';
export function partDepth() { // the same for the shadow
  const d = new THREE.MeshDepthMaterial(), u = d.uNode = { value: REST }; d.onBeforeCompile = (s) => { s.uniforms.uNode = u; s.vertexShader = 'attribute vec4 color;\n' + PART_V + s.vertexShader.replace('#include <begin_vertex>', PART_GET + '#include <begin_vertex>').replace('#include <skinning_vertex>', '#include <skinning_vertex>' + PART_SET); };
  d.customProgramCacheKey = () => 'housedepth'; return d;
}
export function deformable(mat) {
  if (mat.hd || mat.isShaderMaterial) return mat;
  const U = { uBulge: { value: 0 }, uSplay: { value: 0 }, uHSeed: { value: 0 }, uCave: { value: 0 }, uOpen: { value: 0 }, uGlow: { value: 1 }, uSoot: { value: 0 },
    uHouse: { value: new THREE.Vector4(0, 0, 0, 6) }, uHole: { value: new THREE.Vector4() }, uFlash: { value: new THREE.Color(0, 0, 0) }, uRim: { value: new THREE.Color(0, 0, 0) }, uTime: HU.uTime }; const parts = !!mat.hdParts; if (parts) U.uNode = { value: REST };
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey;
  const sig = prevKey === DEFKEY ? prev.toString() : prevKey.call(mat);
  mat.hd = { U, prev, prevKey };
  mat.onBeforeCompile = function (s, r) {
    prev.call(this, s, r); Object.assign(s.uniforms, U);
    s.vertexShader = DEF_V + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + DEF_V_BODY);
    s.fragmentShader = DEF_F + s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + DEF_F_CUT)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + DEF_F_COL).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + DEF_F_EM);
    if (parts) {
      s.vertexShader = PART_V + 'varying float vRf;\n' + s.vertexShader.replace(DEF_V_BODY, DEF_V_BODY.replace(/modelMatrix/g, '(modelMatrix*nd_)').replace(/uHole\.z/g, '(uHole.z*vRf)')).replace('#include <beginnormal_vertex>', PART_GET + 'vRf = ni_ > 1.5 && ni_ < 3.5 ? 1. : 0.;\n#include <beginnormal_vertex>')
        .replace('#include <defaultnormal_vertex>', 'objectNormal = mat3(nd_) * (objectNormal / max(vec3(dot(nd_[0].xyz, nd_[0].xyz), dot(nd_[1].xyz, nd_[1].xyz), dot(nd_[2].xyz, nd_[2].xyz)), vec3(1e-6)));\n#include <defaultnormal_vertex>').replace('#include <skinning_vertex>', '#include <skinning_vertex>' + PART_SET);
      s.fragmentShader = 'varying float vRf;\n' + s.fragmentShader.replace(/uHole\.z/g, '(uHole.z*vRf)');
    }
  };
  mat.customProgramCacheKey = () => (parts ? 'hd1p|' : 'hd1|') + sig;
  return mat;
}
const CLONES = new Map(); // shared material -> spare private copies, already compiled
function freeMat(orig, c) { let p = CLONES.get(orig); if (!p) { CLONES.set(orig, p = []); const bye = () => { orig.removeEventListener('dispose', bye); CLONES.delete(orig); for (const q of p) q.dispose(); }; orig.addEventListener('dispose', bye); } if (p.length < 48) p.push(c); else c.dispose(); }
function cloneMat(mat) {
  const p = CLONES.get(mat); if (p && p.length) return p.pop();
  const c = mat.clone(); if (!mat.hd) return c; c.hdParts = mat.hdParts;
  c.onBeforeCompile = mat.hd.prev; if (mat.hd.prevKey !== DEFKEY) c.customProgramCacheKey = mat.hd.prevKey;
  return deformable(c);
}
const list = (x) => !x ? [] : Array.isArray(x) ? x.filter(Boolean) : [x];
const HIT = { cheer: 1, wreck: 1, wrongGift: 1, wrongCoal: 1 };

export class House {
  constructor(ctx, parts, info = {}) {
    this.ctx = ctx; this.parts = parts; this.info = { name: '', reason: '', naughty: false, ...info };
    const g = this.group = new THREE.Group(); g.name = 'house'; if (parts.partM) g.updateMatrixWorld = (force) => { if (force || !this._held || g.matrixWorldNeedsUpdate) THREE.Object3D.prototype.updateMatrixWorld.call(g, force); }; // asleep: nothing in it moves
    this.root = parts.root || new THREE.Group(); this.group.add(this.root);
    this.served = false; this.verdict = null; this.radius = parts.radius || 7; this._chim = V(); this.seed = (parts.seed ?? 1) * 1.37 % 97;
    this.rng = makeRng(((parts.seed ?? 1) * 7919 + 13) >>> 0);
    this.nice = list(parts.nice); this.naughty = list(parts.naughty); this.glass = list(parts.glass); this.doors = list(parts.doors); this.windows = list(parts.windows);
    if (parts.snow && parts.roof && !under(parts.snow, parts.roof)) parts.roof.attach(parts.snow);
    // dimensions
    const d = parts.dims; if (d) this.dims = d; else { this.root.updateMatrixWorld(true); _box.setFromObject(parts.body || this.root); const s = _box.getSize(V()); const e = parts.roof ? parts.roof.position.y : s.y * .6; this.dims = { w: Math.min(s.x, 11), d: Math.min(s.z, 10), eave: e, ridge: Math.max(e + 2, s.y) }; }
    if (!parts.chimneyTop) parts.chimneyTop = V(this.dims.w * .25, this.dims.ridge + 1, 0);
    // patch materials, remember rest poses
    this.root.traverse((o) => { if (o.isMesh && o.material && !Array.isArray(o.material) && (o.material.isMeshStandardMaterial || o.material.isMeshLambertMaterial)) deformable(o.material); });
    this.rest = new Map(); const keep = (o) => { if (o && !this.rest.has(o)) this.rest.set(o, { p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone(), v: o.visible }); };
    [this.root, parts.body, parts.roof, parts.chimney, parts.snow, parts.porch, parts.stuffed, parts.wreck, ...this.nice, ...this.naughty].forEach(keep);
    for (const o of [...this.doors, ...this.windows]) keep(o.node);
    this.root.traverse((o) => { if (!this.rest.has(o)) { o.updateMatrix(); o.matrixAutoUpdate = false; } });
    // springs
    this.S = { sq: new Spring(210, 9, 1), lx: new Spring(130, 6), lz: new Spring(130, 6), bu: new Spring(260, 9), op: new Spring(150, 7), ch: new Spring(260, 9, 1), rx: new Spring(90, 5), rz: new Spring(90, 5), ry: new Spring(60, 5), deco: new Spring(90, 3.2), snow: new Spring(140, 7), splay: new Spring(60, 6), nice: new Spring(170, 9, 1), naughty: new Spring(170, 9, 1) };
    this.sList = Object.values(this.S);
    this._init(); this._applyNaughty();
  }
  _init() {
    this.state = 'idle'; this.ev = []; this.clock = 0; this.asleep = false; this.idleT = 0; this.glow = 1; this.glowTo = 1; this.whiteT = 0; this.flick = 0; this.incT = 0; this.incD = 0; this.hop = 0; this.hopV = 0; this.spin = 0; this.spinT = -1; this.spinAt = -1;
    this.roofY = 0; this.roofV = 0; this.roofAir = false; this.roofRest = 0; this.roofX = 0; this.roofXTo = 0; this.roofZ = 0; this.roofZTo = 0; this.top = null; this.flash = 0; this.rim = 0; this.soot = 0; this.sootTo = 0; this.cave = 0; this.caveTo = 0; this.hole = 0; this.holeTo = 0; this.dance = 0; this.danceTo = 0; this.shake = 0; this.extra = {}; this.heat = 0;
    for (const s of this.sList) s.set(0); this.S.sq.set(1); this.S.ch.set(1); this.S.nice.set(1); this.S.naughty.set(1);
  }
  // asked for many times a frame, and a house stands still: worked out again only when the group has moved
  get chimney() { const g = this.group, p = g.position, q = g.quaternion, c = this.parts.chimneyTop, a = this._ck ||= new Float64Array(7), w = this._cw ||= V(); if (a[0] !== p.x || a[1] !== p.y || a[2] !== p.z || a[3] !== q.y || a[4] !== c.x || a[5] !== c.y || a[6] !== c.z || this._cp !== g.parent) { a[0] = p.x; a[1] = p.y; a[2] = p.z; a[3] = q.y; a[4] = c.x; a[5] = c.y; a[6] = c.z; this._cp = g.parent; g.updateWorldMatrix(true, false); w.copy(c).applyMatrix4(g.matrixWorld); } return this._chim.copy(w); }
  W(v, out = V()) { return out.copy(v).applyMatrix4(this.group.matrixWorld); }
  dirW(v, out = V()) { return out.copy(v).transformDirection(this.group.matrixWorld); }
  at(t, fn) { this.ev.push({ t: this.clock + t, fn }); this.wake(); }
  wake() { this.asleep = false; this.idleT = 0; if (!this._live) { this._live = true; this.parts.onLive?.(true, this); if (this.parts.partM) this._own(); } }

  /* ---- reuse ---- */
  reset(info) {
    this._gone = false; this._hold(false); this.group.visible = true; this._lt = 0; this._cleanup(); if (info) this.info = { name: '', reason: '', naughty: false, ...info };
    for (const [o, r] of this.rest) { o.position.copy(r.p); o.quaternion.copy(r.q); o.scale.copy(r.s); o.visible = r.v; }
    this.served = false; this.verdict = null; this._init(); this._live = false; this._nset = false; this.swagger = 0; this.stillCheery = false; this.flickT = 0; this.whiteTo = undefined; this.stuffT = this.porchT = undefined; this.snowGone = 0; this.snowSlid = false; this.rimHot = false; this.asleep = true; this.parts.onLive?.(false, this); this.parts.onReset?.(this); this._applyNaughty(); return this;
  }
  _cleanup() {
    const K = houseKit(); for (const k in this.extra) K.release(this.extra[k]); this.extra = {};
    if (this._owned) { this._disown(); }
  }
  _disown() { for (const [m, orig] of this._owned) m.material = orig; for (const [o, c] of this._clones) freeMat(o, c); this._owned = this._clones = this._U = null; }
  dispose() { if (this._gone) return; this._gone = true; this._cleanup(); this.group.removeFromParent(); this.ev.length = 0; this.asleep = true; this.parts.release?.(this); }

  // swap shared materials for private clones the first time this house needs to act
  _own() {
    if (this._owned) return; this.wake(); if (this._owned) return; const P = this.parts; const roofy = new Set();
    P.roof?.traverse((o) => roofy.add(o)); P.chimney?.traverse((o) => roofy.delete(o)); for (const n of [...this.nice, ...this.naughty]) n.traverse((o) => roofy.delete(o));
    const maps = [new Map(), new Map()]; this._owned = []; this._clones = []; this._U = []; this._Uroof = []; this._glass = []; const gset = new Set(this.glass);
    this.root.traverse((m) => {
      if (!m.isMesh || !m.material || Array.isArray(m.material)) return; const k = roofy.has(m) ? 1 : 0; let c = maps[k].get(m.material);
      if (!c) { c = cloneMat(m.material); maps[k].set(m.material, c); this._clones.push([m.material, c]); if (c.hd) { this._U.push(c.hd.U); if (k || c.hdParts) this._Uroof.push(c.hd.U); if (c.hdParts) c.hd.U.uNode.value = this.parts.partM; c.hd.U.uHSeed.value = this.seed; }
        if (m.material.isMeshBasicMaterial && m.material.blending === THREE.AdditiveBlending) this._glass.push({ m: c, i: 1, e: null, add: c.color.clone() }); else if (gset.has(m.material)) this._glass.push({ m: c, i: c.emissiveIntensity ?? 1, e: c.emissive ? c.emissive.clone() : null }); else if (c.uniforms?.uGlow) this._glass.push({ m: c, i: 1, e: null }); }
      this._owned.push([m, m.material]); m.material = c;
    });
    this.group.updateWorldMatrix(true, false); const e = this.group.matrixWorld.elements;
    for (const u of this._U) { u.uHouse.value.set(e[12], e[13], e[14], Math.max(3.4, this.dims.eave * 1.12)); u.uHole.value.set(0, 0, 0, 0); u.uCave.value = 0; u.uRim.value.setRGB(0, 0, 0); }
  }
  _uniforms() {
    if (!this._owned) return; const S = this.S, H = this._holeAt || (this._holeAt = this._holeSpot());
    const w = clamp(this.whiteT), g = Math.max(0, this.glow * (1 - this.flick) + w * 3.4);
    for (const u of this._U) { u.uBulge.value = S.bu.x; u.uSplay.value = S.splay.x; u.uOpen.value = clamp(S.op.x, -.1, 1.25); u.uSoot.value = this.soot; u.uGlow.value = g; u.uFlash.value.setRGB(1.5, .95, .42).multiplyScalar(this.flash * this.flash * 1.5); }
    for (const u of this._Uroof) { u.uHole.value.set(H.x, H.z, this.hole, 0); u.uCave.value = this.cave; u.uRim.value.setRGB(3.2, 1.75, .55).multiplyScalar(this.rim); }
    for (const G of this._glass) { if (G.add) G.m.color.copy(G.add).multiplyScalar(g); else if (G.m.uniforms?.uGlow) { G.m.uniforms.uGlow.value = g; if (G.m.uniforms.uWhite) G.m.uniforms.uWhite.value = w; } else if (G.e) { G.m.emissiveIntensity = G.i * g; G.m.emissive.copy(G.e).lerp(WHITEGOLD, w * .75); } }
  }
  _holeSpot() { const P = this.parts, D = this.dims; return P.holeAt ? { x: P.holeAt.x, z: P.holeAt.z } : { x: -Math.sign(P.chimneyTop.x || 1) * D.w * .16, z: P.chimneyTop.z < -.5 ? .2 : 0 }; }

  /* ---- mood ---- */
  _applyNaughty() { const n = !!this.info.naughty; for (const o of this.nice) o.visible = !n && (this.rest.get(o)?.v ?? true); for (const o of this.naughty) o.visible = n; this.parts.onNaughty?.(n, this); }
  setNaughty(b, animate = false) {
    b = !!b; if (this.info.naughty === b && this._nset) return; this._nset = true; if (this.info.naughty === b) return; this.info.naughty = b;
    if (!animate) { this._applyNaughty(); return; }
    // crouch, leap into a full spin, swap the dressing mid-air, land with a splat
    this.wake(); this.S.sq.to = .8; this.S.nice.to = b ? 0 : 1; this.S.naughty.to = b ? 1 : 0;
    this.at(.13, () => { this.S.sq.to = 1; this.S.sq.kick(4); this.hopV = 10.5; this.spinAt = this.clock; this.S.bu.kick(3); const p = this.W(_a.set(0, .3, 0)); this.ctx.fx?.snowPuff?.(p, { radius: 5, power: .7 }); });
    this.at(.4, () => { this._relink(); for (const s of [this.S.nice, this.S.naughty]) { s.x = 0; s.v = 0; } (b ? this.S.naughty : this.S.nice).to = 1; (b ? this.S.naughty : this.S.nice).kick(9); this.ctx.fx?.flash?.(this.W(_a.set(0, this.dims.eave, this.dims.d * .5)), { power: .5, color: b ? 0x8cff5a : 0xffd36b }); if (!b) this.ctx.fx?.sparkle?.(this.W(_a.set(0, this.dims.ridge, 0)), { n: 40 }); });
  }
  _relink() { // materials may be private clones already: hand the shared ones back so the archetype can swap them
    const had = this._owned; if (had) this._disown();
    this._applyNaughty(); if (had) this._own();
  }

  /* ---- payload on its way ---- */
  incoming(kind, T = 1) {
    if (this.served) return; this._own(); this.wake(); this.state = 'incoming'; this.incD = T; this.incT = 0; this.incKind = kind;
    const S = this.S; if (this.info.naughty) { S.sq.to = .93; S.lx.to = -.03; S.ch.to = .84; S.bu.to = -.06; } else { S.sq.to = 1.045; S.sq.kick(.9); S.lx.to = .02; S.ch.to = 1.12; }
    this.at(T + .7, () => { if (!this.served) { this.state = 'idle'; S.sq.to = 1; S.lx.to = 0; S.ch.to = 1; S.bu.to = 0; } });
  }

  /* ---- the big moments ---- */
  hit(verdict, power = 1) {
    if (this.served || !HIT[verdict]) return; this.served = true; this.verdict = verdict; this._own(); this.wake(); this.ev.length = 0; this.state = verdict; this.shake = 0; this.flick = 0;
    this.power = clamp(power, .6, 2.6); this.S.lx.to = this.S.lz.to = 0; this.S.sq.to = 1; this.S.ch.to = 1; this.S.bu.to = 0; this.group.updateWorldMatrix(true, false);
    if (verdict === 'cheer') this._cheer(); else if (verdict === 'wreck' || verdict === 'wrongCoal') this._wreck(verdict === 'wrongCoal'); else this._smug();
  }
  _fx() { return this.ctx.fx || {}; }
  _burst(type, pos, o) { const f = this.ctx.fx, b = f?.bodies || this.ctx.bodies || f; b?.burst?.(type, pos, o); }
  _shock(kind, strength) { this.ctx.bus?.emit('shock', { pos: this.W(V(0, 1, 0)), radius: 34, strength, kind, house: this }); }
  _open(o, off = .3) { return this.W(_b.copy(o.pos).addScaledVector(o.dir, off), V()); }

  _cheer() {
    const S = this.S, p = this.power, D = this.dims, fx = this._fx(), K = houseKit(), r = this.rng, H = this._holeSpot(); const top = this.parts.chimneyTop;
    // gulp
    S.ch.x = 1.25; S.ch.kick(-14); S.sq.kick(1.2); this.whiteT = .15;
    this.at(.09, () => { S.ch.kick(9); S.bu.kick(1.5); });
    // inhale
    this.at(.13, () => { S.sq.to = .8; S.sq.k = 420; S.bu.to = -.5; S.bu.k = 420; this.whiteTo = 1; S.op.to = -.06; S.lx.to = 0; });
    // BOOM
    this.at(.31, () => {
      S.sq.k = 190; S.sq.c = 6.5; S.sq.to = 1; S.sq.x = 1.02; S.sq.v = 6.4 + p; S.bu.k = 210; S.bu.c = 6; S.bu.to = 0; S.bu.x = .45; S.bu.v = 10 + p * 2.5; this.flash = 1; this.whiteT = 1.3; this.whiteTo = 0; this.glowTo = 1.75;
      S.op.k = 130; S.op.c = 5; S.op.to = 1; S.op.kick(16); this.roofAir = true; this.roofV = 9.4 + p * 1.3; this.roofRest = .42; S.rz.k = 40; S.rz.c = 2.6; S.rx.k = 40; S.rx.c = 2.6; const sg = r() < .5 ? -1 : 1; S.rz.to = sg * r.range(.06, .1); S.rx.to = r.range(.03, .07); S.rz.kick(-sg * 1.7); S.rx.kick(-1.1); S.ry.to = sg * r.range(.03, .08); S.ry.kick(sg * 1.2); this.roofXTo = sg * .22; this.roofZTo = .18;
      S.ch.kick(8); S.deco.kick(9); S.snow.kick(5); this.rim = 1.6; this.holeTo = 1.55;
      const c = this.W(V(H.x, D.ridge - .6, H.z)); fx.cheerBurst?.(c, { power: p, dir: V(0, 1, 0), floorY: this.group.position.y }); fx.flash?.(c, { power: 1.2 * p, color: 0xffd36b }); fx.shockwave?.(this.W(V(0, .4, 0)), { radius: 30, color: 0xffc45a, power: p });
      const ops = [...this.doors, ...this.windows.filter((w) => w.dir.z > .3), ...this.windows.filter((w) => w.dir.z <= .3)].slice(0, 7);
      ops.forEach((o, i) => this.at(.034 + i * .012, () => { const q = this._open(o), d = this.dirW(_c.copy(o.dir).addScaledVector(V(0, 1, 0), .35).normalize(), V()); if (i < 5) fx.glitterJet?.(q, d, { power: .7 * p, dur: .9 + i * .1, parent: null }); this._burst(i % 2 ? 'present' : 'ornament', q, { n: i ? 3 : 6, speed: 8 + p * 3, dir: d, spread: .5 }); }));
      this.at(.017, () => { this._burst('present', c, { n: 14, speed: 13 + p * 4, dir: V(0, 1, 0), spread: .8 }); this._burst('candyCane', c, { n: 5, speed: 14 + p * 3, dir: V(0, 1, 0), spread: .8 }); this._burst('toy', c, { n: 4, speed: 12, dir: V(0, 1, 0), spread: .9 }); this._burst('ornament', c, { n: 8, speed: 15, dir: V(0, 1, 0), spread: 1 }); });
      this.at(.03, () => this._shock('cheer', 1.4 * p));
      this.extra.rays = K.get('rays'); this.extra.rays.show(this, V(H.x, D.eave + .3, H.z), D);
      if (this.parts.stuffed) { this.parts.stuffed.visible = true; this.stuffT = 0; } this.extra.stuff = K.get('stuff'); this.extra.stuff.show(this, D, H, r, !!this.parts.stuffed);
    });
    const half = this.ctx.quality < 2 && this.ctx.route?.place?.lean ? 1 + (this.seed & 1) : 0; // below desktop quality, where every home cheers (heaven.js): each shows one half of it, 1 the lights and the topper, 2 the tree and the canes
    if (half !== 2) this.at(.4, () => { this.extra.lights = K.get('lights'); this.extra.lights.show(this, D); });
    const crate = (this.ctx.route?.place?.parcel ?? 1) > 1 && r() < .55; if (crate) this.at(.62, () => { this.extra.top = K.get('crate'); this.extra.top.show(this, V(H.x * .4, D.ridge - .7, H.z), D); this.at(.72, () => { S.sq.to = .84; }); }); // a present bigger than the house: elfvillage.js
    this.at(.62, () => { if (crate) return; if (half !== 1) { this.extra.tree = K.get('tree'); const hy = D.holeY || D.ridge; this.extra.tree.show(this, V(H.x, hy - 1.75, H.z), clamp(6.1 * D.w / 9, 5.2, 6.4), hy); } this.fxAt = this.W(V(H.x, D.holeY || D.ridge, H.z)); fx.sparkle?.(this.fxAt, { n: 60 }); S.sq.kick(-1.5); this._burst('shingle', this.fxAt, { n: 5, speed: 7, dir: V(0, 1, 0), spread: .7 }); });
    this.at(1.08, () => { fx.flash?.(this.W(V(H.x, (D.holeY || D.ridge) + 4.4, H.z)), { power: .5, color: 0xfff0b0 }); fx.sparkle?.(this.W(V(H.x, (D.holeY || D.ridge) + 4.4, H.z)), { n: 50 }); });
    this.at(1.0, () => { if (crate || half === 2) return; this.extra.top = K.get(r() < .55 ? 'bow' : 'blowup'); const tx = clamp(-H.x * 1.9 + (top.x > 0 ? -.9 : .9) * (Math.abs(top.x) < D.w * .3 ? .2 : 1), -D.w * .3, D.w * .3); this.extra.top.show(this, V(Math.abs(tx - top.x) < 1.5 ? (H.x > 0 ? H.x - 2.9 : H.x + 2.9) : tx, D.ridge - .15, H.z + .1), D); });
    if (half !== 1) this.at(1.05, () => { this.extra.canes = K.get('canes'); this.extra.canes.show(this, D, r); });
    this.at(1.1, () => { this.danceTo = 1; });
    this.at(2.4, () => { S.sq.k = 210; S.sq.c = 9; this.state = 'stuffed'; });
  }

  _wreck(wrong) {
    const S = this.S, p = this.power, D = this.dims, fx = this._fx(), K = houseKit(), r = this.rng, H = this._holeSpot(); const top = this.parts.chimneyTop; const P = this.parts;
    const sg = H.x > 0 ? 1 : -1; const up = V(0, 1, 0);
    // THUD
    S.ch.x = .55; S.ch.kick(-5); S.sq.x = .9; S.sq.kick(-3.4); S.bu.kick(1.6); this.whiteT = 0; this.glowTo = .0; this.glow = .7; S.snow.kick(4); S.deco.kick(-7); this.roofAir = true; this.roofV = 2.2;
    const puff = (o, k) => { const q = this._open(o, .2); fx.sootPuff?.(q); fx.snowPuff?.(q, { radius: 1.2, power: .4 * k }); };
    this.doors.forEach((o) => puff(o, 1)); this.windows.slice(0, 6).forEach((o) => puff(o, .8)); fx.sootPuff?.(this.W(top)); fx.snowPuff?.(this.W(V(0, D.ridge, 0)), { radius: 3, power: .6 });
    this._burst('brick', this.W(top), { n: 3, speed: 5, dir: up, spread: .8 }); this._shock('coal', .5 * p);
    // ... silence. One creak.
    this.at(.3, () => { S.lz.to = sg * .035; S.lx.to = .012; });
    // and down she comes
    this.at(.5, () => {
      S.sq.k = 120; S.sq.c = 9; S.sq.to = .93; S.sq.x = 1.05; S.sq.v = -4; S.bu.k = 160; S.bu.kick(6); S.splay.to = .5 + .14 * p; S.splay.kick(3.2); S.lz.to = sg * .055; S.lx.to = .03; this.sootTo = .56; this.flash = .55; this.holeTo = 2.05; this.hole = .8; this.caveTo = 1.15; this.rim = .9; this.rimHot = true;
      S.op.k = 90; S.op.c = 4; S.op.to = .72; S.op.kick(9); this.roofAir = true; this.roofV = 5.5 + p; this.roofRest = -.62; S.rz.k = 34; S.rz.c = 4.4; S.rz.to = sg * (.15 + .02 * p); S.rx.k = 34; S.rx.c = 4.4; S.rx.to = .085; S.ry.to = sg * .1; this.roofXTo = sg * -.62; this.roofZTo = .55; S.deco.kick(12);
      const c = this.W(V(H.x, D.ridge - .8, H.z)); fx.coalBlast?.(c, { power: p, floorY: this.group.position.y }); fx.sootDecal?.(this.W(V(0, .05, D.d * .5 + 1)), { r: 7 }); fx.snowPuff?.(this.W(V(0, .4, 0)), { radius: 8, power: 1 });
      this.at(.017, () => { this._burst('plank', c, { n: 12, speed: 11 + p * 2, dir: up, spread: .8 }); this._burst('shingle', c, { n: 16, speed: 12 + p * 2, dir: up, spread: .9 }); this._burst('coalChunk', c, { n: 7, speed: 10, dir: up, spread: .9 }); });
      this.windows.slice(0, 6).forEach((o, i) => this.at(.034 + i * .012, () => { const q = this._open(o); this._burst('plank', q, { n: 2, speed: 7, dir: this.dirW(o.dir, V()), spread: .5 }); fx.sootPuff?.(q); })); this.doors.forEach((o) => { this._burst('plank', this._open(o), { n: 3, speed: 9, dir: this.dirW(o.dir, V()), spread: .4 }); });
      this._shock('coal', 1.5 * p); this.extra.coal = K.get('coal'); this.extra.coal.show(this, V(H.x, (D.holeY || D.ridge) - 1.0, H.z), D, r); if (P.wreck) P.wreck.visible = true; this.porchT = 0; this.heat = 1;
    });
    this.at(.78, () => { S.sq.kick(-1.3); });
    // the chimney thinks about it, then goes too
    this.at(1.35, () => { this.top = { a: .03, v: .25, side: Math.sign(top.x || 1), fall: false, x: 0, y: 0, vx: 0, vy: 0, done: false }; this.S.ch.to = .94; });
    this.at(1.0, () => { const s = this.W(V(H.x, D.ridge + .2, H.z)); fx.smoke?.(s, { size: 2.6, dur: 14, rate: 9 }); fx.embers?.(s, { n: 50 }); });
    this.at(2.6, () => { fx.embers?.(this.W(V(H.x, D.ridge, H.z)), { n: 24 }); }); this.at(5, () => { this.state = 'wrecked'; });
    if (wrong) this.stillCheery = true;
  }

  _smug() {
    const S = this.S, D = this.dims, fx = this._fx(), K = houseKit(); S.ch.x = 1.2; S.ch.kick(-10); this.whiteT = .3;
    this.at(.22, () => { S.sq.to = 1.07; S.sq.kick(2.4); S.bu.kick(1.6); S.op.to = .3; this.glowTo = 2.6; S.deco.kick(5); this.extra.party = K.get('party'); const o = this.doors[0] || this.windows[0] || { pos: V(0, 2, D.d * .5), dir: V(0, 0, 1) }; this.extra.party.show(this, o, D); });
    this.at(.62, () => { const o = this.doors[0] || this.windows[0]; if (o) { const q = this._open(o, 1.6); fx.sparkle?.(q, { n: 14 }); this._burst('ornament', q, { n: 1, speed: 2, dir: V(0, 1, 0), spread: .3 }); } S.sq.kick(-.8); });
    this.at(.9, () => { this.swagger = 1; }); this.at(3, () => { this.state = 'smug'; });
  }

  /* ---- somebody else's explosion ---- */
  shock(evt) {
    if (!evt || evt.house === this) return; const g = this.group.position, dx = g.x - evt.pos.x, dz = g.z - evt.pos.z, d = Math.hypot(dx, dz); const R = (evt.radius || 34); if (d > R || d < .5) return;
    const k = (1 - d / R) * (evt.strength ?? 1); if (k < .03) return; const S = this.S, y = this.group.rotation.y, c = Math.cos(y), s = Math.sin(y), lx = (dx * c - dz * s) / d, lz = (dx * s + dz * c) / d;
    this.at(d / 70, () => { this._own(); S.lz.kick(-lx * 1.1 * k); S.lx.kick(lz * 1.1 * k); S.sq.kick(1.6 * k); S.rz.kick(-lx * 1.3 * k); S.rx.kick(lz * 1.2 * k); S.deco.kick(7 * k); S.ch.kick(2.4 * k); this.flick = Math.min(1, k * 1.2); this.flickT = .35;
      if (!this.roofAir && !this.served) { this.roofAir = true; this.roofV = 2.6 * k; } if (!this.snowGone && k > .28 && this.parts.snow) { this.snowGone = .001; const f = this.W(V(0, this.dims.eave, this.dims.d * .5 + .4)); this.ctx.fx?.snowPuff?.(f, { radius: 3.4, power: .5 }); } });
  }

  /* ---- per frame ---- */
  // runs every frame, also while asleep: invisible as soon as it is behind the camera, distance (parts.onLod(metres)) a few times a second
  view(dt) {
    const c = this.ctx.camera?.matrixWorld.elements; if (!c) return; const g = this.group, p = g.position, dx = p.x - c[12], dy = p.y + 4 - c[13], dz = p.z - c[14]; const vis = dx * c[8] + dy * c[9] + dz * c[10] < 13; if (g.visible !== vis) g.visible = vis;
    if (vis && (this._lt = (this._lt || 0) - dt) <= 0) { this._lt = .15; const d = Math.hypot(dx, dy, dz); this.parts.onLod?.(d, this); for (const k in this.extra) { const s = this.extra[k].shapes; if (s) for (let i = 0; i < s.length; i++) s[i].userData.far = d > FARTHER ? 1 : 0; } }
  }
  _hold(b) { if (this._held === b) return; this._held = b; for (const o of [this.group, ...this.rest.keys()]) { if (b) { o.updateMatrix(); o.matrixWorldNeedsUpdate = true; } o.matrixAutoUpdate = !b; } } // a sleeping house does no matrix work
  update(dt, t) {
    HU.uTime.value = t; this.view(dt); if (this.asleep) { this._hold(true); return; } if (dt > .1) dt = .1; const lo = this.ctx.quality === 0;
    if (lo && !this.group.visible) { this._hold(true); this.clock += dt; this._due(); return; } // phones: behind the camera nothing swings and nothing is posed, only what is due still happens
    this._hold(false);
    const n = Math.max(1, Math.ceil(dt * (lo ? 80 : 125))), h = dt / n; for (let i = 0; i < n; i++) this._step(h); this._pose(dt, t);
  }
  _due() { for (let i = 0; i < this.ev.length; i++) { const e = this.ev[i]; if (e.t <= this.clock) { this.ev.splice(i--, 1); e.fn(); } } }
  _step(h) {
    this.clock += h; const S = this.S;
    if (this.ev.length) this._due();
    for (const s of this.sList) s.step(h);
    // hop (flip)
    if (this.hopV || this.hop > 0) { this.hopV -= 38 * h; this.hop += this.hopV * h; if (this.hop <= 0) { if (this.hopV < -2) { S.sq.kick(-3.4); S.bu.kick(1.5); S.deco.kick(6); this.ctx.fx?.snowPuff?.(this.W(_a.set(0, .2, 0)), { radius: 6, power: .8 }); } this.hop = 0; this.hopV = 0; } }
    // roof in flight
    if (this.roofAir) {
      this.roofV -= 25 * h; this.roofY += this.roofV * h;
      if (this.roofY <= this.roofRest && this.roofV < 0) { const v = -this.roofV; this.roofY = this.roofRest; if (v > 1.6) { this.roofV = v * .28; S.sq.kick(-v * .22); S.bu.kick(v * .12); S.rz.kick((S.rz.to - S.rz.x) * 6); if (v > 5) this.ctx.fx?.snowPuff?.(this.W(_a.set(0, this.dims.eave, this.dims.d * .3)), { radius: 4, power: .5 }); } else { this.roofV = 0; this.roofAir = false; } }
    }
    // the toppling chimney
    const T = this.top; if (T && !T.done) {
      if (!T.fall) { T.v += Math.sin(T.a) * 9.5 * h; T.a += T.v * h; if (T.a > 1.25) { T.fall = true; T.vx = 3.2; T.vy = 1.2; const q = this.W(this.parts.chimneyTop); this._burst('brick', q, { n: 9, speed: 6, dir: V(T.side, .6, 0), spread: .7 }); } }
      else { T.vy -= 20 * h * (this.ctx?.route?.place?.gravity ?? 1); T.x += T.vx * h; T.y += T.vy * h; T.a += T.v * .8 * h; const floor = -this._chimBase() + .55; if (T.y < floor) { T.y = floor; if (T.vy < -2) { T.vy *= -.22; T.vx *= .45; T.v *= .3; const q = this.W(_a.set(this.parts.chimneyTop.x + T.side * T.x, .5, this.parts.chimneyTop.z), V()); this._burst('brick', q, { n: 10, speed: 6, dir: V(0, 1, 0), spread: 1 }); this.ctx.fx?.snowPuff?.(q, { radius: 2.4, power: .8 }); S.sq.kick(-.5); } else { T.done = true; } } }
    }
  }
  _chimBase() { const c = this.parts.chimney; return c ? (this.rest.get(c)?.p.y ?? 0) + (c.parent === this.parts.roof ? this.dims.eave : 0) : 0; }
  _pose(dt, t) {
    const S = this.S, P = this.parts, D = this.dims, R = this.rest; const e = 1 - Math.exp(-dt * 9), e2 = 1 - Math.exp(-dt * 3.2);
    // light levels
    if (this.whiteTo !== undefined) { const k = this.whiteTo > this.whiteT ? 22 : 2.6; this.whiteT += (this.whiteTo - this.whiteT) * (1 - Math.exp(-dt * k)); } else this.whiteT *= Math.exp(-dt * 5);
    this.glow += (this.glowTo - this.glow) * e; this.flash *= Math.exp(-dt * 3.4); this.soot += (this.sootTo - this.soot) * e; this.hole += (this.holeTo - this.hole) * e; this.cave += (this.caveTo - this.cave) * e; this.dance += (this.danceTo - this.dance) * e2;
    if (this.rimHot) this.rim += (.3 + .12 * Math.sin(t * 7 + this.seed) - this.rim) * (1 - Math.exp(-dt * .5)); else if (this.rim > 0) this.rim += (.75 + .2 * Math.sin(t * 6.3 + this.seed) - this.rim) * e2;
    let jx = 0, jz = 0, jy = 0;
    if (this.state === 'incoming') { this.incT += dt; const k = clamp(this.incT / Math.max(.2, this.incD)); const f = 16 + k * 26; const on = Math.sin(this.incT * f) + Math.sin(this.incT * f * 1.73 + 1) * .7; this.flick = clamp(on * .5 + .1) * (.35 + .55 * k); const a = (this.info.naughty ? .017 : .011) * k * k; jx = Math.sin(t * 61) * a; jz = Math.sin(t * 73 + 2) * a; jy = Math.sin(t * 57) * a * 1.5; }
    else if (this.flickT > 0) { this.flickT -= dt; this.flick = (Math.sin(t * 58) > 0 ? .75 : 0) * clamp(this.flickT * 4); if (this.flickT <= 0) this.flick = 0; }
    // root: squash and stretch with volume, lean, hop, spin, dance
    const bt = t * Math.PI * 2 * 1.05 + this.seed; let sq = clamp(S.sq.x, .45, 1.7) + jy; let lz = S.lz.x + jz, lx = S.lx.x + jx, ry = 0;
    if (this.dance > .01) { const b = Math.abs(Math.sin(bt)); sq += this.dance * (b * .045 - .02); lz += this.dance * Math.sin(bt) * .022; }
    if (this.swagger) { const w = Math.sin(t * 3.4); lz += w * .05; sq += Math.abs(w) * .02; lx -= .03; }
    if (this.spinAt >= 0) { const k = clamp((this.clock - this.spinAt) / .5); ry = (1 - Math.pow(1 - k, 2.2)) * Math.PI * 2; if (k >= 1) { this.spinAt = -1; ry = 0; } }
    const wide = 1 / Math.sqrt(sq); const r0 = R.get(this.root); this.root.position.set(r0.p.x, r0.p.y + this.hop, r0.p.z); this.root.rotation.set(lx, ry, lz); this.root.scale.set(r0.s.x * wide, r0.s.y * sq, r0.s.z * wide);
    // roof
    if (P.roof) { const q = R.get(P.roof); this.roofX += (this.roofXTo - this.roofX) * e2; this.roofZ += (this.roofZTo - this.roofZ) * e2; P.roof.position.set(q.p.x + this.roofX, q.p.y + this.roofY + (this.dance > .01 ? this.dance * Math.max(0, Math.sin(bt * 2)) * .06 : 0), q.p.z + this.roofZ); _e.set(S.rx.x, S.ry.x, S.rz.x + (this.dance > .01 ? this.dance * Math.sin(bt) * .012 : 0)); P.roof.quaternion.copy(q.q).multiply(_q.setFromEuler(_e)); }
    // chimney
    if (P.chimney) { const q = R.get(P.chimney), c = clamp(S.ch.x, .4, 1.7), w = 1 / Math.sqrt(c); P.chimney.scale.set(q.s.x * w, q.s.y * c, q.s.z * w); P.chimney.position.copy(q.p); P.chimney.quaternion.copy(q.q); const T = this.top; if (T) { P.chimney.position.x += T.x * T.side; P.chimney.position.y += T.y; P.chimney.quaternion.premultiply(_q.setFromAxisAngle(_a.set(0, 0, 1), -T.a * T.side)); } }
    // doors and shutters with nodes
    for (const o of this.doors) if (o.node) { const q = R.get(o.node); o.node.quaternion.copy(q.q).multiply(_q.setFromAxisAngle(_a.set(0, 1, 0), S.op.x * (o.swing ?? -1.9))); }
    for (const o of this.windows) if (o.node && o.swing) { const q = R.get(o.node); o.node.quaternion.copy(q.q).multiply(_q.setFromAxisAngle(_a.set(0, 1, 0), S.op.x * o.swing)); }
    // decorations: pop scale + swing
    const deco = (arr, s) => { for (const o of arr) { const q = R.get(o), k = Math.max(.0001, s.x); o.scale.set(q.s.x * k, q.s.y * k, q.s.z * k); if (!under(o, P.roof)) o.rotation.z = S.deco.x * .012; if (s.to === 0 && s.x < .02) o.visible = false; } };
    if (S.nice.x !== 1 || S.deco.v) deco(this.nice, S.nice); if (S.naughty.x !== 1 || S.deco.v) deco(this.naughty, S.naughty);
    // roof snow slides off
    if (P.snow) { const q = R.get(P.snow); if (this.snowGone) { this.snowGone += dt; const k = this.snowGone; P.snow.position.set(q.p.x, q.p.y - k * k * .25, q.p.z + k * k * 1.1); if (k > .25) this.snowGone = 0, this.snowSlid = true; } else { P.snow.position.set(q.p.x, q.p.y + Math.max(0, S.snow.x) * .5, q.p.z + (this.snowSlid ? .07 : 0)); } }
    if (P.porch && this.porchT !== undefined) { this.porchT += dt; const q = R.get(P.porch), k = Math.min(1, this.porchT * 2.4), b = k < 1 ? k * k : 1; const bn = k >= 1 ? Math.exp(-(this.porchT - .42) * 5) * Math.abs(Math.sin((this.porchT - .42) * 16)) * .06 : 0; P.porch.rotation.x = b * .3 - bn; P.porch.rotation.z = b * .11; P.porch.position.y = q.p.y - b * .42; }
    if (P.stuffed && this.stuffT !== undefined) { this.stuffT += dt; P.stuffed.scale.setScalar(Math.max(.001, backOut(this.stuffT / .4, 2.4))); }
    P.onPose?.(); this._uniforms();
    for (const k in this.extra) { if (this.extra[k].update(dt, t, this) === false) { houseKit().release(this.extra[k]); delete this.extra[k]; } }
    // go to sleep when there is nothing left to move
    if (!this.ev.length && !this.dance && !this.swagger && this.state !== 'incoming' && !(this.flickT > 0) && !this.roofAir && !this.hop && (!this.top || this.top.done) && !this.snowGone && this.spinAt < 0) {
      let still = true; for (const s of this.sList) if (!s.still) { still = false; break; } if (still) { this.idleT += dt; if (this.idleT > (this.served ? 6 : .3)) { if (!this.served) this._settle(); if (!Object.keys(this.extra).length || this.served) this.asleep = !Object.values(this.extra).some((x) => x.live); if (this.asleep && !this.served) this._rest(); } } else this.idleT = 0;
    }
  }
  _rest() { this._live = false; this._cleanup(); this.parts.onLive?.(false, this); } // back to the cheap merged mesh
  _settle() { this.flick = 0; this.glow = this.glowTo; this._uniforms(); }
}
function under(o, p) { for (let q = o; q; q = q.parent) if (q === p) return true; return false; }


/* ---------- the after-party kit: everything that appears on a house once it has been served ---------- */
// vertex-coloured standard material whose aMisc.y glows and blinks
export function glowPaint({ rough = .55, metal = 0, side = THREE.FrontSide, blink = .35, vert = '', vpars = '', frag = '', fpars = '', uniforms = {}, key = '' } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal, side });
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, uniforms, { uTime: HU.uTime }); s.vertexShader = 'attribute vec4 aMisc; varying vec4 vMx; uniform float uTime;\n' + vpars + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvMx = aMisc;\n' + vert);
    s.fragmentShader = 'varying vec4 vMx; uniform float uTime;\n' + fpars + s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor.rgb * vMx.y * (1. - ${blink.toFixed(2)} + ${blink.toFixed(2)}*sin(uTime*6.6 + vMx.z*6.283));\n` + frag); };
  m.customProgramCacheKey = () => 'gp|' + key + rough + blink; return m;
}
const BULB = BULB_COLORS;
const WRAP = [0xd8232a, 0x1f8a4a, 0x7a35c9, 0xe8a922, 0x1f6fd0, 0xc81e5a, 0xf2efe6, 0x0f7f86];
function glowTex() { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.18, 'rgba(255,255,255,.62)'); g.addColorStop(.45, 'rgba(255,255,255,.2)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t; }
let KIT = null;
export function houseKit() { return KIT || (KIT = new Kit()); }
const face = (mesh, cam) => { mesh.parent.getWorldQuaternion(_q).invert(); mesh.quaternion.copy(_q).multiply(cam.quaternion); };
class Kit {
  constructor() { this.pool = {}; this.g = {}; this.tex = glowTex(); }
  get(n) { const p = this.pool[n] || (this.pool[n] = []); const o = p.pop() || new KINDS[n](this); o.kind = n; return o; }
  release(o) { o.node.removeFromParent(); o.node2?.removeFromParent(); (this.pool[o.kind] || (this.pool[o.kind] = [])).push(o); }
  geo(n, f) { return this.g[n] || (this.g[n] = f()); }
  // draw one of everything far below the ground for a few frames: geometry built, shaders compiled, pools filled
  async warm(ctx, mats = [], pace = null) {
    if (this.warmed) return; this.warmed = true; this.q = ctx.quality ?? 2; const g = new THREE.Group(); g.position.set(0, -400, 0); g.scale.setScalar(.01); const got = []; for (let rep = 0; rep < (this.q ? 3 : 2); rep++) for (const n in KINDS) { if (pace?.due) await pace.rest(); const o = this.get(n); got.push(o); o.node.visible = true; g.add(o.node); if (o.node2) g.add(o.node2); if (o.node.isInstancedMesh) { o.node.count = 1; } }
    const geo = this.geo('plane', () => new THREE.PlaneGeometry(1, 1)); const cl = []; for (const [m, gm, n] of mats) for (let i = 0; i < n; i++) { const c = cloneMat(m); const s = new THREE.Mesh(gm || geo, c); s.frustumCulled = false; s.receiveShadow = true; s.castShadow = i === 0; if (m.hdParts && !i) s.customDepthMaterial = partDepth(); cl.push([m, c]); g.add(s); }
    ctx.scene.add(g); let left = 3; const probe = got[0].spin || g.children[0]; const done = () => { if (--left > 0) return; probe.onAfterRender = () => {}; setTimeout(() => { for (const o of got) this.release(o); for (const [m, c] of cl) freeMat(m, c); g.removeFromParent(); }, 0); }; probe.onAfterRender = done;
  }
  halo(color, size) { const m = new THREE.Mesh(this.geo('plane', () => new THREE.PlaneGeometry(1, 1)), new THREE.MeshBasicMaterial({ map: this.tex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.scale.setScalar(size); m.renderOrder = 5; return m; }
}
// Phones: one geometry holds three shapes of a thing (near, more than FARTHER metres away, for the shadow map) and every draw takes its own. make(g, l) builds shape l = 0, 1 or 2.
const FARTHER = 27, setRange = (g, r) => { g.drawRange.start = r[0]; g.drawRange.count = r[1]; };
const shapes = (K, name, make) => K.geo(name, () => {
  const done = (g, o = g.build()) => { if (g.aC) o.setAttribute('aC', new THREE.Float32BufferAttribute(g.aC, 4)); return o; }; if (K.q !== 0) return done(make(new Geo(), 0));
  const all = new Geo(), at = []; for (let l = 0; l < 3; l++) { const g = make(l ? new Geo().fine() : new Geo(), l), n = all.P.length / 3; at.push([all.I.length, g.I.length]); for (const i of g.I) all.I.push(i + n); for (const k of ['P', 'N', 'U', 'C', 'X', 'L']) { const a = all[k]; for (const v of g[k]) a.push(v); } if (g.aC) { all.aC ||= []; for (const v of g.aC) all.aC.push(v); } }
  const o = done(all); o.userData.at = at; setRange(o, at[0]); return o; });
const shaped = (...ms) => ms.filter((m) => { const at = m.geometry.userData.at; if (!at) return false; m.userData.far = 0; m.onBeforeRender = () => setRange(m.geometry, at[m.userData.far]); m.onBeforeShadow = () => setRange(m.geometry, at[2]); return true; });
const tetra = (g, x, y, z, r) => { const k = r * .8, a = [x + k, y + k, z + k], b = [x + k, y - k, z - k], c = [x - k, y + k, z - k], d = [x - k, y - k, z + k]; g.tri3(a, b, c, 1.08); g.tri3(a, d, b, 1); g.tri3(a, c, d, 1.08); g.tri3(b, d, c, 1); }; // a bulb nobody sees up close
const fin = (o) => { o.traverse?.((m) => { m.castShadow = m.isMesh && !m.material.transparent; m.frustumCulled = false; }); return o; };

class Rays { // light spinning out from under the roof
  constructor(K) {
    this.K = K; this.mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false }); this.node = new THREE.Group(); /* light adds up the same in any order: no need for three's two rounds, back and front */
    this.spin = new THREE.Mesh(K.geo('rays', () => { const g = new Geo(); const r = makeRng(5); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283 + r() * .3, el = r.range(.06, .62), L = r.range(9, 17), w = r.range(.5, 1.5); const d = [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)], s = [-Math.sin(a), 0, Math.cos(a)]; const p = (t, u) => [d[0] * L * t + s[0] * u, d[1] * L * t, d[2] * L * t + s[2] * u]; g.col([1, .72, .3]); g.quad(p(.08, -.12), p(.08, .12), p(1, w), p(1, -w), { nv: 3, k: [.9, .9, 0, 0] }); } return g.build(); }), this.mat);
    this.node.add(this.spin); this.halo = K.halo(0xffb84a, 22); this.node.add(this.halo); fin(this.node); this.live = true;
  }
  show(h, at, D) { // a big halo each, so only a few houses shine at the same moment
    const on = (this.K.shining || []).filter((r) => r !== this && r.t < 2.1); while (on.length >= [2, 4, 8][this.K.q ?? 2]) on.shift().t = 9; on.push(this); this.K.shining = on;
    this.t = 0; this.node.position.copy(at); this.node.visible = true; h.root.add(this.node); this.k = D.w / 9;
  }
  update(dt, t, h) { this.t += dt; const k = Math.min(1, this.t / .08) * Math.max(0, 1 - this.t / 2.1); this.spin.rotation.y += dt * (5.5 - this.t * 1.6); this.spin.scale.set(this.k, 1 + this.t * .3, this.k); this.mat.color.setScalar(k * 1.5); this.halo.material.color.setRGB(1, .68, .25).multiplyScalar(k * 1.5); this.halo.scale.setScalar(17 + this.t * 6); face(this.halo, h.ctx.camera); return this.t < 2.1; }
}

const POP_V = /* glsl */`
float pk_ = uPop - iPop.x; float pa_ = clamp(pk_/.36, 0., 1.); float pb_ = pa_-1.; float ps_ = pk_ <= 0. ? 0. : 1. + (3.*pb_ + 2.)*pb_*pb_;
`;
class Stuff { // presents packed into every opening, one draw call
  constructor(K) {
    this.MAX = 176; const lo = K.q === 0; const g0 = shapes(K, 'present', (g, l) => { g.col([1, 1, 1]);
      if (l === 2) return g.box(0, 0, 0, 1.02, .88, 1.02, { c: 0 }); if (l) { g.box(0, 0, 0, 1, .86, 1, { c: 0, top: 1.15, bot: .62, skip: 'y-' }); g.glow(1); g.box(0, .01, 0, .2, .9, 1.05, { c: 0, skip: 'y-' }); g.box(0, .005, 0, 1.05, .9, .2, { c: 0, skip: 'y-' }); for (const s of [-1, 1]) { const a = [0, .44, 0], b = [.38 * s, .72, .16 * s], c = [.38 * s, .5, -.02 * s]; g.tri3(a, b, c, 1.1); g.tri3(a, c, b, .9); } return g; } g.box(0, 0, 0, 1, .86, 1, { c: .05, top: 1.15, bot: .62, skip: 'y-' }); g.glow(1); g.box(0, .01, 0, .2, .9, 1.05, { c: 0, skip: 'y-' }); g.box(0, .005, 0, 1.05, .9, .2, { c: 0, skip: 'y-' }); const nb = lo ? 3 : 5; for (const s of [-1, 1]) for (const q of lo ? [0] : [0, 1]) { const P = []; for (let i = 0; i <= nb; i++) { const t = i / nb; P.push([Math.sin(Math.PI * t) * .34 * s, .45 + Math.sin(Math.PI * t) * .1 + Math.sin(2 * Math.PI * t) * .15 * s, 0]); } g.move(0, 0, 0, q * 1.57 + .4); g.tube(P, (t) => .055 + .035 * Math.sin(Math.PI * t), { seg: 3, cap: false }); g.pop(); } return g; });
    const g = g0.clone(); this.iCol = new THREE.InstancedBufferAttribute(new Float32Array(this.MAX * 3), 3); this.iRib = new THREE.InstancedBufferAttribute(new Float32Array(this.MAX * 3), 3); this.iPop = new THREE.InstancedBufferAttribute(new Float32Array(this.MAX * 3), 3); g.setAttribute('iCol', this.iCol); g.setAttribute('iRib', this.iRib); g.setAttribute('iPop', this.iPop);
    this.u = { uPop: { value: 0 }, uLit: { value: 1 } };
    this.mat = glowPaint({ rough: .38, blink: 0, key: 'stuff', uniforms: this.u, vpars: 'attribute vec3 iCol, iRib, iPop; uniform float uPop; varying vec3 vLP; varying float vPt;\n',
      vert: POP_V + 'vLP = position; vPt = iPop.z; transformed *= ps_ * (1. + .035*sin(uTime*6.6 + iPop.z*9.)); transformed += (vec3(0., iPop.y*pow(1.-clamp(pk_/.3,0.,1.),1.), 0.) * mat3(instanceMatrix)) / max(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), 1e-4); vMx.y = 0.; vMx.x = aMisc.y;\n',
      fpars: 'varying vec3 vLP; varying float vPt; uniform float uLit;\n', frag: 'totalEmissiveRadiance += diffuseColor.rgb * uLit * (.18 + .3*vMx.x);\n' });
    const ob = this.mat.onBeforeCompile; this.mat.onBeforeCompile = (s) => { ob(s); s.vertexShader = s.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n vColor.rgb = mix(iCol, iRib, aMisc.y) * color.rgb;'); s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      if (vMx.x < .5) { vec3 q_ = vLP*4.2; vec2 c_ = abs(vLP.y) > .425 ? q_.xz : vec2(q_.x + q_.z, q_.y); float d_ = 0.; if (vPt < .3) d_ = 1.-smoothstep(.16,.2,length(fract(c_*1.1)-.5)); else if (vPt < .55) d_ = smoothstep(.46,.5,abs(fract((c_.x+c_.y)*.7)-.5)*2.*.72); else if (vPt < .75) d_ = 1.-smoothstep(.1,.15,min(abs(fract(c_.x)-.5),abs(fract(c_.y)-.5))); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*.45 + vec3(.5,.42,.3), d_*.55); }`); };
    this.node = shadowKind(new THREE.InstancedMesh(g, this.mat, this.MAX)); this.node.frustumCulled = false; this.node.castShadow = true; this.live = true; this.shapes = shaped(this.node);
  }
  put(p, s, delay, drop, r, tilt = .5) { if (this.n >= this.MAX || (this.thin && this.c++ % this.thin === 0) || (this.lean && this.c % 3 === 0)) return; const i = this.n++; if (this.thin === 2) s *= 1.14; _e.set(r.range(-tilt, tilt), r() * 6.28, r.range(-tilt, tilt)); _m.compose(p, _q.setFromEuler(_e), _c.setScalar(s)); _m.elements[4] *= .8 + r() * .5; _m.elements[5] *= .85 + r() * .5; this.node.setMatrixAt(i, _m); const c = r.int(0, WRAP.length - 1); _col.set(WRAP[c]); this.iCol.setXYZ(i, _col.r, _col.g, _col.b); _col.set(c === 3 || c === 6 ? 0xd8232a : r() < .22 ? 0xf6f0e4 : 0xffc23a); this.iRib.setXYZ(i, _col.r, _col.g, _col.b); this.iPop.setXYZ(i, delay, drop, r()); }
  show(h, D, H, r, light) {
    this.n = this.c = 0; this.t = 0; const ql = h.ctx.quality ?? 2; this.thin = ql === 0 ? 2 : ql === 1 ? 5 : 0; this.lean = ql < 2 && !!h.ctx.route?.place?.lean; const p = V(), s = V(), up = V(0, 1, 0);
    for (const o of h.doors) { s.crossVectors(up, o.dir).normalize(); const n = light ? 10 : 24; for (let i = 0; i < n; i++) { const f = i / n, out = f * 3.6 + r() * .5, hgt = Math.max(.25, (1 - f) * 2.0 * r()); p.copy(o.pos).addScaledVector(o.dir, out - .1).addScaledVector(s, r.range(-1, 1) * (.5 + f * 1.7)); p.y = Math.max(.3, Math.min(o.pos.y - .9 + hgt, 2.4 - f * 1.5)); this.put(p, r.range(.5, .95) * (1 - f * .15), .02 + f * .35, 0, r); } }
    for (const w of h.windows) { s.crossVectors(up, w.dir).normalize(); const n = clamp(Math.round(w.w * w.h * 3.4), 3, light ? 3 : 7); for (let i = 0; i < n; i++) { const a = r.range(-.5, .5), b = Math.pow(r(), 1.6); p.copy(w.pos).addScaledVector(w.dir, .12 + (1 - b) * .42 * r()).addScaledVector(s, a * w.w * .82); p.y += (b - .5) * w.h * .85; this.put(p, r.range(.4, .66), .02 + r() * .14, 0, r); } }
    const hy = D.holeY || D.ridge; for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283 + r() * .3, q = r.range(1.35, 2.15); p.set(H.x + Math.cos(a) * q, hy + .42 - Math.abs(D.ridgeZ ? Math.cos(a) : Math.sin(a)) * q * .78 + r() * .2, H.z + Math.sin(a) * q * .9); this.put(p, r.range(.5, .9), .28 + r() * .2, 0, r); }
    if (D.eave > 1.6) for (let i = 0; i < 22; i++) { const f = i < 14, u = f ? (i + r() * .6) / 14 - .5 : 0, sx = i % 2 ? 1 : -1; p.set(f ? u * D.w * .96 : sx * (D.w * .5 - .05), D.eave + r.range(-.02, .22), f ? D.d * .5 - .02 : r.range(-.42, .4) * D.d); this.put(p, r.range(.42, .66), .05 + r() * .12, 0, r, .3); }
    for (let i = 0; i < 26; i++) { p.set(r.range(-.62, .62) * D.w, 0, D.d * .5 + r.range(.8, 5.2)); const sc = r.range(.55, 1.25); p.y = sc * .38; this.put(p, sc, .5 + r() * .9, r.range(7, 12), r, .12); }
    this.node.count = this.n; this.node.instanceMatrix.needsUpdate = this.iCol.needsUpdate = this.iRib.needsUpdate = this.iPop.needsUpdate = true; h.root.add(this.node);
  }
  update(dt) { this.t += dt; this.u.uPop.value = this.t; return true; }
}

class Lights { // a lasso of bulbs drops over the house and lights up in a wave
  constructor(K) {
    this.u = { uW: { value: 0 }, uOn: { value: 0 }, uD: { value: V(5, 5, 5) } };
    this.mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }); const u = this.u;
    this.mat.onBeforeCompile = (s) => { Object.assign(s.uniforms, u, { uTime: HU.uTime }); s.vertexShader = `attribute vec4 aC; attribute vec4 aMisc; uniform float uW, uTime; uniform vec3 uD; varying vec3 vB;\n` + s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position; { float k = clamp(uW*1.7 - aC.w*.7, 0., 1.); float e = 1. - pow(1.-k, 3.); float a = atan(aC.z, aC.x) + (1.-e)*7.; float R = mix(2.4, 1., e) + .22*sin(k*3.1416)*sin(a*3.+uW*9.); vec3 f = vec3(aC.x, aC.y, aC.z)*uD; vec3 st = vec3(cos(a)*uD.x*R*1.15, uD.y*1.9 + 2.5 + 2.*aC.w + sin(a*2.)*1.2, sin(a)*uD.z*R*1.15); transformed += mix(st, f, e); transformed.y += .035*sin(uTime*6.6 + aC.w*60.); if (k <= 0.) transformed = st - vec3(0.,0.,0.); } vB = vec3(aC.w, aMisc.y, aMisc.z);`);
      s.fragmentShader = 'uniform float uOn, uTime; varying vec3 vB;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `float on_ = step(vB.x, uOn); float fl_ = exp(-max(0., uOn - vB.x)*9.); outgoingLight = vColor.rgb * mix(.5, 1., step(vB.y,.5)) * (vB.y > .5 ? mix(1.5, 2.6 + 9.*fl_ + 1.2*sin(uTime*6.6 + vB.z*6.283), on_) : 1.);\n#include <opaque_fragment>`); };
    this.node = new THREE.Mesh(shapes(K, 'lights', (g, l) => {
      const aC = g.aC = [], N = 132, TURNS = 3.4; const pt = (t) => { const a = t * TURNS * 6.283 + .6; const c = Math.cos(a), s = Math.sin(a), n = 7, q = Math.pow(Math.pow(Math.abs(c), n) + Math.pow(Math.abs(s), n), -1 / n); return [c * q, .06 + t * .9 + .02 * Math.sin(a * 8), s * q, t]; };
      for (let i = 0; i < N; i++) { const t = i / (N - 1), c = pt(t); let n0 = g.P.length / 3; g.col(BULB[i % 5]).glow(1, (i % 5) / 5); if (l) tetra(g, 0, 0, 0, .24); else g.gem(0, 0, 0, .21); if (i) { /* wire to the previous bulb */ } for (let k = n0; k < g.P.length / 3; k++) aC.push(...c); }
      if (l === 2) return g; const M = l ? N : N * 2; for (let i = 0; i < M; i++) { const a = pt(i / M), b = pt((i + 1) / M); g.col(0x123322).glow(0, 0); const n0 = g.P.length / 3; for (const [y, c] of [[-.03, a], [-.03, b], [.03, b], [.03, a]]) { g.vert(0, y, 0, 0, 0, 1, 0, 0); aC.push(...c); } g.quadI(n0, n0 + 1, n0 + 2, n0 + 3); }
      return g; }), this.mat); this.node.frustumCulled = false; this.live = true; this.shapes = shaped(this.node);
  }
  show(h, D) { this.t = 0; this.u.uD.value.set(D.w * .5 + .42, D.eave, D.d * .5 + .42); h.root.add(this.node); }
  update(dt) { this.t += dt; this.u.uW.value = clamp(this.t / .62); this.u.uOn.value = clamp((this.t - .3) / .8) * 1.02; return true; }
}

function planksRing(g, r, R, n, l = 0) { const W = [0xb98a55, 0x8d6237, 0xd0a56c, 0x6f4a2a]; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + r.range(-.16, .16), L = r.range(1.0, 2.1); g.col(W[i % 4]).layer(3); g.move(Math.cos(a) * R, r.range(-.15, .25), Math.sin(a) * R, -a + Math.PI / 2 + r.range(-.35, .35), 0, 0); g.move(0, 0, 0, 0, r.range(-1.25, -.55), r.range(-.3, .3)); g.box(0, L * .42, 0, r.range(.24, .42), L, .12, { c: l ? 0 : .03, taper: r.range(.55, .95) }); g.pop(); g.pop(); } g.layer(0); return g; }

class Tree { // punches up through the roof
  constructor(K) {
    this.mat = K.geo('treeMat', () => glowPaint({ rough: .7, blink: .4, side: THREE.DoubleSide, key: 'tree' })); this.node = new THREE.Group();
    this.tree = new THREE.Mesh(shapes(K, 'tree', (g, l) => {
      const r = makeRng(11); g.col(0x5a3a22).tube([[0, -.5, 0], [0, .3, 0]], .05, { seg: 6 });
      const T = 5; for (let i = 0; i < T; i++) { const y = .02 + i * .165, R = .4 * (1 - i * .175), hh = .34 - i * .02; const n = l === 2 ? 8 : 18; const ring = []; g.col(i % 2 ? 0x2a8a52 : 0x237a49); const rot = r() * 6; const ap = g.vert(0, y + hh, 0, 0, 1, 0, 0, 0, 1.0); const mid = []; for (let k = 0; k <= n; k++) { const a = k / n * 6.283 + rot, s = k % 2 ? .82 : 1.06, dy = k % 2 ? .035 : -.03; const cx = Math.cos(a), cz = Math.sin(a); mid.push(g.vert(cx * R * .52, y + hh * .5, cz * R * .52, cx * .8, .6, cz * .8, 0, 0, .8)); ring.push(g.vert(cx * R * s, y + dy, cz * R * s, cx * .7, .72, cz * .7, 0, 0, k % 2 ? .62 : 1.55)); } for (let k = 0; k < n; k++) { g.tri(ap, mid[k + 1], mid[k]); g.quadI(mid[k], mid[k + 1], ring[k + 1], ring[k]); } if (l) continue; const cc = g.vert(0, y + .06, 0, 0, -1, 0, 0, 0, .2); for (let k = 0; k < n; k++) g.tri(cc, ring[k], ring[k + 1]); }
      if (l === 2) return g; const RR = (y) => .43 * (1 - Math.max(0, y - .02) / .98) + .012; for (let i = 0; i < 58; i++) { const t = i / 58, y = .03 + t * .82, a = t * 6.283 * 5.2; const R = RR(y); g.col(BULB[i % 5]).glow(3.4, i * .37 % 1); if (l) tetra(g, Math.cos(a) * R, y, Math.sin(a) * R, .022); else g.gem(Math.cos(a) * R, y, Math.sin(a) * R, .019); }
      for (let i = 0; i < 26; i++) { const t = (i + .5) / 26, y = .05 + t * .72, a = i * 2.4, R = RR(y) * .97; g.col([0xe02a30, 0xffc23a, 0xe9e9f2, 0x8a3fe0, 0x2a8ae0][i % 5]).glow(.25, 0); if (l) g.gem(Math.cos(a) * R, y - .02, Math.sin(a) * R, .038 * (1 - t * .3)); else g.ball(Math.cos(a) * R, y - .02, Math.sin(a) * R, .034 * (1 - t * .3), { seg: 7, rows: 4 }); }
      return g; }), this.mat);
    this.star = new THREE.Mesh(K.geo('star', () => { const g = new Geo(); g.col([1, .8, .3]).glow(4.2, .2); const P = []; for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283 + Math.PI / 2, R = i % 2 ? .43 : 1; P.push([Math.cos(a) * R, Math.sin(a) * R, 0]); } for (let i = 0; i < 10; i++) { const a = P[i], b = P[(i + 1) % 10]; g.quad(a, b, [0, 0, .3], [0, 0, .3], { k: [.7, .7, 1.4, 1.4] }); g.quad(b, a, [0, 0, -.3], [0, 0, -.3], { k: [.7, .7, 1.4, 1.4] }); } return g.build(); }), this.mat);
    this.halo = K.halo(0xffc860, 5); this.node.add(this.tree, this.star); fin(this.node); this.node.add(this.halo);
    this.node2 = fin(new THREE.Mesh(shapes(K, 'ring', (g, l) => planksRing(g, makeRng(3), 1.45, 13, l)), this.mat)); this.live = true; this.shapes = shaped(this.tree, this.node2); this.sp = new Spring(150, 7.5, 0); this.ss = new Spring(170, 7, 0);
  }
  show(h, at, H, hy) { this.t = 0; this.H = H; this.at = at.clone(); this.sp.set(0); this.sp.to = 1; this.sp.v = 9; this.ss.set(0); this.node.position.copy(at); h.root.add(this.node); (h.parts.roof || h.root).add(this.node2); this.node2.position.set(at.x, hy - h.dims.eave - .5, at.z); if (!h.parts.roof) this.node2.position.y += h.dims.eave; this.node2.scale.setScalar(1.12); this.halo.visible = false; }
  update(dt, t, h) { this.t += dt; const n = Math.ceil(dt * 125) || 1; for (let i = 0; i < n; i++) { this.sp.step(dt / n); this.ss.step(dt / n); } if (this.t > .44 && this.ss.to === 0) { this.ss.to = 1; this.ss.kick(14); this.halo.visible = true; }
    const s = Math.max(.001, this.sp.x), H = this.H, w = 1 / Math.sqrt(Math.max(.3, s)); this.tree.scale.set(H * Math.min(1.15, s * .4 + .6 * w), H * s, H * Math.min(1.15, s * .4 + .6 * w)); this.tree.rotation.y = this.t < 1.2 ? (1 - Math.min(1, this.t)) * -5 : 0; const sway = Math.sin(t * 6.6 + h.seed) * .035 * h.dance; this.node.rotation.z = sway; this.star.position.y = H * s * .97; const q = Math.max(.001, this.ss.x); this.star.scale.setScalar(.72 * q); this.star.rotation.y = Math.sin(t * 2.1) * .5 + (1 - Math.min(1, this.t / 1.6)) * 9; this.halo.position.copy(this.star.position); this.halo.scale.setScalar(Math.max(.01, q * (5 + 6 * Math.exp(-Math.max(0, this.t - .44) * 3)))); this.halo.material.color.setRGB(1, .72, .3).multiplyScalar(.75); face(this.halo, h.ctx.camera); return true; }
}

class Plop { // something enormous lands on the roof
  constructor(K, geo) { this.node = fin(new THREE.Mesh(geo, K.geo('plopMat', () => glowPaint({ rough: .34, blink: 0, side: THREE.DoubleSide, key: 'plop' })))); this.live = true; this.shapes = shaped(this.node); this.s = new Spring(170, 6.5, 1); }
  show(h, at, D) { this.t = 0; this.y = 11; this.v = -6; this.at = at.clone(); this.s.set(1); this.down = false; h.root.add(this.node); this.sc = clamp(D.w / 9, .8, 1.2); this.node.rotation.y = h.rng.range(-.35, .35); this.w = 0; }
  update(dt, t, h) { this.t += dt; if (!this.down) { this.v -= 30 * dt; this.y += this.v * dt; this.s.x = 1.25; if (this.y <= 0) { this.y = 0; this.down = true; this.s.x = .5; this.s.v = -3; h.S.sq.kick(-3); h.S.bu.kick(2); h.S.rz.kick(.5); h.ctx.fx?.snowPuff?.(h.W(_a.copy(this.at)), { radius: 3, power: .6 }); h._burst('present', h.W(_a.copy(this.at)), { n: 4, speed: 7, dir: _b.set(0, 1, 0), spread: .9 }); } }
    const n = Math.ceil(dt * 125) || 1; for (let i = 0; i < n; i++) this.s.step(dt / n); const s = clamp(this.s.x, .3, 1.7), w = 1 / Math.sqrt(s); this.node.position.set(this.at.x, this.at.y + this.y, this.at.z); this.node.scale.set(this.sc * w, this.sc * s, this.sc * w); this.node.rotation.z = Math.sin(t * 6.6 + 1 + h.seed) * .07 * h.dance; return true; }
}
class Bow extends Plop { constructor(K) { super(K, shapes(K, 'bow', (g, l) => { const lp = l ? 8 : 16, tp = l ? 6 : 12; // steps along a loop and a tail
  const red = new THREE.Color(0xd01722), gold = new THREE.Color(0xffc23a); const strip = (pts, wid, nrm) => { const cols = l === 2 ? 1 : l ? 4 : 6; let prev = null; for (let i = 0; i < pts.length; i++) { const t = i / (pts.length - 1), a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; const tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1; const nx = -ty / l * nrm, ny = tx / l * nrm; const row = []; for (let c = 0; c <= cols; c++) { const u = c / cols * 2 - 1, W = wid(t); const edge = Math.abs(u) > .75; const q = edge ? gold : red; const sh = .72 + .38 * Math.sin(Math.PI * t) - .1 * Math.abs(u); g.color = [q.r * sh, q.g * sh, q.b * sh]; row.push(g.vert(pts[i][0], pts[i][1] - u * u * .12, (pts[i][2] || 0) + u * W, nx, ny, u * .25, 0, 0)); } if (prev) for (let c = 0; c < cols; c++) nrm > 0 ? g.quadI(prev[c], prev[c + 1], row[c + 1], row[c]) : g.quadI(prev[c + 1], prev[c], row[c], row[c + 1]); prev = row; } };
  g.glow(.14); for (const [rz, sc, up, tilt] of [[-.12, 1, .16, -.3], [.62, .74, .1, -.34]]) for (const s of [-1, 1]) { const P = []; for (let i = 0; i <= lp; i++) { const t = i / lp, L = 2.6 * sc * Math.sin(Math.PI * t), h = 1.25 * sc * Math.sin(2 * Math.PI * t); P.push([s * (L * .92 + .1), L * up + h, 0]); } g.move(0, 1.05, sc < 1 ? -.22 : .1, 0, tilt, s * rz); strip(P, (t) => .3 + .5 * sc * Math.pow(Math.sin(Math.PI * t), .6), -s); g.pop(); } for (const s of [-1, 1]) {
    const Q = []; for (let i = 0; i <= tp; i++) { const t = i / tp; Q.push([s * (.15 + t * 2.3), .95 - t * 1.25 + Math.sin(t * 5) * .16, .55 + t * .75]); } strip(Q, (t) => .4 + t * .5, s); }
  g.col(0xe0202a).ball(0, 1.0, .05, .72, { seg: l ? 8 : 12, rows: l ? 5 : 7, sx: 1, sy: .95, sz: 1.15 }); if (l === 2) return g; g.col(0xffc23a).glow(.3); g.tube(Array.from({ length: l ? 9 : 13 }, (_, i) => (i *= l ? 1.5 : 1, [Math.cos(i / 12 * 6.283) * .02, 1 + Math.sin(i / 12 * 6.283) * .7, .05 + Math.cos(i / 12 * 6.283) * .84])), .1, { seg: l ? 4 : 5, cap: false }); return g; })); } }
class Blowup extends Plop { constructor(K) { super(K, shapes(K, 'blowup', (g0, l) => { const few = (o) => { if (l) { o.seg = Math.max(5, Math.round(o.seg * .6)); if (o.rows) o.rows = Math.max(4, Math.round(o.rows * .6)); } return o; }; // far away: the same snowman with fewer corners
  const g = { glow: (v) => (g0.glow(v), g), col: (c) => (g0.col(c), g), ball: (x, y, z, r, o) => (l === 2 && r < .2 || g0.ball(x, y, z, r, few(o)), g), tube: (p, r, o) => (g0.tube(p, r, few(o)), g), lathe: (p, o) => (g0.lathe(p, few(o)), g) }; const W = 0xf4f6ff; g.glow(.42); g.col(W).ball(0, 1.05, 0, 1.25, { seg: 18, rows: 10, sy: .92 }); g.ball(0, 2.75, 0, .92, { seg: 16, rows: 9, sy: .95 }); g.ball(0, 4.0, 0, .72, { seg: 16, rows: 9 });
  g.glow(.2).col(0x16161c); for (const s of [-1, 1]) g.ball(s * .27, 4.18, .62, .1, { seg: 8, rows: 5 }); for (let i = 0; i < 5; i++) { const a = -.62 + i * .31; g.ball(Math.sin(a) * .42, 3.78 + (1 - Math.cos(a)) * .5, .62 + Math.cos(a) * .06, .055, { seg: 6, rows: 4 }); } for (const y of [2.45, 2.85]) g.ball(0, y, .93, .1, { seg: 7, rows: 4 });
  g.glow(.5).col(0xff7a1c); g.tube([[0, 4.02, .62], [.02, 4.0, .95], [.05, 3.96, 1.35]], (t) => .15 * (1 - t) + .02, { seg: 7 });
  g.glow(.45).col(0xd8232a); g.tube(Array.from({ length: 17 }, (_, i) => { const a = i / 16 * 6.283; return [Math.sin(a) * .66, 3.38 + Math.sin(a * 2) * .03, Math.cos(a) * .66]; }), .17, { seg: 7, cap: false }); g.tube([[.35, 3.35, .62], [.5, 2.9, .92], [.42, 2.35, 1.02]], .17, { seg: 6 });
  g.glow(.25).col(0x1c1c26); g.lathe([[.98, 0], [1.0, .07], [.66, .1], [.6, .85], [.52, .92], [0, .93]], { seg: 16, y: 4.52 }); g.glow(.5).col(0xd8232a).lathe([[.66, .1], [.68, .14], [.66, .3], [.62, .32]], { seg: 16, y: 4.52 });
  g.glow(.4).col(W); for (const s of [-1, 1]) g.tube([[s * .75, 2.85, 0], [s * 1.35, 3.1, .15], [s * 1.75, 3.7, .2]], (t) => .24 - t * .05, { seg: 8 }); g.col(0x1f9a52); for (const s of [-1, 1]) g.ball(s * 1.82, 3.9, .2, .3, { seg: 9, rows: 6 });
  return g0; })); } }

class Canes { // candy canes spear into the lawn
  constructor(K) {
    const g = shapes(K, 'cane', (q, l) => { const P = []; for (let i = 0; i <= 10; i++) P.push([0, -.3 + i * .26, 0]); for (let i = 1; i <= 9; i++) { const a = i / 9 * Math.PI * 1.12; P.push([.42 - Math.cos(a) * .42, 2.3 + Math.sin(a) * .42, 0]); } q.glow(.35); q.tube(l === 2 ? P.filter((p, i) => i % 3 === 0 || i === P.length - 1) : P, .15, { seg: l === 2 ? 4 : l ? 5 : 8, colFn: (t, s, l) => ((l * 2.1 + s * 1.0) % 1 + 1) % 1 < .5 ? [.82, .04, .06] : [.95, .93, .9] }); return q; }).clone();
    this.N = 8; this.iPop = new THREE.InstancedBufferAttribute(new Float32Array(this.N * 3), 3); g.setAttribute('iPop', this.iPop); this.u = { uPop: { value: 0 } };
    this.mat = glowPaint({ rough: .3, blink: 0, key: 'cane', uniforms: this.u, vpars: 'attribute vec3 iPop; uniform float uPop;\n', vert: 'float pk_ = uPop - iPop.x; float f_ = clamp(pk_/.24, 0., 1.); float w_ = pk_ > .24 ? sin((pk_-.24)*26.)*exp(-(pk_-.24)*3.6)*.42 : 0.; w_ += .05*sin(uTime*6.6+iPop.z*6.); float c_ = cos(w_), s_ = sin(w_); transformed.yz = mat2(c_, s_, -s_, c_)*transformed.yz; transformed.y += iPop.y*(1.-f_)*(1.-f_*.3); if (pk_ <= 0.) transformed *= 0.;\n' });
    this.node = shadowKind(new THREE.InstancedMesh(g, this.mat, this.N)); this.node.frustumCulled = false; this.node.castShadow = true; this.live = true; this.shapes = shaped(this.node);
  }
  show(h, D, r) { this.t = 0; for (let i = 0; i < this.N; i++) { const s = i % 2 ? 1 : -1, k = Math.floor(i / 2); const x = s * (1.9 + k * 1.35 + r() * .3), z = D.d * .5 + 3.1 + Math.sin(k * 1.4) * .9 + r() * .4; _e.set(r.range(-.16, .16), r.range(-.5, .5) + (s < 0 ? 0 : Math.PI), r.range(-.2, .2)); _m.compose(_p.set(x, 0, z), _q.setFromEuler(_e), _c.setScalar(r.range(.85, 1.25))); this.node.setMatrixAt(i, _m); this.iPop.setXYZ(i, i * .075, 15, r()); } this.node.instanceMatrix.needsUpdate = this.iPop.needsUpdate = true; h.root.add(this.node); this.n = 0; }
  update(dt, t, h) { this.t += dt; this.u.uPop.value = this.t; if (this.n < this.N && this.t > this.n * .075 + .24) { this.node.getMatrixAt(this.n++, _m); h.ctx.fx?.snowPuff?.(h.W(_a.setFromMatrixPosition(_m)), { radius: 1, power: .4 }); } return true; }
}

class Coal { // the lump, wedged in the hole and still hot
  constructor(K) {
    this.u = { uHeat: { value: 1 } }; this.mat = glowPaint({ rough: .62, blink: 0, key: 'coal', side: THREE.DoubleSide, uniforms: this.u, vpars: 'varying vec3 vLP;\n', vert: 'vLP = position;\n', fpars: 'varying vec3 vLP; uniform float uHeat; float cH(vec3 p){return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5);} float cN(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(cH(i),cH(i+vec3(1,0,0)),f.x),mix(cH(i+vec3(0,1,0)),cH(i+vec3(1,1,0)),f.x),f.y),mix(mix(cH(i+vec3(0,0,1)),cH(i+vec3(1,0,1)),f.x),mix(cH(i+vec3(0,1,1)),cH(i+vec3(1,1,1)),f.x),f.y),f.z);}\n',
      frag: 'if (vMx.w > .5) { float a_ = abs(cN(vLP*1.9)-.5)*2.; float c_ = 1.-smoothstep(.01,.055,a_); float b_ = smoothstep(-.15,-1.15,vLP.y); totalEmissiveRadiance = vec3(3.6,.7,.07)*(c_*(.3+b_*.9) + b_*b_*.45)*uHeat*(.8+.2*sin(uTime*5.+vLP.x*3.)); }\n' });
    this.node = new THREE.Group(); this.lump = new THREE.Mesh(K.geo('lump', () => { const g = new Geo(); g.sway = 1; const ico = new THREE.IcosahedronGeometry(1, 2), a = ico.attributes.position, r = makeRng(9); const mp = new Map(); const ds = (x, y, z) => { const k = [x, y, z].map((v) => v.toFixed(3)).join(); if (!mp.has(k)) mp.set(k, 1 + r.range(-.13, .13) + .12 * Math.sin(x * 4 + y * 3) * Math.cos(z * 3.4)); return mp.get(k); }; g.col(0x30333f); for (let i = 0; i < a.count; i += 3) { const v = [0, 1, 2].map((j) => { const x = a.getX(i + j), y = a.getY(i + j), z = a.getZ(i + j), d = ds(x, y, z); return [x * d * 1.1, y * d * .92, z * d]; }); const k = .7 + ((i * 7) % 11) / 11 * .9; g.quad(v[0], v[1], v[2], v[2], { k: [k, k, k, k] }); } return g.build(); }), this.mat);
    this.ring = new THREE.Mesh(shapes(K, 'ring2', (g, l) => planksRing(g, makeRng(21), 1.75, 17, l)), this.mat); this.node.add(this.lump, this.ring); fin(this.node); this.live = true; this.shapes = shaped(this.ring);
  }
  show(h, at, D) { this.t = 0; const par = h.parts.roof || h.root; par.add(this.node); this.node.position.set(at.x, at.y - (h.parts.roof ? D.eave : 0) + .1, at.z); this.lump.rotation.set(h.rng() * 6, h.rng() * 6, h.rng() * 6); this.ring.position.y = -.55; this.ring.scale.setScalar(1.08); this.u.uHeat.value = 2.4; }
  update(dt, t, h) { this.t += dt; const k = clamp(this.t / .1); this.lump.position.y = (1 - k) * 7 + .1; this.lump.scale.setScalar((h.ctx.route?.place?.parcel ?? 1) > 1 ? 3.0 : 2.05); this.ring.visible = k >= 1; this.u.uHeat.value += (.5 - this.u.uHeat.value) * (1 - Math.exp(-dt * .9)); return true; }
}

class Party { // one sad horn and a banner nobody asked for
  constructor(K) {
    this.node = new THREE.Group(); this.mat = glowPaint({ rough: .5, blink: 0, side: THREE.DoubleSide, key: 'party' });
    this.horn = new THREE.Mesh(K.geo('horn', () => { const g = new Geo(); g.glow(.5); g.tube(Array.from({ length: 13 }, (_, i) => [0, -Math.pow(i / 12, 2) * .12, i / 12]), (t) => .13 - t * .02, { seg: 7, colFn: (t) => (t * 7 | 0) % 2 ? [.95, .75, .1] : [.55, .1, .75] }); return g.build(); }), this.mat);
    const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#f3ecd2'; x.beginPath(); x.moveTo(8, 30); x.quadraticCurveTo(512, 70, 1016, 22); x.lineTo(1000, 226); x.quadraticCurveTo(512, 262, 20, 232); x.fill(); x.font = '900 176px "Arial Black", Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.save(); x.translate(512, 150); x.rotate(-.02); x.fillStyle = '#3c0f58'; x.fillText('WE WON!', 5, 7); x.fillStyle = '#7a22b8'; x.fillText('WE WON!', 0, 0); x.restore(); const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
    this.ban = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.6, 8, 1), new THREE.MeshStandardMaterial({ map: tx, emissiveMap: tx, emissive: 0xffffff, emissiveIntensity: .55, transparent: false, alphaTest: .5, side: THREE.DoubleSide, roughness: .8 })); this.node.add(this.horn, this.ban); fin(this.node); this.live = true; this.s = new Spring(150, 7, 0);
  }
  show(h, o, D) { this.t = 0; this.s.set(0); this.s.to = 1; h.root.add(this.node); this.o = o; this.horn.position.copy(o.pos).addScaledVector(o.dir, .2); this.horn.lookAt(_a.copy(this.horn.position).add(o.dir)); this.horn.rotation.set(0, Math.atan2(o.dir.x, o.dir.z), 0); this.ban.position.set(0, D.eave + 1.25, D.d * .5 + 1.55); }
  update(dt, t, h) { this.t += dt; const n = Math.ceil(dt * 125) || 1; for (let i = 0; i < n; i++) this.s.step(dt / n); const s = Math.max(.001, this.s.x); this.ban.scale.set(s, s, 1); this.ban.rotation.z = Math.sin(t * 3.4) * .06; const u = this.t - .35; const e = u < 0 ? .12 : u < .16 ? .12 + u / .16 * 2.5 : u < .75 ? 2.62 + Math.sin(u * 40) * .05 : Math.max(.12, 2.62 - (u - .75) * 4.2); this.horn.scale.set(1.7, 1.7, e); this.horn.rotation.x = u > .75 ? Math.min(.9, (u - .75) * 1.8) : 0; return true; }
}
class Crate extends Plop { // one present, one size. The house was not consulted
  constructor(K) { super(K, shapes(K, 'crate', (g, l) => { g.glow(.2).col(0xd8322b).box(0, 2.55, 0, 5.6, 5.1, 5.6, { c: .24 }); if (l < 2) { g.col(0xffe6b8).glow(.24); for (const s of [-1, 1]) for (const q of [-1.72, 1.72]) g.box(q, 2.55, s * 2.80, .42, 4.7, .05, { c: 0 }).box(s * 2.80, 2.55, q, .05, 4.7, .42, { c: 0 }); } g.glow(.34).col(0xffc23a).box(0, 2.57, 0, 1.0, 5.2, 5.72, { c: .05 }).box(0, 2.575, 0, 5.72, 5.21, 1.0, { c: .05 });
    for (const s of [-1, 1]) { g.tube(Array.from({ length: l ? 7 : 12 }, (_, i, n = l ? 6 : 11) => { const a = i / n * Math.PI * 2; return [s * (.95 - Math.cos(a) * .95), 5.45 + Math.sin(a) * .62 + (.95 - Math.cos(a) * .95) * .42, 0]; }), .3, { seg: l ? 4 : 7, cap: false }); g.tube([[s * .2, 5.4, .1], [s * 1.0, 5.55, .7], [s * 1.7, 5.25, 1.3]], .24, { seg: l ? 4 : 6 }); } g.ball(0, 5.55, 0, .52, { seg: l ? 7 : 11, rows: l ? 5 : 7 }); return g; })); }
  show(h, at, D) { super.show(h, at, D); this.sc = clamp(D.w / 5.4, .82, 1); this.node.rotation.y = h.rng.range(-.5, .5); }
}
const KINDS = { crate: Crate, rays: Rays, stuff: Stuff, lights: Lights, tree: Tree, bow: Bow, blowup: Blowup, canes: Canes, coal: Coal, party: Party };
