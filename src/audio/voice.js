// Voices: Santa, Mrs. Claus, the elves and the arena announcer, pre-rendered into one small pack (assets/voice, built by tools/voice).
//   const voice = await createVoice(ctx, graph)   graph = { ctx: AudioContext, voiceIn, radioIn }   returns at once, the pack streams in behind it
//   voice.say({ who, text, tone, pri }) -> seconds until it is over (0 = not spoken: something more important is talking, or nothing to play)
//   voice.stop() fades out whoever is talking (not the announcer, stop(true) takes him too)
// Bus `medal` {tier, text} is announced from here, over anybody, with his first consonant exactly on the slam of the medal: the others are ducked, not cut, and
// the music steps back until he is done. The first time sound is allowed he also
// calls the name of the game (GAME.name, the same clip as the third medal); emit `title` on the bus to hear it again.
// Lines with a name in them are recorded without it (key with a *), the caption shows it. A line that has no recording is put together from recorded pieces if they cover it. If that fails, Santa makes a
// Santa noise and the radio makes a radio noise while the caption does the talking. The browser's own speech is only used when there is no pack.
import { GAME } from '../core/name.js';
import { MEDAL_BEATS } from './combo-sfx.js';
const HERE = import.meta.url, DOC = typeof document !== 'undefined' ? document.baseURI : HERE;
const BASE = /\/src\/audio\//.test(HERE) ? new URL('../../assets/voice/', HERE).href : new URL('assets/voice/', DOC).href;
export const norm = (s) => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/['\u2019]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const RADIO = { mrs: 1, elf: 1 }, isHo = (n) => /^(ho|ha|heh)( (ho|ha|heh))*$/.test(n);

// ---------- the pack: one request, most wanted clips first, every clip usable as soon as its bytes are here. Starts by itself once the game is playable
const pack = { index: null, bytes: null, got: 0, kind: 'opus', failed: false, done: false, waiting: [], buffers: new Map(), dec: null, loading: null };
const decode = (ab) => { const c = pack.dec ||= new (globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext)(1, 1, 44100); return new Promise((ok, no) => { const p = c.decodeAudioData(ab, ok, no); p?.then?.(ok, no); }); };
const slice = (c) => { const [o, n] = c[pack.kind]; return pack.bytes.slice(o, o + n).buffer; };
const ready = (c) => !!pack.bytes && !!c[pack.kind] && pack.got >= c[pack.kind][0] + c[pack.kind][1];
const have = (c) => !c[pack.kind] ? Promise.reject(new Error('not in the ' + pack.kind + ' pack')) : ready(c) ? Promise.resolve() : new Promise((go, no) => pack.waiting.push({ need: () => c[pack.kind][0] + c[pack.kind][1], go, no }));
async function stream(kind) {
  const f = pack.index.files[kind], r = await fetch(BASE + f.name + '?' + pack.index.v, { priority: 'low' }); if (!r.ok) throw new Error(r.status + ' ' + f.name); pack.kind = kind; pack.bytes = new Uint8Array(f.bytes); pack.got = 0; const most = globalThis.navigator?.connection?.saveData && f.core ? f.core : f.bytes;
  const put = (c) => { pack.bytes.set(c.subarray(0, f.bytes - pack.got), pack.got); pack.got += c.length; pack.waiting = pack.waiting.filter((w) => w.need() > pack.got || (w.go(), false)); };
  if (r.body?.getReader) { const rd = r.body.getReader(); while (pack.got < most) { const { done, value } = await rd.read(); if (done) break; put(value); } if (most < f.bytes) rd.cancel().catch(() => {}); } else put(new Uint8Array(await r.arrayBuffer())); if (pack.got < most) throw new Error('short ' + f.name);
}
function buffer(c) { const B = pack.buffers; let b = B.get(c.id); if (b) { B.delete(c.id); B.set(c.id, b); return b; } b = have(c).then(() => decode(slice(c))); B.set(c.id, b); b.catch(() => B.delete(c.id)); if (B.size > 44) for (const q of B.keys()) if (!pack.index.clips[q].warm && q !== c.id) { B.delete(q); break; } return b; }
// three megabytes of talking must never hold up the game: nothing is fetched before main.js says it can be played (pages without a loading screen start at once)
async function playable() { if (typeof document === 'undefined' || !document.getElementById('load')) return; for (let i = 0; i < 100 && !globalThis.__ready; i++) await new Promise((r) => setTimeout(r, 200)); await new Promise((r) => setTimeout(r, 400)); }
function load() {
  return pack.loading ||= (async () => {
    await playable();
    const r = await fetch(BASE + 'voice.json', { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status + ' voice.json'); const x = await r.json(); x.by = new Map(); for (const c of x.clips) { const k = c.who + '|' + c.key; if (!x.by.has(k)) x.by.set(k, []); x.by.get(k).push(c); } x.like = x.clips.filter((c) => c.key.includes('*')).map((c) => ({ who: c.who, key: c.key, re: new RegExp('^' + c.key.split(' ').map((w) => w === '*' ? '.+' : w).join(' ') + '$') })); pack.index = x;
    const el = typeof Audio !== 'undefined' ? new Audio() : null, opus = x.files.opus && (!el || el.canPlayType('audio/ogg; codecs="opus"')); const first = x.clips[0];
    // Safari may say yes and still fail to decode: try the first clip, fall back to MP3
    try { if (!opus) throw 0; const s = stream('opus'); s.catch(() => {}); await Promise.race([s, have(first)]); await buffer(first); await s; } catch (e) { if (!x.files.mp3) throw e; pack.buffers.clear(); await stream('mp3'); }
    pack.done = true; for (const c of x.clips) if (c.warm && ready(c)) await buffer(c).catch(() => {});
  })().catch((e) => { pack.failed = true; for (const w of pack.waiting) w.no(e); pack.waiting = []; console.info('[voice] no voice pack, using the browser voice', String(e).slice(0, 160)); });
}
if (typeof document !== 'undefined' && typeof fetch === 'function') (globalThis.requestIdleCallback || ((f) => setTimeout(f, 300)))(load, { timeout: 2500 });

export async function createVoice(ctx = {}, graph) {
  const ac = graph.ctx, live = new Map(), now = () => ac.currentTime, born = now(); let turn = 0, tick = 0, hold = 0, ducked = false, lastCall = { text: '', t: -9, d: 0 }, spoken = { text: '', t: -9, d: 0 }; load();
  const slow = () => { const s = clamp(ctx.timeScale ?? 1, .05, 1); return s > .97 ? 1 : Math.max(.6, Math.pow(s, .3)); };

  // ---------- which recording says this
  const pick = (l) => l[turn++ % l.length], of = (who, key) => (pack.index.by.get(who + '|' + key) || []).filter(ready);
  function hoFor(tone = '', n = 3) {
    const t = String(tone).toLowerCase(), has = (...k) => { const a = k.flatMap((q) => of('santa', 'ho:' + q)); return a.length ? pick(a) : null; };
    if ((ctx.timeScale ?? 1) < .5 || /slow|hero/.test(t)) return has('slowmo') || has('big'); if (/threat|menac|dark|cold|low/.test(t)) return n < 2 ? has('single') : has('threatening'); if (/breath|tired|exhaust|spent|weary/.test(t)) return has('breathless'); if (/big|huge|epic/.test(t)) return has('big'); if (/manic|wild|unhinged/.test(t)) return has('manic'); if (/chuckle|soft|warm|pleased|smug|fond|laugh/.test(t)) return has('chuckle');
    return n === 1 ? has('single') : n === 2 ? has('double') : n > 5 ? has('manic') : has('triumphant');
  }
  function find(who, text, tone) {
    if (!pack.index) return null; const key = norm(text), W = key.split(' '); if (!key) return null; if (who === 'santa' && isHo(key)) { const c = hoFor(tone, W.length); return c && [c]; }
    const whole = of(who, key); if (whole.length) return [pick(whole)]; for (const q of pack.index.like) if (q.who === who && q.re.test(key)) { const l = of(who, q.key); if (l.length) return [pick(l)]; } // somebody's name in it: said without
    // cover the words with the fewest recorded pieces. On the radio, words nobody recorded (somebody's reason) arrive as a burst of static
    const hiss = RADIO[who] ? of(who, 'noise') : [], best = [{ n: 0, p: [] }];
    for (let i = 0; i < W.length; i++) { const b = best[i]; if (!b) continue; let s = ''; for (let j = i; j < Math.min(W.length, i + 16); j++) { s = s ? s + ' ' + W[j] : W[j]; let l = of(who, s); if (!l.length && who === 'santa' && isHo(s) && !isHo(W[j + 1] || '')) { const c = hoFor(tone, j - i + 1); if (c) l = [c]; }
      if (l.length && !(best[j + 1]?.n <= b.n + 1)) best[j + 1] = { n: b.n + 1, p: [...b.p, l[0]] }; const c = b.n + 2.6 + .05 * (j - i); if (hiss.length && !b.p[b.p.length - 1]?.snow && !(best[j + 1]?.n <= c)) best[j + 1] = { n: c, p: [...b.p, { i, j: j + 1, snow: 1 }] }; } }
    const p = best[W.length]?.p; if (!p || !p.some((c) => !c.snow)) return null;
    return p.map((c) => { if (!c.snow) return c; const d = clamp(W.slice(c.i, c.j).join(' ').length * .05, .35, 1.9), h = hiss.slice().sort((a, b) => Math.abs(a.d - d) - Math.abs(b.d - d))[0]; return h.d > d ? { ...h, d, trim: d, tail: 0 } : h; });
  }

  // ---------- playing
  function duck() { const b = live.get('announcer'), on = !!b && !(b.loud && now() > b.loud); if (on === ducked) return; ducked = on; for (const v of live.values()) if (v !== b) v.amp.gain.setTargetAtTime(on ? .32 : 1, now(), on ? .03 : .12); }
  function cut(v, f = .07) { if (!v || v.dead) return; v.dead = true; const t = now(), g = v.out.gain; try { g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + f); } catch { /* closed */ } for (const s of v.src) try { s.stop(t + f + .02); } catch { /* not started */ } if (v.utter) try { speechSynthesis.cancel(); } catch { /* none */ } over(v, f); }
  function over(v, f = 0) { if (live.get(v.who) === v) live.delete(v.who); v.dead = true; duck(); setTimeout(() => { try { v.out.disconnect(); v.amp.disconnect(); } catch { /* gone */ } }, 90 + f * 1000); }
  function loop() {
    cancelAnimationFrame(tick); if (!live.size) return; const r = slow(); for (const v of [...live.values()]) { if (!v.fixed && Math.abs(r - v.rate) > .01) { v.rate = r; for (const s of v.src) s.playbackRate.setTargetAtTime(r, now(), .05); } if (v.at && now() > v.at + v.d / .55 + 1) over(v); } duck(); tick = requestAnimationFrame(loop);
  }
  function start(who, pri, parts, vol = 1, hit = 0) {
    cut(live.get(who), .05); const boss = who === 'announcer', fixed = parts.every((p) => p.key === 'ho:slowmo'), v = { who, pri, src: [], fixed, rate: fixed ? 1 : slow(), amp: ac.createGain(), out: ac.createGain(), dead: false, d: 0, at: 0 }; v.amp.connect(v.out); v.out.connect((boss && graph.comboIn) || graph.voiceIn || ac.destination); if (!boss && ducked) v.amp.gain.value = .32;
    let o = 0; const at = parts.map((p, i) => { const s = o, n = parts[i + 1]; o += p.d + (n ? (p.ho || p.trim || n.trim ? .01 : who === 'mrs' ? .05 : .03) - (p.tail || 0) : 0); return s; }), tail = parts[parts.length - 1].tail || 0, wait = boss ? 0 : Math.max(0, hold - now()); v.d = o + wait; live.set(who, v);
    Promise.all(parts.map(buffer)).then((bufs) => {
      if (v.dead) return; const r = v.rate = fixed ? 1 : slow(), t0 = Math.max(now() + .008, boss ? hit - (parts[0].on || 0) / r : hold); v.at = t0; if (boss) v.loud = t0 + (o - tail) / r;
      bufs.forEach((b, i) => { const s = ac.createBufferSource(), g = ac.createGain(), p = parts[i]; s.buffer = b; s.playbackRate.value = r; g.gain.value = vol * (p.gain ?? 1); s.connect(g); g.connect(v.amp); if (p.trim) s.start(t0 + at[i] / r, 0, p.trim); else s.start(t0 + at[i] / r); v.src.push(s); if (i === bufs.length - 1) s.onended = () => { if (!v.dead) over(v); }; });
    }).catch((e) => { console.warn('[voice]', e); over(v); });
    if (typeof requestAnimationFrame === 'function') loop(); else duck(); return wait + o / v.rate;
  }

  // ---------- no recording: a noise that is in character, or the browser voice when there is no pack at all
  let quiet = -9; const LOCAL = { santa: [/ralph|daniel|fred|mark|david|george|james|\bmale/i, .1, .92], announcer: [/ralph|daniel|david|mark|\bmale/i, .1, .8], mrs: [/zira|samantha|karen|moira|hazel|susan|female/i, .95, .9], elf: [/junior|zira|samantha|mark/i, 2, 1.35] };
  function browserVoice(who, text, pri) {
    const SS = globalThis.speechSynthesis; if (!SS || typeof SpeechSynthesisUtterance === 'undefined') return 0; const all = SS.getVoices().filter((v) => /^en/i.test(v.lang) && v.localService); if (!all.length) return 0; const [re, pitch, rate] = LOCAL[who] || LOCAL.santa;
    const u = new SpeechSynthesisUtterance(String(text).replace(/\*/g, '').replace(/\b[A-Z]{2,}\b/g, (w) => w.toLowerCase())); u.voice = all.find((v) => re.test(v.name)) || all[0]; u.pitch = pitch; u.rate = rate * slow(); u.volume = ctx.audio?.muted ? 0 : .9; const v = { who, pri, src: [], utter: u, fixed: true, amp: ac.createGain(), out: ac.createGain(), rate: 1, at: now(), d: .35 + norm(text).length * .068 / rate }; SS.cancel(); live.set(who, v); u.onend = u.onerror = () => { if (!v.dead) over(v); }; SS.speak(u); return v.d;
  }
  function noise(who, text, pri) {
    const long = clamp(norm(text).length * .055, .7, 3.2); if (now() - quiet < (who === 'santa' ? 4 : .6)) return 0; quiet = now(); const l = of(who, 'noise').sort((a, b) => Math.abs(a.d - long) - Math.abs(b.d - long)).slice(0, 2), c = l.length ? pick(l) : who === 'santa' ? hoFor(turn % 3 ? 'chuckle' : '', 1) : null; return c ? start(who, pri, [c], .9) : 0;
  }

  function say(line, hit) {
    try {
      const who = line?.who || 'santa', text = line?.text; if (!text) return 0; const boss = who === 'announcer', pri = line.pri ?? (boss ? 9 : who === 'mrs' ? 2 : 1), key = norm(text);
      if (!boss && lastCall.text === key && now() - lastCall.t < 4) return 0; if (boss && lastCall.text === key && now() - lastCall.t < 1.5) return lastCall.d; if (!boss && spoken.text === who + key && now() - spoken.t < .8) return spoken.d;
      if (!boss) for (const v of [...live.values()]) if (v.who !== 'announcer') { if (v.pri > pri) return 0; cut(v, .09); }
      const f = find(who, text, line.tone), d = f ? start(who, pri, f, 1, hit) : pack.failed ? browserVoice(who, text, pri) : pack.index ? noise(who, text, pri) : 0;
      if (boss) lastCall = { text: key, t: now(), d }; else spoken = { text: who + key, t: now(), d }; return d;
    } catch (e) { console.warn('[voice]', e); return 0; }
  }
  // the name of the game, once sound is allowed. Whoever talks next waits until he is done
  function title() { const d = announce(GAME.name), c = d && find('announcer', GAME.name)?.[0]; if (c) hold = now() + Math.max(0, c.d - (c.tail || 0)) * .92; return d; }
  const announce = (text, beat = 0) => { const d = say({ who: 'announcer', text, pri: 9 }, beat && now() + beat), c = d && find('announcer', text)?.[0]; if (c) try { ctx.audio?.duck?.(c.d > 3.4 ? .6 : .5, beat + c.d - (c.tail || 0)); } catch { /* no mixer */ } return d; };
  ctx.bus?.on?.('medal', (m) => { if (m?.text) announce(m.text, MEDAL_BEATS[clamp(m.tier | 0, 1, 7)][0]); }); ctx.bus?.on?.('title', title);
  (async () => { while (!pack.index && !pack.failed && now() - born < 2.5) await new Promise((r) => setTimeout(r, 40)); const c = pack.index?.by.get('announcer|' + norm(GAME.name))?.[0]; if (!c || graph.quiet) return; await have(c); await buffer(c); if (now() - born < 2.5 && !live.has('announcer')) title(); })().catch(() => {});

  return {
    say, title, stop(all = false) { for (const v of [...live.values()]) if (all || v.who !== 'announcer') cut(v); }, update() {}, radio: false, loading: pack.loading,
    /** true when this exact line, or every piece of it, is recorded and has arrived */
    has: (l) => !!find(l.who || 'santa', l.text, l.tone), parts: (l) => find(l.who || 'santa', l.text, l.tone)?.map((c) => c.key), get ready() { return pack.done; }, get failed() { return pack.failed; }, get index() { return pack.index; }, get talking() { return [...live.keys()]; }, get format() { return pack.kind; }, buffer,
  };
}
