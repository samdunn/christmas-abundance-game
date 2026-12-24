// node tools/logo.mjs [folder with the drawn SVGs]   -> assets/ui/logo.json + small SVGs
// Takes the hand-drawn logo files, splits them into letters, the long T stroke, the gift and the cloud,
// and writes them with whole numbers and relative steps (about a fifth of the size).
import fs from 'node:fs';
const SRC = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : new URL('../assets/logo/', import.meta.url).pathname.slice(1), OUT = new URL('../assets/ui/', import.meta.url);
function read(name) {
  const s = fs.readFileSync(SRC + name, 'utf8'), vb = s.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number), subs = [];
  for (const m of s.matchAll(/ d="([^"]+)"/g)) {
    const tk = m[1].match(/[MLCZz]|-?\d*\.?\d+(?:e-?\d+)?/g); let i = 0, cmd = '', cur = null; const num = () => +tk[i++];
    while (i < tk.length) { if (/[A-Za-z]/.test(tk[i])) cmd = tk[i++]; if (cmd === 'M') { cur = { p: [num(), num()], seg: [] }; subs.push(cur); cmd = 'L'; } else if (cmd === 'L') cur.seg.push([num(), num()]); else if (cmd === 'C') cur.seg.push([num(), num(), num(), num(), num(), num()]); else if (/z/i.test(cmd)) cmd = ''; else if (cmd === '') i++; }
  }
  for (const u of subs) { let a = u.p, S = 0, x0 = a[0], x1 = a[0], y0 = a[1], y1 = a[1]; for (const g of u.seg) { const e = g.slice(-2); S += a[0] * e[1] - e[0] * a[1]; a = e; x0 = Math.min(x0, e[0]); x1 = Math.max(x1, e[0]); y0 = Math.min(y0, e[1]); y1 = Math.max(y1, e[1]); } u.a = Math.abs(S / 2); u.b = [x0, y0, x1, y1]; }
  return { vb, subs };
}
const f = (n) => String(n), put = (arr) => arr.reduce((s, n, i) => s + (i && n >= 0 ? ' ' : '') + f(n), '');
function pathOf(subs, k = 1) { // whole numbers, relative; tiny specks go
  let d = ''; const r = (v) => Math.round(v * k);
  for (const u of subs) { let x = r(u.p[0]), y = r(u.p[1]); const sx = x, sy = y; d += 'M' + put([x, y]); let last = '';
    for (const g of u.seg) { const q = []; for (let i = 0; i < g.length; i += 2) q.push(r(g[i]) - x, r(g[i + 1]) - y); const ex = q[q.length - 2], ey = q[q.length - 1]; if (!ex && !ey) continue;
      const flat = g.length === 2 || (Math.hypot(ex, ey) < 9); const c = flat ? 'l' : 'c', v = flat ? [ex, ey] : q; d += (c === last && v[0] < 0 ? '' : c === last ? ' ' : c) + put(v); last = c; x += ex; y += ey; }
    d += 'z'; void sx; void sy; }
  return d;
}
const inside = (a, b) => a.b[0] >= b.b[0] - 1 && a.b[1] >= b.b[1] - 1 && a.b[2] <= b.b[2] + 1 && a.b[3] <= b.b[3] + 1;
function groups(subs) { const big = subs.slice().sort((a, b) => b.a - a.a), out = []; for (const u of big) { const g = out.find((o) => inside(u, o[0]) && u.a < o[0].a * .5); if (g) g.push(u); else out.push([u]); } return out; }
const box = (g) => g.reduce((b, u) => [Math.min(b[0], u.b[0]), Math.min(b[1], u.b[1]), Math.max(b[2], u.b[2]), Math.max(b[3], u.b[3])], [1e9, 1e9, -1e9, -1e9]);
const files = { A: read('lettering.svg'), B: read('title.svg'), C: read('cloud-lettering.svg'), I: read('cloud.svg') };
if (process.argv.includes('--list')) for (const k in files) { console.log(k, files[k].vb.join(' '), files[k].subs.length, 'parts'); for (const g of groups(files[k].subs)) console.log('  ', box(g).map(Math.round).join(' '), 'area', Math.round(g[0].a), 'holes', g.length - 1); }
const CREAM = '#fff3dc', K = .5; // half of the drawing's own scale: one unit is still under a third of a pixel on a big screen
const svg = (vb, d, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.map((v) => Math.round(v * K)).join(' ')}" role="img" aria-label="Christmas Abundance"><path fill="${CREAM}" fill-rule="evenodd" d="${d}"/>${extra}</svg>`;
const big = (subs) => subs.filter((u) => u.a > 40);
fs.writeFileSync(new URL('logo.svg', OUT), svg(files.B.vb, pathOf(big(files.B.subs), K)));
fs.writeFileSync(new URL('lettering.svg', OUT), svg(files.A.vb, pathOf(big(files.A.subs), K)));
fs.writeFileSync(new URL('cloud-logo.svg', OUT), svg(files.C.vb, pathOf(big(files.C.subs), K)));
fs.writeFileSync(new URL('cloud.svg', OUT), svg(files.I.vb, pathOf(big(files.I.subs), K)));
// tab and phone icons: drawn separately for small sizes, taken as they are
for (const [from, to] of [['favicon.svg', 'icon.svg'], ['apple-touch-icon.png', 'icon-180.png'], ['icon-512.png', 'icon-512.png']]) fs.copyFileSync(SRC + 'icons/' + from, new URL(to, OUT));
// parts for the animated title: letters in reading order, the T with its long stroke, the gift, the cloud from the ground up
const part = (g, name) => ({ n: name, b: box(g).map((v) => Math.round(v * K)), d: pathOf(g, K) });
const B = groups(big(files.B.subs)), H = files.B.vb[3]; const gift = B.filter((g) => box(g)[0] > 2900 && box(g)[3] < 460), specks = B.filter((g) => g[0].a < 1000 && !gift.includes(g)), rest = B.filter((g) => !gift.includes(g) && !specks.includes(g));
const row2 = rest.filter((g) => box(g)[3] > 1000).sort((a, b) => box(a)[0] - box(b)[0]), row1 = rest.filter((g) => !row2.includes(g)).sort((a, b) => box(a)[0] - box(b)[0]), tee = row1.find((g) => box(g)[2] - box(g)[0] > 800);
const cl = groups(big(files.I.subs)).sort((a, b) => box(b)[3] - box(a)[3]);
const json = { box: files.B.vb.map((v) => Math.round(v * K)), row1: row1.map((g, i) => part(g === tee ? g.concat(specks.flat()) : g, 'CHRISTMAS'[i])), row2: row2.map((g, i) => part(g, 'ABUNDANCE'[i])), gift: part(gift.flat(), 'gift'), cloud: { box: files.I.vb.map((v) => Math.round(v * K)), parts: cl.map((g, i) => part(g, 'c' + i)) } };
fs.writeFileSync(new URL('logo.json', OUT), JSON.stringify(json)); void H;
console.log('row1', json.row1.map((p) => p.n + p.b).join(' | ')); console.log('row2', json.row2.map((p) => p.n + p.b).join(' | ')); console.log('gift', json.gift.b, 'cloud', json.cloud.parts.map((p) => p.b.join(',')).join(' | '));
for (const n of ['logo.svg', 'lettering.svg', 'cloud-logo.svg', 'cloud.svg', 'icon.svg', 'logo.json']) console.log(n, fs.statSync(new URL(n, OUT)).size);
export { read, groups, box, pathOf, files, OUT };
