// Every prop shape, built in code. Y up, origin on the ground, front faces +Z, metres.
import * as THREE from 'three';
import { Sculpt, atDetail, CH, lin, mix, mix3, clamp01, smooth, vn, sphere, ico, octa, tetra, cyl, cone, torus, disc, plane, boxS, lathe, bbox, tube, loft } from './kit.js';

const PI = Math.PI, TAU = PI * 2;
export const SNOW = 0xdfe8ff;
const BULBS = [0xff2b2b, 0xffc23d, 0x2bff6a, 0x35b8ff, 0xff4bd0];
const wood = 0x6b4a33;

// ---------------------------------------------------------------- pines
function bough(S, a, y, L, W, droop, o) {
  const r = S.rng, ca = Math.cos(a), sa = Math.sin(a), st = [0.04, 0.38, 0.74, 1], wp = [0.45, 1, 0.82, 0.10], U = [-1, -0.44, 0.44, 1];
  const hue = r(), gIn = mix3(lin(0x0b2f27), lin(0x123f35), hue), gOut = mix3(lin(0x2f7a55), lin(0x3f9266), hue), rows = [], N = [];
  const tw = r.range(-0.12, 0.12), lift = r.range(0.02, 0.12);
  for (let i = 0; i < 4; i++) {
    const s = st[i], w = W * 0.5 * wp[i], row = [];
    for (let j = 0; j < 4; j++) {
      const u = U[j], inner = Math.abs(u) < 0.9, jag = inner ? 1 : r.range(0.78, 1.28);
      const d = L * s * (inner ? 1 : r.range(0.93, 1.09)), side = u * w * jag;
      const yy = y + lift * L * Math.sin(s * PI) - droop * L * s * s - (inner ? 0 : W * 0.30 * wp[i] + 0.02) + (inner ? o.th * W * (i === 3 ? 0.2 : i === 0 ? 0.5 : 1) : 0) + side * tw;
      row.push([ca * d - sa * side, yy, sa * d + ca * side]);
    }
    rows.push(row);
  }
  const at = (i, j) => rows[Math.max(0, Math.min(3, i))][Math.max(0, Math.min(3, j))], base = S.count, lx = ca * 0.62, lz = sa * 0.62;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const p = at(i, j), du = [at(i, j + 1)[0] - at(i, j - 1)[0], at(i, j + 1)[1] - at(i, j - 1)[1], at(i, j + 1)[2] - at(i, j - 1)[2]], dv = [at(i + 1, j)[0] - at(i - 1, j)[0], at(i + 1, j)[1] - at(i - 1, j)[1], at(i + 1, j)[2] - at(i - 1, j)[2]];
    let n = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]], l = Math.hypot(...n) || 1; if (n[1] < 0) l = -l;
    n = [n[0] / l * 0.62 + lx * 0.5, n[1] / l * 0.62 + 0.30, n[2] / l * 0.62 + lz * 0.5]; l = Math.hypot(...n);
    const s = st[i], inner = j === 1 || j === 2, sn = inner ? [0.80, 1, 0.90, 0.30][i] : [0.22, 0.10, 0.04, 0.0][i];
    const ao = mix(0.34, 1, Math.pow(s, 0.7)) * mix(0.74, 1, o.t) * (inner ? 1 : 0.86);
    S.vert(p[0], p[1], p[2], n[0] / l, n[1] / l, n[2] / l, mix3(gIn, gOut, clamp01(s * 0.8 + (inner ? 0 : 0.25))), ao, S.sway(p[0], p[1], p[2]), 0, 0.5, sn * o.snow, U[j] * (i === 3 ? 0.7 : 1), s * L * (0.9 + hue * 0.2));
  }
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const a0 = base + i * 4 + j; S.quad(a0, a0 + 1, a0 + 5, a0 + 4); }
}
export function pine({ seed = 1, h = 7, rad = 2, tiers = 8, per = 10, droop = 0.42, th = 0.16, snow = 1, pow = 0.92, lean = 0, w = 1 }) {
  const S = new Sculpt(seed), r = S.rng; S.sway = (x, y) => Math.pow(clamp01(y / h), 1.5);
  S.add(cyl(0.05 * rad, 0.13 * rad, h * 0.5, 6), { at: [0, h * 0.25, 0], col: 0x3a281f, top: 0x4c3527, ao: [0.6, 0.5] });
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1), y = mix(h * 0.15, h * 0.93, 1 - Math.pow(1 - t, 1.22)), R = rad * mix(1, 0.17, Math.pow(t, pow)) * r.range(0.9, 1.1), n = Math.max(4, Math.round(mix(per, 4, t)));
    for (let j = 0; j < n; j++) { const a = (j + (i % 2) * 0.5 + r.range(-0.2, 0.2)) / n * TAU; bough(S, a, y + r.range(-0.025, 0.025) * h, R * r.range(0.80, 1.16), TAU * R / n * 1.42 * w, droop * r.range(0.8, 1.25), { th, snow, t }); }
  }
  // leader and its snow cap
  { const c0 = S.count; S.add(cone(0.13 * rad, h * 0.17, 6), { at: [0, h * 0.945, 0], col: 0x1d5f45, top: 0x3f9266, snow: (x, y) => y > h * 0.96 ? 0.95 : 0.25 }); for (let i = c0; i < S.count; i++) { S.v[i * 2] = 0; S.v[i * 2 + 1] = S.p[i * 3 + 1]; } }
  if (lean) for (let i = 0; i < S.count; i++) { const y = S.p[i * 3 + 1] / h; S.p[i * 3] += lean * y * y * h; }
  const g = S.build(); g.userData.h = h; g.userData.rad = rad; return g;
}
// fairy lights wound round a pine; matches the cone of `pine`, separate pool so unlit trees stay cheap
export function pineLights({ seed = 5, h = 7, rad = 2, n = 74, pow = 0.92, size = 0.075, warm = false, star = true, lean = 0, every = 1 }) {
  const S = new Sculpt(seed), r = S.rng; S.sway = (x, y) => Math.pow(clamp01(y / h), 1.5);
  for (let i = 0; i < n; i += every) {
    const t = Math.pow(i / n, 1.25), y = mix(h * 0.13, h * 0.90, t), R = rad * mix(1, 0.13, Math.pow(t, pow)) * 0.93, a = i * 0.86 + r.range(-0.1, 0.1);
    const yy = y - 0.30 * R + r.range(-0.1, 0.1), c = warm ? (i % 5 === 0 ? 0xffa02e : 0xffcf6b) : BULBS[i % 5], s = size * r.range(0.85, 1.2);
    S.add(octa(s), { at: [Math.cos(a) * R + lean * (yy / h) ** 2 * h, yy, Math.sin(a) * R], scl: [1, 1.35, 1], col: c, emit: 3.6, ch: CH.BULB, ao: [1, 1] });
  }
  if (star) { const c = [lean * h * 0.98, h * 1.045, 0]; for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; S.add(cone(0.085, 0.36, 4), { at: [c[0] + Math.sin(a) * 0.15, c[1] + Math.cos(a) * 0.15, 0], rot: [0, 0, -a], scl: [1, 1, 0.6], col: 0xffc94a, emit: 4, ch: CH.BULB, ao: [1, 1] }); } }
  return S.build();
}
// cheaper pine for 70 m+: tiers of jagged skirts
export function pineMid({ seed = 3, h = 7, rad = 2, tiers = 5, seg = 9, rows = 2 }) {
  const S = new Sculpt(seed), r = S.rng; S.sway = (x, y) => Math.pow(clamp01(y / h), 1.5);
  if (rows > 1) S.add(cyl(0.06 * rad, 0.12 * rad, h * 0.2, 4, true), { at: [0, h * 0.09, 0], col: 0x33241c });
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers, y0 = mix(h * 0.13, h * 0.80, t), R = rad * mix(1, 0.24, Math.pow(t, 0.95)), top = Math.min(h, y0 + h * mix(0.36, 0.24, t)), b = S.count, off = r() * TAU, g0 = lin(0x0d352b), g1 = lin(0x2f7a55);
    S.vert(0, top, 0, 0, 1, 0, g1, 0.9, S.sway(0, top, 0), 0, 0.5, i === tiers - 1 ? 0.95 : 0.72);
    const K = seg * 2;
    if (rows > 1) for (let j = 0; j < K; j++) { const a = off + j / K * TAU, q = R * (j % 2 ? 0.50 : 0.60) * r.range(0.9, 1.1), y = mix(top, y0, 0.50) + (j % 2 ? -0.05 : 0.10) * R; S.vert(Math.cos(a) * q, y, Math.sin(a) * q, Math.cos(a) * 0.6, 0.8, Math.sin(a) * 0.6, mix3(g0, g1, 0.5), 0.82, S.sway(0, y, 0), 0, 0.5, j % 2 ? 0.70 : 0.98); }
    for (let j = 0; j < K; j++) { const a = off + j / K * TAU, tip = j % 2 === 0, q = R * (tip ? r.range(0.92, 1.16) : r.range(0.62, 0.74)), y = y0 - (tip ? 0.20 * R : -0.06 * R); S.vert(Math.cos(a) * q, y, Math.sin(a) * q, Math.cos(a) * 0.75, 0.62, Math.sin(a) * 0.75, tip ? g1 : g0, tip ? 0.95 : 0.45, S.sway(0, y, 0), 0, 0.5, tip ? 0.12 : 0.10); }
    for (let j = 0; j < K; j++) { const k = (j + 1) % K; if (rows > 1) { S.tri(b, b + 1 + k, b + 1 + j); S.quad(b + 1 + j, b + 1 + k, b + 1 + K + k, b + 1 + K + j); } else S.tri(b, b + 1 + k, b + 1 + j); }
  }
  return S.build();
}
// 110 m and beyond: three plain cones, snow painted on the shoulders
export function pineFar({ seed = 3, h = 7, rad = 2, tiers = 3, seg = 6 }) {
  const S = new Sculpt(seed), r = S.rng; S.sway = () => 0; const g0 = lin(0x123f31), g1 = lin(0x2c7352);
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers, y0 = mix(h * 0.10, h * 0.66, t), R = rad * mix(1, 0.36, t), top = i === tiers - 1 ? h : y0 + h * 0.42, b = S.count, off = r() * TAU;
    S.vert(0, top, 0, 0, 1, 0, g1, 0.92, 0, 0, 0.5, i === tiers - 1 ? 0.94 : 0.80);
    for (let j = 0; j < seg; j++) { const a = off + j / seg * TAU, w = R * r.range(0.86, 1.08); S.vert(Math.cos(a) * w, y0 - 0.12 * R, Math.sin(a) * w, Math.cos(a) * 0.75, 0.62, Math.sin(a) * 0.75, j % 2 ? g0 : g1, j % 2 ? 0.5 : 0.8, 0, 0, 0.5, j % 2 ? 0.10 : 0.30); }
    for (let j = 0; j < seg; j++) S.tri(b, b + 1 + (j + 1) % seg, b + 1 + j);
  }
  return S.build();
}
// a stand of tiny distant pines as one instance
export function pineStand({ seed = 9, n = 5, spread = 4, far = false }) {
  const S = new Sculpt(seed), r = S.rng; S.sway = () => 0; const g0 = lin(0x0f3a30), g1 = lin(0x2c7352);
  for (let q = 0; q < n; q++) {
    const px = r.range(-spread, spread), pz = r.range(-spread, spread), h = r.range(4.6, 9.4), R = h * r.range(0.22, 0.30), tiers = far ? 2 : h > 6.8 ? 3 : 2, seg = far ? 2.5 : 5;
    for (let i = 0; i < tiers; i++) {
      const t = i / tiers, y0 = mix(h * 0.08, h * 0.62, t), rr = R * mix(1, 0.42, t), top = i === tiers - 1 ? h : y0 + h * 0.42, b = S.count, off = r() * TAU;
      S.vert(px, top, pz, 0, 1, 0, g1, 0.95, 0, 0, 0.5, i === tiers - 1 ? 0.92 : 0.78);
      for (let j = 0; j < seg * 2; j++) { const a = off + j / (seg * 2) * TAU, tip = j % 2 === 0, w = rr * (tip ? r.range(0.92, 1.12) : 0.66); S.vert(px + Math.cos(a) * w, y0 - (tip ? 0.16 * rr : 0), pz + Math.sin(a) * w, Math.cos(a) * 0.75, 0.62, Math.sin(a) * 0.75, tip ? g1 : g0, tip ? 0.9 : 0.42, 0, 0, 0.5, tip ? 0.30 : 0.12); }
      for (let j = 0; j < seg * 2; j++) S.tri(b, b + 1 + (j + 1) % (seg * 2), b + 1 + j);
    }
  }
  return S.build();
}

