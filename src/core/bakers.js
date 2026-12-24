// Noise and puffs for the shaders, painted at the start as plain bytes. Only arithmetic: the worker (core/bakery.js) runs this next to the game.
import { makeRng } from './rng.js';

// 256 x 256, tiles. R clouds, G fine fbm, B brush strokes, A white
export function noise() {
  const N = 256, d = new Uint8Array(N * N * 4); let s = 1234567; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const grid = (px, py) => { const g = new Float32Array(px * py * 2); for (let i = 0; i < px * py; i++) { const a = rnd() * 6.2831853; g[i * 2] = Math.cos(a); g[i * 2 + 1] = Math.sin(a); }
    return (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
      const at = (i, j) => (((yi + j) % py + py) % py * px + ((xi + i) % px + px) % px) * 2; const a = at(0, 0), b = at(1, 0), c = at(0, 1), e = at(1, 1);
      const n0 = g[a] * fx + g[a + 1] * fy, n1 = g[b] * (fx - 1) + g[b + 1] * fy, n2 = g[c] * fx + g[c + 1] * (fy - 1), n3 = g[e] * (fx - 1) + g[e + 1] * (fy - 1);
      return n0 + (n1 - n0) * u + (n2 - n0) * v + (n0 - n1 - n2 + n3) * u * v; }; };
  const fbm = (px, py, oct, gain = .5) => { const L = []; for (let i = 0; i < oct; i++) L.push([grid(px << i, py << i), px << i, py << i, Math.pow(gain, i)]); return (u, v) => { let r = 0; for (const [f, a, b, w] of L) r += f(u * a, v * b) * w; return r; }; };
  const chan = (k, fn) => { const t = new Float32Array(N * N); let lo = 1e9, hi = -1e9; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const v = fn(x / N, y / N); t[y * N + x] = v; if (v < lo) lo = v; if (v > hi) hi = v; } for (let i = 0; i < N * N; i++) d[i * 4 + k] = (t[i] - lo) / (hi - lo) * 255; };
  const A = fbm(4, 4, 5), B = fbm(8, 8, 4, .6), W = fbm(3, 3, 3), S = fbm(5, 28, 3, .55); chan(0, A); chan(1, B); chan(2, (u, v) => S(u + W(u, v) * .08, v + W(v, u) * .05)); for (let i = 0; i < N * N; i++) d[i * 4 + 3] = rnd() * 255;
  return d;
}

// the coal smoke's "cauliflower", tiles. RG normal, B height, A a soft noise
export function smoke(size) {
  const S = size, rng = makeRng(1225), H = new Float32Array(S * S), A = new Float32Array(S * S);
  const layer = (cells, amp, rad, out, soft) => { const px = [], py = [], pr = []; for (let i = 0; i < cells * cells; i++) { px.push(rng()); py.push(rng()); pr.push(rad * (.75 + .5 * rng())); }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S * cells, v = y / S * cells, cx = Math.floor(u), cy = Math.floor(v); let m = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const gx = cx + i, gy = cy + j, k = ((gy + cells) % cells) * cells + (gx + cells) % cells, dx = gx + px[k] - u, dy = gy + py[k] - v, q = 1 - (dx * dx + dy * dy) / (pr[k] * pr[k]); if (q > 0) { const h = soft ? q * q * (3 - 2 * q) : Math.sqrt(q); if (soft) m += h * (k % 2 ? 1 : -1); else if (h > m) m = h; } } out[y * S + x] += m * amp; } };
  layer(3, .62, 1.02, H); layer(7, .27, .95, H); layer(15, .11, .92, H); layer(5, .5, 1.1, A, true); layer(12, .28, 1, A, true); layer(26, .14, 1, A, true);
  const D = new Uint8Array(S * S * 4), k = S / 256 * 7.5; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, l = H[y * S + (x + S - 1) % S], r = H[y * S + (x + 1) % S], d = H[((y + S - 1) % S) * S + x], u = H[((y + 1) % S) * S + x]; let nx = (l - r) * k, ny = (d - u) * k; const n = 1 / Math.sqrt(nx * nx + ny * ny + 1); D[i * 4] = (nx * n * .5 + .5) * 255; D[i * 4 + 1] = (ny * n * .5 + .5) * 255; D[i * 4 + 2] = Math.min(1, H[i]) * 255; D[i * 4 + 3] = Math.max(0, Math.min(1, .5 + A[i] * .55)) * 255; }
  return D;
}

