// What gets recorded, most wanted first (the pack streams in this order, and what does not fit falls off the end).
import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url'; import { norm } from './pack.mjs';
const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../src/game'), load = (f) => import(pathToFileURL(path.join(src, f)));
const TITLE = 'CHRISTMAS ABUNDANCE'; // the name of the game and the third medal: the biggest clip there is
const hash = (s) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
// Lines with somebody's name in them are said without it, the caption shows the name. The key has a * where the name goes, so the player finds them
const SAID = {
  "Correction on {name}, dear. {reason} I teared up.": "Correction, dear. I teared up.", "Correction, dear. {name}. {reason} Coal.": "Correction, dear. Coal.", "Dear. {reason} And you gave them a kayak.": "Dear. And you gave them a kayak.", "Dear. {reason} That's who that was.": "Dear. That's who that was.",
  "I've moved {name} to the other column, dear. In pen.": "I've moved them to the other column, dear. In pen.", "Oh, dear. Oh, {name}. Oh, dear.": "Oh, dear. Oh, dear. Oh, dear.", "Presents for {name}, dear. {reason}": "Presents for that one, dear.", "Welcome to {place}, dear. I've apologized ahead.": "Welcome, dear. I've apologized ahead.",
  "You rewarded {name}, dear. {name}.": "You rewarded that one, dear. That one.", "{name} waited up, dear.": "They waited up, dear.", "{name}, dear. {reason} I saw the footage.": "That one, dear. I saw the footage.", "I love {place}. *What's {place}?*": "I love it here. *Where is here?*", "I wasn't *counting*. It was {combo}.": "I wasn't *counting*. It was a lot.", "{combo} was plenty. *Kidding. It wasn't.*": "That was plenty. *Kidding. It wasn't.*",
};
const without = (t) => SAID[t] || t.replace(/,? \{\w+\}/g, '').replace(/^\{\w+\}[.,]? */, '').replace(/^(\**)([a-z])/, (m, a, b) => a + b.toUpperCase());
export async function script() {
  const L = [], { MEDALS } = await load('medals.js'), G = await load('lines.js');
  const M = [...MEDALS, { tier: 8, text: 'STILL CHRISTMAS' }]; M.sort((a, b) => (b.text === TITLE) - (a.text === TITLE)); for (const m of M) L.push({ kind: 'medal', who: 'announcer', text: m.text, say: m.text[0] + m.text.slice(1).toLowerCase().replace(/christmas/g, 'Christmas') + (m.tier === 8 ? '.' : '!'), tier: m.tier, hero: m.text === TITLE ? 1 : 0, warm: 1 });
  for (const h of ['triumphant', 'triumphant2', 'single', 'single2', 'double', 'chuckle', 'big', 'threatening', 'manic', 'breathless', 'slowmo']) L.push({ kind: 'ho', who: 'santa', ho: h, warm: 1 });
  // radio garble for lines that were not recorded: the caption says it, the radio only sounds like it
  for (const [who, text] of [['elf', 'Sir! The thing!'], ['elf2', 'Sir, it is all over the roof!'], ['elf', 'Sir! We have a very big problem with the ponies!'], ['mrs', 'Yes, dear.'], ['mrs', 'I have made a note of that.'], ['mrs', 'They have been very good all year, as far as I can tell.']]) L.push({ kind: 'noise', who, text, key: 'noise', garble: 1 });
  // the opening lines are the first thing anybody hears, then everything else by how often it comes up
  const all = G.allSpoken().filter((l) => !/\{/.test(l.text)), first = all.filter((l) => /^(start|place:suburbia)$/.test(l.event)), rest = all.filter((l) => !first.includes(l));
  const code = (await import('node:fs')).readFileSync(path.join(src, 'lines.js'), 'utf8'), named = []; for (const b of code.matchAll(/\b(santa|mrs|elf): \[([\s\S]*?)\]/g)) for (const m of b[2].matchAll(/"((?:[^"\\\n]|\\.)*\{\w+\}(?:[^"\\\n]|\\.)*)"/g)) named.push({ who: b[1], text: without(m[1]), tone: b[1] === 'santa' ? (/!/.test(m[1]) ? 'shout' : 'deadpan') : '', event: 'named', key: m[1].split(/\{\w+\}/).map(norm).join(' * ').trim().replace(/ +/g, ' ').replace(/(\* )+\*/g, '*') });
  const say = (l) => L.push({ kind: 'line', who: l.who === 'elf' && hash(l.text) % 5 < 2 ? 'elf2' : l.who, text: l.text, tone: l.tone, event: l.event, ...(l.key ? { key: l.key } : {}) }); for (const l of [...first, ...named, ...rest]) say(l);
  return L;
}
