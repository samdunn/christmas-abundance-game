// Rules: score, combo, sunrise clock, spirit, radio, the big one, the end.
import * as THREE from 'three';
import { MEDALS, medalAt } from './medals.js';
import { GAME } from '../core/name.js';
import { here } from '../core/soon.js';
// the way around the world; the last stop opens when all the others have been delivered to
export const TOUR = [['suburbia', 'Suburbia'], ['paris', 'Paris'], ['tokyo', 'Tokyo'], ['santorini', 'Santorini'], ['australia', 'Australia'], ['boston', 'Boston'], ['newyork', 'New York'], ['hell', 'Hell'], ['heaven', 'Heaven'], ['moon', 'The Moon'], ['elfvillage', 'Elf Village'], ['northpole', 'North Pole']].filter(([id]) => here(id));
export const FAR = ['hell', 'heaven', 'moon', 'elfvillage']; // not of this world: nobody has to finish these to open the North Pole
// between two waves, in letters as big as the street
const WAVES = [[['Some were naughty', 'coal'], ['Now insist', '']], [['More of it', 'They asked for less'], ['Last street', 'Leave nothing unwrapped']], [['Nobody said stop', 'Nobody could'], ['Last street', 'Be generous about it']], [['Again, but louder', 'They were asleep'], ['Last street', 'Finish the glitter']]];
// two stops where everybody wants the same thing: [block 2, block 4, block 7]
const ALL = { hell: [['All of them', 'coal'], ['They want more', 'Burn responsibly'], ['Last circle', 'Leave nothing unlit']], heaven: [['All of them were good', 'gift'], ['They have everything', 'Now they have two'], ['Last cloud', 'Leave no halo unwrapped']] };
const clamp = THREE.MathUtils.clamp, damp = THREE.MathUtils.damp, V = THREE.Vector3;

