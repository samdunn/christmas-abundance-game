// The combo counter and the medals. One sign painter's hand, one flat colour at a time, a pin a general would wear with a straight face.
// Why it moves the way it does: contact is loudest on frame one (oversize, flash colour, freeze), then it rings out like a struck thing;
// words land one by one so each is its own hit; bigger tiers get bigger by scale, crop and motion, never by decoration; the timer is a fuse you can feel;
// losing it breaks. Everything runs on real time, so slow motion in the world never makes the counter feel late.
// createCombo(ctx) -> { update(realDt), show(b), setAudio(audioCtx, destNode) }   (audio.js calls setAudio once sound is unlocked; from then on this file fires its own sounds, in step with its letters)
import { createComboSfx, MEDAL_BEATS, tuning } from '../audio/combo-sfx.js';
import { MEDALS, medalAt } from '../game/medals.js';
import { GAME } from '../core/name.js';

const TAU = Math.PI * 2, clamp = (x, a, b) => (x < a ? a : x > b ? b : x), lerp = (a, b, t) => a + (b - a) * t;
const ring = (t, per, dec) => (t < 0 ? 1 : Math.exp(-dec * t) * Math.cos(TAU * t / per)); // 1 at contact, then rings out
// sprites are baked in CPU memory (a phone that drops its GPU context would come back with blank art), then become ImageBitmaps so the GPU keeps one texture each
const G2 = (c) => c.getContext('2d', { willReadFrequently: true });
const still = (o, k) => { if (self.createImageBitmap) createImageBitmap(o[k]).then((b) => { o[k] = b; }, () => {}); return o; };
const cvs = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
const tint = (g, fill) => { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = fill; g.fillRect(0, 0, g.canvas.width, g.canvas.height); g.restore(); };
const rng = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;

/* ---------- the lettering: the logo's own hand as a font. One flat colour, one soft shadow, nothing else ---------- */
const at = (p) => new URL('../../' + p, import.meta.url).href, BAKE = 176, CAPF = .79, PX = Math.round(BAKE / CAPF); // capitals baked 176 px high; they are .79 of the font size
const FACE = PX + 'px AbundanceBrush, Abundance, Impact, "Arial Narrow Bold", sans-serif', ALT = 'AENSCOTL'; // these have a second version, for doubles
const ruler = cvs(4, 4).getContext('2d'), pairs = new Map();
const loadBrush = async () => { const f = new FontFace('AbundanceBrush', `url(${at('assets/ui/brush.ttf')})`); await f.load(); document.fonts.add(f); };
const width = (t) => { ruler.font = FACE; return ruler.measureText(t).width; };
const kern = (a, b) => { const p = a + b; let k = pairs.get(p); if (k === undefined) pairs.set(p, k = (width(p) - width(a) - width(b)) / BAKE); return k; };
// sprite + its shadow: wide, soft, dark, baked at an eighth of the size
function record(m, w, cap, pad, ch) { const k = 8, sp = 7, sh = cvs(m.width / k + sp * 2, m.height / k + sp * 2), g = G2(sh); g.globalAlpha = .1; for (let i = 0; i < 22; i++) { const a = i * 2.4, r = Math.sqrt(i / 22) * 4.6; g.drawImage(m, sp + Math.cos(a) * r, sp + .8 + Math.sin(a) * r, m.width / k, m.height / k); } tint(g, '#050818'); return still({ m, sh, w, cap, pad, ch, cw: m.width, hh: m.height, k, sp, t: {} }, 'sh'); }
function bakeLetter(ch) {
  ruler.font = FACE; const q = ruler.measureText(ch), pad = Math.ceil(Math.max(BAKE * .08, q.actualBoundingBoxLeft, q.actualBoundingBoxRight - q.width, q.actualBoundingBoxAscent - BAKE, q.actualBoundingBoxDescent) + 3);
  const m = cvs(q.width + pad * 2, BAKE + pad * 2), g = G2(m); g.font = FACE; g.fillStyle = '#fff'; g.fillText(ch, pad, pad + BAKE); return record(m, q.width, BAKE, pad, ch);
}
// the medal that shares the game's name wears the real lettering, cut into its letters so each can land on its own
async function loadArt() {
  const r = await fetch(at(GAME.lettering)); if (!r.ok) return null; const s = await r.text(), vb = s.match(/viewBox="([^"]+)"/)[1].split(/[ ,]+/).map(Number), subs = [], L = [];
  for (const m of s.matchAll(/\sd="([^"]+)"/g)) for (const p of m[1].split(/(?=M)/)) { const tk = p.match(/[a-zA-Z]|-?\d*\.?\d+/g) || []; let i = 0, c = '', x = 0, y = 0, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const n = () => +tk[i++];
    while (i < tk.length) { if (/[a-zA-Z]/.test(tk[i])) c = tk[i++]; if (c === 'z' || c === 'Z') { c = ''; continue; } if (c === 'M') { x = n(); y = n(); c = 'L'; } else if (c === 'L') { x = n(); y = n(); } else if (c === 'l') { x += n(); y += n(); } else if (c === 'c') { i += 4; x += n(); y += n(); } else if (c === 'C') { i += 4; x = n(); y = n(); } else return null; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } if (x1 > x0) subs.push({ d: p, x0, y0, x1, y1, a: (x1 - x0) * (y1 - y0) }); }
  subs.sort((a, b) => b.a - a.a); for (const q of subs) { const home = L.find((l) => q.x0 >= l.x0 && q.y0 >= l.y0 && q.x1 <= l.x1 && q.y1 <= l.y1); if (home) home.d += q.d; else L.push(q); } // holes go with their letter
  const words = GAME.words; if (L.length !== words.join('').length) return null; L.sort((a, b) => a.y0 + a.y1 - b.y0 - b.y1); let i = 0; const rows = words.map((w) => L.slice(i, i += w.length).sort((a, b) => a.x0 + a.x1 - b.x0 - b.x1)); return { text: words.join(' '), w: vb[2], h: vb[3], rows, u: .66 };
}
function bakeArt(l, u) { const pad = 6, m = cvs((l.x1 - l.x0) * u + pad * 2, (l.y1 - l.y0) * u + pad * 2), g = G2(m); g.setTransform(u, 0, 0, u, pad - l.x0 * u, pad - l.y0 * u); g.fillStyle = '#fff'; g.fill(new Path2D(l.d), 'evenodd'); return record(m, (l.x1 - l.x0) * u, (l.y1 - l.y0) * u, pad, ''); }
const paint = (G, col) => { let c = G.t[col]; if (!c) { c = cvs(G.cw, G.hh); const g = G2(c); g.drawImage(G.m, 0, 0); tint(g, col); G.t[col] = c; still(G.t, col); } return c; };

/* ---------- decorations: struck metal on a striped ribbon, worn with a straight face ---------- */
const PIN = 240, P2 = (d) => new Path2D(d);
const METAL = { silver: ['#f3f6fa', '#aab4c1', '#566172'], bronze: ['#efc79c', '#ad713f', '#54301a'], gold: ['#fbe6a4', '#c89a35', '#6b4710'] };
// tier: metal, ribbon stripes [colour, width] from the left edge to the middle (mirrored), shape of the pendant
const DECO = [null,
  { m: 'silver', r: [['#1f2f63', 5], ['#e9edf5', 2], ['#1f2f63', 3]], s: 'disc' }, { m: 'bronze', r: [['#1d5b3c', 4], ['#b8202a', 2], ['#1d5b3c', 4]], s: 'disc' }, { m: 'gold', r: [['#a81a24', 5], ['#d9ab45', 2.4], ['#a81a24', 2.6]], s: 'star5' },
  { m: 'silver', r: [['#efe6d2', 2.4], ['#a81a24', 2.4], ['#efe6d2', 2.4], ['#a81a24', 2.8]], s: 'star8' }, { m: 'gold', r: [['#a81a24', 4], ['#efe6d2', 1.4], ['#1d5b3c', 4.6]], s: 'shield' }, { m: 'bronze', r: [['#54433a', 4], ['#d98b3a', 2], ['#efe6d2', 4]], s: 'disc' }, { m: 'gold', r: [['#d9ab45', 3], ['#a81a24', 2], ['#efe6d2', 1.4], ['#1d5b3c', 3.6]], s: 'wreath' }];