// ---------------------------------------------------------------- bare trees
export function bareTree({ seed = 1, h = 7, spread = 1, detail = 3 }) {
  const S = new Sculpt(seed), r = S.rng; S.sway = (x, y) => Math.pow(clamp01(y / h), 1.6) * 0.8;
  const sn = (x, y, z, nx, ny) => ny > 0.12 ? 0.62 + 0.5 * ny : 0;
  const limb = (p, d, L, R, lv) => {
    const n = lv === 0 ? 4 : lv === 1 ? 3 : lv === 2 ? 2 : 1, pts = [p.slice()]; let q = p.slice(), v = d.slice();
    for (let i = 1; i <= n; i++) { v = [v[0] + r.range(-0.22, 0.22), v[1] + r.range(-0.06, 0.16) + (lv ? 0.05 : 0), v[2] + r.range(-0.22, 0.22)]; const l = Math.hypot(...v); v = v.map((a) => a / l); q = [q[0] + v[0] * L / n, q[1] + v[1] * L / n, q[2] + v[2] * L / n]; pts.push(q.slice()); }
    S.add(tube(pts, (t) => R * mix(lv ? 1 : 1.25, lv >= detail ? 0.2 : 0.5, lv ? t : Math.sqrt(t)), lv === 0 ? 6 : lv === 1 ? 4 : 3, false), { col: 0x35271f, top: 0x5a4538, snow: sn, tint: 0.3, ao: [0.7, 1] });
    if (lv >= detail) return;
    const k = lv === 0 ? 6 : lv === 1 ? 4 : 2;
    for (let i = 0; i < k; i++) { const at = lv === 0 ? 0.42 + 0.58 * i / (k - 1) : 0.3 + 0.7 * i / (k - 1), f = at * n, a = Math.min(n - 1, Math.floor(f)), u = f - a, P = [0, 1, 2].map((c) => mix(pts[a][c], pts[a + 1][c], u)), az = i * 2.4 + r.range(-0.4, 0.4), out = lv === 0 ? 0.95 * spread : 0.7; limb(P, [v[0] * 0.35 + Math.cos(az) * out, 0.62 + r.range(-0.1, 0.3), v[2] * 0.35 + Math.sin(az) * out], L * (lv === 0 ? 0.62 : 0.55) * r.range(0.8, 1.15), R * mix(0.62, 0.42, at), lv + 1); }
  };
  limb([0, -0.1, 0], [r.range(-0.08, 0.08), 1, r.range(-0.08, 0.08)], h * 0.56, h * 0.026, 0);
  S.add(cone(h * 0.075, h * 0.05, 7, true), { at: [0, h * 0.015, 0], col: SNOW, snow: 1, ao: [0.75, 1] });
  const g = S.build(); g.userData.h = h; return g;
}

// ---------------------------------------------------------------- shrubs, hedges
export function shrub({ seed = 1, r0 = 0.85 }) {
  const S = new Sculpt(seed), r = S.rng; S.sway = (x, y) => clamp01(y / 1.2) * 0.25;
  const paint = (x, y, z) => mix3(lin(0x123c2e), lin(0x3b8459), clamp01(vn(x * 6, y * 6, z * 6) * 1.2 - 0.05));
  const sn = (x, y, z, nx, ny) => clamp01(0.12 + ny * 0.95 + (vn(x * 4, y * 4, z * 4) - 0.5) * 0.7);
  S.add(sphere(r0, 12, 8), { at: [0, r0 * 0.72, 0], scl: [1.12, 0.92, 1.05], lump: [0.13, 3.1, seed], paint, snow: sn, ao: [0.38, 1.05] });
  for (let i = 0; i < 2; i++) { const a = r() * TAU, q = r0 * 0.62; S.add(sphere(q, 7, 5), { at: [Math.cos(a) * r0 * 0.8, q * 0.72, Math.sin(a) * r0 * 0.8], lump: [0.10, 3.6, seed + i], paint, snow: sn, ao: [0.36, 1] }); }
  return S.build();
}
export function shrubLights({ seed = 2, r0 = 0.85, n = 34, every = 1, size = 0.052 }) {
  const S = new Sculpt(seed), r = S.rng; S.sway = (x, y) => clamp01(y / 1.2) * 0.25;
  for (let i = 0; i < n; i += every) { const a = i * 2.4, e = Math.asin(clamp01(0.02 + 0.93 * (i / n))) * 0.95, q = r0 * 1.12; S.add(octa(size * r.range(0.8, 1.3)), { at: [Math.cos(a) * Math.cos(e) * q * 1.12, r0 * 0.6 + Math.sin(e) * q * 0.82, Math.sin(a) * Math.cos(e) * q * 1.05], col: i % 6 === 0 ? 0xff9d2e : 0xffd070, emit: 3.4, ch: CH.BULB, ao: [1, 1] }); }
  return S.build();
}
export function hedge() {
  const S = new Sculpt(31); S.sway = (x, y) => clamp01(y) * 0.12;
  S.add(boxS(2.5, 1.05, 0.95, 9, 3, 3), { at: [0, 0.52, 0], lump: [0.10, 2.7, 4], paint: (x, y, z) => mix3(lin(0x123c2e), lin(0x357a52), clamp01(vn(x * 6, y * 6, z * 6) * 1.3 - 0.1)), snow: (x, y, z, nx, ny) => clamp01(ny * 1.05 + 0.06 + (vn(x * 3, y * 3, z * 3) - 0.5) * 0.5), ao: [0.36, 1.05] });
  return S.build();
}

