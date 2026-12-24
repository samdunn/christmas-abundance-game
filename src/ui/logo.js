// The approved brush logo, alive. createLogo(host, { ground, onImpact }) -> { el, play(), settle(), hide(), dispose() }
// play(): the letters are painted on, the bar of the T flies over like a jet, the gift drops, silence, and a Christmas tree of a mushroom cloud grows where it fell.
//   ground = y in px of the page where it lands. Leave it out and it picks a free spot: next to the words on a wide screen, under them on a phone.
// bloom(host, { x, y, size, color }) -> stop()   only the cloud: x, y = the ground under it in px of the host, size = its height in px. It removes itself.
// The drawing is read from GAME.parts and never changed here: at rest this is the approved logo and only the gift sways.
import { GAME } from '../core/name.js';
const calm = matchMedia('(prefers-reduced-motion: reduce)'), url = (p) => new URL('../../' + p, import.meta.url).href; let file, uid = 0;
const load = () => file ||= fetch(url(GAME.parts)).then((r) => r.json()).then((j) => {
  const r = j.row1, t = r[5]; if (r.length === 8) { r[8] = { d: '', b: [1115, 65, 1275, 262] }; const all = t.d.split(/(?=M)/); t.d = ''; for (const s of all) { const y = +s.match(/\d+/g)[1]; r[y > 150 ? 7 : y > 60 ? 8 : 5].d += s; } } // the file keeps the last S and the hole of the A inside the T
  return j; });
// how the brush moves through each letter, in steps of 4 units of the drawing. The last one is the bar of the T: the flyover
const BRUSH = 'M116 45L112 36C100 36 89 58 94 73 100 78 106 73 113 65|M127 28L116 77 122 54 138 51 145 25 131 77|M152 28L141 76 150 35C162 24 173 29 168 40 166 47 157 51 152 53L163 75|M180 23L167 74|M203 36L206 26C195 23 184 32 188 41 191 49 204 47 201 56 199 68 185 72 177 62|M222 26L210 70|M241 25L224 74 239 28 239 60 258 25 249 72|M280 20L257 71 268 53 280 51 280 22 278 69|M314 28L312 20C300 16 294 27 297 36 301 44 311 45 308 54 304 66 289 66 280 57|M42 86L5 164 22 134 40 131 42 90 38 161|M68 88L51 159 66 96C82 84 97 90 89 105 85 114 78 116 70 118 88 116 92 125 86 138 80 152 62 156 45 157|M109 82L93 135C92 153 105 153 116 140L134 79 116 153|M151 77L129 152 148 85 156 149 176 74|M193 78L173 148 190 84C212 73 221 88 212 110 206 130 188 147 165 147|M247 67L206 148 226 120 245 116 246 71 242 144|M274 67L250 145 271 75 280 139 303 60|M337 82L334 70C312 69 296 105 303 125 309 136 322 128 336 113|M354 65L336 133 373 117 346 102 373 90 352 70 384 60|M200 32Q265 12 351 6'.split('|');
const brush = (d, w) => `<g>${[[w, 1, 0, 0], [w * .5, .8, 1, -1], [w * .14, .68, w * .3, w * .16], [w * .12, .72, w * -.32, w * -.1]].map(([s, l, x, y]) => `<path d="${d}" pathLength="${l}" stroke-width="${s.toFixed(1)}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"/>`).join('')}</g>`;
const shape = (d) => `<path fill-rule="evenodd" d="${d}"/>`, svg = (cls, box, inner, more = '') => `<svg class="${cls}" viewBox="${box.join(' ')}"${more}>${inner}</svg>`;
// one pose: [when 0..1, x, y, turn, width, height, lean, opacity, easing towards the next one]
const pose = ([w, x = 0, y = 0, r = 0, sx = 1, sy = sx, k = 0, o = 1, easing = 'ease-in-out']) => ({ offset: w, opacity: o, easing, transform: `translate(${x}px,${y}px) rotate(${r}deg) skewX(${k}deg) scale(${sx},${sy})` });
const move = (n, poses, duration, delay = 0, fill = 'none') => n.animate(poses.map(pose), { duration, delay, fill }), GONE = [[0, 0, 0, 0, 1, 1, 0, 0], [1, 0, 0, 0, 1, 1, 0, 0]], FAST = 'cubic-bezier(.1,.75,.35,1)';
const glow = (a) => `radial-gradient(closest-side,rgba(5,10,32,${a}),rgba(5,10,32,${a * .62}) 48%,rgba(5,10,32,0))`;
const css = `.lg{position:relative;width:100%;aspect-ratio:1589/663;color:#fff3dc;pointer-events:none}.lg *,.lg-b,.lg-b *{position:absolute;pointer-events:none}.lg svg,.lg-b svg{left:0;top:0;width:100%;height:100%;overflow:visible;fill:currentColor}.lg.off{visibility:hidden}.lg-far{inset:0}.lg-sh{inset:-20% -8% -14%;transform:rotate(-6deg);background:${glow(.6)}}
.lg .l,.lg .w,.lg-b path{transform-box:fill-box;transform-origin:50% 100%}.lg mask g{transform:scale(4);fill:none;stroke:#fff;stroke-dasharray:1 2}.lg-b b{inset:-30% -75% -22%;background:${glow(.36)}}.lg-b i{inset:62% -90% -30%;opacity:0;background:radial-gradient(closest-side,#fff,rgba(255,226,160,.8) 28%,rgba(255,190,90,0))}`;
function style() { if (!document.getElementById('lg-css')) document.head.insertAdjacentHTML('beforeend', `<style id="lg-css">${css}</style>`); }

