// Small offline DSP kit used by the voice build. Everything is mono Float32/Float64 at SR.
import fs from 'node:fs';
export const SR = 32000;
const PI2 = Math.PI * 2;
export const db = (x) => Math.pow(10, x / 20);
export const todb = (x) => 20 * Math.log10(Math.max(1e-9, x));
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export function rngOf(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const hash = (s) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

// ---------- wav
export function readWav(path) {
  const b = fs.readFileSync(path); let p = 12, fmt = null, data = null;
  while (p + 8 <= b.length) { const id = b.toString('latin1', p, p + 4), n = b.readUInt32LE(p + 4); if (id === 'fmt ') fmt = { tag: b.readUInt16LE(p + 8), ch: b.readUInt16LE(p + 10), sr: b.readUInt32LE(p + 12), bits: b.readUInt16LE(p + 22) }; if (id === 'data') { data = b.subarray(p + 8, Math.min(b.length, p + 8 + n)); break; } p += 8 + n + (n & 1); }
  const bytes = fmt.bits / 8, N = Math.floor(data.length / bytes / fmt.ch), x = new Float32Array(N);
  for (let i = 0; i < N; i++) { const o = i * bytes * fmt.ch; x[i] = fmt.bits === 16 ? data.readInt16LE(o) / 32768 : fmt.bits === 32 && fmt.tag === 3 ? data.readFloatLE(o) : fmt.bits === 8 ? (data[o] - 128) / 128 : data.readInt32LE(o) / 2147483648; }
  return { x, sr: fmt.sr };
}
export function writeWav(path, x, sr = SR) {
  const n = x.length, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(clamp(x[i], -1, 1) * 32767), 44 + i * 2);
  fs.writeFileSync(path, b);
}

// ---------- fft
export function fft(re, im, inv = false) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) { const a = PI2 / len * (inv ? 1 : -1), h = len >> 1, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < h; k++) { const p = i + k, q = p + h, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr; re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti; const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } } }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
export function convolve(x, h) {
  const N = x.length + h.length - 1; let n = 1; while (n < h.length * 2) n <<= 1; n = Math.max(n, 4096); const L = n - h.length + 1;
  const hr = new Float64Array(n), hi = new Float64Array(n); hr.set(h); fft(hr, hi); const y = new Float32Array(N);
  for (let o = 0; o < x.length; o += L) { const re = new Float64Array(n), im = new Float64Array(n); const m = Math.min(L, x.length - o); for (let i = 0; i < m; i++) re[i] = x[o + i]; fft(re, im); for (let k = 0; k < n; k++) { const r = re[k] * hr[k] - im[k] * hi[k]; im[k] = re[k] * hi[k] + im[k] * hr[k]; re[k] = r; } fft(re, im, true); for (let i = 0; i < n && o + i < N; i++) y[o + i] += re[i]; }
  return y;
}

// ---------- filters (RBJ)
export function coef(type, f, Q = .7071, g = 0, sr = SR) {
  const w = PI2 * Math.min(f, sr * .49) / sr, c = Math.cos(w), s = Math.sin(w), al = s / (2 * Q), A = Math.pow(10, g / 40); let b0, b1, b2, a0, a1, a2;
  if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'pk') { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
  else if (type === 'ls') { const q = 2 * Math.sqrt(A) * al; b0 = A * ((A + 1) - (A - 1) * c + q); b1 = 2 * A * ((A - 1) - (A + 1) * c); b2 = A * ((A + 1) - (A - 1) * c - q); a0 = (A + 1) + (A - 1) * c + q; a1 = -2 * ((A - 1) + (A + 1) * c); a2 = (A + 1) + (A - 1) * c - q; }
  else { const q = 2 * Math.sqrt(A) * al; b0 = A * ((A + 1) + (A - 1) * c + q); b1 = -2 * A * ((A - 1) + (A + 1) * c); b2 = A * ((A + 1) + (A - 1) * c - q); a0 = (A + 1) - (A - 1) * c + q; a1 = 2 * ((A - 1) - (A + 1) * c); a2 = (A + 1) - (A - 1) * c - q; }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}
