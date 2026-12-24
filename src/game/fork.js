// Forks: twice in a run the street splits and the player picks one. Steering is the whole control: lean left or right, by key, stick, mouse or thumb.
// The new street is always built straight ahead, so nothing else in the game has to know about turns. What makes it a turn: the sleigh follows the branch, the whole
// world ahead swings round (CURVE in core/bend.js), and he goes faster until he is out of it.
//   ctx.route.fork = { z, opts: [left, right], side } comes from route.js. bus: 'fork' the signs may appear, 'fork:pick' one is leaned on, 'fork:go' it is decided
import * as THREE from 'three';
import { CURVE } from '../core/bend.js';
const S = THREE.MathUtils.smoothstep, damp = THREE.MathUtils.damp;

// metres left or right of the middle, q metres behind the point where the street splits. The same numbers are in the ground's shader (world/ground.js)
export const SPREAD = 13, LONG = 132;
export const branchOut = (q) => SPREAD * S(q, 0, 34) + .02 * Math.max(0, q - 30) ** 2;      // a branch nobody took runs away to the side
export const branchBack = (q) => SPREAD * S(q, 0, 34) * (1 - S(q, 38, 84));                  // the one he took comes back to the middle

// what a street is like. naughty: how many of them, mult: points, milk: his glass stays full, fill: how fast the big one comes
export const STREETS = {
  nice: { id: 'nice', name: 'Cookie Lane', say: 'All nice', more: 'Milk included', naughty: 0, mult: 1, milk: true, row: 'ggggg' },
  naughty: { id: 'naughty', name: 'Grudge Court', say: 'All naughty', more: 'Double points', naughty: 1, mult: 2, row: 'ccccc' },
  party: { id: 'party', name: 'Casserole Drive', say: 'Some of each', more: 'The big one fills fast', naughty: .34, mult: 1, fill: 2, row: 'ggcgggc' },
};
// first gifts or coal, then the busy street against the one that was not taken
export function offer(n, taken, rng) { const a = n <= 1 ? ['nice', 'naughty'] : ['party', taken === 'nice' ? 'naughty' : 'nice']; if (rng() < .5) a.reverse(); return a.map((k) => STREETS[k]); }

export function createForks(ctx, { talk } = {}) {
  const r = ctx.run, bus = ctx.bus; let c = 0; r.rush = 0;
  function pickFrom(F) {
    if (ctx.flight?.state.auto) return F.auto ||= ctx.rng() < .5 ? -1 : 1;
    const i = ctx.input, x = r.sleigh.pos.x; if ((i.mode === 'keys' || i.mode === 'pad') && Math.abs(i.key) > .3) return Math.sign(i.key);
    return Math.abs(x) > 2.4 ? Math.sign(x) : 0;
  }
  function go(F) {
    F.pick ||= r.sleigh.pos.x < 0 ? -1 : 1; F.open = false; ctx.route.choose(F.pick); const K = F.taken; if (!r.active) return;
    r.wave = F.wave; if (K.milk) r.reins = 1; bus.emit('fork:go', F); bus.emit('wave', { wave: F.wave, big: K.name, sub: K.say + '. ' + K.more });
    ctx.chase?.shake?.(.25); ctx.post?.kick?.({ flash: .06, chroma: .4, punch: .5 }); if (K.naughty) talk?.('firstCoal', {}, true);
  }
  function update(dt) {
    const F = ctx.route?.fork; let want = 0; r.rush = 0;
    if (F) {
      const q = F.z - r.sleigh.pos.z; F.q = q;
      if (r.active && !F.open && !F.side && q > -112 && q < -30 && !ctx.chase?.hero.on) { F.open = true; F.pick = 0; bus.emit('fork', F); }
      if (F.open) { const p = pickFrom(F); if (p && p !== F.pick) { F.pick = p; bus.emit('fork:pick', F); } }
      if (q > 1 && !F.side) go(F);
      if (F.side) { F.k = Math.min(1, (F.k || 0) + dt / .7); want = F.side * .0034 * S(q, 0, 26) * (1 - S(q, 66, 124)); if (r.active && q < 88) r.rush = .95; if (q < LONG) r.comboT = Math.max(r.comboT, .7); /* nothing to hit in the wood: his row waits for him */ }
      if (q > LONG + 24) ctx.route.passed();
    }
    c = damp(c, want, 5.5, dt); if (Math.abs(c) < 1e-6) c = 0; CURVE.c = c;
  }
  // where the sleigh wants to be while a fork is near, or null. free = nobody is steering just now
  function steer(free) {
    const F = ctx.route?.fork; if (!F) return null; const q = F.z - r.sleigh.pos.z;
    if (F.side) return q < 92 ? F.side * branchBack(Math.max(0, q + 7)) : null;
    return F.open && F.pick && free ? F.pick * 9 : null;
  }
  return { update, steer };
}
