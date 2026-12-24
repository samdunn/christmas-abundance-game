// Yard clutter: play equipment, blow-ups, lit lawn stuff, snow banks and the ice that hydrants leave behind.
import * as THREE from 'three';
import { Sculpt, CH, lin, mix, mix3, clamp01, smooth, vn, sphere, ico, octa, tetra, dish, candy, cyl, cone, torus, disc, plane, boxS, lathe, bbox, tube, loft } from './kit.js';
import { SNOW } from './shapes.js';
const PI = Math.PI, TAU = PI * 2, S1 = { col: SNOW, snow: 1, ao: [0.6, 1.05] };
export const MAT = 8, SWING = 9; // channels: springy mat (moves with extra), swing seats (turn about the bar)

export function trampoline() {
  const S = new Sculpt(201); S.sway = () => 0; const R = 1.65, H = 0.82;
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; S.add(tube([[Math.cos(a) * R, H, Math.sin(a) * R], [Math.cos(a) * R * 1.03, 0, Math.sin(a) * R * 1.03]], 0.04, 5), { col: 0x6f7b90, top: 0xaab6cc }); }
  S.add(torus(R, 0.055, 5, 20), { at: [0, H, 0], rot: [PI / 2, 0, 0], col: 0x7f8ba2 });
  S.add(new THREE.RingGeometry(R * 0.80, R * 1.05, 22, 1), { at: [0, H + 0.05, 0], rot: [-PI / 2, 0, 0], col: 0x2f6fe0, top: 0x4c92ff, tint: 1, snow: (x, y, z) => smooth(0.45, 0.75, vn(x * 1.6, 2, z * 1.6)) });
  { const g = new THREE.RingGeometry(0.001, R * 0.81, 18, 4); g.rotateX(-PI / 2); S.add(g, { at: [0, H + 0.03, 0], col: 0x10131d, top: 0x10131d, snow: (x, y, z) => clamp01(1.15 - Math.hypot(x - 0.35, z + 0.25) * 0.95 + (vn(x * 3, 1, z * 3) - 0.5) * 0.7), sway: (x, y, z) => 1 - Math.pow(Math.hypot(x, z) / (R * 0.82), 2), ch: MAT, ao: [1, 1] }); }
  S.add(new THREE.CircleGeometry(R * 1.1, 14), { at: [0, 0.03, 0], rot: [-PI / 2, 0, 0], col: 0x27376b, ao: [0.8, 0.8] }); // baked contact shade
  return S.build();
}
export function swingSet() {
  const S = new Sculpt(202); S.sway = () => 0; const H = 2.35, W = 1.7, fr = { col: 0xb3222c, top: 0xf0564a, ch: CH.GLOSS };
  S.add(tube([[-W, H, 0], [W, H, 0]], 0.055, 6), fr); S.add(boxS(W * 2, 0.07, 0.13), { at: [0, H + 0.07, 0], ...S1 });
  for (const s of [-1, 1]) for (const z of [-1, 1]) S.add(tube([[s * W, H, 0], [s * (W + 0.16), 0, z * 0.95]], 0.048, 6), { col: 0xc9d2e4, top: 0xf2f6ff });
  for (const x of [-0.75, 0.75]) { for (const s of [-1, 1]) S.add(tube([[x + s * 0.24, H - 0.04, 0], [x + s * 0.24, 0.62, 0]], 0.014, 4), { col: 0x8592a8, ch: SWING, sway: x > 0 ? 1 : -0.8 }); S.add(bbox(0.58, 0.06, 0.26, 0.02), { at: [x, 0.60, 0], col: x > 0 ? 0xffb52e : 0x2f7fe0, ch: SWING, sway: x > 0 ? 1 : -0.8 }); S.add(boxS(0.56, 0.09, 0.24, 2, 1, 2), { at: [x, 0.67, 0], lump: [0.02, 6, 1], ...S1, ch: SWING, sway: x > 0 ? 1 : -0.8 }); }
  return S.build();
}
export function pool() {
  const S = new Sculpt(203); S.sway = () => 0; const R = 1.35;
  S.add(lathe([[R * 0.96, 0], [R * 1.05, 0.10], [R * 1.03, 0.30], [R * 0.98, 0.40], [R * 0.90, 0.38], [R * 0.90, 0.24]], 18), { col: 0x2458c8, top: 0x63b4ff, ch: CH.GLOSS, snow: (x, y, z, nx, ny) => ny > 0.5 ? smooth(0.3, 0.6, vn(x * 2, 4, z * 2)) : 0 });
  S.add(new THREE.CircleGeometry(R * 0.93, 18), { at: [0, 0.27, 0], rot: [-PI / 2, 0, 0], col: 0x86c8ff, top: 0xd9f2ff, ch: CH.GLOSS, ao: [1, 1], snow: (x, y, z) => clamp01(Math.hypot(x, z) / R * 0.75) });
  // a rubber duck, frozen in mid-paddle
  const d = [0.32, 0.36, 0.15]; S.add(sphere(0.21, 9, 7), { at: d, scl: [1.25, 0.82, 1], col: 0xffb514, top: 0xffe14a, ch: CH.GLOSS }); S.add(sphere(0.135, 8, 6), { at: [d[0] + 0.18, d[1] + 0.24, d[2]], col: 0xffc21e, top: 0xffe86a, ch: CH.GLOSS }); S.add(cone(0.06, 0.13, 5), { at: [d[0] + 0.34, d[1] + 0.22, d[2]], rot: [0, 0, -PI / 2], col: 0xff6a1a }); for (const s of [-1, 1]) S.add(sphere(0.022, 4, 3), { at: [d[0] + 0.28, d[1] + 0.29, d[2] + s * 0.075], col: 0x111218 }); S.add(sphere(0.10, 6, 4), { at: [d[0] + 0.17, d[1] + 0.355, d[2]], scl: [1, 0.5, 1], ...S1 });
  return S.build();
}
export function fort() {
  const S = new Sculpt(204), r = S.rng; S.sway = () => 0; const R = 1.9, n = 9;
  for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) { if (k === 2 && i % 2) continue; const a = -0.25 + (i + (k % 2) * 0.5) / n * PI * 1.12, w = 0.70; S.add(bbox(w, 0.40, 0.44, 0.10), { at: [Math.cos(a) * R, 0.20 + k * 0.37, Math.sin(a) * R], rot: [r.range(-0.04, 0.04), -a + PI / 2, r.range(-0.05, 0.05)], ...S1, ao: [0.42, 1.05] }); }
  for (const [x, y, z] of [[0, 0.16, 0], [0.32, 0.16, 0.05], [0.16, 0.16, 0.30], [-0.16, 0.16, 0.28], [0.16, 0.42, 0.13], [0.02, 0.42, 0.2], [0.09, 0.64, 0.17]]) S.add(sphere(0.17, 7, 5), { at: [x, y, z - 0.1], ...S1 });
  S.add(tube([[-1.75, 0.6, 0.5], [-1.80, 2.5, 0.5]], 0.028, 5), { col: 0x5a4030, top: 0x8c6748 }); { const g = plane(0.78, 0.46); S.add(g, { at: [-1.38, 2.22, 0.52], warp: (x, y, z) => [x, y + Math.sin(x * 6) * 0.05, Math.sin(x * 5) * 0.08], col: 0xc01822, top: 0xff4a3a }); S.add(g.clone(), { at: [-1.38, 2.22, 0.515], rot: [0, PI, 0], scl: [1, 1, 1], col: 0xc01822, top: 0xff4a3a }); }
  S.add(sphere(2.3, 14, 4), { at: [0, -0.12, 0.2], scl: [1, 0.09, 1], ...S1, ao: [0.75, 0.95] }); return S.build();
}
export function hoop() {
  const S = new Sculpt(205); const H = 3.6; S.sway = (x, y) => Math.pow(clamp01(y / H), 2) * 0.4;
  S.add(tube([[0, 0, -0.5], [0, 2.7, -0.5], [0, 3.15, -0.05]], 0.06, 7), { col: 0x3a4356, top: 0x7c88a0 }); S.add(bbox(1.32, 0.88, 0.05, 0.02), { at: [0, 3.25, 0], col: 0xdfe6f6, top: 0xffffff }); for (const [x, y, w, h] of [[0, 3.33, 0.48, 0.035], [0, 3.03, 0.48, 0.035], [-0.23, 3.18, 0.035, 0.32], [0.23, 3.18, 0.035, 0.32]]) S.add(plane(w, h), { at: [x, y, 0.032], col: 0xe83a2a });
  S.add(torus(0.24, 0.02, 4, 14), { at: [0, 2.95, 0.28], rot: [PI / 2, 0, 0], col: 0xff5a1e }); { const g = cyl(0.24, 0.15, 0.38, 10, true); S.add(g, { at: [0, 2.75, 0.28], col: 0xcfd9ee, top: 0xffffff, snow: (x, y, z) => (Math.floor((Math.atan2(z - 0.28, x) + y * 3) * 3) & 1) ? 0.8 : 0 }); }
  S.add(boxS(1.36, 0.16, 0.15, 5, 1, 1), { at: [0, 3.75, 0], lump: [0.04, 4, 2], ...S1 }); S.add(sphere(0.45, 9, 4), { at: [0, 0, -0.5], scl: [1, 0.4, 1], lump: [0.06, 4, 1], ...S1 }); return S.build();
}
export function sled() { // origin at its middle so it can tumble
  const S = new Sculpt(206); S.sway = () => 0; for (const s of [-1, 1]) S.add(tube([[s * 0.24, -0.10, -0.62], [s * 0.24, -0.13, 0.35], [s * 0.24, -0.06, 0.62], [s * 0.24, 0.10, 0.72], [s * 0.24, 0.16, 0.62]], 0.022, 5), { col: 0xc01822, top: 0xff5a4a, ch: CH.GLOSS });
  for (let i = 0; i < 4; i++) S.add(bbox(0.12, 0.03, 1.12, 0.01), { at: [(i - 1.5) * 0.135, 0.02, -0.04], col: 0x9a6535, top: 0xe0a566 }); for (const z of [-0.42, 0.34]) S.add(boxS(0.52, 0.10, 0.06), { at: [0, -0.05, z], col: 0x7d4f28 }); S.add(boxS(0.34, 0.07, 0.62, 3, 1, 3), { at: [0.05, 0.07, -0.12], lump: [0.03, 5, 1], ...S1 }); return S.build();
}
export function birdBath() {
  const S = new Sculpt(207); S.sway = () => 0; S.add(lathe([[0.001, 0], [0.30, 0], [0.30, 0.08], [0.16, 0.16], [0.10, 0.32], [0.10, 0.66], [0.17, 0.78], [0.42, 0.86], [0.50, 0.96], [0.46, 0.98], [0.40, 0.92], [0.001, 0.90]], 12), { col: 0x6d7890, top: 0xc3cee4 });
  S.add(sphere(0.43, 11, 5), { at: [0, 0.92, 0], scl: [1, 0.46, 1], lump: [0.04, 4, 2], ...S1 }); return S.build();
}
export function cardinal() { // tiny red bird; flies off when startled
  const S = new Sculpt(208); S.sway = () => 0; S.add(sphere(0.095, 8, 6), { scl: [0.85, 1, 1.25], rot: [-0.4, 0, 0], col: 0xa80f1a, top: 0xff3a30 }); S.add(sphere(0.066, 7, 5), { at: [0, 0.10, 0.07], col: 0xc8141f, top: 0xff4a3a }); S.add(cone(0.035, 0.09, 4), { at: [0, 0.185, 0.045], rot: [-0.5, 0, 0], col: 0xe0242a }); S.add(cone(0.025, 0.06, 4), { at: [0, 0.095, 0.155], rot: [PI / 2, 0, 0], col: 0xff9a2e }); S.add(bbox(0.06, 0.02, 0.17, 0.005), { at: [0, -0.05, -0.16], rot: [0.5, 0, 0], col: 0x8c0d17 });
  for (const s of [-1, 1]) S.add(bbox(0.16, 0.015, 0.11, 0.005), { at: [s * 0.12, 0.03, -0.01], col: 0xb3121d, top: 0xe8323a, ch: 10, sway: s }); return S.build();
}
export function candyCane() {
  const S = new Sculpt(209); const H = 1.55; S.sway = (x, y) => Math.pow(clamp01(y / H), 1.5) * 0.35; const L1 = H * 0.72, L2 = 0.25 * PI * 1.06, LL = L1 + L2;
  candy(S, (t) => { const d = t * LL; if (d < L1) return [0, d]; const a = (d - L1) / 0.25; return [0.25 - Math.cos(a) * 0.25, L1 + Math.sin(a) * 0.27]; }, { n: 14, r: 0.078, seg: 6, slant: 0.03, emit: 0.24 });
  S.add(sphere(0.10, 6, 4), { at: [0.24, H * 0.72 + 0.32, 0], scl: [1.4, 0.55, 0.9], ...S1 }); S.add(sphere(0.24, 7, 4), { at: [0, 0, 0], scl: [1, 0.45, 1], ...S1 }); for (const s of [-1, 1]) S.add(sphere(0.085, 6, 4), { at: [s * 0.085, H * 0.56, 0.08], scl: [1, 0.7, 0.5], rot: [0, 0, s * 0.4], col: 0x146b41, top: 0x35b070 }); return S.build();
}
export function deer() { // white wire deer full of warm bulbs; variant 1 looks up, variant 2 grazes
  const S = new Sculpt(210); S.sway = (x, y) => clamp01(y / 1.8) * 0.3; const m = { col: 0xffd9a0, top: 0xfff2d8, emit: 1.15, ao: [1, 1] }, t = (p, r = 0.028, v = 0, sg = 3) => S.add(tube(p, r * 1.15, sg, false), { ...m, v });
  for (const s of [-1, 1]) { for (const z of [-0.42, 0.42]) t([[s * 0.15, 0.95, z], [s * 0.17, 0.50, z + (z > 0 ? 0.05 : -0.07)], [s * 0.16, 0, z]], 0.026); t([[s * 0.17, 1.12, -0.5], [s * 0.20, 1.18, 0], [s * 0.17, 1.10, 0.5]]); t([[s * 0.15, 0.86, -0.46], [s * 0.18, 0.80, 0], [s * 0.15, 0.88, 0.48]]); }
  for (const z of [-0.5, -0.17, 0.17, 0.5]) S.add(torus(0.215, 0.024, 3, 8), { at: [0, 1.0, z], scl: [0.92, 1, 1], ...m }); t([[0, 1.02, -0.52], [0, 1.18, -0.68]]);
  t([[0, 1.12, 0.48], [0, 1.45, 0.66], [0, 1.72, 0.74]], 0.05, 1); S.add(sphere(0.115, 7, 5), { at: [0, 1.78, 0.84], scl: [0.8, 0.8, 1.5], v: 1, ...m }); S.add(sphere(0.045, 5, 4), { at: [0, 1.77, 1.02], v: 1, col: 0xff2a1a, emit: 4, ao: [1, 1] });
  for (const s of [-1, 1]) { t([[s * 0.05, 1.86, 0.76], [s * 0.20, 2.10, 0.66], [s * 0.18, 2.38, 0.72]], 0.02, 1); t([[s * 0.17, 2.05, 0.68], [s * 0.36, 2.22, 0.78]], 0.016, 1); t([[s * 0.19, 2.2, 0.69], [s * 0.06, 2.36, 0.62]], 0.016, 1); }
  t([[0, 1.10, 0.48], [0, 0.95, 0.80], [0, 0.55, 0.98]], 0.05, 2); S.add(sphere(0.11, 7, 5), { at: [0, 0.42, 1.06], scl: [0.8, 0.8, 1.45], rot: [0.9, 0, 0], v: 2, ...m }); for (const s of [-1, 1]) t([[s * 0.05, 0.55, 1.0], [s * 0.22, 0.72, 1.12], [s * 0.24, 0.92, 1.05]], 0.02, 2);
  for (let i = 0; i < 24; i++) { const r = S.rng, a = r() * TAU, z = r.range(-0.5, 0.5); S.add(tetra(0.034), { at: [Math.cos(a) * 0.205, 1 + Math.sin(a) * 0.215, z], col: 0xffcf7a, emit: 4.2, ao: [1, 1] }); } return S.build();
}
export function ornament() { // giant bauble, origin at its centre so it can roll away
  const S = new Sculpt(211); S.sway = () => 0; const g = sphere(0.62, 14, 10); S.add(g, { col: 0x9a9a9a, top: 0xffffff, tint: 1, ch: CH.GLOSS, ao: [0.5, 1.1], paint: (x, y, z, nx, ny, nz, t) => { const b = Math.abs(y) < 0.10 ? 1 : 0; return b ? lin(0xffffff) : mix3(lin(0xa0a0a0), lin(0xffffff), t); } });
  const n = 12; for (let i = 0; i < n; i++) { const a = i / n * TAU; S.add(octa(0.07), { at: [Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62], scl: [0.5, 1.2, 0.8], rot: [0, -a, 0], col: 0xffc24a, top: 0xffeaa0, emit: 0.35, ch: CH.GLOSS, ao: [1, 1] }); } S.add(cyl(0.13, 0.15, 0.13, 9), { at: [0, 0.66, 0], col: 0xc98f2a, top: 0xffe08a, ch: CH.GLOSS }); S.add(torus(0.08, 0.02, 4, 8), { at: [0, 0.78, 0], col: 0xffd36b }); S.add(sphere(0.34, 10, 4), { at: [0.03, 0.52, 0], scl: [1.1, 0.42, 1.1], lump: [0.04, 4, 1], ...S1, snow: (x, y) => y > 0.52 ? 1 : 0.4 }); return S.build();
}
// ---- blow-ups: glow softly from inside, seams painted in, wobble a lot
const puffy = (S, H) => { S.sway = (x, y) => Math.pow(clamp01(y / H), 1.35) * 1.0; };
export function airSnowman() {
  const S = new Sculpt(212); puffy(S, 3.4); const w = { col: 0xd9e4ff, top: 0xffffff, emit: 0.34, ao: [0.6, 1], ch: CH.GLOSS }; S.add(sphere(0.98, 16, 10), { at: [0, 0.90, 0], scl: [1.05, 0.92, 1], ...w }); S.add(sphere(0.76, 15, 9), { at: [0, 2.14, 0], ...w }); S.add(sphere(0.58, 14, 9), { at: [0, 3.05, 0], ...w });
  S.add(torus(0.56, 0.15, 6, 14), { at: [0, 2.66, 0], rot: [PI / 2, 0, 0], col: 0xb31420, top: 0xff3a34, emit: 0.30, ch: CH.GLOSS }); S.add(bbox(0.28, 0.85, 0.14, 0.06), { at: [0.24, 2.24, 0.72], rot: [-0.16, 0, 0.14], col: 0xb31420, top: 0xff3a34, emit: 0.3 });
  S.add(cyl(0.72, 0.72, 0.11, 16), { at: [0, 3.46, 0], col: 0x13161f, top: 0x2f374a, ch: CH.GLOSS }); S.add(cyl(0.46, 0.44, 0.62, 14), { at: [0, 3.8, 0], col: 0x13161f, top: 0x3a4460, ch: CH.GLOSS }); S.add(cyl(0.47, 0.47, 0.15, 14, true), { at: [0, 3.60, 0], col: 0x2fbf6a, emit: 0.4 });
  for (const s of [-1, 1]) { S.add(sphere(0.085, 7, 5), { at: [s * 0.2, 3.16, 0.52], col: 0x0f1016 }); S.add(tube([[s * 0.6, 2.28, 0.1], [s * 1.12, 2.62, 0.15], [s * 1.34, 2.98, 0.15]], (t) => 0.18, 7), { ...w }); S.add(sphere(0.23, 8, 6), { at: [s * 1.37, 3.08, 0.15], col: 0x1f8a52, top: 0x45d083, emit: 0.3, ch: CH.GLOSS }); } S.add(cone(0.11, 0.5, 8), { at: [0, 3.05, 0.78], rot: [PI / 2, 0, 0], col: 0xff7a1e, top: 0xffa84a, emit: 0.5 });
  for (let i = 0; i < 3; i++) S.add(sphere(0.09, 6, 5), { at: [0, 2.48 - i * 0.36, 0.70 + (i ? 0.04 : -0.03)], col: 0x12131a }); for (let i = 0; i < 6; i++) { const a = mix(-1, 1, i / 5); S.add(sphere(0.045, 5, 4), { at: [Math.sin(a) * 0.26, 3.04 - Math.cos(a) * 0.22, 0.53], col: 0x12131a }); } S.add(cyl(0.9, 1.0, 0.12, 14), { at: [0, 0.06, 0], col: 0x99a8cc }); return S.build();
}
export function airPenguin() {
  const S = new Sculpt(213); puffy(S, 2.9); const b = { col: 0x101a38, top: 0x2c4aa0, emit: 0.16, ch: CH.GLOSS }; S.add(sphere(1, 16, 11), { at: [0, 1.22, 0], scl: [0.95, 1.18, 0.86], ...b }); S.add(dish(0.97, 1.21, 0.885, 1.0, 16, 4), { at: [0, 1.20, 0], rot: [0.06, 0, 0], col: 0xdfe8ff, top: 0xffffff, emit: 0.36, ch: CH.GLOSS }); S.add(sphere(0.62, 14, 9), { at: [0, 2.42, 0], ...b });
  for (const s of [-1, 1]) { S.add(dish(0.64, 0.64, 0.64, 0.40, 11, 2), { at: [0, 2.42, 0], rot: [-0.10, s * 0.40, 0], col: 0xf2f6ff, emit: 0.38 }); S.add(sphere(0.085, 7, 5), { at: [s * 0.20, 2.47, 0.60], scl: [1, 1.2, 0.5], col: 0x0b0d14, ch: CH.GLOSS }); S.add(sphere(0.5, 9, 6), { at: [s * 0.98, 1.42, 0.05], scl: [0.26, 1.15, 0.6], rot: [0, 0, s * 0.42], ...b }); S.add(sphere(0.34, 9, 5), { at: [s * 0.40, 0.12, 0.45], scl: [1, 0.42, 1.3], col: 0xff8a1e, top: 0xffb64a, emit: 0.35, ch: CH.GLOSS }); }
  S.add(cone(0.14, 0.34, 7), { at: [0, 2.32, 0.72], rot: [PI / 2, 0, 0], col: 0xff8a1e, top: 0xffc05a, emit: 0.4 }); S.add(torus(0.58, 0.15, 6, 14), { at: [0, 2.0, 0.03], rot: [PI / 2, 0, 0], scl: [1, 1, 1], col: 0xb31420, top: 0xff3a34, emit: 0.3 }); S.add(bbox(0.27, 0.7, 0.14, 0.06), { at: [-0.25, 1.68, 0.78], rot: [-0.1, 0, -0.12], col: 0xb31420, top: 0xff3a34, emit: 0.3 });
  S.add(cone(0.56, 0.95, 12), { at: [0.10, 3.18, -0.02], rot: [0.06, 0, -0.26], col: 0xb31420, top: 0xff3a34, emit: 0.3 }); S.add(torus(0.51, 0.13, 6, 14), { at: [0, 2.82, 0], rot: [PI / 2 + 0.05, 0.1, 0], col: 0xe8efff, top: 0xffffff, emit: 0.4 }); S.add(sphere(0.19, 8, 6), { at: [0.25, 3.68, -0.05], col: 0xf2f6ff, emit: 0.45 }); return S.build();
}
export function airArch() {
  const S = new Sculpt(214); puffy(S, 3.3); candy(S, (t) => { const a = t * PI; return [-Math.cos(a) * 1.75, 0.25 + Math.pow(Math.max(0, Math.sin(a)), 0.8) * 2.75]; }, { n: 30, every: 2, r: 0.34, seg: 9, slant: 0.022, a: 0xfff2ea, b: 0xd01526, emit: 0.34 }); for (const s of [-1, 1]) { S.add(cyl(0.48, 0.52, 0.32, 12), { at: [s * 1.75, 0.16, 0], col: 0x176b41, top: 0x35b070, emit: 0.2 }); S.add(sphere(0.30, 8, 6), { at: [s * 0.32, 3.18, 0.28], scl: [1.1, 0.72, 0.5], rot: [0, 0, s * 0.35], col: 0x176b41, top: 0x3fd083, emit: 0.32, ch: CH.GLOSS }); } S.add(sphere(0.17, 8, 6), { at: [0, 3.12, 0.38], col: 0xffc24a, top: 0xffe9a0, emit: 0.6 });
  S.add(boxS(1.5, 0.13, 0.36, 6, 1, 1), { at: [0, 3.36, 0], lump: [0.03, 4, 2], ...S1 }); return S.build();
}
export function ball() { const S = new Sculpt(215); S.sway = () => 0; S.add(sphere(1, 12, 8), { lump: [0.05, 2.2, 3], col: SNOW, snow: 1, ao: [0.6, 1.05] }); return S.build(); }
// ploughed snow along the kerb, 5.4 m long
export function berm(seed, nx = 13, nz = 5) {
  const S = new Sculpt(220 + seed); S.sway = () => 0; const L = 8.4, W = 2.0, b = S.count, y = (x, z) => { const u = Math.abs(x) / (L / 2), zz = z + (vn(x * 0.8, 7, seed) - 0.5) * 0.5, v = Math.min(1, Math.abs(zz) / (W / 2)); return 0.86 * Math.pow(Math.cos(v * PI / 2), 1.25) * Math.pow(Math.cos(Math.min(1, u) * PI / 2), 0.75) * (0.18 + 1.0 * vn(x * 1.35 + seed * 9, 1, z * 1.5) ** 1.4) - 0.05; };
  const e = 0.12; for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { const x = (i / nx - 0.5) * L, z = (j / nz - 0.5) * W, h = y(x, z), dx = (y(x + e, z) - y(x - e, z)) / (2 * e), dz = (y(x, z + e) - y(x, z - e)) / (2 * e), l = Math.hypot(dx, 1, dz); S.vert(x, h, z, -dx / l, 1 / l, -dz / l, lin(SNOW), 0.66 + 0.55 * h, 0, 0, 0, 1); }
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const a = b + i * (nz + 1) + j; S.quad(a, a + 1, a + nz + 2, a + nz + 1); } return S.build();
}
// frozen splash left by a hydrant
export function iceSplash() {
  const S = new Sculpt(230), r = S.rng; S.sway = () => 0; for (let i = 0; i < 15; i++) { const a = i * 2.4, q = r.range(0.35, 1.25), h = r.range(1.0, 2.5), P = []; for (let k = 0; k <= 5; k++) { const t = k / 5; P.push([Math.cos(a) * q * t, 0.55 + 4 * h * t * (1 - t) * 0.85 - t * 0.5, Math.sin(a) * q * t]); } S.add(tube(P, (t) => mix(0.085, 0.045, t), 5), { col: 0x6fbdf0, top: 0xe6f8ff, emit: 0.10, ch: CH.GLOSS, ao: [0.8, 1.1], snow: (x, y, z, nx, ny) => ny > 0.75 ? 0.5 : 0 }); S.add(cone(0.06, r.range(0.2, 0.5), 4), { at: [Math.cos(a) * q * 0.62, 0.55 + h * 0.62, Math.sin(a) * q * 0.62], rot: [PI, 0, 0], col: 0xbfe8ff, top: 0x8accf5, ch: CH.GLOSS }); }
  S.add(sphere(1.3, 12, 4), { scl: [1, 0.10, 1], col: 0x9ad4fa, top: 0xe6f8ff, ch: CH.GLOSS }); return S.build();
}
