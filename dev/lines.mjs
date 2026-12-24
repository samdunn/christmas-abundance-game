// node dev/lines.mjs            checks src/game/lines.js: counts, lengths, stars, duplicates, repeats, placeholders
// node dev/lines.mjs --read     prints everything, for reading aloud
// node dev/lines.mjs --plural   prints how reasons read for "The Hendersons"
// node dev/lines.mjs --run [n]  prints a pretend run
import * as M from '../src/game/lines.js';

let bad = 0; const fail = (...a) => { bad++; console.log('  FAIL', ...a); }; const warn = [];
const mk = (s) => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const words = (s) => M.plain(s).trim().split(/\s+/).length;
const arg = process.argv[2];

const need = ['start', 'cheer', 'cheerBig', 'wreck', 'wrongGift', 'wrongCoal', 'combo5', 'combo10', 'combo20', 'comboLost', 'splatSnowman', 'splatCar', 'splatStreet', 'splatYard', 'splatTree',
  'splatPerson', 'nearMiss', 'spiritFull', 'bigStart', 'bigBoom', 'heroShot', 'flipToNaughty', 'flipToNice', 'lowTime', 'saved', 'dawn', 'runEnd', 'newBest', 'idle', 'speedUp', 'titleTaunt', 'missHouse',
  'place', ...['suburbia', 'paris', 'tokyo', 'santorini', 'australia', 'newyork', 'northpole'].flatMap((p) => ['place:' + p, 'idle:' + p]),
  ...['BLITZEN', 'CUPID', 'COMET', 'DASHER', 'VIXEN', 'DONNER', 'DANCER', 'COOKIES'].map((p) => 'power:' + p)];
const min = { cheer: 40, wreck: 30, wrongGift: 20, wrongCoal: 20, heroShot: 25 }; const least = (ev) => min[ev] || (ev.startsWith('power:') ? 1 : ev.includes(':') ? 6 : 12);
const full = { name: 'The Hendersons', reason: 'Wave at trains.', combo: 12, place: 'Tokyo', streak: 7, naughty: true, what: 'car' };

// collect every line through the public API only
const all = {}; let santa = 0, mrs = 0, elf = 0;
for (const ev of need) {
  if (!M.EVENTS.includes(ev)) { fail('missing event', ev); continue; }
  const got = { santa: new Set(), mrs: new Set(), elf: new Set() }; M.resetBags(); const r = mk(9);
  for (let i = 0; i < 2500; i++) { const l = M.line(ev, r, full); if (!(ev.startsWith('idle:') && all.idle[l.who].has(l.text)) && !(ev.startsWith('place:') && all.place[l.who].has(l.text))) got[l.who].add(l.text); if (!l.text || !l.tone || l.pri === undefined) fail('shape', ev, l); if (/[{}]/.test(l.text)) fail('unfilled', ev, l.text); }
  all[ev] = got; santa += got.santa.size; mrs += got.mrs.size; elf += got.elf.size;
  if (got.santa.size < least(ev)) fail(ev, 'has only', got.santa.size, 'Santa lines, wants', least(ev));
}

const seen = new Map();
for (const [ev, g] of Object.entries(all)) for (const who of ['santa', 'mrs', 'elf']) for (const t of g[who]) {
  const k = M.plain(t).toLowerCase(); if (seen.has(k)) fail('duplicate', JSON.stringify(t), ev, seen.get(k)); seen.set(k, ev);
  if ((t.split('*').length - 1) % 2) fail('odd stars', ev, t); else if (M.slam(t).some((p) => p.hit && p.t !== p.t.trim())) fail('star spacing', ev, t);
  if (who === 'santa' && !t.includes('*')) fail('no slam word', ev, t); if (who === 'mrs' && /!/.test(t)) fail('Mrs. Claus never shouts', t);
  if (who === 'santa' && words(t) > 9) warn.push(`${words(t)} words  ${ev}: ${t}`); if (who !== 'santa' && words(t) > 13) warn.push(`${words(t)} words  ${ev} ${who}: ${t}`);
  if (/[^\x20-\x7e]/.test(t)) fail('non-ascii', t); if (M.plain(t).length > 64) fail('too long for a phone caption', M.plain(t).length, t);
}

