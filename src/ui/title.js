// The title: the painted logo in the night sky, one big button, air around both. The first tap anywhere starts the run, from the first moment.
// createTitle(ctx, { onStart }) -> { show(), hide(), update(dt) }     The name and the logo only ever come from core/name.js; the painting of the logo is logo.js.
import { GAME } from '../core/name.js';
import { fit, soundButton, comma, hand } from './hud.js';

const GLOBE = '<svg viewBox="0 0 27 31"><circle cx="13.500" cy="12.500" r="12.500" fill="#fff3dc"/><circle cx="13.500" cy="12.500" r="10.600" fill="#223a86"/><path d="M3.700 16.500c3-2.600 6.600-2 9.800-1.600s6.600.200 9.900 1.200A10.600 10.600 0 0 1 3.700 16.500z" fill="#fff3dc"/><path d="M8 15.200V11l4-3.600 4 3.600v4.200z" fill="#e3202b"/><path d="M10.600 15.200v-3h2.800v3z" fill="#ffc64a"/><g fill="#fff3dc"><circle cx="7" cy="8" r=".9"/><circle cx="17" cy="5.500" r=".9"/><circle cx="19.500" cy="10" r=".9"/><circle cx="12.500" cy="4.500" r=".8"/></g><path d="M4.500 23.500h18l2.200 5.800c-7 1.800-15.400 1.800-22.400 0z" fill="#e3202b"/></svg>';

