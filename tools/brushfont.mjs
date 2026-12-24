// node tools/brushfont.mjs   -> assets/ui/brush.ttf + assets/ui/brush.css
// The logo's hand as a font. Every glyph in assets/ui/src/brush-letters.mjs is painted with the logo's own brush (a chisel of bristles that lift and run dry),
// traced, slanted like the logo and written as TrueType. Units: 1000 per em, capitals 760 high. Needs potrace (GPL, so not among our packages): npm install --no-save potrace
import fs from 'node:fs'; import { need } from './local.mjs'; import { fileURLToPath } from 'node:url';
import G from '../assets/ui/src/brush-letters.mjs';
const sharp = need('sharp'), potrace = need('potrace');
const OUT = new URL('../assets/ui/', import.meta.url);
const PX = 6, K = 7.6, SLANT = .2, FAT = .18, DRY = 1.3, TRACK = 10, W = 22, ANGLE = 22, SKIP = .05, PAD = 34, TOP = 34, HIGH = 170; // PX: pixels per drawing unit, K: font units per drawing unit

/* ---------- the brush (same maths as the logo) ---------- */
function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function spline(P, n = 28) {
  const o = []; if (P.length === 2) { for (let i = 0; i <= n; i++) { const t = i / n; o.push([P[0][0] + (P[1][0] - P[0][0]) * t, P[0][1] + (P[1][1] - P[0][1]) * t]); } return o; }
  const z = P.length - 1, q = [[2 * P[0][0] - P[1][0], 2 * P[0][1] - P[1][1]], ...P, [2 * P[z][0] - P[z - 1][0], 2 * P[z][1] - P[z - 1][1]]];
  for (let k = 1; k < q.length - 2; k++) for (let i = 0; i < n + (k === q.length - 3); i++) { const t = i / n, [a, b, c, d] = [q[k - 1], q[k], q[k + 1], q[k + 2]]; o.push([0, 1].map((j) => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t))); }
  return o;
}
function stroke(el, r, P, o, xf) {
  const { w = W, a = ANGLE, t = .032, dry = .05, lift = .008, press = [1, 1, 1], skip = SKIP, inset = 0, N = 130, off = 0 } = o;
  const c = spline(P), L = [0]; for (let i = 1; i < c.length; i++) L.push(L[i - 1] + Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1])); const T = L[L.length - 1];
  const ca = Math.cos(a * Math.PI / 180), sa = -Math.sin(a * Math.PI / 180), sm = (k, ph) => .5 + .5 * Math.sin(k * 5.1 + ph) * Math.cos(k * 11.3 + ph * 2.3), p1 = r() * 9, p2 = r() * 9;
  const at = (d, u) => { let i = 1; while (i < L.length - 1 && L[i] < d) i++; const f = (d - L[i - 1]) / ((L[i] - L[i - 1]) || 1), s = d / T, pr = s < .5 ? press[0] + (press[1] - press[0]) * s * 2 : press[1] + (press[2] - press[1]) * (s - .5) * 2; return xf([c[i - 1][0] + (c[i][0] - c[i - 1][0]) * f + (ca * u * w - sa * off) * pr, c[i - 1][1] + (c[i][1] - c[i - 1][1]) * f + (sa * u * w + ca * off) * pr]); };
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1) - .5, s0 = inset + lift * w / T * (sm(u * 3, p1) * 4 + r() * .8), e = 1 - inset - dry * DRY * Math.pow(sm(u * 4 + r() * .35, p2), 1.4) * (.75 + .5 * r()) - (.012 * r()); let segs = [[s0, e]];
    if (skip && r() < skip) { const g = .45 + r() * .4, l = .08 + r() * .22; if (g + l < e) segs = [[s0, g], [g + l, e]]; }
    for (const [b, f] of segs) { if (f - b < .02) continue; const n = Math.max(4, Math.ceil((f - b) * T / 2.2)); let d = ''; for (let j = 0; j <= n; j++) { const p = at((b + (f - b) * j / n) * T, u); d += (j ? 'L' : 'M') + p[0].toFixed(2) + ' ' + p[1].toFixed(2); } el.push(`<path d="${d}" stroke-width="${(w * t).toFixed(2)}"/>`); }
  }
}
function paint(name) { // -> svg elements in drawing units, slanted around half the cap height so that the text sits centred on its advance
  let h = 7; for (const ch of name) h = Math.imul(h ^ ch.codePointAt(0), 16777619); const r = rng(h >>> 0), el = [], xf = (p) => [p[0] + TRACK / 2 - (p[1] - 50) * SLANT, p[1]];
  for (const [P, o] of G[name].s) { stroke(el, r, P, o, xf); if (P.length > 4) for (const q of [-72, -52, -33, -15, 15, 33, 52, 72]) { const w = o.w ?? W, c = Math.cos(q * Math.PI / 180); stroke(el, r, P, { ...o, inset: .045, off: w * FAT * Math.sin(q * Math.PI / 180), w: w * c, dry: Math.min(o.dry || 0, .04), skip: 0, t: .05 / c, N: 46 }, xf); } } // round strokes: the brush is an oval, not a line, so the thin parts of a curve stay strong and smooth
  return el;
}
/* ---------- raster -> outline ---------- */
const parse = (d) => { const tk = d.match(/[MLCZz]|-?\d*\.?\d+/g) || [], out = []; let i = 0, cmd = '', cur = null; const n = () => +tk[i++];
  while (i < tk.length) { if (/[A-Za-z]/.test(tk[i])) cmd = tk[i++]; if (cmd === 'M') { cur = { p: [n(), n()], seg: [] }; out.push(cur); cmd = 'L'; } else if (cmd === 'L') cur.seg.push([n(), n()]); else if (cmd === 'C') cur.seg.push([n(), n(), n(), n(), n(), n()]); } return out; };
