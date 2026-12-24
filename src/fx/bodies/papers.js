// Six wrapping papers (alpha = foil print) and a layer of brush noise (r broad strokes, g fine strokes, b blotches), 256 x 256 each, painted on a canvas.
// The worker (core/bakery.js) paints them next to the game; browsers without a canvas there paint them on the page.
import { makeRng } from '../../core/rng.js';

const SZ = 256;
function canvas() { const c = typeof document === 'undefined' ? new OffscreenCanvas(SZ, SZ) : document.createElement('canvas'); c.width = c.height = SZ; return [c, c.getContext('2d', { willReadFrequently: true })]; }
const wrap = (g, x, y, r, fn) => { for (const ox of [-SZ, 0, SZ]) for (const oy of [-SZ, 0, SZ]) if (x + ox > -r && x + ox < SZ + r && y + oy > -r && y + oy < SZ + r) { g.save(); g.translate(x + ox, y + oy); fn(g); g.restore(); } };
const flake = (r, w) => (g) => { g.lineCap = 'round'; g.lineWidth = w; for (let i = 0; i < 6; i++) { g.save(); g.rotate(i * Math.PI / 3); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -r); g.moveTo(-r * .26, -r * .88); g.lineTo(0, -r * .62); g.lineTo(r * .26, -r * .88); g.moveTo(-r * .2, -r * .5); g.lineTo(0, -r * .3); g.lineTo(r * .2, -r * .5); g.stroke(); g.restore(); } };
const tree = (r) => (g) => { g.beginPath(); g.moveTo(0, -r); for (const [x, y] of [[.42, -.35], [.2, -.35], [.62, .2], [.3, .2], [.8, .78], [.13, .78], [.13, 1], [-.13, 1], [-.13, .78], [-.8, .78], [-.3, .2], [-.62, .2], [-.2, -.35], [-.42, -.35]]) g.lineTo(x * r, y * r); g.closePath(); g.fill(); };
const star = (r) => (g) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? r * .44 : r; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); g.fill(); };
const ball = (r) => (g) => { g.beginPath(); g.arc(0, r * .12, r * .8, 0, 7); g.fill(); g.fillRect(-r * .17, -r * .95, r * .34, r * .3); };
export function papers() {
  const rng = makeRng(4242), data = new Uint8Array(SZ * SZ * 4 * 7);
  const defs = [
    ['#b80f1b', '#d8232a', (g) => { wrap(g, 64, 64, 60, flake(50, 9)); wrap(g, 192, 192, 60, flake(50, 9)); wrap(g, 192, 64, 20, star(17)); wrap(g, 64, 192, 20, star(17)); }],
    ['#0d5133', '#1f7a4d', (g) => { wrap(g, 64, 66, 60, tree(46)); wrap(g, 192, 194, 60, tree(46)); wrap(g, 192, 62, 20, star(18)); wrap(g, 64, 190, 20, star(18)); }],
    ['#7a1c9e', '#b545dd', (g) => { wrap(g, 64, 64, 50, star(44)); wrap(g, 192, 192, 50, star(44)); wrap(g, 192, 64, 20, star(20)); wrap(g, 64, 192, 20, star(20)); }],
    ['#f3e6d8', '#fff6ea', null],
    ['#e09a1e', '#ffbf45', null],
    ['#17479f', '#2f74de', null],
  ];
  const print = [null, null, null,
    (g) => { g.save(); g.rotate(0); g.lineWidth = 34; g.strokeStyle = '#cf1a24'; for (let i = -4; i < 8; i++) { g.beginPath(); g.moveTo(i * 64 - 20, -20); g.lineTo(i * 64 + SZ + 20, SZ + 20); g.stroke(); } g.lineWidth = 5; g.strokeStyle = '#1f7a4d'; for (let i = -4; i < 8; i++) { g.beginPath(); g.moveTo(i * 64 + 32 - 20, -20); g.lineTo(i * 64 + 32 + SZ + 20, SZ + 20); g.stroke(); } g.restore(); },
    (g) => { g.fillStyle = '#c4161f'; wrap(g, 64, 64, 50, ball(40)); wrap(g, 192, 192, 50, ball(40)); g.fillStyle = '#14663f'; wrap(g, 192, 64, 40, ball(30)); wrap(g, 64, 192, 40, ball(30)); },
    (g) => { g.strokeStyle = '#eaf4ff'; wrap(g, 64, 64, 60, flake(48, 9)); wrap(g, 192, 192, 60, flake(48, 9)); g.fillStyle = '#eaf4ff'; for (const [x, y] of [[192, 64], [64, 192], [128, 128], [0, 0]]) wrap(g, x, y, 12, (q) => { q.beginPath(); q.arc(0, 0, 9, 0, 7); q.fill(); }); }];
  const strokes = (g, n, cols, a, l0, l1, w0, w1) => { g.lineCap = 'round'; for (let i = 0; i < n; i++) { const x = rng() * SZ, y = rng() * SZ, l = rng.range(l0, l1), t = .5 + (rng() - .5) * 1.1, col = rng.pick(cols), w = rng.range(w0, w1), al = a * rng.range(.4, 1), b = (rng() - .5) * l * .4; wrap(g, x, y, l + w, (q) => { q.globalAlpha = al; q.strokeStyle = col; q.lineWidth = w; q.beginPath(); q.moveTo(-Math.cos(t) * l / 2, -Math.sin(t) * l / 2); q.quadraticCurveTo(b * -Math.sin(t), b * Math.cos(t), Math.cos(t) * l / 2, Math.sin(t) * l / 2); q.stroke(); }); } g.globalAlpha = 1; };
  defs.forEach(([lo, hi, foil], k) => {
    const [, g] = canvas(), [, m] = canvas(); g.fillStyle = lo; g.fillRect(0, 0, SZ, SZ); strokes(g, 90, [lo, hi, hi], .35, 60, 150, 12, 34); m.fillStyle = '#000'; m.fillRect(0, 0, SZ, SZ);
    if (foil) { g.fillStyle = g.strokeStyle = '#8a4a08'; g.save(); g.translate(2, 3); foil(g); g.restore(); g.fillStyle = g.strokeStyle = '#ffc64a'; foil(g); m.fillStyle = m.strokeStyle = '#fff'; foil(m); }
    if (print[k]) print[k](g); strokes(g, 26, ['#ffffff', '#fff2d0'], .07, 50, 120, 5, 16);
    const A = g.getImageData(0, 0, SZ, SZ).data, B = m.getImageData(0, 0, SZ, SZ).data, o = k * SZ * SZ * 4; for (let i = 0; i < SZ * SZ * 4; i += 4) { data[o + i] = A[i]; data[o + i + 1] = A[i + 1]; data[o + i + 2] = A[i + 2]; data[o + i + 3] = B[i]; }
  });
  { const ch = []; for (const [n, l0, l1, w0, w1, a] of [[260, 40, 130, 10, 26, .3], [700, 14, 50, 2, 6, .35], [120, 10, 40, 30, 60, .25]]) { const [, g] = canvas(); g.fillStyle = '#808080'; g.fillRect(0, 0, SZ, SZ); strokes(g, n, ['#000', '#fff'], a, l0, l1, w0, w1); ch.push(g.getImageData(0, 0, SZ, SZ).data); }
    const o = 6 * SZ * SZ * 4; for (let i = 0; i < SZ * SZ * 4; i += 4) { data[o + i] = ch[0][i]; data[o + i + 1] = ch[1][i]; data[o + i + 2] = ch[2][i]; data[o + i + 3] = 255; } }
  return data;
}
