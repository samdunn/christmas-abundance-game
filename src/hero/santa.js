// SANTA. Model + skeleton come from tools/blender/santa.py (assets/santa.glb), everything that moves is done here.
//   createSanta(ctx) -> { group, handL, handR, head, play(name), update(dt, s), chest, face, busy(), action }
//   group origin = hips, faces -Z, +X is his right. s = { lean, pitch, speed01, brace, look:{yaw,pitch}, reins }   (reins = tension; exactly 0 = hands off, fists on hips)
//   s.ready = 'gift' | 'coal' | null (what the house in the ring wants), s.near 0..1 (how close it is), s.aim = where it is, as a yaw: he holds the next one cocked, coils tighter and tighter, and lets go on play('tossGift' | 'tossCoal', { yaw })
//   busyL, busyR 0..1: that hand has let go of the reins. muzzle(kind) = the thing in his hand
//   lean > 0 = turning / sliding to +X (he throws his weight that way). look.yaw > 0 = towards -X (same sign as rotation.y), look.pitch > 0 = up.
//   Every pose channel is a spring chasing a target, so actions overshoot, follow through and can interrupt each other freely.
import * as THREE from 'three';
import { lightShadow } from './sleigh-model.js';
import { santaId, santaOf, santaUrl } from './santas.js';

const URL_ = new URL('../../assets/santa.glb', import.meta.url).href;
const { sin, cos, min, max, abs, exp, PI, sqrt } = Math;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/* ---------------------------------------------------------------- channels */
let NC = 0; const C = {}; const FREQ = [], ZETA = [];
const chan = (n, k, f, z) => { C[n] = NC; NC += k; for (let i = 0; i < k; i++) { FREQ.push(f); ZETA.push(z); } };
chan('hp', 3, 3.2, .62); chan('hr', 3, 3, .65); chan('sr', 3, 3.4, .6); chan('cr', 3, 4.2, .55); chan('hd', 3, 4.6, .6);
chan('jaw', 1, 9, .7); chan('brL', 1, 7, .6); chan('brR', 1, 7, .6); chan('gl', 1, 7, .5); chan('be', 1, 3.6, .22); chan('aim', 1, 9, .9); chan('smirk', 1, 5, .8); chan('pr', 1, 5, .8);
for (const s of 'LR') { chan('sh' + s, 1, 5, .6); chan('p' + s, 3, 6.4, .62); chan('f' + s, 3, 7.5, .6); chan('n' + s, 3, 7.5, .65); chan('e' + s, 3, 5, .8); chan('c' + s, 5, 9, .7); chan('fo' + s, 1, 6, 1); chan('hs' + s, 1, 6, .5); }
const MIRROR = new Int16Array(NC), MSIGN = new Float32Array(NC);
for (let i = 0; i < NC; i++) { MIRROR[i] = i; MSIGN[i] = 1; }
for (const n of ['hr', 'sr', 'cr', 'hd']) { MSIGN[C[n] + 1] = -1; MSIGN[C[n] + 2] = -1; } MSIGN[C.hp] = -1;
for (const [a, b, k, v] of [['shL', 'shR', 1], ['pL', 'pR', 3, 1], ['fL', 'fR', 3, 1], ['nL', 'nR', 3, 1], ['eL', 'eR', 3, 1], ['cL', 'cR', 5], ['foL', 'foR', 1], ['hsL', 'hsR', 1], ['brL', 'brR', 1]])
  for (let i = 0; i < k; i++) { MIRROR[C[a] + i] = C[b] + i; MIRROR[C[b] + i] = C[a] + i; if (v && !i) MSIGN[C[a]] = MSIGN[C[b]] = -1; }

