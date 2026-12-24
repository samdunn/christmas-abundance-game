// The free voice model from here: jobs in, sound out. The model lives outside the repo ("kokoro" in tools/local.json), kokoro.py runs it.
//   node tools/voice/kokoro.mjs --reel      five announcers, numbered, one MP3
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath, pathToFileURL } from 'node:url';
import * as D from './dsp.mjs'; import { arena, clean, cut } from './arena.mjs'; import { track } from './psola.mjs'; import { plain } from './characters.mjs'; import { sounds, line } from './phonemes.mjs'; import { TEMP, local } from '../local.mjs'; if (local.kokoro) process.env.KOKORO ||= local.kokoro; const { SR, clamp, lerp } = D, HERE = path.dirname(fileURLToPath(import.meta.url));
export const BLENDER = 'C:/Program Files/Blender Foundation/Blender 5.1', PY = BLENDER + '/5.1/python/bin/python.exe', WORK = TEMP + '/voice/ko', POST = TEMP + '/post';
// jobs [{ id, voice, ipa, speed, down, ref, words }] -> { id: { x (32 kHz), words } }. What is there already is not made again
export function synth(jobs, { quiet = false } = {}) {
  fs.mkdirSync(WORK, { recursive: true }); const name = (j) => 'k_' + D.hash(JSON.stringify([j.voice, j.ipa, j.speed, j.down, j.row])).toString(36), infoFile = path.join(WORK, 'info.json'), info = fs.existsSync(infoFile) ? JSON.parse(fs.readFileSync(infoFile, 'utf8')) : {}, todo = new Map(); for (const j of jobs) { j.file = name(j); if (!info[j.file] || (j.ref && !info[j.file].words)) todo.set(j.file, { ...j, id: j.file }); }
  if (todo.size) { fs.writeFileSync(path.join(WORK, 'jobs.json'), JSON.stringify([...todo.values()])); const r = execFileSync(PY, ['-I', path.join(HERE, 'kokoro.py'), '--jobs', path.join(WORK, 'jobs.json'), '--out', WORK, '--threads', '4'], { maxBuffer: 1e8, encoding: 'utf8' }); if (!quiet || /FAILED|no token/.test(r)) console.log(r.trim()); Object.assign(info, JSON.parse(fs.readFileSync(path.join(WORK, 'kokoro.json'), 'utf8'))); fs.writeFileSync(infoFile, JSON.stringify(info)); }
  return Object.fromEntries(jobs.map((j) => { const w = D.readWav(path.join(WORK, j.file + '.wav')); return [j.id, { x: D.resample(w.x, w.sr, SR), file: path.join(WORK, j.file + '.wav'), ...info[j.file] }]; }));
}
// which of these lines does Windows' recogniser hear? items [{ id, text, x }], others = wrong answers it may pick
export function hear(items, others = []) {
  const wav = (x) => { const y = new Float32Array(x.length + SR); for (let i = 0; i < y.length; i++) y[i] = (Math.random() - .5) * 4e-4; const g = .35 / (D.peak(x) || 1); y.set(x.map((v) => v * g), SR >> 1); const f = path.join(WORK, 'tmp.wav'); D.writeWav(f, D.resample(y, SR, 16000), 16000); return fs.readFileSync(f).toString('base64'); }, still = wav(new Float32Array(3200));
  const J = [...items.map((q) => ({ id: q.id, text: q.text, wav: wav(q.x) })), ...others.map((t, i) => ({ id: 'o' + i, text: t, wav: still }))], N = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return [JSON.parse(execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, 'asr.ps1'), '-PickOnly'], { input: JSON.stringify(J), maxBuffer: 1e8 }).toString())].flat().slice(0, items.length).map((r) => ({ ...r, ok: N(r.pick) === N(r.text) }));
}
// ---------- everybody else. voice and tempo, the character itself is made in characters.mjs
export const CAST = { santa: { voice: 'am_fenrir', speed: .96 }, mrs: { voice: 'bf_emma', speed: .92 }, elf: { voice: 'am_puck', speed: 1.05 }, elf2: { voice: 'af_bella', speed: 1.05 } };
// lines that were taken for another line at normal speed, and how much slower they are read
export const SLOWER = { 'good evening * wake up': .9, 'i felt that in the pom pom': .9, 'got the neighbors too they looked left out': .9, 'blitzen is live do not pet blitzen': .9, 'hit something lovingly': .9, 'i have so many canoes back here': .9, 'i can hear them sleeping': .84, 'i came down the chimney it came with me': .9, 'i heard a whoa thats the job': .9, 'all is calm all is bright': .9, 'i put the sun on the naughty list': .9, 'no chimney no problem': .9, 'mark it we return with ponies': .9 };
// readings for a list of lines: puts file and word times into every line. ref(l) = the old reading of the same line, only used to find out when each word starts
export function readings(list, ref) {
  const T = list.map((l) => plain(l.say || l.text)), C = sounds(T, path.join(WORK, 'sounds.json')), J = list.map((l, i) => { const c = CAST[l.who], q = ref(l); return { id: String(i), voice: c.voice, speed: +(c.speed * (SLOWER[l.key] || 1)).toFixed(3), ipa: line(T[i], C[T[i]], { british: c.voice[0] === 'b' }), ref: q.file, words: q.words }; }), S = synth(J); list.forEach((l, i) => { l.file = S[i].file; l.words = S[i].words; });
}
export const pitchOf = (x) => { const v = [...track(x).f0].filter(Boolean).sort((a, b) => a - b); return v[v.length >> 1] || 0; };
export function mp3(x, file, rate = 44100, bits = 160000) { const w = file.replace(/\.mp3$/, '.wav'); D.writeWav(w, D.resample(x, SR, rate), rate); execFileSync(BLENDER + '/blender.exe', ['-b', '--factory-startup', '--python-expr', `import aud; aud.Sound(r'${w}').write(r'${file}', ${rate}, aud.CHANNELS_MONO, aud.FORMAT_S16, aud.CONTAINER_MP3, aud.CODEC_MP3, ${bits})`], { stdio: 'ignore' }); }
// ---------- the announcer. The model says the whole call (single words come out mumbled, fenrir is the exception), then every word stands on its own with a pause
export const CALLS = {
  'SILENT NIGHT': ['sˈIlənt', 'nˈIt'], 'MANDATORY CHEER': ['mˈændətˌɔɹi', 'ʧˈɪɹ'], 'CHRISTMAS ABUNDANCE': ['kɹˈɪsməs', 'əbˈʌndəns'], 'UNREASONABLY MERRY': ['ʌnɹˈizənəbli', 'mˈɛɹi'], 'FESTIVE EMERGENCY': ['fˈɛstɪv', 'ɪmˈɜɹʤənsi'],
  'MERRY BEYOND REPAIR': ['mˈɛɹi', 'bɪˈɑnd ɹɪpˈɛɹ'], 'CHRISTMAS IS PERMANENT NOW': ['kɹˈɪsməs', 'ɪz pˈɜɹmənənt', 'nˈW'], 'STILL CHRISTMAS': ['stˈɪl', 'kɹˈɪsməs'],
};
// the two British voices (b...) learned British sounds, American ones come out as mush
const BRITISH = { 'MANDATORY CHEER': ['mˈandətɹi', 'ʧˈɪə'], 'UNREASONABLY MERRY': ['ʌnɹˈiːzənəbli', 'mˈɛɹi'], 'FESTIVE EMERGENCY': ['fˈɛstɪv', 'ɪmˈɜːʤənsi'], 'MERRY BEYOND REPAIR': ['mˈɛɹi', 'biˈɒnd ɹɪpˈɛː'], 'CHRISTMAS IS PERMANENT NOW': ['kɹˈɪsməs', 'ɪz pˈɜːmənənt', 'nˈW'] };
const wordsOf = (text, A) => (A.voice.startsWith('b') && BRITISH[text]) || CALLS[text];
// WHO CALLS THE COMBOS: the number from the reel (1 am_onyx, 2 am_fenrir, 3 am_michael, 4 bm_george, 5 bm_lewis). Then: node tools/voice/build.mjs --only medal --merge
export const ANNOUNCER = 3;
export const ANNOUNCERS = [
  { name: 'am_onyx', voice: 'am_onyx', speed: .75, down: 2 }, { name: 'am_fenrir', voice: 'am_fenrir', speed: .75, down: 2.5, single: true }, { name: 'am_michael', voice: 'am_michael', speed: .75, down: 2 }, { name: 'bm_george', voice: 'bm_george', speed: .8, down: 2, dots: true }, { name: 'bm_lewis', voice: 'bm_lewis', speed: .8, down: 2 },
];
const loud = (x, hop = 160) => { const n = Math.floor(x.length / hop), L = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let k = -hop; k < hop * 2; k++) { const v = x[i * hop + k] || 0; s += v * v; } L[i] = 10 * Math.log10(s / (hop * 3) + 1e-9); } return L; };
// PACE: how long a call takes, first sound to last, without the echo (seconds). A = calm, B = arena, C = a touch faster. The model speaks at about that speed, the last bit is fitted without touching the pitch
export const PACE = 'B', LONG = { 'SILENT NIGHT': 1, 'MANDATORY CHEER': 1.2, 'CHRISTMAS ABUNDANCE': 1.4, 'UNREASONABLY MERRY': 1.6, 'FESTIVE EMERGENCY': 1.54, 'MERRY BEYOND REPAIR': 1.63, 'CHRISTMAS IS PERMANENT NOW': 1.75, 'STILL CHRISTMAS': 1.27 };
// these four got lost in the big combo effect: they use the one of MANDATORY CHEER, and the echo waits for the last word. Same loudness, same depth
export const CLEAR = Object.fromEntries(['UNREASONABLY MERRY', 'FESTIVE EMERGENCY', 'MERRY BEYOND REPAIR', 'STILL CHRISTMAS'].map((t) => [t, { tier: 2, hush: 1 }]));
const PACES = { A: { speed: .95, by: { 'SILENT NIGHT': 1.31, 'MANDATORY CHEER': 1.5, 'CHRISTMAS ABUNDANCE': 1.75 }, times: 1.27 }, B: { speed: 1.08, times: 1 }, C: { speed: 1.22, times: .88 } };
export const target = (text, pace = PACE) => PACES[pace].by?.[text] ?? LONG[text] * PACES[pace].times;
const ALONE = new Set(['MERRY BEYOND REPAIR']); // clearer when its parts are read one by one
export const callJobs = (text, A, id = A.name + '|' + text) => { const w = wordsOf(text, A), o = { voice: A.voice, speed: PACES[A.pace || PACE].speed, down: A.down }; return A.single || ALONE.has(text) ? w.map((p, i) => ({ id: id + '|' + i, ipa: p + '!', ...o })) : [{ id, ipa: w.join(A.dots ? '… ' : '. ') + '!', ...o }]; };
// -> one dry take: the words one by one, each with its own start and end, the pause between them always the same
export function call(text, A, S, { pause = .07, id = A.name + '|' + text } = {}) {
  const P = wordsOf(text, A), n = P.length; let W; const top = (L) => Math.max(...L);
  if (A.single || ALONE.has(text)) W = P.map((_, i) => S[id + '|' + i].x); else {
    const x = D.trim(S[id].x, -40, .02, .05), L = loud(x), m = top(L), len = P.map((p) => p.replace(/[ˈˌ ]/g, '').length), all = len.reduce((a, b) => a + b, 0); W = []; let from = 0, sum = 0;
    // the cut goes where it is quietest, near the place where the word should end
    for (let i = 0; i < n - 1; i++) { sum += len[i]; const guess = sum / all * L.length, r = L.length * .17; let best = 1e9, at = Math.round(guess); for (let k = Math.max(3, Math.round(guess - r)); k < Math.min(L.length - 3, guess + r); k++) { const c = Math.max(L[k] - m, -45) + 14 * Math.abs(k - guess) / r; if (c < best) { best = c; at = k; } } W.push(x.slice(from, at * 160)); call.cuts.push([A.name, text, +(L[at] - m).toFixed(0)]); from = at * 160; } W.push(x.slice(from));
  }
  W = W.map((x) => D.fade(D.trim(x, -42, .02, .02), .004, .02)); const gap = Math.round(pause * SR), y = new Float32Array(W.reduce((s, x) => s + x.length + gap, -gap)); let o = 0; for (const x of W) { y.set(D.gain(x, .5 / D.peak(x)), o); o += x.length + gap; } return y;
}
call.cuts = [];
const share = (x) => { const { p, hz } = D.spectrum(x, 2048); let a = 0, b = 0; for (let i = 1; i < p.length; i++) { const f = hz * i; if (f > 2000 && f < 6000) a += p[i]; else if (f > 300 && f <= 2000) b += p[i]; } return 10 * Math.log10(a / b); };
// the same arena as in the game. Only as far down as he still needs to go
export const ARENA = { body: 1.11, rough: .25, crowd: .45 }, drop = (x, hero) => clamp(12 * Math.log2((hero ? 72 : 78) / pitchOf(x)), -4, 0);
export function wet(x, { tier, hero, semis = drop(x, hero), long, seed = 5, ...more }) { let slow = long ? clamp(long / (x.length / SR), .6, 1.3) : undefined, r = arena(x, { tier, hero, semis, seed, slow, ...ARENA, ...more }); if (long && Math.abs(r.talk / long - 1) > .02) { slow *= long / r.talk; r = arena(x, { tier, hero, semis, seed, slow, ...ARENA, ...more }); } return { ...r, f0: pitchOf(x), semis, slow }; }
// the calls of the chosen announcer as dry files, for the build
export function dryCalls(list, A = ANNOUNCERS[ANNOUNCER - 1]) { const S = synth(list.flatMap((l) => callJobs(l.text, A))); for (const l of list) { l.dry = path.join(WORK, 'dry-' + D.hash(JSON.stringify([l.text, A, 2, callJobs(l.text, A)])).toString(36) + '.wav'); const x = call(l.text, A, S); D.writeWav(l.dry, x); l.semis = drop(x, l.hero); l.long = target(l.text, A.pace); l.fx = CLEAR[l.text]; } }

