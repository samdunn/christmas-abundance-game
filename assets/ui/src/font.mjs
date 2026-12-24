// node assets/ui/src/font.mjs   -> assets/ui/abundance.ttf
// The interface lettering: own heavy condensed capitals with cut corners, to match the rendered logo. Phones have no Impact, so everybody gets this one.
// Built from straight pieces, then painted: every corner is softened, long strokes thin a little in the middle, bars rise slightly to the right. Units: 1000 per em, capitals 760 high, y up, outer contours clockwise, holes counter-clockwise.
import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const H = 760, S = 170, B = 150, C = 72, c = 32;
const box = (x0, y0, x1, y1, k = 0) => { const [tl, tr, br, bl] = Array.isArray(k) ? k : [k, k, k, k]; return [[x0 + tl, y1], [x1 - tr, y1], [x1, y1 - tr], [x1, y0 + br], [x1 - br, y0], [x0 + bl, y0], [x0, y0 + bl], [x0, y1 - tl]]; };
const hole = (...a) => box(...a).reverse(), P = (s) => s.trim().split(/\s+/).map((p) => p.split(',').map(Number)), move = (p, dx, dy = 0) => p.map(([x, y, o]) => (o === undefined ? [x + dx, y + dy] : [x + dx, y + dy, o]));
const G = {}, def = (ch, w, contours, lsb = 26, rsb = lsb) => { G[ch] = { w, c: contours, l: lsb, r: rsb }; };
const top3 = [[C, H], [0, 0]];
def(' ', 180, [], 0);
def('A', 540, [P('172,760 368,760 540,0 374,0 343,145 197,145 166,0 0,0'), P('231,285 309,285 270,480').reverse().reverse()], 6);
G.A.c[1] = P('231,285 309,285 270,470'); // counter-clockwise: left, right, apex
def('B', 462, [P('0,760 372,760 446,686 446,448 398,388 462,326 462,74 388,0 0,0'), hole(S, 455, 446 - S + 2, H - B + 8, [0, 24, 24, 0]), hole(S, B - 6, 462 - S, 318, [0, 26, 26, 0])]);
def('C', 452, [P('72,760 380,760 452,688 452,486 282,486 282,578 250,610 202,610 170,578 170,182 202,150 250,150 282,182 282,274 452,274 452,72 380,0 72,0 0,72 0,688')]);
def('D', 466, [P('0,760 378,760 466,672 466,88 378,0 0,0'), hole(S, B, 466 - S, H - B, [0, 38, 38, 0])]);
def('E', 392, [P('0,760 392,760 392,610 170,610 170,456 352,456 352,310 170,310 170,150 392,150 392,0 0,0')], 26, 14);
def('F', 380, [P('0,760 380,760 380,610 170,610 170,440 342,440 342,292 170,292 170,0 0,0')], 26, 8);
def('G', 462, [P('72,760 390,760 462,688 462,506 292,506 292,578 260,610 202,610 170,578 170,182 202,150 260,150 292,182 292,282 236,282 236,412 462,412 462,72 390,0 72,0 0,72 0,688')]);
def('H', 470, [P('0,760 170,760 170,462 300,462 300,760 470,760 470,0 300,0 300,308 170,308 170,0 0,0')]);
def('I', 172, [box(0, 0, 172, H)]);
def('J', 404, [P('234,760 404,760 404,72 332,0 72,0 0,72 0,268 166,268 166,182 194,150 206,150 234,182')], 10, 26);
def('K', 490, [P('0,760 170,760 170,484 288,760 474,760 314,404 490,0 300,0 204,250 170,184 170,0 0,0')], 26, 4);
def('L', 376, [P('0,760 170,760 170,152 376,152 376,0 0,0')], 26, 8);
def('M', 604, [P('0,760 212,760 302,392 392,760 604,760 604,0 442,0 442,470 352,96 252,96 162,470 162,0 0,0')]);
def('N', 492, [P('0,760 188,760 328,352 328,760 492,760 492,0 308,0 164,424 164,0 0,0')]);
def('O', 462, [box(0, 0, 462, H, C), hole(S, B, 462 - S, H - B, c)]);
def('P', 454, [P('0,760 376,760 454,682 454,330 376,252 170,252 170,0 0,0'), hole(S, 398, 454 - S, H - B, [0, c, c, 0])], 26, 12);
def('Q', 462, [box(0, 0, 462, H, C), hole(S, B, 462 - S, H - B, c), P('250,232 372,232 506,-74 348,-74')]);
def('R', 470, [P('0,760 384,760 460,684 460,398 400,330 462,262 470,0 298,0 292,222 262,252 170,252 170,0 0,0'), hole(S, 398, 460 - S, H - B, [0, c, c, 0])], 26, 16);
def('S', 448, [P('72,760 376,760 448,688 448,526 278,526 278,582 250,610 198,610 170,582 170,486 202,456 376,456 448,384 448,72 376,0 72,0 0,72 0,240 170,240 170,178 198,150 250,150 278,178 278,278 246,308 72,308 0,380 0,688')], 20);
def('T', 428, [P('0,760 428,760 428,608 300,608 300,0 128,0 128,608 0,608')], 6);
def('U', 464, [P('0,760 170,760 170,182 202,150 262,150 294,182 294,760 464,760 464,72 392,0 72,0 0,72')]);
def('V', 508, [P('0,760 176,760 254,236 332,760 508,760 346,0 162,0')], 4);
def('W', 736, [P('0,760 168,760 214,286 288,760 448,760 522,286 568,760 736,760 622,0 440,0 368,404 296,0 114,0')], 4);
def('X', 500, [P('0,760 186,760 250,556 314,760 500,760 350,386 500,0 312,0 250,214 188,0 0,0 150,386')], 4);
def('Y', 492, [P('0,760 182,760 246,506 310,760 492,760 332,296 332,0 160,0 160,296')], 2);
def('Z', 424, [P('0,760 424,760 424,588 200,152 424,152 424,0 0,0 0,172 224,608 0,608')], 16);
const D = (ch, cs, dx = 0) => def(ch, 440, cs.map((p) => move(p, dx)), 16);
D('0', [box(0, 0, 440, H, C), hole(168, B, 272, H - B, 26)]);
D('1', [P('178,760 322,760 322,0 152,0 152,556 34,556 34,680')], 0);
D('2', [P('72,760 368,760 440,688 440,430 206,152 440,152 440,0 0,0 0,156 270,476 270,584 244,610 196,610 170,584 170,508 0,508 0,688')]);
D('3', [P('72,760 368,760 434,694 434,454 380,390 440,326 440,72 368,0 72,0 0,72 0,248 170,248 170,176 196,150 244,150 270,176 270,288 246,314 148,314 148,452 242,452 266,476 266,584 242,610 196,610 170,584 170,518 0,518 0,688')]);
D('4', [P('150,760 352,760 352,292 440,292 440,150 352,150 352,0 188,0 188,150 0,150 0,300'), P('140,292 188,292 188,566')]);
D('5', [P('0,760 418,760 418,608 166,608 166,496 368,496 440,424 440,72 368,0 72,0 0,72 0,244 170,244 170,176 196,150 244,150 270,176 270,332 244,358 0,358')]);
const six = [P('72,760 368,760 440,688 440,532 270,532 270,584 244,610 196,610 170,584 170,474 368,474 440,402 440,72 368,0 72,0 0,72 0,688'), hole(170, B, 270, 332, 26)];
D('6', six);
D('7', [P('0,760 440,760 440,592 278,0 92,0 258,606 0,606')]);
D('8', [P('72,760 368,760 434,694 434,452 378,390 440,328 440,72 368,0 72,0 0,72 0,328 62,390 6,452 6,694'), hole(170, 456, 270, H - B, 24), hole(168, B, 272, 324, 24)]);
D('9', six.map((p) => p.map(([x, y]) => [440 - x, 760 - y])));
const dot = box(0, 0, 164, 152), com = P('0,152 164,152 164,22 92,-112 6,-112 48,0 0,0'), apo = P('0,760 152,760 152,634 92,506 12,506 44,622 0,622');
def('.', 164, [dot], 20); def(',', 164, [com], 20); def(':', 164, [dot, move(dot, 0, 330)], 22); def(';', 164, [com, move(dot, 0, 330)], 22); def('\u2026', 560, [dot, move(dot, 198), move(dot, 396)], 20);
def('!', 184, [P('0,760 184,760 158,238 26,238'), move(dot, 10)], 22); def('?', 440, [P('72,760 368,760 440,688 440,470 300,342 300,238 136,238 136,404 270,524 270,584 244,610 196,610 170,584 170,508 0,508 0,688'), move(dot, 136)], 12);
def("'", 152, [apo], 14); def('"', 336, [apo, move(apo, 184)], 14); def('-', 236, [box(0, 288, 236, 432)], 20); def('\u2013', 400, [box(0, 288, 400, 432)], 16); def('\u2014', 620, [box(0, 288, 620, 432)], 16); def('\u2212', 340, [box(0, 288, 340, 432)], 20);
def('+', 400, [P('130,560 270,560 270,430 400,430 400,290 270,290 270,160 130,160 130,290 0,290 0,430 130,430')], 18); def('\u00d7', 410, [P('100,590 205,485 310,590 410,490 305,385 410,280 310,180 205,285 100,180 0,280 105,385 0,490')], 16); def('=', 360, [box(0, 400, 360, 530), box(0, 190, 360, 320)], 20);
def('/', 340, [P('198,800 340,800 142,-60 0,-60')], 4); def('(', 220, [P('92,820 220,820 164,690 164,70 220,-60 92,-60 0,90 0,670')], 18); def(')', 220, [P('128,820 0,820 56,690 56,70 0,-60 128,-60 220,90 220,670').reverse()], 18);
def('&', 560, [box(44, 372, 398, H, 64), hole(190, 494, 256, 628, 18), box(0, 0, 424, 420, 72), hole(164, 136, 262, 300, 26), P('196,420 372,420 560,0 368,0'), P('404,344 540,344 540,232 462,120 404,120')], 20, 6);
def('%', 700, [box(0, 390, 300, 760, 56), hole(116, 494, 184, 656, 16), box(400, 0, 700, 370, 56), hole(516, 104, 584, 266, 16), P('436,760 560,760 264,0 140,0')], 20);
def('#', 480, [box(80, 0, 200, H), box(280, 0, 400, H), box(0, 440, 480, 560), box(0, 200, 480, 320)], 14); def('$', 448, [...G.S.c, box(164, 700, 284, 836), box(164, -76, 284, 60)], 20); def('\u00b7', 150, [box(0, 306, 150, 446)], 20); def('*', 300, [P('100,760 200,760 200,460 100,460'), P('0,660 300,660 300,560 0,560')], 16);