/* ---------------------------------------------------------------- actions: [time, {channel: value(s)}], missing channel = whatever the driving pose does */
const FIST = [1, 1, 1, .9, 0], OPEN = [0, .02, .06, 0, 1], RELAX = [.3, .4, .5, .3, .2], POINT = [0, 1, 1, .9, 0], THUMB = [1, 1, 1, -.35, 0], HOLD = [.55, .55, .55, .5, .3];
const DEF = {
  // the gift is already cocked over his shoulder (driving pose, s.ready): over the top with everything he has, then a hand back into the bag
  tossGift: { dur: .74, keys: [
    [.075, { pR: [.46, 1.40, -.22], fR: [0, .45, -.9], nR: [0, -1, -.35], eR: [1, .2, .1], cR: OPEN, foR: 1, hsR: 1.2, shR: .16, cr: [-.10, .20, -.10], sr: [-.10, .12, 0], hd: [.06, -.10, 0], hp: [0, .16, -.10], jaw: .8, brR: .8, aim: 1 }],
    [.17, { pR: [.22, .74, -.92], fR: [-.2, -.4, -1], nR: [-.2, -.95, .3], eR: [1, .2, -.1], cR: OPEN, foR: 1, hsR: 1, shR: .06, cr: [-.52, .74, -.18], sr: [-.32, .36, -.06], hd: [.26, -.34, 0], hp: [.03, .06, -.15], jaw: .9, aim: 1 }],
    [.33, { pR: [-.26, .26, -.66], fR: [-.7, -.7, -.5], nR: [-.4, -.4, .7], eR: [1, .2, -.2], cR: RELAX, foR: 1, hsR: .4, cr: [-.50, .84, -.16], sr: [-.28, .40, -.05], hd: [.24, -.42, 0], hp: [.04, 0, -.13], jaw: .3, aim: .8 }],
    [.52, { pR: [.52, .40, .50], fR: [-.1, -.3, 1], nR: [-.6, -.7, 0], eR: [1, .2, .5], cR: HOLD, foR: .8, cr: [.02, -.40, .04], sr: [.02, -.18, 0], hd: [.04, .10, 0], hp: [0, -.04, .03] }]] },
  // the coal is over his head: up on his toes, then straight down with his whole weight, and the sleigh takes the hit
  tossCoal: { dur: .72, keys: [
    [.055, { pL: [-.44, 1.52, .04], fL: [-.1, 1, .1], nL: [0, .1, -1], eL: [-1, .3, .2], cL: HOLD, foL: 1, shL: .18, cr: [.24, -.06, .08], sr: [.12, 0, 0], hd: [.10, 0, 0], hp: [0, .18, 0], aim: .6 }],
    [.15, { pL: [-1.0, .30, -.42], fL: [-.6, -.8, -.4], nL: [0, -.8, .6], eL: [-1, .5, .1], cL: OPEN, foL: 1, hsL: 1.3, shL: -.04, cr: [-.62, -.34, .10], sr: [-.44, -.16, .06], hd: [.46, .10, 0], hp: [-.03, -.18, -.12], jaw: .5, brL: -.6, brR: -.6, aim: .9 }],
    [.32, { pL: [-.98, .14, -.26], fL: [-.6, -.9, -.2], nL: [.1, -.4, 1], eL: [-1, .5, .1], cL: OPEN, foL: 1, hsL: .8, cr: [-.54, -.32, .08], sr: [-.38, -.14, .05], hd: [.44, .16, 0], hp: [-.03, -.12, -.10], jaw: .2, brL: -.4, brR: .5, aim: .8 }],
    [.52, { pL: [-.56, .36, .40], fL: [.1, -.3, 1], nL: [.6, -.7, 0], eL: [-1, .2, .5], cL: HOLD, foL: .8, cr: [0, .34, 0], sr: [0, .14, 0], hd: [.04, .10, 0] }]] },
  // a big medal: fist to the sky, twice
  fistPump: { dur: 1.05, keys: [
    [.11, { pR: [.50, .30, -.46], fR: [0, .8, -.5], nR: [-1, 0, 0], eR: [1, -.4, .4], cR: FIST, foR: 1, hsR: .5, cr: [-.24, -.24, .06], sr: [-.12, 0, 0], hd: [-.10, 0, 0], hp: [0, -.14, 0], brL: -.3, brR: -.3 }],
    [.25, { pR: [.46, 1.70, -.10], fR: [0, 1, 0], nR: [-1, 0, 0], eR: [1, -.3, .1], cR: FIST, foR: 1, hsR: 1.5, shR: .20, cr: [.26, .10, -.12], sr: [.10, .04, -.05], hd: [.34, 0, .05], hp: [0, .20, 0], jaw: 1, brL: 1, brR: 1 }],
    [.42, { pR: [.62, .98, -.24], fR: [0, 1, -.1], nR: [-1, 0, 0], eR: [1, -.7, .1], cR: FIST, foR: 1, hsR: 1, cr: [-.06, -.08, 0], hd: [.10, 0, 0], hp: [0, -.06, 0], jaw: .5, brL: 1, brR: 1 }],
    [.56, { pR: [.46, 1.70, -.10], fR: [0, 1, 0], nR: [-1, 0, 0], eR: [1, -.3, .1], cR: FIST, foR: 1, hsR: 1.5, shR: .20, cr: [.28, .10, -.12], sr: [.10, .04, -.05], hd: [.34, 0, -.05], hp: [0, .20, 0], jaw: 1, brL: 1, brR: 1 }],
    [.78, { pR: [.46, 1.62, -.10], fR: [0, 1, 0], nR: [-1, 0, 0], eR: [1, -.3, .1], cR: FIST, foR: 1, hsR: 1.3, shR: .16, cr: [.20, .08, -.10], hd: [.26, 0, 0], hp: [0, .10, 0], jaw: .7, brL: 1, brR: 1 }]] },
  grabBag: { dur: 1.0, keys: [
    [.12, { pL: [-.52, .52, .50], fL: [.1, .1, 1], nL: [.8, -.6, 0], eL: [-1, .3, .2], cL: OPEN, foL: .7, cr: [.05, .42, 0], sr: [0, .18, 0], hd: [0, .30, 0] }],
    [.24, { pL: [-.40, .46, .60], fL: [.3, .1, 1], nL: [.8, -.6, 0], eL: [-1, .3, .2], cL: HOLD, foL: .7, cr: [.05, .46, 0], sr: [0, .20, 0], hd: [0, .10, 0] }],
    [.82, { pL: [-.40, .46, .60], fL: [.3, .1, 1], nL: [.8, -.6, 0], eL: [-1, .3, .2], cL: FIST, foL: .7, cr: [.05, .40, 0], sr: [0, .16, 0], hd: [0, -.10, 0] }]] },
  thumbsUp: { dur: 1.15, keys: [
    [.10, { pL: [-.40, .44, -.34], fL: [.3, .3, -1], nL: [1, 0, 0], eL: [-1, -.4, .3], cL: FIST, foL: 1, cr: [-.06, -.14, 0] }],
    [.24, { pL: [-.86, .98, -.26], fL: [.35, .25, -.9], nL: [1, .1, .3], eL: [-.7, -.8, .1], cL: THUMB, foL: 1, hsL: 1.15, cr: [.12, .26, .06], shL: .07, hd: [.08, .42, .10], jaw: .25, brL: .8 }],
    [.90, { pL: [-.84, .94, -.26], fL: [.35, .2, -.9], nL: [1, .1, .3], eL: [-.7, -.8, .1], cL: THUMB, foL: 1, hsL: 1.15, cr: [.10, .22, .06], shL: .05, hd: [.06, .40, .12], jaw: .15, brL: .8 }]] },
  checkList: { dur: 1.7, keys: [
    [.10, { pL: [-.22, .30, -.40], fL: [.8, -.3, -.2], nL: [0, 0, 1], eL: [-1, -.2, .2], cL: HOLD, foL: 1, cr: [-.08, -.10, 0] }],
    [.26, { pL: [-.56, 1.02, -.42], fL: [.2, .9, -.3], nL: [.3, .2, 1], eL: [-1, -.3, .1], cL: HOLD, foL: 1, cr: [.08, .10, .04], hd: [.06, .34, 0], pR: [.10, .62, -.60] }],
    [.62, { pL: [-.52, 1.0, -.46], fL: [.2, .9, -.3], nL: [.3, .2, 1], eL: [-1, -.3, .1], cL: HOLD, foL: 1, hd: [.02, .40, .06], pR: [-.20, .92, -.60], fR: [-.7, .5, -.4], nR: [-.4, -.6, .4], eR: [1, -.2, 0], cR: POINT, foR: 1, cr: [.04, .20, 0] }],
    [.74, { pL: [-.52, 1.0, -.46], fL: [.2, .9, -.3], nL: [.3, .2, 1], eL: [-1, -.3, .1], cL: HOLD, foL: 1, hd: [-.06, .40, .06], pR: [-.24, .80, -.60], fR: [-.7, .3, -.4], nR: [-.4, -.6, .4], eR: [1, -.2, 0], cR: POINT, foR: 1, cr: [-.02, .20, 0] }],
    [.88, { pL: [-.54, 1.02, -.44], fL: [.2, .9, -.3], nL: [.3, .2, 1], eL: [-1, -.3, .1], cL: HOLD, foL: 1, hd: [.10, .36, .06], pR: [-.02, 1.08, -.56], fR: [-.4, .8, -.3], nR: [-.4, -.6, .4], eR: [1, -.2, 0], cR: POINT, foR: 1, cr: [.08, .14, 0], jaw: .3 }],
    [1.30, { pL: [-.54, 1.02, -.44], fL: [.2, .9, -.3], nL: [.3, .2, 1], eL: [-1, -.3, .1], cL: HOLD, foL: 1, hd: [.06, .30, .04], cr: [.06, .10, 0] }]] },
  shades: { dur: .85, keys: [
    [.14, { pR: [.34, .82, -.50], fR: [-.5, .8, -.3], nR: [0, .2, 1], eR: [1, .1, -.1], cR: POINT, foR: 1, hd: [-.16, .06, 0], cr: [-.06, .05, 0], gl: -.6 }],
    [.27, { pR: [.20, .90, -.50], fR: [-.72, .62, .25], nR: [.1, .3, 1], eR: [1, .2, -.1], cR: POINT, foR: 1, hd: [-.10, .02, .02], cr: [0, .05, 0], gl: -.6 }],
    [.40, { pR: [.20, .97, -.50], fR: [-.72, .62, .25], nR: [.1, .3, 1], eR: [1, .4, -.1], cR: POINT, foR: 1, hd: [.24, 0, .03], cr: [.10, .05, 0], gl: 1, brL: .7, brR: .9 }],
    [.60, { pR: [.50, .98, -.50], fR: [-.2, .9, -.3], nR: [-.2, .3, 1], eR: [1, 0, 0], cR: POINT, foR: 1, hd: [.20, 0, .03], cr: [.08, .02, 0], gl: 0, brR: .9 }]] },
  armsWide: { dur: 1.2, keys: [
    [.10, { pL: [-.16, .50, -.56], pR: [.16, .50, -.56], cL: FIST, cR: FIST, foL: 1, foR: 1, cr: [-.24, 0, 0], sr: [-.12, 0, 0], hd: [-.18, 0, 0], hp: [0, -.05, 0] }],
    [.27, { pL: [-1.0, 1.06, -.02], pR: [1.0, 1.06, -.02], fL: [-.8, .6, -.1], fR: [.8, .6, -.1], nL: [.3, .3, -1], nR: [-.3, .3, -1], eL: [-.5, -1, .3], eR: [.5, -1, .3], cL: OPEN, cR: OPEN, foL: 1, foR: 1, shL: .10, shR: .10, cr: [.26, 0, 0], sr: [.12, 0, 0], hd: [.26, 0, 0], hp: [0, .08, 0], jaw: 1, brL: 1, brR: 1 }],
    [.90, { pL: [-1.02, 1.0, 0], pR: [1.02, 1.0, 0], fL: [-.8, .6, -.1], fR: [.8, .6, -.1], nL: [.3, .3, -1], nR: [-.3, .3, -1], eL: [-.5, -1, .3], eR: [.5, -1, .3], cL: OPEN, cR: OPEN, foL: 1, foR: 1, shL: .08, shR: .08, cr: [.22, 0, 0], sr: [.10, 0, 0], hd: [.22, 0, 0], hp: [0, .06, 0], jaw: .8, brL: 1, brR: 1 }]] },
  laugh: { dur: 1.7, fx: 'laugh', keys: [
    [.12, { cr: [-.12, 0, 0], hd: [-.14, 0, 0], jaw: .2 }],
    [.28, { pL: [-.20, .30, -.48], fL: [.9, -.2, -.1], nL: [.1, 0, 1], eL: [-1, 0, .1], cL: RELAX, foL: 1, cr: [.20, 0, 0], sr: [.08, 0, 0], hd: [.30, .06, .04], jaw: 1, brL: 1, brR: 1 }],
    [1.35, { pL: [-.20, .30, -.48], fL: [.9, -.2, -.1], nL: [.1, 0, 1], eL: [-1, 0, .1], cL: RELAX, foL: 1, cr: [.16, 0, 0], sr: [.06, 0, 0], hd: [.24, -.06, -.04], jaw: .8, brL: 1, brR: 1 }]] },
  point: { dur: .8, keys: [
    [.09, { pR: [.40, .72, .02], fR: [-.2, .5, -.8], nR: [-1, 0, 0], eR: [1, 0, .5], cR: POINT, foR: 1, cr: [.14, -.30, 0], aim: .5 }],
    [.21, { pR: [.46, 1.08, -.66], fR: [0, .12, -1], nR: [-.3, -1, 0], eR: [1, -.3, 0], cR: POINT, foR: 1, hsR: 1, shR: .08, cr: [-.24, .22, 0], sr: [-.12, .1, 0], hp: [0, .04, -.06], hd: [.10, -.1, 0], jaw: .5, aim: 1 }],
    [.56, { pR: [.46, 1.06, -.64], fR: [0, .10, -1], nR: [-.3, -1, 0], eR: [1, -.3, 0], cR: POINT, foR: 1, hsR: 1, shR: .08, cr: [-.20, .18, 0], sr: [-.10, .1, 0], hp: [0, .03, -.05], hd: [.08, -.1, 0], jaw: .1, aim: 1 }]] },
  dustHands: { dur: 1.1, fx: 'dust', keys: [
    [.14, { pL: [.20, .92, -.54], pR: [.62, .92, -.34], fL: [.8, .55, 0], fR: [-.3, .95, -.1], nL: [.5, -.8, 0], nR: [-.95, -.2, 0], eL: [-1, .5, -.3], eR: [1, -.2, 0], cL: OPEN, cR: OPEN, foL: 1, foR: 1, hsL: .4, hsR: .4, shL: .06, hd: [.12, -.16, .06], cr: [.05, -.06, 0], brL: .5 }],
    [.86, { pL: [.20, .92, -.54], pR: [.62, .92, -.34], fL: [.8, .55, 0], fR: [-.3, .95, -.1], nL: [.5, -.8, 0], nR: [-.95, -.2, 0], eL: [-1, .5, -.3], eR: [1, -.2, 0], cL: OPEN, cR: OPEN, foL: 1, foR: 1, hsL: .4, hsR: .4, shL: .06, hd: [.18, .14, .06], cr: [.06, .05, 0], brL: .5 }]] },
  // he does not look back
  noLook: { dur: 3.6, keys: [
    [.16, { pL: [-.55, .62, -.40], pR: [.55, .62, -.40], cL: RELAX, cR: RELAX, foL: 1, foR: 1, cr: [.06, 0, 0] }],
    [.40, { pr: 1, pR: [-.075, .50, -.64], fR: [-1, -.02, .30], nR: [.2, 0, 1], eR: [1, -.45, .1], pL: [.085, .40, -.52], fL: [1, .30, .10], nL: [0, 0, 1], eL: [-1, -.45, .1], cL: RELAX, cR: [.35, .35, .4, .1, .1], foL: 1, foR: 1, shL: .02, shR: .02, cr: [.13, 0, 0], sr: [.05, 0, 0], hd: [.15, .10, .05], hp: [0, .05, 0], brL: .1, brR: .9, smirk: 1 }],
    [3.2, { pr: 1, pR: [-.075, .50, -.64], fR: [-1, -.02, .30], nR: [.2, 0, 1], eR: [1, -.45, .1], pL: [.085, .40, -.52], fL: [1, .30, .10], nL: [0, 0, 1], eL: [-1, -.45, .1], cL: RELAX, cR: [.35, .35, .4, .1, .1], foL: 1, foR: 1, shL: .02, shR: .02, cr: [.15, 0, 0], sr: [.05, 0, 0], hd: [.18, -.10, -.03], hp: [0, .05, 0], brL: .1, brR: 1, smirk: 1 }]] },
};
function compile(def, mir) {
  const n = def.keys.length, t = new Float32Array(n + 2), v = []; const blank = () => new Float32Array(NC).fill(NaN);
  t[0] = 0; v.push(blank()); def.keys.forEach(([tk, set], i) => { t[i + 1] = tk; const a = blank(); for (const k in set) { const s = set[k], o = C[k]; if (o === undefined) throw Error('santa: no channel ' + k); if (Array.isArray(s)) s.forEach((x, j) => a[o + j] = x); else a[o] = s; } v.push(a); });
  t[n + 1] = def.dur; v.push(blank());
  if (mir) for (let k = 0; k < v.length; k++) { const s = v[k], a = blank(); for (let i = 0; i < NC; i++) a[MIRROR[i]] = s[i] * MSIGN[i]; v[k] = a; }
  const oR = C.pR, oL = C.pL, has = (o) => v.some((a) => a[o] === a[o]); return { t, v, dur: def.dur, fx: def.fx || '', hands: (has(oR) ? 1 : 0) | (has(oL) ? 2 : 0) };
}

