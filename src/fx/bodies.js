// Tumbling things: hundreds of presents, ornaments, planks, toys and coal. A small custom rigid-body solver (boxes and balls against the ground,
// soft ball contacts between bodies so presents heap up), drawn as one instanced mesh for presents, one for tubes and one BatchedMesh for the rest.
//   bodies.spawn(type, pos, vel, {size, dims, floorY, paper, ribbon, color, ang, variant, ttl}) -> id
//   bodies.burst(type | [types], pos, {n, speed, dir, spread, floorY, size, dur, jitter})
//   bodies.blast(pos, radius, strength)    bodies.glow(pos, {color, power, radius, dur})   bodies.payload('gift'|'coal'|'big') -> {move(pos, t01), end()}
//   bodies.collider({x, z, hw, hd, top}) -> remove()    keeps presents out of a house
import * as THREE from 'three';
import { makeRng } from '../core/ctx.js';
import { air } from '../core/warm.js';
import { presentGeo, cylinderGeo, coalGeo, plankGeo, shingleGeo, brickGeo, snowballGeo, ornamentGeo, candyGeo, hatGeo, toyGeos } from './bodies/geo.js';
import { makeUniforms, presentMaterials, paintedMaterial, RIBBONS } from './bodies/mat.js';

const G = 17; // a little heavier than real, so arcs read as snappy from a fast sleigh
//            restitution, friction, linear drag, angular drag, mass per m3-ish, ball?
const PHYS = {
  present: [.34, .55, .22, .5, 1, 0], bigPresent: [.22, .6, .12, .4, 1.4, 0], ornament: [.74, .28, .1, .25, .7, 1], candyCane: [.42, .4, .15, .4, .8, 0], coalChunk: [.3, .7, .06, .3, 2.6, 0],
  plank: [.3, .55, .3, .5, .9, 0], shingle: [.24, .6, .7, .8, .8, 0], brick: [.22, .7, .05, .35, 2.2, 0], snowball: [.05, .9, .1, .3, .6, 1], hat: [.25, .6, .9, .9, .3, 0], toy: [.38, .55, .2, .45, .8, 0],
};
const PAPER_RIB = [[0, 0, 0, 2], [0, 0, 1], [0, 3, 0], [2, 1], [1, 1, 2], [4, 0, 3]];
const BRIGHT = [0xd8232a, 0x1f8a55, 0xffc23c, 0x2f8fe0, 0xb04be0, 0xf0479c, 0x2fc6c0];

