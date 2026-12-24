// Small mesh-painting kit: builds merged geometries whose vertices carry a painted base colour, baked AO,
// sway weight, emissive strength, tint mask, snow amount, variant group and a light channel.
import * as THREE from 'three';
import { makeRng } from '../../core/ctx.js';

const _c = new THREE.Color(); const cache = new Map();
export function lin(h) { if (Array.isArray(h)) return h; let r = cache.get(h); if (!r) { _c.set(h); r = [_c.r, _c.g, _c.b]; cache.set(h, r); } return r; }
export const mix = (a, b, t) => a + (b - a) * t;
export const clamp01 = (x) => x < 0 ? 0 : x > 1 ? 1 : x;
export const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const h3 = (x, y, z) => { const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return n - Math.floor(n); };
export function vn(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z); let u = x - xi, v = y - yi, w = z - zi;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w); const L = mix;
  return L(L(L(h3(xi, yi, zi), h3(xi + 1, yi, zi), u), L(h3(xi, yi + 1, zi), h3(xi + 1, yi + 1, zi), u), v),
    L(L(h3(xi, yi, zi + 1), h3(xi + 1, yi, zi + 1), u), L(h3(xi, yi + 1, zi + 1), h3(xi + 1, yi + 1, zi + 1), u), v), w);
}
// light channels
export const CH = { NONE: 0, ALARM: 2, BULB: 3, WINDOW: 4, LAMP: 5, GLOSS: 6, WATER: 7 };

// The same shape at a lower level of detail: fewer segments, no bevels, parts smaller than `min` metres left out.
const LOD = { k: 1, min: 0 };
export function atDetail(k, min, make) { LOD.k = k; LOD.min = min; try { return make(); } finally { LOD.k = 1; LOD.min = 0; } }
const sg = (n, lo = 3) => LOD.k >= 1 ? n : Math.max(Math.min(lo, n), Math.round(n * LOD.k));

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _s = new THREE.Vector3(), _nm = new THREE.Matrix3();

export function smoothNormals(geo) {
  const p = geo.attributes.position, idx = geo.index, map = new Map(), acc = [], key = new Int32Array(p.count);
  for (let i = 0; i < p.count; i++) { const k = Math.round(p.getX(i) * 2e3) + '_' + Math.round(p.getY(i) * 2e3) + '_' + Math.round(p.getZ(i) * 2e3); let j = map.get(k); if (j === undefined) { j = acc.length; acc.push([0, 0, 0]); map.set(k, j); } key[i] = j; }
  const n = idx ? idx.count : p.count, g = (k) => idx ? idx.getX(k) : k;
  for (let t = 0; t < n; t += 3) {
    const a = g(t), b = g(t + 1), c = g(t + 2);
    const ax = p.getX(a), ay = p.getY(a), az = p.getZ(a), ux = p.getX(b) - ax, uy = p.getY(b) - ay, uz = p.getZ(b) - az, wx = p.getX(c) - ax, wy = p.getY(c) - ay, wz = p.getZ(c) - az;
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    for (const i of [a, b, c]) { const q = acc[key[i]]; q[0] += nx; q[1] += ny; q[2] += nz; }
  }
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const q = acc[key[i]], l = Math.hypot(...q) || 1; out[i * 3] = q[0] / l; out[i * 3 + 1] = q[1] / l; out[i * 3 + 2] = q[2] / l; }
  geo.setAttribute('normal', new THREE.BufferAttribute(out, 3)); return geo;
}