import { createForks } from './fork.js';
export function createRun(ctx, { line, makePerson, labels, words, chase, slow }) {
  const r = ctx.run, bus = ctx.bus; let t = 0, flipIn = 14, sinceSanta = 99, sinceRadio = 99, lowSaid = false, idleT = 0, ending = 0; const stats = {};
  const RECORDS = GAME.slug + ':places'; let records = {}; try { r.best = +localStorage.getItem(GAME.slug + ':best') || 0; records = JSON.parse(localStorage.getItem(RECORDS) || '{}') || {}; } catch {}
  const START = 48; r.bliss = 0; r.rest = false; r.wave = 0; let left = 0, stop = 0, list = [], medals = {}; // every neighbourhood lasts until sunrise, three quarters of a minute
  const secret = () => { try { return localStorage.getItem(GAME.slug + ':secret') === '1'; } catch { return false; } };
  const nextStop = (id) => { const seen = (p) => (records[p]?.runs || 0) > 0, i = Math.max(0, TOUR.findIndex((q) => q[0] === id)), ring = [...TOUR.slice(i + 1), ...TOUR.slice(0, i)].filter((q) => q[0] !== 'northpole' || secret() || TOUR.every((p) => p[0] === 'northpole' || p[0] === id || FAR.includes(p[0]) || (records[p[0]]?.cheered || 0) > 0)); const q = ring.find((p) => !seen(p[0])) || ring[0]; return { id: q[0], name: q[1] }; };
  r.mult = 1; r.big = null; r.boostT = 0; r.level = 0; r.z0 = 0; r.shown = { places: [] };

  function talk(ev, data = {}, force) {
    let l; try { l = line?.(ev, ctx.rng, data); } catch (e) { if (!talk.err) { talk.err = 1; console.error('line', ev, e); } } if (!l || !l.text) return; const santa = l.who === 'santa';
    if (!force && (santa ? sinceSanta < (r.rest ? 1.5 : 4.5) : sinceRadio < 6)) return; /* while there is something to hit he keeps it short */ if (santa) sinceSanta = 0; else sinceRadio = 0; bus.emit('say', { pri: force ? 2 : 1, ...l, ev }); return l;
  }
  function start() {
    Object.assign(r, { active: true, over: false, score: 0, combo: 0, comboT: 0, bestCombo: 0, timeLeft: START, dawn: 0, reins: 1, pull: 0, slowBy: 1, perfect: false, speed: 21, cheered: 0, wrecked: 0, wrong: 0, presents: 0, spirit: 0.12, mult: 1, big: null, boostT: 0, level: 0, z0: -r.sleigh.pos.z });
    r.stage = Math.min(TOUR.length - 1, TOUR.filter(([p]) => records[p]?.done && p !== r.place).length); Object.assign(r, { wave: 0, rest: false, bliss: 0, guide: null, guide2: null, markAt: null }); r.stop = [Math.max(0, TOUR.findIndex(([p]) => p === r.place)) + 1, TOUR.length]; left = stop = 0; list = []; medals = {}; ctx.route.begin(r.stage); const P = ctx.route.plan; Object.assign(r, { at: -1, eta: 0, tally: { total: P.total, per: P.per, done: 0, hit: 0, wrong: 0, missed: 0, block: 0, blocks: Array.from({ length: ctx.route.BLOCKS }, () => Array(P.per).fill(0)) } });
    r.t0 = performance.now(); sinceSanta = sinceRadio = 0; t = 0; flipIn = 15; lowSaid = false; ending = 0; idleT = 0; for (const k in stats) delete stats[k]; Object.assign(stats, { snowmen: 0, cars: 0, trees: 0, people: 0, windows: 0, confettiKg: 0 }); r.stats = stats; r.shown.places = [r.placeName || 'Suburbia']; r.biggest = null;
    bus.emit('run:start', {}); const pl = ctx.route.place; if (pl) bus.emit('place', { place: pl }); setTimeout(() => { if (r.active && !(pl && pl.id !== 'suburbia' && talk('place:' + pl.id, { place: pl.name }, true))) talk('start', {}, true); }, 350);
  }
  const lab = (n) => { let out = ''; for (const l of labels || []) if (n >= (l.min ?? l.n ?? 0)) out = l.label || l.text || out; return out; };
  function resolve(h, kind, opts = {}) {
    if (h.served || h.resolving || h.gone) return; h.resolving = true; const listed = h.mark && r.active; h.pending = 0; ctx.route.markServed(h); const naughty = !!h.info.naughty, right = kind === 'big' || (kind === 'gift') !== naughty;
    const verdict = kind === 'big' ? (naughty ? 'wreck' : 'cheer') : right ? (naughty ? 'wreck' : 'cheer') : naughty ? 'wrongGift' : 'wrongCoal';
    let points = 0; r.presents++;
    if (right) {
      const counts = !!h.mark; /* scenery that a reindeer or the big one takes along is worth points, the combo belongs to the list */ if (counts) { r.combo++; r.bestCombo = Math.max(r.bestCombo, r.combo); r.comboT = 1; r.mult = 1 + Math.min(24, Math.floor(r.combo / 2)); } points = Math.round((naughty ? 1250 : 1000) * r.mult * (h.row ? 1.5 : 1) * (opts.chain ? 1 + .5 * opts.chain : 1) * (ctx.powers?.scoreMult?.() || 1) * (h.mark && ctx.route.plan.kinds[h.mark.wave]?.mult || 1) / 50) * 50; r.score += points;
      if (kind !== 'big') { const was = r.spirit; r.spirit = Math.min(1, r.spirit + (counts ? .034 : .01) * (h.mark && ctx.route.plan.kinds[h.mark.wave]?.fill || 1)); r.reins = Math.min(1, r.reins + .07); if (was < 1 && r.spirit >= 1) { bus.emit('spirit:full', {}); talk('spiritFull', {}, true); } }
      if (naughty) r.wrecked++; else r.cheered++; stats.windows += naughty ? 2 : 8; stats.confettiKg += naughty ? 4 : 140; if (counts) bus.emit('combo', { n: r.combo, label: lab(r.combo), mult: r.mult }); const md = counts && kind !== 'big' && medalAt(r.combo); if (md) { medals[md.tier] = (medals[md.tier] || 0) + 1; bus.emit('medal', { ...md, n: r.combo }); if (md.tier >= 3 && !opts.quiet) bliss(); }
    } else { r.wrong++; r.score = r.score + 50; points = 50; if (r.combo > 2) bus.emit('combo:lost', { n: r.combo, why: verdict }); r.combo >>= 1; /* half of it: annoying, not the end of the world */ r.mult = 1 + Math.min(24, Math.floor(r.combo / 2)); r.comboT = r.combo ? 1 : 0; r.spirit = Math.max(0, r.spirit - .04); }
    if (listed) list.push({ name: h.info.name, reason: h.info.reason, naughty, got: verdict === 'cheer' || verdict === 'wrongGift' ? 'gift' : 'coal', what: verdict });
    const power = kind === 'big' ? 1.5 : clamp(1 + r.combo * 0.012, 1, 1.4); const pos = h.chimney.clone();
    try { h.hit(verdict, power); } catch (e) { console.error('house.hit', e); } h.served = true;
    const kindS = verdict === 'cheer' || verdict === 'wrongGift' ? 'cheer' : 'coal';
    bus.emit('hit', { house: h, kind, verdict, pos, points, combo: r.combo, power, chain: opts.chain || 0, word: opts.word || (words?.[verdict]?.length ? ctx.rng.pick(words[verdict]) : '') }); if (listed) count(h, right ? 1 : 2);
    if (!opts.quiet) {
      if (!r.biggest || r.combo >= r.biggest.combo) r.biggest = { name: h.info.name, verdict, combo: r.combo };
      const d = Math.max(0, r.sleigh.pos.z - pos.z); const near = clamp(1.25 - d / 95, .25, 1); chase.shake((right ? .3 + power * .13 : .3) * near); chase.punch(.25 * power * near); ctx.post?.kick?.({ shake: 0, flash: .045 * power * near, chroma: .3 * near, punch: .3 * near });
      if (t - stop > .7) { stop = t; slow(.55, .07 + power * .02); } /* a hit is felt, a row of hits must not turn into slow motion */ ctx.hero?.near?.(kindS, near * power);
      const data = { name: h.info.name, reason: h.info.reason, combo: r.combo, place: r.placeName, naughty }; const c = r.combo;
      if (c === 5 || c === 10 || c === 20) talk('combo' + c, data, true); else if (FAR.includes(r.place) && (verdict === 'wreck' || verdict === 'cheer') && ctx.rng() < .6) talk(verdict + ':' + r.place, data); else if (verdict === 'wreck') talk('wreck', data); else if (verdict === 'cheer') talk(power > 1.4 && ctx.rng() < .4 ? 'cheerBig' : 'cheer', data); else talk(verdict, data, true);
    }
    return verdict;
  }
  // something that is not on the list (game/extras.js): points and a step up in the combo
  function bonus(base) {
    r.combo++; r.bestCombo = Math.max(r.bestCombo, r.combo); r.comboT = 1; r.mult = 1 + Math.min(24, Math.floor(r.combo / 2)); const p = Math.round(base * r.mult * (ctx.powers?.scoreMult?.() || 1) / 50) * 50; r.score += p; r.reins = Math.min(1, r.reins + .2);
    const was = r.spirit; r.spirit = Math.min(1, r.spirit + .08); if (was < 1 && r.spirit >= 1) { bus.emit('spirit:full', {}); talk('spiritFull', {}, true); } bus.emit('combo', { n: r.combo, label: lab(r.combo), mult: r.mult }); const md = medalAt(r.combo); if (md) { medals[md.tier] = (medals[md.tier] || 0) + 1; bus.emit('medal', { ...md, n: r.combo }); if (md.tier >= 3) bliss(); } return p;
  }
  // CHRISTMAS ABUNDANCE: the whole street goes gold and time takes a breath, seen from where he always flies. The markers stay, throwing goes on
  function bliss() {
    slow(.5, 1.3, .35); flood = { t: 0, n: 0, of: ctx.quality ? 9 : 5 }; ctx.post?.kick?.({ flash: .5, chroma: .5, punch: .8, color: 0xffd98a });
  }
  // one house-sized burst after the other, left and right and closer and closer, while he flies through it
  let flood = null; function pour(realDt) {
    if (!flood) return; flood.t += realDt; const S = r.sleigh.pos;
    while (flood.n < flood.of && flood.t > .05 + flood.n * (1.25 / flood.of)) { const i = flood.n++, side = i % 2 ? 1 : -1; ctx.fx?.cheerBurst?.(new V(clamp(S.x * .3, -5, 5) + side * (7 + (i * 5) % 11), 5 + (i % 3) * 3, S.z - 52 + i * (26 / flood.of)), { power: 2.2, floorY: 0, full: true }); }
    if (flood.n >= flood.of) flood = null;
  }
  const thumbs = () => ctx.input?.mode === 'touch';
  // one house is settled: 1 delivered, 2 the wrong thing, 3 missed. Nine blocks, and a block without a mistake is a small win on the way
  function count(h, s) {
    const T = r.tally, m = h.mark; if (!m || T.blocks[m.block][m.i]) return; T.blocks[m.block][m.i] = s; T.done++; if (s === 1) T.hit++; else if (s === 2) T.wrong++; else T.missed++; bus.emit('tally', { house: h, state: s, ...m });
    const B = T.blocks[m.block]; if (B.every(Boolean)) { const clean = B.every((q) => q === 1); if (clean) { r.score += 5000 * r.mult; r.reins = 1; r.spirit = Math.min(1, r.spirit + .08); } bus.emit('block', { block: m.block, clean, hit: B.filter((q) => q === 1).length, of: B.length }); } while (T.block < T.blocks.length - 1 && T.blocks[T.block].every(Boolean)) T.block++;
  }
  // three parts without a break between them, then sunrise and the next place
  function waves(realDt) {
    const R = ctx.route, S = r.sleigh.pos; r.guides = R.ahead(18, true); { const x = ctx.extras?.guides(); if (x?.length) r.guides = r.guides.concat(x); } r.guide = r.lock || null; pour(realDt); if (!R.plan.on) return;
    if (left) { left += realDt; if (left > .8 && !chase.hero.on) finish(true); return; }
    const b = R.blockAt(S.z - 105); if (b > r.at) { r.at = b; const w = 1 + Math.floor(b / 3), W = WAVES[Math.min(r.stage, 3)], A = ALL[r.place]; if (b === 1) { if (A) bus.emit('wave', { wave: 1, big: A[0][0], sub: A[0][1] }); else { if (!r.stage) bus.emit('wave', { wave: 1, big: W[0][0], sub: 'coal' }); talk('firstCoal', {}, true); } } else if (b % 3 === 0) { if (b && !R.plan.forks) { const q = A ? A[w - 1] : WAVES[Math.max(1, Math.min(r.stage, 3))][w - 2]; bus.emit('wave', { wave: w, big: q[0], sub: q[1] }); } r.wave = w; } else if (b === R.BLOCKS - 1 && R.finale.ready(r.place)) { bus.emit('wave', { wave: 3, big: R.finale.title(r.place).big, sub: R.plan.per + ' chimneys' }); talk(['hell', 'heaven', 'northpole'].includes(r.place) ? 'finale:' + r.place : 'finale', {}, true); } }
    // the way to the first house is a short sprint
    r.sprint = r.at < 0 || !r.tally.done && R.ahead(1)[0]?.chimney.z < S.z - 96;
    const T = r.tally; if ((T.done >= T.total || (R.plan.built >= R.BLOCKS && !R.ahead(1, true).length)) && !r.big) { if (R.plan.end != null && S.z > R.plan.end - 16) { r.sprint = true; return; } /* over the roof of the big house first: it goes off behind him */ r.timeLeft = 0; left = .01; r.perfect = T.hit === T.total; if (r.perfect) r.score += 1e6; bus.emit('wave:end', { wave: r.wave, last: true, perfect: r.perfect }); heroMoment(); if (r.perfect) bus.emit('say', { who: 'santa', text: '*Every single one.* Sun, go back to bed.', pri: 3 }); else talk('placeDone', { place: r.placeName }, true); }
  }
  // sunrise. The only time the camera leaves the sleigh: everything he delivered goes off once more behind him while he does not look. It always means: done
  function heroMoment() {
    if (chase.hero.on || r.big) return; const low = !ctx.quality; chase.startHero(3.3, 'big'); slow(.4, 3.1, .3); setTimeout(() => { const p = new V(r.sleigh.pos.x * .3, 0, r.sleigh.pos.z + 74); ctx.fx?.treeCloud?.(p, { scale: 1 }); bus.emit('big:boom', { pos: p }); ctx.post?.kick?.({ flash: .7, chroma: .8, punch: .6 }); }, 620);
    const S = r.sleigh.pos, n = low ? 4 : 7, coal = r.wrecked > 0; // the whole street, whatever he left there
    for (let i = 0; i < n; i++) setTimeout(() => { const p = new V(S.x + [-11, 12, -3, 19, -21, 7, -14][i], 5, S.z + [27, 34, 46, 40, 44, 24, 60][i]); if (coal && i % 4 === 1) ctx.fx?.coalBlast?.(p, { power: 1.7, floorY: 0 }); else ctx.fx?.cheerBurst?.(p, { power: 2.3, floorY: 0, full: true }); }, i * 230);
  }
  function big() {
    if (!r.active || r.spirit < 1 || r.big || chase.hero.on) return false; r.spirit = 0; const S = r.sleigh.pos; const target = new V(clamp(S.x * .4, -4, 4), 0, S.z - 118); r.big = { phase: 'fall', t: 0, target };
    bus.emit('big:start', { target }); talk('bigStart', {}, true); ctx.hero?.toss?.('big', target); return true;
  }
  function updateBig(dt, realDt) {
    const b = r.big; b.t += dt; const S = r.sleigh.pos;
    if (b.phase === 'fall' && (b.landed || b.t > 3)) { b.phase = 'sit'; chase.shake(.7); ctx.fx?.snowPuff?.(b.target, { radius: 14, power: 1.6 }); ctx.hero?.near?.('big', 1); }
    if (b.phase === 'sit') { b.phase = 'hush'; b.h = 0; slow(.2, 2.3, .5); talk('heroShot', {}, true); }
    if (b.phase === 'hush') { b.h += realDt; if (b.h > .5) { b.phase = 'boom'; b.h = 0; const p = b.target.clone(); ctx.fx?.treeCloud?.(p.clone().setX(p.x + (S.x > 0 ? -1 : 1) * 9), { scale: 1 }); ctx.fx?.shockwave?.(p, { radius: 90, power: 3 }); bus.emit('big:boom', { pos: p }); bus.emit('shock', { pos: p, radius: 110, strength: 3, kind: 'big' }); chase.shake(1); ctx.post?.kick?.({ flash: 1, chroma: 1, punch: .8 });
      const hs = ctx.route.houses.filter((h) => !h.served && !h.gone && Math.abs(h.chimney.z - p.z) < 80); hs.sort((a, c) => Math.abs(a.chimney.z - p.z) - Math.abs(c.chimney.z - p.z)); b.queue = hs; b.qi = 0; r.score += 25000 * r.mult; b.houses = hs.length; } }
    if (b.phase === 'boom') { b.h += realDt; if (b.qi < b.queue.length && b.h > .12 + b.qi * .09) resolve(b.queue[b.qi++], 'big', { quiet: true }); if (b.h > 2.6 && b.qi >= b.queue.length) { r.big = null; bus.emit('big:end', {}); talk('bigBoom', {}, true); r.boostT = 2.2; } }
  }
  function splat(kind, pos, what) {
    if (what === 'snowman') stats.snowmen++; if (what === 'car') stats.cars++; if (what === 'tree') stats.trees++; if (what === 'person') stats.people++;
    if (r.active) { r.score += what === 'street' || what === 'yard' ? 50 : 300 * r.mult; r.spirit = Math.min(1, r.spirit + (what === 'street' ? 0 : .015)); if (what !== 'street' && what !== 'yard') r.comboT = Math.max(r.comboT, .6); }
    const ev = { snowman: 'splatSnowman', car: 'splatCar', tree: 'splatTree', person: 'splatPerson', yard: 'splatYard' }[what] || 'splatStreet'; if (ctx.rng() < .6) talk(ev, { what });
  }
  function flip() {
    const z = r.sleigh.pos.z; const c = ctx.route.upcoming(12).filter((h) => { const d = z - h.chimney.z; return h.mark && !h.mark.finale && !h.link && h !== r.guide && d > 80 && d < 140; }); if (!c.length || r.stage + r.wave < 4 || ctx.route.place?.naughty) return false; const h = ctx.rng.pick(c), n = !h.info.naughty; const p = makePerson(ctx.rng, n, h.info.name); h.info.naughty = n; h.info.reason = p.reason; try { h.setNaughty?.(n, true); } catch (e) { console.error(e); }
    bus.emit('list:flip', { house: h, naughty: n }); talk(n ? 'flipToNaughty' : 'flipToNice', { name: h.info.name, reason: h.info.reason }, true); return true;
  }
  function finish(done = false) {
    r.active = false; r.over = true; r.won = done; ending = .01; for (const h of ctx.route.houses) if (h.mark && !h.served && !h.gone) list.push({ name: h.info.name, reason: h.info.reason, naughty: !!h.info.naughty, got: null, what: 'missed' }); const all = list.length; ctx.route.rest(); if (!done) { slow(.35, 2.2, .3); talk('dawn', {}, true); }
    const isBest = r.score > r.best; if (isBest) { r.best = r.score; try { localStorage.setItem(GAME.slug + ':best', String(r.score)); } catch {} }
    const id = r.place || 'suburbia', rec = records[id] || (records[id] = { best: 0, cheered: 0, wrecked: 0, runs: 0 }); const bestHere = r.score > rec.best; rec.best = Math.max(rec.best, r.score); rec.cheered += r.cheered; rec.wrecked += r.wrecked; rec.runs++; if (done) rec.done = true; if (r.perfect) rec.perfect = true; try { localStorage.setItem(RECORDS, JSON.stringify(records)); } catch {}
    r.summary = { score: r.score, best: r.best, isBest, cheered: r.cheered, wrecked: r.wrecked, wrong: r.wrong, own: !!ctx.settings?.own, presents: r.presents, bestCombo: r.bestCombo, distance: Math.round(r.distance), place: r.placeName, placeId: id, record: { ...rec }, bestHere, places: r.shown.places.slice(), time: Math.round(t), timeLeft: null, perfect: r.perfect, causeLine: 'The sun came up. Coward.', done, next: nextStop(id), list: { total: all, served: list.filter((p) => p.what === 'cheer' || p.what === 'wreck').length, missed: all - list.filter((p) => p.what !== 'missed').length, wrong: list.filter((p) => p.what.startsWith('wrong')).length }, medals: MEDALS.filter((m) => medals[m.tier]).map((m) => ({ tier: m.tier, text: m.text, count: medals[m.tier] })), people: list.slice(), biggest: r.biggest, stats: { ...stats, confettiKg: Math.round(stats.confettiKg) } };
  }
  bus.on('splat', (e) => splat(e.kind, e.pos, e.what)); bus.on('missed', ({ house: h }) => { if (!r.active) return; count(h, 3); list.push({ name: h.info.name, reason: h.info.reason, naughty: !!h.info.naughty, got: null, what: 'missed' }); if (ctx.rng() < .12) talk('missHouse', { name: h.info.name }); });
  const forks = r.forks = createForks(ctx, { talk });
  function update(dt, realDt) {
    forks.update(dt);
    sinceSanta += realDt; sinceRadio += realDt; r.boostT = Math.max(0, r.boostT - dt); rein(realDt);
    if (ending && !r.over) ending = 0; /* back on the title: the night returns */ if (ending) { ending += realDt; r.dawn = damp(r.dawn, r.perfect ? 0 : 1, 1.6, realDt); r.speed = damp(r.speed, 17, 1, realDt); if (ending > (r.won ? .9 : 2.6) && !r.ended) { r.ended = true; bus.emit('run:end', { summary: r.summary }); } return; }
    if (!r.active) { r.guide = r.guide2 = r.guides = null; r.speed = damp(r.speed, 21, 1, dt); r.dawn = damp(r.dawn, 0, 1.4, realDt); return; }
    r.ended = false; t += dt; r.time = t;
    waves(realDt); if (!r.active) return;
    if (r.big) updateBig(dt, realDt); /* sunrise is not a clock: it comes with the last house. What is left of the night, in seconds, for everybody who asks */ r.eta = damp(r.eta, r.tally.done / r.tally.total, 1.4, dt); r.timeLeft = left ? 0 : Math.max(.5, START * (1 - r.eta));
    r.level = r.stage + Math.max(0, r.wave - 1); r.speed = damp(r.speed, thumbs() ? 18.3 + r.eta * 6 + Math.min(3, r.stage * .6) : 21.5 + r.eta * 8.5 + Math.min(5, r.stage), 1.5, dt); // thumbs on glass need longer than a mouse: a sixth slower at the start, a fifth at the end
    if (!r.big && !chase.hero.on) { r.comboT -= dt / (thumbs() ? 3.6 : 3); if (r.comboT <= 0 && r.combo > 0) { if (r.combo > 3) { bus.emit('combo:lost', { n: r.combo, why: 'slow' }); talk('comboLost', { combo: r.combo }); } r.combo = 0; r.mult = 1; r.comboT = 0; } r.comboT = Math.max(0, r.comboT); }
    r.dawn = damp(r.dawn, left && r.perfect ? 0 /* all of them: the sun turns around and goes back to bed */ : Math.pow(clamp(1 - r.timeLeft / 30, 0, 1), 1.35) * .92, 2.4, realDt);
    if (r.timeLeft < 9 && !lowSaid) { lowSaid = true; talk('lowTime', {}, true); bus.emit('time:low', {}); } if (r.timeLeft > 16) lowSaid = false;
    flipIn -= dt; if (flipIn <= 0) flipIn = flip() ? 13 + ctx.rng() * 9 : 1.2;
    if (sinceSanta > 9 && !(r.place && ctx.rng() < .5 && talk('idle:' + r.place, {}))) talk('idle', {});
  }
  // a neighbourhood that is finished: DELIVER on the title goes on to the next one
  const onward = (id) => records[id]?.done ? nextStop(id).id : null;
  // the reins: the street drops to less than half the speed, he and the aim do not. A glass of milk or good deliveries fill it up again
  let spent = false; function rein(rd) {
    const ask = !!ctx.input?.rein && r.active && !chase.hero.on; if (!ask) spent = false; const on = ask && !spent && r.reins > .02; if (on) { r.reins = Math.max(0, r.reins - rd / 2.3); if (!r.reins) spent = true; } else if (r.active) r.reins = Math.min(1, r.reins + rd * .045);
    if (on !== r.reined) { r.reined = on; bus.emit('reins', { on }); } r.pull = damp(r.pull || 0, on ? 1 : 0, on ? 15 : 8, rd); if (r.pull < .002) r.pull = 0; r.slowBy = 1 - .58 * r.pull;
  }
  return { onward, start, update, resolve, bonus, big, talk, flip, finish, heroMoment, get t() { return t; } };
}
