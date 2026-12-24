// Text -> the sounds Kokoro reads. Windows says which sounds a word has (phones.ps1), this file puts the stress on the right one.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
// SAPI phone numbers -> signs. Double vowels are one capital letter in this model
const US = { 10: 'ɑ', 11: 'æ', 12: 'ʌ', 13: 'ɔ', 14: 'W', 15: 'ə', 16: 'I', 17: 'b', 18: 'ʧ', 19: 'd', 20: 'ð', 21: 'ɛ', 22: 'ɜɹ', 23: 'A', 24: 'f', 25: 'ɡ', 26: 'h', 27: 'ɪ', 28: 'i', 29: 'ʤ', 30: 'k', 31: 'l', 32: 'm', 33: 'n', 34: 'ŋ', 35: 'O', 36: 'Y', 37: 'p', 38: 'ɹ', 39: 's', 40: 'ʃ', 41: 't', 42: 'θ', 43: 'ʊ', 44: 'u', 45: 'v', 46: 'w', 47: 'j', 48: 'z', 49: 'ʒ' };
const VOWEL = new Set([10, 11, 12, 13, 14, 15, 16, 21, 22, 23, 27, 28, 35, 36, 43, 44]);
const WEAK = new Set('a an the to of and or but for from in on at as is am are was were be been it its he she we you they them him her his i me my your our their us that than if so do does did has have had can could will would shall should must with by not no there it\'s that\'s i\'m i\'ll i\'ve i\'d you\'re you\'ll you\'ve we\'re we\'ll we\'ve they\'re they\'ll they\'ve he\'s she\'s what\'s there\'s let\'s'.split(' '));
// beginnings that never carry the stress, endings that decide where it goes (counted from the end: 1 = the vowel right before the ending)
const PRE = /^(a(?=[bcdglmprstw][a-z]{3})|be(?=[a-z]{3})|de(?=[a-z]{4})|re(?=[a-z]{4})|un|in(?=[a-z]{4})|im|dis|mis|ex|en(?=[a-z]{4})|con|com|pro(?=[a-z]{4})|per(?=[a-z]{4})|sur|for(?=g|b))/;
const LATIN = /(tion|sion|cian|cial|tial|cious|tious|ity|ic|ical|ics|ically|ify|ified|graphy|logy|metry|ious|eous|ian|ial|ual)s?$/;
export const STRESS = JSON.parse(fs.readFileSync(path.join(HERE, 'stress.json'), 'utf8')); // word -> which vowel (1 = first). Checked by eye
export function guess(word, ph) {
  const v = ph.map((p, i) => VOWEL.has(p) ? i : -1).filter((i) => i >= 0), n = v.length; if (n < 2) return 1; const w = word.toLowerCase().replace(/'s$|s'$/, ''); if (STRESS[w]) return Math.min(n, STRESS[w]);
  const full = (k) => ![15].includes(ph[v[k - 1]]), m = w.match(LATIN); if (m) { const tail = /ity|ical|ically|ify|ified|graphy|logy|metry/.test(m[1]) ? { ically: 2, ified: 2 }[m[1]] || 2 : /ious|eous|ian|ial|ual/.test(m[1]) ? (n > 2 && ph[v[n - 2]] === 28 ? 2 : 1) : 1; const k = n - tail; if (k >= 1) return k; }
  let k = 1; if (PRE.test(w) && n >= 2 && full(2)) k = 2; while (k < n && !full(k)) k++; return full(k) ? k : 1;
}
export function ipa(word, ph, { british = false } = {}) {
  ph = ph.filter((p, i) => !(p === 38 && ph[i - 1] === 22)); const w = word.toLowerCase(), v = ph.map((p, i) => VOWEL.has(p) ? i : -1).filter((i) => i >= 0), n = v.length, k = guess(word, ph), main = n === 1 && WEAK.has(w) ? -1 : v[k - 1]; let s = '';
  ph.forEach((p, i) => { const prev = ph[i - 1], next = ph[i + 1], on = i === main, nth = v.indexOf(i) + 1; let c = US[p] || '';
    if (p === 28 && next === 38) c = 'ɪ'; if (p === 22 && !on && n > 1) c = 'əɹ'; if (p === 12 && !on && n > 1 && nth !== 1) c = 'ə';
    if (!british && p === 41 && next && VOWEL.has(next) && i + 1 !== main && (VOWEL.has(prev) || prev === 38) && !(next === 15 && ph[i + 2] === 33)) c = 'T'; // letter, party
    if (p === 15 && i === ph.length - 2 && (next === 31 || next === 33) && prev && !VOWEL.has(prev) && prev !== 38) c = 'ᵊ'; // little, button
    if (on) c = 'ˈ' + c; else if (nth && n > 2 && Math.abs(nth - k) === 2 && p !== 15 && !(p === 28 && nth === n) && p !== 27) c = 'ˌ' + c; s += c; });
  return british ? s.replace(/ɑɹ(?![ɑæʌɔWəIɛɜAɪiOYʊuˈˌ])/g, 'ɑː').replace(/ɔɹ(?![ɑæʌɔWəIɛɜAɪiOYʊuˈˌ])/g, 'ɔː').replace(/ɜɹ(?![ɑæʌɔWəIɛɜAɪiOYʊuˈˌ])/g, 'ɜː').replace(/ɜɹ/g, 'ɜːɹ').replace(/ɛɹ(?![ɑæʌɔWəIɛɜAɪiOYʊuˈˌ])/g, 'ɛː').replace(/ɪɹ(?![ɑæʌɔWəIɛɜAɪiOYʊuˈˌ])/g, 'ɪə').replace(/əɹ(?![ɑæʌɔWəIɛɜAɪiOYʊuˈˌ])/g, 'ə').replace(/ʊɹ(?![ɑæʌɔWəIɛɜAɪiOYʊuˈˌ])/g, 'ɔː').replace(/i(?=.)/g, 'iː').replace(/u/g, 'uː').replace(/ɔ(?!ː)/g, 'ɔː').replace(/ɑ(?!ː)/g, 'ɒ').replace(/æ/g, 'a').replace(/O/g, 'Q') : s;
}
// all texts at once (10 s for 850 lines), remembered in cache
export function sounds(texts, cache) {
  const C = fs.existsSync(cache) ? JSON.parse(fs.readFileSync(cache, 'utf8')) : {}, todo = [...new Set(texts)].filter((t) => !C[t]); if (todo.length) { const a = cache + '.in', b = cache + '.out'; fs.writeFileSync(a, JSON.stringify(todo)); execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, 'phones.ps1'), '-In', a, '-Out', b], { stdio: 'inherit' }); const r = JSON.parse(fs.readFileSync(b, 'utf8')); todo.forEach((t, i) => { C[t] = r[i]; }); fs.writeFileSync(cache, JSON.stringify(C)); } return C;
}
export function line(text, words, o) { let s = '', at = 0; for (const [a, n, ph] of words) { if (a < at) continue; s += text.slice(at, a).replace(/\.\.\./g, '…').replace(/[^ ;:,.!?—…]/g, ''); s += ipa(text.slice(a, a + n), ph, o); at = a + n; } return (s + text.slice(at).replace(/\.\.\./g, '…').replace(/[^ ;:,.!?—…]/g, '')).replace(/\s+/g, ' ').trim(); }
