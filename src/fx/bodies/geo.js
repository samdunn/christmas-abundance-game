// Geometry for everything that tumbles. Two families:
//  - presents: "9-slice" geometry. position = anchor in [-1,1]^3 (times the half size), aOff = offset times the uniform size, so bevels, ribbon
//    width and bow keep their proportions on any box. aInfo = (part 0 paper / 1 ribbon / 2 bow, uv axis, ao, spare)
//  - painted things (toys, planks, coal...): plain geometry with vertex colours. aPbr = (roughness, metalness, tint mask, pattern id), aX = pattern coords
import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';

// ---------------------------------------------------------------- presents
class Slice {
  constructor() { this.a = []; this.o = []; this.n = []; this.f = []; this.i = []; this.c = 0; }
  v(ax, ay, az, ox, oy, oz, nx, ny, nz, part, axis, ao) { this.a.push(ax, ay, az); this.o.push(ox, oy, oz); this.n.push(nx, ny, nz); this.f.push(part, axis, ao, 0); return this.c++; }
  tri(a, b, c) { // wind it to agree with the vertex normals
    const A = this.a, O = this.o, N = this.n, P = (i, k) => A[i * 3 + k] + O[i * 3 + k];
    const ux = P(b, 0) - P(a, 0), uy = P(b, 1) - P(a, 1), uz = P(b, 2) - P(a, 2), vx = P(c, 0) - P(a, 0), vy = P(c, 1) - P(a, 1), vz = P(c, 2) - P(a, 2);
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const d = nx * (N[a * 3] + N[b * 3] + N[c * 3]) + ny * (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) + nz * (N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]);
    if (d >= 0) this.i.push(a, b, c); else this.i.push(a, c, b);
  }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  build() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.a, 3)); g.setAttribute('aOff', new THREE.Float32BufferAttribute(this.o, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('aInfo', new THREE.Float32BufferAttribute(this.f, 4)); g.setIndex(this.i);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); g.boundingBox = new THREE.Box3(new THREE.Vector3(-1e6, -1e6, -1e6), new THREE.Vector3(1e6, 1e6, 1e6));
    return g;
  }
}

