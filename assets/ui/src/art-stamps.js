// snap to a handful of inks and pressures so the lossless file is tiny
function palette(c, cols, levels) { const g = c.getContext('2d'), im = g.getImageData(0, 0, c.width, c.height), a = im.data; for (let i = 0; i < a.length; i += 4) { const v = Math.round(a[i + 3] / 255 * levels) / levels; if (v < .2) { a[i] = a[i + 1] = a[i + 2] = a[i + 3] = 0; continue; } let b = cols[0], bd = 1e9; for (const q of cols) { const e = (q[0] - a[i]) ** 2 + (q[1] - a[i + 1]) ** 2 + (q[2] - a[i + 2]) ** 2; if (e < bd) { bd = e; b = q; } } a[i] = b[0]; a[i + 1] = b[1]; a[i + 2] = b[2]; a[i + 3] = v * 255; } g.putImageData(im, 0, 0); return c; }
// Rubber stamps: one ink, uneven pressure, rough edges.
function stamp({ w, h, lines, color, dark, seed, splat = 0, holes = .5, radius = 10, pad = 5 }) { return () => {
  const m = mk(w, h), g = m.g, R = makeRng(seed), N = makeNoise(seed * 7 + 3); g.fillStyle = g.strokeStyle = '#000';
  const b = pad; g.lineWidth = h > 120 ? 6.5 : 5.5; g.beginPath(); g.roundRect(b + 2, b + 2, w - 2 * b - 4, h - 2 * b - 4, radius); g.stroke(); g.lineWidth = h > 120 ? 2.3 : 2; const q = h > 120 ? 9 : 7.5; g.beginPath(); g.roundRect(b + q, b + q, w - 2 * b - 2 * q, h - 2 * b - 2 * q, radius * .5); g.stroke();
  const inner = [b + q + (h > 120 ? 11 : 9), b + q + (h > 120 ? 7 : 6)], ih = (h - 2 * inner[1]) / lines.reduce((s, l) => s + (l.k || 1), 0); let y = inner[1];
  for (const l of lines) { const H = ih * (l.k || 1); g.font = '200px Impact'; g.textBaseline = 'alphabetic'; const mt = g.measureText(l.t), cap = mt.actualBoundingBoxAscent, tw = mt.actualBoundingBoxLeft + mt.actualBoundingBoxRight; const sy = (H - (lines.length > 1 ? 7 : 1)) / cap, sx = (w - 2 * inner[0]) / tw; g.save(); g.translate(inner[0], y + H - (lines.length > 1 ? 3.5 : .5)); g.scale(sx, sy); g.fillText(l.t, mt.actualBoundingBoxLeft, 0); g.restore(); y += H; }
  for (let i = 0; i < splat; i++) { const a = R() * TAU, e = 1 + R() * .12; const x = w / 2 + Math.cos(a) * w * .47 * e, yy = h / 2 + Math.sin(a) * h * .45 * e, r = 1 + R() * R() * 5.5; g.beginPath(); g.ellipse(x, yy, r * 1.3, r, a, 0, TAU); g.fill(); }
  const W = m.width, H = m.height, src = g.getImageData(0, 0, W, H).data, o = mk(w, h), im = o.g.createImageData(W, H), d = im.data, c0 = hex(color), c1 = hex(dark);
  const tilt = R() * TAU, q1 = .24 * Math.min(1, 100 / h);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = i / SS, yy = j / SS; const dx = (N(x * q1, yy * q1) - .5) * 1.9 + (N(x * .07 + 9, yy * .07) - .5) * 2.4, dy = (N(x * q1 + 40, yy * q1) - .5) * 1.9 + (N(x * .07 + 70, yy * .07) - .5) * 2.4; const si = clamp(Math.round(i + dx * .8), 0, W - 1), sj = clamp(Math.round(j + dy * .8), 0, H - 1); let a = src[(sj * W + si) * 4 + 3] / 255; const k = (j * W + i) * 4;
    if (a > 0) { const press = clamp(.5 + 1.05 * ((x / w - .5) * Math.cos(tilt) + (yy / h - .5) * Math.sin(tilt)) + .5 * (N.fbm(x * .02 + 3, yy * .028, 2) - .5)); const weak = smooth(.42, .02, press), blot = N.fbm(x * .10 + 5, yy * .13, 2); const worn = smooth(.02, -.05, blot - (.17 + .42 * weak * (.5 + holes))), speck = N(x * q1 * 1.75 + 3, yy * q1 * 1.75) > .945 - .10 * weak - .02 * holes ? 1 : 0; a *= 1 - .6 * worn; if (speck) a = 0; const cc = c0; d[k] = cc[0]; d[k + 1] = cc[1]; d[k + 2] = cc[2]; d[k + 3] = clamp(a) * 255; } }
  o.g.putImageData(im, 0, 0); return palette(down(o), [c0, c1], 3);
}; }
Object.assign(ART, {
  'stamp-nice': { max: 2600, lossless: true, draw: stamp({ w: 210, h: 86, lines: [{ t: 'NICE' }], color: '#1f8449', dark: '#125c31', seed: 3 }) },
  'stamp-naughty': { max: 2700, lossless: true, draw: stamp({ w: 280, h: 86, lines: [{ t: 'NAUGHTY' }], color: '#c8161d', dark: '#8f0b12', seed: 8 }) },
  'stamp-delivered': { max: 2800, lossless: true, draw: stamp({ w: 340, h: 86, lines: [{ t: 'DELIVERED' }], color: '#1f8449', dark: '#125c31', seed: 14 }) },
  'stamp-handled': { max: 2700, lossless: true, draw: stamp({ w: 300, h: 86, lines: [{ t: 'HANDLED' }], color: '#26201f', dark: '#0f0b0c', seed: 24 }) },
  'stamp-newinfo': { max: 5600, lossless: true, draw: stamp({ w: 448, h: 136, lines: [{ t: 'SANTA HAS', k: 1 }, { t: 'NEW INFORMATION', k: 1 }], color: '#d3131b', dark: '#8c0910', seed: 31, splat: 22, holes: .35, pad: 7 }) },
});
