// Pitch, length and mouth size are changed independently (TD-PSOLA), pulse by pulse. The growl is real: alternate glottal pulses are choked and jittered.
import { SR, rngOf, clamp, lerp, smooth, filt, resample } from './dsp.mjs';

export function track(x, { lo = 60, hi = 330, hop = 160 } = {}) {
  // normalised autocorrelation on a 4 kHz copy, then a cheap Viterbi pass
  const D = 8, sr = SR / D, y = resample(filt(x, 'lp', 900, .7), SR, sr), W = Math.round(.034 * sr), l0 = Math.floor(sr / hi), l1 = Math.ceil(sr / lo), nF = Math.floor(x.length / hop), C = 6, cand = [];
  let pk = 0; for (const v of y) pk = Math.max(pk, Math.abs(v));
  for (let f = 0; f < nF; f++) {
    const c = Math.round(f * hop / D), a = c - (W >> 1); let e = 0; for (let i = 0; i < W; i++) e += (y[a + i] || 0) ** 2; const rms = Math.sqrt(e / W); const r = new Float32Array(l1 + 2);
    if (rms > pk * .012) for (let l = l0 - 1; l <= l1 + 1; l++) { let s = 0, e2 = 0, e1 = 0; const o = a - (l >> 1); for (let i = 0; i < W; i++) { const p = y[o + i] || 0, q = y[o + i + l] || 0; s += p * q; e1 += p * p; e2 += q * q; } r[l] = s / Math.sqrt(e1 * e2 + 1e-9); }
    const L = [{ f: 0, s: .42 }]; for (let l = l0; l <= l1; l++) if (r[l] > .3 && r[l] >= r[l - 1] && r[l] > r[l + 1]) { const d = (r[l - 1] - r[l + 1]) / (2 * (r[l - 1] - 2 * r[l] + r[l + 1]) || 1); L.push({ f: sr / (l + d), s: r[l] - .0006 * l * (4000 / sr) }); } L.sort((p, q) => q.s - p.s); cand.push(L.slice(0, C));
  }
  let prev = cand[0].map((c) => ({ v: c.s, b: -1 })); const back = [prev]; for (let f = 1; f < nF; f++) { const cur = cand[f].map((c) => { let best = -1e9, b = 0; cand[f - 1].forEach((q, j) => { const tr = c.f && q.f ? -.9 * Math.abs(Math.log2(c.f / q.f)) : c.f || q.f ? -.12 : 0; const v = prev[j].v + tr; if (v > best) { best = v; b = j; } }); return { v: best + c.s, b }; }); back.push(cur); prev = cur; }
  const f0 = new Float32Array(nF); let j = 0; prev.forEach((c, i) => { if (c.v > prev[j].v) j = i; }); for (let f = nF - 1; f >= 0; f--) { f0[f] = cand[f][j].f; j = back[f][j].b; } return { f0, hop };
}

export function marks(x, { f0, hop }) {
  const at = (i) => f0[clamp(Math.round(i / hop), 0, f0.length - 1)], y = filt(filt(x, 'lp', 1400, .7), 'hp', 70, .7), out = []; let s = 0;
  while (s < f0.length) {
    while (s < f0.length && !f0[s]) s++; let e = s; while (e < f0.length && f0[e]) e++; if (e - s >= 4) {
      const a = s * hop, b = Math.min(x.length - 1, e * hop); let m = a, up = 0, dn = 0; for (let i = a; i < b; i++) { up = Math.max(up, y[i]); dn = Math.max(dn, -y[i]); } const sg = up >= dn ? 1 : -1; for (let i = a; i < b; i++) if (sg * y[i] > sg * y[m]) m = i;
      const go = (dir) => { const L = []; let p = m; for (;;) { const T = SR / (at(p) || at(p - dir * hop) || 100); const c = p + dir * T; if (c < a - T * .3 || c > b + T * .3 || c < 1 || c > x.length - 2) break; let q = Math.round(c), best = -1e9; for (let i = Math.round(c - .22 * T); i <= c + .22 * T; i++) { const v = sg * (y[i] || 0) - .25 * Math.abs(i - c) / T * Math.abs(y[m]); if (v > best) { best = v; q = i; } } if (Math.abs(q - p) < T * .5) break; L.push(q); p = q; } return L; };
      const L = [...go(-1).reverse(), m, ...go(1)]; for (const p of L) out.push({ p, v: 1, T: SR / (at(p) || 100) });
    } s = e;
  }
  // unvoiced stretches get evenly spaced marks
  const all = []; let last = 0; const U = Math.round(.0065 * SR); const fill = (a, b) => { const n = Math.floor((b - a) / U); for (let i = 1; i < n; i++) all.push({ p: Math.round(a + i * (b - a) / n), v: 0, T: U }); };
  for (const k of out) { if (k.p - last > 2.2 * U && (all.length === 0 || k.p - last > 1.9 * k.T)) fill(last, k.p); all.push(k); last = k.p; } fill(last, x.length - 1);
  for (let i = 0; i < all.length; i++) if (all[i].v) { const a = all[i - 1], b = all[i + 1]; all[i].L = a && a.v && all[i].p - a.p < 2 * all[i].T ? all[i].p - a.p : all[i].T; all[i].R = b && b.v && b.p - all[i].p < 2 * all[i].T ? b.p - all[i].p : all[i].T; } return all;
}