const ICON = [null,
  'M0,-22 C11,-22 14,-10 15,0 C15.5,8 19,11 22,15 L-22,15 C-19,11 -15.5,8 -15,0 C-14,-10 -11,-22 0,-22Z M-5,18 A5,5 0 0 0 5,18Z', // bell, silent
  'M-13,-12 H-5 V-4 H-13Z M5,-12 H13 V-4 H5Z M-17,7 H17 V12 H-17Z', // regulation smile: perfectly level
  'M-17,-7 H17 V17 H-17Z M-20,-14 H20 V-7 H-20Z M-3,-14 C-14,-26 -20,-14 -3,-14Z M3,-14 C14,-26 20,-14 3,-14Z', // one gift
  'M-14,-11 A6,6 0 0 1 -4,-11 L-6,-9 A4,4 0 0 0 -12,-9Z M4,-11 A6,6 0 0 1 14,-11 L12,-9 A4,4 0 0 0 6,-9Z M-17,2 H17 C15,16 8,20 0,20 C-8,20 -15,16 -17,2Z', // laughing
  'M-13,10 V-2 A13,13 0 0 1 13,-2 V10Z M-19,13 H19 V20 H-19Z M-2,-28 H2 V-19 H-2Z M-23,-17 L-20,-20 L-15,-14 L-18,-12Z M23,-17 L20,-20 L15,-14 L18,-12Z', // the beacon
  'M0,-24 A9,9 0 0 1 6,-8 L20,-7 A4.5,4.5 0 0 1 20,2 L8,3 L15,20 A4.5,4.5 0 0 1 7,24 L0,12 L-5,20 L-12,14 L-7,3 L-20,2 A4.5,4.5 0 0 1 -20,-7 L-6,-8 A9,9 0 0 1 0,-24Z', // gingerbread, one foot short
  null];
const starPath = (n, r1, r2) => { const p = new Path2D(); for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * TAU - Math.PI / 2, r = i % 2 ? r2 : r1; p.lineTo(Math.cos(a) * r, Math.sin(a) * r); } p.closePath(); return p; };
const stripes = (g, r, x0, x1, y, h) => { let sum = 0; for (const [, w] of r) sum += w; const k = (x1 - x0) / 2 / sum, mid = (x0 + x1) / 2; let x = 0; for (const [c, w] of r) { g.fillStyle = c; g.fillRect(x0 + x * k, y, w * k + .6, h); g.fillRect(x1 - (x + w) * k - .6, y, w * k + .6, h); x += w; } g.fillStyle = r[r.length - 1][0]; g.fillRect(mid - .6, y, 1.2, h); };
function pinArt(tier) {
  const d = DECO[tier], [hi, base, lo] = METAL[d.m], c = cvs(PIN, PIN), g = G2(c); g.translate(PIN / 2, PIN / 2); g.scale(PIN / 220, PIN / 220); g.lineJoin = 'round';
  const lin = (y0, y1, ...s) => { const q = g.createLinearGradient(-20, y0, 20, y1); s.forEach((k, i) => q.addColorStop(i / (s.length - 1), k)); return q; };
  // struck shape: dark lip below, light lip above, quiet field between
  const strike = (p, k = 1.6, field = lin(-40, 40, hi, base, base, lo)) => { g.fillStyle = lo; g.save(); g.translate(k * .8, k * 1.2); g.fill(p); g.restore(); g.fillStyle = hi; g.save(); g.translate(-k * .5, -k * .7); g.fill(p); g.restore(); g.fillStyle = field; g.fill(p); };
  g.save(); const rb = P2('M-27,-96 H27 V-34 L15,-20 H-15 L-27,-34Z'); g.clip(rb); stripes(g, d.r, -27, 27, -98, 82); g.fillStyle = 'rgba(0,0,0,.1)'; for (let y = -96; y < -18; y += 3) g.fillRect(-27, y, 54, 1); const q = g.createLinearGradient(-27, 0, 27, 0); q.addColorStop(0, 'rgba(0,0,0,.22)'); q.addColorStop(.3, 'rgba(255,255,255,.12)'); q.addColorStop(1, 'rgba(0,0,0,.28)'); g.fillStyle = q; g.fillRect(-27, -98, 54, 82); g.restore();
  strike(P2('M-31,-101 H31 V-93 H-31Z'), 1); strike(P2('M-15,-22 H15 V-16 H-15Z'), 1); g.lineWidth = 3.4; g.strokeStyle = lo; g.beginPath(); g.arc(.6, -9, 7, 0, TAU); g.stroke(); g.lineWidth = 2; g.strokeStyle = hi; g.beginPath(); g.arc(0, -10, 7, 0, TAU); g.stroke();
  g.translate(0, 46); const disc = (r) => { const p = new Path2D(); p.arc(0, 0, r, 0, TAU); return p; };
  if (d.s === 'disc') { strike(disc(50), 2.4); g.lineWidth = 1.6; g.strokeStyle = lo; g.globalAlpha = .55; g.stroke(disc(42)); g.globalAlpha = 1; }
  else if (d.s === 'star5') { strike(starPath(5, 60, 30), 2.4); strike(disc(33), 1.4); } else if (d.s === 'star8') { strike(starPath(8, 57, 40), 2.4); strike(disc(33), 1.4); }
  else if (d.s === 'shield') { strike(P2('M0,-52 L44,-40 V4 C44,30 22,46 0,56 C-22,46 -44,30 -44,4 V-40Z'), 2.4); g.lineWidth = 1.6; g.strokeStyle = lo; g.globalAlpha = .55; g.stroke(P2('M0,-44 L37,-34 V4 C37,26 19,39 0,48 C-19,39 -37,26 -37,4 V-34Z')); g.globalAlpha = 1; }
  else { for (const s of [-1, 1]) for (let i = 0; i < 8; i++) { const a = Math.PI / 2 + s * (.28 + i * .33), x = Math.cos(a) * 49, y = Math.sin(a) * 49; g.save(); g.translate(x, y); g.rotate(a + s * 1.05); const lf = new Path2D(); lf.ellipse(0, 0, 13, 5.4, 0, 0, TAU); strike(lf, 1.2); g.restore(); } strike(disc(36), 1.8); }
  if (ICON[tier]) { const p = P2(ICON[tier]), k = d.s === 'disc' ? 1.28 : d.s === 'shield' ? 1.3 : 1.02; g.save(); g.scale(k, k); strike(p, 1.3, lin(-24, 24, hi, hi, base)); g.restore(); }
  else { g.font = FACE.replace(PX, 46); g.textAlign = 'center'; for (const [o, col] of [[1.5, lo], [-1, hi], [0, '#a81a24']]) { g.fillStyle = col; g.fillText('25', o - 1, 17 + o); } }
  const f = cvs(PIN, PIN), fg = G2(f); fg.drawImage(c, 0, 0); tint(fg, '#fffaf0'); return still(still({ c, w: f }, 'c'), 'w');
}
// what it becomes once earned: a ribbon bar on the rack
function barArt(tier) { const c = cvs(96, 32), g = G2(c), d = DECO[tier]; stripes(g, d.r, 0, 96, 0, 32); g.fillStyle = 'rgba(0,0,0,.09)'; for (let x = 0; x < 96; x += 3) g.fillRect(x, 0, 1, 32); g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(0, 0, 96, 3); g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(0, 28, 96, 4); const f = cvs(96, 32), fg = G2(f); fg.fillStyle = '#fffaf0'; fg.fillRect(0, 0, 96, 32); return still(still({ c, w: f }, 'c'), 'w'); }

/* ---------- soft sprites ---------- */
function radial(n, stops) { const c = cvs(n, n), g = G2(c), q = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); for (const [a, col] of stops) q.addColorStop(a, col); g.fillStyle = q; g.fillRect(0, 0, n, n); return c; }
function bakeSprites() {
  const S = {}; S.glow = radial(96, [[0, 'rgba(255,240,190,1)'], [.22, 'rgba(255,184,80,.7)'], [.6, 'rgba(255,110,30,.16)'], [1, 'rgba(255,80,20,0)']]); S.dark = radial(96, [[0, 'rgba(5,8,24,.62)'], [.55, 'rgba(5,8,24,.42)'], [1, 'rgba(5,8,24,0)']]);
  { const c = cvs(64, 20), g = G2(c), q = g.createLinearGradient(0, 0, 64, 0); q.addColorStop(0, 'rgba(255,120,20,0)'); q.addColorStop(.6, 'rgba(255,180,60,.9)'); q.addColorStop(1, 'rgba(255,255,235,1)'); g.fillStyle = q; g.beginPath(); g.moveTo(0, 10); g.quadraticCurveTo(48, 2, 60, 7); g.quadraticCurveTo(64, 10, 60, 13); g.quadraticCurveTo(48, 18, 0, 10); g.fill(); S.ember = c; }
  { const c = cvs(24, 24), g = G2(c); g.translate(12, 12); g.fillStyle = '#d9ab45'; g.fill(starPath(5, 11, 4.6)); S.star = c; }
  for (const k in S) still(S, k); return S;
}
// paint thrown off the brush: a few long drops, a few round ones
function fleck(i, col) { const c = cvs(56, 28), g = G2(c), R = rng(97 + i * 131); g.translate(28, 14); g.fillStyle = col; const l = i % 3 ? 5 + R() * 5 : 12 + R() * 11, h = i % 3 ? 4 + R() * 4 : 2.6 + R() * 2.4; g.beginPath(); for (let k = 0; k <= 14; k++) { const a = k / 14 * TAU, r = 1 + (R() - .5) * .34; g.lineTo(Math.cos(a) * l * r + (Math.cos(a) < 0 ? -l * .35 : 0), Math.sin(a) * h * r * (Math.cos(a) < 0 ? .55 : 1)); } g.fill(); if (R() < .7) { g.beginPath(); g.arc(l * 1.5, (R() - .5) * 6, 1.3 + R() * 1.4, 0, TAU); g.fill(); } return c; }

