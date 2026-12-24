// THE ANNOUNCER EFFECT. A plain voice goes in, an arena comes out. Pure maths, runs in node and in the browser (dev/announcer.html records and plays through it).
//   clean(x)                          rumble, hiss and room noise out, gently
//   chunks(x) -> [{a, b}]             where somebody is talking, in seconds
//   arena(x, {tier, hero}) -> {y, on, talk, semis, f0}    on = when the first consonant hits, talk = when the voice itself is done (after that it is all echo)
//   chest(x, {tone})  -> the same     Santa: the same throat, a small room
//   perform(P, {tier, hero})          the stand-in: makes a flat computer reading declaim like somebody with a microphone and no indoor voice
import { SR, rngOf, clamp, lerp, smooth, db, todb, fft, filt, chain, saturate, compress, toLoudness, peak, gain, mix, fade, hall, convolve, matchEq, air } from './dsp.mjs';
import { track, marks, resynth } from './psola.mjs';

// ---------- cleaning
export function clean(x, { floor = .16, over = 2.1 } = {}) {
  x = filt(filt(x, 'hp', 62, .7), 'hp', 62, .7); const N = 1024, H = 256, n = x.length, F = Math.max(1, Math.ceil((n + N) / H)), win = new Float64Array(N), E = new Float64Array(F), frame = (f, re) => { const o = f * H - N + H; for (let i = 0; i < N; i++) re[i] = (x[o + i] || 0) * win[i]; }; for (let i = 0; i < N; i++) win[i] = .5 - .5 * Math.cos(2 * Math.PI * i / N);
  const re = new Float64Array(N), im = new Float64Array(N), B = N / 2 + 1, noise = new Float64Array(B); for (let f = 0; f < F; f++) { frame(f, re); let e = 0; for (const v of re) e += v * v; E[f] = e; }
  // what the room sounds like when nobody talks: the quietest eighth of the recording. Digital silence says nothing about the room
  const live = [...E].filter((e) => e > 1e-9).sort((a, b) => a - b), cap = live[Math.floor(live.length * .12)] ?? 0; let c = 0; for (let f = 0; f < F; f++) if (E[f] > 1e-9 && E[f] <= cap) { frame(f, re); im.fill(0); fft(re, im); for (let k = 0; k < B; k++) noise[k] += re[k] ** 2 + im[k] ** 2; c++; } if (!c) return x; for (let k = 0; k < B; k++) noise[k] = noise[k] / c * over;
  const y = new Float32Array(n), g = new Float64Array(B).fill(1), h = new Float64Array(B);
  for (let f = 0; f < F; f++) { if (E[f] < 1e-12) { g.fill(floor); continue; } frame(f, re); im.fill(0); fft(re, im); for (let k = 0; k < B; k++) { const p = re[k] ** 2 + im[k] ** 2 + 1e-14, w = Math.max(floor, (p - noise[k]) / p); g[k] = w > g[k] ? lerp(g[k], w, .85) : lerp(g[k], w, .4); } for (let k = 0; k < B; k++) h[k] = (g[Math.max(0, k - 1)] + 2 * g[k] + g[Math.min(B - 1, k + 1)]) / 4; for (let k = 0; k < B; k++) { re[k] *= h[k]; im[k] *= h[k]; if (k && k < N / 2) { re[N - k] *= h[k]; im[N - k] *= h[k]; } } fft(re, im, true); const o = f * H - N + H; for (let i = 0; i < N; i++) if (o + i >= 0 && o + i < n) y[o + i] += re[i] * win[i] / 1.5; }
  return y;
}
const levels = (x, hop = 320) => { const n = Math.ceil(x.length / hop), a = new Float32Array(n), pre = new Float32Array(x.length); for (let i = 1; i < x.length; i++) pre[i] = x[i] - .92 * x[i - 1]; const h = new Float32Array(n); for (let f = 0; f < n; f++) { let s = 0, t = 0; const o = f * hop, m = Math.min(hop, x.length - o); for (let i = 0; i < m; i++) { s += x[o + i] ** 2; t += pre[o + i] ** 2; } a[f] = 10 * Math.log10(s / m + 1e-12); h[f] = 10 * Math.log10(t / m + 1e-12); } return [a, h]; };
export function chunks(x, { join = .17, min = .1 } = {}) {
  const hop = 320, dt = hop / SR, sets = levels(x, hop).map((L) => { const s = [...L].sort((p, q) => p - q), lo = s[Math.floor(s.length * .1)], hi = s[Math.floor(s.length * .98)]; return { L, on: Math.max(lo + 11, hi - 30), off: Math.max(lo + 6, hi - 37) }; }), n = sets[0].L.length, hot = (f, k) => sets.some((s) => s.L[f] > s[k]), out = [];
  for (let f = 0; f < n; f++) { if (!hot(f, 'on')) continue; let a = f, b = f; while (a > 0 && hot(a - 1, 'off')) a--; while (b < n - 1 && hot(b + 1, 'off')) b++; const p = out[out.length - 1]; if (p && a * dt - p.b < join) p.b = (b + 1) * dt; else out.push({ a: a * dt, b: (b + 1) * dt }); f = b; }
  return out.filter((c) => c.b - c.a >= min);
}
export const cut = (x, a, b, pre = .035, post = .12) => { const i = Math.max(0, Math.round((a - pre) * SR)), j = Math.min(x.length, Math.round((b + post) * SR)); return fade(x.slice(i, j), .006, .05); };

