// Phones: everything a place puts beside the street (and every house that is still asleep) in one draw per material, plus one for the shadow map.
//   crowdFor(ctx, env)        -> the crowd of a place, or null (only env.low places have one)
//   crowd.prepare(kit)        copies every { solid, halo } of a kit into the shared buffers once, behind the loading screen, and empties the originals (raw: true = not a thing for the crowd, 'halo' = its cards are also drawn on their own)
//   crowd.dispose()           gives all of it back
//   crowd.add(geometry, material, matrix, { cast, house: [dressed, windows, shabby], late }) -> handle; crowd.remove(handle); handle.move(matrix)
// Each thing is tested against the view and the distance on its own and picks one of the shapes Builder.finish() wrote (geometry.lod: three distances and one for the shadow map), so a street 200 m deep costs what can be seen of it.
// It is three's BatchedMesh in the renderer's eyes (isBatchedMesh: matrices and ids in two small textures), but it decides itself what is drawn: three's own test does not know that the world bends.
import * as THREE from 'three';
import { BEND, CURVE } from '../../core/bend.js';

// metres from which shape 1, 2 and 3 are good enough (their errors are in kit.js), how far anything is drawn (in fog lengths), and how small a thing may get (metres per metre of radius)
const STEP = [22, 48, 90], FOG = 1.6, TINY = 170, SLAB = 24, LATE = 1.6;
const PACK = { position: [Float32Array, 3], normal: [Int8Array, 4, 127], color: [Uint16Array, 4, 'half'], aUvl: [Float32Array, 3], aGlow: [Uint16Array, 4, 'half'], uv: [Float32Array, 2] };
const half = THREE.DataUtils.toHalfFloat, V = new THREE.Vector3(), PM = new THREE.Matrix4(), F = new THREE.Frustum(), planes = new Float64Array(20);

// the corners and triangles live in the shared buffers now: what is left is a name with a size
const NONE = new Float32Array(0), strip = (g) => { if (!g || g.gone) return; g.gone = true; g.lod = g.whole = g.node = null; for (const k in g.attributes) g.attributes[k].array = NONE; if (g.index) g.index.array = NONE; };
const texture = (n, make) => { const s = Math.max(4, Math.ceil(Math.sqrt(n) / 4) * 4), t = make(s); t.needsUpdate = true; return t; };
const matrices = (n) => texture(n * 4, (s) => new THREE.DataTexture(new Float32Array(s * s * 4), s, s, THREE.RGBAFormat, THREE.FloatType));
const ids = (n) => texture(n, (s) => new THREE.DataTexture(new Uint32Array(s * s), s, s, THREE.RedIntegerFormat, THREE.UnsignedIntType));

class Draw extends THREE.Mesh {
  constructor(geo, mat, cap) { super(geo, mat); this.isBatchedMesh = true; this._colorsTexture = null; this._matricesTexture = matrices(cap); this.frustumCulled = false; this.matrixAutoUpdate = false; this.room(cap * 2); }
  room(n) { this._indirectTexture?.dispose(); this._indirectTexture = ids(n); this._multiDrawStarts = new Int32Array(n); this._multiDrawCounts = new Int32Array(n); this._multiDrawCount = 0; this.n = n; }
  begin() { this._multiDrawCount = 0; }
  put(id, start, count) { const k = this._multiDrawCount; if (k >= this.n) return; this._multiDrawStarts[k] = start * 4; this._multiDrawCounts[k] = count; const a = this._indirectTexture.image.data; if (a[k] !== id) { a[k] = id; this.dirty = true; } this._multiDrawCount = k + 1; }
  end() { if (this.dirty) { this.dirty = false; this._indirectTexture.needsUpdate = true; } }
}

