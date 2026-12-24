// Paints the picture of an unlockable sleigh at load: one panel at a time, with a few brushes they all share. Broad strokes, no photo textures.
//   def.paint = { cell(x, m, P) }   x: canvas context at the corner of the cell, m: { W, H, X(z or x), Y(y or z), U pixels per metre, rnd }, P: the brushes below
import { snow } from './sleigh-model.js';
const TAU = Math.PI * 2, lerp = (a, b, t) => a + (b - a) * t, hash = (x, y = 0) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const RND = (s) => { let i = s; return () => hash(++i, s * 1.37); };

// layered brushwork over a gradient: [top, upper, lower, bottom], strokes = colours that wander in it
function brush(x, W, H, rnd, grad, strokes, { n = 520, vertical = false, a = .1, w = 20 } = {}) {
  const g = x.createLinearGradient(0, 0, 0, H); grad.forEach((c, i) => g.addColorStop(i / (grad.length - 1), c)); x.fillStyle = g; x.fillRect(0, 0, W, H); x.lineCap = 'round';
  for (let i = 0; i < n; i++) { const px = rnd() * W, y = rnd() * H, l = 50 + rnd() * 240; x.globalAlpha = a * (.5 + rnd()); x.strokeStyle = strokes[rnd() * strokes.length | 0]; x.lineWidth = 4 + rnd() * w; x.beginPath(); if (vertical) { x.moveTo(px, y); x.quadraticCurveTo(px + 10 * (rnd() - .5), y + l * .3, px + 14 * (rnd() - .5), y + l * .6); } else { x.moveTo(px, y); x.quadraticCurveTo(px + l * .5, y + 18 * (rnd() - .5), px + l, y + 14 * (rnd() - .5)); } x.stroke(); } x.globalAlpha = 1;
}
// boards with grain. along: 'x' or 'y' = direction of the grain, rows = number of boards
function wood(x, x0, y0, w, h, rnd, { base = '#7a4424', dark = '#3c1d10', light = '#b87840', rows = 4, along = 'x', gap = 5, grain = 1 } = {}) {
  x.save(); x.beginPath(); x.rect(x0, y0, w, h); x.clip(); x.fillStyle = base; x.fillRect(x0, y0, w, h); const L = along === 'x' ? w : h, T = along === 'x' ? h : w; x.translate(x0, y0); if (along === 'y') x.transform(0, 1, 1, 0, 0, 0); const rh = T / rows; x.lineCap = 'round';
  for (let r = 0; r < rows; r++) { const y = r * rh, tone = rnd(); x.fillStyle = tone < .5 ? dark : light; x.globalAlpha = .1 + .16 * rnd(); x.fillRect(0, y, L, rh); const knot = rnd() < .4 ? [rnd() * L, y + rh * (.3 + rnd() * .4)] : null;
    for (let i = 0; i < 26 * grain; i++) { const gy = y + rnd() * rh, amp = 2 + rnd() * 5, ph = rnd() * 9, len = L / (1.5 + rnd() * 3); x.strokeStyle = rnd() < .6 ? dark : light; x.globalAlpha = .1 + rnd() * .24; x.lineWidth = .8 + Math.pow(rnd(), 3) * 7; x.beginPath(); const a = rnd() < .5 ? 0 : rnd() * L, b = Math.min(L, a + len * (.5 + rnd() * 2)); for (let px = a; px <= b; px += 24) { let dy = Math.sin(px / len * 5 + ph) * amp; if (knot) { const d = Math.hypot(px - knot[0], (gy - knot[1]) * 3) / 60; dy += Math.sign(gy - knot[1]) * 14 * Math.exp(-d * d); } x.lineTo(px, gy + dy); } x.stroke(); }
    if (knot) { x.globalAlpha = .55; x.fillStyle = dark; x.beginPath(); x.ellipse(knot[0], knot[1], 11, 6, 0, 0, 7); x.fill(); } if (gap && r) { x.globalAlpha = .85; x.fillStyle = dark; x.fillRect(0, y - gap / 2, L, gap); x.globalAlpha = .35; x.fillStyle = light; x.fillRect(0, y + gap / 2, L, 2); } }
  x.restore();
}
const line = (x, pts, w, c, { close = false, alpha = 1 } = {}) => { x.save(); x.globalAlpha = alpha; x.lineCap = x.lineJoin = 'round'; x.strokeStyle = c; x.lineWidth = w; x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); if (close) x.closePath(); x.stroke(); x.restore(); };
// a painted pinstripe: shadow, stripe, light
const pin = (x, pts, w, c = '#e9b04a', hi = '#ffe3a0', o = {}) => { line(x, pts.map(([a, b]) => [a + 2, b + 4]), w + 3, 'rgba(20,4,12,.5)', o); line(x, pts, w, c, o); line(x, pts.map(([a, b]) => [a - w * .12, b - w * .2]), w * .32, hi, { ...o, alpha: .8 }); };
const fill = (x, pts, c) => { x.fillStyle = c; x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath(); x.fill(); };
const shade = (x, W, H, { edge = .45, c = '20,4,30' } = {}) => { const g = x.createRadialGradient(W / 2, H * .42, Math.min(W, H) * .25, W / 2, H * .5, Math.max(W, H) * .68); g.addColorStop(0, `rgba(${c},0)`); g.addColorStop(1, `rgba(${c},${edge})`); x.fillStyle = g; x.fillRect(0, 0, W, H); };
// worn edges and scratches
function wear(x, pts, rnd, { n = 120, spread = 24, size = 7, bare = ['#c9a06a', '#4b2a1c'], rim = 'rgba(255,220,190,.45)' } = {}) { for (let i = 0; i < n; i++) { const p = pts[rnd() * pts.length | 0], a = rnd() * TAU, d = spread * Math.pow(rnd(), 2), px = p[0] + Math.cos(a) * d, py = p[1] + Math.sin(a) * d, r = size * (.25 + Math.pow(rnd(), 3)); const blob = (k, c) => { x.fillStyle = c; x.beginPath(); for (let j = 0; j < 8; j++) { const b = j / 8 * TAU, q = r * k * (.6 + .6 * hash(i * 9 + j, 3)); x.lineTo(px + Math.cos(b) * q * 1.6, py + Math.sin(b) * q); } x.fill(); }; blob(1.35, rim); blob(1, bare[rnd() * bare.length | 0]); } }
function scratches(x, W, H, rnd, n = 50, light = 'rgba(255,240,220,.22)', dark = 'rgba(20,0,20,.28)') { for (let i = 0; i < n; i++) { const a = rnd() * W, b = rnd() * H, l = 20 + rnd() * 110; x.strokeStyle = rnd() < .5 ? light : dark; x.lineWidth = .8 + rnd() * 1.8; x.beginPath(); x.moveTo(a, b); x.lineTo(a + l, b + (rnd() - .5) * 30); x.stroke(); } }
// scroll ornament: a spiral stem with leaves
function scroll(x, cx, cy, r, turns, a0, sign, w, c, hi) { const p = []; for (let i = 0; i <= 40; i++) { const t = i / 40, q = r * Math.pow(1 - t, .9), a = a0 + sign * turns * TAU * t; p.push([cx + Math.cos(a) * q, cy + Math.sin(a) * q]); } pin(x, p, w, c, hi); }
const star = (x, cx, cy, R, c, { points = 8, inner = .38, rot = 0, half = null } = {}) => { for (let k = 0; k < points; k++) { const a = rot + k / points * TAU - Math.PI / 2, r = k % 2 ? R * .62 : R, b = a + TAU / points / 2, d = a - TAU / points / 2, tip = [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; fill(x, [[cx, cy], [cx + Math.cos(d) * R * inner * .6, cy + Math.sin(d) * R * inner * .6], tip], c); fill(x, [[cx, cy], tip, [cx + Math.cos(b) * R * inner * .6, cy + Math.sin(b) * R * inner * .6]], half || c); } };
const P = { brush, wood, line, pin, fill, shade, wear, scratches, scroll, star, snow, lerp, hash, TAU };

export async function paintLook(def, k, air) {
  const { w, h, cells } = def.atlas, cv = document.createElement('canvas'); cv.width = w * k; cv.height = h * k; const x = cv.getContext('2d', { willReadFrequently: true }); x.scale(k, k); x.imageSmoothingQuality = 'high'; x.fillStyle = def.atlas.ground || '#40202a'; x.fillRect(0, 0, w, h);
  let i = 0; for (const name in cells) { const c = cells[name], [a, b, W, H] = c.at, r = c.range || [0, 1, 0, 1], fn = def.paint[name]; if (!fn) continue; x.save(); x.beginPath(); x.rect(a - 4, b - 4, W + 8, H + 8); x.clip(); x.translate(a, b); const side = c.plane === 'zy'; fn(x, { W, H, U: W / Math.abs(r[1] - r[0]), X: (v) => (side && !r[4] ? r[1] - v : v - r[0]) / (r[1] - r[0]) * W, Y: (v) => (c.plane === 'xz' ? v - r[2] : r[3] - v) / (r[3] - r[2]) * H, rnd: RND(17 + i++ * 31) }, P); x.restore(); await air(); }
  const [a, b, s] = def.atlas.white; x.fillStyle = '#fff'; x.fillRect(a - s, b - s, s * 2, s * 2); return cv;
}