export function filt(x, type, f, Q, g, sr = SR) { const [b0, b1, b2, a1, a2] = coef(type, f, Q, g, sr), y = new Float32Array(x.length); let z1 = 0, z2 = 0; for (let i = 0; i < x.length; i++) { const v = x[i], o = b0 * v + z1; z1 = b1 * v - a1 * o + z2; z2 = b2 * v - a2 * o; y[i] = o; } return y; }
export const chain = (x, list, sr = SR) => { for (const [t, f, q, g] of list) x = filt(x, t, f, q, g, sr); return x; };

// ---------- resampling (windowed sinc, one filter per phase, worked out once)
const gcd = (a, b) => b ? gcd(b, a % b) : a, tables = new Map();
export function resample(x, from, to) {
  if (from === to) return Float32Array.from(x); const g = gcd(from, to) || 1; from /= g; to /= g; const r = to / from, n = Math.floor(x.length * r), y = new Float32Array(n), key = from + ':' + to; let t = tables.get(key);
  if (!t) { const fc = Math.min(1, r) * .97, W = Math.ceil(24 / fc), N = 2 * W, h = new Float32Array(to * N); for (let p = 0; p < to; p++) { let k = 0; for (let j = 0; j < N; j++) { const d = p / to + W - 1 - j, v = (d === 0 ? fc : Math.sin(Math.PI * d * fc) / (Math.PI * d)) * (.5 + .5 * Math.cos(Math.PI * d / (W + 1))); h[p * N + j] = v; k += v; } for (let j = 0; j < N; j++) h[p * N + j] /= k || 1; } t = { W, N, h }; if (tables.size > 12) tables.clear(); tables.set(key, t); }
  const { W, N, h } = t, L = x.length; for (let i = 0; i < n; i++) { const q = i * from, c = Math.floor(q / to), p = (q - c * to) * N, o = c - W + 1; let s = 0; if (o >= 0 && o + N <= L) for (let j = 0; j < N; j++) s += x[o + j] * h[p + j]; else for (let j = Math.max(0, -o), m = Math.min(N, L - o); j < m; j++) s += x[o + j] * h[p + j]; y[i] = s; } return y;
}
// smooth nonlinearity, 2x oversampled, asym adds even harmonics
export function saturate(x, drive, asym = .12, mix = 1) { const u = resample(x, 1, 2), k = Math.tanh(drive * asym); for (let i = 0; i < u.length; i++) u[i] = (Math.tanh(drive * (u[i] + asym)) - k) / Math.tanh(drive); const d = filt(resample(u, 2, 1), 'hp', 25, .7), y = new Float32Array(x.length); for (let i = 0; i < y.length; i++) y[i] = lerp(x[i], d[i] || 0, mix); return y; }