export function bloom(host, { x = 0, y = 0, size = 200, color = '#fff3dc' } = {}) {
  style(); const el = document.createElement('div'), stop = () => { el.remove(); size = 0; }; el.className = 'lg-b';
  load().then(({ cloud: { box, parts } }) => {
    if (!size) return; const w = size * box[2] / box[3], n = parts.length - 1 || 1; el.style.cssText = `left:${x - w / 2}px;top:${y - size}px;width:${w}px;height:${size}px;color:${color}`; el.innerHTML = '<b></b><i></i>' + svg('', box, parts.map((p) => shape(p.d)).join('')); host.append(el); const [dark, flash, s] = el.children;
    if (calm.matches) { el.animate({ opacity: [0, 1, 1, 0] }, 2000).onfinish = stop; return; }
    move(dark, [[0, 0, 0, 0, 1, 1, 0, 0], [.15], [.6], [1, 0, 0, 0, 1, 1, 0, 0]], 1750, 0, 'both'); move(flash, [[0, 0, 0, 0, .7, 1.15, 0, 1, FAST], [.3, 0, 0, 0, 1.1, .5], [1, 0, 0, 0, 1.4, .06, 0, 0]], 380);
    [...s.children].forEach((p, i) => { const k = i / n, up = i && box[3] * .3; // from the ground up: each tier is pushed out of the one below, stretches, squashes, sits
      move(p, [[0, 0, up, 0, .2, 0, 0, 1, FAST], [.42, 0, up * -.12, 0, .82, 1.32], [.66, 0, 0, 0, 1.15, .84], [.84, 0, 0, 0, .97, 1.05], [1]], 440, 30 + i * 62, 'backwards');
      const a = move(p, [[0, 0, 0, 0, 1, 1, 0, 1, 'cubic-bezier(.45,0,.9,.6)'], [1, 60 + 190 * k, -20 - 110 * k, 0, 1.16 + .2 * k, .82 - .2 * k, 0, 0]], 900, 760 + 80 * (n - i), 'forwards'); if (!i) a.onfinish = stop; });
  }, () => {});
  return stop;
}

