// Two street signs over a fork: what is on each street and what it is good for. The one he leans to grows, the other one steps back.
// createForkSigns(ctx, root, art) -> { update(rd, L), hide() }   root = the HUD, art(name) = <img> of one of its pictures, L = its layout {W, H, u, desk, side}
import * as THREE from 'three';
import { toScreen } from '../core/bend.js';
import { dab } from './title.js';
import { SPREAD } from '../game/fork.js';

const ARROW = '<svg class="fk-a" viewBox="0 0 60 44"><path d="M57 16.500L30 17.800 32.500 3 3 22.500 33 41.500 30 28.300 57.500 28z"/></svg>';

export function createForkSigns(ctx, root, art, hand) {
  const el = document.createElement('div'); el.className = 'fk'; const sign = (s, n) => `<div class="fk-s ${s}"><div class="in">${dab(n)}<div class="fk-c"><div class="fk-n"></div><div class="fk-i"></div><div class="fk-w"></div></div>${ARROW}</div></div>`;
  el.innerHTML = sign('l', 31) + sign('r', 57) + '<div class="fk-h"></div>'; root.appendChild(el);
  const signs = [...el.querySelectorAll('.fk-s')].map((e, i) => ({ e, side: i ? 1 : -1, n: e.querySelector('.fk-n'), i: e.querySelector('.fk-i'), w: e.querySelector('.fk-w'), x: 0, y: 0 })), hint = el.querySelector('.fk-h'), v = new THREE.Vector3(), sc = {};
  let F = null, on = false, fresh = false, seen = 0, wide = 0;
  const pick = (p) => { for (const s of signs) { s.e.classList.toggle('on', s.side === p); s.e.classList.toggle('off', !!p && s.side !== p); } };
  ctx.bus.on('fork', (f) => {
    F = f; on = fresh = true; el.classList.remove('go'); el.classList.add('show'); pick(0);
    signs.forEach((s, i) => { const K = f.opts[i]; s.e.dataset.k = K.id; s.n.innerHTML = K.name.split(' ').map((w) => `<span>${hand(w)}</span>`).join(' '); s.i.innerHTML = [...K.row].map((c) => art(c === 'c' ? 'icon-coal' : 'icon-gift')).join(''); s.w.innerHTML = `<b>${K.say}</b><span>${K.more}</span>`; });
    const pad = ctx.input?.pad?.on, touch = ctx.input?.mode === 'touch'; hint.innerHTML = seen++ > 2 ? '' : touch || pad ? 'Lean to a street' : '<i>\u2190</i>Pick a street<i>\u2192</i>'; root.classList.toggle('fk-tip', !!hint.innerHTML);
  });
  ctx.bus.on('fork:pick', (f) => { if (on) pick(f.pick); });
  ctx.bus.on('fork:go', (f) => { if (!on) return; pick(f.side); el.classList.add('go'); root.classList.remove('fk-tip'); setTimeout(() => { if (F === f) hide(); }, 420); });
  function hide() { on = false; F = null; el.classList.remove('show', 'go'); root.classList.remove('fk-tip'); }
  ctx.bus.on('run:start', hide);
  function update(rd, L) {
    if (!on || !F) return; if (!ctx.run.active || !ctx.route.fork) return hide(); if (wide !== L.W) { wide = L.W; fresh = true; } const k = fresh ? 1 : 1 - Math.exp(-14 * rd); fresh = false; const half = (L.desk ? 128 : 84) * L.u, gap = (L.desk ? 118 : 0) * L.u; /* the middle belongs to the sleigh and the next marker */
    // a phone has no room beside the middle: the signs hang at the edges, below the list and the combo, and leave the ring and the next house free. On its side: left and right of the clock
    if (!L.desk) {
      const u = L.u, half = (L.side ? 52 : 61) * 1.1 * u, x = L.side ? Math.min(L.W / 2 - 108 * u, Math.max(L.W / 2 - 150 * u, L.sl + 190 * u + half)) : L.sl + 8 * u + half, y = L.side ? L.st + 99 * u : Math.max(L.st + 190 * u, (ctx.combo?.foot?.() || 0) + 3 * u) + 84 * u;
      for (const s of signs) { const X = s.side < 0 ? x : L.W - x; s.x += (X - s.x) * k; s.y += (y - s.y) * k; s.e.style.transform = `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px)`; } return;
    }
    for (const s of signs) {
      toScreen(v.set(s.side * SPREAD, 8, F.z - 34), ctx.camera, L.W, L.H, sc); if (sc.behind) continue; const m = L.W / 2, X = m + s.side * THREE.MathUtils.clamp(s.side * (sc.x - m), half + gap + 8 * L.u, Math.max(half + 8 * L.u, m - half - (L.desk ? 250 : 8) * L.u)), Y = THREE.MathUtils.clamp(sc.y - (L.desk ? 60 : 40) * L.u, L.H * (L.side ? .34 : .37), L.H * (L.desk ? .42 : .47));
      s.x += (X - s.x) * k; s.y += (Y - s.y) * k; s.e.style.transform = `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px)`;
    }
  }
  return { update, hide, el };
}
