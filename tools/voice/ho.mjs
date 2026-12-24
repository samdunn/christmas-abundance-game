// HO. HO. HO. built from nothing: glottal pulses with grit -> formants -> chest -> drive -> a very large room.
import { SR, rngOf, clamp, lerp, smooth, filt, chain, resample, saturate, compress, toLoudness, reverb, mix, gain, fade, trim, peak, matchEq, air } from './dsp.mjs';
// an open O carried by a phone speaker as well as by a subwoofer
const TONE = [[45, -12], [75, -1], [110, 2], [160, 1], [280, -1], [450, 0], [700, -2], [1000, -6], [1600, -11], [2500, -13], [3500, -17], [5000, -25], [7500, -33], [11000, -42], [15500, -56]];
const PI2 = Math.PI * 2;

// Track based synthesiser. seq = [{t, h, v, r, f:[start, peak, end], amp, breath, grit, open, bend}] (seconds, Hz)
export function phonate(seq, { dur, scale = .86, seed = 1, tilt = 2600, vib = 0, vowel = [[545, 930], [420, 760]], breathIn = [] } = {}) {
  const OS = 3, fs = SR * OS, n = Math.round(dur * SR), R = rngOf(seed), src = new Float32Array(n * OS), nz = new Float32Array(n), F1 = new Float32Array(n), F2 = new Float32Array(n), flow = new Float32Array(n * OS);
  F1.fill(vowel[0][0]); F2.fill(vowel[0][1]);
  let drift = 0;
  for (const s of seq) {
    const t0 = s.t + s.h, t1 = t0 + s.v, tr = s.r ?? .08, [fa, fp, fb] = s.f, pk = s.peakAt ?? .07, grit = s.grit ?? .5, amp = s.amp ?? 1, oq0 = s.open ?? .5;
    let t = t0 - .012, k = 0;
    while (t < t1 + tr) {
      const u = t - t0; let f = u < pk ? lerp(fa, fp, smooth(u / pk)) : lerp(fp, fb, Math.pow(clamp((u - pk) / (s.v - pk), 0, 1), s.bend ?? .8));
      drift = drift * .86 + (R() - .5) * .028; f *= 1 + drift + (R() - .5) * .022 * (1 + grit) + vib * Math.sin(PI2 * 5.2 * t);
      if (u > s.v * .55 && s.fry) f *= 1 - s.fry * (u - s.v * .55) / (s.v * .45);
      const T = 1 / f, env = smooth((u + .012) / (s.att ?? .034)) * lerp(1, s.sag ?? .72, clamp(u / s.v, 0, 1)) * (t > t1 ? 1 - smooth((t - t1) / tr) : 1);
      // ventricular folds: every second or third pulse is choked. That is the growl.
      const sub = (k % 2 ? 1 - .52 * grit : 1) * (k % 3 === 2 ? 1 - .3 * grit : 1) * (1 + (R() - .5) * .3 * grit); const A = amp * env * sub, oq = clamp(oq0 + (1 - env) * .22 + (R() - .5) * .05, .3, .85);
      const i0 = Math.round(t * fs), N = Math.round(T * fs), No = Math.max(8, Math.round(N * oq));
      for (let i = 0; i < N; i++) { const j = i0 + i; if (j < 0 || j >= src.length) continue; if (i < No) { const x = i / No; src[j] += A * (2 * x - 3 * x * x) * (100 / f) ** .4; flow[j] += A * (x * x - x * x * x) * 6; } else { const x = (i - No) / (N * .035); src[j] += -A * Math.exp(-x) * (100 / f) ** .4; } }
      t += T; k++;
    }
    const a = Math.round(s.t * SR), b = Math.min(n, Math.round((t1 + tr + .22) * SR)), br = s.breath ?? .5;
    for (let i = Math.max(0, a); i < b; i++) { const tt = i / SR, hh = tt - s.t; let e; if (tt < t0) e = smooth(hh / Math.min(.05, s.h * .6)) * (.8 + .2 * hh / s.h); else if (tt < t1) e = lerp(1, .2, smooth((tt - t0) / .06)); else e = lerp(.24, 0, smooth((tt - t1) / (tr + .2))); nz[i] = Math.max(nz[i], e * br * amp); const g = smooth((tt - t0) / s.v); F1[i] = lerp(vowel[0][0], vowel[1][0], g); F2[i] = lerp(vowel[0][1], vowel[1][1], g); }
  }
  for (const b of breathIn) { const a = Math.round(b.t * SR), m = Math.round(b.d * SR); for (let i = 0; i < m && a + i < n; i++) { nz[a + i] = Math.max(nz[a + i], b.g * Math.sin(Math.PI * Math.pow(i / m, .7)) ** 1.4); F1[a + i] = lerp(700, 460, i / m); F2[a + i] = lerp(1500, 1150, i / m); } }
  const vo = resample(src, fs, SR), fl = resample(flow, fs, SR), y = new Float32Array(n);
  // spectral tilt on the source, then six formants in series
  const res = [[0, 78], [0, 92], [2420, 150], [3180, 210], [4050, 300], [5200, 420]].map(([f, b]) => ({ f, b, y1: 0, y2: 0, A: 1, B: 0, C: 0 })); let lp = 0; const kt = Math.exp(-PI2 * tilt / SR); let n1 = 0;
  for (let i = 0; i < n; i++) {
    if (i % 16 === 0) { res[0].f = F1[i]; res[1].f = F2[i]; for (const r of res) { const c = -Math.exp(-PI2 * r.b / SR), B = 2 * Math.exp(-Math.PI * r.b / SR) * Math.cos(PI2 * r.f * scale / SR); r.C = c; r.B = B; r.A = 1 - B - c; } }
    lp = kt * lp + (1 - kt) * vo[i]; const w = R() * 2 - 1, no = w - .35 * n1; n1 = w; let v = lp * 1.0 + no * nz[i] * .34 * (.55 + .9 * Math.max(0, fl[i])); let high = 0;
    for (let k = 0; k < 6; k++) { const r = res[k], o = r.A * v + r.B * r.y1 + r.C * r.y2; r.y2 = r.y1; r.y1 = o; v = o; } high = no * nz[i] * .012; y[i] = v + high;
  }
  return y;
}