const mul = (seed) => { let a = seed | 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

// 48 x 48 x 48, tiles. R big round lumps, G small round lumps, B and A smooth noise
export function noise3(N) {
  const r = mul(991); const fill = (n) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = r(); return o; };
  const lump = (F) => { const P = fill(F * F * F * 3), o = new Float32Array(N * N * N); let k = 0;
    for (let z = 0; z < N; z++) { const pz = z / N * F, iz = pz | 0; for (let y = 0; y < N; y++) { const py = y / N * F, iy = py | 0; for (let x = 0; x < N; x++) { const px = x / N * F, ix = px | 0; let m = 9;
      for (let dz = -1; dz < 2; dz++) { const cz = (iz + dz + F) % F, wz = iz + dz - pz; for (let dy = -1; dy < 2; dy++) { const cy = (iy + dy + F) % F, wy = iy + dy - py, row = (cz * F + cy) * F; for (let dx = -1; dx < 2; dx++) {
        const c = (row + (ix + dx + F) % F) * 3, ex = ix + dx - px + P[c], ey = wy + P[c + 1], ez = wz + P[c + 2], d = ex * ex + ey * ey + ez * ez; if (d < m) m = d; } } }
      o[k++] = Math.max(0, 1 - m * 1.15); } } } return o; };
  const smooth = (F) => { const V = fill(F * F * F), o = new Float32Array(N * N * N); let k = 0; const s = (t) => t * t * (3 - 2 * t), l = (p, q, t) => p + (q - p) * t;
    for (let z = 0; z < N; z++) { const pz = z / N * F, iz = pz | 0, fz = s(pz - iz), z1 = (iz + 1) % F; for (let y = 0; y < N; y++) { const py = y / N * F, iy = py | 0, fy = s(py - iy), y1 = (iy + 1) % F; for (let x = 0; x < N; x++) { const px = x / N * F, ix = px | 0, fx = s(px - ix), x1 = (ix + 1) % F;
      const a = (iz * F + iy) * F, b = (iz * F + y1) * F, c = (z1 * F + iy) * F, d = (z1 * F + y1) * F;
      o[k++] = l(l(l(V[a + ix], V[a + x1], fx), l(V[b + ix], V[b + x1], fx), fy), l(l(V[c + ix], V[c + x1], fx), l(V[d + ix], V[d + x1], fx), fy), fz); } } } return o; };
  const L4 = lump(4), L8 = lump(8), s4 = smooth(4), s8 = smooth(8), s12 = smooth(12), q4 = smooth(4), q8 = smooth(8); const d = new Uint8Array(N * N * N * 4);
  for (let i = 0; i < N * N * N; i++) { d[i * 4] = L4[i] * 255; d[i * 4 + 1] = L8[i] * 255; d[i * 4 + 2] = (s4[i] * .55 + s8[i] * .3 + s12[i] * .15) * 255; d[i * 4 + 3] = (q4[i] * .6 + q8[i] * .4) * 255; }
  return d;
}

// 2 x 2 atlas of soft lumpy puffs: R light from the upper left, G density, B depth inside the puff, A fine break-up
export function puffs(S) {
  const r = mul(4242), W = S * 2, d = new Uint8Array(W * W * 4), noise = new Float32Array(33 * 33); for (let i = 0; i < noise.length; i++) noise[i] = r();
  const vn = (x, y) => { x = ((x % 32) + 32) % 32; y = ((y % 32) + 32) % 32; const ix = x | 0, iy = y | 0, fx = x - ix, fy = y - iy, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), a = iy * 33 + ix; return (noise[a] + (noise[a + 1] - noise[a]) * sx) * (1 - sy) + (noise[a + 33] + (noise[a + 34] - noise[a + 33]) * sx) * sy; };
  const H = new Float32Array(S * S);
  for (let c = 0; c < 4; c++) {
    const balls = [[0, 0, .40, 1]]; for (let i = 0; i < 15; i++) { const a = i / 15 * 6.283 + r() * .5, q = .28 + r() * .26; balls.push([Math.cos(a) * q, Math.sin(a) * q * .85 - .04, .13 + r() * .13, .55 + r() * .4]); }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const px = (x + .5) / S * 2 - 1, py = (y + .5) / S * 2 - 1, wx = px + (vn(px * 6 + c * 7, py * 6) - .5) * .13, wy = py + (vn(px * 6, py * 6 + c * 9 + 3) - .5) * .13; let h = 0; for (const b of balls) { const e = ((wx - b[0]) ** 2 + (wy - b[1]) ** 2) / (b[2] * b[2]); if (e < 9) h += b[3] * Math.exp(-e * 1.1); } H[y * S + x] = 1 - Math.exp(-h * 1.5); }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const px = (x + .5) / S * 2 - 1, py = (y + .5) / S * 2 - 1, h = H[y * S + x], gx = H[y * S + Math.min(S - 1, x + 2)] - H[y * S + Math.max(0, x - 2)], gy = H[Math.min(S - 1, y + 2) * S + x] - H[Math.max(0, y - 2) * S + x], edge = Math.max(0, 1 - Math.hypot(px, py)), i = ((((c >> 1) * S) + y) * W + (c & 1) * S + x) * 4;
      const li = .5 + (gx * .5 - gy * .85) * S * .022; d[i] = 255 * Math.min(1, Math.max(0, li)); d[i + 1] = 255 * h * Math.min(1, edge * 3.4); d[i + 2] = 255 * h * h; d[i + 3] = 255 * (vn(px * 6 + c * 5, py * 6) * .6 + vn(px * 13, py * 13 + c) * .4);
    }
  }
  return d;
}