export function createLogo(host, opts = {}) {
  style(); const el = document.createElement('div'), id = 'lg' + ++uid + '-', $ = (s) => [...el.querySelectorAll(s)]; el.className = 'lg off'; el.setAttribute('role', 'img'); el.setAttribute('aria-label', GAME.name); host.append(el);
  let j, A = [], stop, want; const run = (...a) => { const m = move(...a); A.push(m); return m; };
  load().then((d) => { j = d; const [, , W, H] = j.box, [x, y, X, Y] = j.gift.b, L = [...j.row1, ...j.row2], word = (a, b) => `<g class="w">${L.slice(a, b).map((p) => `<g class="l">${shape(p.d)}</g>`).join('')}</g>`;
    el.innerHTML = '<div class="lg-sh"></div><div class="lg-far"></div>' + svg('', j.box, L.map((p, i) => `<mask id="${id + i}" maskUnits="userSpaceOnUse" x="${p.b[0] - 9}" y="${p.b[1] - 9}" width="${p.b[2] - p.b[0] + 18}" height="${p.b[3] - p.b[1] + 18}">${brush(BRUSH[i], i < 9 ? 17 : 26)}${i === 5 ? brush(BRUSH[18], 19) : ''}</mask>`).join('') + word(0, 9) + word(9) + '<path class="fly" opacity="0" d="M0 6L150-5Q330-19 540-9 360 8 150 11l60-7z"/>' + '<path class="bit" opacity="0" d="M-12-3L-3-9 10-6 13 2 2 9-9 6z"/>'.repeat(9))
      + svg('lg-gift', [x, y, X - x, Y - y], shape(j.gift.d), ` style="left:${x / W * 100}%;top:${y / H * 100}%;width:${(X - x) / W * 100}%;height:${(Y - y) / H * 100}%"`); if (want) want > 1 ? play() : settle(); }, () => { el.innerHTML = `<img src="${url(GAME.logo)}" alt="" width="100%">`; });
  const bare = () => $('[mask]').forEach((p) => p.removeAttribute('mask'));
  function clear() { stop?.(); stop = null; const a = A; A = []; a.forEach((m) => { m.onfinish = null; m.cancel(); }); bare(); }
  const idle = () => { if (calm.matches) return; const a = $('.lg-gift')[0].animate({ rotate: ['0deg', '2deg', '0deg', '-2deg', '0deg'] }, { duration: 3600, iterations: 1 / 0, easing: 'linear' }); A.push(a); };
  function settle() { want = 1; el.classList.remove('off'); if (j) { clear(); idle(); } }
  // from: start this many ms into it. 960 = the letters are already there (the loading screen has painted them), only the finish is left
  let skip = 0;
  function play(from = skip) {
    skip = from; if (calm.matches) return settle(); want = 2; el.classList.remove('off'); if (!j) return; clear();
    const r = el.getBoundingClientRect(), W = r.width, k = W / j.box[2], gift = $('.lg-gift')[0], words = $('.w'), JET = 1040; // the only look at the layout, before anything moves
    A.push($('.lg-sh')[0].animate({ opacity: [0, 1] }, 700));
    $('.l').forEach((g, i) => { const big = i > 8, q = big ? .6 : 1, p = g.firstChild, paint = $(`#${id + i} g`).map((s, bar) => { const a = s.animate({ strokeDashoffset: [1, 0] }, bar ? { duration: 160, delay: JET, fill: 'backwards' } : { duration: big ? 250 : 200, delay: big ? 370 + (i - 9) * 62 : i * 60, fill: 'backwards', easing: 'cubic-bezier(.35,.2,.5,1)' }); A.push(a); return a; });
      p.setAttribute('mask', `url(#${id + i})`); paint.pop().onfinish = () => p.removeAttribute('mask');
      run(g, [[0, 0, 0, 0, 1, 1, 0, 1, 'ease-out'], [.2, 13 * q, 5 * q, 0, 1, 1, -11 * q], [.45, -7 * q, -2 * q, 0, 1, 1, 6 * q], [.7, 3 * q, 0, 0, 1, 1, -2.5 * q], [1]], 420, JET - 40 + (big ? (i - 9) * 19 : 48 + i * 11)); });
    words.forEach((w, i) => run(w, [[0, 0, 0, 0, 1, 1, 0, 1, 'ease-out'], [.35, 0, 0, 0, i ? 1.06 : 1.035], [.7, 0, 0, 0, .99], [1]], 260, i ? 960 : 560));
    run($('.fly')[0], [[0, -900, 190, -3, 1, 1, 0, 1, 'linear'], [.5, 300, 112, -10, 1, 1, 0, 1, 'linear'], [.74, 1000, 30, -6, 1, 1, 0, 1, 'linear'], [1, 1900, -60, -5, 1.6, .4, 0, 0]], 380, JET - 170);
    $('.bit').forEach((b) => { const R = Math.random, v = 120 + R() * 460, h = R() * 190 - 150, s = .6 + R() * 1.1, a = R() * 360; run(b, [0, .25, .5, .75, 1].map((t) => [t, 1375 + v * t, 26 + h * t + 300 * t * t, a + 500 * t, s * (1.2 - t), s * (1.2 - t) * .8, 0, 1, 'linear']), 480 + R() * 260, JET + 125 + R() * 40); });
    // the gift is flung off the end of the stroke, hangs in the air for a moment, then falls away, smaller and smaller
    const room = innerWidth - r.right, side = room > W * .2, gy = opts.ground ? opts.ground - r.top : r.height + W * (side ? .02 : .5), size = side ? Math.min(W * .36, room / .92) : Math.max(W * .15, Math.min(W * .36, gy - 545 * k)), lx = side ? W + size * .46 : W * .81, X = lx - 1519 * k, Y = gy - 159 * k;
    run(gift, GONE, JET + 140); run(gift, [[0, -126 * k, -129 * k, -70, .2, .2, 0, 1, FAST], [.24, 6 * k, -22 * k, 10, 1.14], [.42, 0, 0, -8], ...[.2, .4, .6, .8, 1].map((t) => [.42 + .58 * t, X * t, Y * t * t, 560 * t - 8, 1 - .8 * t, 1 - .8 * t, 0, 1, 'linear'])], 640, JET + 140);
    run(gift, GONE, 170, JET + 780).onfinish = () => { // silence is over
      stop = bloom($('.lg-far')[0], { x: lx, y: gy, size, color: 'inherit' }); opts.onImpact?.();
      words.forEach((w, i) => run(w, [[0, 0, 0, 0, 1, 1, 0, 1, 'ease-out'], [.25, side ? -12 : -5, side ? -3 : -12, 0, 1, 1, 2], [.6, 3, 2, 0, 1, 1, -.7], [1]], 380, 80 + i * 30));
      run(gift, GONE, 1450); run(gift, [[0, 0, 0, 0, 0, 0, 0, 1, FAST], [.4, 0, -30 * k, 9, 1.1, 1.18], [.7, 0, 0, 0, 1.16, .82], [1]], 420, 1450).onfinish = idle;
    };
    if (from) { for (const a of A) a.currentTime = from; skip = 0; }
  }
  return { el, play, settle, hide() { want = 0; clear(); el.classList.add('off'); }, dispose() { want = 0; clear(); el.remove(); } };
}