// nothing comes back until the bag is empty
for (const [ev, data] of [['cheer', {}], ['wreck', full], ['heroShot', {}], ['splatYard', { name: null }], ['missHouse', undefined]]) {
  M.resetBags(); const r = mk(4); let last = ''; for (let i = 0; i < 3000; i++) { const l = M.line(ev, r, data); if (last === l.who + l.text) fail('repeat', ev, l.text); last = l.who + l.text; if (/[{}]|\bnull\b|undefined/.test(l.text)) fail('hole', l.text); }
  M.resetBags(); const first = new Set(); for (let n = 0; n < 4000; n++) { const l = M.line(ev, r, data); if (l.who !== 'santa') continue; if (first.has(l.text)) break; first.add(l.text); }
  if (first.size < all[ev].santa.size - 3) fail('bag', ev, 'came back after', first.size, 'of', all[ev].santa.size);
}
for (const e of ['nope', 'place:atlantis', 'splat', 'splatMailbox', undefined]) if (!M.line(e, mk(1)).text) fail('unknown event', e);
if (!M.line('cheer').text) fail('works without rng');
for (const p of ['blitzen', 'cupid', 'comet', 'dasher', 'vixen', 'donner', 'dancer', 'milk', 'COOKIES']) { const got = new Set(); const r = mk(5); for (let i = 0; i < 60; i++) got.add(M.line('power:' + p, r).text); if (got.size < 3) fail('power', p, got.size); }
if (M.line('power:nobody', mk(1)) !== null) fail('an unknown power must leave the talking to powers.js');