// ---------------------------------------------------------------- street furniture
export function lamp() {
  const S = new Sculpt(41); const H = 4.3; S.sway = (x, y) => Math.pow(clamp01(y / H), 2) * 0.55; const iron = 0x18221f, ironT = 0x3c4b47;
  S.add(lathe([[0.001, 0], [0.24, 0], [0.24, 0.14], [0.17, 0.2], [0.15, 0.5], [0.085, 0.62], [0.065, 0.7], [0.055, 2.2], [0.075, 2.26], [0.05, 2.34], [0.042, 3.35], [0.09, 3.42], [0.001, 3.5]], 6), { col: iron, top: ironT, ch: CH.GLOSS });
  S.add(boxS(0.66, 0.04, 0.04), { at: [0, 3.12, 0], col: ironT, snow: 'up' }); for (const s of [-1, 1]) S.add(octa(0.055), { at: [s * 0.34, 3.12, 0], col: ironT, snow: 'up' });
  // lantern: four glowing panes in a flared cage
  S.add(bbox(0.30, 0.52, 0.30, 0.03, 1.42, 1.42), { at: [0, 3.80, 0], col: 0xffa83a, top: 0xffd98a, emit: 3.1, ch: CH.LAMP, ao: [1, 1] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) S.add(tube([[sx * 0.165, 3.54, sz * 0.165], [sx * 0.232, 4.07, sz * 0.232]], 0.024, 3, false), { col: iron, top: ironT });
  S.add(boxS(0.36, 0.05, 0.36), { at: [0, 3.52, 0], col: iron }); S.add(boxS(0.56, 0.06, 0.56), { at: [0, 4.09, 0], col: iron });
  S.add(cone(0.40, 0.26, 4), { at: [0, 4.24, 0], rot: [0, PI / 4, 0], col: iron, top: ironT });
  S.add(sphere(0.33, 8, 5), { at: [0, 4.20, 0], scl: [1.05, 0.62, 1.05], lump: [0.03, 5, 2], col: SNOW, snow: 1, ao: [0.55, 1.05] }); S.add(sphere(0.05, 6, 4), { at: [0, 4.45, 0], col: iron });
  // wreath + bow on some posts (variant 1)
  S.add(torus(0.24, 0.075, 5, 10), { at: [0, 2.72, 0.09], v: 1, lump: [0.03, 9, 3], col: 0x14523a, top: 0x2f8a5c, snow: (x, y, z, nx, ny) => ny > 0.4 ? 0.75 : 0.1 });
  for (const s of [-1, 1]) S.add(sphere(0.10, 6, 5), { at: [s * 0.09, 2.52, 0.18], scl: [1, 0.7, 0.5], rot: [0, 0, s * 0.4], v: 1, col: 0xb3121d, top: 0xf03a3a });
  for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; S.add(octa(0.035), { at: [Math.cos(a) * 0.24, 2.72 + Math.sin(a) * 0.24, 0.17], v: 1, col: 0xffcf6b, emit: 3, ao: [1, 1] }); }
  // snow heaped at the foot
  S.add(sphere(0.55, 9, 4), { at: [0, -0.02, 0], scl: [1, 0.42, 1], lump: [0.08, 3, 5], col: SNOW, snow: 1, ao: [0.7, 1] });
  return S.build();
}
export function lampFar() {
  const S = new Sculpt(42); S.sway = () => 0;
  S.add(new THREE.CylinderGeometry(0.06, 0.12, 3.5, 3, 1, true), { at: [0, 1.75, 0], col: 0x18221f, top: 0x3c4b47 });
  S.add(boxS(0.42, 0.52, 0.42), { at: [0, 3.80, 0], col: 0xffa83a, top: 0xffd98a, emit: 3.1, ch: CH.LAMP, ao: [1, 1] }); S.add(new THREE.ConeGeometry(0.46, 0.36, 4, 1, true), { at: [0, 4.26, 0], rot: [0, PI / 4, 0], col: SNOW, snow: 1 }); return S.build();
}
export function carFar() { // hatchback size, stretched per type
  const S = new Sculpt(43); S.sway = () => 0; const b = { col: 0xb8bdc9, top: 0xffffff, tint: 1, ch: CH.GLOSS };
  atDetail(0.5, 0, () => { S.add(boxS(1.70, 0.62, 3.64), { at: [0, 0.62, 0], ...b }); S.add(bbox(1.62, 0.56, 2.45, 0.1, 0.8, 0.62), { at: [0, 1.20, -0.32], col: 0x16264a, top: 0x35548c, ch: CH.GLOSS });
    S.add(bbox(1.38, 0.20, 1.72, 0.1, 0.8, 0.8), { at: [0, 1.55, -0.32], col: SNOW, snow: 1 }); S.add(bbox(1.50, 0.16, 0.86, 0.1, 0.8, 0.8), { at: [0, 0.98, 1.32], col: SNOW, snow: 1 }); }); return S.build();
}
export function mailbox() {
  const S = new Sculpt(51); S.sway = (x, y) => clamp01(y / 1.3) * 0.35; const col = 0xffffff;
  S.add(bbox(0.11, 1.05, 0.11, 0.02), { at: [0, 0.5, 0], col: 0x5b3f2c, top: 0x8a6446 });
  S.add(bbox(0.12, 0.08, 0.52, 0.02), { at: [0, 1.0, 0], col: 0x6b4a33 });
  const prof = []; for (let i = 0; i <= 8; i++) { const a = i / 8 * PI; prof.push([Math.cos(a) * 0.19, 0.17 + Math.sin(a) * 0.17]); } prof.push([-0.19, 0], [0.19, 0]);
  const ring = (z, k) => prof.map((p) => [p[0] * k, (p[1] - 0.17) * k + 0.17 + 1.05, z]);
  S.add(loft([ring(-0.33, 0.96), ring(-0.30, 1.03), ring(0.30, 1.03), ring(0.33, 0.96)]), { col, tint: 1, ch: CH.GLOSS });
  S.add(bbox(0.30, 0.02, 0.02, 0.005), { at: [0, 1.18, 0.34], col: 0x20242c });
  S.add(bbox(0.02, 0.24, 0.05, 0.005), { at: [0.22, 1.36, 0.05], col: 0xd8232a }); S.add(bbox(0.025, 0.09, 0.14, 0.01), { at: [0.225, 1.45, 0.09], col: 0xff3b3b });
  S.add(loft([-0.36, -0.2, 0, 0.2, 0.36].map((z, i) => { const k = [0.55, 1, 1.08, 1, 0.5][i], q = []; for (let j = 0; j < 9; j++) { const a = j / 8 * PI; q.push([Math.cos(a) * 0.20 * mix(0.8, 1, k), 1.30 + Math.sin(a) * 0.20 * k, z]); } return q; })), { col: SNOW, snow: 1, ao: [0.6, 1] });
  S.add(sphere(0.36, 9, 5), { at: [0, -0.02, 0], scl: [1, 0.45, 1], lump: [0.06, 4, 1], col: SNOW, snow: 1, ao: [0.7, 1] });
  return S.build();
}
export function hydrant() {
  const S = new Sculpt(61); S.sway = () => 0; const c = 0xb3161f, t = 0xff4a3a;
  S.add(lathe([[0.001, 0], [0.21, 0], [0.21, 0.07], [0.15, 0.1], [0.14, 0.5], [0.19, 0.52], [0.19, 0.58], [0.15, 0.6], [0.13, 0.72], [0.05, 0.79], [0.05, 0.85], [0.001, 0.86]], 10), { col: c, top: t, ch: CH.GLOSS });
  for (const s of [-1, 1]) S.add(cyl(0.075, 0.075, 0.12, 8), { at: [s * 0.18, 0.40, 0], rot: [0, 0, PI / 2], col: 0xd9a93c, top: 0xffd97a, ch: CH.GLOSS });
  S.add(cyl(0.095, 0.095, 0.14, 8), { at: [0, 0.38, 0.17], rot: [PI / 2, 0, 0], col: 0xd9a93c, top: 0xffd97a, ch: CH.GLOSS });
  S.add(sphere(0.17, 9, 5), { at: [0, 0.75, 0], scl: [1.05, 0.85, 1.05], lump: [0.02, 6, 1], col: SNOW, snow: 1, ao: [0.6, 1] });
  S.add(sphere(0.42, 9, 5), { at: [0, -0.02, 0], scl: [1, 0.42, 1], lump: [0.06, 4, 3], col: SNOW, snow: 1, ao: [0.7, 1] });
  return S.build();
}
export function fence(d = 0) {
  if (d) {
    const S = new Sculpt(71), r = S.rng, W = 2.4; S.sway = () => 0;
    if (d > 1) { S.add(plane(W, 0.62), { at: [0, 0.52, 0], col: 0x9aa6c4, top: 0xe6ecfa, tint: 1, snow: (x, y) => y > 0.7 ? 1 : 0, ao: [0.6, 1] }); S.add(plane(W, 0.62), { at: [0, 0.52, 0], rot: [0, PI, 0], col: 0x9aa6c4, top: 0xe6ecfa, tint: 1, snow: (x, y) => y > 0.7 ? 1 : 0, ao: [0.6, 1] }); return S.build(); }
    for (let i = 0; i < 8; i++) { const x = (i + 0.5) / 8 * W - W / 2, h = 0.99; for (const s of [0, PI]) S.add(plane(0.15, h), { at: [x, h / 2, s ? -0.02 : 0.02], rot: [0, s, 0], col: 0xb9c2d8, top: 0xffffff, tint: 1, snow: (X, y) => y > 0.9 ? 1 : 0, ao: [0.55, 1.05] }); }
    for (const y of [0.32, 0.74]) S.add(boxS(W, 0.10, 0.05), { at: [0, y + 0.02, -0.03], col: 0xcfd6e6, top: 0xffffff, tint: 1, snow: 'up', ao: [0.7, 1] });
    for (let i = 0; i < 4; i++) S.add(tetra(0.07), { at: [((i + 0.5) / 4 - 0.5) * W, 0.72, 0.075], col: 0xffb347, emit: 3.4, ch: CH.BULB, ao: [1, 1] });
    return S.build();
  }
  const S = new Sculpt(71), r = S.rng; S.sway = (x, y) => clamp01(y) * 0.10; const W = 2.4, n = 8;
  for (const y of [0.32, 0.74]) { S.add(plane(W, 0.085), { at: [0, y, -0.012], col: 0xcfd6e6, top: 0xffffff, tint: 1, ao: [0.6, 0.9] }); S.add(plane(W, 0.085), { at: [0, y, -0.058], rot: [0, PI, 0], col: 0xcfd6e6, top: 0xffffff, tint: 1, ao: [0.6, 0.9] }); S.add(boxS(W, 0.05, 0.075), { at: [0, y + 0.062, -0.035], col: SNOW, snow: 1, ao: [0.8, 1] }); }
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) / n * W - W / 2, h = 0.98 + r.range(-0.03, 0.03), w = 0.15, z = 0.012, rz = r.range(-0.03, 0.03);
    const g = new THREE.BufferGeometry(), a = w / 2, d = 0.024, pr = [[-a, 0], [a, 0], [a, h - 0.10], [0, h], [-a, h - 0.10]], pos = [], nor = [], idx = [];
    for (const s of [1, -1]) { const b = pos.length / 3; for (const p of pr) { pos.push(p[0], p[1], s * d); nor.push(0, 0, s); } if (s > 0) idx.push(b, b + 1, b + 2, b, b + 2, b + 4, b + 2, b + 3, b + 4); else idx.push(b, b + 2, b + 1, b, b + 4, b + 2, b + 2, b + 4, b + 3); }
    for (const k of [2, 3]) { const p = pr[k], q = pr[(k + 1) % 5], nx = q[1] - p[1], ny = -(q[0] - p[0]), l = Math.hypot(nx, ny), b = pos.length / 3; pos.push(p[0], p[1], d, q[0], q[1], d, q[0], q[1], -d, p[0], p[1], -d); for (let u = 0; u < 4; u++) nor.push(nx / l, ny / l, 0); idx.push(b, b + 2, b + 1, b, b + 3, b + 2); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
    S.add(g, { at: [x, 0, z], rot: [0, 0, rz], col: 0xb9c2d8, top: 0xffffff, tint: 1, ao: [0.55, 1.05] });
    S.add(octa(0.10), { at: [x, h - 0.02, z], scl: [1.0, 0.85, 0.72], col: SNOW, snow: 1, ao: [0.75, 1.05] });
  }
  for (let i = 0; i < 6; i++) { const u = (i + 0.5) / 6, dip = Math.sin(u * PI * 2 % PI) * 0.13; S.add(octa(0.05), { at: [(u - 0.5) * W, 0.80 - dip, 0.075], scl: [1, 1.3, 1], col: 0xffb347, emit: 3.2, ch: CH.BULB, ao: [1, 1] }); } // only shows when the instance has power
  return S.build();
}
export function trashCan() { // 1 = tidy metal bin, 2 = wheelie bin
  const S = new Sculpt(81); S.sway = () => 0;
  S.add(lathe([[0.001, 0.02], [0.25, 0.02], [0.27, 0.06], [0.285, 0.3], [0.30, 0.31], [0.295, 0.34], [0.31, 0.6], [0.325, 0.61], [0.32, 0.64], [0.33, 0.86], [0.35, 0.88], [0.35, 0.91], [0.29, 0.91], [0.27, 0.6], [0.001, 0.6]], 12), { v: 1, col: 0x6c7688, top: 0xb9c4d6, ch: CH.GLOSS });
  for (const s of [-1, 1]) S.add(torus(0.08, 0.016, 4, 8, PI), { v: 1, at: [s * 0.32, 0.66, 0], rot: [0, 0, -s * PI / 2], col: 0x8c96a8 });
  S.add(bbox(0.52, 0.92, 0.56, 0.05, 1.12, 1.14), { v: 2, at: [0, 0.52, 0], col: 0xffffff, tint: 1, ch: CH.GLOSS }); for (const s of [-1, 1]) S.add(cyl(0.11, 0.11, 0.06, 10), { v: 2, at: [s * 0.28, 0.11, -0.24], rot: [0, 0, PI / 2], col: 0x15171d });
  return S.build();
}
export function trashLid() {
  const S = new Sculpt(82); S.sway = () => 0;
  S.add(lathe([[0.36, -0.05], [0.37, -0.02], [0.35, 0.0], [0.2, 0.07], [0.001, 0.09]], 12), { v: 1, col: 0x7c879a, top: 0xc3cee0, ch: CH.GLOSS }); S.add(torus(0.07, 0.02, 4, 8, PI), { v: 1, at: [0, 0.07, 0], col: 0x8c96a8 });
  S.add(sphere(0.33, 10, 5), { v: 1, at: [0, 0.05, 0], scl: [1, 0.48, 1], lump: [0.03, 5, 1], col: SNOW, snow: 1, ao: [0.65, 1] });
  S.add(bbox(0.64, 0.07, 0.70, 0.03), { v: 2, at: [0, 0.02, 0.0], col: 0xffffff, tint: 1, ch: CH.GLOSS }); S.add(boxS(0.60, 0.15, 0.64, 4, 1, 4), { v: 2, at: [0, 0.12, 0], lump: [0.05, 4, 2], col: SNOW, snow: 1, ao: [0.6, 1] });
  return S.build();
}

