// HOW TO MAKE A PLACE (newyork.js is the worked example; look at it with /dev/places.html?place=<id>&view=sheet|game|close&naughty=0|1|2&style=n)
//  1. Write src/world/places/<id>.js with `export default {id, name, sub, clock, palette, ground, sky, houses, dress, landmark?, landmarkAt?}`. index.js finds it by itself.
//     palette {snow, shade, road, kerb, walk, slush, glow} and ground {road, wet, ruts, cobble, water, sparkle, tracks, cross, waves, pools: 0..1} are read by ground.js,
//     sky {zenith, mid, horizon, fog, hills, hillsDark, moon, cloud, cloudLit, key, ambient, bounce, flake: colours; aurora, clouds, hillHeight, lights, stars, snow: 0..1} by sky.js.
//  2. Paint: `const E = await makeEnv(ctx, id, LAYERS)` once (keep the promise). LAYERS is a list of names from PAINT below, or [name, painter(c, h, rng), [rough, metal, bump, emits]].
//     A painter draws colour on c and height on h in a 512 x 512 space that tiles; with emits = 1 the h canvas says how strongly each spot shines (windows, signs).
//  3. Build each house variant once: `const b = new Builder(E, seed)`, choose where triangles go with b.part(name), the paint with b.mat(layer, tint, metresPerRepeat), then box, cyl,
//     lathe, prism, panel, grid, snow, mound, tube, string, bulb... Parts: 'body', 'roof', 'snow', 'chimney', 'door0'.., 'nice', 'niceR' (rides on the roof), 'naughty', 'naughtyR'.
//     Local space: front faces +Z, origin on the ground, footprint <= 11 x 10, chimney mouth 8.5-11.5 high. AO and painted gradients are automatic; list eave heights in b.eaves.
//     Warm bounce light: call b.light(x, y, z, colour, strength, radius) BEFORE the geometry it should fall on. Glow on air and ground: b.halo('nice'|'naughty', ...), b.pool(...).
//     b.shine(k, mode, phase) makes the current paint shine: 0 baked light (nice only), 1 window (sickly and mostly dark when naughty), 2 twinkling bulb, 3 sign or lamp (buzzes when naughty), 4 always on.
//  4. Return `set = {w, d, eave, ridge, chim:[x,y,z] pivot, top:[x,y,z] mouth, doors:[{hinge, pos, dir}], windows:[{pos, dir, w, h}] (use mark()), holeAt?, g: b.finish()}`.
//     `houses: async (ctx) => ({sets, make: (o) => makeHouse(ctx, E, sets[Math.abs(o.style ?? o.seed) % sets.length], House, o)})`, House from loadHouse(). One draw call per idle house.
//  5. bits.js has win, mark, wreath, swag, bow, star, fir, boards, sign, lamp, bin, icicles, gableRoof, gableSnow, shutters, peak and broughtChimney (his own brick chimney, strapped to a flat roof).
//  6. `dress(ctx, chunk)` returns an undo function; use scatter(ctx, E, [[geometry, [{x, y, z, ry, s}], castsShadow, haloGeometry]]) with one geometry per prop kind. Keep a house under 9k triangles.
// Shared tools for every place: painted texture layers (one array texture per place), one lit material that carries
// brick, wood, snow, windows, signs and bulbs, and a small geometry builder with baked AO, painted gradients and baked warm light.
import * as THREE from 'three';
import '../../core/bend.js';
import { makeRng } from '../../core/ctx.js';
import { crowdFor, BATCH_VERTEX } from './crowd.js';
import { PARTS, partDepth } from '../houseBase.js';

export const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const nextTick = () => new Promise((r) => setTimeout(r, 0));
export const TIME = { value: 0 };
const _c = new THREE.Color();
export const rgb = (hex) => { if (Array.isArray(hex)) return hex; _c.set(hex); return [_c.r, _c.g, _c.b]; };
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const BULBS = [0xff2b2b, 0x2bff6a, 0xffc23a, 0x35d6ff, 0xff4fd0];
const hash = (x, y) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
export const noise2 = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v); };

// ------------------------------------------------------------------ painted layers (all painters work in a 512 x 512 space and tile)
const T = 512;
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;
export function wrap(x, y, r, fn) { for (const ox of [0, -T, T]) for (const oy of [0, -T, T]) { const X = x + ox, Y = y + oy; if (X > -r && X < T + r && Y > -r && Y < T + r) fn(X, Y); } }
export function dabs(g, r, n, cols, { len = [40, 120], wid = [10, 34], a = [.05, .16], ang = 0, spread = .5 } = {}) {
  for (let i = 0; i < n; i++) { const x = r() * T, y = r() * T, L = r.range(...len), W = r.range(...wid), t = ang + (r() - .5) * 2 * spread; g.fillStyle = r.pick(cols); g.globalAlpha = r.range(...a);
    wrap(x, y, L, (X, Y) => { g.beginPath(); g.ellipse(X, Y, L / 2, W / 2, t, 0, TAU); g.fill(); }); }
  g.globalAlpha = 1;
}
const fill = (g, c) => { g.fillStyle = c; g.fillRect(0, 0, T, T); };
const rr = (g, x, y, w, h, q) => { g.beginPath(); g.roundRect(x, y, w, h, q); g.fill(); };
const grey = (v) => `rgb(${v | 0},${v | 0},${v | 0})`;