// ---------- the throat
const follow = (x, att, rel) => { const y = new Float32Array(x.length), a = Math.exp(-1 / (att * SR)), r = Math.exp(-1 / (rel * SR)); let e = 0; for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]), k = v > e ? a : r; e = k * e + (1 - k) * v; y[i] = e; } return y; };
function rasp(x, amt, seed) { const R = rngOf(seed ^ 77), b = filt(filt(x, 'hp', 500, .7), 'lp', 3200, .7), n = new Float32Array(x.length), k = Math.exp(-1 / (.0011 * SR)); let e = 0; for (let i = 0; i < n.length; i++) { e = Math.max(Math.abs(b[i]), e * k); n[i] = (R() * 2 - 1) * e; } const f = filt(filt(n, 'hp', 1300, .7), 'lp', 5200, .7), y = new Float32Array(x.length); for (let i = 0; i < y.length; i++) y[i] = x[i] + f[i] * amt; return y; }
// lots of 700 - 4000 Hz on purpose: that is all a phone speaker has
const TONE = [[45, -14], [70, -3], [100, 1], [150, 1], [260, -1], [450, -1], [700, -4], [1100, -7.5], [1700, -10], [2600, -12.5], [3600, -15.5], [5000, -22], [7500, -31], [11000, -40], [15500, -56]];