const AX = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
function sliceBox(b, bev) {
  // vertex of face (axis f, sign s) at the corner (signs per axis)
  const fv = (f, sg) => { const o = [0, 0, 0]; for (let k = 0; k < 3; k++) if (k !== f) o[k] = -bev * sg[k]; const n = AX[f]; return b.v(sg[0], sg[1], sg[2], o[0], o[1], o[2], n[0] * sg[f], n[1] * sg[f], n[2] * sg[f], 0, f, sg[1] > 0 ? 1 : .82); };
  const id = {};
  for (let f = 0; f < 3; f++) for (let q = 0; q < 8; q++) { const sg = [q & 1 ? 1 : -1, q & 2 ? 1 : -1, q & 4 ? 1 : -1]; id[f + '_' + q] = fv(f, sg); }
  for (let f = 0; f < 3; f++) for (const s of [0, 1]) { const u = (f + 1) % 3, w = (f + 2) % 3; const q = (a, c) => (s << f) | (a << u) | (c << w); b.quad(id[f + '_' + q(0, 0)], id[f + '_' + q(1, 0)], id[f + '_' + q(1, 1)], id[f + '_' + q(0, 1)]); }
  if (bev > 0) {
    for (let f = 0; f < 3; f++) { const g = (f + 1) % 3, w = (f + 2) % 3; for (const s of [0, 1]) for (const t of [0, 1]) { const q0 = (s << f) | (t << g), q1 = q0 | (1 << w); b.quad(id[f + '_' + q0], id[f + '_' + q1], id[g + '_' + q1], id[g + '_' + q0]); } }
    for (let q = 0; q < 8; q++) b.tri(id['0_' + q], id['1_' + q], id['2_' + q]);
  }
}
// ribbon round the box: `run` is the axis it is wrapped about
function sliceBand(b, w, t, bev, sides) {
  for (const run of [2, 0]) { // about z (over top, ±x) then about x (over top, ±z)
    const out = run === 2 ? 0 : 2; const faces = [[1, 1], [out, 1], [1, -1], [out, -1]]; const ends = [];
    faces.forEach(([f, s], k) => {
      const other = f === 1 ? out : 1; const n = [0, 0, 0]; n[f] = s; const row = [];
      for (const e of [-1, 1]) { const pr = []; for (const side of [-1, 1]) { const a = [0, 0, 0], o = [0, 0, 0]; a[f] = s; o[f] = s * t; a[other] = e; o[other] = -e * bev + e * t; o[run] = side * w; pr.push(b.v(a[0], a[1], a[2], o[0], o[1], o[2], n[0], n[1], n[2], 1, f, side)); } row.push(pr); }
      b.quad(row[0][0], row[0][1], row[1][1], row[1][0]); ends.push({ f, s, other, row });
      if (sides) for (const side of [0, 1]) { const q = []; for (const e of [-1, 1]) for (const lo of [0, 1]) { const a = [0, 0, 0], o = [0, 0, 0], m = [0, 0, 0]; a[f] = s; o[f] = lo ? -.004 : s * t; a[other] = e; o[other] = -e * bev + (lo ? 0 : e * t); o[run] = side ? w : -w; m[run] = side ? 1 : -1; q.push(b.v(a[0], a[1], a[2], o[0], o[1], o[2], m[0], m[1], m[2], 1, f, .8)); } b.quad(q[0], q[1], q[3], q[2]); }
    });
    for (let k = 0; k < 4; k++) { const A = ends[k], B = ends[(k + 1) % 4]; const a = A.row[B.s > 0 ? 1 : 0], c = B.row[A.s > 0 ? 1 : 0]; b.quad(a[0], a[1], c[1], c[0]); }
  }
}
function strip(b, anchor, pts, part, notch) { // pts: {p,side,n,w,ao}
  const L = [], C = [], R = [];
  pts.forEach((q, i) => { const last = notch && i === pts.length - 1; const mk = (k, tilt) => { const nx = q.n[0] + q.side[0] * tilt, ny = q.n[1] + q.side[1] * tilt, nz = q.n[2] + q.side[2] * tilt, l = Math.hypot(nx, ny, nz) || 1; const back = last && k === 0 ? pts[i - 1].p : null; const x = back ? q.p[0] * .45 + back[0] * .55 : q.p[0], y = back ? q.p[1] * .45 + back[1] * .55 : q.p[1], z = back ? q.p[2] * .45 + back[2] * .55 : q.p[2]; const lift = k === 0 ? q.w * .10 : 0; return b.v(anchor[0], anchor[1], anchor[2], x + q.side[0] * k * q.w + q.n[0] * lift, y + q.side[1] * k * q.w + q.n[1] * lift, z + q.side[2] * k * q.w + q.n[2] * lift, nx / l, ny / l, nz / l, part, k, q.ao); };
    L.push(mk(-1, -.55)); C.push(mk(0, 0)); R.push(mk(1, .55)); });
  for (let i = 0; i < pts.length - 1; i++) { b.quad(L[i], C[i], C[i + 1], L[i + 1]); b.quad(C[i], R[i], R[i + 1], C[i + 1]); }
}
function sliceBow(b, seg, loops, tails, k = 1) {
  const A = [0, 1, 0];
  for (const lp of loops) { const cy = Math.cos(lp.yaw), sy = Math.sin(lp.yaw), ct = Math.cos(lp.tilt), st = Math.sin(lp.tilt), pts = [];
    const at = (u) => { const s = Math.sin(Math.PI * u), x = lp.L * Math.pow(s, .8), y = -.5 * lp.H * Math.sin(2 * Math.PI * u) * (u > .5 ? 1.15 : .8); return [x * ct - y * st, x * st + y * ct + .13]; };
    for (let i = 0; i <= seg; i++) { const u = .02 + .96 * i / seg, q = at(u), a = at(Math.max(0, u - .02)), c = at(Math.min(1, u + .02)); let tx = c[0] - a[0], ty = c[1] - a[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
      const s = Math.sin(Math.PI * u); pts.push({ p: [q[0] * cy * k, q[1] * k, q[0] * sy * k], side: [-sy, 0, cy], n: [ty * cy, -tx, ty * sy], w: k * lp.W * (.38 + .62 * Math.pow(s, .6)), ao: .42 + .58 * Math.pow(s, .7) }); }
    strip(b, A, pts, 2, false); }
  for (const tl of tails) { const cy = Math.cos(tl.yaw), sy = Math.sin(tl.yaw), pts = [], n = Math.max(3, seg - 2);
    for (let i = 0; i <= n; i++) { const u = i / n, r = .08 + tl.L * u, y = .05 + .11 * Math.abs(Math.sin(u * 5.4 + .5)) * (1 - .4 * u); const bend = Math.sin(u * 2.4) * tl.bend; pts.push({ p: [(r * cy - bend * sy) * k, y * k, (r * sy + bend * cy) * k], side: [-sy, 0, cy], n: [-.25 * Math.cos(u * 9) * cy, .95, -.25 * Math.cos(u * 9) * sy], w: k * (.10 + .05 * u), ao: .6 + .4 * u }); }
    strip(b, A, pts, 2, true); }
  // knot: a squashed ball
  const rs = seg > 6 ? 10 : 6, hs = seg > 6 ? 6 : 4, grid = [];
  for (let j = 0; j <= hs; j++) { const th = Math.PI * j / hs, row = []; for (let i = 0; i <= rs; i++) { const ph = 2 * Math.PI * i / rs, x = Math.sin(th) * Math.cos(ph), y = Math.cos(th), z = Math.sin(th) * Math.sin(ph); row.push(b.v(0, 1, 0, x * .17 * k, (.15 + y * .13) * k, z * .17 * k, x, y, z, 2, 0, .7 + .3 * y)); } grid.push(row); }
  for (let j = 0; j < hs; j++) for (let i = 0; i < rs; i++) b.quad(grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]);
}
const RING = (n, yaw, tilt, L, H, W) => Array.from({ length: n }, (_, i) => ({ yaw: yaw + i * 2 * Math.PI / n, tilt, L, H, W }));