export class Sculpt {
  constructor(seed = 1) { this.rng = makeRng(seed); this.p = []; this.n = []; this.c = []; this.f = []; this.v = []; this.i = []; this.count = 0; this.sway = null; this.variant = 0; }
  // one raw vertex
  vert(x, y, z, nx, ny, nz, col, ao = 1, sway = 0, emit = 0, tint = 0, snow = 0, vr = this.variant, ch = 0) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(col[0], col[1], col[2], ao); this.f.push(sway, emit, tint, snow); this.v.push(vr, ch); return this.count++;
  }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  // paint and merge any BufferGeometry
  add(geo, o = {}) {
    if (o.lump) {
      const p = geo.attributes.position, nn = geo.attributes.normal, [amp, fr, sd = 0] = o.lump;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = (vn(x * fr + sd, y * fr + sd * 1.7, z * fr + 9) - 0.5) * 2 * amp; p.setXYZ(i, x + nn.getX(i) * d, y + nn.getY(i) * d, z + nn.getZ(i) * d); }
      smoothNormals(geo);
    }
    if (o.warp) { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const r = o.warp(p.getX(i), p.getY(i), p.getZ(i)); p.setXYZ(i, r[0], r[1], r[2]); } smoothNormals(geo); }
    if (o.m) _m.copy(o.m); else { const a = o.at || [0, 0, 0], r = o.rot || [0, 0, 0], s = o.scl === undefined ? [1, 1, 1] : typeof o.scl === 'number' ? [o.scl, o.scl, o.scl] : o.scl; _m.compose(_v.set(a[0], a[1], a[2]), _q.setFromEuler(_e.set(r[0], r[1], r[2])), _s.set(s[0], s[1], s[2])); }
    _nm.getNormalMatrix(_m); const flip = _m.determinant() < 0;
    const pa = geo.attributes.position, na = geo.attributes.normal, base = this.count, P = [];
    let lo = 1e9, hi = -1e9, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < pa.count; i++) { _v.fromBufferAttribute(pa, i).applyMatrix4(_m); _n.fromBufferAttribute(na, i).applyMatrix3(_nm).normalize(); P.push(_v.x, _v.y, _v.z, _n.x, _n.y, _n.z); if (_v.y < lo) lo = _v.y; if (_v.y > hi) hi = _v.y; if (_v.x < x0) x0 = _v.x; if (_v.x > x1) x1 = _v.x; if (_v.z < z0) z0 = _v.z; if (_v.z > z1) z1 = _v.z; }
    if (LOD.min > 0) { const e = [x1 - x0, hi - lo, z1 - z0].sort((a, b) => b - a); if (Math.sqrt(e[0] * e[1]) < LOD.min) return this; }
    const col = lin(o.col ?? 0xffffff), top = lin(o.top ?? o.col ?? 0xffffff), ao = o.ao || [0.62, 1], sw = o.sway ?? this.sway, sn = o.snow ?? 0, emit = o.emit || 0, tint = o.tint || 0, vr = o.v ?? this.variant, ch = o.ch || 0, h = Math.max(1e-4, hi - lo);
    for (let i = 0; i < pa.count; i++) {
      const k = i * 6, x = P[k], y = P[k + 1], z = P[k + 2], nx = P[k + 3], ny = P[k + 4], nz = P[k + 5], t = (y - lo) / h;
      const c = o.paint ? o.paint(x, y, z, nx, ny, nz, t) : mix3(col, top, t);
      const a = mix(ao[0], ao[1], t) * (0.86 + 0.14 * ny);
      const sv = typeof sn === 'function' ? sn(x, y, z, nx, ny, nz) : sn === 'up' ? smooth(0.15, 0.85, ny) : sn;
      this.vert(x, y, z, nx, ny, nz, c, a, typeof sw === 'function' ? sw(x, y, z) : (sw || 0), emit, tint, sv, vr, ch);
    }
    const ix = geo.index, n = ix ? ix.count : pa.count;
    for (let t = 0; t < n; t += 3) { const a = base + (ix ? ix.getX(t) : t), b = base + (ix ? ix.getX(t + 1) : t + 1), c = base + (ix ? ix.getX(t + 2) : t + 2); if (flip) this.i.push(a, c, b); else this.i.push(a, b, c); }
    return this;
  }
  // geometry holding only one personality (variant 0 parts are shared by all)
  only(v) {
    const T = new Sculpt(1), map = new Int32Array(this.count).fill(-1);
    for (let t = 0; t < this.i.length; t += 3) {
      const a = this.v[this.i[t] * 2]; if (a !== 0 && a !== v) continue;
      for (let k = 0; k < 3; k++) { const i = this.i[t + k]; if (map[i] < 0) { map[i] = T.count++; T.p.push(this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]); T.n.push(this.n[i * 3], this.n[i * 3 + 1], this.n[i * 3 + 2]); T.c.push(...this.c.slice(i * 4, i * 4 + 4)); T.f.push(...this.f.slice(i * 4, i * 4 + 4)); T.v.push(0, this.v[i * 2 + 1]); } T.i.push(map[i]); }
    }
    return T.build();
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('aCol', new THREE.Float32BufferAttribute(this.c, 4)); g.setAttribute('aFx', new THREE.Float32BufferAttribute(this.f, 4)); g.setAttribute('aVar', new THREE.Float32BufferAttribute(this.v, 2));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere(); g.userData.tris = this.i.length / 3; return g;
  }
}

