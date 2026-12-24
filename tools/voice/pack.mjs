// The voice pack on disk: voice.json (index) + all clips glued together, once as Opus and once as MP3 (for browsers without Ogg Opus). Order = order of loading.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
export const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '../..'), OUT = path.join(ROOT, 'assets/voice'), TAKES = path.join(HERE, 'takes'), DEMO = path.join(ROOT, 'dev/announcer');
export const FORMATS = ['opus', 'mp3'];
export const norm = (s) => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/['\u2019]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
export const takeName = (who, text) => who.replace(/\d$/, '') + '-' + norm(text).replace(/ /g, '-');
const same = (a, b) => a.who === b.who && a.key === b.key;
export function readPack(dir = OUT) { try { const x = JSON.parse(fs.readFileSync(path.join(dir, 'voice.json'), 'utf8')), bin = {}; for (const f of FORMATS) bin[f] = fs.readFileSync(path.join(dir, x.files[f].name)); return x.clips.map(({ id, ...c }) => { const data = {}; for (const f of FORMATS) { if (c[f]) data[f] = bin[f].subarray(c[f][0], c[f][0] + c[f][1]); delete c[f]; } return { ...c, data }; }); } catch { return []; } }
// new clips take the place of the old ones they replace, anything new goes to the front (first) or the back
export function merge(old, add, first = false) { const out = [], left = [...add], done = new Set(); for (const c of old) { const hit = left.filter((n) => same(n, c)); if (hit.length) { const k = c.who + '|' + c.key; if (!done.has(k)) { out.push(...hit); done.add(k); } } else out.push(c); } const fresh = left.filter((n) => !done.has(n.who + '|' + n.key)); return first ? [...fresh, ...out] : [...out, ...fresh]; }
// max: bytes per format. Whatever does not fit is left out of that format only, from the back
export function writePack(clips, { dir = OUT, max = {} } = {}) {
  fs.mkdirSync(dir, { recursive: true }); const files = {}, index = clips.map(({ data, ...c }, id) => ({ id, ...c })); for (const f of FORMATS) { let off = 0; const parts = []; clips.forEach((c, i) => { const b = c.data[f]; if (!b || off + b.length > (max[f] || 1e12)) return; index[i][f] = [off, b.length]; off += b.length; parts.push(b); }); const name = `voice.${f}.bin`, tmp = path.join(dir, name + '.tmp'); fs.writeFileSync(tmp, Buffer.concat(parts)); fs.renameSync(tmp, path.join(dir, name)); files[f] = { name, bytes: off, clips: parts.length }; }
  const list = index.filter((c) => FORMATS.some((f) => c[f])); list.forEach((c, i) => { c.id = i; }); const tmp = path.join(dir, 'voice.json.tmp'); fs.writeFileSync(tmp, JSON.stringify({ v: Date.now().toString(36), files, clips: list })); fs.renameSync(tmp, path.join(dir, 'voice.json')); return { files, clips: list };
}
// does the pack say this line? (keys with a * stand for lines with a name in them)
export function matcher(clips, format = 'opus') { const c = clips.filter((q) => q.data[format]), full = new Set(c.map((q) => q.who + '|' + q.key)), like = c.filter((q) => q.key.includes('*')).map((q) => [q.who, new RegExp('^' + q.key.split(' ').map((w) => w === '*' ? '.+' : w).join(' ') + '$')]); return (who, text) => { const k = norm(text); return full.has(who + '|' + k) || like.some(([w, re]) => w === who && re.test(k)); }; }