/* ---------- choreography per tier: colour, size, how far past the screen edge the letters start ---------- */
const WHITE = '#fff3dc', RED = '#e3202b', GOLD = '#ffc64a';
const TIER = [null,
  { col: WHITE, hot: GOLD, size: .72, from: 1.9, crop: 0, shake: 3, cam: .08, stop: 0, out: .74, fl: 5 },
  { col: GOLD, hot: WHITE, size: .88, from: 2.6, crop: 0, shake: 8, cam: .2, stop: .05, out: .8, fl: 9 },
  { col: RED, hot: WHITE, size: 1, from: 3, crop: 1.5, shake: 15, cam: .38, stop: .08, out: .88, fl: 14 },
  { col: WHITE, hot: GOLD, size: 1.03, from: 3.2, crop: 1.9, shake: 18, cam: .45, stop: .08, out: .88, fl: 15 },
  { col: RED, hot: WHITE, size: 1.06, from: 3.5, crop: 2.3, shake: 21, cam: .52, stop: .085, out: .89, fl: 17 },
  { col: WHITE, hot: RED, size: 1.09, from: 3.7, crop: 2.7, shake: 24, cam: .6, stop: .09, out: .9, fl: 18 },
  { col: GOLD, hot: WHITE, size: 1.14, from: 4, crop: 3.2, shake: 28, cam: .75, stop: .09, out: .92, fl: 22 },
];
TIER.forEach((t, i) => { if (t) t.c = MEDAL_BEATS[i]; });
const HEAT = [WHITE, GOLD, '#ff4a33', '#ffffff'], HOT = [GOLD, WHITE, WHITE, '#ff4a33'], AIR = .085, FREEZE = .034;
const WHY = {
  slow: ['The fuse ran out.', 'Santa stopped to feel something.', 'Christmas hesitated.', 'You looked at the scenery.'],
  wrongGift: ['That was a gift. For them.', 'Rewarded a criminal.', 'They did not earn that.'],
  wrongCoal: ['They were nice.', 'Read the list.', 'They volunteer on weekends.'],
};
const NP = 150, NL = 36, NS = 20, NF = 48, FK = 6;