export function presentGeo(lod) { // 0 phone, 1 normal, 2 hero (payload, THE BIG ONE)
  const b = new Slice(); const w = .19, t = .035;
  sliceBox(b, lod ? .07 : .05); sliceBand(b, w, t, lod ? .07 : .05, lod > 0);
  if (lod === 0) sliceBow(b, 4, [...RING(4, .5, .42, .92, .8, .3)], []);
  else if (lod === 1) sliceBow(b, 7, [...RING(4, .6, .34, .95, .74, .27), ...RING(2, 0, .95, .7, .62, .24)], [{ yaw: 2.5, L: .95, bend: .2 }, { yaw: 5.3, L: .9, bend: -.2 }]);
  else sliceBow(b, 18, [...RING(6, .35, .24, .98, .66, .24), ...RING(4, 0, .72, .8, .62, .22), ...RING(2, .8, 1.2, .54, .5, .19)], [{ yaw: 2.45, L: 1.15, bend: .24 }, { yaw: 5.35, L: 1.1, bend: -.24 }, { yaw: .75, L: .95, bend: .15 }]);
  return b.build();
}
export function cylinderGeo(lod) {
  const b = new Slice(), n = lod ? 22 : 12, bev = .07, w = .19, t = .035; const top = [], bot = [], hi = [], lo = [];
  for (let i = 0; i <= n; i++) { const a = 2 * Math.PI * i / n, c = Math.cos(a), s = Math.sin(a);
    hi.push(b.v(c, 1, s, 0, -bev, 0, c, 0, s, 0, 3, 1)); lo.push(b.v(c, -1, s, 0, bev, 0, c, 0, s, 0, 3, .8)); top.push(b.v(c, 1, s, -bev * c, 0, -bev * s, 0, 1, 0, 0, 1, 1)); bot.push(b.v(c, -1, s, -bev * c, 0, -bev * s, 0, -1, 0, 0, 1, .8)); }
  const ct = b.v(0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 1), cb = b.v(0, -1, 0, 0, 0, 0, 0, -1, 0, 0, 1, .8);
  for (let i = 0; i < n; i++) { b.quad(hi[i], hi[i + 1], lo[i + 1], lo[i]); b.quad(hi[i], hi[i + 1], top[i + 1], top[i]); b.quad(lo[i], lo[i + 1], bot[i + 1], bot[i]); b.tri(ct, top[i], top[i + 1]); b.tri(cb, bot[i], bot[i + 1]); }
  sliceBand(b, w, t, .05, lod > 0);
  sliceBow(b, lod ? 7 : 4, [...RING(4, .6, .34, .95, .74, .27), ...(lod ? RING(2, 0, .95, .7, .62, .24) : [])], []);
  return b.build();
}

