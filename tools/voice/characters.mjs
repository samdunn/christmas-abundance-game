// Who is speaking: turns a plain reading (raw voice + word timings) into a character.
// Every step here was checked against a speech recogniser: pitch, size, growl, compression and drive cost nothing, only reverb does. So keep the rooms short.
import * as D from './dsp.mjs';
import { track, marks, resynth } from './psola.mjs';
const { SR, clamp, lerp, smooth, db } = D;

// ---------- text -> speech markup for the raw reading. *stars* mark the word that gets slammed, CAPITALS are loud
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const KEEP = /^(OK|TV|USA|HOA|DJ|RV|SUV|BBQ|DDS|GPS|FAA|UFO|HR|IOU)$/;
const isLoud = (w) => { const c = w.replace(/[^A-Za-z]/g, ''); return c.length > 1 && c === c.toUpperCase() && !KEEP.test(c); };
export const plain = (t) => t.replace(/[“”"*_]/g, '').replace(/[‘’]/g, "'").replace(/\s*[—–]\s*/g, ', ').replace(/…/g, '...').split(/\s+/).map((w) => isLoud(w) ? w.toLowerCase() : w).join(' ').replace(/(^|[.!?]\s+)([a-z])/g, (m, a, b) => a + b.toUpperCase());
const pc = (n) => (n >= 0 ? '+' : '') + n + '%';
const wrap = (inner, { rate = 0, pitch = 0 } = {}) => `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'><prosody rate='${pc(rate)}' pitch='${pc(pitch)}'>${inner}</prosody></speak>`;
const dots = (t, ms) => esc(t).replace(/\.\.\./g, `<break time='${Math.round(ms * 1.3)}ms'/>`).replace(/([.!?])\s+(?=\S)/g, `$1<break time='${ms}ms'/> `);
export const VOICES = {
  santa: { voice: 'David', ssml: (t) => wrap(dots(t, 230), { rate: -4, pitch: 0 }) },
  mrs: { voice: 'Zira', ssml: (t) => wrap(dots(t, 260), { rate: -6, pitch: -4 }) },
  elf: { voice: 'Mark', ssml: (t) => wrap(dots(t, 40), { rate: 14, pitch: 8 }) },
  elf2: { voice: 'Zira', ssml: (t) => wrap(dots(t, 40), { rate: 16, pitch: 6 }) },
  announcer: { voice: 'Mark', ssml: (t) => wrap(dots(t, 120), { rate: -22, pitch: -8 }) },
};

// ---------- raw reading -> analysis
export function prepare(path, words, text = '') {
  const w = D.readWav(path); let x = D.resample(w.x, w.sr, SR); x = D.filt(D.gain(x, .5 / (D.peak(x) || 1)), 'hp', 55, .7);
  const tr = track(x), mk = marks(x, tr), thr = D.peak(x) * .02; let end = x.length - 1; while (end > 0 && Math.abs(x[end]) < thr) end--; let start = 0; while (start < end && Math.abs(x[start]) < thr) start++;
  const W = words.map(([t, s], i) => ({ t, text: s, e: i < words.length - 1 ? words[i + 1][0] : end / SR })); if (W.length) W[0].t = Math.min(W[0].t, start / SR);
  // a word that is followed by a pause ends where its sound ends
  for (const q of W) { let b = Math.min(x.length - 1, Math.round(q.e * SR)); const a = Math.round(q.t * SR); while (b > a + 400) { let m = 0; for (let i = b - 320; i < b; i++) m = Math.max(m, Math.abs(x[i])); if (m > thr) break; b -= 160; } q.s = b / SR; }
  // which written word is it, is that one slammed, does the sentence end there
  let star = false; const N = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, ''), tok = text.split(/\s+/).filter(Boolean).map((s) => { const a = star || s.startsWith('*') || /^[("']*\*/.test(s); const n = (s.match(/\*/g) || []).length; if (n % 2) star = !star; return { n: N(s), hit: a || n > 0, caps: isLoud(s), stop: /[.!?][*"')]*$/.test(s), ask: /\?[*"')]*$/.test(s) }; }); const all = tok.length && tok.filter((q) => q.caps).length > tok.length * .75;
  let p = 0, rest = tok[0]?.n || ''; W.forEach((q, i) => { const n = N(q.text); if (n) for (let k = p; k < Math.min(tok.length, p + 3); k++) { const r = k === p ? rest : tok[k].n; const at = r.indexOf(n); if (at === 0 || (at > 0 && k === p)) { p = k; rest = r.slice(at + n.length); break; } if (k === p && !r) continue; } const c = tok[p] || {}; q.hit = !!c.hit || (c.caps && !all); q.caps = !!c.caps; q.stop = (!!c.stop && !rest) || i === W.length - 1; q.ask = !!c.ask && q.stop; if (!rest && p < tok.length - 1) { p++; rest = tok[p].n; } });
  const v = [...tr.f0].filter(Boolean).sort((a, b) => a - b); return { x, mk, W, start: start / SR, end: (end + 200) / SR, f0: v[v.length >> 1] || 110 };
}
// word by word plan -> warp map + per word lookup
function plan(P, len, gap = (g) => g) { const m = [[Math.max(0, P.start - .015), 0]]; let o = .015; const L = []; P.W.forEach((q, i) => { const d = (q.s - q.t) * len(q, i); m.push([q.t, o]); L.push({ ...q, i, o, od: d }); o += d; m.push([q.s, o]); const n = P.W[i + 1]; if (n) { const g = Math.max(0, n.t - q.s); o += g > .03 ? gap(g, i, n) : g; } }); m.push([P.end, o + .06]); const M = [m[0]]; for (const p of m.slice(1)) if (p[0] > M[M.length - 1][0] + 1e-4 && p[1] > M[M.length - 1][1] + 1e-4) M.push(p); return { warp: M, L, at: (t) => { let r = L[0]; for (const q of L) if (q.t <= t + .004) r = q; return r; } }; }
const envelope = (y, L, g) => { const z = Float32Array.from(y); for (const q of L) { const k = g(q); if (k === 1) continue; const a = Math.round(q.o * SR), b = Math.round((q.o + q.od) * SR), r = Math.round(.012 * SR); for (let i = Math.max(0, a - r); i < Math.min(z.length, b + r); i++) { const u = Math.min(smooth((i - a + r) / (2 * r)), smooth((b + r - i) / (2 * r))); z[i] *= 1 + (k - 1) * u; } } return z; };
const wordU = (q, t) => clamp((t - q.t) / Math.max(.05, q.s - q.t), 0, 1);
// throat gravel: noise that opens and closes with the voice itself
function rasp(x, amt, seed) { const R = D.rngOf(seed ^ 77), b = D.filt(D.filt(x, 'hp', 500, .7), 'lp', 3200, .7), n = new Float32Array(x.length), k = Math.exp(-1 / (.0011 * SR)); let e = 0; for (let i = 0; i < n.length; i++) { e = Math.max(Math.abs(b[i]), e * k); n[i] = (R() * 2 - 1) * e; } const f = D.filt(D.filt(n, 'hp', 1300, .7), 'lp', 5200, .7), y = new Float32Array(x.length); for (let i = 0; i < y.length; i++) y[i] = x[i] + f[i] * amt; return y; }