async function reel(out = 'announcer-pace.mp3') {
  const T = [['SILENT NIGHT', 1, 0], ['MANDATORY CHEER', 2, 0], ['CHRISTMAS ABUNDANCE', 3, 1]], B = ANNOUNCERS, R = [[B[1], 'A', 'tˈuː ˈA', 'two A'], [B[1], 'B', 'tˈuː bˈiː', 'two B'], [B[1], 'C', 'tˈuː sˈiː', 'two C'], [B[0], 'B', 'wˈʌn', 'one'], [B[2], 'B', 'θɹˈiː', 'three'], [B[3], 'B', 'fˈɔː', 'four'], [B[4], 'B', 'fˈIv', 'five']].map(([A, pace, ipa, label]) => ({ A: { ...A, pace, name: A.name + ' ' + pace }, ipa, label }));
  const S = synth([...R.flatMap(({ A }) => T.flatMap(([t]) => callJobs(t, A))), ...R.map((q) => ({ id: q.label, voice: 'bf_emma', ipa: q.ipa + '.', speed: 1 }))]), parts = [], check = []; let at = .1;
  for (const q of R) { const { A } = q, num = D.toLoudness(D.fade(D.trim(S[q.label].x, -40, .01, .04), .004, .03), -17, .8); q.from = at; parts.push([num, 1, at]); at += num.length / SR + .13;
    for (const [t, tier, hero] of T) { const dry = call(t, A, S), r = wet(dry, { tier, hero, long: target(t, A.pace) }), n = r.talk + (hero ? .64 : .22), y = D.toLoudness(r.y, hero ? -13 : -14.5, .9), voice = y.slice(0, Math.round((r.talk + .05) * SR)), up = Math.round(1000 * 2 ** (A.down / 12) * 1.01); parts.push([D.fade(y.slice(0, Math.round((n + .1) * SR)), .002, hero ? .5 : .12), 1, at]); at += n; for (const [k, x] of [['dry', dry], ['arena', voice]]) check.push({ id: k, name: A.name, text: t, x: D.resample(x, up, 1000), talk: r.talk, slow: r.slow, hz: r.f0 * 2 ** (r.semis / 12), lufs: D.lufs(y) }); } }
  const y = D.limit(D.mix(...parts), .92); mp3(D.fade(y, .002, .4), POST + '/' + out); const h = hear(check, ['silent light', 'violent night', 'mandatory share', 'mandatory fear', 'christmas dinner', 'redundant christmas', 'science tonight', 'festive emergency', 'merry beyond repair']);
  console.log('reel', (y.length / SR).toFixed(1), 's, peak', D.peak(y).toFixed(2), '|', R.map((q) => q.label + ' ' + q.from.toFixed(1)).join(', ')); for (let i = 0; i < check.length; i += 2) { const c = check[i], [d, w] = [h[i], h[i + 1]].map((q) => q.ok ? q.conf : 'NO(' + (q.pick || '-') + ')'); console.log(c.name.padEnd(12), c.text.padEnd(20), c.talk.toFixed(2) + ' s', 'fitted x' + c.slow.toFixed(2), c.hz.toFixed(0) + ' Hz', c.lufs.toFixed(1) + ' LUFS', 'dry', d, 'arena', w); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv.includes('--reel')) await reel();