export async function createBodies(ctx) {
  const Q = Math.max(0, Math.min(2, ctx.quality ?? 2)), rng = makeRng(90210), scene = ctx.scene;
  const nBox = [92, 220, 300][Q], nCyl = [0, 36, 60][Q], nDeb = [88, 220, 300][Q], N = nBox + nCyl + nDeb, AWAKE = [64, 190, 340][Q], SCALE_N = [.42, .75, 1][Q];
  const POOL = [[0, nBox], [nBox, nBox + nCyl], [nBox + nCyl, N]], D0 = nBox + nCyl;
  const U = makeUniforms(Q), { mat, depth } = presentMaterials(U), lod = Q ? 1 : 0;

  // ---- meshes
  const mkPresents = (geo, n) => { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n)); m.instanceMatrix.array.fill(0); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); const dim = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 4), 4), skin = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 4), 4); geo.setAttribute('aDim', dim); geo.setAttribute('aSkin', skin);
    m.customDepthMaterial = depth; m.castShadow = Q > 0; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.visible = false; scene.add(m); return { m, dim, skin, range: { start: 0, count: 0 }, top: 0 }; };
  const box = mkPresents(presentGeo(lod), nBox), tube = nCyl ? mkPresents(cylinderGeo(lod), nCyl) : null, hero = mkPresents(presentGeo(2), 7); hero.m.name = 'fx-payload'; box.m.name = 'fx-presents';
  const gr = makeRng(77), GEO = {}; const parts = { ornament: () => [ornamentGeo(lod)], candyCane: () => [candyGeo(lod)], coalChunk: () => [coalGeo(gr, lod ? 18 : 13), coalGeo(gr, lod ? 16 : 12), coalGeo(gr, lod ? 44 : 26, .32)], plank: () => [plankGeo(gr), plankGeo(gr)], shingle: () => [shingleGeo(gr)], brick: () => [brickGeo(gr)], snowball: () => [snowballGeo(gr, lod)], hat: () => [hatGeo(0, lod), hatGeo(1, lod)], toy: () => toyGeos(gr, lod) };
  for (const k in parts) { await air(); parts[k] = parts[k](); } // one at a time, so the loading page stays alive
  let vc = 0, ic = 0; for (const k in parts) for (const g of parts[k]) { vc += g.attributes.position.count; ic += g.index.count; }
  const nPay = 6, deb = new THREE.BatchedMesh(nDeb + nPay, vc, ic, paintedMaterial(U)); deb.name = 'fx-debris'; deb.frustumCulled = false; deb.perObjectFrustumCulled = false; deb.sortObjects = false; deb.castShadow = Q > 0; deb.receiveShadow = true; scene.add(deb);
  for (const k in parts) GEO[k] = parts[k].map((g) => { const id = deb.addGeometry(g), b = g.boundingBox; return { id, h: [Math.max(b.max.x, -b.min.x), Math.max(b.max.y, -b.min.y), Math.max(b.max.z, -b.min.z)] }; });
  const _v4 = new THREE.Vector4(1, 1, 1, 0); for (let i = 0; i < nDeb + nPay; i++) { deb.addInstance(GEO.brick[0].id); deb.setVisibleAt(i, false); deb.setColorAt(i, _v4); }
  const dM = deb._matricesTexture.image.data, dC = deb._colorsTexture.image.data; deb.visible = false; let debLive = 0; for (const t of [deb._matricesTexture, deb._indirectTexture, deb._colorsTexture]) if (t) t.needsUpdate = true;

  // ---- state (structure of arrays)
  const F = () => new Float32Array(N), px = F(), py = F(), pz = F(), vx = F(), vy = F(), vz = F(), qx = F(), qy = F(), qz = F(), qw = F().fill(1), wx = F(), wy = F(), wz = F(), hx = F(), hy = F(), hz = F(), hTop = F(), rad = F(), bnd = F(), im = F(), iI = F(), re = F(), mu = F(), dr = F(), ad = F(), fl = F(), sl = F(), sc = F(), ttl = F();
  const st = new Uint8Array(N), ball = new Uint8Array(N), sup = new Uint8Array(N), ty = new Uint8Array(N), seq = new Int32Array(N); let clock = 1, awake = 0, live = 0; const names = Object.keys(PHYS);
  const HB = 1024, head = new Int16Array(HB), next = new Int16Array(N), CELL = 1.9, big = new Int16Array(N); let nBig = 0;
  const cellOf = (x, z) => ((Math.imul(x, 73856093) ^ Math.imul(z, 19349663)) >>> 0) & (HB - 1);
  const cols = []; // static boxes

  function meshOf(i) { return i < nBox ? box : i < D0 ? tube : null; }
  function free(i) { if (!st[i]) return; if (st[i] === 2) nudge(px[i], py[i], pz[i], bnd[i] + 1); st[i] = 0; live--; const m = meshOf(i); if (m) { const s = (i < nBox ? i : i - nBox) * 16; m.m.instanceMatrix.array.fill(0, s, s + 16); m.dirty = true; } else { deb.setVisibleAt(i - D0, false); if (--debLive === 0 && !payLive) deb.visible = false; } }
  // things that were leaning on something that is gone start moving again
  function nudge(x, y, z, r) { for (let j = 0; j < N; j++) if (st[j] === 2 && py[j] > y - .1) { const a = px[j] - x, b = py[j] - y, c = pz[j] - z; if (a * a + b * b + c * c < (r + rad[j]) * (r + rad[j])) { st[j] = 1; sl[j] = 0; } } }
  function take(pool) {
    const [a, b] = POOL[pool]; let best = -1, bs = -1e9; const cz = ctx.camera ? ctx.camera.matrixWorld.elements[14] : 0;
    for (let i = a; i < b; i++) { if (!st[i]) return i; const s = (clock - seq[i]) + (pz[i] > cz + 4 ? 1e6 : 0) + (st[i] === 2 ? 60 : 0) - (rad[i] > 1.2 ? 40 : 0); if (s > bs) { bs = s; best = i; } }
    free(best); return best;
  }
  const upTo = (m, i) => { if (i + 1 > m.top) { m.top = i + 1; m.m.count = m.top; } m.m.visible = true; m.dirty = true; };

  function spawn(type, pos, vel, o = {}) {
    if (type === 'smoke' || !PHYS[type]) type = 'present'; const ph = PHYS[type], isP = type === 'present' || type === 'bigPresent'; let pool = 2, i, s = 1, X, Y, Z, v = 0;
    if (isP) {
      const bigP = type === 'bigPresent'; s = o.size ?? (bigP ? rng.range(2.5, 4) : .5 + .8 * Math.pow(rng(), 1.25)); let k = rng(); const cy = nCyl && !bigP && !o.dims && (o.shape === 'tube' || (!o.shape && k < .13)); s *= .5; // half size
      if (o.dims) { X = o.dims[0] / 2; Y = o.dims[1] / 2; Z = o.dims[2] / 2; } else if (cy) { X = Z = s * .92; Y = s * rng.range(.75, 1.25); } else if (bigP || k < .55) { X = s * rng.range(.9, 1.08); Y = s * rng.range(.78, 1.05); Z = s * rng.range(.9, 1.08); } else if (k < .8) { X = s * rng.range(1.25, 1.65); Y = s * rng.range(.5, .7); Z = s * rng.range(.8, 1); } else { X = s * .66; Y = s * rng.range(1.15, 1.5); Z = s * .66; }
      const u = Math.min(X, Z, Y * 1.25) * .5 + Math.cbrt(X * Y * Z) * .5; pool = cy ? 1 : 0; i = take(pool); const m = meshOf(i), a = pool ? i - nBox : i, paper = o.paper ?? Math.floor(rng() * 6), rib = o.ribbon ?? rng.pick(PAPER_RIB[paper]);
      m.dim.setXYZW(a, X, Y, Z, u); m.skin.setXYZW(a, paper, rib, rng(), o.density ?? (bigP ? .35 : 0)); m.dim.needsUpdate = m.skin.needsUpdate = true; upTo(m, a); sc[i] = 1; hTop[i] = Y + u * .28; rad[i] = Math.cbrt(X * Y * Z) * 1.06; s = u;
    } else {
      i = take(2); const list = GEO[type]; v = (o.variant ?? Math.floor(rng() * list.length)) % list.length; if (type === 'hat' && o.variant === undefined) v = 0; const g = list[v];
      s = o.size ? o.size / (2 * Math.max(...g.h)) : { ornament: rng.range(.24, .5), candyCane: rng.range(.55, .95), coalChunk: rng.range(.2, .62), plank: rng.range(.7, 1.5), shingle: rng.range(.8, 1.3), brick: rng.range(.9, 1.4), snowball: rng.range(.2, .4), hat: 1, toy: rng.range(.75, 1.15) }[type];
      X = g.h[0] * s; Y = g.h[1] * s; Z = g.h[2] * s; if (ph[5]) X = Y = Z = s; hTop[i] = Y; rad[i] = Math.max(.12, Math.cbrt(X * Y * Z) * (type === 'plank' ? 1 : 1.0)); sc[i] = s;
      const d = i - D0, c = o.color !== undefined ? _col.set(o.color) : type === 'ornament' ? _col.set(rng.pick(BRIGHT)) : type === 'plank' ? _col.set(rng.pick([0x8a5a36, 0x9b6b42, 0x6e4a33, 0xb9b3a8, 0x7a5236])) : type === 'shingle' ? _col.set(rng.pick([0xffffff, 0xcdb7b0, 0xb8c4d8])) : type === 'brick' ? _col.set(rng.pick([0xffffff, 0xd8a890, 0xc9b0a8])) : _col.set(0xffffff);
      dC[d * 4] = c.r; dC[d * 4 + 1] = c.g; dC[d * 4 + 2] = c.b; dC[d * 4 + 3] = ctx.time - (o.cold ?? 0); deb._colorsTexture.needsUpdate = true; deb.setGeometryIdAt(d, g.id); deb.setVisibleAt(d, true); deb.visible = true; debLive++;
    }
    hx[i] = X; hy[i] = Y; hz[i] = Z; bnd[i] = Math.hypot(X, Math.max(Y, hTop[i]), Z); const mass = Math.max(.02, 8 * X * Y * Z * ph[4]); im[i] = 1 / mass; iI[i] = 1 / (mass * (X * X + Y * Y + Z * Z) * .3); re[i] = ph[0]; mu[i] = ph[1]; dr[i] = ph[2]; ad[i] = ph[3]; ball[i] = ph[5]; ty[i] = names.indexOf(type);
    px[i] = pos.x; py[i] = pos.y; pz[i] = pos.z; vx[i] = vel ? vel.x : 0; vy[i] = vel ? vel.y : 0; vz[i] = vel ? vel.z : 0; fl[i] = (o.floorY ?? 0) - (isP ? .05 * s : .02); ttl[i] = o.ttl ?? 1e9;
    let a = rng() * 2 - 1, b = rng() * 6.283, c = rng() * 6.283; if (o.upright) { qx[i] = qz[i] = 0; qy[i] = Math.sin(b / 2); qw[i] = Math.cos(b / 2); } else { const r1 = Math.sqrt((1 - a) / 2), r2 = Math.sqrt((1 + a) / 2); qx[i] = r1 * Math.sin(b); qy[i] = r1 * Math.cos(b); qz[i] = r2 * Math.sin(c); qw[i] = r2 * Math.cos(c); }
    const sp = o.spin ?? Math.min(13, 2.5 + 4 / Math.max(.25, bnd[i])) * rng.range(.5, 1.2); if (o.ang) { wx[i] = o.ang.x; wy[i] = o.ang.y; wz[i] = o.ang.z; } else { a = rng() * 2 - 1; b = rng() * 6.283; c = Math.sqrt(1 - a * a); wx[i] = Math.cos(b) * c * sp; wy[i] = a * sp * .6; wz[i] = Math.sin(b) * c * sp; }
    st[i] = 1; sl[i] = 0; sup[i] = 0; seq[i] = clock++; live++; write(i); if (pool === 2) deb._matricesTexture.needsUpdate = true; return i;
  }
  const _col = new THREE.Color(), _p = new THREE.Vector3(), _v = new THREE.Vector3(), _d = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();

  function shoot(types, pos, o, n) {
    _d.set(0, 1, 0); if (o.dir) _d.copy(o.dir).normalize(); _a.set(Math.abs(_d.y) > .9 ? 1 : 0, Math.abs(_d.y) > .9 ? 0 : 1, 0).cross(_d).normalize(); _b.copy(_d).cross(_a); const sp = o.spread ?? .5, sd = o.speed ?? 12, J = o.jitter ?? .6;
    for (let k = 0; k < n; k++) { const th = Math.sqrt(rng()) * sp * 1.45, ph = rng() * 6.283, s = sd * rng.range(.55, 1.15), st2 = Math.sin(th), ct = Math.cos(th); const type = typeof types === 'string' ? types : types[Math.floor(rng() * types.length)];
      _v.copy(_d).multiplyScalar(ct * s).addScaledVector(_a, st2 * Math.cos(ph) * s).addScaledVector(_b, st2 * Math.sin(ph) * s); _p.set(pos.x + (rng() - .5) * J * 2, pos.y + (rng() - .5) * J * 2, pos.z + (rng() - .5) * J * 2); spawn(type, _p, _v, o); }
  }
  const queue = Array.from({ length: 24 }, () => ({ on: false, pos: new THREE.Vector3(), types: null, o: null, left: 0, rate: 0, acc: 0 }));
  function burst(type, pos, o = {}) {
    if (type === 'mix') type = ['present', 'present', 'present', 'present', 'ornament', 'candyCane', 'toy']; const want = o.n ?? 12, n = Math.max(1, Math.round(want * SCALE_N * (1 - .18 * (ctx.shed || 0))));
    if (o.dur > 0) { const q = queue.find((e) => !e.on); if (q) { q.on = true; q.pos.copy(pos); q.types = type; q.o = o; q.left = n; q.rate = n / o.dur; q.acc = 1; return; } }
    shoot(type, pos, o, n);
  }
  let lastBlast = -9; const lastPos = new THREE.Vector3();
  function blast(pos, radius, strength = 1) {
    lastBlast = ctx.time; lastPos.copy(pos);
    for (let i = 0; i < N; i++) { if (st[i] !== 1 && st[i] !== 2) continue; const dx = px[i] - pos.x, dy = py[i] - pos.y + 1, dz = pz[i] - pos.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d > radius) continue;
      const k = 1 - d / radius, light = Math.min(1.5, Math.pow(im[i], .16)), s = strength * 11 * k * (.6 + .4 * k) * light * (.75 + .5 * rng()), l = 1 / Math.max(.6, d); st[i] = 1; sl[i] = 0; vx[i] += dx * l * s; vy[i] += Math.abs(dy * l) * s * .6 + s * .62; vz[i] += dz * l * s; wx[i] += (rng() - .5) * s * 1.4; wy[i] += (rng() - .5) * s; wz[i] += (rng() - .5) * s * 1.4; }
  }

  // ---- drawing
  function write(i) {
    const x = qx[i], y = qy[i], z = qz[i], w = qw[i], s = sc[i]; let A, o; if (i < nBox) { A = box.m.instanceMatrix.array; o = i * 16; box.dirty = true; } else if (i < D0) { A = tube.m.instanceMatrix.array; o = (i - nBox) * 16; tube.dirty = true; } else { A = dM; o = (i - D0) * 16; }
    const x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx2 = w * x2, wy2 = w * y2, wz2 = w * z2;
    A[o] = (1 - yy - zz) * s; A[o + 1] = (xy + wz2) * s; A[o + 2] = (xz - wy2) * s; A[o + 4] = (xy - wz2) * s; A[o + 5] = (1 - xx - zz) * s; A[o + 6] = (yz + wx2) * s; A[o + 8] = (xz + wy2) * s; A[o + 9] = (yz - wx2) * s; A[o + 10] = (1 - xx - yy) * s; A[o + 12] = px[i]; A[o + 13] = py[i]; A[o + 14] = pz[i]; A[o + 15] = 1;
  }

  // ---- solver
  function step(h) {
    const GH = G * (.2 + .8 * (ctx.route?.place?.gravity ?? 1)) * h; const press = awake > AWAKE ? 1 + 5 * (awake - AWAKE) / AWAKE : 1; awake = 0; head.fill(-1); nBig = 0;
    for (let i = 0; i < N; i++) { const s = st[i]; if (!s) continue; if (s === 1) { awake++;
        vy[i] -= GH; const f = 1 / (1 + dr[i] * h), g = 1 / (1 + ad[i] * h); vx[i] *= f; vy[i] *= f; vz[i] *= f; wx[i] *= g; wy[i] *= g; wz[i] *= g; px[i] += vx[i] * h; py[i] += vy[i] * h; pz[i] += vz[i] * h; sup[i] = 0;
        const ax = wx[i] * h * .5, ay = wy[i] * h * .5, az = wz[i] * h * .5, x = qx[i], y = qy[i], z = qz[i], w = qw[i]; let nx = x + ax * w + ay * z - az * y, ny = y + ay * w + az * x - ax * z, nz = z + az * w + ax * y - ay * x, nw = w - ax * x - ay * y - az * z; const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + nw * nw); qx[i] = nx * l; qy[i] = ny * l; qz[i] = nz * l; qw[i] = nw * l; }
      if (rad[i] * 2 > CELL) big[nBig++] = i; else { const c = cellOf(Math.floor(px[i] / CELL), Math.floor(pz[i] / CELL)); next[i] = head[c]; head[c] = i; } }
    for (let i = 0; i < N; i++) { if (st[i] !== 1) continue; const cx = Math.floor(px[i] / CELL), cz = Math.floor(pz[i] / CELL);
      if (rad[i] * 2 > CELL) { for (let j = 0; j < N; j++) if (j !== i && st[j] && (st[j] === 2 || rad[j] * 2 <= CELL || j > i)) pair(i, j, h); }
      else { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let j = head[cellOf(cx + a, cz + b)]; j >= 0; j = next[j]) if (j !== i && (st[j] === 2 || j > i)) pair(i, j, h); for (let k = 0; k < nBig; k++) if (st[big[k]] === 2) pair(i, big[k], h); }
      if (cols.length) walls(i); }
    for (let i = 0; i < N; i++) { if (st[i] !== 1) continue; ground(i, h);
      const v2 = vx[i] * vx[i] + vy[i] * vy[i] + vz[i] * vz[i], w2 = (wx[i] * wx[i] + wy[i] * wy[i] + wz[i] * wz[i]) * rad[i] * rad[i]; if (sup[i] && v2 + w2 < .16 * press) { sl[i] += h; if (sl[i] > .35 / press) { st[i] = 2; vx[i] = vy[i] = vz[i] = wx[i] = wy[i] = wz[i] = 0; } else { const k = 1 - 5 * h; wx[i] *= k; wy[i] *= k; wz[i] *= k; vx[i] *= k; vz[i] *= k; } } else sl[i] = Math.max(0, sl[i] - h * 2); }
  }
  function pair(i, j, h) {
    const dx = px[i] - px[j], dy = py[i] - py[j], dz = pz[i] - pz[j], R = rad[i] + rad[j], d2 = dx * dx + dy * dy + dz * dz; if (d2 >= R * R || d2 < 1e-8) return;
    const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, pen = R - d; const rx = vx[i] - vx[j], ry = vy[i] - vy[j], rz = vz[i] - vz[j], vn = rx * nx + ry * ny + rz * nz; let slept = st[j] === 2;
    if (slept && (vn < -2.2 * Math.max(.5, Math.sqrt(im[i] / im[j])) || pen > R * .3)) { st[j] = 1; sl[j] = 0; slept = false; }
    const a = im[i], b = slept ? 0 : im[j], k = 1 / (a + b), cr = Math.min(.09, Math.max(0, pen - .015) * .3) * k; px[i] += nx * cr * a; py[i] += ny * cr * a; pz[i] += nz * cr * a; if (b) { px[j] -= nx * cr * b; py[j] -= ny * cr * b; pz[j] -= nz * cr * b; }
    if (ny > .25) sup[i] = 1; else if (ny < -.25 && b) sup[j] = 1;
    if (vn < 0) { const e = vn < -2 ? .22 : 0, jn = -(1 + e) * vn * k, tx = rx - vn * nx, ty2 = ry - vn * ny, tz = rz - vn * nz, tl = Math.sqrt(tx * tx + ty2 * ty2 + tz * tz), jt = tl > 1e-4 ? Math.min(.7 * jn + .02 / k, tl * k * .6) / tl : 0; const Jx = nx * jn - tx * jt, Jy = ny * jn - ty2 * jt, Jz = nz * jn - tz * jt; vx[i] += Jx * a; vy[i] += Jy * a; vz[i] += Jz * a; if (b) { vx[j] -= Jx * b; vy[j] -= Jy * b; vz[j] -= Jz * b; }
      const q = -rad[i] * iI[i] * jt * .8; wx[i] += -(ny * tz - nz * ty2) * q; wy[i] += -(nz * tx - nx * tz) * q; wz[i] += -(nx * ty2 - ny * tx) * q; if (b) { const u = -rad[j] * iI[j] * jt * .8; wx[j] += -(ny * tz - nz * ty2) * u; wy[j] += -(nz * tx - nx * tz) * u; wz[j] += -(nx * ty2 - ny * tx) * u; } }
  }
  function walls(i) { for (let k = 0; k < cols.length; k++) { const c = cols[k], dx = px[i] - c.x, dz = pz[i] - c.z, ox = c.hw + rad[i] * .8 - Math.abs(dx), oz = c.hd + rad[i] * .8 - Math.abs(dz); if (ox <= 0 || oz <= 0 || py[i] > c.top) continue; if (ox < oz) { const s = dx < 0 ? -1 : 1; px[i] += s * Math.min(ox, .4); if (vx[i] * s < 0) vx[i] *= -.35; } else { const s = dz < 0 ? -1 : 1; pz[i] += s * Math.min(oz, .4); if (vz[i] * s < 0) vz[i] *= -.35; } } }
  function hitAt(i, x, y, z, e) { // impulse at a contact point (offset from the centre), ground normal up
    const a = im[i], b = iI[i], vn = vy[i] + wz[i] * x - wx[i] * z; if (vn >= 0) return; const jn = -(1 + (vn < -1.6 ? e : 0)) * vn / (a + b * (x * x + z * z)); vy[i] += jn * a; wx[i] -= b * jn * z; wz[i] += b * jn * x;
    const tx = vx[i] + wy[i] * z - wz[i] * y, tz = vz[i] + wx[i] * y - wy[i] * x, tl = Math.sqrt(tx * tx + tz * tz); if (tl < 1e-5) return; const jt = Math.min(mu[i] * jn, tl / (a + b * (x * x + y * y + z * z))) / tl, Jx = -tx * jt, Jz = -tz * jt; vx[i] += Jx * a; vz[i] += Jz * a; wx[i] += b * y * Jz; wy[i] += b * (z * Jx - x * Jz); wz[i] -= b * y * Jx;
  }
  const bursts = []; let nb = 0;
  function ground(i, h) {
    const f = fl[i]; if (py[i] - bnd[i] > f) return;
    if (ball[i]) { const p = f + hx[i] - py[i]; if (p <= 0) return; if (names[ty[i]] === 'snowball' && vy[i] < -1.5) { if (nb < 16) bursts[nb++] = i; return; } py[i] += p * .8; hitAt(i, 0, -hx[i], 0, re[i]); sup[i] = 1; const k = 1 - 1.1 * h; wx[i] *= k; wy[i] *= k; wz[i] *= k; return; }
    const x = qx[i], y = qy[i], z = qz[i], w = qw[i], a0 = 2 * (x * y + w * z), a1 = 1 - 2 * (x * x + z * z), a2 = 2 * (y * z - w * x), Y = a1 < 0 ? hTop[i] : hy[i], ext = Math.abs(a0) * hx[i] + Math.abs(a1) * Y + Math.abs(a2) * hz[i], p = f + ext - py[i]; if (p <= 0) return;
    const b0 = 1 - 2 * (y * y + z * z), b1 = 2 * (x * y - w * z), b2 = 2 * (x * z + w * y), c0 = 2 * (x * z - w * y), c1 = 2 * (y * z + w * x), c2 = 1 - 2 * (x * x + y * y), lim = f + .012 - py[i];
    for (let q = 0; q < 8; q++) { const X = q & 1 ? hx[i] : -hx[i], T = q & 2 ? hTop[i] : -hy[i], Z = q & 4 ? hz[i] : -hz[i], cy = a0 * X + a1 * T + a2 * Z; if (cy < lim) hitAt(i, b0 * X + b1 * T + b2 * Z, cy, c0 * X + c1 * T + c2 * Z, re[i]); }
    py[i] += Math.min(p * .6, .25); sup[i] = 1; const k = 1 - 1.4 * h, k2 = 1 - .9 * h; wx[i] *= k; wy[i] *= k; wz[i] *= k; vx[i] *= k2; vz[i] *= k2;
  }

  // ---- explosion light on whatever is near
  const fls = Array.from({ length: 4 }, () => ({ t: -99, dur: 1, r: 1, c: new THREE.Color(), k: 0 })); let fi = 0;
  function glow(pos, { color = 0xffb648, power = 3, radius = 26, dur = 1.6 } = {}) { const n = fi++ % 4, f = fls[n]; f.t = ctx.time; f.dur = dur; f.r = radius; f.c.set(color); f.k = power; U.uFl.value[n].set(pos.x, pos.y, pos.z, radius); }
  ctx.bus?.on('hit', (e) => { if (!e?.pos) return; const coal = e.kind === 'coal'; glow(e.pos, coal ? { color: 0xff5a14, power: 5, radius: 22, dur: 1.1 } : { color: 0xffc052, power: 4, radius: 30, dur: 2.6 }); });
  ctx.bus?.on('shock', (e) => { if (!e?.pos) return; const at = ctx.time; if (at - lastBlast > .12 || lastPos.distanceToSquared(e.pos) > 64) blast(e.pos, e.radius ?? 14, (e.strength ?? 1) * .8); if (e.kind === 'big') glow(e.pos, { color: 0xffc052, power: 7, radius: 90, dur: 5 }); });

  // ---- payloads: the thing Santa throws
  let payLive = 0; const pays = { gift: [], coal: [], big: [] }; const tailGeo = tails(); const tailMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uDir: { value: new THREE.Vector3(0, 0, 1) }, uSc: { value: 1 }, uCol: { value: new THREE.Vector3() }, uT: { value: 0 }, uO: { value: new THREE.Vector3() } }]),
    vertexShader: `uniform vec3 uDir, uO; uniform float uSc, uT; varying vec2 vS; varying vec3 vN2; varying float vFogDepth;\n#include <common>\n#include <bend_pars>\nvoid main(){ float u = position.x, k = position.z; vec3 up = abs(uDir.y) > .95 ? vec3(1.,0.,0.) : vec3(0.,1.,0.); vec3 s = normalize(cross(uDir, up)), t = cross(s, uDir); float ph = k*2.4, a = u*7.-uT*12.+ph, am = u*(1.25-.35*u); vec3 p = uO + uDir*(.55+u*4.) + s*(sin(a)*.42*am + (k-.5)*(.55+1.1*u)) + t*(cos(a*.7+ph)*.36*am+.2); float tw = sin(a*.6+ph)*.7+(k-.5)*.6; vec3 w = normalize(s*cos(tw)+t*sin(tw)); p = uO + (p-uO)*uSc; p += w*position.y*.27*uSc*(1.-.2*u); vN2 = normalize(cross(w, uDir + s*cos(a)*1.1 - t*sin(a*.7+ph)*.7)); vS = vec2(u, position.y); vec4 mvPosition = viewMatrix*vec4(bendWorld(p),1.); vFogDepth = -mvPosition.z; gl_Position = projectionMatrix*mvPosition; }`,
    fragmentShader: `uniform vec3 uCol; varying vec2 vS; varying vec3 vN2;\n#include <common>\n#include <fog_pars_fragment>\nvoid main(){ vec3 n = vN2/max(length(vN2), 1e-4); float l = abs(n.y)*.6+.22+.8*pow(abs(dot(n, normalize(vec3(.45,.75,.48)))),14.); l *= mix(1., .62, smoothstep(.62,.72,abs(vS.y))*(1.-smoothstep(.8,.9,abs(vS.y))))*(.94+.06*sin(vS.y*31.)); gl_FragColor = vec4(uCol*l*1.35, 1.);\n#include <fog_fragment>\n}` });
  function tails() { const P = [], I = [], n = Q ? 20 : 10; for (const k of [0, 1]) { const b = P.length / 3; for (let i = 0; i <= n; i++) { const u = i / n; P.push(u, -1, k, i === n ? u - .075 : u, 0, k, u, 1, k); if (i < n) { const a = b + i * 3; I.push(a, a + 1, a + 4, a, a + 4, a + 3, a + 1, a + 2, a + 5, a + 1, a + 5, a + 4); } } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return g; }
  const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _z = new THREE.Vector3(), UPV = new THREE.Vector3(0, 1, 0);
  const swell = (p, t) => { const g = ctx.route?.place?.parcel ?? 1; if (g === 1 || p.kind === 'big') return 1; const u = Math.min(1, Math.max(0, (t - .06) / .62)); return 1 + (g - 1) * u * u * (3 - 2 * u); }; // elfvillage.js: he did not adjust the size, and on the way down that starts to show
  function mkPay(kind, idx) {
    const p = { kind, on: false, idx, last: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, -1), t0: 0, seen: 0, axis: new THREE.Vector3(1, 0, 0), size: 1, yaw: 0 };
    if (kind !== 'coal') { p.tail = new THREE.Mesh(tailGeo, tailMat.clone()); p.tail.frustumCulled = false; p.tail.visible = false; scene.add(p.tail); }
    p.api = { move(pos, t01 = 0) {
        if (!p.on) return; const T = ctx.time - p.t0; if (p.seen++) { _d.subVectors(pos, p.last); if (_d.lengthSq() > 1e-6) { _d.normalize(); p.dir.lerp(_d, .35).normalize(); } } p.last.copy(pos); p.axis.crossVectors(UPV, p.dir); if (p.axis.lengthSq() < .01) p.axis.set(1, 0, 0); p.axis.normalize();
        const sat = kind === 'big' && (p.sat || (p.seen === 1 && t01 >= 1)); if (sat && !p.sat) { p.sat = true; p.tail.visible = false; p.yaw = .5; } // the big one has landed: jelly wobble, then it just sits there
        const pop = sat ? 1 : Math.min(1, T / .16), sw = swell(p, t01), k = p.size * sw * (.35 + .65 * (1 - (1 - pop) * (1 - pop)) + .16 * Math.sin(pop * Math.PI)), u1 = 1 - Math.min(1, t01), spin = kind === 'big' ? -6.283 * u1 * u1 * (1 + .4 * u1) : T * (kind === 'coal' ? 7.5 : 9.5); _q.setFromAxisAngle(p.axis, spin); _q2.setFromAxisAngle(UPV, p.yaw); _q.multiply(_q2);
        if (kind === 'coal') { _m.compose(pos, _q, _s.setScalar(k * .8)); _m.toArray(dM, (nDeb + p.idx) * 16); deb._matricesTexture.needsUpdate = true; (ctx.fx?.lumpTrail ?? ctx.fx?.coal?.lumpTrail)?.(pos, p.dir, p); }
        else if (sat) { const w = Math.exp(-T * 3.6) * Math.cos(T * 15) * .3 + .012 * Math.sin(T * 2.1), sy = 1 - w, sx = 1 + w * .55; _a.copy(pos); _a.y = p.hy * sy; _q.setFromAxisAngle(p.axis.set(0, 0, 1), Math.sin(T * 11) * Math.exp(-T * 3) * .07).multiply(_q2); _m.compose(_a, _q, _s.set(sx, sy, sx)); _m.toArray(hero.m.instanceMatrix.array, p.idx * 16); hero.dirty = true; }
        else { _m.compose(pos, _q, _s.setScalar(k / p.size)); _m.toArray(hero.m.instanceMatrix.array, p.idx * 16); hero.dirty = true; const u = p.tail.material.uniforms; u.uO.value.copy(pos); u.uDir.value.copy(p.dir).negate(); u.uT.value = ctx.time; u.uSc.value = p.size * .72 * pop * Math.sqrt(sw); }
      }, end() { if (!p.on) return; p.on = false; payLive--; if (kind === 'coal') { deb.setVisibleAt(nDeb + p.idx, false); if (!payLive && !debLive) deb.visible = false; } else { hero.m.instanceMatrix.array.fill(0, p.idx * 16, p.idx * 16 + 16); hero.dirty = true; p.tail.visible = false; } } };
    return p;
  }
  for (let i = 0; i < 6; i++) pays.gift.push(mkPay('gift', i)); pays.big.push(mkPay('big', 6)); for (let i = 0; i < nPay; i++) pays.coal.push(mkPay('coal', i));
  function payload(kind) {
    if (kind !== 'coal' && kind !== 'big') kind = 'gift'; const L = pays[kind]; let p = L.find((e) => !e.on); if (!p) { p = L.reduce((a, b) => (a.t0 < b.t0 ? a : b)); p.api.end(); } p.on = true; payLive++; p.t0 = ctx.time; p.seen = 0; p.yaw = kind === 'big' ? .5 : rng() * 6.283; p.puff = 0;
    if (kind === 'coal') { p.size = 1; const d = nDeb + p.idx; deb.setGeometryIdAt(d, GEO.coalChunk[2].id); deb.setVisibleAt(d, true); dC[d * 4 + 3] = 1e7; deb._colorsTexture.needsUpdate = true; deb.visible = true; dM.fill(0, d * 16, d * 16 + 16); }
    else { const b = kind === 'big', h = b ? 4.5 : .82, paper = b ? 0 : rng.int(0, 2), rib = b ? 0 : [1, 1, 0][paper] ?? 0; p.size = h; p.sat = false; p.hy = h * .96; hero.dim.setXYZW(p.idx, h, h * (b ? .96 : .9), h, h * (b ? 1.2 : 1.05)); hero.skin.setXYZW(p.idx, paper, paper === 0 ? 0 : rib, rng(), b ? .6 : 0); hero.dim.needsUpdate = hero.skin.needsUpdate = true; hero.m.instanceMatrix.array.fill(0, p.idx * 16, p.idx * 16 + 16); upTo(hero, p.idx); p.tail.visible = true; const c = RIBBONS[paper === 0 ? 0 : rib]; p.tail.material.uniforms.uCol.value.set(c.r, c.g, c.b); }
    return p.api;
  }

  const flush = (m) => { if (!m || !m.dirty) return; m.dirty = false; const a = m.m.instanceMatrix; m.range.start = 0; m.range.count = m.top * 16; a.updateRanges.length = 0; a.updateRanges.push(m.range); a.needsUpdate = true; };
  let warm = 5; const warmers = [box, tube, hero].filter(Boolean); // compile everything while the title is up: empty draws, then hide again
  function heat() { warm--; const on = warm > 0; for (const m of warmers) { if (!m.top) { m.m.count = on ? 1 : 0; m.m.visible = on; } } if (!debLive && !payLive) { deb.setVisibleAt(0, on); if (on) dM.fill(0, 0, 16); deb.visible = on; } for (const L of [pays.gift, pays.big]) for (const p of L) if (!p.on) { p.tail.visible = on; p.tail.material.uniforms.uSc.value = 0; } }
  let sweep = 0; const stats = { ms: 0, awake: 0, live: 0 };
  function update(dt) {
    if (warm > 0) heat(); U.uTime.value = ctx.time; for (let k = 0; k < 4; k++) { const f = fls[k], u = (ctx.time - f.t) / f.dur, a = u < 0 || u > 1 ? 0 : f.k * (1 - u) * (1 - u); U.uFlC.value[k].set(f.c.r * a, f.c.g * a, f.c.b * a); } const sun = ctx.sky?.sun; if (sun?.position) U.uMoonD.value.copy(sun.position).sub(sun.target?.position ?? _z.set(0, 0, 0)).normalize(); U.uEnvK.value = scene.environment ? .45 : 1;
    const t0 = performance.now(); if (dt > 0) {
      for (const q of queue) if (q.on) { q.acc += q.rate * dt; const k = Math.min(q.left, Math.floor(q.acc)); if (k > 0) { shoot(q.types, q.pos, q.o, k); q.acc -= k; q.left -= k; if (q.left <= 0) q.on = false; } }
      const n = dt > .055 ? 3 : dt > .0225 ? 2 : 1, h = Math.min(dt, .1) / n; nb = 0; for (let k = 0; k < n; k++) step(h); let any = false; for (let i = 0; i < N; i++) if (st[i] === 1) { write(i); if (i >= D0) any = true; ttl[i] -= dt; if (ttl[i] < 0) free(i); } if (any) deb._matricesTexture.needsUpdate = true;
      for (let k = 0; k < nb; k++) { const i = bursts[k]; if (!st[i]) continue; _p.set(px[i], fl[i] + .2, pz[i]); free(i); ctx.fx?.snowPuff?.(_p, { radius: 1.2, power: .4 }); (ctx.fx?.snowPuff ? 0 : ctx.fx?.snowPop?.(_p)); }
      const cz = ctx.camera ? ctx.camera.matrixWorld.elements[14] : 0; for (let k = 0; k < 24; k++) { sweep = (sweep + 1) % N; if (st[sweep] && pz[sweep] > cz + 40 && ctx.run?.active) free(sweep); } // left behind
    }
    flush(box); flush(tube); flush(hero); if (payLive === 0 && hero.m.visible && warm <= 0) hero.m.visible = false; stats.ms += (performance.now() - t0 - stats.ms) * .1; stats.awake = awake; stats.live = live;
  }
  function collider(c) { cols.push(c); return () => { const k = cols.indexOf(c); if (k >= 0) cols.splice(k, 1); }; }
  function clear() { for (let i = 0; i < N; i++) free(i); for (const q of queue) q.on = false; }
  return { spawn, burst, blast, payload, glow, collider, clear, update, stats, pos: (i, o) => o.set(px[i], py[i], pz[i]), alive: (i) => st[i] > 0, uniforms: U, group: [box.m, deb] };
}