// ---------- tone targets, dB per Hz. Lots of 700 - 4000 Hz, because that is all a phone speaker has
const TRAILER = [[45, -14], [70, -3], [100, 1], [150, 1], [260, -1], [450, -1], [700, -4], [1100, -8], [1700, -11], [2600, -13.5], [3600, -16], [5000, -23], [7500, -31], [11000, -40], [15500, -56]];

// ---------- SANTA. deadpan: low, level, the slammed word comes down like a safe. proud: chest out. shout: over the wind
export function santa(P, { text = '', tone = '', tap } = {}) {
  const sh = /shout|yell|manic/.test(tone), dead = /dead|flat|quiet|soft|threat/.test(tone), seed = D.hash(text), base = sh ? 104 : dead ? 78 : 86, range = sh ? 1.45 : dead ? 1 : 1.3, grit = sh ? .4 : dead ? .36 : .32, ex = /!/.test(text);
  const A = plan(P, (q) => (sh ? .98 : dead ? 1.09 : 1.04) * (q.stop ? (dead ? 1.2 : 1.16) : 1) * (q.hit ? (dead ? 1.2 : 1.15) : 1) * (q.text.length < 3 && !q.stop ? .92 : 1), (g, i, n) => clamp(g, .08, n.hit && !P.W[i].hit ? .36 : sh ? .18 : .28));
  let y = resynth(P.x, P.mk, { warp: A.warp, fr: .89, fu: .97, growl: grit, jitter: .006, seed, pitch: (t, f) => { const q = A.at(t), u = wordU(q, t); let k = Math.pow(f / P.f0, range); if (q.hit) k *= dead ? lerp(1.1, .84, smooth(u)) : lerp(1.24, 1.02, u); if (q.stop && !q.ask) k *= lerp(1.03, sh || (ex && q.hit) ? .9 : .78, smooth(u)); return clamp(base * k, 50, sh ? 215 : 172); } });
  y = envelope(y, A.L, (q) => q.hit ? 1.42 : 1); y = rasp(y, sh ? .34 : .2, seed);
  y = D.air(y, .7, seed); y = D.matchEq(y, TRAILER, .75, 15); y = D.gain(y, .5 / D.peak(y));
  y = D.compress(y, { thr: -25, ratio: 4.5, att: .006, rel: .09, makeup: 9 }); const lo = D.filt(y, 'lp', 240, .7), hi = D.filt(y, 'hp', 240, .7); y = D.mix([D.saturate(lo, 1.3, .1), 1], [D.saturate(hi, sh ? 2.8 : 2.1, .2), .9]);
  y = D.chain(y, [['hp', 48, .8], ['pk', 112, 1.2, 3], ['pk', 2900, 1, 2.5], ['pk', 6400, 2, -2]]); y = D.compress(D.gain(y, .6 / D.peak(y)), { thr: -16, ratio: 3, att: .003, rel: .07, makeup: 3 }); y = D.gain(D.trim(y, -42, .006, .03), .6 / D.peak(y)); tap?.(D.resample(y, 1163, 1000));
  y = D.reverb(y, sh ? { rt: 1.3, pre: .05, dark: 3800, size: 1.6, seed: 8, early: 9 } : { rt: .95, pre: .024, dark: 4200, size: 1.1, seed: 7, early: 8 }, sh ? .06 : .045); return D.toLoudness(D.fade(D.trim(y, -38, .006, .03), .003, .08), -15, .9);
}