class Batch { // one material
  constructor(crowd, mat, glow) {
    this.crowd = crowd; this.mat = mat; this.glow = glow; this.kinds = new Map(); this.bases = new Map(); this.items = []; this.free = []; this.cap = 512; this.top = 0; this.nv = this.ni = 0; this.vcap = this.icap = 0; this.geo = new THREE.BufferGeometry(); this.geo.boundingSphere = new THREE.Sphere(V.clone(), 1e4);
    this.mesh = new Draw(this.geo, mat, this.cap); this.mesh.name = 'crowd'; this.mesh.receiveShadow = !glow; if (glow) this.mesh.renderOrder = 3; this.mesh.visible = false; this.mesh.onBeforeRender = () => crowd.look(this); this.lists = [[], [], [], []]; this.linked = [];
  }
  grow(nv, ni, from) { // room for more corners and triangles
    if (nv > this.vcap) { const cap = this.vcap = Math.ceil(Math.max(nv, this.vcap * 1.35, 4096)), old = this.geo.attributes, g = this.geo; g.dispose(); for (const k in from) { if (!PACK[k]) continue; const [T, n, s] = PACK[k], a = s === 'half' ? new THREE.Float16BufferAttribute(new Uint16Array(cap * n), n) : new THREE.BufferAttribute(new T(cap * n), n, !!s); if (old[k]) a.array.set(old[k].array); g.setAttribute(k, a); for (const o of this.linked) o.setAttribute(k, a); } }
    if (ni > this.icap) { const cap = this.icap = Math.ceil(Math.max(ni, this.icap * 1.35, 8192)), a = new Uint32Array(cap); if (this.geo.index) a.set(this.geo.index.array); this.geo.dispose(); this.geo.setIndex(new THREE.BufferAttribute(a, 1)); for (const o of this.linked) o.setIndex(this.geo.index); }
  }
  // where the corners of this geometry begin (nice and naughty shapes of a house share theirs)
  base(geo) {
    const node = geo.node, A = geo.attributes, key = A.position; let b = this.bases.get(key); if (b !== undefined) return b; const n = key.count; b = this.nv; this.grow(b + n, this.ni, A); this.nv += n; this.bases.set(key, b);
    for (const k in this.geo.attributes) { const [, m, s] = PACK[k], src = A[k], d = this.geo.attributes[k], o = d.array, sa = src.array, sn = src.itemSize; for (let i = 0, p = b * m; i < n; i++) for (let j = 0; j < m; j++, p++) { const v = j < sn ? sa[i * sn + j] : j === 3 ? (node && k === 'color' && node[i] < 10 ? node[i] / 255 : 1) : 0; o[p] = !s ? v : s === 'half' ? half(v) : Math.round(Math.max(s === 127 ? -1 : 0, Math.min(1, v)) * s); } d.needsUpdate = true; }
    return b;
  }
  kind(geo) {
    let K = this.kinds.get(geo); if (K) return K; if (geo.gone) throw new Error('crowd: ' + geo.name + ' is already packed for another material'); const base = this.base(geo), lod = [geo.index.array, ...(geo.lod || [])], P = geo.attributes.position.array; if (!geo.boundingBox) geo.computeBoundingBox(); const bb = geo.boundingBox, dz = bb.max.z - bb.min.z, dx = bb.max.x - bb.min.x, ax = dz >= dx ? 2 : 0, len = Math.max(dx, dz), n = len > SLAB * 1.3 ? Math.ceil(len / SLAB) : 1, lo = ax ? bb.min.z : bb.min.x;
    const parts = Array.from({ length: n }, () => ({ lv: [], box: new THREE.Box3() })); let total = 0; for (const l of [...lod, ...(geo.whole || [])]) total += l.length; this.grow(this.nv, this.ni + total, geo.attributes); const I = this.geo.index;
    lod.forEach((list, L) => { const bins = n === 1 ? [list] : parts.map(() => []); if (n > 1) for (let i = 0; i < list.length; i += 3) { const c = (P[list[i] * 3 + ax] + P[list[i + 1] * 3 + ax] + P[list[i + 2] * 3 + ax]) / 3; bins[Math.min(n - 1, Math.max(0, (c - lo) / len * n | 0))].push(list[i], list[i + 1], list[i + 2]); }
      bins.forEach((q, i) => { const s = this.ni; for (let j = 0; j < q.length; j++) { I.array[s + j] = q[j] + base; if (!L) parts[i].box.expandByPoint(V.fromArray(P, q[j] * 3)); } this.ni += q.length; parts[i].lv.push([s, q.length]); }); });
    const whole = (geo.whole || []).map((q) => { const s = this.ni; for (let j = 0; j < q.length; j++) I.array[s + j] = q[j] + base; this.ni += q.length; return [s, q.length]; });
    I.needsUpdate = true; K = { whole, parts: parts.filter((p) => p.lv[0][1]).map((p) => { const c = p.box.getCenter(new THREE.Vector3()); return { lv: p.lv, x: c.x, y: c.y, z: c.z, r: p.box.getSize(V).length() / 2 }; }) }; this.kinds.set(geo, K); return K;
  }
  add(geo, m4, o) {
    if (!this.free.length && this.top >= this.cap) { const old = this.mesh._matricesTexture, n = this.cap = this.cap * 2; this.mesh._matricesTexture = matrices(n); this.mesh._matricesTexture.image.data.set(old.image.data); old.dispose(); this.mesh.room(n * 2); if (this.caster) { this.caster._matricesTexture = this.mesh._matricesTexture; this.caster.room(n); } }
    const id = this.free.pop() ?? this.top++, h = { batch: this, geo, id, K: this.kind(geo), cast: !!o.cast, spots: [], house: o.house, t0: o.late ? this.crowd.ctx.time : -1, y: 0, move: (m) => this.place(h, m) }; this.place(h, m4); h.at = this.items.length; this.items.push(h);
    if (o.late) this.crowd.rising.push(h); if (h.cast && !this.caster) this.shadows(); if (!this.mesh.visible) { this.mesh.visible = true; if (this.caster) this.caster.visible = true; } if (!this.mesh.parent) { this.crowd.ctx.scene.add(this.mesh); if (this.caster) this.crowd.ctx.scene.add(this.caster); } return h;
  }
  place(h, m) {
    const a = this.mesh._matricesTexture.image.data, o = h.id * 16, e = m.elements; for (let i = 0; i < 16; i++) a[o + i] = e[i]; if (!this.glow) { const H = h.house; a[o + 3] = H ? Math.round(H[0] * 255) + H[2] * .99 : 255; a[o + 7] = H ? H[1] : 1; a[o + 11] = H ? H[3] : 0; } this.mesh._matricesTexture.needsUpdate = true; h.y = e[13]; // the house numbers travel in the row that is always 0
    const s = Math.hypot(e[0], e[1], e[2]), s2 = Math.max(s, Math.hypot(e[4], e[5], e[6])); h.K.parts.forEach((p, i) => { V.set(p.x, p.y, p.z).applyMatrix4(m); const q = h.spots[i] ||= { p, x: 0, y: 0, z: 0, r: 0 }; q.x = V.x; q.y = V.y; q.z = V.z; q.r = p.r * s2; });
  }
  remove(h) { if (h.at < 0) return; const l = this.items.pop(); if (l !== h) { this.items[h.at] = l; l.at = h.at; } h.at = -1; this.free.push(h.id); if (!this.items.length) { this.mesh.visible = false; if (this.caster) this.caster.visible = false; } }
  shadows() { // exists in the shadow pass only
    const c = this.caster = new Draw(this.geo, this.mat, 4); c._matricesTexture.dispose(); c._matricesTexture = this.mesh._matricesTexture; c.room(this.cap); c.name = 'crowd shadows'; c.castShadow = true; c.visible = this.mesh.visible; c.onBeforeShadow = (r, o, cam, sc) => this.crowd.shade(this, sc); c.onBeforeRender = () => { c._multiDrawCount = 0; }; c.customDepthMaterial = casterDepth(); if (this.mesh.parent) this.crowd.ctx.scene.add(c);
  }
}
// the shadow map asks for plain matrices: take the house numbers out again
let depthM = null; function casterDepth() { if (!depthM) { depthM = new THREE.MeshDepthMaterial(); depthM.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <batching_vertex>', BATCH_VERTEX); }; depthM.customProgramCacheKey = () => 'crowd-depth'; } return depthM; }
export const BATCH_VERTEX = /* glsl */`#include <batching_vertex>
#ifdef USE_BATCHING
  vec4 bHouse = vec4(batchingMatrix[0].w, batchingMatrix[1].w, batchingMatrix[2].w, 0.); batchingMatrix[0].w = batchingMatrix[1].w = batchingMatrix[2].w = 0.;
#endif`;

class Crowd {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; this.batches = new Map(); this.rising = []; this.homes = []; this.raw = []; this.seen = -1; this.stats = { things: 0, shadows: 0 }; }
  of(mat) { let b = this.batches.get(mat); if (!b) this.batches.set(mat, b = new Batch(this, mat, mat === this.env.halo)); return b; }
  prepare(kit, solid = this.env.shared) { const all = []; const go = (o, name = '') => { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) return o.forEach((x, i) => go(x, name + i)); if (o.raw === true) return this.raw.push(o.solid, o.halo); if (o.solid?.isBufferGeometry) o.solid.name ||= name; if (o.solid?.isBufferGeometry) this.of(o.shared || solid).kind(o.solid); if (o.halo?.isBufferGeometry) this.of(this.env.halo).kind(o.halo); all.push(o); }; for (const k in kit) go(kit[k], k);
    for (const o of all) { strip(o.solid); if (o.raw === 'halo') this.raw.push(o.halo); else strip(o.halo); } return kit; }
  dispose() {
    for (const b of this.batches.values()) { for (const m of [b.mesh, b.caster]) if (m) { m.removeFromParent(); m._indirectTexture.dispose(); m._matricesTexture.dispose(); } b.geo.dispose(); for (const g of b.linked) g.dispose(); b.mat.dispose(); }
    for (const g of this.raw) if (g) g.dispose(); this.batches.clear(); this.raw = []; this.homes = []; this.rising = []; if (this.ctx.debug?.crowd === this) this.ctx.debug.crowd = null;
  }
  add(geo, mat, m4, o = {}) { return this.of(mat).add(geo, m4, o); }
  // a house that sleeps: walls, windows and light cards come from the batches, straight from where its group stands. on = false: it is awake and draws itself
  home(node, mat, value) { const H = { node, mat, value, extra: mat.userData.extra, on: true, geo: null, halo: null, a: null, b: null, k: new Float64Array(12) }; this.homes.push(H); return H; }
  leave(H) { this.drop(H); const i = this.homes.indexOf(H); if (i >= 0) this.homes.splice(i, 1); }
  drop(H) { if (H.a) this.remove(H.a); if (H.b) this.remove(H.b); H.a = H.b = null; }
  neighbours() {
    for (const H of this.homes) {
      const g = H.node.parent; if (!H.on || !g || !g.parent || !g.visible) { if (H.a) this.drop(H); continue; } const e = H.node.matrixWorld.elements, k = H.k, v = H.value, x = H.extra ? H.extra.value : 0;
      if (H.a && H.a.geo !== H.geo || H.b && H.b.geo !== H.halo) this.drop(H); if (H.a && k[0] === e[0] && k[1] === e[2] && k[2] === e[5] && k[3] === e[12] && k[4] === e[13] && k[5] === e[14] && k[6] === v.x && k[7] === v.y && k[8] === v.z && k[9] === x) continue;
      k[0] = e[0]; k[1] = e[2]; k[2] = e[5]; k[3] = e[12]; k[4] = e[13]; k[5] = e[14]; k[6] = v.x; k[7] = v.y; k[8] = v.z; k[9] = x; const h = H.house ||= [1, 1, 0, 0]; h[0] = v.x; h[1] = v.y; h[2] = v.z; h[3] = x;
      if (H.a) { H.a.move(H.node.matrixWorld); H.b?.move(H.node.matrixWorld); } else { H.a = this.add(H.geo, this.env.shared, H.node.matrixWorld, { cast: true, house: h }); if (H.halo) H.b = this.add(H.halo, this.env.halo, H.node.matrixWorld); }
    }
  }
  // the same corners as geometries of their own (for a house that is awake), one for each distance: nothing to upload. toShade and fromShade swap in the shape for the shadow map
  own(geo) { const b = this.of(this.env.shared), K = b.kind(geo), lv = K.parts[0].lv, far = lv[lv.length - 1]; return [lv[0], ...K.whole].map(([s, n]) => { const g = new THREE.BufferGeometry(); for (const k in b.geo.attributes) g.setAttribute(k, b.geo.attributes[k]); g.setIndex(b.geo.index); g.setDrawRange(s, n); g.near = [s, n]; g.shade = far; g.boundingSphere = geo.boundingSphere; b.linked.push(g); return g; }); }
  toShade(r, o, cam, sc, g) { g.drawRange.start = g.shade[0]; g.drawRange.count = g.shade[1]; }
  fromShade(r, o, cam, sc, g) { g.drawRange.start = g.near[0]; g.drawRange.count = g.near[1]; }
  remove(h) { if (!h) return; h.batch.remove(h); const i = this.rising.indexOf(h); if (i >= 0) this.rising.splice(i, 1); }
  frame() {
    const { ctx } = this, cam = ctx.camera, n = ctx.renderer.info.render.frame; if (this.seen === n) return; this.seen = n; F.setFromProjectionMatrix(PM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); for (let k = 0, i = 0; k < 6; k++) { if (k === 4) continue; const p = F.planes[k]; planes[i++] = p.normal.x; planes[i++] = p.normal.y; planes[i++] = p.normal.z; planes[i++] = p.constant; }
    const e = cam.matrixWorld.elements; this.x = e[12]; this.y = e[13]; this.z = e[14]; this.far = FOG / Math.max(.004, ctx.scene.fog?.density || .006) * (1 - .1 * (ctx.shed || 0)); // a page that is too slow gives up the smallest and farthest things first
    for (let i = this.rising.length - 1; i >= 0; i--) { const h = this.rising[i], k = Math.min(1, (ctx.time - h.t0) / LATE), m = h.batch.mesh._matricesTexture; m.image.data[h.id * 16 + 13] = h.y - (1 - k) * (1 - k) * 30; m.needsUpdate = true; if (k >= 1) this.rising.splice(i, 1); } // comes up over the horizon instead of popping in
    this.neighbours(); if (this.env.time) this.env.time.value = ctx.time;
  }
  look(b) {
    this.frame(); const { x, y, z, far } = this, L = b.lists; for (const l of L) l.length = 0;
    for (const h of b.items) for (const s of h.spots) {
      const dz = s.z - z, az = Math.abs(dz) - BEND.start, w = az > 0 ? az * az : 0, X = s.x + (dz < 0 ? w * CURVE.c : 0), dx = X - x, Y = s.y - w * BEND.k - dx * dx * BEND.kx, dy = Y - y, d = Math.sqrt(dx * dx + dy * dy + dz * dz) - s.r; if (d > s.r * TINY || d > far && s.r < 7) continue; // big things stand against the sky however far away they are
      const m = -(s.r + 1.5 + Math.max(0, d) * .02); let out = false; for (let k = 0; k < 20; k += 4) if (planes[k] * X + planes[k + 1] * Y + planes[k + 2] * s.z + planes[k + 3] < m) { out = true; break; } if (out) continue;
      const n = s.p.lv.length - 2, l = n > 0 ? Math.min(n, d < STEP[0] ? 0 : d < STEP[1] ? 1 : d < STEP[2] ? 2 : 3) : 0, v = s.p.lv[l]; if (v[1]) L[l].push(h.id, v);
    }
    const M = b.mesh; M.begin(); for (const l of L) for (let i = 0; i < l.length; i += 2) M.put(l[i], l[i + 1][0], l[i + 1][1]); M.end(); this.stats.things = M._multiDrawCount; // near things first: they cover the rest
  }
  shade(b, sc) {
    this.frame(); const C = b.caster, e = PM.multiplyMatrices(sc.projectionMatrix, sc.matrixWorldInverse).elements, sx = Math.hypot(e[0], e[4], e[8]), sy = Math.hypot(e[1], e[5], e[9]); C.begin();
    for (const h of b.items) if (h.cast) for (const s of h.spots) { if (Math.abs(e[0] * s.x + e[4] * s.y + e[8] * s.z + e[12]) > 1 + s.r * sx || Math.abs(e[1] * s.x + e[5] * s.y + e[9] * s.z + e[13]) > 1 + s.r * sy) continue; const v = s.p.lv[s.p.lv.length - 1]; if (v[1]) C.put(h.id, v[0], v[1]); } C.end(); this.stats.shadows = C._multiDrawCount;
  }
}
export function crowdFor(ctx, env) { if (!env.low) return null; if (!env.crowd) { env.crowd = new Crowd(ctx, env); if (ctx.debug) ctx.debug.crowd = env.crowd; } return env.crowd; }