// ---------------------------------------------------------------- painted things
const _c = new THREE.Color(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3();
// collects coloured parts into one indexed geometry
export class Paint {
  constructor() { this.P = []; this.N = []; this.C = []; this.R = []; this.X = []; this.I = []; this.c = 0; }
  add(g, col, o = {}) {
    const { p = [0, 0, 0], r = [0, 0, 0], s = 1, rough = .7, metal = 0, tint = 0, pat = 0, top = 1.14, bot = .6, x = null } = o;
    _m.compose(_p.fromArray(p), _q.setFromEuler(_e.set(r[0], r[1], r[2])), Array.isArray(s) ? _s.fromArray(s) : _s.setScalar(s));
    g = g.clone(); const lx = x ? null : g.attributes.position.clone(); g.applyMatrix4(_m); g.computeBoundingBox(); const bb = g.boundingBox, hh = Math.max(1e-4, bb.max.y - bb.min.y);
    const P = g.attributes.position, N = g.attributes.normal, X = g.attributes.aX; _c.set(col); const base = this.c;
    for (let i = 0; i < P.count; i++) { const ny = N.getY(i), h = (P.getY(i) - bb.min.y) / hh, k = bot + (top - bot) * (.55 * (ny * .5 + .5) + .45 * h);
      this.P.push(P.getX(i), P.getY(i), P.getZ(i)); this.N.push(N.getX(i), ny, N.getZ(i)); this.C.push(_c.r * k, _c.g * (k * .98 + .02), _c.b * (k * .92 + .08)); this.R.push(rough, metal, tint, pat);
      if (X) this.X.push(X.getX(i), X.getY(i), X.getZ(i), X.getW(i)); else this.X.push(lx.getX(i), lx.getY(i), lx.getZ(i), 0); }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.I.push(base + g.index.getX(i)); else for (let i = 0; i < P.count; i++) this.I.push(base + i);
    this.c += P.count; return this;
  }
  build(scale = 1) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.setAttribute('aPbr', new THREE.Float32BufferAttribute(this.R, 4)); g.setAttribute('aX', new THREE.Float32BufferAttribute(this.X, 4)); g.setIndex(this.I); if (scale !== 1) g.scale(scale, scale, scale); g.computeBoundingBox(); return g;
  }
}
// box with bevels and face normals, so the bevel catches one soft highlight
export function bevelBox(w, h, d, bev, jag = 0, rnd = null) {
  const P = [], N = [], I = [], H = [w / 2, h / 2, d / 2], id = {}; let c = 0; const jj = {};
  for (let f = 0; f < 3; f++) for (let q = 0; q < 8; q++) { const sg = [q & 1 ? 1 : -1, q & 2 ? 1 : -1, q & 4 ? 1 : -1]; const v = [0, 0, 0]; for (let k = 0; k < 3; k++) v[k] = sg[k] * (H[k] - (k === f ? 0 : bev)); if (jag) { const j = jj[q] ?? (jj[q] = [(rnd() - .5) * jag, (rnd() - .5) * jag * .4, (rnd() - .5) * jag * .4]); v[0] += j[0]; v[1] += j[1]; v[2] += j[2]; } P.push(...v); N.push(AX[f][0] * sg[0], AX[f][1] * sg[1], AX[f][2] * sg[2]); id[f + '_' + q] = c++; }
  const tri = (a, b2, e) => { const g = (i, k) => P[i * 3 + k]; const ux = g(b2, 0) - g(a, 0), uy = g(b2, 1) - g(a, 1), uz = g(b2, 2) - g(a, 2), vx = g(e, 0) - g(a, 0), vy = g(e, 1) - g(a, 1), vz = g(e, 2) - g(a, 2); const dd = (uy * vz - uz * vy) * (N[a * 3] + N[b2 * 3] + N[e * 3]) + (uz * vx - ux * vz) * (N[a * 3 + 1] + N[b2 * 3 + 1] + N[e * 3 + 1]) + (ux * vy - uy * vx) * (N[a * 3 + 2] + N[b2 * 3 + 2] + N[e * 3 + 2]); if (dd >= 0) I.push(a, b2, e); else I.push(a, e, b2); };
  const quad = (a, b2, e, g) => { tri(a, b2, e); tri(a, e, g); };
  for (let f = 0; f < 3; f++) for (const s of [0, 1]) { const u = (f + 1) % 3, v = (f + 2) % 3, q = (a, e) => (s << f) | (a << u) | (e << v); quad(id[f + '_' + q(0, 0)], id[f + '_' + q(1, 0)], id[f + '_' + q(1, 1)], id[f + '_' + q(0, 1)]); }
  for (let f = 0; f < 3; f++) { const g = (f + 1) % 3, v = (f + 2) % 3; for (const s of [0, 1]) for (const t of [0, 1]) { const q0 = (s << f) | (t << g), q1 = q0 | (1 << v); quad(id[f + '_' + q0], id[f + '_' + q1], id[g + '_' + q1], id[g + '_' + q0]); } }
  for (let q = 0; q < 8; q++) tri(id['0_' + q], id['1_' + q], id['2_' + q]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); return g;
}
const sph = (r, w = 10, h = 7) => new THREE.SphereGeometry(r, w, h);
const cyl = (a, b, h, n = 12) => new THREE.CylinderGeometry(a, b, h, n);

