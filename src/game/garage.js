// The sleighs and the Santas a player has earned, and the pair he flies: any Santa on any sleigh. Looks only: they all fly, carry and score the same.
// createGarage(ctx) -> { sleigh, santa, any, fresh }     each shelf: { kind, all, has(id), now, count, prize(place), use(id) }     fresh: [{ kind, id }] won in this run.
// Saved on the device. Bus out: 'sleigh:won' { id, name }, 'santa:won' { id, name }.
import { GAME } from '../core/name.js';
import { SLEIGHS, sleighOf } from '../hero/sleighs/index.js';
import { SANTAS, santaOf } from '../hero/santas.js';
import { FAR } from './run.js'; import { here } from '../core/soon.js';

// what each stop asks for its sleigh: streak = hits in a row, homes = right presents in one flight. Both are won in the air. A stop has about a hundred homes.
// Somebody on a phone who misses every second home should win it on the first or second flight: node tools/check/clumsy.mjs says how likely that is
const PRIZES = {
  suburbia: { how: '3 hits in a row', streak: 3, says: 'The neighbors asked me to take the lights down. *I did.*' },
  paris: { how: 'Serve 12 homes', homes: 12, says: 'The first dozen are *for the crew.*' },
  tokyo: { how: '4 hits in a row', streak: 4, says: "I left yesterday. *I'm already late.*" },
  santorini: { how: 'Serve 15 homes', homes: 15, says: "Lovely harbor. *I'll park on the roof.*" },
  australia: { how: '5 hits in a row', streak: 5, says: "It's 34 degrees. *The boots stay on.*" },
  boston: { how: '6 hits in a row', streak: 6, says: 'One if by land. Two if by sea. *Three if by chimney.*' },
  newyork: { how: 'Serve 20 homes', homes: 20, says: "Move your car. *I'm doing both sides.*" },
  heaven: { how: '8 hits in a row', streak: 8, says: 'Cloud nine. *I outgrew the first eight.*' },
  elfvillage: { how: 'Serve 20 homes', homes: 20, says: 'They wrapped it themselves. *On overtime.*' },
  moon: { how: '4 hits in a row', streak: 4, says: 'One small step for man. *One oversized load for me.*' },
  hell: { how: 'Serve 20 homes', homes: 20, says: 'You were all going here in one of these. *I put runners on it.*' },
  northpole: { how: 'Finish the world', tour: true, says: 'Still runs. *I made it on a Tuesday.*' },
};
const CLASSIC = { how: '', says: 'She has never failed an inspection. *Nobody has dared.*' };
// his other outfits: finish the stop
const OUTFITS = {
  suburbia: { how: 'Finish Suburbia', says: 'I woke up like this. *So did everybody else.*' },
  paris: { how: 'Finish Paris', says: 'Breakfast is served. *Through the chimney.*' },
  tokyo: { how: 'Finish Tokyo', says: 'Tomorrow already happened. *I won.*' },
  santorini: { how: 'Finish Santorini', says: 'The ship is a sleigh. *The sea is a suggestion.*' },
  australia: { how: 'Finish Australia', says: 'I took the coat off. *Nobody has asked for it back.*' },
  boston: { how: 'Finish Boston', says: 'The presents are coming. *The presents are coming.*' },
  newyork: { how: 'Finish New York', says: 'This street is closed. *For joy.*' },
  hell: { how: 'Finish Hell', says: 'It is not the heat. *It is me.*' },
  heaven: { how: 'Finish Heaven', says: 'They checked my list. *Twice.* I am on it.' },
  moon: { how: 'Finish the Moon', says: 'We come in peace. *And in bulk.*' },
  elfvillage: { how: 'Finish Elf Village', says: 'I took a shift. *They let me hold the tape.*' },
  northpole: { how: 'Finish the North Pole', says: 'I made you one of these. *Then I could not stop.*' },
};
const SUIT = { how: '', says: 'Same suit for 1,700 years. *Dry clean only.*' };