// opts: pitch(tIn, f0In, u) -> Hz, stretch: [[tIn, tOut], ...] monotonic, formant ratio, unvoiced formant ratio, growl 0..1, jitter
export function resynth(x, mk, { pitch, warp, fr = 1, fu = 1, growl = 0, jitter = .004, seed = 1, breath = 0 } = {}) {
  const R = rngOf(seed), W = warp || [[0, 0], [x.length / SR, x.length / SR]], end = W[W.length - 1], inv = (t) => { for (let i = 1; i < W.length; i++) if (t <= W[i][1]) { const [a, A] = W[i - 1], [b, B] = W[i]; return B > A ? lerp(a, b, (t - A) / (B - A)) : b; } return end[0]; };
  const n = Math.ceil(end[1] * SR) + SR / 4 | 0, y = new Float32Array(n), wsum = new Float32Array(n); let t = 0, k = 0, i = 0;
  while (t < end[1]) {
    const ti = inv(t) * SR; while (i < mk.length - 1 && Math.abs(mk[i + 1].p - ti) <= Math.abs(mk[i].p - ti)) i++; while (i > 0 && Math.abs(mk[i - 1].p - ti) < Math.abs(mk[i].p - ti)) i--; let m = mk[i]; if (!m) break;
    let step, f, L, Rr, a = 1, c = m.p;
    if (m.v) { const F = Math.max(28, pitch ? pitch(ti / SR, SR / m.T) : SR / m.T); step = 1 / F * (1 + (R() - .5) * 2 * jitter * (1 + 3 * growl)); f = fr; L = m.L; Rr = m.R; a = (k % 2 ? 1 - .5 * growl : 1) * (k % 3 === 2 ? 1 - .22 * growl : 1) * (1 + (R() - .5) * .22 * growl); k++; }
    else { step = m.T / SR; f = fu; L = Rr = m.T; c = m.p + Math.round((R() - .5) * m.T * .5); }
    // grains get longer when the mouth gets bigger; keep neighbours overlapping when the pitch drops a lot
    const so = step * SR, need = m.v ? Math.max(1, .62 * so * f / Math.min(L, Rr)) : 1, A = L * Math.min(need, 1.7) / f, B = Rr * Math.min(need, 1.7) / f, o = t * SR;
    for (let q = Math.ceil(o - A); q <= o + B; q++) { if (q < 0 || q >= n) continue; const d = q - o, w = .5 + .5 * Math.cos(Math.PI * (d < 0 ? d / A : d / B)), s = c + d * f, j = Math.floor(s), u = s - j; if (j < 1 || j + 2 >= x.length) continue; const x0 = x[j - 1], x1 = x[j], x2 = x[j + 1], x3 = x[j + 2], v = x1 + .5 * u * (x2 - x0 + u * (2 * x0 - 5 * x1 + 4 * x2 - x3 + u * (3 * (x1 - x2) + x3 - x0))); y[q] += v * w * a; wsum[q] += w; }
    t += step;
  }
  // even out overlap gain, but never boost the gaps between slow pulses
  for (let q = 0; q < n; q++) if (wsum[q] > 1) y[q] /= wsum[q]; return y;
}