const area = (p) => p.reduce((a, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return a + x * v - u * y; }, 0) / 2;
const inside = ([x, y], p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[i], [u, v] = p[j]; if ((b > y) !== (v > y) && x < (u - a) * (y - b) / (v - b) + a) c = !c; } return c; };
async function trace(name) {
  const g = G[name], wide = g.adv + 2 * PAD, w = Math.round(wide * PX), h = HIGH * PX; if (!g.s.length) return { c: [], prof: null };
  const png = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${-PAD} ${-TOP} ${wide} ${HIGH}"><rect x="${-PAD}" y="${-TOP}" width="100%" height="100%" fill="#fff"/><g fill="none" stroke="#000" stroke-linejoin="round">${paint(name).join('')}</g></svg>`), { unlimited: true }).flatten({ background: '#fff' }).grayscale().blur(.7).png().toBuffer();
  const svg = await new Promise((s, j) => potrace.trace(png, { turdSize: 14, optTolerance: .5, alphaMax: 1, threshold: 128 }, (e, v) => (e ? j(e) : s(v))));
  const fx = (x) => (x / PX - PAD) * K, fy = (y) => (100 - (y / PX - TOP)) * K, cs = [];
  for (const u of parse(svg.match(/ d="([^"]*)"/)[1])) { // cubic -> quadratic, whole units
    let p = [fx(u.p[0]), fy(u.p[1])]; const pts = [[...p, 1]];
    for (const s of u.seg) { const q = []; for (let i = 0; i < s.length; i += 2) q.push([fx(s[i]), fy(s[i + 1])]); const e = q[q.length - 1];
      if (q.length === 1) pts.push([...e, 1]);
      else { const [c1, c2] = q, err = Math.hypot(e[0] - 3 * c2[0] + 3 * c1[0] - p[0], e[1] - 3 * c2[1] + 3 * c1[1] - p[1]) * .0481, n = Math.max(1, Math.ceil(Math.cbrt(err / 1.6)));
        const B = (t) => [0, 1].map((k) => (1 - t) ** 3 * p[k] + 3 * (1 - t) ** 2 * t * c1[k] + 3 * (1 - t) * t * t * c2[k] + t ** 3 * e[k]), D = (t) => [0, 1].map((k) => 3 * (1 - t) ** 2 * (c1[k] - p[k]) + 6 * (1 - t) * t * (c2[k] - c1[k]) + 3 * t * t * (e[k] - c2[k]));
        for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n, a = B(t0), b = B(t1), d0 = D(t0), d1 = D(t1), H = (t1 - t0) / 4; pts.push([(a[0] + b[0]) / 2 + (d0[0] - d1[0]) * H, (a[1] + b[1]) / 2 + (d0[1] - d1[1]) * H, 0], [...b, 1]); } }
      p = e; }
    let o = pts.map(([x, y, f]) => [Math.round(x), Math.round(y), f]); o = o.filter((q, i) => { const z = o[(i + 1) % o.length]; return q[0] !== z[0] || q[1] !== z[1]; }); if (o.length > 2) cs.push(o);
  }
  // direction by nesting: outlines clockwise, holes the other way; specks go
  const flat = cs.map((c) => c.map(([x, y]) => [x, y])); let out = [];
  cs.forEach((c, i) => { const A = area(flat[i]); if (Math.abs(A) < 90) return; const depth = flat.reduce((n, f, j) => n + (j !== i && Math.abs(area(f)) > Math.abs(A) && inside(flat[i][0], f) ? 1 : 0), 0), hole = depth % 2 === 1; if (hole && Math.abs(A) < 150) return; out.push((A > 0) === hole ? c : c.slice().reverse()); });
  // a point halfway between two controls is implied by the format: leave it out
  out = out.map((c) => c.filter((q, i) => { const a = c[(i + c.length - 1) % c.length], b = c[(i + 1) % c.length]; return !(q[2] && !a[2] && !b[2] && Math.abs((a[0] + b[0]) / 2 - q[0]) <= .5 && Math.abs((a[1] + b[1]) / 2 - q[1]) <= .5); }));
  // left and right edge per slice of height, for spacing
  const raw = await sharp(png).raw().toBuffer({ resolveWithObject: true }), ch = raw.info.channels, rows = []; for (let y = 0; y < 100; y += 2) { let l = 1e9, r = -1e9; for (let yy = Math.round((y + TOP) * PX), z = 0; z < 2 * PX; z++) for (let x = 0; x < w; x++) if (raw.data[((yy + z) * w + x) * ch] < 128) { if (x < l) l = x; if (x > r) r = x; } rows.push(r < 0 ? null : [l / PX - PAD, r / PX - PAD]); }
  return { c: out, prof: rows };
}
/* ---------- all glyphs ---------- */
const order = Object.keys(G).sort((a, b) => (a.codePointAt(0) - b.codePointAt(0)) || a.length - b.length), glyphs = [];
{ const box = (x0, y0, x1, y1) => [[x0, y0, 1], [x0, y1, 1], [x1, y1, 1], [x1, y0, 1]]; glyphs.push({ name: '.notdef', adv: 380, c: [box(40, 0, 340, 760), box(90, 50, 290, 710).reverse()] }); }
for (const n of order) glyphs.push({ name: n, adv: Math.round((G[n].adv + (n === ' ' ? 0 : TRACK)) * K), ...await trace(n) });
// figures: centred on their common width, so a counting score stands still
for (const g of glyphs) if (/^[0-9]$/.test(g.name)) { let l = 0, r = 0, n = 0; for (const q of g.prof) if (q) { l += Math.min(24, q[0]); r += Math.min(24, g.adv / K - q[1]); n++; } const d = (r - l) / n / 2, k = Math.round(d * K); g.c = g.c.map((c) => c.map(([x, y, o]) => [x + k, y, o])); g.prof = g.prof.map((q) => q && [q[0] + d, q[1] + d]); }
// kerning by eye, done by the machine: the white between two letters is measured slice by slice and set to what two stems get
const LET = /^[A-Z\u00c9]2?$/, FIG = /^[0-9]$/, SIGN = /^[.,;!?'"\-:]$/, kern = [], CAP = 20;
const white = (a, b) => { let s = 0, n = 0, low = 1e9; for (let i = 1; i < 49; i++) { const l = a.prof[i], r = b.prof[i], gap = Math.min(CAP, l ? a.adv / K - l[1] : CAP) + Math.min(CAP, r ? r[0] : CAP); s += Math.min(gap, CAP * 1.25); n++; if (l && r) low = Math.min(low, a.adv / K - l[1] + r[0]); } for (let i = 0; i < 50; i++) for (const j of [i - 1, i, i + 1]) if (a.prof[i] && b.prof[j]) low = Math.min(low, a.adv / K - a.prof[i][1] + b.prof[j][0]); return [s / n, low]; };
const by = Object.fromEntries(glyphs.map((g, i) => [g.name, Object.assign(g, { id: i })])), want = (white(by.H, by.I)[0] + white(by.N, by.I)[0]) / 2;
for (const a of glyphs) for (const b of glyphs) {
  if (!a.prof || !b.prof) continue; const la = LET.test(a.name), lb = LET.test(b.name), fa = FIG.test(a.name), fb = FIG.test(b.name); if (fa || fb || !((la || SIGN.test(a.name)) && (lb || SIGN.test(b.name)))) continue;
  const [avg, low] = white(a, b); let k = (want - avg) * .8; k = Math.max(k, (la && lb ? 4.4 : 6.5) - low, -17); k = Math.min(k, 7); k = Math.round(k * K); if (Math.abs(k) >= 12) kern.push([a.id, b.id, k]);
}
kern.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
/* ---------- characters ---------- */
const map = new Map(); for (const g of glyphs) if (g.id && g.name.length === 1) map.set(g.name.codePointAt(0), g.id);
for (let i = 0; i < 26; i++) { const u = String.fromCharCode(65 + i); map.set(97 + i, (by[u + '2'] || by[u]).id); }
for (const [a, b] of [['\u2019', "'"], ['\u2018', "'"], ['`', "'"], ['\u00b4', "'"], ['\u201c', '"'], ['\u201d', '"'], ['\u00a0', ' '], ['\u2009', ' '], ['\u202f', ' '], ['\u2010', '-'], ['\u2011', '-'], ['\u2212', '-'], ['\u2014', '\u2013'], ['\u2022', '\u00b7'], ['*', '\u00d7'], ['\u00d8', 'O'], ['\u00f8', 'O']]) map.set(a.codePointAt(0), by[b].id);
for (let i = 0xc0; i < 0x17f; i++) { const b = String.fromCharCode(i).normalize('NFD')[0].toUpperCase(); if (!map.has(i) && /^[A-Z]$/.test(b)) map.set(i, by[b].id); }
/* ---------- the file ---------- */
class Bin { constructor() { this.a = []; } u8(...v) { for (const x of v) this.a.push(x & 255); return this; } u16(...v) { for (const x of v) this.a.push((x >> 8) & 255, x & 255); return this; } u32(...v) { for (const x of v) this.a.push((x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255); return this; } }
const glyf = new Bin(), loca = [0], hm = []; let maxP = 0, maxC = 0, bb = [1e9, 1e9, -1e9, -1e9]; const heavy = [];
for (const g of glyphs) {
  const from = glyf.a.length, pts = g.c.flat(); if (pts.length) {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; g.b = b; bb = [Math.min(bb[0], b[0]), Math.min(bb[1], b[1]), Math.max(bb[2], b[2]), Math.max(bb[3], b[3])]; maxP = Math.max(maxP, pts.length); maxC = Math.max(maxC, g.c.length);
    glyf.u16(g.c.length, ...b); let e = -1; for (const p of g.c) glyf.u16(e += p.length); glyf.u16(0); const F = [], X = new Bin(), Y = new Bin(); let px = 0, py = 0;
    for (const [x, y, o] of pts) { const dx = x - px, dy = y - py; px = x; py = y; let f = o ? 1 : 0; if (dx === 0) f |= 16; else if (Math.abs(dx) < 256) { f |= 2 | (dx > 0 ? 16 : 0); X.u8(Math.abs(dx)); } else X.u16(dx); if (dy === 0) f |= 32; else if (Math.abs(dy) < 256) { f |= 4 | (dy > 0 ? 32 : 0); Y.u8(Math.abs(dy)); } else Y.u16(dy); F.push(f); }
    for (let i = 0; i < F.length;) { let r = 0; while (r < 255 && F[i + r + 1] === F[i]) r++; if (r > 1) glyf.u8(F[i] | 8, r); else { r = 0; glyf.u8(F[i]); } i += r + 1; }
    glyf.u8(...X.a, ...Y.a); while (glyf.a.length % 4) glyf.u8(0); heavy.push([g.name, glyf.a.length - from, pts.length, g.c.length]);
  } hm.push([g.adv, pts.length ? g.b[0] : 0]); loca.push(glyf.a.length);
}
const codes = [...map.keys()].sort((a, b) => a - b), seg = []; for (const k of codes) { const s = seg[seg.length - 1]; if (s && k === s.e + 1 && map.get(k) - k === s.d) s.e = k; else seg.push({ s: k, e: k, d: map.get(k) - k }); } seg.push({ s: 0xffff, e: 0xffff, d: 1 });
const n = seg.length, sr = 2 * 2 ** Math.floor(Math.log2(n)), cmap = new Bin().u16(0, 1, 3, 1).u32(12).u16(4, 16 + n * 8, 0, n * 2, sr, Math.log2(sr / 2), n * 2 - sr, ...seg.map((s) => s.e), 0, ...seg.map((s) => s.s), ...seg.map((s) => s.d), ...seg.map(() => 0));
const ASC = 900, DESC = 140, kn = kern.length, ks = 6 * 2 ** Math.floor(Math.log2(kn)), NG = glyphs.length, FAMILY = 'AbundanceBrush';
const names = [[1, FAMILY], [2, 'Regular'], [3, FAMILY + ' 1.0'], [4, FAMILY], [5, 'Version 1.0'], [6, FAMILY + '-Regular']], nm = new Bin().u16(0, names.length, 6 + 12 * names.length), str = []; for (const [id, s] of names) { nm.u16(3, 1, 0x409, id, s.length * 2, str.length); for (const ch of s) str.push(0, ch.charCodeAt(0)); } nm.u8(...str);
const T = {
  'OS/2': new Bin().u16(4, Math.round(hm.reduce((a, q) => a + q[0], 0) / NG), 400, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0).u8(3, 0, 8, 6, 3, 9, 2, 5, 2, 4).u32(3, 0, 0, 0).u8(67, 72, 82, 65).u16(192, codes[0], codes[codes.length - 1], ASC, -DESC, 0, ASC, DESC).u32(1, 0).u16(760, 760, 0, 32, 2),
  cmap, glyf, head: new Bin().u32(0x10000, 0x10000, 0, 0x5f0f3cf5).u16(3, 1000).u32(0, 0xe0000000, 0, 0xe0000000).u16(...bb, 0, 8, 2, 1, 0),
  hhea: new Bin().u32(0x10000).u16(ASC, -DESC, 0, Math.max(...hm.map((a) => a[0])), 0, 0, bb[2], 1, 0, 0, 0, 0, 0, 0, 0, NG), hmtx: new Bin().u16(...hm.flat()), kern: new Bin().u16(0, 1, 0, 14 + kn * 6, 1, kn, ks, Math.log2(ks / 6), kn * 6 - ks, ...kern.flat()),
  loca: new Bin().u32(...loca), maxp: new Bin().u32(0x10000).u16(NG, maxP, maxC, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0), name: nm, post: new Bin().u32(0x30000, 0).u16(-100, 50).u32(0, 0, 0, 0, 0) };
const tags = Object.keys(T).sort(), nt = tags.length, e2 = Math.floor(Math.log2(nt)), sum = (a) => { let s = 0; for (let i = 0; i < a.length; i += 4) s = (s + (((a[i] << 24) | ((a[i + 1] || 0) << 16) | ((a[i + 2] || 0) << 8) | (a[i + 3] || 0)) >>> 0)) >>> 0; return s; };
const head = new Bin().u32(0x10000).u16(nt, 16 * 2 ** e2, e2, nt * 16 - 16 * 2 ** e2), body = []; let off = 12 + nt * 16, headAt = 0;
for (const t of tags) { const a = T[t].a; if (t === 'head') headAt = off; head.u8(...[...t].map((q) => q.charCodeAt(0))).u32(sum(a), off, a.length); for (const x of a) body.push(x); off += a.length; while (off % 4) { body.push(0); off++; } }
const file = [...head.a, ...body], adj = (0xb1b0afba - sum(file)) >>> 0; file.splice(headAt + 8, 4, (adj >>> 24) & 255, (adj >>> 16) & 255, (adj >>> 8) & 255, adj & 255);
fs.writeFileSync(new URL('brush.ttf', OUT), Buffer.from(file));
fs.writeFileSync(new URL('brush.css', OUT), `/* The logo's hand as a font, built by tools/brushfont.mjs. Capitals only: UPPERCASE is the main form, lowercase a e n s c o t l r is a second version of the letter, for doubles ("ChEeR", "MErRY"). Letters lean out of their box: leave about .15em of air at the sides. */\n@font-face { font-family: 'AbundanceBrush'; src: url('brush.ttf') format('truetype'); font-weight: 400 900; font-style: normal; font-display: swap; }\n`);
console.log('wrote', fileURLToPath(new URL('brush.ttf', OUT)), file.length, 'bytes,', NG, 'glyphs,', map.size, 'characters,', kn, 'kern pairs, box', bb.join(' '));
if (process.argv.includes('-v')) { const F = glyphs.filter((g) => /^[0-9]$/.test(g.name)), low = []; for (const a of F) for (const b of F) low.push([white(a, b)[1].toFixed(1), a.name + b.name]); console.log('closest figures', low.sort((a, b) => a[0] - b[0]).slice(0, 12).join('  ')); console.log(heavy.sort((a, b) => b[1] - a[1]).map((h) => h.join(':')).join('  ')); const kv = (s) => s.split(' ').map((p) => { const a = by[p[0]].id, b = by[p[1]].id, k = kern.find((q) => q[0] === a && q[1] === b); return p + ' ' + (k ? k[2] : 0); }).join('  '); console.log(kv('AV VA AT TA LT LY RT TO PA CA HE EN OO RR NN MM IL LL YO KO')); }