// ---- primitives ----
export const sphere = (r, w = 10, h = 7) => new THREE.SphereGeometry(r, sg(w, 5), sg(h, 3));
export const ico = (r, d = 1) => new THREE.IcosahedronGeometry(r, LOD.k < 1 ? 0 : d);
export const octa = (r) => LOD.k < 1 ? tetra(r) : new THREE.OctahedronGeometry(r, 0);
export const tetra = (r) => new THREE.TetrahedronGeometry(r * 1.3, 0);
// a dish cut from an ellipsoid around +Z: smooth-rimmed bellies, eyes, patches
export const dish = (rx, ry, rz, open, seg = 14, rings = 3) => { const g = new THREE.SphereGeometry(1, sg(seg, 6), sg(rings, 2), 0, Math.PI * 2, 0, open); g.rotateX(Math.PI / 2); g.scale(rx, ry, rz); return smoothNormals(g); };
// candy-striped tube along a planar path(t) -> [x, y]; stripes are slanted and crisp
export function candy(S, path, { n = 12, r = 0.08, seg = 7, slant = 0.02, a = 0xfff4ea, b = 0xd8182a, emit = 0, every = 1, ch = 6 }) {
  if (LOD.k < 1) { n = Math.max(6, Math.round(n * (every > 1 ? 0.5 : 0.75))); every = 1; seg = 4; slant = 0; }
  const A = lin(a), B = lin(b), ring = (i, col) => { const out = []; for (let j = 0; j < seg; j++) { const q = j / seg * Math.PI * 2, t = clamp01(i / n + slant * Math.sin(q) * (i === 0 || i === n ? 0 : 1)), p = path(t), p2 = path(Math.min(1, t + 0.01)), p1 = path(Math.max(0, t - 0.01)), dx = p2[0] - p1[0], dy = p2[1] - p1[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, c = Math.cos(q), s = Math.sin(q), y = p[1] + ny * c * r; out.push(S.vert(p[0] + nx * c * r, y, s * r, nx * c, ny * c, s, col, 0.86 + 0.18 * ny * c, S.sway ? S.sway(p[0], y, 0) : 0, emit, 0, 0, S.variant, ch)); } return out; };
  for (let i = 0; i < n; i++) { const col = Math.floor(i / every) & 1 ? B : A, x = ring(i, col), y = ring(i + 1, col); for (let j = 0; j < seg; j++) { const k = (j + 1) % seg; S.quad(x[j], y[j], y[k], x[k]); } }
}
export const cyl = (rt, rb, h, s = 8, open = false, hs = 1) => new THREE.CylinderGeometry(rt, rb, h, sg(s, 4), sg(hs, 1), open || LOD.k < 0.4);
export const cone = (r, h, s = 8, open = false) => new THREE.ConeGeometry(r, h, sg(s, 4), 1, open || LOD.k < 1);
export const torus = (r, t, rs = 5, ts = 12, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, sg(rs, 3), sg(ts, 6), arc);
export const disc = (r, s = 14) => { const g = new THREE.CircleGeometry(r, sg(s, 6)); g.rotateX(-Math.PI / 2); return g; };
export const plane = (w, h) => new THREE.PlaneGeometry(w, h);
export const boxS = (w, h, d, a = 1, b = 1, c = 1) => new THREE.BoxGeometry(w, h, d, sg(a, 2), sg(b, 1), sg(c, 2));
export const lathe = (pts, s = 12) => { if (LOD.k < 0.6 && pts.length > 6) pts = pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1); s = sg(s, 5); return lathe0(pts, s); };
const lathe0 = (pts, s) => smoothNormals(new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), s));
// chamfered box, 44 tris, smooth bevels. tx/tz scale the top (taper), ox shifts the top
export function bbox(w, h, d, b = 0.05, tx = 1, tz = 1, ox = 0, oz = 0) {
  if (LOD.k < 1) { const g = new THREE.BoxGeometry(w, h, d), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * tx + ox); p.setZ(i, p.getZ(i) * tz + oz); } g.computeVertexNormals(); return g; }
  const H = [w / 2, h / 2, d / 2], pos = [], nor = [], idx = [], id = {};
  b = Math.min(b, H[0] * 0.95, H[1] * 0.95, H[2] * 0.95);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) for (let a = 0; a < 3; a++) {
    const s = [sx, sy, sz], p = [0, 1, 2].map((k) => s[k] * (H[k] - (k === a ? 0 : b))); const n = [0, 0, 0]; n[a] = s[a];
    const up = (p[1] / H[1] + 1) / 2; p[0] = p[0] * mix(1, tx, up) + ox * up; p[2] = p[2] * mix(1, tz, up) + oz * up;
    id[sx + ',' + sy + ',' + sz + ',' + a] = pos.length / 3; pos.push(...p); nor.push(...n);
  }
  const I = (s, a) => id[s[0] + ',' + s[1] + ',' + s[2] + ',' + a];
  const T = (a, b2, c, ref) => { const A = pos.slice(a * 3, a * 3 + 3), B = pos.slice(b2 * 3, b2 * 3 + 3), C = pos.slice(c * 3, c * 3 + 3); const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]]; const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; if (n[0] * ref[0] + n[1] * ref[1] + n[2] * ref[2] < 0) idx.push(a, c, b2); else idx.push(a, b2, c); };
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const o = [0, 1, 2].filter((k) => k !== a); const c = (x, y) => { const q = [0, 0, 0]; q[a] = s; q[o[0]] = x; q[o[1]] = y; return I(q, a); }; const r = [0, 0, 0]; r[a] = s; const v = [c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)]; T(v[0], v[1], v[2], r); T(v[0], v[2], v[3], r); }
  for (let e = 0; e < 3; e++) { const [a, b2] = [0, 1, 2].filter((k) => k !== e); for (const sa of [-1, 1]) for (const sb of [-1, 1]) { const c = (se, f) => { const q = [0, 0, 0]; q[e] = se; q[a] = sa; q[b2] = sb; return I(q, f); }; const r = [0, 0, 0]; r[a] = sa; r[b2] = sb; T(c(-1, a), c(1, a), c(1, b2), r); T(c(-1, a), c(1, b2), c(-1, b2), r); } }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) T(I([sx, sy, sz], 0), I([sx, sy, sz], 1), I([sx, sy, sz], 2), [sx, sy, sz]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
// tube along points [[x,y,z]...]; r number or fn(t)
export function tube(pts, r, seg = 6, cap = true) {
  if (LOD.k < 1) { seg = 3; cap = false; if (pts.length > 3) pts = pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1); }
  const pos = [], idx = [], n = pts.length, up = new THREE.Vector3(), T = new THREE.Vector3(), B = new THREE.Vector3(), N = new THREE.Vector3(0.3, 0.2, 1).normalize();
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    if (Math.abs(T.dot(N)) > 0.95) N.set(T.y, T.z, T.x); B.crossVectors(T, N).normalize(); up.crossVectors(B, T).normalize(); N.copy(up);
    const rr = typeof r === 'function' ? r(i / (n - 1)) : r;
    for (let j = 0; j < seg; j++) { const q = j / seg * Math.PI * 2, c = Math.cos(q) * rr, s = Math.sin(q) * rr; pos.push(pts[i][0] + up.x * c + B.x * s, pts[i][1] + up.y * c + B.y * s, pts[i][2] + up.z * c + B.z * s); }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg, c = a + seg, d = b + seg; idx.push(a, b, d, a, d, c); }
  if (cap) { const e = pos.length / 3; pos.push(...pts[n - 1]); for (let j = 0; j < seg; j++) idx.push((n - 1) * seg + j, (n - 1) * seg + (j + 1) % seg, e); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return smoothNormals(g);
}
// make a closed shell face outward whatever way its rings were wound
function outward(pos, idx) { let v = 0; for (let t = 0; t < idx.length; t += 3) { const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3]; v += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]); } if (v < 0) for (let t = 0; t < idx.length; t += 3) { const k = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = k; } return idx; }
// skin rings (arrays of [x,y,z], same length, closed) into a solid with end caps
export function loft(rings, caps = true) {
  if (LOD.k < 1 && rings[0].length === 12) rings = rings.map((r) => r.filter((_, j) => j % 3 !== 1)); // rounded corners become chamfers
  const pos = [], idx = [], m = rings[0].length; for (const r of rings) for (const p of r) pos.push(...p);
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m, c = a + m, d = b + m; idx.push(a, c, d, a, d, b); }
  if (caps) for (const e of [0, rings.length - 1]) { const c = [0, 0, 0]; for (const p of rings[e]) { c[0] += p[0] / m; c[1] += p[1] / m; c[2] += p[2] / m; } const k = pos.length / 3; pos.push(...c); for (let j = 0; j < m; j++) { const a = e * m + j, b = e * m + (j + 1) % m; if (e === 0) idx.push(k, b, a); else idx.push(k, a, b); } }
  for (let t = 0; t < (rings.length - 1) * m * 6; t += 3) { /* sides and caps share one winding before the volume test */ } outward(pos, idx);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return smoothNormals(g);
}
