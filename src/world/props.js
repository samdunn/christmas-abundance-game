// The street dressing: everything between the houses, and how it reacts when Christmas lands next to it.
//   createProps(ctx) -> { dress(chunk), undress(chunk), hitTest(pos, r), smash(prop, kind, vel), update(dt), stats() }
// A place may carry `props: ['car', 'trash', ...]`: only those kinds are put out there. No list = everything, [] or false = nothing. Names:
//   lamp car trash hydrant berm mailbox fence shrub hedge candyCane snowman air deer ornament sled trampoline swing pool fort hoop bath pine bare pole bg stand hill
//   and the groups tree (pine bare), town (bg stand hill), inflatable (air), bush (shrub).
// Triangles: every kind has a full, a light and a far shape, and at most one for phones; see D0, D1, SMALL, MID, BIG below for the distances per ctx.quality.
import * as THREE from 'three';
import { makeRng } from '../core/ctx.js';
import { makeMaterials, makeGlows, makePuffs } from './props/material.js';
import * as G from './props/shapes.js';
import * as D from './props/yard.js';
import { atDetail, lin, mix, clamp01 } from './props/kit.js';
import { BEND, CURVE } from '../core/bend.js';
import { air } from '../core/warm.js';
import { branchOut, branchBack } from '../game/fork.js';

const PI = Math.PI, TAU = PI * 2, hyp = Math.hypot;
const CARC = [0xc22a2a, 0x2f6fb8, 0x2c8a63, 0xe0a52c, 0xe9edf5, 0x5a5f70, 0x7a3f9a, 0x2bb0b8, 0xd96a2a, 0x8c1f35];
const WALLC = [0xb98a72, 0x9fb0c8, 0xd9c7a3, 0xa7b89c, 0xc98f86, 0xe3dfd6, 0x8a97b3, 0xb3a0c0];
const SCARF = [0xd8232a, 0x1f8a52, 0x2f7fe0, 0xf0a52a, 0x8a3fc2, 0x18a7a7], BAUBLE = [0xe01824, 0x1fa05a, 0x2f7fff, 0xffb01e, 0xb23ae0, 0x19c0c0];
const WARM = [1.0, 0.62, 0.24], SNOWC = [0.62, 0.72, 0.98], WATERC = [0.62, 0.86, 1.0];
const crossD = (z) => Math.abs((((z + 60) % 120) + 120) % 120 - 60); // distance from the middle of the nearest cross street (see ground.js)