// ---------- dynamics
export function compress(x, { thr = -20, ratio = 4, att = .005, rel = .12, knee = 6, makeup = 0, sr = SR } = {}) {
  const y = new Float32Array(x.length), ka = Math.exp(-1 / (att * sr)), kr = Math.exp(-1 / (rel * sr)); let e = 0, gr = 0; const kd = Math.exp(-1 / (.004 * sr));
  for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); e = Math.max(a, e * kd); const L = todb(e), o = L - thr; let g = o <= -knee / 2 ? 0 : o >= knee / 2 ? o * (1 - 1 / ratio) : (1 - 1 / ratio) * (o + knee / 2) ** 2 / (2 * knee); gr = g > gr ? ka * gr + (1 - ka) * g : kr * gr + (1 - kr) * g; y[i] = x[i] * db(makeup - gr); }
  return y;
}
export function limit(x, ceil = .89, look = .004, rel = .08, sr = SR) {
  const L = Math.max(1, Math.round(look * sr)), n = x.length, y = new Float32Array(n), kr = Math.exp(-1 / (rel * sr)); let g = 1; const need = new Float32Array(n + L);
  for (let i = 0; i < n; i++) { const a = Math.abs(x[i]); need[i] = a > ceil ? ceil / a : 1; } for (let i = n; i < n + L; i++) need[i] = 1;
  const dq = []; const mn = new Float32Array(n); for (let i = 0; i < n + L; i++) { while (dq.length && need[dq[dq.length - 1]] >= need[i]) dq.pop(); dq.push(i); if (i >= L) { while (dq[0] < i - L) dq.shift(); mn[i - L] = need[dq[0]]; } }
  const ka = Math.exp(-1 / (look * .35 * sr)); for (let i = 0; i < n; i++) { const t = mn[i]; g = t < g ? ka * g + (1 - ka) * t : Math.min(1, kr * g + (1 - kr) * t); y[i] = clamp(x[i] * Math.min(g, 1), -ceil, ceil); } return y;
}
// K-weighted, gated loudness (mono)
export function lufs(x, sr = SR) {
  const y = filt(filt(x, 'hs', 1500, .7071, 4, sr), 'hp', 38, .5, 0, sr), w = Math.round(.4 * sr), h = Math.round(.1 * sr), P = []; for (let o = 0; o + Math.min(w, y.length) <= y.length; o += h) { let s = 0; const m = Math.min(w, y.length - o); for (let i = 0; i < m; i++) s += y[o + i] ** 2; P.push(s / m); if (y.length <= w) break; }
  const L = (p) => -.691 + 10 * Math.log10(Math.max(1e-12, p)); let g = P.filter((p) => L(p) > -70); if (!g.length) return -99; let m = g.reduce((a, b) => a + b, 0) / g.length; g = g.filter((p) => L(p) > L(m) - 10); return L(g.reduce((a, b) => a + b, 0) / g.length);
}
export function toLoudness(x, target = -16, ceil = .89) { let y = x; for (let k = 0; k < 3; k++) { const g = db(target - lufs(y)); const z = new Float32Array(y.length); for (let i = 0; i < z.length; i++) z[i] = y[i] * g; y = limit(z, ceil); } return y; }
export const peak = (x) => { let m = 0; for (const v of x) { const a = Math.abs(v); if (a > m) m = a; } return m; };
export const gain = (x, g) => { const y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) y[i] = x[i] * g; return y; };
export function mix(...parts) { let n = 0; for (const [x, , at = 0] of parts) n = Math.max(n, x.length + Math.round(at * SR)); const y = new Float32Array(n); for (const [x, g = 1, at = 0] of parts) { const o = Math.round(at * SR); for (let i = 0; i < x.length; i++) y[o + i] += x[i] * g; } return y; }
export function fade(x, a = .005, b = .02, sr = SR) { const y = Float32Array.from(x), A = Math.round(a * sr), B = Math.round(b * sr); for (let i = 0; i < A && i < y.length; i++) y[i] *= smooth(i / A); for (let i = 0; i < B && i < y.length; i++) y[y.length - 1 - i] *= smooth(i / B); return y; }
// trim silence at both ends
export function trim(x, thr = -48, pre = .012, post = .03, sr = SR) { const p = peak(x) * db(thr); let a = 0, b = x.length - 1; while (a < b && Math.abs(x[a]) < p) a++; while (b > a && Math.abs(x[b]) < p) b--; return x.slice(Math.max(0, a - Math.round(pre * sr)), Math.min(x.length, b + Math.round(post * sr))); }

// ---------- rooms: early reflections + a darkening, diffuse tail
const irs = new Map();
export function hall({ rt = 1.6, pre = .022, dark = 3800, low = 1.15, seed = 5, early = 9, size = 1, sr = SR } = {}) {
  const key = [rt, pre, dark, low, seed, early, size, sr].join(); if (irs.has(key)) return irs.get(key); const R = rngOf(seed), n = Math.round((pre + rt * 1.15) * sr), h = new Float32Array(n), P = Math.round(pre * sr);
  for (let k = 0; k < early; k++) { const t = pre * .55 + (.007 + .085 * Math.pow(R(), 1.3)) * size, i = Math.round(t * sr); if (i < n) h[i] += (R() < .5 ? -1 : 1) * .55 * Math.exp(-t * 14); }
  // three bands with their own decay times
  const bands = [['lp', 420, rt * low, .62], ['bp', 1300, rt, 1.15], ['hp', 2600, rt * .55, .5]];
  for (const [t, f, d, g] of bands) { const v = new Float32Array(n - P); for (let i = 0; i < v.length; i++) { const s = i / sr; v[i] = (R() * 2 - 1) * Math.exp(-6.91 * s / d) * smooth(s / .028); } const w = filt(v, t, f, t === 'bp' ? .5 : .7); for (let i = 0; i < w.length; i++) h[P + i] += w[i] * g * .16; }
  let o = filt(filt(h, 'lp', dark, .6), 'hp', 130, .7); let e = 0; for (const v of o) e += v * v; o = gain(o, 1 / Math.sqrt(e)); irs.set(key, o); return o;
}
export function reverb(x, opt, wet = .25, dry = 1) { const w = convolve(x, hall(opt)), y = new Float32Array(w.length); for (let i = 0; i < y.length; i++) y[i] = (x[i] || 0) * dry + w[i] * wet; return y; }

