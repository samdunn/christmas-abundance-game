// Pick a sleigh, pick a Santa: one big picture on a patch of snow, the small ones below, one red button. The same screen hands over what was just won.
// createGarageScreen(ctx) -> { open({ kind: 'sleigh' | 'santa', at, prize }) -> promise, close(), visible }. Styles in garage.css.
// Pictures: assets/sleighs/<id>.webp (tools/sleigh-pictures.mjs), assets/santas/<id>.webp (tools/santa-picture.mjs).
import { fit, hand } from './hud.js';
import { dab } from './title.js';

const pic = (id, kind = K.kind) => new URL(`../../assets/${kind}s/${id}.webp`, import.meta.url).href, line = (s) => s.replace(/\*(.+?)\*/g, '<b>$1</b>');
const SAY = {
  sleigh: { pick: 'Pick a sleigh', fresh: 'New sleigh', got: 'You earned it. The elves are not sure how.', all: 'All of them are yours. Mrs. Claus wants the driveway back.', some: 'All the same speed. Santa disagrees.', use: 'Fly this one', on: 'Flying it', go: 'Fly it', wait: 'Hitching', keep: 'Keep the old one', prev: 'Previous sleigh', next: 'Next sleigh' },
  santa: { pick: 'Pick a Santa', fresh: 'New Santa', got: 'You earned him. He changed for this.', all: 'All of them are yours. Mrs. Claus has a favorite.', some: 'The same cheer. Different laundry.', use: 'Send him', on: 'He is on it', go: 'Send him', wait: 'Changing', keep: 'Keep the old one', prev: 'Previous Santa', next: 'Next Santa' },
};
const ARROW = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d < 0 ? 'M15.5 3.5 7 12l8.5 8.5' : 'M8.5 3.5 17 12l-8.5 8.5'}"/></svg>`;

