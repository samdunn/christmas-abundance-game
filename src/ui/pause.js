// PAUSED: Escape, P, the button beside the clock, or leaving the window. A freeze-frame: the world, the letters, captions and medals stay exactly as they were,
// undimmed, so people can take a picture of it. Only a strip with the name and three buttons lies where GIFT and COAL were; settings open from there.
// createPause(ctx, { onResume, onRestart, onPlaces, onQuit }) -> { show(), hide() }. Painted like the title: brush letters and one dab of red, no boxes. Styles in ui.css.
import { GAME } from '../core/name.js';
import { fit, hand } from './hud.js';
import { dab } from './title.js';

const SUB = ['The sun is waiting. It looks nervous.', 'Santa has never done this before.', 'The reindeer are still going. Mentally.', 'Everyone on the list is relieved.', 'A moment of silence. The last one.'];
export function createPause(ctx, { onResume, onRestart, onPlaces, onQuit } = {}) {
  const host = document.getElementById('ui') || document.body, el = document.createElement('div'); el.className = 'pz'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Paused'); el.tabIndex = -1; let on = false, n = Math.random() * SUB.length | 0;
  const SET = [
    ['Sound', [['On', () => !muted(), () => ctx.audio?.mute?.(false)], ['Off', () => muted(), () => ctx.audio?.mute?.(true)]]],
    ['Glitter', [['All of it', () => ctx.settings.glitter === 1, () => ctx.settings.set('glitter', 1)], ['Less', () => ctx.settings.glitter < 1, () => ctx.settings.set('glitter', .4)]]],
    ['Speed', [['Santa', () => ctx.settings.pace === 1, () => ctx.settings.set('pace', 1)], ['Calmer', () => ctx.settings.pace < 1, () => ctx.settings.set('pace', .78)]]],
    ['Gift or coal', [['Automatic', () => !ctx.settings.own, () => own(0)], ['I pick', () => !!ctx.settings.own, () => own(1)]]],
  ]; const own = (v) => { ctx.settings.set('own', v); ctx.bus.emit('own'); }, muted = () => !!(ctx.audio?.muted ?? ctx.audio?.state?.muted);
  const at = (p) => new URL('../../' + p, import.meta.url).href;
  el.innerHTML = `<div class="pz-bar"><div class="pz-name"><img src="${at(GAME.lettering)}" alt="${GAME.name}"><span>samdunn.org/santa</span></div><div class="pz-btns"><button type="button" class="pz-go" data-go>${dab(11)}<span>${hand('Carry on')}</span></button><button type="button" class="pz-b" data-a="save">Save picture</button><button type="button" class="pz-b" data-a="menu">Settings</button><button type="button" class="pz-b pz-all" data-a="places">All neighborhoods</button></div></div><div class="pz-in"><div class="pz-t">${hand('Paused')}</div><p class="pz-s"></p>
<button type="button" class="pz-go" data-go>${dab(11)}<span>${hand('Carry on')}</span></button>
<div class="pz-set">${SET.map(([name, opts], i) => `<div class="pz-row" role="group" aria-label="${name}"><span class="n">${name}</span>${opts.map(([t], j) => `<button type="button" class="pz-o" data-i="${i}" data-j="${j}">${t}</button>`).join('')}</div>`).join('')}</div>
<div class="pz-how k"><span><b data-k="gift">D</b><i class="g">Gift</i></span><span class="two"><b data-k="coal">F</b>Coal</span><span><b data-k="big">E</b>The big one</span><span><b data-k="aim">Mouse</b>Aim</span><span><b data-k="slow">Space</b>Slow down</span><span><b data-k="menu">Esc</b>Pause</span></div>
<div class="pz-how f"><span></span></div>
<div class="pz-links"><button type="button" data-a="again">Start over</button><button type="button" data-a="places">All neighborhoods</button><button type="button" data-a="quit">Title</button></div></div>`;
  host.appendChild(el); const $$ = (s) => [...el.querySelectorAll(s)], opts = $$('.pz-o'), saveB = el.querySelector('[data-a=save]'), isGo = (b) => !!b && 'go' in b.dataset; let still = [], snap = null;
  const sync = () => opts.forEach((b) => { const v = SET[b.dataset.i][1][b.dataset.j][1](); b.classList.toggle('v', v); b.setAttribute('aria-pressed', v); });
  const label = (t) => { saveB.textContent = t; };
  async function save() {
    label('One moment'); let r = 'failed'; try { snap ||= (await import('./snap.js')).createSnap(ctx); r = await snap.save(); } catch (e) { console.error('snap', e); }
    if (r === 'failed' && snap?.closed) return label('Save picture'); // he only closed the share sheet again: nothing went wrong
    label({ shared: 'Shared', copied: 'Copied', saved: 'Saved' }[r] || 'Screenshot works too'); setTimeout(() => label('Save picture'), r === 'failed' ? 4200 : 2200);
  }
  const act = { again: onRestart, places: onPlaces, quit: onQuit, save, menu: () => { el.classList.add('menu'); el.focus({ preventScroll: true }); } };
  // letters in mid-air stop in mid-air
  const freeze = (b) => { document.documentElement.classList.toggle('frozen', b); if (b) { still = (document.getAnimations?.() || []).filter((a) => a.playState === 'running' && !el.contains(a.effect?.target)); for (const a of still) try { a.pause(); } catch { /* gone */ } } else { for (const a of still) try { a.play(); } catch { /* gone */ } still = []; } };
  for (const e of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'contextmenu']) el.addEventListener(e, (x) => { x.stopPropagation(); if (e === 'contextmenu') x.preventDefault(); }, { passive: false });
  el.addEventListener('click', (e) => { e.stopPropagation(); if (!on) return; const b = e.target.closest('button'); if (!b) return; if (isGo(b)) return onResume?.(); if (b.dataset.a) return act[b.dataset.a]?.(); SET[b.dataset.i][1][b.dataset.j][2](); sync(); });
  // Space and Enter carry on, unless a button was reached with the Tab key
  ctx.bus.on('key', ({ code }) => { if (!on || performance.now() - shownAt < 250) return; if (code !== 'Space' && code !== 'Enter' && code !== 'NumpadEnter') return; const a = document.activeElement; if (a && !isGo(a) && el.contains(a) && a.matches('button:focus-visible')) return; onResume?.(); });
  let caps = ctx.input?.pad?.caps || null; const tell = () => {
    const e = !ctx.settings.own; el.classList.toggle('easy', e); if (caps) for (const b of $$('[data-k]')) b.textContent = caps[b.dataset.k] || b.textContent; if (e && !ctx.input?.pad?.on) el.querySelector('[data-k=gift]').textContent = 'Click'; el.querySelector('.pz-how .g').textContent = e ? 'Throw' : 'Gift';
    el.querySelector('.pz-how.f span').textContent = e ? 'Right thumb aims, left thumb throws. Santa knows who gets coal. Keep the button pressed to slow down.' : 'Right thumb aims. Gifts for the nice ones, coal for the naughty ones. Keep a button pressed to slow down.';
  }; tell(); ctx.bus.on('caps', (c) => { caps = c; tell(); }); ctx.bus.on('own', tell);
  addEventListener('resize', () => { if (on) fit(el, ctx); }); let shownAt = 0;
  return {
    el, show() { on = true; shownAt = performance.now(); fit(el, ctx); el.querySelector('.pz-s').textContent = SUB[n++ % SUB.length]; sync(); freeze(true); el.classList.remove('menu'); el.classList.add('on'); el.focus({ preventScroll: true }); },
    hide() { on = false; freeze(false); el.classList.remove('on', 'menu'); if (el.contains(document.activeElement)) document.activeElement.blur(); },
  };
}
