// THE LIST: old parchment, rolled at the top, curling at the bottom right.
ART.paper = { max: 11600, draw() {
  const W = 480, H = 600, c = mk(W, H), g = c.g, N = makeNoise(11), R = makeRng(5);
  const left = (y) => 25 + 9 * (N.fbm(y * .018, 3.1, 3) - .5) + 5 * (N(y * .16, 9.2) - .5) + 9 * Math.max(0, N(y * .05, 20.5) - .78) * 4;
  const right = (y) => 456 + 9 * (N.fbm(y * .017, 33.1, 3) - .5) + 5 * (N(y * .15, 49.2) - .5) - 9 * Math.max(0, N(y * .055, 60.5) - .78) * 4;
  const bot = (x) => 576 + 12 * (N.fbm(x * .016, 73.1, 3) - .5) + 6 * (N(x * .14, 89.2) - .5) - 14 * Math.max(0, N(x * .05, 95.5) - .72) * 3;
  // fold line of the loose corner: a point p is past it when dot(p - A, n) > 0
  const A = [352, 590], B = [470, 486], fx = B[0] - A[0], fy = B[1] - A[1], fl = Math.hypot(fx, fy), nx = -fy / fl, ny = fx / fl; // points to the lower right corner
  const s = SS, w = c.width, h = c.height, im = g.createImageData(w, h), d = im.data;
  const hi = hex('#fbeec8'), mid = hex('#eed7a2'), lo = hex('#c99a58'), burn = hex('#7a4a22'), back = hex('#d9b577');
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = i / s, y = j / s, k = (j * w + i) * 4; const L = left(y), Rr = right(y), Bo = bot(x);
    let e = Math.min(x - L, Rr - x, Bo - y); if (y < 30) e = Math.min(e, 99);
    const past = (x - A[0]) * nx + (y - A[1]) * ny; let col = null, a = 0;
    if (e > -.6 && past < 0 && y > 26) {
      const t = clamp((x / W) * .55 + (y / H) * .62 + (N.fbm(x * .012, y * .012, 3) - .5) * .5); col = mix(hi, mid, smooth(0, .75, t)); col = mix(col, lo, smooth(.72, 1.25, t) * .7);
      const wave = Math.sin(y * .021 + x * .004 + 1.1) * .035 + Math.sin(y * .047 - x * .011) * .014; const blot = (N.fbm(x * .03 + 9, y * .03, 3) - .5);
      col = mix(col, lo, clamp(blot * 1.1 - .12) * .55); const ed = 1 - smooth(0, 26 + 10 * N(x * .05, y * .05), e); col = mix(col, burn, ed * ed * .72); if (e < 1.4) col = mix(col, hex('#5a3315'), .55);
      const roll = 1 - smooth(48, 84, y); const m = 1 + wave - roll * .42; col = col.map((v) => v * m);
      const cs = smooth(-46, 0, past); col = col.map((v, q) => v * (1 - cs * [.34, .38, .36][q])); a = smooth(-.6, .4, e);
    }
    if (col) { d[k] = clamp(col[0], 0, 255); d[k + 1] = clamp(col[1], 0, 255); d[k + 2] = clamp(col[2], 0, 255); d[k + 3] = a * 255; }
  }
  g.putImageData(im, 0, 0);
  // broad visible brushwork, only on the paper
  g.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 70; i++) { const x = 30 + R() * 420, y = 70 + R() * 500, l = 60 + R() * 150, up = R() < .55; brush(g, [[x, y], [x + l * .5, y + (R() - .5) * 14], [x + l, y + (R() - .5) * 22]], { w: 12 + R() * 22, color: up ? [255, 243, 208] : [206, 160, 96], alpha: up ? .09 : .06, rng: R, dry: .75, density: .7, vary: 12, taper: .22 }); }
  // cocoa: a mug ring, a drip and a few freckles
  const wet = (cx, cy, r, a, sq = 1) => { const x0 = Math.max(0, (cx - r - 16) * SS | 0), y0 = Math.max(0, (cy - r - 16) * SS | 0), ww = Math.min(w - x0, (2 * r + 32) * SS | 0), hh = Math.min(h - y0, (2 * r + 32) * SS | 0), im2 = g.getImageData(x0, y0, ww, hh), q = im2.data, ink = hex('#6b3515');
    for (let j = 0; j < hh; j++) for (let i = 0; i < ww; i++) { const k = (j * ww + i) * 4; if (q[k + 3] < 200) continue; const x = (x0 + i) / SS, y = (y0 + j) / SS, dx = x - cx, dy = (y - cy) * sq, an = Math.atan2(dy, dx), rr = r + 5 * (N(Math.cos(an) * 1.6 + 4, Math.sin(an) * 1.6 + 4) - .5), dd = Math.hypot(dx, dy) - rr, pr = N.fbm(Math.cos(an) * 1.9 + 9, Math.sin(an) * 1.9 + 9, 2);
      const t = (Math.exp(-dd * dd / (2.2 + 9 * pr * pr)) * smooth(.28, .62, pr) + .10 * Math.exp(-((dd + 5) * (dd + 5)) / 30)) * a; for (let z = 0; z < 3; z++) q[k + z] = lerp(q[k + z], ink[z], t); } g.putImageData(im2, x0, y0); };
  wet(88, 512, 46, .62); wet(438, 236, 40, .26, .9);
  for (let i = 0; i < 16; i++) { g.fillStyle = `rgba(104,58,26,${.12 + R() * .22})`; g.beginPath(); g.arc(40 + R() * 400, 480 + R() * 80, .8 + R() * 2.4, 0, TAU); g.fill(); }
  g.globalCompositeOperation = 'source-over';
  // the loose corner: the back of the sheet folding towards us
  { const C = [B[0] - 4, A[1] - 6], q = ((C[0] - A[0]) * nx + (C[1] - A[1]) * ny), K = [C[0] - 2 * q * nx * .82, C[1] - 2 * q * ny * .82]; g.save(); g.beginPath(); g.moveTo(A[0] - 2, A[1] - 6); g.bezierCurveTo(A[0] + 2, A[1] - 34, K[0] - 14, K[1] + 26, K[0], K[1]); g.bezierCurveTo(K[0] + 24, K[1] - 6, B[0] - 30, B[1] + 4, B[0] - 8, B[1] + 2); g.quadraticCurveTo(B[0] - 34, B[1] + 62, A[0] - 2, A[1] - 6); g.closePath();
    const gr = g.createLinearGradient(K[0], K[1], K[0] + nx * q * 1.5, K[1] + ny * q * 1.5); gr.addColorStop(0, '#b98a4e'); gr.addColorStop(.28, '#f4dfae'); gr.addColorStop(.5, '#fdf1d0'); gr.addColorStop(.78, '#cfa263'); gr.addColorStop(1, '#7b4d24'); g.fillStyle = gr; g.fill(); g.lineWidth = 1; g.strokeStyle = 'rgba(92,52,20,.75)'; g.stroke(); g.clip();
    for (let i = 0; i < 16; i++) { const t = R(); brush(g, [[lerp(A[0], K[0], t), lerp(A[1], K[1], t)], [lerp(A[0], B[0], .5) + (R() - .5) * 30, lerp(A[1], B[1], .5)], [lerp(K[0], B[0], t), lerp(K[1], B[1], t)]], { w: 7, color: R() < .5 ? [255, 246, 218] : [190, 140, 80], alpha: .12, rng: R, density: .6 }); } g.restore(); }
  // the roll at the top
  { const x0 = 10, x1 = 470, y0 = 7, y1 = 51, my = (y0 + y1) / 2, ry = (y1 - y0) / 2; const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, '#8a5a2c'); gr.addColorStop(.16, '#e6c488'); gr.addColorStop(.34, '#fff3d2'); gr.addColorStop(.6, '#dcb676'); gr.addColorStop(.86, '#94632f'); gr.addColorStop(1, '#5d3717');
    g.beginPath(); g.moveTo(x0 + 9, y0); for (let x = x0 + 9; x <= x1 - 9; x += 4) g.lineTo(x, y0 + 2 * (N(x * .05, 5) - .5)); g.ellipse(x1 - 9, my, 9, ry, 0, -Math.PI / 2, Math.PI / 2); for (let x = x1 - 9; x >= x0 + 9; x -= 4) g.lineTo(x, y1 + 3.5 * (N(x * .06, 15) - .5)); g.ellipse(x0 + 9, my, 9, ry, 0, Math.PI / 2, Math.PI * 1.5); g.closePath(); g.fillStyle = gr; g.fill(); g.save(); g.clip();
    for (let i = 0; i < 46; i++) { const y = y0 + R() * (y1 - y0), x = x0 + R() * 420, t = (y - y0) / (y1 - y0); brush(g, [[x, y], [x + 40 + R() * 60, y + (R() - .5) * 3]], { w: 3 + R() * 5, color: t < .5 ? [255, 246, 220] : [120, 74, 34], alpha: .16, rng: R, dry: .6, density: .8 }); }
    const vg = g.createLinearGradient(x0, 0, x1, 0); vg.addColorStop(0, 'rgba(70,38,14,.35)'); vg.addColorStop(.12, 'rgba(70,38,14,0)'); vg.addColorStop(.8, 'rgba(70,38,14,0)'); vg.addColorStop(1, 'rgba(60,30,10,.5)'); g.fillStyle = vg; g.fillRect(x0, y0, x1 - x0, y1 - y0); g.restore();
    for (const [cx, dir] of [[x0 + 9, 1], [x1 - 9, -1]]) { g.save(); g.beginPath(); g.ellipse(cx, my, 8.6, ry - .4, 0, 0, TAU); const eg = g.createLinearGradient(0, y0, 0, y1); eg.addColorStop(0, '#caa062'); eg.addColorStop(.5, '#a87a40'); eg.addColorStop(1, '#5e3a18'); g.fillStyle = eg; g.fill(); g.clip(); g.strokeStyle = '#53300f'; g.lineWidth = 1.7; g.beginPath(); for (let a = 0; a < TAU * 2.7; a += .15) { const r = 1 - a / (TAU * 2.9); const x = cx + dir * Math.cos(a) * 8.2 * r, y = my + Math.sin(a) * (ry - 1) * r; a ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); g.restore(); } }
  // THE LIST, by hand with a loaded brush
  { const red = [142, 16, 20], S = (pts, w = 9.6, dry = .3) => brush(g, pts, { w, color: red, rng: R, dry, vary: 34, density: 2, taper: .04 }); const y = 62, b = 103;
    let x = 104; S([[x, y + 3], [x + 16, y + 1], [x + 34, y]]); S([[x + 18, y + 2], [x + 16, y + 20], [x + 13, b]]);                                                                       // T
    x = 148; S([[x + 4, y], [x + 2, y + 20], [x, b]]); S([[x + 27, y - 2], [x + 25, y + 20], [x + 23, b + 1]]); S([[x + 2, y + 22], [x + 25, y + 19]], 8);                           // H
    x = 191; S([[x + 4, y], [x + 2, y + 20], [x, b]]); S([[x + 4, y + 2], [x + 26, y]], 8.5); S([[x + 3, y + 21], [x + 21, y + 19]], 8); S([[x, b - 3], [x + 25, b - 5]], 8.5);              // E
    x = 243; S([[x + 4, y - 2], [x + 2, y + 20], [x, b]]); S([[x, b - 3], [x + 24, b - 6]], 9);                                                                                   // L
    x = 283; S([[x + 4, y - 1], [x + 2, y + 20], [x, b]]);                                                                                                                    // I
    x = 303; S([[x + 25, y + 5], [x + 14, y - 1], [x + 4, y + 7], [x + 11, y + 19], [x + 21, y + 28], [x + 15, b - 1], [x - 1, b - 6]], 9);                                         // S
    x = 338; S([[x, y + 3], [x + 18, y], [x + 37, y - 2]]); S([[x + 20, y + 1], [x + 18, y + 20], [x + 15, b + 1]]);                                                                // T
    brush(g, [[96, 113], [170, 109], [262, 112], [352, 107], [391, 99], [397, 88], [388, 84], [383, 92], [392, 101]], { w: 3.6, color: red, rng: R, dry: .5, vary: 30, density: 2.4, taper: .02 });
    for (const [sx, sy, r] of [[82, 88, 7], [84, 88, 0]]) if (r) for (let a = 0; a < 3; a++) { const t = a * Math.PI / 3 + .2; S([[sx - Math.cos(t) * r, sy - Math.sin(t) * r], [sx + Math.cos(t) * r, sy + Math.sin(t) * r]], 2.6, .2); }
    for (let i = 0; i < 9; i++) { g.fillStyle = rgb(red, .75); g.beginPath(); g.arc(96 + R() * 300, 108 + R() * 12, .5 + R() * 1.3, 0, TAU); g.fill(); } }
  return quantAlpha(down(c), 6);
} };