// one voice becomes several: the same words lower, doubled, with a floor under them
export function throat(x, { target, semis, slow = 1, layers, growl = .2, drive = 2, sub = .35, fall = .88, grit = .32, airy = .8, seed = 1, bump = 3 }) {
  x = compress(gain(x, .5 / (peak(x) || 1)), { thr: -30, ratio: 2.6, att: .015, rel: .22, makeup: 8 }); x = gain(x, .5 / peak(x)); const tr = track(x), mk = marks(x, tr), v = [...tr.f0].filter(Boolean).sort((a, b) => a - b), f0 = v[v.length >> 1] || 110;
  // three to five semitones down. A high voice has further to go
  const st = semis ?? clamp(12 * Math.log2(target / f0), f0 > 165 ? -10 : -5, -3), k = 2 ** (st / 12), T = x.length / SR, warp = [[0, 0], [T, T * slow]]; let lv = tr.f0.length - 1; while (lv > 0 && !tr.f0[lv]) lv--; const end = lv * tr.hop / SR, bend = (t) => lerp(1.015, fall, smooth((t - end + .46) / .46));
  const layer = ([mul, fr, , , lp, gr], i) => { let y = resynth(x, mk, { warp, fr, fu: lerp(1, fr, .4), growl: gr ?? growl, jitter: .004, seed: seed + i, pitch: (t, f) => clamp(f * k * mul * Math.pow(f / f0, .1) * bend(t), 28, 460) }); if (lp) y = filt(y, 'lp', lp, .7); return gain(y, .5 / (peak(y) || 1)); };
  let y = mix(...layers.map((l, i) => [layer(l, i), l[2], l[3] || 0]));
  y = rasp(y, grit, seed); y = air(y, airy, seed); y = matchEq(y, TONE, .78, 16); y = compress(gain(y, .5 / peak(y)), { thr: -26, ratio: 5, att: .006, rel: .1, makeup: 10 });
  const lo = filt(y, 'lp', 230, .7), hi = filt(y, 'hp', 230, .7); y = mix([saturate(lo, 1.4, .1), 1], [saturate(hi, drive, .2), .92]);
  if (sub) { const e = follow(filt(y, 'lp', 260, .7), .006, .05), s = new Float32Array(y.length); let ph = 0, f = f0 * k, a = 0; for (let i = 0; i < s.length; i++) { const t = i / SR / slow, q = tr.f0[Math.min(tr.f0.length - 1, Math.round(t * SR / tr.hop))]; if (q) f = lerp(f, q * k * bend(t), .002); a = lerp(a, q ? 1 : 0, .0015); ph += 2 * Math.PI * f / SR; s[i] = (Math.sin(ph) + .5 * Math.sin(ph / 2)) * e[i] * a; } y = mix([y, 1], [s, sub]); }
  y = chain(y, [['hp', 40, .8], ['pk', 104, 1.2, bump], ['pk', 340, 1, -2], ['pk', 2800, 1, 3]]); y = compress(gain(y, .7 / peak(y)), { thr: -15, ratio: 4, att: .002, rel: .07, makeup: 4 }); y = gain(y, .62 / peak(y));
  // where it starts being heard, where the first consonant really hits, where the voice is done
  const e = follow(y, .001, .012), top = peak(e); let on = 0; while (on < e.length && e[on] < top * .13) on++; let a = on; while (a > 0 && e[a] > top * .012 && on - a < .085 * SR) a--; let z = e.length - 1; while (z > on && e[z] < top * .05) z--; y = fade(y.slice(a, Math.min(y.length, z + Math.round(.06 * SR))), .004, .05); return { y, on: (on - a) / SR, talk: (z - a) / SR, semis: st, f0 };
}
// echo and hall are held back while the voice is talking and let go on the last word. Measured with a speech recogniser: 5 of 6 lines understood this way, 1 of 6 with the echo running all the time
function room(dry, { talk = 9, slap, far, rt, hallG, pre, dark, size, early, seed, bloom = .93, open = 1 }) {
  const wall = filt(filt(dry, 'lp', 3300, .7), 'hp', 260, .7), taps = []; let c = filt(filt(dry, 'lp', 2500, .7), 'hp', 200, .7), g = far[1]; for (let i = 1; i <= far[2]; i++) { taps.push([c, g, far[0] * i]); c = filt(filt(c, 'lp', 2300 - 260 * i, .7), 'hp', 220, .7); g *= far[3]; }
  const tail = convolve(dry, hall({ rt, pre, dark, size, early, seed })), wet = mix([tail, hallG], ...taps), e = follow(dry, .008, .3), top = peak(e) || 1; for (let i = 0; i < wet.length; i++) wet[i] *= open * (1 - bloom * Math.max(1 - smooth((i / SR - talk + .1) / .2), 0) * smooth((e[i] || 0) / (top * .12))); return mix([dry, 1], [wall, slap[1], slap[0]], [wall, slap[1] * .3, slap[0] * 2.07], [wet, 1]);
}
const finish = (o, y, { loud, keep, out }) => { const p = peak(y) * db(keep); let b = y.length - 1; while (b > o.talk * SR && Math.abs(y[b]) < p) b--; y = fade(y.slice(0, b), .002, out); return { ...o, y: toLoudness(y, loud, .9) }; };

