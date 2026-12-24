// The score. Trailer-grade, completely sincere, and built only from public-domain carols: Shchedryk (Leontovych, 1916), Jingle Bells
// (Pierpont, 1857), God Rest Ye Merry Gentlemen, Deck the Halls, Veni Emmanuel, We Wish You a Merry Christmas. Everything rides one 12/8 gallop:
// a beat is a dotted quarter = 3 "trips", so the 3/4 carols (6 trips) and the swung 4/4 carols share the same drums.
import { SR, clamp, mtof, noiseBuffer, renderOne, pool, lanes, rngOf, VOWEL, boom, jingle } from './sfx.js';

const PC = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, Ab: 8, A: 9, Bb: 10, B: 11 }; const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const midi = (n) => { const m = /^([A-G][b#]?)(\d)$/.exec(n); return PC[m[1]] + 12 * (+m[2] + 1); }; export const noteName = (m) => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
const swing = (x) => { const i = Math.floor(x + 1e-6), f = x - i; return i + (f < .1 ? 0 : f < .3 ? 1 / 3 : f < .6 ? 2 / 3 : 5 / 6); };
// "D5:1.5 C5:.5" -> [{b, m, d}] in beats. trips = true: durations are trips (3/4 carols), else quarters with swung eighths
export const tune = (str, trips) => { let p = 0; const o = [], at = (x) => trips ? x / 3 : swing(x); for (const tok of str.trim().split(/\s+/)) { if (tok === '|') continue; const [n, d = 1] = tok.split(':'); if (n !== '-') o.push({ b: at(p), m: midi(n), d: at(p + +d) - at(p) }); p += +d; } o.len = at(p); return o; };
const chord = (s) => { const [c, b] = s.split('/'), m = /^([A-G][b#]?)(m?)(7?)$/.exec(c), r = PC[m[1]]; return { name: s, r, pcs: [r, (r + (m[2] ? 3 : 4)) % 12, (r + 7) % 12, ...(m[3] ? [(r + 10) % 12] : [])], bass: b ? PC[b] : r }; };
const chords = (str) => { const o = []; for (const tok of str.trim().split(/\s+/)) { const [c, d = 4] = tok.split(':'), h = chord(c); for (let i = 0; i < +d; i++) o.push({ ...h, first: i === 0, len: +d }); } return o; };
const rep = (s, n) => Array(n).fill(s).join(' ');

const T = {
  carolA: tune(rep('Bb4:2 A4 Bb4 G4:2', 16), true),
  carolB: tune(rep('D5:2 C5 D5 Bb4:2', 8) + ' G5:2 G5 G5 F5 Eb5 | D5:2 D5 D5 C5 Bb4 | C5:2 C5 C5 D5 C5 | G4:2 G4 G4 G4:2 | D4 E4 F#4 G4 A4 Bb4 | C5 D5 C5:2 Bb4:2 | D4 E4 F#4 G4 A4 Bb4 | C5 D5 C5:2 Bb4:2', true),
  godV: tune('G4 D5 D5 C5 | Bb4 A4 G4 F4 | G4 A4 Bb4 C5 | D5:3 G4 | G4 D5 D5 C5 | Bb4 A4 G4 F4 | G4 A4 Bb4 C5 | D5:3 D5'),
  godR: tune('Eb5 C5 D5 Eb5 | F5 G5 D5 C5 | Bb4 G4 A4 Bb4 | C5:2 Bb4 C5 | D5:2 Eb5 D5 | D5 C5 Bb4 A4 | G4:2 Bb4:.5 A4:.5 G4 | C5:2 Bb4 C5 | D5 Eb5 F5 G5 | D5 C5 Bb4 A4 | G4:4 | -:4'),
  jingMin: tune('Bb4 Bb4 Bb4:2 | Bb4 Bb4 Bb4:2 | Bb4 D5 G4:1.5 A4:.5 | Bb4:4 | C5 C5 C5:1.5 C5:.5 | C5 Bb4 Bb4 Bb4:.5 Bb4:.5 | Bb4 A4 A4 Bb4 | A4:2 D5:2'),
  jingMaj: tune('B4 B4 B4:2 | B4 B4 B4:2 | B4 D5 G4:1.5 A4:.5 | B4:4 | C5 C5 C5:1.5 C5:.5 | C5 B4 B4 B4:.5 B4:.5 | D5 D5 C5 A4 | G4:4'),
  deck: tune('D5:1.5 C5:.5 B4 A4 | G4 A4 B4 G4 | A4:.5 B4:.5 C5:.5 A4:.5 B4:1.5 A4:.5 | G4 F#4 G4:2 | A4:1.5 B4:.5 C5 A4 | B4:1.5 C5:.5 D5 A4 | B4:.5 C#5:.5 D5 E5:.5 F#5:.5 G5 | F#5 E5 D5:2 | D5:1.5 C5:.5 B4 A4 | G4 A4 B4 G4 | E5:.5 E5:.5 E5:.5 E5:.5 D5:1.5 C5:.5 | B4 A4 G4:2'),
  veni: tune('G4 Bb4 D5 D5 | C5 Eb5 D5:.5 C5:.5 Bb4 | C5 D5 Bb4 G4 | Bb4 C5 A4:.5 F4:.5 G4 | F5 F5 D5 D5 | C5 Eb5 D5:.5 C5:.5 Bb4 | C5 D5 Bb4 G4 | Bb4 C5 A4:.5 F4:.5 G4'),
  wish: tune('G4:2 G4 A4 G4 F#4 | E4:2 E4:2 E4:2 | A4:2 A4 B4 A4 G4 | F#4:2 D4:2 D4:2 | B4:2 B4 C5 B4 A4 | G4:2 E4:2 D4 D4 | E4:2 A4:2 F#4:2 | G4:4 D4:2 | G4:2 G4:2 G4:2 | F#4:4 F#4:2 | G4:2 F#4:2 E4:2 | D4:4 A4:2 | B4:2 A4:2 G4:2 | D5:2 D4:2 D4 D4 | E4:2 A4:2 F#4:2 | G4:6', true),
};
const FINALE = tune('B4:2 B4 C5 B4 A4 | G4:2 E4:2 D4 D4 | E4:2 A4:2 F#4:2', true), FINCH = chords('B7:2 Em:2 Am:1 D:1');
const CT = { // counter lines for low brass, written against the chords below
  carolA: tune('D4:2 G4:2 | F4:4 | G4:2 Eb4:2 | D4:4 | G4:2 Bb4:2 | D5:4 | C5:2 Bb4:2 | A4:4'), carolB: tune('Bb4:4 | G4:4 | Eb4:2 G4:2 | F4:4 | -:16') };
const bucket = (list, beats) => Array.from({ length: beats }, (_, b) => list.filter((n) => Math.floor(n.b + 1e-6) === b));
const sec = (id, bars, major, ch, o = {}) => { const s = { id, bars, major, beats: bars * 4, ch: chords(ch), tune: T[id], ...o }; if (s.ch.length !== s.beats) console.warn('[score] ' + id + ' chords ' + s.ch.length + ' != ' + s.beats); if (Math.abs(s.tune.len - s.beats) > .01) console.warn('[score] ' + id + ' tune ' + s.tune.len + ' != ' + s.beats); s.at = bucket(s.tune, s.beats); s.cat = CT[id] && bucket(CT[id], s.beats); return s; };
export const SECTIONS = [
  sec('carolA', 8, false, 'Gm Bb/F Eb Gm/D Gm Bb/F Cm D', { ost: true }),
  sec('carolB', 8, false, 'Gm Eb Cm Bb/F Cm:2 Gm:2 Cm:2 Gm/D:2 D:2 Gm:2 D:2 Gm:2', { ost: true }),
  sec('jingMin', 8, false, 'Gm Eb Gm:2 Eb:2 Eb Cm Gm Gm/D:1 D:3 D', { horn: true }),
  sec('jingMaj', 8, true, 'G Em G/D G7 C G D G', { horn: true }),
  sec('godV', 8, false, 'Gm Gm Eb D Gm Gm Eb D', { horn: true, pickup: 'G4' }),
  sec('godR', 12, false, 'Cm Bb Gm F Bb D Gm F Bb D Gm Gm', { horn: true }),
  sec('veni', 8, false, 'Gm Cm:2 Gm:2 F:2 Eb:2 Eb:2 Dm:1 Gm:1 Bb:2 Gm:2 Cm:2 Gm:2 F:2 Eb:2 Eb:2 Dm:1 Gm:1', { half: true }),
  sec('wish', 8, true, 'G:2 C:2 A:2 D:2 B7:2 Em:2 Am:1 D:1 G:2 G:2 D:2 A:2 D:2 G:2 G:2 Am:1 D:1 G:2', { horn: true, lift: 2, pickup: 'D4', big: true }),
  sec('deck', 12, true, 'G G D:2 G:2 G:1 D:1 G:2 D G:2 D:2 G:2 D:1 G:1 D:1 A:1 D:2 G G C:2 G:2 G:1 D:1 G:2', { horn: true, big: true }),
];
const byId = Object.fromEntries(SECTIONS.map((s, i) => [s.id, i]));

// ---------------------------------------------------------------- instruments: one-shots rendered once, repitched by two or three semitones at most
const step = (a, b, s) => { const o = []; for (let m = a; m <= b; m += s) o.push(m); return o; }; const saw = (k, m, o) => k.osc({ type: 'sawtooth', f: mtof(m), ...o });
export const INST = {
  glock: { roots: step(76, 111, 5), dur: 1.7, ch: 1, lvl: -17, fn: (k, m) => { const f = mtof(m); [[1, 1, 1.5], [2.756, .34, .5], [5.404, .13, .18], [2.01, .1, .8]].forEach(([r, v, d]) => k.osc({ f: f * r, a: .001, d, v: v * .5 })); k.noise({ a: .0006, d: .012, v: .12, f: 5200, q: 1 }); } },
  tub: { roots: step(55, 80, 5), dur: 3.4, ch: 2, lvl: -16, fn: (k, m) => { const f = mtof(m), L = k.pan(-.25), R = k.pan(.25); [[.5, .18, 3.2], [1, .85, 3], [1.5, .22, 1.6], [2, .55, 2.2], [2.74, .32, 1.3], [3.76, .2, .8], [5.12, .11, .5], [6.6, .06, .3]].forEach(([r, v, d], i) => k.osc({ f: f * r * (1 + i * .0004), a: .0015, d, v: v * .4, out: i % 2 ? R : L })); k.noise({ a: .001, d: .03, v: .2, f: 2400, q: 1.2 }); } },
  pizz: { roots: step(38, 78, 5), dur: .55, ch: 1, lvl: -16, fn: (k, m) => { const f = mtof(m), lp = k.bq('lowpass', 900, 1.4, k.bq('peaking', 420, 1.2, k.out, 5)); k.path(lp.frequency, 0, [[0, 2600], [.05, 1100], [.3, 380]]); k.osc({ type: 'sawtooth', f: f * 1.006, to: f, gt: .04, a: .002, d: .34, v: .4, out: lp }); k.osc({ type: 'triangle', f, a: .002, d: .4, v: .5, out: lp }); k.noise({ a: .001, d: .015, v: .25, f: 1500, q: 1 }); } },
  spic: { roots: step(43, 88, 5), n: 2, dur: .5, ch: 2, lvl: -16, fn: (k, m, v) => { const hp = k.bq('highpass', 130, .5, k.bq('highshelf', 2600, .7, k.out, 6)), b1 = k.bq('peaking', 480, 1.4, hp, 4), b2 = k.bq('peaking', 1250, 1.2, b1, 3), lp = k.bq('lowpass', 5200, .6, b2); k.path(lp.frequency, 0, [[0, 4200], [.03, 9500], [.3, 2600]]); [-13, -5, 0, 7, 14].forEach((d, i) => saw(k, m, { a: .007 + k.r() * .008, h: .03, d: .2, v: .17, det: d + v * 3, out: k.pan(i * .35 - .7, lp) })); k.noise({ kind: 'pink', a: .003, d: .06, v: .5, f: 3400, q: .7, out: lp }); } },
  bass: { roots: step(26, 46, 4), dur: .6, ch: 1, lvl: -13, fn: (k, m) => { const lp = k.bq('lowpass', 200, 2.4, k.drive(2.6)); k.path(lp.frequency, 0, [[0, 1900], [.06, 850], [.34, 190]]); saw(k, m, { a: .004, h: .05, d: .32, v: .34, det: -7, out: lp }); saw(k, m, { a: .004, h: .05, d: .32, v: .34, det: 7, out: lp }); k.osc({ type: 'square', f: mtof(m + 12), a: .003, d: .16, v: .14, out: lp }); k.osc({ f: mtof(m), a: .005, h: .06, d: .36, v: .42 }); } },
  horn: { roots: step(43, 83, 5), dur: 2.6, ch: 2, lvl: -14, fn: (k, m) => { const f = mtof(m), dr = k.drive(1.7, k.bq('peaking', 1500, .8, k.bq('highshelf', 2800, .7, k.out, 4), 4)), lp = k.bq('lowpass', 600, 1.1, dr), top = Math.min(7000, f * 11 + 900); k.path(lp.frequency, 0, [[0, 420], [.07, top], [.35, top * .62], [2.3, top * .5]]); [-9, -3, 4, 10].forEach((d, i) => k.osc({ type: 'sawtooth', path: [[0, f * .975], [.05, f], [2.5, f]], a: .028 + i * .006, h: 2, d: .5, v: .2, det: d, vib: [5.1 + i * .2, 11, .7], out: k.pan(i * .4 - .6, lp) })); k.noise({ kind: 'pink', a: .02, d: .08, v: .12, f: 1200, q: .8, out: lp }); } },
  braam: { roots: [27, 31, 35], dur: 3.8, ch: 2, lvl: -11, fn: (k, m) => { const g = k.gain(.9), f1 = k.bq('peaking', 560, .9, k.bq('highshelf', 1200, .7, g, 4), 9), dr = k.drive(4.5, f1), am = k.gain(.85, dr); k.lfo(am.gain, [[0, 34], [2.5, 24]], .15, 0, 3.8); [[0, -8], [0, 8], [.05, 0], [7, 5], [12, -11], [12, 9], [19, 3], [24, -6]].forEach(([s, d], i) => { const lp = k.bq('lowpass', 140, 1.6, k.pan((i % 2 ? 1 : -1) * Math.min(.9, i * .15), am)), f = mtof(m + s); k.path(lp.frequency, 0, [[0, 130], [.09, 2900], [.5, 1500], [3.2, 170]]); k.osc({ type: 'sawtooth', path: [[0, f * .94], [.08, f], [2.2, f], [3.7, f * .955]], a: .02, h: 1.3, d: 2, v: i < 3 ? .26 : .17, det: d, out: lp }); }); k.osc({ f: mtof(m), a: .01, h: 1.4, d: 2, v: .5 }); boom(k, { f0: 120, f1: mtof(m), gt: .2, d: .7, v: .45, click: .25, out: g }); } },
  choir: { roots: step(43, 83, 5), dur: 5.4, ch: 2, lvl: -18, sr: 32000, fn: (k, m) => { const f = mtof(m), hi = m > 60; [0, 1].forEach((side) => { const o = k.formants([[0, VOWEL.o], [.5, VOWEL.a], [4.5, VOWEL.a]], 0, 5.5, [1, .6, .42], k.pan(side ? .7 : -.7), hi ? 1.14 : .94); for (let i = 0; i < 4; i++) k.osc({ type: 'sawtooth', f, a: .3 + k.r() * .2, h: 4.1, d: .7, v: .16, det: k.rr(-16, 16), vib: [k.rr(4.6, 6.1), k.rr(9, 20), .9], out: o }); k.noise({ kind: 'pink', a: .5, h: 3.8, d: .7, v: .05, type: null, out: o }); }); k.osc({ f, a: .4, h: 4, d: .7, v: .12 }); } },
  jing: { roots: [0], n: 5, dur: .32, ch: 2, lvl: -22, fn: (k) => { jingle(k, { n: 14, spread: .03, v: .2, lo: 2700, hi: 7400, d: .15 }); jingle(k, { t: .02, n: 8, spread: .07, v: .08, lo: 3800, hi: 8800, d: .16 }); k.noise({ a: .001, d: .03, v: .12, type: 'highpass', f: 5200 }); } },
  lo: { roots: [0], n: 3, dur: 1.5, ch: 2, lvl: -11, fn: (k, m, v) => { boom(k, { f0: 165 - v * 9, f1: 52, gt: .13, d: .85, v: .95, click: .3, dirt: 2.4 }); [96, 148, 233, 318].forEach((f, i) => k.osc({ f: f * (1 + v * .03), to: f * .92, a: .002, d: .42 / (1 + i * .5), v: .3 / (1 + i * .4), out: k.pan(i * .4 - .6) })); k.noise({ kind: 'pink', a: .001, d: .07, v: .8, type: 'lowpass', f: 1500, out: k.drive(2) }); k.noise({ a: .001, d: .02, v: .3, f: 2600, q: 1 }); } },
  mid: { roots: [0], n: 3, dur: .8, ch: 2, lvl: -14, fn: (k, m, v) => { const p = k.pan(v * .4 - .4); boom(k, { f0: 280 + v * 34, f1: 118 + v * 10, gt: .08, d: .36, v: .8, click: .3, out: p }); k.osc({ f: 262 + v * 20, to: 240, a: .001, d: .2, v: .25, out: p }); k.noise({ kind: 'pink', a: .001, d: .05, v: .7, type: 'lowpass', f: 2600, out: p }); } },
  rim: { roots: [0], n: 2, dur: .25, ch: 2, lvl: -18, fn: (k, m, v) => { const p = k.pan(v ? .5 : -.5); k.noise({ a: .0008, d: .035, v: .8, f: 1900 + v * 500, q: 2.6, out: p }); k.osc({ type: 'triangle', f: 840 + v * 90, a: .001, d: .04, v: .4, out: p }); k.osc({ f: 410, a: .001, d: .06, v: .25, out: p }); } },
  snare: { roots: [0], n: 3, dur: .4, ch: 2, lvl: -16, fn: (k, m, v) => { k.osc({ f: 210, to: 165, a: .001, d: .1, v: .4 }); k.noise({ a: .001, d: .15 + v * .02, v: .5, type: 'highpass', f: 1500 }); k.noise({ kind: 'pink', a: .001, d: .1, v: .5, f: 900, q: .7 }); } },
  slam: { roots: [0], dur: 3.6, ch: 2, lvl: -9.5, fn: (k) => { boom(k, { f0: 190, f1: 38, gt: .3, d: 1.7, v: 1, click: .6, dirt: 3 }); boom(k, { t: .012, f0: 120, f1: 58, gt: .2, d: .8, v: .6, click: .2 }); k.noise({ a: .001, h: .02, d: .5, v: .6, type: 'lowpass', path: [[0, 7000], [.12, 1800], [.5, 300]], q: .5, out: k.drive(3) }); [233, 347, 521, 778, 1163].forEach((f, i) => k.osc({ type: 'triangle', f, a: .001, d: 1.6 / (1 + i * .5), v: .07, out: k.pan(i * .4 - .8) })); k.noise({ a: .002, d: 2.4, v: .12, type: 'highpass', f: 4200 }); } },
  crash: { roots: [0], n: 2, dur: 3, ch: 2, lvl: -18, fn: (k, m, v) => { k.noise({ a: .002, d: 2.6, v: .5, type: 'highpass', f: 3800 + v * 500, q: .5 }); k.noise({ a: .001, d: .5, v: .4, f: 6200, q: .6 }); for (let i = 0; i < 9; i++) k.osc({ type: 'square', f: k.rr(2100, 6800), a: .001, d: k.rr(.5, 1.7), v: .02, out: k.pan(k.rr(-.8, .8)) }); } },
  rev: { roots: [0], dur: 1.7, ch: 2, lvl: -19, fn: (k) => { const s = k.ac.createBufferSource(); s.buffer = noiseBuffer('white'); s.loop = true; const g = k.gain(0, k.out), f = k.bq('highpass', 3200, .6, g); s.connect(f); g.gain.setValueAtTime(.001, 0); g.gain.exponentialRampToValueAtTime(1, 1.56); g.gain.linearRampToValueAtTime(0, 1.6); s.start(0); s.stop(1.7); } },
  riser: { roots: [0], dur: 4.05, ch: 2, lvl: -14, fn: (k) => { const g = k.gain(0); g.gain.setValueAtTime(.02, 0); g.gain.exponentialRampToValueAtTime(1, 3.95); g.gain.linearRampToValueAtTime(0, 4.02); const am = k.gain(.7, g); k.lfo(am.gain, [[0, 4], [4, 22]], .3, 0, 4.05); const src = (kind, type, a, b, q, v) => { const s = k.ac.createBufferSource(); s.buffer = noiseBuffer(kind); s.loop = true; const f = k.bq(type, a, q, k.gain(v, am)); k.path(f.frequency, 0, [[0, a], [4, b]]); s.connect(f); s.start(0); s.stop(4.05); }; src('pink', 'bandpass', 260, 5200, 1.6, .9); src('white', 'highpass', 6500, 3000, .5, .1); [55, 55.1, 62, 67].forEach((m, i) => { const o = k.ac.createOscillator(); o.type = 'sawtooth'; k.path(o.frequency, 0, [[0, mtof(m)], [4, mtof(m + 12)]]); o.connect(k.bq('lowpass', 2400, .8, k.gain(.09, k.pan(i * .5 - .75, g)))); o.start(0); o.stop(4.05); }); } },
  tick: { roots: [0], n: 2, dur: .16, ch: 1, lvl: -25, fn: (k, m, v) => { k.noise({ a: .0006, d: .014, v: .6, f: v ? 2500 : 3300, q: 5 }); k.osc({ f: v ? 1700 : 2250, a: .0006, d: .03, v: .3 }); } },
  heart: { roots: [0], dur: .9, ch: 1, lvl: -10, fn: (k) => { boom(k, { f0: 95, f1: 46, gt: .1, d: .24, v: .9, click: 0, dirt: 2.6 }); boom(k, { t: .25, f0: 82, f1: 42, gt: .1, d: .3, v: .65, click: 0, dirt: 2.6 }); k.noise({ kind: 'pink', a: .004, d: .05, v: .3, type: 'lowpass', f: 420 }); k.noise({ kind: 'pink', t: .25, a: .004, d: .05, v: .2, type: 'lowpass', f: 420 }); } },
};
const ORDER = ['glock', 'pizz', 'tick', 'lo', 'mid', 'jing', 'tub', 'bass', 'spic', 'slam', 'rim', 'snare', 'heart', 'braam', 'horn', 'crash', 'rev', 'riser', 'choir'];
export class Instruments {
  constructor() { this.s = {}; this.ready = null; this.rr = 0; }
  load({ lite = false } = {}) {
    if (this.ready) return this.ready; const jobs = []; for (const name of ORDER) { const d = INST[name], roots = lite && d.roots.length > 4 ? d.roots.filter((_, i) => i % 2 === 0) : d.roots; roots.forEach((m, i) => { for (let v = 0; v < (lite ? Math.min(2, d.n || 1) : d.n || 1); v++) jobs.push(async () => { const buf = await renderOne({ dur: d.dur, ch: d.ch, lvl: d.lvl, sr: d.sr, fn: (k) => d.fn(k, m, v) }, 40 + i * 7 + v * 3 + name.length * 101); const l = this.s[name] ||= []; let e = l.find((x) => x.m === m); if (!e) l.push(e = { m, b: [] }); e.b.push(buf); }); }); }
    return this.ready = pool(jobs, lanes(lite)).then(() => this);
  }
  get(name, m) { const l = this.s[name]; if (!l || !l.length) return null; let e = l[0]; if (m != null && e.m) { for (const x of l) if (Math.abs(x.m - m) < Math.abs(e.m - m)) e = x; if (Math.abs(e.m - m) > 9) return null; } return { b: e.b[this.rr++ % e.b.length], rate: m != null && e.m ? 2 ** ((m - e.m) / 12) : 1 }; }
}

// ---------------------------------------------------------------- layers: [gain, reverb send, pan, level as a function of intensity]
const ramp = (a, b) => (x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const LAYERS = {
  glock: [.9, .34, .1, (i) => 1 - .3 * i], tub: [.55, .4, -.2, (i) => .9 - .2 * i], pizz: [.7, .2, 0, () => 1], bass: [.31, .02, 0, (i) => .55 + .45 * i], spic: [.45, .16, 0, ramp(.06, .42)], spicLead: [.66, .2, 0, ramp(.25, .55)],
  jing: [.55, .1, 0, (i) => .4 + .6 * ramp(0, .5)(i)], lo: [.3, .13, 0, (i) => .42 + .58 * ramp(.1, .55)(i)], mid: [.48, .16, 0, ramp(.26, .6)], rim: [.62, .14, 0, ramp(.5, .8)], snare: [.5, .15, 0, ramp(.55, .85)],
  horn: [.47, .22, 0, ramp(.34, .7)], braam: [.32, .2, 0, ramp(.2, .6)], choir: [.54, .38, 0, (i) => .15 + .85 * ramp(.18, .66)(i)], choirHi: [.66, .4, 0, ramp(.68, .95)], hit: [.4, .2, 0, (i) => .4 + .6 * i], fx: [.5, .2, 0, (i) => .4 + .6 * i], heart: [.62, .05, 0, () => 1], solo: [.8, .22, 0, () => 1],
};
class Group { // one running program (title, run, big, end) with its own faders, so programs can crossfade
  constructor(M, name) { this.M = M; this.name = name; const ac = M.ac; this.g = ac.createGain(); this.g.gain.value = name === 'title' ? 1.75 : 1; this.g.connect(M.out); this.s = ac.createGain(); this.s.connect(M.rev); this.l = {}; this.i = -1; }
  val(n, i) { const [v, , , f] = LAYERS[n]; return v * f(i) * (this.M.solo && !this.M.solo.includes(n) ? 0 : 1); }
  layer(n) { if (this.l[n]) return this.l[n]; const [, w, p] = LAYERS[n], ac = this.M.ac, g = ac.createGain(); g.gain.value = this.val(n, this.i < 0 ? this.M.I : this.i); let o = g; if (p) { o = ac.createStereoPanner(); o.pan.value = p; g.connect(o); } o.connect(this.g); const s = ac.createGain(); s.gain.value = w; g.connect(s); s.connect(this.s); return this.l[n] = g; }
  level(i, t, tc = .5) { if (Math.abs(i - this.i) < .004) return; this.i = i; for (const n in this.l) this.l[n].gain.setTargetAtTime(this.val(n, i), t, tc); }
  fade(t, d) { for (const n of [this.g, this.s]) { n.gain.cancelScheduledValues(t); n.gain.setTargetAtTime(0, t, d / 3); } this.end = t + d * 3; }
}
const DR = { // 12 trips a bar, [quiet, medium, all of it] x [odd bars, even bars]. X accent, x normal, o ghost
  lo: [['X.....o.....', 'X.....o..o..'], ['X..o..X..o.o', 'X..o.oX..x..'], ['X.xX..X.xX..', 'X..X..X.X.X.']], mid: [['............', '............'], ['..o..x..o..x', '..o..x..oxox'], ['.o.xo.xo.xox', '.xo.xo.x.x.x']],
  rim: [['............', '............'], ['...x.....x..', '...x.....x..'], ['..xx.x..xx.x', '.x..x..x.x.x']], snare: [['............', '............'], ['...X.....X..', '...X.....X.o'], ['o.oX.oo.oX.o', 'o.oX.oo.oXoo']],
}; const VEL = { X: 1, x: .68, o: .36 };

const SOON = .2; // seconds
export class Music {
  constructor(ac, { out, rev, lp, inst, solo, lite }) { Object.assign(this, { ac, out, rev, lp, inst, solo, lite }); this.I = .3; this.want = { intensity: .3 }; this.mode = null; this.groups = []; this.key = 0; this.bpm = 128; this.speed = 0; this.beat = 60 / 128; this.si = 0; this.b = 0; this.t = 0; this.rnd = rngOf(99); this.sim = null; this.log = null; this.n = 0; this.boost = 0; this.queue = false; this.last = 0; this.wait = []; }
  now() { return this.sim ?? this.ac.currentTime; }
  describe() { const s = SECTIONS[this.si]; return `${this.mode}${this.mode === 'run' ? ' · ' + s.id + ' bar ' + (1 + (this.b >> 2)) + '/' + s.bars : ''} · ${Math.round(this.bpm)} bpm · key +${this.key} · intensity ${this.I.toFixed(2)} · ${this.n} notes`; }
  scale() { return this.mode === 'run' && SECTIONS[this.si].major ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10]; }
  set({ intensity, mode }) { if (intensity != null) this.want.intensity = clamp(intensity, 0, 1); if (mode === 'slow') { this.slow(1); mode = 'run'; this.wasSlow = true; } else if (mode && this.wasSlow) { this.slow(0); this.wasSlow = false; } if (mode === 'big' && this.dropped) return; if (mode && mode !== 'big') this.dropped = false; if (mode && mode !== this.mode) this.enter(mode); }
  slow(a) { if (this.lp && a !== this._slow) { this._slow = a; this.lp.frequency.setTargetAtTime(20000 * (460 / 20000) ** (a ** .6), this.now(), a ? .09 : .16); } }
  enter(mode, at) {
    const t = this.now(), prev = this.mode; for (const g of this.groups) if (!g.end) g.fade(t, mode === 'big' ? .1 : prev === 'big' ? .15 : mode === 'end' ? .25 : 1.1); this.mode = mode; this.G = new Group(this, mode); this.groups.push(this.G); this.b = 0; this.queue = false; this.t = at ?? t + (mode === 'end' ? .32 : .06);
    if (mode === 'run') { if (prev !== 'big') { this.si = 0; this.key = 0; this.boost = 0; } else if (this.dropped) this.si = byId.wish; this.bpm = this.tempo(); } else this.bpm = { title: 100, big: 58, end: 126 }[mode]; if (mode === 'title') this.key = 0;
  }
  tempo() { return 128 + 40 * this.speed + (this.boost > 0 ? 4 : 0); }
  next() { if (this.mode === 'run') this.queue = true; } // new place: jump to the next carol at the next bar line
  drop() { this.dropped = true; this.boost = 1; this.key = this.key >= 4 ? this.key - 5 : this.key + 1; if (this.mode !== 'big') { for (const g of this.groups) if (!g.end) g.fade(this.now(), .1); this.mode = 'big'; } this.enter('run', this.now() + .75); } // THE BIG ONE went off: everything back in, a step higher
  nextBeat(t) { let x = this.t; while (x - this.beat > t) x -= this.beat; return x < t ? x + this.beat : x; }
  hit() { if (this.mode !== 'run' || !this.G) return; const t = this.now() + .03, tr = this.beat / 3, S = SECTIONS[this.si], c = S.ch[Math.min(this.b, S.beats - 1)], t0 = this.t - Math.floor((this.t - t) / tr) * tr; [0, 1, 2, 3, 4].forEach((i) => this.play('glock', 'glock', this.up(c.pcs[i % 3], 79) + 12 * Math.floor(i / 3), t0 + i * tr / 2, .5 - i * .05)); } // the score grins when you land one
  up(pc, lo) { const p = ((pc + this.key) % 12 + 12) % 12; let m = Math.floor(lo / 12) * 12 + p; while (m < lo) m += 12; while (m >= lo + 12) m -= 12; return m; } // pitch class -> the note inside [lo, lo + 12)
  // On a phone a beat is written half a second ahead and its notes wait here: forty at once cost a whole frame, so a few are handed over every time (pump), and whatever is due soon at once.
  play(layer, inst, m, t, v = 1, dur = 0, o) { if (v < .012) return; if (this.lite && t > this.now() + SOON) this.wait.push({ G: this.G, layer, inst, m, t, v, dur, o }); else this.note(this.G, layer, inst, m, t, v, dur, o); }
  hand(t) { // the notes that wait, the earliest first
    const W = this.wait; for (let n = 0; W.length; n++) { let k = 0; for (let i = 1; i < W.length; i++) if (W[i].t < W[k].t) k = i; if (n >= 4 && W[k].t > t + SOON) break; const w = W[k]; W[k] = W[W.length - 1]; W.pop(); if (!w.G.end || w.G.end > w.t) this.note(w.G, w.layer, w.inst, w.m, w.t, w.v, w.dur, w.o); }
  }
  note(G, layer, inst, m, t, v, dur, { rel = .12, atk = 0, off = 0, rate = 1, pan } = {}) {
    const h = this.inst.get(inst, m); if (!h) return; const L = G.layer(layer), ac = this.ac, s = ac.createBufferSource(), g = ac.createGain(); t = Math.max(t, this.now() + .002); s.buffer = h.b; s.playbackRate.value = h.rate * rate; const len = (h.b.duration - off) / (h.rate * rate);
    if (atk) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + atk); } else g.gain.setValueAtTime(v, t); let end = t + len; if (dur && dur < len) { const e = t + Math.max(atk, dur); g.gain.setValueAtTime(v, e); g.gain.setTargetAtTime(0, e, rel / 3); end = Math.min(end, e + rel * 2); }
    s.connect(g); if (pan && !this.lite) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(L); } else g.connect(L); s.start(t, off); s.stop(end); s.onended = () => g.disconnect(); this.n++; if (this.log) this.log.push({ t, end, layer, inst, m, v, dur, sec: this.mode === 'run' ? SECTIONS[this.si].id : this.mode, key: this.key });
  }
  pump(until = this.now() + (this.lite ? .52 : .32)) {
    const t = this.now(); if (!this.mode) return; const dt = clamp(t - this.last, 0, .25); this.last = t; if (this.t < t - .25) { const k = Math.ceil((t - this.t) / this.beat); this.t += k * this.beat; this.b += k; if (this.mode === 'run') this.b %= SECTIONS[this.si].beats; } // the tab stalled: stay on the grid
    this.I += (clamp(this.want.intensity + this.boost * .5, 0, 1) - this.I) * (1 - Math.exp(-dt / .7)); this.G.level(this.mode === 'run' ? this.I : this.mode === 'title' ? .3 : .8, t, .3); if (this.groups.length > 1) this.groups = this.groups.filter((g) => { if (g.end && g.end < t) { try { g.g.disconnect(); g.s.disconnect(); } catch { /* gone */ } return false; } return true; });
    let guard = 0; while (this.t < until && guard++ < 64) { this.beat = 60 / this.bpm; this[this.mode](this.t, this.beat, this.b); this.t += this.beat; this.b++; }
    if (this.wait.length) this.hand(t);
  }
  // ---------------------------------------------------------------- the run: nine carols, one gallop
  run(t, L, b) {
    let S = SECTIONS[this.si]; if (b >= S.beats || (this.queue && b % 4 === 0 && b >= 4)) { this.queue = false; const lap = this.si === SECTIONS.length - 1; this.si = (this.si + 1) % SECTIONS.length; S = SECTIONS[this.si]; this.b = b = 0; if (lap) this.key += 1; if (S.lift) this.key += S.lift; if (this.key > 6) this.key -= 7; }
    const bar = b >> 2, q = b & 3, tr = L / 3, I = this.I, c = S.ch[b], K = this.key, last = bar === S.bars - 1, r = this.rnd, lev = I < .33 ? 0 : I < .64 ? 1 : 2, half = S.half, lite = this.lite; if (q === 0) { this.bpm += clamp(this.tempo() - this.bpm, -2, 1.5); if (this.boost > 0) this.boost = Math.max(0, this.boost - .07); }
    if (b === 0) { this.play('hit', 'slam', null, t, .9); this.play('fx', 'crash', null, t, .8); }
    // engine room: synth bass and spiccato strings on the trips
    const bn = this.up(c.bass, 29); (half ? [1, 0, .4] : I < .22 ? [1, 0, .55] : [1, .5, .66]).forEach((v, i) => this.play('bass', 'bass', bn + (q === 3 && i === 2 && lev > 0 ? 12 : 0), t + i * tr, v * (q === 0 ? 1 : .86), tr * .92, { rel: .06 }));
    const s0 = this.up(c.pcs[0], 50), s1 = this.up(c.pcs[2], 55), s2 = this.up(c.pcs[1], 62), acc = lev === 2 && bar % 2 ? [[1, .5, .5], [1, .5, .5], [1, .5, 1], [.5, 1, .5]][q] : [1, .5, .64];
    if (!half) acc.forEach((v, i) => { this.play('spic', 'spic', i === 1 ? s1 : s0, t + i * tr + r() * .006, v * .8, 0, { pan: -.3 }); if (I > .3 && !lite) this.play('spic', 'spic', [s2, s0 + 12, s1 + 12][(i + q) % 3], t + i * tr + r() * .006, v * .62, 0, { pan: .35 }); }); else if (q % 2 === 0) [s0, s1, s2].forEach((m, i) => this.play('spic', 'spic', m, t, .5, 0, { pan: i * .4 - .4 }));
    (half ? [1, 0, .4] : [1, .42, .66]).forEach((v, i) => this.play('jing', 'jing', null, t + i * tr + r() * .005, v * (q % 2 ? .82 : 1) * (.9 + r() * .2), 0, { rate: .96 + r() * .08, pan: r() * .7 - .35 }));
    // war drums
    const fill = (bar % 4 === 3 || last) && q >= (last ? 1 : 2) && lev > 0 && !half; for (const d of ['lo', 'mid', 'rim', 'snare']) { if (half) { if (d === 'lo' && q % 2 === 0) this.play('lo', 'lo', null, t, q ? .5 : .9); continue; } const p = DR[d][lev][bar % 2]; for (let i = 0; i < 3; i++) { const v = VEL[p[q * 3 + i]]; if (v && !(fill && d !== 'lo')) this.play(d, d, null, t + i * tr + r() * .005, v * (.92 + r() * .12), 0, { rate: .985 + r() * .03 }); } }
    if (fill) for (let i = 0; i < 6; i++) { const u = (q - (last ? 1 : 2) + i / 6) / (last ? 3 : 2), v = .35 + .6 * u; if (i % 2 === 0 || lev === 2) { this.play('mid', 'mid', null, t + i * tr / 2, v, 0, { rate: 1.25 - .45 * u }); if (last) this.play('snare', 'snare', null, t + i * tr / 2, v * .8); } } if (half && last) for (let i = 0; i < 6; i++) this.play('snare', 'snare', null, t + i * tr / 2, .15 + .8 * (q + i / 6) / 4);
    // brass that rattles the cutlery
    if (q === 0 && bar % (lev === 2 ? 2 : 4) === 0) this.play('braam', 'braam', this.up(c.bass, 26), t, bar % 4 ? .7 : 1, L * (lev === 2 ? 5 : 7), { rel: .5 }); if (lev === 2 && q === 3 && bar % 4 === 3 && !half) this.play('braam', 'braam', this.up(c.bass, 26), t, .6, L * .8, { rel: .1 }); if (bar % 4 === 0 && q === 0 && bar && I > .4) this.play('fx', 'crash', null, t, .6);
    // choir holds the harmony
    if (c.first) { const d = Math.min(c.len, S.beats - b) * L; [this.up(c.pcs[0], 50), this.up(c.pcs[2], 55), this.up(c.pcs[1], 60), this.up(c.pcs[0], 64), ...(I > .5 && !lite ? [this.up(c.pcs[2], 69)] : [])].forEach((m, i) => this.play('choir', 'choir', m, t, .5 - i * .04, d * .97, { atk: half ? .25 : .1, rel: .45, off: .22 })); }
    // the carol
    for (const n of S.at[b]) {
      const m = n.m + K, at = t + (n.b - b) * L, dl = n.d * L, first = Math.abs(n.b % 2) < .01; this.play('glock', 'glock', m + 12, at, first ? .9 : .7, 0, { pan: first ? .2 : -.3 }); if (first || !S.ost) this.play('glock', 'glock', m + 24, at, .42); if (I < .55 && n.d >= .66 && (!S.ost || first)) this.play('tub', 'tub', m, at, S.ost ? .5 : .6, Math.max(dl, .9), { rel: .8 }); this.play('spicLead', 'spic', m, at, first ? .9 : .72); if ((S.big || lev === 2) && !lite) this.play('spicLead', 'spic', m + 12, at, .5);
      if (S.horn) { this.play('horn', 'horn', m, at, .85, dl * .9, { rel: .1 }); this.play('horn', 'horn', m - 12, at, .7, dl * .9, { rel: .1 }); if (S.big && !lite) this.play('horn', 'horn', this.up(c.pcs[1], m - 11), at, .4, dl * .88, { rel: .1 }); }
      if (half) { this.play('horn', 'horn', m - 12, at, .5, dl * .96, { rel: .2, atk: .05 }); this.play('choir', 'choir', m, at, .85, dl, { atk: .06, rel: .3, off: .3 }); } else if (n.d > .5) this.play('choirHi', 'choir', m, at, .8, dl * .95, { atk: .04, rel: .2, off: .35 });
    }
    if (S.cat) for (const n of S.cat[b]) for (const [o, v] of [[0, .8], [-12, .75]]) this.play('horn', 'horn', n.m + K + o, t + (n.b - b) * L, v, n.d * L * .95, { rel: .18, atk: .03 });
    // road signs into the next carol
    if (b === S.beats - 8) { const end = 8 * L; this.play('fx', 'riser', null, t + Math.max(0, end - 4), .4 + .5 * I, 0, { off: Math.max(0, 4 - end) }); } if (b === S.beats - 4) this.play('fx', 'rev', null, t + Math.max(0, 4 * L - 1.58), .8);
    if (last && q === 3) { const nx = SECTIONS[(this.si + 1) % SECTIONS.length]; if (nx.pickup) { const m = midi(nx.pickup) + K + (nx.lift || 0); this.play('glock', 'glock', m + 12, t, .8); this.play('horn', 'horn', m, t, .8, L * .85); } }
  }
  // ---------------------------------------------------------------- the title: tiptoeing across the roof
  title(t, L, b0) {
    const b = b0 % 64, i = b % 32, bar = b >> 2, q = b & 3, tr = L / 3, r = this.rnd, S = SECTIONS[0], c = S.ch[i]; this.play('fx', 'tick', null, t, q % 2 ? .7 : 1); this.play('fx', 'tick', null, t + 2 * tr, .35);
    if (i === 0) { this.play('tub', 'tub', 55, t, .9); this.play('braam', 'braam', 31, t, b ? .5 : .32, L * 7, { rel: 1 }); } if (q === 0) this.play('lo', 'lo', null, t, .4); else if (q === 2 && bar % 2) this.play('lo', 'lo', null, t + 2 * tr, .22);
    if (b0 >= 4) for (const n of S.at[i]) this.play('glock', 'glock', n.m + 12, t + (n.b - i) * L, (Math.abs(n.b % 2) < .01 ? .62 : .44) * (b0 < 8 ? .7 : 1), 0, { pan: Math.abs(n.b % 2) < .01 ? .25 : -.35 });
    if (b0 >= 8) { if (q % 2 === 0) this.play('pizz', 'pizz', this.up(c.bass, 38), t, .9); else { this.play('pizz', 'pizz', this.up(c.pcs[1], 50), t, .5, 0, { pan: -.5 }); this.play('pizz', 'pizz', this.up(c.pcs[2], 50), t + 2 * tr, .42, 0, { pan: .5 }); } }
    if (b0 >= 16 && c.first) [this.up(c.pcs[0], 50), this.up(c.pcs[2], 55), this.up(c.pcs[1], 58)].forEach((m) => this.play('choir', 'choir', m, t, .55, c.len * L, { atk: .7, rel: .9 })); if (bar >= 8) { const G = SECTIONS[byId.godV], gc = G.at[i]; for (const n of gc) this.play('pizz', 'pizz', n.m, t + (n.b - i) * L, .85); } if (q === 3 && bar % 4 === 3) this.play('jing', 'jing', null, t + 2 * tr, .5); if (r() < .04) this.play('jing', 'jing', null, t + tr, .3);
  }
  // ---------------------------------------------------------------- THE BIG ONE: time stops. Heartbeat, choir swell, no way back
  big(t, L, b) {
    const K = this.key, up = b >= 4 ? 1 : 0; this.bpm = Math.min(118, 58 + (b + 1) * 7); if (b === 0) { this.play('hit', 'slam', null, t, .7); this.play('fx', 'riser', null, t + .5, .8, 0, { rate: .82 }); } this.play('heart', 'heart', null, t, Math.min(1, .7 + b * .06));
    if (b % 4 === 0) [50, 57, 62, 66, 69, 74, 78, 81].slice(0, 5 + Math.min(3, b)).forEach((m, i) => this.play('choir', 'choir', m + K + up, t + i * .16, Math.min(1, .45 + b * .08 + i * .03), 4.6, { atk: 1.6, rel: .4 })); if (b >= 1) this.play('tub', 'tub', 62 + K + up, t, .5); if (b === 5) this.play('fx', 'riser', null, t, .9);
  }
  // ---------------------------------------------------------------- the end: total triumph, one wrong note held with total conviction, then the snow settles
  end(t, L, b) {
    const S = SECTIONS[byId.wish], tr = L / 3; if (b === 5) this.bpm = 112; if (b === 7) this.bpm = 118;
    if (b < 6) {
      const c = FINCH[b]; if (b === 0) { this.play('hit', 'slam', null, t, 1); this.play('fx', 'crash', null, t, 1); } for (const n of FINALE) if (Math.floor(n.b + 1e-6) === b) { const at = t + (n.b - b) * L, d = n.d * L * .9; this.play('horn', 'horn', n.m, at, 1, d); this.play('horn', 'horn', n.m - 12, at, .85, d); this.play('glock', 'glock', n.m + 12, at, .9); this.play('choirHi', 'choir', n.m + 12, at, .8, d, { atk: .04, off: .35 }); this.play('spicLead', 'spic', n.m, at, .9); }
      [0, 1, 2].forEach((i) => { this.play('bass', 'bass', this.up(c.bass - this.key, 29), t + i * tr, i ? .6 : 1, tr * .9); this.play('jing', 'jing', null, t + i * tr, .8); this.play('mid', 'mid', null, t + i * tr, .4 + b * .09); this.play('snare', 'snare', null, t + i * tr, .3 + b * .1); }); this.play('lo', 'lo', null, t, 1); if (c.first) [this.up(c.pcs[0] - this.key, 50), this.up(c.pcs[2] - this.key, 55), this.up(c.pcs[1] - this.key, 60)].forEach((m) => this.play('choir', 'choir', m, t, .6, c.len * L, { atk: .06, off: .3 }));
    } else if (b === 6) { // everybody lands on G. One trombone, in his heart, lands on A flat
      this.play('hit', 'slam', null, t, 1); this.play('fx', 'crash', null, t, 1); this.play('braam', 'braam', 31, t, 1, 2.4, { rel: .5 }); [43, 50, 55, 59, 62].forEach((m) => this.play('horn', 'horn', m, t, .7, 2.1, { rel: .25 })); [55, 59, 62, 67, 71].forEach((m) => this.play('choir', 'choir', m, t, .7, 2.2, { atk: .05, rel: .3, off: .3 })); this.play('solo', 'horn', 68, t + .03, 1.15, 2.3, { rel: .1 }); this.play('solo', 'horn', 80, t + .03, .7, 2.3, { rel: .1 });
    } else if (b === 12) { this.play('glock', 'glock', 91, t, .8); this.play('jing', 'jing', null, t, .5); this.key = 0; this.bpm = 92; } else if (b >= 16) {
      const i = (b - 16) % 32, c = S.ch[i]; for (const n of S.at[i]) this.play('glock', 'glock', n.m + 12, t + (n.b - i) * L, .55); if (c.first) [this.up(c.pcs[0], 50), this.up(c.pcs[2], 55), this.up(c.pcs[1], 60)].forEach((m) => this.play('choir', 'choir', m, t, .4, c.len * L, { atk: .5, rel: .8 })); this.play('pizz', 'pizz', this.up(c.bass, 38), t, .6); if (i % 2) this.play('pizz', 'pizz', this.up(c.pcs[2], 50), t + 2 * tr, .35); [0, 2].forEach((x) => this.play('jing', 'jing', null, t + x * tr, x ? .25 : .4));
    }
  }
}

// ---------------------------------------------------------------- offline render for tools/render-audio.mjs, through the real mixer
const SCRIPTS = {
  title: [44, [[0, { mode: 'title', intensity: .3 }]]], run: [60, [[0, { mode: 'run', intensity: .55, speed: .2 }]]], low: [32, [[0, { mode: 'run', intensity: .15, speed: 0 }]]], high: [150, [[0, { mode: 'run', intensity: .95, speed: .8 }]]], build: [64, [[0, { mode: 'run', intensity: .1, speed: 0 }], [16, { intensity: .4 }], [32, { intensity: .7, speed: .4 }], [48, { intensity: 1, speed: .9 }]]],
  big: [22, [[0, { mode: 'run', intensity: .6, speed: .3 }], [7, { mode: 'big' }], [11, { drop: true }]]], slow: [16, [[0, { mode: 'run', intensity: .7, speed: .3 }], [6, { mode: 'slow' }], [11, { mode: 'run' }]]], end: [26, [[0, { mode: 'run', intensity: .7, speed: .3 }], [5, { mode: 'end' }]]],
};
let shared = null;
export async function renderOffline(script, secs, { buildGraph, pack, solo }) {
  const [len, ev] = SCRIPTS[script], N = secs || len, ac = new OfflineAudioContext(2, Math.ceil(N * SR), SR), g = buildGraph(ac); shared ||= new Instruments(); await shared.load(); const M = new Music(ac, { out: g.musicIn, rev: g.musicRev, lp: g.musicLp, inst: shared, solo }); M.log = []; let i = 0;
  const tick = (t) => { M.sim = t; while (i < ev.length && ev[i][0] <= t) { const e = ev[i++][1]; if (e.speed != null) M.speed = e.speed; if (e.intensity != null && t === 0) M.I = e.intensity; if (e.drop) M.drop(); else M.set(e); } M.pump(t + .4); };
  const plan = (t) => { if (t < N) ac.suspend(t).then(() => { tick(t); plan(t + .1); ac.resume(); }); }; tick(0); plan(.1); const rendered = await ac.startRendering(); // scheduled in slices, exactly like the live game
  const log = M.log; let poly = 0; for (let t = 0; t < N; t += .25) poly = Math.max(poly, log.filter((n) => n.t <= t && n.end > t).length); const by = {}; for (const n of log) if (n.layer === 'glock') (by[n.sec + '+' + n.key] ||= []).push(noteName(n.m - 12)); return { ...pack(rendered), events: log.length, poly, notes: Object.entries(by).map(([k, v]) => k + ': ' + v.join(' ')).join('\n'), bpm: M.bpm };
}