export const PAINT = {
  plain(c, h, r) { fill(c, '#f1efec'); dabs(c, r, 120, ['#ffffff', '#d9d4d0', '#e4e2ea', '#fff6e8'], { a: [.1, .3] }); fill(h, '#808080'); dabs(h, r, 90, ['#fff', '#000'], { a: [.03, .1] }); },
  plaster(c, h, r) { fill(c, '#ebe5dc'); dabs(c, r, 260, ['#fffaf0', '#cfc6ba', '#dcd2c6', '#d6d8e2', '#fff'], { len: [50, 150], wid: [16, 50], a: [.08, .26], spread: 1.6 });
    fill(h, '#8a8a8a'); dabs(h, r, 200, ['#fff', '#000'], { a: [.04, .16], spread: 1.6 });
    for (let i = 0; i < 7; i++) { let x = r() * T, y = r() * T; c.strokeStyle = 'rgba(110,95,85,.35)'; h.strokeStyle = 'rgba(0,0,0,.5)'; c.lineWidth = 2; h.lineWidth = 3; c.beginPath(); h.beginPath(); c.moveTo(x, y); h.moveTo(x, y); for (let k = 0; k < 5; k++) { x += r.range(-20, 20); y += r.range(8, 26); c.lineTo(x, y); h.lineTo(x, y); } c.stroke(); h.stroke(); } },
  brick(c, h, r) { fill(c, '#b7aba0'); dabs(c, r, 60, ['#8f847c', '#d4cabf'], { a: [.1, .3] }); fill(h, '#484848');
    for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) { const X = x * 64 + (y % 2) * 32, Y = y * 32, l = r.range(58, 86), hu = r.range(8, 30), w = 59 + r.range(-3, 2), hh = 26.5;
      for (const o of [0, -T]) { c.fillStyle = hsl(hu, r.range(10, 26), l); rr(c, X + o + 2.5, Y + 2.5, w, hh, 5); c.fillStyle = hsl(hu + 8, 25, l + 11, .55); rr(c, X + o + 5, Y + 3.5, w - 6, 6, 3); c.fillStyle = hsl(hu - 8, 26, l - 25, .5); rr(c, X + o + 4, Y + 22, w - 4, 6, 3);
        h.fillStyle = grey(r.range(170, 225)); rr(h, X + o + 3, Y + 3, w - 1, hh - 1, 7); }
      if (r.chance(.3)) { c.fillStyle = hsl(hu, 20, l - 16, .35); c.beginPath(); c.ellipse(X + r.range(10, 50), Y + 16, r.range(8, 20), r.range(4, 9), .2, 0, TAU); c.fill(); } } },
  stone(c, h, r) { fill(c, '#a59a90'); fill(h, '#505050');
    for (let y = 0; y < 4; y++) for (let x = 0; x < 2; x++) { const X = x * 256 + (y % 2) * 128, Y = y * 128, l = r.range(72, 88); for (const o of [0, -T]) {
      c.fillStyle = hsl(28, 12, l); rr(c, X + o + 4, Y + 4, 248, 120, 10); c.fillStyle = hsl(36, 22, l + 8, .6); rr(c, X + o + 10, Y + 7, 236, 12, 6); c.fillStyle = hsl(250, 12, l - 26, .42); rr(c, X + o + 8, Y + 104, 240, 17, 7);
      h.fillStyle = grey(200); rr(h, X + o + 5, Y + 5, 246, 118, 16); } } dabs(c, r, 170, ['#fff7ea', '#8b8078', '#c9c0ba'], { a: [.06, .2], spread: 1.4 }); dabs(h, r, 90, ['#fff', '#000'], { a: [.04, .13] }); },
  wood(c, h, r) { fill(c, '#5a4a40'); fill(h, '#303030');
    for (let y = 0; y < 8; y++) { const Y = y * 64, l = r.range(62, 82), hu = r.range(22, 34); c.fillStyle = hsl(hu, 22, l); c.fillRect(0, Y + 3, T, 58); h.fillStyle = grey(r.range(165, 205)); h.fillRect(0, Y + 3, T, 57);
      for (let i = 0; i < 26; i++) { const yy = Y + r.range(6, 58), x0 = r() * T, L = r.range(60, 260); c.strokeStyle = hsl(hu, 26, l + r.range(-22, 14), .4); h.strokeStyle = 'rgba(0,0,0,.22)'; c.lineWidth = h.lineWidth = r.range(1, 4); for (const o of [0, -T]) for (const g of [c, h]) { g.beginPath(); g.moveTo(x0 + o, yy); g.bezierCurveTo(x0 + o + L * .3, yy + r.range(-3, 3), x0 + o + L * .7, yy + r.range(-3, 3), x0 + o + L, yy); g.stroke(); } }
      c.fillStyle = hsl(hu + 6, 34, l + 12, .55); c.fillRect(0, Y + 3, T, 7); c.fillStyle = 'rgba(30,20,30,.36)'; c.fillRect(0, Y + 52, T, 10);
      const kx = r() * T; c.fillStyle = 'rgba(60,38,28,.5)'; wrap(kx, Y + 32, 12, (X, Yy) => { c.beginPath(); c.ellipse(X, Yy, 9, 6, 0, 0, TAU); c.fill(); }); } },
  shingle(c, h, r) { fill(c, '#55525c'); fill(h, '#282828');
    for (let y = 7; y >= 0; y--) for (let x = -1; x < 9; x++) { const k = (x + 8) % 8, rn = hash(k + y * 13, 7), X = x * 64 + (y % 2) * 32, Y = y * 64, l = 60 + rn * 24; c.fillStyle = hsl(230 + hash(k, y) * 40, 8, l); rr(c, X + 2, Y - 6, 60, 66 + rn * 6, [2, 2, 12, 12]); c.fillStyle = hsl(40, 16, l + 12, .4); rr(c, X + 5, Y + 2, 54, 9, 4); c.fillStyle = 'rgba(20,18,40,.42)'; rr(c, X + 4, Y + 48, 56, 13, 6);
      const gr = h.createLinearGradient(0, Y, 0, Y + 64); gr.addColorStop(0, grey(90)); gr.addColorStop(1, grey(215 + rn * 30)); h.fillStyle = gr; rr(h, X + 2, Y - 4, 60, 64, [2, 2, 12, 12]); } dabs(c, r, 60, ['#fff', '#3a3550'], { a: [.05, .14] }); },
  // rounded pantiles: columns of barrels in rows, v runs up the slope
  tile(c, h, r) { fill(c, '#6a6a72'); fill(h, '#404040');
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const X = x * 64, Y = y * 64, l = r.range(62, 84), hu = r.range(200, 250);
      let g = c.createLinearGradient(X, 0, X + 64, 0); g.addColorStop(0, hsl(hu, 8, l - 30)); g.addColorStop(.32, hsl(hu, 6, l + 10)); g.addColorStop(.62, hsl(hu, 8, l - 6)); g.addColorStop(1, hsl(hu, 12, l - 40)); c.fillStyle = g; c.fillRect(X, Y, 64, 64);
      c.fillStyle = 'rgba(12,12,34,.55)'; c.beginPath(); c.ellipse(X + 32, Y + 66, 33, 13, 0, Math.PI, TAU); c.fill(); c.fillStyle = 'rgba(255,255,255,.3)'; c.beginPath(); c.ellipse(X + 26, Y + 10, 15, 4, 0, 0, TAU); c.fill();
      g = h.createLinearGradient(X, 0, X + 64, 0); g.addColorStop(0, '#202020'); g.addColorStop(.4, '#f0f0f0'); g.addColorStop(.75, '#999'); g.addColorStop(1, '#202020'); h.fillStyle = g; h.fillRect(X, Y, 64, 64); h.fillStyle = 'rgba(0,0,0,.5)'; h.fillRect(X, Y + 54, 64, 10); } },
  corrug(c, h, r) { fill(c, '#cfcfd2'); fill(h, '#808080'); for (let x = 0; x < 16; x++) { const X = x * 32; let g = c.createLinearGradient(X, 0, X + 32, 0); g.addColorStop(0, 'rgba(40,40,60,.55)'); g.addColorStop(.4, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(40,40,60,.55)'); c.fillStyle = g; c.fillRect(X, 0, 32, T); g = h.createLinearGradient(X, 0, X + 32, 0); g.addColorStop(0, '#222'); g.addColorStop(.5, '#eee'); g.addColorStop(1, '#222'); h.fillStyle = g; h.fillRect(X, 0, 32, T); }
    dabs(c, r, 80, ['#a45a2c', '#7a4a34', '#fff'], { ang: Math.PI / 2, a: [.05, .2], spread: .2 }); },
  snow(c, h, r) { fill(c, '#eef4ff'); dabs(c, r, 240, ['#ffffff', '#cfdcfb', '#dde8ff', '#e9ecff', '#bfd0f6'], { len: [60, 170], wid: [18, 60], a: [.08, .24], spread: .9 }); fill(h, '#808080'); dabs(h, r, 160, ['#fff', '#000'], { len: [40, 120], wid: [16, 50], a: [.05, .16], spread: .8 });
    for (let i = 0; i < 160; i++) { c.fillStyle = '#ffffff'; c.globalAlpha = r.range(.4, 1); c.beginPath(); c.arc(r() * T, r() * T, r.range(.8, 2.2), 0, TAU); c.fill(); } c.globalAlpha = 1; },
  sand(c, h, r) { fill(c, '#f3dfbe'); dabs(c, r, 260, ['#fff0d2', '#d8bd93', '#e6cda4', '#cdb0a0'], { len: [80, 220], wid: [6, 22], a: [.08, .26], spread: .25 }); fill(h, '#808080'); for (let i = 0; i < 26; i++) { const y = i * T / 26; h.strokeStyle = 'rgba(255,255,255,.3)'; h.lineWidth = 7; h.beginPath(); for (let x = 0; x <= T; x += 16) h.lineTo(x, y + Math.sin(x / T * TAU * 2 + i) * 5); h.stroke(); } },
  foliage(c, h, r) { fill(c, '#a8b8a4'); fill(h, '#404040'); for (let i = 0; i < 900; i++) { const x = r() * T, y = r() * T, L = r.range(16, 40), t = Math.PI / 2 + r.range(-.7, .7), l = r.range(46, 92); wrap(x, y, 40, (X, Y) => { c.strokeStyle = hsl(r.range(90, 150), 18, l, .75); c.lineWidth = r.range(3, 7); c.beginPath(); c.moveTo(X, Y); c.lineTo(X + Math.cos(t) * L, Y + Math.sin(t) * L); c.stroke(); h.strokeStyle = grey(l * 2.6); h.lineWidth = 5; h.beginPath(); h.moveTo(X, Y); h.lineTo(X + Math.cos(t) * L, Y + Math.sin(t) * L); h.stroke(); }); } },
  // 4 x 4 windows, alpha = how much each part shines
  win(c, h, r) { fill(h, '#fff');
    for (let i = 0; i < 16; i++) { const X = i % 4 * 128, Y = (i >> 2) * 128; c.save(); c.beginPath(); c.rect(X, Y, 128, 128); c.clip(); h.save(); h.beginPath(); h.rect(X, Y, 128, 128); h.clip(); paintWindow(c, h, X, Y, 128, 128, r, i); c.restore(); h.restore(); } },
};
// one lit room seen through a window; kind picks the joke inside
export function paintWindow(c, h, X, Y, W, H, r, kind, { bars = true, bar = '#4a2d1c' } = {}) {
  let g = c.createRadialGradient(X + W * .5, Y + H * .42, 4, X + W * .5, Y + H * .5, W * .82); g.addColorStop(0, '#fff3c4'); g.addColorStop(.35, '#ffcf68'); g.addColorStop(.75, '#f08a24'); g.addColorStop(1, '#a5420f'); c.fillStyle = g; c.fillRect(X, Y, W, H);
  c.fillStyle = 'rgba(120,48,10,.35)'; c.fillRect(X, Y + H * .8, W, H * .2);
  const sil = 'rgba(92,36,12,.82)'; const k = kind % 8; c.fillStyle = sil;
  if (k === 0 || k === 5) { c.fillStyle = '#2c6b35'; for (let j = 0; j < 4; j++) { c.beginPath(); c.moveTo(X + W * .5, Y + H * (.14 + j * .14)); c.lineTo(X + W * (.3 - j * .045), Y + H * (.4 + j * .15)); c.lineTo(X + W * (.7 + j * .045), Y + H * (.4 + j * .15)); c.fill(); } for (let j = 0; j < 16; j++) { c.fillStyle = ['#ff3b3b', '#ffe27a', '#59d8ff', '#ff7be0'][j % 4]; const yy = r.range(.3, .82); c.beginPath(); c.arc(X + W * (.5 + (r() - .5) * yy * .6), Y + H * yy, W * .024, 0, TAU); c.fill(); } }
  else if (k === 1) { c.beginPath(); c.ellipse(X + W * .62, Y + H * .82, W * .15, H * .2, 0, 0, TAU); c.fill(); c.beginPath(); c.arc(X + W * .62, Y + H * .58, W * .1, 0, TAU); c.fill(); c.beginPath(); c.moveTo(X + W * .53, Y + H * .55); c.lineTo(X + W * .54, Y + H * .4); c.lineTo(X + W * .62, Y + H * .5); c.lineTo(X + W * .7, Y + H * .4); c.lineTo(X + W * .71, Y + H * .55); c.fill(); }
  else if (k === 2) { c.fillRect(X + W * .12, Y + H * .46, W * .76, H * .035); for (let j = 0; j < 7; j++) c.fillRect(X + W * (.16 + j * .1), Y + H * (.46 - r.range(.1, .22)), W * .07, H * .22); }
  else if (k === 3) { c.fillStyle = '#ffe9a6'; c.beginPath(); c.moveTo(X + W * .38, Y + H * .5); c.lineTo(X + W * .44, Y + H * .3); c.lineTo(X + W * .6, Y + H * .3); c.lineTo(X + W * .66, Y + H * .5); c.fill(); c.fillStyle = sil; c.fillRect(X + W * .5, Y + H * .5, W * .035, H * .4); }
  else if (k === 4) { for (let j = 0; j < 9; j++) { c.fillStyle = `rgba(110,45,14,${.24 + j * .02})`; c.fillRect(X, Y + j * H * .075, W, H * .035); } }
  else if (k === 6) { c.beginPath(); c.arc(X + W * .5, Y + H * .52, W * .1, 0, TAU); c.fill(); c.beginPath(); c.ellipse(X + W * .5, Y + H * .95, W * .19, H * .34, 0, 0, TAU); c.fill(); c.fillStyle = '#b3231d'; c.beginPath(); c.moveTo(X + W * .39, Y + H * .47); c.lineTo(X + W * .56, Y + H * .26); c.lineTo(X + W * .62, Y + H * .47); c.fill(); }
  if (k !== 4) { const cur = r.pick(['#c4392b', '#f6dfb6', '#2f7a52', '#e8b04a']); for (const s of [0, 1]) { c.fillStyle = cur; c.globalAlpha = .82; c.beginPath(); const e = s ? X + W : X, d = s ? -1 : 1; c.moveTo(e, Y); c.lineTo(e + d * W * .34, Y); c.quadraticCurveTo(e + d * W * .22, Y + H * .45, e + d * W * .1, Y + H * .62); c.lineTo(e + d * W * .14, Y + H); c.lineTo(e, Y + H); c.fill(); c.globalAlpha = 1; } h.fillStyle = 'rgba(0,0,0,.3)'; h.fillRect(X, Y, W * .14, H); h.fillRect(X + W * .86, Y, W * .14, H); }
  if (bars) { for (const [g2, col] of [[c, bar], [h, '#000']]) { g2.fillStyle = col; g2.fillRect(X + W * .47, Y, W * .06, H); g2.fillRect(X, Y + H * .47, W, H * .055); g2.fillRect(X, Y, W * .045, H); g2.fillRect(X + W * .955, Y, W * .045, H); g2.fillRect(X, Y, W, H * .04); g2.fillRect(X, Y + H * .96, W, H * .04); } }
}

const PROPS = { plain: [.62, 0, .5, 0], plaster: [.9, 0, 1.4, 0], brick: [.86, 0, 3.2, 0], stone: [.82, 0, 3, 0], wood: [.72, 0, 2.4, 0], shingle: [.7, 0, 4, 0], tile: [.42, .05, 5, 0], corrug: [.45, .35, 4, 0], snow: [.72, 0, 1.6, 0], sand: [.95, 0, 2.4, 0], foliage: [.9, 0, 3, 0], win: [.25, 0, 0, 1] };

// layers: [name] or [name, painter, [rough, metal, bump, emits]]
export async function makeEnv(ctx, place, layers, { grime = 'plaster' } = {}) {
  const size = ctx.quality === 0 ? 256 : 512, n = layers.length, data = new Uint8Array(size * size * 4 * n), names = {}, props = [];
  const mk = () => { const e = document.createElement('canvas'); e.width = e.height = size; const g = e.getContext('2d', { willReadFrequently: true }); g.scale(size / T, size / T); return g; };
  const c = mk(), h = mk(); let t0 = performance.now();
  for (let i = 0; i < n; i++) {
    const L = Array.isArray(layers[i]) ? layers[i] : [layers[i]], name = L[0]; names[name] = i; props.push(new THREE.Vector4(...(L[2] || PROPS[name] || [.8, 0, 1, 0])));
    c.save(); h.save(); (L[1] || PAINT[name])(c, h, makeRng(i * 977 + 13 + place.length * 31)); c.restore(); h.restore();
    const a = c.getImageData(0, 0, size, size).data, b = h.getImageData(0, 0, size, size).data, o = i * size * size * 4;
    for (let y = 0; y < size; y++) { const s = (size - 1 - y) * size * 4, d = o + y * size * 4; for (let x = 0; x < size * 4; x += 4) { data[d + x] = a[s + x]; data[d + x + 1] = a[s + x + 1]; data[d + x + 2] = a[s + x + 2]; data[d + x + 3] = b[s + x]; } }
    if (performance.now() - t0 > 12) { await nextTick(); t0 = performance.now(); }
  }
  const tex = new THREE.DataArrayTexture(data, size, size, n); tex.format = THREE.RGBAFormat; tex.type = THREE.UnsignedByteType; tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true; tex.anisotropy = ctx.quality === 0 ? 2 : 8; tex.needsUpdate = true; if (ctx.quality === 0) tex.onUpdate = () => { tex.onUpdate = null; tex.image.data = null; }; // phones: the graphics card has it now
  while (props.length < 24) props.push(new THREE.Vector4(.8, 0, 0, 0));
  const env = { ctx, place, tex, names, props, grime: names[grime] ?? 0, low: ctx.quality === 0, mats: new Set() };
  env.time = TIME; env.solid = (state) => solid(env, state); env.halo = haloMaterial(env); env.shared = solid(env, { house: { value: new THREE.Vector4(1, 1, 0, 0) } });
  crowdFor(ctx, env); env.keep = (kit, mat) => env.crowd ? env.crowd.prepare(kit, mat) : kit; // phones: copies a finished kit into the shared buffers (crowd.js)
  // phones: a place that was left gives everything back (route.js asks the place, the place asks its env). Only when none of its houses stand any more
  env.drop = () => { env.crowd?.dispose(); tex.dispose(); env.halo.dispose(); env.shared.dispose(); for (const s of env.pool || []) { s.mat.dispose(); s.depth?.dispose(); } env.pool = null; };
  return env;
}

// state.house = {x: dressed 0..1, y: window power, z: shabby 0..1, w: extra flash}
function solid(env, state) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, emissive: 0xffffff, emissiveIntensity: 1 }); // emissive is the master dimmer for everything that shines
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { pkLayers: { value: env.tex }, pkProps: { value: env.props }, pkHouse: state.house, pkTime: TIME, pkGrimeL: { value: env.grime } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 aUvl; attribute vec4 aGlow; varying vec3 vUvl; varying vec3 vGlo; varying vec3 vLp; uniform vec4 pkHouse; uniform float pkTime;${env.low ? '\nvarying vec4 vHouse; vec4 pkH; vec4 pkU(){ return pkHouse; }\n#define pkHouse pkH' : ''}`)
      .replace('#include <batching_vertex>', env.low ? BATCH_VERTEX + `
#ifdef USE_BATCHING
  vHouse = vec4(floor(bHouse.x) / 255., bHouse.y, fract(bHouse.x) * 1.0101, bHouse.z); pkH = vec4(vHouse.xyz, 0.);
#else
  vHouse = pkH = pkU();
#endif` : '#include <batching_vertex>')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vUvl = aUvl; vLp = position; { float md = floor(aGlow.w), ph = fract(aGlow.w); vec3 gc = aGlow.rgb;
        if (md < .5) gc *= pkHouse.x;
        else if (md < 1.5) gc *= pkHouse.y * mix(vec3(.5, .62, .2) * (ph > .62 ? .75 : .1), vec3(1.), pkHouse.x);
        else if (md < 2.5) gc *= pkHouse.x * (.7 + .3 * sin(pkTime * (1.5 + ph * 4.) + ph * 60.));
        else if (md < 3.5) gc *= mix(.12 + .5 * step(.35, fract(sin(floor(pkTime * 9. + ph * 7.)) * 43.7)), 1., pkHouse.x);
        vGlo = gc * (1. + pkHouse.w); }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      precision highp sampler2DArray; uniform sampler2DArray pkLayers; uniform vec4 pkProps[24]; uniform vec4 pkHouse; uniform float pkGrimeL; varying vec3 vUvl; varying vec3 vGlo; varying vec3 vLp;${env.low ? '\nvarying vec4 vHouse;\n#define pkHouse vHouse' : ''}`)
      .replace('#include <map_fragment>', `vec4 tx = texture(pkLayers, vUvl); vec4 lp = pkProps[int(vUvl.z + .5)]; diffuseColor.rgb *= tx.rgb;
      if (pkHouse.z > .001 && lp.w < .5) { float gn = texture(pkLayers, vec3(vLp.xy * vec2(.13, .05) + vLp.z * .09, pkGrimeL)).a; vec3 dirty = diffuseColor.rgb * mix(vec3(.3, .29, .3), vec3(.8, .8, .76), smoothstep(.38, .66, gn)); dirty = mix(dirty, vec3(dot(dirty, vec3(.33))), .3); diffuseColor.rgb = mix(diffuseColor.rgb, dirty, pkHouse.z); }`)
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normalize( vNormal )', 'normalize( dot( vNormal, vNormal ) > 1e-9 ? vNormal : vViewPosition )')) // between two corners that look opposite ways there is a spot without a direction: one broken pixel, and the glow makes a black block of it
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = lp.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = lp.y;')
      .replace('#include <normal_fragment_maps>', env.low ? '' : `if (lp.z > .01) { vec2 dx = dFdx(vUvl.xy), dy = dFdy(vUvl.xy); float fw = max(length(dx), length(dy)), amt = lp.z * .012 * clamp(1. - fw * 40., 0., 1.);
        vec2 dH = vec2(texture(pkLayers, vec3(vUvl.xy + dx, vUvl.z)).a - tx.a, texture(pkLayers, vec3(vUvl.xy + dy, vUvl.z)).a - tx.a) * amt;
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), R1 = cross(sy, normal), R2 = cross(normal, sx); float det = dot(sx, R1) * faceDirection;
        vec3 pkN = abs(det) * normal - sign(det) * (dH.x * R1 + dH.y * R2); float pkL = length(pkN); if (pkL > 1e-12) normal = pkN / pkL; }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= diffuseColor.rgb * vGlo * (lp.w > .5 ? tx.a : 1.);\n#include <emissivemap_fragment>');
  };
  m.customProgramCacheKey = () => 'places-solid' + (env.low ? '0' : '1');
  return m;
}

