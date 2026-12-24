// Wrapping papers for the parcels that belong to a sleigh (the Moon, Elf Village): one small painted cell each, the whole cell on every side of the box.
const paper = (c, strokes, motif) => (x, m, P) => { const { W, H, rnd } = m; P.brush(x, W, H, rnd, c, strokes, { n: 70, a: .14, w: 14 }); motif(x, m, P); const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(255,255,255,.1)'); g.addColorStop(.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(20,0,30,.24)'); x.fillStyle = g; x.fillRect(0, 0, W, H); };
// rows of n, every second row moved by half a step; each one a little off, as by hand
const rows = (m, n, f) => { const s = m.W / n; for (let j = 0; j <= n; j++) for (let i = -1; i <= n; i++) f((i + .5 + (j % 2) * .5) * s + (m.rnd() - .5) * s * .12, (j + .5) * s + (m.rnd() - .5) * s * .12, s, i + j * 3); };
const dot = (x, a, b, r, c) => { x.fillStyle = c; x.beginPath(); x.ellipse(a, b, r, r * .92, .4, 0, 7); x.fill(); };
const five = (x, a, b, r, c) => { x.fillStyle = c; x.beginPath(); for (let i = 0; i < 10; i++) { const t = i * Math.PI / 5 - 1.45, q = i % 2 ? r * .45 : r; x.lineTo(a + Math.cos(t) * q, b + Math.sin(t) * q); } x.fill(); };
const dots = (n, r, c, hi) => (x, m) => rows(m, n, (a, b, s) => { dot(x, a + 1.5, b + 2.5, s * r, 'rgba(30,0,20,.35)'); dot(x, a, b, s * r, c); if (hi) dot(x, a - s * r * .3, b - s * r * .35, s * r * .35, hi); });
const twinkles = (c) => (x, m, P) => rows(m, 3.6, (a, b, s, k) => k % 3 ? P.star(x, a, b, s * (k % 2 ? .24 : .15), c, { points: 4 }) : dot(x, a, b, s * .06, c));
export const wraps = {
  sea: paper(['#2f938d', '#2a817d', '#236e6c', '#1b5654'], ['#46aea4', '#1c5a5c'], (x, m, P) => rows(m, 3.5, (a, b, s, k) => { for (let i = 0; i < 3; i++) { const t = i * Math.PI / 3 + k, u = Math.cos(t) * s * .27, v = Math.sin(t) * s * .27; P.line(x, [[a - u, b - v], [a + u, b + v]], 4, '#f4ecd6'); } dot(x, a, b, 4, '#ffe08a'); })),
  night: paper(['#5148a8', '#473f98', '#3d3585', '#2c2664'], ['#6a5ec4', '#2e2870'], (x, m, P) => rows(m, 3.5, (a, b, s, k) => k % 2 ? dot(x, a, b, s * .07, '#ffe9b0') : P.star(x, a, b, s * .3, '#ffd05a'))),
  satin: paper(['#ea2a34', '#dc1f2c', '#c81624', '#98101e'], ['#ff5a50', '#a4101e'], dots(4.5, .16, '#fff0d4')),
  silk: paper(['#fff4dc', '#fbebcd', '#f1dcb8', '#d9bf98'], ['#fffaf0', '#e8cfa8'], dots(4.5, .17, '#d8202c', '#ff7a6a')),
  cherry: paper(['#c21a28', '#ae121f', '#960c18', '#6e0812'], ['#d63a3c', '#780a16'], (x, m, P) => { for (let i = -7; i < 8; i++) P.line(x, [[i * m.W / 7, m.H], [i * m.W / 7 + m.H, 0]], m.W / 22, i % 2 ? '#fff0d4' : '#f0b440', { alpha: .92 }); }),
  gold: paper(['#ffc23c', '#f9b22a', '#ea9e1c', '#c27a12'], ['#ffd872', '#d48a14'], dots(4.5, .15, '#d8202c', '#ff7a6a')),
  berry: paper(['#f03038', '#e2222c', '#ce1a26', '#9c1220'], ['#ff5c54', '#aa1420'], (x, m, P) => rows(m, 3.5, (a, b, s, k) => k % 2 ? dot(x, a, b, s * .08, '#fff0d4') : five(x, a, b, s * .27, '#fff0d4'))),
  // Cloud Nine: sweets, stars and a sky or two
  bloom: paper(['#ff5a78', '#f2405f', '#dc2c4e', '#ab1c3c'], ['#ff8898', '#c4244a'], twinkles('#ffe08a')),
  seafoam: paper(['#5ce0c4', '#43cdb2', '#33b49c', '#238874'], ['#8cf0da', '#2aa48e'], twinkles('#ffe9a0')),
  grape: paper(['#a06af0', '#8a52de', '#7440c4', '#542c94'], ['#bc90fa', '#6636b0'], dots(4.5, .13, '#ffdf7a')),
  butter: paper(['#ffdc62', '#ffcc48', '#f4b834', '#cc9020'], ['#ffeb9a', '#e4a428'], dots(4.5, .16, '#f2486a', '#ff9aa8')),
  iris: paper(['#7a7cf4', '#6466e4', '#5052cc', '#383a98'], ['#9ea0ff', '#4446b8'], (x, m, P) => rows(m, 3.5, (a, b, s, k) => k % 2 ? dot(x, a, b, s * .07, '#fff4d8') : five(x, a, b, s * .27, '#fff4d8'))),
  petal: paper(['#ffaed0', '#fb94c0', '#ee7cb0', '#c4588c'], ['#ffd0e4', '#e06ca4'], dots(4, .17, '#fff4ec')),
  aurora: paper(['#6cc8ff', '#50b4f8', '#3a9ce8', '#2874b8'], ['#a0e0ff', '#2c8cd8'], (x, m) => rows(m, 3, (a, b, s) => { for (const [u, v, r] of [[-.16, .03, .12], [0, -.05, .16], [.17, .03, .12]]) dot(x, a + u * s, b + v * s, r * s, '#f4faff'); })),
};
// cells for the atlas, two beside each other from [x, y] on
export const wrapCells = (names, x, y, s) => Object.fromEntries(names.map((n, i) => [n, { at: [x + (i % 2) * (s + 8), y + (i >> 1) * (s + 8), s, s] }]));