// one dab of red paint: loaded brush on the left, bristles letting go on the right
export function dab(seed = 7) {
  let a = seed; const r = () => ((a = (a * 16807) % 2147483647) / 2147483647), W = 300, H = 100, p = [], N = 12;
  for (let i = 0; i <= N; i++) { const t = i / N; p.push([W * (.025 + .9 * t), H * (.085 - .035 * Math.sin(t * 3.1) + (r() - .5) * .02 + t * .012)]); }
  const S = 6; for (let i = 0; i < S; i++) { const h = .78 / S, y0 = .11 + h * i, L = .95 + r() * .05 + (i === 2 || i === 3 ? .02 : 0); p.push([W * L, H * (y0 + h * .22)], [W * (L + .004), H * (y0 + h * .6)]); if (i < S - 1) p.push([W * (.915 + r() * .025), H * (y0 + h * .96)]); }
  for (let i = N; i >= 0; i--) { const t = i / N; p.push([W * (.02 + .9 * t), H * (.915 + .03 * Math.sin(t * 2.7 + .8) + (r() - .5) * .02)]); } p.push([W * .004, H * .74], [W * .011, H * .5], [W * .002, H * .27]);
  const m = (u, v) => [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2], f = (q) => q[0].toFixed(1) + ' ' + q[1].toFixed(1); let d = 'M' + f(m(p[p.length - 1], p[0])); p.forEach((q, i) => { d += 'Q' + f(q) + ' ' + f(m(q, p[(i + 1) % p.length])); }); d += 'Z';
  for (const [x, y, w, h] of [[.80, .245, .125, .011], [.845, .43, .095, .010], [.77, .69, .155, .012], [.86, .60, .07, .008]]) d += `M${f([W * x, H * y])}Q${f([W * (x + w * .6), H * (y - h)])} ${f([W * (x + w), H * (y + .004)])}Q${f([W * (x + w * .5), H * (y + h)])} ${f([W * x, H * y])}Z`;
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path fill-rule="evenodd" d="${d}"/></svg>`;
}

export function createTitle(ctx, { onStart } = {}) {
  const host = document.getElementById('ui') || document.body, calm = matchMedia('(prefers-reduced-motion: reduce)');
  const el = document.createElement('div'); el.className = 'tt';
  el.innerHTML = `<div class="tt-shade"></div><div class="tt-head"><div class="tt-logo"></div><div class="tt-tag">${GAME.tag.split(/(?<=\.) /).map((q) => '<span>' + q + '</span>').join(' ')}</div></div>
<div class="tt-foot"><button type="button" class="tt-start" aria-label="Deliver"><span class="in">${dab()}<span class="t">${hand('Deliver')}</span></span></button><button type="button" class="tt-pick">${dab(23)}<span class="in">${GLOBE}<span>Pick a neighborhood</span></span></button><button type="button" class="tt-sl"><img alt="" draggable="false"><span></span></button><div class="tt-best"></div></div>`;
  const snd = soundButton(ctx, 'tt-snd'); el.appendChild(snd); host.appendChild(el);
  const $ = (s) => el.querySelector(s), box = $('.tt-logo'), pick = $('.tt-pick'), sl = $('.tt-sl'), best = $('.tt-best'); let vis = false, waiting = false, waited = 0, dirty = false, timer = 0;
  // the logo that paints itself when logo.js is there, the plain drawing when it is not. The buttons never wait for either
  let logo = null, asked = false, seen = false;
  import('./logo.js').then((m) => { logo = m.createLogo(box, { onImpact: () => { if (vis) ctx.chase?.shake?.(.35); } }); }).catch(() => { logo = null; box.innerHTML = `<img src="${new URL('../../' + GAME.logo, import.meta.url).href}" alt="${GAME.name}" draggable="false">`; }).then(() => { asked = true; });
  addEventListener('resize', () => { dirty = true; });

  const go = () => { if (!vis) return; vis = false; logo?.settle?.(); ctx.bus.emit('gesture', {}); el.classList.add('bye'); onStart?.(); };
  el.addEventListener('click', (e) => { e.preventDefault(); go(); }); el.addEventListener('contextmenu', (e) => e.preventDefault());
  pick.addEventListener('click', (e) => { e.stopPropagation(); if (!vis) return; ctx.bus.emit('gesture', {}); ctx.audio?.unlock?.(); ctx.openBriefing?.('title'); });
  const sleighs = () => { const g = ctx.garage, yes = g?.any && ctx.openGarage; sl.style.display = yes ? '' : 'none'; if (!yes) return; const k = g.sleigh.count > 1 ? 'sleigh' : 'santa'; sl.dataset.kind = k; sl.lastChild.textContent = g.santa.count > 1 ? k === 'santa' ? 'Pick a Santa' : 'Sleigh and Santa' : 'Pick a sleigh'; sl.firstChild.src = new URL(`../../assets/${k}s/${g[k].now}.webp`, import.meta.url).href; };   // only once there is something to pick
  sl.addEventListener('click', (e) => { e.stopPropagation(); if (!vis) return; ctx.bus.emit('gesture', {}); ctx.audio?.unlock?.(); ctx.openGarage?.({ kind: sl.dataset.kind }).then(sleighs); });
  ctx.bus.on('key', ({ code }) => { if (vis && (code === 'Space' || code === 'Enter')) go(); });
  function play() { waiting = false; el.classList.add('go'); if (logo) { if (seen || calm.matches) logo.settle?.(); else logo.play?.(window.__shown ? 960 : 0); } seen = true; }
  return {
    el, show() { vis = true; dirty = false; fit(el, ctx); snd.sync(); pick.style.display = ctx.openBriefing ? '' : 'none'; sleighs(); const b = ctx.run?.best || 0; best.textContent = b > 0 ? 'Best ' + comma(b) : ''; clearTimeout(timer); el.classList.remove('go', 'bye'); el.classList.add('on'); waiting = true; waited = 0; },
    hide() { vis = false; waiting = false; el.classList.add('bye'); el.classList.remove('on'); clearTimeout(timer); timer = setTimeout(() => { if (!vis) { el.classList.remove('go', 'bye'); logo?.hide?.(); } }, 400); },
    // the painting starts when the loading screen has cleared
    update(dt) { if (dirty) { dirty = false; fit(el, ctx); } if (!waiting) return; waited += ctx.realDt || dt || .016; const L = document.getElementById('load'); if ((!L || L.classList.contains('go')) && (asked || waited > 1.5)) play(); },
  };
}