// a landmark that stands on its own
export const scrap = (o) => o?.traverse((m) => { m.geometry?.dispose(); for (const q of [].concat(m.material || [])) q.dispose(); });

let glowTex = null;
function haloMaterial(env) {
  if (!glowTex) { const n = 64, d = new Uint8Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const q = Math.min(1, Math.hypot(x - 31.5, y - 31.5) / 31.5), v = Math.pow(1 - q, 2.2) * 255; d.set([v, v, v, 255], (y * n + x) * 4); } glowTex = new THREE.DataTexture(d, n, n); glowTex.magFilter = glowTex.minFilter = THREE.LinearFilter; glowTex.needsUpdate = true; }
  const m = new THREE.MeshBasicMaterial({ map: glowTex, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <fog_fragment>', '#ifdef USE_FOG\n float ff = exp(-fogDensity * fogDensity * vFogDepth * vFogDepth); gl_FragColor.rgb *= ff;\n#endif'); };
  m.customProgramCacheKey = () => 'places-halo';
  return m;
}

// ------------------------------------------------------------------ geometry builder
// Phones: every shape also says how it looks from 24, 54 and 104 m (crowd.js picks). One pixel is 2, 5 and 9 cm there: how far the surface may move, how far its colour may, the smallest thing and the thinnest pole that is
// still drawn, the thinnest board that keeps its edges, the widest soft edge that turns sharp. Triangles pushed straight into b.I are taken over as they are.
const SHADE = 3, FAR = [{ move: .035, tone: .12, small: .06, pole: .02, slit: .03, bevel: .07 }, { move: .1, tone: .3, small: .15, pole: .06, slit: .08, bevel: .2 }, { move: .26, tone: .7, small: .32, pole: .14, slit: .16, bevel: 9 },
  { move: .1, tone: 9, small: .12, pole: .05, slit: 0, bevel: 9 }]; // and the last one for the shadow map: closed on all sides
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
export class Builder {
  constructor(env, seed = 1) {
    this.env = env; this.r = makeRng(seed); this.P = []; this.N = []; this.U = []; this.C = []; this.G = []; this.parts = {}; this.H = {}; this.m = new THREE.Matrix4(); this.st = [];
    this.lights = []; this.eaves = []; this.warp = null; this.S = {}; this.far = !!env.low; this.lay = 0; this.sc = 1; this.col = [1, 1, 1]; this.glow = null; this.base = 1; this.part('body');
  }
  part(n) { this.I = this.parts[n] || (this.parts[n] = []); this.cur = n; return this; }
  // current paint: layer name, tint, metres per texture repeat
  mat(layer, col = 0xffffff, sc = 2.5) { this.lay = this.env.names[layer] ?? 0; this.col = rgb(col); this.sc = sc; this.glow = null; return this; }
  tint(col) { this.col = rgb(col); return this; }
  shine(k, mode = 2, ph) { this.glow = Array.isArray(k) ? [...k, mode] : [k, k, k, mode]; this.ph = ph; return this; }
  push(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) { this.st.push(this.m.clone()); _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.setScalar(s)); this.m.multiply(_m); return this; }
  pop() { this.m = this.st.pop(); return this; }
  v(x, y, z, nx, ny, nz, u, w) {
    const e = this.m.elements; let X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14];
    let a = e[0] * nx + e[4] * ny + e[8] * nz, b = e[1] * nx + e[5] * ny + e[9] * nz, c = e[2] * nx + e[6] * ny + e[10] * nz; const L = Math.hypot(a, b, c) || 1; a /= L; b /= L; c /= L;
    if (this.warp) { const q = this.warp(X, Y, Z); X = q[0]; Y = q[1]; Z = q[2]; }
    this.P.push(X, Y, Z); this.N.push(a, b, c); this.U.push(u, w, this.lay);
    if (this.glow) { this.C.push(this.col[0], this.col[1], this.col[2]); const g = this.glow; this.G.push(g[0], g[1], g[2], g[3] + (this.ph ?? .5) * .98); }
    else {
      // painted light: cool and dark at the bottom, warm and light at the top, dark under eaves and undersides
      const t = sstep(-.4, 4.2, Y); let f = this.base ? lerp(.58, 1, t) + .1 * sstep(5, 11, Y) : 1; if (b > .4) f *= 1.05; else if (b < -.35) f *= .55;
      if (Math.abs(b) < .6) for (const ev of this.eaves) { const d = ev - Y; if (d >= -.02 && d < 1.3) f *= lerp(.6, 1, sstep(0, 1.3, d)); }
      f *= .965 + .07 * hash(X * 7 + 91, Y * 5 + Z * 11);
      this.C.push(this.col[0] * f * lerp(.86, 1.05, t), this.col[1] * f * lerp(.9, 1.01, t), this.col[2] * f * lerp(1.07, .96, t));
      let r = 0, g = 0, bl = 0; for (const l of this.lights) { const dx = l.x - X, dy = l.y - Y, dz = l.z - Z, d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d > l.r) continue; const k = (1 - d / l.r) ** 2 * (.3 + .7 * Math.max(0, (dx * a + dy * b + dz * c) / (d + .001))); r += l.c[0] * k; g += l.c[1] * k; bl += l.c[2] * k; }
      this.G.push(r, g, bl, .5);
    }
    return this.P.length / 3 - 1;
  }
  tri(a, b, c) { this.I.push(a, b, c); }
  alt(from, far) { (this.S[this.cur] || (this.S[this.cur] = [])).push([from, this.I.length, far]); }
  reach(base) { const P = this.P, a = [9e9, 9e9, 9e9, -9e9, -9e9, -9e9]; for (let i = base * 3; i < P.length; i += 3) for (let k = 0; k < 3; k++) { const v = P[i + k]; if (v < a[k]) a[k] = v; if (v > a[k + 3]) a[k + 3] = v; } return Math.max(a[3] - a[0], a[4] - a[1], a[5] - a[2]); }
  // a surface of rows and columns with as few of them as the distance forgives
  thin(from, base, nu, nv, flip = false, closed = false) {
    const { P, C, G } = this, w = nu + 1, size = this.reach(base), lit = this.glow ? .5 : 1, own = this.I.slice(from), memo = {}; let far2 = 0, tone = 0;
    const off = (a, b, q, t) => { const A = (base + a) * 3, B = (base + b) * 3, Q = (base + q) * 3; let d = 0, c = 0; for (let k = 0; k < 3; k++) { const e = P[A + k] + (P[B + k] - P[A + k]) * t - P[Q + k]; d += e * e; const f = Math.abs(C[A + k] + (C[B + k] - C[A + k]) * t - C[Q + k]); if (f > c) c = f; if (!this.glow) { const u = (base + a) * 4 + k, v = (base + b) * 4 + k, x = (base + q) * 4 + k, g = Math.abs(G[u] + (G[v] - G[u]) * t - G[x]) * C[Q + k] * .6; if (g > c) c = g; } } if (d > far2) far2 = d; if (c > tone) tone = c; };
    const err = (rows, n) => { const id = (rows ? 'r' : 'c') + n; if (memo[id]) return memo[id]; const N = rows ? nv : nu, M = rows ? nu : nv, s = rows ? w : 1, o = rows ? 1 : w; far2 = tone = 0; for (let k = 0; k < n; k++) { const a = Math.round(k * N / n), b = Math.round((k + 1) * N / n); for (let q = a + 1; q < b; q++) for (let j = 0; j <= M; j++) off(a * s + j * o, b * s + j * o, q * s + j * o, (q - a) / (b - a)); } return memo[id] = [Math.sqrt(far2), tone]; };
    const wide = closed && nu > 2 ? err(false, 1)[0] : 9, cut = (rows, F, min) => { const N = rows ? nv : nu; for (let n = Math.min(N, min); n < N; n++) { const e = err(rows, n); if (e[0] <= F.move * .9 && e[1] <= F.tone * .6 * (1 + F.small * 6 / size)) return n; } return N; };
    this.alt(from, FAR.map((F) => { if (size < F.small * lit || wide < F.pole * lit) return []; const a = cut(false, F, closed ? 3 : 1), b = cut(true, F, 1); if (a === nu && b === nv) return own; const out = []; for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const i0 = Math.round(i * nu / a), i1 = Math.round((i + 1) * nu / a), j0 = Math.round(j * nv / b) * w, j1 = Math.round((j + 1) * nv / b) * w, A = base + j0 + i0, B = base + j0 + i1, D = base + j1 + i0, E = base + j1 + i1; const T = (x, y, z) => { if (!this.same(x, y) && !this.same(y, z) && !this.same(x, z)) out.push(x, y, z); }; if (flip) { T(A, E, B); T(A, D, E); } else { T(A, B, E); T(A, E, D); } } return out; }));
  }
  same(a, b) { const P = this.P; a *= 3; b *= 3; return Math.abs(P[a] - P[b]) + Math.abs(P[a + 1] - P[b + 1]) + Math.abs(P[a + 2] - P[b + 2]) < 1e-5; }
  light(x, y, z, hex, k = 1, r = 3) { this.lights.push({ x, y, z, c: mul(rgb(hex), k), r }); return this; }
  // flat panel: origin + u vector + v vector, normal = u x v; o.uv = [u0, v0, u1, v1] fixes the texture window
  panel(o, U, V, nu = 1, nv = 1, opt = {}) {
    const lu = Math.hypot(...U), lv = Math.hypot(...V), n = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]], uv = opt.uv, base = this.P.length / 3, off = opt.off || [0, 0], from = this.I.length;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const s = i / nu, t = j / nv; let u = uv ? lerp(uv[0], uv[2], s) : (s * lu + off[0]) / this.sc, w = uv ? lerp(uv[1], uv[3], t) : (t * lv + off[1]) / this.sc; if (opt.rot) [u, w] = [w, u];
      this.v(o[0] + U[0] * s + V[0] * t, o[1] + U[1] * s + V[1] * t, o[2] + U[2] * s + V[2] * t, n[0], n[1], n[2], u, w); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 2, d = a + nu + 1; this.I.push(a, b, c, a, c, d); }
    if (this.far) this.thin(from, base, nu, nv); return this;
  }
  // box with softened edges (24 vertices, 44 triangles); b = bevel, no = faces to leave out (l r t b f k)
  box(cx, cy, cz, w, h, d, { b = .04, no = '', rot = false } = {}) {
    const X = w / 2, Y = h / 2, Z = d / 2; b = Math.min(b, X * .9, Y * .9, Z * .9); const id = {}, s = this.sc, from = this.I.length, flat = [];
    const F = [['r', [1, 0, 0]], ['l', [-1, 0, 0]], ['t', [0, 1, 0]], ['b', [0, -1, 0]], ['f', [0, 0, 1]], ['k', [0, 0, -1]]];
    for (const [k, n] of F) { if (no.includes(k)) continue; const q = [];
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { let x, y, z, u, v; if (n[0]) { x = n[0] * X; y = j * (Y - b); z = -n[0] * i * (Z - b); u = -n[0] * z; v = y; } else if (n[1]) { y = n[1] * Y; x = i * (X - b); z = -n[1] * j * (Z - b); u = x; v = -n[1] * z; } else { z = n[2] * Z; x = n[2] * i * (X - b); y = j * (Y - b); u = n[2] * x; v = y; }
        const U = (u + cx) / s, V = (v + cy) / s, ix = this.v(cx + x, cy + y, cz + z, ...n, rot ? V : U, rot ? U : V); q.push(ix); if (this.far && b > .001) flat.push([k, n, i, j]); id[k + (x > 0 ? 1 : 0) + (y > 0 ? 1 : 0) + (z > 0 ? 1 : 0)] = ix; }
      this.I.push(q[0], q[1], q[2], q[0], q[2], q[3]); }
    if (b > .001) { const E = (a, b2, c, d2) => { if (a === undefined || b2 === undefined || c === undefined || d2 === undefined) return; this.I.push(a, b2, c, a, c, d2); };
      for (const y of [0, 1]) { const t = y ? 't' : 'b', o = (q) => y ? q : [q[1], q[0], q[3], q[2]]; E(...o([id['f0' + y + 1], id['f1' + y + 1], id[t + 1 + y + 1], id[t + 0 + y + 1]])); E(...o([id['r1' + y + 1], id['r1' + y + 0], id[t + 1 + y + 0], id[t + 1 + y + 1]])); E(...o([id['k1' + y + 0], id['k0' + y + 0], id[t + 0 + y + 0], id[t + 1 + y + 0]])); E(...o([id['l0' + y + 0], id['l0' + y + 1], id[t + 0 + y + 1], id[t + 0 + y + 0]])); }
      E(id.f101, id.r101, id.r111, id.f111); E(id.r100, id.k100, id.k110, id.r110); E(id.k000, id.l000, id.l010, id.k010); E(id.l001, id.f001, id.f011, id.l011);
      const C3 = (a, b2, c) => { if (a !== undefined && b2 !== undefined && c !== undefined) this.I.push(a, b2, c); };
      C3(id.f111, id.r111, id.t111); C3(id.r110, id.k110, id.t110); C3(id.k010, id.l010, id.t010); C3(id.l011, id.f011, id.t011); C3(id.r101, id.f101, id.b101); C3(id.k100, id.r100, id.b100); C3(id.l000, id.k000, id.b000); C3(id.f001, id.l001, id.b001); }
    if (this.far) this.block(from, cx, cy, cz, X, Y, Z, b, no, rot, flat); return this;
  }
  // the same box from far away: sharp corners, then no ends on sticks and no edges on boards
  block(from, cx, cy, cz, X, Y, Z, b, no, rot, flat) {
    const own = this.I.slice(from), e = this.m.elements, k = Math.hypot(e[0], e[1], e[2]), D = [X * 2 * k, Y * 2 * k, Z * 2 * k], big = Math.max(...D), lit = this.glow ? .5 : 1, s = this.sc; let sharp = null;
    const corners = () => { if (sharp) return sharp; sharp = {}; if (!flat.length) { let i = 0; for (const f of 'rltbfk') if (!no.includes(f)) { sharp[f] = own.slice(i, i + 6); i += 6; } return sharp; }
      for (const [f, n, i, j] of flat) { let x, y, z, u, v; if (n[0]) { x = n[0] * X; y = j * Y; z = -n[0] * i * Z; u = -n[0] * z; v = y; } else if (n[1]) { y = n[1] * Y; x = i * X; z = -n[1] * j * Z; u = x; v = -n[1] * z; } else { z = n[2] * Z; x = n[2] * i * X; y = j * Y; u = n[2] * x; v = y; } const U = (u + cx) / s, V = (v + cy) / s; (sharp[f] || (sharp[f] = [])).push(this.v(cx + x, cy + y, cz + z, ...n, rot ? V : U, rot ? U : V)); }
      for (const f in sharp) { const q = sharp[f]; sharp[f] = [q[0], q[1], q[2], q[0], q[2], q[3]]; } return sharp; };
    this.alt(from, FAR.map((F) => { if (big < F.small * lit) return []; if (b * k > F.bevel) return own; const slim = D.map((d) => d < F.slit * lit), n = slim[0] + slim[1] + slim[2]; if (n > 1 && Math.max(...D.filter((d, i) => slim[i])) < F.pole * lit) return []; const c = corners(), out = [];
      for (const f in c) { const a = 'rl'.includes(f) ? 0 : 'tb'.includes(f) ? 1 : 2; if (n === 1 && !slim[a]) continue; if (n > 1 && !slim[a]) continue; out.push(...c[f]); } return out; }));
  }
  // smooth surface from fn(s, t) -> [x, y, z], s and t in 0..1; uvm = [metres along s, metres along t]
  grid(nu, nv, fn, { uvm = [1, 1], flip = false, uv = null } = {}) {
    const from = this.I.length, w = nu + 1, pts = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(fn(i / nu, j / nv)); const base = this.P.length / 3, at = (i, j) => pts[clamp(j, 0, nv) * w + clamp(i, 0, nu)], k = flip ? -1 : 1;
    const closed = (() => { const a = pts[0], b = pts[nu]; return nv > 0 && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-5 && Math.hypot(...pts[w * (nv >> 1)].map((q, z) => q - pts[w * (nv >> 1) + nu][z])) < 1e-5; })();
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = at(i, j); let a = closed && i === 0 ? at(nu - 1, j) : at(i - 1, j), b = closed && i === nu ? at(1, j) : at(i + 1, j), c = at(i, j - 1), d = at(i, j + 1);
      let U = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], V = [d[0] - c[0], d[1] - c[1], d[2] - c[2]]; if (Math.hypot(...U) < 1e-6) { const e = at(i, j === 0 ? 1 : j - 1), f = at(i + 1, j === 0 ? 1 : j - 1), q = at(i - 1, j === 0 ? 1 : j - 1); U = [f[0] - q[0], f[1] - q[1], f[2] - q[2]]; }
      const n = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]];
      this.v(p[0], p[1], p[2], n[0] * k, n[1] * k, n[2] * k, uv ? lerp(uv[0], uv[2], i / nu) : i / nu * uvm[0] / this.sc, uv ? lerp(uv[1], uv[3], j / nv) : j / nv * uvm[1] / this.sc); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * w + i, b = a + 1, c = a + w + 1, d = a + w; if (flip) this.I.push(a, c, b, a, d, c); else this.I.push(a, b, c, a, c, d); }
    if (this.far) this.thin(from, base, nu, nv, flip, closed); return this;
  }
  // profile [[radius, y], ...] from bottom to top, spun around Y
  lathe(cx, cy, cz, prof, n = 10, { sx = 1, sz = 1, uvm = null } = {}) { const R = Math.max(...prof.map((p) => p[0])), k = prof.length - 1; return this.grid(n, k, (s, t) => { const p = prof[Math.round(t * k)], a = -s * TAU; return [cx + Math.sin(a) * p[0] * -sx, cy + p[1], cz + Math.cos(a) * p[0] * sz]; }, { uvm: uvm || [R * TAU, Math.abs(prof[k][1] - prof[0][1])] }); }
  cyl(cx, cy, cz, r0, r1, h, n = 8, cap = true) { this.grid(n, 1, (s, t) => { const a = s * TAU, q = t ? r1 : r0; return [cx + Math.sin(a) * q, cy + t * h, cz + Math.cos(a) * q]; }, { uvm: [r0 * TAU, h] }); if (cap && r1 > .001) this.disc(cx, cy + h, cz, r1, n); return this; }
  disc(cx, cy, cz, r, n = 8, up = 1) { const from = this.I.length, c = this.v(cx, cy, cz, 0, up, 0, cx / this.sc, cz / this.sc); let a = null, f = null; for (let i = 0; i <= n; i++) { const t = i / n * TAU, x = cx + Math.sin(t) * r, z = cz + Math.cos(t) * r, b = this.v(x, cy, z, 0, up, 0, x / this.sc, z / this.sc); if (a !== null) up > 0 ? this.I.push(c, a, b) : this.I.push(c, b, a); a = b; }
    if (this.far) { const own = this.I.slice(from), size = this.reach(c), R = size / 2, k = (i, m) => c + 1 + Math.round(i * n / m); this.alt(from, FAR.map((F) => { if (size < F.small * (this.glow ? .5 : 1)) return []; let m = 3; while (m < n && R * (1 - Math.cos(Math.PI / m)) > F.move * .9) m++; if (m >= n) return own; const o = []; for (let i = 0; i < m; i++) up > 0 ? o.push(c, k(i, m), k(i + 1, m)) : o.push(c, k(i + 1, m), k(i, m)); return o; })); } return this; }
  ball(cx, cy, cz, r, n = 8, m = 5, { sy = 1, sx = 1, sz = 1 } = {}) { const p = []; for (let i = 0; i <= m; i++) { const t = i / m * Math.PI; p.push([Math.sin(t) * r, -Math.cos(t) * r * sy]); } return this.lathe(cx, cy, cz, p, n, { sx, sz }); }
  // lumpy soft mound (snow, bushes, sand): half ellipsoid with noise
  mound(cx, cy, cz, rx, ry, rz, n = 10, m = 4, amp = .16, seed = 3) { return this.grid(n, m, (s, t) => { const a = s % 1 * TAU, e = t * Math.PI / 2, k = 1 + (noise2(Math.sin(a) * 1.7 + seed * 9, Math.cos(a) * 1.7 + t * 2.3 + seed) - .5) * 2 * amp * (1 - t * .6); return [cx + Math.sin(a) * Math.cos(e) * rx * k, cy + Math.sin(e) * ry * (1 + (k - 1) * .5), cz + Math.cos(a) * Math.cos(e) * rz * k]; }, { uvm: [rx * TAU, ry * 1.6] }); }
  // polygon in the XY plane pushed along Z, flat sides
  prism(poly, z0, z1, { caps = 3, sides = true, smooth = false } = {}) {
    const n = poly.length, area = poly.reduce((s, p, i) => { const q = poly[(i + 1) % n]; return s + p[0] * q[1] - q[0] * p[1]; }, 0), pts = area < 0 ? [...poly].reverse() : poly;
    const tris = THREE.ShapeUtils.triangulateShape(pts.map((p) => new THREE.Vector2(p[0], p[1])), []);
    if (caps & 1) { const b = this.P.length / 3; for (const p of pts) this.v(p[0], p[1], z1, 0, 0, 1, p[0] / this.sc, p[1] / this.sc); for (const t of tris) this.I.push(b + t[0], b + t[1], b + t[2]); }
    if (caps & 2) { const b = this.P.length / 3; for (const p of pts) this.v(p[0], p[1], z0, 0, 0, -1, -p[0] / this.sc, p[1] / this.sc); for (const t of tris) this.I.push(b + t[0], b + t[2], b + t[1]); }
    if (sides) { let run = 0; for (let i = 0; i < n; i++) { const a = pts[i], q = pts[(i + 1) % n], L = Math.hypot(q[0] - a[0], q[1] - a[1]); if (L < 1e-4) continue; this.panel([a[0], a[1], z1], [0, 0, z0 - z1], [q[0] - a[0], q[1] - a[1], 0], 1, 1, { off: [0, run] }); run += L; } }
    return this;
  }
  tube(pts, r = .03, n = 3) { const k = pts.length - 1; return this.grid(n, k, (s, t) => { const i = Math.round(t * k), p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(k, i + 1)]; const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), u = Math.abs(d.y) > .95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), x = new THREE.Vector3().crossVectors(u, d).normalize(), y = new THREE.Vector3().crossVectors(d, x), t2 = (s % 1) * TAU; return [p[0] + (x.x * Math.cos(t2) + y.x * Math.sin(t2)) * r, p[1] + (x.y * Math.cos(t2) + y.y * Math.sin(t2)) * r, p[2] + (x.z * Math.cos(t2) + y.z * Math.sin(t2)) * r]; }, { uvm: [r * 6, 1] }); }
  // puffy snow on a sloped or flat panel; lip = how far it hangs over the edge
  snow(o, U, V, T0 = .4, { nu = 8, nv = 5, lip = .16, lump = .35, seed = 1, sag = .3, side = 1 } = {}) {
    const lu = Math.hypot(...U), lv = Math.hypot(...V), u = U.map((q) => q / lu), v = V.map((q) => q / lv), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const e = (s) => .5 - .5 * Math.cos(s * Math.PI) * (1 + .0 * s), pf = (s) => Math.pow(1 - Math.pow(Math.abs(s * 2 - 1), 6), .5);
    return this.grid(nu, nv, (s, t) => { const a = e(s), b = e(t), edge = pf(a) * pf(b), nz = noise2(a * lu * .8 + seed * 17, b * lv * .8 + seed * 5), h = T0 * edge * (1 - lump * .5 + lump * nz) - (edge < .01 ? .04 : 0); const wob = (noise2(a * lu * 1.3 + seed * 3, seed) - .5) * lip * 2.2, x = (a - .5) * (lu + lip * 2) + lu / 2, y = b * (lv + (lip + wob)) - (lip + wob) * (1 - b * .0);
      const dr = t < .01 ? sag * T0 : 0; return [o[0] + u[0] * x + v[0] * y + n[0] * h, o[1] + u[1] * x + v[1] * y + n[1] * h - dr, o[2] + u[2] * x + v[2] * y + n[2] * h]; }, { uvm: [lu, lv] });
  }
  bulb(x, y, z, r, hex, k = 4, ph = this.r()) { const c = rgb(hex); const keep = [this.lay, this.col, this.glow, this.ph]; this.lay = this.env.names.plain ?? 0; this.col = [c[0] + .04, c[1] + .04, c[2] + .04]; this.glow = [k, k, k, 2]; this.ph = ph;
    const i = [this.v(x, y - r * 1.25, z, 0, -1, 0, 0, 0), this.v(x + r, y, z, 1, 0, 0, 0, 0), this.v(x, y, z + r, 0, 0, 1, 0, 0), this.v(x - r, y, z, -1, 0, 0, 0, 0), this.v(x, y, z - r, 0, 0, -1, 0, 0), this.v(x, y + r, z, 0, 1, 0, 0, 0)];
    const from = this.I.length; for (let q = 0; q < 4; q++) { const a = i[1 + q], b = i[1 + (q + 1) % 4]; this.I.push(i[0], a, b, i[5], b, a); }
    if (this.far) { const tetra = (s) => { const [A, B, D, E] = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([X, Y]) => this.v(x + X * s, y + Y * s, z + X * Y * s, X, Y, X * Y, 0, 0)); return [A, D, B, A, B, E, A, E, D, B, D, E]; }, m = tetra(r * .88), odd = (this.bulbs = (this.bulbs || 0) + 1) % 2; this.alt(from, [this.I.slice(from), m, odd ? tetra(r * 1.25) : [], []]); } // far away: four triangles, then every second one and bigger
    [this.lay, this.col, this.glow, this.ph] = keep; return this; }
  // string of lights through points with a little sag; also a dark wire
  string(pts, { gap = .55, sag = .12, r = .085, cols = BULBS, k = 4.5, wire = true, seed = 0 } = {}) {
    let n = seed; for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), c = Math.max(1, Math.round(L / gap)), at = (t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - Math.sin(t * Math.PI) * sag * Math.min(4, L) * .35, lerp(a[2], b[2], t)];
      if (wire) { this.mat('plain', 0x14351f); const w = []; const s = Math.max(1, Math.min(8, Math.ceil(L / 1.6))); for (let j = 0; j <= s; j++) w.push(at(j / s)); this.tube(w, .025, 3); }
      for (let j = i ? 1 : 0; j <= c; j++) { const p = at(j / c); this.bulb(p[0], p[1] - r, p[2], r, cols[n++ % cols.length], k); } }
    return this;
  }
  // additive light card (goes into its own draw): centre, u half vector, v half vector, colour, strength
  halo(name, c, U, V, hex, k = 1) { const H = this.H[name] || (this.H[name] = { p: [], u: [], c: [], i: [] }), e = this.m.elements, b = H.p.length / 3, q = mul(rgb(hex), k); for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const x = c[0] + U[0] * s + V[0] * t, y = c[1] + U[1] * s + V[1] * t, z = c[2] + U[2] * s + V[2] * t; H.p.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]); H.u.push((s + 1) / 2, (t + 1) / 2); H.c.push(...q); } H.i.push(b, b + 1, b + 2, b, b + 2, b + 3); return this; }
  pool(name, x, z, rx, rz, hex, k = .5, y = .1) { return this.halo(name, [x, y, z], [rx, 0, 0], [0, 0, -rz], hex, k); }
  present(x, y, z, s, ry, wrapc, rib) { this.push(x, y, z, ry); const h = s * this.r.range(.7, 1.15), g = this.glow, w = rgb(wrapc), rb = rgb(rib); this.mat('plain', w, 1).box(0, h / 2, 0, s, h, s, { b: .05 * s, no: 'b' }); this.mat('plain', rb, 1).box(0, h / 2 + .01, 0, s * .2, h + .03, s * 1.03, { b: 0, no: 'b' }).box(0, h / 2 + .012, 0, s * 1.03, h + .034, s * .2, { b: 0, no: 'b' }); for (const q of [-1, 1]) { this.push(q * s * .16, h + s * .1, 0, 0, 0, q * .6); this.box(0, 0, 0, s * .3, s * .16, s * .14, { b: .03 }); this.pop(); } this.pop(); return this; }
  heap(x, y, z, w, d, n, big = .8, seed = 1) { const r = makeRng(seed * 991 + 7), W = [0xd8232a, 0x1f8a4c, 0x7b3fc4, 0xffc33a, 0x2a7de0, 0xf2f0ea, 0xe0418f], R = [0xffd36b, 0xfff4d8, 0xd8232a, 0x1f8a4c]; for (let i = 0; i < n; i++) { const a = r() * TAU, q = Math.sqrt(r()), s = big * r.range(.55, 1.15); this.present(x + Math.cos(a) * q * w / 2, y + (1 - q) * w * .32 * r(), z + Math.sin(a) * q * d / 2, s, r() * 3, r.pick(W), r.pick(R)); } return this; }
  fewer(n, L, o) { const I = this.parts[n]; let at = 0; for (const [a, b, far] of this.S[n] || []) { while (at < a) o.push(I[at++]); const f = far[L]; for (let i = 0; i < f.length; i++) o.push(f[i]); at = b; } while (at < I.length) o.push(I[at++]); return o; }
  // what is never seen from the sleigh: undersides from far away, and the back of a sleeping house
  facing(P, I, L, home) {
    const o = []; for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.sqrt(x * x + y * y + z * z);
      if (l < 1e-9 || L && y < -.97 * l || home && z < -.82 * l && y < .2 * l) continue; o.push(I[i], I[i + 1], I[i + 2]); } return new Uint32Array(o);
  }
  tris(n) { return (this.parts[n]?.length || 0) / 3; }
  finish() {
    const at = { position: new THREE.Float32BufferAttribute(this.P, 3), normal: new THREE.Float32BufferAttribute(this.N, 3), color: new THREE.Float32BufferAttribute(this.C, 3), aUvl: new THREE.Float32BufferAttribute(this.U, 3), aGlow: new THREE.Float32BufferAttribute(this.G, 4) }, big = this.P.length / 3 > 65535, node = this.far && this.parts.chimney ? new Uint8Array(this.P.length / 3).fill(255) : null; let sph = null; if (node) for (const n in this.parts) if (n in PART) for (const i of this.parts[n]) node[i] = PART[n]; this.P = this.N = this.U = this.C = this.G = []; // copied above: let the plain arrays go
    const geo = (...names) => { const idx = []; for (const n of names) if (this.parts[n]) for (const i of this.parts[n]) idx.push(i); if (!idx.length) return null; const g = new THREE.BufferGeometry(); for (const k in at) g.setAttribute(k, at[k]); g.setIndex(new THREE.BufferAttribute(big ? new Uint32Array(idx) : new Uint16Array(idx), 1)); if (!sph) { g.computeBoundingSphere(); sph = g.boundingSphere; } g.boundingSphere = sph; if (this.far) g.lod = FAR.map((_, L) => { const o = []; for (const n of names) if (this.parts[n]) this.fewer(n, L, o); return L === SHADE ? new Uint32Array(o) : this.facing(at.position.array, o, L, names.length > 3); }); if (node && names.length > 3) { g.node = node; g.whole = [0, 1, 2].map((L) => { const o = []; for (const n of names) if (this.parts[n]) this.fewer(n, L, o); return o; }); } return g; };
    const halo = (n) => { const H = this.H[n]; if (!H) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(H.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(H.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(H.c, 3)); g.setIndex(H.i); g.computeBoundingSphere(); return g; };
    const full = new Set(Object.keys(this.parts).filter((n) => this.parts[n].length));
    return { geo, halo, far: this.far, has: (n) => full.has(n), free: () => { this.parts = {}; this.S = {}; this.H = {}; at.position = at.normal = at.color = at.aUvl = at.aGlow = null; }, tris: Object.fromEntries(Object.entries(this.parts).map(([k, v]) => [k, v.length / 3])) };
  }
}