export function coalGeo(rng, points = 20, crackP = .34) { // a hard-edged lump (hull of scattered points); some creases are cracks: aX.xyz = distance to the nearest cracked edges, w = facet shade
  const pts = Array.from({ length: points }, (_, i) => { const u = 1 - 2 * (i + .3 + .4 * rng()) / points, a = i * 2.39996 + rng() * 1.1, s = Math.sqrt(Math.max(0, 1 - u * u)), r = .84 + .24 * rng(); return new THREE.Vector3(s * Math.cos(a) * r * 1.12, u * r * .92, s * Math.sin(a) * r); });
  const P = new ConvexGeometry(pts).attributes.position, E = new Map(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3(), key = (p) => p.x.toFixed(3) + ',' + p.y.toFixed(3) + ',' + p.z.toFixed(3);
  const hot = (p, q) => { const x = key(p), y = key(q), k = x < y ? x + '|' + y : y + '|' + x; if (!E.has(k)) E.set(k, rng() < crackP); return E.get(k); }; const pos = [], nor = [], ax = [];
  for (let i = 0; i < P.count; i += 3) { a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1); c.fromBufferAttribute(P, i + 2); n.copy(b).sub(a).cross(t.copy(c).sub(a)); const ar = n.length(); if (ar < 1e-6) continue; n.normalize(); const h = [hot(b, c) ? ar / b.distanceTo(c) : -1, hot(a, c) ? ar / a.distanceTo(c) : -1, hot(a, b) ? ar / a.distanceTo(b) : -1], sh = rng(); [a, b, c].forEach((p, k) => { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); ax.push(h[0] < 0 ? 9 : k === 0 ? h[0] : 0, h[1] < 0 ? 9 : k === 1 ? h[1] : 0, h[2] < 0 ? 9 : k === 2 ? h[2] : 0, sh); }); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aX', new THREE.Float32BufferAttribute(ax, 4)); return new Paint().add(g, 0x17161d, { rough: .3, metal: .0, pat: 1, top: 1.6, bot: .45 }).build();
}