// From dry phonation to a man the size of a building
export function epic(y, { drive = 2.2, chest = 6, bright = 5, wet = .3, room = { rt: 2.7, pre: .042, dark: 4300, size: 1.5, seed: 11, early: 12 }, thump = 0, hits = [], loud = -15, comp = 5 } = {}) {
  y = filt(y, 'hp', 38, .8); y = gain(y, .5 / peak(y));
  y = chain(y, [['pk', 118, 1.1, chest], ['pk', 300, 1, -2], ['pk', 1500, .8, 3], ['pk', 2700, .9, bright], ['hs', 5200, .7, 2]]);
  y = matchEq(air(y, .6, 5), TONE, .62, 18); y = compress(gain(y, .6 / peak(y)), { thr: -22, ratio: comp, att: .012, rel: .11, makeup: 8 });
  const low = filt(y, 'lp', 260, .7), hi = filt(y, 'hp', 260, .7); let d = mix([saturate(low, 1.4, .1), 1], [saturate(hi, drive, .2), .95]); d = filt(d, 'hp', 40, .7); d = gain(d, .7 / peak(d));
  if (thump) { const b = new Float32Array(d.length); for (const h of hits) { const a = Math.round(h * SR); let ph = 0; for (let i = 0; i < SR * .5 && a + i < b.length; i++) { const t = i / SR; ph += PI2 * (36 + 46 * Math.exp(-t * 16)) / SR; b[a + i] += Math.sin(ph) * Math.exp(-t * 9) * smooth(t / .004) * thump; } } d = mix([d, 1], [b, 1]); }
  const w = reverb(d, room, wet); return toLoudness(fade(trim(w, -46, .008, .05), .003, .12), loud, .9);
}