/* ---------------------------------------------------------------- materials */
function detailTextures() {   // tiling painted detail, R = height, GB = slope: brush strokes, fur strands, leather grain
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d', { willReadFrequently: true }); let seed = 5; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const wrap = (x, y, m, f) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { const X = x + ox, Y = y + oy; if (X > -m && X < S + m && Y > -m && Y < S + m) f(X, Y); } };
  const strokes = (n, len, wd, ang, jit, al) => { g.fillStyle = '#808080'; g.fillRect(0, 0, S, S); g.lineCap = 'round'; for (let i = 0; i < n; i++) { const x = r() * S, y = r() * S, a = ang + (r() - .5) * jit, l = len * (.4 + r()), v = r() > .5 ? 255 : 0, bow = (r() - .5) * 8; g.strokeStyle = `rgba(${v},${v},${v},${al * (.3 + r())})`; g.lineWidth = wd * (.4 + r()); wrap(x, y, 90, (X, Y) => { g.beginPath(); g.moveTo(X, Y); g.quadraticCurveTo(X + cos(a) * l * .5 + bow, Y + sin(a) * l * .5, X + cos(a) * l, Y + sin(a) * l); g.stroke(); }); } };
  const grain = () => { g.fillStyle = '#505050'; g.fillRect(0, 0, S, S); for (let i = 0; i < 1300; i++) { const x = r() * S, y = r() * S, q = 4 + r() * 6; wrap(x, y, 11, (X, Y) => { const h = g.createRadialGradient(X, Y, 0, X, Y, q); h.addColorStop(0, 'rgba(200,200,200,.5)'); h.addColorStop(1, 'rgba(70,70,70,0)'); g.fillStyle = h; g.fillRect(X - q, Y - q, 2 * q, 2 * q); }); } };
  const pack = (k) => { const d = g.getImageData(0, 0, S, S).data, h = new Float32Array(S * S), o = new Uint8Array(S * S * 4), at = (x, y) => h[((y + S) % S) * S + (x + S) % S]; for (let i = 0; i < S * S; i++) h[i] = d[i * 4] / 255;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4; o[i] = h[y * S + x] * 255; o[i + 1] = clamp(.5 + (at(x + 1, y) - at(x - 1, y)) * k, 0, 1) * 255; o[i + 2] = clamp(.5 + (at(x, y + 1) - at(x, y - 1)) * k, 0, 1) * 255; o[i + 3] = 255; }
    const t = new THREE.DataTexture(o, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; };
  strokes(520, 52, 15, .9, 1.5, .11); const A = pack(1.6); strokes(1100, 74, 5, PI / 2, .55, .16); const B = pack(1.2); grain(); const G = pack(1.2); g.fillStyle = '#383838'; g.fillRect(0, 0, S, S); g.globalCompositeOperation = 'lighten'; for (let i = 0; i < 64; i++) { const x = (i % 8 + .5 + (r() - .5) * .8) * S / 8, y = ((i >> 3) + .5 + (r() - .5) * .8) * S / 8, q = 21 + r() * 9; wrap(x, y, 32, (X, Y) => { const h = g.createRadialGradient(X - 3, Y - 4, 0, X, Y, q); h.addColorStop(0, '#fff'); h.addColorStop(.55, '#d0d0d0'); h.addColorStop(1, '#383838'); g.fillStyle = h; g.fillRect(X - q, Y - q, 2 * q, 2 * q); }); }   // shearling: round curls
  g.globalCompositeOperation = 'source-over'; return { velvet: A, skin: A, fur: B, gear: G, wool: pack(1.6) };
}
function envTexture(renderer) {   // what brass and mirrored lenses see: night sky, moon, a warm street
  const s = new THREE.Scene(), sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 d; void main(){ vec3 n = normalize(d); float h = n.y; vec3 c = mix(vec3(.10,.17,.42), vec3(.015,.03,.10), smoothstep(0.,.7,h)); c = mix(c, vec3(.42,.52,.80), smoothstep(-.02,-.35,h));
      c += vec3(1.7,.80,.22)*exp(-pow((h+.02)*11.,2.))*(.25+.75*smoothstep(-.2,.9,-n.z)); c += vec3(1.1,.55,.25)*smoothstep(.55,.62,abs(fract(atan(n.x,-n.z)*2.4)-.5)*2.)*smoothstep(.22,.05,h)*smoothstep(-.05,.02,h)*step(n.z,.3); c += vec3(9.,10.,12.)*smoothstep(.965,.985,dot(n,normalize(vec3(-.55,.72,.42)))); c += vec3(3.2,2.3,1.5)*smoothstep(.90,.97,dot(n,normalize(vec3(.75,.35,-.55)))); c += vec3(1.6,.9,.4)*smoothstep(.93,.98,dot(n,normalize(vec3(-.8,.1,-.6)))); gl_FragColor = vec4(c,1.); }` }));
  s.add(sky); const p = new THREE.PMREMGenerator(renderer), rt = p.fromScene(s, .012, .1, 30); p.dispose(); sky.geometry.dispose(); sky.material.dispose(); return rt.texture;
}
export const U = { uTime: { value: 0 }, uFlut: { value: .01 }, uFill: { value: .10 }, uRim: { value: new THREE.Color(.30, .42, .95) }, uKey: { value: new THREE.Color(.36, .32, .31) }, uBack: { value: new THREE.Color(.10, .16, .40) }, uMoon: { value: new THREE.Color(.62, 1.02, 2.0) }, uMoonK: { value: .9 } };
const KEY0 = new THREE.Color(.36, .32, .31), KEY1 = new THREE.Color(.74, .60, .47), BACK0 = new THREE.Color(.10, .16, .40), BACK1 = new THREE.Color(2.1, .95, .26);   // driving light / hero-shot light
const KINDS = ['velvet', 'fur', 'skin', 'gear', 'wool'];
function makeMat(name, det, env) {
  const lite = name === 'lite', num = (x) => typeof x === 'string' ? x : x.toFixed(2);
  const K = { velvet: { sc: 3.2, col: .34, bump: .40, rim: .9, fill: 1.2 }, fur: { sc: 4.2, col: .24, bump: .55, rim: .55, fill: 1.6 }, skin: { sc: 4, col: .16, bump: .10, rim: .5, fill: 1.2 }, gear: { sc: 7, col: .25, bump: .45, rim: .3, fill: 1.0 }, wool: { sc: 5.2, col: .30, bump: .85, rim: .5, fill: 1.5 }, lite: { sc: 1, col: 0, bump: 0, rim: 'RIM[int(vKind + .5)]', fill: 'FILL[int(vKind + .5)]' } }[name];
  const m = new THREE.MeshStandardMaterial({ name: 'santa_' + name, vertexColors: true, roughness: .8, metalness: 0 }); if (name === 'gear' || lite) { m.envMap = env; m.envMapIntensity = 1.15; }
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, { uDet: { value: det } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 _pbr; varying vec4 vPbr; varying vec3 vRest; varying vec3 vRestN; varying vec3 vRx; varying vec3 vRy; varying vec3 vRz; uniform float uTime; uniform float uFlut;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vPbr = _pbr; vRest = position; vRestN = normal; { mat3 rv = normalMatrix; 
#ifdef USE_SKINNING
 rv = normalMatrix * mat3(skinMatrix);
#endif
 vRx = rv[0]; vRy = rv[1]; vRz = rv[2]; }
      { float fl = _pbr.a * uFlut${name === 'gear' ? ' * 0.' : lite ? ' * step(.5, abs(aKind - 3.))' : ''}, ph = dot(position, vec3(9., 3., 7.)); transformed += fl * vec3(sin(uTime*10.7 + ph + position.y*21.), .55*sin(uTime*13.1 + ph*1.3 + position.y*17.), .7*sin(uTime*8.3 - ph + position.y*24.)); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vPbr; varying vec3 vRest; varying vec3 vRestN; varying vec3 vRx; varying vec3 vRy; varying vec3 vRz; uniform sampler2D uDet; uniform float uFill; uniform vec3 uRim, uKey, uBack, uMoon; uniform float uMoonK; float sDet; vec3 sGrad;
      void triDet(){ vec3 n = normalize(vRestN), w = pow(abs(n), vec3(4.)); w /= w.x + w.y + w.z; vec3 q = vRest * ${K.sc.toFixed(1)}; vec3 a = texture2D(uDet, q.zy).rgb, b = texture2D(uDet, q.xz).rgb, c = texture2D(uDet, q.xy + .37).rgb;
        sDet = a.r*w.x + b.r*w.y + c.r*w.z; a -= .5; b -= .5; c -= .5; sGrad = vec3(0., a.b, a.g)*w.x + vec3(b.g, 0., b.b)*w.y + vec3(c.g, c.b, 0.)*w.z; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n triDet(); diffuseColor.rgb *= 1. + (sDet - .5) * ${(K.col * 2).toFixed(2)} * (1. - vPbr.g) * smoothstep(.13, .3, vPbr.r);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vPbr.r + (sDet - .5) * .25 * step(.15, vPbr.r), .04, 1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPbr.g;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n normal = normalize(normal - (vRx*sGrad.x + vRy*sGrad.y + vRz*sGrad.z) * ${(K.bump * 2).toFixed(2)} * (1. - vPbr.g) * smoothstep(.13, .3, vPbr.r));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uFill * ${num(K.fill)};${name === 'skin' ? ' totalEmissiveRadiance += diffuseColor.rgb * vec3(.10,.022,.012);' : name === 'gear' || lite ? ` totalEmissiveRadiance += diffuseColor.rgb * vPbr.a * 2.6${lite ? ' * step(abs(vKind - 3.), .5)' : ''};` /* gear does not blow in the wind: there the fourth number is how much it glows */ : ''}`)
      .replace('#include <opaque_fragment>', `{ vec3 V_ = normalize(vViewPosition); float fr = pow(1. - saturate(dot(normal, V_)), 2.6), nm = 1. - metalnessFactor; vec3 alb = diffuseColor.rgb;
        float k = saturate(dot(normal, vec3(-.42, .56, .71)) * .72 + .28); outgoingLight += alb * nm * uKey * k * k;   // his own soft key, always from the camera's upper left
        float b1 = smoothstep(.15, 1., dot(normal, vec3(.80, .42, -.43))) + .8 * smoothstep(.2, 1., dot(normal, vec3(-.86, .30, -.41))); outgoingLight += (alb * .8 + .10) * uBack * b1 * (.35 + .65 * vPbr.b);
        outgoingLight += fr * vPbr.b * ${num(K.rim)} * uRim * (alb * .85 + .12) * (.55 + .45 * normal.y);
        float ed = smoothstep(.34, .86, 1. - saturate(dot(normal, V_))), mo = smoothstep(.0, .75, dot(normal, vec3(-.46, .84, -.29))); float lm = dot(alb, vec3(.3, .55, .15)); outgoingLight = mix(outgoingLight, uMoon * (.34 + .66 * sqrt(max(0., lm))), ed * mo * uMoonK * (.35 + .65 * nm) * smoothstep(.02, .10, vPbr.b)); }   // the moon behind him, upper left: a cold edge that no warm burst can swallow\n#include <opaque_fragment>`);
  };
  if (lite) { const full = m.onBeforeCompile; m.onBeforeCompile = (sh) => { full(sh); const cut = (k, a, b) => { if (a instanceof RegExp ? !a.test(sh[k]) : !sh[k].includes(a)) console.warn('santa: lite shader', String(a).slice(0, 60)); sh[k] = sh[k].replace(a, b); }, F = 'fragmentShader', X = 'vertexShader';
    cut(X, 'attribute vec4 _pbr;', 'attribute vec4 _pbr; attribute float aKind; varying float vKind;'); cut(X, 'vPbr = _pbr;', 'vPbr = _pbr; vKind = aKind;'); cut(F, 'varying vec4 vPbr;', 'varying vec4 vPbr; varying float vKind; const float RIM[5] = float[5](.9, .55, .5, .3, .5); const float FILL[5] = float[5](1.2, 1.6, 1.2, 1., 1.5);');
    cut(F, /void triDet\(\)\{[\s\S]*?\*w\.z; \}/, 'void triDet(){ sDet = .5; sGrad = vec3(0.); }'); cut(F, /\n normal = normalize\(normal - \(vRx[^\n]*/, ''); cut(F, '#include <envmap_physical_pars_fragment>', THREE.ShaderChunk.envmap_physical_pars_fragment.replaceAll('* envMapIntensity', '* envMapIntensity * (abs(vKind - 3.) < .5 ? 1. : .3)')); }; }
  m.customProgramCacheKey = () => 'santa-' + name; return m;
}

/* ---------------------------------------------------------------- spring chain (hat, beard): simulated relative to him, in world axes */
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
class Chain {
  constructor(bones, rest, headRest, o) {   // rest: node positions in rest model space, one more node than bones
    this.b = bones; this.n = rest.length; this.o = o; this.rest = rest.map((p) => p.clone().sub(headRest)); this.p = rest.map(() => new THREE.Vector3()); this.pp = rest.map(() => new THREE.Vector3()); this.q = bones.map(() => new THREE.Quaternion());
    this.len = rest.map((p, i) => i ? p.distanceTo(rest[i - 1]) : 0); this.dir = bones.map((_, i) => rest[i + 1].clone().sub(rest[i]).normalize()); this.init = false; this.ph = o.ph || 0;
  }
  // hp/hq: head position and rotation in the simulation frame; w: wind velocity; acc: inertial push
  step(dt, hp, hq, w, acc, t, coll) {
    const o = this.o, n = this.n;
    for (let i = 0; i < n; i++) {
      _a.copy(this.rest[i]).applyQuaternion(hq).add(hp); const p = this.p[i], pp = this.pp[i];
      if (i === 0 || !this.init) { p.copy(_a); pp.copy(_a); continue; }
      const f = i / (n - 1), damp = exp(-o.damp * dt); _b.copy(p).sub(pp).multiplyScalar(damp); pp.copy(p);
      const k = o.k * (1 - f * o.soft), gust = 1 + .35 * sin(t * 2.3 + this.ph) + .22 * sin(t * 5.1 + this.ph * 2.1), W = o.wind * (.35 + .65 * f);
      _c.copy(_a).sub(p).multiplyScalar(k); _c.y -= 9.8 * o.g * f; _c.addScaledVector(w, W * gust); _c.addScaledVector(acc, o.inert * f);
      const wl = w.length() * W; _c.x += wl * o.turb * (sin(t * 6.7 + this.ph + f * -3.5) + .6 * sin(t * 11.3 + this.ph * 1.7 - f * 5)); _c.y += wl * o.turb * .8 * (sin(t * 7.9 + this.ph * 1.3 - f * 4) + .5 * sin(t * 13.7 - f * 5));
      p.add(_b).addScaledVector(_c, dt * dt); const far = o.max * f, dv = _d.copy(p).sub(_a), dl = dv.length(); if (dl > far) p.copy(_a).addScaledVector(dv, far / dl);
    }
    this.init = true;
    for (let it = 0; it < 2; it++) for (let i = 1; i < n; i++) { const p = this.p[i]; if (coll) coll(p, o.r || .03); _b.copy(p).sub(this.p[i - 1]); const l = _b.length() || 1e-5; p.copy(this.p[i - 1]).addScaledVector(_b, this.len[i] / l); }
  }
  pose(hq) {   // bone rotations from node directions
    _q.copy(hq); for (let i = 0; i < this.b.length; i++) { _a.copy(this.dir[i]).applyQuaternion(_q); _b.copy(this.p[i + 1]).sub(this.p[i]).normalize(); _q2.setFromUnitVectors(_a, _b).multiply(_q); this.b[i].quaternion.copy(_q).invert().multiply(_q2); _q.copy(_q2); }
  }
}

/* ---------------------------------------------------------------- the long list */
function makeList() {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 1024; const g = cv.getContext('2d'); const gr = g.createLinearGradient(0, 0, 256, 0); gr.addColorStop(0, '#e9d6ab'); gr.addColorStop(.5, '#fff4d8'); gr.addColorStop(1, '#e4cd9c'); g.fillStyle = gr; g.fillRect(0, 0, 256, 1024);
  g.fillStyle = '#a81c22'; g.font = 'bold 40px Georgia'; g.textAlign = 'center'; g.fillText('THE LIST', 128, 56); g.fillRect(28, 72, 200, 4); g.lineCap = 'round';
  for (let i = 0; i < 17; i++) { const y = 120 + i * 52; g.lineWidth = 5; g.strokeStyle = '#4a3522'; g.strokeRect(24, y - 20, 26, 26); g.globalAlpha = .75; g.lineWidth = 9; g.beginPath(); g.moveTo(66, y - 6); for (let x = 66; x < 120 + ((i * 53) % 100); x += 9) g.lineTo(x, y - 6 + sin(x * .9 + i) * 5); g.stroke(); g.globalAlpha = 1; if (i % 3 !== 1) { g.strokeStyle = i % 4 === 2 ? '#c21f28' : '#1f7a4a'; g.lineWidth = 8; g.beginPath(); if (i % 4 === 2) { g.moveTo(24, y - 20); g.lineTo(52, y + 8); g.moveTo(52, y - 20); g.lineTo(24, y + 8); } else { g.moveTo(24, y - 8); g.lineTo(35, y + 5); g.lineTo(58, y - 26); } g.stroke(); } }
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; const geo = new THREE.PlaneGeometry(.40, 1.9, 2, 30); geo.translate(0, -.95, 0);
  const mat = new THREE.MeshStandardMaterial({ map: tx, side: THREE.DoubleSide, roughness: .9, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: .16 }), un = { uTime: U.uTime, uRoll: { value: 0 }, uWind: { value: 0 } };
  const chunk = `float al = clamp(-position.y / 1.9, 0., 1.), L = al * 1.9 * uRoll, bnd = (.25 + 1.15 * uWind) * smoothstep(0., .55, al * uRoll); float wv = sin(L * 9. - uTime * 15.) * .055 * smoothstep(0., .5, L) * (.4 + uWind);`;
  mat.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, un); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime, uRoll, uWind;').replace('#include <begin_vertex>', chunk + ` vec3 transformed = vec3(position.x + .04 * sin(L * 4. - uTime * 6.) * uWind, -sin(1.5708 - bnd * .95) * L + wv, sin(bnd * .95) * L + wv * .6);`); };
  const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.visible = false; m.castShadow = true; m.userData.u = un; return m;
}