export async function createProps(ctx) {
  const { U, mat, leaf, depth } = makeMaterials(ctx), glows = makeGlows(ctx, U, 900), puffs = makePuffs(ctx, U, 1000), root = new THREE.Group(); root.name = 'props'; ctx.scene.add(root); root.matrixAutoUpdate = false; root.updateMatrixWorld = () => {}; /* a hundred and fifty batches that all stay at the origin: nothing to work out */
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const quality = () => Math.max(0, Math.min(2, ctx.quality ?? 2)); let q = quality(); const lo = q === 0; // the quality never goes up from 0 while the page lives
  // metres from the camera, per quality: full shape -> light shape -> far shape, and where small / middling / big things stop being drawn at all
  const D0 = [0, 28, 45], D1 = [42, 78, 110], SMALL = [40, 72, 106], MID = [100, 165, 235], BIG = [190, 245, 300], CASTR = [34, 48, 60];

  // ------------------------------------------------ batches: one InstancedMesh per shape and level. Only what the camera can see is ever in them.
  const batches = [], items = [], kinds = {};
  const shell = (g) => { const s = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'aCol', 'aFx', 'aVar']) s.setAttribute(k, g.attributes[k]); s.setIndex(g.index); s.boundingSphere = g.boundingSphere; return s; };
  const upload = (a, lo, hi, n) => { const r = a.rng; let s = lo * n, e = (hi + 1) * n; if (a.updateRanges.length) { s = Math.min(s, r.start); e = Math.max(e, r.start + r.count); } else a.updateRanges.push(r); r.start = s; r.count = e - s; a.needsUpdate = true; };
  class Batch {
    constructor(name, geo, cap, { leafy = false, recv = true, cast = false } = {}) {
      this.name = name; this.geo = shell(geo); this.own = []; this.cast = cast; this.key = cast ? 'cs' : 'slot'; this.tris = geo.index.count / 3; this.lo = 1e9; this.hi = -1; this.bits = 0; this.alloc(cap);
      const m = this.mesh = new THREE.InstancedMesh(this.geo, leafy ? leaf : mat, 1); m.instanceMatrix = this.M; m.count = 0; m.visible = false; m.frustumCulled = false; m.receiveShadow = recv && !cast; m.castShadow = cast; m.name = 'props:' + name; m.matrixAutoUpdate = false;
      // casters are light shapes that exist in the shadow pass only
      if (cast) { m.customDepthMaterial = depth; m.onBeforeShadow = () => { m.count = this.own.length; }; m.onBeforeRender = () => { m.count = 0; }; } batches.push(this); root.add(m);
    }
    alloc(cap) { const f = (n, old) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n); a.setUsage(THREE.DynamicDrawUsage); a.rng = { start: 0, count: 0 }; if (old) a.array.set(old.array); return a; }; this.cap = cap; this.M = f(16, this.M); this.A = f(4, this.A); this.B = f(4, this.B); this.C = f(4, this.C); this.geo.setAttribute('iA', this.A); this.geo.setAttribute('iB', this.B); this.geo.setAttribute('iC', this.C); if (this.mesh) this.mesh.instanceMatrix = this.M; }
    mark(s, bits) { if (s < this.lo) this.lo = s; if (s > this.hi) this.hi = s; this.bits |= bits; }
    matrix(i, s) { const u = this.cast ? i.K.cmul : i.K.mul[i.L]; _m.compose(_p.set(i.x, i.y, i.z), i.q, u ? _s.set(i.sx * u[0], i.sy * u[1], i.sz * u[2]) : _s.set(i.sx, i.sy, i.sz)); _m.toArray(this.M.array, s * 16); this.mark(s, 1); }
    state(i, s) { const o = s * 4, a = this.A.array, c = this.C.array; a[o] = i.bx; a[o + 1] = i.bz; a[o + 2] = i.power; a[o + 3] = i.coat; c[o] = i.load; c[o + 1] = i.v; c[o + 2] = i.ex; c[o + 3] = i.alarm; this.mark(s, 2); }
    tone(i, s) { const o = s * 4, b = this.B.array; b[o] = i.t[0]; b[o + 1] = i.t[1]; b[o + 2] = i.t[2]; b[o + 3] = i.ph; this.mark(s, 4); }
    take(i) { if (this.own.length >= this.cap) this.alloc(Math.ceil(this.cap * 1.6)); const s = i[this.key] = this.own.length; this.own.push(i); this.matrix(i, s); this.state(i, s); this.tone(i, s); this.mesh.visible = true; if (!this.cast) this.mesh.count = s + 1; }
    drop(i) { const s = i[this.key], l = this.own.pop(), e = this.own.length; if (l !== i) { this.own[s] = l; l[this.key] = s; this.M.array.copyWithin(s * 16, e * 16, e * 16 + 16); this.A.array.copyWithin(s * 4, e * 4, e * 4 + 4); this.B.array.copyWithin(s * 4, e * 4, e * 4 + 4); this.C.array.copyWithin(s * 4, e * 4, e * 4 + 4); this.mark(s, 7); } i[this.key] = -1; if (!this.cast) this.mesh.count = e; this.mesh.visible = e > 0; }
    flush() { const lo = this.lo, hi = Math.min(this.hi, this.own.length - 1), b = this.bits; if (hi >= lo) { if (b & 1) upload(this.M, lo, hi, 16); if (b & 2) { upload(this.A, lo, hi, 4); upload(this.C, lo, hi, 4); } if (b & 4) upload(this.B, lo, hi, 4); } this.lo = 1e9; this.hi = -1; this.bits = 0; }
  }
  // a kind of thing: three levels (null = not drawn there), a shadow caster, and how far it is worth drawing
  // phones (quality 0) use slot 3 of lv instead: one cheap shape, shared between kinds to save draw calls; nothing there = not drawn on phones, and then nothing is built either (near0 = the light shape as well, close by)
  const NOMUL = [null, null, null, null];
  const DOT = { boundingSphere: new THREE.Sphere() }, like = (g, u) => { const b = g.boundingSphere, c = b.center; return u ? { boundingSphere: { radius: b.radius * Math.max(...u), center: { x: c.x * u[0], y: c.y * u[1], z: c.z * u[2] } } } : g; };
  function define(name, g, lv, o = {}) { const b = (g || DOT).boundingSphere, c = b.center; return (kinds[name] = { name, hh: c.y, R: b.radius + hyp(c.x, c.z), reach: o.reach || MID, lv, mul: o.mul || NOMUL, cast: o.cast || null, cmul: o.cmul || null, near0: o.near0 || 0 }); }
  function kind(name, make, { cap = [16, 32, 40], k = 0.5, min = 0.16, light, far, reach, cast = false, recv = true, castCap = 32, phone = false, near0 = 0 } = {}) {
    if (lo) { const l = !phone && !near0 ? null : light ? light() : atDetail(k, min, make), B = l && new Batch(name + '~', l, cap[1], { recv }); return define(name, l, [null, B, null, phone ? B : null], { reach, near0 }); }
    const g = make(), l = light ? light() : atDetail(k, min, make), f = typeof far === 'function' ? far() : null, B1 = new Batch(name + '~', l, cap[1], { recv });
    return define(name, g, [new Batch(name, g, cap[0], { recv }), B1, f ? new Batch(name + '.', f, cap[2], { recv }) : far === 'light' ? B1 : null, phone ? B1 : null], { reach, near0, cast: cast ? new Batch(name + '*', l, castCap, { cast: true }) : null });
  }

  // ------------------------------------------------ who is drawn, and how finely
  const planes = new Float64Array(20), _f = new THREE.Frustum(), _pm = new THREE.Matrix4(), _fw = new THREE.Vector3(), seen = { x: 1e9, y: 0, z: 0, fx: 0, fy: 0, fz: 0, q: -1 }; let cx = 0, cy = 0, cz = 0, fogR = 300, near = 1, ready = false, scan = 0; // near: a page that is too slow (ctx.shed) stops drawing small and middling things sooner
  function look() {
    const cam = ctx.camera; cam.updateMatrixWorld(); _f.setFromProjectionMatrix(_pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); for (let k = 0, n = 0; k < 6; k++) { if (k === 4) continue; const p = _f.planes[k]; planes[n++] = p.normal.x; planes[n++] = p.normal.y; planes[n++] = p.normal.z; planes[n++] = p.constant; }
    const e = cam.matrixWorld.elements; cx = e[12]; cy = e[13]; cz = e[14]; const fd = ctx.scene.fog?.density; fogR = fd > 0 ? [1.35, 1.55, 1.75][q] / fd : 1e9; near = 1 - .1 * (ctx.shed || 0); _fw.set(-e[8], -e[9], -e[10]).normalize();
  }
  function level(i) {
    if (i.gone) return -1; const K = i.K, dz = i.z - cz, az = Math.abs(dz) - BEND.start, X = i.x + (dz < 0 && az > 0 ? az * az * CURVE.c : 0), dx = X - cx, s = Math.max(i.sx, i.sy, i.sz), r = K.R * s, y = i.y + K.hh * i.sy - (az > 0 ? az * az * BEND.k : 0) - dx * dx * BEND.kx, dy = y - cy, d = Math.sqrt(dx * dx + dy * dy + dz * dz), L = i.L;
    if (d - r > Math.min(fogR, K.reach[q] > 110 ? K.reach[q] : K.reach[q] * near) + (L >= 0 ? 3 : 0)) return -1; const m = -(r + 3 + d * 0.05); for (let k = 0; k < 20; k += 4) if (planes[k] * X + planes[k + 1] * y + planes[k + 2] * i.z + planes[k + 3] < m) return -1;
    if (q === 0) { const p = K.near0 && d < 40 + (L === 1 ? 3 : 0) ? 1 : 3; return K.lv[p] ? p : -1; }
    let l = d < D0[q] + (L === 0 ? 3 : 0) ? 0 : d < D1[q] + (L === 0 || L === 1 ? 4 : 0) ? 1 : 2; if (l === 0 && !K.lv[0]) l = 1; return K.lv[l] ? l : -1;
  }
  function refresh(i) {
    const l = level(i), K = i.K; if (l !== i.L) { if (i.slot >= 0) K.lv[i.L].drop(i); i.L = l; if (l >= 0) K.lv[l].take(i); }
    if (K.cast) { const dz = cz - i.z, c = !i.gone && (q > 0 || K.near0 === 2) && dz < CASTR[q] && dz > -14 && Math.abs(i.x - cx) < 46; if (c !== i.cs >= 0) c ? K.cast.take(i) : K.cast.drop(i); }
  }
  function put(i) { if (i.slot >= 0) { const b = i.K.lv[i.L]; b.matrix(i, i.slot); b.state(i, i.slot); } if (i.cs >= 0) { i.K.cast.matrix(i, i.cs); i.K.cast.state(i, i.cs); } }
  function state(i) { if (i.slot >= 0) i.K.lv[i.L].state(i, i.slot); if (i.cs >= 0) i.K.cast.state(i, i.cs); }
  const WHITE = [1, 1, 1];
  function inst(name, x, y, z, ry = 0, s = 1, o = {}) { const i = { K: kinds[name], L: -1, slot: -1, cs: -1, ix: items.length, gone: false, x, y, z, q: new THREE.Quaternion().setFromAxisAngle(Y, ry), ry, sx: s, sy: s, sz: s, bx: 0, bz: 0, power: 0, coat: 0, load: 1, v: 0, ex: 0, alarm: 0, t: WHITE, ph: Math.abs(x * 0.37 + z * 0.61) % 1, body: null, settled: false, ...o }; items.push(i); if (ready) refresh(i); return i; }
  const free = (i) => { if (i.ix < 0) return; i.gone = true; refresh(i); const l = items.pop(); if (l !== i) { items[i.ix] = l; l.ix = i.ix; } i.ix = -1; };
  const hide = (i) => { i.body = null; i.gone = true; refresh(i); };

  // ------------------------------------------------ shapes
  const PINES = [
    { h: 7.2, rad: 1.85, tiers: 9, per: 10, droop: 0.42, seed: 11, m: 0, mx: 1, my: 1 }, { h: 5.2, rad: 1.95, tiers: 7, per: 10, droop: 0.34, seed: 12, th: 0.20, m: 1, mx: 1, my: 1 },
    { h: 3.0, rad: 1.15, tiers: 6, per: 8, droop: 0.32, seed: 13, th: 0.20, m: 1, mx: 0.59, my: 0.577 }, { h: 9.4, rad: 2.0, tiers: 11, per: 10, droop: 0.55, seed: 14, lean: 0.03, m: 0, mx: 1.08, my: 1.306 }];
  let t0 = performance.now(); const rest = async () => { if (performance.now() - t0 > 8) { await air(); t0 = performance.now(); } }; // the page breathes between two shapes
  const PM = [0, 1].map((m) => G.pineMid({ seed: PINES[m].seed, h: PINES[m].h, rad: PINES[m].rad, tiers: 5, seg: 7 })), PB = PM.map((g, m) => new Batch('pine~' + m, g, 48)), PF = new Batch('pine.', G.pineFar(PINES[0]), 120), PC = new Batch('pine*', G.pineMid({ seed: 11, h: 7.2, rad: 1.85, tiers: 4, seg: 6 }), 64, { cast: true });
  for (const [i, o] of PINES.entries()) { await rest(); const g = lo ? like(PM[o.m], [o.mx, o.my, o.mx]) : G.pine(o), u = o.mx === 1 ? null : [o.mx, o.my, o.mx], w = PINES[o.m], f = [w.rad * o.mx / 1.85, w.h * o.my / 7.2, w.rad * o.mx / 1.85]; define('pine' + i, g, [lo ? null : new Batch('pine' + i, g, 12, { leafy: true }), PB[o.m], PF, PF], { reach: BIG, mul: [null, u, f, f], cast: PC, cmul: f, near0: 2 }); }
  const STR = [40, 150, 235]; for (const [m, [n, w]] of [[84, {}], [72, { warm: true }]].entries()) { await rest(); const o = { ...PINES[m], n, ...w }; kind('lights' + m, () => G.pineLights(o), { near0: 1, recv: false, reach: STR, light: () => atDetail(0.5, 0, () => G.pineLights({ ...o, every: 3, size: 0.10 })), far: () => atDetail(0.5, 0, () => G.pineLights({ ...o, every: 7, size: 0.16, star: false })) }); }
  const same = (name, near, far, cap, reach, phone) => { if (lo) { const g = (far || near)(), F = phone || new Batch(name + '.', g, cap * 2); return define(name, g, [null, null, F, F], { reach }); } const a = near(), B = new Batch(name + '~', a, cap), F = far ? new Batch(name + '.', far(), cap * 2) : B; return define(name, a, [B, B, F, phone || F], { reach }); };
  same('stand', () => G.pineStand({ seed: 9, n: 4, spread: 4.2 }), () => G.pineStand({ seed: 9, n: 4, spread: 4.2, far: true }), 90, BIG); for (const k of [0, 1, 2]) { await rest(); same('bg' + k, () => G.bgHouse(k), () => G.bgHouse(k, 1), 24, BIG, k && kinds.bg0.lv[2]); } const hillGeo = G.hill(3); same('hill', () => hillGeo, null, 16, [400, 400, 400]); await rest();
  const bf = atDetail(0.5, 0.5, () => G.bareTree({ seed: 5, h: 7.4, detail: 1 })), BF = new Batch('bare.', bf, 60); for (const [n, o, u] of [['bare0', { seed: 5, h: 7.4 }, null], ['bare1', { seed: 23, h: 5.6, spread: 1.15 }, [0.87, 0.757, 0.87]]]) { await rest(); if (lo) { define(n, like(bf, u), [null, null, null, BF], { reach: BIG, mul: [null, null, u, u] }); continue; } const K = kind(n, () => G.bareTree(o), { reach: BIG, cast: true, light: () => atDetail(0.5, 0.2, () => G.bareTree({ ...o, detail: 2 })) }); K.lv[2] = K.lv[3] = BF; K.mul = [null, null, u, u]; }
  kind('shrub', () => G.shrub({ seed: 4 }), { phone: true, cap: [32, 64, 90], cast: true, castCap: 60, far: () => atDetail(0.3, 1.3, () => G.shrub({ seed: 4 })) }); kind('shrubL', () => G.shrubLights({}), { cap: [20, 40, 4], recv: false, reach: [40, 90, 125], light: () => atDetail(0.5, 0, () => G.shrubLights({ every: 3, size: 0.078 })), far: 'light', near0: 1 }); await rest();
  kind('hedge', G.hedge, { cast: true, far: () => atDetail(0.2, 0, G.hedge) }); kind('lamp', G.lamp, { phone: true, cast: true, k: 0.6, min: 0.2, far: G.lampFar }); kind('mailbox', G.mailbox, { reach: SMALL, cast: true, min: 0.18 }); kind('hydrant', G.hydrant, { reach: SMALL });
  await rest(); kind('fence', () => G.fence(), { cap: [48, 90, 90], cast: true, castCap: 80, light: () => G.fence(1), far: () => G.fence(2), near0: 1 }); kinds.fence.lv[3] = kinds.fence.lv[2] || new Batch('fence.', G.fence(2), 90); kind('trash', G.trashCan, { reach: SMALL, cast: true }); kind('trashLid', G.trashLid, { reach: SMALL });
  await rest(); const lb = atDetail(0.55, 0.18, G.snowBody), lh = atDetail(0.55, 0.12, G.snowHead); await rest();
  if (lo) for (const [n, l] of [['sBody', lb], ['sHead', lh]]) { const g = l.only(1), B = new Batch(n + '~1', g, 12); for (const v of [1, 2, 3, 4]) define(n + v, g, [null, null, null, B]); }
  else { const sb = G.snowBody(), sh = G.snowHead(), fb = new Batch('sBody.', atDetail(0.3, 0.6, G.snowBody).only(1), 40), fh = new Batch('sHead.', atDetail(0.3, 0.4, G.snowHead).only(1), 40), cb = new Batch('sBody*', lb.only(1), 24, { cast: true }), ch = new Batch('sHead*', lh.only(1), 24, { cast: true });
    for (const v of [1, 2, 3, 4]) { const a = sb.only(v), b = sh.only(v); define('sBody' + v, a, [new Batch('sBody' + v, a, 8), new Batch('sBody~' + v, lb.only(v), 12), fb], { cast: cb }); define('sHead' + v, b, [new Batch('sHead' + v, b, 8), new Batch('sHead~' + v, lh.only(v), 12), fh], { cast: ch }); }
    for (const v of [1, 2, 3, 4]) { kinds['sBody' + v].lv[3] = kinds.sBody1.lv[1]; kinds['sHead' + v].lv[3] = kinds.sHead1.lv[1]; } }
  await rest(); kind('sHat', () => G.snowHat().build(), { far: 'light', phone: true }); kind('ball', D.ball, { far: 'light', cast: true, phone: true });
  await rest(); const wg = lo && atDetail(0.5, 0.3, () => G.car('wagon')), CF = lo ? new Batch('car_wagon~', wg, 14) : new Batch('car.', G.carFar(), 40); for (const [c, u] of [['hatch', [1, 1, 1]], ['wagon', [1.03, 1.02, 1.27]], ['pickup', [1.1, 1.17, 1.38]], ['van', [1.07, 1.23, 1.24]]]) { await rest(); const w = [u[0] / 1.03, u[1] / 1.02, u[2] / 1.27]; if (lo) { define('car_' + c, like(wg, w), [null, null, null, CF], { mul: [null, null, null, w] }); continue; } const K = kind('car_' + c, () => G.car(c), { cap: [10, 14, 0], cast: true, castCap: 14, min: 0.3 }); K.lv[2] = CF; K.mul = [null, null, u, w]; } if (!lo) for (const c of ['hatch', 'wagon', 'pickup', 'van']) kinds['car_' + c].lv[3] = kinds.car_wagon.lv[1]; await rest(); kind('loot', G.carLoot, { reach: SMALL, phone: true });
  await rest(); kind('pole', G.pole, { cast: true, min: 0.3, far: () => atDetail(0.3, 1.1, G.pole), reach: MID }); kind('wires', () => G.wires(), { recv: false, light: () => G.wires(7), far: () => G.wires(4), reach: [55, 110, 160] }); kind('berm', () => D.berm(1), { phone: true, cap: [30, 40, 50], light: () => D.berm(1, 7, 3), far: () => D.berm(1, 4, 2) });
  for (const k of ['trampoline', 'swingSet', 'fort', 'hoop', 'airSnowman', 'airPenguin', 'airArch']) { await rest(); kind(k, D[k], { phone: k.startsWith('air'), cap: [6, 10, 14], cast: true, castCap: 10, min: 0.2, far: () => atDetail(0.3, 0.7, D[k]) }); } kind('pool', D.pool, { cap: [6, 10, 14], min: 0.25, far: () => atDetail(0.3, 0.9, D.pool) });
  for (const k of ['sled', 'birdBath', 'candyCane', 'deer', 'ornament']) { await rest(); kind(k, D[k], { cap: [12, 24, 0], reach: SMALL, cast: k === 'deer' || k === 'ornament', min: k === 'deer' ? 0.05 : 0.14 }); } kind('cardinal', D.cardinal, { reach: SMALL, min: 0.05 }); kind('iceSplash', D.iceSplash, { reach: SMALL, min: 0.05 });

  // ------------------------------------------------ live state
  const chunks = new Map(), awake = [], bodies = [], waves = [], list = [], recs = [], jobs = []; let puffBudget = 0, frame = 0, gifts = 0, rangAt = -9;
  const wake = (p) => { if (!p.awake) { p.awake = true; awake.push(p); } };
  const sfx = (n, p, power = 1, pitch = 1) => { try { ctx.audio?.sfx?.(n, { pos: new THREE.Vector3(p.x, p.y || 1, p.z), power, pitch }); } catch { /* sound is optional */ } };
  const fx = (n, ...a) => { try { return ctx.fx?.[n]?.(...a); } catch { return null; } };
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

  // ------------------------------------------------ dressing a chunk
  const ALIAS = { tree: ['pine', 'bare'], town: ['bg', 'stand', 'hill'], inflatable: ['air'], swing: ['swingSet'], bath: ['birdBath'], bush: ['shrub'] };
  const allowed = (l) => { if (l === undefined || l === null || l === true) return null; const s = new Set(); if (Array.isArray(l)) for (const n of l) { s.add(n); for (const a of ALIAS[n] || []) s.add(a); } return s; };
  function dress(chunk) {
    if (!chunk || chunks.has(chunk.id)) return; const rng = chunk.rng?.fork ? chunk.rng.fork() : makeRng((chunk.id || 0) * 977 + 5), rec = { chunk, props: [], extra: [], occ: [], gl: [], job: null }, only = allowed(chunk.place?.props); chunks.set(chunk.id, rec); recs.push(rec); if (only && !only.size) return;
    // what is already close is put out at once; the block on the horizon a few pieces per frame
    rec.job = dressing(rec, rng, (n) => !only || only.has(n)); if ((ctx.run?.sleigh?.pos?.z ?? ctx.camera.position.z) - chunk.z0 < 150) { while (!rec.job.next().done); rec.job = null; } else jobs.push(rec);
  }
  function* dressing(rec, rng, has) {
    const chunk = rec.chunk, { z0, z1 } = chunk;
    const own = chunk.lots || [], lots = [...own]; for (const r2 of chunks.values()) if (r2 !== rec && r2.chunk.lots && Math.abs(r2.chunk.z1 - z0) < 1) lots.push(...r2.chunk.lots);
    const frames = lots.filter((l) => l.house).map((l) => { const a = l.house.group?.rotation?.y ?? -l.side * PI / 2; return { l, c: Math.cos(a), s: Math.sin(a), x: l.x, z: l.z, a }; });
    const toW = (f, lx, lz) => [f.x + lx * f.c + lz * f.s, f.z - lx * f.s + lz * f.c];
    // m keeps clear of walls; tall things also stay out of the walk from the front door to the street
    const clearOf = (x, z, m) => { for (const f of frames) { const dx = x - f.x, dz = z - f.z, lx = dx * f.c - dz * f.s, lz = dx * f.s + dz * f.c; if (Math.abs(lx) < 5.6 + m && Math.abs(lz) < 5.2 + m) return false; if (m > 0.3 && Math.abs(lx) < 1.7 + m * 0.5 && lz > 0 && lz < 11.5) return false; } return true; };
    const occ = (x, z, r) => { for (const o of rec.occ) if ((o[0] - x) ** 2 + (o[1] - z) ** 2 < (o[2] + r) ** 2) return true; return false; };
    const front = chunk.part === 'finale' && chunk.half ? z0 - 47 : 1e9; /* the big house stands across the street there */ const open = (z, m = 0) => crossD(z) > 4.4 + m && Math.abs(z - front) > 11 + m, ok = (x, z, r) => open(z, r * 0.6) && clearOf(x, z, r) && !occ(x, z, r), claim = (x, z, r) => rec.occ.push([x, z, r]);
    const add = (p) => { p.rec = rec; rec.props.push(p); list.push(p); return p; }, jit = (a) => rng.range(-a, a);
    const tint = (hex, a = 0.1) => { const c = lin(hex), k = 1 + jit(a); return [c[0] * k * (1 + jit(a * 0.5)), c[1] * k, c[2] * k * (1 + jit(a * 0.5))]; };

    function tree(x, z, k, s, lit) {
      if (!has('pine')) return null; const o = PINES[k], ry = rng() * TAU, t = [0.86 + rng() * 0.3, 0.92 + rng() * 0.22, 0.85 + rng() * 0.35], sy = s * rng.range(0.93, 1.1), load = rng.range(0.70, 1);
      const p = add({ kind: 'pine', what: 'tree', x, y: 0, z, h: o.h * s, r: o.rad * s * 0.8, parts: [inst('pine' + k, x, 0, z, ry, s, { sy, t, ph: rng(), load })], k, s, s2: sy, soft: 1 }); if (lit) light(p); claim(x, z, o.rad * s * 0.62); return p;
    }
    const bare = (x, z, s) => { if (!has('bare')) return null; const i = inst('bare' + (rng() < 0.5 ? 0 : 1), x, 0, z, rng() * TAU, s, { t: [1 + jit(.2), 1 + jit(.2), 1 + jit(.2)], ph: rng() }); claim(x, z, 1); return add({ kind: 'bare', what: 'tree', x, y: 0, z, h: 7 * s, r: 1.5 * s, parts: [i], soft: 1.2 }); };
    const shrub = (x, z, s, lit) => { if (!has('shrub')) return null; const i = inst('shrub', x, 0, z, rng() * TAU, s, { sy: s * rng.range(0.85, 1.12), t: [0.9 + rng() * .3, 0.9 + rng() * .25, 0.9 + rng() * .3], ph: rng(), load: rng.range(0.7, 1) }), p = add({ kind: 'shrub', what: 'bush', x, y: 0, z, h: 1.5 * s, r: 0.95 * s, s, parts: [i], soft: 0.6 }); if (lit) light(p); claim(x, z, 0.8 * s); return p; };
    const lamp = (x, z, v) => { if (!has('lamp')) return null; const i = inst('lamp', x, 0, z, (x > 0 ? -PI / 2 : PI / 2) + jit(0.3), 1, { v, power: 1, ph: rng() }); claim(x, z, 0.5); return add({ kind: 'lamp', what: 'lamp', x, y: 0, z, h: 4.5, r: 0.45, parts: [i], soft: 1.3, gl: [glows.add(x, 3.8, z, 2.7, WARM, 0.85), glows.add(x, 0.10, z, 5.6, WARM, ctx.ground ? 0.20 : 0.42, 1)] }); };
    const CT = ['hatch', 'wagon', 'pickup', 'van'], CR = { hatch: 1.9, wagon: 2.3, pickup: 2.5, van: 2.3 }, CH = { hatch: 1.6, wagon: 1.65, pickup: 1.9, van: 2.0 };
    const car = (x, z, ry) => { if (!has('car')) return null; const c = rng.pick(CT), v = rng() < 0.30 ? (c === 'pickup' ? 1 : rng() < 0.5 ? 1 : 2) : 0, a = ry + jit(0.06), i = inst('car_' + c, x, 0, z, a, rng.range(0.96, 1.06), { t: tint(rng.pick(CARC), 0.12), v, ph: rng() }); for (const k of [-1.7, 0, 1.7]) claim(x + Math.sin(a) * k, z + Math.cos(a) * k, 1.1); return add({ kind: 'car', what: 'car', type: c, x, y: 0, z, h: CH[c], r: CR[c] * 0.8, parts: [i] }); };
    const snowman = (x, z, ry, v = rng.int(1, 4)) => { if (!has('snowman')) return null; const s = rng.range(0.92, 1.18), t = tint(rng.pick(SCARF), 0.1), c = Math.cos(ry), sn = Math.sin(ry), hy = [0, 1.92, 1.86, 1.92, 1.74][v] * s, ox = v === 4 ? 0.22 * s : 0, ph = rng(), hx = x + ox * c, hz = z - ox * sn;
      const b = inst('sBody' + v, x, 0, z, ry, s, { t, ph }), hd = inst('sHead' + v, hx, hy, hz, ry, s, { t, ph }), parts = [b, hd]; let ht = null; if (v !== 2) { ht = inst('sHat', hx, hy + (v === 1 ? 0.27 : v === 3 ? 0.10 : 0.22) * s, hz, ry, s, { t, ph, v }); if (v !== 3) { ht.q.multiply(_q2.setFromEuler(v === 4 ? _e.set(0.1, 0, -0.32) : _e.set(0, 0, 0.14))); put(ht); } parts.push(ht); }
      claim(x, z, 0.8); return add({ kind: 'snowman', what: 'snowman', x, y: 0, z, h: 2.4 * s, r: 0.8 * s, s, v, parts, body: b, head: hd, hat: ht, soft: 0.5 }); };
    const one = (name, x, z, ry, s, o, p) => { if (!has(name.startsWith('air') ? 'air' : name)) return null; const q = add({ kind: name, what: name, x, y: 0, z, h: 1, r: 0.5, s, parts: [inst(name, x, 0, z, ry, s, { ph: rng(), ...o })], ...p }); claim(x, z, q.r); return q; };
    const air = (name, x, z, ry) => { const h = name === 'airArch' ? 3.4 : name === 'airPenguin' ? 3.7 : 4.2, s = rng.range(0.82, 1.0), p = one(name, x, z, ry, s, { power: 1 }, { kind: 'air', what: 'inflatable', h: h * s, r: name === 'airArch' ? 1.9 * s : 1.1 * s, soft: 2.3 }); if (p) p.gl = [glows.add(x, h * 0.48 * s, z, h * 0.85 * s, [0.62, 0.74, 1.0], 0.12)]; return p; };
    const bath = (x, z) => { const p = one('birdBath', x, z, 0, 1, {}, { what: 'bird bath', h: 1.1, r: 0.5 }); if (!p) return p; p.bird = inst('cardinal', x + 0.30, 1.13, z + 0.1, rng() * TAU, 1.25); p.parts.push(p.bird); return p; };
    const fenceSeg = (x, z, ry, t, wob = 0, lit = 0) => { if (!has('fence')) return null; const i = inst('fence', x, 0, z, ry + jit(0.02 + wob), 1, { t, ph: rng(), power: lit }); if (wob) { i.q.multiply(_q2.setFromEuler(_e.set(jit(0.16), 0, jit(0.03)))); put(i); } return add({ kind: 'fence', what: 'fence', x, y: 0, z, h: 1, r: 1.1, parts: [i], soft: 0.4 }); };
    const toys = { trampoline: (x, z, a) => one('trampoline', x, z, a, 1, { t: tint(rng.pick([0xffffff, 0xff8a8a, 0x9dffb0]), 0.05) }, { h: 1.1, r: 1.8 }), swing: (x, z, a) => one('swingSet', x, z, a, 1, {}, { what: 'swing set', h: 2.4, r: 1.7 }), pool: (x, z, a) => one('pool', x, z, a, 1, {}, { what: 'paddling pool', h: 0.5, r: 1.4 }), fort: (x, z, a) => one('fort', x, z, a, 1, {}, { what: 'snow fort', h: 1.5, r: 2.1 }), hoop: (x, z, a) => one('hoop', x, z, a, 1, {}, { what: 'basketball hoop', h: 3.7, r: 0.8, soft: 0.9 }), sled: (x, z, a) => { const p = one('sled', x, z, a, 1.05, { y: 0.13 }, { h: 0.4, r: 0.6 }); return p; }, bath,
      ornament: (x, z) => { const s = rng.range(0.7, 1.15); return one('ornament', x, z, rng() * TAU, s, { y: 0.60 * s, t: tint(rng.pick(BAUBLE), 0.06), power: 1 }, { h: 1.4 * s, r: 0.65 * s }); }, deer: (x, z, a) => { const p = one('deer', x, z, a, rng.range(0.95, 1.1), { v: rng.int(1, 2), power: 1 }, { h: 2.2, r: 0.8, soft: 0.7 }); if (p) p.gl = [glows.add(x, 1.1, z, 2.1, [1, .74, .42], 0.14)]; return p; } };

    // the street splits around a little wood, then only trees until the houses of the street he picked. Either branch may be the one, so both stay clear
    if (chunk.fork) {
      const fz = chunk.fork.z, clear = (x, z, m) => { const q = fz - z, a = Math.abs(x); return q < 0 ? a > 6 + m : Math.abs(a - branchOut(q)) > 6 + m && Math.abs(a - branchBack(q)) > 6 + m; };
      if (chunk.part === 'split') {
        snowman(0, fz - 25, 0, 1); for (const [x, q, k, s] of [[0, 31, 0, 1.12], [-3.1, 36, 1, 1.05], [3.2, 37, 2, 1.1], [0.4, 42, 0, 1.2], [-2.4, 47, 2, 1], [2.6, 46, 1, .9]]) { tree(x, fz - q, k, s, true); yield; }
        for (const sd of [-1, 1]) for (let q = 3; q < 40; q += 4.6) { const x = sd * (branchOut(q) + 6.1); one('candyCane', x, fz - q, sd > 0 ? 0 : PI, 1.15, { power: 1 }, { what: 'candy cane', h: 1.8, r: 0.3, soft: 1.3 }); }
      }
      yield; for (const sd of [-1, 1]) for (let z = z0 - 1; z > z1; z -= 3.6) for (const [xa, xb, pr] of [[9, 20, .55], [20, 32, .8], [32, 46, .95], [44, 58, .9]]) {
        if (xa === 9) yield; if (rng() > pr) continue; const x = sd * rng.range(xa, xb), zz = z + jit(1.8), k = xa > 25 ? rng.pick([0, 0, 3, 1]) : rng.pick([0, 1, 2, 2]), s = rng.range(0.8, 1.2); if (!clear(x, zz, PINES[k].rad * s * .8) || !ok(x, zz, PINES[k].rad * s * 0.5)) continue; if (rng() < .1) bare(x, zz, 1); else tree(x, zz, k, s, rng() < .16);
      }
      yield* background(rec, rng, z0, z1, tint, has); return;
    }

    // kerbs: lamps stand where the ground paints their light, then cars, bins, hydrants and the ploughed-up snow
    if (has('lamp')) for (const sd of [-1, 1]) for (let k = Math.ceil((z1 + 0.01) / 24) - 1; k <= Math.ceil(z0 / 24) + 1; k++) { let z = k * 24 + (sd < 0 ? 12 : 0); if (z > z0 || z <= z1) continue; if (!open(z, 0.6)) z += 5.4; lamp(sd * 6.2, z, rng() < 0.45 ? 1 : 0); }
    if (has('car')) for (const sd of [-1, 1]) for (let z = z0 - rng.range(2, 9); z > z1; z -= rng.range(9, 19)) if (rng() < 0.62 && open(z, 3.4) && !occ(sd * 5.5, z, 2.2)) car(sd * 5.5, z, sd > 0 ? PI : 0);
    yield; if (has('trash') || has('hydrant')) for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) {
      const z = z0 - rng.range(1, 21) - 22 * i, x = sd * rng.range(7.0, 7.4);
      if (rng() < 0.5 && has('trash') && ok(x, z, 0.4)) { const v = rng() < 0.5 ? 1 : 2, ry = rng() * TAU, t = tint(rng.pick([0x2f6b4a, 0x2f5f9a, 0x4a4f5e]), 0.1), a = inst('trash', x, 0, z, ry, 1, { v, t }), b = inst('trashLid', x, v === 1 ? 0.93 : 1.03, z, ry, 1, { v, t }); claim(x, z, 0.4); add({ kind: 'trash', what: 'trash can', x, y: 0, z, h: 1.1, r: 0.45, parts: [a, b], lid: b, v }); }
      const hz = z0 - rng.range(1, 21) - 22 * i; if (rng() < 0.24 && ok(sd * 6.75, hz, 0.35)) one('hydrant', sd * 6.75, hz, rng() * TAU, 1.08, {}, { h: 0.95, r: 0.4 });
    }
    yield; if (has('berm')) for (const sd of [-1, 1]) for (let z = z0 - 2.6; z > z1; z -= rng.range(3.6, 6.2)) if (open(z, 2.4) && rng() < 0.92) { let hit = false; for (const o of rec.occ) if (o[2] > 1 && Math.abs(o[0]) < 6 && o[0] * sd > 0 && Math.abs(o[1] - z) < 3.9) hit = true; if (!hit) add({ kind: 'berm', what: 'snow bank', solid: false, x: sd * 5.25, y: 0, z, h: 0.6, r: 1, parts: [inst('berm', sd * (5.2 + jit(0.12)), -0.02, z, PI / 2 + (rng() < 0.5 ? PI : 0) + jit(0.05), 1, { sx: rng.range(0.7, 1.1), sy: rng.range(0.7, 1.3), sz: rng.range(0.8, 1.2), ph: rng() })] }); }

    if (chunk.part === 'finale') { yield* background(rec, rng, z0, z1, tint, has); return; } // the big house brings its own garden

    // front yards
    for (const f of frames) {
      yield;
      const l = f.l; if (!own.includes(l)) continue; const nice = !(l.house.info?.naughty), sd = l.side, mz = l.z + 6.6 + jit(0.4);
      if (l.row === 0) {
        if (!occ(sd * 6.95, mz, 0.4) && open(mz)) one('mailbox', sd * 6.95, mz, sd > 0 ? -PI / 2 : PI / 2, rng.range(0.98, 1.1), { t: tint(rng.pick([0xd8232a, 0x2f6fb8, 0x2c8a63, 0xe9edf5, 0x444a58]), 0.1) }, { h: 1.6, r: 0.35, soft: 0.4 });
        if (has('fence') && rng() < 0.62) { const lit = nice && rng() < 0.6 ? 1 : 0, t = nice ? tint(rng.pick([0xffffff, 0xffffff, 0xe8e2d6]), 0.04) : tint(0x8d857c, 0.1); for (let q = -4; q <= 4; q++) { const z = l.z + q * 2.42 + 1.2, x = sd * 7.62; if (Math.abs(z - (l.z + 5.4)) < 1.5 || !open(z, 0.8) || !clearOf(x, z, 0.1) || occ(x, z, 0.3) || (!nice && rng() < 0.22)) continue; fenceSeg(x, z, sd * -PI / 2, t, nice ? 0 : 0.05, lit); } }
      }
      // bushes hug the front wall, lit ones for the nice
      for (const lx of [-4.6, -2.8, 2.8, 4.6]) if (rng() < 0.84) { const [x, z] = toW(f, lx + jit(0.3), 6.1 + jit(0.15)); if (Math.abs(x) > 7.9 && open(z, 0.4) && !occ(x, z, 0.5)) shrub(x, z, rng.range(0.75, 1.12), nice && rng() < 0.6); }
      if (nice && rng() < 0.5) for (const lz of [7.3, 9.4]) for (const s of [-1, 1]) { const [x, z] = toW(f, s * 1.55, lz); if (Math.abs(x) > 7.9 && open(z, 0.2) && !occ(x, z, 0.3)) one('candyCane', x, z, f.a + (s > 0 ? 0 : PI), rng.range(0.9, 1.05), { power: 1 }, { what: 'candy cane', h: 1.6, r: 0.3, soft: 1.3 }); }
      // one show-off piece either side of the path
      for (const s of [-1, 1]) { const [x, z] = toW(f, s * rng.range(3.5, 4.6), 9.0 + jit(0.5)); if (Math.abs(x) < 8.7 || !open(z, 1) || occ(x, z, 0.9)) continue; const a = f.a + jit(0.35), q = rng(); if (!nice && q > 0.3 && q < 0.75) { bare(x, z, rng.range(0.55, 0.78)); continue; } if (q < 0.34) snowman(x, z, a); else if (nice && q < 0.52) air(rng.pick(['airSnowman', 'airPenguin']), x, z, a); else if (nice && q < 0.68) toys.deer(x, z, a + jit(1)); else if (nice && q < 0.82) { toys.ornament(x, z); const [x2, z2] = [x + jit(1.3), z + 1.25]; if (ok(x2, z2, 0.6)) toys.ornament(x2, z2); } else if (q < 0.9) toys.sled(x, z, rng() * TAU); }
      // something in the back garden
      { const [x, z] = toW(f, rng.range(-3, 3), -8.4 + jit(0.5)); if (rng() < 0.62 && ok(x, z, 1.7)) toys[rng.pick(['trampoline', 'swing', 'pool', 'trampoline', 'hoop', 'bath'])](x, z, rng() * TAU); }
    }
    // empty lots become somewhere to play
    for (const l of own) {
      yield;
      if (l.house) continue; const at = (dx, dz, r) => { const x = l.x + dx, z = l.z + dz; return ok(x, z, r) && Math.abs(x) > 8.6 ? [x, z] : null; }; const face = -l.side * PI / 2 * 0.55, q = rng(); let p;
      if (q < 0.30) { if ((p = at(0, 0, 2.3))) toys.fort(p[0], p[1], face); for (const [a, b] of [[3.4, 2.2], [-3.2, 3], [2.6, -3.4]]) if ((p = at(a + jit(0.6), b + jit(0.6), 0.9)) && rng() < 0.75) snowman(p[0], p[1], face + jit(1.2)); if ((p = at(-3, -2.5, 0.7))) toys.sled(p[0], p[1], rng() * TAU); }
      else if (q < 0.55) { if ((p = at(-1.5, 2.4, 1.9))) toys.trampoline(p[0], p[1], 0); if ((p = at(1.8, -2.6, 1.9))) toys.swing(p[0], p[1], face + jit(0.5)); if ((p = at(4, 3, 0.8))) toys.hoop(p[0], p[1], face); if (rng() < 0.6 && (p = at(-4.2, -1.8, 1.5))) toys.pool(p[0], p[1], 0); }
      else if (q < 0.78) { if ((p = at(0, 1.5, 2))) air('airArch', p[0], p[1], face); if ((p = at(2.6, 4, 1.2))) air('airPenguin', p[0], p[1], face); if ((p = at(-2.8, 4, 1.2))) air('airSnowman', p[0], p[1], face); for (let k = 0; k < 4; k++) if ((p = at(jit(4.6), jit(4.6), 0.7))) toys.ornament(p[0], p[1]); }
      else { for (let k = 0; k < 6; k++) if ((p = at(jit(4.5), jit(5.5), 1))) tree(p[0], p[1], rng.pick([1, 2, 2]), rng.range(0.8, 1.15), rng() < 0.4); for (let k = 0; k < 3; k++) if ((p = at(jit(5), jit(6), 0.9))) toys.deer(p[0], p[1], rng() * TAU); }
    }
    // side yards, the lane between the rows, and the woods behind
    for (const sd of [-1, 1]) {
      if (has('pine') || has('bare')) for (let z = z0 - 2; z > z1 + 1; z -= 5.2) for (const [xa, xb, hmax, pr] of [[9.8, 21, 5.4, 0.64], [22.5, 27.5, 8.4, 0.58], [29, 38, 7.5, 0.45], [40, 46, 10.4, 0.92], [40.5, 47, 10.4, 0.6]]) {
        if (xa < 10) yield; if (rng() > pr) continue; const x = sd * rng.range(xa, xb), zz = z + jit(2.4), a = rng();
        if (a < 0.16) { if (ok(x, zz, 1.4)) bare(x, zz, rng.range(0.75, Math.min(1.3, hmax / 7.6))); continue; }
        const k = hmax > 9 ? rng.pick([0, 0, 3, 1]) : hmax > 7 ? rng.pick([0, 1, 2, 0]) : rng.pick([1, 2, 2, 0]), s = Math.min(rng.range(0.78, 1.22), hmax / PINES[k].h); if (ok(x, zz, PINES[k].rad * s * 0.62)) tree(x, zz, k, s, rng() < (hmax > 9 ? 0.07 : 0.26));
      }
      yield; if (has('fence')) for (let i = 0; i < 3; i++) if (rng() < 0.55) { const zc = z0 - 11 - 22 * i, t = tint(rng.pick([0xffffff, 0xb98f6a, 0x9c7a5c]), 0.08), x = sd * (24.6 + jit(0.3)); for (let q = -3; q <= 3; q++) { const z = zc + q * 2.42; if (ok(x, z, 0.2)) fenceSeg(x, z, PI / 2, t); } }
      if (has('hedge') && rng() < 0.6) { const zc = z0 - rng.range(8, 58), x = sd * rng.range(21, 23); for (let q = 0; q < 3; q++) { const z = zc + q * 2.45; if (ok(x, z, 0.6)) one('hedge', x, z, PI / 2 + jit(0.05), rng.range(0.95, 1.15), { load: rng.range(0.75, 1) }, { what: 'hedge', h: 1.1, r: 1, soft: 0.4 }); } }
      if (has('pole')) for (let i = 0; i < 2; i++) { const z = z0 - 33 * i - 0.5, x = sd * 26.6; claim(x, z, 0.4); const p = add({ kind: 'pole', what: 'power pole', x, y: 0, z, h: 8.4, r: 0.35, parts: [inst('pole', x, 0, z, 0, 1, { ph: rng() })], soft: 0.8 }); p.wire = inst('wires', x, 7.98, z - 33 + 0.12, 0, 1, { sy: rng.range(0.9, 1.35), sz: 33, ph: rng() }); p.parts.push(p.wire); }
    }
    yield* background(rec, rng, z0, z1, tint, has);
  }
  // fairy lights: some trees come with them, the rest earn them when joy explodes next door
  function light(p, on = 1) {
    const i = p.parts[0]; if (p.lit) { p.lit.power = on; state(p.lit); return; }
    if (p.kind === 'pine') { const o = PINES[p.k]; p.lit = inst('lights' + o.m, p.x, 0, p.z, i.ry, p.s * o.mx, { sy: p.s2 * o.my, ph: i.ph, power: on }); p.gl = [glows.add(p.x, p.h * 0.42, p.z, p.h * 0.62, o.m ? [1, .66, .28] : [0.85, .60, .5], o.m ? 0.15 : 0.08)]; }
    else { p.lit = inst('shrubL', p.x, 0, p.z, i.ry, p.s, { sy: i.sy, ph: i.ph, power: on }); p.gl = [glows.add(p.x, 0.75 * p.s, p.z, 1.9 * p.s, [1, .64, .25], 0.20)]; } p.parts.push(p.lit);
  }

  // rows and rows of simple houses, clumps of pines and low hills out to the horizon
  function* background(rec, rng, z0, z1, tint, has) {
    const HO = has('bg'), ST = has('stand'), HI = has('hill'); if (!HO && !ST && !HI) return;
    const jit = (a) => rng.range(-a, a), B = (p) => { p.rec = rec; rec.extra.push(p); return p; };
    for (const sd of [-1, 1]) {
      const hx = sd * rng.range(150, 215), hz = mix(z0, z1, rng()), hr = rng.range(46, 78), hh = rng.range(9, 19); yield; if (HI) B({ kind: 'hill', parts: [inst('hill', hx, -0.6, hz, 0, hr, { sy: hh })], x: hx, z: hz });
      const ground = (x, z) => { const r = hyp(x - hx, z - hz) / hr; return HI && r < 1 ? Math.max(0, hillGeo.userData.y(Math.atan2(z - hz, x - hx), r) * hh - 0.7) : 0; };
      const CX = [52, 69, 88, 108, 130, 154]; for (let ci = 0; ci < CX.length; ci++) {
        const cx = CX[ci];
        for (let z = z0 - rng.range(3, 9); z > z1 + 3; z -= (rng.range(15, 23) + ci * 1.6) / [0.55, 0.85, 1][q]) {
          yield;
          const x = sd * (cx + jit(4)); if (HO && rng() < 0.80 && crossD(z) > 7) { const k = rng.int(0, 2), y = ground(x, z), ry = (rng() < 0.6 ? -sd * PI / 2 * (0.35 + rng() * 0.4) : 0) + jit(0.35), i = inst('bg' + k, x, y, z, ry, rng.range(0.9, 1.15), { t: tint(rng.pick(WALLC), 0.12), power: rng() < 0.16 ? 0.12 : rng.range(0.45, 0.95), ph: rng() }); B({ kind: 'bg', parts: [i], x, z }); if (ci < 3 && rng() < 0.5) { const g = glows.add(x, y + 1.9, z + 3.2, 4.6, WARM, 0.12 * i.power + 0.02); if (g) rec.gl.push(g); } }
          for (let q = 0; q < (ci < 2 ? 2 : rng() < 0.6 ? 2 : 1); q++) { const px = sd * (cx + rng.range(5.5, 13)), pz = z + jit(8); if (!ST || crossD(pz) < 6) continue; B({ kind: 'stand', parts: [inst('stand', px, ground(px, pz) - 0.2, pz, rng() * TAU, rng.range(0.8, 1.3), { t: [0.85 + rng() * .3, 0.9 + rng() * .25, 0.85 + rng() * .4], ph: rng(), load: rng.range(0.72, 1) })], x: px, z: pz }); }
        }
      }
      if (HI && ST) for (let q = 0; q < 9; q++) { const a = rng() * TAU, r = Math.sqrt(rng()) * 0.72, x = hx + Math.cos(a) * r * hr, z = hz + Math.sin(a) * r * hr; B({ kind: 'stand', parts: [inst('stand', x, ground(x, z) - 0.3, z, rng() * TAU, rng.range(0.9, 1.3), { ph: rng(), t: [0.9, 0.95, 1.05], load: 0.8 })], x, z }); }
    }
  }
  function undress(chunk) {
    const id = chunk?.id ?? chunk, rec = chunks.get(id); if (!rec) return; chunks.delete(id); recs.splice(recs.indexOf(rec), 1); if (rec.job) { const j = jobs.indexOf(rec); if (j >= 0) jobs.splice(j, 1); rec.job = null; }
    for (const p of rec.props) { p.dead = true; for (const i of p.parts) free(i); for (const L of [p.gl, p.al]) if (L) for (const g of L) if (g) glows.remove(g); }
    for (const p of rec.extra) { p.dead = true; for (const i of p.parts) free(i); } for (const g of rec.gl) glows.remove(g);
    const sweep = (a, dead) => { let n = 0; for (const p of a) if (!dead(p)) a[n++] = p; a.length = n; }; sweep(list, (p) => p.dead); sweep(awake, (p) => p.dead); sweep(bodies, (b) => b.i.ix < 0);
  }

  // ------------------------------------------------ reactions
  const R = Math.random, rr = (a, b) => a + (b - a) * R();
  function snowDump(x, y, z, r, n, dx = 0, dz = 0) {
    if (puffBudget <= 0) return; puffBudget -= 1; for (let i = 0; i < n; i++) { const a = R() * TAU, q = R() * r; puffs.emit(1, x + Math.cos(a) * q, y + rr(-0.3, 0.35) * r, z + Math.sin(a) * q, Math.cos(a) * rr(0.5, 2) + dx, rr(0.2, 2.6), Math.sin(a) * rr(0.5, 2) + dz, rr(0.8, 1.6), rr(0.05, 0.15), 0.03, SNOWC, 0.95); }
    for (let i = 0; i < 3; i++) puffs.emit(0, x + rr(-1, 1) * r * 0.5, y + rr(-0.2, 0.3) * r, z + rr(-1, 1) * r * 0.5, dx * 0.6 + rr(-1, 1), rr(-0.4, 1.2), dz * 0.6 + rr(-1, 1), rr(0.9, 1.7), r * 0.35, r * 1.1, SNOWC, 0.42);
    if (r > 1.6) fx('snowPuff', V3(x, y, z), { radius: r, power: 0.6 });
  }
  const flecks = (x, y, z, n, cols, up = 7) => { for (let i = 0; i < n; i++) puffs.emit(3, x, y, z, rr(-4, 4), rr(up * 0.4, up), rr(-4, 4), rr(1.2, 2.4), rr(0.06, 0.13), 0.08, cols[i % cols.length], 1); };
  function toss(i, vx, vy, vz, spin = 6, rad = 0.3, o = {}) { if (!i || i.gone) return; let b = i.body; if (!b) { b = i.body = { i }; bodies.push(b); } return Object.assign(b, { vx, vy, vz, wx: rr(-1, 1) * spin, wy: rr(-1, 1) * spin * 0.6, wz: rr(-1, 1) * spin, rad, rest: 0.36, roll: 0, grow: 0, flat: 0, t: 0 }, o); }
  function coatAll(p, d) { for (const i of p.parts) { i.coat = Math.max(-1, Math.min(1, i.coat + d)); state(i); } }
  const St = (p) => (p.st ||= { bx: 0, bz: 0, vx: 0, vz: 0, flick: 0, y: 0, vy: 0, r: 0, vr: 0, p: 0, vp: 0, alarm: 0, q: 0, vq: 0, a: 0, va: 0, m: 0, vm: 0, w: 0, vw: 0 });
  function birdOff(p) { const b = p.bird; if (!b || p.flown) return; p.flown = 1; b.ex = 0.5; let t = 0; const a = rr(0, TAU); p.act = (dt) => { t += dt; b.x += Math.sin(a) * 6 * dt; b.z += (Math.cos(a) * 6 - 5) * dt; b.y += (3.5 + Math.sin(t * 9) * 2) * dt; b.q.setFromAxisAngle(Y, a); put(b); if (t > 4) { hide(b); return false; } return true; }; wake(p); }

  function react(p, w, d) {
    const f = w.S * Math.pow(1 - d / w.max, 1.35); if (f < 0.03) return; const dx = d > 0.01 ? (p.x - w.x) / d : 0, dz = d > 0.01 ? (p.z - w.z) / d : 1, cheer = w.kind !== 'coal', i0 = p.parts[0];
    if (d < w.R * 1.25) coatAll(p, (cheer ? 0.8 : -0.9) * Math.min(1, f * 1.1) * (1 - 0.45 * d / (w.R * 1.25)));
    if (p.kind === 'berm' || i0.gone) return; const S = St(p);
    if (p.soft) { const k = f * 9.5 * p.soft; S.vx += dx * k; S.vz += dz * k; wake(p); }
    switch (p.kind) {
      case 'pine': case 'bare': case 'shrub': case 'hedge':
        if (f > 0.14) { const was = i0.load; i0.load = Math.max(0.12, was - f * 0.75); if (was - i0.load > 0.1) snowDump(p.x, p.h * 0.55, p.z, Math.max(0.6, p.r), p.kind === 'pine' ? 9 : 5, dx * f * 5, dz * f * 5); }
        if (p.lit) { if (cheer) { p.lit.power = 1; S.flick = 0.5; } else if (f > 0.5) { S.flick = 0.9; S.out = 1; } else S.flick = 0.5; } else if (cheer && f > 0.42 && gifts > 0 && (p.kind === 'pine' || p.kind === 'shrub')) { gifts--; light(p); S.flick = 0.7; } break;
      case 'lamp': S.flick = 0.4 + f * 0.5; break;
      case 'car': { const c = Math.cos(i0.ry), s = Math.sin(i0.ry); S.vy += f * 4.6; S.vr += -(dx * c - dz * s) * f * 2.6 + rr(-.3, .3); S.vp += (dx * s + dz * c) * f * 1.6; if (f > 0.22) alarm(p, rr(3, 6.5), f); if (i0.load > 0.5 && f > 0.5) { i0.load -= 0.25; snowDump(p.x, p.h, p.z, 1.2, 8, dx * 3, dz * 3); } wake(p); break; }
      case 'snowman': if (f > 0.85 && !p.head.body && !p.lost) { p.lost = 1; toss(p.head, dx * f * 5 + rr(-1, 1), 4.5 + f * 2.2, dz * f * 5 + rr(-1, 1), 9, 0.32 * p.s, { rest: 0.45, roll: 1 }); toss(p.hat, dx * f * 3 + rr(-2, 2), 7 + f * 2, dz * f * 3 + rr(-2, 2), 7, 0.14, { flat: 1 }); snowDump(p.x, 1.7, p.z, 0.5, 8); } else if (f > 0.28 && p.hat && !p.hat.body && !p.hat.settled) toss(p.hat, dx * f * 4 + rr(-1, 1), 4 + f * 4, dz * f * 4 + rr(-1, 1), 7, 0.14, { flat: 1 }); break;
      case 'trash': if (f > 0.2 && !p.lid.body) toss(p.lid, dx * f * 6 + rr(-1, 1), 4 + f * 6, dz * f * 6 + rr(-1, 1), 12, 0.08, { flat: 1, rest: 0.45 }); if (f > 0.55 && !i0.body) toss(i0, dx * f * 6, 3 + f * 3.4, dz * f * 6, 8, 0.34, { roll: 1, rest: 0.42 }); break;
      case 'fence': if (!cheer && f > 1.1 && !p.down) knock(p, dx); break;
      case 'pole': S.vw += f * 6; if (f > 0.7) surge(p); break;
      case 'air': S.vq -= f * 5; break;
      case 'swingSet': S.va += f * 3.4 * (Math.cos(i0.ry) * dz + Math.sin(i0.ry) * dx > 0 ? 1 : -1); wake(p); break;
      case 'trampoline': S.vm -= f * 5; wake(p); break;
      case 'ornament': if (f > 0.16 && !i0.body) toss(i0, dx * f * 8, 1 + f * 3, dz * f * 8, 3, 0.62 * p.s, { roll: 1, rest: 0.5 }); break;
      case 'sled': if (f > 0.16 && !i0.body) toss(i0, dx * f * 8, 3 + f * 6, dz * f * 8, 9, 0.13, { flat: 1, rest: 0.3 }); break;
      case 'birdBath': if (f > 0.05) birdOff(p); break;
      case 'deer': S.flick = 0.4 + f * 0.4; break;
      case 'fort': if (f > 0.7) snowDump(p.x, 1, p.z, 1.5, 10, dx * 3, dz * 3); break;
    }
  }
  function alarm(p, dur, f) {
    const S = St(p), i = p.parts[0]; S.alarm = Math.max(S.alarm, dur); if (!S.rang) { S.rang = 1; if (ctx.time - rangAt > 5) { rangAt = ctx.time; sfx('carAlarm', p, Math.min(1, 0.4 + f * 0.5), rr(0.92, 1.1)); } }
    if (!p.al) { const c = Math.cos(i.ry), s = Math.sin(i.ry), L = { hatch: 1.85, wagon: 2.35, pickup: 2.55, van: 2.3 }[p.type]; p.al = []; for (const e of [1, -1]) for (const sd of [-1, 1]) { const lx = sd * 0.62, lz = e * (L + 0.12); p.al.push(glows.add(p.x + lx * c + lz * s, 0.68, p.z - lx * s + lz * c, e > 0 ? 1.7 : 1.25, e > 0 ? [1, .82, .5] : [1, .12, .06], 0)); } } wake(p);
  }
  function knock(p, dx) { p.down = 1; const S = St(p); S.fall = 1; p.fdir = (dx > 0 ? 1 : -1) * (Math.sin(p.parts[0].ry) > 0 ? 1 : -1); snowDump(p.x, 0.8, p.z, 0.8, 6, dx * 3, 0); wake(p); }
  function surge(p) { flecks(p.x, 7.4, p.z, 14, [[3, 1.8, .5], [2.4, 2.4, 3]], 5); for (const q of list) if (q.kind === 'lamp' && hyp(q.x - p.x, q.z - p.z) < 48) { St(q).flick = rr(0.8, 1.9); wake(q); } }

  // ------------------------------------------------ per-frame simulation of whatever is awake
  const KS = { lamp: [120, 3.2], pole: [120, 4], fence: [260, 6], mailbox: [240, 5], air: [21, 1.5], candyCane: [70, 2.2], deer: [90, 4], snowman: [150, 6], hoop: [90, 2.4], bare: [52, 3.8] }, K0 = [46, 4.2];
  function sim(p, dt) {
    const S = St(p), i0 = p.parts[0]; let busy = false;
    if (p.act) { if (p.act(dt)) busy = true; else p.act = null; if (p.dead) return false; }
    if (p.soft && !p.smashed) {
      const [k, c] = KS[p.kind] || K0; S.vx += (-k * S.bx - c * S.vx) * dt; S.vz += (-k * S.bz - c * S.vz) * dt; S.bx += S.vx * dt; S.bz += S.vz * dt; const m = p.h * 0.36, l = hyp(S.bx, S.bz); if (l > m) { S.bx *= m / l; S.bz *= m / l; }
      const on = l > 0.012 || hyp(S.vx, S.vz) > 0.06; busy ||= on; for (const i of p.parts) if (!i.body && i !== p.wire && !i.gone) { i.bx = on ? S.bx : 0; i.bz = on ? S.bz : 0; state(i); }
    }
    if (p.kind === 'air' && !p.smashed) { S.vq += (-70 * S.q - 3.2 * S.vq) * dt; S.q += S.vq * dt; if (Math.abs(S.q) + Math.abs(S.vq) > 0.01) busy = true; else S.q = 0; const q = Math.max(-0.45, Math.min(0.4, S.q)); i0.sy = p.s * (1 + q); i0.sx = i0.sz = p.s * (1 - q * 0.45); put(i0); }
    if (S.flick > 0) { S.flick -= dt; const on = S.flick <= 0 ? (S.out ? 0 : 1) : R() < 0.45 ? 0.15 : 1.25; for (const i of p.parts) if (p.kind === 'lamp' || p.kind === 'deer' || i === p.lit) { i.power = on; state(i); } if (p.gl) for (const g of p.gl) if (g) { g.p0 ??= g.power; g.power = g.p0 * on; glows.set(g); } if (S.flick <= 0) S.out = 0; busy = true; }
    if (p.kind === 'car') {
      const g = S.y > 0 ? -16 : -S.y * 260 - S.vy * 7; S.vy += g * dt; S.y += S.vy * dt; if (S.y < -0.10) { S.y = -0.10; if (S.vy < 0) S.vy *= -0.32; } S.vr += (-90 * S.r - 5 * S.vr) * dt; S.r += S.vr * dt; S.vp += (-90 * S.p - 5 * S.vp) * dt; S.p += S.vp * dt;
      if (S.alarm > 0) { S.alarm -= dt; const on = S.alarm > 0; if (!on) S.rang = 0; i0.alarm = on ? 1 : 0; busy = true; const lit = on && Math.sin(ctx.time * 15.7 + i0.ph * 6.28) > 0; if (p.al) { for (const g2 of p.al) if (g2) { g2.power = lit ? 1.1 : 0; glows.set(g2); } if (!on) { for (const g2 of p.al) if (g2) glows.remove(g2); p.al = null; } } const b = Math.floor(ctx.time * 5); if (b !== S.beat) { S.beat = b; if (b % 2 && Math.abs(S.y) < 0.05) S.vy += 0.55; } }
      if (S.sq !== undefined) { i0.sy += (S.sq - i0.sy) * Math.min(1, dt * 14); }
      if (Math.abs(S.y) > 0.004 || Math.abs(S.vy) > 0.05 || Math.abs(S.r) + Math.abs(S.p) > 0.002 || Math.abs(S.vr) > 0.02) busy = true; else S.y = S.r = S.p = 0; i0.y = S.y; i0.q.setFromAxisAngle(Y, i0.ry).multiply(_q2.setFromEuler(_e.set(S.p, 0, S.r))); put(i0); if (p.loot) { p.loot.y = p.lootY + S.y; put(p.loot); }
    } else if (p.kind === 'swingSet') { S.va += (-5.6 * Math.sin(S.a) - 0.32 * S.va) * dt; S.a += S.va * dt; if (S.a > PI) S.a -= TAU; if (S.a < -PI) S.a += TAU; i0.ex = S.a; state(i0); busy ||= Math.abs(S.a) + Math.abs(S.va) > 0.03; }
    else if (p.kind === 'trampoline') { S.vm += (-210 * S.m - 5 * S.vm) * dt; S.m += S.vm * dt; i0.ex = Math.max(-0.75, S.m); state(i0); busy ||= Math.abs(S.m) + Math.abs(S.vm) > 0.02; }
    if (p.wire && (S.w || S.vw)) { S.vw += (-26 * S.w - 0.9 * S.vw) * dt; S.w += S.vw * dt; if (Math.abs(S.w) + Math.abs(S.vw) < 0.02) S.w = S.vw = 0; else busy = true; p.wire.bx = S.w; p.wire.bz = 0; state(p.wire); }
    if (S.fall) { S.fv = (S.fv || 0) + (6 + Math.abs(S.fa || 0) * 9) * dt; S.fa = (S.fa || 0) + S.fv * dt; if (S.fa > 1.38) { S.fa = 1.38; S.fv *= -0.3; if (Math.abs(S.fv) < 0.5) S.fall = 0; } i0.q.setFromAxisAngle(Y, i0.ry).multiply(_q2.setFromEuler(_e.set(p.fdir * S.fa, 0, 0))); put(i0); busy = true; }
    return busy;
  }
  function simBody(b, dt) {
    const i = b.i; b.t += dt; b.vy -= 17 * dt * (ctx.route?.place?.gravity ?? 1); i.x += b.vx * dt; i.y += b.vy * dt; i.z += b.vz * dt; const w = hyp(b.wx, b.wy, b.wz);
    if (w > 0.01) { _q2.setFromAxisAngle(_v.set(b.wx / w, b.wy / w, b.wz / w), w * dt); i.q.premultiply(_q2); }
    if (i.y < b.rad) { i.y = b.rad; if (b.vy < -1.6) { b.vy *= -b.rest; b.vx *= 0.74; b.vz *= 0.74; const k = b.flat ? 0.5 : 0.8; b.wx *= k; b.wy *= k; b.wz *= k; } else { b.vy = 0; const g = Math.exp(-(b.ice ? 0.75 : b.roll ? 0.85 : 4.5) * dt); b.vx *= g; b.vz *= g; if (b.roll) { b.wx = b.vz / Math.max(0.1, b.rad); b.wz = -b.vx / Math.max(0.1, b.rad); b.wy *= 0.96; if (b.grow) { const k = 1 + Math.min(0.9, hyp(b.vx, b.vz) * dt * 0.09); if (i.sx < b.grow) { i.sx *= k; i.sy *= k; i.sz *= k; b.rad *= k; } } } else { b.wx *= g; b.wy *= g; b.wz *= g; } } }
    put(i); if (i.y <= b.rad + 0.01 && hyp(b.vx, b.vz) < 0.14 && Math.abs(b.vy) < 0.2 && b.t > 0.4) { i.body = null; i.settled = true; return false; } return true;
  }

  // ------------------------------------------------ direct hits
  function hitTest(pos, r = 1) {
    let best = null, bd = 1e9; for (const p of list) { if (p.dead || p.smashed || p.solid === false || (q === 0 && !p.parts[0].K.lv[3])) continue; const dz = p.z - pos.z; if (dz > 9 || dz < -9) continue; const d = hyp(p.x - pos.x, dz) - p.r; if (d > r || pos.y > p.h + r) continue; const s = d + (p.kind === 'fence' ? 1.4 : p.kind === 'snowman' || p.kind === 'car' || p.kind === 'air' || p.kind === 'trampoline' ? -1.4 : 0); if (s < bd) { bd = s; best = p; } } return best;
  }
  const CONF = [[.95, .1, .12], [1, .7, .15], [.1, .65, .3], [.12, .55, 1], [.9, .2, .8]], PAPER = [[.95, .95, 1], [.85, .9, 1]];
  function smash(p, kind = 'gift', vel) {
    if (!p || p.dead) return; const cheer = kind !== 'coal', S = St(p), i0 = p.parts[0], vx = vel?.x || 0, vz = vel?.z || -8, at = V3(p.x, p.h * 0.6, p.z); puffBudget = Math.max(puffBudget, 8); coatAll(p, cheer ? 0.9 : -1); if (cheer) flecks(p.x, p.h * 0.7, p.z, 16, CONF);
    switch (p.kind) {
      case 'snowman': { p.smashed = true; hide(p.body); const s = p.s; for (const [y, r0] of [[0.5, 0.60], [1.25, 0.45]]) { const b = inst('ball', p.x, y * s, p.z, R() * TAU, r0 * s, { coat: i0.coat }); p.parts.push(b); toss(b, rr(-4, 4) + vx * 0.4, rr(3, 6), rr(-3, 3) + vz * 0.45, 4, r0 * s, { roll: 1, rest: 0.4, grow: r0 * s * 1.7 }); } toss(p.head, rr(-3, 3), 9.5, vz * 0.4 + rr(-2, 2), 9, 0.32 * s, { roll: 1, rest: 0.5 }); toss(p.hat, rr(-3, 3), 13, vz * 0.3, 9, 0.14, { flat: 1 }); snowDump(p.x, 1, p.z, 1.2, 20); snowDump(p.x, 0.6, p.z, 1.6, 10); break; }
      case 'car': rangAt = ctx.time; S.vy += 5.5; S.vr += rr(-2.4, 2.4); S.vp += rr(-2, 2); alarm(p, 9, 1); i0.load = 0.2; snowDump(p.x, p.h, p.z, 1.7, 18); if (cheer) { if (!p.loot) { p.lootY = p.h - 0.28; p.loot = inst('loot', p.x, p.lootY, p.z, i0.ry, 1, { ph: R() }); p.parts.push(p.loot); fx('burst', 'present', V3(p.x, p.h + 0.4, p.z), { n: 6, speed: 7 }); } } else { S.sq = i0.sx * 0.70; fx('smoke', V3(p.x, p.h, p.z), { size: 1.3, dur: 5 }); } break;
      case 'trampoline': S.vm -= 14; snowDump(p.x, 1, p.z, 1.4, 16); fx('spawn', cheer ? 'bigPresent' : 'coalChunk', V3(p.x, 1.6, p.z), V3(rr(-2, 2), 27, -9), {}); sfx('boing', p, 1); break;
      case 'hydrant': { p.smashed = true; let t = 0, ice = null, acc = 0; toss(i0, rr(-3, 3), 11, vz * 0.3, 8, 0.2, { rest: 0.4 }); sfx('splash', p, 1); p.act = (dt) => { t += dt; acc += dt; if (t < 1.7) while (acc > 0.012) { acc -= 0.012; puffs.emit(2, p.x, 0.5, p.z, rr(-1.7, 1.7), rr(9, 12.5), rr(-1.7, 1.7), 1.7, rr(0.09, 0.2), 0.07, WATERC, 0.8); } if (t > 1.0 && !ice) { ice = inst('iceSplash', p.x, 0, p.z, R() * TAU, 0.05, { ph: R(), power: 1 }); p.parts.push(ice); } if (ice) { const k = clamp01((t - 1) / 0.6), e = 1 - Math.pow(1 - k, 3) + 0.10 * Math.sin(k * PI); ice.sx = ice.sz = 1.05 * e; ice.sy = 1.25 * e; put(ice); if (k >= 1 && !p.froze) { p.froze = 1; fx('sparkle', V3(p.x, 1.6, p.z), { n: 40 }); } } return t < 1.75; }; break; }
      case 'air': { p.smashed = true; let t = 0, a = R() * TAU, acc = 0; const s0 = p.s; for (const g of p.gl || []) if (g) { g.power = 0; glows.set(g); } sfx('deflate', p, 1); p.act = (dt) => { t += dt; const k = Math.max(0, 1 - t / 2.7), sp = 15 * k + 1.5, q = 0.24 + 0.76 * k; a += dt * (6 + 7 * Math.sin(t * 9)); i0.x += Math.cos(a) * sp * dt; i0.z += (Math.sin(a) * sp - 7 * k) * dt; i0.y = Math.max(0, i0.y + (Math.sin(t * 11) * 9 + 8 * k - 7 * (1 - k)) * dt); i0.sx = i0.sz = s0 * q * (1 + 0.22 * Math.sin(t * 41) * k); i0.sy = s0 * (0.08 + 0.92 * k); i0.power = 0.25 + 0.75 * k; if (k > 0) { i0.q.setFromEuler(_e.set(t * 8, a, t * 6)); acc += dt; while (acc > 0.03) { acc -= 0.03; puffs.emit(4, i0.x, i0.y + 0.5, i0.z, rr(-2, 2) - Math.cos(a) * 5, rr(-1, 1), rr(-2, 2) - Math.sin(a) * 5, 0.8, 0.18, 0.75, SNOWC, 0.4); } } else if (i0.y <= 0.02) { i0.q.setFromAxisAngle(Y, a); i0.sx = i0.sz = s0 * 0.62; i0.sy = s0 * 0.07; i0.y = 0.02; put(i0); return false; } put(i0); return true; }; break; }
      case 'pine': i0.load = 0.05; S.vz += vz * 1.4; S.vx += rr(-6, 6); snowDump(p.x, p.h * 0.65, p.z, p.r * 1.2, 22, 0, vz * 0.3); snowDump(p.x, p.h * 0.35, p.z, p.r * 1.3, 14); if (cheer) { light(p); S.flick = 1.2; } else if (p.lit) { S.flick = 0.6; S.out = 1; } break;
      case 'shrub': case 'hedge': i0.load = 0.05; S.vz += vz; snowDump(p.x, 0.8, p.z, 1.1, 16, 0, vz * 0.3); if (cheer && p.kind === 'shrub') { light(p); S.flick = 0.9; } break;
      case 'lamp': sfx('zap', p, 0.7, 1.2); S.vz += vz * 2.4; S.vx += rr(-9, 9); S.flick = 1.4; S.out = cheer ? 0 : 1; flecks(p.x, 3.9, p.z, 12, [[3, 1.8, .5]], 4); break;
      case 'mailbox': p.smashed = true; sfx('clatter', p, 0.9, 1.2); toss(i0, rr(-2, 2), 16, vz * 0.35, 13, 0.25, { rest: 0.4 }); flecks(p.x, 1.4, p.z, 30, PAPER, 10); snowDump(p.x, 1.3, p.z, 0.6, 8); break;
      case 'trash': p.smashed = true; sfx('clatter', p, 1); toss(p.lid, rr(-4, 4), 15, vz * 0.5, 16, 0.08, { flat: 1, rest: 0.45 }); toss(i0, rr(-3, 3), 7, vz * 0.6, 9, 0.34, { roll: 1, rest: 0.45 }); flecks(p.x, 1, p.z, 18, [[.8, .8, .85], [.75, .55, .3], [.4, .6, .4]], 8); break;
      case 'fence': sfx('clatter', p, 0.8, 0.8); knock(p, vx || 1); fx('burst', 'plank', V3(p.x, 0.8, p.z), { n: 5, speed: 7 }); break;
      case 'swingSet': sfx('whoosh', p, 1); S.va = 15 * (R() < 0.5 ? -1 : 1); snowDump(p.x, 2, p.z, 1.2, 14); break;
      case 'pool': p.smashed = true; toss(i0, rr(-5, 5), 1.2, vz * 1.5 - 6, 0, 0, { rest: 0.2, roll: 0 }); i0.body.wy = 9; i0.body.ice = 1; snowDump(p.x, 0.5, p.z, 1.3, 14); break;
      case 'fort': { p.smashed = true; hide(i0); for (let k = 0; k < 9; k++) { const s = rr(0.28, 0.46), b = inst('ball', p.x + rr(-1.4, 1.4), rr(0.4, 1.2), p.z + rr(-1, 1), R() * TAU, s, { coat: i0.coat }); p.parts.push(b); toss(b, rr(-6, 6), rr(5, 11), rr(-6, 3), 6, s, { roll: 1, rest: 0.35, grow: s * 1.4 }); } for (let k = 0; k < 5; k++) fx('spawn', 'snowball', V3(p.x + rr(-1, 1), 1, p.z), V3(rr(-4, 4), rr(19, 26), -rr(14, 24)), {}); snowDump(p.x, 1, p.z, 2, 24); snowDump(p.x, 0.8, p.z, 1.6, 16); break; }
      case 'hoop': sfx('bell', p, 1); S.vx += rr(-14, 14); S.vz += 14; if (cheer) { flecks(p.x, 3, p.z, 24, CONF, 9); fx('sparkle', V3(p.x, 3, p.z), { n: 30 }); } snowDump(p.x, 3.6, p.z, 0.7, 10); break;
      case 'sled': toss(i0, rr(-2, 2), 7, vz * 2.4 - 6, 5, 0.13, { flat: 1, rest: 0.3 }); break;
      case 'birdBath': birdOff(p); toss(i0, rr(-3, 3), 6, vz * 0.4, 6, 0.3, { rest: 0.25 }); snowDump(p.x, 1, p.z, 0.6, 8); break;
      case 'candyCane': S.vx += rr(-16, 16); S.vz += vz * 2; break;
      case 'deer': { p.smashed = true; sfx('hoof', p, 1); let t = 0; const a = i0.ry + rr(-0.5, 0.5) + (Math.cos(i0.ry) > 0 ? PI : 0); for (const g of p.gl || []) if (g) { g.power = 0; glows.set(g); } p.act = (dt) => { t += dt; const sp = 11 * Math.min(1, t * 2.4) * clamp01((4.2 - t) * 2); i0.x += Math.sin(a) * sp * dt; i0.z += Math.cos(a) * sp * dt; i0.y = Math.abs(Math.sin(t * 7.5)) * 1.25 * clamp01((4.2 - t) * 2); i0.q.setFromAxisAngle(Y, a).multiply(_q2.setFromEuler(_e.set(-Math.cos(t * 15) * 0.32 * clamp01((4.2 - t) * 2), 0, 0))); i0.power = R() < 0.2 ? 0.2 : 1.1; if (i0.y < 0.1) snowDump(i0.x, 0.1, i0.z, 0.3, 2); put(i0); return t < 4.3; }; break; }
      case 'ornament': p.smashed = true; hide(i0); fx('sparkle', at, { n: 60 }); flecks(p.x, 0.8, p.z, 34, [[2, .5, .5], [2.4, 1.7, .5], [.6, 1.2, 2.4]], 9); sfx('glassWindow', p, 0.8, 1.35); break;
      case 'pole': sfx('zap', p, 1); S.vx += rr(-12, 12); S.vw += 9; surge(p); break;
      default: S.vx += rr(-1, 1) * 8 + vx; S.vz += vz * 0.8; i0.load = 0.15; snowDump(p.x, p.h * 0.6, p.z, Math.max(0.8, p.r), 14, 0, vz * 0.3);
    }
    wake(p); for (const i of p.parts) if (!i.body) state(i); ctx.bus.emit('splat', { kind, pos: at, what: p.what, prop: p });
  }

  ctx.bus.on('shock', (e) => { if (!e?.pos) return; const R0 = e.radius || 20, S = Math.min(3, e.strength ?? 1); waves.push({ x: e.pos.x, z: e.pos.z, R: R0, S, kind: e.kind || 'cheer', r: 0, max: R0 * 1.9 + 8 }); if (e.kind !== 'coal') gifts = Math.min(8, gifts + Math.ceil(S * 2.5)); if (S > 0.9) neighbours(e.pos, S > 2 ? 160 : 72); });
  // the noise wakes the neighbours: one window after another lights up
  function neighbours(pos, r) { for (const rec of chunks.values()) for (const p of rec.extra) if (p.kind === 'bg' && !p.wakeAt) { const d = hyp(p.x - pos.x, p.z - pos.z); if (d < r) p.wakeAt = ctx.time + d / 60 + 0.4 + R() * 1.3; } }

  // ------------------------------------------------ update
  function cull(all) {
    const n = items.length; let k = all ? n : Math.min(n, Math.ceil(n / 5) + 1); while (k-- > 0) { if (++scan >= n) scan = 0; refresh(items[scan]); }
    if (all) { seen.x = cx; seen.y = cy; seen.z = cz; seen.fx = _fw.x; seen.fy = _fw.y; seen.fz = _fw.z; seen.q = q; }
  }
  function update(dt) {
    frame++; U.uTime.value = ctx.time; U.uQ.value = q = quality(); puffBudget = Math.min(10, puffBudget + dt * 40);
    if (jobs.length) { const t0 = performance.now(); do { const r = jobs[0]; if (r.job.next().done) { r.job = null; jobs.shift(); } } while (jobs.length && performance.now() - t0 < 0.6); }
    for (let k = waves.length - 1; k >= 0; k--) { const w = waves[k], r1 = w.r + 60 * dt; if (dt > 0) for (let j = 0; j < list.length; j++) { const p = list[j], dz = p.z - w.z; if (dz > r1 || dz < -r1) continue; const d = hyp(p.x - w.x, dz); if (d >= w.r && d < r1 && d < w.max) react(p, w, d); } w.r = r1; if (w.r > w.max) waves.splice(k, 1); }
    const st = Math.min(dt, 0.033); if (st > 0) { for (let i = awake.length - 1; i >= 0; i--) { const p = awake[i]; if (!q && _fw.z < 0 && p.z > cz + 16 && !p.dead) continue; /* phones: behind the camera nothing moves */ if (p.dead || !sim(p, st)) { p.awake = false; awake.splice(i, 1); } } for (let i = bodies.length - 1; i >= 0; i--) if (bodies[i].i.ix < 0 || !bodies[i].i.body || !simBody(bodies[i], st)) bodies.splice(i, 1); }
    // distant neighbours switch their lights on
    if (frame % 6 === 0) for (let r = 0; r < recs.length; r++) { const E = recs[r].extra; for (let j = 0; j < E.length; j++) { const p = E[j]; if (p.wakeAt && ctx.time > p.wakeAt) { p.wakeAt = 0; const i = p.parts[0]; i.power = Math.min(1.25, i.power + 0.55); state(i); } } }
    // a fifth of the props is re-examined every frame; all of them at once when the camera jumps or swings round
    look(); const jump = !ready || q !== seen.q || hyp(cx - seen.x, cy - seen.y, cz - seen.z) > 12 || _fw.x * seen.fx + _fw.y * seen.fy + _fw.z * seen.fz < 0.998; ready = true; cull(jump);
    for (let k = 0; k < batches.length; k++) if (batches[k].bits) batches[k].flush(); glows.flush(); puffs.update();
  }
  function stats() {
    const o = { calls: 2, tris: 0, shadowCalls: 0, shadowTris: 0, levels: [0, 0, 0, 0], awake: awake.length, bodies: bodies.length, props: list.length, items: items.length, by: {} };
    for (const b of batches) { const n = b.own.length; if (!n) continue; if (b.cast) { o.shadowCalls++; o.shadowTris += n * b.tris; } else { o.calls++; o.tris += n * b.tris; } o.by[b.name] = n + 'x' + b.tris; } for (const i of items) if (i.L >= 0) o.levels[i.L]++; return o;
  }
  return { dress, undress, hitTest, smash, update, glows, puffs, list, chunks, batches, kinds, inst, U, stats, get busy() { return jobs.length > 0; } };
}
