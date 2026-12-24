// Everything flat during play: score, sunrise clock, THE LIST, lock corners and tag, hit words, captions, radio, spirit stripe, the gift and coal buttons, hero bars.
// The combo and the medals live in combo.js. Phone portrait first; --u scales it all (ui.css). Only transform and opacity move.
// Look: lettering painted by one hand, one flat colour each, no outlines; paper, ink and stamps for the rest. On a phone one voice speaks at a time.
// Phone zones: score and clock on top, the list below left, the street in the middle, one voice (caption or radio) right above the buttons.
// createHud(ctx) -> { update(dt), show(b) }      fit(el, ctx), soundButton(ctx), comma(n) and hand(text) are shared with title.js
import { createForkSigns } from './fork.js';
import * as THREE from 'three';
import { toScreen } from '../core/bend.js';
import { GAME } from '../core/name.js';
import { buzz } from '../core/phone.js';

const ART = new URL('../../assets/ui/', import.meta.url).href;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x), lerp = (a, b, t) => a + (b - a) * t;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const comma = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ',');
const img = (n, c = '') => `<img class="${c}" src="${ART}${n}.webp" alt="" draggable="false">`;
const put = (el, s) => { if (el._t === s) return; el._t = s; el.textContent = s; };
// the brush font keeps a second A E N S C O T L on the small letters: a letter that comes back inside a word takes the other one
export const hand = (s) => String(s).toUpperCase().replace(/\S+/g, (w) => { const n = {}; return w.replace(/[AENSCOTL]/g, (c) => ((n[c] = (n[c] || 0) + 1) % 2 ? c : c.toLowerCase())); });
const nib = document.createElement('canvas').getContext('2d'), wide = (s) => { nib.font = '100px AbundanceBrush, Abundance, Impact, sans-serif'; return nib.measureText(hand(s)).width / 100; };

// one number scales everything: 1 at a 390 px wide phone, 1 at a 1440x810 desktop
const coarse = matchMedia('(pointer: coarse)');
export function fit(el, ctx) {
  const v = ctx.debug?.view, W = v?.w || innerWidth, H = v?.h || innerHeight, port = W < H * .85, side = !port && (H < 500 || coarse.matches), desk = !port && !side;
  const u = port ? clamp(Math.min(W / 390, H / 700), .82, 1.7) : side ? clamp(H / 390, .8, 1.7) : clamp(Math.min(W / 1440, H / 810), .7, 4);
  el.classList.toggle('pt', port); el.classList.toggle('ls', side); el.classList.toggle('dt', desk); el.style.setProperty('--u', u.toFixed(3));
  const c = getComputedStyle(el), safe = (k) => parseFloat(c.getPropertyValue(k)) || 0; // the notch and the home bar
  return { W, H, u, port, side, desk, st: safe('--st'), sb: safe('--sb'), sl: safe('--sl'), sr: safe('--sr') };
}

export function soundButton(ctx, cls) {
  const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.setAttribute('aria-label', 'Sound');
  b.innerHTML = '<svg viewBox="0 0 28 28" fill="none" stroke="#fff3dc" stroke-width="2.600" stroke-linecap="round"><path fill="#fff3dc" stroke="none" d="M2.500 10h5.500l7.500-6v20L8 18H2.500z"/><path class="wv" d="M19 10c2 2.400 2 5.600 0 8M22.800 6.800c3.600 4 3.600 10.400 0 14.400"/><path class="off" d="M19.500 11l6 6M25.500 11l-6 6"/></svg>';
  const read = () => !!(ctx.audio?.muted ?? ctx.audio?.state?.muted); b.sync = () => b.classList.toggle('m', read());
  b.addEventListener('pointerdown', (e) => e.stopPropagation());
  b.addEventListener('click', (e) => { e.stopPropagation(); ctx.bus.emit('gesture', {}); const m = !read(); ctx.audio?.mute?.(m); b.classList.toggle('m', m); b.blur(); });
  return b;
}

// the next house on the list, from far away and through any amount of glitter: what it gets, how soon, and the key for it
const MARK = `<div class="h-mark" data-n="0"><div class="in"><div class="disc"></div>${img('icon-gift', 'g')}${img('icon-coal', 'c')}<svg viewBox="0 0 100 100"><circle class="bk" cx="50" cy="50" r="46"/><circle class="rg" cx="50" cy="50" r="46" pathLength="100" transform="rotate(-90 50 50)"/></svg><svg class="end" viewBox="0 0 100 100"><path class="ok" d="M20 52c7 6 14 14 19 23C49 54 63 36 84 22 66 28 48 42 38 57c-5-4-11-6-18-5z"/><path class="no" d="M22 27l8-7c7 9 13 16 20 22 8-8 15-16 22-24l8 8C72 34 65 42 59 50c8 8 15 14 23 20l-8 10C66 74 58 67 50 60c-8 8-15 15-22 24l-9-8c8-8 15-17 22-26-7-7-13-14-19-23z"/></svg><b class="cap"></b></div></div>`;
// where the player points: three strokes of a brush and a dot. The thin line around it is what is left of the reins
const AIM = '<div class="h-aim"><svg viewBox="0 0 100 100"><circle class="rb" cx="50" cy="50" r="54"/><circle class="rr" cx="50" cy="50" r="54" pathLength="100" transform="rotate(-90 50 50)"/><g class="sp"><path class="a-b" d="M50 13C70 12 88 29 87 51 86 72 70 88 49 87 28 86 12 70 13 49 14 29 30 14 50 13z"/><path class="a-r" pathLength="100" d="M50 13C70 12 88 29 87 51 86 72 70 88 49 87 28 86 12 70 13 49 14 29 30 14 50 13z"/></g><circle class="db" cx="50" cy="50" r="11"/><circle class="dt" cx="50" cy="50" r="7"/></svg></div>';
// a sun that wants to come up, looking over the roofs; flat paint
const ROOFS = 'M3 47l15-10 15 10h5l22-15 22 15h4v-9h7v5l8-5 16 10';
const SUN = `<svg viewBox="0 0 120 56" data-f="grit"><defs><clipPath id="hcA"><path d="M-30-60H150V47H117L101 38l-8 5v-5h-7v9h-4L60 32 38 47h-5L18 37 3 47H-30z"/></clipPath><linearGradient id="hcB" x2="0" y2="1"><stop offset=".1" stop-color="#0e1640"/><stop offset="1" stop-color="#0e1640" stop-opacity="0"/></linearGradient><radialGradient id="hcC"><stop stop-color="#ffc64a" stop-opacity=".5"/><stop offset="1" stop-color="#ff9a3c" stop-opacity="0"/></radialGradient></defs>
<g clip-path="url(#hcA)"><g class="sun"><circle r="33" fill="url(#hcC)"/><g class="rays" fill="#ffc64a">${Array.from({ length: 9 }, (_, i) => `<path transform="rotate(${i * 40 + (i % 3) * 4})" d="M-2.600-17.500L.4-${24 + i % 3 * 2.4} 3-17z"/>`).join('')}</g><circle r="14.500" fill="#ffc64a"/>
<g class="f grit" fill="#5a1c0a"><path d="M-10.500-6.500l8 3.200-.6 1.900-8-2.600zM10.500-6.500l-8 3.200.6 1.900 8-2.600z"/><circle cx="-5.400" cy="0" r="1.900"/><circle cx="5.400" cy="0" r="1.900"/><path d="M-4.500 6.300C-2 5 2 5 4.500 6.300l-.5 1.600C1.700 7-1.700 7-4 7.900z"/></g>
<g class="f evil" fill="#5a1c0a"><path d="M-11.500-8l9 5-.8 1.900-9-4.200zM11.500-8l-9 5 .8 1.900 9-4.200z"/><circle cx="-5.200" cy=".4" r="2"/><circle cx="5.200" cy=".4" r="2"/><path d="M-8.500 3.500C-4 6.300 4 6.300 8.500 3.500 7.500 9.500 4 11.500 0 11.500S-7.500 9.500-8.500 3.500z"/><path d="M-6.500 5.600c4 1.600 9 1.600 13 0l-.8 2c-3.600 1-7.800 1-11.400 0z" fill="#fff3dc"/></g>
<g class="f bonk" fill="none" stroke="#5a1c0a" stroke-width="2" stroke-linecap="round"><path d="M-8.500-5l5 5M-3.500-5l-5 5M8.500-5l-5 5M3.500-5l5 5"/><ellipse cy="7" rx="2.800" ry="3.300" fill="#5a1c0a" stroke="none"/></g></g></g>
<path d="${ROOFS}V56H3z" fill="url(#hcB)"/><path d="${ROOFS}" fill="none" stroke="#fff3dc" stroke-width="3.600" stroke-linejoin="round" stroke-linecap="round"/></svg>`;