export function plankGeo(rng) { // splintered at both ends
  const L = 1, h = .075, w = .2, n = 6, P = [], N = [], I = [], X = []; let c = 0; const v = (x, y, z, nx, ny, nz) => { P.push(x, y, z); N.push(nx, ny, nz); X.push(x, y, z, 0); return c++; };
  const e = []; for (const s of [-1, 1]) { const r = []; for (let i = 0; i <= n; i++) r.push(s * (L - .06 - (i % 2 ? .34 : .02) * (.35 + rng() * .85) * (s > 0 ? 1 : .6))); e.push(r); }
  for (const sy of [1, -1]) { const A = [], B = []; for (let i = 0; i <= n; i++) { const z = -w + 2 * w * i / n; A.push(v(e[0][i], sy * h, z, 0, sy, 0)); B.push(v(e[1][i], sy * h, z, 0, sy, 0)); } for (let i = 0; i < n; i++) sy > 0 ? I.push(A[i], A[i + 1], B[i + 1], A[i], B[i + 1], B[i]) : I.push(A[i], B[i + 1], A[i + 1], A[i], B[i], B[i + 1]); }
  for (const s of [0, n]) { const sz = s ? 1 : -1, z = sz * w, a = v(e[0][s], h, z, 0, .3, sz), b = v(e[1][s], h, z, 0, .3, sz), d = v(e[0][s], -h, z, 0, -.3, sz), f = v(e[1][s], -h, z, 0, -.3, sz); s ? I.push(a, d, f, a, f, b) : I.push(a, f, d, a, b, f); }
  const flat = c; for (const k of [0, 1]) for (let i = 0; i < n; i++) { const z0 = -w + 2 * w * i / n, z1 = z0 + 2 * w / n, sx = k ? 1 : -1, a = v(e[k][i], h, z0, sx, 0, 0), b = v(e[k][i + 1], h, z1, sx, 0, 0), d = v(e[k][i], -h, z0, sx, 0, 0), f = v(e[k][i + 1], -h, z1, sx, 0, 0); k ? I.push(a, b, f, a, f, d) : I.push(a, f, b, a, d, f); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aX', new THREE.Float32BufferAttribute(X, 4)); g.setIndex(I);
  const out = new Paint().add(g, 0xffffff, { rough: .82, tint: 1, pat: 3, top: 1.08, bot: .62 }).build(); const C = out.attributes.color; for (let i = flat; i < c; i++) C.setXYZ(i, 2.0, 1.55, 1.0); return out; // raw wood at the break
}
export const shingleGeo = (rng) => new Paint().add(bevelBox(.62, .09, .84, .025, .05, rng), 0x3d4560, { rough: .74, tint: .5, pat: 4, top: 1.35, bot: .55 }).add(bevelBox(.56, .05, .3, .02, .04, rng), 0xe9f1ff, { p: [0, .06, -.2], rough: .9 }).build();
export const brickGeo = (rng) => new Paint().add(bevelBox(.52, .25, .27, .035, .035, rng), 0xb4513a, { rough: .86, tint: .6, pat: 4, top: 1.2, bot: .6 }).build();
export function snowballGeo(rng, lod) { const g = new THREE.IcosahedronGeometry(1, lod ? 2 : 1); const P = g.attributes.position; for (let i = 0; i < P.count; i++) { _p.fromBufferAttribute(P, i); const k = 1 + .09 * Math.sin(_p.x * 5 + 1) * Math.sin(_p.y * 6) + .06 * Math.sin(_p.z * 9 + _p.x * 4); P.setXYZ(i, _p.x * k, _p.y * k, _p.z * k); N3(g, i, _p); } return new Paint().add(g, 0xeaf2ff, { rough: .92, top: 1.1, bot: .72 }).build(); }
const N3 = (g, i, p) => { _n.copy(p).normalize(); g.attributes.normal.setXYZ(i, _n.x, _n.y, _n.z); };
export function ornamentGeo(lod) {
  const b = new Paint(); b.add(sph(1, lod ? 22 : 12, lod ? 14 : 8), 0xffffff, { rough: .1, metal: .25, tint: 1, pat: 5, top: 1.1, bot: .7 });
  b.add(cyl(.26, .3, .3, lod ? 10 : 7), 0xffc24a, { p: [0, 1.06, 0], rough: .28, metal: .9 }); if (lod) b.add(new THREE.TorusGeometry(.17, .045, 5, 10), 0xffc24a, { p: [0, 1.36, 0], rough: .28, metal: .9 }); return b.build();
}
export function candyGeo(lod) {
  class Hook extends THREE.Curve { getPoint(t, o = new THREE.Vector3()) { const S = 1.7, R = .42, A = Math.PI * R * 1.12, T = S + A, d = t * T; if (d < S) return o.set(-R, -1.1 + d, 0); const a = Math.PI - (d - S) / R; return o.set(Math.cos(a) * R, -1.1 + S + Math.sin(a) * R, 0); } }
  const seg = lod ? 22 : 13, rad = lod ? 9 : 6, g = new THREE.TubeGeometry(new Hook(), seg, .17, rad, false); const P = g.attributes.position, uv = g.attributes.uv, X = new Float32Array(P.count * 4); for (let i = 0; i < P.count; i++) { X[i * 4] = uv.getX(i) * 7 + uv.getY(i); X[i * 4 + 1] = uv.getY(i); } g.setAttribute('aX', new THREE.BufferAttribute(X, 4));
  const b = new Paint(); b.add(g, 0xfff4ee, { rough: .2, pat: 2, top: 1.08, bot: .7 }); const h = new Hook(); for (const t of [0, 1]) { const e = h.getPoint(t); b.add(sph(.17, rad, 5), t ? 0xd8232a : 0xfff4ee, { p: [e.x, e.y, e.z], rough: .2 }); } return b.build();
}
export function hatGeo(kind, lod) {
  const n = lod ? 18 : 10, b = new Paint(); if (kind === 0) { b.add(cyl(.42, .37, .62, n), 0x1d1b24, { p: [0, .06, 0], rough: .55, top: 1.7 }).add(cyl(.66, .66, .06, n), 0x1d1b24, { p: [0, -.25, 0], rough: .55, top: 1.7 }).add(cyl(.395, .385, .16, n), 0xd8232a, { p: [0, -.14, 0], rough: .5 }); return b.build(); }
  const lat = [[.5, -.2], [.46, 0], [.34, .3], [.2, .58], [.07, .82]].map((q) => new THREE.Vector2(...q)); const cone = new THREE.LatheGeometry(lat, n); const P = cone.attributes.position; for (let i = 0; i < P.count; i++) { const y = P.getY(i); if (y > 0) P.setX(i, P.getX(i) + y * y * .55); } cone.computeVertexNormals();
  return b.add(cone, 0xd8232a, { rough: .8 }).add(new THREE.TorusGeometry(.48, .14, lod ? 8 : 5, n), 0xf6f3ee, { p: [0, -.2, 0], r: [Math.PI / 2, 0, 0], rough: .95 }).add(sph(.17, 9, 6), 0xf6f3ee, { p: [.42, .86, 0], rough: .95 }).build();
}
export function toyGeos(rng, lod) {
  const S = lod ? [12, 9] : [7, 5], n = lod ? 14 : 8, s = (r) => sph(r, S[0], S[1]), out = [];
  { const b = new Paint(), f = 0xc07a3c, l = 0xf0cd98, k = 0x231510; // teddy
    b.add(s(.42), f, { p: [0, -.16, 0], s: [1, 1.08, .9], rough: .95 }).add(s(.28), l, { p: [0, -.16, .19], s: [1, 1.15, .8], rough: .95 }).add(s(.37), f, { p: [0, .42, .03], s: [1.08, .96, 1], rough: .95 }).add(s(.17), l, { p: [0, .34, .34], s: [1.15, .85, .8], rough: .95 }).add(s(.062), k, { p: [0, .4, .48], s: [1.3, 1, 1], rough: .2 });
    for (const q of [-1, 1]) b.add(s(.14), f, { p: [q * .3, .72, 0], s: [1, 1, .6], rough: .95 }).add(s(.08), l, { p: [q * .3, .72, .06], s: [1, 1, .6], rough: .95 }).add(s(.05), k, { p: [q * .14, .5, .345], rough: .1, top: 2 }).add(s(.16), f, { p: [q * .48, .0, .1], s: [1.35, .85, .85], r: [0, 0, q * .7], rough: .95 }).add(s(.19), f, { p: [q * .27, -.54, .22], s: [.85, .85, 1.35], rough: .95 }).add(s(.1), l, { p: [q * .27, -.54, .44], s: [1, 1, .4], rough: .95 }).add(cyl(.02, .13, .2, 6), 0xd8232a, { p: [q * .1, .13, .38], r: [0, 0, q * -1.57], rough: .5 });
    out.push(b.build(1.05)); }
  { const b = new Paint(), t = 0x2fb0b8, r = 0xd8322e, y = 0xffc23c, g = 0xc6cede; // tin robot
    b.add(bevelBox(.72, .66, .5, .06), t, { p: [0, -.08, 0], rough: .35, metal: .35 }).add(bevelBox(.54, .42, .44, .06), r, { p: [0, .52, 0], rough: .35, metal: .35 }).add(bevelBox(.44, .26, .06, .02), 0x2a2f45, { p: [0, -.02, .25], rough: .4 }).add(cyl(.02, .02, .2, 5), g, { p: [0, .82, 0], rough: .3, metal: .8 }).add(s(.075), y, { p: [0, .95, 0], rough: .3 });
    for (const q of [-1, 1]) b.add(cyl(.105, .105, .06, n), y, { p: [q * .13, .56, .23], r: [1.57, 0, 0], rough: .3, pat: 6 }).add(cyl(.035, .035, .07, 6), 0x15151c, { p: [q * .13, .56, .24], r: [1.57, 0, 0], rough: .3 }).add(cyl(.09, .09, .5, n), g, { p: [q * .47, -.1, 0], r: [.25, 0, q * .12], rough: .3, metal: .7 }).add(s(.14), r, { p: [q * .5, -.38, .07], rough: .35, metal: .3 }).add(bevelBox(.24, .3, .36, .04), r, { p: [q * .2, -.55, .04], rough: .35, metal: .35 }).add(s(.05), q < 0 ? r : y, { p: [q * .12, .0, .29], rough: .3 });
    b.add(bevelBox(.3, .05, .04, .012), 0x15151c, { p: [0, .4, .225] }); out.push(b.build(1.05)); }
  { const b = new Paint(), y = 0xffc81e; // duck
    b.add(s(.5), y, { p: [0, -.2, -.05], s: [.92, .78, 1.15], rough: .25 }).add(s(.34), y, { p: [0, .36, .22], rough: .25 }).add(s(.18), 0xff7a1c, { p: [0, .3, .56], s: [1, .42, 1], rough: .3 }).add(s(.2), y, { p: [0, .08, -.6], s: [.8, .9, 1], r: [-.7, 0, 0], rough: .25 });
    for (const q of [-1, 1]) b.add(s(.055), 0x14121a, { p: [q * .15, .46, .47], rough: .08, top: 2 }).add(s(.25), 0xffb60f, { p: [q * .42, -.13, -.1], s: [.4, .75, 1.3], rough: .25 });
    b.add(cyl(.01, .24, .4, n), 0xd8232a, { p: [0, .8, .16], r: [-.25, 0, .12], rough: .8 }).add(new THREE.TorusGeometry(.23, .07, 5, n), 0xf6f3ee, { p: [0, .62, .2], r: [1.3, 0, 0], rough: .95 }).add(s(.08), 0xf6f3ee, { p: [-.03, 1.02, .1], rough: .95 }); out.push(b.build(1.02)); }
  { const b = new Paint(), r = 0xd42a2e, g = 0x1f7a4d, y = 0xffc23c, k = 0x23222c; // train
    b.add(cyl(.27, .27, .78, n), g, { p: [0, .02, .22], r: [1.57, 0, 0], rough: .35, metal: .15 }).add(cyl(.285, .285, .08, n), y, { p: [0, .02, .58], r: [1.57, 0, 0], rough: .3, metal: .7 }).add(bevelBox(.62, .72, .5, .05), r, { p: [0, .16, -.38], rough: .4 }).add(bevelBox(.76, .09, .64, .03), g, { p: [0, .56, -.38], rough: .4 }).add(bevelBox(.6, .14, 1.24, .03), k, { p: [0, -.27, 0], rough: .6 }).add(cyl(.15, .09, .3, n), k, { p: [0, .4, .4], rough: .4 }).add(cyl(.16, .16, .05, n), y, { p: [0, .56, .4], rough: .3, metal: .7 }).add(s(.1), y, { p: [0, .3, .1], rough: .3, metal: .7 }).add(bevelBox(.5, .16, .16, .04), r, { p: [0, -.34, .7], r: [.5, 0, 0], rough: .4 }).add(s(.08), 0xfff0b8, { p: [0, .1, .64], pat: 6 });
    for (const q of [-1, 1]) for (const z of [-.4, .06, .44]) b.add(cyl(.19, .19, .08, n), r, { p: [q * .34, -.36, z], r: [0, 0, 1.57], rough: .4 }).add(cyl(.07, .07, .1, 7), y, { p: [q * .35, -.36, z], r: [0, 0, 1.57], rough: .3, metal: .6 }); out.push(b.build(1.0)); }
  { const b = new Paint(), r = 0xcf2430, y = 0xffc23c, w = 0xfff1da; // drum
    b.add(cyl(.5, .5, .56, lod ? 20 : 12), r, { rough: .4 }).add(cyl(.545, .545, .1, lod ? 20 : 12), y, { p: [0, .28, 0], rough: .3, metal: .6 }).add(cyl(.545, .545, .1, lod ? 20 : 12), y, { p: [0, -.28, 0], rough: .3, metal: .6 }).add(cyl(.47, .47, .03, lod ? 20 : 12), w, { p: [0, .33, 0], rough: .7, bot: .95 });
    const k = lod ? 10 : 6; for (let i = 0; i < k; i++) { const a = i / k * 6.283; b.add(cyl(.022, .022, .5, 4), w, { p: [Math.cos(a) * .51, 0, Math.sin(a) * .51], r: [0, -a, (i % 2 ? 1 : -1) * .0], rough: .6 }); }
    for (const q of [-1, 1]) b.add(cyl(.03, .035, .8, 6), 0xd9a35c, { p: [q * .12, .42, 0], r: [1.57, q * .5, 0], rough: .6 }).add(s(.065), 0xd9a35c, { p: [q * .12 + Math.sin(q * .5) * .4, .42, Math.cos(q * .5) * .4], rough: .6 }); out.push(b.build(1.05)); }
  return out;
}