// tier 1..7, 8 = the encore. hero = the name of the game: everything there is
// body = size of the mouth, rough = gravel and hiss, crowd = how loud the extra voices are (1 = made for a phone recording), hush = 1: no echo at all until the last word is out, less = dB quieter, so the consonants are not squashed
export function arena(x, { tier = 3, hero = 0, semis, seed = 1, body = 1, rough = 1, crowd = 1, slow, hush = 0, less = 0 } = {}) {
  const q = hero ? 1 : clamp((tier - 1) / 6, 0, 1) * .8, end = tier === 8 && !hero;
  // [pitch, mouth, level, late, low pass, growl]
  const layers = [[1, .9 - .02 * q, 1, 0], [.991, .86, .36, .013], [.5, .82, .24 + .22 * q, 0, 1500, .15]]; if (tier >= 4 || hero) layers.push([1.5, .95, .13 + .08 * q, .021]); if (tier >= 6 || hero) layers.push([2, 1, .13, .029]); if (hero) layers.push([.75, .8, .3, .017, 2600, .6], [3, 1.03, .09, .037]);
  layers.forEach((l, i) => { l[1] *= body; if (i) l[2] *= crowd; }); const o = throat(x, { airy: .8 * rough, target: hero ? 72 : lerp(80, 74, q), semis, slow: slow ?? (hero ? 1.12 : 1.03 + .06 * q), layers, growl: (.12 + .1 * q) * rough, drive: 1.8 + .7 * q, sub: .3 + .22 * q, fall: end ? .8 : lerp(.9, .84, q), grit: (.2 + .08 * q) * rough, seed, bump: 3 + 2 * q });
  const y = room(o.y, { talk: o.talk, bloom: lerp(.93, 1, hush), slap: [.098, lerp(.1, .02, hush)], open: hero ? 1.5 : 1.25, far: [hero ? .36 : lerp(.29, .34, q), hero ? .34 : lerp(.2, .3, q), hero ? 5 : 3 + Math.round(2 * q), hero ? .56 : lerp(.42, .52, q)], rt: hero ? 4.6 : end ? 3.6 : lerp(2, 3.4, q), hallG: hero ? .5 : end ? .46 : lerp(.27, .4, q), pre: .06, dark: 3700, size: 2.2, early: 16, seed: 31 }); return finish(o, y, { loud: (hero ? -12.8 : lerp(-15, -13.4, q)) - less, keep: hero ? -37 : -33, out: hero ? .9 : .5 });
}
export function chest(x, { tone = '', semis, seed = 1 } = {}) {
  const sh = /shout|yell|manic/.test(tone), o = throat(x, { target: sh ? 100 : 80, semis, slow: 1.02, layers: [[1, .89, 1, 0], [.99, .85, .22, .011], [.5, .82, .12, 0, 900, .1]], growl: sh ? .42 : .34, drive: sh ? 2.6 : 2, sub: .16, fall: .88, grit: .36, seed, bump: 3 });
  const y = room(o.y, { slap: [.07, sh ? .12 : .08], far: [.21, .05, 1, .3], rt: sh ? 1.2 : .9, hallG: sh ? .13 : .1, pre: .024, dark: 4200, size: 1.1, early: 8, seed: 7, bloom: .3 }); return finish(o, y, { loud: -15, keep: -38, out: .08 });
}

// ---------- the stand-in: P comes from characters.prepare (reading + word timings)
export function perform(P, { tier = 3, hero = 0 } = {}) {
  const n = P.W.length, q = hero ? 1 : clamp((tier - 1) / 6, 0, 1), end = tier === 8 && !hero, m = [[Math.max(0, P.start - .015), 0]], L = []; let o = .015;
  P.W.forEach((w, i) => { const d = (w.s - w.t) * (w.text.length < 3 ? .95 : i === n - 1 ? 1.34 + .3 * q : 1.08 + .1 * q); m.push([w.t, o]); L.push(w); o += d; m.push([w.s, o]); const g = P.W[i + 1] ? P.W[i + 1].t - w.s : 0; o += g > .03 ? clamp(g, .05, .09 + .14 * q) : Math.max(0, g); }); m.push([P.end, o + .06]); const warp = [m[0]]; for (const p of m.slice(1)) { const l = warp[warp.length - 1]; if (p[0] > l[0] + 1e-4 && p[1] > l[1] + 1e-4) warp.push(p); }
  const at = (t) => { let i = 0; while (i < n - 1 && L[i + 1].t <= t + .004) i++; return i; }; let y = resynth(P.x, P.mk, { warp, fr: .93, fu: .97, growl: .05, jitter: .006, seed: 9, pitch: (t, f) => { const i = at(t), w = L[i], u = clamp((t - w.t) / Math.max(.05, w.s - w.t), 0, 1); let k = Math.pow(f / P.f0, .6); if (!i) k *= lerp(1.12, 1, u); if (i === n - 1) k *= end ? lerp(.98, .8, smooth(u)) : lerp(1.12 + .1 * q, .84, u ** 1.6); return clamp(102 * k, 55, 240); } }); return gain(y, .5 / peak(y));
}
