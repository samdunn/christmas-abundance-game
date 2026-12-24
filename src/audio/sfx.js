// Sound effects. Every sound is synthesized: each recipe builds a small Web Audio graph on a Kit, and the bank renders the
// recipes into AudioBuffers up front (OfflineAudioContext), so playing one at runtime costs a single buffer source.
export const SR = 48000;
export const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
export const db = (d) => 10 ** (d / 20);
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export function rngOf(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------------------------------------------------------------- shared noise (seamless loops, stereo, decorrelated)
const NB = {};
export function noiseBuffer(kind = 'white', sr = SR) { const key = kind + sr; return NB[key] ||= toBuffer(noiseData(kind, sr, rngOf), sr); }
function noiseData(kind, sr, rngOf) { // stands alone: the worker below gets its source text
  const n = Math.floor(sr * 4), x = 4096, out = []; const r = rngOf(kind.length * 7919 + 11);
  for (let c = 0; c < 2; c++) {
    const a = new Float32Array(n + x); let b0 = 0, b1 = 0, b2 = 0, br = 0, sum = 0;
    for (let i = 0; i < n + x; i++) {
      const w = r() * 2 - 1; let v = w;
      if (kind === 'pink') { b0 = .99765 * b0 + w * .099046; b1 = .963 * b1 + w * .2965164; b2 = .57 * b2 + w * 1.0526913; v = b0 + b1 + b2 + w * .1848; }
      else if (kind === 'brown') { br = (br + .02 * w) / 1.02; v = br; }
      a[i] = v; sum += v * v;
    }
    const k = .3 / Math.sqrt(sum / (n + x)); const o = new Float32Array(n); out.push(o);
    for (let i = 0; i < n; i++) o[i] = a[i] * k;
    for (let i = 0; i < x; i++) { const f = i / x; o[i] = (a[i] * Math.sqrt(f) + a[n + i] * Math.sqrt(1 - f)) * k; }
  }
  return out;
}
const toBuffer = (chans, sr) => { const b = new AudioBuffer({ length: chans[0].length, sampleRate: sr, numberOfChannels: chans.length }); chans.forEach((x, c) => b.copyToChannel(x, c)); return b; };
const CURVES = new Map();
export function driveCurve(k) {
  if (CURVES.has(k)) return CURVES.get(k); const c = new Float32Array(2049), z = Math.tanh(k);
  for (let i = 0; i < 2049; i++) c[i] = Math.tanh(k * (i / 1024 - 1)) / z; CURVES.set(k, c); return c;
}

// ---------------------------------------------------------------- Kit: tiny synth toolbox bound to a context, an output and a start time
export class Kit {
  constructor(ac, out, t0 = 0, rnd = Math.random) { this.ac = ac; this.out = out; this.t0 = t0; this.r = rnd; this.pans = []; }
  rr(a, b) { return a + (b - a) * this.r(); }
  pick(a) { return a[Math.floor(this.r() * a.length)]; }
  gain(v = 1, out = this.out) { const g = this.ac.createGain(); g.gain.value = v; g.connect(out); return g; }
  pan(p = 0, out = this.out) { p = Math.round(clamp(p, -1, 1) * 8) / 8; const c = this.pans.find((x) => x.out === out && x.p === p); if (c) return c.n; const n = this.ac.createStereoPanner(); n.pan.value = p; n.connect(out); this.pans.push({ out, p, n }); return n; }
  bq(type, f, q = .7, out = this.out, gain = 0) { const n = this.ac.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.gain.value = gain; n.connect(out); return n; }
  drive(k = 2, out = this.out, over = '2x') { const n = this.ac.createWaveShaper(); n.curve = driveCurve(k); n.oversample = over; n.connect(out); return n; }
  // attack (linear), hold, then a click-free exponential fall that reaches -43 dB after d seconds
  env(p, t, a, h, d, v) { t += this.t0; p.setValueAtTime(0, t); p.linearRampToValueAtTime(v, t + a); p.setValueAtTime(v, t + a + h); p.setTargetAtTime(0, t + a + h, d / 5); }
  // glide a param through [[dt, value], ...] with exponential segments
  path(p, t, pts, lin) { t += this.t0; p.setValueAtTime(pts[0][1], t + pts[0][0]); for (let i = 1; i < pts.length; i++) lin ? p.linearRampToValueAtTime(pts[i][1], t + pts[i][0]) : p.exponentialRampToValueAtTime(Math.max(1e-4, pts[i][1]), t + pts[i][0]); }
  osc({ type = 'sine', f = 440, to, gt, path, t = 0, a = .002, h = 0, d = .3, v = .5, out = this.out, det = 0, vib }) {
    if (f > 19500 && !path) return {}; const o = this.ac.createOscillator(); if (typeof type === 'string') o.type = type; else o.setPeriodicWave(type); o.detune.value = det;
    if (path) this.path(o.frequency, t, path); else if (to) this.path(o.frequency, t, [[0, f], [gt || a + h + d, to]]); else o.frequency.value = f;
    const g = this.ac.createGain(); this.env(g.gain, t, a, h, d, v); o.connect(g); g.connect(out); const end = this.t0 + t + a + h + d * 1.7 + .02;
    if (vib) { const l = this.ac.createOscillator(), lg = this.ac.createGain(); l.frequency.value = vib[0]; lg.gain.setValueAtTime(0, this.t0 + t); lg.gain.linearRampToValueAtTime(vib[1], this.t0 + t + (vib[2] ?? .2) + .001); l.connect(lg); lg.connect(o.detune); l.start(this.t0 + t); l.stop(end); }
    o.start(this.t0 + t); o.stop(end); return { o, g };
  }
  noise({ kind = 'white', t = 0, a = .002, h = 0, d = .2, v = .5, type = 'bandpass', f = 1000, to, gt, path, q = .8, rate = 1, out = this.out }) {
    const s = this.ac.createBufferSource(); s.buffer = noiseBuffer(kind); s.loop = true; s.playbackRate.value = rate; const g = this.ac.createGain(); this.env(g.gain, t, a, h, d, v);
    if (type) { const b = this.ac.createBiquadFilter(); b.type = type; b.Q.value = q; if (path) this.path(b.frequency, t, path); else if (to) this.path(b.frequency, t, [[0, f], [gt || a + h + d, to]]); else b.frequency.value = f; s.connect(b); b.connect(g); } else s.connect(g);
    g.connect(out); s.start(this.t0 + t, this.r() * 3.5); s.stop(this.t0 + t + a + h + d * 1.7 + .02); return { s, g };
  }
  lfo(param, rate, depth, t, dur, type = 'sine') { const l = this.ac.createOscillator(), g = this.ac.createGain(); l.type = type; if (Array.isArray(rate)) this.path(l.frequency, t, rate); else l.frequency.value = rate; g.gain.value = depth; l.connect(g); g.connect(param); l.start(this.t0 + t); l.stop(this.t0 + t + dur); return l; }
  // three parallel resonances that move through vowel shapes: shapes = [[dt, [F1,F2,F3]], ...]
  formants(shapes, t = 0, q = 9, gains = [1, .55, .28], out = this.out, scale = 1) {
    const i = this.ac.createGain(); for (let n = 0; n < 3; n++) { const g = this.gain(gains[n], out); const b = this.ac.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = q * (1 + n * .25); this.path(b.frequency, t, shapes.map(([dt, F]) => [dt, F[n] * scale])); i.connect(b); b.connect(g); }
    return i;
  }
}
export const VOWEL = { a: [800, 1200, 2650], ae: [720, 1750, 2500], e: [500, 1850, 2550], i: [300, 2250, 3000], o: [480, 850, 2500], u: [330, 750, 2350], uh: [600, 1080, 2400] };

// ---------------------------------------------------------------- building blocks
export const ping = (k, { f = 2000, t = 0, d = .5, v = .2, p = 0, out }) => { const o = k.pan(p, out || k.out); k.osc({ f, t, a: .001, d, v, out: o }); k.osc({ f: f * 2.756, t, a: .001, d: d * .45, v: v * .42, out: o }); k.osc({ f: f * 5.404, t, a: .001, d: d * .2, v: v * .2, out: o }); };
export const jingle = (k, { t = 0, n = 8, spread = .25, v = .1, lo = 3200, hi = 7600, d = .22, out }) => { for (let i = 0; i < n; i++) { const f = k.rr(lo, hi), tt = t + spread * k.r(), p = k.pan(k.rr(-.7, .7), out || k.out), vv = v * k.rr(.4, 1); k.osc({ f, t: tt, a: .001, d: d * k.rr(.5, 1.4), v: vv, out: p }); k.osc({ f: f * 1.483, t: tt, a: .001, d: d * .5, v: vv * .5, out: p }); } };
export const boom = (k, { t = 0, f0 = 130, f1 = 34, gt = .35, d = 1.1, v = .9, out = k.out, click = .5, dirt = 2.2 }) => {
  const dr = k.drive(dirt, out), grit = k.drive(6, k.bq('highpass', 170, .7, k.gain(v * .5, out))); const m = k.osc({ path: [[0, f0], [gt * .25, f0 * .5], [gt, f1]], t, a: .003, h: .05, d, v, out: dr }); m.g.connect(grit); k.noise({ kind: 'pink', t, a: .002, d: Math.min(.3, d * .3), v: v * .5, f: Math.max(260, f0 * 2.6), to: 190, q: .8, out: grit }); k.osc({ type: 'triangle', path: [[0, f0 * 1.6], [gt * .6, f1 * 1.5]], t, a: .002, d: d * .45, v: v * .4, out: dr });
  if (click) k.noise({ t, a: .0008, d: .03, v: click, type: 'highpass', f: 1800, q: .5, out });
};
export const blast = (k, { t = 0, d = .9, v = .8, hi = 5200, lo = 160, out = k.out, kind = 'white', dirt = 3 }) => { const dr = k.drive(dirt, out); k.noise({ kind, t, a: .002, h: .03, d, v, type: 'lowpass', path: [[0, hi], [d * .22, hi * .28], [d, lo]], q: .4, out: dr }); k.noise({ kind: 'brown', t, a: .01, h: .1, d: d * 1.5, v: v * .9, type: 'lowpass', f: 210, q: .5, out }); };
export const crowd = (k, { t = 0, dur = 1.6, n = 10, v = .5, out = k.out, lift = 1.35, vow = [[0, VOWEL.i], [.12, VOWEL.ae], [1.2, VOWEL.e], [1.8, VOWEL.e]], base = [150, 420], breath = .5 }) => {
  const groups = [.92, 1.06, 1.24, 1.42].map((s, i) => k.formants(vow.map(([d, f]) => [d * dur / 1.6, f]), t, 7, [1, .6, .35], k.pan([-.6, .5, -.2, .75][i], out), s));
  for (let i = 0; i < n; i++) { const g = groups[i % 4], f = base[0] * (base[1] / base[0]) ** ((i + k.r()) / n), dt = k.rr(0, .14), pk = f * lift * k.rr(.92, 1.12), D = dur * k.rr(.7, 1.05);
    k.osc({ type: 'sawtooth', path: [[0, f], [.16, pk], [D * .7, pk * k.rr(.9, .98)], [D, f * .8]], t: t + dt, a: .06, h: D * .55, d: D * .5, v: v * k.rr(.5, 1) / Math.sqrt(n), out: g, vib: [k.rr(4.6, 6.6), k.rr(18, 46), .3] }); }
  groups.forEach((g) => k.noise({ kind: 'pink', t, a: .1, h: dur * .5, d: dur * .55, v: v * breath * .35, type: null, out: g }));
};
export const horn = (k, { t = 0, f = 460, d = .55, v = .2, p = 0, rise = 1.18, out = k.out, sag = 0 }) => { // paper party blower
  const o = k.pan(p, out), am = k.gain(.72, o), b = k.bq('peaking', 1500, 1.4, am, 9), b2 = k.bq('highpass', 380, .6, b); k.lfo(am.gain, [[0, 38], [d, 26]], .28, t, d + .5, 'square');
  const pts = sag ? [[0, f], [d * .2, f * rise], [d * .6, f * .8], [d, f * .32]] : [[0, f * .82], [.07, f * rise], [d * .7, f * rise * 1.03], [d, f * .86]];
  k.osc({ type: 'sawtooth', path: pts, t, a: .02, h: d * .72, d: d * .3, v, out: b2 }); k.osc({ type: 'square', path: pts, t, a: .02, h: d * .72, d: d * .3, v: v * .4, out: b2, det: 9 }); k.noise({ t, a: .02, h: d * .5, d: d * .4, v: v * .35, f: 2600, q: .8, out: o });
};
export const splinter = (k, { t = 0, n = 46, spread = 1.1, v = .5, out = k.out }) => { for (let i = 0; i < n; i++) { const u = k.r(), tt = t + spread * u ** 2, o = k.pan(k.rr(-.85, .85), out), vv = v * k.rr(.25, 1) * (1 - u * .7); k.noise({ t: tt, a: .0008, d: k.rr(.012, .07), v: vv * 1.6, f: k.rr(380, 3000), q: k.rr(2.5, 9), out: o }); if (k.r() < .4) { const f = k.rr(170, 620); k.osc({ type: 'triangle', f, to: f * .7, t: tt, a: .001, d: k.rr(.03, .09), v: vv * .7, out: o }); } } };
export const rubble = (k, { t = 0, n = 26, spread = 1.8, v = .4, out = k.out }) => { for (let i = 0; i < n; i++) { const u = k.r(), tt = t + spread * u ** 1.5, o = k.pan(k.rr(-.8, .8), out), vv = v * k.rr(.3, 1) * (1 - u * .6), f = k.rr(90, 260); k.osc({ f, to: f * .55, t: tt, a: .002, d: k.rr(.05, .14), v: vv, out: o }); k.noise({ kind: 'pink', t: tt, a: .001, d: k.rr(.02, .08), v: vv * 1.1, f: k.rr(500, 1800), q: 1.4, out: o }); } k.noise({ kind: 'brown', t, a: .1, h: spread * .4, d: spread, v: v * .9, type: 'lowpass', f: 320, out }); };
export const plate = (k, { t = 0, T = 2.1, f = 1720, v = .2, p = .25, out = k.out }) => { // Euler's disk: contacts speed up as it settles, then one last clink
  let u = 0, i = 0; const R = [1, 1.71, 2.63, 3.72]; const o = k.pan(p, out);
  while (u < T - .03) { const left = 1 - u / T, w = v * (.35 + .65 * left) * (i % 2 ? .75 : 1); for (let j = 0; j < 4; j++) k.osc({ f: f * R[j] * (1 + .012 * Math.sin(i * 2.4)), t: t + u, a: .001, d: .05 + .13 * left, v: w / (1 + j * .9), out: o }); u += .016 + .165 * left ** 1.25; i++; }
  for (let j = 0; j < 4; j++) k.osc({ f: f * .93 * R[j], t: t + T + .04, a: .001, d: .22 / (1 + j * .4), v: v * .8 / (1 + j), out: o });
};
export const bone = (k, { notes, v = .4, out = k.out, wah = true }) => { // plunger-mute trombone: [[t, midi, dur], ...]
  notes.forEach(([t, m, d], i) => { const last = i === notes.length - 1, f = mtof(m), o = k.gain(1, out), lp = k.bq('lowpass', 500, 3.2, o), pk = k.bq('peaking', 780, 2, lp, 7);
    const W = last ? [[0, 380], [.1, 1500], [d * .5, 900], [d, 420]] : [[0, 380], [d * .45, wah ? 1650 : 1100], [d, 480]]; k.path(lp.frequency, t, W); const pts = last ? [[0, f * .965], [.07, f], [d * .55, f * .985], [d, f * .86]] : [[0, f * .96], [.05, f], [d, f * .985]];
    for (const dt of [-7, 6]) k.osc({ type: 'sawtooth', path: pts, t, a: .035, h: d * .78, d: d * .25, v: v * .5, det: dt, out: pk, vib: last ? [5.6, 55, .25] : null }); k.noise({ kind: 'pink', t, a: .02, d: .07, v: v * .3, f: 900, q: 1, out: o }); });
};
export const bell = (k, { f, t = 0, d = 1.2, v = .3, p = 0, out }) => { const o = k.pan(p, out || k.out); [[1, 1, 1], [2, .32, .6], [2.76, .3, .42], [5.4, .16, .2], [8.93, .07, .1]].forEach(([r, a, dd]) => { if (f * r < 19000) k.osc({ f: f * r, t, a: .001, d: d * dd, v: v * a, out: o }); }); };

// ---------------------------------------------------------------- recipes. lvl = loudest 60 ms, in dBFS RMS, that the bank normalizes each sound to
export const RECIPES = {};
const def = (name, o, fn) => { RECIPES[name] = { name, dur: 1, n: 1, lvl: -18, rev: .15, ch: 2, gap: .03, ...o, fn }; };

def('tossGift', { dur: 1, n: 3, lvl: -21, rev: .12, pri: 1 }, (k, v) => {
  k.noise({ t: 0, a: .09, h: .02, d: .3, v: .8, path: [[0, 320], [.12, 1900 + v * 250], [.4, 520]], q: 1.1 }); k.noise({ kind: 'pink', t: 0, a: .05, d: .22, v: .5, type: 'lowpass', f: 500 });
  k.osc({ f: 260, to: 620, gt: .14, t: .01, a: .02, d: .16, v: .16 }); jingle(k, { t: .03, n: 11, spread: .3, v: .13, d: .3 }); [79, 83, 86].forEach((m, i) => bell(k, { f: mtof(m + 12), t: .05 + i * .045, d: .4, v: .1, p: i * .3 - .3 }));
});
def('tossCoal', { dur: .9, n: 3, lvl: -18, rev: .1, pri: 1 }, (k, v) => {
  const dr = k.drive(3); k.noise({ kind: 'pink', t: 0, a: .06, h: .03, d: .34, v: .7, path: [[0, 180], [.1, 900 - v * 90], [.42, 170]], q: .9, out: dr }); k.osc({ type: 'sawtooth', f: 95, to: 52, gt: .3, t: 0, a: .04, d: .3, v: .22, out: k.bq('lowpass', 420, 1, dr) });
  for (let i = 0; i < 14; i++) k.noise({ t: k.rr(0, .34), a: .001, d: k.rr(.01, .035), v: k.rr(.1, .4), f: k.rr(700, 2400), q: 5, out: k.pan(k.rr(-.5, .5)) }); boom(k, { t: .01, f0: 170, f1: 60, gt: .12, d: .22, v: .5, click: .1 });
});
def('lockNice', { dur: .6, lvl: -27, rev: .25, ch: 1, gap: .06, pri: 1 }, (k) => { [[0, 88], [.075, 93]].forEach(([t, m]) => { k.osc({ f: mtof(m), t, a: .004, h: .02, d: .16, v: .4 }); k.osc({ f: mtof(m) * 2, t, a: .004, d: .06, v: .1 }); }); });
def('lockNaughty', { dur: .6, lvl: -25, rev: .2, ch: 1, gap: .06, pri: 1 }, (k) => { [[0, 77], [.09, 71]].forEach(([t, m]) => { const o = k.bq('lowpass', 1900, 1); k.osc({ type: 'square', f: mtof(m), t, a: .004, h: .03, d: .11, v: .18, out: o }); k.osc({ f: mtof(m) * .5, t, a: .004, h: .03, d: .14, v: .3 }); }); });
def('whistle', { dur: 1.9, lvl: -27, rev: .3, ch: 1, live: true, gap: 0 }, (k, v, o = {}) => { // o.T = flight time. Falls like a bomb, ends like a slide whistle
  const T = clamp(o.T || 1.35, .35, 4), s = Math.min(.24, T * .3), F = T - s; const p = [[0, 2350], [F * .5, 1650], [F, 640], [F + s * .55, 560], [T, 1500]];
  k.osc({ path: p, t: 0, a: .06, h: T - .1, d: .06, v: .34, vib: [7, 26, F * .9] }); k.osc({ type: 'triangle', path: p.map(([a, b]) => [a, b * 2]), t: 0, a: .1, h: T - .14, d: .05, v: .035 }); k.noise({ t: 0, a: .1, h: T - .15, d: .06, v: .1, path: p, q: 9 });
});
def('chimneyGulp', { dur: .6, n: 2, lvl: -17, rev: .2, ch: 1, pri: 1 }, (k, v) => {
  const o = k.drive(1.6, k.bq('peaking', 420, 1.6, k.out, 6)); k.osc({ path: [[0, 150], [.05, 340 + v * 40], [.11, 95], [.19, 210]], t: 0, a: .006, h: .1, d: .1, v: .7, out: o }); k.osc({ type: 'triangle', path: [[0, 300], [.06, 620], [.12, 180]], t: .005, a: .005, d: .13, v: .25, out: o });
  k.noise({ kind: 'pink', t: .1, a: .01, d: .16, v: .5, type: 'lowpass', f: 700, to: 180, q: 3 }); k.osc({ f: 118, to: 70, t: .14, a: .002, d: .2, v: .6 }); k.noise({ t: .13, a: .001, d: .02, v: .25, f: 1300, q: 3 });
});
def('cheerBoom', { dur: 4.4, n: 3, lvl: -11, rev: .3, gap: .05, pri: 1 }, (k, v) => {
  boom(k, { t: 0, f0: 150 - v * 12, f1: 37, gt: .4, d: 1.05, v: .95, click: .6 }); blast(k, { t: 0, d: .75, v: .55, hi: 6500, lo: 260 }); boom(k, { t: .11, f0: 100, f1: 40, gt: .3, d: .5, v: .4, click: .1 });
  const sc = [79, 83, 86, 91, 95, 98, 103]; for (let i = 0; i < 30; i++) { const u = k.r(); ping(k, { f: mtof(k.pick(sc) + (k.r() < .4 ? 12 : 0)), t: .06 + 1.5 * u ** 1.3, d: k.rr(.35, 1.1), v: .15 * (1 - u * .5), p: k.rr(-.9, .9) }); }
  crowd(k, { t: .16, dur: 1.75, n: 12, v: 2.6, base: [140 + v * 12, 430] });
  [[.22, 430, -.55], [.36, 545, .6], [.62, 372, .15], [.98, 610, -.3]].slice(0, 3 + v % 2).forEach(([t, f, p]) => horn(k, { t: t + v * .03, f: f * (1 + v * .06), d: k.rr(.45, .75), v: .2, p }));
  k.noise({ t: .05, a: .15, h: .3, d: 3.2, v: .16, type: 'highpass', f: 6800, q: .4 }); const L = k.gain(.7); k.lfo(L.gain, 11, .3, 0, 4.4); for (let i = 0; i < 26; i++) { const u = k.r(); k.osc({ f: k.rr(4200, 9500), t: .3 + 2.6 * u, a: .004, d: k.rr(.12, .5), v: .06 * (1 - u * .75), out: k.pan(k.rr(-1, 1), L) }); }
});
def('coalBoom', { dur: 5, n: 3, lvl: -11, rev: .26, gap: .05, pri: 1 }, (k, v) => {
  boom(k, { t: 0, f0: 118, f1: 29, gt: .5, d: 1.3, v: .8, click: .5, dirt: 3 }); blast(k, { t: 0, d: 1, v: 1.1, hi: 5200, lo: 110, kind: 'pink', dirt: 4 }); boom(k, { t: .19, f0: 75, f1: 31, gt: .3, d: .7, v: .5, click: 0 });
  splinter(k, { t: .05, n: 54, spread: 1.15, v: 2.2 }); rubble(k, { t: .35, n: 28, spread: 1.7, v: 1 }); [.42, .8].forEach((t) => { const f = k.rr(210, 330); k.osc({ type: 'sawtooth', path: [[0, f], [.3, f * .55]], t: t + v * .04, a: .03, d: .32, v: .3, out: k.bq('bandpass', 700, 4) }); }); // timber groan
  if (v === 0) plate(k, { t: 1.75, T: 2.1, f: 1720, v: .5 }); else if (v === 1) plate(k, { t: 1.7, T: 2.4, f: 910, v: .6, p: -.35 });
  else { plate(k, { t: 1.7, T: 1.5, f: 2140, v: .4, p: -.2 }); const q = k.bq('bandpass', 1500, 2, k.pan(.3)); [[3.55, 900, 1250], [3.72, 1150, 700]].forEach(([t, a, b]) => k.osc({ type: 'sawtooth', f: a, to: b, gt: .13, t, a: .01, h: .06, d: .08, v: .5, out: q })); } // ...or somebody steps on the squeaky toy
});
def('wrongGift', { dur: 1.9, lvl: -20, rev: .18, pri: 1 }, (k) => { horn(k, { t: 0, f: 520, d: 1.25, v: .5, sag: 1 }); const am = k.gain(.5); k.lfo(am.gain, [[0, 34], [.7, 15]], .5, .75, 1.1, 'square'); k.osc({ type: 'sawtooth', path: [[0, 190], [.75, 62]], t: .78, a: .02, h: .5, d: .22, v: .3, out: k.bq('lowpass', 900, 2, am) }); k.osc({ f: 900, to: 300, gt: .09, t: 1.62, a: .003, d: .09, v: .22 }); });
def('wrongCoal', { dur: 2.6, lvl: -19, rev: .22, pri: 1 }, (k) => bone(k, { notes: [[0, 58, .3], [.33, 57, .3], [.66, 56, .3], [.99, 55, 1.15]], v: .55 }));
def('bell', { dur: 1.7, lvl: -21, rev: .3, ch: 1, gap: 0, pri: 1 }, (k) => { bell(k, { f: mtof(79), d: 1.5, v: .5 }); k.osc({ type: 'triangle', f: mtof(67), a: .002, d: .4, v: .14 }); }); // G5: spirit chimes and the stand-in combo ladder play it transposed
def('comboLost', { dur: 1.4, lvl: -20, rev: .2 }, (k) => { [91, 89, 86, 84, 82, 79, 77, 74].forEach((m, i) => bell(k, { f: mtof(m) * (1 - i * .004), t: i * .058 + i * i * .002, d: .3, v: .24, p: i / 8 - .4 })); k.osc({ path: [[0, 240], [.1, 85], [.34, 130], [.5, 58]], t: .56, a: .006, h: .1, d: .35, v: .55, out: k.drive(2) }); });
def('spiritFull', { dur: 3.2, lvl: -14, rev: .4, pri: 1 }, (k) => {
  [55, 62, 67, 71, 74, 79, 83, 86, 91, 95, 98, 103].forEach((m, i) => bell(k, { f: mtof(m), t: i * .042, d: .9, v: .2, p: i / 11 - .5 })); crowd(k, { t: .3, dur: 1.9, n: 10, v: .8, lift: 1.02, base: [196, 588], vow: [[0, VOWEL.o], [.5, VOWEL.a], [1.6, VOWEL.a]], breath: .2 });
  [43, 50, 55, 59, 62].forEach((m, i) => { const lp = k.bq('lowpass', 400, 1, k.pan(i * .3 - .6)); k.path(lp.frequency, .42, [[0, 300], [.3, 2600], [1.4, 700]]); k.osc({ type: 'sawtooth', f: mtof(m), t: .42, a: .05, h: .9, d: .8, v: .12, det: i * 5 - 10, out: lp }); }); boom(k, { t: .42, f0: 120, f1: 49, d: .9, v: .6, click: .2 }); k.noise({ t: .1, a: .35, d: 1.8, v: .13, type: 'highpass', f: 6000 });
});
def('bigDrop', { dur: 3, lvl: -14, rev: .35, pri: 1 }, (k) => { // latch, 1.05 s of falling (the flight time in toss.js), then it sits down in the street like a sofa
  boom(k, { t: 0, f0: 210, f1: 80, gt: .08, d: .2, v: .5 }); k.noise({ t: 0, a: .001, d: .06, v: .5, f: 2200, q: 2 }); k.noise({ t: .1, a: .001, d: .09, v: .4, f: 900, q: 3 });
  const p = [[0, 980], [.45, 560], [.98, 130]]; for (const d of [-9, 0, 11]) k.osc({ type: 'triangle', path: p, t: .06, a: .1, h: .82, d: .08, v: .2, det: d }); k.osc({ type: 'sawtooth', path: p.map(([a, b]) => [a, b * .5]), t: .06, a: .2, h: .72, d: .08, v: .1, out: k.bq('lowpass', 900) });
  k.noise({ kind: 'pink', t: .06, a: .75, h: .15, d: .08, v: .9, path: [[0, 300], [.95, 1700]], q: .8 }); jingle(k, { t: .1, n: 22, spread: .9, v: .07 });
  const L = 1.05; boom(k, { t: L, f0: 130, f1: 38, gt: .22, d: .8, v: 1, click: .25 }); k.noise({ kind: 'pink', t: L, a: .004, d: .5, v: 1, type: 'lowpass', path: [[0, 2600], [.5, 260]], q: .5 }); k.noise({ t: L + .03, a: .08, d: 1.1, v: .16, type: 'highpass', f: 3600 }); [0, .16, .4].forEach((t, i) => k.osc({ type: 'sawtooth', path: [[0, 150 - i * 20], [.14, 105 - i * 14]], t: L + .22 + t, a: .02, h: .06, d: .08, v: .12, out: k.bq('bandpass', 620, 5) })); jingle(k, { t: L + .02, n: 26, spread: .5, v: .13 });
});
def('bigBoom', { dur: 8.5, lvl: -8.5, rev: .42, gap: .3, pri: 1 }, (k) => {
  boom(k, { t: 0, f0: 160, f1: 24, gt: .9, d: 3.4, v: 1, click: .8, dirt: 3 }); boom(k, { t: .07, f0: 90, f1: 33, gt: .6, d: 1.6, v: .7, click: .2 }); blast(k, { t: 0, d: 2.2, v: .85, hi: 8500, lo: 90, dirt: 4 }); blast(k, { t: .22, d: 1.6, v: .4, hi: 2600, lo: 80, kind: 'pink' });
  const dr = k.drive(3, k.gain(.5)); [31, 31.09, 30.93, 38, 43.06, 42.95, 50].forEach((m, i) => { const lp = k.bq('lowpass', 300, 1.5, k.pan(i * .25 - .75, dr)); k.path(lp.frequency, .04, [[0, 260], [.25, 2300], [2.4, 240]]); k.osc({ type: 'sawtooth', f: mtof(m), t: .04, a: .03, h: 1, d: 2.2, v: .2, out: lp }); });
  [55, 62, 67, 74].forEach((m, i) => [0, .62, 1.24].forEach((t, j) => bell(k, { f: mtof(m + (j % 2 ? 12 : 0)) * 1.001 ** i, t: .3 + t + i * .012, d: 2.4, v: .1, p: i * .4 - .6 }))); crowd(k, { t: .45, dur: 3.1, n: 14, v: 2.4, base: [120, 460], breath: .9 }); [.6, .85, 1.1, 1.5, 1.9].forEach((t, i) => horn(k, { t, f: 340 + i * 70, d: .8, v: .15, p: i * .4 - .8 }));
  rubble(k, { t: .7, n: 24, spread: 2.6, v: .22 }); for (let i = 0; i < 40; i++) { const u = k.r(); ping(k, { f: k.rr(1800, 6200), t: .3 + 5 * u ** 1.2, d: k.rr(.4, 1.3), v: .07 * (1 - u * .7), p: k.rr(-1, 1) }); } k.noise({ t: .1, a: .3, h: .6, d: 6, v: .1, type: 'highpass', f: 5800, q: .4 });
});
def('carAlarm', { dur: 6.2, n: 2, lvl: -25, rev: .25, ch: 1, gap: 1.2 }, (k, v) => { // Jingle Bells, as performed by a hatchback
  const o = k.bq('bandpass', 1750, .9, k.drive(2)), N = [[0, 64], [1, 64], [2, 64, 2], [4, 64], [5, 64], [6, 64, 2], [8, 64], [9, 67], [10, 60, 1.4], [11.5, 62, .5], [12, 64, 3.6]], b = .3, bad = [0, 0, -35, 10, 0, 60, 0, -80, 45, 0, -140];
  k.osc({ type: 'square', f: 1250, to: 900, gt: .07, t: 0, a: .002, h: .05, d: .04, v: .4, out: o }); k.osc({ type: 'square', f: 900, to: 1250, gt: .07, t: .15, a: .002, h: .05, d: .04, v: .4, out: o });
  N.forEach(([s, m, l = 1], i) => { const last = i === N.length - 1, f = mtof(m + 12 + v * 3) * 2 ** (bad[i] / 1200), L = b * l * .82, t = .45 + s * b + (i % 3 === 2 ? .02 : 0); const path = last ? [[0, f], [L * .4, f], [L, f * .42]] : [[0, f], [L, f]]; for (const m2 of [1, 1.26]) k.osc({ type: 'square', path: path.map(([a, q]) => [a, q * m2]), t, a: .004, h: L * .85, d: .06, v: m2 === 1 ? .4 : .16, out: o }); });
});
def('snowPuff', { dur: .8, n: 3, lvl: -20, rev: .08 }, (k, v) => { k.noise({ kind: 'brown', t: 0, a: .004, d: .16, v: 1.2, type: 'lowpass', f: 420 + v * 60, to: 120 }); k.noise({ kind: 'pink', t: 0, a: .008, d: .2, v: .7, type: 'lowpass', f: 2600, to: 380, q: .5 }); k.noise({ t: .03, a: .05, d: .5, v: .09, type: 'highpass', f: 4200 }); k.osc({ f: 110, to: 58, t: 0, a: .003, d: .14, v: .5 }); for (let i = 0; i < 9; i++) k.noise({ t: k.rr(.08, .5), a: .002, d: .03, v: .12, f: k.rr(900, 3000), q: 2 }); });
def('boing', { dur: 1.1, n: 3, lvl: -20, rev: .12, ch: 1 }, (k, v) => { const f = 130 + v * 34; const c = k.osc({ type: 'triangle', path: [[0, f * 1.9], [.09, f], [.9, f * 1.12]], t: 0, a: .003, h: .05, d: .8, v: .5, out: k.bq('peaking', 900, 1.2, k.out, 8) }); k.lfo(c.o.detune, [[0, 9], [.9, 19]], 420, 0, 1.1); k.lfo(c.o.frequency, f * 2.01, f * 1.1, 0, 1.1); k.noise({ t: 0, a: .001, d: .03, v: .3, f: 1600, q: 2 }); });
def('glassWindow', { dur: 1.5, n: 3, lvl: -21, rev: .16 }, (k) => { k.noise({ t: 0, a: .001, d: .09, v: .7, type: 'highpass', f: 2400 }); k.noise({ t: 0, a: .001, d: .05, v: .5, f: 900, q: 1.5 }); for (let i = 0; i < 34; i++) { const u = k.r(), f = k.rr(2300, 8200), p = k.pan(k.rr(-.7, .7)), t = .01 + .85 * u ** 1.7, w = .16 * (1 - u * .6); k.osc({ f, t, a: .0008, d: k.rr(.03, .16), v: w, out: p }); k.osc({ f: f * 1.37, t, a: .0008, d: k.rr(.02, .08), v: w * .6, out: p }); } });
def('dogBark', { dur: 1.1, n: 3, lvl: -23, rev: .2, ch: 1, gap: .4 }, (k, v) => { const s = [1, 1.7, .72][v], T = [[0, .24], [0, .19, .38], [0, .34]][v]; T.forEach((t, i) => { const j = 1 + i * .05, o = k.formants([[0, [520, 1100, 2500]], [.05, [980, 1650, 2900]], [.16, [560, 1050, 2500]]], t, 4, [1, .7, .3], k.drive(2.4), Math.sqrt(s)); k.osc({ type: 'sawtooth', path: [[0, 250 * s * j], [.035, 560 * s * j], [.15, 210 * s * j]], t, a: .006, h: .05, d: .1, v: .6, out: o }); k.noise({ kind: 'pink', t, a: .004, h: .02, d: .09, v: .9, type: null, out: o }); }); });
def('radioIn', { dur: .42, lvl: -27, rev: 0, ch: 1, dry: true }, (k) => { const o = k.bq('bandpass', 1900, .7); k.noise({ t: 0, a: .001, d: .012, v: 1, type: null, out: o }); k.noise({ t: .02, a: .012, h: .1, d: .07, v: .55, f: 2300, q: .6, out: o }); k.osc({ f: 2525, t: .15, a: .004, h: .13, d: .03, v: .2 }); });
def('radioOut', { dur: .46, lvl: -28, rev: 0, ch: 1, dry: true }, (k) => { const o = k.bq('bandpass', 1900, .7); k.osc({ f: 2475, t: 0, a: .004, h: .12, d: .03, v: .2 }); k.noise({ t: .16, a: .006, h: .09, d: .06, v: .6, f: 2000, q: .6, out: o }); k.noise({ t: .3, a: .001, d: .012, v: 1, type: null, out: o }); });
def('uiHover', { dur: .25, lvl: -25, rev: .1, ch: 1, dry: true, gap: .04, pri: 1 }, (k) => { k.osc({ f: 1568, a: .001, d: .09, v: .3 }); k.osc({ f: 4320, a: .001, d: .03, v: .12 }); k.noise({ a: .001, d: .01, v: .2, f: 3000, q: 1 }); });
def('uiClick', { dur: .6, lvl: -21, rev: .18, ch: 1, dry: true, pri: 1 }, (k) => { boom(k, { f0: 190, f1: 75, gt: .06, d: .12, v: .5, click: .3 }); bell(k, { f: 1568, t: .004, d: .4, v: .24 }); bell(k, { f: 2349, t: .05, d: .4, v: .16 }); });
def('tick', { dur: .7, n: 2, lvl: -27, rev: .15, ch: 1, dry: true }, (k, v) => { k.noise({ t: 0, a: .008, h: .02, d: .04, v: .6, path: [[0, 2600], [.06, 4300 + v * 400]], q: 2 }); k.noise({ t: .085, a: .008, h: .04, d: .05, v: .7, path: [[0, 4300], [.1, 2300]], q: 2 }); bell(k, { f: 2093 * (v ? 1.122 : 1), t: .17, d: .45, v: .16 }); });
def('sunriseWarning', { dur: 4.6, lvl: -21, rev: .3, gap: 3 }, (k) => {
  const lp = k.bq('lowpass', 1100, .8, k.gain(.55)); for (const [d, p] of [[-8, 1], [8, 1], [0, 1.5]]) k.osc({ type: 'sawtooth', path: [[0, 150 * p], [1.5, 480 * p], [2.6, 490 * p], [4.3, 170 * p]], t: 0, a: .3, h: 3, d: .9, v: .16, det: d, out: lp });
  const cluck = (t, path, h, d, v, am = 0) => { const g = k.gain(.8, k.drive(1.8)); if (am) k.lfo(g.gain, 62, .3, t, 2); const o = k.formants([[0, [900, 1700, 2900]], [h * .4 + .01, [1250, 2250, 3300]], [h + d, [820, 1500, 2700]]], t, 4, [1, .8, .4], g); k.osc({ type: 'sawtooth', path, t, a: .012, h, d, v, out: o }); k.noise({ kind: 'pink', t, a: .01, h, d, v: v * .5, type: null, out: o }); };
  cluck(.7, [[0, 520], [.12, 760]], .1, .05, .9); cluck(.93, [[0, 700], [.13, 940]], .11, .05, .9); cluck(1.17, [[0, 820], [.1, 1080]], .09, .04, .9); cluck(1.36, [[0, 980], [.12, 1290], [.55, 1240], [1.25, 720], [1.5, 470]], .95, .5, 1, 1);
});
def('rumble', { dur: 2.6, n: 2, lvl: -22, rev: .1, ch: 1, gap: .2 }, (k) => { k.noise({ kind: 'brown', t: 0, a: .12, h: .5, d: 1.7, v: 1.4, type: 'lowpass', f: 140, to: 60, q: .8 }); k.osc({ f: 47, to: 33, t: 0, a: .1, h: .4, d: 1.6, v: .5 }); for (let i = 0; i < 10; i++) k.osc({ f: k.rr(40, 90), t: k.rr(0, 1.3), a: .01, d: .2, v: .2 }); });
def('thud', { dur: .6, n: 3, lvl: -19, rev: .1, ch: 1 }, (k, v) => { boom(k, { f0: 180 - v * 20, f1: 55, gt: .1, d: .24, v: .8, click: .25 }); k.noise({ kind: 'pink', a: .001, d: .09, v: .6, type: 'lowpass', f: 900 }); });
def('carCrunch', { dur: 1.4, n: 2, lvl: -16, rev: .16 }, (k, v) => { boom(k, { f0: 160, f1: 50, d: .35, v: .8 }); k.noise({ t: 0, a: .001, h: .02, d: .16, v: .6, f: 1500, q: .7, out: k.drive(3) }); [310, 497, 742, 1123, 1710, 2380].forEach((f, i) => k.osc({ type: 'triangle', f: f * (1 + v * .1), t: i * .006, a: .001, d: .5 / (1 + i * .3), v: .16, out: k.pan(i * .3 - .7) })); plate(k, { t: .3, T: .95, f: 620, v: .1, p: .4 }); });
def('treeShake', { dur: 1.2, n: 2, lvl: -22, rev: .15 }, (k) => { for (let i = 0; i < 8; i++) k.noise({ t: i * .06 + k.rr(0, .03), a: .02, d: .12, v: .5 * (1 - i * .09), f: k.rr(2200, 4600), q: .7, out: k.pan(k.rr(-.6, .6)) }); jingle(k, { t: 0, n: 16, spread: .7, v: .1 }); k.osc({ f: 130, to: 70, a: .003, d: .16, v: .4 }); });
def('crowdYay', { dur: 2.4, n: 3, lvl: -23, rev: .3, gap: .2 }, (k, v) => crowd(k, { dur: 1.8, n: 9, v: 1, base: [170 + v * 30, 480] }));
def('crowdOoh', { dur: 2.2, n: 2, lvl: -24, rev: .3, gap: .3 }, (k) => crowd(k, { dur: 1.6, n: 9, v: 1, lift: 1.5, vow: [[0, VOWEL.u], [.4, VOWEL.o], [1.6, VOWEL.u]], breath: .3 }));
def('partyHorn', { dur: 1.1, n: 3, lvl: -24, rev: .16, ch: 1 }, (k, v) => horn(k, { f: 400 + v * 95, d: .65, v: .5 }));
def('jingle', { dur: .5, n: 5, lvl: -26, rev: .1, gap: 0, pri: 1 }, (k) => { jingle(k, { n: 13, spread: .035, v: .2, lo: 2600, hi: 7200, d: .16 }); jingle(k, { t: .03, n: 9, spread: .09, v: .09, lo: 3600, hi: 8600, d: .2 }); k.noise({ a: .001, d: .03, v: .12, type: 'highpass', f: 5200 }); });
def('whoosh', { dur: 1, n: 3, lvl: -22, rev: .14 }, (k, v) => { k.noise({ kind: 'pink', a: .22, h: .03, d: .45, v: .9, path: [[0, 260], [.26, 1300 + v * 300], [.75, 300]], q: 1.1 }); k.noise({ a: .24, d: .3, v: .12, type: 'highpass', f: 3600 }); });
def('flip', { dur: 1, lvl: -22, rev: .2, dry: true }, (k) => { k.noise({ a: .02, d: .1, v: .4, path: [[0, 800], [.12, 3800]], q: 1.4 }); [74, 80, 86].forEach((m, i) => bell(k, { f: mtof(m), t: .09 + i * .08, d: .5, v: .26 })); });
def('inhale', { dur: .3, lvl: -21, rev: .1, ch: 1, pri: 1 }, (k) => { const g = k.gain(0), b = k.bq('bandpass', 500, 1.1, g), n = k.ac.createBufferSource(); n.buffer = noiseBuffer('pink'); n.loop = true; k.path(b.frequency, 0, [[0, 380], [.2, 2400]]); g.gain.setValueAtTime(.02, 0); g.gain.exponentialRampToValueAtTime(1.6, .185); g.gain.linearRampToValueAtTime(0, .2); n.connect(b); n.start(0); n.stop(.3); k.osc({ f: 150, to: 520, gt: .18, a: .12, h: .05, d: .02, v: .25 }); });
def('creak', { dur: .7, n: 2, lvl: -23, rev: .18, ch: 1, pri: 1 }, (k, v) => { const o = k.bq('bandpass', 950 + v * 200, 3.5, k.bq('peaking', 420, 2, k.out, 8)); let t = 0; for (let i = 0; i < 20; i++) { const u = i / 20; k.osc({ type: 'sawtooth', f: (330 + v * 50) * (1 + .35 * Math.sin(u * 3)), t, a: .001, d: .018, v: .7 * (1 - u * .4), out: o }); t += .034 - .018 * Math.sin(u * 3.1); } });
def('cough', { dur: .9, n: 2, lvl: -23, rev: .12, ch: 1 }, (k, v) => { [[0, 1], [.3, .8]].forEach(([t, a]) => { const o = k.formants([[0, [620, 1300, 2500]], [.12, [480, 1000, 2300]]], t, 3.5, [1, .7, .35]); k.noise({ kind: 'pink', t, a: .008, h: .03, d: .13, v: 1.4 * a, type: null, out: o }); k.osc({ type: 'sawtooth', f: 210 + v * 70, to: 130 + v * 40, gt: .14, t, a: .01, h: .03, d: .1, v: .5 * a, out: o }); }); });
def('zap', { dur: 1.1, n: 3, lvl: -15, rev: .25 }, (k) => { const am = k.gain(.6, k.drive(3)); k.lfo(am.gain, [[0, 120], [.4, 55]], .4, 0, 1, 'square'); k.osc({ type: 'sawtooth', path: [[0, 2400], [.05, 300], [.3, 90]], a: .001, h: .06, d: .3, v: .5, out: am }); k.noise({ a: .001, h: .02, d: .22, v: .9, type: 'highpass', f: 1800, out: am }); for (let i = 0; i < 16; i++) k.noise({ t: .03 + .6 * k.r() ** 1.6, a: .0008, d: k.rr(.006, .03), v: k.rr(.3, .9), f: k.rr(1800, 6500), q: 2, out: k.pan(k.rr(-.7, .7)) }); boom(k, { t: .02, f0: 140, f1: 45, d: .5, v: .5 }); });
def('slam', { dur: 1.8, n: 2, lvl: -13, rev: .3 }, (k, v) => { boom(k, { f0: 190 - v * 20, f1: 42, gt: .22, d: .9, v: 1, click: .7, dirt: 3 }); blast(k, { d: .28, v: .5, hi: 6000, lo: 300 }); [262, 391, 587, 880].forEach((f, i) => k.osc({ type: 'triangle', f, a: .001, d: .9 / (1 + i * .5), v: .09, out: k.pan(i * .5 - .75) })); });
def('stamp', { dur: .7, n: 2, lvl: -14, rev: .16, dry: true }, (k, v) => { boom(k, { f0: 230 - v * 30, f1: 70, gt: .07, d: .2, v: 1, click: .9, dirt: 3 }); k.noise({ kind: 'pink', a: .001, d: .06, v: .8, f: 700, q: .8 }); k.noise({ t: .03, a: .001, d: .09, v: .18, type: 'highpass', f: 2600 }); k.osc({ type: 'triangle', f: 320, to: 210, t: .002, a: .001, d: .08, v: .4 }); });
def('sunrise', { dur: 4.2, lvl: -22, rev: .45, dry: true }, (k) => { [43, 50, 55, 59, 62, 66, 69, 74].forEach((m, i) => { const lp = k.bq('lowpass', 300, .8, k.pan(i * .25 - .85)); k.path(lp.frequency, 0, [[0, 240], [2.2, 2600], [4, 700]]); k.osc({ type: 'sawtooth', f: mtof(m), t: i * .16, a: 1, h: 1.1, d: 1.6, v: .1, det: i % 2 ? 6 : -6, out: lp }); }); for (let i = 0; i < 14; i++) { const f = k.rr(2600, 4300), t = .6 + i * .2 + k.rr(0, .1); k.osc({ path: [[0, f], [.04, f * 1.25], [.09, f * .92]], t, a: .008, d: .1, v: .05, out: k.pan(k.rr(-.8, .8)) }); } });
def('splash', { dur: 1.3, n: 2, lvl: -19, rev: .14 }, (k) => { k.noise({ kind: 'pink', a: .004, h: .03, d: .4, v: .9, path: [[0, 700], [.08, 2400], [.5, 600]], q: .7 }); k.noise({ t: .04, a: .03, d: .6, v: .3, type: 'highpass', f: 3200 }); k.osc({ f: 180, to: 70, gt: .12, a: .002, d: .2, v: .6 }); for (let i = 0; i < 12; i++) { const f = k.rr(500, 1500); k.osc({ f, to: f * 1.9, gt: .06, t: .12 + .7 * k.r() ** 1.4, a: .002, d: .06, v: k.rr(.05, .16), out: k.pan(k.rr(-.7, .7)) }); } });
def('deflate', { dur: 2.2, n: 2, lvl: -23, rev: .12, ch: 1 }, (k, v) => { const am = k.gain(.6), bp = k.bq('peaking', 1100 + v * 300, 1.5, am, 8); k.lfo(am.gain, [[0, 42], [1.7, 13]], .4, 0, 2.2, 'square'); k.osc({ type: 'sawtooth', path: [[0, 330 + v * 80], [.25, 520 + v * 90], [1.1, 260], [1.8, 85]], a: .02, h: 1.4, d: .4, v: .5, out: bp }); k.noise({ a: .02, h: 1.1, d: .7, v: .25, f: 3000, to: 900, q: .7 }); });
def('clatter', { dur: 1.6, n: 2, lvl: -22, rev: .14 }, (k, v) => { let t = 0; for (let i = 0; i < 9; i++) { const f = k.rr(380, 900), p = k.pan(k.rr(-.6, .6)); [1, 1.52, 2.3, 3.4].forEach((r, j) => k.osc({ type: j ? 'sine' : 'triangle', f: f * r, t, a: .001, d: k.rr(.06, .22), v: .28 / (1 + j) * (1 - i * .08), out: p })); k.noise({ t, a: .001, d: .03, v: .4 * (1 - i * .08), f: 2100, q: 1.2, out: p }); t += k.rr(.05, .2) * (1 - i * .05); } plate(k, { t: t * .8, T: .55, f: 1100 + v * 300, v: .1 }); });
def('hoof', { dur: .3, n: 4, lvl: -30, rev: .05, ch: 1, gap: 0 }, (k, v) => { k.osc({ f: 170 + v * 14, to: 90, a: .002, d: .07, v: .5 }); k.noise({ kind: 'pink', a: .001, d: .04, v: .5, f: 700 + v * 120, q: 1.2 }); });

// ---------------------------------------------------------------- offline rendering
// One OfflineAudioContext per one-shot (idle nodes on a shared timeline are what makes offline rendering slow). item = {dur, ch, lvl, sr, fn(kit)}
export async function renderOne(it, seed = 1) {
  const sr = it.sr || SR, n = Math.floor(it.dur * sr), ac = new OfflineAudioContext(2, n + 64, sr); const lim = ac.createGain(); lim.connect(ac.destination);
  lim.gain.setValueAtTime(1, 0); lim.gain.setValueAtTime(1, it.dur - Math.min(.12, it.dur * .2)); lim.gain.linearRampToValueAtTime(0, it.dur); it.fn(new Kit(ac, lim, 0, rngOf(seed * 1009 + 3)));
  const r = await ac.startRendering(); return toBuffer(await aside('slice', [[r.getChannelData(0).slice(), r.getChannelData(1).slice()], n, it.ch || 2, it.lvl, sr]), sr);
}
export const renderBatch = (items, { seed = 1 } = {}) => Promise.all(items.map((it, i) => renderOne(it, seed + i * 13)));
// run async jobs with a fixed number in flight
// in the game (the page with the loader) all pools share one lane: a sound is built in a quiet moment, never while the loader is up
const nap = (ms) => new Promise((r) => setTimeout(r, ms)); export const game = () => typeof window !== 'undefined' && !!window.__load;
export const shown = async () => { while (game() && !window.__shown) await nap(150); };
const quiet = () => new Promise((r) => typeof requestIdleCallback === 'function' ? requestIdleCallback(r, { timeout: globalThis.game?.run?.active ? 500 : 90 }) : setTimeout(r, 80)); /* a slow phone is never idle: better done while the title is up than in flight */ let lane = Promise.resolve();
const turn = (j) => lane = lane.then(quiet).then(j, j);
export async function pool(jobs, width) { if (game()) { await shown(); await Promise.all(['white', 'pink', 'brown'].map(async (k) => { if (!NB[k + SR]) { const d = await aside('noise', [k, SR]); NB[k + SR] ||= toBuffer(d, SR); } })); width = 1; } const work = async () => { while (jobs.length) { const j = game() ? () => turn(() => jobs.shift()?.()) : jobs.shift(); try { await j(); } catch (e) { console.error('[audio] render', e); } } }; await Promise.all(Array.from({ length: width }, work)); }
export const lanes = (lite) => lite ? 2 : Math.max(2, Math.min(5, (globalThis.navigator?.hardwareConcurrency || 4) - 3));
// the sample loops run in a small worker (here on the page if the browser refuses one)
let helper; const calls = new Map(); let nCall = 0; const jobsOf = { slice: (a) => sliceData(...a), noise: (a) => noiseData(...a, rngOf) };
function aside(name, args) {
  if (helper === undefined) try { helper = new Worker(URL.createObjectURL(new Blob([`const S=${sliceData},N=${noiseData},G=${rngOf};onmessage=(e)=>{const [id,name,a]=e.data;const o=name==='slice'?S(...a):N(...a,G);postMessage([id,o],o.map((x)=>x.buffer))}`], { type: 'text/javascript' })));
    helper.onmessage = (e) => { const c = calls.get(e.data[0]); calls.delete(e.data[0]); c?.done(e.data[1]); }; helper.onerror = (e) => { e.preventDefault?.(); helper = null; for (const c of calls.values()) c.done(jobsOf[c.name](c.args)); calls.clear(); }; } catch { helper = null; }
  if (!helper) return Promise.resolve(jobsOf[name](args)); return new Promise((done) => { const id = nCall++; calls.set(id, { name, args, done }); helper.postMessage([id, name, args]); });
}
function sliceData(chans, n, ch, lvl, sr) { // stands alone, see noiseData
  const R = 1 - 2 * Math.PI * 16 / sr; const s = 0, src = [0, 1].map((c) => { const x = chans[c], y = new Float32Array(n); let px = 0, py = 0; for (let i = 0; i < n; i++) { const v = x[s + i]; py = v - px + R * py; px = v; y[i] = py; } return y; }); // DC blocker
  if (ch === 1) { const a = src[0], b = src[1]; for (let i = 0; i < n; i++) a[i] = (a[i] + b[i]) * .5; src.length = 1; }
  const w = Math.min(n, Math.floor(sr * .06)), A = 1 - Math.exp(-2 * Math.PI * 130 / sr), ear = src.map((x) => { const y = new Float32Array(n); let lo = 0; for (let i = 0; i < n; i++) { lo += (x[i] - lo) * A; const v = x[i] - lo * .9; y[i] = v * v; } return y; });
  let best = 0, acc = 0, pk = 0; for (let i = 0; i < n; i++) { for (const c of ear) { acc += c[i]; if (i >= w) acc -= c[i - w]; } if (acc > best) best = acc; for (const c of src) { const a = Math.abs(c[i]); if (a > pk) pk = a; } }
  const rms = Math.sqrt(best / (src.length * w)) || 1e-6, k = lvl == null ? 1 : Math.min(10 ** (lvl / 20) / rms, 1.5 / (pk || 1));
  return src.map((x) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) { const v = x[i] * k, a = Math.abs(v); o[i] = a > .7 ? Math.sign(v) * (.7 + .28 * Math.tanh((a - .7) / .28)) : v; } return o; });
}
export class Bank { // name -> [AudioBuffer]; the important sounds render first, the rest trickle in
  constructor() { this.buf = {}; this.ready = null; }
  get(name, v = 0) { const b = this.buf[name]; return b && b.length ? b[v % b.length] : null; }
  count(name) { return this.buf[name]?.length || 0; }
  first(name) { const J = this.jobs, k = J ? J.findIndex((j) => j.sound === name) : -1; if (k > 0) J.unshift(...J.splice(k, 1)); } // somebody just asked for it: next in line
  load({ lite = false } = {}) {
    if (this.ready) return this.ready; const all = Object.values(RECIPES).filter((r) => !r.live), jobs = []; this.jobs = jobs; const add = (r, v) => jobs.push(Object.assign(async () => { const b = await renderOne({ dur: r.dur, ch: r.ch, lvl: r.lvl, fn: (k) => r.fn(k, v) }, 5 + v * 31 + r.name.length * 7); (this.buf[r.name] ||= []).push(b); }, { sound: r.name }));
    for (const r of all) if (r.pri) add(r, 0); for (const r of all) if (!r.pri) add(r, 0); for (const r of all) for (let v = 1; v < (lite ? Math.min(2, r.n) : r.n); v++) add(r, v); return this.ready = pool(jobs, lanes(lite)).then(() => this);
  }
}