// ---------- measurement helpers
export function spectrum(x, N = 4096, sr = SR) { const p = new Float64Array(N / 2); let c = 0; for (let o = 0; o + N <= x.length; o += N / 2) { const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = x[o + i] * (.5 - .5 * Math.cos(PI2 * i / N)); fft(re, im); for (let k = 0; k < N / 2; k++) p[k] += re[k] ** 2 + im[k] ** 2; c++; } for (let k = 0; k < N / 2; k++) p[k] /= Math.max(1, c); return { p, hz: sr / N }; }
export function bands(x, edges = [0, 80, 160, 320, 640, 1250, 2500, 5000, 8000, 12000, 16000], sr = SR) { const { p, hz } = spectrum(x, 4096, sr); let tot = 0; for (const v of p) tot += v; return edges.slice(0, -1).map((a, i) => { let s = 0; for (let k = Math.ceil(a / hz); k < Math.min(p.length, edges[i + 1] / hz); k++) s += p[k]; return +(10 * Math.log10(Math.max(1e-12, s / tot))).toFixed(1); }); }

// Pulls the long-term spectrum towards a target curve [[hz, dB], ...]. Keeps every line of one character in the same tone, and readable on phone speakers.
const curveAt = (c, f) => { if (f <= c[0][0]) return c[0][1]; for (let i = 1; i < c.length; i++) if (f <= c[i][0]) { const t = Math.log(f / c[i - 1][0]) / Math.log(c[i][0] / c[i - 1][0]); return lerp(c[i - 1][1], c[i][1], t); } return c[c.length - 1][1]; };
export function matchEq(x, curve, strength = .7, max = 14, sr = SR) {
  const N = 2048, { p, hz } = spectrum(x, N, sr), H = N / 2, L = new Float64Array(H); for (let k = 1; k < H; k++) { const a = Math.max(1, Math.floor(k / 1.16)), b = Math.min(H - 1, Math.ceil(k * 1.16)); let s = 0; for (let j = a; j <= b; j++) s += p[j]; L[k] = 10 * Math.log10(s / (b - a + 1) + 1e-14); } L[0] = L[1];
  let m = 0, c = 0; for (let k = 1; k < H; k++) { const f = k * hz; if (f > 120 && f < 6000) { const w = 1 / k; m += (L[k] - curveAt(curve, f)) * w; c += w; } } m /= c;
  const re = new Float64Array(N), im = new Float64Array(N); for (let k = 0; k <= H; k++) { const f = Math.max(20, k * hz), g = db(clamp((curveAt(curve, f) - (L[Math.min(k, H - 1)] - m)) * strength, -max, max)); re[k] = g; if (k && k < H) re[N - k] = g; } fft(re, im, true);
  const T = 1024, h = new Float32Array(T + 1); for (let i = 0; i <= T; i++) h[i] = re[(i - T / 2 + N) % N] * (.5 - .5 * Math.cos(PI2 * i / T)); return convolve(x, h).slice(T / 2, T / 2 + x.length);
}
// the raw voices stop at 8 kHz: rebuild some air above it from the envelope of what is there
export function air(x, amt = .5, seed = 3, sr = SR) { const R = rngOf(seed), b = filt(filt(x, 'hp', 3600, .7), 'lp', 7600, .7), n = new Float32Array(x.length); let e = 0; const k = Math.exp(-1 / (.0016 * sr)); for (let i = 0; i < n.length; i++) { e = Math.max(Math.abs(b[i]), e * k); n[i] = (R() * 2 - 1) * e; } const a = filt(filt(filt(n, 'hp', 7200, .8), 'hp', 6800, .7), 'lp', 12500, .7), y = new Float32Array(x.length); for (let i = 0; i < y.length; i++) y[i] = x[i] + a[i] * amt; return y; }
export function echo(x, { t = .29, fb = .42, n = 5, lp = 2600, g = .5 } = {}) { let y = [[x, 1]], c = x, a = g; for (let k = 1; k <= n; k++) { c = filt(filt(c, 'lp', lp, .7), 'hp', 220, .7); y.push([c, a, t * k]); a *= fb; } return mix(...y); }