// people
const lists = { NAUGHTY: M.NAUGHTY, NICE: M.NICE, TRICKY: M.TRICKY.map((t) => t.reason) }, rs = new Set();
for (const [k, a] of Object.entries(lists)) for (const s of a) {
  if (s.length > 34) fail(k, s.length, 'chars', s); if (rs.has(s.toLowerCase())) fail('duplicate reason', s); rs.add(s.toLowerCase()); if (!/[.?!]'?$/.test(s)) fail('no full stop', s); if (/[^\x20-\x7e]/.test(s)) fail('non-ascii', s);
}
if (M.NAUGHTY.length < 150) fail('naughty reasons', M.NAUGHTY.length); if (M.NICE.length < 150) fail('nice reasons', M.NICE.length); if (M.TRICKY.length < 40) fail('tricky', M.TRICKY.length);
if (M.NAMES.length < 160) fail('names', M.NAMES.length); if (new Set(M.NAMES).size !== M.NAMES.length) fail('duplicate name', M.NAMES.filter((n, i) => M.NAMES.indexOf(n) !== i));
const longName = M.NAMES.filter((n) => n.length > 22); if (longName.length) fail('long names', longName);
{ M.resetBags(); const r = mk(3), names = new Set(); for (let i = 0; i < M.NAMES.length; i++) { const p = M.makePerson(r, i % 3 === 0); names.add(p.name); if (p.reason.length > 34 || p.naughty !== (i % 3 === 0)) fail('person', p); } if (names.size !== M.NAMES.length) fail('names repeat early', names.size); }

// the rest
const counts = { QUOTES: [M.QUOTES.length, 80], HEADLINES: [M.HEADLINES.length, 40], TITLE_TAGLINES: [M.TITLE_TAGLINES.length, 15], COMBO_LABELS: [M.COMBO_LABELS.length, 8], RANKS: [M.RANKS.length, 8] };
for (const [k, [n, m]] of Object.entries(counts)) if (n < m) fail(k, n, 'wants', m);
for (const k of ['cheer', 'wreck', 'wrongGift', 'wrongCoal', 'splat']) { if (!(M.HIT_WORDS[k]?.length >= 8)) fail('HIT_WORDS', k); for (const w of M.HIT_WORDS[k]) if (w.split(' ').length > 3 || w.length > 20) fail('HIT_WORDS too long', w); }
for (const a of [M.COMBO_LABELS, M.RANKS]) a.forEach((x, i) => { if (i && x.min <= a[i - 1].min) fail('order', x); });
for (const p of ['MANDATORY CHEER', 'CHRISTMAS ABUNDANCE']) { if (!M.COMBO_LABELS.some((c) => c.label === p)) fail('combo label missing', p); }
if (!M.HIT_WORDS.cheer.includes('MANDATORY CHEER')) fail('hit word missing');
for (const s of M.allSpoken()) if (/christmas\W+abundance/i.test(s.text) && s.event !== 'combo10') fail('only the combo that earns it may shout the name', s.event, s.text);
for (const [a, b] of [['Rings doorbells. Runs. Is 52.', 'Ring doorbells. Run. Are 52.'], ["'I'll just have a bite.' Lies.", "'I'll just have a bite.' Lie."], ['Learning trumpet. Nights.', 'Learning trumpet. Nights.'], ['Mows at 6 a.m. Sundays.', 'Mow at 6 a.m. Sundays.'],
  ['Holds the ladder. Never sighs.', 'Hold the ladder. Never sigh.'], ["Mails kids' letters to me.", "Mail kids' letters to me."], ['Always has a tissue.', 'Always have a tissue.'], ['Still believes.', 'Still believe.'], ['Overtakes, then slows down.', 'Overtake, then slow down.'], ['Always the banker. Always rich.', 'Always the banker. Always rich.'],
  ['Only posts the good photo of you.', 'Only post the good photo of you.'], ['Blocked traffic. Ducklings.', 'Blocked traffic. Ducklings.']]) if (M.toPlural(a) !== b) fail('plural', a, '->', M.toPlural(a));
for (const [a, b] of [['Yuki, 29', 'Yuki'], ['Kevin (the other one)', 'Kevin'], ['The Hendersons', 'Hendersons'], ['Karl with a K', 'Karl'], ['Anne with an E', 'Anne'], ['Ms. Alvarez, 3B', 'Ms. Alvarez'], ['Definitely Not Kevin', 'Definitely Not Kevin']]) if (M.address(a) !== b) fail('address', a, '->', M.address(a));
for (const g of Object.values(all)) for (const w of ['santa', 'mrs', 'elf']) for (const l of g[w]) if (/[a-z,] The Hendersons/.test(l) || /, The Hendersons/.test(l)) fail('reads badly', l);
if (M.agree('Wave at trains.', 'Gary') !== 'Waves at trains.' || M.agree('Waves at trains.', 'The Hendersons') !== 'Wave at trains.' || M.makePerson(mk(2), true, 'The Kims').name !== 'The Kims') fail('agree');
for (const q of M.QUOTES) { if (!M.NAMES.includes(q.name)) fail('quote by a stranger', q.name); if (q.text.length > 64) fail('long quote', q.text.length, q.text); }
{ const n = M.QUOTES.map((q) => q.name), d = n.filter((x, i) => n.indexOf(x) !== i); if (d.length) fail('two quotes from', d); }
for (const h of M.HEADLINES) if (h.length > 54) fail('long headline', h.length, h);
const sp = M.allSpoken(); for (const s of sp) if (/[{}]/.test(s.text)) fail('allSpoken hole', s.text); if (new Set(sp.map((s) => s.who + s.text)).size !== sp.length) fail('allSpoken duplicates');

// words we stay away from
const NO = /\b(sleigh hard|sleigh-hard|die hard|yippee|rudolph|frosty|kill\w*|dead|die|died|blood|gun|shoot|bomb|missile|nuke|god|jesus|church|hell|damn|crap|sexy|stupid|idiot|fat|trump|biden|amazon|walmart|ikea|netflix|disney|fedex|ups|uber|lego|barbie|tupperware|velcro|jacuzzi)\b/i;
for (const s of [...seen.keys(), ...rs, ...M.NAMES, ...M.HEADLINES, ...M.TITLE_TAGLINES, ...M.QUOTES.map((q) => q.text), ...Object.values(M.HIT_WORDS).flat(), ...M.COMBO_LABELS.map((c) => c.label), ...M.RANKS.map((c) => c.title)]) if (NO.test(s)) fail('stay away from', s.match(NO)[0], '->', s);

if (arg === '--read') for (const [ev, g] of Object.entries(all)) { console.log('\n== ' + ev); for (const w of ['santa', 'mrs', 'elf']) for (const t of g[w]) console.log(`  ${w.padEnd(5)} ${t}`); }
if (arg === '--plural') for (const s of [...M.NAUGHTY, ...M.NICE, ...M.TRICKY.map((t) => t.reason)]) console.log(`${s.padEnd(36)} ${M.toPlural(s)}`);
if (arg === '--run') {
  const r = mk(+process.argv[3] || 7); M.resetBags(); const say = (e, d) => { const l = M.line(e, r, d); console.log(`${e.padEnd(15)} ${l.who.padEnd(5)} ${l.tone.padEnd(7)} ${l.text}`); };
  say('titleTaunt'); say('place:suburbia'); say('start');
  for (let i = 0; i < 26; i++) { const p = M.makePerson(r, r() < .4), right = r() < .8; console.log(`   [${p.naughty ? 'COAL' : 'GIFT'}] ${p.name}: ${p.reason}${p.tricky ? '   (tricky)' : ''}`); say(right ? (p.naughty ? 'wreck' : 'cheer') : p.naughty ? 'wrongGift' : 'wrongCoal', p); if (r() < .3) say(['splatCar', 'splatYard', 'nearMiss', 'heroShot', 'flipToNaughty', 'flipToNice', 'missHouse', 'speedUp'][Math.floor(r() * 8)], p); }
  say('spiritFull'); say('bigStart'); say('bigBoom'); say('heroShot'); say('lowTime'); say('saved'); say('dawn'); say('runEnd');
}

if (warn.length) console.log(`\n${warn.length} long lines:\n  ` + warn.join('\n  '));
console.log(`\nSanta ${santa}, Mrs. Claus ${mrs}, elves ${elf}; spoken without placeholders ${sp.length}`);
console.log(`names ${M.NAMES.length}, naughty ${M.NAUGHTY.length}, nice ${M.NICE.length}, tricky ${M.TRICKY.length}, quotes ${M.QUOTES.length}, headlines ${M.HEADLINES.length}, taglines ${M.TITLE_TAGLINES.length}`);
console.log(bad ? `\n${bad} PROBLEMS` : '\nALL GOOD'); process.exit(bad ? 1 : 0);