export const OPEN = { sleigh: true, santa: true }; // false: nothing on that shelf can be won or picked yet, and nobody sees it (?garage=1 opens both for tests)
export function createGarage(ctx) {
  const test = /[?&]garage=1/.test(location.search), read = (k) => { try { return JSON.parse(localStorage.getItem(GAME.slug + k) || '{}') || {}; } catch { return {}; } }; // private window: earned for this visit
  const me = { fresh: [], get any() { return me.sleigh.count > 1 || me.santa.count > 1; } };
  function shelf(kind, key, things, of, prizes, first, put) {
    const open = OPEN[kind] || test, known = (id) => of(id).id === id, o = open ? read(key) : {}, have = ['classic', ...new Set((o.have || []).filter((id) => id !== 'classic' && known(id)))]; let cur = have.includes(o.fly) ? o.fly : 'classic';
    const save = () => { try { localStorage.setItem(GAME.slug + key, JSON.stringify({ have, fly: cur })); } catch { /* the same */ } }, at = (s) => Object.keys(prizes).indexOf(s.id), order = [...things].sort((a, b) => at(a) - at(b));
    ctx.look = { ...ctx.look, [kind]: cur };
    return { kind, open, has: (id) => have.includes(id), get now() { return cur; }, get count() { return open ? have.length : 1; },
      get all() { return order.map((s) => ({ id: s.id, name: s.name, ...(prizes[s.id] || first), won: have.includes(s.id) })); },
      prize: (place) => open && prizes[place] && known(place) ? { id: place, name: of(place).name, ...prizes[place], won: have.includes(place) } : null,
      async use(id) { if (!have.includes(id)) return false; if (id === cur) return true; const ok = await put(id); if (ok === false || ok === null) return false; cur = id; ctx.look[kind] = id; save(); return true; },
      win(id, show = true) { if (!open || !known(id) || have.includes(id)) return null; have.push(id); save(); if (!show) return null; me.fresh.push({ kind, id }); const s = this.prize(id); ctx.bus.emit(kind + ':won', { id, name: s.name }); return s; } };
  }
  me.sleigh = shelf('sleigh', ':sleighs', SLEIGHS.filter((s) => here(s.id)), sleighOf, PRIZES, CLASSIC, (id) => ctx.hero?.setSleigh?.(id)); me.santa = shelf('santa', ':santas', SANTAS.filter((s) => here(s.id)), santaOf, OUTFITS, SUIT, (id) => ctx.hero?.setSanta?.(id));

  // a sleigh won in the air gets the big letters: they wait until the street's own sign is gone, and come back once if another one wiped them away
  let sign = null, other = -9e9, mine = false; ctx.bus.on('wave', () => { if (mine) return; other = performance.now(); if (sign?.up && other - sign.up < 1500 && sign.tries < 2) { sign.up = 0; setTimeout(hang, 2600); } });
  function hang() {
    if (!sign || !ctx.run.active) return; if (ctx.paused || performance.now() - other < 2500) return void setTimeout(hang, 300);
    mine = true; ctx.bus.emit('wave', { wave: ctx.run.wave, big: 'New sleigh', sub: sign.s.name }); mine = false; if (!sign.tries++) ctx.bus.emit('say', { who: 'santa', text: sign.s.says, pri: 2 }); sign.up = performance.now();
  }
  ctx.bus.on('run:start', () => { me.fresh.length = 0; sign = null; });
  const reach = (what, n) => { const at = ctx.run.place || 'suburbia', need = PRIZES[at]?.[what]; if (!ctx.run.active || !need || n < need) return; const s = me.sleigh.win(at); if (s) { sign = { s, tries: 0 }; setTimeout(hang, 1700); } }; // the medal for the streak goes first
  ctx.bus.on('combo', ({ n = 0 }) => reach('streak', n)); ctx.bus.on('tally', () => reach('homes', ctx.run.tally?.hit || 0));
  ctx.bus.on('run:end', ({ summary: s }) => {
    if (!s) return; const done = read(':places'), over = (p) => done[p]?.done || s.done && p === s.placeId; if (Object.keys(PRIZES).every((p) => FAR.includes(p) || over(p))) me.sleigh.win('northpole');
    for (const p in OUTFITS) if (over(p)) me.santa.win(p, p === s.placeId); // also for a stop that was finished before there was anything to win: those hang in the closet without a ceremony, or somebody back from a whole tour would sit through eight
  });
  return me;
}
