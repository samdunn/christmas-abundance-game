// Only arithmetic, no page and no graphics card: the worker (core/bakery.js) builds the houses with it. build(), which makes a mesh of it, is in houseBase.js.
import { Vector3, Matrix4, Color } from '../core/tiny.js';

export const BULB_COLORS = [0xff2d2d, 0x2dff62, 0xffc02d, 0x2dd8ff, 0xff3dd0];

/* ================================================================================================
   Geo: a small mesh builder. Chamfered boxes, tubes, lathes, balls, all with painted vertex colours,
   metre-scaled uvs and a "misc" attribute (x = texture layer, y = emissive strength, z = blink phase, w = sway).
   ================================================================================================ */
const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z), _p = V(), _n = V(), _col = new Color(), _m = new Matrix4();
export class Geo {
  constructor() { this.P = []; this.N = []; this.U = []; this.C = []; this.X = []; this.H = []; this.L = []; this.I = []; this.M = new Matrix4(); this.st = []; this.color = [1, 1, 1]; this.pal = -1; this.lay = 0; this.em = 0; this.ph = 0; this.sway = 0; this.hg = null; this.shade = null; this.det = 0; this.T = []; this.BQ = []; this.FG = []; this.nf = 0; }
  mark(t) { if (!this.nf && this.det !== 1) this.FG.push(t); return this; } // triangles (vertex ids) that stand in for the part just built when the house is far away
  fine(v = 1) { this.det = v; return this; } // following triangles are small detail: left out of the distant version
  get tris() { return this.I.length / 3; }
  col(c, k = 1) { if (Array.isArray(c)) this.color = [c[0] * k, c[1] * k, c[2] * k]; else { _col.set(c); this.color = [_col.r * k, _col.g * k, _col.b * k]; } return this; }
  layer(l) { this.lay = l; return this; }
  glow(e = 0, ph = 0) { this.em = e; this.ph = ph; return this; }
  hinge(h) { this.hg = h; return this; } // [pivotX, pivotZ, angle] turns with uOpen
  push(m) { this.st.push(this.M.clone()); this.M.multiply(m); return this; }
  move(x, y, z, ry = 0, rx = 0, rz = 0, s = 1) { this.st.push(this.M.clone()); const n = typeof s === 'number'; this.M.multiply(_m.pose(x, y, z, rx, ry, rz, n ? s : s[0], n ? s : s[1], n ? s : s[2])); return this; }
  pop() { this.M = this.st.pop(); return this; }
  vert(x, y, z, nx, ny, nz, u, v, k = 1) {
    _p.set(x, y, z).applyMatrix4(this.M); _n.set(nx, ny, nz).transformDirection(this.M); let s = k; if (this.shade) s *= this.shade(_p, _n);
    this.P.push(_p.x, _p.y, _p.z); this.N.push(_n.x, _n.y, _n.z); this.U.push(u, v); this.C.push(this.color[0] * s, this.color[1] * s, this.color[2] * s); this.L.push(this.pal, s);
    this.X.push(this.lay, this.em, this.ph, this.sway); const h = this.hg; if (h) this.H.push(h[0], h[1], h[2], 1); else this.H.push(0, 0, 0, 0); return this.P.length / 3 - 1;
  }
  tri(a, b, c) { this.I.push(a, b, c); this.T.push(this.det); } quadI(a, b, c, d) { this.I.push(a, b, c, a, c, d); this.T.push(this.det, this.det); }
  // flat quad, corners counter-clockwise, uv in metres, optional subdivision
  quad(a, b, c, d, { nu = 1, nv = 1, k = [1, 1, 1, 1], uv = null, uo = 0, vo = 0 } = {}) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]; let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0]; let l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) { const f1 = [c[0] - b[0], c[1] - b[1], c[2] - b[2]], f2 = [d[0] - b[0], d[1] - b[1], d[2] - b[2]]; nx = f1[1] * f2[2] - f1[2] * f2[1]; ny = f1[2] * f2[0] - f1[0] * f2[2]; nz = f1[0] * f2[1] - f1[1] * f2[0]; l = Math.hypot(nx, ny, nz) || 1; } nx /= l; ny /= l; nz /= l;
    const lu = Math.max(Math.hypot(...e1), Math.hypot(c[0] - d[0], c[1] - d[1], c[2] - d[2])), lv = Math.max(Math.hypot(...e2), Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2])); const id = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const s = i / nu, t = j / nv, f = (q) => (a[q] * (1 - s) + b[q] * s) * (1 - t) + (d[q] * (1 - s) + c[q] * s) * t; const kk = (k[0] * (1 - s) + k[1] * s) * (1 - t) + (k[3] * (1 - s) + k[2] * s) * t; const U = uv ? uv[0] * (1 - s) + uv[2] * s : uo + s * lu, W = uv ? uv[1] * (1 - t) + uv[3] * t : vo + t * lv; id.push(this.vert(f(0), f(1), f(2), nx, ny, nz, U, W, kk)); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = j * (nu + 1) + i; this.quadI(id[q], id[q + 1], id[q + nu + 2], id[q + nu + 1]); } const z = id.length - 1; return this.mark([id[0], id[nu], id[z], id[0], id[z], id[z - nu]]);
  }
  tri3(a, b, c, k = 1) { const n = this.P.length / 3; this.mark([n, n + 1, n + 2]); const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; this.tri(this.vert(a[0], a[1], a[2], nx, ny, nz, 0, 0, k), this.vert(b[0], b[1], b[2], nx, ny, nz, 0, 0, k), this.vert(c[0], c[1], c[2], nx, ny, nz, 0, 0, k)); return this; }
  // trim that is only ever seen from the front: bevelled face and sides, no back (18 triangles, 6 with stick)
  panel(x, y, z, w, h, d, { c = Math.min(w, h) * .2, rz = 0, ry = 0, rx = 0, stick = false } = {}) {
    if (rz || ry || rx) this.move(x, y, z, ry, rx, rz), x = y = z = 0; const popIt = rz || ry || rx, X = w / 2, Y = h / 2, Z = d / 2; if (stick) c = 0; c = Math.min(c, X * .9, Y * .9, d * .9); const P = (sx, sy, i, zz) => [x + sx * (X - i), y + sy * (Y - i), z + zz]; const S = [[-1, -1], [1, -1], [1, 1], [-1, 1]], f = S.map(([a, b]) => P(a, b, c, Z)), o = S.map(([a, b]) => P(a, b, 0, Z - c)), b = S.map(([a, q]) => P(a, q, 0, -Z)), K = [.6, .92, 1.22, .92];
    this.quad(f[0], f[1], f[2], f[3], { k: [.82, .82, 1.06, 1.06] }); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, k = K[i]; if (stick && (w > h ? i % 2 : !(i % 2))) continue; if (c > .003) this.quad(o[i], o[j], f[j], f[i], { k: [k, k, k, k] }); this.quad(b[i], b[j], o[j], o[i], { k: [k * .85, k * .85, k, k] }); } if (popIt) this.pop(); return this;
  }
  // chamfered box centred on x,y,z
  box(x, y, z, w, h, d, { c = Math.min(w, h, d) * .18, ry = 0, rx = 0, rz = 0, top = 1.12, bot = .72, tx = 0, taper = 1, skip = '', ed = 'xyz' } = {}) { // ed: which edges get a bevel (x = edges running along x...)
    this.move(x, y, z, ry, rx, rz); const X = w / 2, Y = h / 2, Z = d / 2; c = Math.min(c, X * .98, Y * .98, Z * .98); const sg = [-1, 1];
    if (!this.nf && this.det !== 1 && Math.max(w * h, w * d, h * d) > .1) for (let a = 0; a < 3; a++) for (const s of sg) { if (a === 1 && s < 0 || skip.includes('xyz'[a] + (s > 0 ? '+' : '-'))) continue; // far stand-in: the plain box
      const q = a === 0 ? [[s * X, -Y, s * Z], [s * X, -Y, -s * Z], [s * X, Y, -s * Z], [s * X, Y, s * Z]] : a === 1 ? [[-X, Y, Z], [X, Y, Z], [X, Y, -Z], [-X, Y, -Z]] : [[-s * X, -Y, s * Z], [s * X, -Y, s * Z], [s * X, Y, s * Z], [-s * X, Y, s * Z]]; if ((a === 0 ? h * d : a === 1 ? w * d : w * h) < .1) continue;
      const id = q.map((v, i) => { const m = 1 + (taper - 1) * (v[1] / h + .5); return this.vert(v[0] * m, v[1], v[2] * m, a === 0 ? s : 0, a === 1 ? 1 : 0, a === 2 ? s : 0, tx + (i % 3 ? (a === 0 ? d : w) : 0), i > 1 ? (a === 1 ? d : h) : 0, a === 1 ? top : i < 2 ? bot : 1); }); this.mark([id[0], id[1], id[2], id[0], id[2], id[3]]); } this.nf++;
    const F = (ax, s) => { // main faces
      const q = ax === 0 ? [[s * X, -(Y - c), s * (Z - c)], [s * X, -(Y - c), -s * (Z - c)], [s * X, Y - c, -s * (Z - c)], [s * X, Y - c, s * (Z - c)]] : ax === 1 ? [[-(X - c), s * Y, s * (Z - c)], [X - c, s * Y, s * (Z - c)], [X - c, s * Y, -s * (Z - c)], [-(X - c), s * Y, -s * (Z - c)]] : [[-s * (X - c), -(Y - c), s * Z], [s * (X - c), -(Y - c), s * Z], [s * (X - c), Y - c, s * Z], [-s * (X - c), Y - c, s * Z]];
      if (taper !== 1) for (const v of q) { const t = v[1] / h + .5, m = 1 + (taper - 1) * t; v[0] *= m; v[2] *= m; } const kk = ax === 1 ? (s > 0 ? [top, top, top, top] : [bot, bot, bot, bot]) : [bot, bot, 1, 1]; this.quad(q[0], q[1], q[2], q[3], { k: kk, uo: tx });
    };
    for (let a = 0; a < 3; a++) for (const s of sg) if (!skip.includes('xyz'[a] + (s > 0 ? '+' : '-'))) F(a, s);
    if (c > .004) { const T = (v) => { if (taper === 1) return v; const t = v[1] / h + .5, m = 1 + (taper - 1) * t; return [v[0] * m, v[1], v[2] * m]; };
      const E = (a, b, cc, dd, k) => this.quad(T(a), T(b), T(cc), T(dd), { k });
      for (const s of sg) for (const t of sg) {
        const kt = t > 0 ? [1.18, 1.18, 1.18, 1.18] : [.66, .66, .66, .66]; const f = s * t > 0;
        const A = [-(X - c), t * (Y - c), s * Z], B = [X - c, t * (Y - c), s * Z], C = [X - c, t * Y, s * (Z - c)], D = [-(X - c), t * Y, s * (Z - c)]; if (ed.includes('x')) f ? E(A, B, C, D, kt) : E(B, A, D, C, kt);
        const A2 = [s * X, t * (Y - c), -(Z - c)], B2 = [s * X, t * (Y - c), Z - c], C2 = [s * (X - c), t * Y, Z - c], D2 = [s * (X - c), t * Y, -(Z - c)]; if (ed.includes('z')) f ? E(B2, A2, D2, C2, kt) : E(A2, B2, C2, D2, kt);
        const A3 = [s * X, -(Y - c), t * (Z - c)], B3 = [s * X, Y - c, t * (Z - c)], C3 = [s * (X - c), Y - c, t * Z], D3 = [s * (X - c), -(Y - c), t * Z]; if (ed.includes('y')) f ? E(D3, A3, B3, C3, [.78, .78, 1.1, 1.1]) : E(A3, D3, C3, B3, [.78, .78, 1.1, 1.1]);
        if (ed.length === 3) for (const u of sg) { const a = T([s * X, t * (Y - c), u * (Z - c)]), b = T([s * (X - c), t * Y, u * (Z - c)]), cc = T([s * (X - c), t * (Y - c), u * Z]); const k = t > 0 ? 1.2 : .62; const o = s * t * u > 0; this.tri3(a, o ? b : cc, o ? cc : b, k); }
      } }
    this.nf--; return this.pop();
  }
  // tube through points; r number or fn(t), colour fn(t, a) -> [r,g,b] optional
  tube(pts, r, { seg = 6, colFn = null, cap = true, k0 = .7 } = {}) {
    const n = pts.length, R = typeof r === 'function' ? r : () => r; const T = V(), Nn = V(), B = V(), last = V(0, 0, 1); let prev = null; const keep = this.color; let len = 0, fp = null; const F = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); if (i === 0) { last.set(0, 0, 1); if (Math.abs(T.z) > .9) last.set(1, 0, 0); } Nn.copy(last).addScaledVector(T, -last.dot(T)).normalize(); last.copy(Nn); B.crossVectors(T, Nn);
      if (i) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); const ring = [], rr = R(i / (n - 1));
      for (let s = 0; s <= seg; s++) { const an = s / seg * Math.PI * 2, c = Math.cos(an), d = Math.sin(an), nx = Nn.x * c + B.x * d, ny = Nn.y * c + B.y * d, nz = Nn.z * c + B.z * d; if (colFn) this.color = colFn(i / (n - 1), s / seg, len); ring.push(this.vert(pts[i][0] + nx * rr, pts[i][1] + ny * rr, pts[i][2] + nz * rr, nx, ny, nz, s / seg * rr * 6, len, 1 - k0 * .5 + k0 * .5 * ny)); }
      if (prev) for (let s = 0; s < seg; s++) this.quadI(prev[s], prev[s + 1], ring[s + 1], ring[s]); prev = ring; if (!fp) fp = ring; else if (i % 2 === 0 || i === n - 1) { const q = seg > 5 ? 2 : 1; for (let s = 0; s < seg; s += q) { const e = Math.min(seg, s + q); F.push(fp[s], fp[e], ring[e], fp[s], ring[e], ring[s]); } fp = ring; }
      if (cap && (i === 0 || i === n - 1)) { const sgn = i ? 1 : -1; const c0 = this.vert(pts[i][0] + T.x * rr * .5 * sgn, pts[i][1] + T.y * rr * .5 * sgn, pts[i][2] + T.z * rr * .5 * sgn, T.x * sgn, T.y * sgn, T.z * sgn, 0, 0); for (let s = 0; s < seg; s++) i ? this.tri(ring[s], ring[s + 1], c0) : this.tri(ring[s + 1], ring[s], c0); }
    }
    this.color = keep; return this.mark(F);
  }
  // profile [[r,y],...] spun round Y
  lathe(prof, { seg = 10, x = 0, y = 0, z = 0, k = null, sx = 1, sz = 1, wob = null, smooth = true } = {}) {
    let prev = null, fp = null; const F = [], m = prof.length; for (let i = 0; i < m; i++) { const a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)]; let nr = b[1] - a[1], ny = -(b[0] - a[0]); const l = Math.hypot(nr, ny) || 1; nr /= l; ny /= l; const ring = [];
      for (let s = 0; s <= seg; s++) { const an = s / seg * Math.PI * 2, c = Math.sin(an), d = Math.cos(an), w = wob ? wob(an, i) : 1; ring.push(this.vert(x + c * prof[i][0] * sx * w, y + prof[i][1], z + d * prof[i][0] * sz * w, c * nr / sx, ny, d * nr / sz, s / seg * prof[i][0] * 6.28, prof[i][1], k ? k[i] : .82 + .22 * ny)); }
      if (prev) for (let s = 0; s < seg; s++) this.quadI(prev[s], prev[s + 1], ring[s + 1], ring[s]); prev = ring; if (!fp) fp = ring; else if (m < 5 || i % 2 === 0 || i === m - 1) { const q = seg > 5 ? 2 : 1; for (let s = 0; s < seg; s += q) { const e = Math.min(seg, s + q); if (prof[i - 1][0] > .01 || m < 5) F.push(fp[s], fp[e], ring[e]); if (prof[i][0] > .01) F.push(fp[s], ring[e], ring[s]); else if (!(prof[i - 1][0] > .01 || m < 5)) F.push(fp[s], fp[e], ring[e]); } fp = ring; } } return this.mark(F);
  }
  ball(x, y, z, r, { seg = 10, rows = 6, sx = 1, sy = 1, sz = 1, from = 0, to = 1 } = {}) { const pr = []; for (let i = 0; i <= rows; i++) { const a = Math.PI * (from + (to - from) * i / rows); pr.push([Math.sin(a) * r, -Math.cos(a) * r * sy]); } return this.lathe(pr, { seg, x, y, z, sx, sz }); }
  gem(x, y, z, r) { const a = [[x + r, y, z], [x, y, z + r], [x - r, y, z], [x, y, z - r]], t = [x, y + r, z], b = [x, y - r, z], o = this.P.length / 3, d = this.det; if (!d) this.det = 2; this.nf++; for (let i = 0; i < 4; i++) { const p = a[i], q = a[(i + 1) % 4]; this.tri3(q, p, t, 1.1); this.tri3(p, q, b, 1); } this.det = d; this.nf--; if (d !== 1 && this.bq) { const k = r * 1.25, n = [[k, 0], [0, k], [-k, 0], [0, -k]].map(([u, v]) => this.vert(x + u, y + v, z + r, 0, 0, 1, 0, 0, 1.1)); this.BQ.push(n[0], n[1], n[2], n[0], n[2], n[3]); } return this; } // far away a bulb is one bright diamond in front of its board
}