// ---------------------------------------------------------------- snowmen: 1 dapper, 2 bodybuilder, 3 granny/hipster, 4 derpy melter
export function snowBody() {
  const S = new Sculpt(91); S.sway = (x, y) => clamp01(y / 1.8) * 0.5; const sn = { col: SNOW, snow: 1, ao: [0.55, 1.05] };
  for (const v of [1, 3]) { S.add(sphere(0.62, 14, 10), { v, at: [0, 0.52, 0], scl: [1.06, 0.92, 1.06], lump: [0.04, 3, v], ...sn }); S.add(sphere(0.45, 13, 9), { v, at: [0, 1.28, 0], scl: [1.04, 0.95, 1], lump: [0.03, 3, v + 4], ...sn }); }
  // bodybuilder: huge chest, tiny base, flexed snow biceps
  S.add(sphere(0.46, 13, 9), { v: 2, at: [0, 0.40, 0], scl: [1.0, 0.95, 0.95], lump: [0.03, 3, 2], ...sn }); S.add(sphere(0.66, 14, 10), { v: 2, at: [0, 1.22, 0], scl: [1.22, 0.86, 0.86], lump: [0.03, 3, 7], ...sn });
  for (const s of [-1, 1]) { S.add(sphere(0.26, 10, 7), { v: 2, at: [s * 0.34, 1.32, 0.42], scl: [1.12, 0.78, 0.62], ...sn }); S.add(tube([[s * 0.62, 1.42, 0], [s * 1.02, 1.36, 0.04]], 0.17, 8), { v: 2, ...sn }); S.add(sphere(0.23, 9, 7), { v: 2, at: [s * 0.98, 1.48, 0.03], ...sn }); S.add(tube([[s * 1.06, 1.38, 0.04], [s * 0.98, 1.90, 0.10]], (t) => mix(0.16, 0.11, t), 7), { v: 2, ...sn }); S.add(sphere(0.15, 8, 6), { v: 2, at: [s * 0.95, 1.98, 0.12], ...sn }); }
  for (let i = 0; i < 6; i++) S.add(sphere(0.095, 6, 5), { v: 2, at: [(i % 2 ? 1 : -1) * 0.10, 1.05 - Math.floor(i / 2) * 0.15, 0.50 - Math.floor(i / 2) * 0.03], scl: [1, 0.8, 0.5], ...sn });
  // melter: sagging puddle of a man
  S.add(sphere(0.85, 14, 8), { v: 4, at: [0, 0.18, 0], scl: [1.15, 0.42, 1.05], lump: [0.10, 2.4, 9], ...sn }); S.add(sphere(0.56, 13, 9), { v: 4, at: [0.05, 0.66, 0], scl: [1.12, 0.82, 1.05], lump: [0.07, 2.6, 2], ...sn }); S.add(sphere(0.42, 12, 8), { v: 4, at: [0.16, 1.20, 0.04], scl: [1.06, 0.9, 1], lump: [0.05, 3, 5], ...sn });
  // arms
  const arm = (v, s, pts) => { S.add(tube(pts.map((p) => [p[0] * s, p[1], p[2]]), (t) => mix(0.04, 0.02, t), 5), { v, col: 0x4a3325, top: 0x7a583f, snow: 'up' }); const e = pts[pts.length - 1], d = pts[pts.length - 2]; for (const k of [-1, 0, 1]) { const dx = (e[0] - d[0]), dy = (e[1] - d[1]); S.add(tube([[e[0] * s, e[1], e[2]], [(e[0] + dx * 0.32 - dy * 0.24 * k) * s, e[1] + dy * 0.32 + dx * 0.24 * k, e[2] + 0.04 * k]], 0.016, 4), { v, col: 0x5c4030 }); } };
  arm(1, 1, [[0.36, 1.36, 0], [0.70, 1.52, 0.10], [1.02, 1.86, 0.12]]); arm(1, -1, [[0.36, 1.36, 0], [0.72, 1.30, 0.16], [1.0, 1.52, 0.3]]);
  arm(3, 1, [[0.36, 1.32, 0], [0.62, 1.10, 0.24], [0.40, 0.98, 0.52]]); arm(3, -1, [[0.36, 1.32, 0], [0.62, 1.10, 0.24], [0.40, 0.98, 0.52]]);
  arm(4, 1, [[0.44, 1.24, 0], [0.82, 1.06, 0.06], [1.12, 0.72, 0.1]]); arm(4, -1, [[0.2, 1.3, 0], [0.56, 1.66, 0.06], [0.72, 2.04, 0.1]]);
  // buttons
  for (const [v, y0, z0, dx] of [[1, 1.42, 0.43, 0], [3, 1.42, 0.43, 0], [4, 1.32, 0.42, 0.18]]) for (let i = 0; i < 3; i++) S.add(sphere(0.052, 6, 5), { v, at: [dx * (1 - i * 0.2), y0 - i * 0.17, z0 + (i === 1 ? 0.03 : i === 2 ? 0.0 : 0)], col: 0x14151b, top: 0x3a3d49, ch: CH.GLOSS });
  // scarves (tinted)
  const scarf = (v, y, r, x = 0) => { S.add(torus(r, 0.088, 6, 14), { v, at: [x, y, 0.01], rot: [PI / 2 + 0.06, 0, 0], scl: [1, 1, 1.15], col: 0xffffff, top: 0xffffff, tint: 1, ao: [0.6, 1.05] }); S.add(bbox(0.17, 0.52, 0.06, 0.02, 0.86, 1), { v, at: [x + 0.15, y - 0.27, r + 0.06], rot: [-0.13, 0, 0.14], col: 0xffffff, tint: 1, ao: [0.7, 1] }); for (let i = 0; i < 3; i++) S.add(boxS(0.175, 0.05, 0.07), { v, at: [x + 0.13 + i * 0.022, y - 0.16 - i * 0.14, r + 0.065 + i * 0.014], rot: [-0.13, 0, 0.14], col: 0xfff3d6 }); };
  scarf(1, 1.66, 0.30); scarf(3, 1.66, 0.31); scarf(4, 1.50, 0.29, 0.18);
  // granny apron-ish bow tie for 1, medal for 2
  S.add(torus(0.34, 0.03, 4, 14), { v: 2, at: [0, 1.56, 0.12], rot: [1.15, 0, 0], col: 0xd8232a }); S.add(cyl(0.11, 0.11, 0.03, 12), { v: 2, at: [0, 1.30, 0.60], rot: [PI / 2 - 0.2, 0, 0], col: 0xffb52e, top: 0xffe39a, ch: CH.GLOSS });
  S.add(sphere(0.95, 12, 5), { v: 0, at: [0, -0.06, 0], scl: [1, 0.22, 1], lump: [0.05, 3, 5], ...sn, ao: [0.7, 0.95] });
  return S;
}
// head origin = centre of the head ball
export function snowHead() {
  const S = new Sculpt(92); S.sway = () => 0.5; const sn = { col: SNOW, snow: 1, ao: [0.62, 1.05] }, coal = { col: 0x101116, top: 0x353846, ch: CH.GLOSS };
  for (const v of [1, 3]) S.add(sphere(0.33, 13, 9), { v, scl: [1.02, 0.98, 1], lump: [0.02, 4, v], ...sn }); S.add(sphere(0.27, 12, 8), { v: 2, scl: [1, 1.02, 1], ...sn }); S.add(sphere(0.33, 12, 8), { v: 4, scl: [1.18, 0.86, 1.04], rot: [0, 0, -0.14], lump: [0.05, 3, 6], ...sn });
  const nose = (v, z, len, rx, rz) => S.add(cone(0.062, len, 7), { v, at: [0, 0.0, z + len / 2], rot: [PI / 2 + rx, 0, rz], col: 0xd9541a, top: 0xff8a34, ao: [0.8, 1.1] });
  nose(1, 0.30, 0.38, 0, 0); nose(2, 0.25, 0.26, 0.1, 0); nose(3, 0.30, 0.30, 0.15, 0); nose(4, 0.30, 0.42, 0.5, 0.3);
  const eye = (v, x, y, z, r) => S.add(sphere(r, 7, 5), { v, at: [x, y, z], ...coal });
  eye(1, -0.12, 0.11, 0.29, 0.048); eye(1, 0.12, 0.11, 0.29, 0.048); eye(3, -0.12, 0.09, 0.29, 0.035); eye(3, 0.12, 0.09, 0.29, 0.035); eye(4, -0.15, 0.13, 0.29, 0.072); eye(4, 0.14, 0.05, 0.32, 0.042);
  const smile = (v, r, y, z, n, a0, a1) => { for (let i = 0; i < n; i++) { const a = mix(a0, a1, i / (n - 1)); S.add(sphere(0.027, 5, 4), { v, at: [Math.sin(a) * r, y - Math.cos(a) * r, z - Math.abs(Math.sin(a)) * 0.05], ...coal }); } };
  smile(1, 0.17, 0.05, 0.31, 7, -1.05, 1.05); smile(3, 0.14, 0.03, 0.32, 5, -0.8, 0.8); smile(4, 0.13, -0.26, 0.31, 5, 2.4, 3.9);
  // bodybuilder: shades, headband, smug grin
  S.add(bbox(0.46, 0.10, 0.06, 0.02), { v: 2, at: [0, 0.075, 0.245], ...coal }); for (const s of [-1, 1]) S.add(bbox(0.19, 0.13, 0.05, 0.03), { v: 2, at: [s * 0.115, 0.055, 0.265], ...coal });
  S.add(torus(0.262, 0.04, 5, 14), { v: 2, at: [0, 0.165, 0], rot: [PI / 2, 0, 0], col: 0xd8232a, top: 0xff4a4a }); S.add(bbox(0.16, 0.035, 0.03, 0.01), { v: 2, at: [0.03, -0.135, 0.245], rot: [0, 0, 0.2], col: 0xffffff });
  // granny: round specs and rosy cheeks
  for (const s of [-1, 1]) { S.add(torus(0.085, 0.014, 4, 10), { v: 3, at: [s * 0.12, 0.08, 0.325], col: 0xd9a93c, top: 0xffe08a, ch: CH.GLOSS }); S.add(sphere(0.06, 6, 4), { v: 3, at: [s * 0.2, -0.05, 0.25], scl: [1, 0.8, 0.4], col: 0xff8f9a }); S.add(sphere(0.055, 6, 4), { v: 1, at: [s * 0.2, -0.03, 0.255], scl: [1, 0.8, 0.4], col: 0xff9aa4 }); }
  S.add(bbox(0.10, 0.16, 0.03, 0.012), { v: 4, at: [0.05, -0.19, 0.32], rot: [0.3, 0, 0.1], col: 0xe8485c });
  return S;
}
// hat origin = where it sits on the head
export function snowHat() {
  const S = new Sculpt(93); S.sway = () => 0.5;
  S.add(cyl(0.40, 0.42, 0.045, 12), { v: 1, at: [0, 0.02, 0], col: 0x14161d, top: 0x2c3140 }); S.add(lathe([[0.23, 0.03], [0.235, 0.12], [0.25, 0.44], [0.27, 0.47], [0.001, 0.48]], 10), { v: 1, col: 0x12141b, top: 0x343a4c, snow: (x, y, z, nx, ny) => ny > 0.6 ? 0.8 : 0 }); S.add(cyl(0.252, 0.246, 0.10, 10, true), { v: 1, at: [0, 0.10, 0], col: 0xc01822, top: 0xf03a3a }); for (let i = 0; i < 3; i++) S.add(sphere(0.035, 5, 4), { v: 1, at: [0.10 + i * 0.045, 0.10 + (i % 2) * 0.05, 0.225 - i * 0.02], col: i ? 0x1f7a4e : 0xe8323a });
  S.add(sphere(0.2, 8, 5), { v: 1, at: [0.02, 0.47, 0], scl: [1.2, 0.4, 1.2], col: SNOW, snow: 1 });
  // beanie with pom-pom
  S.add(sphere(0.345, 10, 6), { v: 3, at: [0, 0.0, 0], scl: [1, 1.0, 1], col: 0xffffff, tint: 1, warp: (x, y, z) => [x, Math.max(-0.02, y), z] }); S.add(torus(0.325, 0.065, 5, 10), { v: 3, at: [0, 0.02, 0], rot: [PI / 2, 0, 0], col: 0xfff3dc, lump: [0.02, 9, 1] }); S.add(ico(0.12, 1), { v: 3, at: [0, 0.40, 0], lump: [0.04, 11, 1], col: 0xfff3dc });
  // bucket
  S.add(lathe([[0.30, -0.02], [0.32, 0.0], [0.30, 0.02], [0.225, 0.36], [0.001, 0.37]], 10), { v: 4, col: 0x7d889c, top: 0xc5d0e2, ch: CH.GLOSS, snow: (x, y, z, nx, ny) => ny > 0.7 ? 0.9 : 0 }); S.add(torus(0.30, 0.013, 3, 8, PI), { v: 4, at: [0, 0.03, 0], rot: [0.5, 0, 0], scl: [1, 1.05, 1], col: 0x5c6678 });
  // sweatband tail for 2
  for (const s of [-1, 1]) S.add(bbox(0.07, 0.24, 0.02, 0.008), { v: 2, at: [s * 0.05, -0.18, -0.30], rot: [0.4, 0, s * 0.25], col: 0xd8232a });
  return S;
}