const seq3 = (gap, mk) => [0, 1, 2].map((i) => mk(i, .02 + i * gap));
export const HO = {
  // the default: three planted, proud blows
  triumphant: () => { const s = seq3(.56, (i, t) => ({ t, h: .085, v: i === 2 ? .46 : .27, r: .1, f: [[104, 128, 92], [100, 122, 86], [102, 132, 74]][i], amp: [.9, .92, 1][i], breath: .62, grit: .42, open: .47 })); return epic(phonate(s, { dur: 2.2, seed: 21 }), { hits: s.map((q) => q.t + q.h), thump: .3 }); },
  triumphant2: () => { const s = seq3(.5, (i, t) => ({ t, h: .08, v: [.22, .24, .62][i], r: .12, f: [[92, 116, 90], [100, 126, 94], [112, 146, 80]][i], amp: [.85, .92, 1][i], breath: .6, grit: .5, open: .45 })); return epic(phonate(s, { dur: 2.3, seed: 22, vib: .006 }), { hits: s.map((q) => q.t + q.h), thump: .28, drive: 2.6 }); },
  big: () => { const s = [{ t: .02, h: .09, v: .36, r: .1, f: [84, 104, 78], amp: .75, breath: .6, grit: .55, open: .48 }, { t: .72, h: .1, v: .4, r: .1, f: [94, 118, 84], amp: .88, breath: .62, grit: .55, open: .46 }, { t: 1.46, h: .12, v: 1.35, r: .3, f: [104, 142, 68], amp: 1, breath: .66, grit: .62, open: .43, bend: 1.5, sag: .85 }]; return epic(phonate(s, { dur: 3.9, seed: 23, vib: .012, scale: .84 }), { hits: s.map((q) => q.t + q.h), thump: .42, drive: 3, wet: .42, room: { rt: 3.6, pre: .055, dark: 4200, size: 2, seed: 13, early: 14 } }); },
  threatening: () => { const s = seq3(.86, (i, t) => ({ t, h: .15, v: [.34, .36, .62][i], r: .16, f: [[70, 74, 62], [67, 70, 58], [66, 69, 48]][i], amp: [.8, .82, .9][i], breath: .85, grit: .85, open: .55, fry: i === 2 ? .3 : .1, att: .06 })); return epic(phonate(s, { dur: 3.0, seed: 24, scale: .82, tilt: 2100 }), { drive: 2.4, chest: 8, wet: .2, room: { rt: 2.2, pre: .03, dark: 3000, size: 1.2, seed: 17, early: 8 }, loud: -16 }); },
  breathless: () => { const s = [0, .34, .66, 1.0].map((t, i) => ({ t: .3 + t, h: .11, v: .15 + .02 * i, r: .07, f: [[118, 134, 104], [114, 128, 100], [108, 120, 94], [100, 110, 78]][i], amp: [1, .9, .8, .66][i], breath: 1.05, grit: .35, open: .62 })); return epic(phonate(s, { dur: 2.5, seed: 25, breathIn: [{ t: 0, d: .27, g: .55 }, { t: 1.55, d: .42, g: .4 }] }), { drive: 2, wet: .18, loud: -17 }); },
  slowmo: () => { const s = seq3(1.32, (i, t) => ({ t, h: .24, v: [.74, .76, 1.15][i], r: .28, f: [[62, 72, 52], [59, 68, 49], [58, 70, 38]][i], amp: [.9, .95, 1][i], breath: .75, grit: .6, open: .5, peakAt: .2, att: .1, bend: 1.2 })); return epic(phonate(s, { dur: 5.0, seed: 26, scale: .66, tilt: 1900 }), { hits: s.map((q) => q.t + q.h), thump: .5, drive: 2.5, chest: 4, wet: .5, room: { rt: 4.6, pre: .08, dark: 3000, size: 2.4, seed: 19, early: 14 } }); },
  chuckle: () => { const s = [0, .2, .4, .61, .84].map((t, i) => ({ t: .02 + t, h: .06, v: [.1, .1, .11, .12, .2][i], r: .06, f: [[96, 112, 92], [96, 110, 90], [92, 105, 86], [88, 98, 80], [82, 90, 62]][i], amp: [.85, .9, .85, .75, .65][i], breath: .7, grit: .4, open: .56, att: .02 })); return epic(phonate(s, { dur: 1.6, seed: 27 }), { drive: 1.8, wet: .14, chest: 7, loud: -17.5, room: { rt: 1.4, pre: .02, dark: 3800, seed: 3 } }); },
  single: () => { const s = [{ t: .01, h: .075, v: .34, r: .12, f: [108, 138, 82], amp: 1, breath: .6, grit: .48, open: .45 }]; return epic(phonate(s, { dur: 1.0, seed: 28 }), { hits: [s[0].t + s[0].h], thump: .34 }); },
  single2: () => { const s = [{ t: .01, h: .1, v: .42, r: .14, f: [86, 98, 64], amp: 1, breath: .7, grit: .7, open: .48, fry: .2 }]; return epic(phonate(s, { dur: 1.1, seed: 29 }), { hits: [s[0].t + s[0].h], thump: .34 }); },
  double: () => { const s = [{ t: .01, h: .07, v: .17, r: .07, f: [98, 116, 94], amp: .88, breath: .6, grit: .45, open: .47 }, { t: .36, h: .09, v: .5, r: .14, f: [108, 140, 78], amp: 1, breath: .62, grit: .5, open: .45 }]; return epic(phonate(s, { dur: 1.5, seed: 30 }), { hits: s.map((q) => q.t + q.h), thump: .3 }); },
  manic: () => { const s = [0, .25, .49, .72, .94, 1.15, 1.37].map((t, i) => ({ t: .02 + t, h: .065, v: i === 6 ? .5 : .13, r: i === 6 ? .16 : .05, f: [[92, 108, 90], [96, 114, 95], [100, 121, 100], [106, 129, 106], [111, 137, 112], [116, 146, 118], [124, 160, 84]][i], amp: .82 + .03 * i, breath: .62, grit: .5, open: .46, att: .022 })); return epic(phonate(s, { dur: 2.7, seed: 31 }), { hits: [s[6].t + s[6].h], thump: .3, wet: .32 }); },
};
export const HO_TONES = { triumphant: 'proud, default', triumphant2: 'prouder, rising', big: 'after THE BIG ONE', threatening: 'low, slow, close', breathless: 'end of a run', slowmo: 'hero shot', chuckle: 'pleased with himself', single: 'one', single2: 'one, low', double: 'two', manic: 'seven, accelerating' };