// ---------- anything that arrives by radio. The click and squelch around it are made live by the game
export function radio(y, { lo = 280, hi = 3900, hiss = .010, crackle = 0, drive = 1.4, seed = 1, loud = -16.5 } = {}) {
  const R = D.rngOf(seed); y = D.chain(y, [['hp', lo, .8], ['hp', lo * .8, .7], ['lp', hi, .8], ['lp', hi * 1.12, .7], ['pk', 1150, 1.2, 2.5], ['pk', 2500, 1.4, 3.5]]); y = D.compress(D.gain(y, .5 / D.peak(y)), { thr: -24, ratio: 5, att: .003, rel: .08, makeup: 9 }); y = D.saturate(D.gain(y, .7 / D.peak(y)), drive, .1); y = D.gain(y, .62 / D.peak(y));
  const n = y.length + Math.round(.05 * SR), z = new Float32Array(n), A = Math.round(.02 * SR), h = new Float32Array(n); for (let i = 0; i < n; i++) h[i] = R() * 2 - 1; const hh = D.chain(h, [['hp', 500, .7], ['lp', 4200, .7]]);
  let pop = 0, dip = 1, dt = 0; for (let i = 0; i < n; i++) { if (crackle && R() < crackle / SR * 26) pop = (R() - .5) * (.3 + .7 * R()); pop *= .72; if (crackle && dt <= 0 && R() < crackle / SR * 1.8) dt = (.01 + .025 * R()) * SR; dip = lerp(dip, dt-- > 0 ? .3 : 1, .03); const s = i >= A ? y[i - A] || 0 : 0; z[i] = s * dip + hh[i] * (hiss + (1 - dip) * .12) + pop * .45; }
  return D.toLoudness(D.fade(D.chain(z, [['hp', lo * .9, .7], ['lp', hi * 1.25, .7]]), .004, .012), loud, .85);
}
// ---------- MRS. CLAUS: calm, warm, dry. Nothing surprises her
export function mrs(P, { text = '', tap } = {}) {
  const A = plan(P, (q) => 1.03 * (q.stop ? 1.08 : 1) * (q.hit ? 1.05 : 1), (g) => clamp(g, .1, .4)), seed = D.hash(text);
  let y = resynth(P.x, P.mk, { warp: A.warp, fr: .93, fu: .97, growl: .05, jitter: .005, seed, pitch: (t, f) => { const q = A.at(t); return clamp(156 * Math.pow(f / P.f0, .74) * (q.stop && !q.ask ? lerp(1.02, .9, smooth(wordU(q, t))) : 1), 108, 235); } }); y = D.matchEq(y, [[80, -12], [150, -2], [300, 0], [600, -2], [1100, -6], [2000, -9], [3200, -11], [5000, -18], [9000, -34], [15000, -50]], .6, 12);
  y = radio(D.trim(y, -42, .02, .04), { seed }); tap?.(y); return y;
}
// ---------- ELVES: two of them, both losing it
export function elf(P, { text = '', kind = 0, tap } = {}) {
  const seed = D.hash(text), A = plan(P, (q) => .9 * (q.hit ? 1.14 : 1) * (q.stop ? 1.06 : 1), (g) => clamp(g, .03, .11)), base = kind ? 300 : 236, R = D.rngOf(seed), ph = R() * 6, fr = kind ? 1.1 : 1.17;
  let y = resynth(P.x, P.mk, { warp: A.warp, fr, fu: 1.08, growl: .08, jitter: .013, seed, pitch: (t, f) => { const q = A.at(t), rise = 1 + .16 * clamp((t - P.start) / (P.end - P.start), 0, 1); return clamp(base * Math.pow(f / P.f0, 1.2) * rise * (q.hit ? 1.2 : 1) * (1 + .022 * Math.sin(6.283 * 7.3 * t + ph)), 150, 560); } });
  y = envelope(y, A.L, (q) => q.hit ? 1.4 : 1); y = D.matchEq(y, [[150, -16], [300, -2], [600, 0], [1100, -2], [2000, -5], [3200, -8], [5000, -14], [9000, -30], [15000, -50]], .6, 12);
  y = radio(D.trim(y, -42, .015, .03), { seed, lo: 400, hi: 4300, hiss: .011, crackle: .6, drive: 1.8, loud: -16 }); tap?.(D.resample(y, 1000, fr * 1000 | 0)); return y;
}
// ---------- ANNOUNCER: arena sized, absurdly serious. tier 1..7, 8 = the deadpan encore. hero = the name of the game: everything at once
export function announcer(P, { text = '', tier = 1, hero = 0, tap } = {}) {
  const n = P.W.length, q = hero ? 1 : clamp((tier - 1) / 6, 0, 1) * .85, end = tier === 8 && !hero, seed = D.hash(text), big = hero ? 1.32 : lerp(1, 1.24, q), last = hero ? 1.75 : 1.3 + .45 * q;
  const layer = (base, fr, growl, s, late = 1) => { const A = plan(P, (w, i) => big * (i === n - 1 ? last : 1.08) * (w.text.length < 3 ? .9 : 1) * late, (g) => clamp(g, .05, .1 + .16 * q)); let y = resynth(P.x, P.mk, { warp: A.warp, fr, fu: lerp(1, fr, .35), growl, jitter: .005, seed: seed + s, pitch: (t, f) => { const w = A.at(t), u = wordU(w, t); let k = Math.pow(f / P.f0, .55); if (w.i === 0) k *= lerp(1.1, 1, u); if (w.i === n - 1) k *= end ? lerp(.98, .8, smooth(u)) : lerp(1.1 + .14 * q, .8, Math.pow(u, 1.6)); return clamp(base * k, 34, 330); } }); y = envelope(y, A.L, (w) => w.i === n - 1 ? 1.2 : 1); return [D.gain(y, .5 / D.peak(y)), A]; };
  const [m, A] = layer(hero ? 70 : lerp(80, 72, q), .82, .32 + .2 * q, 1), parts = [[m, 1]]; parts.push([layer(hero ? 35 : lerp(41, 37, q), .74, .2, 2)[0], .3 + .25 * q]); if (tier >= 3 || hero) parts.push([layer(hero ? 71 : lerp(84, 76, q), .88, .4, 3, 1.004)[0], .35, .012]); if (tier >= 5 || hero) parts.push([layer(106, .94, .3, 4, 1.008)[0], .28, .02]); if (tier >= 6 || hero) parts.push([layer(142, 1.0, .25, 5, 1.012)[0], .2, .028]); if (hero) { parts.push([layer(213, 1.04, .15, 6, 1.016)[0], .13, .036]); parts.push([layer(69, .7, .75, 7, 1.006)[0], .45, .016]); }
  let y = D.mix(...parts); y = rasp(y, .35, seed); y = D.air(y, .8, seed); y = D.matchEq(y, TRAILER, .8, 16); y = D.compress(D.gain(y, .5 / D.peak(y)), { thr: -25, ratio: 5, att: .008, rel: .1, makeup: 9 });
  const lo = D.filt(y, 'lp', 230, .7), hi = D.filt(y, 'hp', 230, .7); y = D.mix([D.saturate(lo, 1.4, .1), 1], [D.saturate(hi, 2.1 + 1 * q, .2), .9]); y = D.chain(y, [['hp', 42, .8], ['pk', 105, 1.2, 3 + 2 * q], ['pk', 2800, 1, 3]]); y = D.gain(D.trim(y, -44, .008, .05), .62 / D.peak(y)); tap?.(D.resample(y, 1220, 1000));
  // an impact under every word
  const b = new Float32Array(Math.round(y.length + SR)); A.L.forEach((w, k) => { if (w.text.length < 3 && tier < 7) return; const a = Math.max(0, Math.round((w.o - .02) * SR)), g = (k === n - 1 ? .55 : .3) * (1 + .5 * q) * (hero ? 1.25 : 1); let ph = 0; for (let i = 0; i < SR * .9 && a + i < b.length; i++) { const t = i / SR; ph += 6.2832 * (34 + 60 * Math.exp(-t * 18)) / SR; b[a + i] += Math.sin(ph) * Math.exp(-t * lerp(8, 4.5, q)) * smooth(t / .003) * g; } }); y = D.mix([y, 1], [D.filt(b, 'hp', 28, .7), .7]);
  y = D.echo(y, { t: hero ? .37 : lerp(.26, .34, q), fb: lerp(.32, .5, q), n: 3 + Math.round(2 * q), g: lerp(.22, .36, q), lp: 2300 }); y = D.reverb(y, { rt: hero ? 4.6 : end ? 3.4 : lerp(1.8, 3.4, q), pre: .055, dark: 3800, size: 2, seed: 23, early: 14 }, hero ? .4 : end ? .42 : lerp(.22, .34, q)); return D.toLoudness(D.fade(D.trim(y, hero ? -36 : -32, .006, .05), .002, hero ? .8 : .5), hero ? -13 : lerp(-15.3, -13.4, q), .9);
}
// a radio voice chopped up until only the idea of a voice is left: covers what was not recorded
export function garble(y, seed = 1) {
  const R = D.rngOf(seed), z = new Float32Array(y.length); let o = 0; while (o < y.length) { const n = Math.min(y.length - o, Math.round((.045 + .085 * R()) * SR)), k = R(), sp = .82 + .4 * R(); for (let i = 0; i < n; i++) { const w = Math.min(1, i / 90, (n - i) / 90), j = k < .42 ? o + n - 1 - i : o + Math.floor((i * sp) % n); z[o + i] = k > .8 ? 0 : (y[j] || 0) * w; } o += n; }
  const s = new Float32Array(y.length); let lv = 0, to = .2; for (let i = 0; i < s.length; i++) { if (i % 900 === 0) to = R() < .3 ? .5 : .1 + .12 * R(); lv = lerp(lv, to, .004); s[i] = (R() * 2 - 1) * lv * .5; } const h = D.chain(s, [['hp', 700, .7], ['lp', 3800, .7]]); return D.toLoudness(D.fade(D.saturate(D.mix([z, 1], [h, 1]), 1.6, .1), .006, .02), -18.5, .8);
}