// ---------------------------------------------------------------- cars under snow
const CARS = {
  hatch: { L: 3.7, W: 1.74, hood: 1.0, trunk: 0.18, belt: 0.92, roof: 1.52, r1: 0.62, r2: 0.34, wb: 0.66 },
  wagon: { L: 4.7, W: 1.80, hood: 1.25, trunk: 0.14, belt: 0.93, roof: 1.55, r1: 0.70, r2: 0.36, wb: 0.64 },
  pickup: { L: 5.1, W: 1.92, hood: 1.25, trunk: 2.05, belt: 1.08, roof: 1.80, r1: 0.55, r2: 0.12, wb: 0.66, bed: true },
  van: { L: 4.6, W: 1.86, hood: 0.78, trunk: 0.10, belt: 1.02, roof: 1.88, r1: 0.80, r2: 0.26, wb: 0.64 },
};
export function car(type) {
  const o = CARS[type], S = new Sculpt(101 + type.length); S.sway = () => 0; const { L, W, hood, trunk, belt, roof } = o, hw = W / 2, zf = L / 2, zb = -L / 2, body = { col: 0xb8bdc9, top: 0xffffff, tint: 1, ch: CH.GLOSS };
  const snowPad = (x, y, z, w, h, d, sx = 5, sz = 5, m = 0.75) => S.add(boxS(w, 1, d, sx, 1, sz), { at: [x, y, z], warp: (px, py, pz) => { const u = Math.abs(px) / (w / 2), v = Math.abs(pz) / (d / 2), k = Math.pow(clamp01(1 - Math.pow(u, 4)), 0.5) * Math.pow(clamp01(1 - Math.pow(v, 4)), 0.5), n = vn(px * 2.1 + z * 3, 3, pz * 2.1) - 0.5; return py > 0 ? [px * (0.97 + 0.03 * k), h * (0.32 + m * k) + n * 0.10, pz * (0.97 + 0.03 * k)] : [px, -0.03 - 0.09 * (Math.max(u, v) > 0.95 ? vn(px * 4, 1, pz * 4) : 0), pz]; }, col: SNOW, snow: 1, ao: [0.55, 1.05] });
  // lower body: rounded cross sections along z
  const sec = (z, w, y0, y1, r) => { const p = []; const c = [[w - r, y1 - r * 0.8], [-(w - r), y1 - r * 0.8], [-(w - r * 0.6), y0 + r * 0.6], [w - r * 0.6, y0 + r * 0.6]]; const seg = 2; for (let k = 0; k < 4; k++) for (let i = 0; i <= seg; i++) { const a = (k + i / seg) * PI / 2, rr = k < 2 ? r : r * 0.6; p.push([c[k][0] + Math.cos(a) * rr, c[k][1] + Math.sin(a) * rr * (k < 2 ? 0.8 : 1), z]); } return p; };
  const y0 = 0.30, hy = belt - 0.10, ty = trunk > 0.5 ? belt : belt - 0.02;
  S.add(loft([sec(zb, hw * 0.88, y0 + 0.12, ty - 0.12, 0.10), sec(zb + 0.10, hw * 0.97, y0 + 0.02, ty - 0.02, 0.14), sec(zb + 0.6, hw, y0, ty + 0.02, 0.15), sec(0, hw * 1.0, y0, belt + 0.03, 0.15), sec(zf - hood, hw, y0, belt, 0.15), sec(zf - 0.5, hw * 0.985, y0, hy, 0.17), sec(zf - 0.12, hw * 0.94, y0 + 0.02, hy - 0.09, 0.16), sec(zf, hw * 0.84, y0 + 0.12, hy - 0.22, 0.10)]), body);
  // greenhouse
  const cf = zf - hood + 0.10, cb = zb + trunk, cl = cf - cb, ch = roof - belt, tw = 0.80, len1 = cl - o.r1 - o.r2, mid = (cf + cb) / 2, shift = (o.r2 - o.r1) / 2;
  S.add(bbox(W * 0.93, ch, cl, 0.10, tw, len1 / cl, 0, shift), { at: [0, belt + ch / 2 - 0.01, mid], ...body });
  // glass panels lie just proud of the cabin
  const glass = { col: 0x0c1730, top: 0x3c5f9c, ch: CH.GLOSS, ao: [0.8, 1.2] };
  const face = (P) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals(); return g; };
  const yb = belt + 0.05, yt = roof - 0.13, ub = (yb - belt) / ch, ut = (yt - belt) / ch, xw = (u) => W * 0.465 * mix(1, tw, u) + 0.012, zfr = (u) => cf - o.r1 * u, zbk = (u) => cb + o.r2 * u;
  S.add(face([[-xw(ub) + 0.10, yb, zfr(ub) + 0.02], [xw(ub) - 0.10, yb, zfr(ub) + 0.02], [xw(ut) - 0.09, yt, zfr(ut) + 0.02], [-xw(ut) + 0.09, yt, zfr(ut) + 0.02]]), glass);
  S.add(face([[xw(ub) - 0.12, yb, zbk(ub) - 0.02], [-xw(ub) + 0.12, yb, zbk(ub) - 0.02], [-xw(ut) + 0.10, yt, zbk(ut) - 0.02], [xw(ut) - 0.10, yt, zbk(ut) - 0.02]]), glass);
  const splits = type === 'pickup' ? [[0.06, 0.94]] : type === 'hatch' ? [[0.06, 0.52], [0.57, 0.93]] : [[0.05, 0.36], [0.40, 0.67], [0.71, 0.95]];
  for (const s of [-1, 1]) for (const [a, b] of splits) { const zz = (u, k) => mix(zfr(u) - 0.05, zbk(u) + 0.05, k), q = [[s * xw(ub), yb, zz(ub, a)], [s * xw(ub), yb, zz(ub, b)], [s * xw(ut), yt, zz(ut, b)], [s * xw(ut), yt, zz(ut, a)]]; S.add(face(s > 0 ? q : [q[1], q[0], q[3], q[2]]), glass); }
  // wheels, arches, bumpers, lamps
  for (const s of [-1, 1]) for (const zz of [zf - L * 0.19, zb + L * 0.20]) {
    const dk = new THREE.CircleGeometry(0.43, 12), hb = new THREE.CircleGeometry(0.20, 8), ry = s * PI / 2; S.add(dk, { at: [s * (hw + 0.012), 0.38, zz], rot: [0, ry, 0], col: 0x0a0c12 }); S.add(cyl(0.34, 0.34, 0.22, 11), { at: [s * (hw - 0.06), 0.33, zz], rot: [0, 0, PI / 2], col: 0x15171e, top: 0x2b2f3b }); S.add(hb, { at: [s * (hw + 0.055), 0.33, zz], rot: [0, ry, 0], col: 0x9aa4b8, top: 0xdfe6f5, ch: CH.GLOSS });
    S.add(sphere(0.45, 7, 4), { at: [s * (hw + 0.03), 0.0, zz], scl: [0.62, 0.38, 1.25], lump: [0.07, 3, zz], col: SNOW, snow: 1, ao: [0.7, 1] });
  }
  for (const [z, w] of [[zf + 0.02, 0.90], [zb - 0.02, 0.92]]) S.add(bbox(W * w, 0.17, 0.16, 0.05), { at: [0, 0.42, z], col: 0x2a303d, top: 0x59627a, snow: 'up' });
  S.add(bbox(W * 0.46, 0.15, 0.04, 0.02), { at: [0, 0.61, zf + 0.005], col: 0x0d1018, top: 0x20283a });
  for (const s of [-1, 1]) {
    S.add(sphere(0.125, 9, 6), { at: [s * hw * 0.68, 0.64, zf - 0.025], scl: [1.15, 0.92, 0.5], col: 0xfff0c4, emit: 0, ch: CH.ALARM }); S.add(bbox(0.13, 0.24, 0.07, 0.03), { at: [s * hw * 0.80, 0.72, zb + 0.02], col: 0xff2412, ch: CH.ALARM });
    S.add(bbox(0.16, 0.10, 0.09, 0.03), { at: [s * (hw + 0.07), belt + 0.09, cf - 0.18], ...body }); S.add(sphere(0.09, 6, 4), { at: [s * (hw + 0.07), belt + 0.15, cf - 0.18], scl: [1.1, 0.5, 0.7], col: SNOW, snow: 1 });
  }
  S.add(bbox(0.42, 0.12, 0.02, 0.01), { at: [0, 0.60, zb - 0.055], col: 0xe9edf6 });
  // snow
  snowPad(0, roof - 0.03, mid + shift, W * 0.80, 0.24, len1 + 0.16, 4, 5); snowPad(0, hy - 0.05, zf - hood * 0.50, W * 0.86, 0.16, hood * 0.86, 4, 3);
  if (o.bed) {
    const bz = zb + trunk / 2 + 0.02; S.add(bbox(W * 0.86, 0.10, trunk - 0.25, 0.03), { at: [0, belt + 0.02, bz], col: 0x10131b }); snowPad(0, belt - 0.02, bz, W * 0.80, 0.22, trunk - 0.3, 5, 5); for (const s of [-1, 1]) S.add(bbox(0.10, 0.12, trunk - 0.1, 0.03), { at: [s * hw * 0.91, belt + 0.06, bz], ...body, snow: 'up' });
    // a tree strapped into the bed (variant 1)
    S.add(sphere(0.58, 9, 7), { v: 1, warp: (x, y, z) => [x * (1 - clamp01((y + 0.58) / 1.16) ** 1.2 * 0.86), y * 2.4, z * (1 - clamp01((y + 0.58) / 1.16) ** 1.2 * 0.86)], at: [0.05, belt + 0.48, bz + 0.05], rot: [-PI / 2 - 0.10, 0, 0], lump: [0.16, 3.4, 3], paint: (x, y, z) => mix3(lin(0x123f30), lin(0x3f9062), vn(x * 7, y * 7, z * 7)), snow: (x, y, z, nx, ny) => clamp01(ny * 0.8 + 0.1), ao: [0.5, 1] }); S.add(cyl(0.07, 0.07, 0.5, 6), { v: 1, at: [0.05, belt + 0.30, bz + 1.45], rot: [-PI / 2, 0, 0], col: 0x6b4a33, top: 0xb98d5e });
  } else {
    if (trunk > 0.3) snowPad(0, ty - 0.03, zb + trunk * 0.5, W * 0.84, 0.18, trunk * 0.9, 5, 3);
    // reindeer costume: antlers + red nose (variant 1), tree on the roof (variant 2)
    for (const s of [-1, 1]) { const x = s * W * 0.39, y = roof - 0.12, z = cf - o.r1 - 0.25; S.add(tube([[x, y, z], [x + s * 0.12, y + 0.42, z], [x + s * 0.10, y + 0.80, z - 0.06]], 0.045, 5), { v: 1, col: 0x6b4527, top: 0xb98553 }); S.add(tube([[x + s * 0.10, y + 0.34, z], [x + s * 0.40, y + 0.62, z + 0.04]], 0.038, 5), { v: 1, col: 0x7a5232, top: 0xb98553 }); S.add(tube([[x + s * 0.11, y + 0.56, z], [x - s * 0.10, y + 0.84, z]], 0.034, 5), { v: 1, col: 0x7a5232, top: 0xb98553 }); }
    S.add(sphere(0.21, 10, 7), { v: 1, at: [0, 0.68, zf + 0.10], col: 0xc4121c, top: 0xff4a3a, ch: CH.GLOSS });
    S.add(sphere(0.56, 9, 7), { v: 2, warp: (x, y, z) => [x * (1 - clamp01((y + 0.56) / 1.12) ** 1.2 * 0.86), y * 2.6, z * (1 - clamp01((y + 0.56) / 1.12) ** 1.2 * 0.86)], at: [0, roof + 0.42, mid + shift + 0.15], rot: [PI / 2, 0, 0], lump: [0.15, 3.4, 5], paint: (x, y, z) => mix3(lin(0x123f30), lin(0x3f9062), vn(x * 7, y * 7, z * 7)), snow: (x, y, z, nx, ny) => clamp01(ny * 0.75 + 0.05), ao: [0.5, 1] }); S.add(cyl(0.07, 0.07, 0.4, 6), { v: 2, at: [0, roof + 0.40, mid + shift - 1.4], rot: [PI / 2, 0, 0], col: 0x6b4a33, top: 0xb98d5e });
    for (const z of [-0.55, 0.35]) S.add(torus(0.60, 0.022, 3, 10, PI), { v: 2, at: [0, roof - 0.06, mid + shift + z], scl: [0.98, z < 0 ? 1.62 : 1.28, 1], col: 0xd8232a });
  }
  return S.build();
}
// what a car looks like after a parcel came through the sunroof: presents bursting out (own pool, shown on demand)
export function carLoot() {
  const S = new Sculpt(111), r = S.rng; S.sway = () => 0; const W = [0xd8232a, 0x1f8a52, 0x7a35c9, 0x2f7fe0, 0xf2f2f2, 0xffb52e];
  for (let i = 0; i < 17; i++) { const a = r() * TAU, q = Math.sqrt(r()) * 0.72, s = r.range(0.28, 0.50), y = r.range(-0.1, 0.52) * (1 - q * 0.6), c = W[i % 6], R = [r.range(-0.6, 0.6), r() * 3, r.range(-0.6, 0.6)]; const at = [Math.cos(a) * q * 0.82, y + 0.1, Math.sin(a) * q * 1.35]; S.add(bbox(s, s * r.range(0.7, 1), s, 0.03), { at, rot: R, col: c, top: c, ao: [0.6, 1.1] }); S.add(boxS(s * 1.03, s * 1.02, s * 0.2), { at, rot: R, col: 0xe0a62c, top: 0xffdf80, ch: CH.GLOSS }); }
  return S.build();
}