export function createHud(ctx) {
  const run = ctx.run, bus = ctx.bus, host = document.getElementById('ui') || document.body, calm = matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.createElement('div'); root.className = 'hud teach'; const ROWS = 8, POPS = 6;
  root.innerHTML = `<div class="h-main">
<div class="h-marks">${MARK.repeat(20)}</div>${AIM}
${'<div class="h-pop"><div><span class="w"></span><span class="p"></span></div></div>'.repeat(POPS)}
<div class="h-list"><div class="h-paper"></div><div class="h-rows">${`<div class="h-row"><svg class="pen" viewBox="0 0 160 32" preserveAspectRatio="none"><path vector-effect="non-scaling-stroke" d="M7 18C3 6 40 3 82 3s75 3 74 13-36 13-78 13S3 27 9 13"/></svg><span class="n"></span><span class="r"></span><span class="s">${img('stamp-nice', 'nice')}${img('stamp-naughty', 'naughty')}</span><span class="k">${img('stamp-delivered', 'del')}${img('stamp-handled', 'han')}</span></div>`.repeat(ROWS)}</div>
<div class="h-news">${img('stamp-newinfo')}</div></div>
<div class="h-score"><div class="num">0</div><div class="h-best"></div></div>
<div class="h-clock">${SUN}<div class="h-time"><b>0</b><i></i></div></div>
<div class="h-blk"><div class="t"></div><div class="pips">${'<i></i>'.repeat(12)}</div></div>
<div class="h-place"><div class="no"></div><div class="big"></div><div class="sub"></div><div class="rule"><span>${img('icon-gift')}Nice<b>D</b></span><span>${img('icon-coal')}Naughty<b>F</b></span></div><div class="how"></div></div>
<div class="h-radio"><div class="h-face">${[0, 1, 2].map((i) => img('mrs-' + i, 'mrs')).join('')}${[0, 1, 2].map((i) => img('elf-' + i, 'elf')).join('')}</div><div class="h-talk"><div class="h-who"><span></span><div class="h-wave">${'<i></i>'.repeat(9)}</div></div><div class="h-say"></div></div></div>
<div class="h-cane"><div class="tube"><div class="fill"></div></div>${img('icon-big')}</div>
<div class="h-spark">${'<i></i>'.repeat(14)}</div>
<div class="h-pad"><div class="h-btn gift" role="button" aria-label="Gift" data-k="gift"><div class="disc"></div><div class="lit"></div>${img('icon-gift', 'g')}${img('icon-coal', 'c')}<span class="l">Gift</span><span class="key">D</span></div><div class="h-btn coal" role="button" aria-label="Coal"><div class="disc"></div><div class="lit"></div>${img('icon-coal')}<span class="l">Coal</span><span class="key">F</span></div></div>
<div class="h-stick" aria-hidden="true"><div class="at"><svg viewBox="0 0 124 124"><circle class="bs" cx="62" cy="62" r="60"/><path class="ar" d="M22 50C17 55 13 58 11 62c3 5 6 8 11 12l3-3c-3-4-5-6-6-9 1-3 3-6 6-9zM102 50c5 5 9 8 11 12-3 5-6 8-11 12l-3-3c3-4 5-6 6-9-1-3-3-6-6-9z"/></svg><div class="kn"><svg viewBox="0 0 54 54"><circle class="rg" cx="27" cy="27" r="15" transform="rotate(12 27 27)"/><circle class="dt" cx="27" cy="27" r="5.500"/></svg></div></div><span class="l">Aim</span></div>
<div class="h-big" role="button" aria-label="The big one"><div class="in"><div class="disc"></div><div class="lit"></div>${img('icon-big')}<span class="key">E</span><div class="l">${hand('The big one')}</div></div></div>
</div><div class="h-bar t"></div><div class="h-bar b"></div><div class="h-form"><span>LOOKED BACK:</span><span><i></i>YES</span><span><i class="x"></i>NO</span></div><div class="h-cap out" aria-live="polite"></div>`;
  host.appendChild(root);
  const $ = (s) => root.querySelector(s), $$ = (s) => [...root.querySelectorAll(s)]; const snd = soundButton(ctx, 'h-snd'); $('.h-main').appendChild(snd);
  const hush2 = document.createElement('button'); hush2.type = 'button'; hush2.className = 'h-pause'; hush2.setAttribute('aria-label', 'Pause'); hush2.innerHTML = '<svg viewBox="0 0 28 28"><path fill="#fff3dc" d="M7 4.500l5-.5.4 20-5.200.3zM16.300 4l5 .4-.3 19.800-5 .1z"/></svg>'; hush2.addEventListener('pointerdown', (e) => e.stopPropagation()); hush2.addEventListener('click', (e) => { e.stopPropagation(); hush2.blur(); ctx.hold?.(true); }); root.appendChild(hush2);
  let on = false, L = fit(root, ctx), T = 0, dirty = false; addEventListener('resize', () => { dirty = true; if (ctx.paused && on) requestAnimationFrame(() => { if (!ctx.paused || !dirty) return; relayout(); markers(9); aimUpdate(9); }); }); /* turned while paused: the frozen picture is laid out again */ coarse.addEventListener?.('change', () => { dirty = true; }); for (const f of ['Abundance', 'AbundanceBrush']) document.fonts?.load?.('20px ' + f).then(() => { dirty = true; }, () => {});
  const restart = (el, c) => { el.classList.remove(c); void el.offsetWidth; el.classList.add(c); };
  const squeeze = (e, max) => { e.style.transform = 'none'; const w = e.offsetWidth || 0; if (w > max) e.style.transform = `scaleX(${Math.max(.62, max / w).toFixed(3)})`; };

  const signs = createForkSigns(ctx, root, img, hand);
  const gB = $('.h-btn.gift'), cB = $('.h-btn.coal'), bB = $('.h-big');

  /* ---------- the stick under the right thumb: stands at its place, comes to the thumb, and leans with it ---------- */
  const stEl = $('.h-stick'), stAt = $('.h-stick .at'), stKn = $('.h-stick .kn'); let stOn = false, stX = 0, stY = 0, knX = 0, knY = 0;
  function stickUpdate() {
    const k = ctx.input?.stick; if (!k || !k.home) return; const g = k.on, x = g ? k.x - k.home.x : 0, y = g ? k.y - k.home.y : 0, a = g ? k.dx : 0, b = g ? k.dy : 0;
    if (g !== stOn) { stOn = g; stEl.classList.toggle('on', g); } if (g && k.lean !== null) stEl.classList.add('known');
    if (x !== stX || y !== stY) { stX = x; stY = y; stAt.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; } if (a !== knX || b !== knY) { knX = a; knY = b; stKn.style.transform = `translate(${a.toFixed(1)}px,${b.toFixed(1)}px)`; }
  }
  // where it stands and how far it leans, in pixels: input.js needs to know
  function stickPlace() { const k = ctx.input?.stick; if (!k) return; k.r = 50 * L.u; if (L.desk || !stEl.offsetWidth) { k.home = null; return; } let x = stEl.offsetWidth / 2, y = x; for (let e = stEl; e && e !== root; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; } k.home = { x, y }; }

  /* ---------- score ---------- */
  const scoreEl = $('.h-score'), num = $('.h-score .num'), bestEl = $('.h-best'); let shown = 0, punch = 0, lastScore = 0;
  function score(rd) {
    if (run.score !== lastScore) { if (run.score > lastScore) punch = Math.min(1.2, punch + .4 + Math.min(.6, (run.score - lastScore) / 26000)); lastScore = run.score; }
    if (shown !== run.score) { const d = run.score - shown; shown = Math.abs(d) < 12 ? run.score : shown + d * (1 - Math.exp(-12 * rd)); put(num, comma(Math.round(shown / 10) * 10)); }
    punch *= Math.exp(-10 * rd); scoreEl.style.transform = punch > .004 ? `scale(${(1 + punch * .3).toFixed(3)}) rotate(${(-punch * 2.2).toFixed(2)}deg)` : 'none';
    put(bestEl, run.best > 0 ? (run.score > run.best ? 'New best. Obviously.' : 'Best ' + comma(run.best)) : '');
  }

  /* ---------- the sun wants to come up; every hit puts it back in its place ---------- */
  const clock = $('.h-clock'), sunSvg = $('.h-clock svg'), sun = $('.sun'), rays = $('.rays'), timeEl = $('.h-time'), hitEl = $('.h-time b'), ofEl = $('.h-time i'); let sy = 38, sv = 0, bonk = 0, tPrev = -1, face = '', low = false;
  function clockUpdate(rd) {
    const t = Math.max(0, run.timeLeft), Y = run.tally; if (Y) { if (Y.hit !== tPrev) { if (Y.hit > tPrev && tPrev >= 0) { sv += 16; bonk = .22; } tPrev = Y.hit; put(hitEl, Y.hit); } put(ofEl, ' of ' + Y.total); }
    const p = clamp(1 - t / 48, 0, 1), want = lerp(37, 9, Math.pow(p, .9)); sv += (want - sy) * 95 * rd; sv *= Math.exp(-9 * rd); sy = clamp(sy + sv * rd, 2, 62); bonk = Math.max(0, bonk - rd);
    const lo = t < 10 && run.active; if (lo !== low) { low = lo; clock.classList.toggle('low', lo); } const f = bonk > 0 ? 'bonk' : lo ? 'evil' : 'grit'; if (f !== face) { face = f; sunSvg.dataset.f = f; }
    const sq = clamp(sv * .002, -.24, .3), sh = calm.matches ? 0 : lo ? Math.sin(T * 46) * .9 : Math.sin(T * 13) * .35; sun.setAttribute('transform', `translate(${(60 + sh).toFixed(2)} ${sy.toFixed(2)}) scale(${(1 + sq).toFixed(3)} ${(1 - sq).toFixed(3)})`); rays.setAttribute('transform', `rotate(${(T * (lo ? 60 : 16) % 360).toFixed(1)})`);
  }

  /* ---------- THE LIST ---------- */
  const rows = $$('.h-row').map((el) => ({ el, n: el.querySelector('.n'), r: el.querySelector('.r'), pen: el.querySelector('.pen'), h: null, i: 0, y: 0, o: 0, x: 0, st: 0, hold: 0 })); let listT = 0, order = [], rowH = 31, row0 = 0; const news = $('.h-news');
  const fill = (r) => { const i = r.h.info || {}; r.n.textContent = i.name || 'Somebody'; const m = (L.desk ? 142 : 100) * L.u; squeeze(r.n, m); r.pen.style.width = (Math.min(m, r.n.offsetWidth) + 15 * L.u).toFixed(0) + 'px'; r.r.textContent = i.reason || ''; r.el.dataset.n = i.naughty ? '1' : '0'; };
  const line = (i) => i * rowH + (i > order.indexOf(run.lock) && order.includes(run.lock) ? row0 : 0), enter = (h) => { const r = rows.find((q) => q.st === 0) || rows.find((q) => q.st === 2); if (r) { r.h = h; r.st = 1; r.o = 0; r.x = 0; r.hold = 0; r.lk = false; r.el.classList.remove('flip', 'done', 'lock'); fill(r); } return r; };
  function syncList() {
    const n = L.desk ? 4 : 2, k = run.lock; order = (ctx.route?.upcoming?.(n + 1) || []); order.length = Math.min(order.length, n);
    if (k && !k.served && !k.pending && !order.includes(k)) order[Math.max(0, Math.min(order.length, n) - 1)] = k; // in the order they come up; the circle jumps, the lines stay
    // a house with something in the air keeps its line until the stamp has landed on it
    const air = rows.filter((r) => r.st === 1 && !order.includes(r.h) && (r.hold > 0 || (r.h.pending && !r.h.served))).sort((a, b) => b.hold - a.hold || a.i - b.i).slice(0, L.desk ? 2 : 1).sort((a, b) => a.i - b.i); order.unshift(...air.map((r) => r.h)); order.length = Math.min(order.length, n);
    for (const r of rows) if (r.st === 1 && !order.includes(r.h)) { r.st = 2; r.lk = false; r.el.classList.remove('lock', 'flip'); }
    for (let i = 0; i < order.length; i++) { let r = rows.find((q) => q.st === 1 && q.h === order[i]); if (!r) { r = enter(order[i]); if (!r) continue; r.y = line(i) + rowH * 1.1; } r.i = i; const lk = order[i] === run.lock; if (r.lk !== lk) { r.lk = lk; r.el.classList.toggle('lock', lk); } }
  }
  function list(rd) {
    listT -= rd; if (listT <= 0) { listT = .08; syncList(); } const k = 1 - Math.exp(-18 * rd);
    for (const r of rows) {
      if (!r.st) continue; if (r.hold > 0 && (r.hold -= rd) <= 0) { r.hold = 0; r.st = 2; listT = 0; }
      if (r.st === 1) { r.y += (line(r.i) - r.y) * k; r.o += (1 - r.o) * k; } else { r.o -= rd * 5.5; r.x -= rd * 760 * L.u; if (r.o <= 0) { r.o = 0; r.st = 0; r.h = null; } }
      r.el.style.transform = `translate(${r.x.toFixed(1)}px,${r.y.toFixed(1)}px)`; r.el.style.opacity = r.o.toFixed(2);
    }
  }
  // served: the stamp comes down across the name, stands for a moment, and the line slides off the paper
  function ink(h, v) { let r = rows.find((q) => q.st === 1 && q.h === h); if (!r) { r = enter(h); if (!r) return; r.i = 0; r.y = 0; r.o = 1; } r.hold = .34; r.el.dataset.v = v; r.el.style.setProperty('--k', (Math.random() * 7 - 8).toFixed(1) + 'deg'); restart(r.el, 'done'); listT = 0; }

  /* ---------- the block he is in: one mark for every house, so nothing gets lost ---------- */
  const blkEl = $('.h-blk'), blkTx = $('.h-blk .t'), pips = $$('.pips i'); let blk = -1, blkT = 0;
  const paintBlock = (b) => { const Y = run.tally; blk = b; blkEl.classList.remove('clean'); put(blkTx, 'Block ' + (b + 1) + ' of ' + Y.blocks.length); pips.forEach((e, i) => { e.style.display = i < Y.per ? '' : 'none'; e.className = 's' + (Y.blocks[b][i] || 0); }); };
  function blockUpdate(rd) { const Y = run.tally; if (!Y) return; if (blkT > 0) { blkT -= rd; if (blkT > 0) return; blk = -1; } if (blk !== Y.block) paintBlock(Y.block); }
  bus.on('tally', ({ house, state, block, i }) => { if (!on) return; if (blk !== block && blkT <= 0) paintBlock(block); if (blk === block && pips[i]) { pips[i].className = 's' + state; restart(pips[i], 'pop'); } settle(house, state); });
  bus.on('block', ({ clean, hit, of }) => { if (!on) return; blkT = clean ? 1.25 : .7; put(blkTx, clean ? 'Block cleared' : hit + ' of ' + of); if (clean) { restart(blkEl, 'clean'); try { ctx.audio?.sfx?.('bell', { flat: true, pitch: 1.5, gain: 1.1 }); } catch { /* silent */ } } });

  /* ---------- the houses: the sign over the one he points at is big, the others hang over theirs. No sign ever just disappears: it is ticked off, crossed out, or it goes gray and falls ---------- */
  const marks = $$('.h-mark').map((el) => ({ el, rg: el.querySelector('.rg'), cap: el.querySelector('.cap'), h: null, x: 0, y: 0, k: .5, o: 0, dead: 9, end: 0, q: -1 })), sc = {}, bx = new THREE.Vector3(); let tagH = 0, tagW = 0, tx = 0, ty = 0, lockOn = false, near = 20, throws = 0, want = '';
  const easy = () => !ctx.settings?.own, caps = () => ctx.input?.pad?.caps || { gift: 'D', coal: 'F', big: 'E' }, capOf = (h) => easy() || (coarse.matches && !ctx.input?.pad?.on) ? (h.info.naughty ? 'Coal' : 'Gift') : h.info.naughty ? caps().coal : caps().gift, FAR = 135, placed = [], row = [], ENDS = [0, .42, .55, .8];
  function settle(h, state) {
    const m = marks.find((q) => q.h === h); if (!m) return; m.h = null; m.end = state; m.dead = 0; m.k0 = Math.max(m.k, L.desk ? .42 : .5); m.o = 1; m.el.classList.remove('now', 'sent'); m.el.classList.add('e' + state); const e = 26 * L.u; m.x = clamp(m.x, e, L.W - e);
    if (state === 3) try { ctx.audio?.sfx?.('whoosh', { flat: true, pitch: .55, gain: .5 }); } catch { /* silent */ }
  }
  // one button for both: it shows what he has in his hand
  let inHand = 'gift'; const hold = (k) => { if (k === inHand) return; inHand = gB.dataset.k = k; if (easy() && !calm.matches) restart(gB, 'swap'); };
  function markers(rd) {
    const show = run.active && !ctx.chase?.hero?.on, target = show && run.lock && !run.lock.pending ? run.lock : null, u = L.u, zs = run.sleigh.pos.z; lockOn = false; let first = null; row.length = 0; if (target) row.push(target); if (show) for (const h of run.guides || []) if (h !== target && row.length < marks.length - 5 && zs - h.chimney.z < FAR) row.push(h);
    for (const m of marks) if (m.h && !row.includes(m.h)) { m.h = null; m.end = 0; m.dead = 0; m.el.classList.remove('now', 'sent'); }
    placed.length = 0; const top0 = (L.desk ? 112 : L.side ? 84 : 150) * u + L.st;
    for (const h of row) {
      const i = h === target ? 0 : 1; let m = marks.find((q) => q.h === h), born = false; if (!m) { m = marks.find((q) => !q.h && q.dead >= 1) || marks.find((q) => !q.h && !q.end); if (!m) continue; m.h = h; m.o = 0; m.k = .24; m.q = -1; m.end = 0; m.dead = 9; born = true; m.el.className = 'h-mark'; m.el.dataset.n = h.info.naughty ? '1' : '0'; m.el.dataset.l = h.mover ? 'Bonus' : h.link && !h.link.fired ? '\u00d7' + h.link.houses.length : ''; m.cap.textContent = capOf(h); }
      bx.copy(h.chimney); bx.y += 1.2; toScreen(bx, ctx.camera, L.W, L.H, sc); if (sc.behind) continue; const d = zs - h.chimney.z, D = (L.desk ? 118 : L.side ? 74 : 92) * u, sent = !!h.pending, k = i ? clamp(26 / (d + 8), .22, .6) * (sent ? .86 : 1) : L.desk ? .84 : .92; m.k += (k - m.k) * (1 - Math.exp(-(i ? 16 : 30) * rd));
      const R = D * m.k / 2, pad = 6 * u; let X = i ? sc.x : clamp(sc.x, R + pad, L.W - R - pad), Y = sc.y - R * 1.15; if (!i) Y = clamp(Y, top0 + R, L.H * .7); else if (Y - R < top0) Y = Math.min(sc.y, top0 + R);
      // far away two signs may lie on top of each other, then only the nearer one shows. Close enough to be thrown at, everyone has their own
      let hid = i && d > 84 && L.desk && X - R < 280 * u && Y - R < 400 * u; if (i && d > 78) for (const o of placed) { const gap = (o.r + R) * .8, dx = X - o.x, dy = Y - o.y; if (dx * dx + dy * dy < gap * gap) { hid = true; break; } } if (!hid) placed.push({ x: X, y: Y, r: R });
      m.o += ((hid ? 0 : 1) - m.o) * (1 - Math.exp(-18 * rd)); if (born || i) { m.x = X; m.y = Y; } const f = 1 - Math.exp(-40 * rd); m.x += (X - m.x) * f; m.y += (Y - m.y) * f;
      m.el.style.transform = `translate(${m.x.toFixed(1)}px,${m.y.toFixed(1)}px) scale(${m.k.toFixed(3)})`; m.el.style.opacity = m.o.toFixed(2); m.el.style.zIndex = i ? 200 - Math.min(190, d | 0) : 300; m.el.classList.toggle('now', !i); m.el.classList.toggle('sent', sent);
      if (!i) { const q = Math.round(clamp((d - 11) / 70, 0, 1) * 50) * 2; if (q !== m.q) { m.q = q; m.rg.style.strokeDashoffset = 100 - q; } first = { x: m.x, y: m.y, r: R }; lockOn = true; near = R; tagW = tagH = R * 2; tx = m.x - R; ty = m.y - R; sc.x = m.x; sc.y = m.y; }
    }
    run.markAt = first; if (target) hold(target.info.naughty ? 'coal' : 'gift'); const w = first && throws < 12 ? (target.info.naughty && !easy() ? 'coal' : 'gift') : ''; if (w !== want) { want = w; gB.classList.toggle('want', w === 'gift'); cB.classList.toggle('want', w === 'coal'); }
    for (const m of marks) if (!m.h && m.dead < 1) {
      const T = ENDS[m.end] || .16; m.dead = Math.min(1, m.dead + rd / T); const e = m.dead; let k = m.k0 || m.k, x = m.x, y = m.y, a = 0, o = m.o;
      if (m.end === 1) { k *= 1 + .5 * Math.sin(Math.min(1, e * 2.2) * Math.PI / 2); y -= 26 * L.u * e; o = e < .6 ? 1 : 1 - (e - .6) / .4; } else if (m.end === 2) { x += Math.sin(e * 34) * 11 * L.u * (1 - e); k *= 1.2; o = e < .7 ? 1 : 1 - (e - .7) / .3; } else if (m.end === 3) { y += (-40 * e + 330 * e * e) * L.u; a = (m.x < L.W / 2 ? -1 : 1) * 70 * e * e; o = e < .55 ? 1 : 1 - (e - .55) / .45; } else { k = m.k * (1 - e * .4); o = m.o * (1 - e); }
      m.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${a.toFixed(1)}deg) scale(${k.toFixed(3)})`; m.el.style.opacity = Math.max(0, o).toFixed(2); if (e >= 1) { m.o = 0; m.k0 = 0; m.el.className = 'h-mark'; }
    }
  }
  const aimEl = $('.h-aim'), reinEl = $('.h-aim .rr'), spinEl = $('.h-aim .sp'); let aimS = 1, reinQ = -1, aimC = '';
  function aimUpdate(rd) {
    const A = ctx.aim, show = run.active && !ctx.chase?.hero?.on && A && !run.over; aimEl.classList.toggle('v', !!show); if (!show) return; const h = run.lock, c = h ? h.info.naughty ? 'coal' : 'gift' : ''; aimS += ((h ? .8 : 1) * (1 + (run.pull || 0) * .35) - aimS) * (1 - Math.exp(-22 * rd));
    aimEl.style.transform = `translate(${A.x.toFixed(1)}px,${A.y.toFixed(1)}px) scale(${aimS.toFixed(3)})`; spinEl.style.transform = `rotate(${(T * 40 % 360).toFixed(1)}deg)`; if (c !== aimC) { aimC = c; aimEl.dataset.c = c; } const q = Math.round((run.reins ?? 1) * 50) * 2; if (q !== reinQ) { reinQ = q; reinEl.style.strokeDashoffset = 100 - q; } aimEl.classList.toggle('pull', (run.pull || 0) > .1);
  }

  /* ---------- hit words: in, hold, gone ---------- */
  const pops = $$('.h-pop').map((el) => ({ el, w: el.querySelector('.w'), p: el.querySelector('.p'), pos: new THREE.Vector3(), t: 9, x: 0, y: 0, off: 0, half: 40 })); let popI = 0; const ps = {}, LIFE = .7;
  const WORD = { cheer: ['Delivered', 'You\u2019re welcome', 'So much joy'], wreck: ['Handled', 'Lesson learned', 'Noted'], wrongGift: ['Rewarded crime'], wrongCoal: ['They were nice'] };
  const spot = (p) => { const m = Math.min(L.W * .4, p.half + 8 * L.u); p.x = clamp(ps.x, m, L.W - m); p.y = clamp(ps.y - 14 * L.u, L.H * (L.port ? .37 : .24), L.H * .62) + p.off;
    if (!lockOn) return; // clear of the next target: its tag and the corners around its chimney count as one box
    const h = (L.desk ? 38 : 27) * L.u, x0 = Math.min(tx, sc.x - near) - 6 * L.u, x1 = Math.max(tx + tagW, sc.x + near) + 6 * L.u, y0 = Math.min(ty, sc.y - near), y1 = Math.max(ty + tagH, sc.y + near);
    if (p.x + p.half > x0 && p.x - p.half < x1 && p.y + h > y0 && p.y - h < y1) p.y = p.y < (y0 + y1) / 2 && y0 - h > L.H * (L.port ? .23 : .17) ? y0 - h : y1 + h; };
  function pop({ pos, points, verdict, word }) { const up = pops.filter((q) => q.t < LIFE).sort((a, b) => a.t - b.t); if (up.length > 1) for (const q of up.slice(1)) q.t = Math.max(q.t, LIFE - .1); const p = pops[popI = (popI + 1) % POPS], bad = verdict === 'wrongGift' || verdict === 'wrongCoal'; p.el.className = 'h-pop' + (bad ? ' bad' : verdict === 'wreck' ? ' wreck' : ''); p.w.textContent = hand(word || WORD[verdict]?.[Math.random() * WORD[verdict].length | 0] || ''); p.off = 0; p.p.textContent = points ? '+' + comma(points) : ''; p.half = p.el.firstChild.offsetWidth / 2; p.pos.copy(pos); p.t = 0; toScreen(p.pos, ctx.camera, L.W, L.H, ps); spot(p); const n = up[0], dy = (L.desk ? 74 : 50) * L.u; if (n && Math.abs(n.x - p.x) < n.half + p.half && Math.abs(n.y - p.y) < dy) { p.off = n.y > p.y ? -dy + n.y - p.y : dy + n.y - p.y; spot(p); } }
  function popups(rd) {
    for (const p of pops) { if (p.t >= LIFE) { if (p.t < 9) { p.t = 9; p.el.style.opacity = 0; } continue; } p.t += rd; toScreen(p.pos, ctx.camera, L.W, L.H, ps); if (!ps.behind && ps.dist > 9) spot(p);
      const q = p.t, s = q < .09 ? lerp(2.1, .94, q / .09) : q < .15 ? .94 : q < .24 ? lerp(.94, 1, (q - .15) / .09) : 1, e = clamp((q - LIFE + .2) / .2, 0, 1), o = Math.min(1, q / .04) * (1 - e); p.el.style.transform = `translate(${(p.x - e * e * 30 * L.u).toFixed(1)}px,${(p.y - 16 * L.u * q).toFixed(1)}px) scale(${s.toFixed(3)})`; p.el.style.opacity = o.toFixed(2); }
  }

  /* ---------- captions: the plain words small, the *starred* words as wide as the screen allows ---------- */
  const cap = $('.h-cap'); let capT = 0, capPri = 0, capAll = 1, capSaid = '', capHeld = null, loud = false; const hush = () => { capT = 0; cap.classList.add('out'); root.style.setProperty('--up', '0px'); };
  function caption(text, pri = 1) {
    if (loud) { if (!capHeld || pri >= capHeld[1]) capHeld = [text, pri]; return; } if (capT > .5 && pri < capPri) return; const parts = []; capSaid = text;
    text.split('*').forEach((t, i) => { const k = i % 2 === 1, prev = parts[parts.length - 1]; if (!t.trim()) return; const lead = !k && prev ? /^([.,!?;:\u2026]+)(.*)$/s.exec(t) : null; if (lead) { prev.t += lead[1]; t = lead[2]; if (!t.trim()) return; } parts.push({ t: t.trim(), k }); });
    const base = L.desk ? 41 : 25, room = L.desk ? .68 * L.W / L.u : L.side ? (L.W - L.sl - L.sr) / L.u - 386 : root.classList.contains('ready') ? 240 : 362, most = L.desk ? 2 : 2.15, size = clamp(1 - Math.max(0, text.length - 62) / 260, .72, 1); let d = 0, n = 0;
    const line = (ps, k, s) => `<span class="ln${k ? ' k' : ''}" style="font-size:${s.toFixed(2)}em">${ps.map((p) => p.t.split(/\s+/).map((w) => { const h = `<span class="w${p.k ? ' g' : ''}" style="animation-delay:${d.toFixed(2)}s">${esc(hand(w))}</span> `; d += p.k ? .085 : .05; n++; return h; }).join('')).join('')}</span>`;
    // two sides and one big phrase stack; anything busier stays one even paragraph
    cap.innerHTML = parts.length > 3 ? line(parts, false, size) : parts.map((p) => { if (p.k) d += .06; return line([p], p.k, size * (p.k ? clamp(room * .96 / (wide(p.t) * base * size), 1.15, most) : 1)); }).join('');
    cap.classList.remove('out'); capPri = pri; capT = capAll = d + 1.05 + n * .19; if (L.desk) root.style.setProperty('--up', `-${Math.round(cap.offsetHeight + 24 * L.u)}px`); else hangUp();
  }
  const radio = $('.h-radio'), faces = { mrs: $$('.h-face .mrs'), elf: $$('.h-face .elf') }, whoEl = $('.h-who span'), sayEl = $('.h-say'), bars = $$('.h-wave i'); let held = null, heldT = 0, medT = 0, radT = 0, talkT = 0, who = 'elf', frame = -1, wave = 0, radPri = 0; const NAMES = { mrs: 'Mrs. Claus', elf: 'Elf on duty' };
  const hangUp = () => { radT = 0; radio.classList.remove('on'); };
  function setFace(i) { if (frame === i) return; frame = i; for (const k in faces) faces[k].forEach((e, j) => e.classList.toggle('v', k === who && j === i)); }
  // on a phone the radio waits for the caption and the medal to leave, and gives up when the moment has passed
  const call = (l) => { if (held && (l.pri ?? 1) < (held.pri ?? 1)) return; held = l; heldT = 2.8; }, busy = () => loud || (!L.desk && (capT > 0 || medT > 0));
  function answer(l) { const pri = l.pri ?? 1; if (radT > .6 && pri < radPri) return; who = l.who === 'mrs' ? 'mrs' : 'elf'; radPri = pri; frame = -1; setFace(1); whoEl.textContent = l.name || NAMES[who]; sayEl.innerHTML = esc(l.text).replace(/\*([^*]+)\*/g, '<b>$1</b>'); const n = l.text.length; talkT = .5 + n * .045; radT = talkT + 1.3; radio.classList.add('on'); }
  function talkers(rd) {
    if (capT > 0 && (capT -= rd) <= 0) hush(); if (medT > 0 && (medT -= rd) <= 0) { loud = false; root.classList.remove('medal'); if (capHeld) { const c = capHeld; capHeld = null; caption(...c); } } if (held) { heldT -= rd; if (!busy()) { answer(held); held = null; } else if (heldT <= 0) held = null; } if (radT <= 0) return; radT -= rd; talkT -= rd; if (radT <= 0) { radio.classList.remove('on'); return; } wave -= rd; if (wave > 0) return; wave = .075;
    if (talkT > 0) { setFace([1, 2, 0, 2, 1, 0][Math.random() * 6 | 0]); for (let i = 0; i < bars.length; i++) bars[i].style.transform = `scaleY(${(.18 + Math.random() * .82 * Math.sin((i + 1) / 10 * Math.PI)).toFixed(2)})`; } else if (frame) { setFace(0); for (const b of bars) b.style.transform = 'scaleY(.12)'; }
  }

  /* ---------- spirit, the two buttons, THE BIG ONE ---------- */
  const cane = $('.h-cane'), stripe = $('.h-cane .fill'), sparks = $$('.h-spark i'); let sp = 0, spDraw = -1, ready = false; const COL = ['#ffc64a', '#e3202b', '#fff3dc', '#6fdc98', '#ffc64a'];
  function burst() { if (calm.matches || !sparks[0].animate) return; sparks.forEach((e, i) => { const a = -Math.PI * (.08 + .84 * (i + Math.random()) / sparks.length), v = (80 + Math.random() * 120) * L.u, x = Math.cos(a) * v, y = Math.sin(a) * v; e.style.background = COL[i % COL.length]; e.animate([{ transform: 'translate(0,0) scale(.4)', opacity: 1 }, { transform: `translate(${x * .8}px,${y}px) rotate(${i * 90}deg)`, opacity: 1, offset: .45, easing: 'ease-in' }, { transform: `translate(${x}px,${y + 150 * L.u}px) rotate(${i * 200}deg)`, opacity: 0 }], { duration: 700 + Math.random() * 400, easing: 'cubic-bezier(.1,.7,.4,1)' }); }); }
  function spirit(rd) {
    const s = clamp(run.spirit || 0, 0, 1); if (Math.abs(s - sp) > .001) sp += (s - sp) * (1 - Math.exp(-10 * rd)); else sp = s; const d = Math.round(sp * 300) / 300; if (d !== spDraw) { spDraw = d; stripe.style.transform = `translateX(${(-101 + d * 101).toFixed(1)}%)`; }
    const r = s >= 1 && run.active && !run.big; if (r !== ready) { ready = r; root.classList.toggle('ready', r); cane.classList.toggle('full', r); if (r) burst(); }
  }
  // the labels under the buttons leave once the thumbs know
  let born = 0; const KNOW = GAME.slug + ':thumbs3'; let used = 0; try { used = +localStorage.getItem(KNOW) || 0; } catch {} const learn = () => { if (++used === 6) { root.classList.add('knows'); try { localStorage.setItem(KNOW, '9'); } catch {} } }; root.classList.toggle('knows', used > 6);
  function press(el, key) {
    let id = null; const up = (e) => { if (e.pointerId !== id) return; id = null; el._held = false; el.classList.remove('down'); };
    el.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); e.stopPropagation(); if (performance.now() - born < 600) return; id = e.pointerId; el._held = true; el.classList.add('down'); try { el.setPointerCapture(id); } catch {} bus.emit('gesture', {}); bus.emit('input', { [key]: true }); if (key !== 'big') learn(); buzz(ctx, key === 'big' ? 40 : 10); });
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  press(gB, 'gift'); press(cB, 'coal'); press(bB, 'big');
  const nudge = (el) => { if (el._held) return; el.classList.add('down'); setTimeout(() => { if (!el._held) el.classList.remove('down'); }, 90); };

  /* ---------- events ---------- */
  const placeEl = $('.h-place'), placeBig = $('.h-place .big'), placeSub = $('.h-place .sub'), placeNo = $('.h-place .no'); let placeT = 0;
  // a name never leaves the screen, also when the phone turns while it stands there. On a phone the short titles in mid-flight wrap in their corner instead (ui.css)
  function fitPlace() { const wave = placeEl.classList.contains('wave'); placeBig.style.fontSize = ''; const w = placeBig.offsetWidth, max = L.desk ? L.W * (wave ? .56 : .7) : placeEl.offsetWidth * (wave ? 1 : .9); if (w > max) placeBig.style.fontSize = (parseFloat(getComputedStyle(placeBig).fontSize) * max / w).toFixed(1) + 'px'; }
  const live = (f) => (p) => { if (on) f(p); };
  bus.on('hit', live((e) => { if (!root.classList.contains('cine') && medT <= 0) pop(e); if (e.verdict === 'cheer' || e.verdict === 'wreck') { ink(e.house, e.verdict === 'cheer' ? 'del' : 'han'); restart(cane, 'bump'); buzz(ctx, 24); } else listT = 0; }));
  bus.on('mover:hit', live((e) => { if (!root.classList.contains('cine') && medT <= 0) pop(e); settle(e.house, e.right ? 1 : 2); restart(cane, 'bump'); buzz(ctx, 24); }));
  bus.on('list:flip', live(({ house }) => { restart(news, 'go'); for (const r of rows) if (r.h === house) { fill(r); restart(r.el, 'flip'); } for (const m of marks) if (m.h === house) { m.el.dataset.n = house.info.naughty ? '1' : '0'; m.cap.textContent = capOf(house); restart(m.el, 'turn'); } }));
  bus.on('say', live((l) => { if (!l?.text) return; if (l.who === 'santa' || !l.who) caption(l.text, l.pri); else call(l); }));
  bus.on('place', live(({ place }) => { root.classList.toggle('pale', !!place?.pale); /* a bright place (heaven.js): the letters bring more of their own shade */
    if (!place) return; placeBig.style.fontSize = ''; placeBig.textContent = hand(place.name || ''); const rules = run.active && !(run.stage > 0); root.classList.toggle('rules', rules); placeEl.classList.remove('wave'); placeNo.textContent = run.active && run.stop ? 'Stop ' + run.stop.join(' of ') : ''; const all = place.naughty?.(); root.dataset.all = all == null ? '' : all ? 'coal' : 'gift'; if (all != null) hold(root.dataset.all); placeSub.textContent = run.active ? (run.stage > 0 ? 'Every house, before sunrise' : all == null ? 'Nice gets gifts. Naughty gets coal.' : all ? 'Everybody gets coal.' : 'Everybody gets gifts.') : [place.sub, place.clock].filter(Boolean).join('  \u00b7  '); fitPlace();
    restart(placeEl, 'go'); root.classList.add('placing'); clearTimeout(placeT); placeT = setTimeout(() => root.classList.remove('placing'), root.classList.contains('rules') ? 2600 : 2300);
  }));
  bus.on('medal', live((m) => { if ((m?.tier || 0) > 1) placeEl.classList.remove('go'); })); // two sets of big letters never at once
  // which hand does what: once with one button for everything, once with two (settings.own), and for keys, thumbs and controllers
  const how = $('.h-place .how'); function teach() {
    const e = easy(), c = caps(), pad = !!ctx.input?.pad?.on, thumbs = coarse.matches && !pad; root.classList.toggle('easy', e); gB.setAttribute('aria-label', e ? 'Throw' : 'Gift'); $('.h-btn.gift .l').textContent = e ? 'Throw' : 'Gift'; $('.h-btn.gift .key').textContent = e && !pad ? 'Click' : c.gift;
    for (const [q, k] of [['.h-btn.coal .key', 'coal'], ['.h-big .key', 'big'], ['.h-place .rule span:nth-child(1) b', 'gift'], ['.h-place .rule span:nth-child(2) b', 'coal']]) $(q).textContent = c[k];
    how.innerHTML = e ? '<span class="he">He knows who gets what. </span>' + (thumbs ? '<br class="he">Right thumb aims, left thumb throws.<br>Keep it pressed to slow down.' : pad ? `Stick to aim, <b>${c.gift}</b> to throw.<br>Left trigger to slow down.` : 'Point and <b>click</b>.<br>Hold <b>Space</b> to slow down.') : thumbs ? 'Stick to aim. Keep a button pressed to slow down.' : pad ? 'Stick to aim. Left trigger to slow down.' : 'Point at a house. Hold <b>Space</b> to slow down.';
    for (const m of marks) if (m.h) m.cap.textContent = capOf(m.h);
  } teach(); bus.on('caps', teach); bus.on('own', teach);
  bus.on('wave', live(({ big, sub }) => { root.classList.remove('rules'); placeEl.classList.add('wave'); placeNo.textContent = ''; placeBig.style.fontSize = ''; placeBig.textContent = hand(big); const what = { coal: 'They get coal', gift: 'They get presents' }[sub]; placeSub.textContent = what ? what + (coarse.matches || easy() ? '' : '. Press ' + caps()[sub]) : sub; fitPlace(); restart(placeEl, 'go'); }));
  bus.on('medal', live(({ tier }) => {
    medT = 1.3; root.classList.add('medal'); for (const p of pops) p.t = Math.max(p.t, LIFE - .08); if (tier >= 3 || !L.desk) hangUp();
    if (tier >= 3) { if (capT > capAll * .5) capHeld = [capSaid, capPri]; hush(); loud = true; } // a line that had just begun comes back when the medal is gone
  }));
  bus.on('hero:shot', (e) => root.classList.toggle('cine', !!e?.on && on)); bus.on('big:start', () => { ready = false; root.classList.remove('ready'); cane.classList.remove('full'); });
  bus.on('toss', live(({ kind }) => { if (++throws === 2) root.classList.remove('teach'); if (throws === 10) root.classList.add('deft'); nudge(kind === 'coal' && !easy() ? cB : gB); }));
  bus.on('run:start', () => { shown = lastScore = 0; punch = 0; put(num, '0'); tPrev = -1; sp = 0; born = performance.now(); held = capHeld = null; medT = 0; loud = false; hush(); hangUp(); root.classList.remove('cine', 'ready', 'medal'); ready = false; for (const r of rows) { r.st = 0; r.h = null; r.hold = 0; r.el.style.opacity = 0; } for (const p of pops) { p.t = 9; p.el.style.opacity = 0; } for (const m of marks) { m.h = null; m.o = 0; m.end = 0; m.dead = 9; m.el.className = 'h-mark'; m.el.style.opacity = 0; } blkT = 0; blk = -1; });

  function relayout() { dirty = false; L = fit(root, ctx); rowH = (L.desk ? 55 : 30) * L.u; row0 = L.desk ? 0 : 26 * L.u; for (const r of rows) if (r.st && r.h) fill(r); if (placeEl.classList.contains('go')) fitPlace(); stickPlace(); }
  relayout();
  // A browser builds a small program for every new kind of drawing (a stroke, a soft shadow, a clipped picture) the first time it appears: up to a quarter of a
  // second of standing still in the middle of a flight. So everything appears once, all together and almost invisible, while the loading screen is still up.
  async function rehearse(frames = 5) {
    const next = () => new Promise((r) => { const t = setTimeout(r, 120); requestAnimationFrame(() => { clearTimeout(t); r(); }); });
    const was = root.className, undo = [], css = (e, v) => { const o = e.style.cssText; e.style.cssText += ';' + v; undo.push(() => { e.style.cssText = o; }); }, say = (e, t) => { const o = e.innerHTML; e.innerHTML = t; undo.push(() => { e.innerHTML = o; }); };
    try {
      root.classList.add('on', 'rehearse', 'ready'); caption('Ho *ho* ho.'); css(radio, 'opacity:1;transition:none'); marks.forEach((m, i) => { m.el.dataset.n = i & 1; css(m.el, 'opacity:1;transform:translate(' + (30 + i * 15) + 'vw,40vh)'); say(m.cap, 'Space'); }); css(placeEl, 'opacity:1'); css(news, 'opacity:1');
      for (const e of [...faces.mrs, ...faces.elf]) css(e, 'opacity:1;visibility:visible;display:block'); radio.classList.add('on'); undo.push(() => radio.classList.remove('on'));
      for (const e of [placeBig, placeSub, whoEl]) say(e, 'Hello'); say(sayEl, 'Hello <b>hello</b>'); pops.forEach((p, i) => { css(p.el, 'opacity:1;transform:translate(' + (20 + i * 9) + 'vw,50vh)'); p.el.querySelectorAll('span').forEach((s) => say(s, '100')); });
      rows.forEach((r, i) => { css(r.el, 'opacity:1;transform:translateY(' + i * 24 + 'px)'); say(r.n, 'Hello'); const c = r.el.className, v = r.el.dataset.v; r.el.className = c + (i % 2 ? ' lock' : ' done'); r.el.dataset.v = i % 4 ? 'del' : 'han'; undo.push(() => { r.el.className = c; if (v) r.el.dataset.v = v; else delete r.el.dataset.v; }); });
      for (const e of [gB, cB, bB]) { e.classList.add('down'); undo.push(() => e.classList.remove('down')); } for (const e of sparks) css(e, 'opacity:1;background:#ffc64a');
      for (let i = 0; i < frames; i++) { await next(); if (i === 2) for (const r of rows) css(r.pen, 'opacity:1;stroke-dasharray:none;stroke-dashoffset:0'); } const pair = async () => { await next(); if (frames > 3) await next(); }; root.classList.add('cine'); await pair(); // the pen comes later: painting on top of a finished sheet is a kind of its own
      css(root, 'opacity:1;transform:scale(.02);transform-origin:0 100%'); await pair(); root.classList.remove('cine'); await pair(); // and once at full strength, as a dot in the corner: putting the layers together has its own first time
    } finally { undo.reverse().forEach((f) => f()); hush(); cap.textContent = ''; root.className = was; dirty = true; }
  }
  return {
    root, rehearse, show(b) { on = !!b; root.classList.toggle('on', on); document.documentElement.classList.toggle('aiming', on); if (!on) for (const m of marks) { m.h = null; m.o = 0; m.el.style.opacity = 0; } if (on) { relayout(); snd.sync(); } else { root.classList.remove('cine', 'ready', 'placing'); ready = false; hush(); hangUp(); } },
    update(dt) { if (dirty) relayout(); if (!on) return; const rd = Math.min(.05, ctx.realDt || dt || 0); T += rd; score(rd); clockUpdate(rd); blockUpdate(rd); list(rd); markers(rd); aimUpdate(rd); popups(rd); talkers(rd); spirit(rd); stickUpdate(); signs.update(rd, L); },
  };
}