let K = null; // the shelf on the screen
export function createGarageScreen(ctx) {
  if (!document.querySelector('link[data-garage]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.dataset.garage = 1; l.href = new URL('./garage.css', import.meta.url).href; document.head.appendChild(l); }
  const G = ctx.garage, both = G.sleigh.open && G.santa.open; K = G.sleigh; const el = document.createElement('div'); el.className = 'gr'; el.setAttribute('role', 'dialog'); el.tabIndex = -1; let on = false, i = 0, list = [], prize = false, busy = false, done = null, shownAt = 0;
  el.innerHTML = `<div class="gr-head"><div class="gr-t"></div><div class="gr-tabs" role="tablist"><button type="button" role="tab" data-tab="sleigh">${hand('Sleighs')}</button><button type="button" role="tab" data-tab="santa">${hand('Santas')}</button></div><p class="gr-n"></p></div>
<div class="gr-stage"><div class="gr-box"><svg class="gr-snow" viewBox="0 0 400 110" preserveAspectRatio="none" aria-hidden="true"><path fill="#8fa3e2" d="M6 74C30 48 70 52 104 36c38-18 74-14 112-10 40-8 82 0 108 20 26 4 58 10 72 32 6 14-26 22-70 24-78 6-170 8-250 2C36 102-2 92 6 74Z"/><path fill="#cfdbfb" d="M22 66c22-16 56-14 88-28 34-14 66-10 104-6 36-8 74 0 100 18 24 2 50 8 64 22-18 8-52 6-86 10-64 8-150 8-206 2-28-2-58-4-64-18Z"/></svg><img class="gr-pic" alt="" draggable="false"></div></div>
<div class="gr-text"><h2></h2><p class="gr-line"></p></div>
<div class="gr-row"><button type="button" class="gr-ar" data-d="-1">${ARROW(-1)}</button><div class="gr-all"></div><button type="button" class="gr-ar" data-d="1">${ARROW(1)}</button></div>
<div class="gr-foot"><button type="button" class="gr-go">${dab(11)}<span></span></button><button type="button" class="gr-back"></button></div>`;
  (document.getElementById('ui') || document.body).appendChild(el); const $ = (s) => el.querySelector(s), img = $('.gr-pic'), all = $('.gr-all'), go = $('.gr-go'), goT = $('.gr-go span'); const emit = (name) => ctx.bus.emit('ui', { name });
  const cur = () => list[i];
  function draw(d = 0) {
    const s = cur(), fly = K.now === s.id, T = SAY[K.kind]; img.src = pic(s.id); img.classList.toggle('dark', !s.won); img.alt = s.won ? s.name : 'Still locked'; img.classList.remove('l', 'r', 'slam'); void img.offsetWidth; if (d) img.classList.add(d < 0 ? 'l' : 'r'); else if (prize) img.classList.add('slam');
    $('h2').textContent = hand(s.name); $('.gr-line').innerHTML = s.won ? line(s.says) : K.kind === 'santa' ? s.how + '.' : `${s.how} ${s.id === 'northpole' ? 'around the world' : 'in ' + place(s.id)}.`;
    goT.textContent = hand(!s.won ? 'Go get ' + (K.kind === 'santa' ? 'him' : 'it') : prize ? T.go : fly ? T.on : T.use); go.classList.toggle('same', fly && !prize);
    [...all.children].forEach((b, k) => { b.classList.toggle('on', k === i); b.setAttribute('aria-current', k === i); });
  }
  const place = (id) => ({ newyork: 'New York', santorini: 'Santorini' })[id] || id[0].toUpperCase() + id.slice(1);
  function step(d, to = i + d) { if (prize || !list.length) return; i = (to + list.length) % list.length; draw(d || 1); emit('pin'); }
  async function choose() {
    if (busy || performance.now() - shownAt < 350) return; const s = cur(); if (!s.won) { close(); ctx.openBriefing?.(s.id); return; } if (K.now === s.id) return close();
    busy = true; el.classList.add('busy'); goT.textContent = hand(SAY[K.kind].wait); emit('stamp'); let ok = false; try { ok = await K.use(s.id); } catch (e) { console.error('garage', e); } busy = false; el.classList.remove('busy'); if (ok) close(); else { goT.textContent = hand('Try again'); }
  }
  function shelf(kind, at) {
    K = both ? G[kind] || G.sleigh : G.sleigh.open ? G.sleigh : G.santa; const T = SAY[K.kind], n = K.count; list = K.all; i = Math.max(0, list.findIndex((s) => s.id === (at || K.now))); el.dataset.kind = K.kind; el.classList.toggle('one', !both); const top = prize ? T.fresh : both ? 'Pick a sleigh and a Santa' : T.pick; el.setAttribute('aria-label', top); $('.gr-t').textContent = prize || !both ? hand(top) : '';
    for (const b of el.querySelectorAll('[data-tab]')) { const me = b.dataset.tab === K.kind; b.classList.toggle('on', me); b.setAttribute('aria-selected', me); } for (const b of el.querySelectorAll('[data-d]')) b.setAttribute('aria-label', b.dataset.d < 0 ? T.prev : T.next);
    $('.gr-n').textContent = prize ? T.got : n === list.length ? T.all : `${n} of ${list.length}. ${T.some}`; $('.gr-back').textContent = prize ? T.keep : 'Back';
    all.innerHTML = list.map((s, k) => `<button type="button" data-k="${k}" class="${s.won ? '' : 'dark'}" aria-label="${s.won ? s.name : 'Locked: ' + s.how}"><img src="${pic(s.id)}" alt="" draggable="false" loading="lazy"></button>`).join(''); draw();
  }
  const other = () => { if (prize || busy || !both) return; shelf(K.kind === 'santa' ? 'sleigh' : 'santa'); emit('pin'); };
  function open({ kind = 'sleigh', at, prize: won } = {}) {
    prize = !!won; on = true; shownAt = performance.now(); fit(el, ctx); el.classList.toggle('prize', prize); shelf(kind, won || at); el.classList.add('on');
    if (prize) { emit('stamp'); try { ctx.audio?.sfx?.('partyHorn', { flat: true, delay: .15, gain: .8 }); } catch { /* silent */ } } try { el.focus({ preventScroll: true }); } catch { /* old browser */ } return new Promise((r) => { done = r; });
  }
  function close() { if (!on) return; on = false; el.classList.remove('on'); if (el.contains(document.activeElement)) document.activeElement.blur(); const d = done; done = null; d?.(); }

  for (const e of ['pointerdown', 'pointerup', 'touchstart', 'touchend']) el.addEventListener(e, (x) => x.stopPropagation(), { passive: true }); el.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); });
  el.addEventListener('click', (e) => { e.stopPropagation(); ctx.bus.emit('gesture', {}); const b = e.target.closest('button'); if (!b || !on) return; if (b === go) return choose(); if (b.classList.contains('gr-back')) return close(); if (b.dataset.tab) return b.dataset.tab === K.kind ? undefined : other(); if (b.dataset.d) return step(+b.dataset.d); if (b.dataset.k) step(+b.dataset.k < i ? -1 : 1, +b.dataset.k); });
  addEventListener('keydown', (e) => { if (!on || e.code === 'Tab') return; e.stopPropagation(); const b = document.activeElement; if ((e.code === 'Enter' || e.code === 'Space') && b?.matches?.('.gr button:focus-visible')) return; e.preventDefault(); if (e.repeat) return; if (e.code === 'ArrowLeft') step(-1); else if (e.code === 'ArrowRight') step(1); else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') other(); else if (e.code === 'Escape') close(); else if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') choose(); }, true);
  let x0 = null; const stage = $('.gr-stage'); stage.addEventListener('pointerdown', (e) => { x0 = e.clientX; }); addEventListener('pointerup', (e) => { if (x0 === null || !on) return; const d = e.clientX - x0; x0 = null; if (Math.abs(d) > 40) step(d < 0 ? 1 : -1); }, true); addEventListener('pointercancel', () => { x0 = null; }, true);
  addEventListener('resize', () => { if (on) fit(el, ctx); });
  return { el, open, close, get visible() { return on; } };
}