export function createCombo(ctx) {
  if (!document.querySelector('link[data-combo]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('./combo.css', import.meta.url).href; l.dataset.combo = '1'; document.head.appendChild(l); }
  const host = document.getElementById('ui') || document.body, mk = (n) => { const c = document.createElement('canvas'); c.className = 'cmb cmb-' + n; c.width = c.height = 1; c.setAttribute('aria-hidden', 'true'); host.appendChild(c); return c; };
  const sky = document.createElement('div'); sky.className = 'cmb-sky'; sky.setAttribute('aria-hidden', 'true'); host.appendChild(sky); const ctr = mk('ctr'), stg = mk('stage'), cg = ctr.getContext('2d'), sg = stg.getContext('2d');
  const rmq = matchMedia('(prefers-reduced-motion: reduce)'); let calm = rmq.matches || !!ctx.debug?.calm; rmq.addEventListener?.('change', () => { calm = rmq.matches; });
  const rnd = rng(4242), rr = (a, b) => a + (b - a) * rnd();
  const S = bakeSprites(); let sfx = null, T = 0, W = 0, H = 0, D = 1, DS = 1, R = 50, OX = 0, OY = 0, PIV = 30, CX0 = 0, CW = 0, CH = 0, CK = 0, port = false, small = false, dirty = true, visible = true, SR = 0;
  const notch = document.createElement('i'); notch.style.cssText = 'position:fixed;visibility:hidden;top:0;right:env(safe-area-inset-right,0px)'; host.appendChild(notch);
  /* sprite caches, baked a little per frame while nothing is happening */
  const DG = '0123456789×', dig = new Array(11).fill(null), let2 = {}, pins = new Array(8).fill(null), bars = new Array(8).fill(null), flecks = {};
  let art = null, bloom = null;
  const digit = (i) => dig[i] || (dig[i] = bakeLetter(DG[i])), letter = (c, v) => { if (v && ALT.includes(c)) c = c.toLowerCase(); return let2[c] || (let2[c] = bakeLetter(c)); }, artG = (l) => l.g || (l.g = bakeArt(l, art.u)), pin = (t) => pins[t] || (pins[t] = pinArt(t)), bar = (t) => bars[t] || (bars[t] = barArt(t));
  const fleckSet = (col) => { let a = flecks[col]; if (!a) { a = flecks[col] = []; for (let i = 0; i < FK; i++) { a.push(fleck(i, col)); still(a, i); } } return a; };
  const queue = []; function plan() { const q = queue, late = medalAt(45), all = late ? [...MEDALS, late] : MEDALS; for (let i = 0; i < 11; i++) { q.push(() => digit(i)); for (const c of [HEAT[0], HOT[0], HEAT[1]]) q.push(() => paint(digit(i), c)); } // small steps: one at a time may land in a frame of the flight
    for (const { tier: t, text } of all) { q.push(() => pin(t), () => bar(t), () => fleckSet(TIER[t].col)); if (art && text === art.text) { for (const row of art.rows) for (const l of row) q.push(() => artG(l), () => paint(artG(l), TIER[t].col), () => paint(artG(l), TIER[t].hot)); continue; } const cnt = {}; for (const c of text.replace(/ /g, '')) { const v = (cnt[c] = (cnt[c] ?? -1) + 1) % 2; q.push(() => letter(c, v), () => paint(letter(c, v), TIER[t].col), () => paint(letter(c, v), TIER[t].hot)); } }
    for (let i = 0; i < 11; i++) for (const c of [HEAT[2], HEAT[3], HOT[2], HOT[3]]) q.push(() => paint(digit(i), c));
    // first use must not hitch: push every sprite through the GPU once while the title is up
    const warm = (f) => q.push(() => { base(1, 4, 4, 0, 1, 1); f((c) => c && im(sg, c, 0, 0, 0, .02, .02, .02)); }); warm((d) => { for (const k in S) d(S[k]); for (const G of dig) if (G) { d(G.sh); for (const k in G.t) d(G.t[k]); } }); warm((d) => { for (const k in let2) { d(let2[k].sh); for (const c in let2[k].t) d(let2[k].t[c]); } }); if (art) warm((d) => { for (const row of art.rows) for (const { g: G } of row) if (G) { d(G.sh); for (const c in G.t) d(G.t[c]); } }); warm((d) => { for (let t = 1; t < 8; t++) { d(pin(t).c); d(pin(t).w); d(bar(t).c); } }); queue.reverse(); }
  // nothing is baked before the logo's hand is here (or has failed to come); a medal that cannot wait gets the stand-in type
  const loaded = Promise.allSettled([loadBrush(), loadArt().then((a) => { art = a; }), import('./logo.js').then((m) => { bloom = m.bloom || null; })]).then(() => { pairs.clear(); dig.fill(null); for (const k in let2) delete let2[k]; pins[7] = null; plan(); });

  function layout() {
    dirty = false; const v = ctx.debug?.view; W = v?.w || innerWidth; H = v?.h || innerHeight; const px = v?.dpr || devicePixelRatio || 1; D = Math.min(px, 2); port = W < H * .85; small = Math.min(W, H) < 480; DS = Math.min(px, small ? 1.6 : 1.25);
    SR = parseFloat(getComputedStyle(notch).right) || 0;
    R = port ? clamp(W * .086, 30, 56) : small ? 32 : clamp(H * .056, 42, 70); let low = 0, mid = false; if (!v) for (const q of ['.h-clock', '.h-time']) { const c = document.querySelector(q)?.getBoundingClientRect(); if (c?.width) { low = Math.max(low, c.bottom); mid = c.left < W * .5 && c.right > W * .5; } } CK = mid ? low : 0; const cs = getComputedStyle(document.documentElement), top = parseFloat(cs.getPropertyValue('--combo-top')), right = parseFloat(cs.getPropertyValue('--combo-right'));
    PIV = isNaN(top) ? (low && !mid ? low + R * .1 : port ? 96 : small ? 6 : 14) : top; OX = W - (isNaN(right) ? R * 1.12 + (port ? 11 : small ? 30 : 34) + SR : right); OY = PIV + R * 1.45;
    CW = Math.ceil(Math.min(W, R * 4.7 + SR)); CX0 = W - CW; CH = Math.ceil(Math.min(H, OY + R * 3.4));
    ctr.width = CW * D; ctr.height = CH * D; ctr.style.cssText += `;left:${CX0}px;top:0;width:${CW}px;height:${CH}px`; stg.width = W * DS; stg.height = H * DS; stg.style.height = H + 'px';
    lab.width = Math.ceil(R * 3.2 * D); lab.height = Math.ceil(R * .8 * D); labN = -1; snap.width = snap.height = Math.ceil(R * 3.6 * D); for (const s of shards) { s.c.width = s.c.height = Math.ceil(R * 1.5 * D); } for (let i = 0; i < 7; i++) slotPos(i);
  }
  addEventListener('resize', () => { dirty = true; if (ctx.paused) requestAnimationFrame(() => { if (ctx.paused && dirty) update(0); }); }); document.addEventListener('visibilitychange', () => { labN = -1; });

  /* ---------- tiny affine: one parent, many children, no allocation ---------- */
  const M = new Float64Array(6); let GA = 1; // GA: one fade for everything drawn while it is set
  function base(d, x, y, rot, sx, sy) { const c = Math.cos(rot) * d, s = Math.sin(rot) * d; M[0] = c * sx; M[1] = s * sx; M[2] = -s * sy; M[3] = c * sy; M[4] = x * d; M[5] = y * d; }
  function im(g, c, x, y, rot, sx, sy, al, ax = .5, ay = .5) {
    al *= GA; if (al <= .004) return; const q = rot ? Math.cos(rot) : 1, s = rot ? Math.sin(rot) : 0, a = q * sx, b = s * sx, e = -s * sy, d = q * sy; g.globalAlpha = al > 1 ? 1 : al;
    g.setTransform(M[0] * a + M[2] * b, M[1] * a + M[3] * b, M[0] * e + M[2] * d, M[1] * e + M[3] * d, M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]); g.drawImage(c, -c.width * ax, -c.height * ay);
  }
  // a painted letter: x, y = left and top of its cap box in parent units; its shadow is a separate pass so no letter ever darkens its neighbour
  const ink = (g, G, col, x, y, k, al) => im(g, paint(G, col), x - G.pad * k, y - G.pad * k, 0, k, k, al, 0, 0), shade = (g, G, x, y, k, al) => im(g, G.sh, x - (G.pad + G.sp * G.k) * k, y - (G.pad + G.sp * G.k) * k, 0, k * G.k, k * G.k, al, 0, 0);
  const clear = (g) => { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, g.canvas.width, g.canvas.height); };

  /* ---------- sparks off the fuse and the number (screen px) ---------- */
  const F = (n) => new Float32Array(n), px = F(NP), py = F(NP), pvx = F(NP), pvy = F(NP), pl = F(NP), pm = F(NP), ps = F(NP), pg = F(NP), on = new Uint8Array(NP); let pi = 0, live0 = 0, live1 = 0; // on: canvas 0 counter, 1 stage
  function spark(x, y, vx, vy, life, size, where, grav = 900) { const i = pi = (pi + 1) % NP; px[i] = x; py[i] = y; pvx[i] = vx; pvy[i] = vy; pl[i] = pm[i] = life; ps[i] = size; pg[i] = grav; on[i] = where; }
  function burst(x, y, n, sp, where, size, life) { if (calm) return; for (let i = 0; i < n; i++) { const a = (i + rnd()) / n * TAU, v = sp * (.45 + rnd() * .75); spark(x + Math.cos(a) * size, y + Math.sin(a) * size, Math.cos(a) * v, Math.sin(a) * v, life * (.6 + rnd() * .6), size * (.6 + rnd() * .7), where); } }
  function moveSparks(dt) { live0 = live1 = 0; const dr = Math.exp(-3.4 * dt); for (let i = 0; i < NP; i++) { if (pl[i] <= 0) continue; pl[i] -= dt; pvx[i] *= dr; pvy[i] = pvy[i] * dr + pg[i] * dt; px[i] += pvx[i] * dt; py[i] += pvy[i] * dt; if (pl[i] > 0) { if (on[i]) live1++; else live0++; } } }
  function drawSparks(g, d, where, x0) { for (let i = 0; i < NP; i++) { if (pl[i] <= 0 || on[i] !== where) continue; const q = pl[i] / pm[i], sp = Math.hypot(pvx[i], pvy[i]); base(d, px[i] - x0, py[i], 0, 1, 1); im(g, S.ember, 0, 0, Math.atan2(pvy[i], pvx[i]), ps[i] / 24 * clamp(sp / 260, .5, 2.4), ps[i] / 26 * (.4 + q * .6), Math.min(1, q * 2.2), .9); } }

  /* ---------- paint flecks: thrown hard, stick where they land, leave with the words ---------- */
  const fx = F(NF), fy = F(NF), ftx = F(NF), fty = F(NF), fa = F(NF), fs = F(NF), ft = F(NF).fill(9), fk = new Uint8Array(NF); let fi = 0;
  function splat(x, y, tx, ty, size) { const i = fi = (fi + 1) % NF; fx[i] = x; fy[i] = y; ftx[i] = tx; fty[i] = ty; fa[i] = Math.atan2(ty - y, tx - x); fs[i] = size; ft[i] = 0; fk[i] = rnd() * FK | 0; }
  function drawFlecks(g, dt, leave) { const set = fleckSet(SL.cfg.col); for (let i = 0; i < NF; i++) { if (ft[i] > 2) continue; ft[i] += dt; const p = clamp(ft[i] / .1, 0, 1), e = 1 - (1 - p) * (1 - p) * (1 - p), st = 1 + (1 - p) * 1.6, l = 1 - leave; base(DS, lerp(fx[i], ftx[i], e), lerp(fy[i], fty[i], e), fa[i], 1, 1); im(g, set[fk[i]], 0, 0, 0, fs[i] * st * l, fs[i] * l, l); } }

  /* ---------- the counter: a flat number inside a thin fuse ---------- */
  const st = { on: false, n: 0, mult: 1, heat: 0, k: 9, big: false, side: 1, ang: 0, av: 0, dy: 0, vy: 0, f: 1, low: false, old: 0, ot: 9, oh: 0, spark: 0, tilt: 0, sx: 0, sy: 0, sa: 0 };
  const dg = new Int8Array(4); let dn = 0; const lab = cvs(8, 8), lg = lab.getContext('2d'); let labN = -1;
  function drawNumber(g, v, cap, col, al, sh) { // centred on the parent
    dn = 0; if (v >= 100) dg[dn++] = (v / 100 | 0) % 10; if (v >= 10) dg[dn++] = (v / 10 | 0) % 10; dg[dn++] = v % 10; const X = digit(10), k0 = cap / BAKE, gap = -cap * .015; let w = X.w * k0 * .8 + gap; for (let i = 0; i < dn; i++) w += digit(dg[i]).w * k0 + (i ? gap : 0); const fit = Math.min(1, R * 2.1 / w), k = k0 * fit, y = -cap * fit / 2;
    for (let pass = sh ? 0 : 1; pass < 2; pass++) { let x = -w * fit / 2 - cap * .02; const xk = k * .8, xy = y + cap * fit * .12; if (pass) ink(g, X, col, x, xy, xk, al); else shade(g, X, x, xy, xk, al * sh); x += X.w * xk + gap * fit; for (let i = 0; i < dn; i++) { const G = digit(dg[i]); if (pass) ink(g, G, col, x, y, k, al); else shade(g, G, x, y, k, al * sh); x += G.w * k + gap * fit; } }
  }
  function arc(g, d, x, y, r, a0, a1, w, col, al) { if (a1 - a0 < .01) return; g.setTransform(d, 0, 0, d, 0, 0); g.globalAlpha = al * GA; g.lineWidth = w; g.lineCap = 'round'; g.strokeStyle = col; g.beginPath(); g.arc(x, y, r, a0, a1); g.stroke(); }
  function drawCounter(g, x, y, plain) { // x, y: the point it swings from
    const t = st.k, h = st.heat, amp = calm ? .06 : (st.big ? .95 : .62) + h * .09, k = ring(t - .017, .3, 13), s = 1 + (t < .017 ? amp : amp * k), jit = plain || calm ? 0 : st.low ? (1 - st.f / .32) * 2.4 : 0, jx = jit * Math.sin(T * 91), jy = jit * Math.cos(T * 77), L = OY - PIV;
    const cx = x + jx - Math.sin(st.ang) * L, cy = y + jy + st.dy + Math.cos(st.ang) * L, pulse = st.low && !calm ? .5 + .5 * Math.sin(T * 26) : 0, rad = R * 1.1 * (1 + (calm ? 0 : amp * .14 * k));
    base(D, cx, cy, 0, 1, 1); if (!plain) im(g, S.dark, 0, 0, 0, R * 3.3 / 96, R * 3.3 / 96, .8);
    const a0 = -TAU / 4 + st.ang, a1 = a0 + st.f * TAU, th = R * .05; arc(g, D, cx, cy, rad, a1, a0 + TAU, th * .7, WHITE, .2); arc(g, D, cx, cy, rad, a0, a1, th * (1 + (t < .1 ? 1.4 * (1 - t / .1) : 0)), st.low && pulse > .5 ? RED : WHITE, .95);
    if (!plain) { const fl = 1 + .3 * Math.sin(T * 70) + (st.low ? .7 : 0); st.sx = cx + Math.cos(a1) * rad; st.sy = cy + Math.sin(a1) * rad; st.sa = a1; base(D, st.sx, st.sy, 0, 1, 1); im(g, S.glow, 0, 0, 0, R * .62 * fl / 96, R * .62 * fl / 96, 1); }
    // the number that just got knocked off
    if (!plain && st.ot < .34 && !calm) { const q = st.ot; base(D, cx - R * (.5 + 7 * q), cy - R * 5 * q + R * 30 * q * q, -q * 8, 1 - q * .6, 1 - q * .6); drawNumber(g, st.old, R * 1.2, HEAT[st.oh], 1 - q / .34, 0); }
    const rot = -.07 + (calm ? 0 : st.tilt + st.ang * .5 + st.side * (.2 + h * .02) * ring(t, .36, 9)), ps2 = 1 + pulse * .05; base(D, cx + jx * .6, cy + jy * .6, rot, s * ps2, s * ps2 * (1 + (calm ? 0 : .1 * ring(t - .05, .22, 15) * (t > .05 ? -1 : 0))));
    drawNumber(g, st.mult, R * 1.24, t < FREEZE && !plain ? HOT[h] : HEAT[h], 1, plain ? 0 : .8);
    if (!plain) label(g, cx, y + L + R * 1.5, t);
  }
  // quiet: it is a caption, not a headline
  function label(g, x, y, t) { if (labN !== st.n) { labN = st.n; clear(lg); lg.setTransform(D, 0, 0, D, 0, 0); const fs2 = clamp(R * .25, 11, 17); lg.font = `600 ${fs2}px "Avenir Next Condensed","Roboto Condensed","Arial Narrow",Arial,sans-serif`; lg.textAlign = 'center'; lg.textBaseline = 'middle'; try { lg.letterSpacing = fs2 * .14 + 'px'; } catch {} lg.shadowColor = 'rgba(5,8,24,.9)'; lg.shadowBlur = 5 * D; lg.fillStyle = WHITE; const s = st.n + ' HITS'; lg.fillText(s, lab.width / D / 2, lab.height / D / 2); lg.fillText(s, lab.width / D / 2, lab.height / D / 2); lg.shadowBlur = 0; } const s = 1 + (calm ? 0 : .22 * ring(t - .03, .24, 14)) * (t < .02 ? 0 : 1); base(D, x, y, 0, s, s); im(g, lab, 0, 0, 0, 1 / D, 1 / D, .8); }

  /* ---------- the ribbon rack, three to a row like on a uniform; repeats earn a small star ---------- */
  const rail = []; for (let i = 0; i < 7; i++) rail.push({ tier: 0, n: 0, k: 9, x: 0, y: 0 }); let railN = 0; const BW = () => R * .56, BH = () => R * .186;
  function slotPos(i) { const s = rail[i], w = BW() + 2, h = BH() + 2; s.x = OX + (i % 3 - 1) * w; s.y = OY + R * 1.96 + (i / 3 | 0) * h; }
  function slotFor(tier) { for (let i = 0; i < railN; i++) if (rail[i].tier === tier) return i; return railN < 7 ? railN++ : 6; }
  function drawRail(g, dt) { const w = BW(), h = BH(); for (let i = 0; i < railN; i++) { const s = rail[i]; if (!s.n) continue; s.k += dt; const k = calm ? 0 : ring(s.k, .26, 11), b = bar(s.tier); base(D, s.x - CX0, s.y, k * .22, 1 + k * .7, 1 + k * .7); im(g, s.k < FREEZE ? b.w : b.c, 0, 0, 0, w / 96, h / 32, 1); const m = Math.min(3, s.n - 1); for (let q = 0; q < m; q++) im(g, S.star, (q - (m - 1) / 2) * h * .95, 0, 0, h * .95 / 24, h * .95 / 24, 1); } }

  /* ---------- loss: it breaks ---------- */
  const snap = cvs(8, 8), sng = snap.getContext('2d'), shards = []; for (let i = 0; i < NS; i++) { const c = cvs(8, 8); shards.push({ c, g: c.getContext('2d'), x: 0, y: 0, vx: 0, vy: 0, a: 0, w: 0, cx: 0, cy: 0, k: 1 }); } let lostT = 9, whyC = cvs(8, 8), whyW = 0, whyX = 0, whyY = 0, whyA = 1;
  function shatter(n, why) {
    if (!st.on) return; const cx = OX - Math.sin(st.ang) * (OY - PIV), cy = PIV + Math.cos(st.ang) * (OY - PIV) + st.dy, half = R * 1.8; clear(sng); const a0 = st.ang, dy0 = st.dy, f0 = st.f; st.ang = 0; st.dy = 0; st.f = 1; st.k = 9; sng.setTransform(D, 0, 0, D, 0, 0); sng.fillStyle = 'rgba(16,24,66,.55)'; sng.beginPath(); sng.arc(half, half, R * 1.1, 0, TAU); sng.fill(); drawCounter(sng, half, half - (OY - PIV), true); st.ang = a0; st.dy = dy0; st.f = f0;
    const ix = R * .28, iy = -R * .2, spokes = NS / 2, box = R * 1.5, edge = (j) => R * (.52 + .12 * Math.sin((j % spokes) * 3.3)), spoke = (j) => (j + .32 * Math.sin((j % spokes) * 5.1)) / spokes * TAU; for (let i = 0; i < NS; i++) { const s = shards[i], inner = i < spokes, j = i % spokes, b0 = spoke(j), b1 = spoke(j + 1), r0 = inner ? 0 : edge(j), r1 = inner ? edge(j) : R * 1.62, r0b = inner ? 0 : edge(j + 1), r1b = inner ? edge(j + 1) : R * 1.62; const am = (b0 + b1) / 2, rm = inner ? R * .34 : R * .98; s.cx = ix + Math.cos(am) * rm; s.cy = iy + Math.sin(am) * rm;
      const g = s.g; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, s.c.width, s.c.height); g.save(); g.scale(D, D); g.translate(box / 2 - s.cx, box / 2 - s.cy); g.beginPath(); g.moveTo(ix + Math.cos(b0) * r0, iy + Math.sin(b0) * r0); g.lineTo(ix + Math.cos(b0) * r1, iy + Math.sin(b0) * r1); g.lineTo(ix + Math.cos(b1) * r1b, iy + Math.sin(b1) * r1b); g.lineTo(ix + Math.cos(b1) * r0b, iy + Math.sin(b1) * r0b); g.closePath(); g.clip(); g.drawImage(snap, -half, -half, half * 2, half * 2); g.restore();
      const v = rr(.6, 1.3) * (inner ? 520 : 380), ox = s.cx / R, oy = s.cy / R; s.x = cx + s.cx; s.y = cy + s.cy; s.vx = ox * v - 40; s.vy = oy * v * .8 - rr(120, 330); s.a = 0; s.w = rr(-11, 11); s.k = rr(.92, 1.1); }
    lostT = 0; st.on = false; if (st.low) { st.low = false; sfx?.low(false); } burst(cx, cy, 14, R * 7, 1, R * .2, .4); sfx?.lost(n); if (!calm) ctx.chase?.shake?.(.16);
    const LN = WHY[why] || WHY.slow, tx = LN[(n + (rnd() * 97 | 0)) % LN.length], fz = small ? 13 : 15; let g = whyC.getContext('2d'); g.font = `700 ${fz * D}px "Courier New",Courier,monospace`; let lines = [tx]; if (small && tx.length > 16) { const ws = tx.split(' '); let best = 1e9; for (let i = 1; i < ws.length; i++) { const a = ws.slice(0, i).join(' '), b = ws.slice(i).join(' '), m = Math.max(a.length, b.length); if (m < best) { best = m; lines = [a, b]; } } } /* on a phone the note stays as narrow as the dial's corner */ whyW = Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width)) / D) + 22; const hh = fz * 1.15 * lines.length + 13; whyC.width = whyW * D + 8; whyC.height = hh * D + 10; g = whyC.getContext('2d'); g.scale(D, D); g.translate(4, 4); g.fillStyle = '#f4ead3'; g.beginPath(); g.moveTo(0, 0); g.lineTo(whyW - 4, 1); g.lineTo(whyW - 7, hh * .3); g.lineTo(whyW - 3, hh * .62); g.lineTo(whyW - 5, hh - 2); g.lineTo(1, hh - 1); g.lineTo(3, hh * .66); g.lineTo(0, hh * .36); g.fill(); g.fillStyle = '#2a1420'; g.font = `700 ${fz}px "Courier New",Courier,monospace`; g.textBaseline = 'middle'; lines.forEach((l, i) => g.fillText(l, 9, hh * .49 + (i - (lines.length - 1) / 2) * fz * 1.15)); whyX = Math.min(cx, W - SR - whyW / 2 - 8); whyY = cy; whyA = 1;
  }
  function drawLoss(g, dt) {
    const t = lostT; if (t < (calm ? 0 : .95)) { const hold = t < .045; for (let i = 0; i < NS; i++) { const s = shards[i]; if (!hold) { s.vy += 2300 * dt; s.vx *= 1 - .7 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.a += s.w * dt; } const o = hold ? 1.06 : 1, cx = hold ? (i % 2 ? 1 : -1) * R * .02 : 0; base(DS, s.x + cx, s.y, s.a, 1, 1); im(g, s.c, 0, 0, 0, s.k * o / D * (.5 + .5 * Math.abs(Math.cos(s.a * 1.6))), s.k * o / D, clamp((.95 - t) / .3, 0, 1)); } }
    const w0 = calm ? 0 : .3; if (t > w0 && t < 2.3) { const q = t - w0, s = calm ? 1 : 1 + .7 * ring(q, .2, 17), a = Math.min(1, q / .03, (2.3 - t) / .25, whyA = Math.max(0, whyA - (st.on ? dt * 9 : 0))); /* a new count needs the place */ base(DS, whyX, whyY, -.045 + (calm ? 0 : .1 * ring(q, .3, 10)), s, s); im(g, whyC, 0, 0, 0, 1 / D, 1 / D, a); }
  }

  /* ---------- the slam ---------- */
  const SL = { on: false, t: 0, tier: 1, cfg: TIER[1], nw: 0, nl: 0, done: 0, shake: 0, mx: 0, my: 0, mD: 100, slot: 0, landed: false, next: null, cap: 50, bx: 0, duck: false }; let seen = 1;
  const LT = []; for (let i = 0; i < NL; i++) LT.push({ g: null, x: 0, y: 0, k: 1, w: 0, off: 0, cap: 0, r: 0 }); const F8 = () => new Float32Array(8), WX = F8(), WY = F8(), WW = F8(), WC = F8(), WS = F8(), WA = F8(), LP = F(NL * 5);
  function begin(tier, text, n) {
    const cfg = TIER[tier], ws = text.split(' '), L1 = ws.length < 3 ? 1 : 2, rows = ws.length < 2 || (tier === 1 && !port) ? [ws] : [ws.slice(0, L1), ws.slice(L1)], maxW = Math.min(W * (port ? .92 : .62), W * (port ? .92 : .56) * cfg.size), capMax = H * (port ? .072 : small ? .132 : .14) * cfg.size, cnt = {};
    SL.on = true; SL.t = 0; SL.tier = tier; SL.cfg = cfg; SL.done = 0; SL.shake = 0; SL.landed = false; for (let i = 0; i < NF; i++) ft[i] = 9; let nl = 0, wi = 0, y = 0; const TR = -.015, SP = .3;
    const own = art && text === art.text; let tilt = -.055; // the whole line climbs a little, like a hand does
    if (own) { tilt = 0; const s = Math.min((W * (port ? .95 : .52)) / art.w, H * (port ? .165 : small ? .33 : .3) / art.h); y = art.h * s; SL.cap = y * .4; for (const row of art.rows) { let x0 = 1e9, x1 = -1e9, yy = 0; for (const r of row) { const l = LT[nl++]; l.g = artG(r); l.k = s / art.u; l.cap = (r.y1 - r.y0) * s; l.x = ((r.x0 + r.x1) / 2 - art.w / 2) * s; l.y = (r.y0 + r.y1) / 2 * s; l.w = wi; l.r = rr(-1, 1); x0 = Math.min(x0, l.x - l.g.w * l.k / 2); x1 = Math.max(x1, l.x + l.g.w * l.k / 2); yy += l.y / row.length; } WX[wi] = (x0 + x1) / 2; WY[wi] = yy; WW[wi] = x1 - x0; WC[wi] = cfg.c[Math.min(wi + 1, cfg.c.length - 1)]; wi++; } }
    else rows.forEach((row, ri) => { let nat = 0; const gs = row.map((w) => { let p = null; return [...w].map((ch) => { const v = (cnt[ch] = (cnt[ch] ?? -1) + 1) % 2, G = letter(ch, v); nat += G.w / BAKE + TR + (p ? kern(p.ch, G.ch) : 0); p = G; return G; }); }); nat += SP * (row.length - 1); const cap = Math.min(capMax * (ri ? 1.12 : .94), maxW / nat); let x = -nat * cap / 2; const cy = y + cap / 2; for (const w of gs) { const x0 = x; let p = null; for (const G of w) { if (p) x += kern(p.ch, G.ch) * cap; p = G; const l = LT[nl++]; l.g = G; l.k = cap / BAKE; l.cap = cap; l.x = x + G.w * l.k / 2; l.y = cy; l.w = wi; l.r = rr(-1, 1); x += G.w * l.k + cap * TR; } WX[wi] = (x0 + x) / 2; WY[wi] = cy; WW[wi] = x - x0; WC[wi] = cfg.c[Math.min(wi + 1, cfg.c.length - 1)] + (wi + 1 >= cfg.c.length ? .1 : 0); wi++; x += cap * SP; } SL.cap = cap; y += cap * 1.16; });
    SL.nw = wi; SL.nl = nl; if (!own) y -= SL.cap * .16; const mD = SL.mD = port ? clamp(H * .082, 52, 84) : small ? H * .2 : clamp(H * .125, 70, 130); let by; SL.mx = W / 2 - (port ? 0 : R * .4);
    if (port) { by = H * .45 - y / 2; SL.my = by - mD * .5; } else if (!small) { SL.my = Math.max(H * .03, CK + 6) + mD / 2; by = SL.my + mD * .56; const over = by + y - H * .42; if (over > 0) { by -= over; SL.my = Math.max(mD * .5 + 4, SL.my - over); } } else { let hw = 0; for (let i = 0; i < wi; i++) hw = Math.max(hw, WX[i] + WW[i] / 2); SL.mx = W / 2 - R * .4 - hw - mD * .42; by = Math.max(H * .2 - y / 2, CK + 5); SL.my = by + y / 2; } // under the clock: what he has served stays readable
    let hw2 = 0; for (let i = 0; i < wi; i++) hw2 = Math.max(hw2, Math.abs(WX[i]) + WW[i] / 2); by = Math.max(by, 7 - hw2 * tilt);
    const bx = SL.bx = W / 2 - (port ? 0 : R * .4), tl = Math.cos(tilt), ts = Math.sin(tilt);
    for (let i = 0; i < nl; i++) { const l = LT[i], ly = l.y - y / 2; l.off = (l.x - WX[l.w]) / (WW[l.w] / 2 || 1); const x = l.x; l.x = bx + x * tl - ly * ts; l.y = by + y / 2 + x * ts + ly * tl; } for (let i = 0; i < wi; i++) { const x = WX[i], ly = WY[i] - y / 2; WX[i] = bx + x * tl - ly * ts; WY[i] = by + y / 2 + x * ts + ly * tl; }
    // the last word (and the first, at the very top) is larger than the screen for one beat
    for (let i = 0; i < wi; i++) { const last = i === wi - 1, big = cfg.crop && (last || (tier === 7 && i === 0)), prev = i ? WC[i - 1] : cfg.c[0]; WA[i] = big ? Math.min(.125, WC[i] - prev - .012) : AIR; WS[i] = big ? Math.max(cfg.from, cfg.crop * W / WW[i], (port ? .42 : .7) * cfg.crop * H * .5 / SL.cap) : cfg.from; }
    SL.duck = false; for (let i = 0; i < wi; i++) if (WX[i] + WW[i] / 2 > OX - R * 1.25 && WY[i] - SL.cap * .7 < OY + R * 2.4 && WY[i] + SL.cap * .7 > OY - R * 1.3) SL.duck = true;
    SL.slot = slotFor(tier); pin(tier); if (sfx) sfx.medal(tier, [cfg.c[0], ...WC.subarray(0, wi)]);
  }
  function contact(i) { // the frame it lands
    const c = SL.cfg, last = i === SL.nw, a = last ? 1 : i ? .62 : .75, x = i ? WX[i - 1] : SL.mx, y = i ? WY[i - 1] : SL.my, T0 = SL.tier; if (calm) return; SL.shake = Math.max(SL.shake, c.shake * a); ctx.chase?.shake?.(c.cam * a); if (last) ctx.chase?.punch?.(c.cam * .8); if (c.stop && (last || i === 0)) ctx.slow?.(.05, last ? c.stop : c.stop * .8, .008); st.av += (i % 2 ? 1 : -1) * c.shake * .11; for (let k = 0; k < railN; k++) if (rail[k].k > .2) rail[k].k = .03 + k * .01;
    if (last && T0 > 2) boom(); if (last && T0 > 2) ctx.post?.kick?.({ flash: .1 + T0 * .03, chroma: .25 + T0 * .06, punch: .2 + T0 * .05 }); if (!i) return;
    const w = WW[i - 1], n = Math.round(c.fl * (last ? .62 : .38 / Math.max(1, SL.nw - 1))); for (let k = 0; k < n; k++) { const q = (k + rnd()) / n * 2 - 1, up = k % 2 ? 1 : -1, x0 = x + q * w * .48, y0 = y + up * SL.cap * .4, d = rr(.35, 1) * SL.cap * (last ? 1 : .7); splat(x0, y0, x0 + q * d * 1.5 + rr(-.2, .2) * SL.cap, y0 + up * d * rr(.35, 1), SL.cap / 56 * rr(.13, .34)); }
  }
  // the tree-shaped cloud belongs to ui/logo.js; here it only gets a place, a size and the colour the words are not using.
  // The last word sets it off, the words leave, and the finished cloud stands there alone for a beat: the reveal is the joke
  let boomT = 0, skyT = 0, stopBloom = null; const hush = () => { try { stopBloom?.(); } catch {} stopBloom = null; sky.textContent = ''; sky.classList.remove('out'); };
  function boom() { if (!bloom) return; clearTimeout(boomT); hush(); let bot = 0; for (let i = 0; i < SL.nw; i++) bot = Math.max(bot, WY[i] + SL.cap * .5); const y = port ? H * .47 : bot, size = Math.min(H * (port ? .3 : .5) * (1 + (SL.tier - 3) * .05), y - 6); skyT = SL.cfg.out - SL.t + .45; try { stopBloom = bloom(sky, { x: port ? W / 2 : SL.bx, y, size, color: SL.cfg.col === RED ? WHITE : RED }); } catch (e) { console.warn('cloud', e); } }
  function unboom() { skyT = 0; if (!sky.firstChild || sky.classList.contains('out')) return; sky.classList.add('out'); boomT = setTimeout(hush, 260); }
  function drawSlam(g, dt) {
    const c = SL.cfg, t = SL.t, out = c.out, tier = SL.tier; for (let i = 0; i <= SL.nw; i++) if (!(SL.done & 1 << i) && t >= (i ? WC[i - 1] : c.c[0])) { SL.done |= 1 << i; contact(i); }
    SL.shake *= Math.exp(-9 * dt); const qx = SL.shake * Math.sin(T * 131), qy = SL.shake * Math.cos(T * 113), m = pin(tier), cm = c.c[0], mk2 = SL.mD / 196, ex = calm ? clamp((t - out) / .14, 0, 1) : 0, zoom = calm ? 0 : Math.max(0, t - WC[SL.nw - 1]) * (.03 + tier * .008);
    // the pin
    const e = t - cm; let fly = 0; if (e > -AIR) {
      let s = 1, sy = 1, rot = 0, al = 1, x = SL.mx + qx, y = SL.my + qy; if (calm) { al = clamp((e + AIR) / .1, 0, 1) * (1 - ex); if (ex >= 1) land(); }
      else if (e < 0) { const p = 1 + e / AIR; s = 1 + (c.from - 1) * (1 - Math.pow(p, 2.2)); rot = -.8 * (1 - p); al = Math.min(1, .2 + p * 1.6); y -= (1 - p) * SL.mD * .5; }
      else { const u = Math.max(0, e - FREEZE), k = ring(u, .19, 13); s = 1 + .16 * k * (.5 + tier * .09); sy = 1 - .3 * k * (.5 + tier * .09); rot = .1 * Math.exp(-7 * u) * Math.sin(TAU * u / .3); const o = t - out + .03; if (o > 0) { const an = clamp(o / .07, 0, 1); s *= 1 + .14 * Math.sin(an * Math.PI * .5); fly = clamp((o - .06) / .2, 0, 1); if (fly > 0) { const f = Math.pow(fly, 1.7), sl = rail[SL.slot], bx = (SL.mx + sl.x) / 2, by = Math.min(SL.my, sl.y) - H * .06, i1 = 1 - f; x = i1 * i1 * SL.mx + 2 * i1 * f * bx + f * f * sl.x; y = i1 * i1 * SL.my + 2 * i1 * f * by + f * f * sl.y; s = lerp(s, R * .7 / SL.mD, f); sy = 1; rot = f * .4; if (fly >= 1) land(); } } }
      if (!SL.landed) { const coin = fly > 0 && fly < 1 ? Math.cos(fly * TAU) : 1; base(DS, x, y, rot, s, s * sy); im(g, S.dark, 0, 0, 0, SL.mD * 1.5 / 96, SL.mD * 1.7 / 96, al * .7 * (1 - fly)); im(g, !calm && e >= 0 && e < FREEZE ? m.w : m.c, 0, 0, 0, mk2 * (Math.abs(coin) < .12 ? .12 : coin), mk2, al); }
    }
    // words: work out every letter once, lay all the shadows, then all the paint
    for (let i = 0; i < SL.nl; i++) {
      const l = LT[i], w = l.w, last = w === SL.nw - 1, amp = (last ? 1.15 : .8) * (.55 + tier * .11), air = WA[w], q = t - WC[w] - Math.abs(l.off) * (WS[w] > c.from ? .004 : .013), z = i * 5; LP[z + 4] = 0; if (q < -air) continue; let x = l.x, y = l.y, sx = 1, sy = 1, rot = 0, al = 1;
      if (calm) al = clamp((q + AIR) / .12, 0, 1) * (1 - ex);
      else if (q < 0) { let s; if (WS[w] > c.from) { const fall = .052, hold = -q > fall; s = hold ? WS[w] * (1 - .1 * (q + air) / Math.max(.01, air - fall)) : 1 + (WS[w] * .9 - 1) * (1 - Math.pow(1 + q / fall, 1.7)); const p = clamp(-q / fall, 0, 1); x = WX[w] + (l.x - WX[w]) * s + (W * (.5 + .05 * (q / air + .5)) - WX[w]) * p; y = WY[w] + (l.y - WY[w]) * s + (H * .4 - WY[w]) * p; } else { const p = 1 + q / air; s = 1 + (WS[w] * (last ? 1.1 : .9) - 1) * (1 - Math.pow(p, 2.1)); x = WX[w] + (l.x - WX[w]) * s; y = WY[w] + (l.y - WY[w]) * s - (1 - p) * l.cap * .7; al = Math.min(1, .3 + p * 1.6); rot = (w % 2 ? .07 : -.07) * (1 - p); } sx = sy = s; }
      else { const u = Math.max(0, q - FREEZE), k = ring(u, .19, 12); sy = 1 - .34 * k * amp; sx = 1 + .16 * k * amp; y += l.cap * .16 * k * amp; const v = u - Math.abs(l.off) * .03; if (v > 0) { const j = Math.exp(-11 * v) * Math.sin(TAU * v / .2); y -= l.cap * .2 * j * amp; rot = l.r * .12 * j * amp; } x += (l.x - WX[w]) * .05 * k * amp;
        if (tier === 6 && last) { const d = .1 * (1 - ring(u, .4, 6.5)), px0 = WX[w] - WW[w] / 2, dx = x - px0; x = px0 + dx * Math.cos(d); y += dx * Math.sin(d); rot += d; } // this one came off its hook
        sx *= 1 + zoom; sy *= 1 + zoom; x += (x - W / 2) * zoom; y += (y - H * .2) * zoom;
        const o = t - out - .02 - Math.abs(l.off) * .02 - (last ? .015 : 0); if (o > 0) { const p = clamp(o / .12, 0, 1), f = p * p * p; x = lerp(x, SL.mx, f); y = lerp(y, SL.my, f); sx *= 1 - f * .9; sy *= 1 - f * .9; al = 1 - Math.pow(p, 5); rot += f * l.r * 1.2; } }
      LP[z] = x + qx * .8; LP[z + 1] = y + qy * .8; LP[z + 2] = sx; LP[z + 3] = sy; LP[z + 4] = al; l.rot = rot; l.white = !calm && q >= 0 && q < FREEZE;
    }
    for (let i = 0; i < SL.nl; i++) { const z = i * 5, al = LP[z + 4]; if (al <= 0) continue; const l = LT[i], G = l.g, k = l.k; base(DS, LP[z], LP[z + 1], l.rot, LP[z + 2], LP[z + 3]); shade(g, G, -G.w / 2 * k, -G.cap / 2 * k, k, al * .8); }
    drawFlecks(g, dt, calm ? 1 : clamp((t - out) / .12, 0, 1));
    for (let w = 0; w < SL.nw; w++) for (let i = 0; i < SL.nl; i++) { const l = LT[i], z = i * 5, al = LP[z + 4]; if (l.w !== w || al <= 0) continue; const G = l.g, k = l.k; base(DS, LP[z], LP[z + 1], l.rot, LP[z + 2], LP[z + 3]); ink(g, G, l.white ? c.hot : c.col, -G.w / 2 * k, -G.cap / 2 * k, k, al); }
    SL.t += dt; if (SL.landed && t > out + .26) SL.on = false; if (calm && ex >= 1) SL.on = false;
  }
  function land() { if (SL.landed) return; SL.landed = true; const s = rail[SL.slot]; if (s.tier !== SL.tier) { s.tier = SL.tier; s.n = 0; } s.n++; s.k = 0; sfx?.land(); if (!calm) st.av += 1.2; }

  /* ---------- events ---------- */
  const B = ctx.bus; let refuel = 0, busy = false, owe = 0;
  B.on('combo', ({ n, mult }) => { busy = true;
    const sc = ctx.audio?.score; if (sc?.scale) { try { tuning.minor = sc.scale()[2] === 3; tuning.semis = sc.key || 0; } catch {} } // climb in the key the music is in
    const m = mult ?? 1 + Math.min(24, n >> 1), h = n >= 15 ? 3 : n >= 10 ? 2 : n >= 6 ? 1 : 0; if (n < 2) { st.n = n; st.mult = m; refuel = .12; sfx?.hit(n); return; }
    st.big = m !== st.mult; if (st.on && st.big) { st.old = st.mult; st.oh = st.heat; st.ot = 0; } st.n = n; st.mult = m; st.heat = h; st.side = -st.side; st.k = 0; if (!st.on) { st.on = true; st.ang = st.side * .4; st.f = 0; } st.tilt = st.side * -.045; refuel = .13; if (!calm) { st.av += st.side * (2.6 + h * .5); st.vy += 190 + h * 40; }
    burst(OX - Math.sin(st.ang) * (OY - PIV), OY, 7 + h * 3 + (st.big ? 3 : 0), R * (6.5 + h), 0, R * (.24 + h * .02), .4); sfx?.hit(n);
  });
  B.on('medal', ({ tier, text, n }) => { tier = clamp(tier | 0, 1, 7); if (SL.on && !SL.landed) { if (SL.t < .45 && SL.tier <= tier) { SL.next = { tier, text, n }; return; } if (SL.t < SL.cfg.out) quick(); } begin(tier, text, n); });
  function quick() { land(); SL.on = false; }
  B.on('combo:lost', ({ n, why }) => { st.n = n || st.n; shatter(st.n, why); });
  function reset() { st.on = false; st.n = 0; st.mult = 1; railN = 0; for (const s of rail) { s.tier = 0; s.n = 0; } SL.on = false; SL.next = null; lostT = 9; seen = 1; unboom(); pl.fill(0); if (st.low) { st.low = false; sfx?.low(false); } }
  B.on('run:start', () => { reset(); dirty = true; }); B.on('run:end', () => { if (st.low) { st.low = false; sfx?.low(false); } st.on = false; });

  let visA = null, visB = null; const show2 = (el, b) => { el.style.display = b ? 'block' : 'none'; };
  function update(dt) {
    let rd = Math.min(.05, ctx.realDt || dt || 0); if (busy) { busy = false; if (ctx.quality === 0) { owe = rd; return; } } rd += owe; owe = 0; T += rd; /* phones draw the letters one frame after the hit: that frame has enough to do */ if (dirty) layout(); const r = ctx.run;
    if (!SL.on && queue.length && !(lostT < 1)) { const t0 = performance.now(); do queue.pop()(); while (queue.length && performance.now() - t0 < 2.5); }
    if (!visible) { if (visA) show2(ctr, visA = false); if (visB) show2(stg, visB = false); return; }
    if (refuel > 0) { refuel -= rd; st.f += (Math.max(r.comboT, .05) - st.f) * Math.min(1, rd * 22); } else st.f = clamp(r.comboT, 0, 1);
    if (st.on && !r.combo && st.k > .05) st.on = false; // too short to mourn
    const lo = st.on && st.f < .32 && st.n >= 3; if (lo !== st.low) { st.low = lo; sfx?.low(lo); }
    // hits, slams and the sleigh all swing it
    const ax = r.sleigh?.acc?.x || 0, want = calm ? 0 : clamp(-ax * .006, -.24, .24); st.av += (-118 * (st.ang - want) - 5.2 * st.av) * rd; st.ang += st.av * rd; st.vy += (-900 * st.dy - 17 * st.vy) * rd; st.dy += st.vy * rd; st.k += rd; st.ot += rd; if (calm) { st.ang = st.dy = 0; }
    if (st.on && !calm && (st.spark -= rd) < 0 && st.f < .99) { st.spark = st.low ? .018 : .05; spark(CX0 + st.sx, st.sy, Math.cos(st.sa) * R * 2.2 + rr(-60, 60), Math.sin(st.sa) * R * 2.2 + rr(-90, 20), rr(.16, .34), R * rr(.12, .22), 0, 700); }
    moveSparks(rd); lostT += rd; if (skyT > 0 && (skyT -= rd) <= 0) unboom();
    const a = st.on || railN > 0 || live0 > 0; if (visA !== a) show2(ctr, visA = a); const aside = SL.on && SL.duck && !SL.landed && SL.t > SL.cfg.c[0] && SL.t < SL.cfg.out; seen = clamp(seen + (aside || ctx.chase?.hero?.on ? -14 : 9) * rd, 0, 1); // it steps aside for big letters, and Santa's close-up belongs to Santa
    if (a) { clear(cg); GA = seen; if (live0) drawSparks(cg, D, 0, CX0); drawRail(cg, rd); if (st.on) drawCounter(cg, OX - CX0, PIV, false); GA = 1; }
    if (SL.next && (!SL.on || SL.t >= .45)) { const q = SL.next; SL.next = null; if (SL.on) quick(); begin(q.tier, q.text, q.n); }
    const b = SL.on || lostT < 2.4 || live1 > 0; if (visB !== b) show2(stg, visB = b); if (b) { clear(sg); if (lostT < 2.4) drawLoss(sg, rd); if (SL.on) drawSlam(sg, rd); if (live1) drawSparks(sg, DS, 1, 0); }
  }
  layout(); update(0);
  // first use must not hitch (the reason is in hud.js): both canvases appear once behind the loading screen, shrunk to a dot in the corner, with the same kinds of drawing on them
  async function rehearse() {
    if (dirty) layout(); const next = () => new Promise((r) => { const t = setTimeout(r, 120); requestAnimationFrame(() => { clearTimeout(t); r(); }); }), all = [[ctr, cg], [stg, sg]];
    for (const [el] of all) { el.style.display = 'block'; el.style.zIndex = 90; el.style.transformOrigin = '0 100%'; el.style.transform = 'scale(.02)'; }
    for (let k = 0; k < 3; k++) { for (const [, g] of all) { clear(g); base(1, 60, 60, 0, 1, 1); GA = 1; for (const n in S) { im(g, S[n], 0, 0, 0, 1, 1, 1); im(g, S[n], 0, 0, .3 + k * .1, 1, .8, .5); } arc(g, 1, 60, 60, 30, 0, 4 + k * .2, 4, '#fff3dc', 1); arc(g, 1, 60, 60, 20, .5, 3, 3, 'rgba(255,198,74,.5)', .5); } await next(); }
    for (const [el, g] of all) { clear(g); el.style.zIndex = el.style.transformOrigin = el.style.transform = ''; } visA = visB = null; show2(ctr, visA = false); show2(stg, visB = false);
  }
  // foot() = the lowest line anything of the dial reaches, in px; 0 when there is none
  return { foot: () => (!st.on && !railN ? 0 : railN ? rail[railN - 1].y + BH() / 2 : OY + R * 1.68), update, rehearse, show(b) { visible = !!b; if (!b) reset(); }, setAudio(ac, dest) { try { sfx = ac ? createComboSfx(ac, dest, { lite: ctx.quality === 0 }) : null; } catch (e) { console.warn('combo sfx', e); } }, get sfx() { return sfx; }, state: st, slam: SL, loaded, ready() { while (queue.length) queue.pop()(); }, reset };
}
