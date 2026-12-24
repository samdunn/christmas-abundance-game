// Little painting kit used only at bake time (see bake.mjs). Everything draws in final-pixel units on a canvas that is SS times larger.
const SS = 2;
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
function makeRng(s) { let a = s >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function makeNoise(seed) {
  const r = makeRng(seed), P = new Float32Array(65536); for (let i = 0; i < 65536; i++) P[i] = r();
  const n = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const g = (a, b) => P[((a & 255) << 8) | (b & 255)]; return lerp(lerp(g(xi, yi), g(xi + 1, yi), u), lerp(g(xi, yi + 1), g(xi + 1, yi + 1), u), v); };
  n.fbm = (x, y, o = 4) => { let s = 0, a = .5, t = 0; for (let i = 0; i < o; i++) { s += a * n(x, y); t += a; a *= .5; x = x * 2.03 + 17.1; y = y * 2.01 + 9.7; } return s / t; };
  return n;
}
function mk(w, h) { const c = document.createElement('canvas'); c.width = w * SS; c.height = h * SS; const g = c.getContext('2d', { willReadFrequently: true }); g.scale(SS, SS); g.lineCap = 'round'; g.lineJoin = 'round'; c.W = w; c.H = h; c.g = g; return c; }
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
// catmull-rom through points -> dense polyline [x,y,k]
function curve(pts, step = 1.5) {
  const out = []; if (pts.length < 2) return pts.slice();
  for (let i = 0; i < pts.length - 1; i++) { const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), n = Math.max(1, Math.ceil(L / step));
    for (let j = 0; j < n; j++) { const t = j / n, t2 = t * t, t3 = t2 * t; const f = (k) => .5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t3); out.push([f(0), f(1)]); } }
  out.push(pts[pts.length - 1].slice(0, 2)); return out;
}
// a loaded flat brush: many bristles, some run dry
function brush(g, pts, o) {
  const { w = 8, color = [140, 20, 24], alpha = 1, rng = Math.random, dry = .35, vary = 14, taper = .06, straight = false, density = 1.5, angle = null } = o;
  const P = straight ? pts : curve(pts, 1.6); const n = P.length; if (n < 2) return; const N = [];
  for (let i = 0; i < n; i++) { if (angle != null) { N.push([Math.cos(angle), Math.sin(angle)]); continue; } const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)]; const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; N.push([-dy / l, dx / l]); }
  const B = Math.max(3, Math.round(w * density)); const lw = w / B * 2.1;
  for (let b = 0; b < B; b++) { const u = (b + .5) / B * 2 - 1 + (rng() - .5) * .12, load = 1 - dry * rng() * (0.35 + Math.abs(u)); const v = (rng() - .5) * vary; const s0 = Math.floor(n * taper * rng()), s1 = Math.ceil(n * (1 - (1 - load) * rng() * .7 - taper * rng()));
    g.strokeStyle = rgb([clamp(color[0] + v, 0, 255), clamp(color[1] + v * .8, 0, 255), clamp(color[2] + v * .7, 0, 255)], alpha * (0.75 + rng() * .25)); g.lineWidth = lw * (0.7 + rng() * .6); g.beginPath(); let pen = false;
    const ph = rng() * 50, gap = dry * .55 * (0.4 + Math.abs(u));
    for (let i = s0; i < s1; i++) { const q = i / n, off = u * w * .5 * (0.86 + .14 * Math.sin(q * 5 + ph)); const x = P[i][0] + N[i][0] * off, y = P[i][1] + N[i][1] * off; const skip = q > .45 && (Math.sin(i * .37 + ph) * .5 + .5) < gap * (q - .3) * 1.6; if (skip) { pen = false; continue; } if (pen) g.lineTo(x, y); else { g.moveTo(x, y); pen = true; } }
    g.stroke(); }
}
function down(c) { const o = document.createElement('canvas'); o.width = c.W; o.height = c.H; const g = o.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, c.W, c.H); return o; }
function quantAlpha(c, levels, lo = 0) { const g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height), a = d.data; for (let i = 3; i < a.length; i += 4) { let v = a[i] / 255; v = Math.round(v * levels) / levels; if (v < lo) v = 0; a[i] = v * 255; } g.putImageData(d, 0, 0); return c; }
const blob = (c, q) => new Promise((r) => c.toBlob(r, 'image/webp', q));
async function encode(c, max, qMin = .1, qMax = .93, lossless = false) { let lo = qMin, hi = qMax, best = await blob(c, lossless ? 1 : qMin), bq = lossless ? 1 : qMin; if (!lossless) for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2, b = await blob(c, m); if (b.size <= max) { best = b; bq = m; lo = m; } else hi = m; } const u = new Uint8Array(await best.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return { b64: btoa(s), size: u.length, q: +bq.toFixed(2) }; }
window.ART = {};