// ------------------------------------------------------------------ from a finished set of geometry to a House
// set: {g: builder.finish(), eave, ridge, w, d, chim:[x,y,z] pivot, top:[x,y,z] mouth, doors:[{hinge:[x,y,z], pos, dir, swing}], windows:[{pos, dir, w, h}]}
// builder parts: body, roof, snow, chimney, door0.., nice, niceR (rides on the roof), naughty, naughtyR; halo cards 'nice' and 'naughty'
const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const STILL = ['body', 'roof', 'snow', 'chimney'], PART = { body: 0, door0: 1, roof: 2, snow: 3, chimney: 4, nice: 5, niceR: 6, naughty: 7, naughtyR: 8 }; // PART: the numbers houseBase.js knows (9 = never moves)
function geos(set) {
  if (set.geos) return set.geos; const G = set.g, d = set.doors.map((_, i) => 'door' + i), o = {};
  o.idle = [G.geo(...STILL, ...d, 'nice', 'niceR'), G.geo(...STILL, ...d, 'naughty', 'naughtyR')];
  if (!G.far) for (const n of [...STILL, ...d, 'nice', 'niceR', 'naughty', 'naughtyR']) o[n] = G.geo(n); o.haloNice = G.halo('nice'); o.haloNaughty = G.halo('naughty'); if (G.far) G.free(); return set.geos = o;
}
// phones: walls, windows and cards of every kind of house of a place go into the shared buffers behind the loading screen
export async function keepSets(ctx, env, sets) { const crowd = env.crowd; if (crowd) for (const s of sets) { ready(crowd, geos(s)); await nextTick(); } return sets; }
function ready(crowd, G) { if (G.kept) return G; G.kept = true; crowd.prepare({ a: { solid: G.idle[0], halo: G.haloNice, raw: 'halo' }, b: { solid: G.idle[1], halo: G.haloNaughty, raw: 'halo' } }); G.act = G.idle.map((g) => crowd.own(g)); return G; }
export function makeHouse(ctx, env, set, House, { seed = 1, naughty = false, info = {} }) {
  let slot = env.pool?.pop(); if (!slot) { const state = { house: { value: new THREE.Vector4(1, 1, 0, 0) } }; slot = { state, mat: env.solid(state) }; if (env.crowd) slot.mat.hdParts = true; }
  const { mat, state } = slot, crowd = env.crowd, G = crowd ? ready(crowd, geos(set)) : geos(set), root = new THREE.Group(), parted = [];
  const mesh = (geo, x = 0, y = 0, z = 0, cast = true) => { if (!geo) return null; const m = new THREE.Mesh(geo, mat); m.position.set(-x, -y, -z); m.castShadow = cast; m.receiveShadow = true; m.visible = false; parted.push(m); return m; };
  const group = (parent, x, y, z, ...kids) => { const g = new THREE.Group(); g.position.set(x, y, z); for (const k of kids) if (k) g.add(k); parent.add(g); return g; };
  let act = null; const idle = crowd ? { visible: true, geometry: G.idle[0] } : new THREE.Mesh(G.idle[0], mat), home = crowd?.home(root, mat, state.house.value); if (home) { home.geo = G.idle[0]; home.halo = G.haloNice; act = new THREE.Mesh(G.act[0][0], mat); act.name = 'act'; act.visible = false; act.castShadow = act.receiveShadow = true; act.customDepthMaterial = slot.depth ||= partDepth(); act.onBeforeShadow = crowd.toShade; act.onAfterShadow = crowd.fromShade; parted.push(act); root.add(act); } else { idle.castShadow = idle.receiveShadow = true; idle.onBeforeRender = () => { TIME.value = ctx.time; }; root.add(idle); }
  const e = set.eave, [cx, cy, cz] = set.chim, body = group(root, 0, 0, 0, mesh(G.body)), roof = group(root, 0, e, 0, mesh(G.roof, 0, e, 0)), snow = set.g.has('snow') ? group(roof, 0, 0, 0, mesh(G.snow, 0, e, 0)) : null, chimney = group(roof, cx, cy - e, cz, mesh(G.chimney, cx, cy, cz));
  const doors = set.doors.map((o, i) => ({ node: group(root, ...o.hinge, mesh(G['door' + i], ...o.hinge, false)), pos: V3(o.pos), dir: V3(o.dir), swing: o.swing ?? -1.9 }));
  const halo = (g) => { if (!g) return null; const m = new THREE.Mesh(g, env.halo); m.renderOrder = 3; return m; }, hN = halo(G.haloNice), hB = halo(G.haloNaughty);
  const nice = [group(root, 0, 0, 0, mesh(G.nice, 0, 0, 0, false), hN)], bad = [group(root, 0, 0, 0, mesh(G.naughty, 0, 0, 0, false), hB)];
  if (set.g.has('niceR')) nice.push(group(roof, 0, 0, 0, mesh(G.niceR, 0, e, 0, false))); if (set.g.has('naughtyR')) bad.push(group(roof, 0, 0, 0, mesh(G.naughtyR, 0, e, 0, false)));
  let level = 0; const cards = (on) => { if (hN) hN.visible = on; if (hB) hB.visible = on; }, split = (on) => { if (idle.visible === !on) return; idle.visible = !on; for (const m of parted) m.visible = on; if (home) { home.on = !on; cards(on); } }; if (home) cards(false);
  const detail = (d) => { const l = d < 26 ? 0 : d < 56 ? 1 : d < 104 ? 2 : 3; if (l !== level) { level = l; dress(); } }, dress = () => { act.geometry = G.act[state.house.value.z > .5 ? 1 : 0][level]; };
  // phones: a house that moves is still one mesh; every corner knows its part, every part has a matrix (houseBase.js, like the houses of Suburbia)
  const partM = home ? new Float32Array(PARTS * 16) : null, moves = home && [[0, body, null, [0, 0, 0]], [2, roof, null, [0, e, 0]], [3, snow, roof, [0, e, 0]], [4, chimney, roof, [cx, cy, cz]], ...doors.slice(0, 1).map((d, i) => [1, d.node, null, set.doors[i].hinge]), [5, nice[0], null, [0, 0, 0]], [6, nice[1], roof, [0, e, 0]], [7, bad[0], null, [0, 0, 0]], [8, bad[1], roof, [0, e, 0]]].filter((m) => m[1]);
  const pose = home ? () => { for (const [i, g, up, o] of moves) { g.updateMatrix(); if (up) _m.multiplyMatrices(up.matrix, g.matrix); else _m.copy(g.matrix); const q = _m.elements, s = g.visible ? 1 : 0; for (let r = 0; r < 3; r++) { q[12 + r] -= q[r] * o[0] + q[4 + r] * o[1] + q[8 + r] * o[2]; q[r] *= s; q[4 + r] *= s; q[8 + r] *= s; } _m.toArray(partM, i * 16); } } : null;
  if (home) { for (let i = 0; i < PARTS; i++) partM[i * 16] = partM[i * 16 + 5] = partM[i * 16 + 10] = partM[i * 16 + 15] = 1; slot.depth.uNode.value = partM; }
  const h = new House(ctx, { root, body, roof, chimney, snow, chimneyTop: V3(set.top), doors, windows: set.windows.map((w) => ({ node: null, pos: V3(w.pos), dir: V3(w.dir), w: w.w, h: w.h })), glass: mat, partM, onPose: pose, onLive: home ? (b) => { split(b); if (b) pose(); } : undefined, nice, naughty: bad, seed: seed % 9973, dims: { w: set.w, d: set.d, eave: set.eave, ridge: set.ridge }, radius: Math.hypot(set.w, set.d) / 2, holeAt: set.holeAt,
    onNaughty(n) { const off = n && !set.warm; /* set.warm: lit and clean also when naughty (hell.js) */ state.house.value.set(off ? 0 : 1, off ? .8 : 1, off ? 1 : 0, 0); idle.geometry = G.idle[n ? 1 : 0]; if (home) { home.geo = idle.geometry; home.halo = n ? G.haloNaughty : G.haloNice; dress(); } }, onLod(d) { if (home) detail(d); else idle.castShadow = d < 60; }, onReset() { split(false); if (!home) cards(true); }, release() { if (home) crowd.leave(home); (env.pool || (env.pool = [])).push(slot); } }, { ...info, naughty });
  // one draw call while nothing happens, separate moving parts as soon as something does
  const P = House.prototype; if (P._own) h._own = function () { split(true); P._own.call(h); };
  if (P.setNaughty) h.setNaughty = function (b, a) { if (a) split(true); P.setNaughty.call(h, b, a); };
  if (P.hit) h.hit = function (v, p) { const was = h.served; P.hit.call(h, v, p); if (!was && (v === 'wreck' || v === 'wrongCoal') && h.at) h.at(.5, () => cards(false)); };
  if (P.update) h.update = function (dt, t) { TIME.value = t; if (h.asleep && idle.visible) { h.view?.(dt); h._hold?.(true); return; } P.update.call(h, dt, t); if (h.asleep && !h.served && !idle.visible) { h._cleanup?.(); split(false); } };
  h.set = set; return h;
}
export async function loadHouse() { try { return (await import('../houseBase.js')).House; } catch (e) { console.info('houseBase not available', String(e).slice(0, 160)); return FallbackHouse; } }
class FallbackHouse {
  constructor(ctx, parts, info) { this.ctx = ctx; this.parts = parts; this.info = info; this.group = new THREE.Group(); this.group.add(parts.root); this.served = false; this.radius = parts.radius; this.asleep = true; this.setNaughty(info.naughty); }
  get chimney() { this.group.updateWorldMatrix(true, false); return this.parts.chimneyTop.clone().applyMatrix4(this.group.matrixWorld); }
  setNaughty(b) { this.info.naughty = !!b; for (const o of this.parts.nice) o.visible = !b; for (const o of this.parts.naughty) o.visible = !!b; this.parts.onNaughty?.(!!b, this); }
  incoming() {} hit() { this.served = true; } shock() {} update() {} dispose() { this.group.removeFromParent(); this.parts.release?.(this); }
}
// props that repeat inside one chunk: one InstancedMesh per kind, removed together
export function scatter(ctx, env, items) { // items: [[geometry, [{x, y, z, ry, s, sy}], cast, halo geometry]]
  const crowd = env.crowd, all = [], g = new THREE.Group(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const at = (o) => m4.compose(p.set(o.x, o.y || 0, o.z), q.setFromEuler(e.set(o.rx || 0, o.ry || 0, o.rz || 0)), s.set(o.s || 1, (o.sy || 1) * (o.s || 1), o.s || 1));
  if (crowd) { for (const [geo, list, cast = false, halo = null] of items) { if (!geo) continue; for (const o of list) { at(o); all.push(crowd.add(geo, env.shared, m4, { cast })); if (halo) all.push(crowd.add(halo, env.halo, m4)); } } return () => { for (const h of all.splice(0)) crowd.remove(h); }; }
  for (const [geo, list, cast = false, halo = null] of items) { if (!geo || !list.length) continue; for (const [gg, mat] of [[geo, env.shared], [halo, env.halo]]) { if (!gg) continue; const im = new THREE.InstancedMesh(gg, mat, list.length); list.forEach((o, i) => im.setMatrixAt(i, at(o))); im.frustumCulled = false; im.castShadow = cast && mat === env.shared; im.receiveShadow = mat === env.shared; if (mat === env.halo) im.renderOrder = 3; else im.onBeforeRender = () => { TIME.value = ctx.time; }; g.add(im); } }
  ctx.scene.add(g); return () => { g.removeFromParent(); g.traverse((o) => o.isInstancedMesh && o.dispose()); };
}