// the space helmet: nearly nothing in the middle, bright at the rim, with the sky in it
function makeGlass(env) {
  const m = new THREE.MeshStandardMaterial({ name: 'santa_glass', color: 0xdcebff, roughness: .05, metalness: 0, transparent: true, depthWrite: false, envMap: env, envMapIntensity: 2.4 });
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `{ float fr = pow(1. - saturate(abs(dot(normal, normalize(vViewPosition)))), 2.4); vec3 spec = reflectedLight.directSpecular + reflectedLight.indirectSpecular; float s = max(spec.r, max(spec.g, spec.b)); outgoingLight = spec + vec3(.62, .82, 1.) * fr * .8; diffuseColor.a = saturate(.03 + fr * .62 + s * .9); }\n#include <opaque_fragment>`); }; return m;
}

/* ================================================================ */
let envT = null, detT = null; // painted once, shared by every Santa
// id: one of santas.js. strict: no falling back to the classic one when his file does not come
export async function createSanta(ctx, id = santaId(ctx), strict = false) { id = santaOf(id).id;
  const Q = clamp(ctx.quality ?? 2, 0, 2) | 0; let gltf, url = ctx.debug?.santaUrl || santaUrl(id, Q); try { gltf = await ctx.assets.load(url); } catch (e) { ctx.assets.drop(url); if (strict) throw e; console.warn('santa: full model', e); id = 'classic'; gltf = await ctx.assets.load(url = URL_); }   // thinned copies: tools/hero-lod.mjs
  const group = new THREE.Group(); group.name = 'santa'; const root = gltf.scene; group.add(root);
  let env = null; try { env = envT ||= envTexture(ctx.renderer); } catch (e) { console.warn('santa env', e); }
  const B = {}, meshes = []; root.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); else if (o.isBone) B[o.name] = o; });
  const lead = meshes.find((m) => m.userData.light), kind = (m) => m.name.replace('santa_', ''); for (const m of meshes) { m.castShadow = !lead; m.receiveShadow = Q > 0; m.frustumCulled = false; }
  if (Q || !lead) { const det = detT ||= detailTextures(); for (const m of meshes) { const mn = kind(m); m.material = mn === 'glass' ? makeGlass(env) : makeMat(mn, det[mn], env); if (lead && m !== lead) m.geometry.setDrawRange(0, m.userData.main); } if (lead) lightShadow(lead, lead.userData.main, lead.userData.light); }   // one light list draws the shadow of all the parts
  else {                                                           // phones: all the cloths in one draw, every point knows which one it is
    const g = lead.geometry, ix = [], k = new Float32Array(g.attributes.position.count); for (const m of meshes) { if (kind(m) === 'glass') continue; const a = m.geometry.index.array, w = KINDS.indexOf(kind(m)); for (let i = 0; i < m.userData.main; i++) { ix.push(a[i]); k[a[i]] = w; } } const main = ix.length, a = g.index.array; for (let i = lead.userData.main; i < a.length; i++) ix.push(a[i]);
    g.setIndex(new THREE.BufferAttribute(Uint16Array.from(ix), 1)); g.setAttribute('aKind', new THREE.BufferAttribute(k, 1)); for (const m of meshes) if (kind(m) === 'glass') { m.material = makeGlass(env); m.geometry.setDrawRange(0, m.userData.main); } else if (m !== lead) m.removeFromParent(); const glass = meshes.filter((m) => kind(m) === 'glass'); meshes.length = 0; meshes.push(lead, ...glass); lead.material = makeMat('lite', null, env); lightShadow(lead, main, lead.userData.light);
  }
  root.updateMatrixWorld(true); const R = {}, L0 = {}; for (const n in B) { R[n] = B[n].getWorldPosition(new THREE.Vector3()); root.worldToLocal(R[n]); L0[n] = B[n].position.clone(); }
  const grip = (n, x) => { const o = new THREE.Object3D(); o.name = 'grip' + n; o.position.set(x, -.048, 0); B['hand' + n].add(o); return o; }; const handL = grip('L', -.115), handR = grip('R', .115);
  const list = makeList(); group.add(list);

  const ACT = {}, ACTM = {}; for (const k in DEF) { ACT[k] = compile(DEF[k], false); ACTM[k] = compile(DEF[k], true); }
  const base = new Float32Array(NC), tgt = new Float32Array(NC), cur = new Float32Array(NC), vel = new Float32Array(NC);
  const UAL = R.armFR.distanceTo(R.armUR), FAL = R.handR.distanceTo(R.armFR);

  const hatNodes = ['hat1', 'hat2', 'hat3', 'hat4', 'pom'].map((n) => R[n].clone()); hatNodes.push(R.pom.clone().add(new THREE.Vector3(0, -.02, .10)));
  const chains = [new Chain(['hat1', 'hat2', 'hat3', 'hat4', 'pom'].map((n) => B[n]), hatNodes, R.head, { k: 74, soft: .92, damp: 2.4, wind: 2.0, g: 1.5, inert: 1.5, turb: .42, r: .06, ph: 1, max: 1.0 })], hatC = chains[0];
  for (let c = 0; c < 5; c++) { const side = abs(c - 2) / 2; chains.push(new Chain([0, 1, 2].map((k) => B['beard' + c + k]), [0, 1, 2, 3].map((k) => R['beard' + c + k].clone()), R.head, { k: 125 - 55 * side, soft: .80, damp: 5, wind: 1.8 + 1.1 * side, g: .4, inert: 1.1, turb: .16 + .08 * side, r: .045, ph: c * 1.7, max: .17 + .16 * side, side: (c - 2) / 2 })); }

  let act = null, actT = 0, actName = '', hardT = 0, listOn = 0, t = 0, bph = 0, init = false, grab = 0, grabSide = 1, laughA = 0, nudge = 0, rdG = 0, rdC = 0, coil = 0, propG = 0, propC = 0, busyL = 0, busyR = 0, aimTo = 0; const cancelFade = .12; let fadeFrom = null;
  const wp = new THREE.Vector3(), wpp = new THREE.Vector3(), wv = new THREE.Vector3(), wvp = new THREE.Vector3(), acc = new THREE.Vector3(), wq = new THREE.Quaternion(), wind = new THREE.Vector3(), windB = new THREE.Vector3(), drift = new THREE.Vector3(), hp = new THREE.Vector3(), hq = new THREE.Quaternion();
  const qHips = new THREE.Quaternion(), qSpine = new THREE.Quaternion(), qChest = new THREE.Quaternion(), qHead = new THREE.Quaternion(), pChest = new THREE.Vector3(), pHead = new THREE.Vector3(), eul = new THREE.Euler(), chestC = new THREE.Vector3(), headC = new THREE.Vector3(), iqC = new THREE.Quaternion();
  const D0 = { yaw: 0, pitch: 0 }, S0 = { lean: 0, pitch: 0, speed01: .3, brace: 0, look: D0, reins: 1 };
  const set3 = (o, x, y, z) => { base[o] = x; base[o + 1] = y; base[o + 2] = z; }, set5 = (o, a) => { for (let i = 0; i < 5; i++) base[o + i] = a[i]; };

  function driving(s, dt) {   // the pose he always returns to
    const lean = clamp(s.lean || 0, -1, 1), pit = clamp(s.pitch || 0, -1, 1), sp = clamp(s.speed01 || 0, 0, 1), br = clamp(s.brace || 0, 0, 1), ten = s.reins === undefined ? .4 : clamp(s.reins, 0, 1), re = sstep(0, .06, ten), lk = s.look || D0, yaw = clamp(lk.yaw || 0, -1.2, 1.2), lp = clamp(lk.pitch || 0, -.8, .8);
    bph += dt * (1.6 + sp * 1.2); const br1 = sin(bph), j = sp * .5 + br * .5, jit = j * (.010 * sin(t * 17.3) + .008 * sin(t * 23.9 + 1)), jit2 = j * (.010 * sin(t * 19.1 + 2) + .007 * sin(t * 27.7));
    set3(C.hp, lean * -.10, .012 * br1 * .3 - .06 * br - .05 * abs(lean) + jit * .5, .03 * br - .02 * sp); set3(C.hr, .02 + .05 * br, -lean * .14, -lean * .16);
    set3(C.sr, .03 - .13 * sp + .16 * br - pit * .16 + jit * .6, yaw * .10 - lean * .08, -lean * .34 + jit2); set3(C.cr, -.02 - .10 * sp + .14 * br - pit * .12 + .014 * br1 + jit2 * .8, yaw * .22 - lean * .14, -lean * .32);
    set3(C.hd, .10 + .16 * sp - .16 * br + pit * .12 + lp * .7 - .012 * br1, yaw * .75 - lean * .12, lean * .52 - yaw * .06); base[C.jaw] = .02 + .12 * br; base[C.brL] = .05 - .3 * br; base[C.brR] = .25 - .3 * br; base[C.gl] = 0; base[C.be] = .012 * br1; base[C.aim] = 0; base[C.smirk] = .3;
    // reins: two fists low and forward, the inside hand hauls back in a turn; without reins he stands fists on hips
    const pull = .05 * br - .03 * sp + .05 * (ten - .4), sw = .012 * sin(t * 3.1) * (1 - br);
    for (let k = 0; k < 2; k++) { const g = k ? 'R' : 'L', x = k ? 1 : -1, inn = max(0, lean * x), out = max(0, -lean * x);
      base[C['sh' + g]] = .008 * br1 + .03 * br + .05 * inn;
      const rx = x * (.34 + .09 * inn - .05 * out + .03 * br), ry = .40 + .10 * inn + .03 * out + jit * 1.2 + sw + pit * .05, rz = -.56 + .17 * inn - .06 * out + pull * 1.5 + jit2;
      set3(C['p' + g], rx * re + x * .52 * (1 - re), ry * re + .10 * (1 - re), rz * re - .06 * (1 - re)); set3(C['f' + g], (-x * .25) * re - x * .55 * (1 - re), .12 * re - .55 * (1 - re), -1 * re - .45 * (1 - re)); set3(C['n' + g], -x * .62, -.78 * re, 0); set3(C['e' + g], x, .02 + .4 * inn, .22);
      set5(C['c' + g], FIST); base[C['fo' + g]] = .45 * re + 1 * (1 - re); base[C['hs' + g]] = 0; }
    // the next one, cocked: a present on his right palm behind his ear, or coal held high in his left. The closer the house, the tighter he winds up.
    const near = clamp(s.near || 0, 0, 1), k1 = 1 - exp(-dt * 13); rdG += ((s.ready === 'gift' ? 1 : 0) - rdG) * k1; rdC += ((s.ready === 'coal' ? 1 : 0) - rdC) * k1; coil += (near - coil) * min(1, dt * 9);
    if (rdG > .01) { const w = rdG, c = coil, sh = c * .016 * sin(t * 31), L = (i, v) => { base[i] += (v - base[i]) * w; }, L3 = (i, x, y, z) => { L(i, x); L(i + 1, y); L(i + 2, z); }; L3(C.pR, .94, 1.02 + .14 * c + sh, .16 + .12 * c); L3(C.fR, .55, .15, 1); L3(C.nR, .05, 1, -.10 - .25 * c); L3(C.eR, 1, -.70, .25); L(C.cR, .2); L(C.cR + 1, .2); L(C.cR + 2, .25); L(C.cR + 3, .3); L(C.cR + 4, .8); L(C.foR, .35); L(C.hsR, .25 + .35 * c); L(C.shR, .06 + .05 * c);
      base[C.cr] += (.08 + .16 * c) * w; base[C.cr + 1] -= (.16 + .44 * c) * w; base[C.sr + 1] -= (.06 + .20 * c) * w; base[C.hd + 1] += (.16 + .46 * c) * w; base[C.hp + 1] -= .05 * c * w; base[C.hp + 2] += .05 * c * w; L(C.aim, .20); L(C.brR, -.1 - .3 * c); L(C.brL, -.1 - .3 * c); }
    if (rdC > .01) { const w = rdC, c = coil, sh = c * .016 * sin(t * 29), L = (i, v) => { base[i] += (v - base[i]) * w; }, L3 = (i, x, y, z) => { L(i, x); L(i + 1, y); L(i + 2, z); }; L3(C.pL, -.84 + .14 * c, 1.08 + .26 * c + sh, .04 + .04 * c); L3(C.fL, -.25, .20, 1); L3(C.nL, -.05, 1, -.10); L3(C.eL, -1, -.35, .15); L(C.cL, .35); L(C.cL + 1, .35); L(C.cL + 2, .35); L(C.cL + 3, .4); L(C.cL + 4, .7); L(C.foL, .5); L(C.hsL, .25 + .35 * c); L(C.shL, .06 + .08 * c);
      base[C.cr] += (.06 + .20 * c) * w; base[C.cr + 1] += (.08 + .14 * c) * w; base[C.cr + 2] += .08 * c * w; base[C.hp + 1] += .05 * c * w; L(C.aim, .20); L(C.brR, .8); L(C.brL, -.4); }
    // hard turn: the outside hand drops the reins and grabs the bag behind him
    hardT = abs(lean) > .72 ? min(1, hardT + dt * 5) : max(0, hardT - dt * 3.5); if (hardT > 0 && grab < .02) grabSide = lean > 0 ? -1 : 1; grab += (sstep(.5, 1, hardT) * (1 - (grabSide > 0 ? rdG : rdC)) - grab) * min(1, dt * 14);
    if (grab > .01) { const g = grabSide > 0 ? 'R' : 'L', x = grabSide, w = grab, o = C['p' + g], f = C['f' + g], n = C['n' + g], e = C['e' + g]; const L = (i, v) => { base[i] += (v - base[i]) * w; }; L(o, x * .46); L(o + 1, .50 + jit); L(o + 2, .56); L(f, -x * .2); L(f + 1, .1); L(f + 2, 1); L(n, -x * .8); L(n + 1, -.6); L(n + 2, 0); L(e, x); L(e + 1, .3); L(e + 2, .2); base[C['fo' + g]] = .45 + .3 * w; base[C.cr + 1] += -x * .40 * w; base[C.sr + 1] += -x * .16 * w; base[C.hd + 1] += x * .45 * w; }
  }
  function applyAction(dt) {
    tgt.set(base); if (!act) return; actT += dt; if (actT >= act.dur) { act = null; actName = ''; return; }
    const T = act.t; let i = 0; while (i < T.length - 2 && actT > T[i + 1]) i++; const f = clamp((actT - T[i]) / (T[i + 1] - T[i]), 0, 1), k = f * f * (3 - 2 * f), a = act.v[i], b = act.v[i + 1];
    for (let c = 0; c < NC; c++) { const va = a[c], vb = b[c], x = va === va ? va : base[c], y = vb === vb ? vb : base[c]; tgt[c] = x + (y - x) * k; }
    if (act.fx === 'laugh') { const w = sstep(.15, .35, actT) * (1 - sstep(1.2, 1.6, actT)), h = sin(actT * 2 * PI * 5.2); tgt[C.be] += h * .55 * w; tgt[C.shL] += .025 * h * w; tgt[C.shR] += .025 * h * w; tgt[C.jaw] += .25 * h * w; tgt[C.hd] += .04 * h * w; tgt[C.hp + 1] += .012 * h * w; }
    if (act.fx === 'dust') { const w = sstep(.12, .2, actT) * (1 - sstep(.8, .95, actT)), h = sin(actT * 2 * PI * 4.2) * .085 * w; tgt[C.pL + 1] += h; tgt[C.pR + 1] -= h; tgt[C.pL + 2] += h * .3; }
  }
  function springs(dt) { const n = dt > .009 ? 2 : 1, h = dt / n; for (let s = 0; s < n; s++) for (let i = 0; i < NC; i++) { const w = 2 * PI * FREQ[i]; vel[i] += (w * w * (tgt[i] - cur[i]) - 2 * ZETA[i] * w * vel[i]) * h; cur[i] += vel[i] * h; } }

  const qU = new THREE.Quaternion(), qF = new THREE.Quaternion(), qH = new THREE.Quaternion(), shp = new THREE.Vector3(), tp = new THREE.Vector3(), pole = new THREE.Vector3(), dirv = new THREE.Vector3(), el = new THREE.Vector3(), hx = new THREE.Vector3(), fv = new THREE.Vector3(), nv = new THREE.Vector3(), qAim = new THREE.Quaternion(), Yax = new THREE.Vector3(0, 1, 0);
  const basis = (q, x, y) => { _z.crossVectors(x, y); q.setFromRotationMatrix(_m.makeBasis(x, y, _z)); };
  function arm(g, x, aimYaw) {
    const u = B['armU' + g], f = B['armF' + g], h = B['hand' + g], fo = cur[C['fo' + g]], o = C['p' + g], sh = cur[C['sh' + g]];
    u.position.copy(L0['armU' + g]); u.position.y += sh; u.position.x -= x * (sh * .25 + cur[C.pr] * .075); u.position.z -= cur[C.pr] * .11; shp.copy(u.position).applyQuaternion(qChest).add(pChest);
    qAim.setFromAxisAngle(Yax, aimYaw);
    tp.set(cur[o], cur[o + 1], cur[o + 2]); if (aimYaw) tp.applyQuaternion(qAim); _a.copy(tp).sub(R.chest).applyQuaternion(qChest).add(pChest); tp.lerp(_a, fo);
    pole.set(cur[C['e' + g]], cur[C['e' + g] + 1], cur[C['e' + g] + 2]).applyQuaternion(qChest); fv.set(cur[C['f' + g]], cur[C['f' + g] + 1], cur[C['f' + g] + 2]); nv.set(cur[C['n' + g]], cur[C['n' + g] + 1], cur[C['n' + g] + 2]); if (aimYaw) { fv.applyQuaternion(qAim); nv.applyQuaternion(qAim); }
    _q3.identity().slerp(qChest, fo); fv.applyQuaternion(_q3); nv.applyQuaternion(_q3);
    // two-bone reach
    dirv.copy(tp).sub(shp); let d = dirv.length(); dirv.multiplyScalar(1 / max(d, 1e-5)); const st = clamp(d / ((UAL + FAL) * .985), 1, 1.16), ul = UAL * st, fl = FAL * st; f.position.x = x * ul; h.position.x = x * fl; d = clamp(d, .16, (ul + fl) * .997); const ca = (ul * ul + d * d - fl * fl) / (2 * ul * d), sa = sqrt(max(0, 1 - ca * ca));
    pole.addScaledVector(dirv, -pole.dot(dirv)); if (pole.lengthSq() < 1e-6) pole.set(x, 0, 0); pole.normalize(); _x.copy(dirv).multiplyScalar(ca).addScaledVector(pole, sa); el.copy(shp).addScaledVector(_x, ul); _y.copy(shp).addScaledVector(dirv, d).sub(el).normalize();   // _x upper dir, _y forearm dir
    hx.crossVectors(_x, _y).multiplyScalar(x); if (hx.lengthSq() < 1e-7) hx.set(0, 1, 0); hx.normalize(); _c.copy(_x).multiplyScalar(x); basis(qU, _c, hx); _c.copy(_y).multiplyScalar(x); basis(qF, _c, hx);
    fv.normalize(); nv.addScaledVector(fv, -nv.dot(fv)).normalize().negate(); _c.copy(fv).multiplyScalar(x); basis(qH, _c, nv);
    // let the sleeve share some of the hand's twist
    _q.copy(qF).invert().multiply(qH); const tw = clamp(2 * Math.atan2(_q.x, _q.w), -PI, PI); const twn = tw > PI ? tw - 2 * PI : tw < -PI ? tw + 2 * PI : tw; _q2.setFromAxisAngle(_c.set(1, 0, 0), twn * .5); _q3.copy(qF).multiply(_q2);
    u.quaternion.copy(qChest).invert().multiply(qU); f.quaternion.copy(qU).invert().multiply(_q3); h.quaternion.copy(_q3).invert().multiply(qH);
    h.scale.setScalar(1.24 + clamp(cur[C['hs' + g]], -.3, 1.4) * .42); const c = C['c' + g], sp = cur[c + 4]; for (let i = 0; i < 4; i++) { const cl = i === 0 ? cur[c] : i === 1 ? cur[c + 1] : cur[c + 2]; B['f' + i + 'a' + g].rotation.set(0, x * (1.5 - i) * .16 * sp, -x * cl * 1.45); B['f' + i + 'b' + g].rotation.set(0, 0, -x * cl * 1.75); }
    const ct = cur[c + 3]; B['ta' + g].rotation.set(x * 0, x * (-.15 + -.55 * max(0, ct) + (ct < 0 ? -ct * 1.1 : 0)), -x * max(0, ct) * .9); B['tb' + g].rotation.set(0, x * (-.95 * max(0, ct) + (ct < 0 ? -ct * .5 : 0)), -x * max(0, ct) * .35);
  }
  // keep hat and beard out of the coat and the skull (simulation frame = world axes, origin at the hips)
  const E1 = new THREE.Vector3(.53, .40, .40), E2 = new THREE.Vector3(.18, .21, .20), E3 = new THREE.Vector3(.46, .15, .36), ruffC = new THREE.Vector3();
  const pushOut = (p, c, q, e, r) => { _c.copy(p).sub(c).applyQuaternion(_q3.copy(q).invert()); const k = sqrt((_c.x / (e.x + r)) ** 2 + (_c.y / (e.y + r)) ** 2 + (_c.z / (e.z + r)) ** 2); if (k < 1 && k > 1e-3) p.copy(c).add(_c.multiplyScalar(1 / k).applyQuaternion(q)); };
  const wqC = new THREE.Quaternion(), wqH = new THREE.Quaternion(); const coll = (p, r) => { pushOut(p, chestC, wqC, E1, r); pushOut(p, ruffC, wqC, E3, r * .5); }; const collHat = (p, r) => { pushOut(p, headC, wqH, E2, r); pushOut(p, chestC, wqC, E1, r * .8); };

  const api = { id, group, dispose() { ctx.assets.drop(url); group.removeFromParent(); const gone = new Set(); group.traverse((o) => { if (o.geometry) gone.add(o.geometry); if (o.skeleton) gone.add(o.skeleton); if (o.material) { gone.add(o.material); if (o.material.map) gone.add(o.material.map); } }); for (const x of gone) x.dispose(); }, handL, handR, busyL: 0, busyR: 0, muzzle: (kind) => kind === 'coal' ? (B.propL || handL) : (B.propR || handR), head: B.head, chest: B.chest, face: B.glasses, get action() { return actName; }, busy: () => !!act,
    // play(name, {mirror}): names from the contract; 'drive' or nothing drops back to driving
    play(name, opt) {
      if (!name || name === 'drive') { act = null; actName = ''; return api; } if (!ACT[name]) { console.warn('santa: no action', name); return api; }
      let m = opt && opt.mirror !== undefined ? opt.mirror : false; if (name === 'tossGift') propG = 0; else if (name === 'tossCoal') propC = 0; actYaw = opt && opt.yaw !== undefined ? opt.yaw : null; if (name === 'grabBag' && (!opt || opt.mirror === undefined)) m = lastLean < 0;
      act = (m ? ACTM : ACT)[name]; actName = name; actT = 0; return api;
    },
    actions: Object.keys(DEF),
    update(dt, s) {
      s = s || S0; if (!(dt > 0)) dt = 0; dt = min(dt, .05); t += dt; lastYaw = s.look ? s.look.yaw || 0 : 0; lastLean = s.lean || 0; const sp = clamp(s.speed01 || 0, 0, 1);
      driving(s, dt); applyAction(dt); if (!init) { cur.set(tgt); init = true; } else if (dt > 0) springs(dt);
      const e = (q, o) => q.setFromEuler(eul.set(cur[o], cur[o + 1], cur[o + 2], 'YXZ'));
      // spine
      B.hips.position.set(L0.hips.x + cur[C.hp], L0.hips.y + cur[C.hp + 1], L0.hips.z + cur[C.hp + 2]); e(B.hips.quaternion, C.hr); e(B.spine.quaternion, C.sr); e(B.chest.quaternion, C.cr); e(B.head.quaternion, C.hd);
      qHips.copy(B.hips.quaternion); qSpine.copy(qHips).multiply(B.spine.quaternion); qChest.copy(qSpine).multiply(B.chest.quaternion); qHead.copy(qChest).multiply(B.head.quaternion);
      pChest.copy(B.spine.position).applyQuaternion(qHips).add(B.hips.position); pHead.copy(B.chest.position).applyQuaternion(qSpine); pChest.add(pHead); pHead.copy(B.head.position).applyQuaternion(qChest).add(pChest);
      aimTo += (clamp(act && actYaw !== null ? actYaw : s.aim !== undefined && s.ready ? s.aim : lastYaw, -1.1, 1.1) - aimTo) * min(1, dt * 18); const aim = cur[C.aim] * aimTo * .85; arm('L', -1, aim); arm('R', 1, aim);
      // legs stay planted and braced while the hips move
      for (let k = 0; k < 2; k++) { const g = k ? 'R' : 'L', x = k ? 1 : -1; B['thigh' + g].rotation.set(1.02 - cur[C.hr] + cur[C.hp + 1] * 1.5, 0, x * (.26 + .10 * clamp(s.brace || 0, 0, 1)) - cur[C.hr + 2]); B['shin' + g].rotation.set(-.92 - cur[C.hp + 1] * 2.5, 0, -x * .14); }
      // what he holds: gone the instant he lets go, back with a pop once his hand has been in the bag
      const full = (nm, rd) => rd > .3 && !(act && !(actName === nm && actT > .5)) ? 1 : 0, pop = (v, to) => to ? min(1, v + dt * 7) : 0; propG = pop(propG, full('tossGift', rdG)); propC = pop(propC, full('tossCoal', rdC)); if (B.propR) { const e = (k) => max(1e-4, k * (1 + .5 * sin(k * PI))); B.propR.scale.setScalar(e(propG)); B.propL.scale.setScalar(e(propC)); }
      { const u = act && act.hands, bR = max(rdG, u && (u & 1) ? 1 : 0), bL = max(rdC, u && (u & 2) ? 1 : 0), k2 = 1 - exp(-dt * 12); busyR += (bR - busyR) * k2; busyL += (bL - busyL) * k2; api.busyR = busyR; api.busyL = busyL; }
      // face
      B.jaw.rotation.x = -clamp(cur[C.jaw], -.1, 1.2) * .20; const bl = cur[C.brL], brr = cur[C.brR]; B.browL.position.set(L0.browL.x, L0.browL.y + .013 * bl, L0.browL.z); B.browR.position.set(L0.browR.x, L0.browR.y + .013 * brr, L0.browR.z); B.browL.rotation.z = .10 - bl * .16; B.browR.rotation.z = -.10 + brr * .16;
      const gl = cur[C.gl]; B.glasses.position.set(L0.glasses.x, L0.glasses.y + .012 * gl, L0.glasses.z - .004 * abs(gl)); B.glasses.rotation.x = .10 * gl; const wob = sin(t * 9.1) * sp * .02; B.mustL.rotation.set(0, -.10 * sp + wob, .03 * sin(t * 7.3) * sp - .04 * cur[C.jaw]); B.mustR.rotation.set(0, .10 * sp - wob, .03 * sin(t * 6.7 + 1) * sp + .04 * cur[C.jaw]);
      // belly follows with its own bounce
      const be = cur[C.be]; B.belly.position.set(L0.belly.x, L0.belly.y + be * .035, L0.belly.z - be * .012); B.belly.scale.set(1 + be * .03, 1 + be * .06, 1 + be * .05);
      // inertia for everything soft: motion of the hips in the world
      group.updateWorldMatrix(true, false); group.matrixWorld.decompose(wp, wq, _a); const ws = _a.x || 1; if (dt > 1e-4) { if (first) { wpp.copy(wp); first = false; } wv.copy(wp).sub(wpp).multiplyScalar(1 / dt); if (wv.lengthSq() > 4e4) wv.copy(wvp); acc.copy(wvp).sub(wv).multiplyScalar(1 / dt); wvp.lerp(wv, min(1, dt * 14)); wpp.copy(wp); if (acc.lengthSq() > 1600) acc.setLength(40); }
      vel[C.be] += clamp(acc.y, -30, 30) * dt * .35; vel[C.hd + 2] += clamp(acc.x, -30, 30) * dt * .05;
      const W = 3 + 25 * sp; drift.set(-clamp(wv.x, -20, 20) * .8, -clamp(wv.y, -15, 15) * .6, 0); wind.set((.16 * sin(t * .9) + .10 * sin(t * 2.3)) + .62 * heroK, .16, 1 - .35 * heroK).multiplyScalar(W).applyQuaternion(wq).add(drift);
      hq.copy(wq).multiply(qHead); hp.copy(pHead).applyQuaternion(wq); wqH.copy(hq); wqC.copy(wq).multiply(qChest); chestC.set(0, .11, -.0).applyQuaternion(wqC).add(_a.copy(pChest).applyQuaternion(wq)); ruffC.set(0, .40, -.02).applyQuaternion(wqC).add(_a); headC.set(0, .22, -.045).applyQuaternion(hq).add(hp);
      if (dt > 1e-4) { const n = dt > .012 ? 2 : 1, h = dt / n; for (let i = 0; i < n; i++) for (let c = 0; c < chains.length; c++) { let w = wind; if (c) { const sd = chains[c].o.side; w = windB.set(sd * .62 + .20 * heroK, .05, .10 + .62 * abs(sd)).multiplyScalar(W).applyQuaternion(wq).add(drift); } chains[c].step(h, hp, hq, w, acc, t + h * i, c ? coll : collHat); } }
      for (let c = 0; c < chains.length; c++) chains[c].pose(hq);
      B.hair.rotation.set(-.10 - .30 * sp + .05 * sin(t * 8.1) * sp, .06 * sin(t * 5.3) * sp, clamp(-acc.x * .01, -.2, .2) + .05 * sin(t * 6.1) * sp); const tl = .06 + .16 * sp; B.tailL.rotation.set(-tl - .05 * sin(t * 9.7) * sp, 0, -.05 * sin(t * 7.9) * sp); B.tailR.rotation.set(-tl - .05 * sin(t * 8.9 + 2) * sp, 0, .05 * sin(t * 8.3) * sp);
      heroK += ((actName === 'noLook' || s.hero ? 1 : 0) - heroK) * min(1, dt * 5); U.uKey.value.lerpColors(KEY0, KEY1, heroK); U.uBack.value.lerpColors(BACK0, BACK1, heroK);
      U.uMoonK.value = .9 - .6 * heroK; U.uTime.value = t; U.uFlut.value = .006 + .026 * sp;
      // the list
      const want = actName === 'checkList' && actT > .13 ? (actT < 1.42 ? 1 : 0) : 0; listOn += (want - listOn) * min(1, dt * (want ? 9 : 16)); list.visible = listOn > .02;
      if (list.visible) { group.updateMatrixWorld(true); handL.getWorldPosition(_a); group.worldToLocal(_a); list.position.copy(_a); list.position.y += .10; list.rotation.set(0, -.35, .12 * sin(t * 5)); list.userData.u.uRoll.value = listOn; list.userData.u.uWind.value = .25 + .75 * sp; }
    } };
  let actYaw = null, lastYaw = 0, lastLean = 0, first = true, heroK = 0; api.update(1 / 60, S0); return api;
}