// ---------------------------------------------------------------- the rest of the town
export function bgHouse(k, d = 0) { // d 0 = 45 to 110 m, 1 = beyond
  const S = new Sculpt(121 + k), r = S.rng; S.sway = () => 0; const W = [8.4, 6.6, 10][k], D = [6.6, 6.4, 6.2][k], H = [2.9, 5.0, 2.8][k], R = [2.7, 2.5, 2.4][k];
  const wall = { col: 0x8b93a8, top: 0xffffff, tint: 1, ao: [0.55, 0.95] }; let wv = 1;
  const win = (x, y, z, ry, w = 0.95, h = 1.15) => { const nx = Math.sin(ry), nz = Math.cos(ry); if (!d && ry === 0) S.add(plane(w + 0.26, h + 0.26), { at: [x + nx * 0.02, y, z + nz * 0.02], rot: [0, ry, 0], col: 0xb9c3da, top: 0xe6ecfa }); S.add(plane(w, h), { at: [x + nx * 0.05, y, z + nz * 0.05], rot: [0, ry, 0], col: 0xff9a2e, top: 0xffc468, emit: 2.1, ch: CH.WINDOW, sway: 0, v: 0 }); const c = S.count; for (let i = c - 4; i < c; i++) S.f[i * 4] = wv * 0.013; wv++; S.add(plane(0.06, h), { at: [x + nx * 0.07, y, z + nz * 0.07], rot: [0, ry, 0], col: 0x9aa4bc }); S.add(plane(w + 0.3, 0.2), { at: [x + nx * 0.12, y - h / 2 - 0.1, z + nz * 0.12], rot: [0, ry, 0], col: SNOW, snow: 1 }); };
  const gable = (w, d, h, ro, x, z, ry) => {
    const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, 0, z), hw = w / 2, hd = d / 2;
    S.add(boxS(w, h, d), { m: m.clone().multiply(new THREE.Matrix4().makeTranslation(0, h / 2, 0)), ...wall });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([hw, h, -hd, hw, h, hd, hw, h + ro, 0, -hw, h, hd, -hw, h, -hd, -hw, h + ro, 0], 3)); g.setIndex([0, 2, 1, 3, 5, 4]); g.computeVertexNormals(); S.add(g, { m, ...wall, ao: [0.8, 0.9] });
    // thick pillow of snow over the roof
    const ov = 0.42, th = 0.36, e = [], ns = d ? 1 : 2; for (let i = 0; i <= ns; i++) { const u = i / ns, xx = mix(-hw - ov, hw + ov, u), en = i === 0 || i === ns ? 0.55 : 1, w1 = (vn(u * 7 + k, 2, 1) - 0.5) * 0.16; const yO = (zz) => h + ro * (1 - Math.abs(zz) / hd); const zz = [hd + ov, hd * 0.5, 0, -hd * 0.5, -hd - ov]; const top = zz.map((q, j) => [xx, yO(q) + th * en * (j === 2 ? 0.86 : j % 4 === 0 ? 0.72 : 1.08) + w1, q]), bot = [zz[4], 0, zz[0]].map((q) => [xx, yO(q) - 0.10, q]); e.push([...top, ...bot]); }
    S.add(loft(e), { m, col: SNOW, snow: (x1, y1, z1, nx, ny) => ny > -0.2 ? 1 : 0.2, ao: [0.62, 1.05] });
  };
  gable(W, D, H, R, 0, 0, 0);
  if (k === 0) gable(4.2, 4.6, H * 0.94, 1.9, -W * 0.27, D * 0.42, PI / 2); if (k === 2) gable(4.4, 5, 2.5, 1.8, W * 0.42, D * 0.30, PI / 2); if (k === 1) S.add(bbox(W * 0.7, 0.22, 1.5, 0.05), { at: [0, 2.55, D / 2 + 0.7], col: SNOW, snow: 1 });
  const chx = [W * 0.30, -W * 0.28, -W * 0.36][k]; S.add(boxS(0.95, 2.4, 0.85), { at: [chx, H + R * 0.72, -D * 0.16], col: 0x6b2f26, top: 0xa65443, ao: [0.8, 1] }); if (!d) S.add(boxS(1.12, 0.34, 1.02), { at: [chx, H + R * 0.72 + 1.3, -D * 0.16], col: SNOW, snow: 1 });
  const zf = D / 2, L = k === 1 ? [1.45, 3.9] : [1.55];
  for (const y of L) { for (const x of k === 0 ? [0.10, 0.36] : k === 1 ? [-0.32, 0, 0.32] : [-0.38, -0.18, 0.06]) if (!(k === 1 && y < 2 && x === 0)) win(x * W, y, zf, 0); for (const s of [-1, 1]) { win(s * W / 2, y, D * 0.2, s * PI / 2); if (!d) win(s * W / 2, y, -D * 0.2, s * PI / 2); } }
  if (k === 0) win(-W * 0.27, 1.6, D * 0.42 + 2.3, 0, 1.5, 1.2); if (k === 2) S.add(plane(2.7, 1.9), { at: [W * 0.42, 0.98, D * 0.30 + 2.53], col: 0xaab4cc, top: 0xe4eaf8 });
  const dx = [0.24, 0, -0.06][k] * W + (k === 0 ? -0.3 : 0); if (!d) S.add(plane(0.95, 1.95), { at: [dx, 1.0, zf + 0.03], col: 0x5c1a1c, top: 0xb3322f });
  if (k && !d) S.add(torus(0.24, 0.07, 3, 6), { at: [dx, 1.45, zf + 0.08], col: 0x1d6b47, top: 0x3fa06c });
  return S.build();
}
export function hill(seed) {
  const S = new Sculpt(seed); S.sway = () => 0; const nR = 6, nA = 18, base = S.count;
  const H = (r) => Math.pow(Math.cos(Math.min(1, r) * PI / 2), 1.6), y = (a, r) => H(r) * (0.86 + 0.30 * vn(Math.cos(a) * r * 2.2 + seed, 3, Math.sin(a) * r * 2.2)) - 0.03 * r;
  for (let i = 0; i <= nR; i++) for (let j = 0; j <= nA; j++) { const r = i / nR, a = j / nA * TAU; S.vert(Math.cos(a) * r, y(a, r), Math.sin(a) * r, 0, 1, 0, lin(0xc6d4f6), mix(1, 0.86, r), 0, 0, 0, 1); }
  for (let i = 0; i < nR; i++) for (let j = 0; j < nA; j++) { const a = base + i * (nA + 1) + j, b = a + nA + 1; S.quad(a, a + 1, b + 1, b); }
  const g = S.build(); g.computeVertexNormals(); g.userData.y = y; return g;
}
export function pole() {
  const S = new Sculpt(131); const H = 8.4; S.sway = (x, y) => Math.pow(clamp01(y / H), 2) * 0.5;
  S.add(cyl(0.11, 0.17, H, 7), { at: [0, H / 2, 0], col: 0x33261f, top: 0x6b5443, ao: [0.7, 1], snow: (x, y, z, nx) => nx < -0.6 ? 0.55 : 0 });
  for (const [y, w] of [[H - 0.55, 2.5], [H - 1.35, 1.7]]) { S.add(bbox(w, 0.13, 0.13, 0.02), { at: [0, y, 0.12], col: 0x4c392d, top: 0x7a6250 }); S.add(bbox(w, 0.10, 0.17, 0.04), { at: [0, y + 0.11, 0.12], col: SNOW, snow: 1 }); for (const s of [-0.46, 0, 0.46]) S.add(cyl(0.035, 0.055, 0.18, 5), { at: [s * w, y + 0.18, 0.12], col: 0x6f8fb0, ch: CH.GLOSS }); }
  S.add(cyl(0.24, 0.24, 0.8, 9), { at: [0.36, H - 2.2, 0.05], col: 0x69758a, top: 0x9caabf }); S.add(sphere(0.26, 8, 4), { at: [0.36, H - 1.8, 0.05], scl: [1, 0.5, 1], col: SNOW, snow: 1 }); S.add(sphere(0.18, 7, 4), { at: [0, H, 0], scl: [1, 0.9, 1], col: SNOW, snow: 1 });
  S.add(sphere(0.6, 9, 4), { at: [0, 0, 0], scl: [1, 0.4, 1], lump: [0.08, 3, 2], col: SNOW, snow: 1 }); return S.build();
}
// three wires, unit span along +Z, sag 1 at the middle (scaled per instance); sway weight peaks mid-span
export function wires(N = 14) {
  const S = new Sculpt(132);
  for (const [x, y, sg] of [[-1.15, 0, 1], [0, 0, 1.12], [1.15, 0, 0.94]]) { const p = []; for (let i = 0; i <= N; i++) { const t = i / N; p.push([x, y - 4 * t * (1 - t) * sg, t]); } const b = S.count; for (let i = 0; i <= N; i++) { const t = i / N, sw = 4 * t * (1 - t) * 0.9; for (const [dx, dy, ny] of [[-0.022, 0, 0.2], [0, 0.03, 1], [0.022, 0, 0.2]]) S.vert(p[i][0] + dx, p[i][1] + dy, p[i][2], dx * 30, ny, 0, lin(0x1a2030), 1, sw, 0, 0, dy ? 0.75 : 0.1); } for (let i = 0; i < N; i++) for (let j = 0; j < 2; j++) { const a = b + i * 3 + j; S.quad(a, a + 1, a + 4, a + 3); } }
  return S.build();
}
