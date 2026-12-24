// The endless street: chunks of lots ahead, forgotten behind. Decides who lives where and whether they were good.
import * as THREE from 'three';
import { makeRng } from '../core/ctx.js';
import { offer } from '../game/fork.js';
import { createFinale } from './places/finale.js';
export const CHUNK = 66, LOT = 22, AHEAD = 215, BEHIND = 46;
const V = THREE.Vector3;

export async function createRoute(ctx, { makePerson, suburb, PLACES = [] }) {
  const chunks = [], houses = []; let nextZ = 30, id = 0, seed = 1, place = null, factory = suburb, pending = null, gap = 0, served = [];
  const places = [{ id: 'suburbia', name: 'Suburbia', sub: 'MAPLE STREET, OHIO', clock: '11:42 PM', houses: async () => suburb }, ...PLACES.filter((p) => p && p.id !== 'suburbia')];
  const factories = new Map([['suburbia', suburb]]);
  let rng = makeRng(seed); const finale = createFinale(ctx); // the last block of a stop is one big house
  const level = () => ctx.run.level || 0;
  // The list. A run is nine blocks with the same number of houses in each, so it can be counted and it can be finished: h.mark = { block, i, naughty, wave }. A block is
  // two chunks: five lots deep with houses, then an empty one to breathe. The first block is all gifts, then coal comes in, then there is more of it.
  // In places with forks the second and the third three blocks are streets the player picks (game/fork.js): nothing is built behind a fork until then.
  const BLOCKS = 9, PER = { suburbia: 10, paris: 10, tokyo: 11, santorini: 11, australia: 11, boston: 11, newyork: 12, hell: 14, heaven: 14, moon: 11, elfvillage: 14, northpole: 12 }, HALF = { 10: [[4, 2], [3, 1]], 11: [[5, 2], [3, 1]], 12: [[5, 2], [4, 1]], 14: [[6, 2], [4, 2]] }, FORKED = new Set(['suburbia']);
  const plan = { forks: false, kinds: [], on: false, stage: 0, per: 10, built: 0, total: 0, count: [] }; let half = 0;
  // which lots of a chunk get a house: slot = lot * 4 + right side * 2 + second row
  function layout(n, part) { const [f, b] = HALF[n][part], of = part ? 4 : 6, some = (k) => { const l = Array.from({ length: of }, (_, i) => i); for (let i = of - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l.slice(0, k); }; return new Set([...some(f).map((i) => i * 2), ...some(b).map((i) => i * 2 + 1)]); }
  function claim(c) {
    if (c.block < 0) return null; const b = c.block, i = plan.count[b]++, wave = 1 + Math.floor(b / 3), K = plan.kinds[wave];
    const own = place?.naughty?.(b, i, plan.per); /* a place can say itself who was good */ const naughty = own != null ? own : K ? rng() < K.naughty : b > 0 && ((b === 1 && !i) || rng() < [.27, .3, .36][wave - 1] + .02 * plan.stage); return { block: b, i, naughty, wave };
  }
  const blockAt = (z) => { for (const c of chunks) if (z <= c.z0 && z > c.z1) return c.block ?? -1; return -1; };
  const turn = (h, n) => { if (!!h.info.naughty === n) return; const p = makePerson(rng, n, h.info.name); h.info.naughty = n; h.info.reason = p.reason; try { h.setNaughty?.(n, false); } catch (e) { console.error(e); } };
  let fork = null; // { z, wave, opts: [left, right], side: 0 until it is decided }
  // the first block is the next whole one that is far enough away; what stands before it is only scenery
  function begin(stage = 0) {
    if (fork && !fork.side) { fork.side = 1; fork.k = 1; } const per = PER[place?.id] || 10, z = ctx.run.sleigh.pos.z; for (const h of houses) { h.mark = null; h.gone = 0; } for (const c of chunks) c.block = -1;
    Object.assign(plan, { forks: FORKED.has(place?.id) && !!ctx.forks, kinds: [], on: true, stage, per, built: 0, total: per * BLOCKS, count: Array(BLOCKS).fill(0), forked: 0, end: null });
    let i = chunks.findIndex((c) => c.half === 0 && c.z0 < z - 72 && !c.houses.some((h) => h.served || h.pending)); if (i < 0) return;
    for (; i < chunks.length; i++) { const c = chunks[i]; if (c.fork) continue; c.block = plan.built; for (const h of c.houses) { h.mark = claim(c); turn(h, h.mark.naughty); } if (c.half) plan.built++; }
  }
  const ahead = (n = 2, flying) => houses.filter((h) => h.mark && !h.served && !h.gone && (flying || !h.pending)).sort((a, b) => b.chimney.z - a.chimney.z).slice(0, n);

  // the split and a stretch of trees behind it; the houses of the next street follow when it is picked
  function pave(part) { const c = { id: id++, z0: nextZ, z1: nextZ - CHUNK, place, rng: rng.fork(), lots: [], houses: [], fork, part }; nextZ = c.z1; chunks.push(c); try { ctx.props?.dress?.(c); } catch (e) { console.error('dress', e); } }
  function choose(side) { if (!fork || fork.side) return; fork.side = side; fork.k = 0; fork.taken = plan.kinds[fork.wave] = fork.opts[side < 0 ? 0 : 1]; }
  let cool = 0;
  function build() {
    if (plan.on && plan.forks) { if (fork && !fork.side) return; const w = plan.built / 3; if (!half && (w === 1 || w === 2) && plan.forked !== w) { if (fork) return; plan.forked = w; fork = { z: nextZ, wave: 1 + w, side: 0, opts: offer(w, plan.kinds[w]?.id, rng) }; pave('split'); pave('wood'); return; } }
    const z0 = nextZ, z1 = nextZ - CHUNK, last = plan.on && plan.built === BLOCKS - 1 && finale.ready(place?.id); const c = { id: id++, z0, z1, place, rng: rng.fork(), lots: [], houses: [], half, block: plan.on && plan.built < BLOCKS ? plan.built : -1 }; nextZ = z1; const slots = layout(PER[place?.id] || 10, half);
     if (half && plan.on) plan.built++; half = 1 - half; const empty = gap > 0; if (gap > 0) gap--;
    // everything about a house that stands, wherever it came from
    const settle = (h, info, mark, lot) => { h.info = h.info || info; h.served = h.resolving = false; h.pending = 0; h.mark = mark; h.gone = 0; h.row = lot.row; h.side = lot.side; h.lot = lot; h.level = level(); if (h.placed) h.placed(); if (!h.chimney) h.chimney = new V(); if (h.parts?.chimneyTop) h.chimney.copy(h.parts.chimneyTop).applyMatrix4((h.parts.root && h.parts.root !== h.group ? h.parts.root : h.group).matrixWorld); if (!h.group.parent) ctx.scene.add(h.group); lot.house = h; h.chunk = c; c.houses.push(h); houses.push(h); };
    if (last) { // the big house: every chimney is a house of its own, all of one mind
      const Z = c.half ? z0 + CHUNK : z0; c.part = 'finale'; plan.end = Z - 113; try { for (const o of finale.plan(place.id, plan.per, Z, c.half, rng)) { const mark = { ...claim(c), naughty: o.naughty, finale: true }, info = { ...makePerson(rng, o.naughty, o.name), reason: o.reason, naughty: o.naughty }, h = o.make(info, (rng() * 1e9) | 0), lot = { x: o.x, z: o.z, side: o.side, row: 0, house: null }; c.lots.push(lot); h.group.position.set(o.x, 0, o.z); h.group.rotation.y = o.ry; h.group.updateMatrixWorld(true); settle(h, info, mark, lot); } } catch (e) { console.error('finale', e); }
      chunks.push(c); try { ctx.props?.dress?.(c); } catch (e) { console.error('dress', e); } try { c.undress = finale.dress(place.id, Z, c.half); } catch (e) { console.error('finale dress', e); } return;
    }
    for (let i = 0; i < CHUNK / LOT; i++) for (const side of [-1, 1]) for (const row of [0, 1]) {
      const z = z0 - LOT * (i + 0.5) - (side > 0 ? LOT * 0.5 : 0) + rng.range(-1.6, 1.6); const x = side * (row ? 33.5 : 15.2) + rng.range(-.7, .7);
      const lot = { x, z, side, row, house: null }; c.lots.push(lot);
      if (empty || !slots.has(i * 4 + (side > 0 ? 2 : 0) + row)) continue;
      const mark = claim(c), naughty = !!(mark ? mark.naughty : place?.naughty?.()); const info = makePerson(rng, naughty); info.naughty = naughty;
      let h; try { h = factory.make({ seed: (rng() * 1e9) | 0, naughty, info }); } catch (e) { if (!build.err) { build.err = 1; console.error('house factory', e); } continue; }
      // turned toward the incoming sleigh so the fronts, doors and residents can be seen
      const turn = row ? 0.95 : 0.62; h.group.position.set(x, 0, z); h.group.rotation.y = side * -(Math.PI / 2 - turn) + rng.range(-.07, .07); h.group.updateMatrixWorld(true);
      settle(h, info, mark, lot);
    }
    chunks.push(c); try { ctx.props?.dress?.(c); } catch (e) { console.error('dress', e); } if (place?.dress) { try { c.undress = place.dress(ctx, c); } catch (e) { console.error('place dress', e); } }
  }
  function drop(c) {
    try { ctx.props?.undress?.(c); } catch (e) { console.error(e); } try { typeof c.undress === 'function' && c.undress(); } catch (e) { console.error(e); }
    for (const h of c.houses) { const i = houses.indexOf(h); if (i >= 0) houses.splice(i, 1); if (ctx.run.lock === h) ctx.run.lock = null; try { h.dispose ? h.dispose() : h.group.removeFromParent(); } catch (e) { console.error(e); } h.group.removeFromParent(); }
  }
  function reset(s = 1, placeId) { plan.on = false; fork = null; half = 0; seed = s; rng = makeRng(seed); while (chunks.length) drop(chunks.pop()); nextZ = ctx.run.sleigh.pos.z + 30; id = 0; served = []; gap = 0; pending = null; setPlace(places.find((p) => p.id === placeId && factories.has(p.id)) || places[0], true); while (nextZ > ctx.run.sleigh.pos.z - AHEAD) build(); }
  function setPlace(p, quiet) { place = p; factory = factories.get(p.id) || suburb; ctx.run.place = p.id; ctx.run.placeName = p.name; ctx.run.clockLabel = p.clock || ''; ctx.sky?.setPlace?.(p); ctx.ground?.setPlace?.(p); if (!quiet) ctx.bus.emit('place', { place: p }); }
  // load the next stop in the background, then switch at the next chunk boundary behind a stretch of open country
  let wanted = null;
  async function prepare(i) { const p = places[i % places.length]; wanted = p.id; if (!factories.has(p.id)) factories.set(p.id, await p.houses(ctx)); await finale.load(p, PER[p.id] || 10); return p; }
  const load = (placeId) => { const i = places.findIndex((p) => p.id === placeId); return i < 0 ? Promise.resolve(places[0]) : prepare(i); };
  // phones: a place takes some 50 MB and nobody flies in two at once. Everything but the street outside (and the next one, if it is on its way) is given back; coming back builds it again
  function forget() { if (ctx.quality !== 0) return; for (const id of [...factories.keys()]) { const p = places.find((q) => q.id === id); if (!p?.forget || id === place.id || id === wanted) continue; factories.delete(id); finale.forget(id); try { p.forget(); } catch (e) { console.error('forget ' + id, e); } } }
  function travel(i) { if (pending) return; pending = { z: null, p: null }; prepare(i).then((p) => { pending.p = p; gap = 1; pending.z = nextZ - CHUNK * 0.4; factory = factories.get(p.id); pending.build = p; place = p; }).catch((e) => { console.error('place', e); pending = null; }); }
  let budget = 0;
  function update(dt) {
    const z = ctx.run.sleigh.pos.z; if ((cool -= dt) <= 0 && nextZ > z - AHEAD) { build(); cool = .1; }
    if (chunks.length && chunks[0].z1 > z + (api.behind || BEHIND)) drop(chunks.shift());
    if (pending?.p && z < pending.z) { const p = pending.p; pending = null; setPlace(p); }
    // passed: nobody can reach it any more, and everybody is told at that very moment
    if (plan.on) for (const h of houses) if (h.mark && !h.gone && !h.served && !h.pending && z - h.chimney.z < 11) { h.gone = 1; ctx.bus.emit('missed', { house: h }); }
    for (const h of houses) h.update?.(dt, ctx.time);
  }
  const api = { plan, finale, choose, BLOCKS, get fork() { return fork; }, passed() { fork = null; }, begin, ahead, blockAt, rest() { plan.on = false; ctx.run.guide = ctx.run.guide2 = null; }, houses, chunks, places, update, reset, load, forget, travel, get travelling() { return !!pending; }, get place() { return place; }, served,
    markServed(h) { served.push(h); if (served.length > 12) served.shift(); }, recent: (n) => served.slice(-n),
    upcoming(n = 4) { const z = ctx.run.sleigh.pos.z; return houses.filter((h) => !h.served && !h.pending && !h.gone && (h.mark || !plan.on) && h.chimney.z < z - 14).sort((a, b) => b.chimney.z - a.chimney.z).slice(0, n); } }; return api;
}