/* ---------- fix winding, map codes, write the file ---------- */
const area = (p) => p.reduce((a, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return a + x * v - u * y; }, 0);
const HOLES = { A: [1], B: [1, 2], D: [1], O: [1], P: [1], Q: [1], R: [1], 0: [1], 4: [1], 6: [1], 8: [1, 2], 9: [1], '&': [1, 3], '%': [1, 3] };
for (const k in G) G[k].c = G[k].c.map((p, i) => { p = p.filter((q, j) => { const o = p[(j + 1) % p.length]; return q[0] !== o[0] || q[1] !== o[1]; }); const cw = area(p) < 0, want = !(HOLES[k] || []).includes(i); return cw === want ? p : p.slice().reverse(); });
// points become [x, y, onCurve]
const RISE = 0.024, WAIST = 0.011;
function paint(p, w, hole) {
  const q = p.map(([x, y]) => [x, y + (x - w / 2) * RISE]), n = q.length, out = []; const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]), at = (a, b, d) => { const l = len(a, b) || 1; return [a[0] + (b[0] - a[0]) * d / l, a[1] + (b[1] - a[1]) * d / l]; };
  for (let i = 0; i < n; i++) {
    const a = q[(i + n - 1) % n], b = q[i], c = q[(i + 1) % n], d = q[(i + 2) % n], la = len(a, b), lb = len(b, c), r = Math.min(hole ? 14 : 17, la * .36, lb * .36), r2 = Math.min(hole ? 14 : 17, lb * .36, len(c, d) * .36);
    out.push([...at(b, a, r), 1], [...b, 0], [...at(b, c, r), 1]);
    if (lb > 190) { const m = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2], nx = (c[1] - b[1]) / lb, ny = -(c[0] - b[0]) / lb, k = Math.min(8.5, lb * WAIST) * 2 * (Math.abs(c[1] - b[1]) > Math.abs(c[0] - b[0]) ? 1 : .5); out.push([m[0] + nx * k, m[1] + ny * k, 0]); }
  }
  return out.map(([x, y, o]) => [Math.round(x), Math.round(y), o]);
}
for (const k in G) G[k].c = G[k].c.map((p, i) => paint(p, G[k].w, (HOLES[k] || []).includes(i)));
const order = Object.keys(G).sort((a, b) => a.codePointAt(0) - b.codePointAt(0)), gid = new Map(order.map((k, i) => [k, i + 1])), map = new Map(); for (const k of order) map.set(k.codePointAt(0), gid.get(k));
for (let i = 0; i < 26; i++) map.set(97 + i, gid.get(String.fromCharCode(65 + i)));
for (const [a, b] of [['\u2019', "'"], ['\u2018', "'"], ['`', "'"], ['\u00b4', "'"], ['\u201c', '"'], ['\u201d', '"'], ['\u00a0', ' '], ['\u2010', '-'], ['\u2011', '-'], ['\u2022', '\u00b7'], ['\u00d8', 'O'], ['\u00f8', 'O'], ['\u202f', ' ']]) map.set(a.codePointAt(0), gid.get(b));
for (let i = 0xc0; i < 0x17f; i++) { const b = String.fromCharCode(i).normalize('NFD')[0].toUpperCase(); if (!map.has(i) && /^[A-Z]$/.test(b)) map.set(i, gid.get(b)); }
const W = class { constructor() { this.a = []; } u8(...v) { for (const x of v) this.a.push(x & 255); return this; } u16(...v) { for (const x of v) this.a.push((x >> 8) & 255, x & 255); return this; } u32(...v) { for (const x of v) this.a.push((x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255); return this; } };
const glyphs = [{ w: 300, c: [box(0, 0, 300, H), hole(60, 60, 240, H - 60)].map((p) => p.map(([x, y]) => [x, y, 1])), l: 30, r: 30 }, ...order.map((k) => G[k])]; const glyf = new W(), loca = [0], adv = []; let maxP = 0, maxC = 0, bb = [1e9, 1e9, -1e9, -1e9];
for (const g of glyphs) {
  adv.push([g.w + g.l + g.r, g.c.length ? g.l + Math.min(...g.c.flat().map((p) => p[0])) : 0]); if (g.c.length) {
    const cs = g.c.map((p) => move(p, g.l)), pts = cs.flat(), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; bb = [Math.min(bb[0], b[0]), Math.min(bb[1], b[1]), Math.max(bb[2], b[2]), Math.max(bb[3], b[3])]; maxP = Math.max(maxP, pts.length); maxC = Math.max(maxC, cs.length);
    glyf.u16(cs.length, ...b); let e = -1; for (const p of cs) glyf.u16(e += p.length); glyf.u16(0); const F = [], X = new W(), Y = new W(); let px = 0, py = 0;
    for (const [x, y, o] of pts) { const dx = x - px, dy = y - py; px = x; py = y; let f = o ? 1 : 0; if (dx === 0) f |= 16; else if (Math.abs(dx) < 256) { f |= 2 | (dx > 0 ? 16 : 0); X.u8(Math.abs(dx)); } else X.u16(dx); if (dy === 0) f |= 32; else if (Math.abs(dy) < 256) { f |= 4 | (dy > 0 ? 32 : 0); Y.u8(Math.abs(dy)); } else Y.u16(dy); F.push(f); }
    glyf.u8(...F, ...X.a, ...Y.a); while (glyf.a.length % 4) glyf.u8(0);
  } loca.push(glyf.a.length);
}
const codes = [...map.keys()].sort((a, b) => a - b), seg = []; for (const k of codes) { const s = seg[seg.length - 1]; if (s && k === s.e + 1 && map.get(k) - k === s.d) s.e = k; else seg.push({ s: k, e: k, d: map.get(k) - k }); } seg.push({ s: 0xffff, e: 0xffff, d: 1 });
const n = seg.length, sr = 2 * 2 ** Math.floor(Math.log2(n)), cm = new W().u16(0, 1, 3, 1).u32(12).u16(4, 16 + n * 8, 0, n * 2, sr, Math.log2(sr / 2), n * 2 - sr, ...seg.map((s) => s.e), 0, ...seg.map((s) => s.s), ...seg.map((s) => s.d), ...seg.map(() => 0));
const kern = []; const K = (a, b, v) => { for (const x of a) for (const y of b) kern.push([gid.get(x), gid.get(y), v]); };
K('A', 'VWY', -52); K('A', 'T', -58); K('VWY', 'A', -52); K('T', 'A', -58); K('L', 'T', -78); K('L', 'VY', -66); K('L', "'", -80); K('PF', 'A', -56); K('PFTVWY', '.,', -74); K('T', 'O', -10); K('Y', 'O', -14); K('O', 'VY', -10); K('K', 'O', -14); K('R', 'TVY', -12); K('7', '.,', -60); K("'", 'S', -20); kern.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const kn = kern.length, ks = 6 * 2 ** Math.floor(Math.log2(kn));
const names = [[1, 'Abundance'], [2, 'Regular'], [3, 'Abundance 1.0'], [4, 'Abundance'], [5, 'Version 1.0'], [6, 'Abundance-Regular']], nm = new W().u16(0, names.length, 6 + 12 * names.length), str = []; for (const [id, s] of names) { nm.u16(3, 1, 0x409, id, s.length * 2, str.length); for (const ch of s) str.push(0, ch.charCodeAt(0)); } nm.u8(...str);
const wAvg = Math.round(adv.reduce((a, q) => a + q[0], 0) / adv.length), N = glyphs.length, T = {
  'OS/2': new W().u16(4, wAvg, 900, 3, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0).u8(2, 0, 8, 6, 3, 9, 2, 5, 2, 4).u32(3, 0, 0, 0).u8(67, 72, 82, 65).u16(64, codes[0], 0x2212, 860, -140, 0, 900, 200).u32(1, 0).u16(760, 760, 0, 32, 2),
  cmap: cm, glyf, head: new W().u32(0x10000, 0x10000, 0, 0x5f0f3cf5).u16(3, 1000).u32(0, 0xe0000000, 0, 0xe0000000).u16(...bb, 0, 8, 2, 1, 0),
  hhea: new W().u32(0x10000).u16(860, -140, 0, Math.max(...adv.map((a) => a[0])), 0, 0, bb[2], 1, 0, 0, 0, 0, 0, 0, 0, N), hmtx: new W().u16(...adv.flat()), kern: new W().u16(0, 1, 0, 14 + kn * 6, 1, kn, ks, Math.log2(ks / 6), kn * 6 - ks, ...kern.flat()),
  loca: new W().u32(...loca), maxp: new W().u32(0x10000).u16(N, maxP, maxC, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0), name: nm, post: new W().u32(0x30000, 0).u16(-100, 50).u32(0, 0, 0, 0, 0) };
const tags = Object.keys(T).sort(), nt = tags.length, e2 = Math.floor(Math.log2(nt)), sum = (a) => { let s = 0; for (let i = 0; i < a.length; i += 4) s = (s + (((a[i] << 24) | ((a[i + 1] || 0) << 16) | ((a[i + 2] || 0) << 8) | (a[i + 3] || 0)) >>> 0)) >>> 0; return s; };
const head = new W().u32(0x10000).u16(nt, 16 * 2 ** e2, e2, nt * 16 - 16 * 2 ** e2), body = []; let off = 12 + nt * 16, headAt = 0; for (const t of tags) { const a = T[t].a, len = a.length; if (t === 'head') headAt = off; head.u8(...[...t].map((q) => q.charCodeAt(0))).u32(sum(a), off, len); body.push(...a); off += len; while (off % 4) { body.push(0); off++; } }
const file = [...head.a, ...body], adj = (0xb1b0afba - sum(file)) >>> 0; file.splice(headAt + 8, 4, (adj >>> 24) & 255, (adj >>> 16) & 255, (adj >>> 8) & 255, adj & 255);
const out = fileURLToPath(new URL('../abundance.ttf', import.meta.url)); fs.writeFileSync(out, Buffer.from(file)); console.log('wrote', out, file.length, 'bytes,', N, 'glyphs');
